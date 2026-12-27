'use strict';
const FinanceCore = ((M) => {
  function cash(x) {
    const v = String(x)
      .trim()
      .replace(/[￥¥,，\s]/g, '');
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(v)) throw Error('金额请精确到分');
    return Math.round(Number(v) * 100);
  }
  function csvRows(text) {
    const rows = [];
    let row = [],
      v = '',
      quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (quoted && text[i + 1] === '"') {
          v += '"';
          i++;
        } else quoted = !quoted;
      } else if (c === ',' && !quoted) {
        row.push(v.trim());
        v = '';
      } else if (c === '\n' && !quoted) {
        row.push(v.trim());
        rows.push(row);
        row = [];
        v = '';
      } else if (c !== '\r') v += c;
    }
    if (quoted) throw Error('CSV 引号不完整');
    if (row.length || v) rows.push([...row, v.trim()]);
    return rows;
  }
  function mappedBank(rows, index, columns, account, signed = false) {
    const chosen = Object.entries(columns).filter(([, v]) => v !== '' && v != null);
    if (!Array.isArray(rows[index]) || !chosen.some(([k]) => k === '交易日期')) throw Error('请选择日期列');
    if (new Set(chosen.map(([, v]) => String(v))).size !== chosen.length)
      throw Error('同一列不能同时作为两个字段');
    const keys = chosen.map(([k]) => k);
    if (!keys.includes('交易金额') && !keys.includes('借方') && !keys.includes('贷方'))
      throw Error('请选择金额列或借贷列');
    if (keys.includes('交易金额') && (keys.includes('借方') || keys.includes('贷方')))
      throw Error('单列金额与借贷双列请二选一');
    if (signed && keys.includes('收支方向')) throw Error('已选择收支方向时请取消正负号模式');
    const adapted = rows.slice(index + 1).map((row) =>
      chosen.map(([k, v]) => {
        const raw = String(row[v] ?? '').trim();
        if (k === '交易金额' && signed && /^[0-9]/.test(raw)) return '+' + raw;
        if (k === '交易日期' && raw.includes(':') && !keys.includes('交易时间')) return raw;
        return raw;
      }),
    );
    if (!keys.includes('交易时间')) {
      for (const row of adapted) row.push(row[keys.indexOf('交易日期')]);
      keys.push('交易时间');
    }
    return parseRows([keys, ...adapted], account, 'bank');
  }
  function parseCSV(text, account, source = 'auto') {
    return parseRows(csvRows(text.replace(/^\uFEFF/, '')), account, source);
  }
  function parseRows(rows, account, source = 'auto') {
    const i = rows.findIndex(
      (row) =>
        row.some((h) => /交易时间|交易日期|记账日期|发生时间/.test(h)) &&
        row.some((h) => /金额|借方|贷方|支出|收入/.test(h)),
    );
    if (i < 0) throw Error('找不到交易日期与金额表头。支持微信、支付宝、银行明细。');
    const head = rows[i].map((x) => x.replace(/\s/g, ''));
    const origin =
      source !== 'auto'
        ? source
        : head.includes('交易单号') || head.includes('当前状态')
          ? 'wechat'
          : head.includes('交易订单号') || head.includes('收/付款方式')
            ? 'ali'
            : head.some((h) => /借方|贷方|记账日期|交易日期/.test(h))
              ? 'bank'
              : 'file';
    const result = [],
      warnings = [];
    let skipped = 0;
    for (const [n, row] of rows.entries()) {
      if (n <= i || !row.some(Boolean)) continue;
      const pick = (pattern) => String(row[head.findIndex((h) => pattern.test(h))] ?? '').trim();
      const skip = (why) => {
        skipped++;
        if (warnings.length < 20) warnings.push('第 ' + (n + 1) + ' 行 · ' + why);
      };
      const status = pick(/交易状态|当前状态/);
      const raw = pick(/交易日期|记账日期/) || pick(/交易时间|发生时间/);
      const m = raw.match(/^(\d{4})[-/年]?(\d{1,2})[-/月]?(\d{1,2})/);
      if (!m) {
        skip('缺少日期');
        continue;
      }
      const date = [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-');
      if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
        skip('无效日期');
        continue;
      }
      const clock = pick(/交易时间|发生时间/).match(
        /(?:^|[ T])((?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)/,
      )?.[1];
      const time = clock
        ?.split(':')
        .map((s) => s.padStart(2, '0'))
        .join(':');
      const kind = pick(/交易类型|交易分类|交易摘要|^摘要/);
      const merchant = pick(/交易对方|对方户名|对方名称|商户名称/).slice(0, 80);
      const product = pick(/^商品|^备注|用途/).slice(0, 80);
      const label = (merchant || product || kind || '导入记录').slice(0, 80);
      const pay = pick(/支付方式|付款方式|交易渠道/);
      const card = pay.match(/(?:卡|银行|尾号)[^\d]{0,12}(\d{4})(?!\d)/)?.[1];
      const dir = pick(/收\/支|收支类型|借贷标志|收支方向/);
      const minus = pick(/借方|支出金额/),
        plus = pick(/贷方|收入金额/);
      const value = pick(/^(交易|发生)?金额|^人民币金额/);
      const nz = (s) => !!s && !/^[-—]|^0+(\.0+)?$/.test(s);
      if (nz(minus) && nz(plus)) {
        skip('借贷双方都有金额');
        continue;
      }
      const out = nz(minus) || /支出|借/.test(dir) || /^-/.test(value);
      const inc = nz(plus) || /收入|贷/.test(dir) || /^\+/.test(value);
      const refund = /退款|退货|退回/.test(kind + status) || (inc && /^退款/.test(product));
      if (
        /失败|关闭|撤销|未支付|等待|处理中/.test(status) ||
        (/转账|提现|充值|还款|理财/.test(kind) && !refund)
      ) {
        skip('非消费或未完成交易');
        continue;
      }
      let type = refund && !out ? 'refund' : out && !inc ? 'expense' : inc && !out ? 'income' : '';
      if (!type || (!out && !inc && type === 'refund' && !/退款成功|退款到账/.test(status))) {
        skip('方向不明确');
        continue;
      }
      let amount;
      try {
        amount = cash((nz(minus) ? minus : nz(plus) ? plus : value).replace(/^[+-]/, ''));
      } catch {}
      if (!amount) {
        skip('无效金额');
        continue;
      }
      const serial = pick(/^交易(单号|订单号|号|流水号)|^流水号/);
      const original = pick(/^原交易单号|^原订单号|^原交易订单号/);
      const channel =
        origin === 'wechat'
          ? '微信支付'
          : origin === 'ali'
            ? '支付宝'
            : pay.match(/微信支付|支付宝|银联|美团支付|抖音支付/)?.[0] || '';
      const wallet = /微信零钱|^零钱/.test(pay) ? 'wechat' : /支付宝余额|^余额$/.test(pay) ? 'ali' : account;
      result.push({
        date,
        time,
        amount,
        type,
        label,
        merchant,
        product,
        channel,
        origin,
        card,
        unlinked: type === 'refund',
        category: type === 'income' ? 'income' : type === 'refund' ? 'refund' : 'unknown',
        account: wallet,
        ref: serial ? 'csv-' + serial.slice(0, 70) : undefined,
        originalRef: original ? 'csv-' + original.slice(0, 70) : undefined,
        attention: !!card || /银行|信用卡|储蓄卡|花呗/.test(pay) || (out && refund) || origin === 'bank',
      });
      if (result.length > 1000) throw Error('请分段导入，每次最多 1000 笔');
    }
    if (!result.length) throw Error('没有可导入的收支。' + warnings.slice(0, 3).join('，'));
    return { rows: result, skipped, warnings, origin };
  }
  function quick(text, account, date) {
    const rows = text
      .split(/[，,、；;\n]/)
      .filter((x) => x.trim())
      .map((x) => {
        const m = x.trim().match(/^([^\d]{1,40}?)\s*(\d+(?:\.\d{1,2})?)\s*(?:元|块)?$/);
        if (!m || /转账|退款|昨天|明天|上周|收入|到账|工资/.test(x))
          throw Error('仅支持今天的支出，例如 午餐18，打车26');
        const label = m[1].trim();
        const hint = M.classify({ label, kind: 'debit' }).code;
        return {
          label,
          account,
          date,
          type: 'expense',
          amount: cash(m[2]),
          category: M.isPurchaseCode(hint) ? hint : 'unknown',
        };
      });
    if (!rows.length) throw Error('请输入支出');
    return rows;
  }
  function due(start, day) {
    const d = new Date(start + 'T00:00:00Z');
    for (let i = 0; i < 2; i++) {
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i + 1, 0));
      const next = new Date(
        Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(day, last.getUTCDate())),
      )
        .toISOString()
        .slice(0, 10);
      if (next >= start) return next;
    }
  }
  function recurring(entries, bills) {
    const groups = new Map();
    for (const x of entries) {
      const n = (x.merchant || x.label || '').trim();
      if (
        x.kind !== 'debit' ||
        !n ||
        /扫码付款|快捷支付|导入记录|^消费$|^微信支付$|^支付宝$/.test(n) ||
        bills.some((b) => b.name === n && b.amount === x.amount)
      )
        continue;
      const key = JSON.stringify([n, x.amount]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    }
    const hits = [];
    for (const rows of groups.values()) {
      const x = rows.reduce((a, b) => (a.date > b.date ? a : b));
      const t = new Date(x.date);
      const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
      if (
        rows.some(
          (y) =>
            y.kind === 'debit' &&
            y.date.startsWith(last) &&
            Math.abs(+y.date.slice(-2) - t.getUTCDate()) <= 3 &&
            y.amount === x.amount &&
            (y.merchant || y.label) === (x.merchant || x.label),
        )
      )
        hits.push(x);
      if (hits.length === 3) break;
    }
    return hits;
  }
  function report(data) {
    const t = data.today;
    const month = t.slice(0, 7);
    const stats = M.summarize(data.ledger.filter((x) => x.date?.startsWith(month)));
    const cards = M.cardOverview(data.entries);
    const total = cards.totalBalance + data.accounts.reduce((v, a) => v + a.balance, 0);
    const tomorrow = new Date(Date.parse(t) + 86400000).toISOString().slice(0, 10);
    const pay = due(tomorrow, data.payday || 5);
    const days = Math.max(1, (Date.parse(pay) - Date.parse(t)) / 86400000);
    const bills = data.bills
      .map((b) => ({ ...b, due: due(t, b.day) }))
      .sort((a, b) => a.due.localeCompare(b.due));
    const fixed = bills.filter((b) => b.due < pay || b.due === t).reduce((v, x) => v + x.amount, 0);
    const saved = data.goals.reduce((v, x) => v + x.saved, 0);
    const free = total - data.reserve - fixed - saved;
    const cap = Math.floor(Math.max(0, free) / days);
    const trend = M.monthlyTrend(data.ledger, 6, month).months;
    const samples = trend.filter((x) => x.hasData && x.month !== month);
    const pace = samples.length >= 2 ? samples.reduce((a, x) => a + x.net, 0) / samples.length : 0;
    const pending = data.entries.filter(
      (x) =>
        !x.reviewed &&
        (M.classify(x).provisional || (!x.parts && ['unknown', 'pending'].includes(M.classify(x).category))),
    );
    const xp = data.entries.length - pending.length;
    return { stats, trend, cards, total, pay, days, bills, fixed, saved, free, cap, pace, pending, xp };
  }
  return { csvRows, mappedBank, parseRows, recurring, cash, quick, parseCSV, report };
})(typeof module === 'object' ? require('./money') : Money);
if (typeof module === 'object') module.exports = FinanceCore;
