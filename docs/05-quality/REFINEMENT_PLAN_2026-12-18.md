# Refinement Plan — Friday 18 December 2026

> **Status:** Triage snapshot from 2026-12-08; CR-02 was approved by the supervisor on 2026-12-09. On 2026-12-09 the MUST FIX list was re-sorted for the Friday 18 December 2026 deadline; U-21 and CI-01 moved to SHOULD FIX. Item dispositions have not otherwise been re-triaged against later changes.
> **Last updated:** 2026-12-14 (updated with U1 resolution status; see [UX_HEURISTIC_REVIEW_2026-12-15.md](reports/UX_HEURISTIC_REVIEW_2026-12-15.md))
> **Scope:** Open items in `DEFECTS.md` sections 2.1–2.3 and the U4 follow-up, checked against local code snapshots whose commits matched the cached `main` refs on 2026-12-08.

## Triage summary

| Bucket | Open items |
|---|---:|
| MUST FIX by 18 December | 10 |
| SHOULD FIX | 15 |
| FYP-II | 1 |

Effort is estimated as Small (S), Medium (M), or Large (L). The open UI items below are residual cross-client or current-build findings, not a claim that the historical audit screenshots are current.

## MUST FIX by 18 December — priority order

| Priority | ID | Repository | Files / evidence | Effort | Fix idea |
|---:|---|---|---|:---:|---|
| 1 | CI-04 | Web, Admin | `healthdastaanweb/.dockerignore`; `healthdastaanadmin/.dockerignore` | S | Exclude `.env` and `env/` from both Docker build contexts while retaining explicitly safe example files. |
| 2 | G4-INFRA-01 | Backend, Web, Mobile | Backend FHIR/storage integration; Web and Mobile appointment flows; Android build/device environment | L | Complete independent live HAPI/R2 verification, Android/device checks, and the UC-13–UC-18 client walkthrough using isolated services. |
| 3 | S2-05 | Backend, Web, Mobile, Admin | Backend practitioner application endpoints; Web application page/BFF; Mobile awaiting-approval and credential upload; Admin verification | M | Run the isolated live OTP, credential upload/replacement, and administrator review cycle; record device and backend evidence. |
| 4 | S2-06 | Backend, Web, Admin | Backend organization registration/OTP; Web registration and pending page; Admin approval | M | Verify actual isolated email delivery, OTP activation, and the organization approval/login lifecycle. |
| 5 | S2-11 | Web | `src/app/doctor/page.tsx`; `src/app/org/page.tsx` and dashboard data services | S | Compare dashboard totals, empty state, and error state with authenticated synthetic backend records in an isolated environment. |
| 6 | U-17 | Admin, Mobile, Web | `healthdastaanadmin/components/identity/MoveRecordModal.tsx`; `healthdastaanmobileapp/lib/core/network/error_mapper.dart`; Web alert/error components | M | Route every user-visible failure through the bilingual catalogue; do not render raw exception or backend details. |
| 7 | U-25 | Backend, Web, Admin, Mobile | `src/modules/auth/auth.controller.ts`; `src/common/utils/envelope.util.ts`; `src/modules/consent/consent.repository.ts`; `src/modules/phr/phr.repository.ts` | M | Document and reconcile direct-auth and list envelopes plus empty-list pagination without silently breaking existing endpoint contracts. |
| 8 | U-24 | All clients | Web/Admin global focus styles; Mobile `lib/app/theme/app_theme.dart`; UI review evidence | M | Measure contrast for text and controls in both themes and verify visible keyboard focus across current client builds. |
| 9 | U-26 | Admin | `components/ui/Modal.tsx`; `components/ui/ConfirmDialog.tsx` | M | Focus Cancel when the dialog opens, contain Tab navigation, and restore focus to the opener when it closes. |
| 10 | U-27 | Mobile | `lib/features/auth/presentation/register_practitioner_screen.dart` | S | Reflow registration authority and country fields at narrow widths and test both locales and enlarged text. |

- **9–11 December:** Fix CI-04 and start isolated-service and device verification for G4-INFRA-01, S2-05, S2-06, and S2-11.
- **12–16 December:** Continue the isolated verification and work on U-17, U-25, U-24, U-26, and U-27 in parallel by repository.
- **17–18 December:** Re-run affected checks, record verification evidence and any open blockers, and review the required PR checks by Friday 18 December 2026.

The S2-05, S2-06, and S2-11 code paths are recorded as implemented in the defect ledger; their required live verifications remain open. G4-INFRA-01 covers the separate HAPI, storage, device, and appointment-flow gates, not those three checkpoints.

## SHOULD FIX

| ID | Repository | Files / evidence | Effort | Fix idea |
|---|---|---|:---:|---|
| U-01 | Web, Admin, Mobile | `src/app/globals.css`; `app/globals.css`; `lib/app/theme/app_theme.dart` | M | Agree one cross-client semantic colour-role map and align the remaining accent roles. |
| U-02 | Web, Admin, Mobile | Theme tokens and button components in all three clients | M | Align dark-mode primary and elevated-action roles while preserving approved contrast. |
| U-03 | Web, Admin, Mobile | `ThemePreference.tsx`; `hooks/useTheme.tsx`; `lib/app/theme/theme_provider.dart` | M | Persist theme preference consistently and define system-preference fallback behavior. |
| U-04 | Web, Admin, Mobile | Client layouts, font assets, `lib/app/theme/app_theme.dart`, `pubspec.yaml` | M | Complete typography and Urdu font-family mapping, then verify text scaling on devices. |
| U-05 | Web, Admin, Mobile | Shared button/card components and design-token files | M | Reconcile spacing, radius, and component-size roles while allowing platform-native layouts. |
| U-06 | Web, Admin, Mobile | Web `card.tsx`; Admin `StatCard.tsx`; Mobile `app_theme.dart` | M | Define cross-client card border and elevation roles and apply them to equivalent surfaces. |
| U-08 | Web, Admin, Mobile | `PortalLayout.tsx`; `components/layout/Sidebar.tsx`; `home_shell_screen.dart` | S | Align destination meaning, labels, and selected-state semantics without forcing identical navigation widgets. |
| U-11 | Web, Admin, Mobile | OTP, signup, password-reset, and MFA forms | M | Reconcile field guidance and recovery/resend interactions with the published auth flows. |
| U-13 | Web, Admin, Mobile | Client badge components and status mappings | M | Publish and use one localized semantic mapping for shared status values. |
| U-14 | Web, Admin, Mobile | Practitioner patient lists, Admin user table, Mobile consent list | M | Align metadata hierarchy and action/status presentation for equivalent record rows. |
| U-15 | Web, Admin, Mobile | Portal page headers, Admin verification page, Mobile home shell | M | Document consistent heading/action/filter behavior while retaining platform-specific navigation. |
| U-18 | Web, Admin, Mobile | Patient list, Admin `DataLoader`, Mobile grant-consent and doctor-profile states | M | Distinguish loading, empty, unavailable, and error states and provide a reliable retry action. |
| U-20 | Web, Admin, Mobile | Web `brand-emblem.tsx`; Admin login/sidebar; Mobile splash | S | Decide and document the product-logo/emblem asset for each placement. |
| U-21 | Admin, Mobile, Web | Client layouts, localized strings, and RTL flows | L | Full English/Urdu and RTL coverage needs coordinated changes and verification across three clients. Keep bilingual error handling and contrast checks in MUST FIX under U-17 and U-24. |
| CI-01 | Mobile | `healthdastaanmobileapp/.github/workflows/staging-deploy.yml` | S | The staging environment was removed. The artifact workflow disposition needs owner approval, so it is outside the shortened build-critical schedule. |

## FYP-II

| ID | Repository | Files / evidence | Effort | Fix idea |
|---|---|---|:---:|---|
| DEF-M5-ING | Backend | `src/modules/fhir/` | L | Design and implement inbound FHIR Bundle ingestion and idempotency as a separately approved FYP-II scope. |

## Checked dispositions

### UI findings

| ID | Disposition on current main-equivalent code | Evidence |
|---|---|---|
| U-01 | Resolved in U1 | Shared light/dark palette roles aligned across Web, Admin, and Mobile via `design-tokens.json`; high-contrast failures fixed in Web CTA, Admin dark filter pills, and Mobile buttons/FABs/dialogs. |
| U-02 | Resolved in U1 | Dark mode tokens and pre-hydration theme preference script (`hd-theme`) aligned; Mobile uses `ThemeMode.system` default and theme `Brightness` for dark asset swaps. |
| U-03 | Resolved in U1 | Web, Admin, and Mobile all default to OS system preference (`system`), persist explicit light/dark choices, and Web applies dark class before hydration. |
| U-04 | Resolved in code (device sampling pending `G4-INFRA-01`) | Bundled `PlusJakartaSans.ttf` & `NotoNastaliqUrdu-Regular.ttf` in Admin and aligned Urdu `400` weight / `36px` line-height, Mobile `latinFont` fallback for Urdu, and Web/Mobile heading/label scales. |
| U-05 | Resolved in U1 | Aligned `12px` (`--radius-hd-field`) control radii and `44px`/`48px` touch targets across Web, Admin, and Mobile (`SearchableSelect` focus ring fixed in Web). |
| U-06 | Resolved in U1 | Cards and panels use shared border (`--hd-color-border`), elevation shadow tokens (`DesignTokens.lightShadows`/`darkShadows`), and RTL-aware `PositionedDirectional` accent stripe. |
| U-07 | Resolved in code | Reduced-motion handling (`0ms`) applied across Web (`globals.css`), Admin (`globals.css`), and Mobile (`SplashScreen` `disableAnimationsOf`, `ClinicalListShimmer`). |
| U-08 | Resolved in U1 | Unified nav icons (`House`, `CalendarDays`, `FileText`), Arabic/Urdu `"ہیلتھ داستان"`, Web `"مشترکہ مریض"`, Mobile `"Health record"` tab, and cleared Mobile drawer dual `/profile` highlight. |
| U-09 | Resolved in U1 (device check pending `G4-INFRA-01`) | Minimum `44px`/`48dp` targets enforced and asserted in Playwright/widget suites (`MyConsentsScreen` Revoke button raised to `48dp`). |
| U-10 | Resolved in U1 | Fixed Admin 7 missing `<select>` accessible names (`select-name`), fixed Mobile hidden grantee validator (`FormField` error visibility), added Mobile signup password validator, and fixed Web login password field alignment inside `PasswordField`. |
| U-11 | Resolved in U1 | Masked contact targets on Mobile `VerifyOtpScreen` & `ResetPasswordScreen`, added reset-OTP resend countdown on Mobile, and added password show/hide toggle on Admin login. |
| U-12 | Resolved in code; live storage verification remains separate | Mobile upload uses the selected clinical file, not placeholder bytes (`5c146ed`); actual storage verification remains under G4. |
| U-13 | Resolved in U1 | Status badges across Web/Admin/Mobile use `StatusChip` / `AppStatusChip`, including Web `LockedChangeRequestsCard`/`CorrectionInboxPanel`, Admin `Users` verification column, and Mobile `MyConsents` access badge. |
| U-14 | Resolved in U1 | Consistent row spacing and wrap layouts (`MyConsents` RenderFlex overflow fixed; Web `PortalLayout` & Admin table contrast aligned). |
| U-15 | Resolved in U1 | Added shared `PageHeader`, `EmptyState` (with icon, next action, and Clear filters on Mobile Consents/Observations and Web Patients), and `<div>`-rooted `ErrorState` (fixing React `<p><div>` hydration errors). |
| U-16 | Resolved in code; device verification remains separate | Confirmation reason and retry behavior are recorded in Web, Admin, and Mobile. |
| U-17 | Resolved in code (`S2`/`CR-02`/`U1`) | Shared bilingual error mappers (`error-codes.json`), `requestId` error references, and `maskEmail` on Admin Users & Audit Logs (`U1`). |
| U-18 | Resolved in U1 | Added loading skeletons and retryable `ErrorState`/`AppErrorState` on Mobile `MyConsentsScreen` and Web `LockedChangeRequestsCard` / `CorrectionInboxPanel`. |
| U-19 | Resolved in code | Retry and recovery states are recorded in Web, Admin, and Mobile. |
| U-20 | Resolved & implemented in U1 | Documented placement standard in `DESIGN_SYSTEM.md`: compact `emblem` + localized wordmark in compact headers/drawers (`ExcludeSemantics` when text adjacent) and full `logo`/`logo-white` on Auth/Login/Splash/Loader/Admin Sidebar/Mobile Home. |
| U-21 | Open — Admin Urdu/RTL deferred out of U1 | Web & Mobile are bilingual English/Urdu RTL; Admin portal remains English-only by scope (`locale: en` documented as Planned). |
| U-22 | Resolved in U1 (device check pending `G4-INFRA-01`) | Normalized `Asia/Karachi` (`PKT`), 12h clock (`h:mm a`), Western numerals in Urdu dates, `"—"` missing fallbacks, and PKT conversion in Mobile `ConsentModel`/`AccessLogModel`/`GrantConsentScreen`. |
| U-23 | Resolved in code; S2-11 live verification remains open | Invented Mobile values were removed and Web/Admin use planned states or backend counts. |
| U-24 | Resolved in U1 | Automated WCAG 2.2 AA Axe contrast scans in Web (`56` route/locale/theme cases) and Admin (`26` route/theme cases), plus Mobile token & live widget contrast checks pass with zero violations. |
| U-25 | Open — Must Fix | Auth direct DTOs and list-envelope/pagination conventions in backend. |
| U-26 | Resolved in Admin `CR-02` | Focus trap, Cancel initial focus, and opener focus restoration in Admin `Modal` and `ConfirmDialog` verified by Playwright. |
| U-27 | Resolved in Mobile `C1` | Practitioner authority and country controls use separate full-width rows and wrap cleanly at 410 px. |

### Authentication, CI, and infrastructure

| ID | Current disposition |
|---|---|
| S2-01–04, S2-07–10, S2-12–22 | Code/automated test defects remain closed per the commits and evidence recorded in `DEFECTS.md` sections 2.1 and 3. |
| S2-05 | Code closed (`526c87b`); live OTP, upload/replacement, and review verification remains open. |
| S2-06 | Code closed (`526c87b`); real isolated email delivery and activation verification remains open. |
| S2-11 | Web implementation closed; live authenticated dashboard-count verification remains open. |
| DEF-M7-00 | Closed on 2026-12-08; appointment unit and database E2E coverage passed. The manual client, real HAPI, storage, and device checks remain under G4-INFRA-01. |
| CI-01 | Open — staging workflow watches `staging`, while cached branch refs contain the misspelled `stagging` and no `staging` branch. |
| CI-02, CI-03 | Resolved in code and security workflow reports; no current open finding. |
| CI-04 | Open — current Docker ignore files omit the `env/` directory, and Web also omits root `.env`. |
| CI-05 | No longer applicable on current main: the regular Playwright configuration runs synthetic smoke and identity tests and excludes the live-admin test unless `TEST_ADMIN_LIVE=1`; the CI workflow runs the regular E2E suite. |
| G4-INFRA-01 | Open — real HAPI, storage, Android/device, and interactive appointment-flow evidence remains unavailable in the latest reports. |

## Verification basis and limitations

- Local commits checked against cached `main`: Backend `b193232`, Web `c7fcd2e`, Admin `cff398b`, Mobile `cafc700`.
- The working checkouts were on `rafay`, with each `HEAD` equal to its local `main` commit. The U4 report says its review work was on `ui/u4-review`; that branch was not present in the cached refs.
- This is a source and report reconciliation, not a live-service, real-device, or accessibility certification. No remote data was refreshed.
- Release checks run for this plan are recorded in [TEST_REPORT_2026-12-08.md](reports/TEST_REPORT_2026-12-08.md); they do not close the live and manual verification items above.
