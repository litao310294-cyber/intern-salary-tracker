'use strict';

const SENDER = '95555@message.cmbchina.com';
const SUBJECT = '一卡通账户变动通知';

// Keep MIME octets intact until the transfer encoding and character set are known.
function decode(bytes, charset = 'utf-8') {
  try {
    return new TextDecoder(/^(gbk|gb2312)$/i.test(charset) ? 'gb18030' : charset).decode(bytes);
  } catch {
    return bytes.toString('utf8');
  }
}

function quoted(text) {
  return Buffer.from(text.replace(/=\r?\n/g, '').replace(/=([a-f\d]{2})/gi,
    (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1');
}

function headerText(value) {
  return value.replace(/(\?=)[ \t]+(?==\?)/g, '$1')
    .replace(/=\?([^?\s]+)\?([qb])\?([^?]*)\?=/gi, (_, charset, kind, value) =>
      decode(kind.toLowerCase() === 'b' ? Buffer.from(value, 'base64') : quoted(value.replace(/_/g, ' ')), charset));
}

function headers(bytes) {
  const fields = Object.create(null);
  const raw = bytes.toString('utf8').split(/\r?\n\r?\n/, 1)[0];
  for (const line of raw.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).toLowerCase();
    if (Object.hasOwn(fields, key)) fields[key] = '';
    else fields[key] = line.slice(colon + 1).trim();
  }
  return fields;
}

function isNotice(fields) {
  const from = fields.from || '';
  const address = /^(?:[^<>]*<([^<>]+)>|([^<>\s]+))$/.exec(from);
  return Boolean(address && (address[1] || address[2]).toLowerCase() === SENDER &&
    headerText(fields.subject || '').replace(/\s/g, '') === SUBJECT);
}

function plainHtml(text) {
  const named = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", yen: '¥' };
  return text.replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^<>]*>/g, ' ')
    .replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (whole, entity) => {
      if (entity[0] !== '#') return named[entity.toLowerCase()] || whole;
      const hex = entity[1].toLowerCase() === 'x';
      const n = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return n <= 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

function messageText(raw, depth = 0) {
  if (depth > 5) return '';
  const split = /\r?\n\r?\n/.exec(raw);
  if (!split) return '';
  const h = headers(Buffer.from(raw.slice(0, split.index), 'latin1'));
  const type = h['content-type'] || 'text/plain';
  if (/^attachment/i.test(h['content-disposition'])) return '';
  const body = raw.slice(split.index + split[0].length);
  if (/^message\/rfc822\b/i.test(type)) {
    const innerRaw = body.replace(/^\r?\n/, '');
    const innerSplit = /\r?\n\r?\n/.exec(innerRaw);
    const innerHead = innerSplit ? headers(Buffer.from(innerRaw.slice(0, innerSplit.index), 'latin1')) : {};
    const meta = [
      innerHead.from ? 'From: ' + innerHead.from : '',
      innerHead['message-id'] ? 'Message-ID: ' + innerHead['message-id'] : ''
    ].filter(Boolean).join('\n');
    return (meta ? meta + '\n' : '') + messageText(innerRaw, depth + 1);
  }
  if (/^multipart\//i.test(type)) {
    const boundary = /(?:^|;)\s*boundary\s*=\s*"?([^";\s]+)/i.exec(type);
    if (!boundary || boundary[1].length > 150) return '';
    return body.split('--' + boundary[1], 24).slice(1).filter(p => /^\r?\n/.test(p))
      .map(p => messageText(p.replace(/^\r?\n/, ''), depth + 1)).join('\n');
  }
  if (!/^text\/(?:plain|html)\b/i.test(type)) return '';
  const encoding = (h['content-transfer-encoding'] || '').toLowerCase();
  const bytes = encoding === 'base64' ? Buffer.from(body, 'base64') :
    encoding === 'quoted-printable' ? quoted(body) : Buffer.from(body, 'latin1');
  const charset = /charset\s*=\s*"?([^";\s]+)/i.exec(type);
  const text = decode(bytes, charset?.[1]);
  return /^text\/html/i.test(type) ? plainHtml(text) : text;
}

const types = [
  ['refund', /退款|退回|退货|退还|冲正入账/],
  ['transferIn', /转入|汇入|来账|收款|他行入账/],
  ['transferOut', /转出|汇出|转账支出/],
  ['credit', /工资|薪金|入账|存入|收入|结息/],
  ['debit', /消费|支付|扣款|支出|缴费|代扣|取款|取现|取出|扣收/]
];

function cents(value) {
  if (!value) return null;
  const amount = Math.round(Number(value.replace(/,/g, '')) * 100);
  return Number.isSafeInteger(amount) ? amount : null;
}

// Use the transaction date in the notice, including messages sent across New Year.
function transactionDate(received, month, day) {
  const ref = new Date(received + 8 * 3600000);
  let year = ref.getUTCFullYear();
  if (month === 12 && ref.getUTCMonth() === 0) year--;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? d.toISOString().slice(0, 10) : null;
}

function parseNotice(text, received) {
  const pending = { kind: 'pending', received };
  const s = text.normalize('NFKC').replace(/[\s\u200b\ufeff]/g, '');
  const start = /您(?:的)?(?:尾号为?)?(?:账户|账号|一卡通)(?:尾号为?)?[*xX]*(\d{4})于(\d{1,2})月(\d{1,2})日/.exec(s);
  if (!start) return pending;
  const date = transactionDate(received, +start[2], +start[3]);
  const content = s.slice(start.index + start[0].length, start.index + start[0].length + 220);
  // Card purchase alerts put the channel and payee before the amount, without
  // a currency prefix. Keep the channel separate from any actual merchant.
  const quick = /^((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)在([^,。;]{1,96}?)快捷支付(?:人民币)?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)元(?=,|。|;|$)/.exec(content);
  if (quick) {
    const amount = cents(quick[3]);
    const rest = content.slice(quick[0].length);
    if (!date || !(amount > 0) || /失败|未成功|取消|撤销|冻结|退款|冲正|未完成|外币|美元|港币|转账|充值到零钱/.test(content.split('。')[0])) return pending;
    const balance = /^,余额:?(?:人民币|¥)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?=元|[,。;](?!\d)|$)/.exec(rest);
    const channel = /^(财付通-微信支付|微信支付|支付宝|财付通|美团支付|抖音支付|银联|云闪付)(?:-|$)/.exec(quick[2]);
    const via = channel ? channel[1].replace('财付通-微信支付', '微信支付') : '';
    const shop = quick[2].slice(channel?.[0].length || 0);
    const scan = /^(?:扫二维码付款|扫码付款|扫码支付|二维码付款|付款码支付|二维码收款|商户消费)$/.test(shop);
    return { kind: 'debit', date, time: quick[1].slice(0,5), ...(quick[1].length===8?{exactTime:quick[1]}:{}), received, tail: start[1], channel: via,
      label: scan ? '扫码付款' : '快捷支付', amount, balance: cents(balance?.[1]),
      merchant: scan ? '' : shop.replace(/\d{7,}/g, '***').slice(0, 64) };
  }
  const transaction = /^(?:\d{1,2}:\d{2}(?::\d{2})?)?([^,。;]{1,45}?)(?:(?:人民币[:¥]?|¥)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?=元|[,。;](?!\d)|$)|((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)元(?=,|。|;|\(|$))/.exec(content);
  if (!date || !transaction) return pending;
  let label = transaction[1];
  if ((!transaction[2] && label.includes('快捷支付')) || /余额|失败|未成功|取消|冻结|解冻|未完成|撤销|外币|美元|港币|欧元|日元|英镑|USD|HKD|EUR|JPY|GBP/i.test(label)) return pending;
  const kind = types.find(([, pattern]) => pattern.test(label))?.[0];
  const amount = cents(transaction[2] || transaction[3]);
  if (!kind || !(amount > 0)) return pending;
  const rest = content.slice(transaction[0].length);
  const balance = /余额:?(?:人民币|¥)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?=元|[,。;](?!\d)|$)/.exec(rest);
  // Append only known safe fund-transfer tags from trailing parentheses (never person names).
  const memoTag = /\(([^()]{1,40})\)/.exec(rest)?.[1];
  const safeTag = memoTag && /(零钱通提现|零钱通转出|微信零钱提现|余额宝转出|余额宝提现|理财赎回|代发工资|工资|薪金|退款)/.exec(memoTag)?.[1];
  if (safeTag && !label.includes(safeTag)) label = label + ' · ' + safeTag;
  // Keep only the payee of a purchase. A transfer may contain a person's name.
  const merchant = kind === 'debit' && /(?:收方|商户(?:名称)?|收款方):?([^,。;]{1,48})/.exec(rest);
  const clock = /^((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)/.exec(content);
  return { kind, date, ...(clock ? { time: clock[1].slice(0,5), ...(clock[1].length===8?{exactTime:clock[1]}:{}) } : {}), received, tail: start[1], label, amount, balance: cents(balance?.[1]),
    merchant: merchant ? merchant[1].replace(/\d{7,}/g, '***') : '' };
}

function extractAddress(value) {
  const s = String(value || '').trim();
  const m = /^(?:[^<>]*<([^<>]+)>|([^<>\s]+))$/.exec(s);
  return m ? (m[1] || m[2]).trim().toLowerCase() : '';
}

function isForwardedNotice(fields, text) {
  if (isNotice(fields)) return false;
  const fromAddr = extractAddress(fields.from);
  const at = fromAddr.lastIndexOf('@');
  if (at < 0) return false;
  const fromDomain = fromAddr.slice(at + 1);
  if (!TRUSTED_FORWARD_PROVIDERS.some(p => domainMatches(fromDomain, p.domains))) return false;
  return String(text || '').toLowerCase().includes(SENDER);
}

function stripQuotes(text) {
  return String(text || '').replace(/^[ \t]*>+[ \t]?/gm, '');
}

function forwardedNoticeKey(text, parsed, fallbackRaw) {
  const embedded = /(?:^|\r?\n)[ \t]*message-id[ \t]*:[ \t]*([^\r\n]{4,160})/i.exec(String(text || ''));
  if (embedded) return embedded[1].trim();
  if (parsed && parsed.kind && parsed.kind !== 'pending') {
    return 'fwd:' + [parsed.tail || '', parsed.date || '', parsed.time || '', parsed.kind, parsed.amount || 0, parsed.balance ?? ''].join('|');
  }
  return fallbackRaw;
}

const TRUSTED_FORWARD_PROVIDERS = [
  { id: 'qq', label: 'QQ 邮箱', domains: ['qq.com', 'foxmail.com'], urlHosts: ['qq.com'] },
  { id: 'netease', label: '网易邮箱', domains: ['163.com', '126.com', 'yeah.net', 'netease.com'], urlHosts: ['163.com', '126.com', 'yeah.net', 'netease.com'] },
  { id: 'gmail', label: 'Gmail', domains: ['google.com', 'gmail.com'], urlHosts: ['google.com'] },
  { id: 'outlook', label: 'Outlook', domains: ['outlook.com', 'hotmail.com', 'live.com', 'microsoft.com'], urlHosts: ['outlook.com', 'live.com', 'microsoft.com'] },
  { id: 'icloud', label: 'iCloud 邮箱', domains: ['icloud.com', 'apple.com'], urlHosts: ['icloud.com', 'apple.com'] },
  { id: 'sina', label: '新浪邮箱', domains: ['sina.com', 'sina.cn'], urlHosts: ['sina.com', 'sina.cn', 'sina.com.cn'] },
  { id: 'aliyun', label: '阿里邮箱', domains: ['aliyun.com', 'alibaba-inc.com'], urlHosts: ['aliyun.com', 'alibaba-inc.com'] }
];

function domainMatches(host, allowed) {
  const h = String(host || '').toLowerCase();
  return allowed.some(d => h === d || h.endsWith('.' + d));
}

function safeConfirmUrls(text, allowedHosts) {
  const found = [];
  const seen = new Set();
  const matches = String(text || '').match(/https:\/\/[^\s<>"')\]。，；]+/gi) || [];
  for (let raw of matches) {
    raw = raw.replace(/[.,;:!?]+$/, '');
    let u;
    try { u = new URL(raw); } catch { continue; }
    if (u.protocol !== 'https:' || !domainMatches(u.hostname, allowedHosts)) continue;
    if (/\.(?:png|jpe?g|gif|svg|css|js|ico|woff2?)(?:\?|$)/i.test(u.pathname)) continue;
    if (/unsubscribe|privacy|terms|help\.|support\./i.test(u.href)) continue;
    if (!/(?:confirm|verify|forward|validate|accept|auth|active|mail|token|code)/i.test(u.pathname + u.search)) continue;
    if (seen.has(u.href)) continue;
    seen.add(u.href);
    found.push(u.href);
    if (found.length >= 2) break;
  }
  return found;
}

function rawHtmlParts(raw, depth = 0) {
  if (depth > 5) return '';
  const split = /\r?\n\r?\n/.exec(raw);
  if (!split) return '';
  const h = headers(Buffer.from(raw.slice(0, split.index), 'latin1'));
  const type = h['content-type'] || 'text/plain';
  if (/^attachment/i.test(h['content-disposition'])) return '';
  const body = raw.slice(split.index + split[0].length);
  if (/^message\/rfc822\b/i.test(type)) return rawHtmlParts(body.replace(/^\r?\n/, ''), depth + 1);
  if (/^multipart\//i.test(type)) {
    const boundary = /(?:^|;)\s*boundary\s*=\s*"?([^";\s]+)/i.exec(type);
    if (!boundary || boundary[1].length > 150) return '';
    return body.split('--' + boundary[1], 24).slice(1).filter(p => /^\r?\n/.test(p))
      .map(p => rawHtmlParts(p.replace(/^\r?\n/, ''), depth + 1)).join('\n');
  }
  if (!/^text\/html\b/i.test(type)) return '';
  const encoding = (h['content-transfer-encoding'] || '').toLowerCase();
  const bytes = encoding === 'base64' ? Buffer.from(body, 'base64') :
    encoding === 'quoted-printable' ? quoted(body) : Buffer.from(body, 'latin1');
  const charset = /charset\s*=\s*"?([^";\s]+)/i.exec(type);
  return decode(bytes, charset?.[1]);
}

function extractForwardConfirm(fields, text, rawHtml = '', received = Date.now()) {
  const fromAddr = extractAddress(fields.from);
  const at = fromAddr.lastIndexOf('@');
  if (at < 0) return null;
  const fromDomain = fromAddr.slice(at + 1);
  const provider = TRUSTED_FORWARD_PROVIDERS.find(p => domainMatches(fromDomain, p.domains));
  if (!provider) return null;
  const subject = headerText(fields.subject || '').trim().slice(0, 120);
  const combined = subject + '\n' + String(text || '');
  if (!/(?:自动转发|邮件转发|转发请求|转发至|转发到|forwarding|forward\s+mail|confirmation\s+code|confirm.*forward|verify.*forward)/i.test(combined)) {
    return null;
  }
  const hrefUrls = (String(rawHtml || '').match(/href=["'](https:\/\/[^"']+)["']/gi) || [])
    .map(m => m.slice(6, -1).replace(/&amp;/gi, '&')).join('\n');
  const urls = safeConfirmUrls(hrefUrls + '\n' + String(text || ''), provider.urlHosts);
  const codeMatch = /(?:验证码|确认码|confirmation\s*code|verification\s*code)\s*[:：]?\s*(\d{4,10})/i.exec(String(text || ''));
  const code = codeMatch ? codeMatch[1] : '';
  if (!urls.length && !code) return null;
  return {
    provider: provider.label,
    subject: subject || `${provider.label} 转发确认`,
    urls,
    code,
    received,
    expiresAt: received + 24 * 3600 * 1000
  };
}

module.exports = {
  cents, transactionDate,
  SENDER, SUBJECT, headers, isNotice, isForwardedNotice, stripQuotes,
  forwardedNoticeKey, messageText, rawHtmlParts, extractForwardConfirm, parseNotice
};
