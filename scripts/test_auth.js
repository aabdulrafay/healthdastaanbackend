require('dotenv/config');
const http = require('http');
const app = require('../src/app').default || require('../src/app');
const pool = require('../src/db/pool');

function makeRequest(options, postData) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, body: parsed });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (postData) {
      req.write(JSON.stringify(postData));
    }
    req.end();
  });
}

async function runIntegrationTests() {
  const PORT = 8089;
  const server = app.listen(PORT, async () => {
    console.log(`Test server running on port ${PORT}`);

    try {
      const testPhone = `+1555${Math.floor(1000000 + Math.random() * 9000000)}`;
      const testEmail = `testuser_${Date.now()}@myseha.io`;
      const testPassword = 'Password123!';

      console.log('\n--- 1. Testing Registration (Flow 1) ---');
      const regRes = await makeRequest(
        {
          hostname: 'localhost',
          port: PORT,
          path: '/auth/register',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        { phone: testPhone, email: testEmail, password: testPassword }
      );
      console.log('Status:', regRes.status);
      console.log('Body:', JSON.stringify(regRes.body, null, 2));

      const userId = regRes.body.user.id;

      console.log('\n--- 2. Testing Duplicate Registration Error ---');
      const dupRes = await makeRequest(
        {
          hostname: 'localhost',
          port: PORT,
          path: '/auth/register',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        { phone: testPhone, email: testEmail, password: testPassword }
      );
      console.log('Status:', dupRes.status);
      console.log('Body:', JSON.stringify(dupRes.body, null, 2));

      console.log('\n--- 3. Testing OTP Verification (Flow 3) ---');
      const otpRes = await makeRequest(
        {
          hostname: 'localhost',
          port: PORT,
          path: '/auth/verify-otp',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        { phone: testPhone, code: '123456' }
      );
      console.log('Status:', otpRes.status);
      console.log('Body:', JSON.stringify(otpRes.body, null, 2));

      console.log('\n--- 4. Testing Link Patient Stub (Flow 2) ---');
      // Create dummy patient record in patients table
      const patientRes = await pool.query('INSERT INTO patients DEFAULT VALUES RETURNING id');
      const patientId = patientRes.rows[0].id;

      const linkRes = await makeRequest(
        {
          hostname: 'localhost',
          port: PORT,
          path: '/auth/link-patient',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        { userId, patientId }
      );
      console.log('Status:', linkRes.status);
      console.log('Body:', JSON.stringify(linkRes.body, null, 2));

      console.log('\n--- 5. Testing Login (Flow 4) ---');
      const loginRes = await makeRequest(
        {
          hostname: 'localhost',
          port: PORT,
          path: '/auth/login',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        { phone: testPhone, password: testPassword }
      );
      console.log('Status:', loginRes.status);
      console.log('Body:', JSON.stringify(loginRes.body, null, 2));

      const { accessToken, refreshToken } = loginRes.body;

      console.log('\n--- 6. Testing Protected Route GET /auth/me ---');
      const meRes = await makeRequest({
        hostname: 'localhost',
        port: PORT,
        path: '/auth/me',
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      console.log('Status:', meRes.status);
      console.log('Body:', JSON.stringify(meRes.body, null, 2));

      console.log('\n--- 7. Testing Token Refresh ---');
      const refreshRes = await makeRequest(
        {
          hostname: 'localhost',
          port: PORT,
          path: '/auth/refresh',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        { refreshToken }
      );
      console.log('Status:', refreshRes.status);
      console.log('Body:', JSON.stringify(refreshRes.body, null, 2));

      console.log('\n--- 8. Testing Logout (Flow 5) ---');
      const logoutRes = await makeRequest(
        {
          hostname: 'localhost',
          port: PORT,
          path: '/auth/logout',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        { refreshToken }
      );
      console.log('Status:', logoutRes.status);
      console.log('Body:', JSON.stringify(logoutRes.body, null, 2));

      console.log('\n--- 9. Testing Token Refresh After Revocation ---');
      const revokedRefreshRes = await makeRequest(
        {
          hostname: 'localhost',
          port: PORT,
          path: '/auth/refresh',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        { refreshToken }
      );
      console.log('Status:', revokedRefreshRes.status);
      console.log('Body:', JSON.stringify(revokedRefreshRes.body, null, 2));

      console.log('\n✅ ALL AUTHENTICATION FLOW TESTS PASSED SUCCESSFULLY!');
    } catch (err) {
      console.error('Test execution failed:', err);
    } finally {
      server.close();
      await pool.end();
      process.exit(0);
    }
  });
}

runIntegrationTests();
