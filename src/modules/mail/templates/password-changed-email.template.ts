import { renderBaseTemplate, escapeHtml } from './base.template';

export interface PasswordChangedEmailOptions {
  recipientName: string;
  changedAt?: string;
  frontendUrl?: string;
}

export function renderPasswordChangedEmail(options: PasswordChangedEmailOptions): {
  subject: string;
  html: string;
  text: string;
} {
  const {
    recipientName,
    changedAt = new Date().toUTCString(),
    frontendUrl = 'https://healthdastaan.com',
  } = options;

  const subject = 'Security Notice: Your HealthDastaan Password Was Changed';
  const title = 'Password Successfully Changed';
  const loginUrl = `${frontendUrl}/login`;
  const resetUrl = `${frontendUrl}/forgot-password`;

  const messageBodyHtml = `
    Your HealthDastaan account password was successfully updated on <strong>${escapeHtml(changedAt)}</strong>.
    <br><br>
    All previous active sessions and refresh tokens on all devices have been automatically revoked to protect your account. You may now log in using your new password.
  `;

  const actionBoxHtml = `
    <div style="text-align: center; margin: 28px 0 20px;">
      <a href="${loginUrl}" style="background-color: #0D9488; color: #FFFFFF; font-size: 15px; font-weight: 700; text-decoration: none; padding: 14px 28px; border-radius: 8px; display: inline-block; box-shadow: 0 2px 4px rgba(13, 148, 136, 0.2);">
        Log in to HealthDastaan →
      </a>
    </div>
  `;

  const securityNoticeHtml = `
    <div style="background-color: #FEF2F2; border-left: 4px solid #EF4444; padding: 14px 18px; border-radius: 6px; font-size: 13px; color: #991B1B; line-height: 20px; margin-top: 24px;">
      <strong>Did not request this change?</strong><br>
      If you did not authorize this password update, your account credentials may have been compromised. Please immediately recover your account at <a href="${resetUrl}" style="color: #B91C1C; text-decoration: underline; font-weight: 600;">Forgot Password</a> or contact our Security Team at <a href="mailto:support@healthdastaan.com" style="color: #B91C1C; text-decoration: underline;">support@healthdastaan.com</a>.
    </div>
  `;

  const html = renderBaseTemplate({
    subject,
    title,
    recipientName,
    messageBodyHtml,
    actionBoxHtml,
    securityNoticeHtml,
    frontendUrl,
  });

  const text = `Security Notice: Your HealthDastaan Password Was Changed
Hello ${recipientName},

Your HealthDastaan account password was successfully updated on ${changedAt}.
All previous active sessions on your devices have been revoked.

Log in to your account: ${loginUrl}

If you did not authorize this change, please recover your account immediately at: ${resetUrl} or email support@healthdastaan.com.
`;

  return { subject, html, text };
}
