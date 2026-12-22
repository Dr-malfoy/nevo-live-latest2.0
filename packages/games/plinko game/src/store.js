const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads', 'games');

function generateRandomHex(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

function generateApiKey() {
  return `pk_live_${generateRandomHex(16)}`;
}

function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `game-${Date.now()}`;
}

function createInitialStore() {
  return {
    portalTitle: 'NEXUS // 3D ARCADE',
    adminPasscode: process.env.ADMIN_KEY || 'admin123',
    tokenSecret: generateRandomHex(32),
    games: [
      {
        id: 'game_plinko_builtin',
        slug: 'plinko-arcade',
        title: 'Plinko Arcade',
        subtitle: 'Diamond Edition',
        description:
          'High-speed physics peg-board arcade game with 12/14/16 row modes, risk levels, procedural audio, and Diamond Bridge SDK.',
        category: 'Arcade',
        icon: '💎',
        accentColor: '#00e5ff',
        thumbnailUrl: null,
        builtin: true,
        entryFile: 'index.html',
        featured: true,
        active: true,
        plays: 0,
        createdAt: new Date().toISOString()
      }
    ],
    apiKeys: [
      {
        id: 'key_demo_default',
        name: 'Demo Partner Key',
        key: 'pk_demo_nexus_arcade_2026',
        allowedDomains: ['*'],
        allowedGames: ['*'],
        active: true,
        usageCount: 0,
        lastUsedAt: null,
        createdAt: new Date().toISOString()
      }
    ]
  };
}

function ensureDirectories() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function loadStore() {
  ensureDirectories();
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialStore();
    saveStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed.tokenSecret) parsed.tokenSecret = generateRandomHex(32);
    if (!Array.isArray(parsed.games)) parsed.games = [];
    if (!Array.isArray(parsed.apiKeys)) parsed.apiKeys = [];
    if (!parsed.adminPasscode) parsed.adminPasscode = process.env.ADMIN_KEY || 'admin123';
    return parsed;
  } catch (err) {
    const fallback = createInitialStore();
    saveStore(fallback);
    return fallback;
  }
}

function saveStore(store) {
  ensureDirectories();
  const tempPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, STORE_PATH);
}

/**
 * Create an HMAC-signed short-lived play token for serving a game's assets
 * inside an iframe without requiring third-party cookies.
 */
function createPlayToken(slug, keyId, secret, ttlMs = 2 * 60 * 60 * 1000) {
  const exp = Date.now() + ttlMs;
  const payload = Buffer.from(JSON.stringify({ slug, keyId, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyPlayToken(token, expectedSlug, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.slug !== expectedSlug) return null;
    if (typeof data.exp !== 'number' || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * Match hostname against allowed domain pattern (supports wildcard *.example.com).
 */
function matchDomainPattern(hostname, pattern) {
  const host = String(hostname || '').toLowerCase();
  const pat = String(pattern || '').toLowerCase().trim();
  if (!pat) return false;
  if (pat === '*') return true;

  // Strip port if user typed host:port in pattern or hostname
  const cleanHost = host.split(':')[0];
  const cleanPat = pat.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];

  if (cleanPat.startsWith('*.')) {
    const suffix = cleanPat.slice(1); // .example.com
    return cleanHost === cleanPat.slice(2) || cleanHost.endsWith(suffix);
  }
  return cleanHost === cleanPat;
}

function extractRequestHostname(req) {
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const candidate = origin || referer;
  if (!candidate) return null;
  try {
    return new URL(candidate).hostname;
  } catch {
    return null;
  }
}

function validateApiKeyRequest(store, apiKeyStr, req, targetSlug = null) {
  if (!apiKeyStr) {
    return { valid: false, status: 401, error: 'MISSING_API_KEY', message: 'API key is required.' };
  }

  const record = store.apiKeys.find((k) => k.key === apiKeyStr);
  if (!record) {
    return { valid: false, status: 401, error: 'INVALID_API_KEY', message: 'Invalid API key.' };
  }

  if (!record.active) {
    return { valid: false, status: 403, error: 'REVOKED_API_KEY', message: 'This API key has been disabled.' };
  }

  if (targetSlug) {
    const allowedGames = record.allowedGames || ['*'];
    if (!allowedGames.includes('*') && !allowedGames.includes(targetSlug)) {
      return {
        valid: false,
        status: 403,
        error: 'GAME_NOT_ALLOWED',
        message: `This API key is not authorized for game "${targetSlug}".`
      };
    }
  }

  const allowedDomains = record.allowedDomains || ['*'];
  if (!allowedDomains.includes('*')) {
    const reqHostname = extractRequestHostname(req);
    const serverHost = (req.headers.host || '').split(':')[0];
    if (reqHostname && reqHostname !== serverHost) {
      const ok = allowedDomains.some((pat) => matchDomainPattern(reqHostname, pat));
      if (!ok) {
        return {
          valid: false,
          status: 403,
          error: 'DOMAIN_NOT_ALLOWED',
          message: `Domain "${reqHostname}" is not whitelisted for this API key.`
        };
      }
    }
  }

  return { valid: true, record };
}

function buildFrameAncestorsCsp(allowedDomains) {
  if (!allowedDomains || allowedDomains.includes('*')) {
    return null; // Allow embedding from any site
  }
  const sources = ["'self'"];
  for (const dom of allowedDomains) {
    const clean = String(dom).trim().replace(/^https?:\/\//, '').split('/')[0];
    if (!clean) continue;
    if (clean === 'localhost' || clean.startsWith('localhost:')) {
      sources.push(`http://${clean}`, `https://${clean}`);
    } else {
      sources.push(`https://${clean}`, `http://${clean}`);
    }
  }
  return `frame-ancestors ${sources.join(' ')}`;
}

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  UPLOADS_DIR,
  loadStore,
  saveStore,
  slugify,
  generateApiKey,
  createPlayToken,
  verifyPlayToken,
  validateApiKeyRequest,
  buildFrameAncestorsCsp
};
