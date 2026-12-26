'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { createWorkspace } = require('./server');
const { createAccounts } = require('./multi/accounts');
const { createMemory } = require('./multi/memory');
const { createPayroll, InputError } = require('./multi/payroll');

const PUBLIC = path.join(__dirname, 'public');
const responseTypes = {
  '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.gif': 'image/gif'
};
const allowed = new Set(['GET /api/state', 'GET /api/mascot-image',
  'POST /api/day', 'POST /api/settings', 'POST /api/import', 'POST /api/upload-mascot',
  'POST /api/sync', 'POST /api/close-and-save']);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
function asset(res, name) {
  const target = path.resolve(PUBLIC, '.' + name);
  const type = responseTypes[path.extname(target)];
  if (!target.startsWith(PUBLIC + path.sep) || !type || !fs.statSync(target, { throwIfNoEntry: false })?.isFile()) {
    return json(res, 404, { error: '资源不存在' });
  }
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(target).on('error', () => res.destroy()).pipe(res);
}
function masterKey(file, isNew) {
  if (isNew && !fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, crypto.randomBytes(32), { mode: 0o600, flag: 'wx' });
  }
  if (!fs.existsSync(file) || fs.statSync(file).size !== 32) {
    throw new Error('邮箱密钥文件缺失或损坏，请先恢复原密钥。');
  }
  return fs.readFileSync(file);
}
async function memoryBody(req) {
  let raw = '';
  req.setEncoding('utf8');
  for await (const part of req) {
    if (raw.length + part.length > 4096) return null;
    raw += part;
  }
  try { return JSON.parse(raw); } catch { return null; }
}

function createTrial({ dir, keyFile, origin = '', allowInsecureHttp = false, trustProxy = false }) {
  dir = path.resolve(dir);
  const root = path.join(dir, 'workspaces');
  const hasOrigin = !!origin;
  let expectedHost = null;
  let secure = false;
  if (hasOrigin) {
    let parsed;
    try { parsed = new URL(origin); } catch {
      throw new Error('TRIAL_ORIGIN 必须是完整 HTTPS 来源，末尾不带斜杠');
    }
    if (parsed.origin !== origin) {
      throw new Error('TRIAL_ORIGIN 必须是完整 HTTPS 来源，末尾不带斜杠');
    }
    if (origin.startsWith('https://')) {
      secure = true;
    } else if (allowInsecureHttp && origin.startsWith('http://')) {
      secure = false;
    } else {
      throw new Error('TRIAL_ORIGIN 必须是完整 HTTPS 来源，末尾不带斜杠');
    }
    expectedHost = parsed.host;
  }
  const key = masterKey(keyFile, !fs.existsSync(root));
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const active = new Map();
  function workspacePath(id) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) throw new Error('Invalid workspace id');
    return path.join(root, id);
  }
  function release(id) {
    active.get(id)?.close();
    active.delete(id);
  }
  const accounts = createAccounts({
    dir, secure,
    onRevoke(id) {
      release(id);
      if (accounts.listIds().includes(id)) resume(id);
    },
    onEnable: resume,
    onRemove(id) {
      release(id);
      // ID is a server-generated UUID. No request path or username enters this path.
      fs.rmSync(workspacePath(id), { recursive: true, force: true });
    },
    ...(trustProxy ? {
      getClientAddress: req => req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress
    } : {})
  });
  function workspace({ id, guest }) {
    if (!active.has(id)) {
      const home = workspacePath(id);
      const perUser = crypto.hkdfSync('sha256', key, id, 'salary-trial/mail/v1', 32);
      const service = createWorkspace({ dir: home, hosted: true, guest, key: Buffer.from(perUser) });
      active.set(id, { ...service, memory: createMemory(home), payroll: createPayroll(home) });
    }
    return active.get(id);
  }
  // Only resume existing accounts, never infer a workspace from a user-supplied directory.
  function resume(id) {
    if (fs.existsSync(path.join(workspacePath(id), 'mail', 'connection.bin'))) workspace({ id, guest: false });
  }
  for (const id of accounts.listIds()) resume(id);
  const page = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const payrollPage = fs.readFileSync(path.join(PUBLIC, 'payroll.html'), 'utf8');
  async function route(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    const host = req.headers.host;
    const here = hasOrigin ? origin : 'http://' + host;
    const local = ['127.0.0.1:', 'localhost:'].some(prefix => host === prefix + req.socket.localPort);
    if (req.method === 'GET' && req.url === '/api/health' && (local || (hasOrigin && host === expectedHost))) {
      return json(res, 200, { status: 'ok', app: 'salary-tracker', multiuser: true });
    }
    if ((hasOrigin ? host !== expectedHost : !local) ||
        (req.headers.origin && req.headers.origin !== here) ||
        (req.method !== 'GET' && req.headers.origin !== here) ||
        (req.headers['sec-fetch-site'] === 'cross-site' && req.url.startsWith('/api/'))) {
      return json(res, 403, { error: '请从当前站点访问。' });
    }
    if (!req.url.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) {
      return json(res, 400, { error: '路径无效' });
    }
    const url = new URL(req.url, here);
    const name = url.pathname;
    if (req.method !== 'GET' && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
      return json(res, 415, { error: '需要 JSON 请求' });
    }
    if (req.method === 'GET' && ['/account', '/account/', '/login'].includes(name)) {
      return asset(res, '/account/account.html');
    }
    if (req.method === 'GET' && /^\/(?:account\/[a-z0-9_-]+\.(?:css|js)|favicon\.svg|manifest\.json)$/.test(name)) {
      return asset(res, name);
    }
    const user = accounts.current(req);
    if (!name.startsWith('/api/')) {
      if (!user) {
        res.writeHead(303, { Location: '/account' });
        return res.end();
      }
      if (req.method !== 'GET') return json(res, 405, { error: '请求方法错误' });
      if (name === '/' || name === '/index.html' || name === '/payroll') {
        // Pin the document to its initial session, including on cookie replacement in other tabs.
        const context = Buffer.from(JSON.stringify({ csrf: user.csrf, username: user.username,
          guest: user.guest, imageScope: hash(user.csrf) })).toString('base64');
        const tag = '<script src="/account/bridge.js" data-context="' + context + '"></script>';
        res.writeHead(200, { 'Content-Type': responseTypes['.html'] });
        return res.end((name === '/payroll' ? payrollPage : page).replace('<head>', '<head>' + tag));
      }
      if (name === '/bank.html') {
        res.writeHead(303, { Location: '/?tab=0#ledger' });
        return res.end();
      }
      if (/\.html$/i.test(name)) return json(res, 404, { error: '页面不存在' });
      return asset(res, name);
    }
    if (name === '/api/account/me' && req.method === 'GET') return accounts.route(req, res, url);
    const image = name === '/api/mascot-image' && req.method === 'GET';
    if (user && (image ? url.searchParams.get('scope') !== hash(user.csrf) :
        req.headers['x-workspace'] !== user.csrf)) {
      return json(res, 409, { error: '登录账号已变更，请重新打开工作区。' });
    }
    if (name.startsWith('/api/account/')) return accounts.route(req, res, url);
    if (!user) return json(res, 401, { error: '请先登录' });
    if (name === '/api/payroll' && ['GET', 'POST'].includes(req.method)) {
      const body = req.method === 'POST' ? await memoryBody(req) : undefined;
      if (accounts.current(req)?.csrf !== user.csrf) return json(res, 401, { error: '请重新登录' });
      const store = workspace(user);
      try {
        return json(res, 200, store.payroll.run(url.searchParams.get('month'), body, store.payrollInputs()));
      } catch (e) {
        if (e instanceof InputError) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    if (name.startsWith('/api/workspace/')) {
      if (user.guest) return json(res, 403, { error: '请注册正式账号后使用' });
      if (url.search) return json(res, 400, { error: '此接口仅支持当前会话' });
      const store = workspace(user);
      if (name === '/api/workspace/export' && req.method === 'GET') {
        const snapshot = store.snapshot();
        res.setHeader('Content-Disposition', 'attachment; filename="salary-workspace.json"');
        return json(res, 200, { version: 1, exportedAt: new Date().toISOString(), ...snapshot, payroll: store.payroll.read(), memory: store.memory.read() });
      }
      if (name === '/api/workspace/context' && req.method === 'GET') {
        return json(res, 200, store.memory.context());
      }
      if (name === '/api/workspace/memory' && ['GET', 'POST', 'DELETE'].includes(req.method)) {
        const body = req.method === 'GET' ? null : await memoryBody(req);
        if (accounts.current(req)?.csrf !== user.csrf) return json(res, 401, { error: '请重新登录' });
        const result = store.memory.update(req.method, body);
        if (!result) return json(res, 400, { error: '请先开启记忆。每条限 1–500 字，最多 100 条，删除时请选择已有记录。' });
        return json(res, 200, result);
      }
    }
    if (!allowed.has(req.method + ' ' + name) && !name.startsWith('/api/mail/')) {
      return json(res, 404, { error: '未开放此功能' });
    }
    if (user.guest && ['/api/import', '/api/upload-mascot', '/api/sync'].includes(name)) {
      return json(res, 403, { error: '体验账号不支持导入或上传文件' });
    }
    if (user.guest && req.method === 'POST' && !(Number(req.headers['content-length']) <= 4096)) {
      return json(res, 413, { error: '单次体验操作最多 4 KB' });
    }
    return workspace(user).handle(req, res);
  }
  const server = http.createServer((req, res) => {
    route(req, res).catch(() => {
      if (res.headersSent) return res.destroy();
      json(res, 500, { error: '工作区暂时不可用，请稍后重试' });
    });
  });
  server.on('close', () => {
    for (const id of active.keys()) release(id);
    accounts.close();
    key.fill(0);
  });
  return server;
}
module.exports = { createTrial };

if (require.main === module) {
  const dir = path.resolve(process.env.TRIAL_DIR || path.join(__dirname, 'trial-data'));
  const keyFile = process.env.TRIAL_KEY_FILE || path.join(os.homedir(), '.salary-trial', hash(dir).slice(0, 16) + '.key');
  const port = Number(process.env.TRIAL_PORT || 17526);
  const origin = process.env.TRIAL_ORIGIN || '';
  const bindHost = process.env.TRIAL_BIND_HOST?.trim() || '127.0.0.1';
  const allowInsecureHttp = process.env.TRIAL_ALLOW_INSECURE_HTTP === '1';
  const trustProxy = process.env.TRIAL_TRUST_PROXY === '1';
  const server = createTrial({ dir, keyFile, origin, allowInsecureHttp, trustProxy });
  server.once('error', error => {
    console.error(error.code === 'EADDRINUSE' ? '试用端口已被占用，请检查已有服务或另设 TRIAL_PORT。' : '试用服务启动失败。');
    process.exitCode = 1;
    server.close();
  });
  server.listen(port, bindHost, () => {
    console.log('薪动打卡 · 好友试用  ' + (origin || 'http://127.0.0.1:' + server.address().port) + '/account');
    const bootstrap = path.join(dir, 'bootstrap.txt');
    if (fs.existsSync(bootstrap)) console.log('首次管理员邀请码保存在 ' + bootstrap);
    if (!origin && process.platform === 'win32' && process.argv.includes('--open')) {
      require('node:child_process').execFile('explorer.exe', [
        'http://127.0.0.1:' + server.address().port + '/account'
      ], { windowsHide: true }, () => {});
    }
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close());
}
