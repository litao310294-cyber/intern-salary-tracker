'use strict';

// Offline, loopback-only acceptance run. No URL, credentials or data directory are accepted.
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { monitorEventLoopDelay } = require('node:perf_hooks');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');
const assert = require('node:assert/strict');
const count = 100;
const rows = 300;
const imapMs = 400;
const day = '2026-03-21';
const name = i => 'load-' + i;
const merchant = i => '虚构商户-' + i;

async function serve() {
  const [dir] = await once(process, 'message');
  assert.equal(path.dirname(dir), path.resolve(os.tmpdir()));
  assert.match(path.basename(dir), /^trial-bench-[A-Za-z0-9]+$/);
  // Stub before loading the trial server. Hard stop any accidental outbound IMAP.
  require('node:tls').connect = () => { throw new Error('Network disabled'); };
  let inFlight = 0, maximum = 0, completed = 0;
  const delays = monitorEventLoopDelay({ resolution: 10 });
  delays.enable();
  const imap = require('../mail/imap');
  imap.readInbox = async (candidate, ledger) => {
    const i = Number(/^load-(\d+)@qq\.com$/.exec(candidate.email)[1]);
    maximum = Math.max(++inFlight, maximum);
    try {
      await sleep(imapMs);
      const entries = ledger.entries.length ? ledger.entries :
        Array.from({ length: rows }, (_, index) => ({
          key: i + '-' + index, kind: 'debit', label: '快捷支付', date: day, merchant: merchant(i),
          received: Date.parse(day) + index * 60000, channel: '支付宝', tail: '0001', amount: 135 + index
        }));
      completed++;
      return { ...ledger, entries, lastCheck: Date.now() };
    } finally { inFlight--; }
  };
  const { createTrial } = require('../multiuser');
  const server = createTrial({ dir, keyFile: path.join(dir, 'test.key') });
  const stats = () => ({ completed, maximum, inFlight, cpus: os.availableParallelism(),
    peakRssMB: Math.ceil(process.resourceUsage().maxRSS / 1024),
    loopMaxMs: Math.ceil(delays.max / 1e6), loopP99Ms: Math.ceil(delays.percentile(99) / 1e6) });
  server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
  process.on('message', action => {
    if (action === 'stats') process.send(stats());
    if (action === 'stop') server.close(() => process.disconnect());
  });
}

async function benchmark() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trial-bench-'));
  let worker, origin;
  async function command(message) {
    const got = once(worker, 'message', { signal: AbortSignal.timeout(10000) });
    worker.send(message);
    return (await got)[0];
  }
  async function boot() {
    worker = fork(__filename, ['child'], { execArgv: ['--max-old-space-size=512'], windowsHide: true });
    const { port } = await command(dir);
    origin = 'http://127.0.0.1:' + port;
  }
  async function stop() {
    if (!worker || worker.exitCode !== null) return;
    const ended = once(worker, 'exit');
    if (worker.connected) worker.send('stop');
    const timer = setTimeout(() => worker.kill(), 5000);
    await ended;
    clearTimeout(timer);
  }
  const password = crypto.randomBytes(20).toString('hex');
  const users = Array.from({ length: count }, (_, i) => ({ i, username: name(i) }));
  const admin = { username: 'load-admin' };
  async function request(who, route, body) {
    const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-Salary-Mail': '1' };
    if (who.cookie) {
      headers.Cookie = who.cookie;
      headers['X-Workspace'] = who.csrf;
    }
    const res = await fetch(origin + '/api/' + route, { headers, method: body ? 'POST' : 'GET',
      body: JSON.stringify(body), signal: AbortSignal.timeout(45000), redirect: 'error' });
    assert.equal(res.status, 200, route + ' HTTP ' + res.status);
    const result = await res.json();
    if (result.error) throw new Error(route + ' ' + result.error);
    if (result.user) {
      who.cookie = res.headers.get('set-cookie').split(';')[0];
      who.csrf = result.user.csrf;
    }
    if (route === 'account/logout') who.cookie = null;
    return result;
  }
  async function burst(label, operation, rounds = 1, pause = 0) {
    const durations = [];
    const start = performance.now();
    for (let n = 0; n < rounds; n++) {
      const results = await Promise.allSettled(users.map(async u => {
        const began = performance.now();
        await operation(u, n);
        durations.push(performance.now() - began);
      }));
      const failures = results.filter(r => r.status === 'rejected');
      if (failures.length) throw new Error(label + ': ' + failures.length + ' errors, ' + failures[0].reason.message);
      if (pause && n + 1 < rounds) await sleep(pause);
    }
    durations.sort((a, b) => a - b);
    const pct = p => Math.round(durations[Math.ceil(p * durations.length) - 1]);
    console.log(label, { ok: durations.length, p50ms: pct(.5), p95ms: pct(.95), maxMs: pct(1),
      elapsedMs: Math.round(performance.now() - start) });
  }
  const verifyLedger = (u, data) => {
    assert.equal(data.entries.length, rows);
    assert.ok(data.entries.every(entry => entry.merchant === merchant(u.i)));
  };
  const readDay = async u => {
    const state = await request(u, 'state');
    assert.equal(state.records[day].note, u.username);
    assert.equal(state.settings.fullDayWage, u.i + 100);
  };
  try {
    await boot();
    console.log({ node: process.version, count, rows, imapMs });
    await request(admin, 'account/register', { username: admin.username, password,
      invite: fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim() });
    const invites = [];
    for (let i = 0; i < 10; i++) invites.push(...(await request(admin, 'account/invite', { count: 10 })).invites);
    assert.equal(new Set(invites).size, count);
    await burst('register', u => request(u, 'account/register', { username: u.username, password, invite: invites[u.i] }));
    await burst('logout', u => request(u, 'account/logout', {}));
    await burst('login', u => request(u, 'account/login', { username: u.username, password, remember: true }));
    await burst('settings', u => request(u, 'settings', { fullDayWage: u.i + 100, onboardingCompleted: true }));
    await burst('punch', u => request(u, 'day', { date: day, am: true, note: u.username }));
    await burst('connect-mock', async u => {
      const data = await request(u, 'mail/connect', { email: name(u.i) + '@qq.com', code: 'OfflineTestOnly1', remember: true });
      verifyLedger(u, data);
    });
    const first = await command('stats');
    console.log('before restart', first);
    assert.equal(first.completed, count);
    assert.ok(first.maximum <= 8);
    await stop();
    const started = performance.now();
    await boot();
    await burst('state-during-restore', readDay);
    await burst('ledger-during-restore', async u => verifyLedger(u, await request(u, 'mail/status')));
    let stats;
    do {
      await sleep(150);
      stats = await command('stats');
      assert.ok(performance.now() - started < 35000, 'mock restore timed out');
    } while (stats.completed !== count);
    assert.ok(stats.maximum <= 6);
    console.log('restore', { elapsedMs: Math.ceil(performance.now() - started), ...stats });
    await burst('ledger', async u => {
      const data = await request(u, 'mail/status');
      verifyLedger(u, data);
      assert.ok(data.connected && data.remembered);
      u.rev = data.revision;
    });
    await burst('poll', async u => {
      const data = await request(u, 'mail/status?rev=' + u.rev);
      assert.equal(data.entries, undefined);
    }, 6, 5000);
    await burst('punch-again', u => request(u, 'day', { date: day, am: true, pm: true, note: u.username }));
    await burst('verify', readDay);
    console.log('finished', await command('stats'));
  } finally {
    await stop();
    if (path.dirname(dir) === path.resolve(os.tmpdir()) && /^trial-bench-[A-Za-z0-9]+$/.test(path.basename(dir))) {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

(require.main === module ? (process.argv[2] === 'child' && process.send ? serve() : benchmark()) : Promise.resolve())
  .catch(err => { console.error(err.message); process.exitCode = 1; if (process.connected) process.disconnect(); });
