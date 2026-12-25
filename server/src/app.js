import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 15 * 1024 * 1024;
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};
const EXT_BY_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp'
};

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function loadOrCreateSecret(dataDir, envSecret) {
  if (envSecret && envSecret.trim()) return envSecret.trim();
  const secretPath = path.join(dataDir, '.secret');
  if (fs.existsSync(secretPath)) {
    const saved = fs.readFileSync(secretPath, 'utf8').trim();
    if (saved) return saved;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

function signToken(payload, secret) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  if (!timingSafeEqualStr(sig, expected)) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(body));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseTags(raw) {
  if (Array.isArray(raw)) {
    return raw.map(t => String(t).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw.split(',').map(t => t.trim()).filter(Boolean);
  }
  return [];
}

function formatBookmark(row) {
  const tags = parseTags(row.tags);
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    tags_detail: tags.map(name => ({ name })),
    imageURL: row.image_path || '',
    created: row.created_at
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('请求体过大'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('无效的 JSON 请求体'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function writeMediaFile(mediaDir, imgbase64) {
  if (!imgbase64 || typeof imgbase64 !== 'string') return '';
  const match = imgbase64.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/s);
  if (!match) return '';
  const mime = match[1].toLowerCase();
  const ext = EXT_BY_MIME[mime];
  if (!ext) return '';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) return '';
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  const filename = `${hash}.${ext}`;
  const fullPath = path.join(mediaDir, filename);
  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, buffer);
  }
  return `/media/${filename}`;
}

function cleanupUnusedMedia(db, mediaDir, imagePath) {
  if (!imagePath || !imagePath.startsWith('/media/')) return;
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM bookmarks WHERE image_path = ?').get(imagePath);
  if (countRow && countRow.count > 0) return;
  const filename = imagePath.slice('/media/'.length);
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return;
  const fullPath = path.join(mediaDir, filename);
  try {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  } catch {
    // 忽略文件清理异常
  }
}

export function createServerApp(options = {}) {
  const dataDir = path.resolve(options.dataDir || process.env.DATA_DIR || './data');
  const mediaDir = path.join(dataDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });

  const adminUsername = options.adminUsername ?? process.env.ADMIN_USERNAME ?? 'admin';
  const adminPassword = options.adminPassword ?? process.env.ADMIN_PASSWORD ?? 'changeme';
  const corsOrigin = options.corsOrigin ?? process.env.CORS_ORIGIN ?? '*';
  const authSecret = loadOrCreateSecret(dataDir, options.authSecret ?? process.env.AUTH_SECRET);

  const dbPath = path.join(dataDir, 'cutbookmark.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      tags TEXT DEFAULT '',
      image_path TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bookmarks_updated_at ON bookmarks (updated_at);
  `);

  function setCorsHeaders(res) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }

  function sendJson(res, status, data) {
    setCorsHeaders(res);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  }

  function requireAuth(req, res) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifyToken(token, authSecret);
    if (!payload) {
      sendJson(res, 401, { code: -999, msg: '未登录或凭证已失效' });
      return null;
    }
    return payload;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      const pathname = reqUrl.pathname;

      if (req.method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === 'GET' && pathname === '/health') {
        sendJson(res, 200, { code: 0, data: { status: 'ok' } });
        return;
      }

      if (req.method === 'GET' && pathname.startsWith('/media/')) {
        const filename = pathname.slice('/media/'.length);
        if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
          sendJson(res, 400, { code: -1, msg: '非法文件名' });
          return;
        }
        const fullPath = path.join(mediaDir, filename);
        if (!fs.existsSync(fullPath)) {
          sendJson(res, 404, { code: -1, msg: '截图不存在' });
          return;
        }
        const ext = path.extname(filename).toLowerCase();
        setCorsHeaders(res);
        res.writeHead(200, {
          'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
          'Cache-Control': 'public, max-age=31536000, immutable'
        });
        fs.createReadStream(fullPath).pipe(res);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        if (!timingSafeEqualStr(username, adminUsername) || !timingSafeEqualStr(password, adminPassword)) {
          sendJson(res, 401, { code: -1, msg: '用户名或密码错误' });
          return;
        }
        const token = signToken({ sub: username, exp: Date.now() + TOKEN_TTL_MS }, authSecret);
        sendJson(res, 200, { code: 0, data: { token, username } });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/bookmarks') {
        if (!requireAuth(req, res)) return;
        const body = await readJsonBody(req);
        const page = Math.max(1, Number.parseInt(body.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, Number.parseInt(body.limit, 10) || 20));
        const keyword = String(body.keyword || '').trim();
        const filterTags = parseTags(body.tags);
        const excludeTags = parseTags(body.exclude);

        const conditions = [];
        const params = [];

        if (keyword) {
          conditions.push('(url LIKE ? OR title LIKE ? OR tags LIKE ?)');
          const like = `%${keyword}%`;
          params.push(like, like, like);
        }
        for (const tag of filterTags) {
          conditions.push('("," || tags || ",") LIKE ?');
          params.push(`%,${tag},%`);
        }
        for (const tag of excludeTags) {
          conditions.push('("," || tags || ",") NOT LIKE ?');
          params.push(`%,${tag},%`);
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
        const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM bookmarks ${whereClause}`).get(...params);
        const total = totalRow ? Number(totalRow.total) : 0;
        const maxPage = total > 0 ? Math.ceil(total / limit) : 1;
        const offset = (page - 1) * limit;

        const rows = db
          .prepare(`SELECT * FROM bookmarks ${whereClause} ORDER BY id DESC LIMIT ? OFFSET ?`)
          .all(...params, limit, offset);

        sendJson(res, 200, {
          code: 0,
          data: {
            page,
            limit,
            total,
            maxPage,
            bookmarks: rows.map(formatBookmark)
          }
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/bookmarks/add') {
        if (!requireAuth(req, res)) return;
        const body = await readJsonBody(req);
        const url = String(body.url || '').trim();
        if (!url) {
          sendJson(res, 400, { code: -1, msg: 'url 不能为空' });
          return;
        }
        const title = String(body.title || url).trim();
        const tags = parseTags(body.tags).join(',');
        const now = new Date().toISOString();
        const existing = db.prepare('SELECT * FROM bookmarks WHERE url = ?').get(url);

        let imagePath = existing?.image_path || '';
        if (body.imgbase64) {
          const savedPath = writeMediaFile(mediaDir, body.imgbase64);
          if (savedPath) imagePath = savedPath;
        }

        if (existing) {
          const oldImagePath = existing.image_path;
          db.prepare('UPDATE bookmarks SET title = ?, tags = ?, image_path = ?, updated_at = ? WHERE id = ?')
            .run(title, tags, imagePath, now, existing.id);
          if (oldImagePath && oldImagePath !== imagePath) {
            cleanupUnusedMedia(db, mediaDir, oldImagePath);
          }
          const updated = db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(existing.id);
          sendJson(res, 200, { code: 0, data: formatBookmark(updated) });
        } else {
          const info = db.prepare(
            'INSERT INTO bookmarks (url, title, tags, image_path, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(url, title, tags, imagePath, now, now);
          const created = db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(info.lastInsertRowid);
          sendJson(res, 200, { code: 0, data: formatBookmark(created) });
        }
        return;
      }

      if (req.method === 'POST' && pathname === '/api/bookmarks/deleteUrl') {
        if (!requireAuth(req, res)) return;
        const body = await readJsonBody(req);
        const url = String(body.url || '').trim();
        if (!url) {
          sendJson(res, 400, { code: -1, msg: 'url 不能为空' });
          return;
        }
        const existing = db.prepare('SELECT * FROM bookmarks WHERE url = ?').get(url);
        if (existing) {
          db.prepare('DELETE FROM bookmarks WHERE id = ?').run(existing.id);
          cleanupUnusedMedia(db, mediaDir, existing.image_path);
        }
        sendJson(res, 200, { code: 0, msg: 'deleted' });
        return;
      }

      sendJson(res, 404, { code: -1, msg: 'Not Found' });
    } catch (err) {
      const status = err.statusCode || 500;
      sendJson(res, status, { code: -1, msg: err.message || 'Internal Server Error' });
    }
  });

  return {
    server,
    db,
    close: () => new Promise((resolve) => {
      server.close(() => {
        try { db.close(); } catch {}
        resolve();
      });
    })
  };
}
