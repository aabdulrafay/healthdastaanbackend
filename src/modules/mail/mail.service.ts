import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getConfigString, isConsoleOtpActive } from '../../common/utils/otp-console.util';
import {
  renderOtpEmail,
  OtpEmailPurpose,
  renderWelcomeEmail,
  renderConsentEmail,
  ConsentEmailOptions,
  renderOrganizationEmail,
  OrganizationEmailOptions,
  renderSecurityAlertEmail,
  SecurityAlertEmailOptions,
  renderPasswordChangedEmail,
  PasswordChangedEmailOptions,
} from './templates';

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  logSubject?: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  simulated?: boolean;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly resendApiUrl = 'https://api.resend.com/emails';
  private readonly apiKey: string | undefined;
  private readonly defaultFrom: string;
  private readonly frontendUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = getConfigString(this.configService, 'app.email.apiKey', 'EMAIL_API_KEY');

    this.defaultFrom =
      getConfigString(this.configService, 'app.email.from', 'EMAIL_FROM') ||
      'HealthDastaan <noreply@healthdastaan.com>';

    this.frontendUrl =
      getConfigString(this.configService, 'app.email.frontendUrl', 'FRONTEND_URL') ||
      'https://healthdastaan.com';

    if (!this.apiKey) {
      this.logger.warn(
        'EMAIL_API_KEY is not configured. Outgoing emails will be simulated and logged in development mode.',
      );
    } else {
      this.logger.log(`MailService initialized with Resend provider (Sender: ${this.defaultFrom})`);
    }
  }

  /**
   * Dispatches an OTP verification email for account activation or password recovery.
   * Never throws exceptions; non-blocking delivery.
   */
  async sendOtpEmail(
    to: string,
    recipientName: string,
    otpCode: string,
    purpose: OtpEmailPurpose = 'verify_account',
    expiryMinutes = 10,
  ): Promise<SendEmailResult> {
    const recipient = (to || '').trim().toLowerCase();
    if (!recipient.includes('@')) {
      this.logger.warn(
        `Email delivery skipped: No valid recipients provided (Purpose: "${purpose}")`,
      );
      return { success: false, error: 'No valid recipient email addresses' };
    }

    if (!this.apiKey) {
      if (this.isConsoleOtpActive()) {
        this.logger.log(
          `[DEV EMAIL OTP] purpose=${purpose} to=${this.maskEmail(recipient)} code=${otpCode} expiresIn=${expiryMinutes}m`,
        );
      } else {
        this.logger.log(
          `[SIMULATED EMAIL] To: ${this.maskEmail(recipient)} | From: ${this.defaultFrom} | Subject: "HealthDastaan: ${purpose} code (redacted)"`,
        );
      }
      return { success: true, simulated: true };
    }

    const { subject, html, text } = renderOtpEmail({
      recipientName: recipientName || 'Valued User',
      otpCode,
      purpose,
      expiryMinutes,
      frontendUrl: this.frontendUrl,
    });

    return this.sendEmail({
      to: recipient,
      subject,
      logSubject: `HealthDastaan: ${purpose} code (redacted)`,
      html,
      text,
    });
  }

  private isConsoleOtpActive(): boolean {
    return isConsoleOtpActive(this.configService);
  }

  private maskEmail(email: string): string {
    const normalized = (email || '').trim().toLowerCase();
    const atIndex = normalized.indexOf('@');
    if (atIndex <= 0) return '***';
    const local = normalized.slice(0, atIndex);
    const domain = normalized.slice(atIndex + 1);
    return `${local[0]}***@${domain}`;
  }

  /**
   * Dispatches a welcome email upon successful account verification.
   */
  async sendWelcomeEmail(
    to: string,
    recipientName: string,
    role = 'patient',
  ): Promise<SendEmailResult> {
    const { subject, html, text } = renderWelcomeEmail({
      recipientName: recipientName || 'Valued User',
      role,
      frontendUrl: this.frontendUrl,
    });

    return this.sendEmail({ to, subject, html, text });
  }

  /**
   * Dispatches a consent event notification (granted or revoked).
   */
  async sendConsentNotification(
    to: string,
    recipientName: string,
    details: Omit<ConsentEmailOptions, 'recipientName' | 'frontendUrl'>,
  ): Promise<SendEmailResult> {
    const { subject, html, text } = renderConsentEmail({
      ...details,
      recipientName: recipientName || 'Valued User',
      frontendUrl: this.frontendUrl,
    });

    return this.sendEmail({ to, subject, html, text });
  }

  /**
   * Dispatches an organization onboarding or verification status email.
   */
  async sendOrganizationStatusEmail(
    to: string,
    recipientName: string,
    orgName: string,
    status: OrganizationEmailOptions['status'],
    reason?: string,
  ): Promise<SendEmailResult> {
    const { subject, html, text } = renderOrganizationEmail({
      recipientName: recipientName || 'Administrator',
      orgName,
      status,
      reason,
      frontendUrl: this.frontendUrl,
    });

    return this.sendEmail({ to, subject, html, text });
  }

  /**
   * Dispatches a security alert email for account suspension, block, or reactivation.
   */
  async sendSecurityAlertEmail(
    to: string,
    recipientName: string,
    alertTitle: string,
    alertMessage: string,
  ): Promise<SendEmailResult> {
    const { subject, html, text } = renderSecurityAlertEmail({
      recipientName: recipientName || 'Valued User',
      alertTitle,
      alertMessage,
      frontendUrl: this.frontendUrl,
    });

    return this.sendEmail({ to, subject, html, text });
  }

  /**
   * Dispatches a security confirmation email when the account password has been changed.
   */
  async sendPasswordChangedEmail(
    to: string,
    recipientName: string,
    changedAt?: string,
  ): Promise<SendEmailResult> {
    const { subject, html, text } = renderPasswordChangedEmail({
      recipientName: recipientName || 'Valued User',
      changedAt,
      frontendUrl: this.frontendUrl,
    });

    return this.sendEmail({ to, subject, html, text });
  }

  /**
   * Core low-level email sender interacting with Resend API.
   * Guarantees fail-safe execution (ADR-025, ADR-032): will not crash database transactions.
   */
  async sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
    const { to, subject, logSubject, html, text, from = this.defaultFrom, replyTo } = options;
    const safeSubjectForLog = logSubject || subject;

    const recipients = Array.isArray(to) ? to : [to];
    const validRecipients = recipients
      .map((r) => r.trim().toLowerCase())
      .filter((r) => r.includes('@'));

    if (validRecipients.length === 0) {
      this.logger.warn(
        `Email delivery skipped: No valid recipients provided (Subject: "${safeSubjectForLog}")`,
      );
      return { success: false, error: 'No valid recipient email addresses' };
    }

    // Fallback mode if no API key configured (e.g., local developer without credentials or unit tests)
    if (!this.apiKey) {
      this.logger.log(
        `[SIMULATED EMAIL] To: ${validRecipients.join(', ')} | From: ${from} | Subject: "${safeSubjectForLog}"`,
      );
      return { success: true, simulated: true };
    }

    const payload = {
      from,
      to: validRecipients,
      subject,
      html,
      text: text || undefined,
      reply_to: replyTo,
    };

    // Attempt delivery with 1 retry on transient network/server failure
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000); // 6s timeout

        const response = await fetch(this.resendApiUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          const errorBody = await response.text();
          if (attempt < maxAttempts && (response.status >= 500 || response.status === 429)) {
            this.logger.warn(
              `Resend API attempt ${attempt} returned status ${response.status}. Retrying... (${errorBody})`,
            );
            await new Promise((res) => setTimeout(res, 500));
            continue;
          }

          this.logger.warn(
            `Resend API rejected email delivery (HTTP ${response.status}): ${errorBody}`,
          );
          return { success: false, error: `Resend HTTP ${response.status}: ${errorBody}` };
        }

        const data = (await response.json()) as { id?: string };
        this.logger.log(
          `Email delivered successfully via Resend [ID: ${data.id || 'ok'}] to: ${validRecipients.join(', ')} | Subject: "${safeSubjectForLog}"`,
        );
        return { success: true, messageId: data.id };
      } catch (err: any) {
        const isAbort = err?.name === 'AbortError' || err?.code === 'UND_ERR_CONNECT_TIMEOUT';
        const errorMsg = isAbort ? 'Request timed out' : err?.message || 'Unknown network error';

        if (attempt < maxAttempts) {
          this.logger.warn(
            `Resend API attempt ${attempt} failed: ${errorMsg}. Retrying in 500ms...`,
          );
          await new Promise((res) => setTimeout(res, 500));
          continue;
        }

        this.logger.warn(`Resend API dispatch failed after ${maxAttempts} attempts: ${errorMsg}`);
        return { success: false, error: errorMsg };
      }
    }

    return { success: false, error: 'Unexpected loop termination' };
  }
}
