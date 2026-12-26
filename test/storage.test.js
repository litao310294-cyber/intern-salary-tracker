const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const example = {
  settings: { skin: 'deepseek' },
  records: { '2026-11-25': { am: true, pm: true, note: '测试中文' }, '2026-12-01': { pm: true } }
};

// 仅复制服务代码，使用临时数据目录和系统分配的端口，绝不连接桌面实例。
async function startFixture(t, raw, backup, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-storage-'));
  const file = path.join(dir, 'data', 'records.json');
  const backups = path.join(dir, 'data', 'backups');
  fs.mkdirSync(backups, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '..', 'server.js'), path.join(dir, 'server.js'));
  fs.cpSync(path.join(__dirname, '..', 'mail'), path.join(dir, 'mail'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'public'));
  for (const asset of ['money.js', 'manifest.json', 'mobile.css', 'mobile.js']) {
    fs.copyFileSync(path.join(__dirname, '..', 'public', asset), path.join(dir, 'public', asset));
  }
  if (raw !== undefined) fs.writeFileSync(file, raw);
  if (backup) fs.writeFileSync(path.join(backups, 'records-2026-12-01.json'), backup);
  const child = spawn(process.execPath, ['server.js', '--daemon'], {
    cwd: dir, env: { ...process.env, PORT: '0', APP_ACCESS_KEY: '', AUTH_COOKIE_SECRET: '',
      BIND_HOST: '127.0.0.1', TRUST_PROXY: '', CMB_MAIL_ACCOUNT: '', CMB_MAIL_AUTH_CODE: '',
      CMB_MAIL_DISABLE_WEB_LOGIN: '', ...env }, windowsHide: true
  });
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) {
      const closed = once(child, 'close');
      child.kill();
      await closed;
    }
    assert.equal(path.dirname(dir), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith('salary-storage-'));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  await once(child.stdout, 'data', { signal: AbortSignal.timeout(8000) });
  const runtime = JSON.parse(fs.readFileSync(path.join(dir, 'data', '.runtime.json'), 'utf8'));
  assert.equal(runtime.pid, child.pid);
  async function api(route, body, expected = 200) {
    const res = await fetch('http://127.0.0.1:' + runtime.port + '/api/' + route,
      body === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
    assert.equal(res.status, expected, route);
    return res.json();
  }
  return { api, file, backups, origin: 'http://127.0.0.1:' + runtime.port };
}

test('云端登录、签名会话、非本机账本请求和退出', async t => {
  const key = require('node:crypto').randomBytes(16).toString('hex');
  const { origin } = await startFixture(t, undefined, undefined, { APP_ACCESS_KEY: key, CMB_MAIL_DISABLE_WEB_LOGIN: '1' });
  const get = (route, headers) => fetch(origin + route, { redirect: 'manual', headers });
  const home = await get('/');
  assert.equal(home.status, 302);
  assert.equal(home.headers.get('location'), '/login');
  assert.equal((await get('/login')).status, 200);
  const manifest = await get('/manifest.json');
  assert.equal(manifest.status, 200);
  assert.equal((await manifest.json()).name, '薪动打卡');
  for (const asset of ['/mobile.css', '/mobile.js']) assert.equal((await get(asset)).headers.get('location'), '/login');
  assert.equal((await get('/api/health')).status, 200);
  for (const route of ['/api/state', '/api/mail/status', '/api/events']) assert.equal((await get(route)).status, 401);
  const post = (route, body, headers) => fetch(origin + '/api/' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
  });
  assert.equal((await post('auth/login', { password: 'wrong' })).status, 401);
  const success = await post('auth/login', { password: key }, { 'X-Forwarded-Proto': 'https' });
  assert.equal(success.status, 200);
  const value = success.headers.get('set-cookie');
  for (const flag of ['HttpOnly', 'SameSite=Lax', 'Secure', 'Max-Age=2592000', 'Path=/']) assert.ok(value.includes(flag));
  const cookie = value.split(';')[0];
  assert.equal((await get('/login', { cookie })).headers.get('location'), '/');
  assert.equal((await get('/api/state', { cookie: cookie + 'a' })).status, 401);
  const cloudState = await get('/api/state', { cookie });
  assert.equal(cloudState.status, 200);
  assert.equal((await cloudState.json()).cloudAuth, true);
  for (const asset of ['/mobile.css', '/mobile.js']) assert.equal((await get(asset, { cookie })).status, 200);
  assert.equal((await post('day', { date: '2026-12-25', am: true }, { cookie })).status, 200);
  for (const route of ['launch-widget', 'open-data-dir']) assert.equal((await post(route, {}, { cookie })).status, 400);
  const host = '198.51.100.10:17525';
  function mail(route, method, site) {
    return new Promise((resolve, reject) => {
      const headers = { host, cookie, 'X-Salary-Mail': '1', 'Content-Type': 'application/json' };
      if (site) headers.Origin = site;
      const req = require('node:http').request(origin + '/api/mail/' + route, { headers, method }, res => {
        let raw = '';
        res.on('data', chunk => { raw += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(raw) }));
      });
      req.on('error', reject).end(method === 'POST' ? '{}' : undefined);
    });
  }
  const status = await mail('status', 'GET');
  assert.equal(status.status, 200);
  assert.equal(status.data.webLoginDisabled, true);
  assert.equal((await mail('connect', 'POST')).status, 400);
  assert.equal((await mail('connect', 'POST', 'https://example.org')).status, 403);
  for (const action of ['connect', 'disconnect']) {
    assert.match((await mail(action, 'POST', 'https://' + host)).data.error, /服务端环境变量托管/);
  }
  const logout = await post('auth/logout', {}, { cookie });
  assert.equal(logout.status, 200);
  const cleared = logout.headers.get('set-cookie');
  assert.match(cleared, /Max-Age=0/);
  assert.equal((await get('/api/state', { cookie: cleared.split(';')[0] })).status, 401);
});

test('登录成功清零，连续十次失败后按来源地址限流', async t => {
  const key = require('node:crypto').randomBytes(16).toString('hex');
  const { origin } = await startFixture(t, undefined, undefined, { APP_ACCESS_KEY: key });
  const login = value => fetch(origin + '/api/auth/login', { method: 'POST', body: JSON.stringify({ key: value }) });
  assert.equal((await login('wrong')).status, 401);
  assert.equal((await login(key)).status, 200);
  for (let attempt = 0; attempt < 10; attempt++) assert.equal((await login('wrong')).status, 401);
  assert.equal((await login('wrong')).status, 429);
});

test('银行接口限制同源请求，拒绝无效授权，保持考勤文件原样', async t => {
  const raw = JSON.stringify(example);
  const { origin, file } = await startFixture(t, raw);
  const base = origin + '/api/mail/';
  const headers = { 'X-Salary-Mail': '1', 'Content-Type': 'application/json', Origin: origin };
  assert.equal((await fetch(base + 'status')).status, 403);
  assert.equal((await fetch(base + 'pet')).status, 403);
  const pet = await fetch(base + 'pet', { headers });
  assert.equal(pet.headers.get('cache-control'), 'no-store');
  const summary = await pet.json();
  assert.deepEqual(Object.keys(summary), ['text']);
  assert.match(summary.text, /尚未同步/);
  const status = await fetch(base + 'status', { headers });
  assert.equal(status.headers.get('cache-control'), 'no-store');
  assert.equal((await status.json()).connected, false);
  const post = { method: 'POST', body: JSON.stringify({ email: 'invalid', code: 'test' }), headers };
  const foreign = { ...post, headers: { ...headers, Origin: 'https://example.org' } };
  assert.equal((await fetch(base + 'connect', foreign)).status, 403);
  assert.equal((await fetch(base + 'edit', foreign)).status, 403);
  const disconnected = await (await fetch(base + 'edit', { ...post, body: JSON.stringify({
    id: 'absent', revision: 0, category: 'salary', title: '测试', note: '不能新增流水'
  }) })).json();
  assert.ok(disconnected.error);
  assert.equal(disconnected.saved, undefined);
  const failed = await (await fetch(base + 'connect', post)).json();
  assert.ok(failed.error);
  assert.equal(failed.connected, false);
  assert.equal(fs.existsSync(path.join(path.dirname(file), 'mail')), false);
  assert.equal(fs.readFileSync(file, 'utf8'), raw);
});

test('首次启动仍可配置，关窗会保存未提交的打卡并生成每日备份', async (t) => {
  const { api, file, backups } = await startFixture(t);
  assert.equal((await api('state')).settings.onboardingCompleted, false);
  await api('settings', { onboardingCompleted: true, fullDayWage: 250 });
  await api('close-and-save', { pendingDay: { date: '2026-12-01', pm: true } });
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.settings.halfDayWage, 125);
  assert.equal(saved.records['2026-12-01'].pm, true);
  const copy = fs.readdirSync(backups).sort().pop();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(backups, copy), 'utf8')), saved);
});

test('旧版悬浮条写入的 BOM 可反复读取，空关窗不改文件，后续保存保留考勤', async (t) => {
  const raw = '\uFEFF' + JSON.stringify(example);
  const { api, file, backups } = await startFixture(t, raw);
  for (let i = 0; i < 3; i++) {
    const state = await api('state');
    assert.deepEqual(state.records, example.records);
    assert.equal(state.settings.onboardingCompleted, true);
  }
  await api('close-and-save', { pendingDay: null });
  assert.equal(fs.readFileSync(file, 'utf8'), raw);
  assert.deepEqual(fs.readdirSync(backups), []);
  await api('settings', { skin: 'qwen' });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).records, example.records);
});

test('坏文件不会变成空账本，轮询、关窗、打卡及其他写入均不覆盖原件和备份', async (t) => {
  const raw = '{"records":';
  const good = JSON.stringify(example);
  const { api, file, backups } = await startFixture(t, raw, good);
  const day = { date: '2026-12-02', am: true };
  for (const [route, body] of [
    ['state'], ['state'], ['day', day], ['close-and-save', { pendingDay: day }],
    ['settings', { skin: 'glm' }], ['sync', example], ['import', example],
    ['upload-mascot', { slot: 'all', clear: true }]
  ]) {
    assert.equal((await api(route, body, 503)).code, 'STORAGE_ERROR');
  }
  await api('close-and-save', {});
  assert.equal(fs.readFileSync(file, 'utf8'), raw);
  assert.deepEqual(fs.readdirSync(backups), ['records-2026-12-01.json']);
  assert.equal(fs.readFileSync(path.join(backups, 'records-2026-12-01.json'), 'utf8'), good);
  fs.writeFileSync(file, good);
  assert.deepEqual((await api('state')).records, example.records);
  await api('day', day);
  assert.equal(Object.keys((await api('state')).records).length, 3);
});

test('运行中发现结构异常或文件丢失时，不用旧内存覆盖磁盘', async (t) => {
  const { api, file } = await startFixture(t, JSON.stringify(example));
  await api('state');
  for (const invalid of [{}, { records: null }, { records: [] }, { records: { '2026-12-01': null } }]) {
    const raw = JSON.stringify(invalid);
    fs.writeFileSync(file, raw);
    await api('settings', { skin: 'kimi' }, 503);
    assert.equal(fs.readFileSync(file, 'utf8'), raw);
  }
  fs.unlinkSync(file);
  await api('state', undefined, 503);
  assert.equal(fs.existsSync(file), false);
});

test('主文件缺失但已有备份时，启动不会创建空记录', async (t) => {
  const { api, file } = await startFixture(t, undefined, JSON.stringify(example));
  await api('state', undefined, 503);
  assert.equal(fs.existsSync(file), false);
});

test('合并导入保留导入前原件，未重叠的打卡也保留', async (t) => {
  const raw = '\uFEFF' + JSON.stringify(example);
  const { api, file, backups } = await startFixture(t, raw);
  await api('import', { records: [] }, 400);
  assert.deepEqual(fs.readdirSync(backups), []);
  const result = await api('import', { records: { '2026-11-25': { am: true } } });
  assert.match(result.backupName, /^before-import-\d+\.json$/);
  assert.equal(fs.readFileSync(path.join(backups, result.backupName), 'utf8'), raw);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.records['2026-11-25'].pm, false);
  assert.deepEqual(saved.records['2026-12-01'], example.records['2026-12-01']);
});

test('导入前无法创建备份时，中止导入并保留原文件', async (t) => {
  const raw = JSON.stringify(example);
  const { api, file, backups } = await startFixture(t, raw);
  fs.rmdirSync(backups);
  fs.writeFileSync(backups, '模拟备份目录不可用');
  await api('import', { records: { '2026-11-25': { pm: true } } }, 500);
  assert.equal(fs.readFileSync(file, 'utf8'), raw);
});
