'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { Duplex } = require('node:stream');
const { createMailService } = require('../mail/service');
const { checkInbox, MailError } = require('../mail/imap');

const sample = { email: 'offline-example@qq.com', code: 'OfflineTestOnly1', remember: true };
const fixture = async (_, ledger) => ({
  ...ledger, lastCheck: Date.now(),
  entries: ledger.entries.length ? ledger.entries : ['0001', '0002'].map((tail, i) => ({
    key: String(i), kind: 'debit', label: '快捷支付', date: '2026-01-02',
    received: Date.parse('2026-01-02T10:31:00+08:00'), channel: '支付宝',
    tail, merchant: '示例商户', amount: 352, balance: 80000
  }))
});

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-hosted-mail-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const options = {
    dir, key: randomBytes(32), hosted: true, write: fs.writeFileSync,
    env: { CMB_MAIL_ACCOUNT: 'inherited@qq.com', CMB_MAIL_AUTH_CODE: 'NeverInherit', CMB_MAIL_DISABLE_WEB_LOGIN: '1' },
    probe: async () => { throw new MailError('NETWORK'); }, sync: fixture
  };
  return {
    dir, path: path.join(dir, 'connection.bin'),
    open(overrides = {}) {
      const svc = createMailService({ ...options, ...overrides });
      t.after(() => svc.close());
      return svc;
    }
  };
}

test('独立工作区不继承部署邮箱，密钥缺失时不降级，普通登录不保存代码', async t => {
  const w = workspace(t);
  assert.throws(() => w.open({ key: null }));
  assert.throws(() => w.open({ key: randomBytes(16) }));
  const svc = w.open();
  await svc.run('restore');
  assert.equal(svc.status().connected, false);
  assert.equal(svc.status().webLoginDisabled, false);
  assert.equal(svc.status().canRemember, true);
  const result = await svc.run('connect', { ...sample, remember: false });
  assert.equal(result.connected, true);
  assert.equal(result.remembered, false);
  assert.equal(fs.existsSync(w.path), false);
  svc.close();
  const another = w.open();
  await another.run('restore');
  assert.equal(another.status().connected, false);
  assert.equal(another.status().cached, true);
  assert.deepEqual(another.status().entries, result.entries);
  assert.deepEqual(another.exportLedger().entries, result.entries);
});

test('持久连接跨重启恢复，错误工作区密钥和篡改的认证标签都不能恢复', async t => {
  const w = workspace(t);
  let svc = w.open();
  const state = await svc.run('connect', sample);
  assert.equal(state.remembered, true);
  assert.equal(state.hosted, true);
  assert.ok(state.next > Date.now());
  for (const secret of [sample.email, sample.code]) {
    assert.ok(!JSON.stringify(state).includes(secret));
    for (const file of fs.readdirSync(w.dir)) {
      assert.ok(!fs.readFileSync(path.join(w.dir, file)).includes(secret));
    }
  }
  svc.close();
  assert.equal(svc.status().next, null);
  assert.equal(svc.status().connected, false);
  svc = w.open();
  const restored = await svc.run('restore');
  assert.deepEqual(restored.entries, state.entries);
  svc.close();
  let calls = 0;
  const sync = async () => { calls++; };
  const wrongKey = w.open({ key: randomBytes(32), sync });
  assert.match((await wrongKey.run('restore')).error, /恢复/);
  const blob = fs.readFileSync(w.path);
  blob[14] ^= 1;
  fs.writeFileSync(w.path, blob);
  const damaged = w.open({ sync });
  assert.match((await damaged.run('restore')).error, /恢复/);
  assert.equal(calls, 0);
  assert.equal(damaged.status().connected, false);
  assert.equal(damaged.status().next, null);
  await damaged.run('disconnect');
  assert.equal(fs.existsSync(w.path), false);
});

test('同一邮箱在两工作区的分类和金额提醒独立，切换邮箱后不混入原记录', async t => {
  const a = workspace(t).open();
  const b = workspace(t).open();
  const before = await a.run('connect', sample);
  const other = await b.run('connect', sample);
  assert.deepEqual(before.entries.map(e => e.tail), ['0001', '0002']);
  const change = await a.run('edit', { id: '0', revision: before.revision, category: 'food',
    title: '示例备注', note: '仅 A 可见', merchantAction: 'save' });
  assert.equal(change.saved, true);
  const limit = await a.run('limit', { revision: change.revision, largeLimit: 12345 });
  assert.equal(limit.saved, true);
  assert.deepEqual((await b.run('sync')).entries, other.entries);
  assert.notEqual(b.status().largeLimit, limit.largeLimit);
  const second = { ...sample, email: 'other-offline@qq.com' };
  assert.match((await a.run('connect', second)).error, /断开/);
  await a.run('disconnect');
  assert.equal(a.status().next, null);
  assert.equal(a.status().remembered, false);
  assert.deepEqual((await a.run('connect', second)).entries, other.entries);
  await a.run('disconnect');
  const back = await a.run('connect', sample);
  assert.deepEqual(back.entries, change.entries);
  assert.equal(back.largeLimit, 12345);
});

test('断开清除凭据，离线编辑跨重启保留，导出按邮箱分开且不含登录信息或路径', async t => {
  const w = workspace(t);
  const svc = w.open();
  const first = await svc.run('connect', sample);
  const offline = await svc.run('disconnect');
  assert.equal(offline.connected, false);
  assert.equal(offline.cached, true);
  assert.equal(offline.next, null);
  assert.equal(fs.existsSync(w.path), false);
  assert.deepEqual(offline.entries, first.entries);
  const edited = await svc.run('edit', { id: '0', revision: offline.revision,
    category: 'food', title: '离线分类', note: '晚饭', merchantAction: 'save' });
  assert.equal(edited.saved, true);
  const limited = await svc.run('limit', { revision: edited.revision, largeLimit: 1234 });
  assert.equal(limited.saved, true);
  svc.close();
  const resumed = w.open();
  await resumed.run('restore');
  assert.equal(resumed.status().connected, false);
  assert.equal(resumed.status().cached, true);
  assert.deepEqual(resumed.status().entries, edited.entries);
  assert.equal(resumed.status().largeLimit, 1234);
  assert.deepEqual(resumed.exportLedger().otherBooks, []);
  const second = { ...sample, email: 'second-offline@qq.com' };
  const changed = await resumed.run('connect', second);
  assert.equal(changed.connected, true);
  assert.equal(changed.cached, false);
  assert.deepEqual(changed.entries, first.entries);
  await resumed.run('disconnect');
  resumed.close();
  const archive = w.open().exportLedger();
  assert.deepEqual(archive.entries, first.entries);
  assert.equal(archive.otherBooks.length, 1);
  assert.deepEqual(archive.otherBooks[0].entries, edited.entries);
  assert.equal(archive.otherBooks[0].largeLimit, 1234);
  assert.equal(archive.otherBooks[0].merchantRules.length, 1);
  const raw = JSON.stringify(archive);
  for (const secret of [sample.email, sample.code, second.email, w.dir, ...fs.readdirSync(w.dir)]) {
    assert.ok(!raw.includes(secret));
  }
  assert.ok(!/"(?:code|email|account|password|path|checked|validity|remembered)":/.test(raw));
  const untouched = workspace(t).open().exportLedger();
  assert.deepEqual(untouched.entries, []);
  assert.deepEqual(untouched.otherBooks, []);
});

test('测试连接只认证、只读打开收件箱，不检索邮件也不落盘', async t => {
  const w = workspace(t);
  const commands = [];
  function connect() {
    const socket = new Duplex({
      read() {},
      write(chunk, encoding, done) {
        const [tag, verb, arg] = chunk.toString().trim().split(' ');
        commands.push(verb);
        if (verb === 'EXAMINE' && arg === 'INBOX') this.push('* OK [UIDVALIDITY 42]\r\n');
        this.push(tag + ' OK completed\r\n');
        done();
      }
    });
    socket.setTimeout = () => {};
    socket.push('* OK hello\r\n');
    return socket;
  }
  const svc = w.open({ probe: (account, signal) => checkInbox(account, signal, connect) });
  assert.deepEqual(await svc.run('test', sample), { tested: true });
  assert.deepEqual(commands, ['LOGIN', 'ID', 'EXAMINE']);
  assert.equal(svc.status().connected, false);
  assert.equal(svc.status().next, null);
  assert.equal(svc.status().busy, false);
  assert.deepEqual(fs.readdirSync(w.dir), []);
  const failed = w.open({ probe: async () => { throw new Error(sample.code); } });
  assert.match((await failed.run('test', sample)).error, /网络/);
  assert.ok(!JSON.stringify(failed.status()).includes(sample.code));
});

test('工作区关闭中止在途请求，晚到的同步结果无法写文件或重启定时器', async t => {
  const w = workspace(t);
  let release, signal;
  const svc = w.open({ sync: (...args) => {
    signal = args[4];
    return new Promise(resolve => { release = resolve; });
  } });
  const pending = svc.run('connect', sample);
  assert.equal(svc.status().busy, true);
  assert.equal(signal.aborted, false);
  svc.close();
  assert.equal(signal.aborted, true);
  release({ entries: [] });
  assert.match((await pending).error, /关闭/);
  assert.equal(svc.status().next, null);
  assert.deepEqual(fs.readdirSync(w.dir), []);
  assert.match((await svc.run('connect', sample)).error, /关闭/);
});

test('独立演示账本可修改，拒绝绑定、同步及测试，不读取文件和真实邮箱', async t => {
  const w = workspace(t);
  let calls = 0;
  const deny = async () => { calls++; };
  const guest = w.open({ key: null, guest: true, sync: deny, probe: deny });
  const initial = await guest.run('restore');
  assert.equal(initial.guest, true);
  assert.equal(initial.canRemember, false);
  assert.equal(initial.webLoginDisabled, true);
  assert.ok(initial.entries.length > 1);
  assert.equal(new Set(initial.entries.map(e => e.tail)).size, 2);
  for (const action of ['test', 'sync', 'connect', 'disconnect']) {
    assert.match((await guest.run(action, sample)).error, /体验/);
  }
  const changed = await guest.run('category', {
    revision: initial.revision, id: initial.entries[0].id, category: 'food'
  });
  assert.equal(changed.saved, true);
  assert.equal(changed.entries[0].override, 'food');
  assert.equal(w.open({ guest: true }).status().entries[0].override, undefined);
  assert.equal(guest.status().next, null);
  assert.equal(calls, 0);
  assert.deepEqual(fs.readdirSync(w.dir), []);
});
