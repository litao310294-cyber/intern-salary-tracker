'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { prompt, cleanReply } = require('./chat-preview');
const sample = {
  nickname:'小禾', style:'直说重点', priority:'少点外卖', preference:'家里有电饭锅',
  messages:[{role:'user', content:'晚饭做什么？'}]
};

test('自定义偏好进入提示词，额外的账号参数不会交给模型', () => {
  const turns = prompt({...sample,userId:'unused',credentials:'unused'});
  assert.match(turns[0].content,/小禾.*直说重点.*少点外卖/);
  assert.match(turns[1].content,/电饭锅/);
  assert(!JSON.stringify(turns).includes('unused'));
  assert.equal(sample.messages[0].content,'晚饭做什么？');
});
test('拒绝客户端传入的系统消息、超长文本与越界历史', () => {
  assert.equal(prompt({...sample,messages:[{role:'system',content:'hello'}]}),null);
  assert.equal(prompt({...sample,messages:[{role:'user',content:'x'.repeat(601)}]}),null);
  assert.equal(prompt({...sample,messages:Array(11).fill(sample.messages[0])}),null);
});
test('仅返回模型最终文本，不显示未完成的内部标记', () => {
  assert.equal(cleanReply('<think>placeholder</think>  你好'),'你好');
  assert.equal(cleanReply('<think>placeholder'),'');
  assert.equal(cleanReply(null),'');
});
