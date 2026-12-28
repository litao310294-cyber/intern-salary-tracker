'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseAbcPush}=require('../mail/abc-push');
const sample='您尾号为 0001 的农行借记卡于12月28日 15:29 发生一笔支出 0.10 元，详情请点击';
const at=Date.parse('2026-12-28T15:31:00+08:00');
test('农行推送仅生成待核对出账，不推断充值用途或支付平台',()=>{
  assert.deepEqual(parseAbcPush(sample,at),{source:'abc-push',tail:'0001',date:'2026-12-28',time:'15:29',amount:10,direction:'out',needsReview:true});
  assert.equal(parseAbcPush(sample.replace('15:29','15：30'),at).time,'15:30');
});
test('不把余额、失败、截断、拼接、无效时间或未验证的收入格式当成扣款',()=>{
  for(const change of ['余额','收入','支出失败'])assert.equal(parseAbcPush(sample.replace('支出',change),at),null);
  for(const text of [sample+sample,sample.slice(0,-5),sample.replace('0.10','0.001'),sample.replace('15:29','25:29'),sample.replace('12月28','2月30'),sample.replace('0.10','0.00')])assert.equal(parseAbcPush(text,at),null);
});
test('跨年按北京时间归属交易日',()=>{
  assert.equal(parseAbcPush(sample.replace('28日','31日'),Date.parse('2027-01-01T00:02:00+08:00')).date,'2026-12-31');
});