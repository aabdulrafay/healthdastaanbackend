import { renderBaseTemplate, escapeHtml } from './base.template';

export interface OrganizationEmailOptions {
  recipientName: string;
  orgName: string;
  status: 'pending' | 'verified' | 'suspended' | 'rejected' | string;
  reason?: string;
  frontendUrl?: string;
}

export function renderOrganizationEmail(options: OrganizationEmailOptions): { subject: string; html: string; text: string } {
  const {
    recipientName,
    orgName,
    status,
    reason,
    frontendUrl = 'https://healthdastaan.com',
  } = options;

  let subject = `HealthDastaan: Facility Update for ${orgName}`;
  let title = `Healthcare Facility Status: ${status.toUpperCase()}`;
  let messageBodyHtml = '';

  if (status === 'pending') {
    subject = `HealthDastaan: Facility Registration Received — ${orgName}`;
    title = 'Facility Registration Received';
    messageBodyHtml = `Thank you for registering <strong>${escapeHtml(orgName)}</strong> on the HealthDastaan Connected Care Network. Your institutional dossier and registration credentials have been submitted for administrative verification.`;
  } else if (status === 'verified') {
    subject = `HealthDastaan: Facility Approved & Verified — ${orgName} 🎉`;
    title = 'Facility Verification Approved!';
    messageBodyHtml = `Congratulations! <strong>${escapeHtml(orgName)}</strong> has been verified and granted full access to the HealthDastaan provider infrastructure. You can now onboard clinical staff, connect EHR/LIS systems, and participate in consent-based FHIR record exchanges.`;
  } else if (status === 'suspended') {
    subject = `HealthDastaan Security Notice: Facility Suspended — ${orgName}`;
    title = 'Facility Access Suspended';
    messageBodyHtml = `Access to HealthDastaan infrastructure for <strong>${escapeHtml(orgName)}</strong> has been temporarily suspended by system administration.`;
  } else {
    subject = `HealthDastaan: Facility Application Status — ${orgName}`;
    title = `Facility Status: ${status.toUpperCase()}`;
    messageBodyHtml = `The status of <strong>${escapeHtml(orgName)}</strong> has been updated to <strong>${escapeHtml(status)}</strong>.`;
  }

  const actionBoxHtml = `
    <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 18px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr style="border-bottom: 1px solid #E2E8F0;">
          <td style="padding: 6px 0; color: #64748B; width: 35%;">Organization:</td>
          <td style="padding: 6px 0; font-weight: 600; color: #0F172A;">${escapeHtml(orgName)}</td>
        </tr>
        <tr style="border-bottom: 1px solid #E2E8F0;">
          <td style="padding: 6px 0; color: #64748B;">Current Status:</td>
          <td style="padding: 6px 0; font-weight: 700; color: ${status === 'verified' ? '#0D9488' : status === 'suspended' ? '#DC2626' : '#D97706'};">${escapeHtml(status.toUpperCase())}</td>
        </tr>
        ${
          reason
            ? `
        <tr>
          <td style="padding: 6px 0; color: #64748B;">Admin Remarks:</td>
          <td style="padding: 6px 0; color: #334155;">${escapeHtml(reason)}</td>
        </tr>`
            : ''
        }
      </table>
    </div>

    <div style="text-align: center; margin: 24px 0 16px;">
      <a href="${frontendUrl}/organizations" style="background-color: #0D9488; color: #FFFFFF; font-size: 14px; font-weight: 700; text-decoration: none; padding: 12px 24px; border-radius: 6px; display: inline-block;">
        View Facility Portal →
      </a>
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

  const text = `${title}
Hello ${recipientName},

${messageBodyHtml.replace(/<[^>]+>/g, '')}
${reason ? `Admin Remarks: ${reason}` : ''}

HealthDastaan Organization Portal: ${frontendUrl}/organizations
`;

  return { subject, html, text };
}

export interface SecurityAlertEmailOptions {
  recipientName: string;
  alertTitle: string;
  alertMessage: string;
  frontendUrl?: string;
}

export function renderSecurityAlertEmail(options: SecurityAlertEmailOptions): { subject: string; html: string; text: string } {
  const {
    recipientName,
    alertTitle,
    alertMessage,
    frontendUrl = 'https://healthdastaan.com',
  } = options;

  const subject = `HealthDastaan Security Notice: ${alertTitle}`;
  const title = alertTitle;
  const messageBodyHtml = escapeHtml(alertMessage);

  const securityNoticeHtml = `
    <div style="background-color: #FEE2E2; border-left: 4px solid #EF4444; padding: 12px 16px; border-radius: 6px; font-size: 13px; color: #991B1B; line-height: 19px; margin-top: 24px;">
      <strong>Forensic Notice:</strong> If this status change was unexpected or you suspect unauthorized activity, contact the HealthDastaan Security Response Team immediately at support@healthdastaan.com.
    </div>
  `;

  const html = renderBaseTemplate({
    subject,
    title,
    recipientName,
    messageBodyHtml,
    securityNoticeHtml,
    frontendUrl,
  });

  const text = `Security Notice: ${alertTitle}
Hello ${recipientName},

${alertMessage}

If unexpected, please contact support@healthdastaan.com immediately.
`;

  return { subject, html, text };
}
