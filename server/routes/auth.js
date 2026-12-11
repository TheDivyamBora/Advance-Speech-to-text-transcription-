const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const { createRateLimiter, getClientIp } = require('../middleware/rateLimit');

const router = express.Router();

const SESSION_COOKIE = 'vaaklipi_session';
const SESSION_DAYS = 7;
const FIFTEEN_MINUTES = 15 * 60 * 1000;

function loginAccountKey(req) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return `${getClientIp(req)}:${email || 'unknown'}`;
}

// Rate limiters for authentication endpoints
const loginIpLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  maxRequests: 20,
  message: (minutes) =>
    `Too many login requests from this IP. Please try again in ${minutes} minute(s).`,
});

const loginAccountLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  maxRequests: 5,
  keyGenerator: loginAccountKey,
  message: (minutes) =>
    `Too many failed login attempts for this account. Please try again in ${minutes} minute(s).`,
});

const signupLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  maxRequests: 5,
  message: (minutes) =>
    `Too many signup attempts. Please try again in ${minutes} minute(s).`,
});

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const parts = (storedHash || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuffer.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derived);
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  db.prepare(
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).run(token, userId, now.toISOString(), expires.toISOString());

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  });
}

// Middleware: attach req.user if a valid session cookie is present
function attachUser(req, res, next) {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (!token) {
      req.user = null;
      return next();
    }

    const row = db
      .prepare(
        `SELECT users.id, users.name, users.email, users.role, sessions.expires_at
         FROM sessions
         JOIN users ON users.id = sessions.user_id
         WHERE sessions.token = ?`
      )
      .get(token);

    if (!row || new Date(row.expires_at) <= new Date()) {
      if (row) {
        db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      }
      req.user = null;
      return next();
    }

    req.user = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role || 'user',
    };
    req.sessionToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

// Authentication check: requires a valid signed-in session
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  next();
}

// Role-based authorization check: requires one of the allowed roles
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: you do not have permission for this action.' });
    }
    next();
  };
}

// POST /api/auth/signup - public registration always creates a standard 'user' role
router.post('/signup', signupLimiter, (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = hashPassword(password);
    const now = new Date().toISOString();
    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, passwordHash, 'user', now);

    const user = { id: Number(result.lastInsertRowid), name, email, role: 'user' };
    createSession(res, user.id);

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', loginIpLimiter, loginAccountLimiter, (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const row = db
      .prepare('SELECT id, name, email, role, password_hash FROM users WHERE LOWER(email) = ?')
      .get(email);

    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Reset per-account failed attempt counter on successful sign in
    loginAccountLimiter.resetKey(loginAccountKey(req));
    createSession(res, row.id);
    res.json({
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role || 'user',
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res, next) => {
  try {
    if (req.sessionToken) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
    }
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ message: 'Signed out successfully.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  res.json({ user: req.user || null });
});

router.attachUser = attachUser;
router.requireAuth = requireAuth;
router.requireRole = requireRole;

module.exports = router;
