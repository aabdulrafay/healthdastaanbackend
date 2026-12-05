> ARCHIVED on 2026-12-05 – replaced by docs/02-architecture/SYSTEM.md and docs/06-operations/ENVIRONMENTS.md. Kept for history; do not use for development.

# HealthDastaan Enterprise Email System — Implementation Plan

> **System Scope**: Modular Monolith Backend (NestJS 10.4.15, Prisma 6.3.0, PostgreSQL 16 on Neon)
> **Provider**: Resend Email API (`https://api.resend.com/emails`)
> **Default Sender**: `HealthDastaan <noreply@healthdastaan.com>`
> **Target Audience**: Patients, Healthcare Practitioners, Hospital Administrators, System Admins

---

## 1. Executive Summary & Goal

The goal of this initiative is to build a **high-deliverability, resilient, and accessible transactional email engine** for HealthDastaan.

Email is the primary channel for:
1. **Critical Identity Verification**: 6-digit OTP codes for account onboarding and password recovery.
2. **Clinical Consent Notifications**: Real-time forensic alerts when doctors or hospitals access a patient's records.
3. **Institutional Governance**: Onboarding and approval notices for healthcare facilities and clinics.

Every outgoing message must follow strict **Human-Computer Interaction (HCI)** standards: clear visual hierarchy, immediate focus on primary actions, high color contrast, WCAG 2.1 compliance, and professional healthcare branding.

---

## 2. System-Wide Email Touchpoints Catalog

Following a comprehensive audit of all backend modules, the following touchpoints require email integration:

| Module | Trigger Event & Endpoint | Recipient | Email Type & Content | Priority |
|---|---|---|---|:---:|
| **Auth** | Patient Registration (`POST /v1/auth/register/patient`) | Patient | **Account Activation OTP**:<br>6-digit verification code with 10-minute expiry. | **P0** |
| **Auth** | Practitioner Registration (`POST /v1/auth/register/practitioner`) | Doctor | **Doctor Verification OTP**:<br>6-digit code + PMDC credential verification notice. | **P0** |
| **Auth** | Password Recovery (`POST /v1/auth/forgot-password`) | User | **Password Reset OTP**:<br>Security code with anti-phishing warnings. | **P0** |
| **Auth** | Successful Verification (`POST /v1/auth/verify-otp`) | User | **Welcome to HealthDastaan**:<br>Onboarding confirmation & secure PHR guidelines. | **P1** |
| **Consent** | Consent Granted (`POST /v1/consents`) | Patient & Doctor | **Clinical Access Authorization Notice**:<br>Records which doctor/hospital was granted access and duration. | **P1** |
| **Consent** | Consent Withdrawn (`POST /v1/consents/:id/withdraw`) | Doctor / Hospital | **Clinical Access Revoked Notice**:<br>Informs grantee of immediate access termination. | **P1** |
| **Organizations** | Facility Registered (`POST /v1/organizations/register`) | Hospital Admin | **Registration Acknowledged**:<br>Confirms institutional dossier is under review. | **P1** |
| **Organizations** | Verification Status Updated (`PATCH /v1/admin/organizations/:id/status`) | Hospital Admin | **Facility Status Update**:<br>Notice of verification approval, suspension, or rejection. | **P1** |
| **Admin** | User Status Mutated (`PATCH /v1/admin/users/:id/status`) | User | **Security Alert**:<br>Notice if account is suspended, blocked, or reinstated. | **P2** |
| **Appointments** | Booking Created / Rescheduled | Patient & Doctor | **Appointment Confirmation**:<br>Booking details, telehealth/clinic venue, preparation instructions. | **P2 (Future)** |

---

## 3. HCI & Email Ergonomics Design System

### 3.1 Cognitive Ergonomics (User Focus)
- **Single Dominant Action**: Verification emails place the 6-digit OTP prominently inside a dedicated box with `letter-spacing: 8px` and monospace typography so users can read or copy it in under 2 seconds without cognitive friction.
- **Inverted Pyramid Visual Flow**:
  1. **Top Identity**: Official HealthDastaan medical emblem and brand typography (establishes authenticity).
  2. **Core Message**: Clear heading and brief 1-2 sentence explanation.
  3. **Action Block**: Prominent OTP digits or primary CTA button.
  4. **Security Notice**: Clear expiry time and fraud reassurance.
  5. **Footer**: Official website link (`healthdastaan.com`) and legal copyright.

### 3.2 Visual & Healthcare Palette
- **Primary Brand Color**: `#0D9488` (Teal 600 — universally recognized in healthcare for trust, clinical safety, and calm).
- **Secondary Accent**: `#0F766E` (Deep Teal for header gradient).
- **Surface Contrast**: `#F8FAFC` (Slate 50 — clean medical backdrop).
- **Text Readability**: `#0F172A` (Slate 900 for high-contrast headings), `#475569` (Slate 600 for body copy).
- **Security Alert**: `#FEF3C7` / `#92400E` (Amber for non-alarming advisory notices).

### 3.3 Cross-Client & Mobile Compatibility
- Uses table-based HTML layout with inline CSS for 100% rendering fidelity across Gmail (Web, iOS, Android), Apple Mail, Microsoft Outlook, and Yahoo Mail.
- Fluid responsive width (`max-width: 600px`) centered with generous padding for mobile thumb taps.
- System fallback typography: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`.

---

## 4. Master Responsive HTML Email Template

Below is the production template structure meeting all specified layout requirements:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{{subject}}</title>
  <style>
    body { margin: 0; padding: 0; background-color: #F1F5F9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
    table { border-spacing: 0; }
    td { padding: 0; }
    img { border: 0; }
    .wrapper { width: 100%; table-layout: fixed; background-color: #F1F5F9; padding-bottom: 40px; }
    .main { background-color: #FFFFFF; margin: 0 auto; width: 100%; max-width: 600px; border-spacing: 0; color: #0F172A; border-radius: 12px; overflow: hidden; border: 1px solid #E2E8F0; }
    .header { background: linear-gradient(135deg, #0F766E 0%, #0D9488 100%); padding: 36px 40px; text-align: center; }
    .logo-container { margin: 0 auto 12px; width: 56px; height: 56px; background: rgba(255, 255, 255, 0.15); border-radius: 14px; text-align: center; line-height: 56px; }
    .logo-img { vertical-align: middle; width: 36px; height: 36px; }
    .brand-name { color: #FFFFFF; font-size: 24px; font-weight: 700; letter-spacing: -0.5px; margin: 0; }
    .tagline { color: #CCFBF1; font-size: 13px; font-weight: 500; margin-top: 4px; text-transform: uppercase; letter-spacing: 1px; }
    .content { padding: 40px 40px 32px 40px; }
    .heading { font-size: 20px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0; letter-spacing: -0.3px; }
    .description { font-size: 15px; line-height: 24px; color: #475569; margin: 0 0 24px 0; }
    .otp-box { background-color: #F8FAFC; border: 2px dashed #0D9488; border-radius: 10px; padding: 20px; text-align: center; margin: 28px 0; }
    .otp-code { font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; color: #0D9488; letter-spacing: 8px; margin: 0; padding-left: 8px; }
    .otp-expiry { font-size: 12px; color: #64748B; margin-top: 8px; font-weight: 500; }
    .security-notice { background-color: #FEF3C7; border-left: 4px solid #F59E0B; padding: 12px 16px; border-radius: 4px; font-size: 13px; color: #92400E; line-height: 19px; margin-bottom: 24px; }
    .footer { text-align: center; padding: 32px 40px 20px; background-color: #F8FAFC; border-top: 1px solid #E2E8F0; }
    .footer-links { margin-bottom: 12px; }
    .footer-link { font-size: 13px; color: #0D9488; text-decoration: none; font-weight: 600; margin: 0 10px; }
    .footer-copy { font-size: 12px; color: #94A3B8; line-height: 18px; margin: 0; }
  </style>
</head>
<body>
  <center class="wrapper">
    <table class="main" width="100%">
      <!-- 1. TOP LOGO FROM public/logo & HEALTHDASTAAN BRAND -->
      <tr>
        <td class="header">
          <div class="logo-container" style="background: none; width: auto; height: auto;">
            <img src="https://healthdastaan.com/public/logo/logo-white.png" alt="HealthDastaan Logo" style="height: 52px; max-width: 220px; display: inline-block; vertical-align: middle;" />
          </div>
          <h1 class="brand-name" style="margin-top: 10px;">HealthDastaan</h1>
          <div class="tagline">Connected Care Infrastructure</div>
        </td>
      </tr>

      <!-- 2. EMAIL HEADING & DESCRIPTION -->
      <tr>
        <td class="content">
          <h2 class="heading">{{title}}</h2>
          <p class="description">
            Hello {{recipientName}},<br><br>
            {{messageBody}}
          </p>

          {{#if otpCode}}
          <div class="otp-box">
            <div class="otp-code">{{otpCode}}</div>
            <div class="otp-expiry">Valid for {{expiryMinutes}} minutes • Do not share this code</div>
          </div>
          {{/if}}

          <div class="security-notice">
            <strong>Security Notice:</strong> HealthDastaan staff will never ask for your password or verification code. If you did not initiate this request, no action is needed.
          </div>
        </td>
      </tr>

      <!-- 3. FOOTER: healthdastaan.com & COPYRIGHT -->
      <tr>
        <td class="footer">
          <div class="footer-links">
            <a href="https://healthdastaan.com" class="footer-link">healthdastaan.com</a>
            <span style="color: #CBD5E1;">•</span>
            <a href="https://healthdastaan.com/privacy" class="footer-link">Privacy Policy</a>
            <span style="color: #CBD5E1;">•</span>
            <a href="https://healthdastaan.com/support" class="footer-link">Support</a>
          </div>
          <p class="footer-copy">
            © 2026 HealthDastaan. All rights reserved.<br>
            Empowering patient health record sovereignty across Pakistan.
          </p>
        </td>
      </tr>
    </table>
  </center>
</body>
</html>
```

---

## 5. Architectural & Technical Strategy

### 5.1 Independent Module Layout
Create a dedicated `MailModule` under `src/modules/mail/`:

```
src/modules/mail/
├── templates/
│   ├── base.template.ts           # Master HTML wrapper with brand logo, styling & copyright footer
│   ├── otp-email.template.ts      # Template for Account Activation & Password Reset OTPs
│   ├── welcome-email.template.ts  # Template for User Onboarding confirmation
│   ├── consent-email.template.ts  # Template for Clinical Data Access Grant/Revocation notices
│   └── index.ts                   # Templates barrel export
├── mail.service.ts                # Resend HTTP integration with retries, timeout & fail-safe guard
├── mail.service.spec.ts           # Unit tests covering success, rate-limiting & network errors
└── mail.module.ts                 # Exported MailService for dependency injection across modules
```

### 5.2 Zero-Crash / Fail-Safe Guarantee
Email delivery is an external network dependency. **An email provider outage must never abort a database transaction or fail user registration.**
- All calls to `mailService.sendEmail(...)` run with non-blocking error handling (`try/catch`).
- If Resend returns an error or times out (5 seconds), the error is logged to Pino (`this.logger.warn(...)`), but the user's account creation or password reset token creation completes successfully.

### 5.3 Configuration & Secrets
Environment variables configured via Zod in `src/config/env.validation.ts` and `src/config/configuration.ts`:
- `EMAIL_API_KEY`: Resend API key (e.g., `re_bXZkN9...`)
- `EMAIL_FROM`: Sender string (e.g., `HealthDastaan <noreply@healthdastaan.com>`)
- `FRONTEND_URL`: Web portal domain (default: `https://healthdastaan.com`)

---

## 6. Phased Implementation Roadmap

```mermaid
flowchart LR
    P1["Phase 1: MailModule & Template Engine"] --> P2["Phase 2: Auth Module OTP Delivery"]
    P2 --> P3["Phase 3: Consent & Org Notifications"]
    P3 --> P4["Phase 4: Automated Testing & Verification"]
```

### Phase 1: MailModule Foundation
1. Add `EMAIL_API_KEY` and `EMAIL_FROM` to `src/config/configuration.ts` and `src/config/env.validation.ts`.
2. Create `src/modules/mail/` with `MailService` calling Resend API (`POST https://api.resend.com/emails`).
3. Build the responsive template engine (`base.template.ts`, `otp-email.template.ts`).
4. Register `MailModule` in `AppModule`.

### Phase 2: Auth Module Integration
1. Inject `MailService` into `AuthService`.
2. Connect email sending to:
   - `registerPatient()`: Dispatches activation OTP email if email provided.
   - `registerPractitioner()`: Dispatches practitioner verification OTP email.
   - `forgotPassword()`: Dispatches password reset OTP email.
3. Keep the development logger as a fallback for local testing without internet access.

### Phase 3: Consent & Organizations Integration
1. Inject `MailService` into `ConsentService`:
   - Send notification to patient when a doctor/hospital is granted access.
   - Send notification when consent is revoked.
2. Inject `MailService` into `OrganizationsService`:
   - Send confirmation email when a hospital registers.
   - Send approval/status update email when administrator updates organization status.

### Phase 4: Verification & Automated Testing
1. Unit tests: `mail.service.spec.ts` testing Resend API calls, timeout handling, and payload formatting.
2. Verify all existing 23 unit test suites pass (`npm test`).
3. Run linter (`npm run lint`) and TypeScript compilation (`npm run build`).

---

## 7. Open Questions / Decisions for User

1. **Email Templates Engine**: We will use a lightweight, zero-dependency TypeScript template function (safe string interpolation with HTML escaping) to avoid adding heavy template libraries like handlebars.
2. **Consent Notifications**: Should consent notifications be dispatched immediately on every grant/withdrawal, or should patients have a toggle in their notification preferences? (Recommended: Enable by default for safety).
