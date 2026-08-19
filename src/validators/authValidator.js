/**
 * Lightweight Auth Input Validator
 */

const PHONE_REGEX = /^\+?[1-9]\d{7,14}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function validateRegisterInput({ phone, email, password }) {
  const errors = [];

  if (!phone || typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim())) {
    errors.push('Phone number must be a valid international format (e.g., +1234567890 or 10-15 digits).');
  }

  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    errors.push('A valid email address is required.');
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    errors.push('Password must be at least 8 characters long.');
  } else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    errors.push('Password must contain both letters and numbers.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateLoginInput({ phone, password }) {
  const errors = [];

  if (!phone || typeof phone !== 'string' || !phone.trim()) {
    errors.push('Phone number is required.');
  }

  if (!password || typeof password !== 'string' || !password) {
    errors.push('Password is required.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateOtpInput({ phone, code }) {
  const errors = [];

  if (!phone || typeof phone !== 'string' || !phone.trim()) {
    errors.push('Phone number is required.');
  }

  if (!code || (typeof code !== 'string' && typeof code !== 'number') || !String(code).trim()) {
    errors.push('OTP code is required.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateLinkPatientInput({ userId, patientId }) {
  const errors = [];

  if (!userId || typeof userId !== 'string' || !UUID_REGEX.test(userId)) {
    errors.push('userId must be a valid UUID.');
  }

  if (!patientId || typeof patientId !== 'string' || !UUID_REGEX.test(patientId)) {
    errors.push('patientId must be a valid UUID.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

module.exports = {
  validateRegisterInput,
  validateLoginInput,
  validateOtpInput,
  validateLinkPatientInput,
};
