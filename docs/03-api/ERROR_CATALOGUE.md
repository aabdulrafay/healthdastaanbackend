# API error catalogue

> **Status:** Current standard · **Last updated:** 2026-12-06

Every standard HTTP error has this envelope.

```json
{
  "statusCode": 400,
  "errorCode": "BAD_REQUEST",
  "message": "Validation failed",
  "requestId": "3a7b98d2-4e92-4a7b-89fc-1b2c3d4e5f6a"
}
```

Clients map `errorCode` to their English/Urdu message bundle. Treat raw `message` as diagnostic data and never render it or derive a code or field name from it. Use HTTP status for recovery, and show a request reference only when it is available and safe. The BFF preserves status, code and request ID for clients. A network failure without an envelope uses the localized generic error. Retry idempotent reads safely. For a mutation with an uncertain result, refresh or check its outcome before resubmitting.

## Registry

34 named entries. Current codes follow source paths. Filter and framework mappings cover built-in branches and all [Auth flows](../01-requirements/AUTH_FLOWS.md#auth-error-and-state-contract) states implemented on the server. The [JSON registry](error-codes.json) uses the same entries.

| Code | HTTP | Availability | Meaning | When | English | Urdu | Client action |
|---|---:|---|---|---|---|---|---|
| `BAD_REQUEST` | 400 | current | Request could not be accepted | DTO, UUID or multipart validation, domain input rejection, or Prisma P2003 | Check your entries and try again. | اپنی درج کردہ معلومات دیکھیں اور دوبارہ کوشش کریں۔ | Inline on the form with a field error only when the field is known. Otherwise show an alert. |
| `UNAUTHORIZED` | 401 | current | Authentication failed | JWT guard, missing or invalid token, or legacy auth rejection | We could not verify your sign-in. Try again. | ہم آپ کے سائن اِن کی تصدیق نہیں کر سکے۔ دوبارہ کوشش کریں۔ | Inline on Sign in. On protected screens use the approved refresh flow once, then redirect to Sign in if it fails. |
| `FORBIDDEN` | 403 | current | Action denied | Role guard, ownership or consent check, or account or portal restriction | You do not have access to this action. | آپ کو اس کارروائی کی اجازت نہیں ہے۔ | Show Access denied with a return route. Keep the current session when only one action is denied. |
| `NOT_FOUND` | 404 | current | Requested resource unavailable | Missing route or record, access concealed as missing, or Prisma P2025 | This item is unavailable. | یہ چیز دستیاب نہیں ہے۔ | Show an inline alert or page state with Return to list. |
| `METHOD_NOT_ALLOWED` | 405 | filter mapping | Method unavailable | Filter mapping for an HTTP 405 exception | This action is unavailable. | یہ کارروائی دستیاب نہیں ہے۔ | Show an alert and offer navigation back. |
| `CONFLICT` | 409 | current | Conflicting state | Duplicate, stale state, or Prisma P2002 | We could not complete this request. Review the details and try again. | درخواست مکمل نہیں ہو سکی۔ تفصیلات دیکھ کر دوبارہ کوشش کریں۔ | Inline on forms. Refresh the affected item for state conflicts. |
| `UNPROCESSABLE_ENTITY` | 422 | filter mapping | Request cannot be processed | Filter mapping for an HTTP 422 exception | Check your entries and try again. | اپنی درج کردہ معلومات دیکھیں اور دوبارہ کوشش کریں۔ | Show an inline form error. |
| `TOO_MANY_REQUESTS` | 429 | current | Too many requests | Nest throttler or other HTTP 429 using the default filter mapping | Wait a moment before trying again. | دوبارہ کوشش کرنے سے پہلے کچھ دیر انتظار کریں۔ | Show an inline alert. Respect Retry-After when present. |
| `INTERNAL_SERVER_ERROR` | 500 | current | Unexpected service error | Unhandled exception, misconfiguration, or explicit HTTP 500 | Something went wrong. Try again in a moment. | کچھ گڑبڑ ہوئی۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔ | Show ErrorState with safe Retry and request reference when available. |
| `NOT_IMPLEMENTED` | 501 | filter mapping | Operation unavailable | Filter mapping for an HTTP 501 exception | This action is unavailable. | یہ کارروائی دستیاب نہیں ہے۔ | Show an alert and offer navigation back. Known planned features use the planned state. |
| `BAD_GATEWAY` | 502 | filter mapping | Upstream response failed | Filter mapping for an HTTP 502 exception | The service is temporarily unavailable. Try again shortly. | سروس عارضی طور پر دستیاب نہیں ہے۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔ | Show ErrorState with safe Retry. |
| `SERVICE_UNAVAILABLE` | 503 | current | Service temporarily unavailable | Dependency failure or explicit HTTP 503 | The service is temporarily unavailable. Try again shortly. | سروس عارضی طور پر دستیاب نہیں ہے۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔ | Show ErrorState with safe Retry. |
| `DATABASE_ERROR` | 400 | current | Database request failed | Fallback for a known Prisma error beyond P2002, P2025 and P2003 | We could not complete this request. Try again later. | درخواست مکمل نہیں ہو سکی۔ بعد میں دوبارہ کوشش کریں۔ | Show an alert with the request reference. Preserve input. |
| `PAYLOAD_TOO_LARGE` | 413 | framework mapping | Upload exceeds transport limit | Nest multipart adapter maps a file-size limit exception and sets the error title | Choose a smaller file and try again. | چھوٹی فائل منتخب کریں اور دوبارہ کوشش کریں۔ | Show inline below FileUpload with the documented size limit. |
| `PRACTITIONER_NOT_APPROVED` | 403 | current | Doctor approval unavailable | Login, role checks or profile access for a pending or rejected doctor | Your doctor access is unavailable. Check your application status. | ڈاکٹر کی حیثیت سے رسائی دستیاب نہیں ہے۔ اپنی درخواست کی حیثیت دیکھیں۔ | Redirect to the approval status screen only when supported by verified flow context. Otherwise show an inline alert. |
| `REJECTION_REASON_REQUIRED` | 400 | current | Rejection reason missing | Admin submits a doctor rejection without a nonblank reason | Enter a reason for rejecting this application. | درخواست مسترد کرنے کی وجہ درج کریں۔ | Show inline beneath Reason in ConfirmDialog. |
| `USER_NOT_VERIFIED` | 400 | current | Account verification incomplete | Admin attempts approval when the doctor account is not active | The applicant must verify their account before you can approve it. | منظوری سے پہلے درخواست گزار کو اپنے اکاؤنٹ کی تصدیق کرنی ہوگی۔ | Show an inline alert in the application review. |
| `DECISION_ALREADY_RECORDED` | 409 | current | Application decision already recorded | Doctor review is no longer pending or a competing decision won | A decision has already been recorded. Refresh to see it. | فیصلہ پہلے ہی درج ہو چکا ہے۔ اسے دیکھنے کے لیے صفحہ تازہ کریں۔ | Show an alert and refetch the application. |
| `INVALID_STATUS_TRANSITION` | 400 | current | Invalid workflow status transition | Revoking, resubmitting, or deleting a resource outside an allowed state | This action is not valid for the current status. | یہ کارروائی موجودہ حیثیت کے لیے درست نہیں ہے۔ | Refresh the record to check its latest status before trying again. |
| `REGISTRATION_CONFLICT` | 409 | current | Registration conflict | Legacy signup detects conflicting account or identifier details | We could not complete registration with these details. | ان معلومات کے ساتھ رجسٹریشن مکمل نہیں ہو سکی۔ | Show an inline signup error with a Sign in link. |
| `DUPLICATE_REGISTRATION_NUMBER` | 409 | current | Professional registration number conflicts | Doctor signup or role addition finds a matching professional registration | Check your registration number and try again. | اپنا رجسٹریشن نمبر دیکھیں اور دوبارہ کوشش کریں۔ | Show inline on the registration-number field. |
| `ACCOUNT_EXISTS` | 409 | current | Registration needs a different path | Legacy doctor signup conflicts with an existing contact | We could not complete registration with these details. | ان معلومات کے ساتھ رجسٹریشن مکمل نہیں ہو سکی۔ | Show an inline signup error and a Sign in link. Offer role addition after authentication. |
| `PENDING_VERIFICATION` | 403 | current | Contact verification incomplete | Known legacy account is pending contact verification | Verify your contact details to continue. | جاری رکھنے کے لیے اپنی رابطے کی معلومات کی تصدیق کریں۔ | Redirect to Verify code when the server supplies a valid challenge. |
| `PRACTITIONER_REJECTED` | 403 | current | Doctor application rejected | Verified applicant tries to open the doctor portal after rejection | Your doctor application was rejected. View the decision for details. | آپ کی ڈاکٹر کی درخواست نامنظور ہوئی ہے۔ تفصیلات کے لیے فیصلہ دیکھیں۔ | Redirect to the verified applicant's Application status screen. |
| `ORGANIZATION_PENDING` | 403 | current | Facility approval incomplete | A valid sign-in targets a facility awaiting approval | Your clinic or hospital is awaiting approval. | آپ کے کلینک یا ہسپتال کی منظوری کا انتظار ہے۔ | Redirect to the facility's Approval status screen when authorized. |
| `ACCOUNT_SUSPENDED` | 403 | current | Account suspended or blocked | Verified credentials belong to a suspended or blocked account | Your account is suspended. Contact support for help. | آپ کا اکاؤنٹ معطل ہے۔ مدد کے لیے معاونت سے رابطہ کریں۔ | Show an inline Sign in alert with Contact support. |
| `ACCOUNT_LOCKED` | 403 | current | Account locked | Verified credentials belong to a locked account | Your account is locked. Contact support for help. | آپ کا اکاؤنٹ مقفل ہے۔ مدد کے لیے معاونت سے رابطہ کریں۔ | Show an inline Sign in alert with Contact support. |
| `MFA_REQUIRED` | 403 | current | More verification needed | Password accepted and verified flow requires factor setup or challenge | Complete the security check to continue. | جاری رکھنے کے لیے حفاظتی تصدیق مکمل کریں۔ | Redirect to Set up verification or Verify sign-in according to the server challenge. |
| `MFA_INVALID` | 401 | current | Verification factor rejected | Factor or challenge is invalid, expired or reused | We could not verify this code. Try again. | ہم اس کوڈ کی تصدیق نہیں کر سکے۔ دوبارہ کوشش کریں۔ | Show inline on Verify sign-in. Restart the challenge when necessary. |
| `INVALID_CREDENTIALS` | 401 | current | Sign-in credentials rejected | Identifier unknown or password incorrect | Check your sign-in details and try again. | سائن اِن کی معلومات دیکھیں اور دوبارہ کوشش کریں۔ | Show an inline Sign in error without identifying the failing field. |
| `OTP_INVALID` | 400 | current | Verification code rejected | Wrong, unknown or used code, or challenge binding invalid | Check the verification code and try again. | تصدیقی کوڈ دیکھیں اور دوبارہ کوشش کریں۔ | Show inline below the verification code. |
| `OTP_EXPIRED` | 400 | current | Verification code expired | Challenge no longer valid | This code has expired. Request a new code. | اس کوڈ کی مدت ختم ہو گئی ہے۔ نیا کوڈ منگوائیں۔ | Show inline with Resend code or Restart when eligible. |
| `RATE_LIMITED` | 429 | current | Requests temporarily limited | Throttle, resend cooldown or attempt limit reached | Wait before trying again. | دوبارہ کوشش کرنے سے پہلے انتظار کریں۔ | Show inline and honor Retry-After or the server cooldown. |
| `WRONG_PORTAL` | 403 | current | Portal unavailable for the account | Valid credentials for an active account with no eligible role for this portal | Use the portal for your account to sign in. | سائن اِن کے لیے اپنے اکاؤنٹ کا پورٹل استعمال کریں۔ | Use optional top-level `destination` (`mobile` or `admin`) to show the matching route. If absent, show the localized wrong-portal state. |

## Runtime mapping and compatibility

- The [global filter](../../src/common/filters/global-exception.filter.ts) first maps the HTTP status (`400`, `401`, `403`, `404`, `405`, `409`, `413`, `422`, `429`, `500`, `501`, `502`, `503`). An explicit string `errorCode` in the catalogued code set wins; otherwise a string `error` matching a catalogued code (after uppercasing and replacing whitespace with underscores) may override the status mapping. Unknown exceptions map to `INTERNAL_SERVER_ERROR` without leaking stack traces or internal details in production. Unavailable request IDs may be emitted as `unknown`.
- Auth endpoints (`/v1/auth/*` and `/v1/organizations/register`) map HTTP 429 throttles and cooldowns to `RATE_LIMITED` and emit `Retry-After` when `retryAfterSeconds` is present. Other routes emit `TOO_MANY_REQUESTS` by default.
- MFA attempt-limit responses include `retryAfterSeconds` and `Retry-After`. An MFA route throttle may supply `Retry-After` alone.
- Explicit auth and doctor-application codes come from [AuthService](../../src/modules/auth/auth.service.ts), [JwtAuthGuard](../../src/common/guards/jwt-auth.guard.ts), [MfaVerifiedGuard](../../src/common/guards/mfa-verified.guard.ts), and [PractitionersService](../../src/modules/practitioners/practitioners.service.ts). Review codes come from [AdminService](../../src/modules/admin/admin.service.ts).
- Pending and rejected doctors receive distinct status metadata: rejected portal logins emit `PRACTITIONER_REJECTED` (with `rejectionReason` and a limited `applicationToken`), while pending portal logins emit `PRACTITIONER_NOT_APPROVED` (with `practitionerStatus` and a limited `applicationToken`).
