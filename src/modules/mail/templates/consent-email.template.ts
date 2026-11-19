import { renderBaseTemplate, escapeHtml } from './base.template';

export interface ConsentEmailOptions {
  recipientName: string;
  event: 'granted' | 'withdrawn';
  granteeName: string;
  granteeType: 'practitioner' | 'organization' | string;
  dataTypes?: string[];
  periodEnd?: string;
  withdrawnReason?: string;
  frontendUrl?: string;
}

export function renderConsentEmail(options: ConsentEmailOptions): { subject: string; html: string; text: string } {
  const {
    recipientName,
    event,
    granteeName,
    granteeType,
    dataTypes = ['all'],
    periodEnd,
    withdrawnReason,
    frontendUrl = 'https://healthdastaan.com',
  } = options;

  const isGranted = event === 'granted';
  const granteeLabel = granteeType === 'practitioner' ? 'Healthcare Practitioner' : 'Healthcare Facility';

  const subject = isGranted
    ? `HealthDastaan: Clinical Data Access Granted to ${granteeName}`
    : `HealthDastaan: Clinical Data Access Revoked for ${granteeName}`;

  const title = isGranted ? 'Clinical Access Granted' : 'Clinical Access Revoked';

  const messageBodyHtml = isGranted
    ? `You have granted temporary clinical record access to <strong>${escapeHtml(granteeName)}</strong> (${granteeLabel}). Under HealthDastaan's Zero-Trust consent policies, you maintain full sovereignty and can revoke this permission at any moment.`
    : `You have successfully revoked clinical record access for <strong>${escapeHtml(granteeName)}</strong> (${granteeLabel}). All active access sessions and temporary vector query permissions have been terminated immediately.`;

  const detailsList = isGranted
    ? `
      <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-top: 12px;">
        <tr style="border-bottom: 1px solid #E2E8F0;">
          <td style="padding: 8px 0; color: #64748B; width: 40%;">Grantee:</td>
          <td style="padding: 8px 0; font-weight: 600; color: #0F172A;">${escapeHtml(granteeName)} (${granteeLabel})</td>
        </tr>
        <tr style="border-bottom: 1px solid #E2E8F0;">
          <td style="padding: 8px 0; color: #64748B;">Data Scopes:</td>
          <td style="padding: 8px 0; font-weight: 600; color: #0F172A;">${escapeHtml(dataTypes.join(', '))}</td>
        </tr>
        ${
          periodEnd
            ? `
        <tr>
          <td style="padding: 8px 0; color: #64748B;">Access Expires:</td>
          <td style="padding: 8px 0; font-weight: 600; color: #0D9488;">${escapeHtml(periodEnd)}</td>
        </tr>`
            : ''
        }
      </table>
    `
    : `
      <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-top: 12px;">
        <tr style="border-bottom: 1px solid #E2E8F0;">
          <td style="padding: 8px 0; color: #64748B; width: 40%;">Revoked From:</td>
          <td style="padding: 8px 0; font-weight: 600; color: #0F172A;">${escapeHtml(granteeName)}</td>
        </tr>
        ${
          withdrawnReason
            ? `
        <tr>
          <td style="padding: 8px 0; color: #64748B;">Reason:</td>
          <td style="padding: 8px 0; font-weight: 600; color: #0F172A;">${escapeHtml(withdrawnReason)}</td>
        </tr>`
            : ''
        }
      </table>
    `;

  const actionBoxHtml = `
    <div style="background-color: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 18px; margin: 20px 0;">
      <div style="font-size: 14px; font-weight: 700; color: #0F172A; margin-bottom: 4px;">Consent Transaction Details</div>
      ${detailsList}
    </div>

    <div style="text-align: center; margin: 24px 0 16px;">
      <a href="${frontendUrl}/consents" style="background-color: #0D9488; color: #FFFFFF; font-size: 14px; font-weight: 700; text-decoration: none; padding: 12px 24px; border-radius: 6px; display: inline-block;">
        Manage Your Consents →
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

${
  isGranted
    ? `You have granted clinical access to ${granteeName} (${granteeLabel}). Scope: ${dataTypes.join(', ')}`
    : `You have revoked clinical access for ${granteeName}.`
}

Manage your consents: ${frontendUrl}/consents
`;

  return { subject, html, text };
}
