'use strict';
const Insights = ((M) => {
  const sum = (items) => items.reduce((a, x) => a + x.amount, 0);
  const shift = (date, n) => new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
  const spent = (x) => M.isPurchaseCode(M.classify(x).code);
  function monthly(data, month) {
    const items = data.ledger.filter((x) => x.date?.startsWith(month)),
      stats = M.summarize(items);
    const byDay = new Map(),
      byShop = new Map();
    let small = 0,
      count = 0;
    for (const x of items) {
      if (!byDay.has(x.date)) byDay.set(x.date, []);
      byDay.get(x.date).push(x);
      if (!spent(x)) continue;
      const shop = x.merchant || x.label || '无摘要';
      byShop.set(shop, (byShop.get(shop) || 0) + x.amount);
      if (x.amount <= 2000) {
        small += x.amount;
        count++;
      }
    }
    const days = Array.from(byDay, ([date, rows]) => ({ date, ...M.summarize(rows) })).sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    return { stats, days, small, count, shops: [...byShop].sort((a, b) => b[1] - a[1]).slice(0, 6) };
  }
  function work(data) {
    const p = data.payroll;
    const list = data.entries.filter((x) => x.date?.startsWith(p.month));
    const costs = list.filter((x) => x.workCost && spent(x));
    const ids = new Set(data.entries.filter((x) => x.workCost && spent(x)).map((x) => x.id));
    const refunds = sum(list.filter((x) => ids.has(x.original) && M.classify(x).category === 'refund'));
    const total = sum(costs) - refunds;
    const mins = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const duration = (mins(data.workEndTime || '18:00') - mins(data.workStartTime || '09:00') + 1440) % 1440;
    const attended = (d) =>
      p.plan.mode === 'monthly' ? Number(d.work) * (1 - (d.leaveUnits || 0)) : d.units || 0;
    const units = p.days.reduce((n, d) => n + attended(d), 0);
    const commute = p.days.filter((d) => attended(d) > 0).length * (data.profile?.minutes || 0);
    const hours =
      (data.profile?.hours || 0) / 100 ||
      (units * duration + commute) / 60 + p.adjustments.reduce((a, x) => a + x.hours / 100, 0) +
      p.jobs.reduce((a,j)=>a+(j.kind==='hourly'?j.quantity/100:0),0);
    const groups = [
      { n: 0, c: 0 },
      { n: 0, c: 0 },
    ];
    const byDate = new Map(
      p.days.map((d) => [
        d.date,
        d.units ||
        d.sessionPay ||
        p.jobs.some((j) => j.date === d.date) ||
        p.adjustments.some((j) => j.hours && j.date === d.date) ||
        (p.plan.mode === 'monthly' && attended(d) > 0)
          ? 1
          : 0,
      ]),
    );
    for (const day of monthly(data, p.month).days) {
      if (!byDate.has(day.date)) continue;
      const g = groups[byDate.get(day.date)];
      g.n++;
      g.c += day.netSpent;
    }
    const rate = hours ? Math.round((p.expected - total) / hours) : null;
    const estimate = p.plan.mode === 'daily' && duration ? Math.round((p.plan.full * 60) / duration) : null;
    return {
      costs,
      total,
      refunds,
      hours,
      groups,
      net: p.expected - total,
      rate,
      estimate,
      actual: p.received - total,
    };
  }
  function forecast(data, total) {
    const t = data.today;
    const past = data.ledger.filter(
      (x) =>
        x.date >= shift(t, -30) &&
        x.date < t &&
        spent(x) &&
        !data.bills.some((b) => b.amount === x.amount && [x.merchant, x.label].includes(b.name)),
    );
    const observed = new Set(past.map((x) => x.date)).size;
    const rate = observed >= 7 ? Math.round(sum(past) / 30) : 0;
    const days = [];
    let balance = total;
    for (let n = 1; n <= 30; n++) {
      const date = shift(t, n),
        day = +date.slice(-2),
        last = shift(date, 1).endsWith('-01');
      const due = (x) => x === day || (last && x > day);
      const bills = data.bills.filter((x) => due(x.day));
      const pay = due(data.payday || 5) && !days.some((d) => d.pay) ? data.profile?.due || 0 : 0;
      balance += pay - sum(bills) - rate;
      days.push({ date, pay, bills, balance });
    }
    return {
      days,
      rate,
      observed,
      end: balance,
      low: days.reduce((a, b) => (a.balance <= b.balance ? a : b)),
    };
  }
  function question(data, text, context = {}) {
    const t = text.trim(),
      today = data.today,
      month = today.slice(0, 7);
    const sub = /^(那|还有|再看|换成|其中)|呢[？?]?$/.test(t);
    const when =
      /上个?月|本月|这个月|今天|昨天|昨日|这月|上上月/.exec(t)?.[0] || (sub ? context.when : null) || '本月';
    const last = shift(month + '-01', -1).slice(0, 7);
    const period =
      when === '上上月'
        ? shift(last + '-01', -1).slice(0, 7)
        : when.startsWith('上')
          ? last
          : when === '今天'
            ? today
            : /昨/.test(when)
              ? shift(today, -1)
              : month;
    const platform = t.match(/支付宝|微信|美团|抖音/)?.[0] || (sub ? context.platform : null);
    const group = /吃饭|餐饮|伙食/.test(t)
      ? 'food'
      : /交通|通勤/.test(t)
        ? 'transport'
        : M.purchases.find((k) => t.includes(M.labels[k].slice(0, 2)));
    const subCode = Object.values(M.subcategories)
      .flat()
      .find((z) => t.includes(z.label))?.code;
    const code = subCode || group || (!/全部|总共|所有/.test(t) && sub ? context.code : null);
    if (!/花了|开销|支出|消费|多少钱|花销|吃饭|餐饮|交通|晚餐|午餐|早餐/.test(t) && !(sub && context.when))
      return;
    if (/为什么|建议|怎么|预测|上周|去年|下月|最近|[\d一二三四五六七八九十]+月/.test(t)) return;
    const rows = data.ledger.filter(
      (x) =>
        x.date?.startsWith(period) &&
        spent(x) &&
        (!platform ||
          [M.channelOf(x), { wechat: '微信', ali: '支付宝' }[x.account]].join(' ').includes(platform)) &&
        (!code || [M.classify(x).code, M.classify(x).category].includes(code)),
    );
    return { when, code, period, platform, rows, amount: sum(rows) };
  }
  function csv(rows) {
    const cell = (value) => {
      let s = String(value ?? '');
      if (/^[\s\uFEFF]*[=+@\-＝＋－＠]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const lines = [
      [
        '交易日期',
        '交易时间',
        '收/支',
        '金额(元)',
        '交易对方',
        '商品',
        '支付方式',
        '分类',
        '归组',
        '备注',
        '工作成本',
      ],
    ];
    for (const x of rows) {
      const code = M.classify(x).code;
      const direction = spent(x) ? '支出' : ['salary', 'income'].includes(code) ? '收入' : M.display(code);
      lines.push([
        x.date,
        x.exactTime || x.time,
        direction,
        Number.isFinite(x.amount) ? (x.amount / 100).toFixed(2) : '',
        x.merchant || x.label,
        x.product,
        x.channel,
        x.parts
          ? x.parts.map((p) => M.display(p.category) + ' ' + (p.amount / 100).toFixed(2)).join(' / ')
          : M.display(code),
        x.group,
        x.note,
        x.workCost ? '是' : '',
      ]);
    }
    return '\uFEFF' + lines.map((row) => row.map(cell).join(',')).join('\r\n');
  }
  return { csv, sum, shift, spent, monthly, work, forecast, question };
})(typeof module === 'object' ? require('./money') : Money);
if (typeof module === 'object') module.exports = Insights;
