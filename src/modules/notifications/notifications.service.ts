import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { NotificationsRepository } from './notifications.repository';
import {
  getConfigString,
  getOtpConsoleUntil,
  isConsoleOtpActive,
} from '../../common/utils/otp-console.util';

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly notificationsRepository: NotificationsRepository,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.isConsoleOtpActive()) {
      const until = getOtpConsoleUntil(this.configService);
      this.logger.warn(
        `OTP console mode is ON (until ${until || 'no end date'}). OTP codes are printed to the server log. Turn OFF before real users.`,
      );
    }
  }

  /**
   * Dispatches an OTP verification code over SMS (or simulates delivery in dev/test).
   * Raw OTP values are only printed to the server log when temporary console OTP mode is active.
   */
  async sendSmsOtp(
    phone: string,
    code: string,
    purpose: 'verify_account' | 'reset_password',
  ): Promise<{ success: boolean; simulated?: boolean }> {
    const smsWebhook = getConfigString(
      this.configService,
      'app.sms.providerUrl',
      'SMS_PROVIDER_URL',
    );
    if (smsWebhook) {
      const smsApiKey = getConfigString(
        this.configService,
        'app.sms.providerApiKey',
        'SMS_PROVIDER_API_KEY',
      );

      try {
        const hmacKey = getConfigString(this.configService, 'app.security.cnicHmacSecret', 'CNIC_HMAC_SECRET');
        if (!hmacKey) return { success: false };
        const digits = phone.replace(/\D/g, '');
        const numberKey = /^03\d{9}$/.test(digits) ? '92' + digits.slice(1) : digits;
        const keyHash = createHmac('sha256', hmacKey).update('otp_sms_daily:' + numberKey).digest('hex');
        const karachiDate = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
        const day = new Date(karachiDate + 'T00:00:00+05:00');
        if (!(await this.notificationsRepository.claimDailyOtpSms(keyHash, day, 10))) {
          return { success: false };
        }
        const res = await fetch(smsWebhook, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(smsApiKey ? { Authorization: `Bearer ${smsApiKey}` } : {}),
          },
          body: JSON.stringify({
            to: phone,
            message: `Your HealthDastaan verification code is ${code}. It expires in 10 minutes.`,
            purpose,
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) {
          this.logger.warn(
            `SMS gateway returned HTTP ${res.status} for ${this.maskPhone(phone)}`,
          );
          return { success: false };
        }
        return { success: true };
      } catch {
        this.logger.warn('SMS OTP dispatch failed.');
        return { success: false };
      }
    }

    if (this.isConsoleOtpActive()) {
      this.logger.log(
        `[DEV SMS OTP] purpose=${purpose} to=${this.maskPhone(phone)} code=${code} expiresIn=10m`,
      );
      return { success: true, simulated: true };
    }
    this.logger.log(
      `[SIMULATED SMS] Dispatched ${purpose} OTP to ${this.maskPhone(phone)} (code redacted)`,
    );
    return { success: true, simulated: true };
  }

  async sendContactChangeNotice(phone: string): Promise<{ success: boolean; simulated?: boolean }> {
    const smsWebhook = getConfigString(
        this.configService,
        'app.sms.providerUrl',
        'SMS_PROVIDER_URL',
      );
    if (smsWebhook) {
      const smsApiKey = getConfigString(
          this.configService,
          'app.sms.providerApiKey',
          'SMS_PROVIDER_API_KEY',
        );
      try {
        const response = await fetch(smsWebhook, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(smsApiKey ? { Authorization: `Bearer ${smsApiKey}` } : {}),
          },
          body: JSON.stringify({
            to: phone,
            message:
              'Your HealthDastaan account phone number was changed. Contact support if you did not make this change.',
            purpose: 'contact_change_notice',
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) {
          this.logger.warn(
            `SMS gateway returned HTTP ${response.status} for ${this.maskPhone(phone)}`,
          );
          return { success: false };
        }
        return { success: true };
      } catch {
        this.logger.warn(`SMS contact-change notice failed for ${this.maskPhone(phone)}`);
        return { success: false };
      }
    }

    this.logger.log(`[SIMULATED SMS NOTICE] Contact change notice queued for ${this.maskPhone(phone)}`);
    return { success: true, simulated: true };
  }

  private isConsoleOtpActive(): boolean {
    return isConsoleOtpActive(this.configService);
  }

  private maskPhone(phone: string): string {
    const trimmed = (phone || '').trim();
    if (trimmed.length <= 4) return '****';
    return `${trimmed.slice(0, 4)}****${trimmed.slice(-2)}`;
  }
}
