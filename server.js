const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

function normalizeAdminRoute(raw) {
  let route = String(raw || '/fs-console-x9').trim();
  if (!route.startsWith('/')) route = '/' + route;
  route = route.replace(/\/+$/, '');
  if (!route || route === '/' || route === '/admin' || route === '/admin.html' || route === '/login') {
    return '/fs-console-x9';
  }
  return route.toLowerCase();
}

const ADMIN_ROUTE = normalizeAdminRoute(process.env.ADMIN_ROUTE);

// Lightweight in-memory rate limiter (no external dependency)
const rateBuckets = new Map();
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 240;

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateBuckets.entries()) {
    if (now - entry.start > RATE_WINDOW_MS) {
      rateBuckets.delete(ip);
    }
  }
}, RATE_WINDOW_MS).unref();

app.use((req, res, next) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = rateBuckets.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    rateBuckets.set(ip, { start: now, count: 1 });
    return next();
  }
  entry.count += 1;
  if (entry.count > RATE_MAX_REQUESTS) {
    res.setHeader('Retry-After', '60');
    return res.status(429).send('Too many requests. Please try again shortly.');
  }
  next();
});

app.use(express.json({ limit: '512kb' }));

// Hardened security headers (compatible with preview iframe & Firebase Auth Google Popup)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' https://www.gstatic.com https://apis.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://fonts.maateen.me",
      "font-src 'self' https://fonts.gstatic.com https://fonts.maateen.me data:",
      "img-src 'self' https: data: blob:",
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.firebasestorage.app https://api.cloudinary.com https://res.cloudinary.com https://www.gstatic.com wss://*.firebaseio.com",
      "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join('; ')
  );
  next();
});

// Return 404 on predictable admin/login routes so scanners cannot discover the console
app.use((req, res, next) => {
  const reqPath = (req.path || '').toLowerCase();
  const decoyRoutes = ['/admin', '/admin.html', '/login', '/signin', '/wp-admin', '/wp-login.php', '/dashboard'];
  if (decoyRoutes.some(p => reqPath === p || reqPath.startsWith(p + '/'))) {
    return res.status(404).type('text/plain').send('Not Found');
  }
  next();
});

// Prevent direct public browsing of server-side code, rules, dotfiles, and legacy assets
app.use((req, res, next) => {
  const reqPath = (req.path || '').toLowerCase();
  if (/\/\.[^/]+/.test(reqPath)) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const blockedPaths = [
    '/data',
    '/sections',
    '/server.js',
    '/package.json',
    '/package-lock.json',
    '/metadata.json',
    '/google-apps-script.js',
    '/firestore.rules',
    '/draft_firestore.rules',
    '/firebase-blueprint.json',
    '/security_spec.md',
    '/eslint.config.mjs',
    '/readme.md',
    '/cname'
  ];
  if (blockedPaths.some(p => reqPath === p || reqPath.startsWith(p + '/'))) {
    return res.status(403).json({ error: 'Access denied' });
  }
  next();
});

// Hidden Admin Panel route (never linked publicly, excluded from search engines)
app.get([ADMIN_ROUTE, `${ADMIN_ROUTE}/`], (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// Serve static assets from project root with smart caching (including public firebase-applet-config.json)
app.use(express.static(__dirname, {
  index: 'index.html',
  dotfiles: 'deny',
  setHeaders(res, filePath) {
    const lower = filePath.toLowerCase();
    if (lower.endsWith('.html') || lower.endsWith('firebase-applet-config.json')) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (lower.endsWith('.css') || lower.endsWith('.js')) {
      res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
    }
  }
}));

// Fallback to index.html for client routing
app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});
