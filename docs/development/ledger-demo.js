// 离线演示数据。以分为单位，不连接邮箱、服务器或宿主应用。
'use strict';
const LedgerDemo = (() => {
  const meals = [
    { id: 'a', at: '18:41', via: '微信', cents: 900 },
    { id: 'b', at: '18:43', via: '支付宝', cents: 600 },
    { id: 'c', at: '18:46', via: '微信', cents: 700 }
  ];
  const days = [
    // 对照日交通费用为用户已确认的零元，缺记录一律用 null
    ['06.01', '全天班', 2400, 600], ['06.02', '全天班', 2900, 600],
    ['06.03', '全天班', 2500, 600], ['06.04', '半天班', 2100, 600],
    ['06.05', '休息日', 1800, 0], ['06.06', '休息日', 1900, 0],
    ['06.07', '休息日', 2000, 0], ['06.08', '半天班', 2400, 600],
    ['06.09', '未打卡', 1500, 600], ['06.10', '全天班', null, 600]
  ];
  // 逐日对比两个班次顺序相同的示例周。休息日不纳入工作日实验。
  const week = [
    // 班次、上周下午茶、本周下午茶、上周零食、本周零食
    ['全天班', 1200, 0, 0, 300], ['全天班', 900, 900, 400, 400],
    ['全天班', 1200, 0, 0, 600], ['全天班', 600, 600, 300, 300],
    ['全天班', 800, 800, 0, 0], ['休息日', 0, 0, 0, 0], ['休息日', 0, 0, 0, 0]
  ];
  function summarize(rows, grouped) {
    const unique = [...new Map(rows.map(r => [r.id, r])).values()];
    return { payments: unique.length, events: grouped && unique.length ? 1 : unique.length,
      total: unique.reduce((sum, r) => sum + r.cents, 0) };
  }
  function stats(rows, type) {
    const items = rows.filter(([, shift, food, fare]) =>
      shift === type && Number.isSafeInteger(food) && Number.isSafeInteger(fare));
    const mean = i => Math.round(items.reduce((sum, r) => sum + r[i], 0) / items.length);
    return { items, food: items.length ? mean(2) : null, fare: items.length ? mean(3) : null };
  }
  function compare(type, rows = days) {
    const a = stats(rows, type), b = stats(rows, '休息日');
    const ready = Math.min(a.items.length, b.items.length) >= 3;
    return { a, b, delta: ready ? a.food + a.fare - b.food - b.fare : null };
  }
  function result(day) {
    const rows = week.slice(0, day).filter(([shift]) => shift !== '休息日');
    const tea = rows.reduce((sum, r) => sum + r[1] - r[2], 0);
    const snacks = rows.reduce((sum, r) => sum + r[3] - r[4], 0);
    return { tea, snacks, net: tea + snacks, count: rows.length };
  }
  return { meals, days, week, summarize, compare, result };
})();
if (typeof module === 'object') module.exports = LedgerDemo;
