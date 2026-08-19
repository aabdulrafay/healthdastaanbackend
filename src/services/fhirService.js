const pool = require('../db/pool');

const FHIR_PATIENTS_URL = process.env.FHIR_PATIENTS_URL
  || `${(process.env.FHIR_BASE_URL || 'http://localhost:8090/fhir').replace(/\/$/, '')}/Patient?_sort=-_lastUpdated&_count=1`;

function parseDate(value) {
  return value ? new Date(value) : null;
}

async function fetchLatestPatient() {
  const response = await fetch(FHIR_PATIENTS_URL, {
    headers: { Accept: 'application/fhir+json, application/json' },
  });

  if (!response.ok) {
    throw new Error(`FHIR request failed with status ${response.status}`);
  }

  const bundle = await response.json();
  const patient = bundle.entry?.find((entry) => entry.resource?.resourceType === 'Patient')?.resource;

  if (!patient?.id) {
    return null;
  }

  return patient;
}

function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '');
}

function patientMatchesUser(patient, { phone, email }) {
  const telecom = patient.telecom || [];
  const phones = telecom
    .filter((contact) => contact.system === 'phone')
    .map((contact) => normalizePhone(contact.value));
  const emails = telecom
    .filter((contact) => contact.system === 'email')
    .map((contact) => String(contact.value || '').trim().toLowerCase());

  return phones.includes(normalizePhone(phone)) || emails.includes(String(email || '').trim().toLowerCase());
}

async function storeFhirResource(patient) {
  await pool.query(
    `INSERT INTO fhir_resources
      (resource_type, fhir_id, version_id, last_updated_at, resource, updated_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
     ON CONFLICT (resource_type, fhir_id) DO UPDATE
     SET version_id = EXCLUDED.version_id,
         last_updated_at = EXCLUDED.last_updated_at,
         resource = EXCLUDED.resource,
         updated_at = NOW()`,
    [
      patient.resourceType,
      patient.id,
      patient.meta?.versionId || null,
      parseDate(patient.meta?.lastUpdated),
      JSON.stringify(patient),
    ]
  );
}

async function syncLatestPatientForUser(userId, userIdentity) {
  try {
    const patient = await fetchLatestPatient();
    if (!patient) {
      return null;
    }

    await storeFhirResource(patient);

    if (!patientMatchesUser(patient, userIdentity)) {
      console.warn(`FHIR Patient ${patient.id} does not match user ${userId}; no link created`);
      return null;
    }

    const lastUpdated = parseDate(patient.meta?.lastUpdated);
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const patientResult = await client.query(
        `INSERT INTO patients (fhir_id, resource, fhir_last_updated_at, updated_at)
         VALUES ($1, $2::jsonb, $3, NOW())
         ON CONFLICT (fhir_id) DO UPDATE
         SET resource = EXCLUDED.resource,
             fhir_last_updated_at = EXCLUDED.fhir_last_updated_at,
             updated_at = NOW()
         RETURNING id`,
        [patient.id, JSON.stringify(patient), lastUpdated]
      );
      const localPatientId = patientResult.rows[0].id;

      await client.query(
        `INSERT INTO fhir_resources
          (resource_type, fhir_id, patient_id, version_id, last_updated_at, resource, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
         ON CONFLICT (resource_type, fhir_id) DO UPDATE
         SET patient_id = EXCLUDED.patient_id,
             version_id = EXCLUDED.version_id,
             last_updated_at = EXCLUDED.last_updated_at,
             resource = EXCLUDED.resource,
             updated_at = NOW()`,
        [
          patient.resourceType,
          patient.id,
          localPatientId,
          patient.meta?.versionId || null,
          lastUpdated,
          JSON.stringify(patient),
        ]
      );

      await client.query('UPDATE users SET patient_id = $1 WHERE id = $2', [localPatientId, userId]);
      await client.query('COMMIT');
      return { id: localPatientId, fhirId: patient.id, resource: patient };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('FHIR patient sync failed:', error.message);
    return null;
  }
}

module.exports = { syncLatestPatientForUser };