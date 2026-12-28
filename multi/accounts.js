'use strict';

// 用户、邀请码、会话与反馈。考勤、账本、邮箱凭据和记忆由网关按 UUID 分目录管理。
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createQueue } = require('./work-queue');
const { randomUUID, randomBytes, createHash, timingSafeEqual, scrypt } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const code = () => randomBytes(24).toString('base64url');
const digest = (kind, value) => createHash('sha256').update(kind + ':' + value).digest('hex');

class InputError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function check(condition, status, message) {
  if (!condition) throw new InputError(status, message);
}
function text(value) { return typeof value === 'string' ? value.trim() : ''; }
function username(value) {
  const name = text(value).normalize('NFKC');
  check(/^[\p{Script=Han}a-zA-Z0-9_.-]{3,32}$/u.test(name), 400,
    '用户名限 3–32 位，可用汉字、字母、数字、下划线、点和短横线');
  return name;
}
function newPassword(value) {
  check(typeof value === 'string' && value.length >= 10 && value.length <= 128 && value.trim(),
    400, '密码长度应为 10–128 位，不能全为空格');
  return value;
}
function label(req) {
  const ua = req.headers['user-agent'] || '';
  const os = /Android|iPhone|iPad|Windows|Mac OS|Linux/.exec(ua)?.[0] || '其他设备';
  const app = /Edg\//.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' :
    /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '客户端';
  return os + ' · ' + app;
}
async function jsonBody(req) {
  check(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''), 415, '需要 JSON 请求');
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    check(size <= 8192, 413, '请求过大');
    parts.push(part);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { /* 下方统一提示 */ }
  check(body && typeof body === 'object' && !Array.isArray(body), 400, '请求格式错误');
  return body;
}

function createAccounts({ dir, secure = false, onRemove = () => {}, onRevoke = () => {}, onEnable = () => {},
  getClientAddress = req => req.socket.remoteAddress }) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dir, 'accounts.sqlite'));
  const bootstrapFile = path.join(dir, 'bootstrap.txt');
  const cookieName = secure ? '__Host-salary_trial' : 'salary_trial';
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA secure_delete=ON;
    PRAGMA busy_timeout=2500;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT COLLATE NOCASE UNIQUE NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','user')), guest INTEGER NOT NULL DEFAULT 0,
      disabled INTEGER NOT NULL DEFAULT 0, createdAt INTEGER NOT NULL,
      salt TEXT, pass BLOB, recovery TEXT
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS single_admin ON users(role) WHERE role='admin';
    CREATE TABLE IF NOT EXISTS invites (
      hash TEXT PRIMARY KEY, role TEXT NOT NULL, expiresAt INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, hash TEXT UNIQUE NOT NULL, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL, createdAt INTEGER NOT NULL, lastSeenAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS user_view (sid TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS by_owner ON sessions(owner);
    CREATE TABLE IF NOT EXISTS feedback (
      owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, message TEXT NOT NULL, createdAt INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS removals (id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS mail_aliases (
      alias TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      createdAt INTEGER NOT NULL
    ) STRICT;
  `);
  const query = sql => db.prepare(sql);
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  const meter = require('./meter').createMeter(db,transaction);
  function needsAdmin() { return !query("SELECT 1 FROM users WHERE role='admin'").get(); }
  function removeBootstrap() {
    try { fs.rmSync(bootstrapFile, { force: true }); }
    catch { console.warn('初始邀请码已失效，旧文件未能清除。'); }
  }
  // 可重启后继续使用。文件丢失或与数据库不符时，作废旧码并重新随机生成。
  transaction(() => {
    if (!needsAdmin()) return removeBootstrap();
    if (fs.existsSync(bootstrapFile)) {
      const existing = fs.readFileSync(bootstrapFile, 'utf8').trim();
      if (query("SELECT 1 FROM invites WHERE role='admin' AND hash=?").get(digest('invite', existing))) return;
    }
    const invite = code();
    query("DELETE FROM invites WHERE role='admin'").run();
    query("INSERT INTO invites VALUES (?,'admin',?)").run(digest('invite', invite), Number.MAX_SAFE_INTEGER);
    fs.writeFileSync(bootstrapFile, invite + '\n', { mode: 0o600 });
  });

  // 只为尚未清理的工作区保留 UUID。文件暂时被占用时可在下一轮或重启后继续。
  function removeUser(id) {
    transaction(() => {
      query('INSERT OR IGNORE INTO removals VALUES (?)').run(id);
      query("DELETE FROM users WHERE id=? AND role!='admin'").run(id);
    });
    cleanup(id);
  }
  function cleanup(id) {
    try {
      onRemove(id);
      query('DELETE FROM removals WHERE id=?').run(id);
    } catch { console.warn('工作区清理未完成，将在下一轮重试。'); }
  }
  const counters = new Map();
  function sweep() {
    const now = Date.now();
    for (const [key, bucket] of counters) if (bucket.until <= now) counters.delete(key);
    for (const { id } of query('SELECT id FROM removals').all()) cleanup(id);
    query('DELETE FROM invites WHERE expiresAt<=?').run(now);
    query('DELETE FROM sessions WHERE expiresAt<=?').run(now);
    for (const { id } of query('SELECT id FROM users WHERE guest AND NOT EXISTS ' +
      '(SELECT 1 FROM sessions WHERE owner=users.id)').all()) removeUser(id);
  }
  sweep();
  const timer = setInterval(sweep, 60_000).unref();
  function limit(key, max, ms = 60_000) {
    const now = Date.now();
    let entry = counters.get(key);
    if (!entry || now >= entry.until) {
      check(counters.size < 8192, 429, '请求繁忙，请稍后重试');
      counters.set(key, entry = { count: 0, until: now + ms });
    }
    check(++entry.count <= max, 429, '操作频繁，请稍后重试');
    return entry;
  }
  // Keep one libuv thread free. A burst of logins should wait instead of starting
  // hundreds of memory-intensive scrypt jobs or getting a 429 after three users.
  const scheduleAuth = createQueue(3, 128);
  async function hash(password, salt) {
    return derive(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 });
  }

  function sessionToken(req) {
    const cookie = (req.headers.cookie || '').split(';').find(s => s.trim().startsWith(cookieName + '='));
    return cookie?.trim().slice(cookieName.length + 1);
  }
  function cookie(res, token, lifetime) {
    let value = cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Strict';
    if (secure) value += '; Secure';
    if (lifetime !== undefined) value += '; Max-Age=' + Math.floor(lifetime / 1000);
    res.setHeader('Set-Cookie', value);
  }
  function findSession(req) {
    const token = sessionToken(req);
    if (!token) return null;
    const now = Date.now();
    const row = query(`SELECT u.id, u.username, u.role, u.guest, s.id AS sid, s.lastSeenAt
      FROM sessions s JOIN users u ON u.id=s.owner
      WHERE s.hash=? AND s.expiresAt>? AND u.disabled=0`).get(digest('session', token), now);
    if (!row) return null;
    if (now - row.lastSeenAt >= 60_000) query('UPDATE sessions SET lastSeenAt=? WHERE id=?').run(now, row.sid);
    const user = { id: row.id, username: row.guest ? '体验用户' : row.username, role: row.role,
      guest: !!row.guest, csrf: digest('csrf', token) };
    if (row.role==='admin' && query('SELECT 1 FROM user_view WHERE sid=?').get(row.sid)) {
      user.role='user';
      user.canReturn=true;
    }
    return { user, sid: row.sid };
  }
  function current(req) { return findSession(req)?.user || null; }
  function openSession(req, res, id, remember, guest = false) {
    const token = code();
    const now = Date.now();
    const lifetime = guest ? 2 * HOUR : remember ? 30 * DAY : 12 * HOUR;
    query('INSERT INTO sessions VALUES (?,?,?,?,?,?,?)')
      .run(randomUUID(), digest('session', token), id, label(req), now, now, now + lifetime);
    cookie(res, token, remember && !guest ? lifetime : undefined);
    const user = current({ headers: { cookie: cookieName + '=' + token } });
    return { user };
  }
  function byName(name) { return query('SELECT * FROM users WHERE username=? AND guest=0').get(name); }
  async function register(req, res, body) {
    const name = username(body.username);
    const invite = digest('invite', text(body.invite));
    const lookup = () => query('SELECT role FROM invites WHERE hash=? AND expiresAt>?').get(invite, Date.now());
    check(lookup(), 400, '邀请码无效、已使用或已过期');
    const salt = code();
    const pass = await hash(newPassword(body.password), salt);
    const recoveryCode = code();
    const id = randomUUID();
    // 派生口令期间同一邀请码可能被并发使用，必须在事务内再次检查。
    const result = transaction(() => {
      const entry = lookup();
      check(entry, 400, '邀请码无效、已使用或已过期');
      check(!byName(name), 409, '用户名已被使用');
      query('INSERT INTO users (id,username,role,createdAt,salt,pass,recovery) VALUES (?,?,?,?,?,?,?)')
        .run(id, name, entry.role, Date.now(), salt, pass, digest('recovery', recoveryCode));
      query('DELETE FROM invites WHERE hash=?').run(invite);
      return { ...openSession(req, res, id, body.remember === true), recoveryCode };
    });
    if (result.user.role === 'admin') removeBootstrap();
    return result;
  }
  const dummySalt = code();
  async function authenticate(name, password, signedIn = false) {
    const error = signedIn ? '当前密码错误' : '用户名或密码错误，或账号已停用';
    const status = signedIn ? 403 : 401;
    check(typeof password === 'string' && password.length <= 128, status, error);
    const key = 'password:' + name.toLowerCase();
    limit(key, 10, 5 * 60_000);
    const before = byName(name);
    const pass = await hash(password, before?.salt || dummySalt);
    const row = byName(name);
    check(row && !row.disabled && before?.id === row.id && timingSafeEqual(row.pass, pass), status, error);
    counters.delete(key);
    return row;
  }
  async function changePassword(req, res, body, user) {
    const name = user ? user.username : username(body.username);
    const row = user ? await authenticate(name, body.currentPassword, true) : byName(name);
    const error = '用户名或恢复码错误，或账号已停用';
    if (!user) {
      limit('reset:' + name.toLowerCase(), 8, 5 * 60_000);
      check(row && !row.disabled && row.recovery === digest('recovery', text(body.recoveryCode)), 400, error);
    }
    const salt = code();
    const pass = await hash(newPassword(body.password), salt);
    const recoveryCode = code();
    transaction(() => {
      if (user) check(current(req)?.id === row.id, 401, '会话已过期，请重新登录');
      const update = query('UPDATE users SET salt=?,pass=?,recovery=? WHERE id=? AND recovery=? AND disabled=0')
        .run(salt, pass, digest('recovery', recoveryCode), row.id, row.recovery);
      check(update.changes, 400, error);
      query('DELETE FROM sessions WHERE owner=?').run(row.id);
    });
    counters.delete('password:' + name.toLowerCase());
    counters.delete('reset:' + name.toLowerCase());
    onRevoke(row.id);
    cookie(res, '', 0);
    return { recoveryCode };
  }

  async function handle(req, res, url) {
    const action = url.pathname.slice('/api/account/'.length);
    const get = ['me', 'devices', 'admin', 'meter'].includes(action);
    check(req.method === (get ? 'GET' : 'POST'), 405, '请求方法错误');
    const body = get ? null : await jsonBody(req);
    if (['register', 'login', 'reset', 'password', 'delete','returnAdmin'].includes(action)) {
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once('close', cancel);
      try {
        return await scheduleAuth(async () => {
          // Many valid users may share the reverse proxy address. Charge the
          // shared limit for failures and in-flight checks, not successful logins.
          const bucket = limit('auth:' + getClientAddress(req), 60);
          const result = await execute(req, res, action, body);
          bucket.count--;
          return result;
        }, { signal: controller.signal, timeout: 25000,
          busy: () => new InputError(429, '登录排队已满或超时，请稍后重试') });
      } finally { res.off('close', cancel); }
    }
    return execute(req, res, action, body);
  }
  async function execute(req, res, action, body) {
    const session = findSession(req);
    const user = session?.user;
    const ip = getClientAddress(req);
    if (action === 'me') return { user: user || null, bootstrap: needsAdmin() };
    if (['register', 'login', 'guest', 'reset'].includes(action)) {
      check(!user, 409, '请先退出当前账号');
      if (action === 'register') return register(req, res, body);
      if (action === 'reset') return changePassword(req, res, body);
      if (action === 'guest') {
        limit('auth:' + ip, 60);
        limit('guest:' + ip, 6, 10 * 60_000);
        sweep();
        check(query('SELECT COUNT(*) AS n FROM users WHERE guest').get().n < 16, 429, '体验名额已满，请稍后重试');
        return transaction(() => {
          const id = randomUUID();
          query("INSERT INTO users (id,username,role,guest,createdAt) VALUES (?,?,'user',1,?)")
            .run(id, 'guest:' + id, Date.now());
          return openSession(req, res, id, false, true);
        });
      }
      const row = await authenticate(username(body.username), body.password);
      return openSession(req, res, row.id, body.remember === true);
    }
    check(user, 401, '请先登录');
    if (action === 'logout') {
      if (user.guest) removeUser(user.id);
      else {
        query('DELETE FROM sessions WHERE id=?').run(session.sid);
        onRevoke(user.id);
      }
      cookie(res, '', 0);
      return { ok: true };
    }
    check(!user.guest, 403, '请注册正式账号后使用');
    if (action === 'userView') {
      check(user.role==='admin',403,'仅管理员可操作');
      query('INSERT INTO user_view VALUES (?)').run(session.sid);
      return {user:current(req)};
    }
    if (action === 'returnAdmin') {
      check(user.canReturn,403,'当前账号没有管理权限');
      const row=await authenticate(user.username,body.password,true);
      check(row.role==='admin' && findSession(req)?.sid===session.sid,403,'请重新登录');
      query('DELETE FROM user_view WHERE sid=?').run(session.sid);
      return {user:current(req)};
    }
    if (action === 'password') return changePassword(req, res, body, user);
    if (action === 'delete') {
      check(user.role !== 'admin' && !user.canReturn, 403, '不能删除管理员账号');
      const row = await authenticate(user.username, body.password, true);
      check(current(req)?.id === row.id, 401, '会话已过期，请重新登录');
      removeUser(user.id);
      cookie(res, '', 0);
      return { ok: true };
    }
    if (action === 'devices') {
      const rows = query('SELECT id,label,createdAt,lastSeenAt,expiresAt FROM sessions ' +
        'WHERE owner=? AND expiresAt>? ORDER BY lastSeenAt DESC').all(user.id, Date.now());
      return { devices: rows.map(row => ({ ...row, current: row.id === session.sid })) };
    }
    if (action === 'revoke') {
      const id = text(body.id);
      check(id && id !== session.sid, 400, '当前设备请直接退出登录');
      check(query('DELETE FROM sessions WHERE id=? AND owner=?').run(id, user.id).changes, 404, '设备不存在');
      onRevoke(user.id);
      return { ok: true };
    }
    if (action === 'feedback') {
      const message = text(body.message);
      check(message && message.length <= 1000, 400, '反馈长度应为 1–1000 字');
      limit('feedback:' + user.id, 5, 10 * 60_000);
      query('INSERT INTO feedback VALUES (?,?,?)').run(user.id, message, Date.now());
      return { ok: true };
    }
    check(user.role === 'admin', 403, '仅管理员可操作');
    if(action==='meter') return meter.report();
    if(action==='aiBudget'){
      check(meter.configure(body),400,'请检查单价与各项上限，次数和 Token 必须为正整数');
      return {ok:true};
    }
    if(action==='aiFactor'){
      check(typeof body.id==='string' && meter.multiplier(body.id,body.factor),400,'请选择有效额度');
      return {ok:true};
    }
    if(action==='pauseAI'){
      check(typeof body.id==='string' && typeof body.paused==='boolean' && meter.pause(body.id,body.paused),400,'请选择有效账号');
      return {ok:true};
    }
    if (action === 'admin') {
      const users = query('SELECT id,username,role,disabled,createdAt FROM users WHERE guest=0 ORDER BY createdAt DESC').all();
      const feedback = query('SELECT username,message,f.createdAt FROM feedback f JOIN users u ON f.owner=u.id ' +
        'ORDER BY f.createdAt DESC LIMIT 100').all();
      return { meter:meter.report(), users: users.map(u => ({ ...u, disabled: !!u.disabled })), feedback };
    }
    if (action === 'invite') {
      const count = body.count ?? 1;
      check(count === 1 || count === 10, 400, '请选择生成 1 个或 10 个邀请码');
      limit('invite:' + user.id, 30);
      if (count === 10) limit('batch-invite:' + user.id, 10);
      const expiresAt = Date.now() + 7 * DAY;
      const invites = Array.from({ length: count }, code);
      transaction(() => {
        const insert = query("INSERT INTO invites VALUES (?,'user',?)");
        for (const invite of invites) insert.run(digest('invite', invite), expiresAt);
      });
      return count === 1 ? { invite: invites[0], expiresAt } : { invites, expiresAt };
    }
    if (action === 'disable') {
      const id = text(body.id);
      check(typeof body.disabled === 'boolean', 400, '缺少停用状态');
      transaction(() => {
        const changed = query("UPDATE users SET disabled=? WHERE id=? AND role='user' AND guest=0")
          .run(+body.disabled, id);
        check(changed.changes, 404, '目标用户不存在或不可停用');
        if (body.disabled) query('DELETE FROM sessions WHERE owner=?').run(id);
      });
      if (body.disabled) onRevoke(id);
      else onEnable(id);
      return { ok: true };
    }
    throw new InputError(404, '未知接口');
  }
  async function route(req, res, url) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await handle(req, res, url);
      res.end(JSON.stringify(result));
    } catch (error) {
      res.statusCode = error instanceof InputError ? error.status : 500;
      res.end(JSON.stringify({ error: error instanceof InputError ? error.message : '账号服务暂不可用' }));
    }
  }
  function mailAlias(id) {
    const user = query('SELECT id FROM users WHERE id=? AND guest=0 AND disabled=0').get(id);
    if (!user) return null;
    const existing = query('SELECT alias FROM mail_aliases WHERE owner=?').get(id);
    if (existing) return existing.alias;
    for (let i = 0; i < 6; i++) {
      const alias = 'u-' + randomBytes(6).toString('hex');
      const res = query('INSERT OR IGNORE INTO mail_aliases (alias,owner,createdAt) VALUES (?,?,?)')
        .run(alias, id, Date.now());
      if (res.changes) return alias;
      const race = query('SELECT alias FROM mail_aliases WHERE owner=?').get(id);
      if (race) return race.alias;
    }
    return null;
  }
  function ownerByMailAlias(alias) {
    const clean = text(alias).toLowerCase();
    if (!/^u-[0-9a-f]{12}$/.test(clean)) return null;
    const row = query(`SELECT u.id FROM mail_aliases m JOIN users u ON u.id=m.owner
      WHERE m.alias=? AND u.guest=0 AND u.disabled=0`).get(clean);
    return row ? { id: row.id, guest: false } : null;
  }
  return {
    route, current, meter, mailAlias, ownerByMailAlias, ios:require('./ios').devices(db),
    listIds: () => query('SELECT id FROM users WHERE guest=0 AND disabled=0').all().map(u => u.id),
    close() { clearInterval(timer); db.close(); }
  };
}

module.exports = { createAccounts };
