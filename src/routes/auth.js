const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const { authenticateToken } = require('../middleware/auth');

// Registration (CNIC-based FHIR matching)
router.post('/register', authController.register);

// OTP Verification
router.post('/verify-otp', authController.verifyOtp);

// Authentication Login
router.post('/login', authController.login);

// Token Refresh
router.post('/refresh', authController.refreshToken);

// Logout (Token Revocation)
router.post('/logout', authController.logout);

// Protected Profile Route
router.get('/me', authenticateToken, authController.getMe);

module.exports = router;
