const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { createMailService } = require('./mail/service');
const Money = require('./public/money');

const APP_ROOT = __dirname;
const PUBLIC_DIR = path.join(APP_ROOT, 'public');

// Each hosted workspace has a private closure, not a mutable process-wide current user.
function createWorkspace({ dir, hosted = false, guest = false, key } = {}) {
const DATA_DIR = dir || path.join(APP_ROOT, 'data');
let disposed = false;
function projectedSettings(app) {
  if (!hosted) return app.settings;
  const {createPayroll,calendarView}=require('./multi/payroll');
  const book=createPayroll(DATA_DIR).read();
  const month=Money.localTime(Date.now()).slice(0,7);
  const current=calendarView(book,month,app);
  const profile=current.plan;
  const adjustments={};
  for(const j of [...book.jobs,...(book.adjustments||[])]) adjustments[j.date]=(adjustments[j.date]||0)+j.total;
  for(const m of new Set(book.leaves.map(l=>l.start.slice(0,7)))){
    const view=calendarView(book,m,app);
    for(const l of view.leaves){
      const dates=view.days.filter(d=>d.work&&d.date>=l.start&&d.date<=l.end);
      dates.forEach((d,i)=>{adjustments[d.date]=(adjustments[d.date]||0)-Math.floor(l.cost/dates.length)-(i<l.cost%dates.length?1:0)});
    }
  }
  const payMode=profile.mode==='piece'?'per_session':profile.mode;
  return {...app.settings, payMode,monthlyWage:payMode==='monthly'?profile.salary/100:app.settings.monthlyWage,
    fullDayWage:profile.full/100,halfDayWage:profile.half/100, bookAdjustments:adjustments,bookSince:current.since};
}
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DATA_FILE = path.join(DATA_DIR, 'records.json');
const RUNTIME_FILE = path.join(DATA_DIR, '.runtime.json');
const EXE_FILE = path.join(APP_ROOT, '薪动打卡.exe');

const PREFERRED_PORT = parseInt(process.env.PORT || '17525', 10);
const crypto = require('node:crypto');
const BIND_HOST = process.env.BIND_HOST?.trim() || '127.0.0.1';
const CLOUD_AUTH = !hosted && Boolean(process.env.APP_ACCESS_KEY?.trim());
const IS_DAEMON = hosted || CLOUD_AUTH || process.argv.includes('--daemon');
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const hashKey = key => crypto.createHash('sha256').update(key).digest();
const keyHash = CLOUD_AUTH && hashKey(process.env.APP_ACCESS_KEY.trim());
const secret = process.env.AUTH_COOKIE_SECRET || crypto.randomBytes(32).toString('hex');
const lifetime = 30 * 86400;
const failures = new Map();
const windowMs = 15 * 60000;

if (CLOUD_AUTH) setInterval(() => {
  for (const [ip, times] of failures) {
    if (times.at(-1) <= Date.now() - windowMs) failures.delete(ip);
  }
}, windowMs).unref();

function signature(expiry) {
  return crypto.createHmac('sha256', secret).update(keyHash).update(expiry).digest('hex');
}

function authenticated(req) {
  const match = /(?:^|;\s*)salary_session=(\d{13})\.([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '');
  return match && Number(match[1]) > Date.now() &&
    crypto.timingSafeEqual(Buffer.from(match[2]), Buffer.from(signature(match[1])));
}

function session(req, res, clear = false) {
  const expiry = String(Date.now() + lifetime * 1000);
  const value = clear ? '' : expiry + '.' + signature(expiry);
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', 'salary_session=' + value + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
    (clear ? 0 : lifetime) + (secure ? '; Secure' : ''));
  return sendJson(res, 200, { ok: true });
}

async function login(req, res) {
  const forwarded = TRUST_PROXY && req.headers['x-forwarded-for']?.split(',').at(-1).trim();
  const ip = forwarded || req.socket.remoteAddress;
  let body;
  try { body = await readJsonBody(req, 4096); }
  catch { return sendJson(res, 400, { error: '无效的登录请求。' }); }
  const now = Date.now();
  const recent = (failures.get(ip) || []).filter(time => time > now - windowMs);
  if (recent.length >= 10) {
    res.setHeader('Retry-After', Math.ceil((recent[0] + windowMs - now) / 1000));
    return sendJson(res, 429, { error: '尝试次数过多，请在 15 分钟后重试。' });
  }
  const key = body?.key ?? body?.password;
  if (!crypto.timingSafeEqual(hashKey(typeof key === 'string' ? key : ''), keyHash)) {
    failures.set(ip, [...recent, now]);
    return sendJson(res, 401, { error: '访问口令不正确。' });
  }
  failures.delete(ip);
  return session(req, res);
}

const LOGIN_HTML = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>登录 · 薪动账本</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f7fb;color:#203555;font:16px system-ui}
form{width:min(80vw,320px);padding:24px;border-radius:18px;background:white}h1{font-size:24px}
input,button{box-sizing:border-box;width:100%;padding:12px;margin-top:12px;font:inherit;border:1px solid #ccd6e3;border-radius:9px}
button{background:#315dcc;color:white;cursor:pointer}p{color:#a32929;min-height:1.5em}</style>
<form><h1>薪动账本</h1><label>访问口令<input type="password" autocomplete="current-password" required></label>
<button>登录</button><p role="alert"></p></form><script nonce="NONCE">
document.querySelector('form').onsubmit = async event => {
  event.preventDefault();
  const message = document.querySelector('p');
  try {
    const response = await fetch('/api/auth/login', {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({key:document.querySelector('input').value})});
    if ((await response.json()).ok) location.replace('/');
    else message.textContent = response.status === 429 ? '尝试次数过多，请在 15 分钟后重试。' : '访问口令不正确。';
  } catch { message.textContent = '连接失败，请稍后重试。'; }
};</script></html>`;

function loginPage(res) {
  const nonce = crypto.randomBytes(16).toString('base64');
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-" + nonce + "'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  });
  res.end(LOGIN_HTML.replace('NONCE', nonce));
}

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

const DEFAULT_STATE = {
  settings: {
    halfDayWage: 100,
    fullDayWage: 200,
    autoHalfWage: true,
    workStartTime: '09:00',
    workEndTime: '18:00',
    timezoneMode: 'UTC+8',
    defaultBreakfast: 0,
    defaultLunch: 0,
    defaultDinner: 0,
    defaultTransport: 0,
    cycleStartDay: 25,
    payday: 5,
    goalEnabled: true,
    goalTitle: '攒钱小目标',
    goalTarget: 5000,
    goalMode: 'net',
    payMode: 'daily',
    monthlyWage: 0,
    sessionPresets: [
      { id: 'p1', label: '单节课', amount: 40 },
      { id: 'p2', label: '连堂课', amount: 80 }
    ],
    monthlyBudget: 0,
    categoryBudgets: {},
    proactivePetEnabled: true,
    skin: 'deepseek',
    showSpeechBubble: true,
    petWalkEnabled: true,
    mascotSlots: {
      all: '',
      sleep: '',
      work: '',
      rich: ''
    },
    customQuotes: {
      sleep: '',
      work: '',
      rich: ''
    },
    onboardingCompleted: false
  },
  records: {}
};

function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function getLocalDateKey() {
  const bj = new Date(Date.now() + 8 * 3600 * 1000);
  const y = bj.getUTCFullYear();
  const m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const day = String(bj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function pruneBackups() {
  try {
    const files = fs.readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith('records-') && f.endsWith('.json'))
      .sort();
    if (files.length > 45) {
      const toRemove = files.slice(0, files.length - 45);
      for (const f of toRemove) {
        fs.unlinkSync(path.join(BACKUP_DIR, f));
      }
    }
  } catch (_) {}
}

function safeWriteFileSync(targetPath, content) {
  const tmpFile = `${targetPath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpFile, content, 'utf8');
    fs.renameSync(tmpFile, targetPath);
  } catch (err) {
    // 替换失败时保留原文件，不能直接截断后重写。
    try { fs.unlinkSync(tmpFile); } catch (_) {}
    throw err;
  }
}

class StorageError extends Error {}

function saveState(state) {
  const content = JSON.stringify(state, null, 2);
  try {
    safeWriteFileSync(DATA_FILE, content);
  } catch (cause) {
    throw new StorageError('保存失败，请检查数据目录的写入权限和磁盘空间。', { cause });
  }

  try {
    const dailyBackup = path.join(BACKUP_DIR, `records-${getLocalDateKey()}.json`);
    safeWriteFileSync(dailyBackup, content);
    pruneBackups();
  } catch (_) {}
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStateFile(data) {
  return isObject(data) && isObject(data.records) &&
    (data.settings === undefined || isObject(data.settings)) &&
    Object.entries(data.records).every(([key, rec]) => /^\d{4}-\d{2}-\d{2}$/.test(key) && isObject(rec));
}

// 只在首次启动时建账。运行中丢失文件或已有备份时，不能把空账本当成原数据。
if (guest) {
  DEFAULT_STATE.settings.onboardingCompleted = true;
  DEFAULT_STATE.settings.goalTitle = '体验目标 · 周末旅行';
}
ensureDirectories();
if (!fs.existsSync(DATA_FILE) && !fs.readdirSync(BACKUP_DIR).some(name => name.endsWith('.json'))) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_STATE, null, 2), { flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST') console.error('无法初始化考勤文件', err.code);
  }
}

function loadState() {
  try {
    // 兼容旧版 Windows 悬浮条及 PowerShell 写入的 UTF-8 BOM。
    const raw = fs.readFileSync(DATA_FILE, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    if (!isStateFile(parsed)) throw new Error('Invalid records structure');
    const records = parsed.records;
    const hasExistingRecords = Object.keys(records).length > 0;
    const rawSettings = parsed.settings || {};

    return {
      settings: {
        ...DEFAULT_STATE.settings,
        ...rawSettings,
        onboardingCompleted:
          typeof rawSettings.onboardingCompleted === 'boolean'
            ? rawSettings.onboardingCompleted
            : hasExistingRecords
      },
      records
    };
  } catch (cause) {
    throw new StorageError('无法读取 records.json，请检查文件是否存在、可读且格式正确。', { cause });
  }
}

function sanitizeNumber(val, fallback = 0) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(num * 100) / 100;
}

function sanitizeTimeHHMM(val, fallback) {
  const s = String(val || '').trim();
  if (/^([01]\d|2[0-3]):([0-5]\d)$/.test(s)) return s;
  return fallback;
}

function sanitizeSessions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(0, 100)) {
    if (!isObject(item)) continue;
    const amount = Math.max(0, Math.min(1000000, sanitizeNumber(item.amount, 0)));
    const label = String(item.label || '按次').trim().slice(0, 20) || '按次';
    if (amount <= 0) continue;
    const id = String(item.id || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || crypto.randomUUID();
    const time = String(item.time || '').slice(0, 20);
    out.push({ id, label, amount, time });
  }
  return out;
}

function normalizeRecord(body, prev = {}) {
  const sessions = body.sessions !== undefined ? sanitizeSessions(body.sessions) : sanitizeSessions(prev.sessions);
  return {
    am: Boolean(body.am),
    pm: Boolean(body.pm),
    amTime: body.am ? String(body.amTime || prev.amTime || '').slice(0, 40) : '',
    pmTime: body.pm ? String(body.pmTime || prev.pmTime || '').slice(0, 40) : '',
    sessions,
    breakfast: Math.max(0, sanitizeNumber(body.breakfast, 0)),
    lunch: Math.max(0, sanitizeNumber(body.lunch, 0)),
    dinner: Math.max(0, sanitizeNumber(body.dinner, 0)),
    transport: Math.max(0, sanitizeNumber(body.transport, 0)),
    breakfastManual: Boolean(body.breakfastManual),
    lunchManual: Boolean(body.lunchManual),
    dinnerManual: Boolean(body.dinnerManual),
    transportManual: Boolean(body.transportManual),
    extraAmount: sanitizeNumber(body.extraAmount, 0),
    note: String(body.note || '').slice(0, 200),
    updatedAt: typeof body.updatedAt === 'string' && body.updatedAt.length <= 40 && Number.isFinite(Date.parse(body.updatedAt))
      ? body.updatedAt : new Date().toISOString()
  };
}

function isRecordEmpty(rec) {
  if (!rec) return true;
  return (
    !rec.am &&
    !rec.pm &&
    !(Array.isArray(rec.sessions) && rec.sessions.length > 0) &&
    !rec.breakfast &&
    !rec.lunch &&
    !rec.dinner &&
    !rec.transport &&
    !rec.extraAmount &&
    (!rec.note || rec.note.trim() === '')
  );
}

function applyDayMutation(appState, body) {
  if (!body || typeof body !== 'object') return false;
  const dateKey = String(body.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;

  if (body.clear === true) {
    delete appState.records[dateKey];
    saveState(appState);
    return true;
  }

  const prev = appState.records[dateKey] || {};
  let merged = { ...prev, ...body };
  if (isObject(body.addSession)) {
    const cur = sanitizeSessions(prev.sessions);
    const added = sanitizeSessions([{ id: crypto.randomUUID(), ...body.addSession }]);
    if (!added.length) return false;
    merged.sessions = [...cur, ...added].slice(0, 100);
  } else if (typeof body.removeSessionId === 'string' && body.removeSessionId) {
    merged.sessions = sanitizeSessions(prev.sessions).filter(s => s.id !== body.removeSessionId);
  } else if (body.clearSessions === true) {
    merged.sessions = [];
  }
  const nextRec = normalizeRecord(merged, prev);
  if (isRecordEmpty(nextRec)) {
    delete appState.records[dateKey];
  } else {
    appState.records[dateKey] = nextRec;
  }
  saveState(appState);
  return true;
}

function sanitizeTimezoneMode(val, fallback = 'UTC+8') {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'LOCAL') return 'LOCAL';
  if (/^UTC[+-]\d{1,2}(\.\d)?$/.test(s)) return s;
  return fallback;
}

function sanitizeSkin(val, fallback = 'deepseek') {
  const s = String(val || '').trim().toLowerCase();
  const legacyMap = { whale: 'deepseek', cat: 'gemini', capy: 'claude', pixel: 'chatgpt', gpt: 'chatgpt' };
  const mapped = legacyMap[s] || s;
  if (['deepseek', 'chatgpt', 'claude', 'gemini', 'kimi', 'qwen', 'glm', 'custom'].includes(mapped)) return mapped;
  return fallback;
}

function sanitizePayMode(val, fallback = 'daily') {
  const s = String(val || '').trim().toLowerCase();
  return ['daily', 'per_session', 'monthly'].includes(s) ? s : fallback;
}

function sanitizeSessionPresets(raw, fallback = DEFAULT_STATE.settings.sessionPresets) {
  if (!Array.isArray(raw)) return Array.isArray(fallback) ? fallback.map(p => ({ ...p })) : [];
  const out = [];
  for (const item of raw.slice(0, 4)) {
    if (!isObject(item)) continue;
    const amount = Math.max(0.01, Math.min(1000000, sanitizeNumber(item.amount, 0)));
    const label = String(item.label || '').trim().slice(0, 12);
    if (!label || !Number.isFinite(amount) || amount <= 0) continue;
    const id = String(item.id || ('p' + (out.length + 1))).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || ('p' + (out.length + 1));
    out.push({ id, label, amount });
  }
  return out.length ? out : [{ id: 'p1', label: '记一次', amount: 40 }];
}

function sanitizeGoalMode(val, fallback = 'net') {
  const s = String(val || '').trim().toLowerCase();
  return ['net', 'balance', 'earned'].includes(s) ? s : fallback;
}

function sanitizeCategoryBudgets(raw, fallback = {}) {
  if (!isObject(raw)) return isObject(fallback) ? { ...fallback } : {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!Money.purchases.includes(k) || k === 'unknown') continue;
    const num = Math.min(1000000, Math.max(0, sanitizeNumber(v, 0)));
    if (num > 0) out[k] = num;
  }
  return out;
}

function mergeSettings(appState, body) {
  const prev = appState.settings;
  const fullDayWage = Math.max(0, sanitizeNumber(body.fullDayWage ?? prev.fullDayWage, prev.fullDayWage));
  const autoHalfWage = typeof body.autoHalfWage === 'boolean' ? body.autoHalfWage : Boolean(prev.autoHalfWage);
  const halfDayWage = autoHalfWage
    ? Math.round((fullDayWage / 2) * 100) / 100
    : Math.max(0, sanitizeNumber(body.halfDayWage ?? prev.halfDayWage, prev.halfDayWage));

  const prevSlots = (prev.mascotSlots && typeof prev.mascotSlots === 'object') ? prev.mascotSlots : {};
  const inSlots = (body.mascotSlots && typeof body.mascotSlots === 'object') ? body.mascotSlots : {};
  const prevQuotes = (prev.customQuotes && typeof prev.customQuotes === 'object') ? prev.customQuotes : {};
  const inQuotes = (body.customQuotes && typeof body.customQuotes === 'object') ? body.customQuotes : {};

  appState.settings = {
    ...prev,
    fullDayWage,
    halfDayWage,
    autoHalfWage,
    workStartTime: sanitizeTimeHHMM(body.workStartTime, prev.workStartTime || '09:00'),
    workEndTime: sanitizeTimeHHMM(body.workEndTime, prev.workEndTime || '18:00'),
    timezoneMode: sanitizeTimezoneMode(body.timezoneMode, prev.timezoneMode || 'UTC+8'),
    defaultBreakfast: Math.max(0, sanitizeNumber(body.defaultBreakfast ?? prev.defaultBreakfast, prev.defaultBreakfast)),
    defaultLunch: Math.max(0, sanitizeNumber(body.defaultLunch ?? prev.defaultLunch, prev.defaultLunch)),
    defaultDinner: Math.max(0, sanitizeNumber(body.defaultDinner ?? prev.defaultDinner, prev.defaultDinner)),
    defaultTransport: Math.max(0, sanitizeNumber(body.defaultTransport ?? prev.defaultTransport, prev.defaultTransport)),
    cycleStartDay: Math.min(28, Math.max(1, parseInt(body.cycleStartDay ?? prev.cycleStartDay ?? 25, 10))),
    payday: Math.min(28, Math.max(1, parseInt(body.payday ?? prev.payday ?? 5, 10))),
    goalEnabled: typeof body.goalEnabled === 'boolean' ? body.goalEnabled : Boolean(prev.goalEnabled),
    goalTitle: String(body.goalTitle ?? prev.goalTitle ?? '攒钱小目标').trim().slice(0, 40) || '攒钱小目标',
    goalTarget: Math.max(1, sanitizeNumber(body.goalTarget ?? prev.goalTarget, prev.goalTarget || 5000)),
    goalMode: sanitizeGoalMode(body.goalMode, sanitizeGoalMode(prev.goalMode, 'net')),
    payMode: sanitizePayMode(body.payMode, sanitizePayMode(prev.payMode, 'daily')),
    monthlyWage: Math.min(10000000, Math.max(0, sanitizeNumber(body.monthlyWage ?? prev.monthlyWage, prev.monthlyWage || 0))),
    sessionPresets: body.sessionPresets !== undefined
      ? sanitizeSessionPresets(body.sessionPresets, prev.sessionPresets)
      : sanitizeSessionPresets(prev.sessionPresets),
    monthlyBudget: Math.min(10000000, Math.max(0, sanitizeNumber(body.monthlyBudget ?? prev.monthlyBudget, prev.monthlyBudget || 0))),
    categoryBudgets: body.categoryBudgets !== undefined
      ? sanitizeCategoryBudgets(body.categoryBudgets, prev.categoryBudgets || {})
      : sanitizeCategoryBudgets(prev.categoryBudgets || {}),
    proactivePetEnabled: typeof body.proactivePetEnabled === 'boolean'
      ? body.proactivePetEnabled
      : (prev.proactivePetEnabled !== false),
    skin: sanitizeSkin(body.skin, sanitizeSkin(prev.skin, 'deepseek')),
    showSpeechBubble: typeof body.showSpeechBubble === 'boolean' ? body.showSpeechBubble : (prev.showSpeechBubble !== false),
    petWalkEnabled: typeof body.petWalkEnabled === 'boolean' ? body.petWalkEnabled : (prev.petWalkEnabled !== false),
    mascotSlots: {
      all: String(inSlots.all ?? prevSlots.all ?? '').trim().slice(0, 80),
      sleep: String(inSlots.sleep ?? prevSlots.sleep ?? '').trim().slice(0, 80),
      work: String(inSlots.work ?? prevSlots.work ?? '').trim().slice(0, 80),
      rich: String(inSlots.rich ?? prevSlots.rich ?? '').trim().slice(0, 80)
    },
    customQuotes: {
      sleep: String(inQuotes.sleep ?? prevQuotes.sleep ?? '').trim().slice(0, 80),
      work: String(inQuotes.work ?? prevQuotes.work ?? '').trim().slice(0, 80),
      rich: String(inQuotes.rich ?? prevQuotes.rich ?? '').trim().slice(0, 80)
    },
    onboardingCompleted: typeof body.onboardingCompleted === 'boolean' ? body.onboardingCompleted : Boolean(prev.onboardingCompleted)
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req, limit = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > limit) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (disposed) return reject(new Error('Session closed'));
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg'
};

const sseClients = new Set();
let closeGraceTimer = null;

function onWindowConnected(res) {
  sseClients.add(res);
  if (closeGraceTimer) {
    clearTimeout(closeGraceTimer);
    closeGraceTimer = null;
  }
}

function scheduleExitWhenNoWindow(delayMs = 900) {
  if (IS_DAEMON) return;
  if (closeGraceTimer) clearTimeout(closeGraceTimer);
  closeGraceTimer = setTimeout(() => {
    if (sseClients.size === 0) {
      cleanupAndExit();
    }
  }, delayMs);
}

function onWindowDisconnected(res) {
  sseClients.delete(res);
  if (sseClients.size === 0) {
    scheduleExitWhenNoWindow(900);
  }
}

function cleanupAndExit() {
  try {
    if (JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf8')).pid === process.pid) fs.unlinkSync(RUNTIME_FILE);
  } catch (_) {}
  process.exit(0);
}

if (!hosted) {
  process.on('SIGINT', cleanupAndExit);
  process.on('SIGTERM', cleanupAndExit);
}

if (!hosted) setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': ping\n\n');
    } catch (_) {}
  }
}, 15000).unref();

const bank = createMailService({ dir: path.join(DATA_DIR, 'mail'), write: safeWriteFileSync, hosted, guest, key });

async function handleBank(req, res, url) {
  const host = req.headers.host;
  const port = req.socket.localPort;
  const origin = req.headers.origin;
  const validHost = (hosted || CLOUD_AUTH) ? host && !/[\s\x00-\x1f\x7f]/.test(host) :
    ['127.0.0.1:' + port, 'localhost:' + port].includes(host);
  const validOrigin = origin === 'http://' + host || ((hosted || CLOUD_AUTH) && origin === 'https://' + host);
  const hostedMissingOriginOk = hosted && (origin === undefined || (origin === 'null' && Boolean(req.headers['x-workspace']))) &&
    req.headers['x-salary-mail'] === '1' && req.headers['sec-fetch-site'] !== 'cross-site';
  if (!validHost ||
      req.headers['x-salary-mail'] !== '1' ||
      ((CLOUD_AUTH ? origin !== undefined : origin) && !validOrigin && !hostedMissingOriginOk) ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    return sendJson(res, 403, { error: '请从薪动账本窗口打开银行账本。' });
  }
  const action = url.pathname.slice('/api/mail/'.length);
  if (action === 'pet' && req.method === 'GET') return sendJson(res, 200, bank.pet());
  if (action === 'status' && req.method === 'GET') {
    return sendJson(res, 200, bank.status(url.searchParams.get('rev')));
  }
  if (req.method !== 'POST' || !['connect', 'disconnect', 'sync', 'category', 'edit', 'limit', 'dismiss-confirm', ...(hosted ? ['test'] : [])].includes(action) ||
      (!validOrigin && !hostedMissingOriginOk) || !/^application\/json\b/i.test(req.headers['content-type'] || '')) {
    return sendJson(res, 400, { error: '无效的邮箱请求。' });
  }
  try {
    const body = await readJsonBody(req, 2048);
    if (!isObject(body)) throw new Error();
    return sendJson(res, 200, await bank.run(action, body));
  } catch {
    return sendJson(res, 400, { error: '无法处理邮箱请求，请重新输入。' });
  }
}

async function handle(req, res) {
  try {
    const urlObj = new URL(req.url, 'http://127.0.0.1');
    const pathname = urlObj.pathname;
    if (CLOUD_AUTH) {
      const route = req.method + ' ' + pathname;
      if (route === 'POST /api/auth/login') return await login(req, res);
      const authorized = authenticated(req);
      if (route === 'GET /login') return authorized ? redirect(res, '/') : loginPage(res);
      if (!authorized && !['GET /api/health', 'GET /favicon.svg', 'GET /manifest.json'].includes(route)) {
        return pathname.startsWith('/api/') ? sendJson(res, 401, { error: '请先输入访问口令登录。' }) : redirect(res, '/login');
      }
      if (route === 'POST /api/auth/logout') return session(req, res, true);
    }
    if ((hosted || CLOUD_AUTH || process.platform !== 'win32') && ['/api/open-data-dir', '/api/launch-widget'].includes(pathname)) {
      return sendJson(res, 400, { error: '云端服务模式不支持打开本地目录或桌面悬浮条。' });
    }
    if (pathname === '/bank.html') {
      res.writeHead(302, { Location: '/#ledger', 'Cache-Control': 'no-store' });
      return res.end();
    }

    if (pathname.startsWith('/api/mail/')) return await handleBank(req, res, urlObj);

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        status: 'ok',
        app: 'salary-tracker',
        bankMail: true,
        unifiedLedger: true,
        pid: process.pid
      });
    }

    if (pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      });
      res.write('data: connected\n\n');
      onWindowConnected(res);
      req.on('close', () => onWindowDisconnected(res));
      return;
    }

function scanTemplateMascots() {
  const map = {};
  // 1. 扫描 7 位 AI 娘完整精灵图 (public/pets/<char>/spritesheet.png)
  const petsDir = path.join(PUBLIC_DIR, 'pets');
  if (fs.existsSync(petsDir)) {
    try {
      for (const charName of ['deepseek', 'chatgpt', 'claude', 'gemini', 'kimi', 'qwen', 'glm']) {
        const sheet = path.join(petsDir, charName, 'spritesheet.png');
        if (fs.existsSync(sheet)) {
          map[`pet_${charName}`] = `/pets/${charName}/spritesheet.png`;
        }
      }
    } catch (_) {}
  }
  // 2. 兼容单图/GIF模板 (public/mascots/)
  const dir = path.join(PUBLIC_DIR, 'mascots');
  if (fs.existsSync(dir)) {
    try {
      for (const f of fs.readdirSync(dir)) {
        const m = /^(deepseek|chatgpt|claude|gemini|kimi|qwen|glm|whale|cat|capy|pixel)_(all|sleep|work|rich)\.(gif|png|webp|jpg)$/i.exec(f);
        if (m) {
          map[`${m[1].toLowerCase()}_${m[2].toLowerCase()}`] = `/mascots/${f}`;
        }
      }
    } catch (_) {}
  }
  return map;
}

    if (pathname === '/api/state' && req.method === 'GET') {
      const appState = loadState();
      return sendJson(res, 200, {
        settings: projectedSettings(appState),
        records: appState.records,
        templateMascots: scanTemplateMascots(),
        cloudAuth: CLOUD_AUTH,
        ...(hosted ? { hosted, guest, hasDesktopWidget: false } : {
          dataDir: DATA_DIR,
          dataFile: DATA_FILE,
          platform: process.platform,
          hasDesktopWidget: process.platform === 'win32' && fs.existsSync(EXE_FILE)
        })
      });
    }

    if (pathname === '/api/day' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const appState = loadState();
      if (body && Object.hasOwn(body,'expectedVersion')) {
        const saved=appState.records[String(body.date)];
        if((saved?.updatedAt||'')!==body.expectedVersion)return sendJson(res,400,{error:'该日已在其他页面修改，请刷新后再试'});
        if(body.addSession&&saved?.sessions?.length>=100)return sendJson(res,400,{error:'已达到每日 100 笔工作量上限'});
        body.updatedAt=new Date().toISOString();
      }
      const ok = applyDayMutation(appState, body);
      if (!ok) return sendJson(res, 400, { error: '日期格式无效' });
      const dateKey = String(body.date).trim();
      return sendJson(res, 200, {
        ok: true,
        record: appState.records[dateKey] || null
      });
    }

    if (pathname === '/api/close-and-save' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body && body.pendingDay) {
        applyDayMutation(loadState(), body.pendingDay);
      }
      sendJson(res, 200, { ok: true });
      scheduleExitWhenNoWindow(650);
      return;
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const appState = loadState();
      let changed = false;
      if (body && body.records && typeof body.records === 'object') {
        for (const [dateKey, incoming] of Object.entries(body.records)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
          if (incoming === null) {
            if (appState.records[dateKey]) {
              delete appState.records[dateKey];
              changed = true;
            }
            continue;
          }
          const existing = appState.records[dateKey];
          const inTime = incoming.updatedAt ? Date.parse(incoming.updatedAt) : 0;
          const exTime = existing && existing.updatedAt ? Date.parse(existing.updatedAt) : 0;
          if (!existing || inTime >= exTime) {
            const norm = normalizeRecord(incoming, existing || {});
            if (isRecordEmpty(norm)) {
              delete appState.records[dateKey];
            } else {
              appState.records[dateKey] = norm;
            }
            changed = true;
          }
        }
      }
      if (changed) saveState(appState);
      return sendJson(res, 200, {
        ok: true,
        settings: projectedSettings(appState),
        records: appState.records
      });
    }

    if (pathname === '/api/settings' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const appState = loadState();
      mergeSettings(appState, body);
      saveState(appState);
      return sendJson(res, 200, { ok: true, settings: projectedSettings(appState) });
    }

    // 上传或清除某个动作槽位的自定义人偶图（slot: 'all' | 'sleep' | 'work' | 'rich'）
    if (pathname === '/api/upload-mascot' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const appState = loadState();
      const slot = ['all', 'sleep', 'work', 'rich'].includes(body.slot) ? body.slot : 'all';
      ensureDirectories();

      const curSlots = { ...(appState.settings.mascotSlots || { all: '', sleep: '', work: '', rich: '' }) };

      if (body.clear === true) {
        for (const oldExt of ['gif', 'png', 'webp', 'jpg']) {
          const oldPath = path.join(DATA_DIR, `mascot_${slot}.${oldExt}`);
          if (fs.existsSync(oldPath)) {
            try { fs.unlinkSync(oldPath); } catch (_) {}
          }
        }
        curSlots[slot] = '';
        mergeSettings(appState, { mascotSlots: curSlots });
        saveState(appState);
        return sendJson(res, 200, { ok: true, settings: projectedSettings(appState) });
      }

      const dataUrl = String(body.dataUrl || '');
      const m = /^data:image\/(gif|png|webp|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
      if (!m) {
        return sendJson(res, 400, { error: '请上传 GIF、PNG、JPG 或 WebP 格式的图片' });
      }
      let ext = m[1].toLowerCase();
      if (ext === 'jpeg') ext = 'jpg';
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 10 * 1024 * 1024) {
        return sendJson(res, 400, { error: '单张动图大小请控制在 10MB 以内' });
      }

      const targetName = `mascot_${slot}.${ext}`;
      for (const oldExt of ['gif', 'png', 'webp', 'jpg']) {
        const oldPath = path.join(DATA_DIR, `mascot_${slot}.${oldExt}`);
        if (oldExt !== ext && fs.existsSync(oldPath)) {
          try { fs.unlinkSync(oldPath); } catch (_) {}
        }
      }
      fs.writeFileSync(path.join(DATA_DIR, targetName), buf);
      curSlots[slot] = targetName;
      mergeSettings(appState, { mascotSlots: curSlots });
      saveState(appState);
      return sendJson(res, 200, { ok: true, settings: projectedSettings(appState) });
    }

    // 读取本地自定义上传的人偶动图或内置模板图
    if (pathname === '/api/mascot-image' && req.method === 'GET') {
      const slot = urlObj.searchParams.get('slot') || 'all';
      if (!['all', 'sleep', 'work', 'rich'].includes(slot)) {
        res.writeHead(400);
        return res.end();
      }
      const slots = loadState().settings.mascotSlots || {};
      const fname = path.basename(String(slots[slot] || ''));
      const fpath = path.join(DATA_DIR, fname);
      if (!new RegExp('^mascot_' + slot + '\\.(gif|png|webp|jpg)$').test(fname) || !fs.existsSync(fpath) || !fs.statSync(fpath).isFile()) {
        res.writeHead(404);
        return res.end();
      }
      const ext = path.extname(fname).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      return fs.createReadStream(fpath).pipe(res);
    }

    if (pathname === '/api/launch-widget' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (process.platform === 'win32' && fs.existsSync(EXE_FILE)) {
        const args = ['--widget'];
        if (body && body.demo) args.push('--demo');
        const child = spawn(EXE_FILE, args, {
          cwd: APP_ROOT,
          detached: true,
          stdio: 'ignore'
        });
        child.unref();
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 400, { error: '当前环境未检测到 Windows 原生悬浮窗组件（Windows 下请先运行 build.cmd 编译）' });
    }

    if (pathname === '/api/import' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!isStateFile(body)) {
        return sendJson(res, 400, { error: '备份文件格式不正确' });
      }
      const appState = loadState();
      // 每日快照会被本次导入更新，另存一份导入前原件。留存失败则取消导入。
      const backupName = `before-import-${Date.now()}.json`;
      try {
        fs.copyFileSync(DATA_FILE, path.join(BACKUP_DIR, backupName), fs.constants.COPYFILE_EXCL);
      } catch (_) {
        return sendJson(res, 500, { error: '无法保存导入前备份，已取消导入。请检查备份目录和磁盘空间。' });
      }
      if (body.settings && typeof body.settings === 'object') {
        mergeSettings(appState, { ...body.settings, onboardingCompleted: true });
      }
      for (const [k, v] of Object.entries(body.records)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object') {
          const norm = normalizeRecord(v, appState.records[k] || {});
          if (!isRecordEmpty(norm)) {
            appState.records[k] = norm;
          }
        }
      }
      saveState(appState);
      return sendJson(res, 200, { ok: true, settings: projectedSettings(appState), records: appState.records, backupName });
    }

    if (pathname === '/api/open-data-dir' && req.method === 'POST') {
      ensureDirectories();
      if (process.platform === 'win32') {
        execFile('explorer.exe', [DATA_DIR]);
      } else if (process.platform === 'darwin') {
        execFile('open', [DATA_DIR]);
      } else {
        execFile('xdg-open', [DATA_DIR]);
      }
      return sendJson(res, 200, { ok: true, path: DATA_DIR });
    }

    let relPath = pathname === '/' ? '/index.html' : pathname;
    const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(PUBLIC_DIR, safePath);

    if (!filePath.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    if (path.basename(filePath).toLowerCase() === 'index.html') {
      res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'no-referrer');
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    if (err instanceof StorageError) {
      return sendJson(res, 503, { code: 'STORAGE_ERROR', error: err.message });
    }
    if (hosted) return sendJson(res, 400, { error: '无法处理此工作区请求。' });
    console.error('Server error:', err);
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
}

if (hosted) {
  void bank.run('restore');
  return {
    handle,
    payrollInputs() {
      const { settings, records } = loadState();
      return { settings, records, entries: bank.status().entries || [] };
    },
    snapshot() {
      return { ...loadState(), ledger: bank.exportLedger() };
    },
    mailStatus(rev) { return bank.status(rev); },
    ingestNotice(payload) { return bank.ingestNotice(payload); },
    saveForwardConfirm(payload) { return bank.saveForwardConfirm(payload); },
    close() { disposed = true; bank.close(); }
  };
}

const server = http.createServer(handle);

function startListening(port, attemptsLeft = 10) {
  server.once('error', (err) => {
    if (!CLOUD_AUTH && err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      startListening(port + 1, attemptsLeft - 1);
    } else {
      console.error('Failed to bind server:', err);
      process.exit(1);
    }
  });

  server.listen(port, BIND_HOST);
}

server.once('listening', () => {
  const port = server.address().port;
  ensureDirectories();
  const runtime = JSON.stringify({ port, pid: process.pid, startedAt: new Date().toISOString() }, null, 2);
  try { safeWriteFileSync(RUNTIME_FILE, runtime); } catch (_) {}
  // 旧窗口晚于升级退出时，旧服务可能清理了新版的运行标记。
  if (port !== PREFERRED_PORT && PREFERRED_PORT !== 0) {
    setInterval(() => {
      try {
        if (!fs.existsSync(RUNTIME_FILE)) fs.writeFileSync(RUNTIME_FILE, runtime, { flag: 'wx' });
      } catch (_) {}
    }, 1000).unref();
  }
  void bank.run('restore');
  console.log('Salary Tracker server running at http://' + BIND_HOST + ':' + port);
});

startListening(PREFERRED_PORT);
}

module.exports = { createWorkspace };
if (require.main === module) createWorkspace();
