// Home page: live preview typing animation & quick Recents preview for the signed-in user

document.addEventListener('DOMContentLoaded', async () => {
  // Subtle live dictation typing preview on the hero card
  const previewTextEl = document.getElementById('heroPreviewText');
  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (previewTextEl && !prefersReduced) {
    const samples = [
      '"In today\'s seminar we covered lexical analysis and syntax trees. Make sure to submit the lab assignment before Friday."',
      '"First normal form keeps every column atomic, and second normal form removes partial dependencies."',
      '"Upload a lecture video to get timestamped lines and click any sentence to jump straight to that moment."',
    ];
    let sampleIdx = 0;
    let charIdx = samples[0].length;
    let deleting = false;

    function tickPreview() {
      const target = samples[sampleIdx];
      if (!deleting) {
        charIdx += 1;
        previewTextEl.textContent = target.slice(0, charIdx);
        if (charIdx >= target.length) {
          deleting = true;
          setTimeout(tickPreview, 2400);
          return;
        }
        setTimeout(tickPreview, 28);
      } else {
        charIdx -= 2;
        previewTextEl.textContent = target.slice(0, Math.max(0, charIdx));
        if (charIdx <= 0) {
          deleting = false;
          sampleIdx = (sampleIdx + 1) % samples.length;
          setTimeout(tickPreview, 350);
          return;
        }
        setTimeout(tickPreview, 14);
      }
    }

    setTimeout(() => {
      deleting = true;
      tickPreview();
    }, 2200);
  }

  // Rolling eyebrow badge swap on Home page
  const eyebrowEl = document.querySelector('.hero .eyebrow');
  if (eyebrowEl && !prefersReduced) {
    const badges = [
      'Live Microphone + Audio/Video File Transcription',
      'Voice Punctuation Commands + Real-Time Word Counts',
      'Synced Video Playback + Click-to-Seek Timestamps',
      'Private SQLite History + One-Click .txt & .pdf Export',
    ];
    let badgeIdx = 0;
    setInterval(() => {
      badgeIdx = (badgeIdx + 1) % badges.length;
      eyebrowEl.textContent = badges[badgeIdx];
      if (typeof triggerAnimation === 'function') {
        triggerAnimation(eyebrowEl, 'roll-swap');
      }
    }, 3400);
  }

  const section = document.getElementById('homeRecentsSection');
  const grid = document.getElementById('homeRecentsGrid');
  if (!section || !grid) return;

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text ?? '');
    return div.innerHTML;
  }

  try {
    const res = await fetch('/api/transcripts?view=recents');
    if (!res.ok) return;

    const data = await res.json();
    const items = (data.transcripts || []).slice(0, 4);
    if (!items.length) return;

    grid.innerHTML = items
      .map((item) => {
        const starBadge = item.is_starred
          ? '<span class="tag" style="color: #d97706;">Starred</span>'
          : '';
        return `
          <article class="card history-card">
            <div>
              <div class="history-card-head">
                <h3 class="history-card-title">${escapeHtml(item.title)}</h3>
                ${starBadge}
              </div>
              <div class="history-meta">
                <span>${formatDate(item.updated_at || item.created_at)}</span>
                <span>${item.word_count || 0} words</span>
                <span>${formatDuration(item.duration_seconds)}</span>
              </div>
              <p class="history-snippet">${escapeHtml(item.content)}</p>
            </div>
            <div class="history-card-actions">
              <a href="/recorder.html?id=${item.id}" class="btn btn-primary btn-sm">Open in Recorder</a>
            </div>
          </article>
        `;
      })
      .join('');

    section.classList.remove('hidden');
  } catch {
    // Keep section hidden on error
  }
});
