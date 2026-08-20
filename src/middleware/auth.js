const jwt = require('jsonwebtoken');

/**
 * Middleware: authenticateToken
 * Verifies JWT access token and attaches req.user = { userId, patientId }
 */
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    return res.status(401).json({ error: 'Access token is required' });
  }

  const jwtSecret = process.env.JWT_SECRET || 'fallback_jwt_secret_dev';

  jwt.verify(token, jwtSecret, (err, decoded) => {
    if (err) {
      return res.status(401).json({ error: 'Invalid or expired access token' });
    }

    req.user = {
      userId: decoded.userId || decoded.id,
      patientId: decoded.patientId ?? decoded.patient_id ?? null,
    };

    next();
  });
}

module.exports = {
  authenticateToken,
};
