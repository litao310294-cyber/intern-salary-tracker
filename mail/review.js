'use strict';

// A date-scoped, read-only report. Never read the saved login or mail bodies.
const fs = require('node:fs');
const path = require('node:path');
const Money = require('../public/money');

function dayReport(ledger, date) {
  const items = Money.applyRules(Money.range(ledger.entries, date), ledger.merchantRules);
  const totals = Money.summarize(items);
  const ids = new Set();
  let duplicateKeys = 0;
  const rows = items.map(item => {
    if (item.key && ids.has(item.key)) duplicateKeys++;
    if (item.key) ids.add(item.key);
    const { code, reason, provisional } = Money.classify(item);
    return {
      mailTime: Money.localTime(item.received).slice(0, 16),
      transactionTime: item.time || null, channel: Money.channelOf(item) || null,
      direction: item.kind === 'pending' ? '待核对' : Money.outgoing(item) ? '出账' : '入账',
      yuan: item.amount == null ? null : item.amount / 100,
      category: provisional ? '工资（转入待确认）' : Money.display(code),
      largePurchase: Money.largePurchase(item, ledger.largeLimit),
      reason
    };
  });
  const groups = Object.keys(Money.labels).filter(k => totals.counts[k]).map(k => ({
    category: Money.labels[k], count: totals.counts[k], yuan: k === 'pending' ? null : totals.totals[k] / 100
  }));
  return {
    date, lastCheck: ledger.lastCheck ? Money.localTime(ledger.lastCheck).slice(0, 19) : null,
    remaining: ledger.remaining || 0, duplicateKeys, spentYuan: totals.spent / 100,
    provisionalSalaryCount: totals.provisionalCount, provisionalSalaryYuan: totals.provisionalSalary / 100, groups, rows
  };
}

if (require.main === module) {
  const date = process.argv[2];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) {
    console.error('请指定北京时间的日期，格式为 YYYY-MM-DD。');
    process.exitCode = 1;
  } else {
    try {
      const dir = path.join(__dirname, '..', 'data', 'mail');
      const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => /^[a-f0-9]{64}\.json$/.test(name)) : [];
      if (files.length !== 1) {
        console.log(files.length ? '存在多个账本，未合并不同账户。' : '没有已同步的账本。');
      } else {
        const ledger = JSON.parse(fs.readFileSync(path.join(dir, files[0]), 'utf8'));
        console.log(JSON.stringify(dayReport(ledger, date), null, 2));
      }
    } catch {
      console.error('本地账本读取失败，未修改任何数据。');
      process.exitCode = 1;
    }
  }
}

module.exports = { dayReport };
