const http = require('http');
const fs = require('fs');
const path = require('path');
const { parseMultipart } = require('./src/multipart');
const { extractZipGame } = require('./src/zip');
const {
  ROOT_DIR,
  UPLOADS_DIR,
  loadStore,
  saveStore,
  slugify,
  generateApiKey,
  createPlayToken,
  verifyPlayToken,
  validateApiKeyRequest,
  buildFrameAncestorsCsp
} = require('./src/store');

const PORT = Number(process.env.PORT) || 5000;
const MAX_UPLOAD_BYTES = 80 * 1024 * 1024; // 80 MB upload limit
const THUMBNAILS_DIR = path.join(ROOT_DIR, 'uploads', 'thumbnails');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.atlas': 'text/plain; charset=utf-8',
  '.data': 'application/octet-stream',
  '.bin': 'application/octet-stream'
};

function getBaseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const host = req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-api-key, x-admin-key',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    ...extraHeaders
  });
  res.end(body);
}

function sendHtmlError(res, status, title, message) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${status} - ${title}</title>
  <style>
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      background: radial-gradient(circle at top, #171033, #070510 70%);
      color: #e2e8f0; font-family: system-ui, -apple-system, sans-serif; padding: 20px;
    }
    .card {
      max-width: 440px; width: 100%; padding: 28px; border-radius: 16px;
      background: rgba(16, 14, 34, 0.9); border: 1px solid rgba(255, 42, 133, 0.45);
      box-shadow: 0 0 32px rgba(255, 42, 133, 0.2); text-align: center;
    }
    .code { font-size: 42px; font-weight: 800; color: #ff2a85; margin-bottom: 8px; }
    h1 { margin: 0 0 10px; font-size: 20px; color: #00f0ff; }
    p { margin: 0; font-size: 14px; color: #94a3b8; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <div class="code">${status}</div>
    <h1>${title}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`;
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(html);
}

function readRequestBody(req, maxBytes = MAX_UPLOAD_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error(`Payload exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit.`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const buf = await readRequestBody(req, 2 * 1024 * 1024);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw new Error('Invalid JSON request body.');
  }
}

function serveFileSafe(res, baseDir, relPath, extraHeaders = {}) {
  const cleanRel = decodeURIComponent(relPath).replace(/\\/g, '/').replace(/^\/+/, '');
  const resolvedBase = path.resolve(baseDir);
  const fullPath = path.resolve(resolvedBase, cleanRel);

  if (fullPath !== resolvedBase && !fullPath.startsWith(resolvedBase + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('403 Forbidden');
    return;
  }

  fs.stat(fullPath, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      ...extraHeaders
    };

    res.writeHead(200, headers);
    fs.createReadStream(fullPath).pipe(res);
  });
}

function getGameBaseDir(game) {
  if (game.builtin) {
    return ROOT_DIR;
  }
  return path.join(UPLOADS_DIR, game.slug);
}

function requireAdmin(req, res, store) {
  const adminKey = req.headers['x-admin-key'];
  if (!adminKey || adminKey !== store.adminPasscode) {
    sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED', message: 'Invalid admin passcode.' });
    return false;
  }
  return true;
}

function extractApiKey(req, urlObj) {
  return (
    req.headers['x-api-key'] ||
    urlObj.searchParams.get('apiKey') ||
    urlObj.searchParams.get('key') ||
    ''
  ).trim();
}

function formatPublicGame(game, baseUrl, apiKey = null) {
  const publicObj = {
    id: game.id,
    slug: game.slug,
    title: game.title,
    subtitle: game.subtitle || '',
    description: game.description || '',
    category: game.category || 'Arcade',
    icon: game.icon || '🎮',
    accentColor: game.accentColor || '#00f0ff',
    thumbnailUrl: game.thumbnailUrl ? `${baseUrl}${game.thumbnailUrl}` : null,
    featured: Boolean(game.featured),
    active: Boolean(game.active),
    builtin: Boolean(game.builtin),
    plays: game.plays || 0,
    playUrl: `${baseUrl}/play/${game.slug}/`,
    createdAt: game.createdAt
  };

  if (apiKey) {
    const embedUrl = `${baseUrl}/embed/${game.slug}?apiKey=${encodeURIComponent(apiKey)}`;
    publicObj.embedUrl = embedUrl;
    publicObj.iframeSnippet = `<iframe src="${embedUrl}" width="100%" height="640" frameborder="0" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
  }

  return publicObj;
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, x-api-key, x-admin-key'
      });
      res.end();
      return;
    }

    const baseUrl = getBaseUrl(req);
    const urlObj = new URL(req.url, baseUrl);
    const pathname = urlObj.pathname;
    const store = loadStore();

    // =========================================================================
    // 1. PORTAL FRONTEND ROUTES
    // =========================================================================
    if (req.method === 'GET' && pathname === '/') {
      serveFileSafe(res, path.join(ROOT_DIR, 'portal'), 'index.html');
      return;
    }

    if (req.method === 'GET' && (pathname === '/admin' || pathname === '/admin/')) {
      serveFileSafe(res, path.join(ROOT_DIR, 'portal'), 'admin.html');
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/portal/')) {
      const rel = pathname.slice('/portal/'.length);
      serveFileSafe(res, path.join(ROOT_DIR, 'portal'), rel);
      return;
    }

    if (req.method === 'GET' && pathname === '/sdk/arcade-embed.js') {
      serveFileSafe(res, path.join(ROOT_DIR, 'portal', 'sdk'), 'arcade-embed.js');
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/thumbnails/')) {
      const rel = pathname.slice('/thumbnails/'.length);
      serveFileSafe(res, THUMBNAILS_DIR, rel);
      return;
    }

    // =========================================================================
    // 2. PUBLIC PORTAL API
    // =========================================================================
    if (req.method === 'GET' && pathname === '/api/portal/games') {
      const activeGames = store.games
        .filter((g) => g.active)
        .map((g) => formatPublicGame(g, baseUrl));
      sendJson(res, 200, {
        ok: true,
        portalTitle: store.portalTitle,
        games: activeGames
      });
      return;
    }

    const playStatMatch = pathname.match(/^\/api\/portal\/games\/([^/]+)\/play$/);
    if (req.method === 'POST' && playStatMatch) {
      const slug = decodeURIComponent(playStatMatch[1]);
      const game = store.games.find((g) => g.slug === slug && g.active);
      if (!game) {
        sendJson(res, 404, { ok: false, error: 'GAME_NOT_FOUND' });
        return;
      }
      game.plays = (game.plays || 0) + 1;
      saveStore(store);
      sendJson(res, 200, { ok: true, plays: game.plays });
      return;
    }

    // =========================================================================
    // 3. DIRECT PORTAL PLAY ROUTES (/play/:slug/...)
    // =========================================================================
    const playRedirectMatch = pathname.match(/^\/play\/([^/]+)$/);
    if (req.method === 'GET' && playRedirectMatch) {
      const slug = playRedirectMatch[1];
      res.writeHead(302, { Location: `/play/${slug}/${urlObj.search}` });
      res.end();
      return;
    }

    const playMatch = pathname.match(/^\/play\/([^/]+)\/(.*)$/);
    if (req.method === 'GET' && playMatch) {
      const slug = decodeURIComponent(playMatch[1]);
      const subPath = playMatch[2] || '';
      const game = store.games.find((g) => g.slug === slug);

      if (!game) {
        sendHtmlError(res, 404, 'Game Not Found', `No game registered under "${slug}".`);
        return;
      }

      const relFile = subPath === '' ? game.entryFile : subPath;
      serveFileSafe(res, getGameBaseDir(game), relFile);
      return;
    }

    // =========================================================================
    // 4. EXTERNAL API v1 (API KEY REQUIRED)
    // =========================================================================
    if (req.method === 'GET' && pathname === '/api/v1/verify') {
      const apiKey = extractApiKey(req, urlObj);
      const auth = validateApiKeyRequest(store, apiKey, req);
      if (!auth.valid) {
        sendJson(res, auth.status, { ok: false, error: auth.error, message: auth.message });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        keyName: auth.record.name,
        allowedDomains: auth.record.allowedDomains,
        allowedGames: auth.record.allowedGames,
        usageCount: auth.record.usageCount
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/v1/games') {
      const apiKey = extractApiKey(req, urlObj);
      const auth = validateApiKeyRequest(store, apiKey, req);
      if (!auth.valid) {
        sendJson(res, auth.status, { ok: false, error: auth.error, message: auth.message });
        return;
      }

      auth.record.usageCount = (auth.record.usageCount || 0) + 1;
      auth.record.lastUsedAt = new Date().toISOString();
      saveStore(store);

      const allowed = auth.record.allowedGames || ['*'];
      const games = store.games
        .filter((g) => g.active && (allowed.includes('*') || allowed.includes(g.slug)))
        .map((g) => formatPublicGame(g, baseUrl, apiKey));

      sendJson(res, 200, {
        ok: true,
        count: games.length,
        games
      });
      return;
    }

    const v1SingleMatch = pathname.match(/^\/api\/v1\/games\/([^/]+)$/);
    if (req.method === 'GET' && v1SingleMatch) {
      const slug = decodeURIComponent(v1SingleMatch[1]);
      const apiKey = extractApiKey(req, urlObj);
      const auth = validateApiKeyRequest(store, apiKey, req, slug);
      if (!auth.valid) {
        sendJson(res, auth.status, { ok: false, error: auth.error, message: auth.message });
        return;
      }

      const game = store.games.find((g) => g.slug === slug && g.active);
      if (!game) {
        sendJson(res, 404, { ok: false, error: 'GAME_NOT_FOUND', message: `Game "${slug}" not found.` });
        return;
      }

      auth.record.usageCount = (auth.record.usageCount || 0) + 1;
      auth.record.lastUsedAt = new Date().toISOString();
      saveStore(store);

      sendJson(res, 200, {
        ok: true,
        game: formatPublicGame(game, baseUrl, apiKey)
      });
      return;
    }

    // =========================================================================
    // 5. PROTECTED EMBED ENDPOINTS (/embed/:slug?apiKey=... -> /play-token/...)
    // =========================================================================
    const embedMatch = pathname.match(/^\/embed\/([^/]+)\/?$/);
    if (req.method === 'GET' && embedMatch) {
      const slug = decodeURIComponent(embedMatch[1]);
      const apiKey = extractApiKey(req, urlObj);
      const auth = validateApiKeyRequest(store, apiKey, req, slug);

      if (!auth.valid) {
        sendHtmlError(res, auth.status, auth.error, auth.message);
        return;
      }

      const game = store.games.find((g) => g.slug === slug && g.active);
      if (!game) {
        sendHtmlError(res, 404, 'Game Not Found', `Game "${slug}" is unavailable or disabled.`);
        return;
      }

      auth.record.usageCount = (auth.record.usageCount || 0) + 1;
      auth.record.lastUsedAt = new Date().toISOString();
      game.plays = (game.plays || 0) + 1;
      saveStore(store);

      const token = createPlayToken(game.slug, auth.record.id, store.tokenSecret);
      const forwardParams = new URLSearchParams(urlObj.searchParams);
      forwardParams.delete('apiKey');
      forwardParams.delete('key');
      const qs = forwardParams.toString() ? `?${forwardParams.toString()}` : '';

      const csp = buildFrameAncestorsCsp(auth.record.allowedDomains);
      const headers = {
        Location: `/play-token/${token}/${game.slug}/${game.entryFile}${qs}`,
        'Access-Control-Allow-Origin': '*'
      };
      if (csp) headers['Content-Security-Policy'] = csp;

      res.writeHead(302, headers);
      res.end();
      return;
    }

    const playTokenMatch = pathname.match(/^\/play-token\/([^/]+)\/([^/]+)\/(.*)$/);
    if (req.method === 'GET' && playTokenMatch) {
      const token = decodeURIComponent(playTokenMatch[1]);
      const slug = decodeURIComponent(playTokenMatch[2]);
      const subPath = playTokenMatch[3] || '';

      const tokenData = verifyPlayToken(token, slug, store.tokenSecret);
      if (!tokenData) {
        sendHtmlError(res, 401, 'Session Expired', 'Embed play token is invalid or expired. Reload via API Key.');
        return;
      }

      const game = store.games.find((g) => g.slug === slug && g.active);
      if (!game) {
        sendHtmlError(res, 404, 'Game Unavailable', 'This game is currently unavailable.');
        return;
      }

      const keyRecord = store.apiKeys.find((k) => k.id === tokenData.keyId && k.active);
      if (!keyRecord) {
        sendHtmlError(res, 403, 'Key Revoked', 'The API key for this session is no longer active.');
        return;
      }

      const extraHeaders = {};
      const csp = buildFrameAncestorsCsp(keyRecord.allowedDomains);
      if (csp) extraHeaders['Content-Security-Policy'] = csp;

      const relFile = subPath === '' ? game.entryFile : subPath;
      serveFileSafe(res, getGameBaseDir(game), relFile, extraHeaders);
      return;
    }

    // =========================================================================
    // 6. ADMIN API ROUTES
    // =========================================================================
    if (req.method === 'POST' && pathname === '/api/admin/login') {
      const body = await readJsonBody(req);
      if (body.passcode && body.passcode === store.adminPasscode) {
        sendJson(res, 200, { ok: true });
      } else {
        sendJson(res, 401, { ok: false, message: 'Incorrect admin passcode.' });
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/admin/overview') {
      if (!requireAdmin(req, res, store)) return;
      sendJson(res, 200, {
        ok: true,
        portalTitle: store.portalTitle,
        games: store.games.map((g) => formatPublicGame(g, baseUrl)),
        apiKeys: store.apiKeys
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/admin/settings') {
      if (!requireAdmin(req, res, store)) return;
      const body = await readJsonBody(req);
      if (body.portalTitle && String(body.portalTitle).trim()) {
        store.portalTitle = String(body.portalTitle).trim().slice(0, 60);
      }
      if (body.newPasscode && String(body.newPasscode).trim().length >= 4) {
        store.adminPasscode = String(body.newPasscode).trim();
      }
      saveStore(store);
      sendJson(res, 200, { ok: true, portalTitle: store.portalTitle });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/admin/games/upload') {
      if (!requireAdmin(req, res, store)) return;
      const rawBuf = await readRequestBody(req, MAX_UPLOAD_BYTES);
      const { fields, files } = parseMultipart(rawBuf, req.headers['content-type'] || '');

      const title = String(fields.title || '').trim();
      if (!title) {
        sendJson(res, 400, { ok: false, message: 'Game title is required.' });
        return;
      }

      const gameFile = files.gameFile;
      if (!gameFile || !gameFile.data || !gameFile.data.length) {
        sendJson(res, 400, { ok: false, message: 'Please upload a .zip or .html game file.' });
        return;
      }

      let slug = slugify(fields.slug || title);
      if (store.games.some((g) => g.slug === slug)) {
        slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      }

      const gameDir = path.join(UPLOADS_DIR, slug);
      const ext = path.extname(gameFile.filename).toLowerCase();
      let entryFile = 'index.html';

      try {
        if (ext === '.zip') {
          entryFile = extractZipGame(gameFile.data, gameDir);
        } else if (ext === '.html' || ext === '.htm') {
          fs.mkdirSync(gameDir, { recursive: true });
          fs.writeFileSync(path.join(gameDir, 'index.html'), gameFile.data);
          entryFile = 'index.html';
        } else {
          sendJson(res, 400, { ok: false, message: 'Only .zip or .html files are supported.' });
          return;
        }
      } catch (extractErr) {
        fs.rmSync(gameDir, { recursive: true, force: true });
        sendJson(res, 400, { ok: false, message: extractErr.message });
        return;
      }

      let thumbnailUrl = null;
      const thumbFile = files.thumbnail;
      if (thumbFile && thumbFile.data && thumbFile.data.length) {
        const thumbExt = path.extname(thumbFile.filename).toLowerCase();
        if (['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'].includes(thumbExt)) {
          const thumbDir = path.join(THUMBNAILS_DIR, slug);
          fs.mkdirSync(thumbDir, { recursive: true });
          const thumbName = `cover${thumbExt}`;
          fs.writeFileSync(path.join(thumbDir, thumbName), thumbFile.data);
          thumbnailUrl = `/thumbnails/${slug}/${thumbName}`;
        }
      }

      const newGame = {
        id: `game_${Date.now().toString(36)}`,
        slug,
        title,
        subtitle: String(fields.subtitle || '').trim(),
        description: String(fields.description || '').trim(),
        category: String(fields.category || 'Arcade').trim() || 'Arcade',
        icon: String(fields.icon || '🎮').trim() || '🎮',
        accentColor: /^#[0-9a-fA-F]{6}$/.test(fields.accentColor || '') ? fields.accentColor : '#00f0ff',
        thumbnailUrl,
        builtin: false,
        entryFile,
        featured: fields.featured === 'true',
        active: fields.active !== 'false',
        plays: 0,
        createdAt: new Date().toISOString()
      };

      store.games.push(newGame);
      saveStore(store);

      sendJson(res, 201, { ok: true, game: formatPublicGame(newGame, baseUrl) });
      return;
    }

    const adminGameMatch = pathname.match(/^\/api\/admin\/games\/([^/]+)$/);
    if (adminGameMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
      if (!requireAdmin(req, res, store)) return;
      const slug = decodeURIComponent(adminGameMatch[1]);
      const idx = store.games.findIndex((g) => g.slug === slug);
      if (idx === -1) {
        sendJson(res, 404, { ok: false, message: 'Game not found.' });
        return;
      }

      if (req.method === 'DELETE') {
        if (store.games[idx].builtin) {
          sendJson(res, 400, { ok: false, message: 'Built-in Plinko game cannot be deleted (you can hide it instead).' });
          return;
        }
        const [removed] = store.games.splice(idx, 1);
        fs.rmSync(path.join(UPLOADS_DIR, removed.slug), { recursive: true, force: true });
        fs.rmSync(path.join(THUMBNAILS_DIR, removed.slug), { recursive: true, force: true });
        saveStore(store);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const game = store.games[idx];
        if (body.title !== undefined) game.title = String(body.title).trim() || game.title;
        if (body.subtitle !== undefined) game.subtitle = String(body.subtitle).trim();
        if (body.description !== undefined) game.description = String(body.description).trim();
        if (body.category !== undefined) game.category = String(body.category).trim() || 'Arcade';
        if (body.icon !== undefined) game.icon = String(body.icon).trim() || '🎮';
        if (body.accentColor && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)) {
          game.accentColor = body.accentColor;
        }
        if (typeof body.featured === 'boolean') game.featured = body.featured;
        if (typeof body.active === 'boolean') game.active = body.active;
        saveStore(store);
        sendJson(res, 200, { ok: true, game: formatPublicGame(game, baseUrl) });
        return;
      }
    }

    if (req.method === 'POST' && pathname === '/api/admin/keys') {
      if (!requireAdmin(req, res, store)) return;
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim() || 'Untitled App Key';
      const allowedDomains = Array.isArray(body.allowedDomains) && body.allowedDomains.length
        ? body.allowedDomains.map((d) => String(d).trim()).filter(Boolean)
        : ['*'];
      const allowedGames = Array.isArray(body.allowedGames) && body.allowedGames.length
        ? body.allowedGames.map((g) => String(g).trim()).filter(Boolean)
        : ['*'];

      const keyRecord = {
        id: `key_${Date.now().toString(36)}`,
        name,
        key: generateApiKey(),
        allowedDomains,
        allowedGames,
        active: true,
        usageCount: 0,
        lastUsedAt: null,
        createdAt: new Date().toISOString()
      };

      store.apiKeys.unshift(keyRecord);
      saveStore(store);
      sendJson(res, 201, { ok: true, apiKey: keyRecord });
      return;
    }

    const adminKeyMatch = pathname.match(/^\/api\/admin\/keys\/([^/]+)$/);
    if (adminKeyMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
      if (!requireAdmin(req, res, store)) return;
      const keyId = decodeURIComponent(adminKeyMatch[1]);
      const idx = store.apiKeys.findIndex((k) => k.id === keyId);
      if (idx === -1) {
        sendJson(res, 404, { ok: false, message: 'API key not found.' });
        return;
      }

      if (req.method === 'DELETE') {
        store.apiKeys.splice(idx, 1);
        saveStore(store);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const rec = store.apiKeys[idx];
        if (body.name !== undefined) rec.name = String(body.name).trim() || rec.name;
        if (typeof body.active === 'boolean') rec.active = body.active;
        if (Array.isArray(body.allowedDomains)) {
          rec.allowedDomains = body.allowedDomains.length ? body.allowedDomains : ['*'];
        }
        if (Array.isArray(body.allowedGames)) {
          rec.allowedGames = body.allowedGames.length ? body.allowedGames : ['*'];
        }
        saveStore(store);
        sendJson(res, 200, { ok: true, apiKey: rec });
        return;
      }
    }

    // =========================================================================
    // 7. EXISTING ROOT PLINKO FILES FALLBACK (keeps test-integration.html working)
    // =========================================================================
    if (req.method === 'GET') {
      const rel = pathname.replace(/^\/+/, '');
      // Prevent raw access to internal server/store/uploads files
      if (
        rel.startsWith('data/') ||
        rel.startsWith('src/') ||
        rel.startsWith('uploads/') ||
        rel === 'server.js' ||
        rel === 'package.json'
      ) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('403 Forbidden');
        return;
      }
      serveFileSafe(res, ROOT_DIR, rel);
      return;
    }

    sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: 'SERVER_ERROR', message: err.message });
    }
  }
});

server.listen(PORT, () => {
  loadStore();
  console.log(`NEXUS 3D Arcade Portal running at http://localhost:${PORT}`);
  console.log(`Admin & API Key Studio: http://localhost:${PORT}/admin`);
});
