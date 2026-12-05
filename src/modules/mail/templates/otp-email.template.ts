import { renderBaseTemplate, escapeHtml } from './base.template';

export type OtpEmailPurpose = 'verify_account' | 'reset_password';

export interface OtpEmailOptions {
  recipientName: string;
  otpCode: string;
  purpose: OtpEmailPurpose;
  expiryMinutes?: number;
  frontendUrl?: string;
}

export function renderOtpEmail(options: OtpEmailOptions): { subject: string; html: string; text: string } {
  const {
    recipientName,
    otpCode,
    purpose,
    expiryMinutes = 10,
    frontendUrl = 'https://healthdastaan.com',
  } = options;

  const isReset = purpose === 'reset_password';

  const subject = isReset
    ? `HealthDastaan: ${otpCode} is your password reset code`
    : `HealthDastaan: ${otpCode} is your account verification code`;

  const title = isReset ? 'Password Reset Verification' : 'Verify Your HealthDastaan Account';

  const messageBodyHtml = isReset
    ? `We received a request to reset the password for your HealthDastaan account. Please enter the verification code below on the password reset screen to continue:`
    : `Thank you for joining HealthDastaan. To complete your registration and activate your secure personal health record account, please verify your email address using the code below:`;

  const actionBoxHtml = `
    <div style="background-color: #F8FAFC; border: 2px dashed #0D9488; border-radius: 10px; padding: 22px 16px; text-align: center; margin: 24px 0;">
      <div style="font-family: 'Courier New', Courier, monospace, 'Consolas'; font-size: 34px; font-weight: 800; color: #0D9488; letter-spacing: 8px; margin: 0; padding-left: 8px;">
        ${escapeHtml(otpCode)}
      </div>
      <div style="font-size: 13px; color: #64748B; margin-top: 10px; font-weight: 500;">
        ⏱️ Valid for <strong>${expiryMinutes} minutes</strong> • Never share this code with anyone
      </div>
    </div>
  `;

  const securityNoticeHtml = isReset
    ? `
      <div style="background-color: #FEF3C7; border-left: 4px solid #F59E0B; padding: 12px 16px; border-radius: 6px; font-size: 13px; color: #92400E; line-height: 19px; margin-top: 24px;">
        <strong>Security Notice:</strong> If you did not request a password reset, your account is still secure. No changes have been made. You can safely ignore this email.
      </div>
    `
    : undefined;

  const html = renderBaseTemplate({
    subject,
    title,
    recipientName,
    messageBodyHtml,
    actionBoxHtml,
    securityNoticeHtml,
    frontendUrl,
  });

  const text = `${title}
Hello ${recipientName},

${
  isReset
    ? 'We received a request to reset the password for your HealthDastaan account.'
    : 'Thank you for joining HealthDastaan. Please verify your email address.'
}

Your 6-digit verification code: ${otpCode}
(This code expires in ${expiryMinutes} minutes)

If you did not initiate this request, no action is needed.

HealthDastaan Support: ${frontendUrl}/support
`;

  return { subject, html, text };
}
