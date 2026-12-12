import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import * as request from 'supertest';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { ProfileCompletionGuard } from '../src/common/guards/profile-completion.guard';
import { createValidationException } from '../src/common/validators/validation-error.util';
import { PrismaService } from '../src/database/prisma.service';
import { AppointmentsController } from '../src/modules/appointments/appointments.controller';
import { AppointmentsRepository } from '../src/modules/appointments/appointments.repository';
import { AppointmentsService } from '../src/modules/appointments/appointments.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { FeatureFlagsService } from '../src/modules/feature-flags';
import { MockPaymentProvider, PAYMENT_PROVIDER } from '../src/modules/payments/payment-provider';
import { AdminPaymentsController, PaymentsController } from '../src/modules/payments/payments.controller';
import { PaymentsRepository } from '../src/modules/payments/payments.repository';
import { PaymentsService } from '../src/modules/payments/payments.service';

describe('B3 test payments over HTTP with isolated storage', () => {
  let app: INestApplication;
  let provider: MockPaymentProvider;
  let payments: PaymentsService;
  const patientId = randomUUID();
  const secondPatientId = randomUUID();
  const practitionerId = randomUUID();
  const organizationId = randomUUID();
  const actors: Record<string, object> = {
    patient: { id: randomUUID(), patientId, roles: ['patient'] },
    other: { id: randomUUID(), patientId: secondPatientId, roles: ['patient'] },
    doctor: { id: randomUUID(), practitionerId, roles: ['practitioner'] },
    unrelatedDoctor: { id: randomUUID(), practitionerId: randomUUID(), roles: ['practitioner'] },
    clinic: { id: randomUUID(), organizationIds: [organizationId], roles: ['org_staff'] },
    admin: { id: randomUUID(), roles: ['support_admin'], mfaVerified: true },
    adminNoMfa: { id: randomUUID(), roles: ['support_admin'], mfaVerified: false },
    complianceAdmin: { id: randomUUID(), roles: ['compliance_admin'], mfaVerified: true },
    superAdmin: { id: randomUUID(), roles: ['super_admin'], mfaVerified: true },
    verificationAdmin: { id: randomUUID(), roles: ['verification_admin'], mfaVerified: true },
  };
  const slots = new Map<string, any>();
  const appointments = new Map<string, any>();
  const entries = new Map<string, any>();
  const audit = { logInTransaction: jest.fn() };
  let online = true;

  function matches(row: any, where: any): boolean {
    return Object.entries(where ?? {}).every(([key, value]: [string, any]) => {
      if (key === 'OR') return value.some((clause: any) => matches(row, clause));
      if (value && typeof value === 'object') {
        if ('in' in value) return value.in.includes(row[key]);
        if ('gt' in value) return row[key] > value.gt;
        if ('lte' in value) return row[key] <= value.lte;
        return row[key] && matches(row[key], value);
      }
      return row[key] === value;
    });
  }

  function table(rows: Map<string, any>) {
    const one = (where: any) => [...rows.values()].find((row) => matches(row, where)) ?? null;
    return {
      create: async ({ data }: any) => {
        const row = { id: randomUUID(), paidAt: null, ...(rows === entries ? { currency: 'PKR' } : {}), ...data };
        if (rows === appointments) row.practitionerRole = slots.get(row.slotId)?.practitionerRole;
        rows.set(row.id, row);
        return row;
      },
      findFirst: async ({ where, select }: any) => {
        const row = one(where);
        return row && select ? Object.fromEntries(Object.keys(select).map((key) => [key, row[key]])) : row;
      },
      findUnique: async ({ where }: any) => one(where),
      findUniqueOrThrow: async ({ where }: any) => {
        const row = one(where);
        if (!row) throw new Error('Required fixture row was missing');
        return row;
      },
      findMany: async ({ where }: any) => [...rows.values()].filter((row) => matches(row, where)),
      count: async (args?: any) => [...rows.values()].filter((row) => matches(row, args?.where)).length,
      update: async ({ where, data }: any) => Object.assign(one(where), data),
      updateMany: async ({ where, data }: any) => {
        // Model one atomic conditional write while keeping the two HTTP requests concurrent.
        const matching = [...rows.values()].filter((row) => matches(row, where));
        for (const row of matching) Object.assign(row, data);
        return { count: matching.length };
      },
    };
  }

  const tx = {
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    availabilitySlot: table(slots),
    appointment: table(appointments),
    payment: table(entries),
  };
  let tail: Promise<unknown> = Promise.resolve();
  function withContext(_context: object, operation: (transaction: typeof tx) => Promise<unknown>) {
    const result = tail.then(() => operation(tx));
    tail = result.catch(() => undefined);
    return result;
  }

  function slot() {
    const id = randomUUID();
    const startTime = new Date(Date.now() + 2 * 86_400_000);
    startTime.setUTCHours(19, 0, 0, 0); // Midnight in Karachi.
    slots.set(id, {
      id, isBooked: false, isAvailable: true, slotType: 'in_person',
      startTime, endTime: new Date(+startTime + 30 * 60_000),
      organizationId, organization: { status: 'verified' }, practitionerRoleId: randomUUID(),
      practitionerRole: {
        practitionerId, isActive: true, feeAmount: 1250, feeNightAmount: 3250, feeCurrency: 'PKR',
        organization: { status: 'verified' },
        practitioner: { id: practitionerId, userId: (actors.doctor as any).id, verificationStatus: 'approved', user: { status: 'active' } },
      },
    });
    return id;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AppointmentsController, PaymentsController, AdminPaymentsController],
      providers: [
        AppointmentsService, PaymentsService, PaymentsRepository, MockPaymentProvider,
        { provide: PAYMENT_PROVIDER, useExisting: MockPaymentProvider },
        { provide: PrismaService, useValue: { withContext } },
        { provide: ConfigService, useValue: new ConfigService({ PAYMENT_HOLD_MINUTES: 10 }) },
        { provide: AuditService, useValue: audit },
        { provide: FeatureFlagsService, useValue: {
          isFeatureEnabled: async () => online,
          getFlagDetails: async () => ({ isEnabled: true, disabledReason: null }),
        } },
        { provide: AppointmentsRepository, useValue: {
          withContext,
          findPatientByUserId: async (_id: string, context: { patientId: string }) => ({ id: context.patientId }),
          findSlotByIdSystem: async (id: string) => slots.get(id),
          findAppointmentByIdSystem: async (id: string) => {
            const row = appointments.get(id);
            return row && { ...row, practitionerRole: slots.get(row.slotId).practitionerRole };
          },
        } },
      ],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: (context: ExecutionContext) => {
        const req = context.switchToHttp().getRequest();
        req.user = actors[req.headers['x-synthetic-user']];
        return Boolean(req.user);
      } })
      .overrideGuard(ProfileCompletionGuard).useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: createValidationException,
    }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    provider = app.get(MockPaymentProvider);
    payments = app.get(PaymentsService);
  });

  afterAll(async () => { await app?.close(); });
  beforeEach(() => {
    slots.clear();
    appointments.clear();
    entries.clear();
    audit.logInTransaction.mockClear();
    online = true;
  });

  const http = () => request(app.getHttpServer());
  const post = (route: string, actor = 'patient') => http().post('/v1' + route).set('X-Synthetic-User', actor);
  const get = (route: string, actor = 'patient') => http().get('/v1' + route).set('X-Synthetic-User', actor);
  const book = (slotId: string, actor = 'patient', paymentMethod = 'online_test') =>
    post('/appointments', actor).send({ slotId, paymentMethod, reason: 'Synthetic follow-up' });
  const checkout = (appointmentId: string, idempotencyKey = 'patient-key') =>
    post('/payments').send({ appointmentId, idempotencyKey });
  const webhook = (body: Buffer, signature: string) =>
    http().post('/v1/payments/webhook/mock').set('Content-Type', 'application/json')
      .set('X-Payment-Signature', signature).send(body.toString());

  async function hold() {
    const slotId = slot();
    const booking = await book(slotId).expect(201);
    expect(booking.body.data).toMatchObject({ status: 'pending_payment', paymentStatus: 'pending' });
    return { slotId, appointmentId: booking.body.data.id };
  }

  it('preserves the booking response for an existing client that omits the payment method', async () => {
    const booked = await post('/appointments').send({ slotId: slot(), reason: 'Synthetic follow-up' }).expect(201);
    expect(booked.body.data.status).toBe('booked');
    expect(booked.body.data.paymentStatus).toBeUndefined();
    expect(entries.size).toBe(0);
  });

  it('rejects client amounts and uses the server night fee snapshot with a ten-minute hold', async () => {
    const { appointmentId } = await hold();
    expect(+appointments.get(appointmentId).paymentHoldUntil - Date.now()).toBeGreaterThan(590_000);
    await post('/payments').send({ appointmentId, idempotencyKey: 'patient-key', amountMinor: 1 }).expect(400);
    const response = await checkout(appointmentId).expect(201);
    expect(response.body.data).toMatchObject({ amountMinor: 325_000, currency: 'PKR', status: 'pending' });
  });

  it('creates one checkout for the same key and forbids reuse on another appointment', async () => {
    const { appointmentId } = await hold();
    const results = await Promise.all([checkout(appointmentId), checkout(appointmentId)]);
    expect(results.map(({ status }) => status)).toEqual([201, 201]);
    expect(results[0].body.data.id).toBe(results[1].body.data.id);
    expect(entries.size).toBe(1);
    const other = await hold();
    await checkout(other.appointmentId).expect(409);
  });

  it('rejects a forged signature and leaves duplicate verified webhooks harmless', async () => {
    const { appointmentId } = await hold();
    const response = await checkout(appointmentId).expect(201);
    const { checkoutReference } = response.body.data;
    const event = provider.testEvent({ reference: checkoutReference, outcome: 'success' });
    const tampered = Buffer.from(JSON.stringify({ reference: checkoutReference, outcome: 'failure' }));
    const rejected = await webhook(tampered, event.signature).expect(401);
    expect(rejected.body.errorCode).toBe('PAYMENT_WEBHOOK_INVALID');
    expect(appointments.get(appointmentId).status).toBe('pending_payment');
    await webhook(event.body, event.signature).expect(200);
    await webhook(event.body, event.signature).expect(200);
    expect(appointments.get(appointmentId).status).toBe('booked');
    expect(audit.logInTransaction.mock.calls.filter(([, e]) => e.actionCode === 'PAYMENT_SUCCEEDED')).toHaveLength(1);
  });

  it('expires holds with and without a checkout and prevents late success', async () => {
    const { slotId, appointmentId } = await hold();
    const response = await checkout(appointmentId).expect(201);
    const withoutCheckout = await hold();
    for (const id of [appointmentId, withoutCheckout.appointmentId]) {
      appointments.get(id).paymentHoldUntil = new Date(Date.now() - 1000);
    }
    await payments.expireHolds();
    await payments.expireHolds();
    expect(slots.get(slotId).isBooked).toBe(false);
    expect(slots.get(withoutCheckout.slotId).isBooked).toBe(false);
    const event = provider.testEvent({ reference: response.body.data.checkoutReference, outcome: 'success' });
    await webhook(event.body, event.signature).expect(200);
    expect(appointments.get(appointmentId).status).toBe('cancelled');
    expect(appointments.get(withoutCheckout.appointmentId).paymentStatus).toBe('cancelled');
  });

  it('allows only one of two patients to claim the same slot', async () => {
    const id = slot();
    const results = await Promise.all([book(id), book(id, 'other')]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(appointments.size).toBe(1);
  });

  it('limits a patient to three active payment holds while another patient may book', async () => {
    await hold();
    await hold();
    await hold();
    const freeSlot = slot();
    await book(freeSlot).expect(429);
    expect(slots.get(freeSlot).isBooked).toBe(false);
    await book(freeSlot, 'other').expect(201);
  });

  it('refunds a paid mock appointment on cancellation', async () => {
    const { slotId, appointmentId } = await hold();
    const response = await checkout(appointmentId).expect(201);
    await post('/payments/' + response.body.data.id + '/test-result').send({ outcome: 'success' }).expect(200);
    const cancelled = await post('/appointments/' + appointmentId + '/cancel').send({ reason: 'Synthetic cancellation' }).expect(200);
    expect(cancelled.body.data).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
    expect(slots.get(slotId).isBooked).toBe(false);
    expect(audit.logInTransaction).toHaveBeenCalledWith(tx, expect.objectContaining({ actionCode: 'PAYMENT_REFUNDED' }));
  });

  it.each(['failure', 'cancel'])('releases the slot when the mock reports %s', async (outcome) => {
    const { slotId, appointmentId } = await hold();
    const response = await checkout(appointmentId).expect(201);
    await post('/payments/' + response.body.data.id + '/test-result').send({ outcome }).expect(200);
    expect(appointments.get(appointmentId).status).toBe('cancelled');
    expect(slots.get(slotId).isBooked).toBe(false);
  });

  it('returns 404 for the simulation route when the injected provider is not mock', async () => {
    const name = jest.replaceProperty(provider, 'name', 'sandbox' as 'mock');
    try {
      await post('/payments/' + randomUUID() + '/test-result').send({ outcome: 'success' }).expect(404);
    } finally {
      name.restore();
    }
  });

  it('enforces patient ownership and exposes only status to the assigned clinician', async () => {
    const { appointmentId } = await hold();
    const response = await checkout(appointmentId).expect(201);
    const route = '/payments/' + response.body.data.id;
    await get(route).expect(200);
    await get(route, 'other').expect(404);
    await get(route, 'doctor').expect(403);
    await post(route + '/test-result', 'other').send({ outcome: 'success' }).expect(404);
    const status = '/payments/appointments/' + appointmentId + '/status';
    expect((await get(status, 'doctor').expect(200)).body.data).toEqual({ status: 'pending' });
    expect((await get(status, 'clinic').expect(200)).body.data).toEqual({ status: 'pending' });
    await get(status, 'unrelatedDoctor').expect(404);
    await get(status, 'other').expect(404);
    await get('/admin/payments', 'doctor').expect(403);
    await get('/admin/payments', 'adminNoMfa').expect(403);
    await get('/admin/payments', 'admin').expect(200);
  });

  it.each(['complianceAdmin', 'superAdmin'])('allows %s to list payments and rejects an unrelated admin role', async (actor) => {
    const { appointmentId } = await hold();
    const payment = await checkout(appointmentId).expect(201);
    const response = await get('/admin/payments', actor).expect(200);
    expect(response.body.data).toEqual([payment.body.data]);
    await get('/admin/payments', 'verificationAdmin').expect(403);
  });

  it('falls back to the clinic when disabled and lets the assigned clinic record payment once', async () => {
    online = false;
    const booking = await book(slot()).expect(201);
    const { id } = booking.body.data;
    expect(booking.body.data).toMatchObject({ status: 'booked', paymentStatus: 'pending' });
    const refused = await checkout(id).expect(503);
    expect(refused.body).toMatchObject({ errorCode: 'FEATURE_DISABLED', feature: 'payments' });
    const route = '/payments/appointments/' + id + '/paid-at-clinic';
    await post(route, 'unrelatedDoctor').expect(404);
    await post(route, 'clinic').expect(200);
    await post(route, 'clinic').expect(200);
    expect((await get('/payments/appointments/' + id + '/status', 'doctor').expect(200)).body.data).toEqual({ status: 'paid' });
    expect(audit.logInTransaction.mock.calls.filter(([, e]) => e.actionCode === 'PAID_AT_CLINIC')).toHaveLength(1);
  });
});
