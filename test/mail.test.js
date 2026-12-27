'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Duplex } = require('node:stream');
const { SENDER, SUBJECT, isNotice, headers, messageText, parseNotice } = require('../mail/notice');
const { readInbox, inspectInbox, credentials, MailError } = require('../mail/imap');
const { dayStart, analyzeNotice, aggregate } = require('../mail/signals');
const { createMailService } = require('../mail/service');
const Money = require('../public/money');
const { dayReport } = require('../mail/review');

const now = Date.parse('2026-12-25T16:09:00+08:00');
const incoming = '您账户1234于12月25日他行实时转入人民币1.00，余额1.00，付方测试';
const sample = { email: 'example@qq.com', code: 'offlineTokenOnly' };
const blank = { entries: [], checked: [], lastSuccess: null };
const purchase = (merchant, amount = 300) => ({
  key: 'testKey', date: '2026-12-25', received: now, kind: 'debit',
  label: '快捷支付', amount, merchant, balance: 9876543, tail: '9876'
});

test('相同金额不推断交通，渠道名称、含混商户和明确商户分别处理', () => {
  for (const name of ['微信支付', '支付宝', '抖音', '美团', '地铁站便利店', '']) {
    assert.equal(Money.classify(purchase(name)).category, 'unknown');
  }
  assert.equal(Money.classify(purchase('财付通-天津地铁')).category, 'transport');
  assert.equal(Money.classify(purchase('公交乘车码')).category, 'transport');
  assert.equal(Money.classify(purchase('美团外卖')).category, 'food');
  assert.equal(Money.classify(purchase('园区食堂')).category, 'food');
  assert.equal(Money.classify(purchase('便利店')).category, 'shopping');
});

test('银行入账、出账和消费分别汇总，休息日也统计，转出和退款不重复扣减', () => {
  const spend = purchase('公交', 250);
  const items = [spend, purchase('财付通', 125), { ...spend, kind: 'transferIn', amount: 60400 },
    { ...spend, kind: 'transferOut', amount: 500 }, { ...spend, kind: 'refund', amount: 100 },
    { kind: 'pending', received: now }, { ...spend, date: '2026-12-24' }];
  const stats = Money.summarize(Money.range(items, '2026-12-25'));
  assert.equal(stats.incoming, 60500);
  assert.equal(stats.outgoing, 875);
  assert.equal(stats.spent, 375);
  assert.equal(stats.counts.transfer, 1);
  assert.equal(stats.totals.salary, 60400);
  assert.equal(stats.provisionalCount, 1);
  assert.equal(stats.provisionalSalary, 60400);
  assert.equal(stats.counts.pending, 1);
  assert.equal(stats.totals.unknown, 125);
  assert.equal(Money.summarize(Money.range(items, '2026-12-24', '2026-12-25')).spent, 625);
});

test('转入暂计工资，来源确认不重复入账；即使马上转出也不改判', () => {
  const deposit = { ...purchase('', 460000), kind: 'transferIn', label: '他行转入' };
  const out = { ...deposit, kind: 'transferOut', key: 'second', received: now + 1000 };
  const pay = { ...deposit, kind: 'credit', key: 'pay', label: '代发工资', amount: 10000 };
  const additional = { ...pay, key: 'interest', label: '结息', amount: 100 };
  const refund = { ...pay, key: 'refund', kind: 'refund', amount: 500 };
  const summarize = item => Money.summarize([item, out, pay, additional, refund]);
  const before = summarize(deposit);
  assert.equal(before.totals.salary, 470000);
  assert.equal(before.provisionalCount, 1);
  assert.equal(before.provisionalSalary, 460000);
  assert.equal(before.totals.income, 100);
  assert.equal(before.totals.refund, 500);
  assert.equal(before.spent, 0);
  const confirmed = summarize({ ...deposit, override: 'salary' });
  assert.equal(confirmed.provisionalCount, 0);
  assert.equal(confirmed.totals.salary, before.totals.salary);
  for (const override of ['transfer', 'income', 'refund', 'ignored']) {
    const changed = summarize({ ...deposit, override });
    assert.equal(changed.totals.salary, 10000);
    assert.equal(changed.provisionalSalary, 0);
    assert.equal(changed.incoming, before.incoming);
    assert.equal(changed.outgoing, before.outgoing);
    assert.equal(changed.spent, 0);
  }
});

test('名称、备注和来源仅影响选中流水，补收和重开保留，支持恢复原始记录', async t => {
  const deposit = { ...purchase('', 5000), kind: 'transferIn', label: '转入' };
  const opts = temp(t, async (_, ledger) => ledger.entries.length ? { ...ledger, entries: [...ledger.entries] } :
    { ...ledger, lastCheck: now, entries: [deposit, { ...deposit, key: 'second' }, { kind: 'pending', received: now, key: 'unparsed' }] });
  const svc = createMailService(opts);
  const first = await svc.run('connect', sample);
  const patch = { id: 'testKey', category: 'transfer', title: ' 自己的其他卡 ', note: '备用金\n测试备注', revision: first.revision };
  for (const bad of [{ category: 'food' }, { title: 'a'.repeat(49) }, { note: 'b'.repeat(241) },
    { amount: 99 }, { note: {} }, { kind: 'debit' }, { id: 'unparsed', category: 'salary' }]) {
    assert.ok((await svc.run('edit', { ...patch, ...bad })).error);
  }
  assert.deepEqual(svc.status().entries, first.entries);
  const edited = await svc.run('edit', patch);
  assert.equal(edited.saved, true);
  assert.deepEqual(edited.entries[0], { ...first.entries[0], override: 'transfer', title: patch.title.trim(), note: patch.note });
  assert.deepEqual(edited.entries[1], first.entries[1]);
  assert.ok((await svc.run('edit', patch)).error);
  const pending = await svc.run('edit', { ...patch, id: 'unparsed', category: 'auto', revision: edited.revision });
  assert.equal(pending.entries[2].note, patch.note);
  assert.equal(Money.summarize(pending.entries).provisionalCount, 1);
  const report = dayReport({ entries: pending.entries }, '2026-12-25');
  assert.equal(report.provisionalSalaryYuan, 50);
  assert.equal(report.provisionalSalaryCount, 1);
  assert.doesNotMatch(JSON.stringify(report), /备用金|自己的其他卡|测试备注/);
  const sync = await svc.run('sync');
  assert.deepEqual(sync.entries, pending.entries);
  await svc.run('disconnect');
  const reopened = createMailService(opts);
  const again = await reopened.run('connect', sample);
  assert.deepEqual(again.entries, pending.entries);
  const confirmed = await reopened.run('category', { id: patch.id, category: 'salary', revision: again.revision });
  assert.equal(confirmed.entries[0].note, patch.note);
  assert.equal(Money.summarize(confirmed.entries).provisionalCount, 1);
  const restored = await reopened.run('edit', { ...patch, category: 'auto', title: '', note: '', revision: confirmed.revision });
  assert.deepEqual(restored.entries[0], first.entries[0]);
  assert.equal(Money.summarize(restored.entries).provisionalCount, 2);
  await reopened.run('disconnect');
});

test('编辑保存失败时保留原始分类和备注', async t => {
  const opts = temp(t, async (_, ledger) => ({ ...ledger, entries: [purchase('地铁')] }));
  let fail = false;
  const svc = createMailService({ ...opts, write(...args) {
    if (fail) throw new Error('disk');
    fs.writeFileSync(...args);
  } });
  const first = await svc.run('connect', sample);
  fail = true;
  const result = await svc.run('edit', { id: 'testKey', revision: first.revision, category: 'food', title: '修改', note: '测试' });
  assert.ok(result.error);
  assert.equal(result.revision, first.revision);
  assert.deepEqual(result.entries, first.entries);
  await svc.run('disconnect');
});

test('分类修改只影响选中交易，自动补收后保留，允许恢复自动，拒绝过期修改', async t => {
  const opts = temp(t, async (_, ledger) => ledger.entries.length ? ledger :
    { ...ledger, lastCheck: now, entries: [purchase('财付通'), { ...purchase('财付通'), key: 'other' }] });
  const svc = createMailService(opts);
  const first = await svc.run('connect', sample);
  const patch = { id: first.entries[0].id, category: 'transport', revision: first.revision };
  const changed = await svc.run('category', patch);
  assert.equal(changed.entries[0].override, 'transport');
  assert.ok(!changed.entries[1].override);
  assert.ok((await svc.run('category', patch)).error);
  assert.ok((await svc.run('category', { ...patch, revision: changed.revision, category: 'salary' })).error);
  await svc.run('disconnect');
  const again = await svc.run('connect', sample);
  assert.equal(Money.summarize(again.entries).totals.transport, 300);
  const restored = await svc.run('category', { ...patch, category: 'auto', revision: again.revision });
  assert.equal(Money.summarize(restored.entries).counts.unknown, 2);
  await svc.run('disconnect');
});

test('日复盘只输出指定日期的必要字段，不含商户原名、余额、卡尾号或邮件标识', () => {
  const data = { lastCheck: now, entries: [purchase('示例商户地铁'), { ...purchase('其他'), date: '2026-12-24' }] };
  const result = dayReport(data, '2026-12-25');
  assert.equal(result.rows.length, 1);
  assert.equal(result.spentYuan, 3);
  assert.equal(result.rows[0].category, '交通出行 / 地铁');
  assert.doesNotMatch(JSON.stringify(result), /示例商户|9876|testKey|balance|tail/);
});
const b64 = text => Buffer.from(text).toString('base64');
const header = 'From: 95555 <' + SENDER + '>\r\nSubject: =?UTF-8?B?' + b64(SUBJECT) +
  '?=\r\nDate: Fri, 25 Dec 2026 16:09:00 +0800\r\nMessage-ID: <test@example.org>\r\n\r\n';

test('转入金额、余额独立解析，不记录付款人，跨年以交易日为准', () => {
  assert.deepEqual(parseNotice(incoming, now), {
    kind: 'transferIn', label: '他行实时转入', date: '2026-12-25', received: now,
    tail: '1234', amount: 100, balance: 100, merchant: ''
  });
  const older = parseNotice(incoming.replace('余额1.00', '余额23,456.78'), Date.parse('2027-01-01T00:00:00+08:00'));
  assert.equal(older.date, '2026-12-25');
  assert.equal(older.balance, 2345678);
  assert.equal(older.amount, 100);
});

const quickWeChat = '您账户1234于12月25日12:08在财付通-微信支付-扫二维码付款快捷支付16.70元，余额345.60';
const quickAlipay = '您账户1234于12月25日09:02在支付宝-示例商业服务有限公司快捷支付2.30元，余额362.30';

test('快捷支付使用交易时间而非邮件时间，区分金额、余额、商户和扫码渠道', () => {
  const wx = parseNotice(quickWeChat, now);
  assert.deepEqual(wx, { kind: 'debit', date: '2026-12-25', time: '12:08', received: now, tail: '1234',
    channel: '微信支付', label: '扫码付款', amount: 1670, balance: 34560, merchant: '' });
  assert.equal(Money.classify(wx).category, 'unknown');
  assert.equal(Money.merchantKey(wx), '');
  const alipay = parseNotice(quickAlipay, now);
  assert.equal(alipay.channel, '支付宝');
  assert.equal(alipay.merchant, '示例商业服务有限公司');
  assert.equal(alipay.time, '09:02');
  assert.equal(alipay.amount, 230);
  assert.equal(alipay.balance, 36230);
  assert.equal(Money.classify(alipay).category, 'unknown');
  const alt = parseNotice(quickAlipay.replace('09:02', '09：02：18').replace('2.30元，余额362.30', '1,234.56元'), now);
  assert.equal(alt.amount, 123456);
  assert.equal(alt.balance, null);
  assert.equal(alt.time, '09:02');
  for (const bad of ['0.00', '10.999', '1,23', '10美元', '失败2', '退款3', '冻结1']) {
    assert.equal(parseNotice(quickWeChat.replace('16.70', bad), now).kind, 'pending');
  }
  const report = dayReport({ entries: [wx, alipay] }, '2026-12-25');
  assert.equal(report.rows[0].transactionTime, '12:08');
  assert.equal(report.rows[0].mailTime, '2026-12-25 16:09');
  assert.equal(report.rows[1].channel, '支付宝');
  assert.doesNotMatch(JSON.stringify(report), /商业服务|34560|36230/);
});

test('桌宠汇总只含当日消费和待处理数，修订后立即重算', () => {
  const items = [parseNotice(quickWeChat, now), parseNotice(quickAlipay, now), parseNotice(incoming, now),
    { ...purchase('食堂'), date: '2026-12-24' }, { kind: 'pending', received: now }];
  const summary = () => Money.petSummary(items, '2026-12-25');
  assert.equal(Money.petText(summary()), '今日已记 ¥19.00 · 2 笔 · 4 笔待处理');
  items[0].override = 'food:lunch';
  items[1].override = 'transfer';
  items[2].override = 'ignored';
  assert.equal(Money.petText(summary()), '今日已记 ¥16.70 · 1 笔 · 1 笔待处理');
  assert.ok(Money.petText(null).includes('尚未同步'));
});

test('消费、退款、转出、入账分别识别，不要求有余额', () => {
  const parse = action => parseNotice('您账户1234于12月25日' + action, now);
  const spend = parse('快捷支付人民币0.09，余额2000.00，收方财付通-测试商户');
  assert.equal(spend.kind, 'debit');
  assert.equal(spend.amount, 9);
  assert.equal(spend.merchant, '财付通-测试商户');
  assert.equal(parse('消费退款人民币10.02元').kind, 'refund');
  assert.equal(parse('手机转账转出人民币3,004.00元').amount, 300400);
  assert.equal(parse('跨行转出人民币3.01').kind, 'transferOut');
  assert.equal(parse('工资入账人民币10.00').kind, 'credit');
  assert.equal(parse('消费人民币1.20。').balance, null);
});

test('无法辨认、非人民币、失败、仅余额、异常日期或三位小数不计入收支', () => {
  for (const body of ['余额人民币1.00', '您账户1234于12月25日余额人民币1.00', '无内容',
    incoming.replace('转入', '失败转入'), incoming.replace('人民币', '美元'), incoming.replace('25日', '45日'),
    incoming.replace('1.00', '1.002'), incoming.replace('他行实时转入', '未知业务'),
    '您账户1234于12月26日20:28入账美元100.00元,余额500.00元',
    '您账户1234于12月26日20:28入账100.00美元,余额500.00元']) {
    assert.deepEqual(parseNotice(body, now), { kind: 'pending', received: now });
  }
});

test('无人民币前缀的招行入账通知（如零钱通提现）可完整解析且不泄露人名', () => {
  const sampleCredit = '您账户1234于12月26日20:28入账100.00元,余额500.00元(零钱通提现/零钱通提现)';
  const parsed = parseNotice(sampleCredit, now);
  assert.equal(parsed.kind, 'credit');
  assert.equal(parsed.date, '2026-12-26');
  assert.equal(parsed.time, '20:28');
  assert.equal(parsed.amount, 10000);
  assert.equal(parsed.balance, 50000);
  assert.equal(parsed.tail, '1234');
  assert.equal(parsed.label, '入账 · 零钱通提现');
  assert.equal(parsed.merchant, '');
  assert.equal(Money.classify(parsed).category, 'transfer');

  const withPerson = parseNotice('您账户1234于12月26日20:28入账500.00元,余额1000.00元(张三转入)', now);
  assert.equal(withPerson.kind, 'credit');
  assert.equal(withPerson.amount, 50000);
  assert.doesNotMatch(JSON.stringify(withPerson), /张三/);
});

test('同时匹配完整发件地址和解码后的主题', () => {
  assert.ok(isNotice(headers(Buffer.from(header))));
  for (const bad of [header.replace(SENDER, SENDER + '.invalid'), header.replace(SENDER, 'fake@other.example'),
    header.replace(b64(SUBJECT), b64('验证码')), 'From: other@example.org\r\n' + header]) {
    assert.equal(isNotice(headers(Buffer.from(bad))), false);
  }
});

test('提取 multipart 中的 HTML、Base64 与 quoted-printable，忽略附件', () => {
  const data = 'Content-Type: multipart/alternative; boundary="abc"\r\n\r\n' +
    '--abc\r\nContent-Disposition: attachment\r\n\r\nignore\r\n' +
    '--abc\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' +
    b64('<p>' + incoming.replace('1.00', '<b>1&#46;00</b>') + '</p>') + '\r\n--abc--\r\n';
  const decoded = messageText(data);
  assert.ok(!decoded.includes('ignore'));
  assert.equal(parseNotice(decoded, now).amount, 100);
  assert.equal(messageText('Content-Type: text/plain; charset=gb2312\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n=D6=\r\n=D0=CE=C4'), '中文');
});

// Scripted, intentionally fragmented IMAP response stream. No remote connection.
function fakeServer(sent, validity = 123, failLogin = false, body = incoming, source = header) {
  function literal(content) {
    return '* 2 FETCH (UID 7 BODY[] {' + Buffer.byteLength(content) + '}\r\n' + content + ')\r\n';
  }
  const socket = new Duplex({
    read() {},
    write(chunk, _, done) {
      const [tag, command] = chunk.toString().trim().split(/ (.*)/);
      sent.push(command);
      let response = '';
      if (command === 'EXAMINE INBOX') response = '* OK [UIDVALIDITY ' + validity + '] Valid\r\n';
      if (command.startsWith('UID SEARCH')) response = '* SEARCH 7\r\n';
      if (command.startsWith('UID FETCH')) {
        response = literal(command.includes('HEADER.FIELDS') ? source : source + body + '\r\nS5 OK\r\n');
      }
      response += tag + (failLogin ? ' NO Access denied\r\n' : ' OK done\r\n');
      const bytes = Buffer.from(response);
      this.push(bytes.subarray(0, bytes.length - 20));
      setImmediate(() => { this.push(bytes.subarray(bytes.length - 20)); done(); });
    }
  });
  socket.setTimeout = () => {};
  socket.push('* OK connected\r\n');
  return socket;
}

test('邮件输入核对只读当天的招行通知，不修改游标、已读状态或手动分类', async () => {
  const body = '您账户4567于12月25日快捷支付人民币30.81，余额3869.26，收方财付通-示例食堂，商品说明牛肉面，备注测试文本';
  const ledger = await readInbox(sample, blank, () => fakeServer([], 123, false, body), now);
  ledger.entries[0].override = 'other';
  const snapshot = JSON.stringify(ledger);
  const sent = [];
  const report = await inspectInbox(sample, '2026-12-25', ledger, () => fakeServer(sent, 123, false, body));
  assert.equal(report.notices, 1);
  assert.equal(report.notInLocalBook, 0);
  assert.equal(report.debits.count, 1);
  assert.deepEqual(report.debits.fieldNames, { 收方: 1, 商品说明: 1, 备注: 1 });
  assert.deepEqual(report.debits.fieldsMissedByParser, { 商品说明: 1, 备注: 1 });
  assert.deepEqual(report.debits.fieldsAbsentInSavedRows, { 商品说明: 1, 备注: 1 });
  assert.deepEqual(report.debits.automaticCategories, { 餐饮美食: 1 });
  assert.deepEqual(report.debits.evidence, { 商品或用途文字: 1 });
  assert.equal(snapshot, JSON.stringify(ledger));
  assert.ok(sent.includes('EXAMINE INBOX'));
  assert.ok(sent.includes('UID SEARCH SINCE 25-Dec-2026 BEFORE 26-Dec-2026 FROM "' + SENDER + '"'));
  assert.ok(sent.filter(line => line.includes('FETCH')).every(line => line.includes('BODY.PEEK')));
  assert.doesNotMatch(JSON.stringify(report), /4567|示例|食堂|牛肉面|测试文本|30\.81|3869|test@|offlineToken/);
});

test('支付公司、交易对方、用途和未识别通知分别计数，转入不当消费样本', () => {
  const debit = '您账户1234于12月25日快捷支付人民币1.00，余额1.00';
  const bodies = [incoming, debit, debit + '，收方财付通支付科技有限公司', debit + '，收方支付宝（中国）网络技术有限公司',
    debit + '，收方微信支付，商品说明无', debit + '，交易对方某某饭店', debit + '，用途午饭',
    '付款通知格式未知，收方财付通，商品描述机密文本'];
  const events = bodies.map(text => analyzeNotice(text, parseNotice(text, now)));
  const report = aggregate('2026-12-25', events, 0);
  assert.deepEqual(report.byKind, { transferIn: 1, debit: 6, pending: 1 });
  assert.deepEqual(report.debits.evidence, {
    未识别到用途线索: 1, 仅识别出渠道: 3, 交易对方线索: 1, 商品或用途文字: 1
  });
  assert.deepEqual(report.debits.fieldsMissedByParser, { 交易对方: 1, 用途: 1 });
  assert.deepEqual(report.pending.fieldNames, { 收方: 1, 商品描述: 1 });
  assert.doesNotMatch(JSON.stringify(report), /某某|机密|付方|午饭/);
});

test('分行用途和陌生补充字段分别统计，不回传陌生字段及内容', () => {
  const debit = '您账户1234于12月25日快捷支付人民币1,234.00，余额1,260.00，收方财付通';
  const events = [debit, debit + '\n商品说明：示例商品', debit + '\r\n  网点信息：某地测试门店']
    .map(text => analyzeNotice(text, parseNotice(text, now)));
  const report = aggregate('2026-12-25', events, 0);
  assert.equal(report.debits.noticesWithUnrecognizedText, 1);
  assert.equal(report.debits.fieldNames.商品说明, 1);
  assert.doesNotMatch(JSON.stringify(report), /示例商品|网点信息|某地测试门店|1234|1260/);
});

test('输入核对拒绝非法日期和非目标主题，未记住登录时不产生文件', async t => {
  assert.throws(() => dayStart('2026-02-30'), /DATE/);
  assert.equal(dayStart('2026-12-25'), Date.parse('2026-12-24T16:00:00Z'));
  const sent = [];
  const other = header.replace(b64(SUBJECT), b64('其他提醒'));
  const result = await inspectInbox(sample, '2026-12-25', blank, () => fakeServer(sent, 123, false, incoming, other));
  assert.equal(result.notices, 0);
  assert.ok(!sent.some(line => line.includes('BODY.PEEK[]')));
  const opts = temp(t, null);
  assert.ok((await createMailService(opts).inspect('2026-12-25')).unavailable);
  assert.deepEqual(fs.readdirSync(opts.dir), []);
});

test('新规则按邮件标识原位补收已检查的通知，保留备注，后续同步不重复入账', async () => {
  const first = await readInbox(sample, blank, () => fakeServer([], 123, false, '未知格式'), now);
  const old = first.entries[0];
  delete old.quickChecked;
  old.note = '个人备注';
  old.title = '自填名称';
  const read = sent => fakeServer(sent, 123, false, quickWeChat);
  const repaired = await readInbox(sample, first, () => read([]), now + 1000);
  assert.equal(repaired.added, 0);
  assert.equal(repaired.entries.length, 1);
  assert.equal(repaired.entries[0].key, old.key);
  assert.equal(repaired.entries[0].note, old.note);
  assert.equal(repaired.entries[0].title, old.title);
  assert.equal(repaired.entries[0].amount, 1670);
  assert.equal(repaired.entries[0].channel, '微信支付');
  assert.equal(old.kind, 'pending');
  const sent = [];
  const again = await readInbox(sample, repaired, () => read(sent), now + 2000);
  assert.deepEqual(again.entries, repaired.entries);
  assert.ok(!sent.some(line => line.includes('FETCH')));
});

test('只读搜索 7 天，已读通知也读取，跨重连及 UIDVALIDITY 变动去重', async () => {
  const sent = [];
  const data = await readInbox(sample, blank, () => fakeServer(sent), now);
  assert.equal(data.added, 1);
  assert.equal(data.entries[0].kind, 'transferIn');
  assert.ok(sent.includes('EXAMINE INBOX'));
  assert.ok(sent.includes('UID SEARCH SINCE 18-Dec-2026 FROM "' + SENDER + '"'));
  assert.ok(sent.filter(s => s.includes('FETCH')).every(s => s.includes('BODY.PEEK')));
  const repeat = [];
  const again = await readInbox(sample, data, () => fakeServer(repeat), now + 86400000 * 14);
  assert.equal(again.added, 0);
  assert.ok(!repeat.some(s => s.includes('FETCH')));
  assert.ok(repeat.some(s => s.includes('SINCE 24-Dec-2026')));
  const changed = await readInbox(sample, again, () => fakeServer([], 456), now);
  assert.equal(changed.entries.length, 1);
  assert.equal(changed.added, 0);
});

test('拒绝无效输入，登录失败使用统一错误', async () => {
  assert.equal(credentials('123456', sample.code).email, '123456@qq.com');
  assert.throws(() => credentials('123456', 'fakecode\r\nabc'), /INPUT/);
  assert.throws(() => credentials('abc@other.com', sample.code), /INPUT/);
  await assert.rejects(readInbox(sample, blank, () => fakeServer([], 1, true), now), /AUTH/);
});

function temp(t, sync) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-mail-'));
  t.after(() => {
    assert.equal(path.dirname(dir), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith('salary-mail-'));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  return { dir, sync, write: fs.writeFileSync, env: {} };
}

test('环境变量恢复邮箱、复用账本并定时同步，不持久化凭据', async t => {
  let calls = 0;
  const opts = temp(t, async (account, ledger) => {
    assert.deepEqual(account, sample);
    assert.equal(ledger.lastSuccess, calls ? now : null);
    calls++;
    return { ...blank, lastSuccess: now };
  });
  opts.env = { CMB_MAIL_ACCOUNT: sample.email, CMB_MAIL_AUTH_CODE: sample.code };
  for (let count = 0; count < 2; count++) {
    const svc = createMailService(opts);
    const result = await svc.run('restore');
    assert.ok(result.connected && result.envManaged && result.webLoginDisabled);
    assert.equal(result.error, '');
    assert.ok(result.next > Date.now());
    assert.ok(!JSON.stringify(svc.status()).includes(sample.code));
    for (const action of ['connect', 'disconnect']) assert.match((await svc.run(action)).error, /服务端环境变量托管/);
    const files = fs.readdirSync(opts.dir);
    assert.equal(files.length, 1);
    assert.ok(files[0].endsWith('.json'));
    const raw = fs.readFileSync(path.join(opts.dir, files[0]), 'utf8');
    assert.ok(!raw.includes(sample.code) && !raw.includes(sample.email));
  }
  assert.equal(calls, 2);
});

test('各大类可按小类归集，兼容原有大类，冲突与平台名不猜用途', () => {
  const cases = {
    '食堂': 'food:canteen', '美团外卖': 'food:delivery', '地铁': 'transport:metro', '停车费': 'transport:parking',
    '生鲜超市': 'shopping:fresh', '数码城': 'shopping:digital', '自助洗衣': 'shopping:laundry',
    '洗鞋店': 'shopping:laundry', '理发店': 'shopping:haircut', '淘宝': 'shopping:online',
    '打印店': 'learning:print', '牙科': 'health:dental', '矿泉水': 'food:water',
    '房租': 'living:rent', '药店': 'health:medicine',
    '考试费': 'learning:exam', '影城': 'fun:film', '自动续费': 'subscription:renew', '雨落API': 'ai:api',
    'ChatGPT Plus': 'ai:sub', 'AutoDL': 'ai:gpu', '鲜花店': 'social:gift',
    '机票': 'travel:plane', '加油站': 'vehicle:fuel', '宠物医院': 'pet:care', '快递费': 'other:express',
    '地铁站便利店': 'unknown', '支付宝': 'unknown'
  };
  for (const [merchant, code] of Object.entries(cases)) {
    assert.equal(Money.classify(purchase(merchant)).code, code, merchant);
  }
  const data = [purchase('食堂', 1234), purchase('奶茶', 500), { ...purchase('地铁', 55), override: 'food' },
    { ...purchase('财付通', 700), title: '早餐' }, { ...purchase('地铁', 777), override: 'food:delivery' }];
  const stats = Money.summarize(data);
  assert.equal(stats.totals.food, 3266);
  assert.equal(stats.spent, stats.totals.food);
  assert.equal(stats.counts.food, 5);
  assert.equal(stats.details.food.total, 55);
  assert.equal(stats.details['food:breakfast'].total, 700);
  assert.equal(stats.details['food:delivery'].total, 777);
  assert.equal(Object.values(stats.details).reduce((n, v) => n + v.total, 0), stats.spent);
  for (const [key, parts] of Object.entries(Money.subcategories)) {
    for (const part of parts) {
      assert.equal(Money.classify({ ...purchase(''), override: part.code }).category, key);
      assert.ok(Money.display(part.code).endsWith(part.label));
      assert.equal(Money.allowed({ kind: 'transferIn' }, part.code), false);
    }
  }
});

test('单笔提醒按分判断，转账、退款、已忽略流水不触发', () => {
  assert.equal(Money.largePurchase(purchase('', 19999)), false);
  assert.equal(Money.largePurchase(purchase('', 20000)), true);
  assert.equal(Money.largePurchase(purchase('', 99999), 0), false);
  for (const kind of ['pending', 'transferIn', 'transferOut', 'refund', 'credit']) {
    assert.equal(Money.largePurchase({ ...purchase('', 20100), kind }), false);
  }
  assert.equal(Money.largePurchase({ ...purchase('', 20100), override: 'ignored' }), false);
  assert.equal(Money.largePurchase({ ...purchase('', 20100), override: 'transfer' }), false);
});

test('记住精确商户，手工修订优先，设置按邮箱隔离，跨同步恢复，可撤销', async t => {
  for (const name of ['财付通', '微信支付', '支付宝（中国）网络技术有限公司', '美团', '抖音支付', '财付通-微信支付']) {
    assert.equal(Money.merchantKey(purchase(name)), '');
  }
  const rows = ['财付通-一号店', '财付通-一号店', '财付通-一号店', '财付通-二号店', '财付通'].map((name, i) => ({
    ...purchase(name), key: String(i), ...(i === 2 ? { override: 'transport' } : {})
  }));
  const opts = temp(t, async (_, ledger) => ({ entries: ledger.entries.length ? ledger.entries : rows, checked: [], lastCheck: now }));
  const svc = createMailService(opts);
  const first = await svc.run('connect', sample);
  const patch = { id: '0', category: 'learning:books', title: '', note: '', merchantAction: 'save', revision: first.revision };
  for (const bad of [{ id: '4' }, { category: 'food:metro' }, { category: 'unknown' }, { category: 'transfer' }, { merchantAction: 'x' }]) {
    assert.ok((await svc.run('edit', { ...patch, ...bad })).error);
  }
  const edited = await svc.run('edit', patch);
  assert.equal(edited.saved, true);
  assert.deepEqual(edited.entries.map(e => Money.classify(e).code), ['learning:books', 'learning:books', 'transport', 'unknown', 'unknown']);
  for (const largeLimit of [-1, 1.55, '123', 100000001]) {
    assert.ok((await svc.run('limit', { revision: edited.revision, largeLimit })).error);
  }
  const limited = await svc.run('limit', { revision: edited.revision, largeLimit: 0 });
  assert.equal(limited.largeLimit, 0);
  const synced = await svc.run('sync');
  assert.deepEqual(synced.entries, edited.entries);
  assert.equal(synced.largeLimit, 0);
  await svc.run('disconnect');
  const other = await svc.run('connect', { ...sample, email: 'different@qq.com' });
  assert.equal(other.largeLimit, 20000);
  assert.equal(Money.classify(other.entries[1]).code, 'unknown');
  await svc.run('disconnect');
  const back = await svc.run('connect', sample);
  assert.deepEqual(back.entries, edited.entries);
  const cleared = await svc.run('edit', { ...patch, merchantAction: 'forget', revision: back.revision });
  assert.equal(Money.classify(cleared.entries[0]).code, 'learning:books');
  assert.equal(Money.classify(cleared.entries[1]).code, 'unknown');
  await svc.run('disconnect');
});

test('同商户不同金额独立记忆，跨同步和重启保留，删除时只影响指定范围', async t => {
  const rows = [190, 270, 300, 190, 270, 191].map((amount, i) => ({
    ...purchase('示例出行公司', amount), key: String(i)
  }));
  const opts = temp(t, async (_, ledger) => ({ entries: ledger.entries.length ? ledger.entries : rows, checked: [], lastCheck: now }));
  let svc = createMailService(opts);
  let state = await svc.run('connect', sample);
  async function edit(id, category, merchantAction) {
    state = await svc.run('edit', { id, category, title: '', note: '', merchantAction, revision: state.revision });
    assert.equal(state.saved, true);
  }
  const codes = () => state.entries.slice(3).map(item => Money.classify(item).code);
  await edit('0', 'shopping', 'save_amount');
  await edit('1', 'transport:metro', 'save_amount');
  await edit('2', 'food', 'save');
  await edit('0', 'transport:bus', 'save_amount');
  await edit('0', 'shopping');
  await edit('2', 'learning', 'save');
  const synced = await svc.run('sync');
  assert.deepEqual(synced.entries, state.entries);
  svc = createMailService(opts);
  state = await svc.run('connect', sample);
  assert.deepEqual(state.entries, synced.entries);
  assert.deepEqual(codes(), ['transport:bus', 'transport:metro', 'learning']);
  assert.equal(Money.classify(state.entries[0]).code, 'shopping');
  assert.equal(Money.suggest(state.entries[0]).reason, '已记住同商户同金额');
  assert.equal(state.entries[0].merchantCategory, 'learning');
  await edit('0', 'auto', 'forget_amount');
  assert.deepEqual(codes(), ['learning', 'transport:metro', 'learning']);
  await edit('2', 'auto', 'forget');
  assert.deepEqual(codes(), ['unknown', 'transport:metro', 'unknown']);
});

test('通用渠道不能绑定商户，金额规则拒绝无效分值、含糊分类和伪造金额', async t => {
  const rows = ['微信支付', '扫二维码付款', '扫码付款', '支付宝'].map(name => purchase(name, 190));
  for (const amount of [0, -1, 1.5, '190', Number.MAX_SAFE_INTEGER + 1, 190]) rows.push(purchase('示例出行公司', amount));
  const svc = createMailService(temp(t, async () => ({ entries: rows.map((row, i) => ({ ...row, key: String(i) })) })));
  const { revision } = await svc.run('connect', sample);
  async function reject(id, merchantAction, extra = {}) {
    const result = await svc.run('edit', { id: String(id), revision, category: 'transport:bus', title: '', note: '', merchantAction, ...extra });
    assert.ok(result.error);
    assert.equal(result.revision, revision);
  }
  for (let i = 0; i < 4; i++) await reject(i, 'save');
  for (let i = 0; i < 9; i++) await reject(i, 'save_amount');
  for (const category of ['unknown', 'transfer', 'auto']) await reject(9, 'save_amount', { category });
  await reject(9, 'save_amount', { amount: 270 });
});

test('真实 Windows DPAPI 保护模拟登录，启动恢复及注销，账本不含授权码', {
  skip: process.platform !== 'win32'
}, async t => {
  const opts = temp(t, (account, book) => readInbox(account, book, () => fakeServer([]), now));
  const first = await createMailService(opts).run('connect', { ...sample, remember: true });
  assert.equal(first.error, '');
  assert.equal(first.connected, true);
  assert.equal(first.remembered, true);
  assert.ok(!JSON.stringify(first).includes(sample.code));
  for (const name of fs.readdirSync(opts.dir)) {
    const bytes = fs.readFileSync(path.join(opts.dir, name));
    assert.ok(!bytes.includes(sample.code) && !bytes.includes(sample.email) && !bytes.includes('付方测试'));
  }
  const reopened = createMailService(opts);
  const second = await reopened.run('restore');
  assert.equal(second.error, '');
  assert.equal(second.added, 0);
  assert.equal(second.entries.length, 1);
  assert.equal((await reopened.run('disconnect')).remembered, false);
  assert.equal(fs.existsSync(path.join(opts.dir, 'connection.bin')), false);
});

test('错误的授权码不落盘，自动复查遇到授权失效暂停，保留已有交易', async t => {
  let fail = true;
  const opts = temp(t, async (account, book) => {
    if (fail) throw new MailError('AUTH');
    return readInbox(account, book, () => fakeServer([]), now);
  });
  const svc = createMailService({ ...opts, interval: 40 });
  const first = await svc.run('connect', { ...sample, remember: true });
  assert.equal(first.connected, false);
  assert.equal(fs.readdirSync(opts.dir).length, 0);
  fail = false;
  await svc.run('connect', sample);
  fail = true;
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.match(svc.status().error, /登录/);
  assert.equal(svc.status().next, null);
  assert.equal(svc.status().entries.length, 1);
  await svc.run('disconnect');
});
