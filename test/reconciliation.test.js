'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const C = require('../public/finance-core'),
  M = require('../public/money'),
  I = require('../public/insights');
const { createFinance } = require('../multi/finance');
const { createPayroll } = require('../multi/payroll');
const date = '2026-03-16',
  time = '18:12:03',
  channel = '支付宝',
  amount = 190;
const base = {
  id: 'b',
  kind: 'debit',
  label: '支付',
  date,
  time,
  channel,
  amount,
  received: 2,
  tail: '5678',
  balance: 800,
};
const imported = {
  type: 'expense',
  date,
  time,
  channel,
  amount,
  label: '客运',
  product: '公交',
  origin: 'ali',
  account: 'ali',
  card: '5678',
  ref: 'csv-123',
  category: 'unknown',
};
test('未解析的真实通知结构不产生 NaN 或破坏月报', (t) => {
  const run = fixture(t, [{ kind: 'pending', received: Date.now(), id: 'msg' }]);
  const request = () => C.report({ ...run(), today: date });
  assert.equal(request().pending.length, 1);
  assert.equal(request().stats.income, 0);
  run({ action: 'reviewed', id: 'msg', reviewed: true, note: '已查过' });
  assert.equal(request().pending.length, 0);
});
test('带秒数的邮件与同一笔平台账单自动匹配，改分类不会拆开', (t) => {
  const bank = require('../mail/notice').parseNotice(
    '您账户5678于03月16日18:12:03在支付宝-客运快捷支付1.90元，余额8.00',
    Date.parse(date + 'T12:00:00Z'),
  );
  assert.equal(bank.exactTime, time);
  assert.equal(bank.time, '18:12');
  const run = fixture(t, [{ ...bank, id: 'b' }]);
  const v = run({ action: 'add', rows: [imported] });
  assert.equal(v.entries.length, 1);
  const d = run({ action: 'edit', id: 'b', category: 'transport:bus' });
  assert.equal(d.entries.length, 1);
  assert.equal(d.entries[0].override, 'transport:bus');
});
test('备份恢复不能恢复 AI 授权，不跨账户读取，支持回滚恢复操作', (t) => {
  const run = fixture(t);
  run({ action: 'prefs', reserve: 0, scope: { summary: true } });
  run({ action: 'add', rows: [imported] });
  const key = run({ action: 'backup' }).backups[0];
  run({ action: 'prefs', reserve: 0, scope: {} });
  run({ action: 'wish', days: 3, name: '学习机', amount: 90000 });
  const z = run({ action: 'restore', file: key });
  assert.equal(z.scope.summary, false);
  assert.equal(z.wishes, undefined);
  assert.equal(z.entries.length, 1);
  assert.throws(() => fixture(t)({ action: 'restore', file: key }));
  assert.equal(run({ action: 'undo' }).wishes.length, 1);
});
test('导出文件对用户文本做表格转义，查询可限定支付渠道', () => {
  const x = { ...base, label: '=test', override: 'food:lunch', channel: '微信支付' };
  assert.match(I.csv([x]), /"'=test"/);
  const d = { today: date, ledger: [base, x] };
  assert.equal(I.question(d, '这个月微信花了多少').amount, x.amount);
});
test('多种付款方式不互相合并，只有分钟时必须确认，旧权限默认关闭', (t) => {
  const run = fixture(t, [{ ...base, time: '18:12' }]);
  let data = run({ action: 'add', rows: [{ ...imported, channel: '微信支付', origin: 'wechat' }] });
  assert.deepEqual(data.duplicates, []);
  data = run({ action: 'add', rows: [imported] });
  assert.equal(data.links.length, 0);
  assert.equal(data.duplicates.length, 1);
  assert.equal(data.scope.history, undefined);
});
test('不上传个人信息，模拟一千条流水分批导入、重试及分类', (t) => {
  const run = fixture(t);
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    ...imported,
    date: I.shift(date, -(i % 100)),
    amount: 100 + i,
    ref: 'sample-' + i,
  }));
  const initial = run({ action: 'add', rows });
  assert.equal(initial.entries.length, 1000);
  assert.throws(() => run({ action: 'add', rows }), /重复/);
  const d = run({
    action: 'batch',
    changes: initial.entries.map((x) => ({ id: x.id, category: 'transport:bus' })),
  });
  assert.equal(M.summarize(d.ledger).totals.transport, 599500);
  assert.equal(run({ action: 'undo' }).entries.length, 1000);
});
test('用户映射陌生银行字段，保留时间并拒绝冲突的方向规则', () => {
  const rows = [
    ['银行提供的表格'],
    ['日期时间', '发生额', '名称'],
    ['2026/02/16 14:05:40', '-17.21', '便利店'],
    ['2026/02/17 05:20:00', '39.8', '入账'],
  ];
  const map = { 交易日期: '0', 交易金额: '1', 交易对方: '2' };
  const r = C.mappedBank(rows, 1, map, 'cash', true).rows;
  assert.equal(r[0].type, 'expense');
  assert.equal(r[0].time, '14:05:40');
  assert.equal(r[1].amount, 3980);
  assert.equal(r[1].type, 'income');
  assert.throws(() => C.mappedBank(rows, 1, { ...map, 收支方向: '3' }, 'cash', true));
});
function dir(t) {
  const pathName = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-audit-'));
  t.after(() => fs.rmSync(pathName, { recursive: true, force: true }));
  return pathName;
}
function fixture(t, bank = []) {
  const store = createFinance(dir(t));
  let revision = 0;
  return (b) => {
    const d = store.run(b && { revision, ...b }, bank);
    revision = d.revision;
    return d;
  };
}
const debit = { ...base, date: '2026-03-01', merchant: '', label: '移动支付支出', amount: 500, balance: undefined };
const credit = { ...debit, id: 'in', date: '2026-03-31', kind: 'credit', label: '移动支付入账', received: 3 };
const pairIds = { id: credit.id, other: debit.id };
const offsets = (data) => data.hints.filter((hint) => hint.type === 'offset');
function assertCancelled(data, automatic) {
  const { stats, pending } = C.report({ ...data, today: credit.date });
  assert.deepEqual([stats.spent, stats.netSpent, stats.income, stats.totals.refund], [0, 0, 0, 0]);
  assert.deepEqual(Object.keys(stats.details), []);
  assert.deepEqual(pending, []);
  assert.deepEqual(data.hints, []);
  assert.equal(data.entries.length, 2);
  for (const entry of data.entries) {
    assert.equal(entry.override, 'ignored');
    assert.equal(entry.pair, entry.id === debit.id ? credit.id : debit.id);
    assert.equal(entry.offset, true);
    assert.equal(entry.confirmed, true);
    assert.equal(!!entry.autoOffset, automatic);
  }
}
test('安卓隐私通知第 30 天同额收款：确认、撤销、反向解除并保留原始流水', (context) => {
  const bank = [Object.freeze({ ...debit }), Object.freeze({ ...credit })];
  const run = fixture(context, bank);
  const initial = run();
  assert.deepEqual(initial.hints, [{ ...pairIds, type: 'offset', sameMerchant: false, dayDiff: 30,
    reason: '相隔 30 天同金额支出与转回，确认是否同一笔并销账' }]);
  assert.throws(() => run({ action: 'offset', id: 'in', other: 'missing' }));
  assertCancelled(run({ action: 'offset', ...pairIds }), false);
  assert.deepEqual(run({ action: 'undo' }).hints, initial.hints);
  assertCancelled(run({ action: 'offset', ...pairIds }), false);
  const restored = run({ action: 'unpair', id: debit.id });
  assert.deepEqual(restored.entries, initial.entries);
  assert.deepEqual(restored.hints, []);
  const report = C.report({ ...restored, today: credit.date });
  assert.equal(report.stats.spent, 500);
  assert.equal(report.stats.income, 500);
  assert.equal(report.pending.length, 1);
  assertCancelled(run({ action: 'undo' }), false);
});
test('分开保留跨读取生效，拒绝过期候选和错误配对', (context) => {
  const bank = [debit, credit];
  const run = fixture(context, bank);
  assert.throws(() => run({ action: 'dismissOffset', id: 'in', other: 'missing' }));
  const initial = run();
  run({ action: 'dismissOffset', ...pairIds });
  assert.deepEqual(run().entries, initial.entries);
  assert.deepEqual(run().hints, []);
  assert.throws(() => run({ action: 'offset', ...pairIds }));
  assert.deepEqual(run({ action: 'undo' }).hints, initial.hints);
  bank[1] = { ...credit, amount: 501 };
  assert.throws(() => run({ action: 'offset', ...pairIds }));
});
test('同商户唯一全额退款仅在视图自动销账，解除或拒绝后不再自动抵消', (context) => {
  const bank = [{ ...debit, merchant: ' Ａ BC 店 ' }, { ...credit, kind: 'refund', title: 'abc店' }];
  const run = fixture(context, bank);
  assertCancelled(run(), true);
  assert.deepEqual(run({ action: 'unpair', id: credit.id }).entries, bank.slice().reverse());
  assert.equal(run().hints[0].type, 'refund');
  assertCancelled(run({ action: 'undo' }), true);
  const restored = run({ action: 'dismissOffset', id: debit.id, other: credit.id });
  assert.equal(M.summarize(restored.ledger).totals.refund, 500);
  assert.equal(M.summarize(restored.ledger).spent, 500);
  assert.deepEqual(restored.entries, bank.slice().reverse());
});
test('45 天只提示真实同商户，通用摘要、不同商户和相差 1 分不销账', (context) => {
  const later = { ...credit, date: '2026-04-15', kind: 'refund' };
  const shop = { ...debit, merchant: '甲店' };
  const data = fixture(context, [shop, { ...later, merchant: '甲店' }])();
  assert.deepEqual(data.hints.map((hint) => hint.type), ['offset']);
  assert.equal(data.hints[0].dayDiff, 45);
  assert.equal(data.hints[0].sameMerchant, true);
  for (const bank of [[shop, { ...later, merchant: '乙店' }], [debit, later],
    [debit, { ...later, label: debit.label }], [debit, { ...credit, amount: 501 }]]) {
    const result = fixture(context, bank)();
    assert.deepEqual(offsets(result), []);
    assert(!result.entries.some((entry) => entry.offset));
  }
});
test('同日时间或接收时间容差精确到两分钟，拒绝倒序和无效日期', (context) => {
  const out = { ...debit, time: '12:00:00', received: 200000 };
  const inc = { ...credit, date: out.date };
  for (const [change, count] of [[{ time: '11:58:00' }, 1], [{ time: '11:57:59' }, 0],
    [{ time: '', received: 80000 }, 1], [{ time: '', received: 79999 }, 0],
    [{ date: '2026-02-28' }, 0], [{ date: '2026-02-30' }, 0], [{ date: '2026-3-01' }, 0]]) {
    assert.equal(offsets(fixture(context, [out, { ...inc, ...change }])()).length, count);
  }
});
test('先到的转回优先按订单、商户、渠道和距离匹配，每笔只用一次，多候选退款不自动销账', (context) => {
  const out = { ...debit, merchant: '甲', channel: '微信支付' };
  const inc = { ...credit, merchant: '甲', originalRef: 'receipt', kind: 'refund' };
  const bank = [
    { ...out, id: 'order', merchant: '乙', ref: 'receipt' },
    { ...out, id: 'shop' },
    { ...debit, id: 'far', date: '2026-03-04' },
    { ...debit, id: 'near', date: '2026-03-10' },
    { ...out, id: 'other', merchant: '丙', date: '2026-03-11' },
    ...[1, 2, 3, 4, 5, 6].map((hour) => ({ ...inc, time: `0${hour}:00`, id: 'in' + hour, kind: hour === 1 ? 'refund' : 'transferIn' })),
  ];
  for (const rows of [bank, bank.slice().reverse()]) {
    const data = fixture(context, rows)();
    assert.deepEqual(data.hints.map((hint) => [hint.id, hint.type, hint.other]),
      ['order', 'shop', 'near', 'far', 'other'].map((id, index) => ['in' + (index + 1), 'offset', id]));
  }
});
test('CSV 原交易号通过已合并明细匹配银行支出；人工已确认分类只提示不自动销账', (context) => {
  const run = fixture(context, [base]);
  const refund = { ...imported, type: 'refund', unlinked: true, date: '2026-03-17',
    label: '退款', ref: 'csv-refund', originalRef: imported.ref };
  const data = run({ action: 'add', rows: [imported, refund] });
  assert.equal(data.links.length, 1);
  assert(data.entries.every((entry) => entry.autoOffset));
  const manual = fixture(context, [{ ...debit, confirmed: true, override: 'food', merchant: '甲' },
    { ...credit, kind: 'refund', merchant: '甲' }])();
  assert.deepEqual(manual.hints.map((hint) => hint.type), ['offset']);
});
test('跳过已确认收入、已关联退款、拆分、忽略、划转和无效金额', (context) => {
  for (const override of ['income', 'salary']) {
    const run = fixture(context, [debit, credit]);
    assert.deepEqual(offsets(run({ action: 'edit', id: credit.id, category: override })), []);
  }
  for (const change of [{ parts: [{ category: 'food', amount: 500 }] }, { original: 'other' },
    { override: 'ignored' }, { override: 'transfer' }, { to: 'cash' }, { receipt: true },
    { merged: 'other' }, { hidden: true }, { pair: 'other' }, { kind: 'pending' }])
    assert.deepEqual(offsets(fixture(context, [{ ...debit, ...change }, credit])()), []);
  for (const invalid of [0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    assert.deepEqual(offsets(fixture(context, [{ ...debit, amount: invalid }, { ...credit, amount: invalid }])()), []);
  const partial = { ...credit, kind: 'refund', id: 'partial', amount: 100, original: debit.id };
  assert.deepEqual(offsets(fixture(context, [debit, partial, credit])()), []);
});
test('原订单的部分退款不能与同商户另一笔同额支出销账', (context) => {
  const original = { ...debit, merchant: '甲店', origin: 'ali', ref: 'order', amount: 1200 };
  const third = { ...original, id: 'third', ref: 'another', amount: 500 };
  const refund = { ...credit, kind: 'refund', merchant: '甲店', origin: 'ali', originalRef: 'order' };
  const data = fixture(context, [original, third, refund])();
  assert.deepEqual(data.hints.map((hint) => [hint.type, hint.options]), [['refund', [original.id]]]);
  assert(!data.entries.some((entry) => entry.offset));
});
test('手工支出和导入收款可销账，不改变账户实际余额或留下孤立配对', (context) => {
  const run = fixture(context);
  const data = run({ action: 'add', rows: [
    { type: 'expense', date: debit.date, amount: 500, label: '垫付', account: 'cash', category: 'unknown' },
    { type: 'income', date: credit.date, amount: 500, label: '收款', account: 'ali', category: 'income', origin: 'ali' },
  ] });
  const [hint] = offsets(data);
  const cancelled = run({ action: 'offset', id: hint.id, other: hint.other });
  assert.deepEqual(cancelled.accounts, data.accounts);
  assert.equal(M.summarize(cancelled.ledger).income, 0);
  assert.equal(M.summarize(cancelled.ledger).spent, 0);
  assert.throws(() => run({ action: 'remove', id: hint.id }), /解除配对/);
  assert.deepEqual(run({ action: 'unpair', id: hint.other }).entries, data.entries);
});
test('同商户近额退回（2.00 退 1.96）：支持冲减净支 0.04、解除不再重弹，也支持直接全额销账', (context) => {
  const out = { ...debit, merchant: '优衣库', label: '优衣库', amount: 200 };
  const inc = { ...credit, date: '2026-03-05', merchant: '优衣库', label: '优衣库', amount: 196 };
  const run = fixture(context, [out, inc]);
  const initial = run();
  assert.equal(initial.hints.length, 1);
  assert.equal(initial.hints[0].type, 'offset');
  assert.equal(initial.hints[0].partial, true);
  assert.equal(initial.hints[0].diff, 4);
  const refunded = run({ action: 'offset', mode: 'refund', id: inc.id, other: out.id });
  const r1 = C.report({ ...refunded, today: inc.date });
  assert.equal(r1.stats.spent, 200);
  assert.equal(r1.stats.totals.refund, 196);
  assert.equal(r1.stats.netSpent, 4);
  assert.equal(r1.stats.income, 0);
  assert.deepEqual(offsets(refunded), []);
  const detached = run({ action: 'detach', id: inc.id });
  assert.deepEqual(offsets(detached), []);
  assert.equal(C.report({ ...detached, today: inc.date }).stats.income, 196);
  const full = fixture(context, [out, inc]);
  const zeroed = full({ action: 'offset', id: inc.id, other: out.id });
  const r2 = C.report({ ...zeroed, today: inc.date });
  assert.deepEqual([r2.stats.spent, r2.stats.netSpent, r2.stats.income], [0, 0, 0]);
});
test('平台支付与商家直退（淘宝支付/支付宝支付 -> 旗舰店）：同额跨月与 30 天内近额均提示，超额或过小差额不误弹', (context) => {
  const tbOut = { ...debit, merchant: '支付宝-淘宝', label: '淘宝支付', amount: 2980 };
  const shopExact45 = { ...credit, date: '2026-04-15', merchant: '某某官方旗舰店', label: '某某官方旗舰店', amount: 2980 };
  const h45 = offsets(fixture(context, [tbOut, shopExact45])());
  assert.equal(h45.length, 1);
  assert.equal(h45[0].dayDiff, 45);
  assert.equal(h45[0].partial, undefined);
  const tb2 = { ...debit, merchant: '淘宝支付', label: '淘宝支付', amount: 200 };
  const shop196 = { ...credit, date: '2026-03-08', merchant: '某某淘宝店', label: '某某淘宝店', amount: 196 };
  const hNear = offsets(fixture(context, [tb2, shop196])());
  assert.equal(hNear.length, 1);
  assert.equal(hNear[0].partial, true);
  assert.equal(hNear[0].diff, 4);
  for (const bad of [
    [tb2, { ...shop196, amount: 150 }],
    [tb2, { ...shop196, amount: 204 }],
    [{ ...debit, merchant: '甲店', amount: 200 }, { ...shop196, merchant: '乙店', amount: 196 }],
  ]) {
    assert.deepEqual(offsets(fixture(context, bad)()), []);
  }
});
test('银行先到或后到均只计一次，分离可恢复，原始通知不变', (t) => {
  const bank = [],
    run = fixture(t, bank);
  run({ action: 'add', rows: [imported] });
  bank.push(base);
  const d = run();
  assert.equal(d.entries.length, 1);
  assert.equal(d.links[0].auto, true);
  assert.equal(d.entries[0].product, '公交');
  assert.equal(base.product, undefined);
  assert.equal(d.accounts.find((x) => x.id === 'ali').balance, 0);
  assert.equal(M.summarize(d.ledger).netSpent, 190);
  const v = run({ action: 'unlink', id: 'b', other: d.links[0].other });
  assert.equal(v.entries.length, 2);
  assert.equal(v.duplicates.length, 0);
  assert.equal(run({ action: 'undo' }).entries.length, 1);
});
test('相同金额多个候选不自动合并，手动确认可撤销，跨平台同订单号保留', (t) => {
  const run = fixture(t, [base, { ...base, id: 'c' }]);
  const v = run({ action: 'add', rows: [imported] });
  assert.equal(v.duplicates.length, 2);
  assert.equal(v.links.length, 0);
  const d = run({ action: 'merge', id: 'b', other: v.duplicates[0][1] });
  assert.equal(d.entries.length, 2);
  assert.equal(run({ action: 'undo' }).entries.length, 3);
  assert.equal(
    run({ action: 'add', rows: [{ ...imported, origin: 'wechat', channel: '微信支付' }] }).entries.length,
    4,
  );
});
test('多卡余额断点提示，不自动制造补账，双向划转需要确认', (t) => {
  const incoming = { ...base, id: 'in', tail: '9999', kind: 'transferIn' };
  const run = fixture(t, [
    { ...base, id: 'first', received: 1, balance: 1000 },
    { ...base, kind: 'transferOut' },
    incoming,
  ]);
  const d = run();
  assert.equal(d.issues[0].gap, -10);
  assert.equal(d.entries.length, 3);
  assert.equal(d.hints[0].type, 'transfer');
  assert.equal(M.summarize(d.ledger).income, 190);
  const r = run({ action: 'pair', id: 'in', other: 'b' });
  assert.equal(M.summarize(r.ledger).income, 0);
  assert.equal(M.summarize(run({ action: 'unpair', id: 'in' }).ledger).income, 190);
});
test('按原交易号关联多次部分退款，阻止超额、错序和删除原交易', (t) => {
  const run = fixture(t);
  const rows = C.parseCSV(
    '交易时间,交易对方,商品,收/支,金额(元),交易单号,当前状态,支付方式,原交易单号\n2026-03-15 11:12:00,甲,面,支出,18,123,部分退款,零钱,\n2026-03-17,甲,退款,收入,8,456,退款成功,零钱,123\n2026-03-18,甲,退款,收入,9,789,退款成功,零钱,123',
    'cash',
  ).rows;
  assert.equal(rows[0].account, 'wechat');
  assert.equal(rows[0].attention, true);
  const d = run({ action: 'add', rows });
  assert.equal(M.summarize(d.ledger).netSpent, 100);
  assert.equal(d.hints.length, 2);
  const id = d.hints[0].options[0];
  for (const x of d.hints) run({ action: 'associate', id: x.id, other: id });
  assert.equal(run().hints.length, 0);
  assert.throws(
    () =>
      run({
        action: 'add',
        rows: [{ ...imported, type: 'refund', original: id, ref: 'csv-8', amount: 101 }],
      }),
    /超过/,
  );
  assert.throws(() => run({ action: 'remove', id }));
});
test('导入银行借贷双列和微信支付方式，标明无法识别的行', () => {
  const a = C.parseCSV(
    '交易日期,摘要,借方发生额,贷方发生额\n2026/02/28,转餐费,19.10,0\n20260301,薪资,,500\n2026-02-30,错误,15,0',
    'cash',
  );
  assert.equal(a.origin, 'bank');
  assert.equal(a.skipped, 1);
  assert.equal(a.rows[1].type, 'income');
  assert.equal(a.rows[0].amount, 1910);
  const r = C.parseCSV(
    '交易时间,收/支,支付方式,金额(元),交易单号\n2026-01-01 18:22:01,支出,农业银行储蓄卡(5678),1.90,order',
    'cash',
  );
  assert.equal(r.rows[0].card, '5678');
  assert.equal(r.rows[0].channel, '微信支付');
});
test('同一商户仅同金额提供建议，人工批改原子生效且撤销', (t) => {
  const run = fixture(t);
  const rows = ['01', '02', '03', '04'].map((n, i) => ({
    ...imported,
    date: '2026-03-' + n,
    amount: i === 3 ? 270 : 190,
    ref: 'order' + i,
  }));
  const { entries } = run({ action: 'add', rows });
  const changes = entries.slice(-2).map((x) => ({ id: x.id, category: 'transport:bus', workCost: true }));
  assert.throws(() => run({ action: 'batch', changes: changes.concat({ id: 'bad' }) }));
  assert.equal(run().hints.filter((h) => h.reason.includes('一致')).length, 0);
  const d = run({ action: 'batch', via: 'chat', changes });
  const hint = d.hints.filter((h) => h.reason.includes('一致'));
  assert.equal(hint.length, 1);
  assert.equal(hint[0].id, entries[1].id);
  assert.equal(d.log[0].origin, 'chat');
  assert.equal(run({ action: 'undo' }).entries.filter((x) => x.workCost).length, 0);
});
test('跨年多轮提问保持分类，预测短月及单次工资', () => {
  const data = {
    today: '2026-01-30',
    bills: [{ name: '房租', amount: 1000, day: 31 }],
    payday: 5,
    profile: { due: 5000 },
    ledger: [{ ...base, date: '2025-12-02', override: 'food:lunch' }],
  };
  const q = I.question(data, '这个月吃饭花了多少');
  assert.equal(I.question(data, '那上个月呢', q).amount, 190);
  const f = I.forecast(data, 1200);
  assert.equal(f.end, 4200);
  assert.equal(f.days.length, 30);
});
test('补扣、时薪及工作成本退款可追溯到工资条，撤销补扣重新计算', (t) => {
  const payroll = createPayroll(dir(t)),
    inp = {
      settings: { payMode: 'daily', fullDayWage: 200, halfDayWage: 100 },
      entries: [],
      records: { [date]: { am: true, pm: true } },
    };
  let revision = 0;
  const run = (b) => payroll.run('2026-03', { ...b, revision: revision++ }, inp);
  run({ action: 'adjust', date, name: '辅导', kind: 'hourly', hours: 150, rate: 4000 });
  const p = run({ action: 'adjust', date, name: '保险', kind: 'insurance', rate: 1000 });
  assert.equal(p.expected, 25000);
  const entries = [
    { ...base, workCost: true },
    { ...base, id: 'r', kind: 'refund', amount: 90, original: 'b' },
  ];
  const w = I.work({ entries, ledger: entries, payroll: p, profile: { minutes: 30 } });
  assert.equal(w.total, 100);
  assert.equal(w.net, 24900);
  assert.equal(w.hours, 11);
  assert.equal(run({ action: 'remove', list: 'adjustments', id: p.adjustments[1].id }).expected, 26000);
});

function payment(n, amount=190, time='08:02', merchant='城市通行服务公司') {
  return {...base,id:'m'+n,date:'2026-03-'+String(n).padStart(2,'0'),amount,merchant,time,label:'快捷支付',received:n};
}
const mark=(run,n,category)=>run({action:'edit',id:'m'+n,category});
test('固定票价按两天记忆，不用自动结果训练，不跨账号，不修改原始银行流水',t=>{
  const bank=[payment(1),payment(2),payment(3),payment(4,270),payment(5,210),payment(6)];
  const run=fixture(t,bank),other=fixture(t,bank);
  mark(run,1,'transport:bus');
  assert(!run().entries.some(x=>x.learned));
  mark(run,2,'transport:bus');
  const result=run();
  assert.deepEqual(result.entries.filter(x=>x.learned).map(x=>x.id),['m6','m3']);
  assert.equal(result.entries[0].learned.count,2);
  assert.equal(M.classify(result.entries[0]).code,'transport:bus');
  assert.equal(M.summarize(result.ledger).spent,1240);
  assert(!other().entries.some(x=>x.learned));
  assert(!bank.some(x=>x.override || x.learned));
  assert(!run({action:'autoClassify',enabled:false}).entries.some(x=>x.learned));
  assert.equal(run({action:'undo'}).entries[0].learned.count,2);
  mark(run,3,'transport:metro');
  assert.equal(M.classify(run().entries[0]).code,'unknown');
  assert(run().entries[0].categoryReview);
  assert.equal(run({action:'undo'}).entries[0].learned.count,2);
  mark(run,6,'unknown');
  assert(!run().entries[0].learned);
});
test('餐饮相近金额要求三天同一时段，冲突、扫码通用摘要、跨渠道和同日重复不参与',t=>{
  const meal=(n,a,h='12:15')=>payment(n,a,h,'街角餐厅');
  const bank=[meal(1,1500),meal(2,1600),meal(3,1700),meal(4,1650),
    meal(5,1650,'19:10'),meal(6,2200),{...meal(7,1650),channel:'微信支付'},
    {...meal(8,1650),label:'其他摘要'},meal(9,1650,''),meal(10,1650)];
  const run=fixture(t,bank);
  mark(run,1,'food:lunch');mark(run,2,'food:lunch');
  assert(!run().entries.some(x=>x.learned));
  mark(run,3,'food:lunch');
  assert.deepEqual(run().entries.filter(x=>x.learned).map(x=>x.id),['m10','m4']);
  mark(run,4,'food:dinner');
  assert(run().entries[0].categoryReview);
  for(const list of [[1,2,3].map(n=>({...meal(n,1500),merchant:'',label:'扫码付款'})),
    [meal(1,1500),{...meal(2,1500),date:'2026-03-01'},meal(3,1500)]]){
    const f=fixture(t,list);
    mark(f,1,'food:lunch');mark(f,2,'food:lunch');
    assert(!f().entries.some(x=>x.learned));
  }
});
