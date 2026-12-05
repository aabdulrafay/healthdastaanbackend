> ARCHIVED on 2026-12-05 – replaced by docs/03-api/guides/FHIR.md and docs/02-architecture/INTEROPERABILITY.md. Kept for history; do not use for development.

# HealthDastaan Backend — FHIR R4 Interoperability APIs

This specification details the FHIR R4 interoperability endpoints available under `/v1/fhir`. All endpoints adhere strictly to the HL7 FHIR Release 4 specification and return raw FHIR JSON with `Content-Type: application/fhir+json` (or `application/json` where appropriate).

External standard EHR systems and our central HAPI FHIR server (`https://fhir.healthdastaan.com/`) interface with the platform via these endpoints.

---

## 1. FHIR Health Probe

Checks both local FHIR subsystem readiness and connectivity with the external HAPI FHIR server.

- **Method**: `GET`
- **Path**: `/v1/fhir/health`
- **Auth**: None (Public probe)
- **Response Status**: `200 OK`

### Response Payload
```json
{
  "status": "UP",
  "hapiFhir": {
    "status": "UP",
    "endpoint": "https://fhir.healthdastaan.com/fhir"
  },
  "timestamp": "2026-11-17T14:30:00.000Z"
}
```

---

## 2. Patient `$everything` Bundle

Exports the complete longitudinal medical record of a patient as a standard FHIR R4 `Bundle` of type `searchset`.

- **Method**: `GET`
- **Path**: `/v1/fhir/patients/:id/$everything`
- **Headers**:
  - `Authorization: Bearer <JWT>`
- **Response Content-Type**: `application/fhir+json; charset=utf-8`
- **Consent Security**:
  - If caller is the **Patient**: Access is granted immediately (self-access).
  - If caller is a **Practitioner** or **Organization**: Access is permitted ONLY if an active `Consent` record exists for the patient and caller in `consents` table covering category `all` (or clinical categories).
  - Unauthorized access results in `403 Forbidden` (`FORBIDDEN_CLINICAL_ACCESS`).

### Example Response Payload
```json
{
  "resourceType": "Bundle",
  "id": "bundle-0c2f82c0-82a1-432d-8ae4-0b15b49d414a",
  "type": "searchset",
  "total": 4,
  "entry": [
    {
      "fullUrl": "urn:uuid:0c2f82c0-82a1-432d-8ae4-0b15b49d414a",
      "resource": {
        "resourceType": "Patient",
        "id": "0c2f82c0-82a1-432d-8ae4-0b15b49d414a",
        "identifier": [
          {
            "system": "http://healthdastaan.gov.pk/identifiers/cnic",
            "value": "42101-1234567-1"
          }
        ],
        "name": [
          {
            "use": "official",
            "text": "Fatima Noor",
            "family": "Noor",
            "given": ["Fatima"]
          }
        ],
        "gender": "female",
        "birthDate": "1994-06-15"
      }
    },
    {
      "fullUrl": "urn:uuid:b2e3a19b-6101-443b-821e-d2bb75806c99",
      "resource": {
        "resourceType": "Observation",
        "id": "b2e3a19b-6101-443b-821e-d2bb75806c99",
        "status": "final",
        "category": [
          {
            "coding": [
              {
                "system": "http://terminology.hl7.org/CodeSystem/observation-category",
                "code": "vital-signs",
                "display": "Vital Signs"
              }
            ]
          }
        ],
        "code": {
          "coding": [
            {
              "system": "http://loinc.org",
              "code": "85354-9",
              "display": "Blood pressure panel with all children optional"
            }
          ]
        },
        "subject": {
          "reference": "Patient/0c2f82c0-82a1-432d-8ae4-0b15b49d414a"
        },
        "effectiveDateTime": "2026-11-17T10:00:00.000Z",
        "component": [
          {
            "code": {
              "coding": [
                {
                  "system": "http://loinc.org",
                  "code": "8480-6",
                  "display": "Systolic blood pressure"
                }
              ]
            },
            "valueQuantity": {
              "value": 120,
              "unit": "mmHg",
              "system": "http://unitsofmeasure.org",
              "code": "mm[Hg]"
            }
          },
          {
            "code": {
              "coding": [
                {
                  "system": "http://loinc.org",
                  "code": "8462-4",
                  "display": "Diastolic blood pressure"
                }
              ]
            },
            "valueQuantity": {
              "value": 80,
              "unit": "mmHg",
              "system": "http://unitsofmeasure.org",
              "code": "mm[Hg]"
            }
          }
        ]
      }
    }
  ]
}
```

---

## 3. Retrieve Single FHIR Resource

Fetches a specific FHIR R4 resource by its FHIR resource type and UUID.

- **Method**: `GET`
- **Path**: `/v1/fhir/:resourceType/:id`
- **Parameters**:
  - `resourceType`: `Patient`, `Observation`, `Encounter`, `Condition`, `DocumentReference`.
  - `id`: Target resource UUID.
- **Headers**:
  - `Authorization: Bearer <JWT>`
- **Response Content-Type**: `application/fhir+json; charset=utf-8`
- **Response Status**: `200 OK` (or `404 Not Found` if missing)

---

## 4. Sync Patient to HAPI FHIR Server

Synchronizes all clinical resources for the given patient directly to the centralized HAPI FHIR server at `https://fhir.healthdastaan.com/`.

- **Method**: `POST`
- **Path**: `/v1/fhir/patients/:id/sync`
- **Headers**:
  - `Authorization: Bearer <JWT>`
- **Query Parameters**:
  - `organizationId` (optional): If syncing in an organization context.
- **Response Status**: `200 OK`

### Example Response Payload
```json
{
  "synced": true,
  "patientId": "0c2f82c0-82a1-432d-8ae4-0b15b49d414a",
  "resourceCount": 5,
  "targetServer": "https://fhir.healthdastaan.com/fhir"
}
```

---

## 5. Security & Error Matrix

| HTTP Code | Error Code | Description | Cause |
|---|---|---|---|
| `401` | `UNAUTHORIZED` | Authentication required | Missing or expired JWT Bearer token |
| `403` | `FORBIDDEN_CLINICAL_ACCESS` | Access denied by consent policy | Practitioner or organization lacks an active patient consent record |
| `404` | `NOT_FOUND` | Resource not found | Given `resourceType` / `id` combination does not exist |
| `502` | `BAD_GATEWAY` | External HAPI FHIR unreachable | Downstream connectivity issue with `https://fhir.healthdastaan.com` |
