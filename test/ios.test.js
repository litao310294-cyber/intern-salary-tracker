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
  for(const bad of [notice+'验证码123456','动态密码654321支出10元',notice.replace('0.10','0.00'),'您有一条消息','尾号1234卡当前余额8888.00元'])assert.equal(parse(bad,now),null);
});

test('all-bank and WeChat/Alipay notifications strip balance and parse cleanly',()=>{
  const ccb=parse('【建设银行】您尾号5678的储蓄卡'+dt+'消费支出人民币38.50元，活期余额12345.67元。',now);
  assert.equal(ccb.source,'ccb-push');assert.equal(ccb.tail,'5678');assert.equal(ccb.amount,3850);assert.equal(ccb.balance,null);assert.equal(ccb.kind,'debit');

  const icbc2=parse('中国工商银行：您尾号8899卡于'+dt+'网上银行支出(支付宝-瑞幸咖啡)19.90元，余额900.00元。',now);
  assert.equal(icbc2.source,'icbc-push');assert.equal(icbc2.tail,'8899');assert.equal(icbc2.amount,1990);assert.equal(icbc2.balance,null);assert.equal(icbc2.channel,'支付宝');

  const boc=parse('您的中国银行借记卡尾号3344于'+dt+'在美团支付快捷支付26.80元，可用余额520.00元',now);
  assert.equal(boc.source,'boc-push');assert.equal(boc.amount,2680);assert.equal(boc.channel,'美团支付');assert.equal(boc.balance,null);

  const wx=parse('微信支付：你已支付¥15.80元',now);
  assert.equal(wx.source,'wechat-push');assert.equal(wx.amount,1580);assert.equal(wx.tail,'');assert.equal(wx.channel,'微信支付');assert.equal(wx.kind,'debit');

  const ali=parse('支付宝：你向便利蜂付款12.50元',now);
  assert.equal(ali.source,'alipay-push');assert.equal(ali.amount,1250);assert.equal(ali.merchant,'便利蜂');assert.equal(ali.kind,'debit');

  const income=parse('【招商银行】您尾号1234的账户'+dt+'收入人民币5000.00元（代发工资），余额8000.00元',now);
  assert.equal(income.source,'cmb-push');assert.equal(income.amount,500000);assert.equal(income.kind,'transferIn');assert.equal(income.balance,null);

  const refund=parse('【平安银行】尾号6677卡'+dt+'退款人民币29.90元，余额100.00元',now);
  assert.equal(refund.source,'pingan-push');assert.equal(refund.amount,2990);assert.equal(refund.kind,'refund');assert.equal(refund.balance,null);

  // Strict anti-false-positive checks: points, health score, forest energy, coupons, pending bills,
  // AND promos/Digital RMB/loans/yields/installments that EXPLICITLY contain "元"!
  const falsePositives = [
    '支付宝：您有230积分待领取',
    '支付宝：恭喜获得230个会员积分，快去兑换',
    '支付宝：健康分已涨至2350分',
    '支付宝：今日步数8520步，可领230克能量',
    '支付宝：蚂蚁森林有320g能量待收取',
    '支付宝：你有一张满30减5优惠券待使用',
    '支付宝：花呗本月账单已出，待支付1200.00元，请及时支付',
    '支付宝：自动续费提醒，明天即将扣款15.00元',
    '支付宝：余额不足，支付15.00元失败',
    '支付宝：订单编号23098123，感谢使用',
    '微信支付：立减金2.00元即将过期，请尽快使用',
    '【支付宝】您获得了230积分',
    // Yuan-bearing promos / Digital RMB / loans / cashback / yields / unknown apps:
    '支付宝：使用数字人民币消费立减5元',
    '支付宝：你有20元数字人民币消费红包待领取',
    '支付宝：笔笔支付最高赢88元',
    '支付宝：刷脸支付立省3.50元',
    '支付宝：今日消费满20元即可瓜分百万现金',
    '支付宝：花呗分期付款享12期免息，首期仅需50元',
    '支付宝：本月已为您节省18.50元',
    '支付宝：昨日收益2.56元，七日年化2.1%',
    '中国工商银行：您有一笔50000元消费贷额度可申请',
    '招商银行：信用卡消费达标送100元刷卡金',
    '数字人民币：钱包支付立减10元体验金',
    '美团外卖：支付成功享15元神券',
    '顺丰速运：运费12.00元待支付'
  ];
  for (const fp of falsePositives) {
    assert.equal(parse(fp, now), null, 'Should reject false positive: ' + fp);
  }
  // Real payment with trailing points reward still parses ONLY the ¥5.00 payment, never 230!
  const withReward = parse('【支付宝】向商家付款成功，实付5.00元，同时获得230积分', now);
  assert.equal(withReward.source, 'alipay-push');assert.equal(withReward.amount, 500);
  const pureAli = parse('【支付宝】付款成功：已支付5.00元', now);
  assert.equal(pureAli.source, 'alipay-push');assert.equal(pureAli.amount, 500);
  // Real body-only Alipay/wallet notifications (including legacy v0.2 APK without 【支付宝】 prefix) MUST pass:
  const bodyOnly1 = parse('付款成功，你向便利蜂付款5.00元', now);
  assert.equal(bodyOnly1.amount, 500);assert.equal(bodyOnly1.kind, 'debit');
  const bodyOnly2 = parse('你有一笔支出，已从余额宝扣款5.00元', now);
  assert.equal(bodyOnly2.source, 'alipay-push');assert.equal(bodyOnly2.amount, 500);
  // Real bank debit involving Digital RMB wallet top-up with card tail & adjacent amount still parses accurately:
  const bankDcep = parse('中国工商银行：尾号1234卡'+dt+'支出(数字人民币兑出)10.00元，余额500.00元', now);
  assert.equal(bankDcep.source, 'icbc-push');assert.equal(bankDcep.amount, 1000);assert.equal(bankDcep.balance, null);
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

test('signed Cloudflare HTTPS relay enables device issuance and notice ingestion on HTTP origin', async t => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const crypto = require('node:crypto');
  const { createTrial } = require('../multiuser');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-ios-relay-'));
  const secret = 'relay-test-secret-0123456789abcdef';
  const server = createTrial({
    dir,
    keyFile: path.join(dir, 'trial.key'),
    iosRelay: { origin: 'https://ledger.crestkit.cn', secret }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const invite = fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim();
  const reg = await fetch(base + '/api/account/register', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'relayowner', password: 'ValidPassword123', invite })
  });
  const cookie = reg.headers.get('set-cookie').split(';')[0];
  const { user } = await reg.json();
  const issued = await fetch(base + '/api/ios/device', {
    method: 'POST',
    headers: { Origin: base, Cookie: cookie, 'X-Workspace': user.csrf, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'issue' })
  });
  assert.equal(issued.status, 200);
  const devData = await issued.json();
  assert.equal(devData.pushOrigin, 'https://ledger.crestkit.cn');
  assert.match(devData.device, /^xd1_[a-f0-9]{64}$/);

  const body = JSON.stringify({ device: devData.device, notice });
  const unsigned = await fetch(base + '/api/ios/notice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body
  });
  assert.equal(unsigned.status, 403);

  const ts = String(Date.now());
  const sig = crypto.createHmac('sha256', secret).update(ts + '.').update(body).digest('hex');
  const ok = await fetch(base + '/api/ios/notice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Relay-Timestamp': ts, 'X-Relay-Signature': sig },
    body
  });
  assert.equal(ok.status, 200);
  for(const amount of ['1.00','5.00']){
    const normalized='【支付宝】支出'+amount+'元';
    assert.equal(parse(normalized,Date.now()).amount,Number(amount)*100);
    const payload=JSON.stringify({device:devData.device,notice:normalized});
    const signature=crypto.createHmac('sha256',secret).update(ts+'.').update(payload).digest('hex');
    const response=await fetch(base+'/api/ios/notice',{method:'POST',headers:{'Content-Type':'application/json','X-Relay-Timestamp':ts,'X-Relay-Signature':signature},body:payload});
    assert.equal(response.status,200);
  }

  const st = await fetch(base + '/api/mail/status', {
    headers: { Origin: base, Cookie: cookie, 'X-Workspace': user.csrf, 'X-Salary-Mail': '1' }
  }).then(r => r.json());
  assert.equal(st.iosDevice.pushOrigin, 'https://ledger.crestkit.cn');
  assert.equal(st.entries.length, 3);
  assert.deepEqual(st.entries.map(x=>x.amount).sort((a,b)=>a-b),[10,100,500]);

  // Android DownloadManager sends HEAD + optional Range requests without Origin header
  const headRes = await fetch(base + '/ledger-android.apk?v=6', { method: 'HEAD' });
  assert.equal(headRes.status, 200);
  assert.match(headRes.headers.get('content-type') || '', /android\.package-archive/);
  assert.ok(Number(headRes.headers.get('content-length')) > 10000);
  const rangeRes = await fetch(base + '/ledger-android.apk?v=6', { headers: { Range: 'bytes=0-99' } });
  assert.equal(rangeRes.status, 206);
  assert.equal((await rangeRes.arrayBuffer()).byteLength, 100);
});
