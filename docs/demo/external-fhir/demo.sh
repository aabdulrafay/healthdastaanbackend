#!/usr/bin/env bash
# HealthDastaan External FHIR R4 API Viva Demo (Synthetic Test Data Only)
# Flow: OAuth2 client_credentials token -> POST Observation -> GET Observation -> Withdraw Consent -> GET returns 403

set -euo pipefail

BASE_URL="${BASE_URL:-https://api.healthdastaan.com/v1}"
CLIENT_ID="${CLIENT_ID:?Set CLIENT_ID (from /org/nodes)}"
CLIENT_SECRET="${CLIENT_SECRET:?Set CLIENT_SECRET (one-time secret)}"
PATIENT_ID="${PATIENT_ID:?Set test PATIENT_ID}"
PATIENT_TOKEN="${PATIENT_TOKEN:?Set test patient JWT token}"
CONSENT_ID="${CONSENT_ID:?Set active write+read CONSENT_ID}"

echo "1) Requesting OAuth2 client_credentials token..."
TOKEN_RES=$(curl -sS -X POST "$BASE_URL/auth/client-credentials" \
  -H "Content-Type: application/json" \
  -d "{\"clientId\":\"$CLIENT_ID\",\"clientSecret\":\"$CLIENT_SECRET\"}")
API_TOKEN=$(echo "$TOKEN_RES" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); process.stdout.write(d.access_token || '');")
echo "Token acquired (length=${#API_TOKEN})"

echo "2) Submitting FHIR R4 Observation (Heart Rate)..."
OBS_RES=$(curl -sS -X POST "$BASE_URL/fhir/Observation" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/fhir+json" \
  -d "{
    \"resourceType\": \"Observation\",
    \"status\": \"final\",
    \"category\": [{\"coding\": [{\"system\": \"http://terminology.hl7.org/CodeSystem/observation-category\", \"code\": \"vital-signs\"}]}],
    \"code\": {\"coding\": [{\"system\": \"http://loinc.org\", \"code\": \"8867-4\", \"display\": \"Heart rate\"}]},
    \"subject\": {\"reference\": \"Patient/$PATIENT_ID\"},
    \"valueQuantity\": {\"value\": 76, \"unit\": \"beats/min\", \"system\": \"http://unitsofmeasure.org\", \"code\": \"/min\"}
  }")
OBS_ID=$(echo "$OBS_RES" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); process.stdout.write(d.id || '');")
echo "Created Observation/$OBS_ID"

echo "3) Reading back Observation/$OBS_ID..."
curl -sS "$BASE_URL/fhir/Observation/$OBS_ID" \
  -H "Authorization: Bearer $API_TOKEN" | head -c 400
echo ""

echo "4) Patient revoking consent $CONSENT_ID..."
curl -sS -X POST "$BASE_URL/consents/$CONSENT_ID/withdraw" \
  -H "Authorization: Bearer $PATIENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"reason\":\"Demo consent revocation\"}" >/dev/null
echo "Consent revoked."

echo "5) Reading Observation/$OBS_ID after revocation (expecting HTTP 403)..."
HTTP_CODE=$(curl -sS -o /tmp/revoked_res.json -w "%{http_code}" "$BASE_URL/fhir/Observation/$OBS_ID" \
  -H "Authorization: Bearer $API_TOKEN")
echo "HTTP Status: $HTTP_CODE"
cat /tmp/revoked_res.json
echo ""
