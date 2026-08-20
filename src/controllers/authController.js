const {
  validateRegisterInput,
  validateLoginInput,
  validateVerifyOtpInput,
  validateRefreshInput,
} = require('../validators/authValidator');
const authService = require('../services/authService');
const pool = require('../db/pool');

/**
 * POST /auth/register
 * Core registration with CNIC-based FHIR matching (Cases A/B/C)
 */
async function register(req, res, next) {
  try {
    const validation = validateRegisterInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: 'Validation failed', details: validation.errors });
    }

    const {
      phone,
      email,
      password,
      cnic,
      firstName,
      lastName,
      dateOfBirth,
      gender,
      address,
    } = req.body;

    const result = await authService.registerUser({
      phone,
      email,
      password,
      cnic,
      firstName,
      lastName,
      dateOfBirth,
      gender,
      address,
    });

    return res.status(201).json({
      userId: result.userId,
      patientId: result.patientId,
      registrationType: result.registrationType,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * POST /auth/verify-otp
 * Verify phone/email OTP
 */
async function verifyOtp(req, res, next) {
  try {
    const validation = validateVerifyOtpInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: 'Validation failed', details: validation.errors });
    }

    const { userId, code, channel } = req.body;
    const user = await authService.verifyOtp({ userId, code, channel });

    return res.status(200).json({
      message: 'OTP verified successfully',
      user,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * POST /auth/login
 * User login with generic credentials error
 */
async function login(req, res, next) {
  try {
    const validation = validateLoginInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: 'Validation failed', details: validation.errors });
    }

    const { phone, password } = req.body;
    const deviceInfo = req.headers['user-agent'] || req.body.deviceInfo || null;

    const result = await authService.loginUser({ phone, password, deviceInfo });

    return res.status(200).json({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
      user: result.user,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * POST /auth/refresh
 * Refresh access token using valid refresh token
 */
async function refreshToken(req, res, next) {
  try {
    const validation = validateRefreshInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: 'Validation failed', details: validation.errors });
    }

    const { refreshToken: token } = req.body;
    const result = await authService.refreshAccessToken({ refreshToken: token });

    return res.status(200).json({
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * POST /auth/logout
 * Revoke refresh token server-side
 */
async function logout(req, res, next) {
  try {
    const { refreshToken: token } = req.body;
    const result = await authService.logoutUser({ refreshToken: token });
    return res.status(200).json(result);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * GET /auth/me
 * Protected endpoint returning current user profile
 */
async function getMe(req, res, next) {
  try {
    const { userId } = req.user;
    const userRes = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);

    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(200).json({
      user: authService.sanitizeUser(userRes.rows[0]),
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  register,
  verifyOtp,
  login,
  refreshToken,
  logout,
  getMe,
};
