const {
  validateRegisterInput,
  validateLoginInput,
  validateOtpInput,
  validateLinkPatientInput,
} = require('../validators/authValidator');
const authService = require('../services/authService');
const pool = require('../db/pool');

/**
 * Flow 1: App-first registration
 * POST /auth/register
 */
async function register(req, res, next) {
  try {
    const validation = validateRegisterInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: 'Validation failed', details: validation.errors });
    }

    const { phone, email, password } = req.body;
    const result = await authService.registerUser({ phone, email, password });

    return res.status(201).json({
      message: 'Registration successful. OTP verification required.',
      user: result.user,
      otpInfo: result.otpMessage,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * Flow 2: Hospital-first linking (stub only)
 * POST /auth/link-patient
 */
async function linkPatient(req, res, next) {
  try {
    const userId = req.body.userId || req.body.user_id;
    const patientId = req.body.patientId || req.body.patient_id;

    const validation = validateLinkPatientInput({ userId, patientId });
    if (!validation.isValid) {
      return res.status(400).json({ error: 'Validation failed', details: validation.errors });
    }

    const updatedUser = await authService.linkPatient({ userId, patientId });

    return res.status(200).json({
      message: 'Patient record linked successfully',
      user: updatedUser,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * Flow 3: OTP verification
 * POST /auth/verify-otp
 */
async function verifyOtp(req, res, next) {
  try {
    const validation = validateOtpInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: 'Validation failed', details: validation.errors });
    }

    const { phone, code } = req.body;
    const updatedUser = await authService.verifyOtp({ phone, code });

    return res.status(200).json({
      message: 'OTP verified successfully',
      otpVerified: true,
      user: updatedUser,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * Flow 4: Login
 * POST /auth/login
 */
async function login(req, res, next) {
  try {
    const validation = validateLoginInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: 'Validation failed', details: validation.errors });
    }

    const { phone, password } = req.body;
    const result = await authService.loginUser({ phone, password });

    return res.status(200).json({
      message: 'Login successful',
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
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
 * Flow 5: Logout
 * POST /auth/logout
 */
async function logout(req, res, next) {
  try {
    const authHeader = req.headers['authorization'] || req.headers['Authorization'];
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
    const refreshToken = req.body.refreshToken || req.body.refresh_token || bearerToken;

    const result = await authService.logoutUser({ refreshToken });

    return res.status(200).json(result);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * Token Refresh
 * POST /auth/refresh
 */
async function refreshToken(req, res, next) {
  try {
    const refreshToken = req.body.refreshToken || req.body.refresh_token;

    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token is required' });
    }

    const result = await authService.refreshAccessToken({ refreshToken });

    return res.status(200).json({
      message: 'Token refreshed successfully',
      accessToken: result.accessToken,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    return next(error);
  }
}

/**
 * Protected route sample (Me / Current User Profile)
 * GET /auth/me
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
  linkPatient,
  verifyOtp,
  login,
  logout,
  refreshToken,
  getMe,
};
