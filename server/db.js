const crypto = require('crypto');
const path = require('path');
const Database = require('better-sqlite3');

// Store the SQLite database inside the server folder
const dbPath = path.join(__dirname, 'vaaklipi.db');
const db = new Database(dbPath);

// Enable WAL mode and foreign keys
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create users, sessions, and transcripts tables on startup
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS transcripts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en-IN',
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    word_count INTEGER NOT NULL DEFAULT 0,
    is_starred INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// Safely upgrade older database tables if columns are missing
const userColumns = db.prepare('PRAGMA table_info(users)').all();
if (!userColumns.some((col) => col.name === 'role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
}

const transcriptColumns = db.prepare('PRAGMA table_info(transcripts)').all();
if (!transcriptColumns.some((col) => col.name === 'user_id')) {
  db.exec('ALTER TABLE transcripts ADD COLUMN user_id INTEGER');
}
if (!transcriptColumns.some((col) => col.name === 'is_starred')) {
  db.exec('ALTER TABLE transcripts ADD COLUMN is_starred INTEGER NOT NULL DEFAULT 0');
}
if (!transcriptColumns.some((col) => col.name === 'deleted_at')) {
  db.exec('ALTER TABLE transcripts ADD COLUMN deleted_at TEXT DEFAULT NULL');
}

// Normalize any mixed-case emails in existing database rows so lowercase login queries always match
const mixedCaseUsers = db.prepare('SELECT id, email FROM users WHERE email != LOWER(email)').all();
for (const u of mixedCaseUsers) {
  const lower = u.email.toLowerCase();
  const conflict = db.prepare('SELECT id FROM users WHERE email = ?').get(lower);
  if (!conflict) {
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(lower, u.id);
  }
}

function hashSeedPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

// Seed dummy accounts and sample transcripts if they do not exist yet
function seedDummyAccounts() {
  const dummyUsers = [
    {
      name: 'Admin User',
      email: 'admin@vaaklipi.edu',
      password: 'admin123',
      role: 'admin',
      sampleTranscripts: [
        {
          title: 'Project Review Checklist',
          content: '[00:00] Verify live speech recognition, audio and video upload, timestamps, and role-based access control.',
          language: 'en-IN',
          duration_seconds: 18,
        },
      ],
    },
    {
      name: 'Divyam Bora',
      email: 'divyam@vaaklipi.edu',
      password: 'student123',
      role: 'user',
      sampleTranscripts: [
        {
          title: 'DBMS Normalization Lecture',
          content:
            '[00:00] First normal form ensures every column holds atomic values.\n[00:12] Second normal form removes partial dependencies on composite primary keys.',
          language: 'en-IN',
          duration_seconds: 26,
          is_starred: 1,
        },
        {
          title: 'Operating Systems Lab Notes',
          content:
            '[00:00] Round robin scheduling assigns a fixed time quantum to each process in the ready queue.',
          language: 'en-IN',
          duration_seconds: 15,
          is_starred: 0,
        },
      ],
    },
    {
      name: 'Jay Koranga',
      email: 'jay@vaaklipi.edu',
      password: 'student123',
      role: 'user',
      sampleTranscripts: [
        {
          title: 'Seminar Introduction Draft',
          content:
            '[00:00] Good morning everyone, today I will present VaakLipi, our browser-based speech to text workspace.',
          language: 'en-IN',
          duration_seconds: 14,
        },
      ],
    },
  ];

  const now = new Date().toISOString();
  const findUser = db.prepare('SELECT id FROM users WHERE email = ?');
  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const insertTranscript = db.prepare(
    `INSERT INTO transcripts (user_id, title, content, language, duration_seconds, word_count, is_starred, deleted_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
  );

  for (const account of dummyUsers) {
    const email = account.email.trim().toLowerCase();
    const existing = findUser.get(email);
    if (existing) continue;

    const res = insertUser.run(
      account.name,
      email,
      hashSeedPassword(account.password),
      account.role,
      now
    );
    const userId = Number(res.lastInsertRowid);

    for (const sample of account.sampleTranscripts) {
      const words = sample.content.trim().split(/\s+/).length;
      insertTranscript.run(
        userId,
        sample.title,
        sample.content,
        sample.language,
        sample.duration_seconds,
        words,
        sample.is_starred ? 1 : 0,
        now,
        now
      );
    }
  }
}

seedDummyAccounts();

module.exports = db;
