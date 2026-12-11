import { Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { FeatureFlagsModule } from '../feature-flags';
import { MockPaymentProvider, PAYMENT_PROVIDER } from './payment-provider';
import { AdminPaymentsController, PaymentsController } from './payments.controller';
import { PaymentsRepository } from './payments.repository';
import { PaymentsService } from './payments.service';

@Injectable()
export class PaymentHoldWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentHoldWorker.name);
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<void>;

  constructor(private readonly payments: PaymentsService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      if (this.active) return;
      this.active = this.payments.expireHolds()
        .catch(() => this.logger.error('Could not expire appointment payment holds.'))
        .finally(() => { this.active = undefined; });
    }, 15_000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.active;
  }
}

@Module({
  imports: [AuditModule, AuthModule, FeatureFlagsModule],
  controllers: [PaymentsController, AdminPaymentsController],
  providers: [
    PaymentsRepository, PaymentsService, PaymentHoldWorker, MockPaymentProvider,
    { provide: PAYMENT_PROVIDER, useExisting: MockPaymentProvider },
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
