import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { createHmac, randomUUID } from 'node:crypto';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FeatureFlagsService } from '../feature-flags';
import { MockPaymentProvider } from './payment-provider';
import { PaymentsService } from './payments.service';
import { PaymentsRepository } from './payments.repository';
import { PaymentHoldWorker } from './payments.module';

describe('Test payment provider and fee conversion', () => {
  const secret = 'synthetic-unit-test-payment-secret-32-chars';
  const config = new ConfigService({ PAYMENT_WEBHOOK_SECRET: secret });
  const provider = new MockPaymentProvider(config, {} as PrismaService);
  const service = new PaymentsService(
    {} as PaymentsRepository,
    {} as AuditService,
    {} as FeatureFlagsService,
    config,
    provider,
  );

  it('converts the server fee to exact paisa and rejects invalid currency or precision', () => {
    expect(service.amountMinor(new Prisma.Decimal('1250.01'), 'PKR')).toBe(125001);
    expect(service.amountMinor(0, 'PKR')).toBe(0);
    expect(() => service.amountMinor(null, 'PKR')).toThrow(BadRequestException);
    expect(() => service.amountMinor(new Prisma.Decimal('12.345'), 'PKR')).toThrow(BadRequestException);
    expect(() => service.amountMinor(1250, 'USD')).toThrow(BadRequestException);
  });

  it('verifies the original bytes and rejects a signed payload with an unknown outcome', () => {
    const reference = 'mock_' + randomUUID();
    const event = provider.testEvent({ reference, outcome: 'success' });
    expect(provider.verifyWebhook(event.body, event.signature)).toEqual({ reference, outcome: 'success' });
    expect(provider.verifyWebhook(Buffer.concat([event.body, Buffer.from(' ')]), event.signature)).toBeNull();
    expect(provider.verifyWebhook(event.body, '0'.repeat(63))).toBeNull();

    const unknown = Buffer.from(JSON.stringify({ reference, outcome: 'unknown' }));
    const signed = createHmac('sha256', secret).update(unknown).digest('hex');
    expect(provider.verifyWebhook(unknown, signed)).toBeNull();
  });

  it('reads the authoritative mock status and returns null for an unknown reference', async () => {
    const findUnique = jest.fn().mockResolvedValueOnce({ status: 'paid' }).mockResolvedValueOnce(null);
    const withContext = jest.fn((_context, run) => run({ payment: { findUnique } }));
    const mock = new MockPaymentProvider(config, { withContext } as unknown as PrismaService);
    const reference = 'mock_' + randomUUID();
    await expect(mock.getStatus(reference)).resolves.toBe('paid');
    await expect(mock.getStatus('missing')).resolves.toBeNull();
    expect(withContext).toHaveBeenCalledWith({ systemContext: true }, expect.any(Function));
    expect(findUnique).toHaveBeenCalledWith({ where: { providerReference: reference }, select: { status: true } });
  });

  it('automatically sweeps on schedule, skips overlapping sweeps and stops on shutdown', async () => {
    jest.useFakeTimers();
    const environment = jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'development' });
    let finishSweep!: () => void;
    const firstSweep = new Promise<void>((resolve) => { finishSweep = resolve; });
    const expireHolds = jest.fn().mockReturnValueOnce(firstSweep).mockResolvedValue(undefined);
    const worker = new PaymentHoldWorker({ expireHolds } as unknown as PaymentsService);
    try {
      worker.onModuleInit();
      await jest.advanceTimersByTimeAsync(14_999);
      expect(expireHolds).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      expect(expireHolds).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(15_000);
      expect(expireHolds).toHaveBeenCalledTimes(1);
      finishSweep();
      await jest.advanceTimersByTimeAsync(15_000);
      expect(expireHolds).toHaveBeenCalledTimes(2);
      await worker.onModuleDestroy();
      await jest.advanceTimersByTimeAsync(30_000);
      expect(expireHolds).toHaveBeenCalledTimes(2);
    } finally {
      finishSweep();
      await worker.onModuleDestroy();
      environment.restore();
      jest.useRealTimers();
    }
  });
});
