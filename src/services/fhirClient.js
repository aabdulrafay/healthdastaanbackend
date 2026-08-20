const pool = require('../db/pool');

/**
 * Get FHIR server base URL from env
 */
function getFhirBaseUrl() {
  const url = process.env.FHIR_BASE_URL || 'http://localhost:8080/fhir';
  return url.replace(/\/+$/, '');
}

/**
 * Search HAPI FHIR R4 server for Patient by CNIC identifier
 * GET /fhir/Patient?identifier=<CNIC>
 */
async function searchPatientByIdentifier(cnic) {
  const baseUrl = getFhirBaseUrl();
  const searchUrl = `${baseUrl}/Patient?identifier=${encodeURIComponent(cnic)}`;

  try {
    const response = await fetch(searchUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/fhir+json, application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`FHIR server search error: HTTP ${response.status} ${response.statusText}`);
    }

    const bundle = await response.json();
    if (!bundle || bundle.resourceType !== 'Bundle' || !Array.isArray(bundle.entry)) {
      return [];
    }

    return bundle.entry
      .filter((e) => e.resource && e.resource.resourceType === 'Patient')
      .map((e) => e.resource);
  } catch (error) {
    console.error(`FHIR search error for CNIC ${cnic}:`, error.message);
    throw new Error(`FHIR service error: ${error.message}`);
  }
}

/**
 * Create a new Patient resource on HAPI FHIR R4 server
 * POST /fhir/Patient
 */
async function createFhirPatient(patientData) {
  const baseUrl = getFhirBaseUrl();
  const createUrl = `${baseUrl}/Patient`;

  const fhirPatientResource = {
    resourceType: 'Patient',
    identifier: [
      {
        system: 'https://myseha.pk/cnic',
        value: patientData.cnic,
      },
    ],
    name: [
      {
        use: 'official',
        family: patientData.lastName || '',
        given: patientData.firstName ? [patientData.firstName] : [],
      },
    ],
    telecom: [
      ...(patientData.phone ? [{ system: 'phone', value: patientData.phone }] : []),
      ...(patientData.email ? [{ system: 'email', value: patientData.email }] : []),
    ],
    gender: patientData.gender || 'unknown',
    ...(patientData.dateOfBirth ? { birthDate: patientData.dateOfBirth } : {}),
    ...(patientData.address ? { address: [{ text: patientData.address }] } : {}),
  };

  try {
    const response = await fetch(createUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/fhir+json',
        'Accept': 'application/fhir+json, application/json',
      },
      body: JSON.stringify(fhirPatientResource),
    });

    if (!response.ok) {
      throw new Error(`FHIR server create error: HTTP ${response.status} ${response.statusText}`);
    }

    const createdResource = await response.json();
    return createdResource;
  } catch (error) {
    console.error('FHIR patient creation error:', error.message);
    throw new Error(`FHIR patient creation failed: ${error.message}`);
  }
}

/**
 * Helper extractor functions for FHIR Patient resources
 */
function extractGivenName(resource) {
  if (!resource || !Array.isArray(resource.name) || resource.name.length === 0) return null;
  const nameObj = resource.name[0];
  if (Array.isArray(nameObj.given) && nameObj.given.length > 0) {
    return nameObj.given.join(' ');
  }
  return null;
}

function extractFamilyName(resource) {
  if (!resource || !Array.isArray(resource.name) || resource.name.length === 0) return null;
  return resource.name[0].family || null;
}

function extractBirthDate(resource) {
  if (!resource || !resource.birthDate) return null;
  return resource.birthDate;
}

function extractGender(resource) {
  if (!resource || !resource.gender) return null;
  return resource.gender;
}

function extractTelecom(resource, system) {
  if (!resource || !Array.isArray(resource.telecom)) return null;
  const match = resource.telecom.find((t) => t.system === system && t.value);
  return match ? match.value : null;
}

function extractAddress(resource) {
  if (!resource || !Array.isArray(resource.address) || resource.address.length === 0) return null;
  const addr = resource.address[0];
  if (addr.text) return addr.text;
  if (Array.isArray(addr.line) && addr.line.length > 0) return addr.line.join(', ');
  return null;
}

function extractLastUpdated(resource) {
  if (!resource || !resource.meta || !resource.meta.lastUpdated) return null;
  const parsed = new Date(resource.meta.lastUpdated);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Core CNIC-based FHIR matching logic for registration
 * Resolves or creates patients table row and returns it
 */
async function resolvePatientByCnic(dbClient, cnic, details) {
  const normalizedCnic = cnic.trim();
  const matchedResources = await searchPatientByIdentifier(normalizedCnic);

  let patientRow;

  if (matchedResources.length === 0) {
    // Case A: Zero results (Flow 1, app_only)
    const createdFhirPatient = await createFhirPatient({
      cnic: normalizedCnic,
      firstName: details.firstName,
      lastName: details.lastName,
      dateOfBirth: details.dateOfBirth,
      gender: details.gender,
      phone: details.phone,
      email: details.email,
      address: details.address,
    });

    const fhirId = createdFhirPatient.id || null;
    const firstName = details.firstName || extractGivenName(createdFhirPatient);
    const lastName = details.lastName || extractFamilyName(createdFhirPatient);
    const dateOfBirth = details.dateOfBirth || extractBirthDate(createdFhirPatient);
    const gender = details.gender || extractGender(createdFhirPatient);
    const phone = details.phone || extractTelecom(createdFhirPatient, 'phone');
    const email = details.email || extractTelecom(createdFhirPatient, 'email');
    const address = details.address || extractAddress(createdFhirPatient);

    const insertQuery = `
      INSERT INTO patients (
        national_id, fhir_id, first_name, last_name, date_of_birth, gender, phone, email, address, registration_type
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'app_only')
      RETURNING *
    `;
    const res = await dbClient.query(insertQuery, [
      normalizedCnic,
      fhirId,
      firstName,
      lastName,
      dateOfBirth,
      gender,
      phone,
      email,
      address,
    ]);
    patientRow = res.rows[0];

    if (fhirId) {
      const sourceUpdated = extractLastUpdated(createdFhirPatient);
      await dbClient.query(
        'INSERT INTO patient_fhir_links (patient_id, fhir_id, source_updated_at) VALUES ($1, $2, $3)',
        [patientRow.id, String(fhirId), sourceUpdated]
      );
    }
  } else if (matchedResources.length === 1) {
    // Case B: Exactly 1 result (Flow 2, hospital_linked)
    const resource = matchedResources[0];
    const fhirId = String(resource.id);
    const firstName = extractGivenName(resource) || details.firstName || null;
    const lastName = extractFamilyName(resource) || details.lastName || null;
    const dateOfBirth = extractBirthDate(resource) || details.dateOfBirth || null;
    const gender = extractGender(resource) || details.gender || null;
    const phone = extractTelecom(resource, 'phone') || details.phone || null;
    const email = extractTelecom(resource, 'email') || details.email || null;
    const address = extractAddress(resource) || details.address || null;

    const insertQuery = `
      INSERT INTO patients (
        national_id, fhir_id, first_name, last_name, date_of_birth, gender, phone, email, address, registration_type
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'hospital_linked')
      RETURNING *
    `;
    const res = await dbClient.query(insertQuery, [
      normalizedCnic,
      fhirId,
      firstName,
      lastName,
      dateOfBirth,
      gender,
      phone,
      email,
      address,
    ]);
    patientRow = res.rows[0];

    const sourceUpdated = extractLastUpdated(resource);
    await dbClient.query(
      'INSERT INTO patient_fhir_links (patient_id, fhir_id, source_updated_at) VALUES ($1, $2, $3)',
      [patientRow.id, fhirId, sourceUpdated]
    );
  } else {
    // Case C: More than 1 result (MPI scenario, Flow 2, hospital_linked)
    // Sort by meta.lastUpdated descending (newest first)
    const sortedResources = [...matchedResources].sort((a, b) => {
      const timeA = extractLastUpdated(a)?.getTime() || 0;
      const timeB = extractLastUpdated(b)?.getTime() || 0;
      return timeB - timeA;
    });

    const primaryResource = sortedResources[0];
    const primaryFhirId = String(primaryResource.id);

    // Merge non-conflicting demographic fields across all matched resources (newest first)
    const firstName =
      sortedResources.map(extractGivenName).find(Boolean) || details.firstName || null;
    const lastName =
      sortedResources.map(extractFamilyName).find(Boolean) || details.lastName || null;
    const dateOfBirth =
      sortedResources.map(extractBirthDate).find(Boolean) || details.dateOfBirth || null;
    const gender =
      sortedResources.map(extractGender).find(Boolean) || details.gender || null;
    const phone =
      sortedResources.map((r) => extractTelecom(r, 'phone')).find(Boolean) || details.phone || null;
    const email =
      sortedResources.map((r) => extractTelecom(r, 'email')).find(Boolean) || details.email || null;
    const address =
      sortedResources.map(extractAddress).find(Boolean) || details.address || null;

    const insertQuery = `
      INSERT INTO patients (
        national_id, fhir_id, first_name, last_name, date_of_birth, gender, phone, email, address, registration_type
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'hospital_linked')
      RETURNING *
    `;
    const res = await dbClient.query(insertQuery, [
      normalizedCnic,
      primaryFhirId,
      firstName,
      lastName,
      dateOfBirth,
      gender,
      phone,
      email,
      address,
    ]);
    patientRow = res.rows[0];

    // Store all matched fhir_ids in patient_fhir_links
    for (const resource of sortedResources) {
      const fhirId = String(resource.id);
      const sourceUpdated = extractLastUpdated(resource);
      await dbClient.query(
        'INSERT INTO patient_fhir_links (patient_id, fhir_id, source_updated_at) VALUES ($1, $2, $3)',
        [patientRow.id, fhirId, sourceUpdated]
      );
    }
  }

  return patientRow;
}

module.exports = {
  getFhirBaseUrl,
  searchPatientByIdentifier,
  createFhirPatient,
  resolvePatientByCnic,
  extractGivenName,
  extractFamilyName,
  extractBirthDate,
  extractGender,
  extractTelecom,
  extractAddress,
  extractLastUpdated,
};
