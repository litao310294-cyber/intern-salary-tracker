'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {devices,parse}=require('../multi/ios');
const now=Date.now();
const d=new Date(now+28800000).toISOString();
const dt=d.slice(5,7)+'月'+d.slice(8,10)+'日'+d.slice(11,16);
const notice='您尾号为1234的农行借记卡于'+dt+'发生一笔支出0.10元，详情请点击';
test('strict iOS examples separate time, cents and wallet funding',()=>{
  const abc=parse(notice,now);
  assert.equal(abc.amount,10);assert.equal(abc.time,d.slice(11,16));assert.equal(abc.channel,'');
  const card=parse('尾号4321卡'+dt+'支出(充值财付通-微信零钱充值账户)0.10元。请点击查看详情。',now);
  assert.equal(card.kind,'transferOut');assert.equal(card.amount,10);
  const cmb=parse('您账户1234于'+dt+'在财付通快捷支付20.01元',now);
  assert.equal(cmb.channel,'财付通');assert.equal(cmb.amount,2001);
  for(const bad of [notice+'验证码123456',notice+'余额1元',notice.replace('支出','收入'),notice.replace('0.10','0.00'),'您有一条消息'])assert.equal(parse(bad,now),null);
});
test('device can only ingest for owner, rejects invalid, expired, revoked and disabled',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,guest INTEGER,disabled INTEGER);INSERT INTO users VALUES('u',0,0),('b',0,0)");
  const ios=devices(db);
  const store=new Map();
  const work=({id})=>({ingestNotice({key,parsed}){
    assert.equal(id,'u');assert.equal(parsed.amount,10);
    const exists=store.has(key);store.set(key,parsed);return {status:exists?'duplicate':'added'};
  }});
  const payload={device:ios.issue('u').device,notice};
  assert.equal(ios.accept(payload,work,now),200);assert.equal(ios.accept(payload,work,now),200);
  assert.equal(store.size,1);assert.deepEqual(ios.status('b'),{});
  assert.equal(ios.accept({...payload,notice:'验证码'},work,now),422);
  assert.equal(ios.accept({...payload,device:'PREVIEW'},work,now),401);
  assert.equal(ios.accept(payload,work,now+91*86400000),401);
  db.exec("UPDATE users SET disabled=1 WHERE id='u'");
  assert.equal(ios.accept(payload,work,now),401);
  db.exec("UPDATE users SET disabled=0 WHERE id='u'");
  ios.revoke('u');assert.equal(ios.accept(payload,work,now),401);
  db.close();
});
