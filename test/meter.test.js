'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createMeter,defaults,BudgetStop}=require('../multi/meter');
const {createAgent}=require('../multi/agent');
function setup(t,opts={}) {
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,guest INT);INSERT INTO users VALUES('a',0),('b',0);CREATE TABLE sessions(owner TEXT,lastSeenAt INT,expiresAt INT)");
 t.after(()=>db.close());
 let now=Date.parse('2026-01-30T15:59:00Z');
 const meter=createMeter(db,fn=>fn(),()=>now);
 assert(meter.configure({...defaults,...opts}));
 const hold=(id='a')=>meter.reserve(id,'test','账务',false,['abc']);
 return {meter,hold,tick:n=>now+=n};
}
test('并发、跨账号预算、用量结算与北京时间重置',t=>{
 const {hold,tick,meter}=setup(t,{siteDay:0.03,siteMonth:0.04});
 const done=hold();
 assert.throws(()=>hold(),BudgetStop);
 assert.throws(()=>hold('b'),BudgetStop);
 done({usage:{prompt_tokens:100,completion_tokens:100,total_tokens:200}},true);
 assert.equal(meter.report().dayCost,5000);
 hold('b')(null,false);
 tick(60001);
 assert.equal(meter.report().dayCost,0);
 assert.throws(()=>hold(),BudgetStop);
 tick(86400000); hold();
});
test('限制逐次生效、分钟与日上限、停用及用量异常',t=>{
 const {hold,tick,meter}=setup(t,{perMinute:1,dailyCalls:2});
 tick(60000); // start a fresh Beijing day before testing the minute window
 hold()({usageMetadata:{promptTokenCount:20,candidatesTokenCount:30,totalTokenCount:80}},true);
 assert.equal(meter.report().usage[0].output,60);
 assert.throws(()=>hold(),BudgetStop);
 tick(30000);meter.pause('b',true);
 assert.throws(()=>hold('b'),BudgetStop);
 tick(31000);hold()(null,true);tick(61000);
 assert.throws(()=>hold(),BudgetStop);
 assert(!meter.configure({...defaults,input:0}));
 for(const v of [{dailyTokens:20},{userDay:0.001},{enabled:false}]){
   meter.configure({...defaults,...v});assert.throws(()=>hold(),BudgetStop);
 }
});
test('主备调用独立预留，超限不发第二次请求',async t=>{
 const {meter}=setup(t,{dailyCalls:1});
 let n=0;
 const agent=createAgent({meter,env:{AGENT_API_KEY:'test'},fetchImpl:async()=>{n++;throw Error('timeout')}});
 const out=await agent.chat({userId:'a',message:'本月消费分析',context:{settings:{},ledger:{entries:[]},records:{}}});
 assert.equal(out.status,429);assert.equal(n,1);assert.equal(meter.report().usage[0].failures,1);
 assert(!JSON.stringify(meter.report()).includes('本月消费分析'));
});
test('独立额度倍数仍受总额限制，备用模型按独立单价，普通任务不调用',async t=>{
 const {meter}=setup(t,{userDay:0.01});
 meter.configure({...defaults,route:'backup',backupInput:5,backupOutput:15,userDay:0.01,siteDay:0.05});
 assert(meter.multiplier('a',5));
 assert(!meter.multiplier('b',999));
 const calls=[];
 const agent=createAgent({meter,env:{AGENT_API_KEY:'test-only'},fetchImpl:async url=>{
  calls.push(url);
  return {ok:true,json:async()=>({usageMetadata:{promptTokenCount:100,candidatesTokenCount:100},candidates:[{content:{parts:[{text:'ok'}]}}]})};
 }});
 const send=message=>agent.chat({userId:'a',message,context:{records:{},settings:{},ledger:{entries:[]}}});
 await send('帮我写论文');
 assert.equal(calls.length,0);
 assert.equal((await send('分析消费趋势')).status,200);
 assert.equal(calls.length,1);
 assert(calls[0].includes('generateContent'));
 assert.equal(meter.report().dayCost,2000);
});