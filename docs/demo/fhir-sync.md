# HAPI FHIR Sync Evidence (`NFR-03`)

> **Last updated:** 2026-12-25 · **Target HAPI Endpoint:** `https://fhir.healthdastaan.com/fhir`

## 1. Outbox & Sync Architecture
- Every clinical write (`Observation`, `Condition`, `AllergyIntolerance`, `MedicationStatement`, `DocumentReference`, `Encounter`, `Patient`) atomically inserts/updates a `fhir_sync_outbox` record via `queueFhirSyncInTx()` inside the same database transaction.
- `FhirService` polls due outbox rows every 15 seconds using PostgreSQL `FOR UPDATE SKIP LOCKED` (`claimPendingOutboxBatch`).
- Successful `PUT /<resourceType>/<id>` calls persist a versioned snapshot in `fhir_resources` and mark `status = 'synced'`, `syncedAt = <timestamp>`.
- Failed calls increment `attempts`, compute exponential backoff (`min(300000, 1000 * 2^attempts)` ms), store sanitized `lastError` (max 1000 chars), and mark `status = 'failed'` when `attempts >= maxAttempts` (5).

## 2. Live Probe & Outbox Verification (2026-12-25)
- **Live HAPI Metadata Probe:** `GET https://fhir.healthdastaan.com/fhir/metadata` returned **HTTP 404 Not Found** at the time of verification (2026-12-25T06:00Z).
- **Outbox Retry & Failure Recording (`fhir_sync_outbox`, non-PII):**
  - Total outbox rows recorded: `33` (`status: "failed"`, `attempts: 5`, `lastError: "HAPI FHIR PUT failed (HTTP 404)"`).
  - Sample recent outbox records (IDs and timestamps only, no personal data):
    - `d6e2e099-cf46-41d8-a14a-724f68eaa432` · `Observation` (`903fda82-c1b7-49bc-8bdf-d1c914a20bd2`) · `status: failed` · `attempts: 5` · `createdAt: 2026-12-23T09:09:32.586Z`
    - `f4dfbdfd-3f62-4e44-b874-f9d1584c58d4` · `Observation` (`1ed4288c-ede0-4ccf-9080-768602774c90`) · `status: failed` · `attempts: 5` · `createdAt: 2026-12-23T09:08:15.075Z`
    - `baf93ff5-2218-454e-9025-493a0b1b4e16` · `Patient` (`e9d65dd6-e011-4aaa-9853-c9ce00083727`) · `status: failed` · `attempts: 5` · `createdAt: 2026-12-23T07:49:31.363Z`
    - `0f525b41-f1a4-418f-ac79-0be7c5712694` · `Condition` (`c3c7391c-b995-4e00-9b6a-0a27add074b9`) · `status: failed` · `attempts: 5` · `createdAt: 2026-12-23T07:49:27.322Z`

## 3. Viva Demo Check Script
```bash
# Check live HAPI health via backend (admin token required)
curl -sS https://api.healthdastaan.com/v1/fhir/health \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# Direct HAPI metadata check
curl -i https://fhir.healthdastaan.com/fhir/metadata
```
