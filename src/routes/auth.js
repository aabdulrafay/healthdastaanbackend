const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const { authenticateToken } = require('../middleware/auth');

// Flow 1 — App-first registration
router.post('/register', authController.register);
router.post('/signup', authController.register); // Alias

// Flow 2 — Hospital-first linking (stub only)
router.post('/link-patient', authController.linkPatient);

// Flow 3 — OTP verification
router.post('/verify-otp', authController.verifyOtp);

// Flow 4 — Login
router.post('/login', authController.login);

// Flow 5 — Logout
router.post('/logout', authController.logout);

// Token Refresh
router.post('/refresh', authController.refreshToken);

// Protected user profile route
router.get('/me', authenticateToken, authController.getMe);

module.exports = router;
