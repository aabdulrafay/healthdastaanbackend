const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../db/pool');
const { syncLatestPatientForUser } = require('./fhirService');

const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 10;
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_jwt_secret_dev';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'fallback_jwt_refresh_secret_dev';

/**
 * Format user database row to sanitize sensitive fields like password_hash
 */
function sanitizeUser(userRow) {
  if (!userRow) return null;
  const { password_hash, ...sanitized } = userRow;
  return {
    id: sanitized.id,
    patientId: sanitized.patient_id,
    phone: sanitized.phone,
    email: sanitized.email,
    otpVerified: sanitized.otp_verified,
    lastLoginAt: sanitized.last_login_at,
    createdAt: sanitized.created_at,
  };
}

/**
 * Flow 1: App-first registration
 */
async function registerUser({ phone, email, password }) {
  const normalizedPhone = phone.trim();
  const normalizedEmail = email.trim().toLowerCase();

  // Check if phone is already registered
  const existingUserRes = await pool.query('SELECT id FROM users WHERE phone = $1', [normalizedPhone]);
  if (existingUserRes.rows.length > 0) {
    const error = new Error('Phone number already registered');
    error.statusCode = 409;
    error.code = 'PHONE_EXISTS';
    throw error;
  }

  // Hash password with bcrypt
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Insert user with patient_id = NULL
  const insertQuery = `
    INSERT INTO users (phone, email, password_hash, otp_verified)
    VALUES ($1, $2, $3, false)
    RETURNING id, patient_id, phone, email, otp_verified, last_login_at, created_at
  `;
  const insertRes = await pool.query(insertQuery, [normalizedPhone, normalizedEmail, passwordHash]);
  const user = insertRes.rows[0];

  const syncedPatient = await syncLatestPatientForUser(user.id, {
    phone: normalizedPhone,
    email: normalizedEmail,
  });
  if (syncedPatient) {
    user.patient_id = syncedPatient.id;
  }

  // Trigger stub OTP send
  console.log(`[OTP] Generated verification code for ${user.phone}: 123456 (STUB)`);

  return {
    user: sanitizeUser(user),
    otpMessage: 'OTP sent to registered phone number. Default stub code is 123456 for testing.',
  };
}

/**
 * Flow 2: Hospital-first linking (stub only)
 */
async function linkPatient({ userId, patientId }) {
  const userCheck = await pool.query('SELECT id FROM users WHERE id = $1', [userId]);
  if (userCheck.rows.length === 0) {
    const error = new Error('User not found');
    error.statusCode = 404;
    error.code = 'USER_NOT_FOUND';
    throw error;
  }

  const patientCheck = await pool.query('SELECT id FROM patients WHERE id = $1', [patientId]);
  if (patientCheck.rows.length === 0) {
    const error = new Error('Patient record not found');
    error.statusCode = 404;
    error.code = 'PATIENT_NOT_FOUND';
    throw error;
  }

  const updateQuery = `
    UPDATE users
    SET patient_id = $1
    WHERE id = $2
    RETURNING id, patient_id, phone, email, otp_verified, last_login_at, created_at
  `;
  const result = await pool.query(updateQuery, [patientId, userId]);

  return sanitizeUser(result.rows[0]);
}

/**
 * Flow 3: OTP verification
 */
async function verifyOtp({ phone, code }) {
  const normalizedPhone = phone.trim();

  const userRes = await pool.query('SELECT * FROM users WHERE phone = $1', [normalizedPhone]);
  if (userRes.rows.length === 0) {
    const error = new Error('User not found');
    error.statusCode = 404;
    error.code = 'USER_NOT_FOUND';
    throw error;
  }

  // Demo / stub code validation (accept 123456 or 000000)
  if (String(code).trim() !== '123456' && String(code).trim() !== '000000') {
    const error = new Error('Invalid OTP code');
    error.statusCode = 400;
    error.code = 'INVALID_OTP';
    throw error;
  }

  const updateQuery = `
    UPDATE users
    SET otp_verified = true
    WHERE id = $1
    RETURNING id, patient_id, phone, email, otp_verified, last_login_at, created_at
  `;
  const result = await pool.query(updateQuery, [userRes.rows[0].id]);

  return sanitizeUser(result.rows[0]);
}

/**
 * Flow 4: Login
 */
async function loginUser({ phone, password }) {
  const normalizedPhone = phone.trim();

  // Find user by phone
  const userRes = await pool.query('SELECT * FROM users WHERE phone = $1', [normalizedPhone]);
  if (userRes.rows.length === 0) {
    const error = new Error('Invalid credentials');
    error.statusCode = 401;
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  const user = userRes.rows[0];

  // Compare bcrypt hash
  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    const error = new Error('Invalid credentials');
    error.statusCode = 401;
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  // Update last_login_at
  const now = new Date();
  await pool.query('UPDATE users SET last_login_at = $1 WHERE id = $2', [now, user.id]);
  user.last_login_at = now;

  const syncedPatient = await syncLatestPatientForUser(user.id, {
    phone: normalizedPhone,
    email: user.email,
  });
  if (syncedPatient) {
    user.patient_id = syncedPatient.id;
  }

  // Issue tokens
  const accessToken = jwt.sign(
    { userId: user.id, patientId: user.patient_id },
    JWT_SECRET,
    { expiresIn: '15m' }
  );

  const refreshToken = jwt.sign(
    { userId: user.id },
    JWT_REFRESH_SECRET,
    { expiresIn: '30d' }
  );

  // Store refresh token in revocation table (30 days expiry)
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await pool.query(
    'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)',
    [user.id, refreshToken, expiresAt]
  );

  return {
    accessToken,
    refreshToken,
    user: sanitizeUser(user),
  };
}

/**
 * Flow 5: Logout (server-side token revocation)
 */
async function logoutUser({ refreshToken }) {
  if (!refreshToken) {
    return { message: 'Logged out successfully' };
  }

  // Mark token as revoked in database
  await pool.query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE token = $1 AND revoked_at IS NULL',
    [refreshToken]
  );

  return { message: 'Logged out successfully' };
}

/**
 * Token Refresh
 */
async function refreshAccessToken({ refreshToken }) {
  if (!refreshToken) {
    const error = new Error('Refresh token is required');
    error.statusCode = 400;
    error.code = 'MISSING_REFRESH_TOKEN';
    throw error;
  }

  // Verify JWT signature
  let decoded;
  try {
    decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET);
  } catch (err) {
    const error = new Error('Invalid or expired refresh token');
    error.statusCode = 401;
    error.code = 'INVALID_REFRESH_TOKEN';
    throw error;
  }

  // Check DB revocation status
  const tokenQuery = `
    SELECT * FROM refresh_tokens
    WHERE token = $1 AND revoked_at IS NULL AND expires_at > NOW()
  `;
  const tokenRes = await pool.query(tokenQuery, [refreshToken]);
  if (tokenRes.rows.length === 0) {
    const error = new Error('Invalid or revoked refresh token');
    error.statusCode = 401;
    error.code = 'REVOKED_REFRESH_TOKEN';
    throw error;
  }

  // Fetch user
  const userRes = await pool.query('SELECT id, patient_id FROM users WHERE id = $1', [decoded.userId]);
  if (userRes.rows.length === 0) {
    const error = new Error('User not found');
    error.statusCode = 404;
    error.code = 'USER_NOT_FOUND';
    throw error;
  }

  const user = userRes.rows[0];

  // Issue new access token
  const accessToken = jwt.sign(
    { userId: user.id, patientId: user.patient_id },
    JWT_SECRET,
    { expiresIn: '15m' }
  );

  return { accessToken };
}

module.exports = {
  registerUser,
  linkPatient,
  verifyOtp,
  loginUser,
  logoutUser,
  refreshAccessToken,
  sanitizeUser,
};
