'use strict';

window.Bank = (() => {

const el = id => document.getElementById(id);
const localTime = Money.localTime;
const filters = document.querySelectorAll('[data-filter]');
const names = {
  transferIn: '转入', transferOut: '转出', refund: '退款',
  credit: '入账', debit: '支出', pending: '待核对'
};
let state = {};
let entries = [];
let allEntries = [];
let tails = [];
let selectedTail = '';
const tailPicker = document.createElement('select');
tailPicker.id = 'mailTail';
tailPicker.hidden = true;
tailPicker.setAttribute('aria-label', '按招行卡尾号筛选账本');
el('bankDate').after(tailPicker);
tailPicker.onchange = () => selectTail(tailPicker.value);
let filter = 'all';
let maxRows = 30;
let privateMode = false;
let working = false;
let requestId = 0;
let initialized = false;
let lastDate;
let editing = null;
let provisionalCount = 0;

let period = 'today';
let cycle = null;
const flow = item => item.kind === 'pending' ? 'pending' : Money.outgoing(item) ? 'out' : 'in';
const available = () => !!state.lastCheck;
const canClassify = () => Number.isSafeInteger(state.largeLimit);
const largeLimit = () => canClassify() ? state.largeLimit : Money.defaultLarge;
let latest;
const latestBalance = () => latest;
const daily = new Map();
function indexEntries(items) {
  allEntries = items;
  tails = [...new Set(items.map(item => item.tail).filter(tail => /^\d{4}$/.test(tail)))].sort();
  if (!tails.includes(selectedTail)) selectedTail = '';
  tailPicker.replaceChildren(new Option('全部卡片', ''), ...tails.map(tail => new Option('尾号 ' + tail, tail)));
  tailPicker.hidden = tails.length < 2;
  tailPicker.value = selectedTail;
  // Filters apply to this ledger view only. Keep payroll and pet totals independent.
  entries = selectedTail ? items.filter(item => item.tail === selectedTail) : items;
  provisionalCount = entries.filter(item => Money.classify(item).provisional).length;
  latest = items.find(item => item.balance != null);
  daily.clear();
  for (const item of items) {
    const date = Money.dateOf(item);
    if (!daily.has(date)) daily.set(date, []);
    daily.get(date).push(item);
  }
}
function selectTail(tail) {
  selectedTail = tails.includes(tail) ? tail : '';
  indexEntries(allEntries);
  selectFilter('all');
}
const ledgerBalance = () => selectedTail ? entries.find(item => item.balance != null) : latest;
function summary(start, end = start) {
  if (!available()) return null;
  const items = start === end ? daily.get(start) || [] : Money.range(allEntries, start, end);
  const first = localTime(state.coverageStart || state.lastCheck - 7 * 86400000).slice(0, 10);
  const last = localTime(state.lastCheck).slice(0, 10);
  if (!items.length && (first > end || last < start)) return null;
  return Money.summarize(items);
}
const money = value => privateMode ? '¥ ***' : '¥' + (value / 100).toLocaleString('zh-CN', {
  minimumFractionDigits: 2, maximumFractionDigits: 2
});

function addCell(row, text, hint) {
  const cell = row.insertCell();
  cell.textContent = text;
  if (hint) {
    const small = document.createElement('small');
    small.textContent = hint;
    cell.append(small);
  }
  return cell;
}

function renderSalary() {
  el('salarySummary').hidden = !available();
  el('sourcePrompt').hidden = !provisionalCount;
  el('sourceQuestion').textContent = '这 ' + provisionalCount + ' 笔转入来自哪里？';
  if (!available()) return;
  // Keep a meaningful comparison even when the table is showing a single day.
  const byCycle = period === 'cycle' && cycle;
  const label = byCycle ? '本期' : '本月';
  const items = byCycle ? Money.range(entries, cycle.startKey, cycle.endKey) :
    Money.range(entries, lastDate.slice(0, 8) + '01', lastDate);
  const stats = Money.summarize(items);
  const salary = stats.totals.salary;
  const diff = salary - stats.spent;
  el('salaryHeading').textContent = label + '工资入账';
  el('salaryAmount').textContent = money(salary);
  el('salaryHint').textContent = stats.provisionalCount
    ? '含待确认 ' + stats.provisionalCount + ' 笔 · ' + money(stats.provisionalSalary)
    : salary ? '按工资入账日统计，与考勤应发分开' : '暂未同步到工资入账';
  el('salarySpendLabel').textContent = label + '消费';
  el('salarySpend').textContent = money(stats.spent);
  el('salaryDiff').hidden = !salary;
  el('salaryDiff').classList.toggle('over', diff < 0);
  el('salaryDiffLabel').textContent = diff < 0 ? '超出工资' : '工资减消费';
  el('salaryDiffAmount').textContent = money(Math.abs(diff));
  el('reviewSpending').hidden = !salary || diff >= 0;
}

function addActions(row, item) {
  const cell = row.insertCell();
  const edit = document.createElement('button');
  edit.className = 'edit-entry';
  edit.textContent = '编辑';
  edit.disabled = privateMode || !state.canEditEntries;
  if (privateMode) edit.title = '显示金额后可编辑';
  edit.onclick = () => openEditor(item);
  cell.append(edit);
  if (Money.classify(item).provisional) {
    const confirm = document.createElement('button');
    confirm.className = 'confirm-salary';
    confirm.textContent = '确认工资';
    confirm.disabled = privateMode || working || state.busy;
    confirm.onclick = () => request('category', { id: item.id, category: 'salary', revision: state.revision });
    cell.prepend(confirm);
  }
}

function renderLedger() {
  lastDate = localTime(Date.now()).slice(0, 10);
  const latest = ledgerBalance();
  el('balance').textContent = latest ? money(latest.balance) : '—';
  el('balanceSource').textContent = latest
    ? '尾号 ' + latest.tail + ' · ' + localTime(latest.received).slice(5, 16)
    : '等待含余额的通知';
  const scoped = periodEntries();
  const stats = Money.summarize(scoped);
  const large = new Set(scoped.filter(item => Money.largePurchase(item, largeLimit())));
  const nIn = scoped.filter(item => flow(item) === 'in').length;
  const nOut = scoped.filter(item => flow(item) === 'out').length;
  el('credits').textContent = available() ? money(stats.incoming) : '—';
  el('debits').textContent = available() ? money(stats.outgoing) : '—';
  el('creditHint').textContent = nIn + ' 笔 · 工资 ' + money(stats.totals.salary) +
    (stats.provisionalCount ? '（含暂计）' : '');
  el('debitHint').textContent = nOut + ' 笔 · 含消费和转出';
  el('expenses').textContent = available() ? money(stats.spent) : '—';
  el('spendHint').textContent = stats.spentCount + ' 笔 · 退款单列 ' + money(stats.totals.refund);
  renderCategories(stats, large.size);
  renderBudgetCard(stats);
  renderAnalyticsCard();
  renderSalary();
  const visible = scoped.filter(item => {
    const info = Money.classify(item);
    if (filter === 'source') return info.provisional;
    if (filter === 'spent') return Money.purchases.includes(info.category);
    if (filter === 'large') return large.has(item);
    if (filter.endsWith(':none')) return info.code === filter.split(':')[0];
    return filter === 'all' || flow(item) === filter || info.category === filter || info.code === filter;
  });
  document.querySelector('[data-filter=source]').textContent = '待确认' + (stats.provisionalCount ? ' ' + stats.provisionalCount : '');
  for (const key of ['pending', 'unknown']) {
    document.querySelector('[data-filter=' + key + ']').textContent = Money.labels[key] + (stats.counts[key] ? ' ' + stats.counts[key] : '');
  }
  const focus = filter === 'spent' ? '全部消费' : filter === 'large' ? '大额消费' :
    Money.purchases.includes(filter.split(':')[0]) ? Money.display(filter) + (filter.endsWith(':none') ? ' / 未细分' : '') : '';
  el('count').textContent = state.connected || state.cached ? (focus ? focus + ' · ' : '') + visible.length + ' 笔' : '';
  el('empty').hidden = visible.length > 0;
  el('transactions').hidden = !visible.length;
  el('more').hidden = visible.length <= maxRows;
  el('rows').replaceChildren();
  for (const item of visible.slice(0, maxRows)) {
    const row = el('rows').insertRow();
    row.dataset.flow = flow(item);
    const time = localTime(item.received);
    const when = addCell(row, item.date || time.slice(0, 10), item.time || ('邮件 ' +
      (item.date && item.date !== time.slice(0, 10) ? time.slice(5, 11) : '') + time.slice(11, 16)));
    when.title = '邮件时间 ' + time.slice(0, 16);
    const title = !privateMode && item.title;
    let detail;
    if (item.kind === 'pending') {
      detail = addCell(row, title || '待核对', '已收信，请按邮件时间核对原文');
      addCell(row, '未识别');
      addCell(row, '—');
      addCell(row, '—');
    } else {
      const merchant = !privateMode && item.merchant;
      const via = Money.channelOf(item);
      detail = addCell(row, via || title || merchant || item.label,
        via ? [title || merchant || item.label, '尾号 ' + item.tail].filter(Boolean).join(' · ') :
        [names[item.kind], (merchant || title) && item.label, '尾号 ' + item.tail].filter(Boolean).join(' · '));
      if (via) detail.dataset.channel = via;
      addCategoryPicker(row, item);
      const amount = addCell(row, (flow(item) === 'in' ? '+' : '−') + money(item.amount));
      if (large.has(item) && !privateMode) {
        const badge = document.createElement('small');
        badge.className = 'large-mark';
        badge.textContent = '单笔大额';
        amount.append(badge);
      }
      addCell(row, item.balance == null ? '—' : money(item.balance));
    }
    if (item.note && !privateMode) {
      const note = document.createElement('small');
      note.className = 'user-note';
      note.textContent = item.note;
      detail.append(note);
    }
    addActions(row, item);
  }
}

const testMail = document.createElement('button');
testMail.id = 'testMail';
testMail.type = 'button';
testMail.className = 'subtle';
testMail.textContent = '测试连接';
testMail.hidden = true;
const testResult = document.createElement('p');
testResult.setAttribute('role', 'status');
testResult.hidden = true;
el('connect').before(testMail, testResult);
el('login').oninput = () => { testResult.hidden = true; };
testMail.onclick = async () => {
  if (!el('login').reportValidity()) return;
  testResult.hidden = true;
  const result = await request('test', { email: el('email').value, code: el('code').value });
  testResult.textContent = result?.tested ? '连接成功。点「连接并同步」后才会读取银行通知。' :
    result?.error || '测试未完成，请稍后重试。';
  testResult.hidden = false;
};

function setupHostedMail() {
  el('rememberLabel').lastChild.textContent = ' 在服务端加密保存，持续同步';
  const rules = el('mailSettings').querySelector('.rules');
  rules.querySelector('p').textContent = '首次回查最近 7 天，服务运行时每 5 分钟检查一次。';
  rules.querySelectorAll('p')[1].textContent = '仅匹配收件箱中的招行「一卡通账户变动通知」。交易保存在个人工作区，不保存邮件原文。';
  const guide = document.createElement('a');
  guide.href = '/account#mail';
  guide.textContent = '查看招行与 QQ 邮箱配置教程';
  rules.append(guide);
  el('bankView').querySelector('.ledger footer').textContent = '按北京时间统计。待分类扣款计入消费，待核对通知不计收支。修改分类和备注仅影响个人账本。';
}

function renderStatus() {
  const busy = working || state.busy;
  const linked = state.connected;
  el('ledgerUpgrade').hidden = !linked || canClassify();
  const inboundReady = Boolean(state.inboundEnabled && state.inboundAddress);
  el('syncLink').dataset.state = state.error ? 'error' : (linked || inboundReady) ? 'ok' : 'idle';
  el('syncLink').querySelector('span').textContent = state.guest ? '体验账本 · 模拟数据' : busy ? '账本同步中…' : state.error ? '同步需检查' :
    linked && state.lastCheck ? '账本已同步 · ' + localTime(state.lastCheck).slice(11,16) :
    inboundReady ? (state.lastInboundAt ? '自动收信 · ' + localTime(state.lastInboundAt).slice(11,16) : '专属邮箱已就绪') :
    state.cached ? '账本离线 · 重新连接' : '连接邮箱';
  for (const picker of el('rows').querySelectorAll('select')) picker.disabled = !!busy;
  for (const button of el('rows').querySelectorAll('.confirm-salary')) button.disabled = !!busy || privateMode;
  el('saveEdit').disabled = !!busy || privateMode || !canClassify();
  el('saveLimit').disabled = !!busy || privateMode || !canClassify();
  el('setLarge').disabled = (!linked && !state.cached) || !canClassify() || privateMode;
  el('categories').hidden = !linked && !state.cached;
  if ((state.error && !editing) || !linked) el('mailSettings').open = true;
  el('login').hidden = !initialized || state.webLoginDisabled || !!linked;
  el('linked').hidden = !linked && !state.webLoginDisabled && !state.cached;
  el('disconnect').hidden = state.webLoginDisabled || (!linked && !state.remembered);
  el('disconnect').disabled = busy;
  testMail.hidden = !state.hosted || state.guest;
  testMail.disabled = !!busy;
  el('connect').disabled = busy || !initialized;
  el('connect').textContent = busy ? '正在连接…' : '连接并同步';
  el('sync').disabled = state.guest || busy || !linked;
  el('sync').querySelector('span').textContent = state.guest ? '模拟数据' : busy ? '同步中…' : '立即同步';
  el('badge').textContent = state.guest ? '体验' : busy ? '同步中' : state.error ? '请检查' :
    linked ? '已连接' : inboundReady ? '自动收信' : state.cached ? '离线' : '未连接';
  el('badge').classList.toggle('on', (!!linked || inboundReady) && !state.error);
  el('rememberLabel').hidden = !state.canRemember;
  el('account').textContent = state.account || '';
  el('saved').textContent = state.remembered ? '已用当前 Windows 账户加密保存登录' : '仅本次运行有效';
  if (state.hosted) {
    el('saved').textContent = state.guest ? '当前为模拟账本，修改仅供临时体验。注册后可绑定自己的邮箱。' :
      state.cached ? '已停止同步，可查看并编辑上次的账本。连接其他邮箱会切换到独立账本。' :
      state.remembered ? '已加密保存在个人工作区，退出网页后仍同步' : '临时连接，主动退出账号、撤销登录或服务重启后需重新绑定。';
  } else if (state.webLoginDisabled) {
    el('saved').textContent = linked ? '已通过服务器安全环境变量连接（24小时自动同步）' :
      '服务端邮箱尚未配置，请在服务器 /etc/salary-tracker.env 填入邮箱与授权码并重启服务。';
  }
  el('checked').textContent = state.guest ? '体验账本' : state.lastCheck ? '上次同步 ' + localTime(state.lastCheck).slice(5, 19) : '';
  el('last').textContent = !state.guest && state.lastCheck ? '上次新增 ' + state.added + ' 笔，共 ' + allEntries.length + ' 笔' : '';
  el('next').textContent = state.remaining ? '还有 ' + state.remaining + ' 封待检查' :
    state.next ? '预计下次检查 ' + localTime(state.next).slice(11, 19) : '';
  el('error').hidden = !state.error;
  el('error').textContent = state.error || '';
  let title = '连接邮箱，查看银行卡流水';
  let text = '已有的转账通知也会同步，无需再发起转账。';
  if (state.cached) {
    title = '离线账本中没有符合条件的交易';
    text = '可切换日期，或重新连接邮箱同步最新通知。';
  } else if (linked && (filter === 'large' || filter === 'spent' || Money.purchases.includes(filter.split(':')[0]))) {
    title = '所选范围暂无这类消费';
    text = '可以切换日期，或点「全部」查看其他流水。';
  } else if (linked && entries.length && filter === 'source') {
    title = '当前范围没有待确认的转入';
    text = '已确认的记录可在「全部」中再次编辑。';
  } else if (linked && entries.length) {
    title = '暂无符合条件的通知';
    text = '切换到「全部日期」或「全部」查看其他记录。';
  } else if (busy) {
    title = '正在检查收件箱';
    text = '正在匹配招行的一卡通账户变动通知。';
  } else if (linked && state.lastCheck) {
    title = '已检查收件箱，暂未找到匹配通知';
    text = '请检查邮件是否在收件箱，以及发件地址和主题是否一致。';
  } else if (linked) {
    title = '尚未完成同步';
    text = '请检查上方提示，稍后点击「立即同步」。';
  }
  el('emptyTitle').textContent = title;
  el('emptyText').textContent = text;
}

async function request(action = 'status', body = {}) {
  const polling = action === 'status';
  if (working) return;
  const id = ++requestId;
  if (!polling) {
    working = true;
    state.error = '';
    renderStatus();
  }
  try {
    const route = '/api/mail/' + action + (polling && initialized ? '?rev=' + state.revision : '');
    const res = await (window.salaryWorkspace?.request || fetch)(route, {
      method: polling ? 'GET' : 'POST',
      headers: { 'X-Salary-Mail': '1', 'Content-Type': 'application/json' },
      cache: 'no-store', body: polling ? undefined : JSON.stringify(body)
    });
    if (!res.ok) throw new Error();
    const result = await res.json();
    if (id !== requestId) return;
    if (action === 'test') return result;
    if (!initialized) {
      if (result.hosted) setupHostedMail();
      el('remember').checked = !!result.canRemember && !result.hosted;
    }
    if (result.connected || action === 'disconnect') el('email').value = '';
    initialized = true;
    if (result.connected && !state.connected) {
      el('mailSettings').open = false;
      el('code').value = '';
      selectedTail = '';
    }
    state = result;
    if (result.entries) {
      indexEntries(result.entries);
      window.dispatchEvent(new Event('ledgerchange'));
    }
    if (action === 'connect' || action === 'disconnect') selectFilter('all');
    if (result.entries || lastDate !== localTime(Date.now()).slice(0, 10)) renderLedger();
    return result;
  } catch {
    if (id === requestId) {
      state.error = '服务暂时不可用，请检查连接后重试。';
      renderLedger();
    }
  } finally {
    if (id === requestId) {
      working = false;
      renderStatus();
      window.dispatchEvent(new Event('mailstatus'));
    }
  }
}

function selectFilter(value) {
  filter = value;
  maxRows = 30;
  for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === value));
  renderLedger();
  renderStatus();
}

el('login').addEventListener('submit', event => {
  event.preventDefault();
  const body = { email: el('email').value, code: el('code').value, remember: el('remember').checked };
  el('code').value = '';
  testResult.hidden = true;
  request('connect', body);
});
el('sync').onclick = () => request('sync');
el('disconnect').onclick = () => {
  if (confirm(state.hosted ? '断开后将停止同步并清除授权码。可继续查看和编辑已同步的账本。确定断开吗？'
    : '断开后会清除本机邮箱登录，已同步的交易仍保存在本机。确定断开吗？')) request('disconnect');
};

function periodEntries() {
  const today = localTime(Date.now()).slice(0, 10);
  let start = today;
  let end = today;
  if (period === 'yesterday') start = end = localTime(Date.now() - 86400000).slice(0, 10);
  if (period === 'date') start = end = el('bankDate').value;
  if (period === 'month') start = today.slice(0, 8) + '01';
  if (period === 'cycle' && cycle) {
    start = cycle.startKey;
    end = cycle.endKey;
  }
  for (const button of document.querySelectorAll('[data-period]')) {
    button.setAttribute('aria-pressed', String(button.dataset.period === period));
  }
  el('bankDate').value = period !== 'all' && start === end ? start : '';
  el('periodLabel').textContent = period === 'all' ? '已同步的全部日期' :
    start === end ? '' : start + ' — ' + end;
  return period === 'all' ? entries : Money.range(entries, start, end);
}

function fillOptions(select, item) {
  select.replaceChildren();
  const suggestion = Money.suggest(item);
  select.add(new Option(suggestion.provisional ? '工资 · 待确认' : '自动 · ' + Money.display(suggestion.code || suggestion.category), 'auto'));
  for (const key of Money.options(item)) {
    const label = item.kind === 'transferIn' && key === 'salary' ? '工资（已确认）' : Money.labels[key];
    select.add(new Option(label, key));
  }
  select.value = item.override?.split(':')[0] || 'auto';
}

function addCategoryPicker(row, item) {
  const cell = row.insertCell();
  const { category, code, reason, provisional } = Money.classify(item);
  if (Money.outgoing(item)) {
    const button = document.createElement('button');
    button.className = 'pick-group';
    button.textContent = Money.display(code);
    button.dataset.category = category;
    button.title = '修改大类和小类';
    button.disabled = privateMode || !canClassify();
    button.onclick = () => openEditor(item);
    const hint = document.createElement('small');
    hint.textContent = reason;
    cell.append(button, hint);
    return;
  }
  const select = document.createElement('select');
  select.setAttribute('aria-label', '修改交易分类');
  select.dataset.category = provisional ? 'source' : category;
  fillOptions(select, item);
  select.disabled = !!(working || state.busy);
  select.onchange = () => {
    if (working || state.busy) {
      select.value = item.override || 'auto';
      return;
    }
    request('category', { id: item.id, category: select.value, revision: state.revision });
  };
  const hint = document.createElement('small');
  hint.textContent = reason;
  cell.append(select, hint);
}

const dialog = el('entryDialog');

function detailChoices(current) {
  const category = el('editCategory').value;
  const sub = Money.subcategories[category] || [];
  const detail = el('editDetail');
  el('editDetailWrap').hidden = !sub.length;
  detail.replaceChildren(new Option('仅记大类', ''));
  for (const { code, label } of sub) detail.add(new Option(label, code));
  if (sub.some(s => s.code === current)) detail.value = current;
  const merchant = el('merchantAction');
  const validMerchant = Money.merchantKey(editing) && Money.suggest(editing).category !== 'transfer';
  const canRemember = validMerchant && Money.isPurchaseCode(category) && category !== 'unknown';
  el('merchantWrap').hidden = !validMerchant || (!canRemember && !editing.merchantAmountCategory && !editing.merchantCategory);
  merchant.replaceChildren(new Option('只改这一笔', ''));
  el('merchantHint').textContent = '';
  if (!validMerchant) return;
  const amount = '¥' + (editing.amount / 100).toFixed(2);
  if (canRemember) {
    if (Number.isSafeInteger(editing.amount) && editing.amount > 0) {
      merchant.add(new Option('记住同商户且同金额（' + amount + '）', 'save_amount'));
    }
    merchant.add(new Option('记住这个商户的所有消费', 'save'));
  }
  if (editing.merchantAmountCategory) merchant.add(new Option('删除同商户同金额规则', 'forget_amount'));
  if (editing.merchantCategory) merchant.add(new Option('删除该商户通用规则', 'forget'));
  el('merchantHint').textContent = [
    editing.merchantAmountCategory && '同商户 ' + amount + '：' + Money.display(editing.merchantAmountCategory) + '。',
    editing.merchantCategory && '商户通用：' + Money.display(editing.merchantCategory) + '。',
    '规则适用于历史和新流水。单笔手动分类优先，其次是同金额规则，最后是商户通用规则。'
  ].filter(Boolean).join('');
}
el('editCategory').onchange = () => detailChoices();

function openEditor(item) {
  if (privateMode || dialog.open) return;
  editing = item;
  const incoming = item.kind === 'transferIn';
  const pending = item.kind === 'pending';
  el('editHeading').textContent = incoming ? '这笔转入来自哪里？' : '编辑这笔交易';
  el('editOriginal').textContent = [Money.channelOf(item), item.label || '待核对的通知', item.merchant].filter(Boolean).join(' · ');
  el('editTime').textContent = [[item.date, item.time].filter(Boolean).join(' '), '邮件 ' + localTime(item.received).slice(5, 16), item.tail && '尾号 ' + item.tail].filter(Boolean).join(' · ');
  el('editAmount').textContent = pending ? '—' : (Money.outgoing(item) ? '−' : '+') + money(item.amount);
  el('editClass').hidden = pending;
  el('editCategoryLabel').textContent = incoming ? '转入来源' : Money.outgoing(item) ? '消费大类' : '交易分类';
  fillOptions(el('editCategory'), item);
  detailChoices(item.override);
  const picks = el('quickPicks');
  picks.hidden = item.kind !== 'debit';
  picks.replaceChildren();
  if (!picks.hidden) {
    for (const code of [
      'food:breakfast','food:lunch','food:dinner','food:delivery','food:drinks',
      'shopping:necessities','shopping:laundry','shopping:market','shopping:online','shopping:haircut',
      'transport:bus','transport:metro','transport:ride','living:phone','ai:api','ai:sub'
    ]) {
      const option = document.createElement('button');
      option.type = 'button';
      option.textContent = Money.display(code).split(' / ')[1];
      option.onclick = () => {
        el('editCategory').value = code.split(':')[0];
        detailChoices(code);
      };
      picks.append(option);
    }
  }
  el('editTip').textContent = pending ? '该通知暂未识别，只保存名称和备注，不计入收支。'
    : incoming ? '待确认的转入已计入工资。选「转账」可排除本人调拨，选「工资（已确认）」可确认来源。'
    : Money.outgoing(item) ? '选大类后可继续细分。仅有支付渠道时，分类只对这笔生效。' : '名称和备注仅保存在账本中。';
  el('editTitleLabel').textContent = incoming ? '来源名称（选填）' : '商户或自定义名称（选填）';
  el('editTitle').placeholder = incoming ? '例如，实习单位、自己的其他卡' : '例如，园区食堂、地铁';
  el('editTitle').value = item.title || '';
  el('editNote').value = item.note || '';
  el('editError').hidden = true;
  el('editPrivate').hidden = true;
  el('editFields').hidden = false;
  dialog.showModal();
  el(pending ? 'editTitle' : 'editCategory').focus();
}

el('clearEdit').onclick = () => {
  el('editCategory').value = 'auto';
  detailChoices();
  el('editTitle').value = el('editNote').value = '';
  el('editError').hidden = true;
};
el('cancelEdit').onclick = el('closeEditor').onclick = () => dialog.close();
dialog.onclose = () => {
  editing = null;
  el('entryForm').reset();
  for (const id of ['editOriginal', 'editTime', 'editAmount']) el(id).textContent = '';
};
el('entryForm').onsubmit = async event => {
  event.preventDefault();
  if (!editing || privateMode || working || state.busy || !canClassify()) return;
  const original = editing;
  // Polling may update unrelated transactions. Only rebase an unchanged row.
  const current = entries.find(item => item.id === original.id);
  const error = el('editError');
  if (!current || JSON.stringify(current) !== JSON.stringify(original)) {
    error.textContent = '这笔交易已在其他窗口修改，请核对后重新打开。当前草稿尚未保存。';
    error.hidden = false;
    return;
  }
  const result = await request('edit', {
    id: original.id, revision: state.revision, category: el('editDetail').value || el('editCategory').value,
    merchantAction: el('merchantAction').value || undefined,
    title: el('editTitle').value, note: el('editNote').value
  });
  if (editing !== original) return;
  if (result?.saved) dialog.close();
  else {
    error.textContent = result?.error || '修改未保存，请稍后重试。';
    error.hidden = false;
  }
};

const BUDGET_CATS = ['food', 'transport', 'ai', 'shopping', 'living', 'fun', 'subscription', 'learning', 'health', 'other'];
const budgetDialog = el('budgetDialog');

function renderBudgetCard(stats) {
  const card = el('budgetCard');
  if (!card) return;
  const settings = window.Attendance?.settings || {};
  const byCycle = period === 'cycle' && cycle;
  const label = byCycle ? '本期预算' : '本月预算';
  const refItems = byCycle
    ? Money.range(entries, cycle.startKey, cycle.endKey)
    : Money.range(entries, lastDate.slice(0, 8) + '01', lastDate);
  const report = Money.budgetReport(Money.summarize(refItems), settings);
  el('budgetHeading').textContent = label;
  const tag = el('budgetStatusTag');
  if (report.overCount) {
    tag.hidden = false; tag.className = 'badge danger'; tag.textContent = '超支 ' + report.overCount;
  } else if (report.warnCount) {
    tag.hidden = false; tag.className = 'badge warn'; tag.textContent = '预警 ' + report.warnCount;
  } else {
    tag.hidden = true;
  }
  const body = el('budgetBody');
  if (!report.total && !report.categories.length) {
    body.replaceChildren();
    const empty = document.createElement('p');
    empty.className = 'bud-empty';
    empty.textContent = '尚未设置预算。点右上角「设置预算」可配置月度总预算与餐饮、AI 消费等分类上限，超支前桌宠会主动提醒。';
    body.append(empty);
    return;
  }
  const makeRow = (item, title) => {
    const row = document.createElement('div');
    row.className = 'bud-row ' + item.level;
    const top = document.createElement('div');
    top.className = 'bud-top';
    const name = document.createElement('span');
    name.textContent = title;
    const val = document.createElement('b');
    val.textContent = privateMode ? '***' : money(item.spent) + ' / ' + money(item.limit);
    top.append(name, val);
    const track = document.createElement('div');
    track.className = 'bud-track';
    const fill = document.createElement('i');
    fill.style.width = (privateMode ? 0 : Math.min(100, Math.max(0, item.pct))).toFixed(1) + '%';
    track.append(fill);
    const sub = document.createElement('div');
    sub.className = 'bud-sub';
    const pct = document.createElement('span');
    pct.textContent = privateMode ? '已隐藏' : Math.round(item.pct) + '%';
    const rem = document.createElement('em');
    rem.textContent = privateMode ? '***' : (item.remaining < 0 ? '超支 ' + money(Math.abs(item.remaining)) : '剩 ' + money(item.remaining));
    sub.append(pct, rem);
    row.append(top, track, sub);
    return row;
  };
  body.replaceChildren();
  if (report.total) body.append(makeRow(report.total, '总预算'));
  if (report.categories.length) {
    const grid = document.createElement('div');
    grid.className = 'bud-cats';
    for (const c of report.categories) grid.append(makeRow(c, c.label));
    body.append(grid);
  }
}

function renderAnalyticsCard() {
  const body = el('analyticsBody');
  if (!body) return;
  const trend = Money.monthlyTrend(allEntries, 6);
  const cards = Money.cardOverview(allEntries);
  const hasTrend = trend.months.some(m => m.hasData);
  if (!hasTrend && !cards.hasBalance) {
    body.replaceChildren();
    const empty = document.createElement('p');
    empty.className = 'bud-empty';
    empty.textContent = '同步银行流水后，这里会展示近 6 个月收支对比、储蓄率趋势与多卡余额分布。';
    body.append(empty);
    return;
  }
  const parts = [];
  if (hasTrend) {
    const lastActive = [...trend.months].reverse().find(m => m.hasData) || trend.months.at(-1);
    const activeMonths = Math.max(1, trend.months.filter(m => m.hasData).length);
    const avgSpent = Math.round(trend.totalSpent / activeMonths);
    const netText = privateMode ? '***' : (trend.totalNet >= 0 ? '+' : '−') + money(Math.abs(trend.totalNet));
    const srText = privateMode ? '***' : (lastActive.savingsRate == null ? '—' : lastActive.savingsRate.toFixed(0) + '%');
    const W = 440, H = 108, top = 12, bottom = 22, plotH = H - top - bottom;
    const maxVal = Math.max(trend.maxFlow, 100);
    const slot = W / trend.months.length, bw = 15;
    const bars = trend.months.map((m, i) => {
      const cx = slot * i + slot / 2;
      const hIn = privateMode ? 0 : Math.max(m.incoming ? 2 : 0, (m.incoming / maxVal) * plotH);
      const hSp = privateMode ? 0 : Math.max(m.spent ? 2 : 0, (m.spent / maxVal) * plotH);
      return `<g>
        <rect x="${(cx - bw - 2).toFixed(1)}" y="${(H - bottom - hIn).toFixed(1)}" width="${bw}" height="${hIn.toFixed(1)}" rx="3" fill="#0d8f6d" opacity="${m.hasData ? 0.88 : 0.18}"/>
        <rect x="${(cx + 2).toFixed(1)}" y="${(H - bottom - hSp).toFixed(1)}" width="${bw}" height="${hSp.toFixed(1)}" rx="3" fill="#d97736" opacity="${m.hasData ? 0.9 : 0.18}"/>
        <text x="${cx.toFixed(1)}" y="${H - 5}" text-anchor="middle" fill="#627776" font-size="11">${m.label}</text>
      </g>`;
    }).join('');
    parts.push(`<div class="an-kpis">
      <div><small>近6月净结余</small><b class="${trend.totalNet < 0 ? 'neg' : 'pos'}">${netText}</b></div>
      <div><small>${lastActive.label}储蓄率</small><b>${srText}</b></div>
      <div><small>均月支出</small><b>${privateMode ? '***' : money(avgSpent)}</b></div>
    </div>
    <div class="an-legend"><span><i style="background:#0d8f6d"></i>收入</span><span><i style="background:#d97736"></i>支出</span></div>
    <svg class="an-chart-svg" viewBox="0 0 ${W} ${H}">${bars}</svg>`);
  }
  if (cards.hasBalance) {
    const total = Math.max(1, cards.cards.reduce((a, c) => a + Math.max(0, c.balance), 0));
    parts.push(`<div class="an-assets">
      <div class="an-assets-head"><span>银行卡资产汇总</span><b>${money(cards.totalBalance)}</b></div>
      ${cards.cards.map(c => {
        const share = privateMode ? 0 : Math.min(100, Math.max(0, (Math.max(0, c.balance) / total) * 100));
        return `<div class="an-asset-row"><span>尾号 ${c.tail}</span><div class="an-asset-bar"><i style="width:${share.toFixed(1)}%"></i></div><b>${money(c.balance)}</b></div>`;
      }).join('')}
    </div>`);
  }
  body.innerHTML = parts.join('');
}

function openBudgetDialog() {
  if (privateMode || !budgetDialog) return;
  const settings = window.Attendance?.settings || {};
  el('budgetTotalInput').value = Number(settings.monthlyBudget) > 0 ? settings.monthlyBudget : '';
  const container = el('budgetCatInputs');
  container.replaceChildren();
  const cb = settings.categoryBudgets || {};
  for (const key of BUDGET_CATS) {
    const wrap = document.createElement('div');
    const lbl = document.createElement('label');
    lbl.htmlFor = 'budCat_' + key;
    lbl.textContent = Money.labels[key];
    const inp = document.createElement('input');
    inp.id = 'budCat_' + key;
    inp.type = 'number';
    inp.min = '0';
    inp.max = '1000000';
    inp.step = '1';
    inp.placeholder = '不限';
    inp.value = cb[key] ? cb[key] : '';
    wrap.append(lbl, inp);
    container.append(wrap);
  }
  el('budgetError').hidden = true;
  if (!budgetDialog.open) budgetDialog.showModal();
}

el('btnOpenBudget')?.addEventListener('click', openBudgetDialog);
el('closeBudget')?.addEventListener('click', () => budgetDialog.close());
el('cancelBudget')?.addEventListener('click', () => budgetDialog.close());
el('budgetForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!window.Attendance?.saveSettings) return;
  const monthlyBudget = Math.max(0, Number(el('budgetTotalInput').value) || 0);
  const categoryBudgets = {};
  for (const key of BUDGET_CATS) {
    const val = Number(el('budCat_' + key)?.value);
    if (Number.isFinite(val) && val > 0) categoryBudgets[key] = Math.round(val * 100) / 100;
  }
  try {
    await window.Attendance.saveSettings({ monthlyBudget, categoryBudgets });
    budgetDialog.close();
    renderLedger();
  } catch {
    el('budgetError').textContent = '保存失败，请稍后重试。';
    el('budgetError').hidden = false;
  }
});

function renderCategories(stats, largeCount) {
  const active = filter.split(':')[0];
  const grid = el('groupGrid');
  const children = el('detailGrid');
  grid.replaceChildren();
  children.replaceChildren();
  el('categoryInfo').textContent = (Money.purchases.length - 1) + ' 大类 · ' +
    Object.values(Money.subcategories).flat().length + ' 小类';
  el('showLarge').textContent = privateMode ? '大额消费' : largeLimit()
    ? '单笔 ≥ ' + money(largeLimit()) + ' · ' + largeCount + ' 笔' : '单笔提醒已关';
  el('showLarge').disabled = !largeLimit();
  el('showLarge').classList.toggle('has-large', !privateMode && largeCount > 0);
  el('showLarge').setAttribute('aria-pressed', String(filter === 'large'));
  el('allSpending').setAttribute('aria-pressed', String(filter === 'spent'));
  for (const group of Money.purchases) {
    const button = document.createElement('button');
    button.dataset.group = group;
    button.setAttribute('aria-pressed', String(group === active));
    const name = document.createElement('span');
    name.textContent = Money.labels[group];
    const value = document.createElement('small');
    const n = Money.subcategories[group].length;
    value.textContent = stats.counts[group] ? money(stats.totals[group]) : n ? n + ' 小类' : '0 笔';
    button.classList.toggle('has-cost', !!stats.counts[group]);
    button.append(name, value);
    button.onclick = () => selectFilter(filter === group ? 'all' : group);
    grid.append(button);
  }
  const parts = Money.subcategories[active];
  children.hidden = !parts?.length;
  if (parts?.length) {
    const addPart = (code, label, count, total) => {
      const button = document.createElement('button');
      button.dataset.part = code;
      button.setAttribute('aria-pressed', String(filter === code));
      button.textContent = label + (count ? ' · ' + count + ' 笔 ' + money(total) : '');
      button.onclick = () => selectFilter(filter === code ? active : code);
      children.append(button);
    };
    addPart(active, '全部' + Money.labels[active], stats.counts[active], stats.totals[active]);
    for (const { code, label } of parts) {
      const info = stats.details[code];
      addPart(code, label, info?.count, info?.total);
    }
    const rest = stats.details[active];
    if (rest) addPart(active + ':none', '未细分', rest.count, rest.total);
  }
  const root = el('categoryRows');
  root.replaceChildren();
  const ranking = Money.purchases.filter(key => stats.counts[key]).sort((a,b) => stats.totals[b] - stats.totals[a]);
  for (const key of ranking) {
    const button = document.createElement('button');
    button.setAttribute('aria-pressed', String(active === key));
    button.onclick = () => selectFilter(filter === key ? 'all' : key);
    const name = document.createElement('span');
    name.textContent = Money.labels[key] + ' · ' + stats.counts[key] + ' 笔';
    const value = document.createElement('strong');
    value.textContent = money(stats.totals[key]);
    const bar = document.createElement('progress');
    bar.max = stats.spent || 1;
    bar.value = privateMode ? 0 : stats.totals[key];
    button.append(name, value, bar);
    root.append(button);
  }
  el('categoryTip').textContent = !ranking.length ? '当前时段还没有消费。点上方大类可以查看小类。' : stats.counts.unknown
    ? '待分类的扣款已计入消费。可在明细中选择类别，修改后会在账本中保留。'
    : '按所选时段的实际消费排序。点分类可查看对应流水。';
}

el('allSpending').onclick = () => selectFilter(filter === 'spent' ? 'all' : 'spent');
el('showLarge').onclick = () => selectFilter(filter === 'large' ? 'all' : 'large');
el('setLarge').onclick = () => {
  el('largeInput').value = largeLimit() / 100;
  el('limitForm').hidden = !el('limitForm').hidden;
  if (!el('limitForm').hidden) el('largeInput').focus();
};
el('cancelLimit').onclick = () => { el('limitForm').hidden = true; };
el('limitForm').onsubmit = async event => {
  event.preventDefault();
  if (privateMode || working || state.busy || !canClassify()) return;
  const value = Math.round(el('largeInput').valueAsNumber * 100);
  const result = await request('limit', { revision: state.revision, largeLimit: value });
  if (result?.saved) {
    el('limitForm').hidden = true;
    if (!value && filter === 'large') selectFilter('all');
  }
};

function showView() {
  const showBook = location.hash === '#ledger';
  if (!showBook && dialog.open) dialog.close();
  el('bankView').hidden = !showBook;
  el('attendanceView').hidden = showBook;
  el(showBook ? 'ledgerTab' : 'attendanceTab').setAttribute('aria-current', 'page');
  el(showBook ? 'attendanceTab' : 'ledgerTab').removeAttribute('aria-current');
  document.title = '薪动账本 · ' + (showBook ? '收支记账' : '考勤算薪');
  if (showBook) {
    renderLedger();
    request();
  } else {
    el('code').value = '';
  }
  window.scrollTo(0, 0);
}

for (const button of filters) button.onclick = () => selectFilter(button.dataset.filter);
for (const button of document.querySelectorAll('[data-period]')) {
  button.onclick = () => { period = button.dataset.period; selectFilter('all'); };
}
el('clearCategory').onclick = () => selectFilter('all');
el('reviewSources').onclick = () => {
  period = 'all';
  selectFilter('source');
};
function showSalaryPeriod(value) {
  if (period !== 'cycle' || !cycle) period = 'month';
  selectFilter(value);
}
el('showSalary').onclick = () => showSalaryPeriod('salary');
el('reviewSpending').onclick = () => showSalaryPeriod('spent');
el('bankDate').onchange = () => {
  period = el('bankDate').value ? 'date' : 'today';
  selectFilter('all');
};
el('more').onclick = () => { maxRows += 30; renderLedger(); };
el('syncLink').onclick = () => {
  location.hash = 'ledger';
  el('mailSettings').open = true;
};
window.addEventListener('hashchange', showView);
window.addEventListener('attendancechange', () => { if (!el('bankView').hidden) renderLedger(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) request(); });
setInterval(() => { if (!document.hidden) request(); }, 5000);
showView();
if (el('bankView').hidden) request();

return {
  summary, latestBalance, ledgerBalance, selectTail, openBudgetDialog,
  get tails() { return [...tails]; }, get selectedTail() { return selectedTail; },
  request, largeLimit, get snapshot() { return { ...state, entries, working }; },
  petText() {
    const today = localTime(Date.now()).slice(0,10);
    return Money.petText(available() && !state.error ? Money.petSummary(daily.get(today) || [], today) : null);
  },
  setCycle(value) {
    if (cycle?.startKey === value.startKey && cycle.endKey === value.endKey) return;
    cycle = value;
    if (period === 'cycle') renderLedger();
  },
  viewDay(date) {
    period = 'date';
    el('bankDate').value = date;
    selectTail('');
    location.hash = 'ledger';
  },
  setPrivacy(value) {
    privateMode = value;
    if (value) el('limitForm').hidden = true;
    if (dialog.open) {
      el('editPrivate').hidden = !value;
      el('editFields').hidden = value;
    }
    renderLedger();
    renderStatus();
  }
};
})();
