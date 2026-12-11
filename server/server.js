const path = require('path');
const express = require('express');
const authRouter = require('./routes/auth');
const transcriptsRouter = require('./routes/transcripts');
const transcribeRouter = require('./routes/transcribe');
const adminRouter = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '2mb' }));
app.use(authRouter.attachUser);

const PROTECTED_PAGES = new Set([
  '/index.html',
  '/recorder.html',
  '/history.html',
  '/about.html',
  '/admin.html',
]);

// Require authentication before entering the landing page or app pages
app.get('/', (req, res) => {
  if (!req.user) {
    return res.redirect('/login.html');
  }
  return res.redirect('/index.html');
});

app.use((req, res, next) => {
  if (req.method !== 'GET') return next();

  if (PROTECTED_PAGES.has(req.path) && !req.user) {
    return res.redirect(`/login.html?next=${encodeURIComponent(req.originalUrl)}`);
  }

  if ((req.path === '/login.html' || req.path === '/signup.html') && req.user) {
    return res.redirect('/index.html');
  }

  next();
});

// Serve static frontend files from /public (index: false lets GET / handle auth gate)
app.use(express.static(path.join(__dirname, '..', 'public'), { index: false }));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', app: 'VaakLipi' });
});

// Auth, transcript CRUD, admin authorization, and local transcription routes
app.use('/api/auth', authRouter);
app.use('/api/transcripts', transcriptsRouter);
app.use('/api/transcribe', transcribeRouter);
app.use('/api/admin', adminRouter);

// Return JSON 404 for unknown API routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

// Centralized error handler so unexpected errors do not crash the server
app.use((err, req, res, next) => {
  console.error('Server error:', err.message);
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Audio file is too long. Please use a shorter recording.' });
  }
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

app.listen(PORT, () => {
  console.log(`VaakLipi is running at http://localhost:${PORT}`);
  transcribeRouter.warmDefaultModel();
});
