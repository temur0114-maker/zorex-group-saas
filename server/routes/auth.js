const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getOne } = require('../db');

const IS_PROD = process.env.NODE_ENV === 'production';

function resolveJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || secret.includes('change_this')) {
    if (IS_PROD) {
      throw new Error('FATAL: Production muhitida kamida 32 belgili JWT_SECRET .env da bo‘lishi shart!');
    }
    console.warn('[SECURITY WARNING] JWT_SECRET sozlanmagan. Vaqtinchalik tasodifiy dev kalit yaratildi.');
    return crypto.randomBytes(48).toString('hex');
  }
  return secret;
}

const JWT_SECRET = resolveJwtSecret();

function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication token required.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = getOne('SELECT * FROM users WHERE id = ?', [decoded.id]);

    if (!user) return res.status(401).json({ error: 'Account no longer exists.' });
    if (user.status === 'Suspended') {
      return res.status(403).json({ error: 'Account suspended. Contact an administrator.' });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  next();
}

module.exports = { signToken, authenticate, requireAdmin };