# HealthDastaan design system

> **Status:** Current standard · **Last updated:** 2026-12-24

## Phase 2 UX refinement

The web and admin focus outline uses the shared 2px width and offset. Flutter surface containers interpolate from surface to muted surface at 25% intervals. The clinical card stripe starts and ends one corner radius from the edge.

Applies to the HealthDastaan mobile, web and admin clients. See [UX standards](../01-requirements/UX_STANDARDS.md) for copy and interaction rules and [UI defects](../05-quality/DEFECTS.md#22-cross-client-ui-audit) for adoption gaps found in code.

## Brand

| Element | Standard |
|---|---|
| Name | HealthDastaan in English, ہیلتھ داستان in Urdu. Use the same spelling in headings, sign-in and navigation. |
| Logo | Reuse `logo.png` (light panels) and `logo-white.png` (dark panels or dark navigation sidebars) across web/admin `public/` and mobile `assets/images/`. Use the full wordmark logo on Login, Auth cards, Mobile Splash, Mobile Home header, Admin Sidebar, and Admin `PageLoader`. Keep aspect ratio and at least 8 units of clear space. |
| Emblem | Use `emblem.png` (light) and `emblem-white.png` (dark) alongside localized wordmark text (`HealthDastaan` / `ہیلتھ داستان`) in compact/collapsed headers and Web/Mobile navigation drawers. Set `aria-hidden="true"` / omit duplicate semantics when adjacent wordmark text is visible; keep “HealthDastaan” as the accessible name on standalone home links. |
| Tone | Clear, calm and respectful. Use short sentences and familiar clinical terms. |

## Clinical Vitality palette

| Role | Light | Dark |
|---|---|---|
| primary | #002654 | #8DA8DE |
| primary-foreground | #FFFFFF | #002654 |
| secondary | #006B5F | #9CEFDF |
| secondary-foreground | #FFFFFF | #003831 |
| accent | #9CEFDF | #005047 |
| accent-foreground | #003831 | #9CEFDF |
| background | #F7F9FF | #0B131E |
| surface | #FFFFFF | #111C2A |
| surface-muted | #EDF4FF | #162436 |
| border | #737781 | #8D929D |
| text-primary | #121D27 | #F1F5F9 |
| text-secondary | #434750 | #CBD5E1 |
| text-disabled | #565D68 | #A0AAB8 |
| focus-ring | #006B5F | #9CEFDF |
| success | #00613F | #9CEAC8 |
| success-background | #DBF5E9 | #12382A |
| warning | #744100 | #FFE09A |
| warning-background | #FEF3C7 | #48310D |
| danger | #93000A | #FFDAD6 |
| danger-background | #FFDAD6 | #541C24 |
| info | #0B3C78 | #ABC7FE |
| info-background | #D7E3FF | #1F3D6B |
| destructive-fill | #93000A | #FFDAD6 |
| destructive-foreground | #FFFFFF | #541C24 |

Use primary and secondary with their corresponding foregrounds on filled actions. Use accent for selected surfaces and its dedicated foreground for content. Use status foregrounds on their matching backgrounds for chips and alerts, or directly on the three neutral surfaces. Use the destructive pair for filled destructive actions. Keep visible focus rings separated from filled controls by a neutral 2-unit gap. Keep hover and pressed affordances visible with borders, underlines or elevation so text pairings stay within this matrix.

### WCAG 2.2 AA contrast

Ratios use sRGB relative luminance and `(Llighter + 0.05) / (Ldarker + 0.05)`. All approved text pairs meet 4.5:1 at normal size, including placeholders/disabled text (`text-disabled`), links (`primary` / `secondary`), tooltips (`primary-foreground` on `primary` or `text-primary` on `surface-muted`), chips/badges, and banners. Focus rings (`focus-ring` with a 2-unit neutral offset) and borders (`border`) meet 3:1. Ratios are rounded for display after testing against the unrounded thresholds. [WCAG 2.2 contrast](https://www.w3.org/TR/WCAG22/#distinguishable)

| Foreground | Background | Minimum | Light | Dark |
|---|---|---:|---:|---:|
| text-primary | background | 4.5:1 | 16.21:1 | 17.02:1 |
| text-primary | surface | 4.5:1 | 17.06:1 | 15.67:1 |
| text-primary | surface-muted | 4.5:1 | 15.43:1 | 14.31:1 |
| text-secondary | background | 4.5:1 | 8.84:1 | 12.56:1 |
| text-secondary | surface | 4.5:1 | 9.31:1 | 11.56:1 |
| text-secondary | surface-muted | 4.5:1 | 8.42:1 | 10.56:1 |
| text-disabled | background | 4.5:1 | 6.31:1 | 7.94:1 |
| text-disabled | surface | 4.5:1 | 6.64:1 | 7.31:1 |
| text-disabled | surface-muted | 4.5:1 | 6.01:1 | 6.67:1 |
| primary | background | 4.5:1 | 14.20:1 | 7.80:1 |
| primary | surface | 4.5:1 | 14.94:1 | 7.18:1 |
| primary | surface-muted | 4.5:1 | 13.51:1 | 6.56:1 |
| secondary | background | 4.5:1 | 6.10:1 | 14.05:1 |
| secondary | surface | 4.5:1 | 6.43:1 | 12.94:1 |
| secondary | surface-muted | 4.5:1 | 5.81:1 | 11.81:1 |
| success | background | 4.5:1 | 7.17:1 | 13.33:1 |
| success | surface | 4.5:1 | 7.55:1 | 12.27:1 |
| success | surface-muted | 4.5:1 | 6.83:1 | 11.21:1 |
| warning | background | 4.5:1 | 7.98:1 | 14.55:1 |
| warning | surface | 4.5:1 | 8.40:1 | 13.39:1 |
| warning | surface-muted | 4.5:1 | 7.60:1 | 12.23:1 |
| danger | background | 4.5:1 | 8.89:1 | 14.43:1 |
| danger | surface | 4.5:1 | 9.35:1 | 13.28:1 |
| danger | surface-muted | 4.5:1 | 8.46:1 | 12.13:1 |
| info | background | 4.5:1 | 10.33:1 | 10.95:1 |
| info | surface | 4.5:1 | 10.87:1 | 10.08:1 |
| info | surface-muted | 4.5:1 | 9.83:1 | 9.20:1 |
| border | background | 3.0:1 | 4.26:1 | 5.98:1 |
| border | surface | 3.0:1 | 4.48:1 | 5.50:1 |
| border | surface-muted | 3.0:1 | 4.05:1 | 5.02:1 |
| focus-ring | background | 3.0:1 | 6.10:1 | 14.05:1 |
| focus-ring | surface | 3.0:1 | 6.43:1 | 12.94:1 |
| focus-ring | surface-muted | 3.0:1 | 5.81:1 | 11.81:1 |
| primary-foreground | primary | 4.5:1 | 14.94:1 | 6.25:1 |
| secondary-foreground | secondary | 4.5:1 | 6.43:1 | 9.83:1 |
| accent-foreground | accent | 4.5:1 | 9.83:1 | 7.07:1 |
| text-primary | accent | 4.5:1 | 12.86:1 | 8.56:1 |
| destructive-foreground | destructive-fill | 4.5:1 | 9.35:1 | 10.36:1 |
| success | success-background | 4.5:1 | 6.56:1 | 9.24:1 |
| warning | warning-background | 4.5:1 | 7.55:1 | 9.52:1 |
| danger | danger-background | 4.5:1 | 7.24:1 | 10.36:1 |
| info | info-background | 4.5:1 | 8.45:1 | 6.36:1 |

## Typography and layout

Bundle Plus Jakarta Sans for Latin and Noto Nastaliq Urdu for Urdu locally. These are CSS px equivalents on web/admin and logical units on mobile. Nastaliq uses weight 400 and the roomier line heights below. Allow wrapped labels and flexible heights.

| Role | Size | Latin line height | Latin weight | Urdu line height |
|---|---:|---:|---:|---:|
| display | 48 | 56 | 800 | 80 |
| h1 | 32 | 40 | 700 | 60 |
| h2 | 24 | 32 | 700 | 48 |
| h3 | 20 | 28 | 600 | 40 |
| body | 16 | 24 | 400 | 36 |
| body-small | 14 | 20 | 400 | 32 |
| caption | 12 | 16 | 400 | 28 |
| label | 14 | 20 | 600 | 32 |

| Token group | Standard |
|---|---|
| Spacing | 0, 4, 8, 12, 16, 20, 24, 28, 32, 40, 48, 56, 64. Use 8 within compact controls, 16 between fields, 24 between groups and 32 between sections. |
| Radius | 0 flat, 4 small, 8 medium, 12 controls, 16 cards and dialogs, pill for chips. |
| Elevation | None for canvas, raised 0/1/4 for cards, floating 0/4/16 for menus, overlay 0/12/32 for dialogs (x/y/blur). Mode-specific shadow colours are in the tokens. |
| Web/admin breakpoints | 640 sm, 768 md, 1024 lg, 1280 xl, all min-width CSS px. Use a drawer below lg and a persistent sidebar from lg. |
| Motion | 120 ms control feedback, 200 ms transitions, 300 ms modal entry. Use cubic-bezier(0.2, 0, 0, 1). Reduced motion uses 0 ms and static skeletons. |
| Touch and focus | At least 48 dp mobile and 44 CSS px web/admin. Use a 2-unit focus ring with a 2-unit neutral offset. |

Map [design tokens](design-tokens.json) to CSS custom properties and Tailwind `@theme` aliases in web/admin. In Flutter, map Material fields into `ThemeData` and app-specific roles into a `ThemeExtension`. Shadow hex is CSS RGBA order and must be converted to Dart ARGB. Respect OS preference until a user explicitly chooses a theme and preserve the choice.

## Icon mapping

Web/admin use Lucide. Mobile keeps Material Icons to avoid adding a dependency. Use 24-unit navigation icons and 20-unit inline action icons. Give icon-only controls localized accessible names.

| Meaning | Lucide | Material |
|---|---|---|
| Home | House | home_outlined |
| Health record | FileText | description_outlined |
| Consent and access | ShieldCheck | verified_user_outlined |
| Shared patients | Users | group_outlined |
| Appointments | CalendarDays | calendar_month_outlined |
| Profile | UserRound | person_outline |
| Settings | Settings | settings_outlined |
| Search | Search | search |
| Add | Plus | add |
| Back / next | ChevronLeft / ChevronRight | arrow_back_ios_new / arrow_forward_ios |
| Edit / remove | Pencil / Trash2 | edit_outlined / delete_outline |
| Upload / retry | Upload / RotateCw | file_upload_outlined / refresh |
| Success / warning / error / info | CircleCheck / TriangleAlert / CircleX / Info | check_circle_outline / warning_amber / error_outline / info_outline |
| Show / hide password | Eye / EyeOff | visibility_outlined / visibility_off_outlined |
| Close / overflow | X / Ellipsis | close / more_horiz |

## Components

| Component | Anatomy and behavior | States |
|---|---|---|
| Button | Verb label, optional leading icon. Primary uses primary fill, secondary uses secondary fill, outline uses border, ghost uses transparent surface, destructive uses destructive fill. Small 44 web/48 mobile, medium 48, large 56 minimum height. | Default, hover where available, focus, pressed, disabled and loading. Preserve width and accessible label while busy. Block repeated submission. |
| TextField | Label above control, required marker with accessible text, optional hint and field-level error below. | Empty, filled, focused, read-only, disabled, invalid. Validate on blur and submit. |
| Select | Same field anatomy, selected label and directional indicator. Keep a native or accessible keyboard-operable menu. | Closed, open, selected, disabled, invalid, options loading/empty. |
| DatePicker | Localized label, text entry or calendar, selection preview and clear action for optional dates. | Empty, focused, selected, invalid, out of range, disabled. Preserve date-only values. |
| OTP input | One semantic input with optional visual slots. Support paste, OS autofill and Western digits. Use the challenge length and show resend eligibility. | Empty, partial, verifying, invalid, expired, resend cooldown. |
| PasswordField | TextField with named show/hide control and visible strength or policy hint on creation/reset. Allow password managers and paste. | Hidden, revealed, invalid, busy and disabled. |
| FileUpload | Label, accessible pick button, optional desktop drop zone, supported types and sizes, filename, progress and remove/retry actions. | Idle, drag over, uploading, uploaded, rejected type/size, failed and retrying. Use endpoint limits. |
| Card | Surface, optional heading, content and action area. Use one accessible interactive target for a fully linked card. | Default, selected or actionable focus/pressed, placeholder, error. |
| StatusChip | Semantic foreground/background pair, localized label, optional redundant icon. | Map by domain and value. Use info styling and “Unknown status” / “نامعلوم حیثیت” for unknown values. |
| Table/List row | Labelled columns and semantic headers at wide widths. Stack labelled fields on narrow layouts and keep row actions discoverable. | Default, focus, selected, disabled, loading, empty and error. Preserve reading order and meaningful sort announcements. |
| PageHeader | One title, optional short subtitle and primary action. Stack on narrow widths. | Default, action pending or gated. |
| EmptyState | Icon, one sentence, next action when available. Distinguish initial empty from filtered results. | Empty, filtered empty or planned. |
| ErrorState | Catalogue copy, Retry when safe, optional request reference. Retain existing content and filters where safe. | Recoverable, access denied or persistent error. |
| LoadingSkeleton | Static or gently animated placeholders matching the content layout and one accessible loading announcement. | Initial load, refresh with existing data retained where appropriate, reduced motion. |
| ConfirmDialog | Labelled title and consequence, safe Cancel, verb confirmation and a required reason when applicable. Trap and restore focus and initially focus the safe action for irreversible actions. | Open, invalid reason, submitting and failed with reason preserved. |
| Toast/Alert | Short localized message, status icon, optional action. Use live announcements and persistent alerts for errors requiring action. | Success, info, warning, danger, dismissed. |
| Tabs | Labelled tab list and panel association. Use visual selected marker and arrow-key movement on web/admin. | Default, selected, focused, disabled. |
| Navigation | Mobile uses safe-area bottom tabs for top-level destinations. Web/admin use header plus start-side sidebar/drawer for authenticated portals. Public web uses a header. | Current, focus, collapsed, expanded and role-filtered. Preserve route state and mirror directional controls in Urdu. |

## Status chips

Match API values exactly. The FHIR wire value `entered-in-error` maps to the same chip as the application enum `entered_in_error`. Proposed appointment values follow the schema. Their inclusion does not enable appointments. [Prisma schema](../../prisma/schema.prisma)

| Domain | Value | Colour role | English | Urdu |
|---|---|---|---|---|
| Consent status | active | success | Active | فعال |
| Consent status | withdrawn | danger | Withdrawn | واپس لی گئی |
| Consent status | expired | warning | Expired | مدت ختم |
| Consent access | read | info | View only | صرف دیکھنے کی اجازت |
| Consent access | write | warning | Edit access | ترمیم کی اجازت |
| Doctor verification | pending | warning | Awaiting approval | منظوری کا انتظار |
| Doctor verification | approved | success | Approved | منظور شدہ |
| Doctor verification | rejected | danger | Rejected | نامنظور |
| Clinic/Hospital status | pending | warning | Awaiting approval | منظوری کا انتظار |
| Clinic/Hospital status | verified | success | Verified | تصدیق شدہ |
| Clinic/Hospital status | suspended | danger | Suspended | معطل |
| Clinic/Hospital status | rejected | danger | Rejected | نامنظور |
| User status | pending_verification | warning | Awaiting verification | تصدیق کا انتظار |
| User status | active | success | Active | فعال |
| User status | suspended | danger | Suspended | معطل |
| User status | locked | danger | Locked | مقفل |
| User status | pending | warning | Pending | زیرِ التوا |
| User status | blocked | danger | Blocked | بند |
| Record verification | unconfirmed | warning | Unconfirmed | غیر تصدیق شدہ |
| Record verification | provisional | warning | Provisional | عارضی |
| Record verification | differential | info | Possible diagnosis | ممکنہ تشخیص |
| Record verification | confirmed | success | Confirmed | تصدیق شدہ |
| Record verification | refuted | danger | Ruled out | مسترد شدہ |
| Record verification | entered_in_error | danger | Entered in error | غلطی سے درج |
| Appointment status | proposed | info | Proposed | تجویز کردہ |
| Appointment status | pending | warning | Pending | زیرِ التوا |
| Appointment status | booked | success | Booked | وقت طے ہے |
| Appointment status | arrived | info | Arrived | پہنچ گئے |
| Appointment status | fulfilled | success | Completed | مکمل |
| Appointment status | cancelled | danger | Cancelled | منسوخ |
| Appointment status | noshow | warning | Did not attend | حاضر نہیں ہوئے |
| Appointment status | entered_in_error | danger | Entered in error | غلطی سے درج |
| Sync status | pending | warning | Waiting to sync | ہم وقت سازی کا انتظار |
| Sync status | processing | info | Syncing | ہم وقت سازی جاری ہے |
| Sync status | synced | success | Synced | ہم وقت سازی مکمل |
| Sync status | failed | danger | Sync failed | ہم وقت سازی ناکام |
