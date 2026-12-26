'use strict';

const Money = require('../public/money');

function dayStart(date) {
  const start = Date.parse(date + 'T00:00:00+08:00');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(start) ||
      Money.localTime(start).slice(0, 10) !== date) throw new Error('DATE');
  return start;
}

// Only predefined field names, channel labels and counts may leave this module.
// A payee string can identify an individual. It is evidence of text, not proof
// of what was purchased, and is never returned in the report.
const payee = ['交易对方', '交易对象', '收款商户', '商户名称', '商户名', '交易商户', '收款方', '收方', '商户'];
const purpose = ['商品名称', '商品说明', '商品描述', '交易用途', '消费内容', '付款用途', '商品', '用途'];
const other = ['交易摘要', '摘要', '交易附言', '附言', '备注', '交易地点'];
const channels = ['微信支付', '财付通', '支付宝', '云闪付', '银联', '美团', '抖音', '合众易宝', '钱袋宝'];
const keysPattern = [...payee, ...purpose, ...other].join('|');
const field = new RegExp('^(' + keysPattern + ')(?:为|:)?(.*)$');
const lineField = new RegExp('[\\r\\n]+[ \\t]*(?=(?:' + keysPattern + '|[一-龥]{2,10}:))', 'g');
const uninformative = /^(?:无|空|暂无|未知|未提供|无备注|消费|交易|购物|付款|支付|快捷支付|商户消费|扫码支付|商户支付|收款码|二维码收款|支付成功|订单|人民币|[0-9*._/—-]+)$/;

function specific(value) {
  let remaining = value.replace(/[\s:()_-]/g, '')
    .replace(/^(?:财付通支付科技|支付宝中国网络技术|支付宝支付科技|北京钱袋宝支付技术|武汉合众易宝科技)有限公司/, '');
  for (const channel of channels) remaining = remaining.replace(channel, '');
  remaining = remaining.replace(/^(?:微信|腾讯|网络支付|快捷支付|特约商户|支付机构)/, '');
  return !!remaining && !uninformative.test(remaining) && !/^(?:编号|订单号|交易单号|卡号|账号|余额|代码)/.test(remaining);
}

function analyzeNotice(text, item, saved) {
  const result = { kind: item.kind, synced: !!saved };
  if (!['pending', 'debit'].includes(item.kind)) return result;
  // Look beyond the production parser, including fields it currently ignores.
  const raw = text.normalize('NFKC').replace(lineField, ',').replace(/[\s\u200b\ufeff]/g, '');
  const snippet = raw.slice(0, 900).replace(/^【招商银行】/, '').split(/(?:【招商银行】|温馨提示|请勿回复|如有疑问|谨防诈骗)/)[0];
  const fields = new Map();
  // Count unfamiliar detail fragments without returning their names or values.
  let extra = false;
  for (const [index, part] of snippet.split(/[,。;|]/).entries()) {
    const match = field.exec(part);
    if (match && match[2]) fields.set(match[1], match[2]);
    else if (index && /[\u4e00-\u9fff]{2}/.test(part) &&
      !/^(?:(?:账户|可用)?余额|您(?:的)?(?:账户|账号|一卡通)|付方|付款方|卡号|账号|流水号|订单号|交易编号)/.test(part)) extra = true;
  }
  const channel = channels.filter(c => snippet.includes(c));
  const evidence = keys => keys.filter(k => fields.has(k) && specific(fields.get(k)));
  const merchant = evidence(payee);
  const product = evidence(purpose);
  const memo = evidence(other);
  const candidate = [...merchant, ...product, ...memo];
  const existing = [item.label, item.merchant].filter(Boolean).join(' ');
  const seen = [saved?.label, saved?.merchant].filter(Boolean).join(' ');
  const auto = item.kind === 'debit' ? Money.suggest(item).category : null;
  const level = product.length ? '商品或用途文字' : memo.length ? '摘要或其他文字' :
    merchant.length || specific(item.merchant || '') ? '交易对方线索' :
      auto && auto !== 'unknown' ? '摘要类别线索' : channel.length ? '仅识别出渠道' : '未识别到用途线索';
  return {
    ...result, level, channel, extra, fields: [...fields.keys()],
    missing: candidate.filter(k => !existing.includes(fields.get(k))),
    notSaved: saved ? candidate.filter(k => !seen.includes(fields.get(k))) : [],
    auto: auto && Money.labels[auto]
  };
}

function tally(values) {
  const counts = Object.create(null);
  for (const value of values) counts[value] = (counts[value] || 0) + 1;
  return { ...counts };
}

function aggregate(date, events, remaining) {
  const debits = events.filter(e => e.kind === 'debit');
  const pending = events.filter(e => e.kind === 'pending');
  const counts = list => ({
    count: list.length,
    evidence: tally(list.map(e => e.level)),
    channelWords: tally(list.flatMap(e => e.channel)),
    fieldNames: tally(list.flatMap(e => e.fields)),
    noticesWithUnrecognizedText: list.filter(e => e.extra).length,
    fieldsMissedByParser: tally(list.flatMap(e => e.missing)),
    fieldsAbsentInSavedRows: tally(list.flatMap(e => e.notSaved))
  });
  return {
    inboxDate: date, notices: events.length, uncheckedCandidates: remaining,
    notInLocalBook: events.filter(e => !e.synced).length,
    byKind: tally(events.map(e => e.kind)),
    debits: { ...counts(debits), automaticCategories: tally(debits.map(e => e.auto)) },
    pending: counts(pending)
  };
}

module.exports = { dayStart, analyzeNotice, aggregate };
