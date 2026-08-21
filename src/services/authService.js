const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../db/pool');
const { resolvePatientByCnic } = require('./fhirClient');

const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 10;
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_jwt_secret_dev';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'fallback_jwt_refresh_secret_dev';

/**
 * Hash a refresh token using SHA-256 for secure storage
 */
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Sanitize user object to never leak password_hash
 */
function sanitizeUser(userRow) {
  if (!userRow) return null;
  const { password_hash, ...sanitized } = userRow;
  return {
    id: sanitized.id,
    patientId: sanitized.patient_id,
    phone: sanitized.phone,
    email: sanitized.email,
    phoneVerified: sanitized.phone_verified,
    phoneVerifiedAt: sanitized.phone_verified_at,
    emailVerified: sanitized.email_verified,
    emailVerifiedAt: sanitized.email_verified_at,
    biometricEnabled: sanitized.biometric_enabled,
    twoFactorEnabled: sanitized.two_factor_enabled,
    lastLoginAt: sanitized.last_login_at,
    createdAt: sanitized.created_at,
  };
}

/**
 * Register User:
 * Executes CNIC-based FHIR matching (Cases A/B/C), inserts patients record,
 * hashes password with bcrypt, inserts users record.
 */
async function registerUser({
  phone,
  email,
  password,
  cnic,
  firstName,
  lastName,
  dateOfBirth,
  gender,
  address,
}) {
  const normalizedPhone = phone.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedCnic = cnic.trim();

  // Check if phone or email already registered
  const existingUserRes = await pool.query(
    'SELECT id FROM users WHERE phone = $1 OR email = $2',
    [normalizedPhone, normalizedEmail]
  );
  if (existingUserRes.rows.length > 0) {
    const error = new Error('Phone number or email is already registered');
    error.statusCode = 409;
    error.code = 'USER_EXISTS';
    throw error;
  }

  // Check if national_id (CNIC) already registered in patients table
  const existingPatientRes = await pool.query(
    'SELECT id FROM patients WHERE national_id = $1',
    [normalizedCnic]
  );
  if (existingPatientRes.rows.length > 0) {
    const error = new Error('CNIC (national_id) is already registered');
    error.statusCode = 409;
    error.code = 'CNIC_EXISTS';
    throw error;
  }

  // Hash password using bcrypt
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Execute registration transaction
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // CNIC FHIR matching logic (Cases A, B, C)
    const patientRow = await resolvePatientByCnic(client, normalizedCnic, {
      firstName,
      lastName,
      dateOfBirth,
      gender,
      phone: normalizedPhone,
      email: normalizedEmail,
      address,
    });

    // Create users row with resolved patient_id
    const insertUserQuery = `
      INSERT INTO users (
        patient_id, phone, email, password_hash,
        phone_verified, email_verified, biometric_enabled, two_factor_enabled
      ) VALUES ($1, $2, $3, $4, false, false, false, false)
      RETURNING *
    `;
    const userRes = await client.query(insertUserQuery, [
      patientRow.id,
      normalizedPhone,
      normalizedEmail,
      passwordHash,
    ]);
    const userRow = userRes.rows[0];

    await client.query('COMMIT');

    return {
      userId: userRow.id,
      patientId: patientRow.id,
      registrationType: patientRow.registration_type,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Verify OTP for user
 */
async function verifyOtp({ userId, code, channel = 'phone' }) {
  const normalizedChannel = String(channel).trim().toLowerCase();
  const userRes = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
  if (userRes.rows.length === 0) {
    const error = new Error('User not found');
    error.statusCode = 404;
    error.code = 'USER_NOT_FOUND';
    throw error;
  }

  // Stub OTP check for demo/dev (accepts 123456 or 000000)
  const codeStr = String(code).trim();
  if (codeStr !== '123456' && codeStr !== '000000') {
    const error = new Error('Invalid OTP code');
    error.statusCode = 400;
    error.code = 'INVALID_OTP';
    throw error;
  }

  const now = new Date();
  let updateQuery;
  let params;

  if (normalizedChannel === 'email') {
    updateQuery = `
      UPDATE users
      SET email_verified = true, email_verified_at = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    params = [now, userId];
  } else {
    updateQuery = `
      UPDATE users
      SET phone_verified = true, phone_verified_at = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    params = [now, userId];
  }

  const updatedRes = await pool.query(updateQuery, params);
  return sanitizeUser(updatedRes.rows[0]);
}

/**
 * Resolve a user for OTP delivery.
 */
async function sendOtp({ channel, phone, email }) {
  const normalizedChannel = String(channel).trim().toLowerCase();
  const identifier = normalizedChannel === 'email'
    ? email.trim().toLowerCase()
    : phone.trim();
  const field = normalizedChannel === 'email' ? 'email' : 'phone';
  const userRes = await pool.query(`SELECT id FROM users WHERE ${field} = $1`, [identifier]);

  if (userRes.rows.length === 0) {
    const error = new Error('User not found');
    error.statusCode = 404;
    error.code = 'USER_NOT_FOUND';
    throw error;
  }

  return {
    message: `OTP sent to ${normalizedChannel}`,
    userId: userRes.rows[0].id,
    channel: normalizedChannel,
  };
}

/**
 * Reset a user's password after OTP verification.
 */
async function forgotPassword({ userId, phone, email, code, newPassword, channel = 'phone' }) {
  const normalizedChannel = String(channel).trim().toLowerCase();

  if (!userId) {
    const identifier = normalizedChannel === 'email'
      ? email.trim().toLowerCase()
      : phone.trim();
    const field = normalizedChannel === 'email' ? 'email' : 'phone';
    const userRes = await pool.query(`SELECT id FROM users WHERE ${field} = $1`, [identifier]);
    if (userRes.rows.length === 0) {
      const error = new Error('User not found');
      error.statusCode = 404;
      error.code = 'USER_NOT_FOUND';
      throw error;
    }
    userId = userRes.rows[0].id;
  }

  await verifyOtp({ userId, code, channel });
  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await pool.query(
    'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
    [passwordHash, userId]
  );

  return { message: 'Password reset successfully' };
}

/**
 * Login User:
 * Generic error message on invalid credentials for security.
 * Updates last_login_at, issues JWT access token (15m) and refresh token (30d).
 */
async function loginUser({ phone, password, deviceInfo = null }) {
  const normalizedPhone = phone.trim();

  // Find user by phone
  const userRes = await pool.query('SELECT * FROM users WHERE phone = $1', [normalizedPhone]);
  if (userRes.rows.length === 0) {
    const error = new Error('Invalid phone number or password');
    error.statusCode = 401;
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  const user = userRes.rows[0];

  // Compare bcrypt password hash
  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    const error = new Error('Invalid phone number or password');
    error.statusCode = 401;
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  // Update last_login_at
  const now = new Date();
  await pool.query('UPDATE users SET last_login_at = $1, updated_at = NOW() WHERE id = $2', [now, user.id]);
  user.last_login_at = now;

  // Issue access token (15 min)
  const accessToken = jwt.sign(
    { userId: user.id, patientId: user.patient_id },
    JWT_SECRET,
    { expiresIn: '15m' }
  );

  // Issue refresh token (30 days)
  const refreshToken = jwt.sign(
    { userId: user.id },
    JWT_REFRESH_SECRET,
    { expiresIn: '30d' }
  );

  // Store hashed refresh token in database
  const tokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await pool.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, device_info, expires_at, revoked) VALUES ($1, $2, $3, $4, false)',
    [user.id, tokenHash, deviceInfo, expiresAt]
  );

  return {
    accessToken,
    refreshToken,
    expiresIn: 900,
    user: sanitizeUser(user),
  };
}

/**
 * Refresh Access Token:
 * Verifies JWT signature and checks DB revocation status.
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

  // Verify token in refresh_tokens table (check revocation)
  const tokenHash = hashToken(refreshToken);
  const tokenQuery = `
    SELECT * FROM refresh_tokens
    WHERE token_hash = $1 AND user_id = $2 AND revoked = false AND expires_at > NOW()
  `;
  const tokenRes = await pool.query(tokenQuery, [tokenHash, decoded.userId]);
  if (tokenRes.rows.length === 0) {
    const error = new Error('Invalid or revoked refresh token');
    error.statusCode = 401;
    error.code = 'REVOKED_REFRESH_TOKEN';
    throw error;
  }

  // Fetch user details for current patient_id pointer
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

  return { accessToken, expiresIn: 900 };
}

/**
 * Logout User:
 * Server-side refresh token revocation
 */
async function logoutUser({ refreshToken }) {
  if (!refreshToken) {
    return { message: 'Logged out successfully' };
  }

  const tokenHash = hashToken(refreshToken);
  await pool.query(
    'UPDATE refresh_tokens SET revoked = true WHERE token_hash = $1',
    [tokenHash]
  );

  return { message: 'Logged out successfully' };
}

module.exports = {
  registerUser,
  verifyOtp,
  sendOtp,
  forgotPassword,
  loginUser,
  refreshAccessToken,
  logoutUser,
  sanitizeUser,
};
