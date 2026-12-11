// Shared theme toggle, mobile navigation, auth navbar, toast alerts, and formatting helpers

(function initThemeEarly() {
  const savedTheme = localStorage.getItem('vaaklipi-theme');
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = savedTheme || (prefersDark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
})();

window.vaaklipiUser = null;

async function refreshAuthNav() {
  const navActions = document.querySelector('.nav-actions');
  if (!navActions) return null;

  let navAuth = document.getElementById('navAuth');
  if (!navAuth) {
    navAuth = document.createElement('div');
    navAuth.id = 'navAuth';
    navAuth.className = 'nav-auth';
    navActions.insertBefore(navAuth, navActions.firstChild);
  }

  try {
    const res = await fetch('/api/auth/me');
    const data = res.ok ? await res.json() : { user: null };
    window.vaaklipiUser = data.user || null;
  } catch {
    window.vaaklipiUser = null;
  }

  if (window.vaaklipiUser) {
    const firstName = window.vaaklipiUser.name.split(/\s+/)[0];
    navAuth.innerHTML = '';

    // Show Admin link in main nav only for admin users
    const navLinks = document.getElementById('navLinks');
    if (navLinks && window.vaaklipiUser.role === 'admin' && !navLinks.querySelector('a[href="/admin.html"]')) {
      const adminLink = document.createElement('a');
      adminLink.href = '/admin.html';
      adminLink.className = window.location.pathname.endsWith('/admin.html')
        ? 'nav-link active'
        : 'nav-link';
      adminLink.textContent = 'Admin';
      navLinks.appendChild(adminLink);
    }

    const badge = document.createElement('span');
    badge.className = 'user-pill';
    badge.title = `${window.vaaklipiUser.email} (${window.vaaklipiUser.role})`;
    badge.textContent = window.vaaklipiUser.role === 'admin' ? `${firstName} · Admin` : firstName;

    const logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.className = 'btn btn-secondary btn-sm';
    logoutBtn.textContent = 'Sign Out';
    logoutBtn.addEventListener('click', async () => {
      try {
        await fetch('/api/auth/logout', { method: 'POST' });
        window.vaaklipiUser = null;
        window.location.href = '/login.html';
      } catch {
        showToast('Could not sign out.');
      }
    });

    navAuth.appendChild(badge);
    navAuth.appendChild(logoutBtn);
  } else {
    const currentPath = window.location.pathname;
    const isAuthPage = currentPath.endsWith('/login.html') || currentPath.endsWith('/signup.html');
    if (isAuthPage) {
      navAuth.innerHTML = '';
      return window.vaaklipiUser;
    }

    const nextParam = `?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;

    navAuth.innerHTML = `
      <a href="/login.html${nextParam}" class="btn btn-secondary btn-sm">Login</a>
      <a href="/signup.html${nextParam}" class="btn btn-primary btn-sm">Sign Up</a>
    `;
  }

  return window.vaaklipiUser;
}

window.vaaklipiAuthReady = new Promise((resolve) => {
  document.addEventListener('DOMContentLoaded', async () => {
    const themeBtn = document.getElementById('themeToggle');
    const sunIcon = document.getElementById('sunIcon');
    const moonIcon = document.getElementById('moonIcon');
    const menuToggle = document.getElementById('menuToggle');
    const navLinks = document.getElementById('navLinks');

    function syncThemeIcons() {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (sunIcon && moonIcon) {
        sunIcon.style.display = isDark ? 'block' : 'none';
        moonIcon.style.display = isDark ? 'none' : 'block';
      }
      if (themeBtn) {
        themeBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
        themeBtn.setAttribute('title', isDark ? 'Switch to light mode' : 'Switch to dark mode');
      }
    }

    syncThemeIcons();

    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('vaaklipi-theme', next);
        syncThemeIcons();
        triggerAnimation(themeBtn, 'is-rolling');
      });
    }

    if (menuToggle && navLinks) {
      menuToggle.addEventListener('click', () => {
        const isOpen = navLinks.classList.toggle('open');
        menuToggle.setAttribute('aria-expanded', String(isOpen));
      });
    }

    const user = await refreshAuthNav();
    initScrollReveal();
    initModernInteractions();
    resolve(user);
  });
});

// Subtle scroll-reveal for cards (including dynamically rendered history/admin/about cards)
function initScrollReveal() {
  const selector =
    '.feature-card, .history-card, .team-card, .admin-stat-card, .about-card, .tech-item';
  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08 }
  );

  function registerCards(root = document) {
    const cards = root.querySelectorAll(selector);
    cards.forEach((card, idx) => {
      if (card.dataset.revealBound) return;
      card.dataset.revealBound = '1';
      card.style.transitionDelay = `${Math.min(idx * 45, 240)}ms`;
      card.classList.add('reveal-item');
      observer.observe(card);
    });
  }

  registerCards(document);

  const mutObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === 1) {
          if (node.matches && node.matches(selector)) {
            registerCards(node.parentElement || document);
          } else if (node.querySelectorAll) {
            registerCards(node);
          }
        }
      }
    }
  });

  if (document.body) {
    mutObserver.observe(document.body, { childList: true, subtree: true });
  }
}

// Cursor spotlight on cards, 3D tilt, magnetic buttons, sliding tab pills, ripple & scroll progress
function initModernInteractions() {
  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Ambient drifting gradient orbs in background
  const ambientBg = document.createElement('div');
  ambientBg.className = 'ambient-bg';
  ambientBg.setAttribute('aria-hidden', 'true');
  ambientBg.innerHTML = '<div class="ambient-orb orb-one"></div><div class="ambient-orb orb-two"></div>';
  document.body.insertBefore(ambientBg, document.body.firstChild);

  // Top scroll progress bar
  const progressBar = document.createElement('div');
  progressBar.className = 'scroll-progress';
  progressBar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(progressBar);

  function updateScrollBar() {
    const doc = document.documentElement;
    const maxScroll = doc.scrollHeight - doc.clientHeight;
    const pct = maxScroll > 0 ? Math.min(100, (window.scrollY / maxScroll) * 100) : 0;
    progressBar.style.width = `${pct}%`;
  }

  window.addEventListener('scroll', updateScrollBar, { passive: true });
  updateScrollBar();

  if (prefersReduced) return;

  // Sliding pill indicator for tab bars
  function setupSlidingTabs(containerSelector, tabSelector) {
    document.querySelectorAll(containerSelector).forEach((container) => {
      if (container.dataset.pillBound) return;
      container.dataset.pillBound = '1';
      container.classList.add('has-pill');

      const pill = document.createElement('span');
      pill.className = 'tab-pill-indicator';
      pill.setAttribute('aria-hidden', 'true');
      container.insertBefore(pill, container.firstChild);

      function positionPill() {
        const activeTab = container.querySelector(`${tabSelector}.active`);
        if (!activeTab || activeTab.offsetWidth === 0) {
          pill.style.opacity = '0';
          return;
        }
        pill.style.opacity = '1';
        pill.style.width = `${activeTab.offsetWidth}px`;
        pill.style.transform = `translateX(${activeTab.offsetLeft}px)`;
      }

      positionPill();
      window.addEventListener('resize', positionPill);

      const obs = new MutationObserver(() => requestAnimationFrame(positionPill));
      obs.observe(container, { attributes: true, subtree: true, attributeFilter: ['class'] });
    });
  }

  setupSlidingTabs('.mode-tabs', '.mode-tab');
  setupSlidingTabs('.editor-view-tabs', '.editor-view-tab');

  // Cursor-tracking radial spotlight + subtle 3D tilt on cards
  let activeTiltCard = null;

  document.addEventListener('pointermove', (event) => {
    const card = event.target.closest(
      '.feature-card, .history-card, .team-card, .about-card, .hero-preview'
    );

    if (activeTiltCard && activeTiltCard !== card) {
      activeTiltCard.style.transform = '';
      activeTiltCard.classList.remove('tilt-active');
      activeTiltCard = null;
    }

    if (card) {
      const rect = card.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      card.style.setProperty('--mx', `${x}px`);
      card.style.setProperty('--my', `${y}px`);

      // Apply delicate 3D tilt (stronger on smaller/hero cards, gentle on wide cards)
      const normX = (x / rect.width - 0.5) * 2;
      const normY = (y / rect.height - 0.5) * 2;
      const maxTilt = card.classList.contains('about-card') ? 2.2 : 4.5;
      card.classList.add('tilt-active');
      card.style.transform = `perspective(900px) rotateX(${(-normY * maxTilt).toFixed(2)}deg) rotateY(${(normX * maxTilt).toFixed(2)}deg) translateY(-2px)`;
      activeTiltCard = card;
    }

    // Subtle magnetic pull on hero/primary large buttons and mic button
    const magBtn = event.target.closest('.btn-primary.btn-lg, #micBtn');
    document.querySelectorAll('.btn-primary.btn-lg, #micBtn').forEach((el) => {
      if (el !== magBtn && el.dataset.magneticActive) {
        el.style.transform = '';
        delete el.dataset.magneticActive;
      }
    });
    if (magBtn && !magBtn.disabled) {
      const rect = magBtn.getBoundingClientRect();
      const dx = (event.clientX - (rect.left + rect.width / 2)) * 0.14;
      const dy = (event.clientY - (rect.top + rect.height / 2)) * 0.14;
      magBtn.dataset.magneticActive = '1';
      magBtn.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    }
  });

  document.addEventListener('pointerleave', () => {
    if (activeTiltCard) {
      activeTiltCard.style.transform = '';
      activeTiltCard.classList.remove('tilt-active');
      activeTiltCard = null;
    }
  });

  // Tactile click ripple on buttons
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('.btn');
    if (btn && !btn.disabled) {
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement('span');
      ripple.className = 'btn-ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
      btn.appendChild(ripple);
      setTimeout(() => ripple.remove(), 550);
    }

    // Smooth page exit crossfade for internal navigation links
    const link = event.target.closest('a[href]');
    if (
      link &&
      !event.defaultPrevented &&
      event.button === 0 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      !link.hasAttribute('download') &&
      link.target !== '_blank'
    ) {
      const href = link.getAttribute('href') || '';
      if (href.startsWith('/') && !href.startsWith('//')) {
        event.preventDefault();
        document.body.classList.add('is-leaving');
        setTimeout(() => {
          window.location.href = href;
        }, 140);
      }
    }
  });
}

function triggerAnimation(el, className) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

let toastTimer = null;

function showToast(message) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add('show');

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 2600);
}

function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
