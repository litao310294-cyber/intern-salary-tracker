(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ws = window.salaryWorkspace;
  const {applyTheme}=window.LedgerTheme;
  const esc = value => String(value).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = cents => (cents<0?'-':'')+'¥'+(Math.abs(cents)/100).toFixed(2).replace(/\.00$/,'');
  const num = value => Math.round(Number(value)*100);
  const today = () => new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const modes = {monthly:'固定月薪',daily:'日薪打卡',piece:'按工作量（小时、次、项目、提成）'};
  const rules = {scheduled:'当月排班工作日折算',fixed:'固定每天扣款',divisor:'单位指定折算天数',manual:'每次请假手填扣款'};
  let state, month=today().slice(0,7), hidden=location.search.includes('private=1'), busy=false;
  const defaultDate = () => today().startsWith(month) ? today() : month+'-01';
  const btn = (act,label,id='',css='') => '<button type="button" class="'+css+'" data-act="'+act+'" data-id="'+esc(id)+'">'+label+'</button>';
  const sumFor = id => state.receipts.filter(r=>r.target===id).reduce((sum,r)=>sum+r.amount,0);
  const nameOf = id => id==='base' ? modes[state.plan.mode] : state.jobs.find(j=>j.id===id)?.name || '其他';
  const difference = n => n>=0 ? '待收 '+fmt(n) : '多收 '+fmt(-n);
  function render() {
    if (state?.skin) applyTheme(state.skin);
    $('content').hidden = hidden || !state;
    $('guard').hidden = !hidden;
    $('privacy').textContent=hidden?'显示':'隐藏';
    $('period').textContent=month.replace('-',' 年 ')+' 月';
    if (!state || hidden) return;
    const s=state, p=s.plan, monthly=p.mode==='monthly', daily=p.mode==='daily';
    const info = monthly ? '月薪 '+fmt(s.base)+'，请假扣款 '+fmt(s.deducted) :
      daily ? '日薪打卡 '+s.attendance+' 天，补扣 '+fmt(s.extra) : '打卡记次及补扣 '+fmt(s.base+s.extra)+' · 可另记工作量';
    const jobsPerDay = new Map();
    for (const j of s.jobs) jobsPerDay.set(j.date, (jobsPerDay.get(j.date)||0)+1);
    const schedule = s.days.map(d=>{
      const flag = d.leave || (d.manual ? (d.work?'调班':'自休') : d.reason ? (d.work?'补班':d.reason.slice(0,2)) : d.work?'班':'休');
      const style = [d.work?'':'off',d.reason?'marked':'',d.leave?'taken':'',d.date===today()?'today':''].join(' ');
      return btn('day',Number(d.date.slice(-2))+'<span>'+esc(flag)+'</span>',d.date,style+(jobsPerDay.has(d.date)?' with-job':''));
    }).join('');
    const jobs = s.jobs.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(j=>
      '<div class="item"><div><strong>'+esc(j.name)+'</strong> · '+fmt(j.total)+'<small>'+j.date.slice(5)+'　'+j.quantity/100+esc(j.unit)+' × '+(j.kind==='commission'?j.rate/100+'%':fmt(j.rate))+'</small><small>'+difference(j.total-sumFor(j.id))+'</small></div><div>'+
      (j.sourceId?btn('jobs','删除',j.id,'quiet'):btn('edit','修改',j.id,'quiet'))+btn('receive','收款',j.id)+'</div></div>').join('');
    const leaves = s.leaves.map(l=>'<div class="item"><div>'+l.start.slice(5)+(l.start===l.end?'':' 至 '+l.end.slice(5))+
      ' · '+(l.paid?'带薪':'扣薪')+' '+l.count+' 天<small>扣款 '+fmt(l.cost)+(l.count?'':' · 排班变更，未扣款')+'</small></div>'+btn('leaves','撤销',l.id,'quiet')+'</div>').join('');
    const receipts = s.receipts.map(r=>'<div class="item"><div><strong>'+fmt(r.amount)+'</strong> · '+esc(nameOf(r.target))+
      '<small>'+r.date+' · '+(r.source?'关联银行入账':'手工登记')+(r.review?' · 原流水有变化，请核对':'')+'</small></div>'+btn('receipts','撤销',r.id,'quiet')+'</div>').join('');
    const main = s.base+s.extra-s.deducted;
    $('content').innerHTML = `
      <section class="hero">
        <div class="line"><div>${modes[p.mode]} · 本月预计应收</div>${btn('plan',s.since?'计薪设置':'选择计薪方式')}</div>
        <div class="amount">${fmt(s.expected)}</div>
        <small>${info}</small>
        <div class="stats"><div><small>按量收入</small><b>${fmt(s.piece)}</b></div><div><small>已核对收款</small><b>${fmt(s.received)}</b></div>
        <div><small>${s.difference<0?'超出应收':'尚待收款'}</small><b>${fmt(Math.abs(s.difference))}</b></div></div>
      </section>
      ${!s.since?'<div class="sub">已沿用考勤设置。打卡记次已包含在应收中，无需重复记工。</div>':''}
      <div class="tools">
        ${monthly?btn('leave','记请假','','primary'):daily?'<a class="button primary" href="/home?section=attendance">日薪打卡</a>':''}
        ${btn('job','＋ 记工作量','',p.mode==='piece'?'primary':'')}
        ${btn('receive','核对到账')}
      </div>
      <div class="columns"><div class="stack">
        <article>
          <div class="line"><h2>工作日历</h2><small>${p.mode==='piece'?'已记 '+jobsPerDay.size+' 天 · '+s.jobs.length+' 笔工作':'排班 '+s.workdays+' 天 · 休 '+(s.days.length-s.workdays)+' 天'}</small></div>
          <div class="calendar">${[...'一二三四五六日'].map(w=>'<small>'+w+'</small>').join('')}${'<i></i>'.repeat((s.days[0].weekday+6)%7)}${schedule}</div>
          <small>点日期调班或记工。绿点为已记工作量，蓝色为特殊排班，橙色为请假。</small>
          ${p.official && (+month.slice(0,4)<2025||+month.slice(0,4)>2027)?'<p class="tip">本年未收录假期，已按每周排班显示，请手动调整。</p>':''}
          ${monthly?'<div class="tip">'+rules[p.deduction]+' · 公休不扣薪</div>'+leaves:''}
        </article>
      </div><div class="stack">
        <article><div class="line"><h2>收入明细</h2><small>按自然月统计</small></div>
          ${p.mode==='piece'&&!main?'':'<div class="item"><div><strong>'+modes[p.mode]+' · '+fmt(main)+'</strong><small>'+difference(main-sumFor('base'))+'</small></div>'+btn('receive','收款','base')+'</div>'}
          ${jobs||'<p class="empty">在「收入」里复用常用来源，或点「记工作量」登记临时工作。</p>'}
        </article>
        <article><div class="line"><h2>到账明细</h2><small>${s.receipts.length} 笔</small></div>
          ${receipts||'<p class="empty">选择工作，关联一笔银行入账或登记现金收款。支持分次到账。</p>'}
          <details><summary>收款如何计入账本？</summary>银行流水只作核对，收入簿不会再次增加余额。收入簿手工收款同步计入综合账本现金。手工登记后若收到同一笔银行通知，请先撤销手工记录。应收为估算，未自动扣税或社保。</details>
        </article>
      </div></div>`;
  }
  async function load(target=month,payload) {
    if (busy) return;
    busy=true;
    $('save').disabled=true;
    $('notice').textContent='';
    try {
      const r=await ws.request('/api/payroll?month='+target,payload?{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...payload,revision:state.revision})}:{});
      const result=await r.json();
      if(!r.ok) throw Error(result.error || '暂时无法读取收入簿');
      state=result;
      month=target;
      $('modal').close();
      render();
      if(payload) $('notice').textContent=ws.guest?'已保存到体验空间':'已保存到当前账号';
    } catch (e) {
      if (!window.LedgerTheme.active) applyTheme('chatgpt');
      $($('modal').open?'error':'notice').textContent=e.message+'。请核对后再操作。';
    } finally { busy=false; $('save').disabled=false; }
  }
  const field = (label,name,value,type='text',attr='')=>'<label>'+label+'<input required name="'+name+'" value="'+esc(value)+'" type="'+type+'" '+attr+'></label>';
  const cash = (label,name,cents,min=0) => field(label,name,cents?cents/100:'','number','inputmode="decimal" min="'+min+'" max="100000000" step="0.01"');
  const dateField = (name,value,label='工作日期') => field(label,name,value,'date','min="'+month+'-01" max="'+state.days.at(-1).date+'"');
  const select = (label,name,options,value) => '<label>'+label+'<select name="'+name+'">'+Object.entries(options).map(([k,v])=>
    '<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
  const check = (label,name,checked=false) => '<label class="choice"><input type="checkbox" name="'+name+'" '+(checked?'checked':'')+'>'+label+'</label>';
  const group = (id,inside) => '<fieldset id="'+id+'">'+inside+'</fieldset>';
  function toggle(id,on) {
    $(id).hidden=!on;
    $(id).disabled=!on;
  }
  function modal(title,html,fn,submit='确认保存') {
    $('title').textContent=title;
    $('fields').innerHTML=html;
    $('error').textContent='';
    $('save').textContent=submit;
    $('save').hidden=!fn;
    const form=$('editor');
    form.oninput=null;
    form.onsubmit=e=>{
      e.preventDefault();
      if(fn) load(month,fn(Object.fromEntries(new FormData(form))));
    };
    if (!$('modal').open) $('modal').showModal();
    $('modal').scrollTop=0;
    return form.elements;
  }
  function planDialog() {
    const p=state.plan;
    const f=modal('计薪设置',select('主要计薪方式','mode',modes,p.mode)+
      group('monthly',cash('固定月薪（元）','salary',p.salary,0.01)+select('非带薪请假怎么扣','deduction',rules,p.deduction)+
        group('fixed',cash('请假每天扣多少元','rate',p.rate,0.01))+
        group('divisor',cash('单位指定的折算天数','divisor',p.divisor,1))+
        '<small>无需每天打卡。按单位约定选择，带薪假不扣款。每次请假结算到分。</small>')+
      group('daily','<p class="sub">直接读取日薪打卡页的上午、下午和补扣记录。单价只用于本收入簿的自然月统计。</p>'+
        '<div class="pair">'+cash('全天（元）','full',p.full,0.01)+field('半天（元）','half',p.half/100,'number','min="0" step="0.01"')+'</div>')+
      group('piece','<small>每笔工作按单价 × 数量计算。月薪和日薪模式也能另记课时或副业。</small>')+
      '<fieldset><legend>每周工作日</legend><div class="weekdays">'+[1,2,3,4,5,6,0].map(d=>'<label>'+'日一二三四五六'[d]+'<input type="checkbox" name="week" value="'+d+'" '+(p.week.includes(d)?'checked':'')+'></label>').join('')+'</div>'+
      check('跟随国内节假日和调休安排','official',p.official)+'</fieldset>'+
      '<small>从 '+month+' 起沿用到下一个已保存的月份。调整排班会重算本月请假，单日设置优先。</small>',
      v=>({action:'plan',mode:v.mode,salary:num(v.salary||0),full:num(v.full||p.full/100),half:num(v.half??p.half/100),
        deduction:v.deduction||p.deduction,rate:num(v.rate||0),divisor:num(v.divisor||0),official:!!v.official,
        week:new FormData($('editor')).getAll('week').map(Number)}));
    $('editor').oninput=()=>{
      for(const k of ['monthly','daily','piece']) toggle(k,k===f.mode.value);
      for(const k of ['fixed','divisor']) toggle(k,f.deduction.value===k);
    };
    $('editor').oninput();
  }
  function leaveDialog(date) {
    const manual=state.plan.deduction==='manual';
    const f=modal('登记请假','<div class="pair">'+dateField('start',date,'开始日期')+dateField('end',date,'结束日期')+'</div>'+
      select('请假方式','type',{unpaid:'扣薪假',paid:'带薪假'},'unpaid')+check('只请半天','half')+
      group('manual',cash('本次合计扣款（元）','amount',0,0.01))+
      '<small id="preview"></small><small>公休自动跳过，跨月分开登记。手填金额为本次总额。</small>',
      v=>({action:'leave',start:v.start,end:v.half?v.start:v.end,half:!!v.half,paid:v.type==='paid',amount:num(v.amount||0)}));
    $('editor').oninput=()=>{
      toggle('manual',manual && f.type.value==='unpaid');
      if(f.half.checked || f.end.value<f.start.value) f.end.value=f.start.value;
      f.end.readOnly=f.half.checked;
      const n=state.days.filter(d=>d.work && d.date>=f.start.value && d.date<=f.end.value).length;
      const plan=state.plan;
      const count=f.half.checked?n/2:n;
      const cost=!count || f.type.value==='paid'?0:manual?num(f.amount.value):
        plan.deduction==='fixed'?Math.round(plan.rate*count):
        plan.deduction==='scheduled'?Math.round(plan.salary*count/state.workdays):
        Math.round(plan.salary*count*100/plan.divisor);
      $('preview').textContent='本次涉及 '+count+' 个工作日，预计扣款 '+fmt(cost);
    };
    $('editor').oninput();
  }
  function jobDialog(date,j) {
    if(j?.sourceId) return modal('按来源登记',esc(j.name)+' · '+fmt(j.total)+'<p>如需调整请先撤销关联收款，再删除并按来源重新登记。</p>'+btn('jobs','删除这笔工作',j.id,'quiet'));
    const templates=Object.fromEntries(state.templates.map((t,i)=>[String(i+1),t.name+' · '+fmt(t.rate)+'/'+t.unit]));
    const f=modal(j?'修改工作量':'记工作量',(!j && state.templates.length?select('复用历史单价','template',{'0':'新工作',...templates},'0'):'')+
      dateField('date',j?.date||date)+field('工作 / 客户名称','name',j?.name||'','text','maxlength="40" placeholder="例如 周末数学课"')+
      '<div class="pair">'+field('数量','quantity',j?j.quantity/100:1,'number','step="0.01" min="0.01" max="10000" inputmode="decimal"')+
      field('单位','unit',j?.unit||'次','text','maxlength="6" list="units"')+'</div><datalist id="units"><option>节</option><option>次</option><option>小时</option><option>件</option><option>单</option></datalist>'+
      cash('每单位价格（元）','rate',j?.rate,0.01)+'<div class="tip" id="preview"></div>'+(j?btn('jobs','删除这笔工作',j.id,'quiet danger'):''),
      v=>({action:'job',id:j?.id,date:v.date,name:v.name,quantity:num(v.quantity),rate:num(v.rate),unit:v.unit}));
    $('editor').oninput=e=>{
      if (e?.target.name==='template' && f.template.value!=='0') {
        const t=state.templates[Number(f.template.value)-1];
        f.namedItem('name').value=t.name;
        f.rate.value=t.rate/100;
        f.unit.value=t.unit;
      }
      $('preview').textContent='本笔应收 '+fmt(Math.round(num(f.rate.value)*num(f.quantity.value)/100));
    };
    $('editor').oninput();
  }
  function receiptDialog(id) {
    const targets={};
    if (state.plan.mode!=='piece'||state.base+state.extra>0) targets.base=state.base+state.extra-state.deducted;
    for(const j of state.jobs) targets[j.id]=j.total;
    if(!Object.keys(targets).length) return modal('还没有工作记录','请先添加本月的课时、订单或其他工作。');
    const title=key=>key==='base'?nameOf(key):state.jobs.find(j=>j.id===key).date.slice(5)+' '+nameOf(key);
    const opts=Object.fromEntries(Object.keys(targets).map(k=>[k,title(k)+' · '+difference(targets[k]-sumFor(k))]));
    const sources={'':'现金等手工登记'};
    for(const b of state.available) sources[b.id]=b.date+' '+b.label+' · 可用 '+fmt(b.left);
    const f=modal('核对到账',select('对应工作','target',opts,id)+select('收款来源','source',sources,'')+
      group('manual',field('实际到账日','date',today(),'date'))+cash('本次核对金额（元）','amount',0,0.01)+
      '<small>允许分次到账和跨月收款。只在收入簿核对，现金会计入综合账本。同一笔手工记录和银行通知请勿重复登记。</small>',
      v=>({action:'receipt',target:v.target,source:v.source,date:v.date,amount:num(v.amount)}));
    $('editor').oninput=e=>{
      if (e && !['source','target'].includes(e.target.name)) return;
      toggle('manual',!f.source.value);
      const left=state.available.find(b=>b.id===f.source.value)?.left??Infinity;
      f.amount.value=Math.max(0,Math.min(left,targets[f.target.value]-sumFor(f.target.value)))/100 || '';
    };
    $('editor').oninput();
  }
  function dayDialog(date) {
    const day=state.days.find(d=>d.date===date);
    const list=state.jobs.filter(j=>j.date===date).map(j=>'<div class="line"><span>'+esc(j.name)+' · '+j.quantity/100+esc(j.unit)+' · '+fmt(j.total)+'</span>'+btn('edit','修改',j.id)+'</div>').join('');
    modal(date+' · '+(day.work?'工作日':'休息日'),list+'<div class="tools">'+btn('job','记工作量',date)+
      (state.plan.mode==='monthly'&& day.work ?btn('leave','记请假',date):'')+'</div>'+
      select('调整当天排班','kind',{auto:'跟随排班',work:'设为工作日',rest:'设为休息日'},day.manual?(day.work?'work':'rest'):'auto')+
      '<small>只调整排班和请假折算，不删除打卡或工作量。</small>',v=>({action:'schedule',date,kind:v.kind}),'保存排班');
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-act]');
    if(!b || hidden || busy) return;
    const {act,id}=b.dataset;
    if(act==='day') dayDialog(id);
    if(act==='plan') planDialog();
    if(act==='leave') leaveDialog(id||defaultDate());
    if(act==='job') jobDialog(id||defaultDate());
    if(act==='edit') jobDialog('',state.jobs.find(j=>j.id===id));
    if(act==='receive') receiptDialog(id);
    if(['jobs','leaves','receipts'].includes(act)) modal('确认移除这条记录？','移除后会重新计算当月汇总，原始银行流水不变。',
      ()=>({action:'remove',list:act,id}),'确认移除');
  });
  function shift(n) {
    const d=new Date(month+'-01T00:00:00Z');
    d.setUTCMonth(d.getUTCMonth()+n);
    load(d.toISOString().slice(0,7));
  }
  $('close').onclick=()=>$('modal').close();
  $('prev').onclick=()=>shift(-1);
  $('next').onclick=()=>shift(1);
  $('period').onclick=()=>load(today().slice(0,7));
  $('reload').onclick=()=>load();
  $('privacy').onclick=()=>{
    hidden=!hidden;
    $('modal').close();
    render();
  };
  document.querySelector('nav').addEventListener('click',e=>{
    if (hidden && e.target.closest('a')) {
      e.preventDefault();
      $('guard').textContent='已隐藏金额。请先恢复显示，再切换到其他页面。';
    }
  });
  document.addEventListener('keydown',e=>{
    if (e.altKey && e.code==='KeyH' && !e.repeat) {e.preventDefault();$('privacy').click();}
  });
  const refresh=()=>{if(!document.hidden && !$('modal').open && !busy && !hidden) load();};
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,30000);
  $('guest').hidden=!ws.guest;
  render();
  load();
})();
