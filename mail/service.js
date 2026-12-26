'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { credentials, digest, MailError, readInbox, inspectInbox } = require('./imap');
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
  RESTORE: '无法恢复本机登录。请用原 Windows 账户打开，或清除登录后重新连接。'
};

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

function createMailService({ dir, write, sync = readInbox, interval = 300000, env = process.env }) {
  const envManaged = Boolean(env.CMB_MAIL_ACCOUNT?.trim() && env.CMB_MAIL_AUTH_CODE?.trim());
  const webLoginDisabled = envManaged || ['1', 'true'].includes(env.CMB_MAIL_DISABLE_WEB_LOGIN);
  const file = path.join(dir, 'connection.bin');
  const canRemember = process.platform === 'win32';
  const bookPath = email => path.join(dir, digest(email) + '.json');
  let account = null;
  let book = null;
  let busy = false;
  let problem = '';
  let timer;
  let next = null;
  let revision = Date.now();

  function load(email) {
    const filename = bookPath(email);
    if (!fs.existsSync(filename)) return { entries: [], checked: [], lastSuccess: null };
    const ledger = JSON.parse(fs.readFileSync(filename, 'utf8'));
    if (!Array.isArray(ledger.entries) || !Array.isArray(ledger.checked)) throw new MailError('STORAGE');
    return ledger;
  }

  async function savedAccount() {
    if (!fs.existsSync(file)) return null;
    try {
      const decoded = await dpapi(fs.readFileSync(file), true);
      const saved = JSON.parse(decoded.toString('utf8'));
      return credentials(saved.email, saved.code);
    } catch {
      throw new MailError('RESTORE');
    }
  }

  // A one-day check does not start a sync, schedule retries, or alter local files.
  async function inspect(date) {
    dayStart(date);
    const current = account || await savedAccount();
    if (!current) return { unavailable: '当前没有已保存的邮箱连接，只能核对本地账本。' };
    return inspectInbox(current, date, load(current.email));
  }

  function status(rev) {
    const [user, domain] = account ? account.email.split('@') : [];
    return {
      envManaged, webLoginDisabled,
      connected: !!account, account: user ? user.slice(0, 2) + '***@' + domain : '',
      canRemember, canEditEntries: true, remembered: fs.existsSync(file), busy, next, error: errors[problem] || '',
      lastCheck: book?.lastCheck || null, added: book?.added || 0, remaining: book?.remaining || 0,
      coverageStart: book?.coverageStart || null,
      largeLimit: book?.largeLimit ?? Money.defaultLarge,
      revision, entries: String(revision) === rev ? undefined :
        Money.applyRules(book?.entries || [], book?.merchantRules).map(({ key, ...entry }) => ({ id: key, ...entry }))
    };
  }

  function save(changed) {
    try {
      write(bookPath(account.email), JSON.stringify(changed));
      book = changed;
      revision++;
    } catch {
      return { ...status(), error: errors.STORAGE };
    }
    return { ...status(), saved: true };
  }

  async function run(action, body = {}) {
    if (webLoginDisabled && ['connect', 'disconnect'].includes(action)) {
      return { ...status(), error: '当前为服务端环境变量托管模式，请在服务器安全配置文件中维护邮箱连接。' };
    }
    if (busy) return { ...status(), error: '正在同步，请稍后再试。' };
    if (action === 'limit') {
      const value = body.largeLimit;
      if (!account || !book || body.revision !== revision || !Number.isSafeInteger(value) || value < 0 || value > 100000000) {
        return { ...status(), error: '账本已更新或提醒金额无效，请核对后重试。' };
      }
      return save({ ...book, largeLimit: value });
    }
    if (action === 'category' || action === 'edit') {
      const row = book?.entries.find(item => item.key === body.id);
      if (!account || !row || !body.id || body.revision !== revision) {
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
    busy = true;
    clearTimeout(timer);
    next = null;
    problem = '';
    try {
      if (action === 'disconnect') {
        fs.rmSync(file, { force: true });
        account = book = null;
        revision++;
      } else {
        if (action === 'restore') {
          account = envManaged ? credentials(env.CMB_MAIL_ACCOUNT, env.CMB_MAIL_AUTH_CODE) : await savedAccount();
          if (!account) return;
        }
        const connecting = action === 'connect';
        const candidate = connecting ? credentials(body.email, body.code) : account;
        if (!candidate || (connecting && account)) throw new MailError('INPUT');
        const ledger = connecting || !book ? load(candidate.email) : book;
        if (!connecting && !book) {
          book = ledger;
          revision++;
        }
        // The IMAP reader returns bank data only. Keep preferences per mailbox.
        const result = { ...ledger, ...await sync(candidate, ledger) };
        fs.mkdirSync(dir, { recursive: true });
        if (connecting) {
          if (canRemember && body.remember === true) {
            const encrypted = await dpapi(Buffer.from(JSON.stringify(candidate)));
            write(file, encrypted);
          } else {
            fs.rmSync(file, { force: true });
          }
          account = candidate;
        }
        write(bookPath(candidate.email), JSON.stringify(result));
        book = result;
        revision++;
      }
    } catch (error) {
      problem = error instanceof MailError ? error.message : 'STORAGE';
    } finally {
      busy = false;
      if (account && problem !== 'AUTH') {
        const delay = !problem && book?.remaining ? 4000 : interval;
        next = Date.now() + delay;
        timer = setTimeout(() => run('sync'), delay);
        timer.unref();
      }
    }
    return status();
  }

  function pet() {
    if (!account || !book?.lastCheck || problem) return { text: Money.petText(null) };
    const today = Money.localTime(Date.now()).slice(0, 10);
    const rows = Money.applyRules(Money.range(book.entries, today), book.merchantRules);
    return { text: Money.petText(Money.petSummary(rows, today)) };
  }
  return { status, run, inspect, pet };
}

module.exports = { createMailService };
