'use strict';
(() => {
  const $ = (id) => document.getElementById(id),
    ws = window.salaryWorkspace,
    M = Money,
    C = FinanceCore;
  const esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const yen = (c) =>
    !Number.isFinite(c)
      ? '金额待核对'
      : (c < 0 ? '-' : '') + '¥' + (Math.abs(c) / 100).toFixed(2).replace(/\.00$/, '');
  const btn = (act, label, id = '', cls = '') =>
    `<button type="button" data-act="${act}" data-id="${esc(id)}" class="${cls}">${esc(label)}</button>`;
  const link = (url, label) => `<a class="btn" href="${url}">${label}</a>`;
  const field = (n, label, v = '', type = 'text', attr = 'required') =>
    `<label>${label}<input name="${n}" value="${esc(v)}" type="${type}" ${attr}></label>`;
  const amt = (n, label, v = '') =>
    field(n, label, v, 'number', 'required step=".01" min="0" inputmode="decimal"');
  const sel = (n, label, map, v) =>
    `<label>${label}<select name="${n}">${Object.entries(map)
      .map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`)
      .join('')}</select></label>`;
  const stats = (items) =>
    '<div class="stats">' +
    items.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('') +
    '</div>';
  const item = (a, b, c = '') => `<div class="item"><span>${esc(a)}<small>${esc(c)}</small></span>${b}</div>`;
  const tabs = ['首页', '账本', 'AI 伙伴', '收入', '我的'];
  const icons = [
    'M3 10L12 3L21 10V21H15V14H9V21H3Z',
    'M5 3H20V21H5Q3 21 3 19V5Q3 3 5 3M4 17H20M8 8H15',
    'M3 12Q11 11 12 3Q13 11 21 12Q13 13 12 21Q11 13 3 12M19 2V6M17 4H21',
    'M3 20H21M5 16V11M12 16V7M19 16V3',
    'M5 21V19A7 6 0 0 1 19 19V21M12 3A4 4 0 1 1 11.99 3',
  ];
  let d,
    r,
    tab = 0,
    busy = false,
    locked = false,
    mode = '',
    q = '',
    limit = 40,
    chat = [],
    replying = false,
    epoch = 0;
  const byId = (id) => d.entries.find((x) => x.id === id);
  const label = (x) => x.title || x.merchant || x.label || x.channel || '流水';
  const accounts = () => Object.fromEntries(d.accounts.map((a) => [a.id, a.name]));
  const cats = () =>
    Object.fromEntries(
      M.purchases.flatMap((k) => [
        [k, M.labels[k]],
        ...M.subcategories[k].map((x) => [x.code, '　' + x.label]),
      ]),
    );
  const kinds = { salary: '工资', income: '其他收入', refund: '退款', transfer: '内部转账', ignored: '忽略' };
  const title = (x) =>
    x.parts
      ? x.parts.map((p) => M.display(p.category) + ' ' + yen(p.amount)).join(' / ')
      : M.display(M.classify(x).code);
  function when(x) {
    const clock =
      x.exactTime ||
      x.time ||
      (!x.manual && Number.isFinite(x.received) ? '邮件 ' + M.localTime(x.received).slice(5, 16) : '');
    return [x.date, clock, x.manual ? '' : M.channelOf(x)].filter(Boolean).join(' ');
  }
  function line(x) {
    const sign = x.kind === 'pending' ? '' : M.outgoing(x) ? '-' : '+';
    const meta = [
      when(x),
      x.manual ? [srcName[x.origin], accounts()[x.account]].filter(Boolean).join(' · ') : '银行',
      x.product || x.supplement,
      x.workCost ? '工作支出' : '',
      title(x),
      x.group,
      x.note,
    ]
      .filter(Boolean)
      .join(' · ');
    return `<button class="item" data-act="edit" data-id="${esc(x.id)}"><span>${esc(label(x))}<small>${esc(meta)}</small></span><b>${sign}${yen(x.amount)}</b></button>`;
  }
  function pet() {
    const skin = /^(deepseek|gemini|kimi|qwen|glm|chatgpt|claude)$/.test(d.skin) ? d.skin : 'deepseek';
    return `<div class="bar"><button type="button" data-act="grow" aria-label="查看伙伴成长" class="pet" style="background-image:url(/pets/${skin}/spritesheet.png)"></button><div><b>${esc(nick())} · Lv.${1 + Math.floor(r.xp / 10)}</b><small>已归类 ${r.xp} 笔，再完成 ${10 - (r.xp % 10)} 笔升级</small></div></div>`;
  }
  function home() {
    const n = checkTotal();
    const budget = M.budgetReport(r.stats, d);
    return `<section class="hero"><div class="row"><b>发薪前 · 每日参考额度</b><small>${'还有 ' + r.days + ' 天'}</small></div>
 <strong>${yen(r.cap)}</strong><small>${r.free < 0 ? '预留缺口 ' + yen(-r.free) : '可支配 ' + yen(r.free)} · 尚未到账的工资不参与计算</small>
 ${stats([
   ['记录资产', yen(r.total)],
   ['到期预留', yen(r.fixed)],
   ['目标和备用金', yen(r.saved + d.reserve)],
 ])}</section>
 <div class="grid"><div class="stack">${punchCard()}<section><div class="row"><h2>今天要处理</h2>${btn('check', '去核对 ' + n + ' 项')}</div>
 <div class="petLine">${pet()}${btn('recap', '今日复盘')}</div>
 ${d.profile?.quiet ? '' : '<p class="tip">' + esc(petMessage()) + '</p>'}
 <small>${n ? '待核对含分类、疑似重复、退款与余额提示。' : '已完成本轮核对。'}${r.bills[0] ? ' 下次计划 ' + r.bills[0].due + ' · ' + esc(r.bills[0].name) + ' ' + yen(r.bills[0].amount) : ''}</small>
 <div class="actions">${btn('quick', '一句话记账') + btn('simulate', '买前算一算') + btn('prefs', '设置预留')}</div></section>
 <section><h2>本月收支</h2>${stats([
   ['收入', yen(r.stats.income)],
   ['净消费', yen(r.stats.netSpent)],
   ['净结余', yen(r.stats.income - r.stats.netSpent)],
 ])}
 <small>暂计工资 ${yen(r.stats.provisionalSalary)} · 退款冲减消费，内部转账不计收入</small>
 ${budget.total ? '<div class="tip">总预算剩余 ' + yen(budget.total.remaining) + ' · 按退款前支出</div>' : ''}
 <div class="actions">${btn('weekly', '近七天') + btn('analysis', '收支报告') + btn('forecast', '30 天预测') + btn('trend', '六个月趋势') + btn('review', '核对工资')}</div></section></div>
 <div class="stack"><section><div class="row"><h2>最近流水</h2>${btn('book', '全部')}</div>
 ${d.entries.slice(0, 4).map(line).join('') || '<p class="tip">未绑定银行卡也可以开始。先在「我的」设置钱包余额，再记第一笔。</p>'}</section>
 <article><h3>额度怎么算？</h3><small>银行卡最新通知余额和手动账户余额合计，扣除目标、备用金及发薪日前的计划账单，再按含今天的剩余天数均分。请勿重复添加同一银行卡。未同步的变动可能影响结果。</small></article></div></div>`;
  }
  function filtered() {
    let list = mode === 'check' ? r.pending : d.entries;
    if (criteria.start) list = list.filter((x) => x.date >= criteria.start);
    if (criteria.end) list = list.filter((x) => x.date <= criteria.end);
    if (criteria.category)
      list = list.filter((x) =>
        [
          M.classify(x).code,
          M.classify(x).category,
          ...(x.parts || []).flatMap((p) => [p.category, p.category.split(':')[0]]),
        ].includes(criteria.category),
      );
    if (criteria.source)
      list = list.filter((x) =>
        criteria.source === 'notice'
          ? !x.manual
          : criteria.source === 'manual'
            ? x.manual && !x.origin
            : x.origin === criteria.source,
      );
    if (criteria.min) list = list.filter((x) => x.amount >= criteria.min);
    if (q)
      list = list.filter((x) =>
        [label(x), x.product, x.supplement, x.channel, x.note, title(x), x.group, x.date, x.amount / 100]
          .join(' ')
          .toLowerCase()
          .includes(q.toLowerCase()),
      );
    return list;
  }
  function rows() {
    const list = filtered();
    return (
      (q || Object.keys(criteria).length
        ? '<small>' + list.length + ' 笔 · 支出 ' + yen(M.summarize(list).spent) + '</small>'
        : '') +
      list.slice(0, limit).map(line).join('') +
      (list.length > limit ? btn('more', '继续加载') : '') +
      (!list.length ? '<p class="tip">当前没有符合条件的记录</p>' : '')
    );
  }
  function book() {
    return `<article><div class="actions">${btn('book', '所有明细') + btn('check', '核对中心') + btn('csv', '导入账单') + btn('filter', Object.keys(criteria).length ? '调整筛选' : '筛选') + btn('download', '导出所选范围') + btn('batch', '批量修改') + btn('log', '记录') + btn('group', '归组') + btn('undo', '撤销上一步') + link('/?tab=0#ledger', '银行与预算')}</div></article>
 ${mode === 'check' ? reviewCards() : ''}
 <section><div class="row"><h2>${mode === 'check' ? '待确认' : '收支明细'}</h2>${btn('quick', '一句话记账')}</div><input id="query" type="search" value="${esc(q)}" placeholder="搜索名称、分类、金额、分组或日期"><div id="rows">${rows()}</div></section>`;
  }
  function goals() {
    return `<section><div class="row"><h2>储蓄目标</h2>${btn('goal', '新增目标')}</div>
 ${d.goals.map((g) => item(g.name, btn('save', '分配', g.id), yen(g.saved) + ' / ' + yen(g.target)) + '<progress max="' + g.target + '" value="' + g.saved + '"></progress>').join('') || '<small>把钱分到不同目标，已分配金额会从可用额度扣除。</small>'}</section>
 <section><div class="row"><h2>固定支出与订阅</h2>${btn('bill', '新增计划')}</div>
 ${r.bills.map((b) => item(b.name, btn('unbill', '移除', b.id), b.due + ' · ' + yen(b.amount))).join('') || '<small>每月重复提醒和预留，不自动扣钱。</small>'}
 ${C.recurring(d.entries, r.bills)
   .map((x) =>
     item(
       x.merchant || x.label,
       btn('bill', '确认计划', x.id),
       '相邻两月同额 · ' + yen(x.amount) + ' · 可能为订阅',
     ),
   )
   .join('')}</section>`;
  }
  function mine() {
    return `<div class="grid"><div class="stack"><section><div class="row"><h2>我的账户</h2>${btn('account', '新增账户')}</div>
 ${r.cards.cards.map((c) => item('银行卡 · ' + c.tail, yen(c.balance), '最近通知余额')).join('')}
 ${d.accounts.map((a) => item(a.name, btn('balance', yen(a.balance), a.id), '点金额调整期初余额')).join('')}
 <div class="actions">${btn('move', '账户转账') + btn('prefs', '备用金与 AI 授权')}</div></section>
 <section><h2>个人空间</h2><div class="actions">${btn('backups', '账本备份') + btn('themes','角色与底色') + btn('profile', '伙伴偏好') + btn('memory', '个人记忆') + btn('log', '操作记录') + link('/account', '账号与记忆') + link('/?tab=2', '预算和桌宠') + link('/account#mail', '邮件同步') + btn('undo', '撤销上一步')}</div></section></div>
 <div class="stack">${ws.guest ? '<section><h2>试试用两个月的账</h2><small>一次导入虚构样本，查看月度对比、分类学习和退款关联。</small>' + btn('sample', '预览样本') + '</section>' : ''}${goals()}${wishes()}</div></div>`;
  }
  function income() {
    const p = d.payroll;
    return `<section class="hero">本月预计应收<br><strong>${yen(p.expected)}</strong>${stats([
      ['请假扣款', yen(p.deducted)],
      ['已核对', yen(p.received)],
      ['差额', yen(p.difference)],
    ])}</section>
 ${punchCard()}${workPanel()}<section><div class="actions">${btn('payslip', '本月工资条') + btn('adjust', '时薪与补扣')}</div><h2>本月收入核对</h2>${item('主业、打卡及补扣', yen(p.base + p.extra - p.deducted))}${item('另记工作量', yen(p.piece))}
 ${p.jobs.map((j) => item(j.name, yen(j.total), j.date + ' · ' + j.quantity / 100 + j.unit)).join('')}
 <div class="actions">${link('/payroll', '请假、工作量与收款') + link('/?tab=1#attendance', '出勤与课时') + btn('review', '工资核对')}</div></section>`;
  }
  function assistant() {
    return `<section>${pet()}<small>${d.scope.summary ? '已授权发送摘要。在线回答只读。' : '默认不向模型发送账本。可直接用下方本地指令。'} ${ws.guest ? '体验账号只使用本地指令。' : ''}</small>
 <div id="chat">${chat.map(([who, t]) => '<div class="msg ' + who + '">' + esc(t) + '</div>').join('')}</div>
 <div class="actions">${btn('ask', '本月结余') + btn('ask', '这个月吃饭花了多少') + btn('ask', '工作成本') + btn('memory', '个人记忆') + btn('clearChat', '清空会话') + btn('ask', '预算还剩多少') + btn('ask', '工资核对') + btn('ask', '记 午餐18，打车26') + btn('prefs', '数据授权')}</div>
 <form id="talk" class="bar" style="margin-top:14px"><input name="text" placeholder="记 午餐18 或 提问…" required maxlength="400" autocomplete="off"><button class="primary">发送</button></form>
 <small>本地指令还支持「把18元改成晚餐」「新增目标 旅行 3000」。所有修改均先预览。</small></section>`;
  }
  const themeNames={chatgpt:'ChatGPT',deepseek:'DeepSeek',claude:'Claude',gemini:'Gemini',kimi:'Kimi',qwen:'通义千问',glm:'智谱'};
  function selectTheme(){
    modal('角色与底色','<small>选择后保存到当前账号，考勤、账本与收入簿共用。</small><div class="skins">'+
      Object.entries(themeNames).map(([key,name])=>'<button type="button" data-act="useSkin" data-id="'+key+'" aria-pressed="'+(window.LedgerTheme.active===key)+'"><img alt="" src="/pets/'+key+'/wallpaper.jpg"><span>'+name+(window.LedgerTheme.active===key?' ✓':'')+'</span></button>').join('')+'</div>');
  }
  async function saveTheme(skin){
    if(!Object.hasOwn(themeNames,skin))return;
    busy=true;
    try{
      const response=await ws.request('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({skin})});
      const result=await response.json();
      if(!response.ok||result.settings?.skin!==skin)throw Error(result.error||'皮肤保存失败');
      d.skin=skin;close();render();
    }catch(e){$('error').textContent=e.message}finally{busy=false}
  }
  function render() {
    if(d)window.LedgerTheme.applyTheme(d.skin);
    $('title').textContent = tabs[tab];
    $('content').innerHTML = locked
      ? '隐私模式已开启'
      : d
        ? [home, book, assistant, income, mine][tab]()
        : '正在读取…';
    $('nav').innerHTML = tabs
      .map(
        (t, i) =>
          `<button class="${i === tab ? 'on' : ''}" data-act="tab" data-id="${i}"><svg viewBox="0 0 24 24"><path d="${icons[i]}"/></svg>${t}</button>`,
      )
      .join('');
    if ($('chat')) $('chat').scrollTop = $('chat').scrollHeight;
    $('hide').textContent = locked ? '恢复' : '隐藏金额';
  }

  function close() {
    $('modal').close();
    $('fields').replaceChildren();
  }
  function msg(s) {
    $('status').textContent = s;
  }
  function modal(title, html, fn, button = '确认保存') {
    if (locked) return;
    $('caption').textContent = title;
    $('fields').innerHTML = html;
    $('error').textContent = '';
    $('submit').hidden = !fn;
    $('submit').textContent = button;
    $('form').onsubmit = async (e) => {
      e.preventDefault();
      if (!fn || busy) return;
      try {
        const value = await fn(Object.fromEntries(new FormData(e.target)));
        if (value) await load(value);
      } catch (err) {
        $('error').textContent = err.message;
      }
    };
    if (!$('modal').open) $('modal').showModal();
    $('modal').scrollTop = 0;
  }
  async function load(body) {
    if (busy) return;
    busy = true;
    $('submit').disabled = true;
    try {
      const res = await ws.request(
        '/api/finance',
        body
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...body, revision: d.revision }),
            }
          : {},
      );
      const result = await res.json();
      if (!res.ok) throw Error(result.error || '加载失败');
      if (d && JSON.stringify(d.scope) !== JSON.stringify(result.scope)) {
        remote = [];
        context = {};
        chat = [];
        epoch++;
      }
      d = result;
      r = C.report(d);
      close();
      render();
      if (body?.action === 'add' && body.rows.some((x) => x.origin || x.ref))
        msg(
          '写入 ' +
            d.log[0].count +
            ' 笔，跳过已有订单 ' +
            (body.rows.length - d.log[0].count) +
            ' 笔。历史记录按交易日期排列，可搜索查看。',
        );
      else msg(body ? '已保存 · ' + (d.canUndo ? '可在账本撤销上一步' : '设置已更新') : '');
    } catch (e) {
      if ($('modal').open) $('error').textContent = e.message;
      else msg(e.message);
    } finally {
      busy = false;
      $('submit').disabled = false;
    }
  }
  function confirmAction(t, body) {
    modal('请确认', esc(t), () => body, '确认操作');
  }
  function showTab(i, filter = '') {
    criteria = {};
    recordsPage = 0;
    tab = i;
    mode = filter;
    q = '';
    limit = 40;
    close();
    msg('');
    render();
    scrollTo(0, 0);
  }
  function add(type = 'expense', original) {
    const move = type === 'move',
      expense = type === 'expense';
    modal(
      { expense: '记支出', income: '记收入', move: '账户转账', refund: '收到退款、AA 或报销' }[type],
      (original
        ? '<small>关联原支出 ' +
          esc(label(original)) +
          ' · ' +
          yen(original.amount) +
          '，仅记录已经收到的款项。</small>'
        : '<div class="actions">' + btn('add', '支出') + btn('in', '收入') + btn('move', '转账') + '</div>') +
        amt('value', '金额（元）') +
        field('label', '摘要', move ? '本人转账' : original ? '退款' : '') +
        sel('account', move ? '转出' : '收支账户', accounts(), original?.account) +
        (move
          ? sel('to', '转入', accounts(), 'wechat')
          : original
            ? ''
            : sel(
                'category',
                '分类',
                expense ? cats() : { income: '其他收入', salary: '工资' },
                expense ? 'unknown' : 'income',
              )) +
        field('date', '日期', d.today, 'date') +
        '<small>绑定银行卡的消费请优先核对同步流水。</small>',
      (v) => ({ action: 'add', rows: [{ ...v, type, amount: C.cash(v.value), original: original?.id }] }),
    );
  }
  const I = Insights;
  let context = {},
    remote = [],
    recordsPage = 0,
    criteria = {};
  const srcName = { ali: '支付宝', wechat: '微信', bank: '银行文件', file: '账单文件' };
  const nick = () =>
    ({
      deepseek: '小鲸',
      gemini: '双星',
      claude: '小橙',
      kimi: '小月',
      qwen: '小问',
      chatgpt: '小芽',
      glm: '小智',
    })[d.skin] || '小鲸';
  const checkTotal = () =>
    new Set([
      ...r.pending.map((x) => x.id),
      ...d.hints.map((x) => x.id),
      ...d.issues.map((x) => x.id),
      ...d.duplicates.map((x) => x[1]),
    ]).size;
  const describe = (x) =>
    [x.date, x.time, x.channel || srcName[x.origin], x.label, x.product, x.card && '卡尾号 ' + x.card]
      .filter(Boolean)
      .join(' · ');
  const box = (n, text, checked = false) =>
    '<label><input type="checkbox" name="' +
    n +
    '" ' +
    (checked ? 'checked' : '') +
    '><span>' +
    esc(text) +
    '</span></label>';
  function preview(rows, skip = 0, warnings = []) {
    const keys = new Set(d.entries.map((y) => [y.date, y.amount, M.outgoing(y)].join('|')));
    const form = rows
      .map((x, i) => {
        const key = [x.date, x.amount, x.type === 'expense'].join('|');
        const dup = keys.has(key);
        keys.add(key);
        const caution = x.attention || dup;
        const memo = (dup ? '同日同额，可能重复 · ' : '') + (x.attention ? '请核对扣款账户及退款 · ' : '');
        return (
          '<div class="importRow" data-overlap="' +
          (dup ? '1' : '0') +
          '">' +
          box('i' + i, memo + describe(x) + ' · ' + M.display(x.category) + ' ' + yen(x.amount), !caution) +
          (x.origin ? sel('acct' + i, '记入账户', accounts(), x.account) : '') +
          '</div>'
        );
      })
      .join('');
    modal(
      '核对 ' + rows.length + ' 笔',
      '<small>跳过 ' +
        skip +
        ' 行。重复订单号自动跳过。疑似重复、银行卡扣款及部分退款默认未选。勾选后会改变所选账户余额，匹配到银行流水可在核对中心合并。</small>' +
        (warnings.length
          ? '<details><summary>跳过原因（前 20 行）</summary>' + warnings.map(esc).join('<br>') + '</details>'
          : '') +
        '<div class="importTools"><strong id="selection"></strong><div class="actions">' +
        btn('chooseUnique', '勾选所有非重复项') +
        btn('chooseNone', '清空选择') +
        '</div></div>' +
        form,
      (v) => {
        const selected = rows.flatMap((x, i) =>
          v['i' + i] ? [{ ...x, account: v['acct' + i] || x.account }] : [],
        );
        if (!selected.length) throw Error('请先勾选要记入的流水');
        return { action: 'add', rows: selected };
      },
      '确认记账',
    );
    const checks = Array.from($('fields').querySelectorAll('.importRow input[type=checkbox]'));
    function count() {
      let debit = 0,
        credit = 0,
        n = 0;
      checks.forEach((c, i) => {
        if (c.checked) {
          n++;
          if (rows[i].type === 'expense') debit += rows[i].amount;
          else credit += rows[i].amount;
        }
      });
      $('selection').textContent = '已选 ' + n + ' 笔 · 出 ' + yen(debit) + ' · 入 ' + yen(credit);
    }
    checks.forEach((c) => c.addEventListener('change', count));
    for (const name of ['chooseUnique', 'chooseNone']) {
      $('fields').querySelector('[data-act=' + name + ']').onclick = (e) => {
        e.stopPropagation();
        for (const c of checks)
          c.checked = name === 'chooseUnique' && c.closest('.importRow').dataset.overlap !== '1';
        count();
      };
    }
    count();
  }
  function importFile() {
    modal(
      '导入交易明细',
      sel('source', '文件来源', {
        auto: '从表头判断',
        wechat: '微信支付',
        ali: '支付宝',
        bank: '银行流水',
        custom: '其他银行 · 手动对应列',
      }) +
        sel('account', '未识别付款方式时记入', accounts(), 'wechat') +
        '<input name="file" type="file" accept=".csv,.xlsx" required><small>选择解压后的 CSV（UTF-8 / GB18030）或标准 XLSX 第一张表。银行流水需交易日期、金额及收支方向或借贷双列。单批 1000 笔，5 MB 以内。文件只在浏览器读取，确认后提交所选交易。</small>',
      async (v) => {
        if (v.file.size > 5000000) throw Error('请分段导入');
        const buf = await v.file.arrayBuffer();
        let rows;
        if (/\.xlsx$/i.test(v.file.name)) rows = await statementSheet(buf);
        else {
          let raw = new TextDecoder().decode(buf);
          if (raw.includes('�')) raw = new TextDecoder('gb18030').decode(buf);
          rows = C.csvRows(raw.replace(/^\uFEFF/, ''));
        }
        if (v.source === 'custom') return chooseColumns(rows, v.account);
        const result = C.parseRows(rows, v.account, v.source);
        preview(result.rows, result.skipped, result.warnings);
      },
      '预览',
    );
  }
  function chooseColumns(rows, account) {
    const headers = rows
      .slice(0, 100)
      .flatMap((row, i) =>
        row.filter(Boolean).length >= 2
          ? [[i, '第 ' + (i + 1) + ' 行 · ' + row.filter(Boolean).slice(0, 4).join(' / ').slice(0, 70)]]
          : [],
      );
    if (!headers.length) throw Error('找不到含多个字段的标题行');
    modal(
      '选择表头',
      sel('header', '选择列名所在行', Object.fromEntries(headers)) +
        '<small>只在本机对应列名，不会把原表发送给模型。请勿选择含卡号的列。</small>',
      (v) => {
        const index = Number(v.header);
        const cols = {
          '': '跳过',
          ...Object.fromEntries(
            rows[index].map((name, i) => ['c' + i, i + 1 + ' · ' + String(name).slice(0, 40)]),
          ),
        };
        const names = [
          '交易日期',
          '交易时间',
          '交易金额',
          '收支方向',
          '借方',
          '贷方',
          '交易对方',
          '摘要',
          '支付方式',
          '流水号',
          '交易状态',
        ];
        modal(
          '对应银行流水字段',
          '<small>单列金额搭配收支方向或正负号。借贷双列时借为支出、贷为收入。日期和时间在一起时只选日期。</small>' +
            names.map((k) => sel(k, k, cols, '')).join('') +
            box('signed', '单列金额中正数为收入，负数为支出'),
          (m) => {
            const result = C.mappedBank(
              rows,
              index,
              Object.fromEntries(names.map((k) => [k, m[k].slice(1)])),
              account,
              !!m.signed,
            );
            preview(result.rows, result.skipped, result.warnings);
          },
          '查看预览',
        );
      },
      '下一步',
    );
  }
  function reviewCards() {
    const cards = [];
    for (const x of d.issues)
      cards.push(
        '<h3 class="danger">' +
          esc(x.text) +
          '</h3>' +
          (x.gap ? '<small>与通知余额差 ' + yen(x.gap) + ' · 不自动补账</small>' : '') +
          (x.before ? line(byId(x.before)) : '') +
          line(byId(x.id)),
      );
    d.duplicates.forEach(([a, b], i) =>
      cards.push(
        '<h3>同日同额 · 待核对</h3>' +
          line(byId(a)) +
          line(byId(b)) +
          '<div class="actions">' +
          btn('merge', '补全到上方', i) +
          btn('keep', '两笔都保留', i) +
          '</div>',
      ),
    );
    for (const h of d.hints) {
      const x = byId(h.id);
      cards.push(
        '<small>' +
          esc(h.reason) +
          '</small>' +
          line(x) +
          (h.other ? line(byId(h.other)) : '') +
          '<div class="actions">' +
          (h.type === 'learn'
            ? btn('learn', '采用建议 · ' + M.display(h.code), h.id)
            : h.type === 'refund'
              ? btn('associate', '选择原消费', h.id)
              : btn('pair', '确认为本人划转', h.id)) +
          '</div>',
      );
    }
    return (
      '<div class="actions">' +
      btn('batch', '批量核对') +
      btn('learnMany', '核对分类建议') +
      btn('linked', '已合并 ' + d.links.length + ' 组') +
      '</div>' +
      cards
        .slice(recordsPage, recordsPage + 15)
        .map((t) => '<article>' + t + '</article>')
        .join('') +
      '<div class="actions">' +
      (recordsPage ? btn('previous', '上一页') : '') +
      (cards.length > recordsPage + 15 ? btn('next', '下一页') : '') +
      '</div>'
    );
  }
  function batch(list, requested, via = 'ledger') {
    list = list.filter((x) => x.kind === 'debit' && !x.parts && !x.pair && I.spent(x));
    if (!list.length) throw Error('未找到可批量归类的支出');
    if (list.length > 1000) throw Error('请先按日期、摘要或金额搜索，缩小到 1000 笔以内');
    modal(
      '批量核对 · ' + list.length + ' 笔',
      sel('category', '新分类', { '': '保留原分类', ...cats() }, requested) +
        sel('work', '与工作有关吗？', { '': '保持原样', yes: '计入上班成本', no: '不计入上班成本' }) +
        field('note', '统一备注（可留空）', '', 'text', 'maxlength="120"') +
        list
          .map((x, i) => box('c' + i, describe(x) + ' · ' + title(x) + ' ' + yen(x.amount), !!requested))
          .join(''),
      (v) => {
        if (!v.category && !v.work && !v.note) throw Error('请至少设置一项修改');
        const changes = list.flatMap((x, i) =>
          v['c' + i]
            ? [
                {
                  id: x.id,
                  category: v.category || undefined,
                  workCost: v.work ? v.work === 'yes' : undefined,
                  note: v.note || undefined,
                },
              ]
            : [],
        );
        if (!changes.length) throw Error('请勾选流水');
        return { action: 'batch', via, changes };
      },
      '确认修改所选流水',
    );
  }
  function approveHints(id) {
    const hints = d.hints.filter((x) => x.type === 'learn' && (!id || x.id === id)).slice(0, 200);
    if (!hints.length)
      return modal(
        '分类建议',
        '还没有足够的商品信息或相同的分类记录。手动确认同一商户、同一渠道和同一金额至少两次后，后续将提供建议。',
      );
    modal(
      '逐笔确认分类建议',
      hints
        .map((h, i) =>
          box(
            's' + i,
            describe(byId(h.id)) +
              ' ' +
              yen(byId(h.id).amount) +
              ' → ' +
              M.display(h.code) +
              ' · ' +
              h.reason,
            true,
          ),
        )
        .join(''),
      (v) => ({
        action: 'batch',
        changes: hints.flatMap((h, i) => (v['s' + i] ? [{ id: h.id, category: h.code }] : [])),
      }),
    );
  }
  function associate(x) {
    const hint = d.hints.find((h) => h.id === x.id);
    const options = d.entries
      .filter((y) => I.spent(y) && y.date <= x.date && y.amount >= x.amount)
      .sort((a, b) => Number(hint.options.includes(b.id)) - Number(hint.options.includes(a.id)));
    modal(
      '关联退款',
      line(x) +
        sel('other', '选择原支出', {
          '': '请选择',
          ...Object.fromEntries(
            options.map((y) => [
              y.id,
              (hint.options.includes(y.id) ? '推荐 · ' : '') + describe(y) + ' ' + yen(y.amount),
            ]),
          ),
        }) +
        '<small>关联只补充关系。退款已计入收到退款当月，不会再减一次。</small>',
      (v) => ({ action: 'associate', id: x.id, other: v.other }),
    );
  }
  const opNames = {
    reviewed: '核对通知',
    wish: '愿望清单',
    restore: '回退备份',
    backup: '手动备份',
    batch: '批量修订',
    merge: '合并补全',
    unlink: '分开流水',
    pair: '确认本人转账',
    unpair: '解除划转',
    associate: '退款关联',
    detach: '解除退款',
    add: '新增收支',
    edit: '修订流水',
    group: '归组',
    keep: '排除重复',
    remove: '移除手记',
    balance: '调整期初',
    undo: '撤销',
    goal: '新目标',
    save: '分配储蓄',
    drop: '移除计划',
    prefs: '授权与预留',
    account: '添加账户',
    bill: '固定支出',
    profile: '伙伴与预测设置',
  };
  function logbook() {
    modal(
      '操作记录 · 最近 80 次',
      btn('undo', '撤销最近一次账本操作') +
        d.log
          .map((x) =>
            item(
              opNames[x.action] || '调整',
              x.count + ' 项',
              M.localTime(x.at).slice(0, 16) + ' · ' + (x.origin === 'chat' ? '对话确认' : '账本'),
            ),
          )
          .join(''),
    );
  }
  function quick(value = '') {
    modal(
      '一句话记支出',
      field('text', '今天的支出', value, 'text', 'placeholder="午餐18，打车26" required') +
        sel('account', '付款账户', accounts()),
      (v) => {
        preview(C.quick(v.text, v.account, d.today));
      },
      '生成预览',
    );
  }
  function edit(x, code) {
    if (!x) return;
    if (x.kind === 'pending')
      return modal(
        '通知格式待核对',
        item('邮件时间', esc(when(x))) +
          '<p>这封邮件未识别到可靠的金额或方向，不计入收支。请用原通知核对，必要时另记一笔。</p>' +
          field('note', '核对备注', x.note, 'text', 'maxlength="120"'),
        (v) => ({ action: 'reviewed', id: x.id, reviewed: !x.reviewed, note: v.note }),
        x.reviewed ? '重新加入待核对' : '标记已核对',
      );
    if (x.receipt)
      return modal('收入簿收款', '请从收入簿撤销或调整，避免重复入账。' + link('/payroll', '进入收入簿'));
    const options =
      x.kind === 'pending' || x.to || x.original || x.pair || x.kind === 'refund' ? [] : M.options(x);
    const available = Object.fromEntries(options.map((k) => [k, M.labels[k]]));
    if (M.outgoing(x) && options.length) Object.assign(available, cats());
    const extra =
      (x.kind === 'debit' ? btn('split', '拆分', x.id) + btn('refund', '退款 / AA / 报销', x.id) : '') +
      (x.manual ? btn('remove', '删除手记', x.id) : '');
    const selected = code || M.classify(x).code;
    const editable =
      x.manual && !d.links.some((l) => l.id === x.id) && !x.origin && !x.to && !x.original && !x.parts;
    modal(
      '核对流水',
      esc(when(x) + ' ' + label(x) + ' ' + yen(x.amount)) +
        (x.original
          ? '<small>已关联 ' +
            esc(label(byId(x.original) || {})) +
            '</small>' +
            (!x.manual || x.origin ? btn('detach', '取消退款关联', x.id) : '')
          : '') +
        (x.pair ? btn('unpair', '解除本人划转', x.id) : '') +
        (x.supplement ? item('补充明细', esc(x.supplement)) : '') +
        (I.spent(x) ? box('workCost', '计入工作成本（餐饮、通勤等需自行确认）', x.workCost) : '') +
        (editable
          ? field('label', '摘要', x.label) +
            amt('amount', '金额', x.amount / 100) +
            field('date', '日期', x.date, 'date')
          : '') +
        (options.length
          ? sel('category', '综合账本分类', available, x.parts ? 'keep' : selected)
          : '<small>原始记录不支持直接改分类。</small>') +
        (x.parts ? '<small>重新选择分类会取消拆分。</small>' : '') +
        field('note', '备注', x.note, 'text', 'maxlength="120"') +
        field('group', '归组', x.group, 'text', 'maxlength="40"') +
        '<small>修订仅用于综合账本，原始银行流水保留。</small><div class="actions">' +
        extra +
        '</div>',
      options.length
        ? (v) => ({
            action: 'edit',
            id: x.id,
            ...v,
            workCost: I.spent(x) ? !!v.workCost : undefined,
            amount: editable ? C.cash(v.amount) : undefined,
            category: v.category === 'keep' ? undefined : v.category,
          })
        : null,
    );
    if (x.parts && options.length)
      $('form').elements.category.add(new Option('保留当前拆分', 'keep', true, true), 0);
  }
  async function ask(text) {
    if (replying || locked) return;
    const t = text.trim();
    if (!/^(记 |新增目标 )/.test(t) && interpret(t) !== false) return;
    if (t === '预算还剩多少') {
      const total = M.budgetReport(r.stats, d).total;
      chat.push(
        ['mine', t],
        ['', total ? '综合账本预算余额 ' + yen(total.remaining) + '，按退款前支出。' : '尚未设置总预算。'],
      );
      render();
      return;
    }
    if (t === '工资核对') return action('review');
    if (t.startsWith('记 ')) return quick(t.slice(2));
    const goal = t.match(/^新增目标\s+(.+)\s+(\d+(\.\d+)?)$/);
    if (goal) return confirmAction(t, { action: 'goal', name: goal[1], target: C.cash(goal[2]) });
    chat.push(['mine', t]);
    render();
    if (t === '本月结余')
      chat.push([
        '',
        '本月收入 ' +
          yen(r.stats.income) +
          '，净消费 ' +
          yen(r.stats.netSpent) +
          '，结余 ' +
          yen(r.stats.income - r.stats.netSpent) +
          '。',
      ]);
    else if (ws.guest || !d.scope.summary)
      chat.push(['', '本地指令以外的对话需要正式账号和摘要授权，未发送。']);
    else {
      const gen = epoch;
      replying = true;
      msg('正在生成只读建议…');
      try {
        const res = await ws.request('/api/agent/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: t,
            revision: d.revision,
            history: d.scope.history ? remote.slice(-6) : [],
          }),
        });
        const data = await res.json();
        if (epoch === gen) {
          chat.push(['', data.reply || data.error]);
          if (data.reply && d.scope.history)
            remote = [
              ...remote,
              { role: 'user', content: t },
              { role: 'assistant', content: data.reply.slice(0, 500) },
            ].slice(-6);
        }
      } catch {
        if (epoch === gen) chat.push(['', '暂时无法连接。']);
      } finally {
        replying = false;
        msg('');
      }
    }
    render();
  }
  function dayReview() {
    const today = M.summarize(d.ledger.filter((x) => x.date === d.today)),
      p = d.payroll,
      day = p.days.find((x) => x.date === d.today);
    const base =
      p.plan.mode === 'monthly' && day?.work && p.workdays
        ? Math.round(p.plan.salary / p.workdays)
        : day?.earned || 0;
    const extra = [...p.jobs, ...p.adjustments]
      .filter((x) => x.date === d.today)
      .reduce((v, x) => v + x.total, 0);
    const earned = base + extra + (day?.sessionPay || 0) + (day?.extra || 0) - (day?.deduction || 0);
    return { today, earned };
  }
  function petMessage() {
    const { today, earned } = dayReview(),
      n = checkTotal();
    const hr = Number(M.localTime(Date.now()).slice(11, 13));
    const mood = d.profile?.style || 'warm';
    const lead =
      mood === 'brief'
        ? ''
        : mood === 'fun'
          ? '冒泡啦！'
          : hr >= 18
            ? '今天辛苦了。'
            : hr < 10
              ? '早上好。'
              : '来看看今天的账。';
    return (
      lead +
      ' 今日净消费 ' +
      yen(today.netSpent) +
      '，' +
      (earned ? '预计劳动结余 ' + yen(earned - today.netSpent) + '。' : '暂未记录劳动收入。') +
      (n ? '还有 ' + n + ' 笔待核对。' : '已完成本轮核对。')
    );
  }
  function recap() {
    const { today, earned } = dayReview();
    modal(
      nick() + '的今日复盘',
      pet() +
        stats([
          ['劳动估算', yen(earned)],
          ['净消费', yen(today.netSpent)],
          ['劳动结余', yen(earned - today.netSpent)],
        ]) +
        '<p class="tip">' +
        esc(petMessage()) +
        '</p><small>按已记工作和当日排班估算，月薪按当月工作日折算。今日劳动估算不重复计入到账收入。</small><div class="actions">' +
        btn('check', '去核对') +
        btn('companion', '聊几句') +
        btn('profile', '偏好设置') +
        '</div>' +
        d.entries
          .filter((x) => x.date === d.today)
          .slice(0, 10)
          .map(line)
          .join(''),
    );
  }
  function profile() {
    const z = d.profile || {};
    modal(
      '伙伴与预测偏好',
      sel('style', '伙伴语气', { warm: '温暖陪伴', brief: '简洁汇报', fun: '活泼鼓励' }, z.style) +
        box('quiet', '免打扰，收起首页主动复盘', z.quiet) +
        field('minutes', '每日往返通勤分钟', z.minutes || 0, 'number', 'required min="0" max="720"') +
        amt('hours', '每月总投入小时（含通勤，0 自动估算）', (z.hours || 0) / 100) +
        amt('due', '下个发薪日预计到账（仅用于模拟）', (z.due || 0) / 100),
      (v) => ({
        action: 'profile',
        style: v.style,
        quiet: !!v.quiet,
        minutes: +v.minutes,
        hours: C.cash(v.hours),
        due: C.cash(v.due),
      }),
    );
  }
  function workPanel() {
    const w = I.work(d);
    return (
      '<section><div class="row"><h2>上班值多少</h2>' +
      btn('work', '查看构成') +
      '</div>' +
      stats([
        ['工作成本', yen(w.total)],
        ['预计净收益', yen(w.net)],
        ['综合时薪', w.rate === null ? '待填工时' : yen(w.rate)],
      ]) +
      '<small>只统计主动标记的工作支出，已扣关联退款。请核对出勤与投入时间。</small></section>'
    );
  }
  function workDetail() {
    const w = I.work(d);
    modal(
      '本月工作收益',
      item('预计到手减工作成本', yen(w.net)) +
        item('已核对到账减工作成本', yen(w.actual)) +
        item(
          '计入时间',
          w.hours.toFixed(1) + ' 小时',
          d.profile?.hours
            ? '自填含通勤总时长'
            : '按排班或打卡时段，加登记的时薪、加班与通勤估算。计件工时请手填。',
        ) +
        item('工作相关退款', yen(w.refunds)) +
        w.groups
          .map((g, i) =>
            item(
              (i ? '工作日' : '无工作记录日') + '平均净消费',
              g.n ? yen(Math.round(g.c / g.n)) : '暂无',
              g.n + ' 个有账单的日期',
            ),
          )
          .join('') +
        '<div class="actions">' +
        btn('profile', '调整时间') +
        btn('batch', '标记工作支出') +
        '</div>' +
        w.costs.map(line).join(''),
    );
  }
  function forecast() {
    const f = I.forecast(d, r.total);
    modal(
      '未来 30 天资金预测',
      stats([
        ['当前资产', yen(r.total)],
        ['30 天后', yen(f.end)],
        ['最低点', yen(f.low.balance)],
      ]) +
        '<p class="tip">' +
        f.low.date +
        ' 预计余额最低。' +
        (f.low.balance < 0 ? '预计有资金缺口，请检查到期计划。' : '') +
        '</p>' +
        '<small>从明天起，计入固定计划和手填的单次预计工资。' +
        (f.observed >= 7
          ? '过去 30 天按日均支出 ' + yen(f.rate) + ' 推算，剔除同名同额固定支出，未记录日按 0 计算。'
          : '近 30 天消费记录不足 7 天，仅推算已设置的收支。') +
        ' 未扣除仅用于预算的目标和备用金。</small>' +
        btn('profile', '设置预计工资') +
        f.days
          .map((x) =>
            item(
              x.date,
              yen(x.balance),
              [x.pay ? '预计到账 ' + yen(x.pay) : '', ...x.bills.map((b) => b.name + ' −' + yen(b.amount))]
                .filter(Boolean)
                .join(' · '),
            ),
          )
          .join(''),
    );
  }
  function analysis(month = d.today.slice(0, 7)) {
    const z = I.monthly(d, month),
      s = z.stats;
    const last = I.shift(month + '-01', -1).slice(0, 7);
    const previous = I.monthly(d, last);
    const diffs = M.purchases
      .map((k) => [k, s.totals[k] - previous.stats.totals[k]])
      .sort((a, b) => b[1] - a[1]);
    const top = diffs.filter((x) => x[1] > 0).slice(0, 3);
    const dates = new Map(z.days.map((x) => [x.date, x.netSpent]));
    const start = month + '-01';
    const peak = Math.max(1, ...dates.values());
    let calendar =
      '<div class="calendar">' +
      ['一', '二', '三', '四', '五', '六', '日'].map((k) => '<small>' + k + '</small>').join('') +
      '<span></span>'.repeat((new Date(start).getUTCDay() + 6) % 7);
    for (let i = 0; i < 31; i++) {
      const date = I.shift(start, i);
      if (!date.startsWith(month)) break;
      const n = dates.get(date);
      calendar += btn(
        'date',
        String(i + 1),
        date,
        n == null ? 'empty' : n > peak * 0.65 ? 'hot' : n > 0 ? 'mid' : 'cool',
      );
    }
    modal(
      month + ' 收支报告',
      '<div class="actions">' +
        btn('analysis', '上个月', last) +
        btn('analysis', '本月') +
        btn('annual', '查看全年', month.slice(0, 4)) +
        '</div>' +
        stats([
          ['收入', yen(s.income)],
          ['净消费', yen(s.netSpent)],
          ['结余', yen(s.income - s.netSpent)],
        ]) +
        '<small>含暂计工资 ' +
        yen(s.provisionalSalary) +
        '，退款 ' +
        yen(s.totals.refund) +
        ' 已冲减消费。</small>' +
        '<p class="tip">' +
        (previous.days.length && z.days.length
          ? '对比上月全月，净消费变化 ' +
            yen(s.netSpent - previous.stats.netSpent) +
            '。退款前增加较多的类别有 ' +
            (top.map(([k, v]) => M.labels[k] + ' +' + yen(v)).join('、') || '无') +
            '。'
          : '连续两个月有数据后可比较支出变化。') +
        '</p>' +
        calendar +
        '</div><small>颜色越深，当日净消费越高。点日期查看明细。</small>' +
        item('20 元以内的小额消费', yen(z.small), z.count + ' 项 · 以下均为退款前，拆分分项计算') +
        '<h3>分类支出</h3>' +
        M.purchases
          .filter((k) => s.totals[k])
          .map((k) => item(M.labels[k], yen(s.totals[k])))
          .join('') +
        '<h3>商户或摘要排行</h3>' +
        z.shops.map(([k, v]) => item(k, yen(v))).join(''),
    );
  }
  function annual(year) {
    const rows = Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0'));
    const s = M.summarize(d.ledger.filter((x) => x.date?.startsWith(year + '-')));
    modal(
      year + ' 年度报告',
      stats([
        ['收入', yen(s.income)],
        ['净消费', yen(s.netSpent)],
        ['结余率', s.income ? ((1 - s.netSpent / s.income) * 100).toFixed(1) + '%' : '暂无'],
      ]) +
        rows
          .map((m) => {
            const z = I.monthly(d, m);
            return item(
              m,
              btn('analysis', z.days.length ? '结余 ' + yen(z.stats.income - z.stats.netSpent) : '无数据', m),
              z.days.length ? '净消费 ' + yen(z.stats.netSpent) : '',
            );
          })
          .join('') +
        '<div class="actions">' +
        btn('annual', '上一年', String(+year - 1)) +
        btn('annual', '今年', d.today.slice(0, 4)) +
        '</div>',
    );
  }
  const adjKinds = {
    hourly: '时薪',
    overtime: '加班',
    bonus: '奖金 / 补贴',
    insurance: '社保 / 公积金',
    tax: '个税',
    late: '迟到 / 早退',
    deduction: '其他扣款',
  };
  async function payrollPost(body) {
    const res = await ws.request('/api/payroll?month=' + d.payroll.month, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, revision: d.payroll.revision }),
    });
    const value = await res.json();
    if (!res.ok) throw Error(value.error || '工资保存失败');
    await load();
    msg('收入簿已更新，请在工资条内管理补扣项目');
  }
  function payslip() {
    const p = d.payroll;
    modal(
      '本月工资条',
      item('基本与打卡收入', yen(p.base)) +
        item('请假扣款', yen(-p.deducted)) +
        item('兼职工作量', yen(p.piece)) +
        item('补贴及补扣合计', yen(p.extra), '含以下调整项和原考勤补贴') +
        p.adjustments
          .map((a) =>
            item(
              a.name + ' ' + yen(a.total),
              btn('delAdj', '移除', a.id),
              a.date + ' · ' + adjKinds[a.kind] + (a.hours ? ' ' + a.hours / 100 + ' 小时' : ''),
            ),
          )
          .join('') +
        item('预计应收', yen(p.expected)) +
        item('已核对到账', yen(p.received)) +
        '<small>已含在原工资或考勤里的项目无需再记。个税和社保按实际金额手填。</small>' +
        btn('adjust', '添加时薪、奖金或扣款'),
    );
  }
  function adjust() {
    modal(
      '收入调整',
      sel('kind', '项目', adjKinds) +
        field('date', '工作日期', d.today, 'date') +
        field('name', '名称 / 雇主') +
        amt('rate', '时薪或单项金额') +
        '<div id="hrs">' +
        amt('hours', '小时数（加班请填实际加班单价）', 1) +
        '</div>',
      (v) =>
        payrollPost({
          action: 'adjust',
          date: v.date,
          name: v.name,
          kind: v.kind,
          rate: C.cash(v.rate),
          hours: C.cash(v.hours),
        }),
    );
    $('form').elements.kind.onchange = (e) =>
      ($('hrs').hidden = !['hourly', 'overtime'].includes(e.target.value));
  }
  function reply(t, text) {
    chat.push(['mine', t], ['', text]);
    render();
  }
  async function memoryApi(method = 'GET', body) {
    const res = await ws.request('/api/workspace/memory', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || '请登录正式账号管理个人记忆');
    return result;
  }
  async function memoryPanel(text = '') {
    if (ws.guest)
      return modal(
        '个人记忆',
        '体验账本不会保存个人记忆。正式账号可在这里管理偏好，外发给模型需要另行授权。',
      );
    const state = await memoryApi();
    modal(
      '个人记忆',
      box('enabled', '启用个人记忆', state.enabled) +
        '<small>保存到本账号。仅在开启 AI 摘要和记忆授权后随问题发送。请勿填写密码、卡号等敏感信息。</small>' +
        field('text', '希望伙伴记住的偏好', text, 'text', 'maxlength="500"') +
        state.items.map((x) => item(x.text, btn('forget', '删除', x.id))).join(''),
      async (v) => {
        if (v.text.trim() && !v.enabled) throw Error('请勾选启用个人记忆');
        if (!!v.enabled !== state.enabled) await memoryApi('POST', { enabled: !!v.enabled });
        if (v.text.trim()) await memoryApi('POST', { text: v.text });
        remote = [];
        close();
        msg('个人记忆已更新');
      },
    );
  }
  function interpret(t) {
    if (t.startsWith('记住')) return memoryPanel(t.replace(/^记住[：:， ]*/, ''));
    if (/^(今日复盘|晚间复盘)$/.test(t)) return recap();
    if (/^(未来30天|现金流预测)$/.test(t)) return forecast();
    if (/^(本月报告|支出分析)$/.test(t)) return analysis();
    if (/上班成本|工作成本|实际时薪|为上班/.test(t)) {
      const w = I.work(d);
      return reply(
        t,
        '本月主动标记了 ' +
          w.costs.length +
          ' 笔，扣除关联退款后的工作成本 ' +
          yen(w.total) +
          '。预计劳动净收益 ' +
          yen(w.net) +
          '，' +
          (w.rate === null ? '需要补充工时。' : '综合时薪约 ' + yen(w.rate) + '。'),
      );
    }
    const mark = t.match(/^(?:帮我)?把(.+?)(?:改成|改为|归到|归为|记为|标记为)(.+?)[。！]?$/);
    if (mark) {
      const subject = mark[1],
        target = mark[2],
        code = Object.keys(cats()).find((k) => M.display(k).split(' / ').at(-1) === target);
      if (!code) return reply(t, '未找到这个分类，请在账本中选择明细。');
      const prior = /这些|这几笔|它们|刚才/.test(subject);
      const date = /昨天|昨日/.test(subject)
        ? I.shift(d.today, -1)
        : /今天|今日/.test(subject)
          ? d.today
          : '';
      const price = subject.match(/(\d+(?:\.\d+)?)元/);
      const count = subject.match(/([一二三四五六七八九十]|\d+)笔/);
      const expected = count ? Number(count[1]) || '零一二三四五六七八九十'.indexOf(count[1]) : 0;
      const channel = subject.match(/微信|支付宝|美团|抖音/)?.[0];
      if (!prior && !date && !price && !channel)
        return reply(t, '请指定日期、金额或渠道，或先查询一组消费。');
      const list = d.entries.filter(
        (x) =>
          I.spent(x) &&
          (!prior || context.ids?.includes(x.id)) &&
          (!date || x.date === date) &&
          (!price || x.amount === C.cash(price[1])) &&
          (!channel ||
            [M.channelOf(x), srcName[x.origin], accounts()[x.account]].join(' ').includes(channel)) &&
          (!/晚上|晚间/.test(subject) || (x.time && +x.time.slice(0, 2) >= 18)),
      );
      if (
        !list.length ||
        (expected && list.length !== expected) ||
        (price && !date && !channel && list.length !== 1)
      )
        return reply(t, '找到 ' + list.length + ' 笔，无法唯一确定范围。请先在账本核对或补充筛选条件。');
      return batch(list, code, 'chat');
    }
    if (/为什么|变化|多花|哪里花/.test(t) && /月|消费|支出/.test(t)) {
      const a = I.monthly(d, d.today.slice(0, 7)),
        b = I.monthly(d, I.shift(d.today.slice(0, 7) + '-01', -1).slice(0, 7));
      if (!a.days.length || !b.days.length) return reply(t, '还缺少连续两个月的记录，暂时无法比较。');
      const ranked = M.purchases
        .map((k) => [k, a.stats.totals[k] - b.stats.totals[k]])
        .sort((x, y) => y[1] - x[1]);
      return reply(
        t,
        '对比上月全月，本月净消费变化 ' +
          yen(a.stats.netSpent - b.stats.netSpent) +
          '。退款前增长较多的分类有 ' +
          (ranked
            .filter((x) => x[1] > 0)
            .slice(0, 3)
            .map(([k, n]) => M.labels[k] + ' +' + yen(n))
            .join('、') || '无') +
          '。这只是账面差异。',
      );
    }
    const query = I.question(d, t, context);
    if (query) {
      context = {
        when: query.when,
        platform: query.platform,
        code: query.code,
        ids: query.rows.map((x) => x.id),
      };
      return reply(
        t,
        query.period +
          ' · ' +
          (query.platform || '') +
          (query.code ? M.display(query.code) : '全部消费') +
          ' ' +
          yen(query.amount) +
          '，共 ' +
          query.rows.length +
          ' 项（退款前）。可以追问「那上个月呢」或「把这些归为晚餐」。',
      );
    }
    return false;
  }
  function demo() {
    if (!ws.guest) return;
    const rows = [];
    for (let n = 1; n <= 50; n++) {
      const date = I.shift(d.today, -n),
        account = 'wechat',
        ref = 'sample-' + date;
      rows.push({
        date,
        time: '12:10',
        label: '街角餐厅',
        amount: 1500,
        category: n > 3 ? 'food:lunch' : 'unknown',
        account,
        type: 'expense',
        ref,
      });
      if (n % 3 === 0)
        rows.push({
          date,
          time: '08:25',
          label: '通勤地铁',
          amount: 380,
          category: 'transport:metro',
          account,
          type: 'expense',
          ref: ref + '-m',
        });
      if (n % 6 === 0)
        rows.push({
          date,
          time: '16:12',
          label: '周末书店',
          amount: 3900,
          category: 'shopping',
          account,
          type: 'expense',
          ref: ref + '-b',
        });
      if (n === 8)
        rows.push({
          date,
          label: '周末书店',
          amount: 1500,
          category: 'refund',
          origin: 'wechat',
          unlinked: true,
          account,
          type: 'refund',
          ref: ref + '-return',
        });
    }
    preview(rows);
  }
  function companion() {
    const completed = d.goals.filter((x) => x.saved >= x.target).length;
    const days = new Set(d.entries.map((x) => x.date).filter(Boolean)).size;
    modal(
      nick() + ' · 伙伴小屋',
      pet() +
        '<p class="tip">' +
        esc(d.profile?.quiet ? '已开启免打扰，点今日复盘查看明细。' : petMessage()) +
        '</p>' +
        '<div class="actions">' +
        btn('companion', '聊几句') +
        btn('weekly', '七日回顾') +
        btn('recap', '今日复盘') +
        btn('profile', '调整语气') +
        '</div>' +
        '<h3>我的勋章</h3>' +
        [
          [days, 7, '七天有账'],
          [r.xp, 30, '分类达人'],
          [completed, 1, '第一个储蓄目标'],
        ]
          .map(([n, goal, t]) => item(t, n >= goal ? '已点亮' : n + ' / ' + goal))
          .join('') +
        btn('level', '查看升级规则'),
    );
  }
  function weekly(offset = 0) {
    const end = I.shift(d.today, offset * 7),
      start = I.shift(end, -6);
    const week = M.summarize(d.ledger.filter((x) => x.date >= start && x.date <= end));
    const prev = d.ledger.filter((x) => x.date >= I.shift(start, -7) && x.date < start);
    const before = M.summarize(prev);
    const ranking = M.purchases
      .map((k) => [k, week.totals[k] - before.totals[k]])
      .sort((a, b) => b[1] - a[1]);
    const [key, delta] = ranking[0];
    const note = prev.length
      ? '比前七天净消费变化 ' +
        yen(week.netSpent - before.netSpent) +
        '。' +
        (delta > 0 ? M.labels[key] + ' 增加最多，退款前增加 ' + yen(delta) + '。' : '')
      : '前七天没有记录，暂不比较。';
    const days = Array.from({ length: 7 }, (_, n) => {
      const date = I.shift(start, n),
        rows = d.ledger.filter((x) => x.date === date);
      return { date, amount: M.summarize(rows).netSpent, has: rows.length };
    });
    const maximum = Math.max(1, ...days.map((x) => x.amount));
    modal(
      '七日回顾',
      '<small>' +
        start +
        ' 至 ' +
        end +
        '</small>' +
        stats([
          ['收入', yen(week.income)],
          ['净消费', yen(week.netSpent)],
          ['结余', yen(week.income - week.netSpent)],
        ]) +
        '<p class="tip">' +
        esc(note) +
        '</p>' +
        days
          .map(
            (x) =>
              '<div class="dayBar"><small>' +
              x.date.slice(5) +
              '</small><progress value="' +
              Math.max(0, x.amount) +
              '" max="' +
              maximum +
              '"></progress>' +
              btn('date', x.has ? yen(x.amount) : '无记录', x.date) +
              '</div>',
          )
          .join('') +
        '<div class="actions">' +
        (offset ? btn('weekly', '近七天') : btn('lastWeek', '前七天')) +
        btn('analysis', '月度报告') +
        '</div>',
    );
  }
  function punchCard() {
    const p = d.payroll,
      day = p.days.find((x) => x.date === d.today),
      x = d.punch;
    const status = [x.am ? '上午' : '', x.pm ? '下午' : ''].filter(Boolean).join('、');
    const work =
      p.plan.mode === 'monthly'
        ? day.leave || (day.work ? '排班工作日' : '休息日')
        : status
          ? status + '已打卡'
          : '今天还没打卡';
    return (
      '<section class="punch"><div class="row"><div><h3>' +
      esc(work) +
      '</h3><small>' +
      esc(d.today) +
      ' · ' +
      { daily: '日薪制', monthly: '月薪按排班', piece: '按件 / 课时' }[p.plan.mode] +
      (x.sessions.length ? ' · 工作量 ' + x.sessions.length + ' 笔' : '') +
      '</small></div>' +
      btn(
        'punch',
        p.plan.mode === 'piece' ? '记工作量' : p.plan.mode === 'monthly' ? '查看排班' : '今日打卡',
      ) +
      '</div></section>'
    );
  }
  async function changeDay(payload) {
    const res = await ws.request('/api/day', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: d.today, expectedVersion: d.punch.version, ...payload }),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || '打卡未成功');
    await load();
    msg('今日记录已更新，劳动收入和实际到账分别计算');
  }
  function punch() {
    const x = d.punch,
      p = d.payroll,
      day = p.days.find((y) => y.date === d.today);
    modal(
      '今日出勤 · ' + d.today,
      (p.plan.mode === 'monthly'
        ? '<p class="tip">今日' +
          esc(day.leave || (day.work ? '排班上班' : '休息')) +
          '，月薪按排班与请假计算，打卡仅记录出勤。</p>'
        : p.plan.mode === 'piece'
          ? '<small>请按实际完成量登记。勾选出勤不会增加计件工资。</small>'
          : '<small>全天 ' +
            yen(p.plan.full) +
            ' · 半天 ' +
            yen(p.plan.half) +
            '。取消勾选可修正打卡，不会改变消费。</small>') +
        box('am', '上午出勤', x.am) +
        box('pm', '下午出勤', x.pm) +
        '<div class="actions">' +
        btn('session', '登记课时 / 件数') +
        btn('adjust', '登记时薪') +
        link('/payroll', '请假与调休') +
        '</div>' +
        x.sessions
          .map((j) =>
            item(j.label + ' ' + yen(Math.round(j.amount * 100)), btn('delSession', '移除', j.id), j.time),
          )
          .join(''),
      (v) => {
        const now = M.localTime(Date.now()).slice(11, 16);
        return changeDay({
          am: !!v.am,
          pm: !!v.pm,
          ...(v.am && !x.am ? { amTime: now } : {}),
          ...(v.pm && !x.pm ? { pmTime: now } : {}),
        });
      },
      '保存出勤',
    );
  }
  function session() {
    modal(
      '今日计件 / 课时',
      field('label', '项目名称', '授课') +
        amt('rate', '每份单价') +
        amt('qty', '完成数量', 1) +
        '<small>按单价乘数量计入今日应收。已在收入簿登记的工作请勿重复添加。</small>',
      (v) => {
        const total = Math.round((C.cash(v.rate) * C.cash(v.qty)) / 100);
        if (!total || total > 100000000) throw Error('请核对数量和单价');
        return changeDay({
          addSession: {
            amount: total / 100,
            label: (v.label + ' × ' + v.qty).slice(0, 20),
            time: M.localTime(Date.now()).slice(11, 16),
          },
        });
      },
    );
  }
  function backupPanel() {
    modal(
      '综合账本备份',
      '<small>账号内保留最近 7 个有备份的日期。每天首次修改前自动保存，手动备份会覆盖当天版本。包含手记、分类、钱包、计划和偏好，不覆盖银行通知、工资、考勤、个人记忆或 AI 授权。体验账号到期后一并清除。</small>' +
        '<div class="actions">' +
        btn('backup', '保存今日版本') +
        (!ws.guest ? link('/account', '导出完整工作区') : '') +
        '</div>' +
        d.backups.map((k) => item(k.slice(0, 10), btn('restore', '回到此版本', k))).join(''),
    );
  }
  function wishes() {
    return (
      '<section><div class="row"><h2>愿望清单</h2>' +
      btn('wish', '先想一想') +
      '</div><small>冷静期不会冻结余额或自动消费。</small>' +
      (d.wishes || [])
        .map((x) =>
          item(
            x.name + ' · ' + yen(x.amount),
            btn('dropWish', '移除', x.id),
            (x.ready > Date.now()
              ? '还有 ' + Math.ceil((x.ready - Date.now()) / 86400000) + ' 天'
              : '可以重新考虑了') +
              ' · 购买后可支配 ' +
              yen(r.free - x.amount),
          ),
        )
        .join('') +
      '</section>'
    );
  }
  function extraAction(a, id, x) {
    switch (a) {
      case 'punch':
        return punch();
      case 'session':
        return session();
      case 'delSession':
        return modal('移除本次工作量', '移除后会更新当月应收。', () => changeDay({ removeSessionId: id }));
      case 'backups':
        return backupPanel();
      case 'backup':
        return confirmAction('将当前综合账本保存为今日版本，覆盖当天旧备份？', { action: a });
      case 'restore':
        return confirmAction(
          '恢复到 ' + id.slice(0, 10) + ' 的综合账本，近期手记与计划将回退，可撤销一次。',
          { action: a, file: id },
        );
      case 'wish':
        return modal(
          '冷静一下',
          field('name', '想买什么') +
            amt('price', '预计金额') +
            sel('days', '想几天？', { 1: '一天', 3: '三天', 7: '一周', 14: '两周', 30: '三十天' }, '3'),
          (v) => ({ action: a, name: v.name, amount: C.cash(v.price), days: +v.days }),
        );
      case 'dropWish':
        return confirmAction('移除这条愿望？', { action: 'drop', list: 'wishes', id });
      case 'batch':
        return batch(tab === 1 || mode === 'check' ? filtered() : d.entries);
      case 'filter':
        return modal(
          '组合筛选',
          field('start', '开始日期', criteria.start, 'date', '') +
            field('end', '结束日期', criteria.end, 'date', '') +
            sel(
              'source',
              '来源',
              { '': '所有来源', notice: '银行通知', manual: '手记及收入簿', ...srcName },
              criteria.source,
            ) +
            sel('category', '包含分类', { '': '所有分类', ...cats(), ...kinds }, criteria.category) +
            field(
              'min',
              '最低单笔金额',
              criteria.min ? criteria.min / 100 : '',
              'number',
              'min="0" step=".01"',
            ) +
            '<small>可叠加关键词。拆分交易按整笔显示。点所有明细可清空筛选。</small>',
          (v) => {
            if (v.start && v.end && v.start > v.end) throw Error('开始日期不能晚于结束日期');
            criteria = { ...v, min: v.min ? C.cash(v.min) : 0 };
            limit = 40;
            close();
            render();
          },
          '应用筛选',
        );
      case 'download': {
        const list = filtered();
        return modal(
          '导出当前范围',
          '将 ' +
            list.length +
            ' 条交易下载到本机。含分类、收支、商户、备注和工作标记，请妥善保存。原始邮件、卡号和授权信息不导出。',
          () => {
            const text = I.csv(list);
            const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8;' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = '薪动账本-' + d.today + '.csv';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            close();
          },
          '确认下载 CSV',
        );
      }
      case 'learn':
        return approveHints(id);
      case 'learnMany':
        return approveHints();
      case 'linked':
        return modal(
          '已合并的交易',
          d.links
            .map(
              (l) =>
                line(byId(l.id)) +
                item((l.auto ? '自动匹配' : '已确认') + ' · ' + l.label, btn('unlink', '分开', l.other)),
            )
            .join('') || '暂无已合并交易',
        );
      case 'unlink':
        return confirmAction('分开后将恢复两笔独立收支。', {
          action: 'unlink',
          id: d.links.find((x) => x.other === id).id,
          other: id,
        });
      case 'merge':
      case 'keep': {
        const [base, other] = d.duplicates[+id];
        return confirmAction(
          a === 'merge'
            ? '保留上方交易的金额与分类，吸收下方商品等补充字段。下方记录将退出重复统计，可在已合并中分开。'
            : '保留两笔独立收支？',
          { action: a, id: base, other },
        );
      }
      case 'pair':
        return confirmAction('确认两笔均为本人账户间划转，排除收入和消费？', {
          action: a,
          id,
          other: d.hints.find((h) => h.id === id && h.type === 'transfer').other,
        });
      case 'unpair':
        return confirmAction('恢复两笔原始分类？', { action: a, id });
      case 'associate':
        return associate(x);
      case 'detach':
        return confirmAction('取消退款关联，保留退款流水？', { action: a, id });
      case 'previous':
      case 'next':
        recordsPage = Math.max(0, recordsPage + (a === 'next' ? 15 : -15));
        render();
        scrollTo(0, 0);
        return;
      case 'log':
        return logbook();
      case 'profile':
        return profile();
      case 'forecast':
        return forecast();
      case 'recap':
        return recap();
      case 'weekly':
        return weekly();
      case 'sample':
        return demo();
      case 'petTalk':
        return companion();
      case 'lastWeek':
        return weekly(-1);
      case 'companion':
        showTab(2);
        return reply('今天过得怎么样？', petMessage());
      case 'analysis':
        return analysis(id || undefined);
      case 'annual':
        return annual(id);
      case 'date':
        showTab(1);
        q = id;
        render();
        return;
      case 'work':
        return workDetail();
      case 'payslip':
        return payslip();
      case 'adjust':
        return adjust();
      case 'delAdj':
        return modal('移除工资调整', '仅删除此项调整，已关联的到账不变。', () =>
          payrollPost({ action: 'remove', list: 'adjustments', id }),
        );
      case 'memory':
        return memoryPanel();
      case 'forget':
        return modal('删除个人记忆', '确定删除此条记忆？', async () => {
          await memoryApi('DELETE', { id });
          remote = [];
          await memoryPanel();
        });
      case 'clearChat':
        epoch++;
        chat = [];
        remote = [];
        context = {};
        render();
        return;
      case 'csv':
        return importFile();
    }
  }
  function action(a, id, t) {
    if (locked || !d || busy) return;
    const x = byId(id);
    switch (a) {
      case 'themes':return selectTheme();
      case 'useSkin':return saveTheme(id);
      case 'grow':
        return companion();
      case 'level':
        return modal(
          nick() + '的成长记录',
          item(
            '当前称号',
            ['记账新手', '分类能手', '账本管家', '理财伙伴'][Math.min(3, Math.floor(r.xp / 10))],
          ) +
            '<p>每归类 10 笔升一级。按现有记录计算，删除或撤销会同步调整。</p>' +
            btn('check', '一起核对'),
        );
      case 'tab':
        return showTab(+id);
      case 'book':
        return showTab(1);
      case 'check':
        return showTab(1, 'check');
      case 'more':
        limit += 40;
        $('rows').innerHTML = rows();
        break;
      case 'add':
        return add();
      case 'in':
        return add('income');
      case 'move':
        return add('move');
      case 'refund':
        return add('refund', x);
      case 'ask':
        return ask(t);
      case 'quick':
        return quick();
      case 'edit':
        return edit(x);
      case 'remove':
        return confirmAction('移除 ' + label(x) + ' ' + yen(x.amount) + '？银行流水不变。', {
          action: 'remove',
          id,
        });
      case 'undo':
        if (!d.canUndo) return msg('没有可撤销的综合账本操作');
        return confirmAction('撤销最近一次综合账本操作？', { action: 'undo' });
      case 'split':
        return modal(
          '拆分 ' + yen(x.amount),
          sel('one', '第一类', cats()) + amt('amount', '第一类金额') + sel('two', '剩余金额归入', cats()),
          (v) => {
            const n = C.cash(v.amount);
            return {
              action: 'edit',
              id,
              parts: [
                { amount: n, category: v.one },
                { amount: x.amount - n, category: v.two },
              ],
            };
          },
        );
      case 'group': {
        const list = d.entries.filter((x) => x.kind === 'debit');
        return modal(
          '多笔归为同一件事',
          field('name', '事件名称') +
            '<small>保留每笔原始金额。可搜索事件名称查看。</small>' +
            list
              .map(
                (x, i) =>
                  `<label><input name="i${i}" type="checkbox">${esc(x.date + ' ' + label(x) + ' ' + yen(x.amount))}</label>`,
              )
              .join(''),
          (v) => ({ action: 'group', name: v.name, ids: list.filter((_, i) => v['i' + i]).map((x) => x.id) }),
        );
      }
      case 'account':
        return modal(
          '添加钱包或负债账户',
          field('name', '名称') +
            field('initial', '期初余额，负债填负数', 0, 'number', 'required step="0.01"'),
          (v) => ({ action: 'account', name: v.name, initial: Math.round(Number(v.initial) * 100) }),
        );
      case 'balance':
        return modal(
          '调整期初余额',
          field(
            'initial',
            '不含已登记收支，负债填负数',
            d.accounts.find((x) => x.id === id).initial / 100,
            'number',
            'required step="0.01"',
          ),
          (v) => ({ action: 'balance', id, initial: Math.round(Number(v.initial) * 100) }),
        );
      case 'bill':
        return modal(
          '每月固定支出',
          field('name', '名称', x?.merchant || x?.label || '') +
            amt('amount', '金额', x ? x.amount / 100 : '') +
            field(
              'day',
              '每月几号（短月按月底）',
              x ? +x.date.slice(-2) : 1,
              'number',
              'required min="1" max="31"',
            ),
          (v) => ({ action: 'bill', name: v.name, amount: C.cash(v.amount), day: +v.day }),
        );
      case 'unbill':
        return confirmAction('移除这项固定支出计划？', { action: 'drop', id, list: 'bills' });
      case 'goal':
        return modal('新目标', field('name', '目标名称') + amt('target', '目标金额'), (v) => ({
          action: 'goal',
          name: v.name,
          target: C.cash(v.target),
        }));
      case 'save': {
        const g = d.goals.find((x) => x.id === id);
        return modal(
          g.name,
          amt('saved', '已分配金额（总计）', g.saved / 100) +
            '<small>只划分预算，不会转账。</small>' +
            btn('ung', '移除目标', id),
          (v) => ({ action: 'save', id, saved: C.cash(v.saved) }),
        );
      }
      case 'ung':
        return confirmAction('移除目标并释放预留金额？', { action: 'drop', list: 'goals', id });
      case 'prefs':
        return modal(
          '备用金与 AI 授权',
          amt('reserve', '备用金（元）', d.reserve / 100) +
            '<small>自由提问会发给外部模型，可能切换备用模型。默认关闭。撤销不会收回已经发送的信息。发送本次问题及勾选内容。在线历史只在当前页面暂存，刷新或清空会话后移除。</small>' +
            Object.entries({
              summary: '允许发送本月收支、预算、分类摘要',
              pay: '附上工资和出勤汇总',
              balance: '附上卡余额汇总',
              details: '附上最近 8 条明细（含名称）',
              memory: '附上已启用的个人记忆',
              history: '附上最近 3 轮在线对话（可能含私人信息）',
            })
              .map(
                ([k, v]) =>
                  `<label><input type="checkbox" name="${k}" ${d.scope[k] ? 'checked' : ''}>${v}</label>`,
              )
              .join(''),
          (v) => {
            epoch++;
            chat = [];
            remote = [];
            context = {};
            return {
              action: 'prefs',
              reserve: C.cash(v.reserve),
              scope: Object.fromEntries(Object.keys(v).map((k) => [k, true])),
            };
          },
        );
      case 'trend':
        return modal(
          '近六个月 · 收入与净消费',
          r.trend
            .map((m) =>
              item(
                m.month,
                m.hasData ? '结余 ' + yen(m.net) : '无数据',
                m.hasData ? yen(m.incoming) + ' / ' + yen(m.spent) : '',
              ),
            )
            .join('') +
            M.purchases
              .filter((k) => r.stats.totals[k])
              .map((k) => item(M.labels[k], yen(r.stats.totals[k]), '本月退款前'))
              .join(''),
        );
      case 'review':
        return modal(
          '工资核对',
          item('本月主业及打卡应收', yen(d.payroll.base + d.payroll.extra - d.payroll.deducted)) +
            item('另记兼职', yen(d.payroll.piece)) +
            item('收入簿已关联', yen(d.payroll.received)) +
            item('尚未核对差额', yen(d.payroll.difference)) +
            item(
              '本月银行及手记工资',
              yen(r.stats.totals.salary),
              '含暂计 ' + yen(r.stats.provisionalSalary),
            ) +
            '<p class="tip">到账月和工作月可能不同。请核对税费、补扣、跨月发放及未关联收款。</p>' +
            link('/payroll', '关联到账'),
        );
      case 'simulate':
        return modal(
          '买前算一算',
          amt('value', '准备花多少钱') +
            amt(
              'hour',
              '每小时收入（元，可修改）',
              Math.max(0, I.work(d).rate ?? I.work(d).estimate ?? 0) / 100,
            ) +
            '<small>按本月净收益和总工时估算。日薪尚未打卡时按全天日薪除以设置的工作时长，其他模式工时不足请自填。</small>',
          (v) => {
            const price = C.cash(v.value),
              rate = C.cash(v.hour);
            if (!rate) throw Error('请填时薪');
            modal(
              '模拟结果',
              item('约合工作时间', (price / rate).toFixed(1) + ' 小时') +
                item('剩余可支配', yen(r.free - price)) +
                (r.pace > 0
                  ? item(
                      '若从储蓄中支付，目标约推迟',
                      Math.ceil((price / r.pace) * 30) + ' 天',
                      '按有记录的历史月份平均结余估算',
                    )
                  : '<small>至少需两个历史月份且平均结余为正，才能估算目标延迟。</small>'),
            );
          },
          '计算',
        );
      default:
        return extraAction(a, id, x);
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    Promise.resolve()
      .then(() => action(b.dataset.act, b.dataset.id, b.textContent))
      .catch((e) => msg(e.message));
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'query') {
      q = e.target.value;
      limit = 40;
      $('rows').innerHTML = rows();
    }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'talk') {
      e.preventDefault();
      ask(e.target.elements.text.value).catch((e) => msg(e.message));
    }
  });
  $('cancel').onclick = close;
  $('hide').onclick = () => {
    locked = !locked;
    close();
    msg('');
    render();
  };
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'KeyH') {
      e.preventDefault();
      $('hide').click();
    }
  });
  setInterval(() => {
    if (!busy && !locked && !replying && !document.hidden && !$('modal').open && tab !== 2 && !q) load();
  }, 45000);
  $('guest').textContent = ws.guest ? '体验 · 虚构账本' : '';
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !locked && !$('modal').open && !replying) load();
  });
  load();
})();
