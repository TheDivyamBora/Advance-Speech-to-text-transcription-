// Simple in-memory rate limiter for authentication routes

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter({ windowMs, maxRequests, message, keyGenerator }) {
  const store = new Map();

  // Periodically remove expired records without blocking process exit
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store.entries()) {
      if (now >= entry.resetAt) {
        store.delete(key);
      }
    }
  }, Math.min(windowMs, 60 * 1000));
  if (cleanupTimer.unref) cleanupTimer.unref();

  function getEntry(key) {
    const now = Date.now();
    let entry = store.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      store.set(key, entry);
    }
    return entry;
  }

  function middleware(req, res, next) {
    const key = keyGenerator ? keyGenerator(req) : getClientIp(req);
    const entry = getEntry(key);

    if (entry.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000));
      const minutes = Math.ceil(retryAfterSeconds / 60);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      return res.status(429).json({
        error: typeof message === 'function' ? message(minutes, retryAfterSeconds) : message,
        retryAfterSeconds,
      });
    }

    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - entry.count)));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));
    next();
  }

  middleware.resetKey = (key) => store.delete(key);
  middleware.getClientIp = getClientIp;
  return middleware;
}

module.exports = {
  createRateLimiter,
  getClientIp,
};
