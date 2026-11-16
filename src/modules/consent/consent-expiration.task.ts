import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConsentService } from './consent.service';

/**
 * Task 11 / Finding S-12 / C-01: Periodic Consent Expiration
 * Runs periodically to transition active consents past periodEnd to status 'expired'
 * and writes forensic audit log records for each transition.
 */
@Injectable()
export class ConsentExpirationTask implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ConsentExpirationTask.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly consentService: ConsentService) {}

  onModuleInit() {
    // Run periodically every 1 hour (3600000 ms)
    this.timer = setInterval(
      async () => {
        try {
          await this.consentService.expireStaleConsents();
        } catch (err) {
          this.logger.error(`Error executing consent expiration task: ${err}`);
        }
      },
      60 * 60 * 1000,
    );

    // Prevent interval from holding the Node.js event loop open during test runs
    if (this.timer && typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Explicit execution trigger for scheduled jobs, admin actions, or test suites.
   */
  async runNow(): Promise<number> {
    return this.consentService.expireStaleConsents();
  }
}
