'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createTrial } = require('../multiuser');
const { createMailService } = require('../mail/service');

const SECRET = 'test-inbound-secret-0123456789abcdef';
const DOMAIN = 'example.test';

function sign(secret, ts, body) {
  return crypto.createHmac('sha256', secret).update(ts + '.').update(body).digest('hex');
}

function cmbEmail({
  from = '95555@message.cmbchina.com',
  subject = '一卡通账户变动通知',
  messageId = '<cmb-test-1@message.cmbchina.com>',
  date = 'Thu, 26 Dec 2026 12:00:00 +0800',
  text = '您账户1234于12月26日12:00在财付通-微信支付-测试便利店快捷支付15.50元，余额1000.00元。',
  contentType = 'text/plain; charset=utf-8'
} = {}) {
  const b64Subject = '=?UTF-8?B?' + Buffer.from(subject, 'utf8').toString('base64') + '?=';
  const body = Buffer.from(text, 'utf8').toString('base64');
  return Buffer.from([
    `From: 招商银行 <${from}>`,
    `To: user@${DOMAIN}`,
    `Subject: ${b64Subject}`,
    `Date: ${date}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
    `Content-Type: ${contentType}`,
    'Content-Transfer-Encoding: base64',
    '',
    body
  ].join('\r\n'), 'latin1');
}

async function setup(t, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-inbound-'));
  const keyFile = path.join(dir, 'trial.key');
  const server = createTrial({
    dir, keyFile,
    inboundMail: opts.inboundMail ?? { domain: DOMAIN, secret: SECRET }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function req(urlPath, { method = 'GET', body, cookie, headers = {} } = {}) {
    const res = await fetch(base + urlPath, {
      method,
      headers: {
        Origin: base,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers
      },
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
    });
    const setCookie = res.headers.get('set-cookie')?.split(';')[0];
    return { status: res.status, cookie: setCookie, data: await res.json() };
  }

  async function registerUser(username, invite) {
    const res = await req('/api/account/register', {
      method: 'POST',
      body: { username, password: 'ValidPassword123', invite }
    });
    assert.equal(res.status, 200);
    return { cookie: res.cookie, csrf: res.data.user.csrf, id: res.data.user.id };
  }

  async function sendInbound(payload, { secret = SECRET, ts = String(Date.now()), sig } = {}) {
    const body = JSON.stringify(payload);
    const signature = sig ?? sign(secret, ts, body);
    return fetch(base + '/api/mail/inbound', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Inbound-Timestamp': ts,
        'X-Inbound-Signature': signature
      },
      body
    }).then(async res => ({ status: res.status, data: await res.json() }));
  }

  return { dir, base, req, registerUser, sendInbound };
}

test('专属收信邮箱全链路：分配别名、验签、入账、去重、隔离与不留原文', async t => {
  const { dir, req, registerUser, sendInbound } = await setup(t);
  const bootstrap = fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim();
  const admin = await registerUser('owner01', bootstrap);

  // 生成好友邀请码并注册第二个用户
  const inv = await req('/api/account/invite', {
    method: 'POST',
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf },
    body: { count: 1 }
  });
  const friend = await registerUser('friend01', inv.data.invite);

  // 两个用户获得不同且稳定的专属邮箱
  const s1 = await req('/api/mail/status', {
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf, 'X-Salary-Mail': '1' }
  });
  const s1b = await req('/api/mail/status', {
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf, 'X-Salary-Mail': '1' }
  });
  const s2 = await req('/api/mail/status', {
    cookie: friend.cookie,
    headers: { 'X-Workspace': friend.csrf, 'X-Salary-Mail': '1' }
  });
  assert.equal(s1.data.inboundEnabled, true);
  assert.match(s1.data.inboundAddress, /^u-[0-9a-f]{12}@example\.test$/);
  assert.equal(s1.data.inboundAddress, s1b.data.inboundAddress);
  assert.notEqual(s1.data.inboundAddress, s2.data.inboundAddress);

  // 体验账号不分配专属邮箱
  const guest = await req('/api/account/guest', { method: 'POST', body: {} });
  const sg = await req('/api/mail/status', {
    cookie: guest.cookie,
    headers: { 'X-Workspace': guest.data.user.csrf, 'X-Salary-Mail': '1' }
  });
  assert.equal(sg.data.inboundEnabled, false);
  assert.equal(sg.data.inboundAddress, '');

  // 签名错误 / 时间戳过期均拒绝 401
  const raw = cmbEmail({ messageId: '<msg-a@cmb>' });
  const payload = { to: s1.data.inboundAddress, from: '95555@message.cmbchina.com', rawBase64: raw.toString('base64') };
  assert.equal((await sendInbound(payload, { secret: 'wrong-secret-0123456789abcdef' })).status, 401);
  assert.equal((await sendInbound(payload, { ts: String(Date.now() - 10 * 60_000) })).status, 401);

  // 未知别名 / 错误域名 / 非招行发件人 / 错误主题 -> ignored
  assert.equal((await sendInbound({ ...payload, to: 'u-000000000000@example.test' })).data.reason, 'unknown_alias');
  assert.equal((await sendInbound({ ...payload, to: 'u-000000000000@other.test' })).data.reason, 'unknown_domain');
  const spam = cmbEmail({ from: 'spam@evil.test', messageId: '<spam@evil>' });
  assert.equal((await sendInbound({ ...payload, rawBase64: spam.toString('base64') })).data.reason, 'not_cmb_notice');

  // 正常入账（不含 Origin / Cookie）
  const ok = await sendInbound(payload);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.status, 'added');
  assert.equal(ok.data.kind, 'debit');

  // 重复 Message-ID 自动去重
  const dup = await sendInbound(payload);
  assert.equal(dup.status, 200);
  assert.equal(dup.data.status, 'duplicate');

  // 检查 admin 账本收到 1 笔，friend 账本为空（严格隔离）
  const aAfter = await req('/api/mail/status', {
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf, 'X-Salary-Mail': '1' }
  });
  const fAfter = await req('/api/mail/status', {
    cookie: friend.cookie,
    headers: { 'X-Workspace': friend.csrf, 'X-Salary-Mail': '1' }
  });
  assert.equal(aAfter.data.entries.length, 1);
  assert.equal(aAfter.data.entries[0].amount, 1550);
  assert.equal(aAfter.data.entries[0].channel, '微信支付');
  assert.equal(aAfter.data.entries[0].merchant, '测试便利店');
  assert.equal(aAfter.data.inboundCount, 1);
  assert.ok(aAfter.data.lastInboundAt > 0);
  assert.equal(fAfter.data.entries.length, 0);

  // 确保磁盘不保存原始邮件正文或 rawBase64
  const mailDir = path.join(dir, 'workspaces', admin.id, 'mail');
  assert.equal(fs.existsSync(path.join(mailDir, 'active-book')), true);
  for (const name of fs.readdirSync(mailDir)) {
    const text = fs.readFileSync(path.join(mailDir, name), 'utf8');
    assert.ok(!text.includes('您账户1234于'));
    assert.ok(!text.includes('rawBase64'));
  }

  // 停用好友账号后，发往其别名的邮件被忽略
  await req('/api/account/disable', {
    method: 'POST',
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf },
    body: { id: friend.id, disabled: true }
  });
  const disabledRes = await sendInbound({
    to: s2.data.inboundAddress,
    from: '95555@message.cmbchina.com',
    rawBase64: cmbEmail({ messageId: '<msg-b@cmb>' }).toString('base64')
  });
  assert.equal(disabledRes.data.status, 'ignored');
  assert.equal(disabledRes.data.reason, 'unknown_alias');
});

test('未配置 INBOUND_MAIL_* 时 webhook 返回 503 且不分配别名', async t => {
  const { dir, req, registerUser, sendInbound } = await setup(t, { inboundMail: { domain: '', secret: '' } });
  const bootstrap = fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim();
  const admin = await registerUser('owner02', bootstrap);
  const st = await req('/api/mail/status', {
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf, 'X-Salary-Mail': '1' }
  });
  assert.equal(st.data.inboundEnabled, false);
  assert.equal(st.data.inboundAddress, '');
  const res = await sendInbound({ to: 'x@example.test', rawBase64: 'AA==' });
  assert.equal(res.status, 503);
});

test('ingestNotice 与现有 QQ IMAP 账本共存并按 key 去重', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-inbound-coexist-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const key = crypto.randomBytes(32);
  const bookFile = 'a'.repeat(64) + '.json';
  const existingKey = 'b'.repeat(64);
  fs.writeFileSync(path.join(dir, 'active-book'), bookFile);
  fs.writeFileSync(path.join(dir, bookFile), JSON.stringify({
    entries: [{
      key: existingKey, kind: 'debit', date: '2026-12-25', time: '10:00',
      received: Date.parse('2026-12-25T10:00:00+08:00'), tail: '1234',
      channel: '支付宝', label: '快捷支付', amount: 800, balance: 9900, merchant: '早餐店'
    }],
    checked: [1],
    lastCheck: Date.parse('2026-12-25T10:05:00+08:00'),
    merchantRules: [{ key: '早餐店', category: 'food:breakfast' }]
  }));
  const svc = createMailService({ dir, key, hosted: true, write: fs.writeFileSync });
  t.after(() => svc.close());

  const dup = svc.ingestNotice({ key: existingKey, parsed: { kind: 'debit', amount: 800, received: Date.now() } });
  assert.equal(dup.status, 'duplicate');
  const added = svc.ingestNotice({
    key: 'c'.repeat(64),
    parsed: {
      kind: 'debit', date: '2026-12-26', time: '12:00',
      received: Date.parse('2026-12-26T12:00:00+08:00'), tail: '1234',
      channel: '微信支付', label: '快捷支付', amount: 1200, balance: 8700, merchant: '奶茶店'
    }
  });
  assert.equal(added.status, 'added');
  assert.equal(svc.status().entries.length, 2);
  assert.equal(svc.exportLedger().merchantRules.length, 1);

  // 跨来源（如 IMAP 有余额、转发无余额、不同 key）同一笔交易也必须去重
  const crossDup = svc.ingestNotice({
    key: 'd'.repeat(64),
    parsed: {
      kind: 'debit', date: '2026-12-26', time: '12:00',
      received: Date.parse('2026-12-26T14:00:00+08:00'), tail: '1234',
      channel: '微信支付', label: '快捷支付', amount: 1200, balance: null, merchant: '奶茶店'
    }
  });
  assert.equal(crossDup.status, 'duplicate');
  assert.equal(svc.status().entries.length, 2);
});

test('兼容转发招行邮件（含引用和 eml 附件）及 QQ/Gmail 转发确认链接提取与防钓鱼', async t => {
  const { dir, req, registerUser, sendInbound } = await setup(t);
  const bootstrap = fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim();
  const admin = await registerUser('owner03', bootstrap);
  const st0 = await req('/api/mail/status', {
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf, 'X-Salary-Mail': '1' }
  });
  const alias = st0.data.inboundAddress;

  // 1) QQ 邮箱转发招行通知（外层 From 是用户 QQ，正文带 > 引用）
  const fwdRaw = cmbEmail({
    from: 'friend@qq.com',
    subject: 'Fw: 一卡通账户变动通知',
    messageId: '<fwd-1@qq.com>',
    text: [
      '------------------ 原始邮件 ------------------',
      '> 发件人: 招商银行 <95555@message.cmbchina.com>',
      '> 主题: 一卡通账户变动通知',
      '> 您账户5678于12月26日14:20在支付宝-测试咖啡店快捷支付28.00元，余额500.00元。'
    ].join('\r\n')
  });
  const r1 = await sendInbound({ to: alias, from: 'friend@qq.com', rawBase64: fwdRaw.toString('base64') });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.status, 'added');
  assert.equal(r1.data.source, 'forwarded');

  // 2) 再次转发（不同外层 Message-ID，相同交易）应自动去重
  const fwdDup = cmbEmail({
    from: 'friend@qq.com',
    subject: '转发：一卡通账户变动通知',
    messageId: '<fwd-2@qq.com>',
    text: [
      '发件人: 95555@message.cmbchina.com',
      '您账户5678于12月26日14:20在支付宝-测试咖啡店快捷支付28.00元，余额500.00元。'
    ].join('\r\n')
  });
  const r2 = await sendInbound({ to: alias, from: 'friend@qq.com', rawBase64: fwdDup.toString('base64') });
  assert.equal(r2.data.status, 'duplicate');

  // 3) message/rfc822 (.eml 附件) 转发
  const inner = cmbEmail({ messageId: '<inner-eml@message.cmbchina.com>', text: '您账户5678于12月26日15:00在财付通-微信支付-测试超市快捷支付12.30元，余额487.70元。' }).toString('latin1');
  const emlWrap = Buffer.from([
    'From: user@gmail.com',
    `To: ${alias}`,
    'Subject: Fwd: =?UTF-8?B?' + Buffer.from('一卡通账户变动通知').toString('base64') + '?=',
    'Date: Thu, 26 Dec 2026 15:01:00 +0800',
    'Message-ID: <outer-eml@gmail.com>',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="BOUND"',
    '',
    '--BOUND',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'fwd',
    '--BOUND',
    'Content-Type: message/rfc822',
    '',
    inner,
    '--BOUND--'
  ].join('\r\n'), 'latin1');
  const r3 = await sendInbound({ to: alias, from: 'user@gmail.com', rawBase64: emlWrap.toString('base64') });
  assert.equal(r3.data.status, 'added');
  assert.equal(r3.data.source, 'forwarded');

  // 4) 伪造域名钓鱼邮件 -> ignored
  const spoof = cmbEmail({
    from: 'service@qq.com.evil.test',
    subject: '自动转发确认',
    messageId: '<spoof@evil>',
    text: '请点击确认 https://qq.com.evil.test/confirm?token=123'
  });
  assert.equal((await sendInbound({ to: alias, from: 'service@qq.com.evil.test', rawBase64: spoof.toString('base64') })).data.status, 'ignored');

  // 5) 合法 QQ 邮箱自动转发确认邮件（同时含钓鱼外链，仅提取 qq.com 安全链接）
  const qqConfirm = cmbEmail({
    from: '10000@qq.com',
    subject: '已设置将邮件转发至您的邮箱',
    messageId: '<qq-confirm@qq.com>',
    date: new Date().toUTCString(),
    text: '请点击以下链接确认自动转发： https://mail.qq.com/cgi-bin/mail_confirm?token=safe123 以及忽视 https://evil.test/confirm?token=bad'
  });
  const r4 = await sendInbound({ to: alias, from: '10000@qq.com', rawBase64: qqConfirm.toString('base64') });
  assert.equal(r4.data.status, 'confirm_saved');
  assert.equal(r4.data.provider, 'QQ 邮箱');

  const st1 = await req('/api/mail/status', {
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf, 'X-Salary-Mail': '1' }
  });
  assert.equal(st1.data.entries.length, 2);
  assert.equal(st1.data.forwardConfirm.provider, 'QQ 邮箱');
  assert.deepEqual(st1.data.forwardConfirm.urls, ['https://mail.qq.com/cgi-bin/mail_confirm?token=safe123']);

  // 6) 清除确认提示
  const dismissed = await req('/api/mail/dismiss-confirm', {
    method: 'POST',
    cookie: admin.cookie,
    headers: { 'X-Workspace': admin.csrf, 'X-Salary-Mail': '1' },
    body: {}
  });
  assert.equal(dismissed.status, 200);
  assert.equal(dismissed.data.forwardConfirm, null);
});
