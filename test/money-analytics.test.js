'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const Money = require('../public/money');
const { createTrial } = require('../multiuser');

test('budgetReport computes total and per-category levels (ok/warn/over)', () => {
  const entries = [
    { key: '1', date: '2026-12-01', received: 1, kind: 'debit', merchant: '美团外卖', amount: 85000 },
    { key: '2', date: '2026-12-02', received: 2, kind: 'debit', merchant: 'API 中转站', amount: 12000 },
    { key: '3', date: '2026-12-03', received: 3, kind: 'debit', merchant: '地铁', amount: 3000 }
  ];
  const stats = Money.summarize(entries);
  const report = Money.budgetReport(stats, {
    monthlyBudget: 1000,
    categoryBudgets: { food: 1000, ai: 100, transport: 200 }
  });
  assert.equal(report.total.limit, 100000);
  assert.equal(report.total.spent, 100000);
  assert.equal(report.total.remaining, 0);
  assert.equal(report.total.level, 'warn'); // 100% is warn, >100% is over
  assert.equal(report.categories[0].key, 'ai');
  assert.equal(report.categories[0].level, 'over');
  assert.equal(report.categories[0].remaining, -2000);
  assert.equal(report.categories[1].key, 'food');
  assert.equal(report.categories[1].level, 'warn');
  assert.equal(report.categories[2].key, 'transport');
  assert.equal(report.categories[2].level, 'ok');
  assert.equal(report.overCount, 1);
  assert.equal(report.warnCount, 2);
});

test('monthlyTrend computes 6-month income, spend, net, and savingsRate', () => {
  const entries = [
    { key: 'a', date: '2026-11-05', received: 1, kind: 'credit', label: '工资', amount: 500000 },
    { key: 'b', date: '2026-11-12', received: 2, kind: 'debit', merchant: '餐厅', amount: 150000 },
    { key: 'c', date: '2026-12-05', received: 3, kind: 'credit', label: '工资', amount: 600000 },
    { key: 'd', date: '2026-12-10', received: 4, kind: 'debit', merchant: '超市', amount: 240000 }
  ];
  const trend = Money.monthlyTrend(entries, 6, '2026-12');
  assert.equal(trend.months.length, 6);
  assert.equal(trend.months[0].month, '2026-07');
  assert.equal(trend.months[4].month, '2026-11');
  assert.equal(trend.months[4].net, 350000);
  assert.equal(trend.months[4].savingsRate, 70);
  assert.equal(trend.months[5].month, '2026-12');
  assert.equal(trend.months[5].net, 360000);
  assert.equal(trend.months[5].savingsRate, 60);
  assert.equal(trend.totalNet, 710000);
  assert.equal(trend.maxFlow, 600000);
});

test('cardOverview picks latest balance per card tail and sums total', () => {
  const entries = [
    { key: '1', tail: '1234', balance: 100000, received: 10 },
    { key: '2', tail: '1234', balance: 150000, received: 20 },
    { key: '3', tail: '5678', balance: 50000, received: 15 },
    { key: '4', tail: '5678', balance: null, received: 30 }
  ];
  const overview = Money.cardOverview(entries);
  assert.equal(overview.hasBalance, true);
  assert.equal(overview.cards.length, 2);
  assert.equal(overview.cards[0].balance, 150000);
  assert.equal(overview.cards[1].balance, 50000);
  assert.equal(overview.totalBalance, 200000);
});

test('goalSummary supports net, balance, and earned modes', () => {
  const entries = [
    { key: '1', date: '2026-12-05', received: 1, kind: 'credit', label: '工资', amount: 400000 },
    { key: '2', date: '2026-12-08', received: 2, kind: 'debit', merchant: '餐厅', amount: 100000 }
  ];
  const netGoal = Money.goalSummary({
    mode: 'net', target: 6000, title: '攒钱小目标', entries,
    cycleStart: '2026-12-01', cycleEnd: '2026-12-31', latestBalance: 800000, earnedGross: 2000
  });
  assert.equal(netGoal.saved, 3000);
  assert.equal(netGoal.pct, 50);
  assert.equal(netGoal.modeLabel, '银行净攒');

  const balGoal = Money.goalSummary({
    mode: 'balance', target: 10000, title: '存款', entries, latestBalance: 800000
  });
  assert.equal(balGoal.saved, 8000);
  assert.equal(balGoal.pct, 80);

  const earnGoal = Money.goalSummary({
    mode: 'earned', target: 4000, title: '应发', earnedGross: 2000
  });
  assert.equal(earnGoal.saved, 2000);
  assert.equal(earnGoal.pct, 50);
});

test('proactiveAlerts respects toggle and prioritizes over-budget, large spend, payday, offwork', () => {
  const nowMs = Date.parse('2026-12-26T17:45:00+08:00');
  const entries = [
    { key: '1', date: '2026-12-26', received: nowMs, kind: 'debit', merchant: 'API 中转站', amount: 30000 },
    { key: '2', date: '2026-12-20', received: nowMs - 86400000, kind: 'debit', merchant: '餐厅', amount: 85000 }
  ];
  const off = Money.proactiveAlerts({ entries, settings: { proactivePetEnabled: false }, nowMs });
  assert.deepEqual(off, []);

  const alerts = Money.proactiveAlerts({
    entries,
    settings: { monthlyBudget: 1000, categoryBudgets: { ai: 200 }, payday: 26, proactivePetEnabled: true },
    largeLimit: 20000,
    nowMs,
    workInfo: { hasPunch: true, minsLeft: 15 }
  });
  assert.equal(alerts[0].kind, 'budget-over');
  assert.ok(alerts.some(a => a.kind === 'cat-over'));
  assert.ok(alerts.some(a => a.kind === 'large'));
  assert.ok(alerts.some(a => a.kind === 'payday'));
  assert.ok(alerts.some(a => a.kind === 'offwork'));
});

test('server persists and sanitizes budget, goalMode, and proactivePetEnabled per user', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-budget-'));
  const dir = path.join(base, 'trial');
  const keyFile = path.join(base, 'key');
  const server = createTrial({ dir, keyFile });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(done => server.close(done));
    fs.rmSync(base, { recursive: true, force: true });
  });

  const invite = fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim();
  const regRes = await fetch(origin + '/api/account/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ username: 'budgetUser', password: 'sample-test-123', invite, remember: true })
  });
  const reg = await regRes.json();
  const cookie = regRes.headers.get('set-cookie').split(';')[0];
  const headers = { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, 'X-Workspace': reg.user.csrf };

  const saveRes = await fetch(origin + '/api/settings', {
    method: 'POST', headers,
    body: JSON.stringify({
      monthlyBudget: 2500,
      categoryBudgets: { food: 1200, ai: 300, invalidCat: 999, unknown: 500, transport: -5 },
      goalMode: 'earned',
      proactivePetEnabled: false
    })
  });
  assert.equal(saveRes.status, 200);
  const { settings } = await saveRes.json();
  assert.equal(settings.monthlyBudget, 2500);
  assert.deepEqual(settings.categoryBudgets, { food: 1200, ai: 300 });
  assert.equal(settings.goalMode, 'earned');
  assert.equal(settings.proactivePetEnabled, false);
});
