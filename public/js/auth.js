// Sign In & Sign Up form handlers

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('loginForm');
  const signupForm = document.getElementById('signupForm');
  const inlineSignupForm = document.getElementById('inlineSignupForm');
  const loginTabBtn = document.getElementById('loginTabBtn');
  const signupTabBtn = document.getElementById('signupTabBtn');
  const authHeading = document.getElementById('authHeading');
  const authSubheading = document.getElementById('authSubheading');
  const errorBanner = document.getElementById('authErrorBanner');
  const errorText = document.getElementById('authErrorText');
  const submitBtn = document.getElementById('submitBtn');
  const inlineSignupBtn = document.getElementById('inlineSignupBtn');
  const switchAuthLink = document.getElementById('switchAuthLink');

  const params = new URLSearchParams(window.location.search);
  const rawNext = params.get('next') || '/index.html';
  // Allow only relative in-app paths to prevent open redirects
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/index.html';

  if (switchAuthLink && params.get('next')) {
    const baseHref = switchAuthLink.getAttribute('href').split('?')[0];
    switchAuthLink.setAttribute('href', `${baseHref}?next=${encodeURIComponent(safeNext)}`);
  }

  function showError(message) {
    errorText.textContent = message;
    errorBanner.classList.remove('hidden');
  }

  function hideError() {
    errorBanner.classList.add('hidden');
  }

  // Toggle password visibility
  document.querySelectorAll('.js-toggle-password').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.target;
      const input = document.getElementById(targetId);
      if (!input) return;
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    });
  });

  // Switch between Login and Sign Up tabs on login.html
  function setAuthTab(tab) {
    if (!loginForm || !inlineSignupForm || !loginTabBtn || !signupTabBtn) return;
    const isLogin = tab === 'login';
    loginTabBtn.classList.toggle('active', isLogin);
    loginTabBtn.setAttribute('aria-selected', String(isLogin));
    signupTabBtn.classList.toggle('active', !isLogin);
    signupTabBtn.setAttribute('aria-selected', String(!isLogin));

    loginForm.classList.toggle('hidden', !isLogin);
    inlineSignupForm.classList.toggle('hidden', isLogin);
    if (typeof triggerAnimation === 'function') {
      triggerAnimation(isLogin ? loginForm : inlineSignupForm, isLogin ? 'swap-in-right' : 'swap-in-left');
    }
    hideError();

    if (authHeading && authSubheading) {
      authHeading.textContent = isLogin ? 'Login' : 'Create Account';
      authSubheading.textContent = isLogin
        ? 'Sign in to save transcripts and access your personal history.'
        : 'Sign up to save and organize your speech transcripts locally.';
    }
  }

  if (loginTabBtn && signupTabBtn) {
    loginTabBtn.addEventListener('click', () => setAuthTab('login'));
    signupTabBtn.addEventListener('click', () => setAuthTab('signup'));
  }

  // One-click demo account filler on login.html
  document.querySelectorAll('.js-demo-fill').forEach((btn) => {
    btn.addEventListener('click', () => {
      setAuthTab('login');
      const emailInput = document.getElementById('emailInput');
      const passwordInput = document.getElementById('passwordInput');
      if (emailInput && passwordInput) {
        emailInput.value = btn.dataset.email || '';
        passwordInput.value = btn.dataset.password || '';
        hideError();
        showToast('Demo credentials filled. Click Login.');
      }
    });
  });

  // Redirect away if already signed in
  if (window.vaaklipiAuthReady) {
    window.vaaklipiAuthReady.then((user) => {
      if (user) {
        window.location.replace(safeNext);
      }
    });
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      hideError();

      const email = document.getElementById('emailInput').value.trim();
      const password = document.getElementById('passwordInput').value;

      if (!email || !password) {
        showError('Please enter both email and password.');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';

      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Could not sign in.');
        }

        window.location.href = safeNext;
      } catch (err) {
        showError(err.message || 'Could not reach server.');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Login';
      }
    });
  }

  async function handleSignupSubmit(name, email, password, confirmPassword, button) {
    hideError();

    if (name.length < 2) {
      showError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      showError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      showError('Passwords do not match.');
      return;
    }

    button.disabled = true;
    button.textContent = 'Creating account...';

    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not create account.');
      }

      window.location.href = safeNext;
    } catch (err) {
      showError(err.message || 'Could not reach server.');
      button.disabled = false;
      button.textContent = 'Create Account';
    }
  }

  if (inlineSignupForm) {
    inlineSignupForm.addEventListener('submit', (event) => {
      event.preventDefault();
      handleSignupSubmit(
        document.getElementById('signupNameInput').value.trim(),
        document.getElementById('signupEmailInput').value.trim(),
        document.getElementById('signupPasswordInput').value,
        document.getElementById('signupConfirmInput').value,
        inlineSignupBtn
      );
    });
  }

  if (signupForm) {
    signupForm.addEventListener('submit', (event) => {
      event.preventDefault();
      handleSignupSubmit(
        document.getElementById('nameInput').value.trim(),
        document.getElementById('emailInput').value.trim(),
        document.getElementById('passwordInput').value,
        document.getElementById('confirmPasswordInput').value,
        submitBtn
      );
    });
  }
});
