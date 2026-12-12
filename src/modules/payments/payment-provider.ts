import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentStatus } from '@prisma/client';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from 'src/database/prisma.service';

export const PAYMENT_PROVIDER = Symbol('PaymentProvider');
export const TEST_OUTCOMES = ['success', 'failure', 'cancel'] as const;
export type TestOutcome = (typeof TEST_OUTCOMES)[number];
export interface PaymentEvent { reference: string; outcome: TestOutcome }

export interface PaymentProvider {
  readonly name: string;
  createPayment(input: { appointmentId: string; amountMinor: number; currency: 'PKR' }): Promise<string>;
  getStatus(reference: string): Promise<PaymentStatus | null>;
  refund(reference: string): Promise<'refunded' | 'refund_pending'>;
  verifyWebhook(body: Buffer, signature: string): PaymentEvent | null;
}

@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  private readonly secret: string | Buffer;

  constructor(config: ConfigService, private readonly prisma: PrismaService) {
    this.secret = config.get<string>('PAYMENT_WEBHOOK_SECRET') || randomBytes(32);
  }

  async createPayment({ appointmentId }: { appointmentId: string }): Promise<string> {
    return 'mock_' + appointmentId;
  }

  async getStatus(reference: string): Promise<PaymentStatus | null> {
    // The mock has no external ledger. The verified events stored by the backend are authoritative.
    const row = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.payment.findUnique({ where: { providerReference: reference }, select: { status: true } }),
    );
    return row?.status ?? null;
  }

  async refund(): Promise<'refunded'> {
    return 'refunded';
  }

  private sign(body: Buffer): Buffer {
    return createHmac('sha256', this.secret).update(body).digest();
  }

  testEvent(event: PaymentEvent) {
    const body = Buffer.from(JSON.stringify(event));
    return { body, signature: this.sign(body).toString('hex') };
  }

  verifyWebhook(body: Buffer, signature: string): PaymentEvent | null {
    if (!/^[a-f0-9]{64}$/i.test(signature) || !timingSafeEqual(this.sign(body), Buffer.from(signature, 'hex'))) {
      return null;
    }
    try {
      const event = JSON.parse(body.toString()) as PaymentEvent;
      if (event && typeof event.reference === 'string' &&
          /^mock_[a-f0-9-]{36}$/i.test(event.reference) && TEST_OUTCOMES.includes(event.outcome)) {
        return { reference: event.reference, outcome: event.outcome };
      }
    } catch {
      return null;
    }
    return null;
  }
}
