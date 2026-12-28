'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createPayroll} = require('../multi/payroll');
const plan = {action:'plan',mode:'monthly',week:[1,2,3,4,5],official:true,
  salary:800000,full:20000,half:10000,deduction:'fixed',rate:30000,divisor:0};
const leave = {action:'leave',start:'2026-12-04',end:'2026-12-07',paid:false,half:false};
const job = {action:'job',date:'2026-12-26',name:'课',unit:'节',quantity:300,rate:15000};
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'salary-pay-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  const store=createPayroll(dir);
  const input={settings:{fullDayWage:200,halfDayWage:100},records:{},entries:[]};
  const run=(body,m='2026-12')=>store.run(m,body?{revision:store.read().revision,...body}:undefined,input);
  return {run,input};
}
test('monthly salary needs no punches, paid and unpaid leave skip weekends and reject overlaps',t=>{
  const {run}=fixture(t);
  assert.equal(run(plan).expected,800000);
  assert.equal(run(leave).expected,740000);
  assert.throws(()=>run(leave),/重复/);
  assert.throws(()=>run({...leave,start:'2026-12-12',end:'2026-12-13'}),/休息日/);
  const paid=run({...leave,start:'2026-12-08',end:'2026-12-08',paid:true});
  assert.equal(paid.expected,740000);
  assert.equal(run({...leave,start:'2026-12-09',end:'2026-12-09',half:true}).expected,725000);
  assert.equal(run({action:'remove',list:'leaves',id:paid.leaves[0].id}).expected,785000);
  assert.throws(()=>run({...leave,start:'2026-12-31',end:'2027-01-01'}),/同一月份/);
});
test('holiday, weekend makeup, custom schedule and leap year',t=>{
  const {run}=fixture(t);
  const get=(m,d)=>run(null,m).days[d-1].work;
  run(plan,'2026-01');
  assert.equal(get('2026-01',1),false);
  assert.equal(get('2026-01',4),true);
  assert.equal(get('2027-01',31),true);
  assert.equal(get('2027-02',5),false);
  assert.equal(run(null,'2028-02').days.length,29);
  assert.equal(run({...leave,start:'2026-01-01',end:'2026-01-04'},'2026-01').deducted,30000);
  assert.equal(run({action:'schedule',date:'2026-01-04',kind:'rest'},'2026-01').deducted,0);
  assert.equal(run({action:'schedule',date:'2026-01-04',kind:'auto'},'2026-01').deducted,30000);
  run({...plan,official:false,week:[2,4]},'2027-02');
  assert.equal(get('2027-02',9),true);
  assert.equal(get('2027-02',14),false);
});
for(const [deduction,cost] of [['scheduled',69565],['divisor',80000],['manual',5099]]) {
  test('unpaid leave policy '+deduction,t=>{
    const {run}=fixture(t);
    run({...plan,deduction,divisor:2000});
    const result=run({...leave,amount:5099});
    assert.equal(result.deducted,cost);
    assert.equal(result.workdays,23);
  });
}
test('daily rate uses saved punches and extras, monthly mode ignores them, no retroactive change',t=>{
  const {run,input}=fixture(t);
  input.records={'2026-12-04':{am:true,pm:true},'2026-12-07':{pm:true,extraAmount:1.75}};
  assert.equal(run().expected,30175);
  assert.equal(run(plan).expected,800000);
  assert.equal(run({...plan,salary:900000},'2027-01').expected,900000);
  assert.equal(run().expected,800000);
  assert.equal(run(null,'2027-02').expected,900000);
});
test('same day several jobs, quantity hundredths, edit and delete, monthly plus side job',t=>{
  const {run}=fixture(t);
  run({...plan,mode:'piece'});
  const one=run(job).jobs[0];
  assert.equal(run({...job,name:'稿件',rate:12345,quantity:150}).expected,63518);
  assert.equal(run({...job,id:one.id,quantity:100}).expected,33518);
  assert.equal(run({action:'remove',list:'jobs',id:one.id}).expected,18518);
  assert.equal(run(plan).expected,818518);
  assert.throws(()=>run({...job,quantity:0}),/工作量/);
  assert.throws(()=>run({...job,date:'2026-12-32'}),/日期/);
});
test('cash, partial bank receipts, cross-month allocation, no reuse or changes to bank records',t=>{
  const {run,input}=fixture(t);
  input.entries=[{id:'bank-in',amount:50000,kind:'transferIn',date:'2027-01-03'},
    {id:'refund',amount:5000,kind:'refund',date:'2027-01-04'}];
  const original=structuredClone(input);
  run({...plan,mode:'piece'});
  const target=run(job).jobs[0].id;
  const r={action:'receipt',amount:30000,target,source:'bank-in'};
  const a=run(r);
  assert.equal(a.difference,15000);
  assert.equal(a.available[0].left,20000);
  assert.equal(a.available.length,1);
  assert.throws(()=>run(r),/额度/);
  assert.throws(()=>run({...r,source:'refund',amount:1}),/额度/);
  assert.equal(run({...r,source:'',date:'2027-01-04',amount:15000}).difference,0);
  assert.throws(()=>run({action:'remove',list:'jobs',id:target}),/收款/);
  assert.equal(run(null,'2027-01').available[0].left,20000);
  assert.equal(run({action:'remove',list:'receipts',id:a.receipts[0].id}).available[0].left,50000);
  assert.deepEqual(input,original);
});
test('reject invalid inputs, stale revisions and duplicate submissions',t=>{
  const {run}=fixture(t);
  run(plan);
  assert.throws(()=>run({...job,revision:0}),/刷新/);
  assert.throws(()=>run({...plan,salary:1.23}),/金额/);
  assert.throws(()=>run(null,'2026-13'),/月份/);
  assert.throws(()=>run({...job,name:' '}),/名称/);
  assert.equal(run().revision,1);
});

test('六种独立收入与主业合计，小时小数、提成百分比和历史单价',t=>{
 const {run}=fixture(t);
 run(plan);
 const cases=[
 ['monthly',100000,100,100000],['daily',22000,50,11000],['piece',15000,300,45000],
 ['hourly',2550,250,6375],['commission',300,12000000,360000],['project',200000,50,100000]];
 let expected=800000;
 for (const [kind,rate,quantity,total] of cases){
   const payload={action:'source',name:kind,kind,rate,unit:'单'};
   const s=run(payload).incomeSources.at(-1);
   const b={action:'earn',date:job.date,id:s.id,quantity};
   const out=run(b);expected+=total;
   assert.equal(out.expected,expected);
   assert.equal(out.received,0);
   assert.equal(out.jobs.at(-1).total,total);
   if(kind==='monthly')assert.throws(()=>run(b));
   if(kind==='hourly')assert.throws(()=>run({...b,quantity:2300}));
   assert.equal(run({...payload,id:s.id,rate:rate+1}).expected,expected);
 }
 assert.throws(()=>run({action:'source',kind:'commission',name:'A',rate:10001}));
 const state=run(), id=state.incomeSources.at(-1).id;
 assert.equal(run({action:'archiveSource',id}).expected,expected);
 assert.throws(()=>run({action:'earn',date:job.date,id,quantity:100}));
});
