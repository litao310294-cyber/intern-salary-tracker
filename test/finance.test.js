'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path');
const M=require('../public/money'),C=require('../public/finance-core');
const {createAgent}=require('../multi/agent');
const {createFinance}=require('../multi/finance');
const {calendarView}=require('../multi/payroll');
test('订阅候选需相邻两月同额，已设置不再提示，保留导入时间',()=>{
 const a={date:'2026-01-31',kind:'debit',amount:3000,label:'视频月费'};
 const b={...a,date:'2026-02-28'};
 assert.deepEqual(C.recurring([a,b],[]),[b]);
 assert.deepEqual(C.recurring([a,b],[{name:a.label,amount:a.amount}]),[]);
 assert.deepEqual(C.recurring([a,{...b,amount:3001}],[]),[]);
 assert.equal(C.parseCSV('交易时间,交易对方,金额(元),收/支,交易类型,交易单号\n2026-02-28 17:55:03,午餐,18,支出,消费,123','ali').rows[0].time,'17:55:03');
});
test('发薪日当天以次月发薪日为预算终点',()=>{
 const r=C.report({entries:[],ledger:[],accounts:[{balance:28000}],today:'2026-02-05',payday:5,bills:[],goals:[],reserve:0});
 assert.equal(r.days,28);assert.equal(r.cap,1000);
});
const date=M.localTime(Date.now()).slice(0,10);
const expense={type:'expense',label:'午餐',amount:1800,category:'food:lunch',date,account:'cash'};
function fixture(t,bank=[]){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finance-local-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=createFinance(dir);
 let revision=0;
 return (b,payout)=>{
  const v=store.run(b?{revision,...b}:undefined,bank,payout);revision=v.revision;return v;
 };
}
test('排除内部转账，净支出冲减退款，原始银行收入保留',()=>{
 const a=[{kind:'credit',label:'工资',amount:500000,date},{kind:'debit',amount:200000,date},{kind:'transferIn',amount:100000,date,override:'transfer'}];
 assert.equal(M.summarize(a).incoming,600000);
 assert.equal(M.monthlyTrend(a,1).months[0].savingsRate,60);
 assert.equal(M.goalSummary({entries:a}).saved,3000);
 a.push({kind:'refund',date,amount:1800});
 assert.equal(M.goalSummary({entries:a}).saved,3018);
});
test('未配置时收入簿继承月薪、课时和非对半日薪，模型遵守半天工资与授权',()=>{
 const s={plans:{},leaves:[],overrides:{},jobs:[],receipts:[]};
 const ctx={settings:{payMode:'monthly',monthlyWage:8000,fullDayWage:200,halfDayWage:120},records:{}};
 const val=()=>calendarView(s,date.slice(0,7),ctx).expected;
 assert.equal(val(),800000);
 ctx.settings.payMode='per_session';ctx.records[date]={sessions:[{amount:150},{amount:150}]};
 assert.equal(val(),30000);
 ctx.settings.payMode='daily';ctx.records[date]={am:true};assert.equal(val(),12000);
 const agent=createAgent({env:{}});
 assert.match(agent.buildContextSummary(ctx),/120.00/);
 const msg=agent.buildContextSummary({...ctx,scope:{summary:true},ledger:{entries:[{kind:'debit',amount:100,date,tail:'1111',balance:666600,merchant:'测试私有商户'}]}});
 assert.doesNotMatch(msg,/测试私有商户|6666|120.00/);
});
test('账户划转守恒，重复请求与过度分配被拒绝',t=>{
 const send=fixture(t);
 const move={type:'move',amount:2000,label:'划转',date,account:'cash',to:'ali'};
 const d=send({action:'add',rows:[move]});
 assert.equal(d.accounts.reduce((n,a)=>n+a.balance,0),0);
 assert.equal(M.summarize(d.ledger).spent,0);
 assert.throws(()=>send({action:'add',rows:[move],revision:0}));
 const g=send({action:'goal',name:'旅游',target:80000}).goals[0];
 assert.throws(()=>send({action:'save',id:g.id,saved:1000}));
});
test('多笔快捷记账、拆分、归组、退款限额、撤销',t=>{
 const send=fixture(t);
 const rows=C.quick('午餐18，打车26','cash',date);
 const entries=send({action:'add',rows}).entries;
 const id=entries.find(x=>x.amount===1800).id;
 const parts=[{category:'food',amount:1300},{category:'shopping',amount:500}];
 assert.equal(M.summarize(send({action:'edit',id,parts}).ledger).spent,4400);
 assert.equal(send({action:'group',ids:entries.map(x=>x.id),name:'出行'}).entries[0].group,'出行');
 const refund={...expense,type:'refund',original:id,amount:1000};
 assert.equal(M.summarize(send({action:'add',rows:[refund]}).ledger).netSpent,3400);
 assert.throws(()=>send({action:'add',rows:[refund]}));
 assert.equal(M.summarize(send({action:'undo'}).ledger).netSpent,4400);
});
test('虚构微信支付宝 CSV，去重、转账过滤和手自动核对',t=>{
 const send=fixture(t,[{kind:'debit',date,amount:1800,id:'bank'}]);
 for(const account of ['ali','wechat']){
 const data=C.parseCSV('说明\n交易时间,交易对方,金额(元),收/支,交易类型,交易单号\n'+date+',午餐,18,支出,消费,'+account+'123\n'+date+',甲,50,支出,转账,p','cash');
 assert.equal(data.skipped,1);
 const b={action:'add',rows:data.rows};
 assert(send(b).duplicates.length>0);
 assert.throws(()=>send(b),/重复/);
 }
});
test('收入簿现金映射不重复增加银行到账，预留资金按月末计算',t=>{
 const send=fixture(t);
 const d=send(undefined,[{id:'p',target:'base',date,amount:80000},{source:'bank',amount:20000}]);
 const r=C.report({...d,today:'2026-02-26',payday:5,bills:[{day:31,amount:10000}]});
 assert.equal(r.free,70000);assert.equal(r.days,7);assert.equal(r.cap,10000);
});
