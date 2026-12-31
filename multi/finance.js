'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { randomUUID } = require('node:crypto');
const M = require('../public/money');
const { InputError } = require('./payroll');
function check(ok, msg = '输入不正确') {
  if (!ok) throw new InputError(msg);
}
function name(v) {
  check(typeof v === 'string' && v.trim() && v.length <= 80, '请填写名称（80 字以内）');
  return v.trim();
}
function amount(v, min = 1) {
  check(Number.isSafeInteger(v) && v >= min && v <= 1e11, '金额不正确');
  return v;
}
function date(v) {
  check(
    typeof v === 'string' &&
      /^20\d\d-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().startsWith(v),
    '日期无效',
  );
  return v;
}
const { reconcile, refKey, purchase, amountSum } = require('./reconcile');
function empty() {
  return {
    accounts: [
      { id: 'cash', name: '现金', initial: 0 },
      { id: 'wechat', name: '微信零钱', initial: 0 },
      { id: 'ali', name: '支付宝', initial: 0 },
    ],
    rows: [],
    meta: {},
    bills: [],
    goals: [],
    reserve: 0,
    scope: {},
    dismissed: [],
  };
}
function view(s, bank, receipts = []) {
  const cash = receipts
    .filter((r) => !r.source)
    .map((r) => ({
      id: 'receipt-' + r.id,
      date: r.date,
      received: Date.parse(r.date),
      label: '收入簿手工收款',
      kind: 'credit',
      override: r.target === 'base' ? 'salary' : 'income',
      manual: true,
      receipt: true,
      account: 'cash',
      amount: r.amount,
    }));
  const all = [...bank, ...cash, ...s.rows];
  const raw = all
    .map((x) => ({ ...x, ...s.meta[x.id] }))
    .sort((a, b) => String(b.date || '').localeCompare(a.date || '') || b.received - a.received);
  const results = reconcile(s, raw);
  const { entries } = results;
  const accounts = s.accounts.map((a) => ({
    ...a,
    balance: entries
      .filter((r) => r.manual)
      .reduce(
        (v, r) =>
          v + (r.to === a.id ? r.amount : 0) + (r.account === a.id ? (M.outgoing(r) ? -1 : 1) * r.amount : 0),
        a.initial,
      ),
  }));
  const ledger = entries.flatMap((x) => {
    if (!x.parts) return [x];
    return x.parts.map((p) => ({ ...x, amount: p.amount, override: p.category }));
  });
  return { ...results, ledger, accounts };
}
function mutate(s, b, bank) {
  const { action, id } = b;
  const all = [...s.rows, ...bank];
  const row = all.find((r) => r.id === id);
  const uid = () => randomUUID();
  const account = (id) => {
    check(
      s.accounts.some((a) => a.id === id),
      '账户不存在',
    );
    return id;
  };
  const overlay = (x) => (s.meta[x.id] ??= {});
  const visible = () => view(s, bank).entries;
  if (action === 'autoClassify') {
    check(typeof b.enabled === 'boolean');
    s.autoClassify = b.enabled;
  } else if (action === 'reviewed') {
    check(row && row.kind === 'pending' && typeof b.reviewed === 'boolean');
    overlay(row).reviewed = b.reviewed;
    overlay(row).note = String(b.note || '').slice(0, 120);
  } else if (action === 'wish') {
    const stamp = Date.now();
    check([1, 3, 7, 14, 30].includes(b.days));
    (s.wishes ??= []).push({
      id: uid(),
      name: name(b.name),
      amount: amount(b.amount),
      ready: stamp + b.days * 86400000,
    });
  } else if (action === 'batch') {
    check(Array.isArray(b.changes) && b.changes.length && b.changes.length <= 1000, '请选择 1–1000 笔');
    const index = new Map(visible().map((x) => [x.id, x]));
    const linked = new Set([...index.values()].map((x) => x.original).filter(Boolean));
    for (const c of b.changes) {
      const x = index.get(c?.id);
      check(
        x &&
          !x.parts &&
          !x.to &&
          !x.receipt &&
          !x.pair &&
          !x.original &&
          ['debit', 'credit', 'transferIn', 'transferOut'].includes(x.kind),
        '请选择可修改的流水',
      );
      const m = overlay(x);
      if (c.category) {
        check(
          M.allowed(x, c.category) && (!linked.has(x.id) || M.isPurchaseCode(c.category)),
          '分类无效或已有退款',
        );
        m.override = c.category;
        m.skipLearning = c.category === 'unknown';
        m.confirmed = c.category !== 'unknown';
      }
      if (typeof c.workCost === 'boolean') {
        check(purchase({ ...x, ...m }));
        m.workCost = c.workCost;
      }
      if (c.note !== undefined) m.note = String(c.note).slice(0, 120);
    }
  } else if (action === 'merge') {
    const other = all.find((x) => x.id === b.other);
    const v = view(s, bank);
    check(
      v.duplicates.some(([a, z]) => a === id && z === b.other) &&
        other?.manual &&
        !v.links.some((l) => l.id === b.other) &&
        !s.meta[b.other]?.parts &&
        !all.some((x) => (s.meta[x.id]?.original || x.original) === b.other),
      '匹配已变更或有分拆、退款关联',
    );
    check(!(s.meta[id]?.parts && s.meta[b.other]?.confirmed), '请先核对已拆分支出');
    check(!other.original && !s.meta[b.other]?.original, '请先解除退款关联');
    overlay(other).merged = id;
  } else if (action === 'unlink') {
    check(view(s, bank).links.some((x) => x.id === id && x.other === b.other));
    delete overlay(all.find((x) => x.id === b.other)).merged;
    s.dismissed.push(id + '|' + b.other);
  } else if (action === 'pair') {
    check(
      view(s, bank).hints.some((x) => x.type === 'transfer' && x.id === id && x.other === b.other),
      '划转候选已变更',
    );
    for (const k of [id, b.other])
      Object.assign(overlay(all.find((x) => x.id === k)), {
        override: 'transfer',
        pair: k === id ? b.other : id,
      });
  } else if (action === 'offset' || action === 'dismissOffset') {
    const current = view(s, bank);
    const hint = current.hints.find((item) => item.type === 'offset' && item.id === id && item.other === b.other);
    if (action === 'dismissOffset') {
      check(hint || current.entries.some((entry) => entry.id === id && entry.autoOffset && entry.pair === b.other),
        '销账候选已变更');
      s.dismissed.push(id + '|' + b.other);
    } else if (b.mode === 'refund') {
      check(hint && hint.partial, '销账候选已变更');
      const inc = current.entries.find((item) => item.id === id);
      const orig = current.entries.find((item) => item.id === b.other);
      check(inc && orig && purchase(orig) && inc.amount < orig.amount, '销账候选已变更');
      check(amountSum(current.entries.filter((y) => y.original === orig.id)) + inc.amount <= orig.amount, '累计退款超过原支出');
      const meta = (s.meta[id] ??= {});
      Object.assign(meta, { override: 'refund', original: b.other, offsetRefund: true, confirmed: true });
      delete meta.skipLearning;
      delete meta.categoryReview;
    } else {
      check(hint, '销账候选已变更');
      for (const key of [id, b.other]) {
        const meta = (s.meta[key] ??= {});
        Object.assign(meta, { override: 'ignored', pair: key === id ? b.other : id, offset: true, confirmed: true });
        delete meta.skipLearning;
        delete meta.categoryReview;
      }
    }
  } else if (action === 'unpair') {
    const other = s.meta[id]?.pair;
    if (other) {
      check(s.meta[other]?.pair === id);
      if (s.meta[id].offset) s.dismissed.push(id + '|' + other);
      for (const key of [other, id]) {
        delete s.meta[key].pair;
        delete s.meta[key].override;
        delete s.meta[key].offset;
        delete s.meta[key].confirmed;
      }
    } else {
      const entry = visible().find((item) => item.id === id && item.autoOffset);
      check(entry?.pair, '销账关系已变更');
      s.dismissed.push(id + '|' + entry.pair);
    }
  } else if (action === 'associate') {
    const list = visible(),
      x = list.find((y) => y.id === id),
      orig = list.find((y) => y.id === b.other);
    check(
      row &&
        x &&
        orig &&
        M.classify(x).category === 'refund' &&
        !x.original &&
        purchase(orig) &&
        orig.date <= x.date,
      '请选择退款前的原支出',
    );
    check(
      amountSum(list.filter((y) => y.original === orig.id)) + x.amount <= orig.amount,
      '累计退款超过原支出',
    );
    overlay(row).original = orig.id;
  } else if (action === 'detach') {
    check(row && s.meta[id]?.original);
    const orig = s.meta[id].original;
    delete s.meta[id].original;
    if (s.meta[id].offsetRefund) {
      s.dismissed.push(id + '|' + orig);
      delete s.meta[id].offsetRefund;
      delete s.meta[id].override;
      delete s.meta[id].confirmed;
    }
  } else if (action === 'profile') {
    check(Number.isInteger(b.minutes) && b.minutes >= 0 && b.minutes <= 720);
    check(['warm', 'brief', 'fun'].includes(b.style));
    s.profile = {
      minutes: b.minutes,
      style: b.style,
      quiet: !!b.quiet,
      hours: amount(b.hours, 0),
      due: amount(b.due, 0),
    };
    check(b.hours <= 74400);
  } else if (action === 'account') {
    const n = name(b.name);
    check(!s.accounts.some((a) => a.name === n), '账户重名');
    s.accounts.push({ id: uid(), name: n, initial: amount(b.initial, -1e11) });
  } else if (action === 'balance') {
    account(id);
    s.accounts.find((a) => a.id === id).initial = amount(b.initial, -1e11);
  } else if (action === 'add') {
    check(Array.isArray(b.rows) && b.rows.length && b.rows.length <= 1000, '一次最多导入 1000 笔');
    const refs = new Set(s.rows.map(refKey).filter(Boolean));
    const start = s.rows.length;
    for (const r of b.rows) {
      check(r && typeof r === 'object');
      const kind = { expense: 'debit', income: 'credit', move: 'transferOut', refund: 'refund' }[r.type];
      check(['debit', 'credit', 'transferOut', 'refund'].includes(kind));
      const x = {
        id: uid(),
        manual: true,
        kind,
        amount: amount(r.amount),
        date: date(r.date),
        received: Date.now(),
        label: name(r.label),
        account: account(r.account),
      };
      if (r.time) {
        check(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(r.time));
        x.time = r.time;
      }
      if (r.origin) {
        check(['wechat', 'ali', 'bank', 'file'].includes(r.origin));
        x.origin = r.origin;
        for (const k of ['product', 'channel', 'merchant', 'originalRef']) if (r[k]) x[k] = name(r[k]);
        if (r.card) {
          check(/^\d{4}$/.test(r.card));
          x.card = r.card;
        }
      }
      if (r.ref) {
        x.ref = name(r.ref);
        if (refs.has(refKey(x)) || refs.has('legacy|' + x.ref)) continue;
        refs.add(refKey(x));
      }
      if (r.unlinked) {
        check(kind === 'refund' && x.origin);
        x.override = 'refund';
        s.rows.push(x);
        continue;
      }
      if (kind === 'transferOut') {
        x.to = account(r.to);
        check(x.to !== x.account, '请选择不同账户');
        x.override = 'transfer';
      } else if (kind === 'refund') {
        const list = visible();
        const source = list.find((y) => y.id === r.original);
        check(source && purchase(source) && x.date >= source.date, '请关联原支出');
        const used = list.filter((y) => y.original === source.id).reduce((n, y) => n + y.amount, 0);
        check(x.amount + used <= source.amount, '累计退款或分摊超过原支出');
        x.original = source.id;
        x.override = 'refund';
      } else {
        check(M.allowed(x, r.category), '无效分类');
        x.override = r.category;
        x.confirmed = !x.origin && r.category !== 'unknown';
      }
      s.rows.push(x);
    }
    check(s.rows.length > start, '这些订单已导入，无需重复记账');
  } else if (action === 'remove') {
    check(!s.meta[id]?.pair, '请先解除配对');
    check(
      row?.manual &&
        !view(s, bank).links.some((l) => l.id === id || l.other === id) &&
        !all.some((r) => (s.meta[r.id]?.original || r.original) === id),
      '仅可删除未关联退款的手工记录',
    );
    s.rows = s.rows.filter((x) => x.id !== id);
    delete s.meta[id];
  } else if (action === 'keep') {
    check(row && view(s, bank).duplicates.some(([a, z]) => a === id && z === b.other));
    s.dismissed.push(id + '|' + b.other);
  } else if (action === 'group') {
    check(
      Array.isArray(b.ids) &&
        b.ids.length >= 2 &&
        b.ids.every((i) => all.some((x) => x.id === i && x.kind === 'debit')),
    );
    for (const i of b.ids) (s.meta[i] ??= {}).group = name(b.name);
  } else if (action === 'edit') {
    check(
      row &&
        !s.meta[id]?.pair &&
        !s.meta[id]?.original &&
        ['credit', 'transferIn', 'debit', 'transferOut'].includes(row.kind) &&
        !row.to,
    );
    const meta = (s.meta[id] ??= {});
    if (row.manual && b.amount !== undefined) {
      check(
        !row.origin && !meta.merged && !view(s, bank).links.some((l) => l.id === id),
        '合并或导入记录不能改原始金额',
      );
      const original = s.rows.find((r) => r.id === id);
      check(!original.original && !original.to, '转账或退款请撤销后重记');
      const returns = visible().filter((r) => r.original === id);
      check(
        b.amount >= amountSum(returns) && returns.every((y) => y.date >= b.date),
        '金额或日期与已关联退款冲突',
      );
      check(!meta.parts || b.amount === original.amount, '请先解除拆分');
      original.date = date(b.date);
      original.amount = amount(b.amount);
      original.label = name(b.label);
    }
    if (b.category) {
      check(
        M.allowed(row, b.category) &&
          (!all.some((y) => (s.meta[y.id]?.original || y.original) === id) || M.isPurchaseCode(b.category)),
        '分类无效或已有退款',
      );
      meta.override = b.category;
      meta.skipLearning = b.category === 'unknown';
      meta.confirmed = b.category !== 'unknown';
      delete meta.parts;
    }
    if (typeof b.workCost === 'boolean') meta.workCost = b.workCost;
    if (b.note !== undefined) meta.note = String(b.note).slice(0, 120);
    if (b.group !== undefined) meta.group = String(b.group).slice(0, 40);
    if (b.parts) {
      check(!s.meta[id]?.pair);
      check(row.kind === 'debit' && Array.isArray(b.parts) && b.parts.length === 2);
      meta.parts = b.parts.map((p) => {
        check(M.isPurchaseCode(p.category));
        return { amount: amount(p.amount), category: p.category };
      });
      check(meta.parts[0].amount + meta.parts[1].amount === row.amount, '拆分总额必须与原金额相同');
    }
  } else if (action === 'bill') {
    check(Number.isInteger(b.day) && b.day >= 1 && b.day <= 31);
    check(s.bills.length < 200, '已到固定账单上限');
    s.bills.push({ id: uid(), name: name(b.name), day: b.day, amount: amount(b.amount) });
  } else if (action === 'goal') {
    s.goals.push({ id: uid(), name: name(b.name), target: amount(b.target), saved: 0 });
  } else if (action === 'save') {
    const g = s.goals.find((x) => x.id === id);
    check(g);
    g.saved = amount(b.saved, 0);
    check(g.saved <= g.target, '分配超过目标');
    const a = view(s, bank).accounts;
    const funds = a.reduce((n, x) => n + x.balance, 0) + M.cardOverview(bank).totalBalance;
    check(s.goals.reduce((n, x) => n + x.saved, 0) <= Math.max(0, funds), '超出当前资产，请先核对账户');
  } else if (action === 'drop') {
    check(['goals', 'bills', 'wishes'].includes(b.list) && s[b.list]?.some((x) => x.id === id));
    s[b.list] = s[b.list].filter((x) => x.id !== id);
  } else if (action === 'prefs') {
    s.reserve = amount(b.reserve, 0);
    s.scope = Object.fromEntries(
      ['summary', 'pay', 'balance', 'details', 'memory', 'history'].map((k) => [k, b.scope?.[k] === true]),
    );
    if (b.scope?.batchAI === true) {
      s.scope.batchAI = true;
      s.scope.autoBatch = b.scope.autoBatch === true;
    }
  } else check(false);
  check(s.rows.length <= 30000, '超出试用上限');
}
function createFinance(dir) {
  const file = path.join(dir, 'finance.json');
  const backups = path.join(dir, 'ledger-history');
  const list = () =>
    fs.existsSync(backups)
      ? fs
          .readdirSync(backups)
          .filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))
          .sort()
          .reverse()
      : [];
  function snapshot(state, force = false) {
    if (!state.revision) return;
    const key = M.localTime(Date.now()).slice(0, 10) + '.json';
    fs.mkdirSync(backups, { recursive: true });
    const target = path.join(backups, key);
    if (!force && fs.existsSync(target)) return;
    const tmp = target + '.' + randomUUID() + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify({ ...state.current, scope: {} }), { mode: 0o600, flag: 'wx' });
      fs.renameSync(tmp, target);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    for (const old of list().slice(7)) fs.unlinkSync(path.join(backups, old));
  }
  const read = () =>
    fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { revision: 0, current: empty() };
  function run(b, bank, receipts = []) {
    const data = read();
    if (b !== undefined) {
      check(b && data.revision === b.revision, '账本已更新，请刷新后核对');
      if (b.action === 'backup') {
        check(data.revision > 0, '先记录一笔再备份');
        snapshot(data, true);
      } else if (b.action === 'restore') {
        check(list().includes(b.file), '备份已失效');
        const snap = JSON.parse(fs.readFileSync(path.join(backups, b.file), 'utf8'));
        data.previous = data.current;
        data.current = { ...snap, scope: data.current.scope };
      } else if (b.action === 'undo') {
        check(data.previous, '没有可撤销的操作');
        data.current = data.previous;
        delete data.previous;
      } else {
        const s = structuredClone(data.current);
        mutate(s, b, bank);
        snapshot(data);
        if (b.action === 'prefs') delete data.previous;
        else data.previous = data.current;
        data.current = s;
      }
      data.revision++;
      data.log = [
        {
          at: Date.now(),
          action: b.action,
          count:
            b.action === 'add'
              ? data.current.rows.length - data.previous.rows.length
              : b.changes?.length || 1,
          origin: b.via === 'chat' ? 'chat' : 'ledger',
        },
        ...(data.log || []),
      ].slice(0, 80);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = file + '.' + randomUUID() + '.tmp';
      try {
        fs.writeFileSync(tmp, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
        fs.renameSync(tmp, file);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    }
    const { rows, meta, dismissed, ...prefs } = data.current;
    return {
      ...prefs,
      backups: list(),
      log: data.log || [],
      ...view(data.current, bank, receipts),
      revision: data.revision,
      canUndo: !!data.previous,
    };
  }
  return { run, read: () => read().current };
}
module.exports = { createFinance };
