# Backend Validation Rules

> **Status:** Current for implemented backend rules · **Last updated:** 2026-12-12

This document describes shared validation currently implemented by the backend. The machine-readable rules are in [validation-rules.json](validation-rules.json). Client applications should mirror these rules for feedback, but the backend remains authoritative. Proposed practitioner reference mappings are not enabled until reviewed.

## Normalization and limits

| Field | Accepted input and normalization | Constraint | Error code |
|---|---|---|---|
| Pakistani mobile | `03XX-XXXXXXX`, `03XXXXXXXXX`, or `+923XXXXXXXXX`; normalize to `+923XXXXXXXXX` | Pakistani mobile numbers only; no foreign numbers | `PHONE_NUMBER_INVALID` |
| Email | Trim whitespace and lowercase | Valid email, maximum 254 characters | `EMAIL_INVALID` |
| Person name | Trim and collapse repeated spaces | 2–100 English or Urdu letters; spaces, periods, apostrophes, and hyphens allowed; digits rejected | `NAME_INVALID` |
| Date of birth | ISO date `YYYY-MM-DD` | Valid date, not in the future, no older than 120 years | `DATE_OF_BIRTH_INVALID` |
| CNIC | Remove accepted `12345-1234567-1` separators | Exactly 13 digits; no checksum is applied | `CNIC_INVALID` |
| Passport / foreign ID | Trim and uppercase | 6–9 ASCII letters or digits and an ISO 3166 alpha-2 issuing country | `PASSPORT_NUMBER_INVALID`, `COUNTRY_CODE_INVALID` |
| PMDC number | Trim and uppercase | 1–7 digits, hyphen, 1–2 letters; applied only when authority is PMDC | `PMDC_NUMBER_INVALID` |
| Consultation fee | No rounding | Whole PKR amount from 0 through 50,000; PKR only | `FEE_INVALID`, `FEE_CURRENCY_INVALID` |
| Qualification year | Four-digit integer | Current year or earlier and at least 16 years after the practitioner date of birth; a date of birth is required whenever a year is supplied | `QUALIFICATION_YEAR_INVALID` |

Contact-channel DTOs validate the selected channel and its value together. Day and night fee values and currency are validated as one pair by `getPkrFeePairErrors`; a missing night fee continues to use the existing appointment fee fallback. Practitioner registration and role-addition DTOs normalize the registration number with the selected authority and require at least one active, compatible specialization. `Other` qualifications require free text plus explicit verification-admin acceptance before approval.

## Vital observations

Recognized vital-sign observations use LOINC codes and are stored with UCUM units. Inputs outside physical validation bounds are rejected. These bounds are not clinical reference ranges and do not produce warning bands.

| Measurement (LOINC) | Accepted range | Stored unit |
|---|---:|---|
| Systolic blood pressure (`8480-6`) | 50–260 | `mm[Hg]` |
| Diastolic blood pressure (`8462-4`) | 30–160 | `mm[Hg]` |
| Blood pressure panel (`85354-9`) | Both components required; systolic must exceed diastolic | `mm[Hg]` |
| Pulse (`8867-4`) | 25–250 | `/min` |
| Body temperature (`8310-5`) | 30–45 °C. Fahrenheit is converted to °C. The stored `Cel` label is accepted on edits and soft removal. | `Cel` |
| Oxygen saturation (`59408-5`) | 50–100 | `%` |
| Glucose (`2339-0`) | 20–600 | `mg/dL` |
| Body weight (`29463-7`) | 0.5–400 | `kg` |
| Body height (`8302-2`) | 30–250 | `cm` |

Measurement time must be valid, no later than the current time, and not earlier than the patient's date of birth. Unsupported vital codes, invalid units, out-of-range values, and invalid blood-pressure pairs return structured validation errors.

## Error contract and coverage

Validation failures include an `errors` array whose entries contain `field`, `errorCode`, and `message`. The bilingual client-facing strings and client handoff status are maintained in the [error catalogue](ERROR_CATALOGUE.md) and [error-codes.json](error-codes.json).

### Client handoff

This task is backend-only; client repositories were not changed. Web, admin, and mobile owners should map each new `errorCode` to their English/Urdu localized field message and render `errors[].field` without displaying raw server `message`. Client validation should mirror the accepted formats and ranges, but must not replace backend validation.

Rule-by-rule unit tests cover accepted and rejected boundaries for phone, email, names, DOB, CNIC, passport/foreign ID, PMDC, fees, day/night fee pairs, qualification year, and vital observations. Safe additive database `CHECK` constraints and fail-closed RLS SQL are packaged in the [B6 migration review](../05-quality/reports/CR-02_MIGRATION_REVIEW.md). Migration execution awaits separate approval. Reference lists and practitioner mappings remain proposals in code and are not seeded.
