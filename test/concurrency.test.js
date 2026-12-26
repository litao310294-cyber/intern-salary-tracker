'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const { createQueue } = require('../multi/work-queue');
const { createAccounts } = require('../multi/accounts');
const { createMailService } = require('../mail/service');

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('work-queue: enforces parallel cap and FIFO order', async () => {
  const run = createQueue(2, 10);
  let active = 0, maxActive = 0;
  const started = [];
  const gates = Array.from({ length: 5 }, () => deferred());

  const tasks = gates.map((gate, i) => run(async () => {
    started.push(i);
    maxActive = Math.max(++active, maxActive);
    try {
      await gate.promise;
      return i;
    } finally {
      active--;
    }
  }, { timeout: 5000, busy: () => new Error('BUSY') }));

  await sleep(10);
  assert.deepEqual(started, [0, 1]);
  assert.equal(maxActive, 2);

  gates[0].resolve();
  await sleep(10);
  assert.deepEqual(started, [0, 1, 2]);

  gates[1].resolve();
  await sleep(10);
  assert.deepEqual(started, [0, 1, 2, 3]);

  for (const g of gates.slice(2)) g.resolve();
  const results = await Promise.all(tasks);
  assert.deepEqual(results, [0, 1, 2, 3, 4]);
  assert.equal(maxActive, 2);
});

test('work-queue: rejects immediately when waiting capacity is full', async () => {
  const run = createQueue(1, 1);
  const g0 = deferred();
  const g1 = deferred();
  const busyErr = () => Object.assign(new Error('BUSY'), { code: 'BUSY' });

  const p0 = run(() => g0.promise, { timeout: 5000, busy: busyErr });
  const p1 = run(() => g1.promise, { timeout: 5000, busy: busyErr });
  await assert.rejects(
    run(() => Promise.resolve('overflow'), { timeout: 5000, busy: busyErr }),
    err => err.code === 'BUSY'
  );

  g0.resolve('ok0');
  g1.resolve('ok1');
  assert.deepEqual(await Promise.all([p0, p1]), ['ok0', 'ok1']);
});

test('work-queue: times out waiting jobs without aborting running jobs', async () => {
  const run = createQueue(1, 4);
  const gate = deferred();
  let runningCompleted = false;
  const busyErr = () => Object.assign(new Error('TIMEOUT_BUSY'), { code: 'BUSY' });

  const pRun = run(async () => {
    await gate.promise;
    runningCompleted = true;
    return 'done';
  }, { timeout: 30, busy: busyErr });

  const pWait = run(() => Promise.resolve('never'), { timeout: 40, busy: busyErr });
  await assert.rejects(pWait, err => err.code === 'BUSY');

  // Running job must still complete even after its own queue timeout duration passed
  await sleep(25);
  assert.equal(runningCompleted, false);
  gate.resolve();
  assert.equal(await pRun, 'done');
  assert.equal(runningCompleted, true);
});

test('work-queue: AbortSignal cancels waiting job and frees queue capacity', async () => {
  const run = createQueue(1, 1);
  const gate = deferred();
  const controller = new AbortController();
  const busyErr = () => new Error('BUSY');

  const p0 = run(() => gate.promise, { timeout: 5000, busy: busyErr });
  const p1 = run(() => Promise.resolve('aborted'), {
    timeout: 5000,
    busy: busyErr,
    signal: controller.signal
  });
  const reason = new Error('CANCELLED');
  controller.abort(reason);
  await assert.rejects(p1, err => err === reason);

  // Freed slot accepts a new waiting job
  const p2 = run(() => Promise.resolve('ok2'), { timeout: 5000, busy: busyErr });
  gate.resolve('ok0');
  assert.deepEqual(await Promise.all([p0, p2]), ['ok0', 'ok2']);
});

test('accounts: batch invite validation, limits, and burst register/login queueing', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-conc-acc-'));
  const accounts = createAccounts({ dir });
  const server = http.createServer((req, res) => accounts.route(req, res, new URL(req.url, 'http://localhost')));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/account/';
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    accounts.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });

  async function req(action, body, cookie, expected = 200) {
    const headers = { 'User-Agent': 'ConcurrencyTest/1.0' };
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(url + action, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await res.json();
    if (expected !== null) {
      assert.equal(res.status, expected, `${action} expected ${expected} got ${res.status}: ${data.error || ''}`);
    }
    const nextCookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
    return { status: res.status, data, cookie: nextCookie };
  }

  const bootstrap = fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim();
  const password = 'test-concurrency-pass-123';
  const admin = await req('register', { username: 'conc_admin', password, invite: bootstrap });

  // Invalid count values
  for (const bad of [0, 2, 11, '10']) {
    await req('invite', { count: bad }, admin.cookie, 400);
  }

  // Batch 10 unique invites
  const batch1 = await req('invite', { count: 10 }, admin.cookie, 200);
  assert.equal(batch1.data.invites.length, 10);
  assert.equal(new Set(batch1.data.invites).size, 10);

  // Two single invites to make 12 distinct invites
  const single1 = await req('invite', {}, admin.cookie, 200);
  const single2 = await req('invite', {}, admin.cookie, 200);
  const invites = [...batch1.data.invites, single1.data.invite, single2.data.invite];
  assert.equal(new Set(invites).size, 12);

  // Burst 12 concurrent registrations -> all 200 (queued scrypt, zero 429)
  const users = Array.from({ length: 12 }, (_, i) => ({
    username: `burst_user_${i}`,
    password,
    invite: invites[i]
  }));
  const regResults = await Promise.all(users.map(u => req('register', u, null, 200)));
  assert.equal(regResults.length, 12);

  // Non-admin cannot generate batch invites
  await req('invite', { count: 10 }, regResults[0].cookie, 403);

  // Burst 12 concurrent logins -> all 200 (auth:<ip> bucket refunded on success)
  await Promise.all(users.map(u => req('login', { username: u.username, password }, null, 200)));

  // Batch invite rate limit: already used 1 batch above; 9 more succeed (total 10), 11th returns 429
  for (let i = 0; i < 9; i++) {
    await req('invite', { count: 10 }, admin.cookie, 200);
  }
  await req('invite', { count: 10 }, admin.cookie, 429);
});

test('mail-scheduler: caps background restores at 6, reserves 2 foreground slots, aborts queued on close', async t => {
  const dirs = [];
  const svcs = [];
  const releaseAll = [];
  t.after(() => {
    for (const r of releaseAll) r();
    for (const s of svcs) s.close();
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 });
  });

  function makeWorkspace(sync, probe) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-conc-mail-'));
    dirs.push(dir);
    const key = randomBytes(32);
    const open = (overrides = {}) => {
      const svc = createMailService({
        dir, key, hosted: true, write: fs.writeFileSync, env: {},
        sync, probe, ...overrides
      });
      svcs.push(svc);
      return svc;
    };
    return { dir, open };
  }

  const okSync = async (_, ledger) => ({ ...ledger, lastCheck: Date.now(), entries: ledger.entries });

  // Prepare 10 workspaces with remembered encrypted credentials (zero network)
  const workspaces = [];
  for (let i = 0; i < 10; i++) {
    const w = makeWorkspace(okSync, async () => true);
    const s = w.open();
    const res = await s.run('connect', {
      email: `conc-mail-${i}@qq.com`,
      code: 'OfflineTestOnly1',
      remember: true
    });
    assert.equal(res.remembered, true);
    s.close();
    workspaces.push(w);
  }

  // Launch 10 simultaneous background restores with a manual hold gate
  let active = 0, maxActive = 0;
  const gate = deferred();
  releaseAll.push(() => gate.resolve());
  const allEntered = deferred();
  let entered = 0;

  const heldSync = async (_, ledger) => {
    active++;
    entered++;
    maxActive = Math.max(maxActive, active);
    if (entered === 6) allEntered.resolve();
    try {
      await gate.promise;
      return { ...ledger, lastCheck: Date.now(), entries: ledger.entries };
    } finally {
      active--;
    }
  };

  const restoreSvcs = workspaces.map(w => w.open({ sync: heldSync }));
  const restorePromises = restoreSvcs.map(s => s.run('restore'));

  await Promise.race([
    allEntered.promise,
    sleep(2000).then(() => { throw new Error('Expected 6 background restores to enter'); })
  ]);
  await sleep(40);
  assert.equal(active, 6, 'background restores must cap at 6');
  assert.equal(maxActive, 6);

  // While 6 background slots are saturated, foreground manual test must run immediately
  const fgWorkspace = makeWorkspace(okSync, async () => {
    active++;
    maxActive = Math.max(maxActive, active);
    try {
      await sleep(10);
      return true;
    } finally {
      active--;
    }
  });
  const fgSvc = fgWorkspace.open();
  const fgResult = await fgSvc.run('test', { email: 'fg-test@qq.com', code: 'OfflineTestOnly1' });
  assert.deepEqual(fgResult, { tested: true });
  assert.ok(maxActive <= 8, `total concurrency must stay <= 8, got ${maxActive}`);

  // Close one of the queued workspaces (index 9) while background slots are full
  const queuedSvc = restoreSvcs[9];
  queuedSvc.close();
  const closedRes = await restorePromises[9];
  assert.match(closedRes.error || '', /关闭/);

  // Release remaining background restores
  gate.resolve();
  const remaining = await Promise.all(restorePromises.slice(0, 9));
  for (const res of remaining) {
    assert.equal(res.error, '', `restore failed: ${res.error}`);
    assert.equal(res.connected, true);
  }
  assert.ok(maxActive <= 8);

  // Subsequent foreground test must succeed cleanly (no leaked slots)
  const afterRes = await fgSvc.run('test', { email: 'fg-after@qq.com', code: 'OfflineTestOnly1' });
  assert.deepEqual(afterRes, { tested: true });
});
