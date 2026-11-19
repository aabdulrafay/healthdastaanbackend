/**
 * HTML entities escape utility to prevent injection in generated email templates
 */
export function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export interface BaseEmailTemplateOptions {
  subject: string;
  title: string;
  recipientName: string;
  messageBodyHtml: string;
  actionBoxHtml?: string;
  securityNoticeHtml?: string;
  frontendUrl?: string;
}

export function renderBaseTemplate(options: BaseEmailTemplateOptions): string {
  const {
    subject,
    title,
    recipientName,
    messageBodyHtml,
    actionBoxHtml = '',
    securityNoticeHtml = '',
    frontendUrl = 'https://healthdastaan.com',
  } = options;

  const escapedSubject = escapeHtml(subject);
  const escapedTitle = escapeHtml(title);
  const escapedRecipient = escapeHtml(recipientName);

  const defaultSecurityNotice = `
    <div style="background-color: #FEF3C7; border-left: 4px solid #F59E0B; padding: 12px 16px; border-radius: 6px; font-size: 13px; color: #92400E; line-height: 19px; margin-top: 24px;">
      <strong>Security Notice:</strong> HealthDastaan staff will never ask for your password, PIN, or verification codes. If you did not initiate this request, please contact support immediately or ignore this email.
    </div>
  `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapedSubject}</title>
  <style>
    body { margin: 0; padding: 0; background-color: #F1F5F9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
    table { border-spacing: 0; }
    td { padding: 0; }
    img { border: 0; }
    .wrapper { width: 100%; table-layout: fixed; background-color: #F1F5F9; padding: 32px 12px 48px; }
    .main { background-color: #FFFFFF; margin: 0 auto; width: 100%; max-width: 600px; border-spacing: 0; color: #0F172A; border-radius: 12px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
    .header { background: linear-gradient(135deg, #0F766E 0%, #0D9488 100%); padding: 36px 40px; text-align: center; }
    .brand-name { color: #FFFFFF; font-size: 24px; font-weight: 700; letter-spacing: -0.5px; margin: 8px 0 0; }
    .tagline { color: #CCFBF1; font-size: 12px; font-weight: 600; margin-top: 4px; text-transform: uppercase; letter-spacing: 1.5px; }
    .content { padding: 36px 40px 32px 40px; }
    .heading { font-size: 20px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0; letter-spacing: -0.3px; }
    .greeting { font-size: 15px; font-weight: 600; color: #1E293B; margin: 0 0 12px 0; }
    .description { font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 20px 0; }
    .footer { text-align: center; padding: 28px 32px 24px; background-color: #F8FAFC; border-top: 1px solid #E2E8F0; }
    .footer-links { margin-bottom: 12px; }
    .footer-link { font-size: 13px; color: #0D9488; text-decoration: none; font-weight: 600; margin: 0 8px; }
    .footer-copy { font-size: 12px; color: #94A3B8; line-height: 18px; margin: 0; }
    @media only screen and (max-width: 620px) {
      .header { padding: 28px 20px !important; }
      .content { padding: 28px 20px 24px 20px !important; }
      .footer { padding: 24px 16px 20px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #F1F5F9;">
  <center class="wrapper">
    <table class="main" width="100%" cellpadding="0" cellspacing="0" role="presentation">
      <!-- 1. HEADER: BRAND LOGO & GRADIENT -->
      <tr>
        <td class="header" align="center">
          <div style="display: inline-block; background: rgba(255, 255, 255, 0.15); border-radius: 12px; padding: 10px 18px;">
            <span style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 22px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.5px;">🏥 HealthDastaan</span>
          </div>
          <div class="tagline">Connected Care Infrastructure</div>
        </td>
      </tr>

      <!-- 2. CONTENT AREA -->
      <tr>
        <td class="content">
          <h2 class="heading">${escapedTitle}</h2>
          <div class="greeting">Hello ${escapedRecipient},</div>
          <div class="description">
            ${messageBodyHtml}
          </div>

          ${actionBoxHtml}

          ${securityNoticeHtml || defaultSecurityNotice}
        </td>
      </tr>

      <!-- 3. FOOTER: VERIFIED LINKS & COPYRIGHT -->
      <tr>
        <td class="footer" align="center">
          <div class="footer-links">
            <a href="${frontendUrl}" class="footer-link">healthdastaan.com</a>
            <span style="color: #CBD5E1;">•</span>
            <a href="${frontendUrl}/privacy" class="footer-link">Privacy Policy</a>
            <span style="color: #CBD5E1;">•</span>
            <a href="${frontendUrl}/support" class="footer-link">Support & FAQs</a>
          </div>
          <p class="footer-copy">
            © 2026 HealthDastaan. All rights reserved.<br>
            Empowering patient health record sovereignty & interoperability across Pakistan.
          </p>
        </td>
      </tr>
    </table>
  </center>
</body>
</html>`;
}
