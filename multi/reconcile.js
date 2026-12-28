'use strict';
const M = require('../public/money');
const { applyHabits, signature: habitKey } = require('./habits');
const key = (x) => [x.date, x.amount, M.outgoing(x)].join('|');
const purchase = (x) => x.kind === 'debit' && M.isPurchaseCode(M.classify(x).code);
const refKey = (x) => (x.ref ? (x.origin || 'legacy') + '|' + x.ref : '');
const amountSum = (rows) => rows.reduce((a, x) => a + x.amount, 0);
function group(rows, fn) {
  const result = new Map();
  for (const x of rows) {
    const k = fn(x);
    if (!result.has(k)) result.set(k, []);
    result.get(k).push(x);
  }
  return result;
}
function matches(a, b) {
  if (
    key(a) !== key(b) ||
    a.to ||
    b.to ||
    a.receipt ||
    b.receipt ||
    a.kind === 'pending' ||
    b.kind === 'pending'
  )
    return false;
  if (a.time && b.time && Math.abs(seconds(a.time) - seconds(b.time)) > 120) return false;
  if (a.channel && b.channel && a.channel !== b.channel) return false;
  if (a.tail && b.card && a.tail !== b.card) return false;
  if (a.manual && b.manual && a.origin && a.origin === b.origin && a.ref && b.ref && a.ref !== b.ref)
    return false;
  return true;
}
function seconds(t) {
  const [h, m, s = 0] = t.split(':').map(Number);
  return h * 3600 + m * 60 + s;
}
function strong(a, b) {
  return (
    !a.manual &&
    b.manual &&
    b.origin &&
    b.card &&
    a.tail === b.card &&
    (a.exactTime || a.time)?.length === 8 &&
    (a.exactTime || a.time) === b.time &&
    a.kind === b.kind &&
    !!a.channel &&
    a.channel === b.channel &&
    matches(a, b)
  );
}
function audit(bank) {
  const issues = [];
  for (const [tail, rows] of group(
    bank.filter((x) => x.tail),
    (x) => x.tail,
  )) {
    rows.sort((a, b) => a.received - b.received);
    let last;
    for (const x of rows) {
      if (!Number.isSafeInteger(x.amount) || x.amount <= 0 || x.kind === 'pending' || !x.date) {
        issues.push({ id: x.id, text: '金额、日期或方向缺失，请查原通知' });
        last = null;
        continue;
      }
      if (!Number.isSafeInteger(x.balance)) {
        last = null;
        continue;
      }
      if (last) {
        const gap = x.balance - last.balance - (M.outgoing(x) ? -x.amount : x.amount);
        if (gap)
          issues.push({
            id: x.id,
            before: last.id,
            gap,
            text: '尾号 ' + tail + ' 余额不连续，可能漏记或通知乱序',
          });
      }
      last = x;
    }
  }
  return issues;
}
function suggestions(entries) {
  const signature = (x) => JSON.stringify([habitKey(x) || (x.merchant || x.label), M.channelOf(x), x.amount, x.label, x.product]);
  const examples = group(
    entries.filter((x) => purchase(x) && x.confirmed && x.override !== 'unknown' && !x.parts),
    signature,
  );
  const spent = entries.filter(purchase);
  const shops = group(spent, (x) => x.merchant || x.label);
  const byRef = new Map();
  for (const x of spent) for (const k of [refKey(x), ...(x.linkedRefs || [])]) if (k) byRef.set(k, x);
  const transfers = group(
    entries.filter((x) => !x.manual && x.tail && ['debit', 'transferOut'].includes(x.kind)),
    (x) => x.date + '|' + x.amount,
  );
  const used = new Map();
  for (const x of entries) if (x.original) used.set(x.original, (used.get(x.original) || 0) + x.amount);
  const result = [];
  for (const x of entries) {
    if (x.parts || x.to || x.receipt || x.kind === 'pending') continue;
    const c = M.classify(x);
    if (purchase(x) && !x.confirmed && !x.learned && !x.categoryReview && !x.skipLearning && !x.merchantCategory && !x.merchantAmountCategory) {
      const prior = (examples.get(signature(x)) || []).filter(y => y.date < x.date);
      const codes = new Set(prior.map((y) => y.override));
      if (
        new Set(prior.map(y => y.date)).size >= 2 &&
        codes.size === 1 &&
        prior[0].override !== c.code &&
        M.merchantKey({ ...x, merchant: x.merchant || x.label }) && !/^(支出|导入记录)$/.test(x.merchant || x.label)
      ) {
        result.push({
          id: x.id,
          type: 'learn',
          code: prior[0].override,
          reason: prior.length + ' 笔同商户、同渠道、同金额的已确认分类一致',
        });
      } else if (c.code === 'unknown') {
        const hint = M.suggest({ ...x, label: [x.product, x.label, x.merchant].filter(Boolean).join(' ') });
        if (M.isPurchaseCode(hint.code || hint.category) && hint.category !== 'unknown')
          result.push({
            id: x.id,
            type: 'learn',
            code: hint.code || hint.category,
            reason: '商品或摘要关键词',
          });
      }
    }
    if (c.category === 'refund' && !x.original) {
      const candidates = (
        x.originalRef
          ? [byRef.get(x.origin + '|' + x.originalRef)].filter(Boolean)
          : shops.get(x.merchant || x.label) || []
      ).filter(
        (y) =>
          y.date <= x.date &&
          y.amount - (used.get(y.id) || 0) >= x.amount &&
          (!x.account || !y.account || x.account === y.account),
      );
      result.push({
        id: x.id,
        type: 'refund',
        options: candidates.slice(0, 20).map((y) => y.id),
        reason: x.originalRef ? '原订单号匹配，请核对' : '退款待关联，可手选原消费',
      });
    }
    if (
      !x.manual &&
      x.tail &&
      !x.pair &&
      !x.confirmed &&
      (c.provisional || (x.kind === 'credit' && c.category === 'income' && !x.override))
    ) {
      const possible = (transfers.get(x.date + '|' + x.amount) || []).filter(
        (y) =>
          y.tail !== x.tail &&
          !y.pair &&
          !y.confirmed &&
          !y.parts &&
          (y.kind === 'transferOut' || /转账|转出|提现/.test(y.label)) &&
          Math.abs(y.received - x.received) < 600000,
      );
      if (possible.length === 1)
        result.push({
          id: x.id,
          type: 'transfer',
          other: possible[0].id,
          reason: '两张卡同额转出和转入，请确认是否本人划转',
        });
    }
  }
  return result;
}
function reconcile(s, raw) {
  const references = new Set(raw.map((x) => x.original).filter(Boolean));
  const byId = new Map(raw.map((x) => [x.id, x]));
  const dismissed = new Set(s.dismissed);
  const hidden = new Set(),
    links = [],
    duplicates = [];
  const skipped = (x, y) => dismissed.has(x.id + '|' + y.id) || dismissed.has(y.id + '|' + x.id);
  function combine(x, y, auto) {
    hidden.add(y.id);
    links.push({ id: x.id, other: y.id, auto, label: y.label, origin: y.origin });
    const into = byId.get(x.id);
    for (const k of [
      'product',
      'channel',
      'merchant',
      'time',
      'note',
      'group',
      'original',
      'originalRef',
      'workCost',
    ])
      if ((into[k] === undefined || into[k] === '') && y[k]) into[k] = y[k];
    if (!into.override && y.confirmed && !into.parts) {
      into.override = y.override;
      into.confirmed = true;
    }
    into.supplement = y.product || y.label;
    if (y.ref) {
      into.linkedRefs ??= [];
      into.linkedRefs.push(refKey(y));
    }
  }
  for (const y of raw) {
    const x = byId.get(y.merged);
    if (x && !x.merged && matches(x, y)) combine(x, y, false);
  }
  for (const groupRows of group(
    raw.filter((x) => !hidden.has(x.id) && !x.receipt && !x.to),
    key,
  ).values()) {
    if (groupRows.length < 2) continue;
    const bases = groupRows.filter((x) => !x.manual);
    const extra = groupRows.filter((x) => x.manual);
    const skipOrigin = !bases.length && extra.every((x) => x.origin && x.ref && x.origin === extra[0].origin);
    if (skipOrigin) continue;
    for (const y of extra) {
      const pool = bases.length ? bases : extra;
      const valid = [];
      for (const x of pool) {
        if (x === y) break;
        if (!hidden.has(x.id) && matches(x, y) && !skipped(x, y)) valid.push(x);
        if (valid.length === 5) break;
      }
      if (!valid.length) continue;
      const x = valid[0];
      if (
        valid.length === 1 &&
        extra.length === 1 &&
        bases.length === 1 &&
        strong(x, y) &&
        !y.parts &&
        !y.original &&
        !references.has(y.id) &&
        !y.confirmed
      ) {
        combine(x, y, true);
      } else for (const a of valid.slice(0, 5)) duplicates.push([a.id, y.id]);
    }
  }
  const entries = raw.filter((x) => !hidden.has(x.id));
  if (s.autoClassify !== false) applyHabits(entries, duplicates);
  return {
    entries,
    duplicates,
    links,
    issues: audit(entries.filter((x) => !x.manual)),
    hints: suggestions(entries),
  };
}
module.exports = { reconcile, matches, refKey, amountSum, purchase };
