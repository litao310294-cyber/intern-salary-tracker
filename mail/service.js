'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { credentials, digest, MailError, readInbox, inspectInbox, checkInbox } = require('./imap');
const { dayStart } = require('./signals');
const Money = require('../public/money');

// The editor can only change user annotations. Never accept a replacement
// transaction (amount, date, direction, balance and mail identity are immutable).
function editEntry(row, body, fullEdit) {
  const allowed = ['id', 'category', 'revision'];
  if (fullEdit) allowed.push('title', 'note', 'merchantAction');
  if (Object.keys(body).some(key => !allowed.includes(key))) return null;
  if (row.kind === 'pending' && (!fullEdit || body.category !== 'auto')) return null;
  if (body.category !== 'auto' && !Money.allowed(row, body.category)) return null;
  const updated = { ...row };
  if (body.category === 'auto') delete updated.override;
  else updated.override = body.category;
  if (fullEdit) {
    for (const [key, max] of [['title', 48], ['note', 240]]) {
      const value = body[key];
      if (typeof value !== 'string' || value.length > max || /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/.test(value) ||
          (key === 'title' && /[\r\n]/.test(value))) return null;
      if (value.trim()) updated[key] = value.trim();
      else delete updated[key];
    }
  }
  return updated;
}

const errors = {
  INPUT: '请填写 QQ 号或 QQ 邮箱地址，以及邮箱生成的 IMAP 授权码。',
  NETWORK: '无法建立或保持 QQ 邮箱加密连接，请检查网络后重试。',
  TIMEOUT: 'QQ 邮箱响应超时，请稍后重试。',
  AUTH: '邮箱登录未通过。请确认已开启 IMAP，并使用 QQ 邮箱授权码。自动重试已暂停。',
  INBOX: '已登录，但无法以只读方式打开收件箱。请检查 QQ 邮箱的 IMAP 设置。',
  PROTOCOL: '邮箱响应异常，本次未更新账本。请稍后重试。',
  VAULT: '无法使用 Windows 凭据保护。可以取消勾选“记住登录”后重试。',
  STORAGE: '无法读取或保存本地账本，请检查 data/mail 目录和磁盘空间。',
  RESTORE: '无法恢复本机登录。请用原 Windows 账户打开，或清除登录后重新连接。',
  CLOSED: '此工作区已关闭，请重新登录。'
};

const hostedErrors = {
  ...errors,
  BUSY: '邮箱同步排队繁忙，请稍后重试。',
  STORAGE: '无法读取或保存个人账本，请稍后重试。',
  VAULT: '授权码加密失败，未保存连接，请重试。',
  RESTORE: '无法恢复当前工作区的邮箱连接。请清除登录后重新绑定。'
};

// v1 envelope: version, 96-bit random nonce, 128-bit authentication tag, ciphertext.
const context = Buffer.from('salary-mail/connection/v1');
function protect(bytes, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(context);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ciphertext]);
}

function unprotect(bytes, key) {
  if (bytes.length <= 29 || bytes[0] !== 1) throw new MailError('RESTORE');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(1, 13));
  decipher.setAAD(context);
  decipher.setAuthTag(bytes.subarray(13, 29));
  return Buffer.concat([decipher.update(bytes.subarray(29)), decipher.final()]);
}

function demoBook() {
  const now = Date.now();
  const date = Money.localTime(now).slice(0, 10);
  const start = Date.parse(date + 'T00:00:00+08:00');
  const examples = [
    ['0001', 'transferIn', '', '转入', 500000, 500000],
    ['0001', 'debit', '支付宝', '地铁乘车码', 300, 499700],
    ['0001', 'debit', '微信支付', '早餐店', 800, 498900],
    ['0002', 'debit', '支付宝', '书店', 3600, 64400],
    ['0001', 'debit', '微信支付', '扫码付款', 1800, 497100]
  ];
  const entries = examples.map(([tail, kind, channel, label, amount, balance], i) => {
    const received = start + Math.floor((now - start) * (i + 1) / examples.length);
    return { key: 'demo-' + i, received, date, time: Money.localTime(received).slice(11, 16),
      tail, kind, channel, label, amount, balance, merchant: i > 0 && i < 4 ? label : '' };
  }).reverse();
  return { entries, lastCheck: now, coverageStart: start };
}

// The secret passes through stdin only. Never interpolate it into command lines or logs.
function dpapi(bytes, decrypt = false) {
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; " +
    '$b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); ' +
    '[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::' +
    (decrypt ? 'Unprotect' : 'Protect') + '($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))';
  return new Promise((resolve, reject) => {
    const child = execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 12000 }, (error, result) => {
        if (error || !result.trim()) reject(new MailError('VAULT'));
        else resolve(Buffer.from(result.trim(), 'base64'));
      });
    child.stdin.on('error', () => reject(new MailError('VAULT')));
    child.stdin.end(bytes.toString('base64'));
  });
}

function createMailService({ dir, write, sync = readInbox, probe = checkInbox, interval = 300000,
  env = process.env, hosted = false, key, guest = false }) {
  if (guest && !hosted) throw new Error('Guest mode requires an isolated workspace');
  if (hosted && !guest && (!Buffer.isBuffer(key) || key.length !== 32)) throw new Error('Invalid workspace mail key');
  // Hosted workspaces must never inherit single-user deployment credentials.
  if (hosted) env = {};
  const vaultKey = hosted && !guest ? Buffer.from(key) : null;
  const messages = hosted ? hostedErrors : errors;
  const controller = new AbortController();
  const { signal } = controller;
  const schedule = hosted ? require('../multi/mail-scheduler') : task => task();
  const envManaged = Boolean(env.CMB_MAIL_ACCOUNT?.trim() && env.CMB_MAIL_AUTH_CODE?.trim());
  const webLoginDisabled = guest || envManaged || ['1', 'true'].includes(env.CMB_MAIL_DISABLE_WEB_LOGIN);
  const file = path.join(dir, 'connection.bin');
  const activeFile = path.join(dir, 'active-book');
  const canRemember = !guest && (hosted || process.platform === 'win32');
  const bookPath = email => path.join(dir, digest(email) + '.json');
  let account = null;
  let book = guest ? demoBook() : null;
  let currentFile = null;
  let busy = false;
  let problem = '';
  let timer;
  let next = null;
  let revision = Date.now();
  let attempts = [];

  function close() {
    clearTimeout(timer);
    controller.abort();
    vaultKey?.fill(0);
    next = account = book = currentFile = null;
    revision++;
  }

  function loadBook(filename) {
    if (!fs.existsSync(filename)) return { entries: [], checked: [], lastSuccess: null };
    const ledger = JSON.parse(fs.readFileSync(filename, 'utf8'));
    if (!Array.isArray(ledger.entries) || !Array.isArray(ledger.checked)) throw new MailError('STORAGE');
    return ledger;
  }

  // The local book remains available without an IMAP session. Only its opaque
  // basename is persisted here. Never derive a filesystem path from a request.
  const validBook = name => /^[0-9a-f]{64}\.json$/.test(name);
  if (hosted && !guest && fs.existsSync(activeFile)) {
    try {
      const name = fs.readFileSync(activeFile, 'utf8');
      if (!validBook(name)) throw new MailError('STORAGE');
      const filename = path.join(dir, name);
      if (!fs.existsSync(filename)) throw new MailError('STORAGE');
      book = loadBook(filename);
      currentFile = filename;
    } catch {
      problem = 'STORAGE';
    }
  }

  function rows(ledger) {
    return Money.applyRules(ledger?.entries || [], ledger?.merchantRules).map(({ key, ...entry }) => ({ id: key, ...entry }));
  }

  function exportLedger() {
    if (signal.aborted) throw new MailError('CLOSED');
    const view = ledger => ({
      entries: rows(ledger), largeLimit: ledger?.largeLimit ?? Money.defaultLarge,
      lastCheck: ledger?.lastCheck || null, merchantRules: ledger?.merchantRules || []
    });
    const otherBooks = [];
    if (hosted && !guest && fs.existsSync(dir)) {
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!item.isFile() || !validBook(item.name)) continue;
        const filename = path.join(dir, item.name);
        if (filename !== currentFile) otherBooks.push(view(loadBook(filename)));
      }
    }
    return { ...view(book), otherBooks };
  }

  async function savedAccount() {
    if (!fs.existsSync(file)) return null;
    try {
      const bytes = fs.readFileSync(file);
      const decoded = hosted ? unprotect(bytes, vaultKey) : await dpapi(bytes, true);
      try {
        const saved = JSON.parse(decoded.toString('utf8'));
        return credentials(saved.email, saved.code);
      } finally {
        decoded.fill(0);
      }
    } catch {
      throw new MailError('RESTORE');
    }
  }

  // A one-day check does not start a sync, schedule retries, or alter local files.
  async function inspect(date) {
    if (hosted) return { unavailable: '工作区不提供邮件原文核对。' };
    dayStart(date);
    const current = account || await savedAccount();
    if (!current) return { unavailable: '当前没有已保存的邮箱连接，只能核对本地账本。' };
    return inspectInbox(current, date, loadBook(bookPath(current.email)));
  }

  function status(rev) {
    const [user, domain] = account ? account.email.split('@') : [];
    return {
      hosted, guest, envManaged, webLoginDisabled, cached: !!book && !account && !guest,
      connected: !signal.aborted && (guest || !!account), account: user ? user.slice(0, 2) + '***@' + domain : '',
      canRemember, canEditEntries: true, remembered: !guest && !signal.aborted && fs.existsSync(file),
      busy, next, error: messages[problem] || '',
      lastCheck: book?.lastCheck || null, added: book?.added || 0, remaining: book?.remaining || 0,
      lastInboundAt: book?.lastInboundAt || null, inboundCount: book?.inboundCount || 0,
      forwardConfirm: book?.forwardConfirm && book.forwardConfirm.expiresAt > Date.now() ? book.forwardConfirm : null,
      coverageStart: book?.coverageStart || null,
      largeLimit: book?.largeLimit ?? Money.defaultLarge,
      revision, entries: String(revision) === rev ? undefined : rows(book)
    };
  }

  function save(changed) {
    try {
      if (!guest) write(currentFile, JSON.stringify(changed));
      book = changed;
      revision++;
    } catch {
      return { ...status(), error: messages.STORAGE };
    }
    return { ...status(), saved: true };
  }

  async function run(action, body = {}) {
    if (signal.aborted) return { error: messages.CLOSED };
    if (guest && !['category', 'edit', 'limit'].includes(action)) {
      if (action === 'restore') return status();
      return { ...status(), error: '体验账本使用模拟数据，注册后可连接自己的邮箱。' };
    }
    if (webLoginDisabled && ['connect', 'test', 'disconnect'].includes(action)) {
      return { ...status(), error: '当前为服务端环境变量托管模式，请在服务器安全配置文件中维护邮箱连接。' };
    }
    if (busy) return { ...status(), error: '正在同步，请稍后再试。' };
    if (['test', 'connect'].includes(action)) {
      if (account) return { ...status(), error: '请先断开当前邮箱，再连接其他邮箱。' };
      if (hosted) {
        attempts = attempts.filter(time => Date.now() - time < 60000);
        if (attempts.length >= 6) return { ...status(), error: '连接过于频繁，请稍后再试。' };
        attempts.push(Date.now());
      }
    }
    if (action === 'test') {
      if (action === 'restore' && !envManaged && !fs.existsSync(file)) return status();
    busy = true;
      try {
        await schedule(() => probe(credentials(body.email, body.code), signal), signal);
        return signal.aborted ? { error: messages.CLOSED } : { tested: true };
      } catch (error) {
        return { error: signal.aborted ? messages.CLOSED : error instanceof MailError && messages[error.message] || messages.NETWORK };
      } finally {
        busy = false;
      }
    }
    if (action === 'dismiss-confirm') {
      if (!book?.forwardConfirm) return { ...status(), dismissed: true };
      const nextBook = { ...book };
      delete nextBook.forwardConfirm;
      return save(nextBook);
    }
    if (action === 'limit') {
      const value = body.largeLimit;
      if (!book || body.revision !== revision || !Number.isSafeInteger(value) || value < 0 || value > 100000000) {
        return { ...status(), error: '账本已更新或提醒金额无效，请核对后重试。' };
      }
      return save({ ...book, largeLimit: value });
    }
    if (action === 'category' || action === 'edit') {
      const row = book?.entries.find(item => item.key === body.id);
      if (!row || !body.id || body.revision !== revision) {
        return { ...status(), error: '账本已更新，请核对这笔交易后重试。' };
      }
      const updated = editEntry(row, body, action === 'edit');
      if (!updated) return { ...status(), error: '请检查分类、名称和备注，银行原始字段不可修改。' };
      const changed = { ...book, entries: book.entries.map(item => item === row ? updated : item) };
      if (body.merchantAction !== undefined) {
        const key = Money.merchantKey(row);
        const actionName = body.merchantAction;
        if (!['save', 'forget', 'save_amount', 'forget_amount'].includes(actionName)) {
          return { ...status(), error: '无效的商户规则操作。' };
        }
        if (!key) {
          return { ...status(), error: '这笔通知没有明确的商户，无法记住分类。' };
        }
        const exact = actionName.endsWith('_amount');
        if (exact && (!Number.isSafeInteger(row.amount) || row.amount <= 0)) {
          return { ...status(), error: '交易金额必须为正整数（分）。' };
        }
        const rules = (book.merchantRules || []).filter(rule =>
          rule.key !== key || (exact ? rule.amount !== row.amount : rule.amount != null));
        if (actionName === 'save' || actionName === 'save_amount') {
          if (!Money.isPurchaseCode(body.category) || body.category === 'unknown') {
            return { ...status(), error: '请选择一个明确的消费分类。' };
          }
          rules.push({ key, ...(exact ? { amount: row.amount } : {}), category: body.category });
        }
        changed.merchantRules = rules;
      }
      return save(changed);
    }
    if (action === 'restore' && !envManaged && !fs.existsSync(file)) return status();
    busy = true;
    clearTimeout(timer);
    next = null;
    problem = '';
    try {
      if (action === 'disconnect') {
        fs.rmSync(file, { force: true });
        account = null;
        if (!hosted) book = currentFile = null;
        revision++;
      } else {
        if (action === 'restore') {
          const saved = envManaged ? credentials(env.CMB_MAIL_ACCOUNT, env.CMB_MAIL_AUTH_CODE) : await savedAccount();
          if (signal.aborted) return { error: messages.CLOSED };
          account = saved;
          if (!account) return;
        }
        const connecting = action === 'connect';
        const candidate = connecting ? credentials(body.email, body.code) : account;
        if (!candidate || (connecting && account)) throw new MailError('INPUT');
        const filename = bookPath(candidate.email);
        const ledger = currentFile === filename && book ? book : loadBook(filename);
        if (!connecting && book !== ledger) {
          book = ledger;
          currentFile = filename;
          revision++;
        }
        // The IMAP reader returns bank data only. Keep preferences per mailbox.
        const result = { ...ledger, ...await schedule(
          () => sync(candidate, ledger, undefined, undefined, signal), signal,
          action === 'restore' || action === 'scheduled') };
        if (signal.aborted) return { error: messages.CLOSED };
        fs.mkdirSync(dir, { recursive: true });
        write(filename, JSON.stringify(result));
        if (hosted && (connecting || !fs.existsSync(activeFile))) write(activeFile, path.basename(filename));
        if (connecting) {
          if (canRemember && body.remember === true) {
            const raw = Buffer.from(JSON.stringify(candidate));
            let encrypted;
            try {
              encrypted = hosted ? protect(raw, vaultKey) : await dpapi(raw);
            } finally {
              raw.fill(0);
            }
            if (signal.aborted) return { error: messages.CLOSED };
            write(file, encrypted);
          } else {
            fs.rmSync(file, { force: true });
          }
          account = candidate;
        }
        book = result;
        currentFile = filename;
        revision++;
      }
    } catch (error) {
      problem = signal.aborted ? 'CLOSED' : error instanceof MailError ? error.message : 'STORAGE';
    } finally {
      busy = false;
      if (!signal.aborted && account && problem !== 'AUTH') {
        const delay = !problem && book?.remaining ? 4000 : interval;
        next = Date.now() + delay;
        timer = setTimeout(() => run('scheduled'), delay);
        timer.unref();
      }
    }
    return status();
  }

  function ingestNotice({ key, parsed, bookName = 'inbound' }) {
    if (signal.aborted || guest) return { status: 'closed' };
    if (busy) return { status: 'busy' };
    if (!key || !/^[0-9a-f]{64}$/.test(key) || !parsed || typeof parsed !== 'object') {
      return { status: 'invalid' };
    }
    const target = currentFile || path.join(dir, digest('inbound:' + bookName) + '.json');
    const ledger = book || loadBook(target);
    if (ledger.entries.some(item => item.key === key)) {
      return { status: 'duplicate', key };
    }
    // Cross-source dedupe: if a direct IMAP entry and a forwarded copy describe
    // the exact same bank transaction (even if balance or Message-ID differs),
    // never double-count it.
    if (parsed.kind && parsed.kind !== 'pending' && parsed.tail && parsed.date && parsed.time && parsed.amount > 0) {
      const sameTx = ledger.entries.find(item =>
        item.kind === parsed.kind &&
        item.tail === parsed.tail &&
        item.date === parsed.date &&
        item.time === parsed.time &&
        item.amount === parsed.amount
      );
      if (sameTx) return { status: 'duplicate', key: sameTx.key };
    }
    const now = Date.now();
    const entry = {
      key,
      ...parsed,
      ...(parsed.kind === 'pending' ? { quickChecked: true } : {})
    };
    const entries = [entry, ...ledger.entries].sort((a, b) => (b.received || 0) - (a.received || 0));
    const changed = {
      ...ledger,
      entries,
      coverageStart: ledger.coverageStart || Math.min(now, parsed.received || now),
      lastCheck: now,
      lastInboundAt: now,
      inboundCount: (ledger.inboundCount || 0) + 1,
      added: 1
    };
    fs.mkdirSync(dir, { recursive: true });
    write(target, JSON.stringify(changed));
    if (hosted && !fs.existsSync(activeFile)) write(activeFile, path.basename(target));
    book = changed;
    currentFile = target;
    problem = '';
    revision++;
    return { status: 'added', key };
  }

  function saveForwardConfirm({ confirm, bookName = 'inbound' }) {
    if (signal.aborted || guest) return { status: 'closed' };
    if (busy) return { status: 'busy' };
    if (!confirm || typeof confirm !== 'object') return { status: 'invalid' };
    const target = currentFile || path.join(dir, digest('inbound:' + bookName) + '.json');
    const ledger = book || loadBook(target);
    const changed = { ...ledger, forwardConfirm: confirm };
    fs.mkdirSync(dir, { recursive: true });
    write(target, JSON.stringify(changed));
    if (hosted && !fs.existsSync(activeFile)) write(activeFile, path.basename(target));
    book = changed;
    currentFile = target;
    problem = '';
    revision++;
    return { status: 'confirm_saved' };
  }

  function pet() {
    if (!book?.lastCheck || problem) return { text: Money.petText(null) };
    const today = Money.localTime(Date.now()).slice(0, 10);
    const rows = Money.applyRules(Money.range(book.entries, today), book.merchantRules);
    return { text: Money.petText(Money.petSummary(rows, today)) };
  }
  return { status, run, inspect, ingestNotice, saveForwardConfirm, pet, close, exportLedger };
}

module.exports = { createMailService };
