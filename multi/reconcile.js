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
function transferSuggestions(entries) {
  const transfers = group(
    entries.filter((row) => !row.manual && row.tail && ['debit', 'transferOut'].includes(row.kind)),
    (row) => row.date + '|' + row.amount,
  );
  const hints = [];
  for (const inc of entries) {
    if (inc.kind !== 'transferIn' && inc.kind !== 'credit') continue;
    if (inc.manual || !inc.tail || inc.pair || inc.confirmed || inc.parts || inc.to || inc.receipt) continue;
    const category = M.classify(inc);
    if (!category.provisional && !(inc.kind === 'credit' && category.category === 'income' && !inc.override)) continue;
    const possible = (transfers.get(inc.date + '|' + inc.amount) || []).filter(
      (out) => out.tail !== inc.tail && !out.pair && !out.confirmed && !out.parts &&
        (out.kind === 'transferOut' || /转账|转出|提现/.test(out.label)) &&
        Math.abs(out.received - inc.received) < 600000,
    );
    if (possible.length === 1)
      hints.push({ id: inc.id, type: 'transfer', other: possible[0].id, reason: '两张卡同额转出和转入，请确认是否本人划转' });
  }
  return hints;
}
const genericMerchant = /^(支出|消费|支付|付款|快捷支付|网上支付|银行支出|工行支出|农行支出|招行支出|建行支出|中行支出|交行支出|邮储支出|支付宝|支付宝支出|支付宝入账|支付宝退款|微信支付|微信收款|微信零钱充值|移动支付|移动支付支出|移动支付入账|转入|转出|转账|退款|收款|入账|导入记录|银行通知|流水)$/;
const platformMerchant = /^(?:(?:支付宝|微信支付|财付通|银联|云闪付|快捷支付|网上支付)[-—·\s]*)?(淘宝|淘宝支付|淘宝网|淘宝平台|淘宝购物|淘宝消费|天猫|天猫超市|支付宝|支付宝支付|支付宝消费|支付宝支出|微信|微信支付|拼多多|拼多多支付|京东|京东支付|网银在线|美团|美团支付|抖音|抖音支付|闲鱼|得物|唯品会|云闪付|银联|财付通)$/;
function normalizeShop(row) {
  return (row.merchant || row.title || row.label || '').trim().normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}
function offsetMerchant(row) {
  const text = normalizeShop(row);
  return genericMerchant.test(text) || platformMerchant.test(text) ? '' : text;
}
function isPlatformPay(row) {
  const text = normalizeShop(row);
  return platformMerchant.test(text);
}
function offsetCandidate(out, inc, allowPartial) {
  const debit = out.row, credit = inc.row;
  const diff = debit.amount - credit.amount;
  if (diff < 0 || (!allowPartial && diff !== 0) || (allowPartial && diff === 0)) return;
  const dayDiff = Math.round((inc.day - out.day) / 86400000);
  if (dayDiff < 0) return;
  const sameMerchant = !!out.shop && out.shop === inc.shop;
  const platformToMerchant = out.platform && !!inc.shop && !inc.platform;
  if (diff === 0) {
    if (dayDiff > 30 && !sameMerchant && !(platformToMerchant && dayDiff <= 180)) return;
  } else {
    const ratio = credit.amount / debit.amount;
    const sameShopNear = sameMerchant && ratio >= 0.8 && dayDiff <= (credit.kind === 'refund' ? 90 : 30);
    const platformNear = platformToMerchant && ratio >= 0.9 && dayDiff <= 30;
    if (!sameShopNear && !platformNear) return;
  }
  let distance = dayDiff * 86400;
  if (credit.time && debit.time) distance += inc.clock - out.clock;
  else if (!dayDiff && Number.isFinite(credit.received) && Number.isFinite(debit.received))
    distance = (credit.received - debit.received) / 1000;
  if (!dayDiff && !(distance >= -120)) return;
  const ref = credit.originalRef;
  const sameRef = Boolean(ref && (
    (ref === debit.ref && (!credit.origin || !debit.origin || credit.origin === debit.origin)) ||
    debit.linkedRefs?.includes((credit.origin || 'legacy') + '|' + ref) || debit.linkedRefs?.includes(ref)
  ));
  const source = Number(!!credit.channel && credit.channel === debit.channel) +
    Number(!!credit.tail && credit.tail === debit.tail);
  return { debit, dayDiff, sameMerchant, platformToMerchant, sameRef, diff, source, distance: Math.abs(distance) };
}
function offsetRank(left, right) {
  return Number(left.diff > 0) - Number(right.diff > 0) || Number(right.sameRef) - Number(left.sameRef) ||
    Number(right.sameMerchant) - Number(left.sameMerchant) || left.diff - right.diff ||
    right.source - left.source || left.distance - right.distance || left.debit.id.localeCompare(right.debit.id);
}
function offsetMatches(entries, references, skipped, transfers) {
  const taken = new Set(transfers.flatMap((hint) => [hint.id, hint.other]));
  const inflows = [], outflows = [], automatic = new Map(), hints = [];
  const orders = new Map();
  for (const row of entries) {
    if (row.kind === 'debit') {
      if (row.ref) orders.set(refKey(row), row);
      for (const key of row.linkedRefs || []) orders.set(key, row);
    }
    if (row.hidden || row.merged || row.pair || row.parts || row.receipt || row.to || row.original ||
        references.has(row.id) || taken.has(row.id) || !Number.isSafeInteger(row.amount) || row.amount <= 0 ||
        !['debit', 'credit', 'transferIn', 'refund'].includes(row.kind) ||
        ['pending', 'transfer', 'ignored'].includes(M.classify(row).category) ||
        (row.confirmed && ['salary', 'income'].includes(row.override))) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    const day = Date.parse(row.date + 'T00:00:00Z');
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== row.date) continue;
    const clock = row.time ? seconds(row.time) : 0;
    const pool = row.kind === 'debit' ? outflows : inflows;
    pool.push({ row, day, clock, shop: offsetMerchant(row), platform: isPlatformPay(row) });
  }
  const byAmount = group(outflows, (out) => out.row.amount);
  const byShop = group(outflows.filter((out) => out.shop), (out) => out.shop);
  const platformOuts = outflows.filter((out) => out.platform);
  inflows.sort((left, right) => left.day - right.day || left.clock - right.clock ||
    left.row.received - right.row.received || left.row.id.localeCompare(right.row.id));
  const unmatched = [];
  for (const incoming of inflows) {
    const inc = incoming.row;
    if (inc.kind === 'refund' && inc.originalRef) {
      const order = orders.get((inc.origin || 'legacy') + '|' + inc.originalRef);
      if (order && order.amount > inc.amount) continue;
    }
    let best, recent = 0;
    for (const out of byAmount.get(inc.amount) || []) {
      if (taken.has(out.row.id) || skipped(inc, out.row)) continue;
      const candidate = offsetCandidate(out, incoming, false);
      if (!candidate) continue;
      if (candidate.dayDiff <= 30) recent++;
      if (!best || offsetRank(candidate, best) < 0) best = candidate;
    }
    if (!best) {
      unmatched.push(incoming);
      continue;
    }
    const { debit, dayDiff, sameMerchant, platformToMerchant, sameRef } = best;
    taken.add(debit.id);
    if (dayDiff <= 30 && recent === 1 && inc.kind === 'refund' && (sameMerchant || sameRef) &&
        !inc.confirmed && !debit.confirmed) {
      automatic.set(inc.id, debit.id);
      automatic.set(debit.id, inc.id);
      continue;
    }
    const reason = sameMerchant
      ? (dayDiff > 30 ? `跨月（相隔 ${dayDiff} 天）同商户同金额支出与转回，确认后直接销账` : '30 天内同商户同金额支出与转回，确认后直接销账')
      : platformToMerchant
        ? (dayDiff > 30 ? `跨月（相隔 ${dayDiff} 天）平台支付与商家同额转回，确认是否同一笔并销账` : '平台支付与商家同额转回，确认是否同一笔并销账')
        : (dayDiff === 0 ? '同日同金额支出与转回，确认是否同一笔并销账' : `相隔 ${dayDiff} 天同金额支出与转回，确认是否同一笔并销账`);
    hints.push({ id: inc.id, other: debit.id, type: 'offset', sameMerchant, dayDiff, reason });
  }
  for (const incoming of unmatched) {
    const inc = incoming.row;
    if (!incoming.shop) continue;
    const pool = [...(byShop.get(incoming.shop) || []), ...platformOuts];
    let best;
    for (const out of pool) {
      if (taken.has(out.row.id) || skipped(inc, out.row)) continue;
      const candidate = offsetCandidate(out, incoming, true);
      if (!candidate) continue;
      if (!best || offsetRank(candidate, best) < 0) best = candidate;
    }
    if (!best) continue;
    const { debit, dayDiff, sameMerchant, diff } = best;
    taken.add(debit.id);
    const diffText = '¥' + (diff / 100).toFixed(2);
    const reason = sameMerchant
      ? `同商户近额退回（相差 ${diffText}），确认冲减退款或直接销账`
      : `平台支付与商家近额退回（相差 ${diffText}），确认是否同一笔`;
    hints.push({ id: inc.id, other: debit.id, type: 'offset', partial: true, diff, sameMerchant, dayDiff, reason });
  }
  return { automatic, hints };
}
function suggestions(entries, offsetIds) {
  const signature = (x) => JSON.stringify([habitKey(x) || (x.merchant || x.label), M.channelOf(x), x.amount, x.label, x.product]);
  const examples = group(
    entries.filter((x) => purchase(x) && x.confirmed && x.override !== 'unknown' && !x.parts),
    signature,
  );
  const spent = entries.filter(purchase);
  const shops = group(spent, (x) => x.merchant || x.label);
  const byRef = new Map();
  for (const x of spent) for (const k of [refKey(x), ...(x.linkedRefs || [])]) if (k) byRef.set(k, x);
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
    if (c.category === 'refund' && !x.original && !offsetIds.has(x.id)) {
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
      into.linkedRefs = [...(into.linkedRefs || []), refKey(y)];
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
  const visible = raw.filter((x) => !hidden.has(x.id));
  const transfers = transferSuggestions(visible);
  const { automatic, hints } = offsetMatches(visible, references, skipped, transfers);
  const entries = visible.map((row) => automatic.has(row.id)
    ? { ...row, override: 'ignored', pair: automatic.get(row.id), offset: true, autoOffset: true, confirmed: true }
    : row);
  if (s.autoClassify !== false) applyHabits(entries, duplicates);
  return {
    entries,
    duplicates,
    links,
    issues: audit(entries.filter((x) => !x.manual)),
    hints: [...transfers, ...hints, ...suggestions(entries, new Set(hints.map((hint) => hint.id)))],
  };
}
module.exports = { reconcile, matches, refKey, amountSum, purchase };
