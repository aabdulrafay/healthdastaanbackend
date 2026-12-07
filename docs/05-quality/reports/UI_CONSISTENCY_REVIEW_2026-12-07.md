# UI consistency review — 2026-12-07

> Status: Browser review with documented coverage limits | Last updated: 2026-12-08

The review ran on 8 December in Asia/Karachi. The filename retains the requested report date. Chromium used loopback servers and synthetic responses. No production accounts or backend writes were used. Web and Admin captures used a 1280 × 900 CSS px viewport. Flutter used a 410 × 870 CSS px viewport. Reference [design system](../../02-architecture/DESIGN_SYSTEM.md), [UX standards](../../01-requirements/UX_STANDARDS.md) and [error catalogue](../../03-api/ERROR_CATALOGUE.md).

## Findings

| Screen | App | Deviation | Severity | Fixed (yes/no) |
| --- | --- | --- | --- | --- |
| Login and registration | Web | Sign-in and registration used Practitioner, Organization and “Hospital / Clinic join”. The visible actions and headings now use Doctor and Clinic/Hospital in English and Urdu. [English login](ui-review/web-current-login-en-light.png), [Urdu Doctor registration](ui-review/web-current-doctor-registration-ur-dark.png), [Urdu Clinic/Hospital registration](ui-review/web-current-facility-registration-ur-dark.png). | Low | Yes |
| Login validation and forgot password | Web | The plus sign in the Urdu phone example appeared on the wrong side. Example phone numbers now use the shared display format and both identifiers are isolated left to right in Urdu. Validation remains below each control, with visible focus on the first invalid field. [Before](ui-review/web-before-identifiers-ur-dark.png), [validation](ui-review/web-current-validation-ur-dark.png), [forgot password](ui-review/web-current-forgot-password-ur-light.png). | Medium | Yes |
| Shared patient detail | Web | The medications heading remained English on an Urdu page. It now uses the localized heading and count. [Before](ui-review/web-before-medications-ur-dark.png), [after](ui-review/web-current-detail-ur-dark.png). | Low | Yes |
| Destructive API-client confirmation | Web | Both the safe action and Revoke displayed the same Urdu label. The safe action now says “Go back” in Urdu. Escape dismissed the dialog in all four variants. [Before](ui-review/web-before-confirmation-ur-dark.png), [after](ui-review/web-current-confirmation-ur-dark.png). | Medium | Yes |
| MFA challenge | Admin | Verification, recovery-code and start-over buttons touched. The action group now uses shared compact spacing and wraps on narrow screens. [Before](ui-review/admin-before-mfa-actions-en-dark.png), [after](ui-review/admin-mfa-en-dark.png). | Low | Yes |
| Destructive user-block confirmation | Admin | Keyboard focus stayed outside the dialog when it opened and Tab moved outside the modal in both themes. The dialog showed the action, consequence and reason field. Tracked as U-26 under the cross-client U-24 focus work. [Dark](ui-review/admin-confirmation-en-dark.png), [light](ui-review/admin-confirmation-en-light.png). | High | No |
| Login and Doctor registration | Flutter web | Patient and Doctor registration links used different colour roles. Sign-in and Doctor registration copy also used Practitioner. The links now share the secondary role, and the visible copy follows Doctor terminology in both locales. [Cached dark login](ui-review/mobile-login-en-dark.png), [current dark login](ui-review/mobile-current-login-en-dark.png), [Doctor registration](ui-review/mobile-current-doctor-registration-en-light.png). | Medium | Yes |
| Login localization | Flutter web | The account-creation prompt still displays English inside Urdu sign-in. Track the remaining hard-coded strings across mobile flows under U-21. [Urdu validation](ui-review/mobile-current-validation-ur-dark.png). | High | No |
| Appointment list, detail and booking | Flutter web | Urdu showed reversed time ranges and broke the PKT timestamp in the booking sheet. Clocks and the timezone now stay together in left-to-right spans with Western digits and AM/PM. The appointment date stays localized. [Before](ui-review/mobile-before-clock-order-ur-light.png), [Urdu list](ui-review/mobile-current-list-ur-light.png), [Urdu booking](ui-review/mobile-current-booking-ur-dark.png), [English booking](ui-review/mobile-current-booking-en-dark.png). | Medium | Yes |
| Registration reflow | Flutter web | The country selector truncated its selected label at a 410 CSS px viewport. Tracked as U-27 for registration reflow and text scaling. [Registration](ui-review/mobile-current-doctor-registration-en-light.png). | High | No |
| Login errors | Web, Admin, Flutter web | All three clients displayed the same English catalogue copy for synthetic `INVALID_CREDENTIALS`. Web and Flutter also showed the same Urdu equivalent. Admin visibly mapped `MFA_INVALID` during the challenge. [Web](ui-review/web-current-login-error-en-light.png), [Urdu web](ui-review/web-current-login-error-ur-dark.png), [Urdu mobile](ui-review/mobile-current-login-error-ur-light.png), [Admin login error](ui-review/admin-login-error-en-dark.png), [Admin MFA error](ui-review/admin-mfa-error-en-dark.png). | — | No |
| OTP and validation | Web, Admin, Flutter web | Web and Flutter had six-digit verification inputs, and Admin had a six-digit authenticator challenge. Browser and Flutter validation evidence applies to the synthetic routes used. Public Admin registration and forgot-password do not apply to the staff portal. [Web OTP](ui-review/web-current-otp-ur-dark.png), [Admin MFA](ui-review/admin-mfa-en-light.png), [Flutter OTP](ui-review/mobile-current-otp-en-light.png). | — | No |
| Dashboard, list, detail, empty and error | Web, Admin, Flutter web | Synthetic fixtures exercised the visible states. Web used localized consent access chips and a mirrored Urdu sidebar. Admin used the account status chip and displayed an obscured phone number. Flutter used a Booked chip, a cancellation reason and PKR appointment fees. [Web list](ui-review/web-current-list-ur-dark.png), [web retry](ui-review/web-current-error-ur-dark.png), [Admin list](ui-review/admin-list-en-dark.png), [Admin retry](ui-review/admin-error-en-dark.png), [mobile appointments](ui-review/mobile-current-list-en-light.png). | — | No |
| Doctor schedule | Web | The current web route renders the planned state. The review verified that state in four variants. Schedule editing and schedule-specific time formats are outside the active web route. [Urdu schedule](ui-review/web-current-schedule-ur-dark.png). | — | No |

## Coverage and verification

- **Web** — All requested browser states were captured in English and Urdu in both themes, including the planned schedule screen. The final Playwright suite also ran 360px reflow and automated accessibility checks.
- **Admin** — English captures cover login, MFA challenge, invalid MFA, validation, dashboard, list, detail, empty and error states and a destructive confirmation in both themes. Urdu has no selectable Admin locale (U-21). Staff forgot-password and public registration are outside the Admin portal.
- **Flutter web** — The screenshots include public authentication screens, patient dashboard, appointment list, Doctor detail, empty appointments, booking and reason-required cancellation. The sign-in banner provides the verified Flutter error state. The Doctor profile request was still displaying its loading state after the injected failure, so that error screen is unverified.
- The captures show the shared light and dark surfaces, status colours, field errors and button states. The Web suite exercised focus and reflow, while the Admin keyboard probe reproduced U-26. A screenshot alone provides no contrast or accessibility certification. Real devices, assistive technology, live OTP delivery and persistent mutations remain outside this verification.

### Screenshot coverage

[Screenshot directory](ui-review/). A listed variant means the state was captured in that language and theme. The booking capture stops before submission.

| Screen | Web | Admin | Flutter web |
| --- | --- | --- | --- |
| Login | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| OTP / MFA challenge | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| Forgot password | EN and UR, both themes | N/A | EN and UR, both themes |
| Doctor registration | EN and UR, both themes | N/A | EN and UR, both themes |
| Clinic/Hospital registration | EN and UR, both themes | N/A | N/A |
| Dashboard | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| List with status chips | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| Detail | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| Form validation | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| Empty state | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| Error state | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| Catalogue sign-in error | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| Destructive confirmation | EN and UR, both themes | EN light, EN dark | EN and UR, both themes |
| Appointment booking | N/A | N/A | EN and UR, both themes |
| Schedule (planned state) | EN and UR, both themes | N/A | N/A |

| Client | Lint / analyzer | Typecheck | Unit or widget tests | Browser suite | Build |
| --- | --- | --- | --- | --- | --- |
| Web | Passed | Passed | 82 passed | 32 passed in Chromium | Passed |
| Admin | Passed | Passed | 69 passed | 21 synthetic tests passed in Chromium | Passed |
| Flutter web | Passed | Included in analyzer | 134 passed | See screenshot coverage | Passed |

The client changes are on `ui/u4-review` in each client. Web and Admin verification used the locally restored dependencies permitted by the package manifests. The tracked lockfiles were preserved. Browser suites used a temporary loopback configuration and the installed Chromium executable.
