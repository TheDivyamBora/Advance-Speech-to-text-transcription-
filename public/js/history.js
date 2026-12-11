// History page: All, Recents, Starred, Recycle Bin, search, edit, export, and delete

document.addEventListener('DOMContentLoaded', () => {
  const searchInput = document.getElementById('searchInput');
  const historyContainer = document.getElementById('historyContainer');
  const serverErrorBanner = document.getElementById('serverErrorBanner');
  const emptyTrashBtn = document.getElementById('emptyTrashBtn');
  const viewTabs = document.querySelectorAll('.js-view-tab');

  const countAll = document.getElementById('countAll');
  const countRecents = document.getElementById('countRecents');
  const countStarred = document.getElementById('countStarred');
  const countTrash = document.getElementById('countTrash');

  // Modal elements
  const editModal = document.getElementById('editModal');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const cancelModalBtn = document.getElementById('cancelModalBtn');
  const saveModalBtn = document.getElementById('saveModalBtn');
  const modalTitleInput = document.getElementById('modalTitleInput');
  const modalContentInput = document.getElementById('modalContentInput');
  const modalMetaInfo = document.getElementById('modalMetaInfo');
  const modalDownloadTxtBtn = document.getElementById('modalDownloadTxtBtn');
  const modalDownloadPdfBtn = document.getElementById('modalDownloadPdfBtn');
  const openInRecorderLink = document.getElementById('openInRecorderLink');

  const params = new URLSearchParams(window.location.search);
  const initialView = ['all', 'recents', 'starred', 'trash'].includes(params.get('view'))
    ? params.get('view')
    : 'all';

  let activeView = initialView;
  let activeTranscript = null;
  let searchDebounce = null;
  let cachedList = [];

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function syncTabUi() {
    viewTabs.forEach((tab) => {
      const isSelected = tab.dataset.view === activeView;
      tab.classList.toggle('active', isSelected);
      tab.setAttribute('aria-selected', String(isSelected));
    });
  }

  function updateCounts(counts) {
    if (!counts) return;
    countAll.textContent = String(counts.all ?? 0);
    countRecents.textContent = String(counts.recents ?? 0);
    countStarred.textContent = String(counts.starred ?? 0);
    countTrash.textContent = String(counts.trash ?? 0);
  }

  function renderEmptyState(isSearch) {
    if (isSearch) {
      historyContainer.innerHTML = `
        <div class="card empty-state">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <h3>No matching transcripts</h3>
          <p>Try a different keyword in the search box.</p>
        </div>
      `;
      return;
    }

    if (activeView === 'starred') {
      historyContainer.innerHTML = `
        <div class="card empty-state">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
          <h3>No starred transcripts yet</h3>
          <p>Click the star icon on any transcript to pin important notes here.</p>
        </div>
      `;
      return;
    }

    if (activeView === 'trash') {
      historyContainer.innerHTML = `
        <div class="card empty-state">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          </svg>
          <h3>Recycle Bin is empty</h3>
          <p>Deleted transcripts appear here so you can restore them anytime.</p>
        </div>
      `;
      return;
    }

    historyContainer.innerHTML = `
      <div class="card empty-state">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
        <h3>No saved transcripts yet</h3>
        <p>Record your first voice note and click Save Transcript to see it here.</p>
        <a href="/recorder.html" class="btn btn-primary">Start Recording</a>
      </div>
    `;
  }

  function renderTranscripts(list, searchTerm) {
    emptyTrashBtn.classList.toggle('empty-btn-hidden', !(activeView === 'trash' && list.length > 0));

    if (!list.length) {
      renderEmptyState(Boolean(searchTerm));
      return;
    }

    const isTrash = activeView === 'trash';

    const cardsHtml = list
      .map((item) => {
        const isStarred = Boolean(item.is_starred);
        const starBtnHtml = isTrash
          ? ''
          : `<button class="star-btn ${isStarred ? 'starred' : ''} js-star-btn" type="button" data-id="${item.id}" aria-label="${isStarred ? 'Remove star' : 'Star transcript'}" title="${isStarred ? 'Remove star' : 'Star transcript'}">
               <svg width="16" height="16" viewBox="0 0 24 24" fill="${isStarred ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                 <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
               </svg>
             </button>`;

        const dateLabel = isTrash
          ? `Deleted: ${formatDate(item.deleted_at)}`
          : formatDate(item.updated_at || item.created_at);

        const actionsHtml = isTrash
          ? `
            <button class="btn btn-primary btn-sm js-restore-btn" type="button" data-id="${item.id}">
              Restore
            </button>
            <button class="btn btn-danger btn-sm js-perm-delete-btn" type="button" data-id="${item.id}">
              Delete Forever
            </button>
          `
          : `
            <button class="btn btn-primary btn-sm js-open-btn" type="button" data-id="${item.id}">
              Open &amp; Edit
            </button>
            <button class="btn btn-secondary btn-sm js-txt-btn" type="button" data-id="${item.id}">
              .txt
            </button>
            <button class="btn btn-secondary btn-sm js-pdf-btn" type="button" data-id="${item.id}">
              .pdf
            </button>
            <button class="btn btn-danger btn-sm js-delete-btn" type="button" data-id="${item.id}">
              Move to Bin
            </button>
          `;

        return `
          <article class="card history-card" data-id="${item.id}">
            <div>
              <div class="history-card-head">
                <h3 class="history-card-title">${escapeHtml(item.title)}</h3>
                ${starBtnHtml}
              </div>
              <div class="history-meta">
                <span>${dateLabel}</span>
                <span>${escapeHtml(item.language || 'en-IN')}</span>
                <span>${item.word_count || 0} words</span>
                <span>${formatDuration(item.duration_seconds)}</span>
              </div>
              <p class="history-snippet">${escapeHtml(item.content)}</p>
            </div>

            <div class="history-card-actions">${actionsHtml}</div>
          </article>
        `;
      })
      .join('');

    historyContainer.innerHTML = `<div class="history-grid">${cardsHtml}</div>`;
  }

  function renderAuthRequiredState() {
    searchInput.disabled = true;
    emptyTrashBtn.classList.add('empty-btn-hidden');
    historyContainer.innerHTML = `
      <div class="card empty-state">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
        <h3>Sign in to view your saved transcripts</h3>
        <p>Your transcripts are private to your account. Sign in or create a free local account to manage your history.</p>
        <div class="action-group" style="justify-content: center;">
          <a href="/login.html?next=%2Fhistory.html" class="btn btn-primary">Login</a>
          <a href="/signup.html?next=%2Fhistory.html" class="btn btn-secondary">Create Account</a>
        </div>
      </div>
    `;
  }

  async function fetchTranscripts(searchTerm = '') {
    try {
      serverErrorBanner.classList.add('hidden');
      const queryParams = new URLSearchParams({ view: activeView });
      if (searchTerm.trim()) {
        queryParams.set('search', searchTerm.trim());
      }

      const response = await fetch(`/api/transcripts?${queryParams.toString()}`);

      if (response.status === 401) {
        renderAuthRequiredState();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to load transcripts.');
      }

      searchInput.disabled = false;
      cachedList = data.transcripts || [];
      updateCounts(data.counts);
      renderTranscripts(cachedList, searchTerm.trim());
    } catch (err) {
      serverErrorBanner.classList.remove('hidden');
      historyContainer.innerHTML = '';
    }
  }

  function openEditModal(transcript) {
    activeTranscript = transcript;
    modalTitleInput.value = transcript.title;
    modalContentInput.value = transcript.content;
    modalMetaInfo.innerHTML = `
      <span>Saved: ${formatDate(transcript.updated_at || transcript.created_at)}</span>
      <span>Language: ${escapeHtml(transcript.language || 'en-IN')}</span>
      <span>Duration: ${formatDuration(transcript.duration_seconds)}</span>
    `;
    openInRecorderLink.href = `/recorder.html?id=${transcript.id}`;
    editModal.classList.remove('hidden');
    modalTitleInput.focus();
  }

  function closeEditModal() {
    editModal.classList.add('hidden');
    activeTranscript = null;
  }

  async function saveModalChanges() {
    if (!activeTranscript) return;
    const title = modalTitleInput.value.trim() || activeTranscript.title;
    const content = modalContentInput.value;

    if (!content.trim()) {
      showToast('Transcript content cannot be empty.');
      return;
    }

    saveModalBtn.disabled = true;
    try {
      const response = await fetch(`/api/transcripts/${activeTranscript.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update transcript.');
      }

      closeEditModal();
      showToast('Transcript updated.');
      fetchTranscripts(searchInput.value);
    } catch (err) {
      showToast(err.message || 'Could not update transcript.');
    } finally {
      saveModalBtn.disabled = false;
    }
  }

  async function toggleStar(id) {
    try {
      const response = await fetch(`/api/transcripts/${id}/star`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not update star.');
      }
      showToast(data.transcript.is_starred ? 'Added to Starred.' : 'Removed from Starred.');
      fetchTranscripts(searchInput.value);
    } catch (err) {
      showToast(err.message || 'Could not update star.');
    }
  }

  async function moveToTrash(id) {
    try {
      const response = await fetch(`/api/transcripts/${id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not move to Recycle Bin.');
      }
      showToast('Moved to Recycle Bin.');
      fetchTranscripts(searchInput.value);
    } catch (err) {
      showToast(err.message || 'Could not move to Recycle Bin.');
    }
  }

  async function restoreFromTrash(id) {
    try {
      const response = await fetch(`/api/transcripts/${id}/restore`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not restore transcript.');
      }
      showToast('Transcript restored.');
      fetchTranscripts(searchInput.value);
    } catch (err) {
      showToast(err.message || 'Could not restore transcript.');
    }
  }

  async function deleteForever(id) {
    const item = cachedList.find((t) => t.id === id);
    const name = item ? `"${item.title}"` : 'this transcript';
    if (!window.confirm(`Permanently delete ${name}? This cannot be undone.`)) {
      return;
    }

    try {
      const response = await fetch(`/api/transcripts/${id}?permanent=true`, {
        method: 'DELETE',
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not delete transcript.');
      }
      showToast('Transcript permanently deleted.');
      fetchTranscripts(searchInput.value);
    } catch (err) {
      showToast(err.message || 'Could not delete transcript.');
    }
  }

  emptyTrashBtn.addEventListener('click', async () => {
    if (!window.confirm('Permanently delete all items in your Recycle Bin?')) {
      return;
    }

    try {
      const response = await fetch('/api/transcripts/trash/empty', { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not empty Recycle Bin.');
      }
      showToast('Recycle Bin emptied.');
      fetchTranscripts(searchInput.value);
    } catch (err) {
      showToast(err.message || 'Could not empty Recycle Bin.');
    }
  });

  viewTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const order = ['all', 'recents', 'starred', 'trash'];
      const prevIdx = order.indexOf(activeView);
      activeView = tab.dataset.view || 'all';
      const nextIdx = order.indexOf(activeView);
      syncTabUi();
      if (typeof triggerAnimation === 'function') {
        triggerAnimation(historyContainer, nextIdx >= prevIdx ? 'swap-in-left' : 'swap-in-right');
      }
      if (window.history.replaceState) {
        const nextUrl = activeView === 'all' ? '/history.html' : `/history.html?view=${activeView}`;
        window.history.replaceState({}, '', nextUrl);
      }
      fetchTranscripts(searchInput.value);
    });
  });

  historyContainer.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-id]');
    if (!btn) return;

    const id = Number(btn.dataset.id);
    const item = cachedList.find((t) => t.id === id);
    if (!item) return;

    if (btn.classList.contains('js-star-btn')) {
      toggleStar(id);
    } else if (btn.classList.contains('js-open-btn')) {
      openEditModal(item);
    } else if (btn.classList.contains('js-txt-btn')) {
      downloadTextFile(item.title, item.content);
      showToast('Downloaded .txt file.');
    } else if (btn.classList.contains('js-pdf-btn')) {
      const meta = `${formatDate(item.updated_at || item.created_at)}  ·  ${item.language}  ·  ${item.word_count} words`;
      downloadPdfFile(item.title, item.content, meta);
      showToast('Downloaded .pdf file.');
    } else if (btn.classList.contains('js-delete-btn')) {
      moveToTrash(id);
    } else if (btn.classList.contains('js-restore-btn')) {
      restoreFromTrash(id);
    } else if (btn.classList.contains('js-perm-delete-btn')) {
      deleteForever(id);
    }
  });

  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      fetchTranscripts(searchInput.value);
    }, 200);
  });

  closeModalBtn.addEventListener('click', closeEditModal);
  cancelModalBtn.addEventListener('click', closeEditModal);
  saveModalBtn.addEventListener('click', saveModalChanges);

  modalDownloadTxtBtn.addEventListener('click', () => {
    if (!activeTranscript) return;
    downloadTextFile(modalTitleInput.value || activeTranscript.title, modalContentInput.value);
    showToast('Downloaded .txt file.');
  });

  modalDownloadPdfBtn.addEventListener('click', () => {
    if (!activeTranscript) return;
    const title = modalTitleInput.value || activeTranscript.title;
    const content = modalContentInput.value;
    const words = content.trim() ? content.trim().split(/\s+/).length : 0;
    const meta = `${formatDate(activeTranscript.updated_at || activeTranscript.created_at)}  ·  ${activeTranscript.language}  ·  ${words} words`;
    downloadPdfFile(title, content, meta);
    showToast('Downloaded .pdf file.');
  });

  editModal.addEventListener('click', (event) => {
    if (event.target === editModal) {
      closeEditModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !editModal.classList.contains('hidden')) {
      closeEditModal();
    }
  });

  syncTabUi();
  fetchTranscripts();
});
