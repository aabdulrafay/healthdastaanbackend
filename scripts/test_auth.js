require('dotenv/config');
const http = require('http');
const pool = require('../src/db/pool');

// Require compiled app or TS transpiled app via tsx/commonjs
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
      server.close(() => {
        resolve();
      });
    } else {
      resolve();
    }
  });
}

async function cleanupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const testPhones = ['+923001111111', '+923002222222', '+923003333333'];
    const testCnics = ['35202-1111111-1', '35202-2222222-2', '35202-3333333-3'];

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
  const contentType = response.headers.get('content-type') || '';
  let data;
  if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    data = await response.text();
  }
  return { status: response.status, data };
}

// Mock FHIR Server fetch for Cases A, B, C testing
const originalFetch = global.fetch;

function setupFhirMock() {
  global.fetch = async (url, options = {}) => {
    const urlStr = String(url);

    // If request is to FHIR server
    if (urlStr.includes('/fhir/Patient')) {
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        return {
          ok: true,
          status: 201,
          json: async () => ({
            resourceType: 'Patient',
            id: 'created-fhir-id-999',
            ...body,
            meta: { lastUpdated: new Date().toISOString() },
          }),
        };
      }

      // GET search query
      if (urlStr.includes('identifier=35202-1111111-1')) {
        // Case A: 0 results
        return {
          ok: true,
          status: 200,
          json: async () => ({
            resourceType: 'Bundle',
            type: 'searchset',
            total: 0,
            entry: [],
          }),
        };
      }

      if (urlStr.includes('identifier=35202-2222222-2')) {
        // Case B: 1 result
        return {
          ok: true,
          status: 200,
          json: async () => ({
            resourceType: 'Bundle',
            type: 'searchset',
            total: 1,
            entry: [
              {
                resource: {
                  resourceType: 'Patient',
                  id: 'hospital-fhir-pat-100',
                  identifier: [{ system: 'https://myseha.pk/cnic', value: '35202-2222222-2' }],
                  name: [{ family: 'HospitalLastName', given: ['HospitalFirstName'] }],
                  gender: 'female',
                  birthDate: '1992-05-15',
                  telecom: [
                    { system: 'phone', value: '+923002222222' },
                    { system: 'email', value: 'hospital@example.com' },
                  ],
                  meta: { lastUpdated: '2026-01-01T10:00:00Z' },
                },
              },
            ],
          }),
        };
      }

      if (urlStr.includes('identifier=35202-3333333-3')) {
        // Case C: Multiple results (2 hospital systems)
        return {
          ok: true,
          status: 200,
          json: async () => ({
            resourceType: 'Bundle',
            type: 'searchset',
            total: 2,
            entry: [
              {
                resource: {
                  resourceType: 'Patient',
                  id: 'hospital-A-fhir-201',
                  identifier: [{ system: 'https://myseha.pk/cnic', value: '35202-3333333-3' }],
                  name: [{ family: 'MergedFamilyOld', given: ['GivenOld'] }],
                  gender: 'male',
                  birthDate: '1985-08-20',
                  telecom: [{ system: 'phone', value: '+923003333333' }],
                  meta: { lastUpdated: '2025-05-01T12:00:00Z' },
                },
              },
              {
                resource: {
                  resourceType: 'Patient',
                  id: 'hospital-B-fhir-202',
                  identifier: [{ system: 'https://myseha.pk/cnic', value: '35202-3333333-3' }],
                  name: [{ family: 'MergedFamilyNew', given: ['GivenNew'] }],
                  gender: 'male',
                  birthDate: '1985-08-20',
                  telecom: [{ system: 'email', value: 'hospitalB@example.com' }],
                  meta: { lastUpdated: '2026-06-15T14:30:00Z' },
                },
              },
            ],
          }),
        };
      }
    }

    // Default fallback to real fetch for non-FHIR HTTP requests
    return originalFetch(url, options);
  };
}

async function runTests() {
  console.log('--- Starting Authentication & FHIR Matching Integration Tests ---');

  setupFhirMock();
  await cleanupTestData();
  await startServer();

  let failed = false;

  try {
    // 0. Health Check Root Route
    console.log('\nTest 0: Root Health Check (GET /)...');
    const rootRes = await request('/', { method: 'GET' });
    if (rootRes.status === 200 && String(rootRes.data).includes('Healthy')) {
      console.log('✓ Root health check endpoint returned 200 OK.');
    } else {
      console.error('✗ Root health check failed:', rootRes);
      failed = true;
    }

    // 1. Validation error test
    console.log('\nTest 1: Input Validation on Registration (POST /auth/register)...');
    const invalidReg = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        phone: 'invalid-phone',
        email: 'bad-email',
        password: '123',
        cnic: 'invalid-cnic',
      }),
    });
    if (invalidReg.status === 400 && invalidReg.data.details.length >= 3) {
      console.log('✓ Input validation correctly returned 400 with field errors.');
    } else {
      console.error('✗ Validation test failed:', invalidReg);
      failed = true;
    }

    // 2. Flow 1 / Case A Registration (zero FHIR results -> app_only)
    console.log('\nTest 2: Case A Registration (POST /auth/register - 0 FHIR results -> app_only)...');
    const caseAReg = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        phone: '+923001111111',
        email: 'casea@example.com',
        password: 'Password123!',
        cnic: '35202-1111111-1',
        firstName: 'CaseA',
        lastName: 'Patient',
        dateOfBirth: '1995-01-01',
        gender: 'male',
        address: '123 Test St',
      }),
    });

    if (
      caseAReg.status === 201 &&
      caseAReg.data.userId &&
      caseAReg.data.patientId &&
      caseAReg.data.registrationType === 'app_only' &&
      !caseAReg.data.password_hash
    ) {
      console.log('✓ Case A registration succeeded:', caseAReg.data);
    } else {
      console.error('✗ Case A registration failed:', caseAReg);
      failed = true;
    }

    // 3. Flow 2 / Case B Registration (1 FHIR result -> hospital_linked)
    console.log('\nTest 3: Case B Registration (POST /auth/register - 1 FHIR result -> hospital_linked)...');
    const caseBReg = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        phone: '+923002222222',
        email: 'caseb@example.com',
        password: 'Password123!',
        cnic: '35202-2222222-2',
        firstName: 'InputName',
        lastName: 'InputLast',
      }),
    });

    if (
      caseBReg.status === 201 &&
      caseBReg.data.registrationType === 'hospital_linked'
    ) {
      console.log('✓ Case B registration succeeded:', caseBReg.data);
    } else {
      console.error('✗ Case B registration failed:', caseBReg);
      failed = true;
    }

    // 4. Flow 2 / Case C Registration (Multiple FHIR results -> hospital_linked, newest primary, links saved)
    console.log('\nTest 4: Case C Registration (POST /auth/register - Multiple FHIR results -> hospital_linked)...');
    const caseCReg = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        phone: '+923003333333',
        email: 'casec@example.com',
        password: 'Password123!',
        cnic: '35202-3333333-3',
      }),
    });

    if (
      caseCReg.status === 201 &&
      caseCReg.data.registrationType === 'hospital_linked'
    ) {
      console.log('✓ Case C registration succeeded:', caseCReg.data);

      // Verify patient_fhir_links table stored both fhir_ids
      const linksRes = await pool.query('SELECT fhir_id FROM patient_fhir_links WHERE patient_id = $1', [caseCReg.data.patientId]);
      if (linksRes.rows.length === 2) {
        console.log('✓ Case C stored all matched FHIR IDs in patient_fhir_links:', linksRes.rows.map(r => r.fhir_id));
      } else {
        console.error('✗ Case C failed to store multiple FHIR links in DB:', linksRes.rows);
        failed = true;
      }
    } else {
      console.error('✗ Case C registration failed:', caseCReg);
      failed = true;
    }

    // 5. OTP Verification
    console.log('\nTest 5: OTP Verification (POST /auth/verify-otp)...');
    const otpRes = await request('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({
        userId: caseAReg.data.userId,
        code: '123456',
        channel: 'phone',
      }),
    });
    if (otpRes.status === 200 && otpRes.data.user.phoneVerified === true) {
      console.log('✓ OTP verification succeeded:', otpRes.data.user);
    } else {
      console.error('✗ OTP verification failed:', otpRes);
      failed = true;
    }

    const emailOtpRes = await request('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({
        userId: caseAReg.data.userId,
        code: '123456',
        channel: 'EMAIL',
      }),
    });
    if (emailOtpRes.status === 200 && emailOtpRes.data.user.emailVerified === true) {
      console.log('✓ Email OTP verification updated email fields:', emailOtpRes.data.user);
    } else {
      console.error('✗ Email OTP verification failed:', emailOtpRes);
      failed = true;
    }

    const phoneSendOtpRes = await request('/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        channel: 'phone',
        phone: '+923001111111',
      }),
    });
    const emailSendOtpRes = await request('/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        channel: 'EMAIL',
        email: 'casea@example.com',
      }),
    });
    if (
      phoneSendOtpRes.status === 200 &&
      emailSendOtpRes.status === 200 &&
      phoneSendOtpRes.data.channel === 'phone' &&
      emailSendOtpRes.data.channel === 'email'
    ) {
      console.log('✓ OTP sending succeeded for phone and email.');
    } else {
      console.error('✗ OTP sending failed:', { phoneSendOtpRes, emailSendOtpRes });
      failed = true;
    }

    const forgotPasswordRes = await request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({
        userId: caseAReg.data.userId,
        code: '123456',
        channel: 'email',
        newPassword: 'NewPassword123!',
      }),
    });
    if (forgotPasswordRes.status === 200 && forgotPasswordRes.data.message === 'Password reset successfully') {
      console.log('✓ Forgot-password reset succeeded.');
    } else {
      console.error('✗ Forgot-password reset failed:', forgotPasswordRes);
      failed = true;
    }

    const phoneForgotPasswordRes = await request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({
        phone: '+923001111111',
        code: '123456',
        channel: 'phone',
        newPassword: 'PhonePassword123!',
      }),
    });
    if (phoneForgotPasswordRes.status === 200 && phoneForgotPasswordRes.data.message === 'Password reset successfully') {
      console.log('✓ Phone-number password reset succeeded.');
    } else {
      console.error('✗ Phone-number password reset failed:', phoneForgotPasswordRes);
      failed = true;
    }

    // 6. Login Success & Failure
    console.log('\nTest 6: Login Flow (POST /auth/login)...');
    const badLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        phone: '+923001111111',
        password: 'WrongPassword!',
      }),
    });
    if (badLogin.status === 401 && badLogin.data.error === 'Invalid phone number or password') {
      console.log('✓ Invalid login returned generic security message 401.');
    } else {
      console.error('✗ Bad login test failed:', badLogin);
      failed = true;
    }

    const goodLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        phone: '+923001111111',
        password: 'PhonePassword123!',
      }),
    });

    let accessToken;
    let refreshToken;
    if (goodLogin.status === 200 && goodLogin.data.accessToken && goodLogin.data.refreshToken) {
      accessToken = goodLogin.data.accessToken;
      refreshToken = goodLogin.data.refreshToken;
      console.log('✓ Login succeeded. Access token & refresh token issued.');
    } else {
      console.error('✗ Good login failed:', goodLogin);
      failed = true;
    }

    // 7. Protected route /me using Access Token
    console.log('\nTest 7: Protected Route (GET /auth/me)...');
    const meRes = await request('/auth/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (meRes.status === 200 && meRes.data.user && meRes.data.user.id === caseAReg.data.userId) {
      console.log('✓ Authenticated request to /auth/me succeeded.');
    } else {
      console.error('✗ GET /auth/me failed:', meRes);
      failed = true;
    }

    // 8. Refresh Token Flow
    console.log('\nTest 8: Refresh Access Token (POST /auth/refresh)...');
    const refreshRes = await request('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });

    let newAccessToken;
    if (refreshRes.status === 200 && refreshRes.data.accessToken) {
      newAccessToken = refreshRes.data.accessToken;
      console.log('✓ Access token refreshed successfully.');
    } else {
      console.error('✗ Refresh token flow failed:', refreshRes);
      failed = true;
    }

    // 9. Logout & Token Revocation
    console.log('\nTest 9: Logout & Token Revocation (POST /auth/logout)...');
    const logoutRes = await request('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });

    if (logoutRes.status === 200) {
      console.log('✓ Logout request succeeded.');
    } else {
      console.error('✗ Logout failed:', logoutRes);
      failed = true;
    }

    // Subsequent refresh with revoked token should fail with 401
    const revokedRefresh = await request('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });

    if (revokedRefresh.status === 401) {
      console.log('✓ Revoked refresh token rejected with 401.');
    } else {
      console.error('✗ Revoked token test failed:', revokedRefresh);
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
    console.error('\n❌ Integration tests failed.');
    process.exit(1);
  } else {
    console.log('\n✅ All Route Integration Tests Passed Successfully!');
    process.exit(0);
  }
}

runTests();
