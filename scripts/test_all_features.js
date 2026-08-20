require('dotenv/config');
const http = require('http');
const pool = require('../src/db/pool');

let app;
try {
  app = require('../dist/app').default || require('../dist/app');
} catch (e) {
  app = require('../src/app').default || require('../src/app');
}

let server;
let baseUrl;

function startServer() {
  return new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://localhost:${port}`;
      console.log(`Test server running at ${baseUrl}`);
      resolve();
    });
  });
}

function stopServer() {
  return new Promise((resolve) => {
    if (server) {
      server.close(() => resolve());
    } else {
      resolve();
    }
  });
}

async function cleanupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const testPhones = ['+923009999999'];
    const testCnics = ['35202-9999999-9'];

    await client.query('DELETE FROM users WHERE phone = ANY($1::varchar[])', [testPhones]);
    await client.query('DELETE FROM patients WHERE national_id = ANY($1::varchar[])', [testCnics]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
}

async function request(endpoint, options = {}) {
  const url = `${baseUrl}${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  const data = await response.json();
  return { status: response.status, data };
}

// Mock FHIR search
const originalFetch = global.fetch;
function setupFhirMock() {
  global.fetch = async (url, options = {}) => {
    const urlStr = String(url);
    if (urlStr.includes('/fhir/Patient')) {
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        return {
          ok: true,
          status: 201,
          json: async () => ({
            resourceType: 'Patient',
            id: 'created-fhir-id-all-features',
            ...body,
            meta: { lastUpdated: new Date().toISOString() },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ resourceType: 'Bundle', type: 'searchset', total: 0, entry: [] }),
      };
    }
    return originalFetch(url, options);
  };
}

async function runAllFeatureTests() {
  console.log('--- Starting All 10 Screen Module Feature API Tests ---');

  setupFhirMock();
  await cleanupTestData();
  await startServer();

  let failed = false;

  try {
    // 1. Register test user
    console.log('\nStep 1: Register User & Obtain JWT Access Token...');
    const regRes = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        phone: '+923009999999',
        email: 'allfeatures@example.com',
        password: 'Password123!',
        cnic: '35202-9999999-9',
        firstName: 'Ahmed',
        lastName: 'Al-Rashid',
      }),
    });

    const loginRes = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        phone: '+923009999999',
        password: 'Password123!',
      }),
    });

    const token = loginRes.data.accessToken;
    const authHeaders = { Authorization: `Bearer ${token}` };

    if (!token) {
      console.error('✗ Registration/Login failed to issue access token');
      failed = true;
    } else {
      console.log('✓ Access token obtained.');
    }

    // 2. Dashboard Screen API
    console.log('\nScreen 2: GET /api/dashboard...');
    const dash = await request('/api/dashboard', { headers: authHeaders });
    if (dash.status === 200 && dash.data.status === 'success') {
      console.log('✓ Dashboard API returned:', Object.keys(dash.data.data));
    } else {
      console.error('✗ Dashboard API failed:', dash);
      failed = true;
    }

    // 3. Vault Screen APIs
    console.log('\nScreen 3: Vault APIs...');
    const vaultSum = await request('/api/vault/summary', { headers: authHeaders });
    const vaultEmerg = await request('/api/vault/emergency', { headers: authHeaders });
    const vaultHist = await request('/api/vault/medical-history', { headers: authHeaders });
    const vaultAllergies = await request('/api/vault/allergies', { headers: authHeaders });
    const vaultVaccines = await request('/api/vault/vaccinations', { headers: authHeaders });
    const vaultProcedures = await request('/api/vault/procedures', { headers: authHeaders });

    if (
      vaultSum.status === 200 &&
      vaultEmerg.status === 200 &&
      vaultHist.status === 200 &&
      vaultAllergies.status === 200 &&
      vaultVaccines.status === 200 &&
      vaultProcedures.status === 200
    ) {
      console.log('✓ Health Vault APIs (Summary, Emergency, Conditions, Allergies, Vaccines, Procedures) succeeded.');
    } else {
      console.error('✗ Vault APIs failed:', { vaultSum, vaultEmerg });
      failed = true;
    }

    // 4. Vitals & Biometrics Screen APIs
    console.log('\nScreen 4: Vitals APIs...');
    const logBp = await request('/api/vitals', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: '8480-6',
        displayName: 'Blood Pressure',
        valueQuantity: 138,
        valueUnit: 'mmHg',
        valueString: '138/88',
        category: 'vital-signs',
      }),
    });
    const vitalsRes = await request('/api/vitals?period=7d', { headers: authHeaders });
    if (logBp.status === 201 && vitalsRes.status === 200 && vitalsRes.data.data.length >= 1) {
      console.log('✓ Vitals logging & time-series retrieval succeeded.');
    } else {
      console.error('✗ Vitals APIs failed:', { logBp, vitalsRes });
      failed = true;
    }

    // 5. Scan & Upload Documents Screen APIs
    console.log('\nScreen 5: Documents & OCR APIs...');
    const uploadDoc = await request('/api/documents/upload', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        docType: 'prescription',
        title: 'Prescription · Dr. Siddiqui',
        ocrExtractedData: { medication: 'Amlodipine 5mg', dosage: 'Once daily' },
      }),
    });
    const getDocs = await request('/api/documents', { headers: authHeaders });
    const reviewOcr = await request('/api/documents/ocr/review', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        documentId: uploadDoc.data.data.id,
        status: 'confirmed',
        updatedExtractedData: { medication: 'Amlodipine 5mg', dosage: 'Once daily' },
      }),
    });

    if (uploadDoc.status === 201 && getDocs.status === 200 && reviewOcr.status === 200) {
      console.log('✓ Document upload, retrieval, and OCR review succeeded.');
    } else {
      console.error('✗ Document APIs failed:', { uploadDoc, reviewOcr });
      failed = true;
    }

    // 6. Medications & Adherence Screen APIs
    console.log('\nScreen 6: Medications & Adherence APIs...');
    const addMed = await request('/api/medications', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        medicationCode: '197361',
        medicationDisplay: 'Amlodipine 5mg',
        dosageText: '5mg once daily',
        frequency: 'once daily',
        route: 'oral',
      }),
    });
    const logDose = await request('/api/medications/log', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        medicationRequestId: addMed.data.data.id,
        status: 'taken',
        doseGiven: '5mg',
      }),
    });
    const getMeds = await request('/api/medications', { headers: authHeaders });
    if (addMed.status === 201 && logDose.status === 201 && getMeds.status === 200) {
      console.log('✓ Medications prescription, dose logging, and adherence calculation succeeded.');
    } else {
      console.error('✗ Medication APIs failed:', { addMed, logDose });
      failed = true;
    }

    // 7. Mood & Mental Health Screen APIs
    console.log('\nScreen 7: Mood & Mental Health APIs...');
    const moodLog = await request('/api/mood', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        rating: 4,
        moodTag: 'Calm',
      }),
    });
    const moodHist = await request('/api/mood/history', { headers: authHeaders });
    const getScreenings = await request('/api/mental-health/screenings', { headers: authHeaders });
    const submitPhq9 = await request('/api/mental-health/screenings', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        questionnaireCode: 'PHQ-9',
        answers: { q1: 1, q2: 0, q3: 1, q4: 1, q5: 0, q6: 0, q7: 0, q8: 0, q9: 0 },
      }),
    });

    if (moodLog.status === 201 && moodHist.status === 200 && getScreenings.status === 200 && submitPhq9.status === 201) {
      console.log('✓ Mood check-in logging, mood history, PHQ-9 screening & score calculation succeeded.');
    } else {
      console.error('✗ Mood/Mental Health APIs failed:', { moodLog, submitPhq9 });
      failed = true;
    }

    // 8. Reminders & Alerts Screen APIs
    console.log('\nScreen 8: Reminders & Alerts APIs...');
    const addReminder = await request('/api/reminders', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'medication',
        scheduledTime: new Date(Date.now() + 3600000).toISOString(),
        repeatRule: 'daily @ 08:00',
      }),
    });
    const getReminders = await request('/api/reminders', { headers: authHeaders });
    const updateRem = await request(`/api/reminders/${addReminder.data.data.id}/status`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ status: 'completed' }),
    });

    if (addReminder.status === 201 && getReminders.status === 200 && updateRem.status === 200) {
      console.log('✓ Reminders creation, retrieval, and status updates succeeded.');
    } else {
      console.error('✗ Reminders APIs failed:', { addReminder, updateRem });
      failed = true;
    }

    // 9. Lifestyle & Activity Screen APIs
    console.log('\nScreen 9: Lifestyle & Nutrition APIs...');
    const logSteps = await request('/api/lifestyle/log', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        category: 'vital-signs',
        code: 'STEPS',
        displayName: 'Daily Steps',
        valueQuantity: 7432,
        valueUnit: 'steps',
      }),
    });
    const getLifestyle = await request('/api/lifestyle', { headers: authHeaders });

    if (logSteps.status === 201 && getLifestyle.status === 200) {
      console.log('✓ Lifestyle logging & retrieval succeeded.');
    } else {
      console.error('✗ Lifestyle APIs failed:', { logSteps, getLifestyle });
      failed = true;
    }

    // 10. Profile, Consent & Audit Log Screen APIs
    console.log('\nScreen 10: Profile, Consents & Audit Log APIs...');
    const getProf = await request('/api/profile', { headers: authHeaders });
    const grantCon = await request('/api/profile/consents', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        scope: 'data-sharing',
        dataCategories: ['vitals', 'medications'],
      }),
    });
    const getAudit = await request('/api/profile/audit-log', { headers: authHeaders });

    if (getProf.status === 200 && grantCon.status === 201 && getAudit.status === 200) {
      console.log('✓ Full Profile, Data-Sharing Consent Grant, and Audit Trail APIs succeeded.');
    } else {
      console.error('✗ Profile APIs failed:', { getProf, grantCon, getAudit });
      failed = true;
    }

  } catch (err) {
    console.error('Unhandled test exception:', err);
    failed = true;
  } finally {
    await cleanupTestData();
    await stopServer();
    await pool.end();
  }

  if (failed) {
    console.error('\n❌ All Feature Integration Tests Failed.');
    process.exit(1);
  } else {
    console.log('\n✅ All 10 Screen Module Feature APIs Tested & Passed Successfully!');
    process.exit(0);
  }
}

runAllFeatureTests();
