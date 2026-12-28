'use strict';
// Offline only. No mailbox connection, workspace, logs of message fields, or writes.
// Input is a synthetic or redacted single-message fixture, never login information.
const {isNotice,isForwardedNotice,stripQuotes,parseNotice,SENDER,SUBJECT}=require('../mail/notice');
const {strict:assert}=require('node:assert');

function inspect({from,subject,text,received,expected={}}){
  if(![from,subject,text].every(s=>typeof s==='string' && s.trim()) || !Number.isFinite(Date.parse(received)))
    throw Error('fixture');
  const fields={from,subject};
  const clean=stripQuotes(text);
  const direct=isNotice(fields);
  const forwarded=!direct && isForwardedNotice(fields,clean);
  if(!direct&&!forwarded)return {route:'unrecognized'};
  const row=parseNotice(direct?text:clean,Date.parse(received));
  const tests={};
  for(const key of ['kind','date','time','exactTime','amount','balance','channel','merchant']){
    if(Object.hasOwn(expected,key)) tests[key]=row[key]===expected[key];
  }
  return {route:direct?'direct':'forwarded',kind:row.kind,checks:tests};
}

function baseline(){
  const base={from:SENDER,subject:SUBJECT,received:'2026-12-25T19:31:00+08:00'};
  const samples=[
    ['transfer','您账户1234于12月25日他行实时转入人民币1.00，余额51.00',{kind:'transferIn',amount:100,balance:5100}],
    ['wechat','您账户1234于12月25日12:08在财付通-微信支付-扫码付款快捷支付1.90元，余额49.10',{kind:'debit',time:'12:08',channel:'微信支付',amount:190,balance:4910}],
    ['alipay','您账户1234于12月25日19:29:33在支付宝-示例店快捷支付2.70元，余额46.40',{kind:'debit',exactTime:'19:29:33',channel:'支付宝',amount:270,balance:4640,merchant:'示例店'}]
  ];
  for(const [name,text,fields] of samples){
    const fixture={...base,text,expected:{date:'2026-12-25',...fields}};
    for(const route of ['direct','forwarded']){
      const result=inspect(route==='direct'?fixture:{...fixture,from:'fixture@qq.com',subject:'转发测试',text:'发件人: '+SENDER+'\n> '+text});
      assert.equal(result.route,route);
      assert(Object.values(result.checks).every(Boolean));
      console.log(name,route,'OK');
    }
  }
  const body=samples[0][1];
  assert.equal(inspect({...base,from:'bank@example.invalid',text:body}).route,'unrecognized');
  assert.equal(inspect({...base,subject:'月度账单',text:body}).route,'unrecognized');
  assert.equal(inspect({...base,text:'仅有余额，没有交易金额'}).kind,'pending');
  console.log('unknown sender, wrong subject, missing transaction OK');
}
if(require.main===module){
  if(process.argv[2]==='--sample'){
    try {
      const report=inspect(JSON.parse(require('node:fs').readFileSync(0,'utf8').replace(/^\uFEFF/,'')));
      console.log(JSON.stringify(report));
      if(!report.checks || !Object.keys(report.checks).length ||
          !Object.values(report.checks).every(Boolean) || report.kind==='pending')process.exitCode=1;
    }catch{
      console.error('样本格式错误。仅接受单条脱敏 JSON，须提供发件人、主题、正文和收件时间。');
      process.exitCode=2;
    }
  }else baseline();
}
module.exports={inspect};
