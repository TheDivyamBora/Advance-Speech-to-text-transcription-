const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('./auth');

const router = express.Router();

// All admin routes require authentication AND the 'admin' role
router.use(requireAuth, requireRole('admin'));

// GET /api/admin/overview - summary stats, users list, and all transcripts
router.get('/overview', (req, res, next) => {
  try {
    const users = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.created_at,
                COUNT(CASE WHEN t.deleted_at IS NULL THEN t.id END) AS transcript_count
         FROM users u
         LEFT JOIN transcripts t ON t.user_id = u.id
         GROUP BY u.id
         ORDER BY u.id ASC`
      )
      .all();

    const transcripts = db
      .prepare(
        `SELECT t.id, t.title, t.language, t.word_count, t.duration_seconds, t.updated_at, t.deleted_at,
                u.name AS owner_name, u.email AS owner_email
         FROM transcripts t
         LEFT JOIN users u ON u.id = t.user_id
         ORDER BY t.updated_at DESC, t.id DESC`
      )
      .all();

    res.json({
      stats: {
        totalUsers: users.length,
        totalTranscripts: transcripts.length,
        adminCount: users.filter((u) => u.role === 'admin').length,
      },
      users,
      transcripts,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/users/:id/role - promote or demote a user
router.patch('/users/:id/role', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const nextRole = req.body.role;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (nextRole !== 'user' && nextRole !== 'admin') {
      return res.status(400).json({ error: 'Role must be "user" or "admin".' });
    }
    if (id === req.user.id) {
      return res.status(400).json({ error: 'You cannot change your own admin role.' });
    }

    const existing = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }

    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(nextRole, id);
    res.json({ user: { ...existing, role: nextRole } });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/transcripts/:id - remove any transcript
router.delete('/transcripts/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid transcript ID.' });
    }

    const result = db.prepare('DELETE FROM transcripts WHERE id = ?').run(id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Transcript not found.' });
    }

    res.json({ message: 'Transcript deleted by admin.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
