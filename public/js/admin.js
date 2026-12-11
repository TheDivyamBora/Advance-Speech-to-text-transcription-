// Admin dashboard: role-based access control and user/transcript management

document.addEventListener('DOMContentLoaded', () => {
  const adminContent = document.getElementById('adminContent');

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text ?? '');
    return div.innerHTML;
  }

  function renderBlockedCard(title, message, showLoginButtons) {
    const actionsHtml = showLoginButtons
      ? `<div class="action-group" style="justify-content: center;">
           <a href="/login.html?next=%2Fadmin.html" class="btn btn-primary">Sign In</a>
         </div>`
      : `<div class="action-group" style="justify-content: center;">
           <a href="/recorder.html" class="btn btn-secondary">Go to Recorder</a>
           <a href="/history.html" class="btn btn-primary">My History</a>
         </div>`;

    adminContent.innerHTML = `
      <div class="card empty-state">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(message)}</p>
        ${actionsHtml}
      </div>
    `;
  }

  async function loadOverview() {
    try {
      const response = await fetch('/api/admin/overview');

      if (response.status === 401) {
        renderBlockedCard(
          'Sign in required',
          'Please sign in with an Admin account to view this dashboard.',
          true
        );
        return;
      }

      if (response.status === 403) {
        renderBlockedCard(
          '403 Forbidden — Admin Role Required',
          'Your account is signed in as a standard user and does not have permission to access the Admin dashboard.',
          false
        );
        return;
      }

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to load admin overview.');
      }

      renderDashboard(data);
    } catch (err) {
      renderBlockedCard('Unable to load dashboard', err.message || 'Could not reach server.', false);
    }
  }

  function renderDashboard(data) {
    const { stats, users, transcripts } = data;
    const currentUserId = window.vaaklipiUser ? window.vaaklipiUser.id : null;

    const usersRows = users
      .map((u) => {
        const isSelf = u.id === currentUserId;
        const nextRole = u.role === 'admin' ? 'user' : 'admin';
        const roleBtn = isSelf
          ? '<span style="color: var(--text-soft); font-size: 0.82rem;">Current session</span>'
          : `<button class="btn btn-secondary btn-sm js-role-btn" type="button" data-id="${u.id}" data-role="${nextRole}">
               Make ${nextRole}
             </button>`;

        return `
          <tr>
            <td><strong>${escapeHtml(u.name)}</strong></td>
            <td>${escapeHtml(u.email)}</td>
            <td><span class="role-badge ${u.role === 'admin' ? 'admin' : ''}">${escapeHtml(u.role)}</span></td>
            <td>${u.transcript_count}</td>
            <td>${formatDate(u.created_at)}</td>
            <td>${roleBtn}</td>
          </tr>
        `;
      })
      .join('');

    const transcriptRows = transcripts.length
      ? transcripts
          .map((t) => {
            return `
              <tr>
                <td><strong>${escapeHtml(t.title)}</strong></td>
                <td>${escapeHtml(t.owner_name || 'Unknown')}</td>
                <td>${escapeHtml(t.language)}</td>
                <td>${t.word_count}</td>
                <td>${formatDuration(t.duration_seconds)}</td>
                <td>${formatDate(t.updated_at)}</td>
                <td>
                  <button class="btn btn-danger btn-sm js-admin-del-btn" type="button" data-id="${t.id}">Delete</button>
                </td>
              </tr>
            `;
          })
          .join('')
      : '<tr><td colspan="7" style="color: var(--text-soft); text-align: center;">No transcripts saved yet.</td></tr>';

    adminContent.innerHTML = `
      <section class="admin-stats">
        <div class="card admin-stat-card">
          <span class="admin-stat-num">${stats.totalUsers}</span>
          <span class="admin-stat-label">Registered Users</span>
        </div>
        <div class="card admin-stat-card">
          <span class="admin-stat-num">${stats.totalTranscripts}</span>
          <span class="admin-stat-label">Saved Transcripts</span>
        </div>
        <div class="card admin-stat-card">
          <span class="admin-stat-num">${stats.adminCount}</span>
          <span class="admin-stat-label">Admin Accounts</span>
        </div>
      </section>

      <section class="card table-card">
        <h2>Users &amp; Roles</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Transcripts</th>
                <th>Joined</th>
                <th>Authorization</th>
              </tr>
            </thead>
            <tbody>${usersRows}</tbody>
          </table>
        </div>
      </section>

      <section class="card table-card">
        <h2>All Saved Transcripts</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Owner</th>
                <th>Language</th>
                <th>Words</th>
                <th>Duration</th>
                <th>Updated</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${transcriptRows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  adminContent.addEventListener('click', async (event) => {
    const roleBtn = event.target.closest('.js-role-btn');
    if (roleBtn) {
      const id = Number(roleBtn.dataset.id);
      const role = roleBtn.dataset.role;
      roleBtn.disabled = true;

      try {
        const res = await fetch(`/api/admin/users/${id}/role`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not update role.');
        showToast(`Updated role to ${role}.`);
        loadOverview();
      } catch (err) {
        showToast(err.message);
        roleBtn.disabled = false;
      }
      return;
    }

    const delBtn = event.target.closest('.js-admin-del-btn');
    if (delBtn) {
      const id = Number(delBtn.dataset.id);
      if (!window.confirm('Delete this transcript as admin?')) return;

      try {
        const res = await fetch(`/api/admin/transcripts/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not delete transcript.');
        showToast('Transcript deleted.');
        loadOverview();
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  if (window.vaaklipiAuthReady) {
    window.vaaklipiAuthReady.then(() => loadOverview());
  } else {
    loadOverview();
  }
});
