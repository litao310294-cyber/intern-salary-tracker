'use strict';
(() => {
  const online = location.origin === 'http://127.0.0.1:17538';
  const history = [];
  let profile, request, pending, share = false;
  const log = $('messages');
  const scroll = () => { log.scrollTop = log.scrollHeight; };
  function say(text, source = '小鲸 · 账本助手', mine = false) {
    const row = document.createElement('section');
    if (mine) row.className = 'mine';
    const badge = document.createElement('small');
    badge.textContent = source;
    const body = document.createElement('p');
    body.textContent = text;
    row.append(badge,body);
    log.append(row);
    scroll();
    return row;
  }
  function discard() {
    if (!pending) return;
    pending.remove();
    pending = null;
  }
  function actions(row, options) {
    discard();
    const group = document.createElement('div');
    group.className = 'actions';
    for (const [label, fn] of Object.entries(options)) {
      const b = document.createElement('button');
      if (!group.children.length) b.className = 'primary';
      b.textContent = label;
      b.onclick = () => {
        if (pending !== group) return;
        discard();
        fn();
      };
      group.append(b);
    }
    row.append(group);
    pending = group;
    scroll();
  }
  function selectPage(chat) {
    if (!chat) $('traits').hidden = true;
    $('conversation').hidden = !chat;
    $('book').hidden = chat;
    $('goTalk').setAttribute('aria-pressed',chat);
    $('goBook').setAttribute('aria-pressed',!chat);
    if (chat) scroll();
  }
  function summary() {
    const sums = new Map();
    for (const m of meals) {
      const category = $('book').dataset.mode === 'group' ? '晚餐' : labels.get(m.id) || '待分类';
      sums.set(category,(sums.get(category)||0)+m.cents);
    }
    const lines = Array.from(sums,([name,cents])=>name+yuan(cents));
    return '本次提供的虚构示例：今天总支出'+yuan(summarize(meals,false).total)+'，其中'+lines.join('、')+'。待分类用途未知，不要猜测。\n';
  }
  function change(m, next) {
    if ($('book').dataset.mode !== 'ask') {
      actions(say('请先到「我的账本」结束当前操作或撤销归组，再修改单笔。'),{'去账本':()=>selectPage(false)});
      return;
    }
    const old = labels.get(m.id);
    if (old === next) return say('这笔已经是'+next+'了。');
    const item = m.at+' · '+m.via+' · '+yuan(m.cents);
    const stillValid = value => $('book').dataset.mode === 'ask' && labels.get(m.id) === value;
    const conflict = () => say('这笔记录已变化，请重新核对。本次操作没有执行。');
    const row = say(item+'\n'+(old || '待分类')+'  →  '+next+'\n只修改这笔的分类，金额和原始流水保留。','待确认 · 示例账本');
    actions(row, {
      '确认修改': () => {
        if (!stillValid(old)) return conflict();
        labels.set(m.id,next);
        reconcile('ask');
        row.querySelector('small').textContent = '已确认 · 示例账本';
        const done = say('已把 '+item+' 改成'+next+'，今天的支出总额不变。','已更新 · 示例账本');
        actions(done,{
          '撤销': () => {
            if (!stillValid(next)) return conflict();
            old ? labels.set(m.id,old) : labels.delete(m.id);
            reconcile('ask');
            say('已恢复为'+(old || '待分类')+'。');
          },
          '查看账本':()=>selectPage(false)
        });
      },
      '取消':()=>{row.querySelector('small').textContent = '已取消 · 未修改';}
    });
  }
  function ledger(text) {
    const t = text.normalize('NFKC').replace(/\s+/g,'').replace(/[。?!！]+$/,'');
    if (/^(今天花了多少(钱)?|看账|今天的?明细|查账|我今天花了多少(钱)?)$/.test(t)) {
      const total = summarize(meals,false);
      const grouped = $('book').dataset.mode === 'group';
      const lines = meals.map(m=>m.at+' '+m.via+' '+yuan(m.cents)+' · '+(grouped?'晚餐':labels.get(m.id)||'待分类'));
      say(profile.nickname+'，今天共 '+total.payments+' 笔，合计 '+yuan(total.total)+'。'+(grouped?'已归为一顿晚餐。':'')+'\n'+lines.join('\n'));
      return true;
    }
    if (/^上班(一天)?多花(了)?多少(钱)?$/.test(t)) {
      const r = compare('全天班');
      say('只看午餐和通勤，全天班日均比休息日多花 '+yuan(r.delta)+'。两组各有 3 天，点击「我的账本」可核对日期。');
      return true;
    }
    const match = t.match(/^(?:请|帮我)?(?:把|将)?(\d{1,2}:\d{2}|\d{1,5}(?:\.\d{1,2})?[元块])(?:的)?(?:那笔|这笔)?(?:改成|改为|记为|是|算作|算)(.+)$/);
    if (match) {
      const [,key,category] = match;
      const rows = meals.filter(m => key.includes(':') ? m.at===key : m.cents===Math.round(Number(key.slice(0,-1))*100));
      if (!categories.slice(1).includes(category)) say('这个演示只支持改为'+categories.slice(1).join('、')+'。账本没有变化。');
      else if (rows.length !== 1) say('没找到唯一对应的付款，请按明细里的时间重新说一次。');
      else change(rows[0],category);
      return true;
    }
    if (/(转账|转钱|扣款|改成|改为|改一下|修改|删掉|删除|记为|记一笔|补卡|打卡|工资|余额|帮我记|更新账)/.test(t)) {
      say('没有修改数据。演示只允许按时间或金额改一笔分类，比如“18:43 是饮料”。');
      return true;
    }
    return false;
  }
  async function model(text) {
    if (!online) {
      say('文件预览只支持查账和单笔改分类。打开本机聊天服务后才能自由聊天。','离线提示');
      return;
    }
    const current = new AbortController();
    request = current;
    const wait = say('正在想…','小鲸 · 本机 Qwen3');
    const user = {role:'user',content:(share ? summary() : '')+text};
    $('send').querySelector('button').disabled = true;
    try {
      const r = await fetch('/talk',{method:'POST',signal:current.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...profile,messages:[...history.slice(-8),user]})});
      if (!r.ok) throw new Error();
      const {text:reply} = await r.json();
      if (request !== current) return;
      history.push({role:'user',content:text},{role:'assistant',content:reply});
      history.splice(0,Math.max(0,history.length-8));
      wait.remove();
      say(reply,'小鲸 · 本机 AI · '+(share ? '已附示例汇总' : '未附账本')+' · 未执行改账');
      $('engine').textContent = '本机 Qwen3 · 0.6B';
    } catch {
      if (request !== current) return;
      wait.remove();
      say('本地模型忙或未启动。稍后可重试，查账与单笔分类仍能使用。','本机提示');
    } finally {
      if (request === current) {
        request = null;
        $('send').querySelector('button').disabled = false;
      }
    }
  }
  function send(text) {
    if (!text || request) return;
    $('words').value = '';
    say(text,'我',true);
    if (!ledger(text)) model(text);
  }
  function clear() {
    if (request) request.abort();
    request = null;
    $('send').querySelector('button').disabled = false;
    discard();
    $('words').value = '';
    history.length = 0;
    log.replaceChildren();
    $('profileLine').textContent = [profile.nickname,profile.style,profile.priority,share?'含示例汇总':'不附账本'].join(' · ');
    say(profile.nickname+'，我是小鲸。'+(online?'想聊聊'+profile.priority+'，还是先看看今天花了多少？':'可以查账，也可以说“把9元那笔改成公交”。')+
      '\n点「个性设置」可以调整我说话的方式。','小鲸 · 欢迎');
  }
  function init() {
    share = false;
    $('traits').reset();
    $('traits').hidden = true;
    $('nickname').setCustomValidity('');
    profile = {nickname:'朋友',style:'温柔陪伴',priority:'慢慢攒钱',preference:''};
    clear();
    selectPage(location.hash !== '#book');
  }
  $('goTalk').onclick = ()=>selectPage(true);
  $('goBook').onclick = ()=>selectPage(false);
  $('clearChat').onclick = clear;
  $('reset').addEventListener('click',init);
  $('tune').onclick = () => {
    $('traits').hidden = !$('traits').hidden;
    for(const key of Object.keys(profile)) $(key).value=profile[key];
    $('shareSummary').checked = share;
    $('nickname').setCustomValidity('');
  };
  $('nickname').oninput = ()=>$('nickname').setCustomValidity('');
  $('traits').onsubmit = e => {
    e.preventDefault();
    const nickname = $('nickname').value.trim();
    if (!/^[\p{L}\p{N} _-]{1,12}$/u.test(nickname)) {
      $('nickname').setCustomValidity('请使用 1 至 12 个文字、数字或短横线');
      return $('nickname').reportValidity();
    }
    profile = {nickname,style:$('style').value,priority:$('priority').value,preference:$('preference').value.trim()};
    share = $('shareSummary').checked;
    $('traits').hidden = true;
    clear();
  };
  $('send').onsubmit = e => {e.preventDefault(); send($('words').value.trim());};
  $('shortcuts').onclick = e => { if(e.target.tagName==='BUTTON') send(e.target.textContent); };
  init();
  $('engine').textContent = '离线账本 · 规则演示';
  if (online) fetch('/model').then(r=>r.json()).then(r=>{
    if(r.ready) $('engine').textContent = '本机 Qwen3 · 0.6B';
  }).catch(()=>{});
})();
