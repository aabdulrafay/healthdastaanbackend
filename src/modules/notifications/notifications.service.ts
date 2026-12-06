import { Injectable, Logger } from '@nestjs/common';
import { NotificationsRepository } from './notifications.repository';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly notificationsRepository: NotificationsRepository) {}

  /**
   * Dispatches an OTP verification code over SMS (or simulates delivery in dev/test).
   * Never logs the raw OTP value.
   */
  async sendSmsOtp(
    phone: string,
    code: string,
    purpose: 'verify_account' | 'reset_password',
  ): Promise<{ success: boolean; simulated?: boolean }> {
    const smsWebhook = process.env.SMS_PROVIDER_URL;
    if (!smsWebhook) {
      this.logger.log(
        `[SIMULATED SMS] Dispatched ${purpose} OTP to ${this.maskPhone(phone)} (code redacted)`,
      );
      return { success: true, simulated: true };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(smsWebhook, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.SMS_PROVIDER_API_KEY
            ? { Authorization: `Bearer ${process.env.SMS_PROVIDER_API_KEY}` }
            : {}),
        },
        body: JSON.stringify({
          to: phone,
          message: `Your HealthDastaan verification code is ${code}. It expires in 10 minutes.`,
          purpose,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        this.logger.warn(
          `SMS gateway returned HTTP ${res.status} for ${this.maskPhone(phone)}`,
        );
        return { success: false };
      }
      return { success: true };
    } catch (err: any) {
      this.logger.warn(
        `SMS OTP dispatch failed for ${this.maskPhone(phone)}: ${err?.message || 'unknown error'}`,
      );
      return { success: false };
    }
  }

  private maskPhone(phone: string): string {
    const trimmed = (phone || '').trim();
    if (trimmed.length <= 4) return '****';
    return `${trimmed.slice(0, 4)}****${trimmed.slice(-2)}`;
  }
}
