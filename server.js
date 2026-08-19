'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const store = require('./lib/store');
const C = require('./lib/constants');
const { tasksToCsv } = require('./lib/csv');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 1024 * 1024; // 1MB

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('リクエストが大きすぎます'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('JSON の形式が不正です'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

/** 操作者名。画面から X-QC-User ヘッダで送られる（監査証跡用）。 */
function actorOf(req) {
  const raw = req.headers['x-qc-user'];
  if (!raw) return '不明';
  try {
    return decodeURIComponent(raw).slice(0, 60) || '不明';
  } catch {
    return '不明';
  }
}

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, rel);
  // ディレクトリトラバーサル防止
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('ページが見つかりません');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

async function handleApi(req, res, pathname, url) {
  const method = req.method;
  const actor = actorOf(req);
  const segments = pathname.split('/').filter(Boolean); // ['api', ...]
  const [, resource, id, sub] = segments;

  if (resource === 'meta' && method === 'GET') {
    return sendJson(res, 200, {
      statuses: C.STATUSES,
      priorities: C.PRIORITIES,
      categories: C.CATEGORIES,
      openStatuses: C.OPEN_STATUSES,
    });
  }

  if (resource === 'state' && method === 'GET') {
    return sendJson(res, 200, store.getState());
  }

  if (resource === 'tasks') {
    if (!id) {
      if (method === 'GET') return sendJson(res, 200, { tasks: store.listTasks() });
      if (method === 'POST') {
        const body = await readBody(req);
        return sendJson(res, 201, { task: store.createTask(body, actor) });
      }
    } else if (!sub) {
      if (method === 'GET') return sendJson(res, 200, { task: store.getTask(id) });
      if (method === 'PATCH' || method === 'PUT') {
        const body = await readBody(req);
        return sendJson(res, 200, { task: store.updateTask(id, body, actor) });
      }
      if (method === 'DELETE') {
        store.deleteTask(id);
        return sendJson(res, 200, { ok: true });
      }
    } else if (sub === 'comments' && method === 'POST') {
      const body = await readBody(req);
      return sendJson(res, 201, { task: store.addComment(id, body, actor) });
    }
  }

  if (resource === 'members') {
    if (!id) {
      if (method === 'GET') return sendJson(res, 200, { members: store.listMembers() });
      if (method === 'POST') {
        const body = await readBody(req);
        return sendJson(res, 201, { member: store.addMember(body) });
      }
    } else if (method === 'DELETE') {
      store.deleteMember(id);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (resource === 'export' && method === 'GET') {
    const format = url.searchParams.get('format') || 'csv';
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const body = JSON.stringify(store.getState(), null, 2);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="qc-tasks-${stamp}.json"`,
      });
      return res.end(body);
    }
    const csv = tasksToCsv(store.listTasks());
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="qc-tasks-${stamp}.csv"`,
    });
    return res.end(csv);
  }

  return sendJson(res, 404, { error: 'API が見つかりません' });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  if (!pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: '許可されていないメソッドです' });
    }
    return serveStatic(req, res, pathname);
  }

  handleApi(req, res, pathname, url).catch((err) => {
    const status = err.statusCode || 500;
    if (status >= 500) console.error('[api]', err);
    sendJson(res, status, { error: err.message || 'サーバーエラーが発生しました' });
  });
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log('品質管理係 タスク管理アプリを起動しました');
    console.log(`  URL       : http://localhost:${PORT}`);
    console.log(`  データ保存 : ${store.DATA_FILE}`);
    console.log('  停止      : Ctrl + C');
  });
}

module.exports = server;
