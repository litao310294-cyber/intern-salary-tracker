'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { meals, days, compare, summarize, result } = require('./ledger-demo');

test('重复导入、归组和撤销不增减金额或改写来源', () => {
  const input = [...meals, ...meals.map(m => ({ ...m }))];
  const before = JSON.stringify(input);
  const separate = { payments: 3, events: 3, total: 2200 };
  assert.deepEqual(summarize(input, false), separate);
  assert.deepEqual(summarize(input, true), { ...separate, events: 1 });
  assert.deepEqual(summarize(input, false), separate);
  assert.equal(JSON.stringify(input), before);
  assert.equal(summarize([], true).events, 0);
});

test('同时排除漏打卡和午餐未知的日期，保留已确认的零元通勤', () => {
  const { a, b, delta } = compare('全天班');
  assert.deepEqual([a.items.length, b.items.length], [3, 3]);
  assert.deepEqual([a.food, a.fare, b.food, b.fare], [2600, 600, 1900, 0]);
  assert.equal(delta, 1300);
});

test('两侧任一组不足三天均不输出差额', () => {
  assert.equal(compare('半天班').delta, null);
  assert.equal(compare('全天班', days.filter(([d]) => d !== '06.06')).delta, null);
  assert.equal(compare('全天班', []).delta, null);
});

test('七天计划按工作日对比，零食增加会抵消下午茶的节省', () => {
  assert.equal(result(1).net, 900);
  assert.deepEqual(result(7), { tea: 2400, snacks: -900, net: 1500, count: 5 });
  assert.deepEqual(result(7), result(5));
});
