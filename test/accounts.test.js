const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createAccounts } = require('../multi/accounts.js');

const password = 'test-example-测试-123';
const owner = { username: '测试用户甲', password };
const friend = { username: '10000000000', password };

// 与正式身份库隔离，发出真实的回环 HTTP 请求，手动区分多个浏览器的 Cookie。
async function setup(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-accounts-'));
  const bootstrap = path.join(dir, 'bootstrap.txt');
  const removed = [];
  const revoked = [];
  const open = () => createAccounts({ dir, onRemove: id => removed.push(id), onRevoke: id => revoked.push(id), ...options });
  let accounts = open();
  const server = http.createServer((req, res) => accounts.route(req, res, new URL(req.url, 'http://localhost')));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/account/';
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    accounts.close();
    assert.equal(path.dirname(dir), path.resolve(os.tmpdir()));
    assert.match(path.basename(dir), /^salary-accounts-/);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  async function request(action, body, browser, status = 200) {
    const headers = { 'User-Agent': 'Test Windows Firefox' };
    if (browser?.cookie) headers.Cookie = browser.cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(url + action, {
      method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body)
    });
    const result = await res.json();
    if (status !== null) assert.equal(res.status, status, action + ' ' + (result.error || 'unexpected success'));
    assert.equal(res.headers.get('cache-control'), 'no-store');
    if (!res.ok) assert.equal(typeof result.error, 'string');
    const setCookie = res.headers.get('set-cookie');
    return { ...result, status: res.status, setCookie, cookie: setCookie?.split(';')[0] };
  }
  function restart(fn = () => {}) {
    accounts.close();
    const db = new DatabaseSync(path.join(dir, 'accounts.sqlite'));
    try { fn(db); } finally { db.close(); accounts = open(); }
  }
  const readInvite = () => fs.readFileSync(bootstrap, 'utf8').trim();
  const admin = () => request('register', { ...owner, invite: readInvite() });
  return { request, admin, bootstrap, readInvite, ids: () => accounts.listIds(), restart, removed, revoked };
}

test('首次激活仅接受本机邀请码，重启后仍可用，竞争注册只成功一次', async t => {
  const { request, readInvite, bootstrap, restart } = await setup(t, { secure: true });
  const invite = readInvite();
  assert.equal((await request('me')).bootstrap, true);
  restart();
  assert.equal(readInvite(), invite);
  await request('register', { ...owner, invite: 'invalid' }, null, 400);
  await request('register', { ...owner, invite, password: 'short' }, null, 400);
  await request('register', { ...owner, invite, username: '../private' }, null, 400);
  const admin = await request('register', { ...owner, invite, remember: true });
  assert.equal(admin.user.role, 'admin');
  assert.match(admin.setCookie, /^__Host-salary_trial=.+; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=2592000$/);
  assert.equal(fs.existsSync(bootstrap), false);
  restart(db => {
    const user = db.prepare('SELECT * FROM users').get();
    assert.equal(user.pass.length, 32);
    assert.notEqual(user.recovery, admin.recoveryCode);
    assert.notEqual(db.prepare('SELECT hash FROM sessions').get().hash, admin.cookie.split('=')[1]);
  });
  assert.equal(fs.existsSync(bootstrap), false);
  assert.deepEqual((await request('me', undefined, admin)).user, admin.user);
  await request('register', { ...friend, invite }, null, 400);
  const next = await request('invite', {}, admin);
  const results = await Promise.all([friend, { ...friend, username: 'Friend02' }].map(user =>
    request('register', { ...user, role: 'admin', invite: next.invite }, null, null)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
  assert.equal(results.find(r => r.status === 200).user.role, 'user');
  assert.match(results.find(r => r.status === 400).error, /邀请码无效/);
  assert.equal((await request('admin', undefined, admin)).users.length, 2);
});

test('个人设备只能由本人撤销，管理员可停用账号、读反馈，无法代替用户删除账号', async t => {
  const { request, admin, ids, removed, revoked } = await setup(t);
  const a = await admin();
  const { invite } = await request('invite', {}, a);
  const b = await request('register', { ...friend, invite });
  assert.notEqual(a.user.id, b.user.id);
  assert.deepEqual(ids().sort(), [a.user.id, b.user.id].sort());
  await request('admin', undefined, b, 403);
  await request('invite', {}, b, 403);
  await request('disable', { id: a.user.id, disabled: true }, b, 403);
  await request('disable', { id: a.user.id, disabled: true }, a, 404);
  await request('delete', { id: b.user.id, password }, a, 403);
  await request('feedback', { message: '我想增加一项统计' }, b);
  const { users, feedback } = await request('admin', undefined, a);
  assert.equal(feedback[0].username, friend.username);
  assert.deepEqual(Object.keys(users[0]).sort(), ['createdAt', 'disabled', 'id', 'role', 'username']);
  const b2 = await request('login', friend);
  assert.notEqual(b.user.csrf, b2.user.csrf);
  const devices = (await request('devices', undefined, b)).devices;
  assert.equal(devices.length, 2);
  assert.equal((await request('devices', undefined, a)).devices.length, 1);
  const id = devices.find(device => !device.current).id;
  await request('revoke', { id }, a, 404);
  await request('revoke', { id }, b);
  assert.equal((await request('me', undefined, b2)).user, null);
  assert.equal((await request('me', undefined, b)).user.id, b.user.id);
  await request('disable', { id: b.user.id, disabled: true }, a);
  assert.deepEqual(ids(), [a.user.id]);
  assert.equal((await request('me', undefined, b)).user, null);
  assert.deepEqual(revoked, [b.user.id, b.user.id]);
  await request('login', friend, null, 401);
  await request('disable', { id: b.user.id, disabled: false }, a);
  await request('devices', undefined, b, 401);
  const b3 = await request('login', friend);
  await request('delete', { password: 'wrong password' }, b3, 403);
  await request('delete', { id: a.user.id, password }, b3);
  assert.deepEqual(removed, [b.user.id]);
  assert.deepEqual(ids(), [a.user.id]);
  assert.equal((await request('admin', undefined, a)).feedback.length, 0);
  assert.equal((await request('me', undefined, b3)).user, null);
});

test('密码修改和一次性恢复码重置都撤销全部旧会话，并轮换恢复码', async t => {
  const { request, admin } = await setup(t);
  const a = await admin();
  const a2 = await request('login', owner);
  const updated = 'new-long-password';
  const result = await request('password', { currentPassword: password, password: updated }, a);
  assert.notEqual(a.recoveryCode, result.recoveryCode);
  assert.match(result.setCookie, /Max-Age=0/);
  for (const old of [a, a2]) assert.equal((await request('me', undefined, old)).user, null);
  await request('reset', { ...owner, recoveryCode: a.recoveryCode }, null, 400);
  await request('login', owner, null, 401);
  const a3 = await request('login', { ...owner, password: updated });
  const reset = await request('reset', { ...owner, recoveryCode: result.recoveryCode });
  assert.notEqual(reset.recoveryCode, result.recoveryCode);
  assert.equal((await request('me', undefined, a3)).user, null);
  await request('reset', { ...owner, recoveryCode: result.recoveryCode }, null, 400);
  const a4 = await request('login', owner);
  assert.equal(a4.user.id, a.user.id);
  await request('logout', {}, a4);
  await request('devices', undefined, a4, 401);
});

test('体验名额独立限流，退出立刻清理，过期重启自动回收，不能访问身份管理', async t => {
  const { request, ids, restart, removed } = await setup(t);
  const first = await request('guest', {});
  const second = await request('guest', {});
  assert.notEqual(first.user.id, second.user.id);
  assert.ok(first.user.guest);
  assert.deepEqual(ids(), []);
  await request('devices', undefined, first, 403);
  await request('feedback', { message: 'test' }, first, 403);
  await request('guest', {}, first, 409);
  await request('logout', {}, first);
  assert.deepEqual(removed, [first.user.id]);
  assert.equal((await request('me', undefined, first)).user, null);
  for (let i = 0; i < 4; i++) await request('guest', {});
  await request('guest', {}, null, 429);
  restart(db => db.exec('UPDATE sessions SET expiresAt=0'));
  assert.equal(removed.length, 6);
  assert.ok(removed.includes(second.user.id));
  assert.equal((await request('me', undefined, second)).user, null);
});
