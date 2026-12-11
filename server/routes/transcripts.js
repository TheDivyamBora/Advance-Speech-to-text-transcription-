const express = require('express');
const db = require('../db');
const { requireAuth } = require('./auth');

const router = express.Router();

function countWords(text) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function canAccessTranscript(transcript, user) {
  return transcript.user_id === user.id || user.role === 'admin';
}

function getViewCounts(userId) {
  const activeCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM transcripts WHERE user_id = ? AND deleted_at IS NULL')
    .get(userId).cnt;
  const starredCount = db
    .prepare(
      'SELECT COUNT(*) AS cnt FROM transcripts WHERE user_id = ? AND deleted_at IS NULL AND is_starred = 1'
    )
    .get(userId).cnt;
  const trashCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM transcripts WHERE user_id = ? AND deleted_at IS NOT NULL')
    .get(userId).cnt;

  return {
    all: activeCount,
    recents: Math.min(10, activeCount),
    starred: starredCount,
    trash: trashCount,
  };
}

// All transcript routes require an authenticated user
router.use(requireAuth);

// GET /api/transcripts?view=all|recents|starred|trash&search=...
router.get('/', (req, res, next) => {
  try {
    const view = ['all', 'recents', 'starred', 'trash'].includes(req.query.view)
      ? req.query.view
      : 'all';
    const search = (req.query.search || '').trim();
    const pattern = `%${search}%`;
    let rows;

    if (view === 'trash') {
      rows = search
        ? db
            .prepare(
              `SELECT * FROM transcripts
               WHERE user_id = ? AND deleted_at IS NOT NULL AND (title LIKE ? OR content LIKE ?)
               ORDER BY deleted_at DESC, id DESC`
            )
            .all(req.user.id, pattern, pattern)
        : db
            .prepare(
              `SELECT * FROM transcripts
               WHERE user_id = ? AND deleted_at IS NOT NULL
               ORDER BY deleted_at DESC, id DESC`
            )
            .all(req.user.id);
    } else if (view === 'starred') {
      rows = search
        ? db
            .prepare(
              `SELECT * FROM transcripts
               WHERE user_id = ? AND deleted_at IS NULL AND is_starred = 1 AND (title LIKE ? OR content LIKE ?)
               ORDER BY updated_at DESC, id DESC`
            )
            .all(req.user.id, pattern, pattern)
        : db
            .prepare(
              `SELECT * FROM transcripts
               WHERE user_id = ? AND deleted_at IS NULL AND is_starred = 1
               ORDER BY updated_at DESC, id DESC`
            )
            .all(req.user.id);
    } else if (view === 'recents') {
      rows = search
        ? db
            .prepare(
              `SELECT * FROM transcripts
               WHERE user_id = ? AND deleted_at IS NULL AND (title LIKE ? OR content LIKE ?)
               ORDER BY updated_at DESC, id DESC
               LIMIT 10`
            )
            .all(req.user.id, pattern, pattern)
        : db
            .prepare(
              `SELECT * FROM transcripts
               WHERE user_id = ? AND deleted_at IS NULL
               ORDER BY updated_at DESC, id DESC
               LIMIT 10`
            )
            .all(req.user.id);
    } else {
      rows = search
        ? db
            .prepare(
              `SELECT * FROM transcripts
               WHERE user_id = ? AND deleted_at IS NULL AND (title LIKE ? OR content LIKE ?)
               ORDER BY updated_at DESC, id DESC`
            )
            .all(req.user.id, pattern, pattern)
        : db
            .prepare(
              `SELECT * FROM transcripts
               WHERE user_id = ? AND deleted_at IS NULL
               ORDER BY updated_at DESC, id DESC`
            )
            .all(req.user.id);
    }

    res.json({
      transcripts: rows,
      counts: getViewCounts(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/transcripts/trash/empty - permanently remove all items in Recycle Bin
router.delete('/trash/empty', (req, res, next) => {
  try {
    const result = db
      .prepare('DELETE FROM transcripts WHERE user_id = ? AND deleted_at IS NOT NULL')
      .run(req.user.id);

    res.json({
      message: 'Recycle Bin emptied.',
      deletedCount: result.changes,
      counts: getViewCounts(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/transcripts/:id - fetch a transcript if owned by user (or admin)
router.get('/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid transcript ID.' });
    }

    const row = db.prepare('SELECT * FROM transcripts WHERE id = ?').get(id);
    if (!row) {
      return res.status(404).json({ error: 'Transcript not found.' });
    }
    if (!canAccessTranscript(row, req.user)) {
      return res.status(403).json({ error: 'Forbidden: you do not own this transcript.' });
    }

    res.json({ transcript: row });
  } catch (err) {
    next(err);
  }
});

// POST /api/transcripts - save a new transcript owned by the signed-in user
router.post('/', (req, res, next) => {
  try {
    const rawTitle = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const content = typeof req.body.content === 'string' ? req.body.content : '';
    const language = typeof req.body.language === 'string' && req.body.language.trim()
      ? req.body.language.trim()
      : 'en-IN';
    const durationSeconds = Math.max(0, Math.floor(Number(req.body.duration_seconds) || 0));
    const isStarred = req.body.is_starred ? 1 : 0;

    if (!content.trim()) {
      return res.status(400).json({ error: 'Transcript content cannot be empty.' });
    }

    const now = new Date().toISOString();
    const title = rawTitle || `Transcript ${new Date().toLocaleDateString('en-IN')}`;
    const wordCount = countWords(content);

    const result = db
      .prepare(
        `INSERT INTO transcripts (user_id, title, content, language, duration_seconds, word_count, is_starred, deleted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
      )
      .run(req.user.id, title, content, language, durationSeconds, wordCount, isStarred, now, now);

    const created = db
      .prepare('SELECT * FROM transcripts WHERE id = ?')
      .get(result.lastInsertRowid);

    res.status(201).json({ transcript: created });
  } catch (err) {
    next(err);
  }
});

// PUT /api/transcripts/:id - update a transcript if owned by user (or admin)
router.put('/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid transcript ID.' });
    }

    const existing = db.prepare('SELECT * FROM transcripts WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Transcript not found.' });
    }
    if (!canAccessTranscript(existing, req.user)) {
      return res.status(403).json({ error: 'Forbidden: you cannot edit another user\'s transcript.' });
    }
    if (existing.deleted_at) {
      return res.status(400).json({ error: 'Restore this transcript from Recycle Bin before editing.' });
    }

    const rawTitle = typeof req.body.title === 'string' ? req.body.title.trim() : existing.title;
    const content = typeof req.body.content === 'string' ? req.body.content : existing.content;
    const language = typeof req.body.language === 'string' && req.body.language.trim()
      ? req.body.language.trim()
      : existing.language;
    const durationSeconds = req.body.duration_seconds !== undefined
      ? Math.max(0, Math.floor(Number(req.body.duration_seconds) || 0))
      : existing.duration_seconds;

    if (!content.trim()) {
      return res.status(400).json({ error: 'Transcript content cannot be empty.' });
    }

    const title = rawTitle || existing.title;
    const wordCount = countWords(content);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE transcripts
       SET title = ?, content = ?, language = ?, duration_seconds = ?, word_count = ?, updated_at = ?
       WHERE id = ?`
    ).run(title, content, language, durationSeconds, wordCount, now, id);

    const updated = db.prepare('SELECT * FROM transcripts WHERE id = ?').get(id);
    res.json({ transcript: updated });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/transcripts/:id/star - toggle or set starred status
router.patch('/:id/star', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid transcript ID.' });
    }

    const existing = db.prepare('SELECT * FROM transcripts WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Transcript not found.' });
    }
    if (!canAccessTranscript(existing, req.user)) {
      return res.status(403).json({ error: 'Forbidden: you do not own this transcript.' });
    }
    if (existing.deleted_at) {
      return res.status(400).json({ error: 'Cannot star a transcript in Recycle Bin.' });
    }

    const nextStar =
      typeof req.body?.starred === 'boolean'
        ? (req.body.starred ? 1 : 0)
        : (existing.is_starred ? 0 : 1);

    db.prepare('UPDATE transcripts SET is_starred = ? WHERE id = ?').run(nextStar, id);
    const updated = db.prepare('SELECT * FROM transcripts WHERE id = ?').get(id);

    res.json({
      transcript: updated,
      counts: getViewCounts(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/transcripts/:id/restore - restore a transcript from Recycle Bin
router.post('/:id/restore', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid transcript ID.' });
    }

    const existing = db.prepare('SELECT * FROM transcripts WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Transcript not found.' });
    }
    if (!canAccessTranscript(existing, req.user)) {
      return res.status(403).json({ error: 'Forbidden: you do not own this transcript.' });
    }

    db.prepare('UPDATE transcripts SET deleted_at = NULL WHERE id = ?').run(id);
    const restored = db.prepare('SELECT * FROM transcripts WHERE id = ?').get(id);

    res.json({
      transcript: restored,
      message: 'Transcript restored.',
      counts: getViewCounts(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/transcripts/:id - move to Recycle Bin, or permanently delete if already trashed or ?permanent=true
router.delete('/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid transcript ID.' });
    }

    const existing = db.prepare('SELECT * FROM transcripts WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Transcript not found.' });
    }
    if (!canAccessTranscript(existing, req.user)) {
      return res.status(403).json({ error: 'Forbidden: you cannot delete another user\'s transcript.' });
    }

    const permanent = req.query.permanent === 'true' || Boolean(existing.deleted_at);

    if (permanent) {
      db.prepare('DELETE FROM transcripts WHERE id = ?').run(id);
      return res.json({
        message: 'Transcript permanently deleted.',
        permanent: true,
        counts: getViewCounts(req.user.id),
      });
    }

    const deletedAt = new Date().toISOString();
    db.prepare('UPDATE transcripts SET deleted_at = ? WHERE id = ?').run(deletedAt, id);

    res.json({
      message: 'Moved to Recycle Bin.',
      permanent: false,
      counts: getViewCounts(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
