# HealthDastaan UX standards

> **Status:** Current standard · **Last updated:** 2026-12-24

Apply these rules to patient and doctor mobile flows, doctor and facility web portals, and admin tools. Use the [design system](../02-architecture/DESIGN_SYSTEM.md) for component details and the [error catalogue](../03-api/ERROR_CATALOGUE.md) for localized API errors.

## Multi-step forms

Show the current step and total. Validate visible controls before advancing and retain answers on Back. Keep server errors with the relevant field. Use plain-language data permissions while retaining their clinical scope identifiers.

## Voice and terminology

Use short, respectful sentences in sentence case. Name the outcome and the next step. Use familiar patient-facing language and reserve clinical or technical vocabulary for workflows where it is necessary. Start action labels with a verb, for example “Save contact”, “Withdraw consent” and “Try again”. Use the same concept label in navigation, headings, dialogs and announcements. Domain terminology and definitions are in the [project glossary](../00-project/GLOSSARY.md).

| Concept | English | Urdu |
|---|---|---|
| Practitioner | Doctor | ڈاکٹر |
| Organization | Clinic/Hospital | کلینک یا ہسپتال |
| PHR | Health record | صحت کا ریکارڈ |
| Consent | Consent | رضامندی |
| Patients shared by consent | Shared patients | وہ مریض جنہوں نے رسائی دی ہے |
| Consent access log | Access history | رسائی کی تاریخ |
| Emergency contacts | Emergency contacts | ہنگامی رابطے |
| Appointment | Appointment | ملاقات کا وقت |

## Formats

| Value | Rule |
|---|---|
| Date | Use day, abbreviated month and year, for example `05 Dec 2026`. Localize month names in Urdu. Keep date-only values independent of timezone shifts. |
| Time | Use a 12-hour clock, for example `9:30 PM`. Convert timestamps to Asia/Karachi for Pakistan workflows and show the timezone for appointments, audit times and cross-zone workflows. |
| Currency | Show Pakistani rupees as `Rs 1,500` in English and `1,500 روپے` in Urdu. Obtain amounts from the API. |
| Phone | Accept or display a permitted full value as `+92 3XX XXXXXXX`. Mask in lists, for example `+92 3XX XXXXX67`. |
| CNIC | Use `XXXXX-XXXXXXX-X` as the mask pattern. After save, reveal only the final digits, for example `XXXXX-XXXXXXX-3`. Preserve stricter server-supplied masks. |
| Numbers | Use Western digits `0–9` in both locales. Isolate phone, CNIC, OTP and UUID runs left to right inside Urdu text. |

## Forms and feedback

- Use one column and place persistent labels above fields. Mark required fields in text for assistive technology. Put hints and field errors beneath the relevant control.
- Validate on blur and on submit. Client checks guide entry and backend validation governs acceptance. Announce submission errors and focus the first invalid field or linked summary. Preserve input on failure. Disable submission and indicate progress while sending.
- Confirm destructive actions in a dialog that names the action and outcome. Require a nonblank reason to withdraw, reject, suspend, cancel, merge, undo a merge or revoke. Preserve the reason if submission fails. The server remains authoritative for permission, business rules and audit.

| State | Required behavior |
|---|---|
| Loading | Use a skeleton matching the layout with an accessible loading announcement. Use a static skeleton with reduced motion. |
| Empty | Show an icon, one sentence and the next available action. For filtered lists offer Clear filters when appropriate. |
| Error | Show a localized catalogue message and Retry where safe. Keep existing filters and input. Use persistent inline errors for issues requiring action. |
| Success | Show a short localized toast after confirmed success. Update the visible result and keep personal details out of the toast. |
| Planned | Use “Planned – not available yet” / “منصوبے میں شامل ہے، ابھی دستیاب نہیں”. Hide unavailable actions or explain their status. Use genuine API data and show an empty or unavailable state when data is missing. |

## Accessibility and localization

- Meet WCAG 2.1 AA. Use at least 4.5:1 for normal text, 3:1 for qualifying large text and 3:1 for essential component boundaries and indicators. Match the approved contrast pairs in the design system. [WCAG 2.1](https://www.w3.org/TR/WCAG21/)
- Provide visible focus, logical tab order and full keyboard operation on web/admin, including dialogs, tabs, tables and menus. On Flutter, set explicit `Semantics` labels, roles and selected or busy states for custom controls. Announce errors and successes through appropriate live regions or semantics.
- Use targets of at least 48 dp on mobile and 44 CSS px on web/admin. Support 130% text scaling without clipping or hiding controls. Also verify WCAG resize and reflow independently, including 200% text resizing on web.
- Localize every user-facing string in English and Urdu, including help, labels, validation, status, announcements and accessibility names. Use locale-aware pluralization and rearrange interpolated words through message templates.
- Set document or widget direction from the locale. Use logical start/end positioning, mirror the sidebar and directional navigation icons, and retain the orientation of neutral icons, logos and data identifiers. Preserve meaningful keyboard/screen-reader order. Test both locales in both themes.

## Privacy

Mask CNIC and phone in list rows, search suggestions and exports governed by the list view. Keep clinical data and identifiers out of toasts, logs and page titles. Keep clinical data out of browser storage, including local/session storage, IndexedDB and persistent service-worker caches. Web and admin keep authentication in server-side BFF sessions with HttpOnly cookies. Mobile keeps tokens in secure storage. Protected views render only the data the current user is authorized to see.
