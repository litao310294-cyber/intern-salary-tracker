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
