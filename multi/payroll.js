'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const holidays = require('../public/calendar');
const Money = require('../public/money');
class InputError extends Error {}
function check(ok, msg = '请检查填写内容') { if (!ok) throw new InputError(msg); }
const validMonth = m => typeof m === 'string' && /^20\d\d-(0[1-9]|1[012])$/.test(m);
function money(value, positive = false) {
  check(Number.isSafeInteger(value) && value >= (positive ? 1 : 0) && value <= 1e10, '金额超出范围');
  return value;
}
function text(s, size = 40) {
  check(typeof s === 'string' && s.trim() && s.trim().length <= size, '请填写有效名称');
  return s.trim();
}
function daysOf(month, profile, overrides) {
  const start = new Date(month+'-01T00:00:00Z');
  const rows = [];
  for (let i = 1; i <= 31; i++) {
    start.setUTCDate(i);
    const date = start.toISOString().slice(0,10);
    if (!date.startsWith(month)) break;
    const weekday = start.getUTCDay();
    const h = profile.official && holidays[date];
    const base = h ? h.type === 'work' : profile.week.includes(weekday);
    const manual = overrides[date];
    const work = manual === undefined ? base : manual;
    const reason = manual !== undefined ? '自定' : h ? h.label : '';
    rows.push({ date, weekday, work, reason, manual:manual !== undefined });
  }
  return rows;
}
function profileFor(state, month, settings) {
  const since = Object.keys(state.plans).filter(m => m <= month).sort().pop();
  if (since) return {since, plan:state.plans[since]};
  return {since:null, plan:{
    mode:settings.payMode==='monthly'?'monthly':settings.payMode==='per_session'?'piece':'daily', salary:Math.round((settings.monthlyWage||0)*100), week:[1,2,3,4,5], official:true,
    full:Math.round(settings.fullDayWage*100), half:Math.round(settings.halfDayWage*100),
    deduction:'scheduled', divisor:0, rate:0
  }};
}
function calendarView(state, month, input) {
  const {since, plan} = profileFor(state, month, input.settings);
  const days = daysOf(month,plan,state.overrides);
  const workdays = days.filter(d=>d.work).length;
  let base = plan.mode === 'monthly' ? plan.salary : 0;
  let extra = 0, attendance = 0;
  for (const day of days) {
    const r = input.records[day.date];
    if (r) {
      day.units=(Number(!!r.am)+Number(!!r.pm))/2;
      if (plan.mode==='daily' || (plan.mode==='monthly' && input.settings.payMode==='monthly') || (plan.mode==='piece' && input.settings.payMode==='per_session')) {day.extra=Math.round((Number(r.extraAmount)||0)*100);extra+=day.extra}
      for (const entry of r.sessions || []) {
        const cents = Math.round(entry.amount*100);
        base += cents;
        day.sessionPay = (day.sessionPay||0)+cents;
      }
    }
    if (r && plan.mode === 'daily') {
      const units = Number(!!r.am) + Number(!!r.pm);
      attendance += units/2;
      day.earned = units === 2 ? plan.full : units === 1 ? plan.half : 0;
      base += day.earned;
    }
  }
  let deducted = 0;
  const leaves = [];
  if (plan.mode === 'monthly') {
    for (const item of state.leaves.filter(l=>l.start.startsWith(month))) {
      const covered = days.filter(d=>d.date>=item.start && d.date<=item.end && d.work);
      const count = covered.length * (item.half ? 0.5 : 1);
      let cost = 0;
      if (count && !item.paid) {
        if (plan.deduction === 'manual') cost = item.amount;
        if (plan.deduction === 'fixed') cost = Math.round(plan.rate * count);
        if (plan.deduction === 'scheduled') cost = Math.round(plan.salary * count / workdays);
        if (plan.deduction === 'divisor') cost = Math.round(plan.salary * count * 100 / plan.divisor);
      }
      for (const d of covered){d.leave = item.paid ? '带薪' : '请假';d.leaveUnits=item.half?0.5:1}
      covered.forEach((day,i)=>day.deduction=Math.floor(cost/covered.length)+(i<cost%covered.length?1:0));
      leaves.push({...item, count, cost});
      deducted += cost;
    }
  }
  const jobs = state.jobs.filter(j=>j.date.startsWith(month));
  const receipts = state.receipts.filter(r=>r.month === month);
  const received = receipts.reduce((sum,r)=>sum+r.amount,0);
  const piece = jobs.reduce((sum,j)=>sum+j.total,0);
  const adjustments=(state.adjustments||[]).filter(a=>a.date.startsWith(month));
  for(const a of adjustments)extra+=a.total;
  const expected = base + extra - deducted + piece;
  return {month, plan, since, days, workdays, base, extra, attendance, deducted, leaves, jobs, piece,
    adjustments, expected, received, difference:expected-received, receipts};
}
function sources(input) {
  return input.entries.filter(item => ['credit','transferIn'].includes(item.kind) &&
    ['income','salary'].includes(Money.classify(item).category) && Number.isSafeInteger(item.amount) && item.amount>0)
    .map(item=>({id:item.id, date:item.date, amount:item.amount, label:item.label}));
}
function describe(state,month,input) {
  check(validMonth(month),'月份无效');
  const view = calendarView(state,month,input);
  const used = new Map();
  for (const r of state.receipts) if (r.source) used.set(r.source,(used.get(r.source)||0)+r.amount);
  const bank = sources(input);
  const available = bank.map(b=>({...b, left:b.amount-(used.get(b.id)||0)})).filter(b=>b.left>0);
  const templates = [...new Map(state.jobs.filter(j=>!j.sourceId).slice().reverse().map(j=>[JSON.stringify([j.name,j.unit,j.rate]),{
    name:j.name, unit:j.unit, rate:j.rate
  }])).values()].slice(0,12);
  for (const r of view.receipts) {
    if (r.source && !bank.some(b=>b.id===r.source && b.amount>=used.get(b.id))) r.review = true;
  }
  return {...view, incomeSources:state.incomeSources||[], skin:input.settings?.skin || 'chatgpt', templates, revision:state.revision, available};
}
function apply(state,month,body,input) {
  check(validMonth(month) && body && typeof body === 'object');
  check(body.revision === state.revision,'数据已在别处更新，请刷新后重新核对');
  const next = structuredClone(state);
  const before = calendarView(state,month,input);
  const isDay = date => before.days.some(d=>d.date===date);
  const scoped = (items,id) => items.some(i=>i.id===id);
  const {action,id} = body;
  if (action==='source') {
    const unitMap={monthly:'月',daily:'天',hourly:'小时',project:'项',commission:'元业绩'};
    const kind=body.kind;
    check(['monthly','daily','hourly','piece','project','commission'].includes(kind),'请选择计薪方式');
    const name=text(body.name);
    const rate=money(body.rate,true);
    if (kind==='commission') check(rate<=10000,'提成比例不能超过 100%');
    const unit=kind==='piece'?text(body.unit,6):unitMap[kind];
    const sources=next.incomeSources??=[];
    check(!sources.some(x=>x.name===name&&x.id!==id),'来源名称已使用');
    const source={id:id||randomUUID(),name,kind,unit,rate};
    if(id){
      const i=sources.findIndex(x=>x.id===id);
      check(i>=0 && sources[i].kind===kind,'只能调整名称和单价，历史收入按原单价保留');
      sources[i]=source;
    } else {
      check(sources.length<100,'最多保留 100 个收入来源');
      sources.push(source);
    }
  } else if(action==='archiveSource') {
    check(next.incomeSources?.some(x=>x.id===id),'找不到收入来源');
    next.incomeSources=next.incomeSources.filter(x=>x.id!==id);
  } else if(action==='earn'){
    const source=next.incomeSources?.find(x=>x.id===id);
    check(source && isDay(body.date),'请选择本月日期和有效来源');
    const {kind,name,rate,unit}=source;
    const qty=money(body.quantity,true);
    if(kind==='monthly') check(qty===100 && !before.jobs.some(j=>j.sourceId===id),'本月已经登记过这份月薪');
    if(kind==='hourly') check(qty+before.jobs.filter(j=>j.date===body.date && j.kind==='hourly').reduce((n,j)=>n+j.quantity,0)<=2400,'同一天按小时登记不能超过 24 小时');
    if(kind==='daily') check(qty<=100 && qty+before.jobs.filter(j=>j.date===body.date && j.sourceId===id).reduce((n,j)=>n+j.quantity,0)<=100,'同一来源每天最多 1 天');
    check(Number.isSafeInteger(qty*rate),'金额过大');
    const total=money(Math.round(qty*rate/(kind==='commission'?10000:100)),true);
    next.jobs.push({id:randomUUID(),date:body.date,sourceId:id,kind,name,unit,rate,quantity:qty,total});
  } else if(action==='adjust'){
    const {kind,date}=body;
    check(isDay(date)&&['hourly','overtime','bonus','deduction','insurance','tax','late'].includes(kind));
    const rate=money(body.rate,true);
    const hours=['hourly','overtime'].includes(kind)?money(body.hours,true):0;
    check(hours<=2400,'每天最多 24 小时');
    const total=money(hours?Math.round(rate*hours/100):rate,true)*(['deduction','insurance','tax','late'].includes(kind)?-1:1);
    (next.adjustments??=[]).push({id:randomUUID(),kind,date,rate,hours,total,name:text(body.name)});
    check(next.adjustments.length<=10000);
  } else if (action === 'plan') {
    const {mode,week,official,deduction} = body;
    check(['monthly','daily','piece'].includes(mode) && typeof official==='boolean');
    check(Array.isArray(week) && week.length>0 && week.length<=7 && week.every(d=>Number.isInteger(d)&&d>=0&&d<7),'请选择每周工作日');
    check(['scheduled','fixed','divisor','manual'].includes(deduction));
    check(!before.leaves.length || mode==='monthly','本月已有请假，请先核对并移除再切换');
    const plan = {mode,week:[...new Set(week)],official,deduction,
      salary:money(body.salary,mode==='monthly'), full:money(body.full,mode==='daily'),half:money(body.half),
      rate:money(body.rate),divisor:money(body.divisor)};
    if (mode==='monthly' && deduction==='fixed') check(plan.rate>0,'请输入每日扣款');
    if (mode==='monthly' && deduction==='divisor') check(plan.divisor>=100 && plan.divisor<=3100,'折算天数应在 1–31 之间');
    if (before.leaves.some(l=>!l.paid) && before.plan.deduction!==deduction &&
        [before.plan.deduction,deduction].includes('manual')) throw new InputError('请先处理本月已有的非带薪请假，再切换手填扣款方式');
    next.plans[month] = plan;
  } else if (action === 'schedule') {
    check(isDay(body.date) && ['work','rest','auto'].includes(body.kind));
    if (body.kind==='auto') delete next.overrides[body.date];
    else next.overrides[body.date] = body.kind==='work';
  } else if (action === 'leave') {
    check(before.plan.mode==='monthly','请先设置月薪');
    const {start,end,half,paid} = body;
    check(isDay(start) && isDay(end) && start<=end,'请在同一月份内选择起止日期，跨月请分两次记');
    check(typeof half==='boolean' && typeof paid==='boolean' && (!half||start===end),'半天请假只选同一天');
    check(before.days.some(d=>d.work && d.date>=start && d.date<=end),'所选日期均为休息日，无需请假');
    check(!before.leaves.some(l=>l.start<=end && l.end>=start),'这段日期已有请假，请勿重复记录');
    const amount = !paid && before.plan.deduction==='manual' ? money(body.amount,true) : 0;
    next.leaves.push({id:randomUUID(),start,end,half,paid,amount});
  } else if (action === 'job') {
    const {date,quantity} = body;
    check(isDay(date) && Number.isSafeInteger(quantity) && quantity>0 && quantity<=1000000,'请检查日期和工作量');
    const rate = money(body.rate,true);
    check(Number.isSafeInteger(quantity*rate),'合计过大');
    const total = money(Math.round(rate*quantity/100),true);
    check(!id || scoped(before.jobs,id),'未找到本月记录');
    check(!id || !before.jobs.find(j=>j.id===id).sourceId,'按来源登记的收入请删除后重新登记');
    const job = {id:id||randomUUID(),date,name:text(body.name),unit:text(body.unit,6),rate,quantity,total};
    if (id) next.jobs[next.jobs.findIndex(j=>j.id===id)] = job;
    else next.jobs.push(job);
  } else if (action === 'receipt') {
    const amount = money(body.amount,true);
    check(body.target==='base' ? before.plan.mode!=='piece'||before.base+before.extra>0 : scoped(before.jobs,body.target),'请选择对应的工作');
    const r = {id:randomUUID(),month,target:body.target,amount};
    if (body.source) {
      const entry = describe(state,month,input).available.find(b=>b.id===body.source);
      check(entry && amount<=entry.left,'入账记录已变更或金额超过剩余额度');
      r.source = entry.id;
      r.date = entry.date;
    } else {
      check(typeof body.date==='string' && /^20\d\d-\d\d-\d\d$/.test(body.date) &&
        Number.isFinite(Date.parse(body.date)) && new Date(body.date).toISOString().startsWith(body.date),'到账日期无效');
      r.date=body.date;
    }
    next.receipts.push(r);
  } else if (action==='remove') {
    check(['receipts','jobs','leaves','adjustments'].includes(body.list) && scoped(before[body.list],id),'记录不存在');
    check(!before.receipts.some(r=>r.target===id),'这份工作已有收款，请先撤销关联');
    next[body.list] = next[body.list].filter(r=>r.id!==id);
  } else throw new InputError('不支持的操作');
  // Once used, that month retains its rates when earlier months are edited.
  next.plans[month] ||= before.plan;
  const after = calendarView(next,month,input);
  check(after.deducted<=after.base,'扣款超过月薪，请核对假期或扣款规则');
  check(after.plan.mode!=='piece' || after.base+after.extra>0 || !after.receipts.some(r=>r.target==='base'),'请先核对并撤销基本工资的收款');
  check(next.jobs.length+next.leaves.length+next.receipts.length<=20000,'已达试用记录上限');
  next.revision++;
  return next;
}
function createPayroll(dir) {
  const file = path.join(dir,'payroll.json');
  const empty = {revision:0,plans:{},overrides:{},leaves:[],jobs:[],receipts:[]};
  const read = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : empty;
  function run(month, body, input) {
    const state = read();
    if (body===undefined) return describe(state,month,input);
    const next = apply(state,month,body,input);
    const response = describe(next,month,input);
    fs.mkdirSync(dir,{recursive:true});
    const tmp = file+'.'+randomUUID()+'.tmp';
    try {
      fs.writeFileSync(tmp,JSON.stringify(next),{flag:'wx',mode:0o600});
      fs.renameSync(tmp,file);
    } catch (error) {
      fs.rmSync(tmp,{force:true});
      if (error.code==='EXDEV') throw new InputError('当前存储位置不支持原子替换，本次未保存，请更换试用数据目录');
      throw error;
    }
    return response;
  }
  return {read,run};
}
module.exports = {createPayroll,InputError,daysOf,calendarView};
