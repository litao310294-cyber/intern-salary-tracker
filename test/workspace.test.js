'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { createTrial } = require('../multiuser');

async function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-workspace-'));
  const dir = path.join(base, 'trial');
  const keyFile = path.join(base, 'key');
  let server, origin;
  async function restart() {
    if (server) await new Promise(done => server.close(done));
    server = createTrial({ dir, keyFile });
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
