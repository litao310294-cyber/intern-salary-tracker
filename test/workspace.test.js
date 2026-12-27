'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { createTrial } = require('../multiuser');

test('finance records stay scoped, stale edits fail, and agent consent can be revoked',async t=>{
  const calls=[];
  const {admin,invite,restart}=await fixture(t,{chat:async req=>{calls.push(req);return {status:200,data:{reply:'ok'}}}});
  const u=await invite('ledgerOwner');
  const payload={action:'add',revision:0,rows:[{date:'2026-12-01',type:'expense',account:'cash',amount:1500,label:'private-demo',category:'food'}]};
  await u.request('finance',payload);
  await u.request('finance',payload,400);
  assert.equal((await admin.request('finance')).entries.length,0);
  await restart();
  assert.equal((await u.request('finance')).entries[0].amount,1500);
  await u.request('agent/chat',{message:'预算'},403);
  assert.equal(calls.length,0);
  await u.request('finance',{revision:1,action:'prefs',reserve:0,scope:{summary:true}});
  const history=[{role:'user',content:'prior'},{role:'system',content:'discard'}];
  await u.request('agent/chat',{message:'预算',history,revision:2});
  assert.deepEqual(calls[0].history,[]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].context.scope.details,false);
  await u.request('finance',{action:'prefs',scope:{summary:true,history:true},reserve:0,revision:2});
  await u.request('agent/chat',{message:'预算',history,revision:3});
  assert.deepEqual(calls[1].history,[history[0]]);
  await u.request('agent/chat',{message:'预算',history,revision:2});
  assert.deepEqual(calls[2].history,[]);
  const before=await u.request('finance');
  await u.request('day',{date:before.today,am:true,expectedVersion:before.punch.version});
  await u.request('day',{date:before.today,pm:true,expectedVersion:before.punch.version},400);
  const after=await u.request('finance');
  assert.equal(after.punch.am,true);assert.equal(after.punch.pm,false);
  await u.request('finance',{revision:3,action:'prefs',reserve:0,scope:{}});
  await u.request('agent/chat',{message:'预算'},403);
  assert.equal(calls.length,3);
  assert.doesNotMatch(JSON.stringify(await admin.request('workspace/export')),/private-demo/);
});

async function fixture(t, agent) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-workspace-'));
  const dir = path.join(base, 'trial');
  const keyFile = path.join(base, 'key');
  let server, origin;
  async function restart() {
    if (server) await new Promise(done => server.close(done));
    server = createTrial({ dir, keyFile, agent });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
  }
  t.after(async () => {
    if (server?.listening) await new Promise(done => server.close(done));
    fs.rmSync(base, { recursive: true, force: true });
  });
  await restart();

  const password = 'sample-test-123';
  function client() {
    let cookie;
    const c = { request, register, password };
    async function request(route, body, status = 200, extra = {}, method = body === undefined ? 'GET' : 'POST') {
      const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-Salary-Mail': '1' };
      if (cookie) headers.Cookie = cookie;
      if (c.user) headers['X-Workspace'] = c.user.csrf;
      const res = await fetch(origin + '/api/' + route, {
        headers: { ...headers, ...extra }, body: JSON.stringify(body), method, redirect: 'manual'
      });
      const data = await res.json();
      assert.equal(res.status, status, route + ' ' + (data.error || res.status));
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      if (data.user) c.user = data.user;
      return data;
    }
    async function register(username, invite) {
      await request('account/register', { username, password, invite, remember: true });
      return c;
    }
    return c;
  }
  const admin = await client().register('manager', fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim());
  async function invite(username) {
    return client().register(username, (await admin.request('account/invite', {})).invite);
  }
  const home = c => path.join(dir, 'workspaces', c.user.id);
  return { dir, admin, invite, client, restart, home };
}

test('income book is isolated per account, persists and rejects stale writes from another device', async t => {
  const { admin, invite, client, restart } = await fixture(t);
  const mobile = await invite('mobileOwner');
  const desktop = client();
  await desktop.request('account/login', { username: 'mobileOwner', password: mobile.password });
  const path = 'payroll?month=2026-12';
  const payload = { action: 'job', revision: 0, date: '2026-12-07', name: 'demo-service', unit: '份', rate: 5500, quantity: 200 };
  await client().request(path, undefined, 401);
  assert.equal((await desktop.request(path)).expected, 0);
  assert.equal((await mobile.request(path, payload)).expected, 11000);
  await desktop.request(path, payload, 400);
  assert.equal((await desktop.request(path)).expected, 11000);
  assert.equal((await admin.request(path)).expected, 0);
  await restart();
  assert.equal((await mobile.request(path)).jobs.length, 1);
  assert.equal((await mobile.request('workspace/export')).payroll.jobs[0].name, 'demo-service');
  assert.doesNotMatch(JSON.stringify(await admin.request('workspace/export')), /demo-service/);
});

test('separate payroll settings, attendance, ledger, backups, memory, exports and restarts', async t => {
  const { admin, invite, restart, home } = await fixture(t);
  const a = await invite('workerA'), b = await invite('workerB');
  const date = '2026-03-02';
  await Promise.all([a, b].map(async (c, i) => {
    await c.request('settings', { fullDayWage: 100 + i, goalTitle: 'goal-' + i });
    await c.request('day', { date, am: true, note: 'note-' + i });
    const state = await c.request('state');
    assert.equal(state.settings.halfDayWage, (100 + i) / 2);
    assert.equal(state.records[date].note, 'note-' + i);
    assert.equal(state.dataDir, undefined);
    assert.equal(state.hasDesktopWidget, false);
    const backup = path.join(home(c), 'backups');
    assert.equal(JSON.parse(fs.readFileSync(path.join(backup, fs.readdirSync(backup)[0]))).records[date].note, 'note-' + i);
  }));
  const memory = 'workspace/memory', context = 'workspace/context';
  await a.request(memory, { text: 'secret-a' }, 400);
  await a.request(memory, { enabled: true });
  const { items } = await a.request(memory, { text: 'secret-a' });
  assert.equal((await a.request(context)).items[0].text, 'secret-a');
  await b.request(memory, { id: items[0].id }, 400, {}, 'DELETE');
  await a.request(memory, { enabled: false });
  assert.deepEqual(await a.request(context), { enabled: false, items: [] });
  assert.deepEqual(await b.request(memory), { enabled: false, items: [] });
  await admin.request(context + '?userId=' + a.user.id, undefined, 400);
  const book = path.join(home(a), 'mail');
  fs.mkdirSync(book, { recursive:true });
  const file = 'a'.repeat(64) + '.json';
  fs.writeFileSync(path.join(book, file), JSON.stringify({ entries: [], checked: [], largeLimit: 12345 }));
  fs.writeFileSync(path.join(book, 'active-book'), file);
  await restart();
  assert.equal((await a.request('mail/status')).largeLimit, 12345);
  assert.notEqual((await b.request('mail/status')).largeLimit, 12345);
  const snapshot = await a.request('workspace/export');
  assert.equal(snapshot.memory.items[0].text, 'secret-a');
  assert.equal(snapshot.records[date].note, 'note-0');
  assert.equal(snapshot.ledger.largeLimit, 12345);
  assert.doesNotMatch(JSON.stringify(snapshot), /csrf|connection\.bin|password|recoveryCode|trial-data|note-1/);
  assert.doesNotMatch(JSON.stringify(await b.request('workspace/export')), /secret-a|note-0/);
  assert.deepEqual((await admin.request('state')).records, {});
  await a.request(memory, { all: true }, 200, {}, 'DELETE');
  assert.deepEqual((await a.request(memory)).items, []);
  await a.request('account/delete', { password: a.password });
  assert.ok(!fs.existsSync(home(a)));
  assert.equal((await b.request('state')).records[date].note, 'note-1');
});

test('no anonymous access, stale-tab writes, cross-origin POST, desktop control or guest IMAP', async t => {
  const { admin, invite, client, home } = await fixture(t);
  const anon = client();
  await anon.request('state', undefined, 401);
  await anon.request('mail/status', undefined, 401);
  await anon.request('workspace/context', undefined, 401);
  const friend = await invite('visitor');
  await friend.request('day', { date:'2026-01-01', am:true }, 409, { 'X-Workspace': admin.user.csrf });
  await friend.request('settings', {}, 403, { Origin: 'https://example.invalid' });
  await friend.request('open-data-dir', {}, 404);
  await friend.request('launch-widget', {}, 404);
  await friend.request('mail/status', undefined, 403, { 'X-Salary-Mail': '' });
  await friend.request('workspace/memory', { userId: admin.user.id, enabled: true }, 400);
  await friend.request('account/admin', undefined, 403);
  assert.deepEqual((await friend.request('state')).records, {});
  await admin.request('account/disable', { id: friend.user.id, disabled: true });
  await friend.request('state', undefined, 401);
  const demo = client();
  await demo.request('account/guest', {});
  const data = await demo.request('mail/status');
  assert.ok(data.guest && data.entries.length);
  assert.ok((await demo.request('mail/connect', {})).error);
  await demo.request('workspace/export', undefined, 403);
  await demo.request('workspace/memory', { enabled:true }, 403);
  await demo.request('account/logout', {});
  assert.ok(!fs.existsSync(home(demo)));
  assert.deepEqual((await admin.request('mail/status')).entries, []);
});

test('cloud HTTP origin requires opt-in, sets non-Secure cookie, enforces Host/Origin, and exposes /api/health', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-http-'));
  const dir = path.join(base, 'trial');
  const keyFile = path.join(base, 'key');
  const origin = 'http://198.51.100.10:17525';
  assert.throws(() => createTrial({ dir, keyFile, origin }), /HTTPS/);
  const server = createTrial({ dir, keyFile, origin, allowInsecureHttp: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  t.after(async () => {
    if (server.listening) await new Promise(done => server.close(done));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const call = (method, route, headers = {}, body) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, method, path: route,
      headers: { ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}), ...headers }
    }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: JSON.parse(raw) }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });

  const localHealth = await call('GET', '/api/health', { Host: '127.0.0.1:' + port });
  assert.equal(localHealth.status, 200);
  assert.deepEqual(localHealth.json, { status: 'ok', app: 'salary-tracker', multiuser: true });

  const publicHealth = await call('GET', '/api/health', { Host: '198.51.100.10:17525' });
  assert.equal(publicHealth.status, 200);
  assert.deepEqual(publicHealth.json, { status: 'ok', app: 'salary-tracker', multiuser: true });

  const wrongHost = await call('GET', '/api/account/me', { Host: '127.0.0.1:' + port });
  assert.equal(wrongHost.status, 403);

  const invite = fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim();
  const reg = await call('POST', '/api/account/register',
    { Host: '198.51.100.10:17525', Origin: origin },
    { username: 'cloudAdmin', password: 'sample-test-123', invite, remember: true });
  assert.equal(reg.status, 200);
  const setCookie = String(reg.headers['set-cookie']?.[0] || '');
  assert.match(setCookie, /^salary_trial=/);
  assert.doesNotMatch(setCookie, /^__Host-/);
  assert.doesNotMatch(setCookie, /;\s*Secure\b/i);
  assert.equal(reg.headers['referrer-policy'], 'same-origin');

  // iOS Safari same-origin POST quirk: Origin header omitted, Host + X-Workspace valid
  const cookie = setCookie.split(';')[0];
  const csrf = reg.json.user.csrf;
  const noOriginPost = await call('POST', '/api/settings',
    { Host: '198.51.100.10:17525', Cookie: cookie, 'X-Workspace': csrf },
    { monthlyBudget: 1800 });
  assert.equal(noOriginPost.status, 200);

  // Explicit foreign Origin, Origin: null, and Sec-Fetch-Site: cross-site MUST still be blocked
  const badOrigin = await call('POST', '/api/settings',
    { Host: '198.51.100.10:17525', Cookie: cookie, Origin: 'https://evil.invalid', 'X-Workspace': csrf },
    { monthlyBudget: 999 });
  assert.equal(badOrigin.status, 403);
  const nullOriginWithCsrf = await call('POST', '/api/settings',
    { Host: '198.51.100.10:17525', Cookie: cookie, Origin: 'null', 'X-Workspace': csrf },
    { monthlyBudget: 1800 });
  assert.equal(nullOriginWithCsrf.status, 200);
  const nullOriginNoCsrf = await call('POST', '/api/account/login',
    { Host: '198.51.100.10:17525', Origin: 'null' },
    { username: 'cloudAdmin', password: 'sample-test-123' });
  assert.equal(nullOriginNoCsrf.status, 403);
  const crossSite = await call('POST', '/api/settings',
    { Host: '198.51.100.10:17525', Cookie: cookie, 'Sec-Fetch-Site': 'cross-site', 'X-Workspace': csrf },
    { monthlyBudget: 999 });
  assert.equal(crossSite.status, 403);
});
