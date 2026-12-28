'use strict';
const defaults = {
  enabled:true, perMinute:3, dailyCalls:20, dailyTokens:30000,
  userDay:0.2, siteDay:5, siteMonth:100, input:10, output:40, backupInput:10, backupOutput:40
};
const dateKey = now => new Date(now + 8*3600000).toISOString().slice(0,10);
const money = value => Math.round(value*1e6);
const hardStop = '今日在线 AI 服务已达上限，请稍后再试或联系客服。记账、打卡和本地查询仍可使用。';
const slow = '操作较频繁，请稍后再试。';
class BudgetStop extends Error {}
function usageOf(data, fallback) {
  const u=data?.usage || data?.usageMetadata;
  const input=u?.prompt_tokens ?? u?.promptTokenCount;
  const output=u?.completion_tokens ?? u?.candidatesTokenCount;
  const total=u?.total_tokens ?? u?.totalTokenCount;
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
  if (!valid(input) || !input || !valid(output)) return {...fallback,estimated:1};
  return {input,output:Math.max(output,valid(total)?total-input:0),estimated:0};
}
function createMeter(db, transaction, clock=Date.now) {
  const q=sql=>db.prepare(sql);
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_settings (id INTEGER PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ai_paused (owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS ai_custom (owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, factor REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS ai_usage (
      id INTEGER PRIMARY KEY, owner TEXT NOT NULL, stamp INTEGER NOT NULL, day TEXT NOT NULL,
      model TEXT NOT NULL, purpose TEXT NOT NULL, status TEXT NOT NULL, estimated INTEGER NOT NULL,
      input INTEGER NOT NULL, output INTEGER NOT NULL, micros INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ai_day ON ai_usage(day,owner);
    CREATE INDEX IF NOT EXISTS ai_owner ON ai_usage(owner,stamp);
  `);
  const settings=()=>({...defaults,...JSON.parse(q('SELECT value FROM ai_settings WHERE id=1').get()?.value||'{}')});
  function configure(v) {
    const next={};
    for(const k of Object.keys(defaults)){
      const n=v?.[k];
      if(k==='enabled' ? typeof n!=='boolean' :
        !Number.isFinite(n)||n<=0||n>1e6||(['dailyTokens','dailyCalls','perMinute'].includes(k)&&!Number.isInteger(n))) return false;
      next[k]=n;
    }
    next.route=v.route??'auto';
    if(!['auto','primary','backup'].includes(next.route)) return false;
    q('INSERT OR REPLACE INTO ai_settings VALUES (1,?)').run(JSON.stringify(next));
    return true;
  }
  function multiplier(id,factor) {
    if(![0.5,1,2,5].includes(factor) || !q('SELECT 1 FROM users WHERE id=? AND guest=0').get(id)) return false;
    q('INSERT OR REPLACE INTO ai_custom VALUES(?,?)').run(id,factor);
    return true;
  }
  function pause(id,on) {
    if(!q('SELECT 1 FROM users WHERE id=? AND guest=0').get(id))return false;
    q(on?'INSERT OR IGNORE INTO ai_paused VALUES (?)':'DELETE FROM ai_paused WHERE owner=?').run(id);
    return true;
  }
  const paused=id=>!!q('SELECT 1 FROM ai_paused WHERE owner=?').get(id);
  function totals(day) {
    return q(`SELECT sum(micros) AS monthCost,coalesce(sum(micros) FILTER(WHERE day=?),0) AS dayCost,
      count(*) FILTER(WHERE day=?) AS calls FROM ai_usage WHERE day>=? AND day<=?`).get(day,day,day.slice(0,7)+'-01',day);
  }
  function reserve(owner,model,purpose,backup,prompt) {
    return transaction(()=>{
      const now=clock(), day=dateKey(now), s=settings();
      if(!s.enabled || paused(owner)) throw new BudgetStop('在线 AI 服务暂时停用，请联系客服。本地功能仍可用。');
      if((s.route==='primary'&&backup)||(s.route==='backup'&&!backup))throw new BudgetStop('模型设置已变更，请重试。');
      const factor=q('SELECT factor FROM ai_custom WHERE owner=?').get(owner)?.factor??1;
      const inputRate=backup?s.backupInput:s.input, outputRate=backup?s.backupOutput:s.output;
      const price=({input,output})=>Math.ceil(input*inputRate+output*outputRate);
      // Upper estimate with framing overhead. Keep ambiguous timeouts reserved.
      const held={input:Buffer.byteLength(JSON.stringify(prompt),'utf8')+256,output:480};
      const cost=price(held);
      const stats=q(`SELECT count(*) AS calls,coalesce(sum(input+output),0) AS tokens,coalesce(sum(micros),0) AS spent
        FROM ai_usage WHERE owner=? AND day=?`).get(owner,day);
      const site=totals(day);
      if(stats.calls>=Math.max(1,Math.floor(s.dailyCalls*factor)) || stats.tokens+held.input+held.output>s.dailyTokens*factor ||
        stats.spent+cost>money(s.userDay*factor) || site.dayCost+cost>money(s.siteDay) ||
        (site.monthCost||0)+cost>money(s.siteMonth)) throw new BudgetStop(hardStop);
      const recent=q("SELECT count(*) AS n, max(status='pending') AS inflight FROM ai_usage WHERE owner=? AND stamp>?").get(owner,now-60000);
      if(recent.inflight || recent.n>=s.perMinute) throw new BudgetStop(slow);
      const id=q("INSERT INTO ai_usage(owner,stamp,day,model,purpose,status,estimated,input,output,micros) VALUES(?,?,?,?,?,'pending',1,?,?,?)")
        .run(owner,now,day,model,purpose,held.input,held.output,cost).lastInsertRowid;
      return (data,ok)=>{
        const used=usageOf(data,held);
        q("UPDATE ai_usage SET input=?,output=?,micros=?,estimated=?,status=? WHERE id=? AND status='pending'")
          .run(used.input,used.output,price(used),used.estimated,ok?'ok':'failed',id);
      };
    });
  }
  function report(){
    const now=clock(), day=dateKey(now);
    return {day,settings:settings(),...totals(day),
      active:q('SELECT count(*) AS n FROM (SELECT DISTINCT owner FROM sessions WHERE lastSeenAt>? AND expiresAt>?)').get(now-86400000,now).n,
      factors:Object.fromEntries(q('SELECT owner,factor FROM ai_custom').all().map(x=>[x.owner,x.factor])),
      paused:q('SELECT owner FROM ai_paused').all().map(x=>x.owner),
      usage:q(`SELECT owner,count(*) calls,sum(input) input,sum(output) output,sum(micros) cost,
        sum(estimated) estimates,sum(status='failed') failures,max(stamp) last FROM ai_usage WHERE day=? GROUP BY owner ORDER BY cost DESC`).all(day),
      models:q(`SELECT model,purpose,count(*) calls,sum(micros) cost FROM ai_usage WHERE day=? GROUP BY model,purpose`).all(day)};
  }
  return {reserve,configure,report,pause,multiplier,route:()=>settings().route};
}
module.exports={createMeter,BudgetStop,defaults};
