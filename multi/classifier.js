'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const M = require('../public/money');
const {signature,period} = require('./habits');

function describe(x) {
  // Only structured transaction fields, never notes, email bodies or account identifiers.
  const clean = value => String(value || '').normalize('NFKC')
    .replace(/https?:\/\/\S+|\S+@\S+|[A-Za-z0-9_-]{12,}|\d(?:[\s*-]?\d){3,}/gi,' ')
    .replace(/(?:付款人|收款人|付方|收方|尾号|账户|卡号|订单号|流水号|交易单号).*/g,'')
    .replace(/微信支付|支付宝|财付通|银联|扫二维码付款|扫码付款|扫码支付|二维码收款|快捷支付|网络支付|付款码支付|特约商户|商户消费|导入记录/g,' ')
    .replace(/^[\s\-:*.]+|[\s\-:*.]+$/g,'').slice(0,32);
  const parts = [...new Set([x.merchant,x.product,x.label].map(clean))]
    .filter(s=>/[a-z\u4e00-\u9fff]{2}/i.test(s) && !/^(?:个人|支付|微信|零钱|收款码|付款|收款|二维码|商户|消费|支出|其他|未知|无备注|交易|转账|扫码|刷卡|银行卡|付款码|无商户信息)$/.test(s));
  if (!parts.length) return;
  const hour = /^\d\d?:/.test(x.time || '') ? Number(x.time.split(':')[0]) : null;
  return [parts.join(' ').slice(0,48), Math.round(x.amount/100),hour];
}

function createClassifier(dir) {
  const file = path.join(dir,'classification-cache.json');
  let cache, active = false;
  function list(data) {
    if (!data.scope.batchAI) return [];
    if (!cache) cache = new Map(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : []);
    const blocked = new Set([...data.duplicates.flat(), ...data.issues.map(x=>x.id), ...data.hints.map(x=>x.id)]);
    const stats = data.aiMemory = {accepted:0, corrected:0, reused:0};
    const history = new Map(), hints = [], rows = [];
    const valid = code => code !== 'unknown' && M.isPurchaseCode(code);

    // Rebuild from this account's current ledger. No secondary prediction is
    // persisted or allowed back into the evidence, even across restarts.
    let day, waiting = [];
    for (let i=data.entries.length-1; i>=0; i--) {
      const x=data.entries[i];
      if (x.kind !== 'debit' || x.skipLearning || x.reviewed || !x.date || x.parts ||
          x.to || x.original || x.pair || x.receipt || blocked.has(x.id) ||
          !Number.isSafeInteger(x.amount) || x.amount<=0) continue;
      if (day !== x.date) {
        for (const {pattern,confirmed,code,fromAI} of waiting) {
          if (!history.has(pattern)) history.set(pattern,{manual:new Set(),model:new Set(),fromAI:false});
          const source=history.get(pattern);
          if (fromAI) source.fromAI=true;
          (confirmed ? source.manual : source.model).add(code);
        }
        waiting=[];
        day=x.date;
      }
      const values=describe(x);
      if (!values) continue;
      const key=crypto.createHash('sha256').update(JSON.stringify([x.id,values])).digest('hex');
      const direct=cache.get(key);
      const shop=data.autoClassify !== false && signature(x);
      const slot=period(x);
      const pattern=shop && JSON.stringify([shop,x.amount,slot]);
      if (x.confirmed) {
        if (valid(direct)) stats[direct===x.override ? 'accepted' : 'corrected']++;
        if (pattern) waiting.push({pattern,confirmed:true,code:x.override,fromAI:valid(direct)});
        continue;
      }
      if (x.categoryReview || x.learned || M.classify(x).code !== 'unknown') continue;
      const prior=pattern && history.get(pattern);
      if (pattern && valid(direct)) waiting.push({pattern,confirmed:false,code:direct,fromAI:true});
      const manual=prior?.manual;
      const model=prior?.model;
      const learned=manual?.size ? manual : model;
      // Confirmed corrections beat cached model guesses. Conflicting
      // evidence is intentionally left for manual review.
      if (learned?.size>1 || (!manual?.size && valid(direct) && model?.size && !model.has(direct))) {
        x.categoryReview='相似交易的分类不一致，请选择用途。';
        continue;
      }
      const priorCode=learned?.values().next().value;
      if (manual?.size && !valid(priorCode)) continue;
      const reuse=valid(priorCode) && (slot || !/^food:(breakfast|lunch|dinner)$/.test(priorCode)) &&
        (manual?.size || !cache.has(key));
      if (reuse) {
        hints.push({id:x.id,type:'learn',code:priorCode,source:manual?.size?'confirmed':'ai-memory',
          reason:manual?.size?'你之前确认过同类消费 · 请核对':'沿用上次 AI 建议 · 待确认'});
        if (!cache.has(key) && prior.fromAI) stats.reused++;
      } else if (valid(direct)) {
        hints.push({id:x.id,type:'learn',code:direct,source:'ai',reason:'AI 建议 · 请确认'});
      } else if (!cache.has(key)) rows.push({key,values});
    }
    data.hints.push(...hints.reverse());
    return rows.reverse().slice(0,10);
  }
  async function run(data,body,agent,userId) {
    if (!data.scope.batchAI || (body.auto && !data.scope.autoBatch))
      return {status:403,data:{error:'请先授权 AI 分类'}};
    if (active || body.revision !== data.revision)
      return {status:409,data:{error:'账本已更新或正在分类，请稍后刷新'}};
    const rows = list(data);
    if (!rows.length || (body.auto && rows.length !== 10) ||
        JSON.stringify(body.keys) !== JSON.stringify(rows.map(r=>r.key)))
      return {status:409,data:{error:'待分类记录已变化，请刷新后重试'}};
    active = true;
    try {
      const result = await agent.classify(userId,rows.map(r=>r.values));
      if (result.status !== 200) return result;
      const codes = result.data.codes;
      if (!Array.isArray(codes) || codes.length !== rows.length || !codes.every(c=>M.isPurchaseCode(c)))
        return {status:502,data:{error:'模型未返回有效分类，请手动核对'}};
      const next = new Map(cache);
      rows.forEach((r,i)=>next.set(r.key,codes[i]));
      const saved = [...next].slice(-30000);
      fs.writeFileSync(file+'.tmp',JSON.stringify(saved),{mode:0o600});
      fs.renameSync(file+'.tmp',file);
      cache = new Map(saved);
      return {status:200,data:{count:codes.filter(c=>c !== 'unknown').length}};
    } finally { active=false; }
  }
  return {list,run};
}
module.exports = {createClassifier};
