import {
  BadRequestException, ConflictException, ForbiddenException, Inject, Injectable,
  NotFoundException, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Appointment, Payment, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { errorEntry } from 'src/common/utils/api-error.util';
import { DbContext } from 'src/database/db-context';
import { AuditService } from '../audit/audit.service';
import { FeatureFlagsService } from '../feature-flags';
import { MockPaymentProvider, PAYMENT_PROVIDER, PaymentProvider, TestOutcome } from './payment-provider';
import { PaymentsRepository } from './payments.repository';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly repository: PaymentsRepository,
    private readonly audit: AuditService,
    private readonly flags: FeatureFlagsService,
    private readonly config: ConfigService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async bookingPayment(method?: PaymentMethod): Promise<PaymentMethod | undefined> {
    // Older clients can continue booking using the original request shape.
    if (method === 'online_test' && !(await this.flags.isFeatureEnabled('payments'))) {
      return 'pay_at_clinic';
    }
    return method;
  }

  holdUntil(startTime: Date) {
    const minutes = Number(this.config.get('PAYMENT_HOLD_MINUTES') ?? 10);
    return new Date(Math.min(startTime.getTime(), Date.now() + minutes * 60_000));
  }

  amountMinor(feeAmount: number | Prisma.Decimal | null, currency: string): number {
    const amount = feeAmount === null ? null : new Prisma.Decimal(feeAmount).times(100);
    if (currency !== 'PKR' || !amount || !amount.isInteger() || amount.isNegative() || amount.gt(2147483647)) {
      throw new BadRequestException('This slot does not have a valid PKR payment amount.');
    }
    return amount.toNumber();
  }

  private patientId(user: AuthenticatedUser): string {
    if (!user.patientId || !user.roles.includes('patient')) throw new ForbiddenException();
    return user.patientId;
  }

  private summary(payment: Payment) {
    return {
      id: payment.id,
      appointmentId: payment.appointmentId,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      method: payment.method,
      status: payment.status,
      checkoutReference: payment.providerReference,
      paidAt: payment.paidAt,
    };
  }

  private async record(
    tx: Prisma.TransactionClient, payment: Payment, actionCode: string, actorUserId?: string,
  ) {
    await this.audit.logInTransaction(tx, {
      actorUserId: actorUserId ?? null,
      patientId: payment.patientId,
      actionCode,
      resourceType: 'Payment',
      resourceId: payment.id,
      metadata: { appointmentId: payment.appointmentId, status: payment.status, source: actorUserId ? 'user' : 'system' },
    });
  }

  async createClinicPayment(tx: Prisma.TransactionClient, appointment: Appointment, amountMinor: number, actorId: string) {
    const payment = await tx.payment.create({ data: {
      appointmentId: appointment.id,
      patientId: appointment.patientId,
      method: 'pay_at_clinic',
      amountMinor,
      status: 'pending',
      idempotencyKey: 'clinic:' + appointment.id,
    } });
    await this.record(tx, payment, 'PAYMENT_CREATED', actorId);
  }

  async checkout(user: AuthenticatedUser, appointmentId: string, key: string) {
    if (!(await this.flags.isFeatureEnabled('payments'))) this.disabled();
    const patientId = this.patientId(user);
    const idempotencyKey = 'online:' + key;
    try {
      return await this.repository.withContext({ userId: user.id, patientId }, async (tx) => {
        await this.repository.lockAppointment(tx, appointmentId);
        const appointment = await tx.appointment.findFirst({ where: { id: appointmentId, patientId } });
        if (!appointment) throw new NotFoundException('Appointment was not found.');
        const existing = await tx.payment.findUnique({ where: { idempotencyKey } });
        if (existing) {
          if (existing.appointmentId !== appointmentId) throw new ConflictException('This checkout key is already in use.');
          return this.summary(existing);
        }
        const priorCheckout = await tx.payment.findUnique({ where: { appointmentId } });
        if (priorCheckout) throw new ConflictException('This appointment already has a payment. Use its original checkout key.');
        if (appointment.status !== 'pending_payment' || !appointment.paymentHoldUntil ||
            appointment.paymentHoldUntil <= new Date()) {
          throw new ConflictException('This appointment no longer has an active payment hold.');
        }
        const amountMinor = this.amountMinor(appointment.feeAmount, appointment.feeCurrency);
        const providerReference = await this.provider.createPayment({ appointmentId, amountMinor, currency: 'PKR' });
        const payment = await tx.payment.create({ data: {
          appointmentId, patientId, amountMinor, providerReference, idempotencyKey,
          method: 'online_test', status: 'pending', provider: this.provider.name,
        } });
        await this.record(tx, payment, 'PAYMENT_CREATED', user.id);
        return this.summary(payment);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This checkout key or appointment already has a payment.');
      }
      throw error;
    }
  }

  private disabled(): never {
    throw new ServiceUnavailableException({
      errorCode: 'FEATURE_DISABLED', feature: 'payments', message: errorEntry('FEATURE_DISABLED')!.messageEn,
    });
  }

  async testResult(user: AuthenticatedUser, id: string, outcome: TestOutcome) {
    if (this.provider.name !== 'mock') throw new NotFoundException();
    if (!(await this.flags.isFeatureEnabled('payments'))) this.disabled();
    const patientId = this.patientId(user);
    const payment = await this.repository.withContext({ userId: user.id, patientId }, (tx) =>
      tx.payment.findFirst({ where: { id, patientId, provider: 'mock', method: 'online_test' } }),
    );
    if (!payment?.providerReference) throw new NotFoundException('Payment was not found.');
    const { body, signature } = (this.provider as MockPaymentProvider).testEvent({ reference: payment.providerReference, outcome });
    return this.summary(await this.webhook('mock', body, signature));
  }

  async webhook(provider: string, body: Buffer | undefined, signature: string | undefined): Promise<Payment> {
    if (provider !== 'mock' || provider !== this.provider.name) throw new NotFoundException();
    const event = body && signature ? this.provider.verifyWebhook(body, signature) : null;
    if (!event) throw new UnauthorizedException({
      errorCode: 'PAYMENT_WEBHOOK_INVALID', message: errorEntry('PAYMENT_WEBHOOK_INVALID')?.messageEn,
    });

    return this.repository.withContext({ systemContext: true }, async (tx) => {
      const initial = await tx.payment.findUnique({ where: { providerReference: event.reference } });
      if (!initial || initial.provider !== provider || initial.method !== 'online_test') throw new NotFoundException();
      await this.repository.lockAppointment(tx, initial.appointmentId);
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: initial.id } });
      const appointment = await tx.appointment.findUniqueOrThrow({ where: { id: payment.appointmentId } });
      if (payment.status !== 'pending' || appointment.status !== 'pending_payment') return payment;

      const now = new Date();
      const expired = !appointment.paymentHoldUntil || appointment.paymentHoldUntil <= now;
      const status = expired || event.outcome === 'cancel' ? 'cancelled' : event.outcome === 'success' ? 'paid' : 'failed';
      const updated = await tx.payment.update({
        where: { id: payment.id }, data: { status, paidAt: status === 'paid' ? now : null },
      });
      await this.finishHold(tx, appointment, status, now);
      await this.record(tx, updated, status === 'paid' ? 'PAYMENT_SUCCEEDED' : 'PAYMENT_FAILED');
      if (status === 'paid') {
        await this.audit.logInTransaction(tx, {
          actionCode: 'APPOINTMENT_BOOKED', patientId: appointment.patientId,
          organizationId: appointment.organizationId, resourceType: 'Appointment',
          resourceId: appointment.id, metadata: { source: 'verified_test_payment' },
        });
      }
      return updated;
    });
  }

  private async finishHold(tx: Prisma.TransactionClient, appointment: Appointment, paymentStatus: PaymentStatus, now: Date) {
    const paid = paymentStatus === 'paid';
    await tx.appointment.update({ where: { id: appointment.id }, data: {
      status: paid ? 'booked' : 'cancelled',
      paymentStatus, paymentHoldUntil: null,
      ...(paid ? {} : { cancelledAt: now }),
    } });
    if (!paid && appointment.slotId) {
      await tx.availabilitySlot.update({ where: { id: appointment.slotId }, data: { isBooked: false } });
    }
  }

  async expireHolds() {
    const candidates = await this.repository.withContext({ systemContext: true }, (tx) =>
      tx.appointment.findMany({
        where: { status: 'pending_payment', paymentHoldUntil: { lte: new Date() } },
        orderBy: { paymentHoldUntil: 'asc' }, select: { id: true }, take: 100,
      }),
    );
    for (const { id } of candidates) {
      await this.repository.withContext({ systemContext: true }, async (tx) => {
        await this.repository.lockAppointment(tx, id);
        const appointment = await tx.appointment.findUnique({ where: { id } });
        const now = new Date();
        if (!appointment || appointment.status !== 'pending_payment' ||
            !appointment.paymentHoldUntil || appointment.paymentHoldUntil > now) return;
        const payment = await tx.payment.findUnique({ where: { appointmentId: id } });
        if (payment?.status === 'pending') {
          const expired = await tx.payment.update({ where: { id: payment.id }, data: { status: 'cancelled' } });
          await this.record(tx, expired, 'PAYMENT_FAILED');
        } else if (!payment) {
          await this.audit.logInTransaction(tx, {
            patientId: appointment.patientId, resourceType: 'Appointment',
            resourceId: id, actionCode: 'PAYMENT_FAILED', metadata: { reason: 'hold_expired', source: 'system' },
          });
        }
        await this.finishHold(tx, appointment, 'cancelled', now);
      });
    }
  }

  // Called after cancellation has locked and updated the appointment in the same transaction.
  async cancelInTransaction(tx: Prisma.TransactionClient, appointmentId: string, actorId: string) {
    const payment = await tx.payment.findUnique({ where: { appointmentId } });
    let status: PaymentStatus = 'cancelled';
    if (payment?.status === 'paid') {
      status = payment.method === 'online_test' && payment.providerReference
        ? await this.provider.refund(payment.providerReference)
        : 'refund_pending';
    } else if (payment && payment.status !== 'pending') {
      return;
    }
    await tx.appointment.update({ where: { id: appointmentId }, data: { paymentStatus: status, paymentHoldUntil: null } });
    if (payment) {
      const updated = await tx.payment.update({ where: { id: payment.id }, data: { status } });
      if (status === 'refunded' || status === 'cancelled') {
        await this.record(tx, updated, status === 'refunded' ? 'PAYMENT_REFUNDED' : 'PAYMENT_FAILED', actorId);
      }
    }
  }

  private clinicianScope(user: AuthenticatedUser): Prisma.AppointmentWhereInput[] {
    const scope: Prisma.AppointmentWhereInput[] = [];
    if (user.roles.includes('practitioner') && user.practitionerId) {
      scope.push({ practitionerRole: { practitionerId: user.practitionerId } });
    }
    if (user.roles.includes('org_staff') && user.organizationIds?.length) {
      scope.push({ organizationId: { in: user.organizationIds } });
    }
    return scope;
  }

  async appointmentStatus(user: AuthenticatedUser, id: string) {
    const scope = this.clinicianScope(user);
    if (user.roles.includes('patient') && user.patientId) scope.push({ patientId: user.patientId });
    const contexts: DbContext[] = [];
    if (user.roles.includes('patient') && user.patientId) contexts.push({ patientId: user.patientId });
    if (user.roles.includes('practitioner') && user.practitionerId) {
      contexts.push({ practitionerId: user.practitionerId });
    }
    if (user.roles.includes('org_staff')) {
      contexts.push(...(user.organizationIds ?? []).map((organizationId) => ({ organizationId })));
    }
    for (const context of contexts) {
      const row = await this.repository.withContext({ userId: user.id, ...context }, (tx) =>
        tx.appointment.findFirst({ where: { id, OR: scope }, select: { paymentStatus: true } }),
      );
      if (row) return { status: row.paymentStatus };
    }
    throw new NotFoundException();
  }

  async markAtClinic(user: AuthenticatedUser, id: string) {
    const scope = this.clinicianScope(user);
    if (!scope.length) throw new NotFoundException();
    return this.repository.withContext({ userId: user.id, systemContext: true }, async (tx) => {
      const where = { id, OR: scope };
      const authorized = await tx.appointment.findFirst({ where, select: { id: true } });
      if (!authorized) throw new NotFoundException();
      await this.repository.lockAppointment(tx, id);
      const appointment = await tx.appointment.findFirst({ where });
      if (!appointment) throw new NotFoundException();
      const payment = await tx.payment.findUnique({ where: { appointmentId: id } });
      if (!payment || payment.method !== 'pay_at_clinic') throw new NotFoundException();
      if (payment.status === 'paid') return { status: payment.status };
      if (payment.status !== 'pending' || !['booked', 'arrived', 'fulfilled'].includes(appointment.status)) {
        throw new ConflictException('This appointment cannot be marked paid at clinic.');
      }
      const updated = await tx.payment.update({ where: { id: payment.id }, data: { status: 'paid', paidAt: new Date() } });
      await tx.appointment.update({ where: { id }, data: { paymentStatus: 'paid' } });
      await this.record(tx, updated, 'PAID_AT_CLINIC', user.id);
      return { status: updated.status };
    });
  }

  async mine(user: AuthenticatedUser, id: string) {
    const patientId = this.patientId(user);
    const payment = await this.repository.withContext({ userId: user.id, patientId }, (tx) =>
      tx.payment.findFirst({ where: { id, patientId } }),
    );
    if (!payment) throw new NotFoundException();
    return this.summary(payment);
  }

  async adminList(user: AuthenticatedUser, page: number, limit: number) {
    if (!user.mfaVerified || !user.roles.some((role) =>
      ['support_admin', 'compliance_admin', 'super_admin'].includes(role),
    )) throw new ForbiddenException();
    return this.repository.withContext({ userId: user.id, isAdmin: true }, async (tx) => {
      const [total, rows] = await Promise.all([
        tx.payment.count(),
        tx.payment.findMany({ take: limit, skip: (page - 1) * limit, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
      ]);
      const summaryRows = rows.map((row) => this.summary(row));
      return {
        data: summaryRows,
        items: summaryRows,
        meta: {
          page,
          limit,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / limit),
        },
      };
    });
  }
}
