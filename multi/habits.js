'use strict';
const M = require('../public/money');

const normalize = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
function signature(x) {
  const label = normalize(x.label);
  const shop = M.merchantKey(x);
  // A payment channel or generic QR description is not a merchant identity.
  const named = shop || (!x.merchant && /(?:店|餐厅|超市|面馆|有限公司|便利商店|食堂|商场|咖啡馆|工坊|工作室|商行|服务中心)$/.test(label)
    ? M.merchantKey({ ...x, merchant: label }) : '');
  if (!named || /^(?:支出|收入|导入记录|其他|其他消费|银行卡消费|消费扣款|未知商户|扫码|普通消费|付款码|二维码支付|空)$/.test(named)) return '';
  const via = normalize(M.channelOf(x)) || (x.manual ? x.origin || x.account : 'bank');
  return JSON.stringify([named, via, label, normalize(x.product)]);
}
function period(x) {
  const clock = x.exactTime || x.time;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(clock || '')) return '';
  const h = Number(clock.slice(0, 2));
  return h < 5 ? '凌晨' : h < 11 ? '上午' : h < 15 ? '午间' : h < 17 ? '下午' : h < 22 ? '晚间' : '深夜';
}
const meal = (code) => /^food:(breakfast|lunch|dinner)$/.test(code);
const distinct = (rows, field) => new Set(rows.map(r => r[field]));
function decide(x, history) {
  const slot = period(x);
  const exact = history.filter(y => y.amount === x.amount);
  const close = slot && x.amount >= 500 ? history.filter(y =>
    y.slot === slot && y.amount >= 500 &&
    Math.abs(y.amount - x.amount) <= Math.min(500, Math.min(y.amount, x.amount) * 0.15)) : [];
  const sameTime = exact.filter(y => slot && y.slot === slot);
  const conflict = { review: '相似交易有多种用途，请为这笔单独选分类。' };
  // A different time slot can distinguish breakfast and lunch, but never
  // resolve conflicting labels in the same slot by voting.
  if (distinct(sameTime,'code').size > 1) return conflict;
  const mixed = distinct(exact,'code').size > 1;
  const timed = mixed || exact.some(y => meal(y.code));
  let rows = timed ? sameTime : exact;
  let near = false;
  if (distinct(rows,'date').size < 2) {
    if (mixed && !sameTime.length) return conflict;
    if (distinct(close,'code').size > 1) return conflict;
    if (distinct(close,'date').size < 3 || close.some(y => y.code.startsWith('transport'))) {
      if (mixed || (timed && !sameTime.length)) return { review: '同额交易的时段或用途不一致，请选择分类。' };
      return null;
    }
    rows = close;
    near = true;
  }
  const code = rows[0].code;
  if (rows.some(y => y.code !== code)) return conflict;
  const count = distinct(rows,'date').size;
  const reason = '同商户、渠道和摘要，' + count + ' 天人工确认一致，' +
    (near ? '金额相近' : '金额相同') + ((near || timed) ? '，均在' + slot : '');
  return { code, count, reason };
}

// Project onto this account's reconciled view only. Never mutate saved rows
// or use the result of a previous prediction as evidence.
function applyHabits(entries, duplicates) {
  const ambiguous = new Set(duplicates.flat());
  const history = new Map();
  // Reconciliation orders newest first. Defer adding examples until the
  // entire date has passed so same-day payments never reinforce each other.
  let day, waiting = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const x = entries[i];
    if (x.kind !== 'debit' || !x.date || !Number.isSafeInteger(x.amount) || x.amount <= 0 ||
        x.parts || x.original || x.pair || x.to || x.receipt || ambiguous.has(x.id) || x.skipLearning) continue;
    const key = signature(x);
    if (!key) continue;
    if (x.date !== day) {
      for (const [k, row] of waiting) {
        if (!history.has(k)) history.set(k, []);
        history.get(k).push(row);
      }
      waiting = [];
      day = x.date;
    }
    if (x.override && x.override !== 'unknown') {
      if ((x.confirmed || !x.manual) && M.isPurchaseCode(x.override))
        waiting.push([key, {date:x.date, amount:x.amount, slot:period(x), code:x.override}]);
      continue;
    }
    if (x.confirmed || x.merchantCategory || x.merchantAmountCategory || !history.has(key)) continue;
    const current = M.classify(x);
    if (!M.isPurchaseCode(current.code)) continue;
    const decision = decide(x, history.get(key));
    if (!decision) continue;
    if (decision.review) x.categoryReview = decision.review;
    else if (current.category !== 'unknown' && current.category !== decision.code.split(':')[0])
      x.categoryReview = '摘要与历史分类不一致，请确认这笔用途。';
    else x.learned = decision;
  }
}
module.exports = { applyHabits, signature, period };
