import { renderBaseTemplate, escapeHtml } from './base.template';

export interface WelcomeEmailOptions {
  recipientName: string;
  role?: string;
  frontendUrl?: string;
}

export function renderWelcomeEmail(options: WelcomeEmailOptions): { subject: string; html: string; text: string } {
  const {
    recipientName,
    role = 'patient',
    frontendUrl = 'https://healthdastaan.com',
  } = options;

  const subject = 'Welcome to HealthDastaan — Your Account is Verified';
  const title = 'Account Successfully Verified! 🎉';
  const loginUrl = `${frontendUrl}/login`;

  const isPractitioner = role === 'practitioner';

  const messageBodyHtml = isPractitioner
    ? `Congratulations! Your email address has been verified. You now have practitioner access on HealthDastaan. Your credentials and PMDC license will be reviewed by our clinical onboarding committee.`
    : `Welcome to HealthDastaan! Your personal health record is now active. You have full sovereignty and privacy control over your medical encounters, diagnostic observations, prescriptions, and clinical history.`;

  const actionBoxHtml = `
    <div style="text-align: center; margin: 32px 0 24px;">
      <a href="${loginUrl}" style="background-color: #0D9488; color: #FFFFFF; font-size: 15px; font-weight: 700; text-decoration: none; padding: 14px 28px; border-radius: 8px; display: inline-block; box-shadow: 0 2px 4px rgba(13, 148, 136, 0.2);">
        Go to Your Dashboard →
      </a>
    </div>

    <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px 20px; margin-top: 20px;">
      <div style="font-weight: 700; color: #0F172A; font-size: 14px; margin-bottom: 8px;">Key Platform Features:</div>
      <ul style="margin: 0; padding-left: 20px; color: #475569; font-size: 13px; line-height: 20px;">
        <li><strong>Longitudinal PHR:</strong> Store and track all lab results, vitals, and conditions adhering to HL7 FHIR standards.</li>
        <li><strong>Zero-Trust Consent:</strong> Grant and revoke medical record access to doctors and hospitals anytime with a single tap.</li>
        <li><strong>End-to-End Privacy:</strong> Your records are guarded by strict Row-Level Security and append-only forensic audit logging.</li>
      </ul>
    </div>
  `;

  const html = renderBaseTemplate({
    subject,
    title,
    recipientName,
    messageBodyHtml,
    actionBoxHtml,
    frontendUrl,
  });

  const text = `Welcome to HealthDastaan!
Hello ${recipientName},

Your account has been successfully verified.
Login to your account: ${loginUrl}

HealthDastaan — Empowering patient health record sovereignty.
`;

  return { subject, html, text };
}
