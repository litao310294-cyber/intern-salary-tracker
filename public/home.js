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
  const sections = ['home','book','ai','income','me'];
  const tabs = ['收支分析', '看账', 'AI 伙伴', '收入', '我的'];
  const icons = [
    '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v2"/><path d="M3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 12h-4a2 2 0 0 0 0 4h4v-4Z"/>',
    '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 15 2 2 4-4"/>',
    '<path d="M3 12Q11 11 12 3Q13 11 21 12Q13 13 12 21Q11 13 3 12Z"/>',
    '<path d="M3 20H21M5 16V11M12 16V7M19 16V3"/>',
    '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  ];
  const strokes = {
    check: 'M20 12a8 8 0 1 1-5-7.4M9 11l3 3 9-10',
    quick: 'M4 5h16v12H9l-5 4ZM8 10h8m-8 3h4',
    book: 'M4 4h16v16H4ZM8 9h8m-8 5h5',
    csv: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    filter: 'M3 5h18l-7 8v6l-4 2v-8Z',
    download: 'M12 16V3M7 8l5-5 5 5M4 15v5h16v-5',
    batch: 'M4 7V4h13M7 20V7h13v13ZM10 13l2 2 5-5',
    log: 'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l3 2',
    group: 'M3 5h7l2 3h9v11H3Z',
    undo: 'M9 5 3 11l6 6M3 11h11q7 0 7 8',
    themes: 'M12 3a9 9 0 1 0 0 18c4 0-2-6 3-6h2a4 4 0 0 0 4-4c0-5-5-8-9-8ZM7 12h.6m1.1-4h.6m4-1h.6m2.7 3h.6',
    profile: 'M4 8h5m4 0h7M4 16h9m4 0h3M9 6h4v4H9ZM13 14h4v4h-4Z',
    memory: 'M5 20V5q0-2 2-2h12v18H7a2 2 0 0 1 0-4h12M10 3v7l2-2 2 2V3',
    prefs: 'M12 3 4 6v5q0 6 8 10 8-4 8-10V6ZM9 12l2 2 4-5',
    mail: 'M5 3h14v18H5ZM10 18h4M8 8l4 3 4-3',
    habits: 'M3 3h9l9 9-9 9-9-9ZM8 8h.5',
    backups: 'M7 18a5 5 0 0 1-.8-9.9 6 6 0 0 1 11.6 1A4.5 4.5 0 0 1 17 18M12 21V11m-4 4 4-4 4 4',
    feedback: 'M4 14v-3a8 8 0 0 1 16 0v6q0 4-8 4M4 11h3v6H4Zm13 0h3v6h-3Z',
    admin: 'M4 4h6v6H4Zm10 0h6v6h-6ZM4 14h6v6H4Zm10 0h6v6h-6Z',
    sample: 'M3 7l9-5 9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10',
    bank: 'M3 5h18v14H3ZM3 10h18M7 15h3',
    job: 'M3 7h18v13H3ZM9 7V4h6v3M3 12q9 3 18 0M12 12v3',
    payslip: 'M5 21V3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2ZM9 10h6m-6 4h4',
    adjust: 'M12 3a9 9 0 1 0 .01 0M12 7v6l4 2',
  };
  const symbols = { wallet: icons[0], attendance: icons[1], overview: icons[3], user: icons[4] };
  const glyph = (key) => '<svg aria-hidden="true" viewBox="0 0 24 24">' +
    (symbols[key] || '<path d="' + strokes[key] + '"/>') + '</svg>';
  const iconButton = (act, text, icon = act) =>
    '<button type="button" data-act="' + act + '" data-id="">' + glyph(icon) + esc(text) + '</button>';
  let d,
    r,
    tab = Math.max(0, sections.indexOf(new URLSearchParams(location.search).get('section') || 'book')),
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
  const CAT_COLOR = {
    food: '#F59E0B', transport: '#3B82F6', shopping: '#8B5CF6', ai: '#6366F1',
    living: '#0EA57A', health: '#EF4444', learning: '#4F46E5', fun: '#EC4899',
    subscription: '#0284C7', social: '#F43F5E', travel: '#06B6D4', vehicle: '#64748B',
    pet: '#CA8A04', other: '#94A3B8', salary: '#16A34A', income: '#10B981',
    refund: '#0EA5E9', transfer: '#64748B', unknown: '#D97706', pending: '#D97706', ignored: '#94A3B8'
  };
  const CAT_SVG = {
    food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    transport: '<rect x="4" y="3" width="16" height="14" rx="3"/><path d="M4 11h16M8 17l-2 4m10-4 2 4M8.5 14h.01M15.5 14h.01"/>',
    shopping: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
    ai: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/>',
    living: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22V12h6v10"/>',
    health: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    learning: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    fun: '<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4m-2-2v4m7-1h.01M17 11h.01"/>',
    subscription: '<path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83"/>',
    social: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/>',
    travel: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2 9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3Z"/>',
    vehicle: '<path d="M19 17h2c.6 0 1-.4 1-1v-3l-4-3-2-4H8L6 10l-4 3v3c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    pet: '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>',
    salary: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    income: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    refund: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    transfer: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    unknown: '<circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3m.08 4h.01"/>',
    pending: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    other: '<circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/><circle cx="5" cy="12" r="1.2"/>'
  };
  let catAll = false;
  function catIcon(group, channel = '', sm = false) {
    const g = CAT_SVG[group] ? group : 'other';
    const ch = String(channel || '');
    const badge = ch.includes('微信') || ch.includes('财付通')
      ? '<span class="h-ch wx">微</span>'
      : ch.includes('支付宝')
        ? '<span class="h-ch ali">支</span>'
        : '';
    return `<span class="h-cat-ic ${esc(g)}${sm ? ' sm' : ''}" style="--ic:${CAT_COLOR[g] || '#64748B'}"><svg viewBox="0 0 24 24">${CAT_SVG[g]}</svg>${badge}</span>`;
  }
  function yenRich(c, prefix = '') {
    if (!Number.isFinite(c)) return '<span class="h-money">待核对</span>';
    const neg = c < 0;
    const str = (Math.abs(c) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const [whole, dec] = str.split('.');
    const sym = prefix || (neg ? '−' : '');
    return `<span class="h-money"><span class="h-msym">${esc(sym)}¥</span>${whole}<span class="h-mdec">.${dec}</span></span>`;
  }
  function dayCaption(dateStr) {
    if (!dateStr) return '未知日期';
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3) return dateStr;
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    const wk = '日一二三四五六'[dt.getDay()];
    return `${dateStr === d?.today ? '今天 · ' : ''}${parts[1]}月${parts[2]}日 周${wk}`;
  }
  function line(x) {
    const info = M.classify(x);
    const out = M.outgoing(x);
    const sign = x.kind === 'pending' ? '' : out ? '−' : '+';
    const ch = x.manual ? [srcName[x.origin], accounts()[x.account]].filter(Boolean).join(' · ') : M.channelOf(x) || '银行';
    const clock = x.exactTime || x.time || (!x.manual && Number.isFinite(x.received) ? M.localTime(x.received).slice(11, 16) : '');
    const catName = x.parts ? x.parts.map((p) => M.display(p.category)).slice(0, 2).join(' / ') : title(x);
    const sub = [clock, ch, catName, x.product || x.supplement, x.group].filter(Boolean).join(' · ');
    const badge = x.offset
      ? `<span class="h-flag muted">${x.autoOffset ? '自动销账' : '已销账'}</span>`
      : x.kind === 'pending'
      ? '<span class="h-flag warn">待核对</span>'
      : info.category === 'unknown' && !x.parts
        ? '<span class="h-flag warn">待分类</span>'
        : x.categoryReview
          ? '<span class="h-flag warn">待确认</span>'
          : x.learned
            ? '<span class="h-flag rule">自动</span>'
            : '';
    return `<button type="button" class="txRow${x.offset ? ' isOffset' : ''}" data-act="edit" data-id="${esc(x.id)}">
      ${catIcon(info.category, x.manual ? '' : M.channelOf(x))}
      <div class="txBody">
        <div class="txTitle">${esc(label(x))}</div>
        <div class="txSub">${esc(sub)}</div>
        ${x.note ? `<div class="txNote">${esc(x.note)}</div>` : ''}
      </div>
      <div class="txRight">
        <b class="txAmt${!out && x.kind !== 'pending' ? ' in' : ''}">${x.kind === 'pending' ? '待核对' : yenRich(x.amount, sign)}</b>
        ${badge}
      </div>
    </button>`;
  }
  function pet() {
    const skin = /^(deepseek|gemini|kimi|qwen|glm|chatgpt|claude)$/.test(d.skin) ? d.skin : 'deepseek';
    return `<div class="companion">
      <button type="button" data-act="grow" aria-label="查看伙伴成长" class="pet" style="background-image:url(/pets/${skin}/spritesheet.png)"></button>
      <div><b>${esc(nick())}</b><span class="level">Lv.${1 + Math.floor(r.xp / 10)}</span>
        <progress aria-label="伙伴升级进度" max="10" value="${r.xp % 10}"></progress>
        <small>已归类 ${r.xp} 笔，再完成 ${10 - (r.xp % 10)} 笔升级</small>
      </div></div>`;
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
    const shown = list.slice(0, limit);
    const groups = new Map();
    for (const x of shown) {
      const k = x.date || '未知';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    }
    let body = '';
    for (const [dateKey, items] of groups) {
      const st = M.summarize(items);
      const parts = [];
      if (st.spent) parts.push('支 ' + yen(st.spent));
      if (st.income) parts.push('收 ' + yen(st.income));
      body += `<div class="txGroup">
        <div class="txDayHead"><strong>${esc(dayCaption(dateKey))}</strong><span>${esc(parts.join(' · '))}</span></div>
        <div class="txCard">${items.map(line).join('')}</div>
      </div>`;
    }
    return (
      (q || Object.keys(criteria).length
        ? '<div class="filterMeta"><span>共 ' + list.length + ' 笔 · 支出 ' + yen(M.summarize(list).spent) + '</span>' + (criteria.category ? btn('catpick', '清除分类筛选 ×', criteria.category, 'chipClear') : '') + '</div>'
        : '') +
      body +
      (list.length > limit ? '<div class="moreWrap">' + btn('more', '加载更多流水', '', 'ghostBtn') + '</div>' : '') +
      (!list.length ? '<div class="emptyState">暂无符合条件的流水，点右上「＋ 记一笔」或开启自动记账</div>' : '')
    );
  }
  function bookChartHtml() {
    const todayStr = d.today || new Date().toISOString().slice(0, 10);
    const [yy, mm, dd] = todayStr.split('-').map(Number);
    const daysInMonth = new Date(yy, mm, 0).getDate();
    const curPrefix = `${yy}-${String(mm).padStart(2, '0')}-`;
    const prevDate = new Date(yy, mm - 2, 1);
    const prevDays = new Date(prevDate.getFullYear(), prevDate.getMonth() + 1, 0).getDate();
    const prevPrefix = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}-`;

    const curDay = new Array(daysInMonth).fill(0);
    const prevDay = new Array(prevDays).fill(0);
    for (const x of d.entries) {
      if (!M.purchases.includes(M.classify(x).category)) continue;
      if (x.date?.startsWith(curPrefix)) {
        const idx = Number(x.date.slice(8, 10)) - 1;
        if (idx >= 0 && idx < daysInMonth) curDay[idx] += x.amount;
      } else if (x.date?.startsWith(prevPrefix)) {
        const idx = Number(x.date.slice(8, 10)) - 1;
        if (idx >= 0 && idx < prevDays) prevDay[idx] += x.amount;
      }
    }
    const upto = Math.min(dd, daysInMonth);
    const curCum = []; let acc = 0;
    for (let i = 0; i < upto; i++) { acc += curDay[i]; curCum.push(acc); }
    const prevCum = []; let pAcc = 0;
    for (let i = 0; i < prevDays; i++) { pAcc += prevDay[i]; prevCum.push(pAcc); }

    const hasPrev = pAcc > 0;
    const curAt = curCum.at(-1) || 0;
    const prevAt = hasPrev && upto > 0 ? prevCum[Math.min(upto - 1, prevCum.length - 1)] : 0;
    let badge = '';
    if (hasPrev && upto > 0) {
      const diff = prevAt - curAt;
      badge = diff >= 0
        ? `<span class="cmpPill good">比上月同期少花 ${yen(diff)}</span>`
        : `<span class="cmpPill bad">比上月同期多花 ${yen(-diff)}</span>`;
    } else if (curAt > 0) {
      badge = '<span class="cmpPill neutral">本月累计消费趋势</span>';
    }
    if (curAt === 0 && !hasPrev) return '';

    const W = 330, H = 92, top = 10, bottom = 6;
    const maxVal = Math.max(curAt, hasPrev ? pAcc : 0, 100) * 1.12;
    const xOf = (i, len) => (i / Math.max(1, len - 1)) * W;
    const yOf = (v) => H - bottom - (v / maxVal) * (H - top - bottom);
    const curve = (values, length) => values.map((value, index) => {
      const end = xOf(index, length).toFixed(1);
      const height = yOf(value).toFixed(1);
      if (!index) return `M0,${height}`;
      const middle = xOf(index - 0.5, length).toFixed(1);
      return `C${middle},${yOf(values[index - 1]).toFixed(1)} ${middle},${height} ${end},${height}`;
    }).join(' ');
    const pCur = curve(curCum, daysInMonth);
    const areaCur = curCum.length ? `${pCur} L${xOf(curCum.length - 1, daysInMonth).toFixed(1)},${H - bottom} L0,${H - bottom} Z` : '';
    const pPrev = hasPrev ? curve(prevCum, prevCum.length) : '';
    const cx = curCum.length ? xOf(curCum.length - 1, daysInMonth) : 0;
    const cy = curCum.length ? yOf(curCum.at(-1)) : H - bottom;

    return `<div class="chartBox">
      <div class="chartTop">${badge}<span class="chartLeg"><i></i>本月${hasPrev ? '<i class="dash"></i>上月' : ''}</span></div>
      <svg viewBox="0 0 ${W} ${H}" class="chartSvg" role="img" aria-label="本月累计消费趋势">
        <defs><linearGradient id="hBookArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style="stop-color:var(--accent)" stop-opacity="0.22"/><stop offset="100%" style="stop-color:var(--accent)" stop-opacity="0"/></linearGradient></defs>
        <line x1="0" x2="${W}" y1="${H - bottom}" y2="${H - bottom}" class="chartAxis"/>
        ${pPrev ? `<path d="${pPrev}" class="chartPrev"/>` : ''}
        ${areaCur ? `<path d="${areaCur}" fill="url(#hBookArea)"/>` : ''}
        ${pCur ? `<path d="${pCur}" class="chartCur"/>` : ''}
        ${curCum.length ? `<circle cx="${cx}" cy="${cy}" r="7" class="chartGlow"/><circle cx="${cx}" cy="${cy}" r="3.5" class="chartDot"/>` : ''}
      </svg>
      <div class="chartLabels"><span>${mm}.1</span><span>${mm}.${Math.ceil(daysInMonth / 2)}</span><span>${mm}.${daysInMonth}</span></div>
    </div>`;
  }
  function bookCategoryHtml() {
    const groups = M.purchases.filter((k) => r.stats.totals[k] > 0).sort((a, b) => r.stats.totals[b] - r.stats.totals[a]);
    if (!groups.length) return '';
    const shown = catAll ? groups : groups.slice(0, 4);
    const activeCat = criteria.category || '';
    return `<section class="catCard">
      <div class="secHead"><h3>本月支出分类</h3>${groups.length > 4 ? btn('catall', catAll ? '收起' : `全部 ${groups.length} 类`, '', 'textBtn') : ''}</div>
      <div class="catList">${shown.map((k) => {
        const amtVal = r.stats.totals[k];
        const pct = r.stats.spent > 0 ? (100 * amtVal / r.stats.spent) : 0;
        const color = CAT_COLOR[k] || '#0EA57A';
        return `<button type="button" class="catRow${activeCat && activeCat !== k ? ' dim' : ''}${activeCat === k ? ' active' : ''}" aria-pressed="${activeCat === k}" data-act="catpick" data-id="${esc(k)}">
          ${catIcon(k, '', true)}
          <div class="catBody">
            <div class="catTop"><span class="catName">${esc(M.labels[k])}<small>${r.stats.counts[k] || 0} 笔</small></span><span class="catVal"><b>${yen(amtVal)}</b><small>${pct.toFixed(0)}%</small></span></div>
            <div class="catTrack"><i style="width:${Math.max(3, pct).toFixed(1)}%;background:${color}"></i></div>
          </div>
        </button>`;
      }).join('')}</div>
    </section>`;
  }
  function attendanceLabel(x) {
    return x?.am && x.pm ? '全天' : x?.am ? '上午' : x?.pm ? '下午' : '';
  }
  function dayPanel(date) {
    const status = attendanceLabel(d.attendance[date]);
    modal(date + ' · ' + (status ? status+'已打卡' : '当日明细'),
      '<div class="row"><h3>当日明细</h3>'+btn('add','＋ 记一笔',date)+'</div>'+
      (d.entries.filter(e=>e.date===date).map(line).join('') || '<p>当天没有流水</p>'));
  }
  function book() {
    if(mode==='check')return reviewCards();
    const pendingCnt = checkTotal();
    const net = r.stats.income - r.stats.netSpent;
    return `<section class="hero ledger-summary">
      <div class="row"><span class="heroLbl">本月净支出</span>${btn('overview','收支分析 ›','','glassChip')}</div>
      <div class="heroNum">${yenRich(r.stats.netSpent)}</div>
      <div class="kpiStrip">
        <div><small>本月收入</small><b class="in">${yen(r.stats.income)}</b></div>
        <div><small>本月结余</small><b class="${net < 0 ? 'neg' : ''}">${yen(net)}</b></div>
      </div>
      ${bookChartHtml()}
    </section>
    <div class="bookToolbar">
      <button type="button" data-act="check" data-id="" class="toolPill${pendingCnt ? ' warn' : ''}">${glyph('check')}${pendingCnt ? '待核对 <b>' + pendingCnt + '</b>' : '已全部核对'}</button>
      <button type="button" data-act="quick" data-id="" class="toolPill accent">${glyph('quick')}一句话记账</button>
      <details class="toolMenu">
        <summary class="toolPill">更多工具</summary>
        <div class="toolDrop">${iconButton('book','所有明细') + iconButton('csv','导入账单') +
          iconButton('filter', Object.keys(criteria).length ? '调整筛选' : '筛选') + iconButton('download','导出范围') +
          iconButton('batch','批量修改') + iconButton('log','操作记录') + iconButton('group','归组') + iconButton('undo','撤销上一步')}</div>
      </details>
    </div>
    ${bookCategoryHtml()}
    <div class="feedHead"><h3>收支明细</h3></div>
    <div class="searchWrap"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="query" aria-label="搜索收支明细" type="search" value="${esc(q)}" placeholder="搜索商户、分类、金额或备注"></div>
    <div id="rows">${rows()}</div>`;
  }
  function goals() {
    return `<section><div class="row"><h2>储蓄目标</h2>${btn('goal', '新增目标')}</div>
 ${d.goals.map((g) => item(g.name, btn('save', '分配', g.id), yen(g.saved) + ' / ' + yen(g.target)) + '<progress aria-label="储蓄进度" max="' + g.target + '" value="' + g.saved + '"></progress>').join('') || '<small>把钱分到不同目标，已分配金额会从可用额度扣除。</small>'}</section>
 <section><div class="row"><h2>固定支出与订阅</h2>${btn('bill', '新增计划')}</div>
 ${r.bills.map((b) => `<div class="item billRow"><span>${esc(b.name)}<small>${esc(b.due)}</small></span><b>${yen(b.amount)}</b>${btn('unbill', '移除', b.id)}</div>`).join('') || '<small>每月重复提醒和预留，不自动扣钱。</small>'}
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
    const rows = (title, content) => `<section class="myList"><h3>${title}</h3>${content}</section>`;
    const setting = (icon, url, text) => `<a class="btn" href="${url}">${glyph(icon)}${text}</a>`;
    const bankTiles = r.cards.cards.map(card => `<div class="accountTile">
      <span>${glyph('bank')}银行卡 · ${esc(card.tail)}</span><b>${yen(card.balance)}</b><small>最近通知余额</small>
    </div>`).join('');
    const wallets = d.accounts.map(account => `<button type="button" class="accountTile" data-act="balance" data-id="${esc(account.id)}">
      <span>${glyph('wallet')}${esc(account.name)}</span><b>${yen(account.balance)}</b><small>点金额调整期初余额</small>
    </button>`).join('');
    return '<div class="grid"><div class="stack">'+
      rows('个人设置',setting('attendance','/home?section=attendance','打卡模式与单价（日薪 / 计次 / 月薪）')+
        iconButton('themes','角色与底色')+iconButton('profile','伙伴偏好与工时')+iconButton('memory','个人记忆')+iconButton('prefs','备用金与 AI 数据授权'))+
      rows('账本管理',setting('mail','/account#mail','手机自动记账（苹果 / 安卓 APK / 邮箱）')+
        iconButton('habits','分类记忆')+iconButton('overview','收支分析')+iconButton('backups','账本备份')+
        iconButton('log','操作记录')+iconButton('undo','撤销上一步'))+
      rows('账号与帮助',setting('user','/account','我的账号与退出登录')+
        (ws.guest?iconButton('sample','预览两个月虚构样本'):setting('feedback','/account#feedback','联系客服与反馈'))+
        (ws.admin||ws.canReturn?setting('admin','/admin',ws.admin?'运营管理':'恢复管理员身份'):''))+
      '</div><div class="stack"><section><div class="row"><h2>我的账户</h2>'+btn('account','新增账户')+'</div>'+
      '<div class="accounts">'+bankTiles+wallets+'</div>'+btn('move','账户转账','','moveBtn')+'</section>'+goals()+wishes()+'</div></div>';
  }
  const payTypes = {monthly:'固定月薪',daily:'按天',hourly:'按小时',piece:'按次 / 件',project:'按项目',commission:'按比例提成'};
  const payRate = s => s.kind==='commission' ? s.rate/100+'% 提成' : yen(s.rate)+' / '+s.unit;
  function sourceForm(id) {
    const s=d.payroll.incomeSources.find(x=>x.id===id);
    modal(s?'调整收入来源':'添加收入来源',
      '<small>主业排班和请假在「主业设置」管理。这里添加独立收入，确认工作量后计入应收，请勿重复登记。</small>'+
      field('name','来源名称',s?.name||'','text','required maxlength="40" placeholder="例如 周末家教、门店零工"')+
      (s?item('结算方式',payTypes[s.kind]):sel('kind','结算方式',payTypes,'piece'))+
      '<div id="payFields"></div>'+
      (s?'<small>修改只影响今后登记。移除来源不会删除历史工作。</small>'+btn('archiveSource','移除来源',id):''),
      v=>payrollPost({action:'source',id:s?.id,name:v.name,kind:s?.kind||v.kind,unit:v.unit,rate:C.cash(v.rate)}));
    const pick=$('form').elements.kind;
    function update(){
      const kind=s?.kind||pick.value;
      $('payFields').innerHTML=amt('rate',{monthly:'每月金额（元）',daily:'日薪（元）',hourly:'时薪（元）',piece:'每单位单价（元）',project:'项目金额（元）',commission:'提成比例（%，例如 3）'}[kind],s?s.rate/100:'')+
        (kind==='piece'?field('unit','计量单位',s?.unit||'次','text','required maxlength="6" placeholder="单、节、件、趟"'):'');
    }
    if(pick) pick.onchange=update;
    update();
  }
  function earn(s, quantity=s.kind==='commission'?'':1){
    const label={monthly:'本月月薪',daily:'天数（半天填 0.5）',hourly:'工时',piece:'数量（'+s.unit+'）',project:'项目份数（半款填 0.5）',commission:'业绩金额（元）'}[s.kind];
    const p=d.payroll, jobs=p.jobs.filter(j=>j.sourceId===s.id);
    const paid=jobs.reduce((n,j)=>n+p.receipts.filter(r=>r.target===j.id).reduce((v,r)=>v+r.amount,0),0);
    const total=jobs.reduce((n,j)=>n+j.total,0);
    const fixed=s.kind==='monthly';
    const done=fixed&&jobs.length;
    modal(s.name,item(payTypes[s.kind],esc(payRate(s)),'本月应收 '+yen(total)+' · 已收 '+yen(paid))+
      (done?'<p>本月已登记。</p>':field('date','工作日期',d.today,'date','required min="'+p.days[0].date+'" max="'+p.days.at(-1).date+'"')+
      (fixed?'':amt('qty',esc(label),quantity))+'<p class="tip" id="earnPreview"></p>')+
      '<div class="actions">'+btn('source','调整来源',s.id)+link('/payroll','核对到账')+'</div>'+
      jobs.map(j=>item(j.date,yen(j.total),j.quantity/100+j.unit)).join(''),
      done?null:v=>payrollPost({action:'earn',id:s.id,date:v.date,quantity:fixed?100:C.cash(v.qty)}),'确认登记应收');
    if(done)return;
    const input=$('form').elements.qty;
    const update=()=>{
      const n=fixed?100:Math.round(Number(input.value)*100);
      $('earnPreview').textContent='本笔应收 '+yen(Math.round(s.rate*n/(s.kind==='commission'?10000:100)))+' · 不计入实际到账';
    };
    if(input) input.oninput=update;
    update();
  }
  function income() {
    const p=d.payroll;
    const source = (icon, name, rate, total) =>
      `${glyph(icon)}<span>${esc(name)}<small>${esc(rate)}</small></span><b>${yen(total)}</b>`;
    const sourceRows=p.incomeSources.map(s=>{
      const total=p.jobs.filter(j=>j.sourceId===s.id).reduce((n,j)=>n+j.total,0);
      return `<button type="button" class="item" data-act="earn" data-id="${esc(s.id)}">${source('wallet',s.name,payTypes[s.kind]+' · '+payRate(s),total)}</button>`;
    }).join('');
    const rest=p.jobs.filter(j=>!p.incomeSources.some(s=>s.id===j.sourceId));
    return '<section class="hero incomeHero"><span class="heroLbl">本月预计应收</span><div class="heroNum">'+yenRich(p.expected)+'</div>'+
      stats([['已核对到账',yen(p.received)],[p.difference<0?'多收':'待到账',yen(Math.abs(p.difference))],['请假扣款',yen(p.deducted)]])+'</section>'+
      '<section class="sources"><div class="row"><h2>收入来源</h2>'+btn('source','＋ 添加来源')+'</div>'+
      '<div class="item">'+source('job','主业 · '+payTypes[p.plan.mode],'含主业打卡与补扣',p.base+p.extra-p.deducted)+'</div>'+
      sourceRows+(rest.length?'<div class="item">'+source('wallet','其他工作',rest.length+' 笔',rest.reduce((n,j)=>n+j.total,0))+'</div>':'')+
      '<div class="payActions"><a class="btn" href="/payroll">'+glyph('job')+'主业设置与请假</a>'+iconButton('review','工资核对','check')+
      iconButton('payslip','本月工资条')+iconButton('adjust','时薪与补扣')+'</div></section>'+workPanel();
  }
  function incomeCommand(text) {
    if(/^(本月收入来源|我的收入来源|本月应收|还有多少钱没到账)[？?]?$/.test(text)){
      const p=d.payroll;
      return reply(text,'本月预计应收 '+yen(p.expected)+'，已核对 '+yen(p.received)+'，差额 '+yen(p.difference)+'。'+
        p.incomeSources.map(s=>s.name+' '+yen(p.jobs.filter(j=>j.sourceId===s.id).reduce((n,j)=>n+j.total,0))).join('，'));
    }
    if (/^(分类记忆|自动分类|为什么这样分类)[？?]?$/.test(text)) return memoryPanelCategories();
    if (/^(消费习惯|我的消费习惯|常去的店|省钱建议|帮我省钱)[？?]?$/.test(text)) {
      const shops=new Map();
      for(const row of d.ledger){
        if(!row.date?.startsWith(d.payroll.month)||!I.spent(row)) continue;
        const key=M.merchantKey(row);
        if(!key) continue;
        const a=shops.get(key)||{name:row.merchant,dates:new Set(),total:0};
        a.dates.add(row.date); a.total+=row.amount; shops.set(key,a);
      }
      const list=[...shops.values()].filter(x=>x.dates.size>=2).sort((a,b)=>b.total-a.total).slice(0,3);
      return reply(text,list.length?'本月反复消费的商户（退款前）：'+list.map(x=>x.name+' · '+x.dates.size+' 天 · '+yen(x.total)).join('；')+
        '。如果其中最高一项能少花一成，约可省 '+yen(Math.round(list[0].total/10))+'。固定通勤等刚需可保留。':'还没有跨天重复的明确商户，通用扫码付款暂不猜测。');
    }
    const clean=text.replace(/\s/g,'').replace(/^(?:记|今天|登记)+/,'').replace(/[。！]$/,'');
    for(const s of d.payroll.incomeSources){
      const name=s.name.replace(/\s/g,'');
      if(!clean.startsWith(name)&&!clean.endsWith(name))continue;
      let amount=(clean.startsWith(name)?clean.slice(name.length):clean.slice(0,-name.length)).replace(/^(上了|做了|干了|业绩|上|做|干)/,'');
      const unit=s.kind==='commission'?'元':s.unit;
      if(amount.endsWith(unit))amount=amount.slice(0,-unit.length);
      if(/^[一二两三四五六七八九十]$/.test(amount))amount=String('零一二三四五六七八九十'.indexOf(amount.replace('两','二')));
      if(!/^\d{1,8}(\.\d{1,2})?$/.test(amount)||!Number(amount))continue;
      if(s.kind==='monthly' && Number(amount)!==1) return reply(text,'固定月薪每月只能登记一次。');
      return earn(s,Number(amount));
    }
    return false;
  }
  function assistant() {
    return `<section class="partnerCard">${pet()}<small>${d.scope.summary ? '已授权发送摘要。在线回答只读。' : '默认不向模型发送账本。可直接用下方本地指令。'} ${ws.guest ? '体验账号只使用本地指令。' : ''}</small></section>
 <div class="talkPanel">
 <div id="chat">${!chat.length && !d.profile?.quiet ? '<div class="msg">'+esc(petMessage())+'</div>' : ''}${chat.map(([who, t]) => '<div class="msg ' + who + '">' + esc(t) + '</div>').join('')}</div>
 <div class="prompts">${btn('quick','记一笔') + btn('ask','本月结余') + btn('ask','本月应收') + btn('ask','消费习惯')}</div>
 <details><summary>更多指令与授权</summary><div class="actions">${btn('ask','这个月吃饭花了多少')+btn('ask','工作成本')+btn('ask','预算还剩多少')+btn('ask','工资核对')+btn('memory','个人记忆')+btn('prefs','数据授权')+btn('clearChat','清空会话')}</div></details>
 <form id="talk" class="bar"><input name="text" aria-label="向伙伴提问" placeholder="记 午餐18 或 提问…" required maxlength="400" autocomplete="off"><button class="primary">发送</button></form>
 <small>设置收入来源后可输入「家教 3 节」或「零工 2 小时」。所有修改先预览。</small></div>`;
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
    const thumb = $('avatarThumb');
    if (thumb && window.LedgerTheme?.active) {
      thumb.style.backgroundImage = `url('/pets/${window.LedgerTheme.active}/wallpaper.jpg')`;
    }
    $('title').textContent = mode==='check'?'待核对':tabs[tab];
    document.querySelector('main [data-act=add]').hidden=tab!==1 || locked || mode==='check';
    $('content').innerHTML = locked
      ? '<section class="emptyState">隐私模式已开启，点右上眼睛图标恢复显示</section>'
      : d
        ? [home, book, assistant, income, mine][tab]()
        : '<section class="emptyState">正在读取…</section>';
    $('nav').innerHTML = ['看账','打卡', ...tabs.slice(2)]
      .map(
        (t, i) =>
          `<button class="${(i === 0 ? 1 : i === 1 ? -1 : i) === tab ? 'on' : ''}" data-act="tab" data-id="${i}"><svg viewBox="0 0 24 24">${icons[i]}</svg><span>${t}</span></button>`,
      )
      .join('');
    if ($('chat')) $('chat').scrollTop = $('chat').scrollHeight;

    const hideBtn = $('hide');
    hideBtn.classList.toggle('active', locked);
    hideBtn.setAttribute('aria-label', locked ? '恢复显示金额' : '隐藏金额');
    hideBtn.innerHTML = locked
      ? '<svg viewBox="0 0 24 24"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="M2 2l20 20"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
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
  const snoozeKey = 'salary_offset_snooze';
  const snoozedOffsets = new Set();
  try {
    const saved = JSON.parse(sessionStorage.getItem(snoozeKey));
    if (Array.isArray(saved)) saved.forEach((key) => snoozedOffsets.add(key));
  } catch {}
  const offsetKey = (hint) => hint.id + '|' + hint.other;
  function offsetComparison(out, inc) {
    function offsetItem(entry, outgoing) {
      const tag = outgoing ? '支出' : entry.kind === 'refund' ? '退款' : '转回';
      const stamp = [entry.date, entry.exactTime || entry.time].filter(Boolean).join(' ');
      const details = [...new Set([label(entry), entry.channel || srcName[entry.origin], entry.tail || entry.card].filter(Boolean))];
      return `<div class="offsetItem"><span class="offsetTag">${tag}</span>
        <b class="${outgoing ? '' : 'in'}">${outgoing ? '−' : '+'}¥${(entry.amount / 100).toFixed(2)}</b>
        <div>${esc(details.join(' · '))}<small>${esc(stamp)}</small></div></div>`;
    }
    return `<div class="offsetCompare">${offsetItem(out, true)}${offsetItem(inc, false)}</div>`;
  }
  function promptOffset() {
    if (!d || locked || tab !== 1 || mode || $('modal').open) return;
    const pending = d.hints.filter((hint) => hint.type === 'offset' && !snoozedOffsets.has(offsetKey(hint)));
    if (!pending.length) return;
    const hint = pending[0], key = offsetKey(hint);
    const titleText = (hint.partial ? '发现近额支出与退回' : '发现同额支出与转回') +
      (pending.length > 1 ? ` (1 / ${pending.length})` : '');
    const actionsHtml = hint.partial
      ? btn('confirmOffsetRefund', '确认冲减退款（净支 ' + yen(hint.diff) + '）', key, 'primary') +
        btn('confirmOffset', '直接全额销账（记 ¥0）', key) +
        btn('dismissOffset', '不是同一笔，分开保留', key) + btn('snoozeOffset', '稍后决定', key)
      : btn('confirmOffset', '确认同一笔，直接销账', key, 'primary') +
        btn('dismissOffset', '不是同一笔，分开保留', key) + btn('snoozeOffset', '稍后决定', key);
    modal(titleText,
      offsetComparison(byId(hint.other), byId(hint.id)) + '<small>' + esc(hint.reason) + '</small>' +
      '<div class="offsetActions">' + actionsHtml + '</div>', null);
  }
  async function load(body) {
    if (busy) return;
    const modalWasOpen = $('modal').open;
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
      if (body || modalWasOpen) close();
      render();
      if (body?.action === 'offset' && body?.mode === 'refund') msg('已冲减原支出，净支出仅保留差额部分');
      else if (body?.action === 'offset') msg('已销账，两笔记录不再计入收支并已移出待核对');
      else if (body?.action === 'dismissOffset') msg('已分开保留，两笔记录仍按原分类统计');
      else if (body?.action === 'add' && body.rows.some((x) => x.origin || x.ref))
        msg(
          '写入 ' +
            d.log[0].count +
            ' 笔，跳过已有订单 ' +
            (body.rows.length - d.log[0].count) +
            ' 笔。历史记录按交易日期排列，可搜索查看。',
        );
      else msg(body ? '已保存 · ' + (d.canUndo ? '可在账本撤销上一步' : '设置已更新') : '');
      if (!new URLSearchParams(location.search).has('day')) promptOffset();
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
    history.replaceState(null,'','/home?section='+sections[i]);
    mode = filter;
    q = '';
    limit = 40;
    close();
    msg('');
    render();
    scrollTo(0, 0);
    promptOffset();
  }
  function add(type = 'expense', original, date = d.today) {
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
        : '<div class="actions">' + btn('add', '支出', date) + btn('in', '收入', date) + btn('move', '转账', date) + '</div>') +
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
        field('date', '日期', date, 'date') +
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
  function checkTotal() {
    const ids = new Set([
      ...r.pending.map((x) => x.id),
      ...d.hints.map((x) => x.id),
      ...d.issues.map((x) => x.id),
      ...d.duplicates.map((x) => x[1]),
    ]);
    for (const entry of d.entries) if (entry.offset) ids.delete(entry.id);
    return ids.size;
  }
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
  function memoryPanelCategories(page = 0) {
    const auto = d.entries.filter(x => x.learned);
    const enabled = d.autoClassify !== false;
    modal('分类记忆',
      (d.aiMemory ?
        '<h3>AI 分类反馈</h3>'+
        stats([['已采纳',d.aiMemory.accepted+' 笔'],['已改正',d.aiMemory.corrected+' 笔'],['当前复用',d.aiMemory.reused+' 笔']])+
        '<p>相同商户、渠道、摘要、金额和时段，优先参考你的选择。未确认的 AI 建议只能提示，不能自动入账。</p>' : '')+
      '<small>同商户、渠道和摘要，同额确认 2 天后自动分类。三餐还需时段一致。信息冲突时由你选。</small>'+
      '<details><summary>相近金额怎么算</summary><small>同一时段至少确认 3 天。每笔至少 5 元，差额在较低金额的 15% 以内且最多差 5 元。交通只认同额。</small></details>' +
      '<div class="actions">' + btn('toggleHabits',enabled?'关闭自动分类':'开启自动分类') + '</div>' +
      '<h3>自动分类 · ' + auto.length + ' 笔</h3><small>按交易日期重新计算，修改历史或关闭后会重新统计。手动选择始终保留。</small>' +
      auto.slice(page,page+20).map(line).join('') +
      (page ? btn('habits','上一页',page-20) : '') +
      (page+20 < auto.length ? btn('habits','下一页',page+20) : ''));
  }
  let reviewFilter='', pickerTarget='', sendingBatch=false;
  function reviewList() {
    const rows = new Map();
    function row(id) {
      if (!rows.has(id)) rows.set(id,{id,dupes:[],issues:[],hints:[]});
      return rows.get(id);
    }
    r.pending.forEach(x=>row(x.id).pending=true);
    d.issues.forEach(h=>row(h.id).issues.push(h));
    d.duplicates.forEach(([base,id],index)=>row(id).dupes.push({base,index}));
    d.hints.forEach(h=>row(h.id).hints.push(h));
    const list=[];
    for(const x of d.entries) {
      const item=rows.get(x.id);
      if(!item || x.offset) continue;
      const hint=item.hints.find(h=>h.type==='learn');
      const group=item.dupes.length?'重复':item.issues.length?'异常':item.hints.some(h=>h.type==='offset')?'销账':
        item.hints.some(h=>h.type==='refund')?'退款':
        item.hints.some(h=>h.type==='transfer')?'划转':M.outgoing(x)?'分类':'入账';
      if(!q || [label(x),describe(x),x.merchant,x.note,yen(x.amount),group,hint&&M.display(hint.code)].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
        list.push({...item,x,group,hint});
    }
    return list;
  }
  function quickChoices(x,hint,common) {
    const hour=Number((x.time||'').split(':')[0]);
    const meal=!x.time?'food':hour<10?'food:breakfast':hour<16?'food:lunch':'food:dinner';
    const trip=/哈[啰罗囉]|hellobike/i.test(label(x))?['transport:bike','transport:ride']:[];
    const codes=M.outgoing(x)?[...trip,meal,...common,'transport','shopping','living']:['salary','income','transfer'];
    return [...new Set([hint?.code,...codes].filter(Boolean))].slice(0,3).map(code=>
      btn('chooseCategory',(code===hint?.code?'✓ ':'')+(cats()[code]||kinds[code]||M.display(code)).trim(),JSON.stringify([x.id,code]),code===hint?.code?'suggested':'')
    ).join('')+btn('pickCategory','更多分类',x.id);
  }
  function reviewRows(){
    const all=reviewList(),counts={};
    for(const i of all)counts[i.group]=(counts[i.group]||0)+1;
    if(!counts[reviewFilter])reviewFilter='';
    const list=all.filter(i=>!reviewFilter||i.group===reviewFilter);
    const groups=['重复','异常','销账','退款','划转','分类','入账'].filter(group=>counts[group]);
    const tabs=['',...groups].map(k=>btn('reviewFilter',(k||'全部')+' '+(counts[k]||all.length),k,k===reviewFilter?'selected':'')).join('');
    const freq=new Map();
    for(const x of d.entries.slice(0,300))
      if(x.confirmed && M.isPurchaseCode(x.override)&&x.override!=='unknown')freq.set(x.override,(freq.get(x.override)||0)+1);
    const common=[...freq.keys()].sort((a,b)=>freq.get(b)-freq.get(a));
    recordsPage=Math.min(recordsPage,Math.max(0,Math.floor((list.length-1)/15)*15));
    const entries=list.slice(recordsPage,recordsPage+15).map(({x,hint,hints,issues,dupes,pending})=>{
      const meta=[x.date?.slice(5),x.time,x.channel||srcName[x.origin],x.product!==label(x)&&x.product].filter(Boolean);
      const caption=label(x);
      let content=dupes.map(({base,index})=>'<small>疑似重复 · '+esc(describe(byId(base)))+'</small><div class="review-actions">'+
        btn('merge','合并到这笔记录',index)+btn('keep','两笔都保留',index)+'</div>').join('');
      content+=issues.map(h=>'<small class="danger">'+esc(h.text)+(h.gap?' · 相差 '+yen(h.gap):'')+'</small>'+
        (h.before?btn('edit','查看前一笔',h.before):'')+btn('edit','核对这笔',x.id)).join('');
      for(const h of hints) {
        if(h.type==='offset') {
          const out=byId(h.other), key=offsetKey(h);
          content+='<small>'+esc(h.reason)+'</small><small>支出 · '+esc(label(out)+' · '+describe(out)+' · −'+yen(out.amount))+'</small>'+
            '<div class="review-actions">'+
            (h.partial
              ? btn('confirmOffsetRefund','冲减退款（净支 '+yen(h.diff)+'）',key,'primary')+btn('confirmOffset','全额销账',key)
              : btn('confirmOffset','确认销账',key,'primary'))+
            btn('dismissOffset','分开保留',key)+'</div>';
          continue;
        }
        content+='<small>'+esc(h.reason)+(h.other?' · '+esc(describe(byId(h.other))):'')+'</small>';
        if(h.type==='refund')content+=btn('associate','选择原消费',x.id);
        if(h.type==='transfer')content+=btn('pair','确认为本人划转',x.id);
      }
      if(x.categoryReview)content+='<small>'+esc(x.categoryReview)+'</small>';
      if((pending||hint)&&!dupes.length&&!issues.length&&!x.parts&&!x.to&&!x.original&&!x.receipt&&!x.pair&&x.kind!=='pending')
        content+=(M.classify(x).provisional?'<small>已暂计工资，请确认来源</small>':'')+
          '<div class="review-actions">'+quickChoices(x,hint,common)+'</div>';
      return '<div class="review-row"><button type="button" class="review-open" data-act="edit" data-id="'+esc(x.id)+'"><span>'+esc(caption)+'</span><b>'+
        (M.outgoing(x)?'−':x.kind==='pending'?'':'+')+yen(x.amount)+' ›</b></button><small>'+esc(meta.join(' · '))+'</small>'+content+'</div>';
    }).join('');
    return (Object.keys(counts).length>1?'<div class="review-tabs">'+tabs+'</div>':'')+
      (entries||'<p>'+(q?'没有匹配的流水':'已经全部核对完了')+'</p>')+
      '<div class="actions">'+(recordsPage?btn('previous','上一页'):'')+(list.length>recordsPage+15?btn('next','下一页'):'')+'</div>';
  }
  function reviewCards() {
    const count=d.batchPreview?.length||0;
    const suggestions=d.hints.filter(h=>h.type==='learn').length;
    return '<div class="row book-options">'+btn('book','‹ 看账')+(d.canUndo?btn('undo','撤销'):'')+
      '<details><summary>更多操作</summary><div class="actions">'+btn('habits','分类记忆')+btn('batch','批量核对')+
      btn('linked','已合并 '+d.links.length+' 组')+(!ws.guest?btn('batchPrefs','AI 分类设置'):'')+'</div></details></div>'+
      '<section class="review"><div class="row"><h2>共 '+checkTotal()+' 笔</h2><div class="actions">'+
      (suggestions?btn('learnMany','确认建议 · '+suggestions):'')+
      (!ws.guest && count?btn('aiBatch','AI 预分 · '+count):!ws.guest&&!d.scope.batchAI?btn('batchPrefs','AI 分类设置'):'')+
      '</div></div><input id="query" type="search" value="'+esc(q)+'" placeholder="搜商户、金额、渠道或日期"><div id="rows">'+reviewRows()+'</div></section>';
  }
  function categoryGrid(term='',parent=''){
    const x=byId(pickerTarget), word=term.trim().toLowerCase();
    const matches=(k)=>[M.display(k),M.labels[k.split(':')[0]],k==='transport:rail'?'12306 火车 高铁 铁路':k==='transport:bike'?'哈啰 哈罗 单车':''].join(' ').toLowerCase().includes(word);
    const group=(name,keys)=>{
      const html=keys.filter(matches).map(k=>btn('chooseCategory',(cats()[k]||kinds[k]||M.display(k)).trim(),JSON.stringify([x.id,k]))).join('');
      return html?'<div class="cat-group"><small>'+esc(name)+'</small><div>'+html+'</div></div>':'';
    };
    if(!word && M.outgoing(x)){
      if(parent)return btn('catParent','‹ 全部大类')+group(M.labels[parent],[parent,...M.subcategories[parent].map(c=>c.code)]);
      return '<div class="cat-group"><small>选择大类，可继续细分</small><div>'+
        M.purchases.filter(k=>k!=='unknown').map(k=>btn('catParent',M.labels[k],k)).join('')+'</div></div>'+
        group('其他处理',M.options(x).filter(k=>!M.isPurchaseCode(k)));
    }
    return ((M.outgoing(x)?M.purchases.filter(k=>k!=='unknown').map(k=>group(M.labels[k],[k,...M.subcategories[k].map(c=>c.code)])).join(''):'')+
      group('其他处理',M.options(x).filter(k=>!M.isPurchaseCode(k))))||'<p>没有找到分类，换个关键词试试</p>';
  }
  async function runBatchAI(auto=false){
    if(sendingBatch||!d.scope.batchAI||!d.batchPreview?.length)return;
    const revision=d.revision;
    sendingBatch=true;
    msg('正在生成分类建议…');
    try{
      const res=await ws.request('/api/agent/classify',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({auto,revision,keys:d.batchPreview.map(i=>i.key)})});
      const result=await res.json();
      if(!res.ok)throw Error(result.error||'暂时无法分类');
      if(d.revision===revision&&!locked&&mode==='check'&&!$('modal').open&&!busy){
        await load();
        msg(result.count?'已生成 '+result.count+' 条建议，确认后才会修改分类':'没有足够依据，请手动选分类');
      }else if(!locked)msg('处理完成，刷新后可查看建议');
    }catch(e){msg(e.message)}finally{sendingBatch=false}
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
        '还没有足够的商品信息或相同的分类记录。符合条件的流水已直接归类，可在「分类记忆」查看。其他流水请点开选择分类。',
      );
    modal(
      '逐笔确认分类建议',
      (hints.some(h=>h.source==='ai-memory')?'<small>沿用之前 AI 建议的流水需要手动勾选。</small>':'') + hints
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
            h.source !== 'ai-memory',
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
    autoClassify: '分类记忆设置',
    backup: '手动备份',
    batch: '批量修订',
    merge: '合并补全',
    unlink: '分开流水',
    pair: '确认本人转账',
    offset: '确认销账',
    dismissOffset: '分开保留',
    unpair: '解除划转或销账',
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
    if (x.offset && x.pair) {
      const other = byId(x.pair);
      return modal(x.autoOffset ? '自动销账' : '已销账',
        (other ? (M.outgoing(x) ? offsetComparison(x, other) : offsetComparison(other, x)) : '') +
        '<p class="tip">已与另一笔同额记录抵消销账，不计入支出与收入。</p>' + btn('unpair', '解除销账', x.id), null);
    }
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
        (x.learned ? '<p class="tip">自动分类 · '+esc(x.learned.reason)+'</p>' +
          box('confirmLearned','把当前自动分类确认为人工选择') : '') +
        (x.categoryReview ? '<p class="tip">'+esc(x.categoryReview)+'</p>' : '') +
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
          ? (M.outgoing(x)?'<input type="search" id="editSearch" placeholder="搜索分类，如高铁、晚餐"><div id="editResults" class="actions"></div>':'')+sel('category', selected === 'unknown' ? '请选择消费分类' : '综合账本分类', available, x.parts ? 'keep' : selected)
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
            category: v.category === 'keep' || (x.learned && v.category === selected && !v.confirmLearned)
              ? undefined : v.category,
          })
        : null,
    );
    if (x.parts && options.length)
      $('form').elements.category.add(new Option('保留当前拆分', 'keep', true, true), 0);
  }
  async function ask(text) {
    if (replying || locked) return;
    const t = text.trim();
    if (incomeCommand(t) !== false) return;
    if (/^(?:请|帮我|请帮我)?(?:写|生成|编写|修改|调试|帮我写).*(?:代码|论文|脚本|程序|小说|作文|爬虫)/.test(t))
      return reply(t,'我专注于你的消费、计薪和储蓄。可以问我「本月应收」或「消费习惯」。');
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
        (z.days.length ? '<details><summary>每日净消费</summary><div class="actions">' +
          z.days.map(x => btn('date', x.date.slice(5)+' · '+yen(x.netSpent), x.date)).join('') + '</div></details>' : '') +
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
    msg(body.action==='earn'?'应收已登记，可到收入页核对到账。':'收入簿已更新');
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
      x = d.punch,
      isSession = d.payMode === 'per_session';
    const status = [x.am ? '上午' : '', x.pm ? '下午' : ''].filter(Boolean).join('、');
    const work = isSession
      ? (x.sessions.length ? '今日已计次 ' + x.sessions.length + ' 次' : '今日还没计次')
      : p.plan.mode === 'monthly'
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
      (isSession ? '计次打卡' : { daily: '日薪制', monthly: '月薪按排班', piece: '按件 / 课时' }[p.plan.mode]) +
      (!isSession && x.sessions.length ? ' · 工作量 ' + x.sessions.length + ' 笔' : '') +
      '</small></div>' +
      (isSession
        ? link('/home?section=attendance', '去计次打卡')
        : btn(
            'punch',
            p.plan.mode === 'piece' ? '记工作量' : p.plan.mode === 'monthly' ? '查看排班' : '今日打卡',
          )) +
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
    if (!$('modal').open) msg((payload.date || d.today)+' 记录已更新');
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
      case 'source': return sourceForm(id);
      case 'earn': return earn(d.payroll.incomeSources.find(s=>s.id===id));
      case 'archiveSource': return modal('移除来源','保留历史收入和收款记录。',()=>payrollPost({action:'archiveSource',id}),'确认移除');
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
      case 'habits':
        return memoryPanelCategories(Number(id) || 0);
      case 'toggleHabits':
        return confirmAction(d.autoClassify === false ? '恢复按人工确认记录自动分类？' :
          '关闭后停止复用历史 AI 建议和自动分类。保留你选过的分类，在线 AI 分类可单独关闭。', {action:'autoClassify', enabled:d.autoClassify===false});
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
            ? '保留「'+label(byId(base))+'」的金额与分类，合并「'+label(byId(other))+'」的商品等字段。可在已合并中分开。'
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
      case 'confirmOffset':
      case 'confirmOffsetRefund':
      case 'dismissOffset': {
        const hint = d.hints.find((item) => item.type === 'offset' && offsetKey(item) === id);
        if (!hint) return msg('销账候选已变更，请刷新后核对');
        if (a === 'confirmOffsetRefund') return load({ action: 'offset', mode: 'refund', id: hint.id, other: hint.other });
        return load({ action: a === 'confirmOffset' ? 'offset' : 'dismissOffset', id: hint.id, other: hint.other });
      }
      case 'snoozeOffset':
        snoozedOffsets.add(id);
        try { sessionStorage.setItem(snoozeKey, JSON.stringify([...snoozedOffsets])); } catch {}
        close();
        return msg('已暂缓，可在「待核对」中继续处理');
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
  async function iosPanel(action){
    if(ws.guest||ws.canReturn)return modal('iPhone 快捷指令 · 联通测试','请先切换到自己的正式账号。');
    const res=await ws.request('/api/ios/test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});
    const state=await res.json();
    if(!res.ok)throw Error(state.error||'暂时无法连接');
    const received=state.seen?'已收到手机测试信号 · '+new Date(state.seen).toLocaleTimeString('zh-CN',{hour12:false}):'';
    const status=received||(state.expires?'等待手机发送测试信号（不会写入账本）':'通道联通测试（暂不入账）');
    modal('iPhone 快捷指令 · 联通测试','<h3>'+esc(status)+'</h3><p><strong>注意：</strong>当前快捷指令仅为「通道联通测试版」，只发送一次固定信号验证网络连通，<strong>不会读取支付金额，也不会写入账本</strong>（正式入账需等域名切换 HTTPS）。</p><p>如果你使用<strong>招商银行一卡通</strong>，现在就可以通过专属邮箱自动记账：'+link('/account#mail','去复制专属收信邮箱')+'</p>'+
      (state.path?'<p>如需测试网络连通：点下方按钮复制测试地址并安装，30 分钟内运行一次，再回来点「检查接收结果」。</p>'+
      btn('iosCopy','复制测试地址并安装','','primary')+
      '<div id="iosFallback" hidden><p>请长按复制下方完整地址，再点安装。</p><input id="iosCode" readonly aria-label="测试地址">'+link('/ledger-ping.shortcut','安装测试快捷指令')+'</div>':'')+
      (state.expires?'<p>'+btn('iosStatus','检查接收结果')+' '+btn('iosCancel','清除测试')+'</p>':'')+
      (!state.path?btn('iosIssue',state.expires?'重新生成测试地址':'生成联通测试地址','','primary'):''));
    if(state.path)$('iosCode').value=location.origin+state.path;
  }
  async function copyAndOpen(input,target,fallback){
    try{
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(input.value);
      else{
        fallback.hidden=false;
        input.select();
        input.setSelectionRange(0,input.value.length);
        if(!document.execCommand('copy'))return;
      }
      fallback.hidden=true;
      if(input.isConnected)location.assign(target);
    }catch{fallback.hidden=false;input.select();}
  }
  function action(a, id, t) {
    if(!locked&&!busy&&d){
      if(a==='iosCopy')return copyAndOpen($('iosCode'),'/ledger-ping.shortcut',$('iosFallback'));
      if(['iosIssue','iosCancel','iosStatus'].includes(a))return iosPanel(a.slice(3).toLowerCase());
    }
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
      case 'aiQuick': return showTab(2);
      case 'tab':
        if (id === '1') return location.assign('/home?section=attendance');
        return showTab(+id || 1);
      case 'overview': return showTab(0);
      case 'book':
        return showTab(1);
      case 'check':
        reviewFilter='';
        showTab(1,'check');
        if(d.scope.autoBatch && d.batchPreview?.length===10 && !ws.guest) return runBatchAI(true);
        return;
      case 'reviewFilter':
        reviewFilter=id;
        recordsPage=0;
        $('rows').innerHTML=reviewRows();
        return;
      case 'batchPrefs':
        return modal('AI 分类设置',
          '<p>先在本地识别商户和常用分类。仅对仍有线索的待分类支出，发送商户或商品摘要、约数金额及小时给外部模型。</p>'+
          box('batchAI','允许 AI 提供分类建议',d.scope.batchAI)+
          box('autoBatch','满 10 笔时，进入待核对自动处理一批',d.scope.autoBatch)+
          '<small>相似消费优先复用历史建议，确认或修改后参与分类记忆。可在「更多操作 → 分类记忆」关闭复用。关闭 AI 分类会停止发送，无法收回已发送的内容。</small>',
          v=>({action:'prefs',reserve:d.reserve,scope:{...d.scope,batchAI:!!v.batchAI,autoBatch:!!v.autoBatch}}));
      case 'aiBatch':
        return modal('确认发送给外部模型', '<small>只发送下列摘要、约数金额和时段。建议需你确认。</small>'+
          d.batchPreview.map(({values:[name,value,hour]})=>item(name,'约 ¥'+value,hour==null?'':hour+' 时')).join(''),
          async()=>{close();await runBatchAI()},'生成分类建议');
      case 'catParent':
        $('catGrid').innerHTML=categoryGrid('',id);
        return;
      case 'editChoice':
        $('form').elements.category.value=id;
        $('editSearch').value='';
        $('editResults').innerHTML='';
        return;
      case 'pickCategory':
        pickerTarget=id;
        return modal(label(x)+' · '+yen(x.amount),'<input id="categoryQuery" type="search" placeholder="搜索分类，如高铁、地铁、晚餐"><div id="catGrid">'+categoryGrid()+'</div>');
      case 'chooseCategory': {
        const [row,category]=JSON.parse(id);
        return load({action:'batch',changes:[{id:row,category}]});
      }
      case 'more':
        limit += 40;
        $('rows').innerHTML = rows();
        break;
      case 'add':
        return add('expense',undefined,id || d.today);
      case 'in':
        return add('income',undefined,id || d.today);
      case 'move':
        return add('move',undefined,id || d.today);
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
              batchAI:'允许 AI 分类，向外部模型发送商户或商品摘要、约数金额及小时，每批最多 10 笔。建议需确认。',
              autoBatch:'满 10 笔时，进入待核对自动发送一批（需开启 AI 分类）',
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
      case 'catall':
        catAll = !catAll;
        return render();
      case 'catpick':
        criteria.category = criteria.category === id ? undefined : id;
        if (!criteria.category) delete criteria.category;
        limit = 40;
        return render();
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
    if(e.target.id==='editSearch'){
      const select=$('form').elements.category;
      const term=e.target.value.trim();
      const options=[...select.options].filter(o=>o.value!=='keep' && (M.display(o.value)+o.text).includes(term));
      $('editResults').innerHTML=term?(options.slice(0,12).map(o=>btn('editChoice',o.text.trim(),o.value)).join('')||'没找到，换个关键词试试'):'';
    }
    if(e.target.id==='categoryQuery')$('catGrid').innerHTML=categoryGrid(e.target.value);
    if (e.target.id === 'query') {
      q = e.target.value;
      limit = 40;
      recordsPage=0;
      $('rows').innerHTML = mode==='check'?reviewRows():rows();
    }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id === 'talk') {
      e.preventDefault();
      ask(e.target.elements.text.value).catch((e) => msg(e.message));
    }
  });
  $('cancel').onclick = close;
  $('modal').addEventListener('click', (e) => {
    if (e.target !== $('modal')) return;
    const rect = $('modal').getBoundingClientRect();
    if (e.clientY < rect.top || e.clientY > rect.bottom || e.clientX < rect.left || e.clientX > rect.right) close();
  });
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
  load().then(()=>{
    const day = new URLSearchParams(location.search).get('day');
    if (tab === 1 && d && /^\d{4}-\d{2}-\d{2}$/.test(day||'')) {
      history.replaceState(null,'','/home?section=book');
      dayPanel(day);
    }
  });
})();
