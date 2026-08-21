const PHONE_REGEX = /^\+?[1-9]\d{7,14}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const CNIC_REGEX = /^\d{5}-?\d{7}-?\d{1}$/;

function validateRegisterInput(body) {
  const errors = [];
  const { phone, email, password, cnic, dateOfBirth, gender } = body || {};

  if (!phone || typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim())) {
    errors.push('Phone number must be a valid international format (e.g., +923001234567 or 10-15 digits).');
  }

  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    errors.push('A valid email address is required.');
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    errors.push('Password must be at least 8 characters long.');
  } else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    errors.push('Password must contain both letters and numbers.');
  }

  if (!cnic || typeof cnic !== 'string' || !CNIC_REGEX.test(cnic.trim())) {
    errors.push('CNIC (national_id) is required in valid format (e.g., 12345-1234567-1 or 13 digits).');
  }

  if (dateOfBirth && (typeof dateOfBirth !== 'string' || isNaN(Date.parse(dateOfBirth)))) {
    errors.push('dateOfBirth must be a valid date string (e.g., YYYY-MM-DD).');
  }

  if (gender && typeof gender === 'string') {
    const validGenders = ['male', 'female', 'other', 'unknown'];
    if (!validGenders.includes(gender.toLowerCase())) {
      errors.push(`gender must be one of: ${validGenders.join(', ')}.`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateLoginInput(body) {
  const errors = [];
  const { phone, password } = body || {};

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

function validateVerifyOtpInput(body) {
  const errors = [];
  const { userId, code, channel } = body || {};

  if (!userId || typeof userId !== 'string' || !UUID_REGEX.test(userId)) {
    errors.push('userId must be a valid UUID.');
  }

  if (!code || (typeof code !== 'string' && typeof code !== 'number') || !String(code).trim()) {
    errors.push('OTP code is required.');
  }

  if (channel && (typeof channel !== 'string' || !['phone', 'email'].includes(channel.toLowerCase()))) {
    errors.push("channel must be either 'phone' or 'email'.");
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateSendOtpInput(body) {
  const errors = [];
  const { channel, phone, email } = body || {};
  const normalizedChannel = typeof channel === 'string' ? channel.toLowerCase() : '';

  if (!['phone', 'email'].includes(normalizedChannel)) {
    errors.push("channel must be either 'phone' or 'email'.");
  }

  if (normalizedChannel === 'phone' && (!phone || typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim()))) {
    errors.push('A valid phone number is required when channel is phone.');
  }

  if (normalizedChannel === 'email' && (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim()))) {
    errors.push('A valid email address is required when channel is email.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateForgotPasswordInput(body) {
  const errors = [];
  const { userId, code, newPassword, channel } = body || {};
  const normalizedChannel = typeof channel === 'string' ? channel.toLowerCase() : 'phone';

  if (userId && (typeof userId !== 'string' || !UUID_REGEX.test(userId))) {
    errors.push('userId must be a valid UUID when provided.');
  }

  if (!code || (typeof code !== 'string' && typeof code !== 'number') || !String(code).trim()) {
    errors.push('OTP code is required.');
  }

  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    errors.push('newPassword must be at least 8 characters long.');
  } else if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    errors.push('newPassword must contain both letters and numbers.');
  }

  if (channel && (typeof channel !== 'string' || !['phone', 'email'].includes(normalizedChannel))) {
    errors.push("channel must be either 'phone' or 'email'.");
  }

  if (!userId && normalizedChannel === 'phone' && (!body.phone || typeof body.phone !== 'string' || !PHONE_REGEX.test(body.phone.trim()))) {
    errors.push('A valid phone number is required when userId is not provided.');
  }

  if (!userId && normalizedChannel === 'email' && (!body.email || typeof body.email !== 'string' || !EMAIL_REGEX.test(body.email.trim()))) {
    errors.push('A valid email address is required when userId is not provided.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateRefreshInput(body) {
  const errors = [];
  const { refreshToken } = body || {};

  if (!refreshToken || typeof refreshToken !== 'string' || !refreshToken.trim()) {
    errors.push('refreshToken is required.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

module.exports = {
  validateRegisterInput,
  validateLoginInput,
  validateVerifyOtpInput,
  validateSendOtpInput,
  validateForgotPasswordInput,
  validateRefreshInput,
};
