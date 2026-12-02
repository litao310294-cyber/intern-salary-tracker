const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

const APP_ROOT = __dirname;
const PUBLIC_DIR = path.join(APP_ROOT, 'public');
const DATA_DIR = path.join(APP_ROOT, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DATA_FILE = path.join(DATA_DIR, 'records.json');
const RUNTIME_FILE = path.join(DATA_DIR, '.runtime.json');
const EXE_FILE = path.join(APP_ROOT, '薪动打卡.exe');

const PREFERRED_PORT = parseInt(process.env.PORT || '17525', 10);
const IS_DAEMON = process.argv.includes('--daemon');

const DEFAULT_STATE = {
  settings: {
    halfDayWage: 100,
    fullDayWage: 200,
    autoHalfWage: true,
    workStartTime: '09:00',
    workEndTime: '18:00',
    timezoneMode: 'UTC+8',
    defaultBreakfast: 10,
    defaultLunch: 20,
    defaultDinner: 15,
    defaultTransport: 6,
    cycleStartDay: 25,
    payday: 5,
    goalEnabled: true,
    goalTitle: '攒钱小目标',
    goalTarget: 5000,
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
  const tmpFile = `${targetPath}.tmp`;
  try {
    fs.writeFileSync(tmpFile, content, 'utf8');
    fs.renameSync(tmpFile, targetPath);
  } catch (_) {
    fs.writeFileSync(targetPath, content, 'utf8');
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch (_) {}
  }
}

function saveState(state) {
  ensureDirectories();
  const content = JSON.stringify(state, null, 2);
  safeWriteFileSync(DATA_FILE, content);

  try {
    const dailyBackup = path.join(BACKUP_DIR, `records-${getLocalDateKey()}.json`);
    fs.writeFileSync(dailyBackup, content, 'utf8');
    pruneBackups();
  } catch (_) {}
}

function loadState() {
  ensureDirectories();
  if (!fs.existsSync(DATA_FILE)) {
    const init = JSON.parse(JSON.stringify(DEFAULT_STATE));
    saveState(init);
    return init;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const records = parsed.records && typeof parsed.records === 'object' ? parsed.records : {};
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
  } catch (err) {
    console.error('Failed to parse records.json, backing up corrupted file:', err);
    const corruptBackup = path.join(BACKUP_DIR, `corrupt-${Date.now()}.json`);
    try {
      fs.copyFileSync(DATA_FILE, corruptBackup);
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
}

let appState = loadState();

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

function normalizeRecord(body, prev = {}) {
  return {
    am: Boolean(body.am),
    pm: Boolean(body.pm),
    amTime: body.am ? String(body.amTime || prev.amTime || '') : '',
    pmTime: body.pm ? String(body.pmTime || prev.pmTime || '') : '',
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
    updatedAt: body.updatedAt || new Date().toISOString()
  };
}

function isRecordEmpty(rec) {
  if (!rec) return true;
  return (
    !rec.am &&
    !rec.pm &&
    !rec.breakfast &&
    !rec.lunch &&
    !rec.dinner &&
    !rec.transport &&
    !rec.extraAmount &&
    (!rec.note || rec.note.trim() === '')
  );
}

function applyDayMutation(body) {
  if (!body || typeof body !== 'object') return false;
  const dateKey = String(body.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;

  if (body.clear === true) {
    delete appState.records[dateKey];
    saveState(appState);
    return true;
  }

  const prev = appState.records[dateKey] || {};
  const nextRec = normalizeRecord(body, prev);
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

function mergeSettings(body) {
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

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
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
    if (fs.existsSync(RUNTIME_FILE)) fs.unlinkSync(RUNTIME_FILE);
  } catch (_) {}
  process.exit(0);
}

process.on('SIGINT', cleanupAndExit);
process.on('SIGTERM', cleanupAndExit);

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': ping\n\n');
    } catch (_) {}
  }
}, 15000).unref();

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, 'http://127.0.0.1');
    const pathname = urlObj.pathname;

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        status: 'ok',
        app: 'salary-tracker',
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
      appState = loadState();
      return sendJson(res, 200, {
        settings: appState.settings,
        records: appState.records,
        templateMascots: scanTemplateMascots(),
        dataDir: DATA_DIR,
        dataFile: DATA_FILE,
        platform: process.platform,
        hasDesktopWidget: process.platform === 'win32' && fs.existsSync(EXE_FILE)
      });
    }

    if (pathname === '/api/day' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const ok = applyDayMutation(body);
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
        applyDayMutation(body.pendingDay);
      } else {
        saveState(appState);
      }
      sendJson(res, 200, { ok: true });
      scheduleExitWhenNoWindow(650);
      return;
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      const body = await readJsonBody(req);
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
        settings: appState.settings,
        records: appState.records
      });
    }

    if (pathname === '/api/settings' && req.method === 'POST') {
      const body = await readJsonBody(req);
      mergeSettings(body);
      saveState(appState);
      return sendJson(res, 200, { ok: true, settings: appState.settings });
    }

    // 上传或清除某个动作槽位的自定义人偶图（slot: 'all' | 'sleep' | 'work' | 'rich'）
    if (pathname === '/api/upload-mascot' && req.method === 'POST') {
      const body = await readJsonBody(req);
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
        mergeSettings({ mascotSlots: curSlots });
        saveState(appState);
        return sendJson(res, 200, { ok: true, settings: appState.settings });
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
      mergeSettings({ mascotSlots: curSlots });
      saveState(appState);
      return sendJson(res, 200, { ok: true, settings: appState.settings });
    }

    // 读取本地自定义上传的人偶动图或内置模板图
    if (pathname === '/api/mascot-image' && req.method === 'GET') {
      const slot = urlObj.searchParams.get('slot') || 'all';
      if (!['all', 'sleep', 'work', 'rich'].includes(slot)) {
        res.writeHead(400);
        return res.end();
      }
      const slots = appState.settings.mascotSlots || {};
      const fname = path.basename(String(slots[slot] || ''));
      const fpath = path.join(DATA_DIR, fname);
      if (!fname || !fs.existsSync(fpath)) {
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
      if (!body || typeof body.records !== 'object') {
        return sendJson(res, 400, { error: '备份文件格式不正确' });
      }
      if (body.settings && typeof body.settings === 'object') {
        mergeSettings({ ...body.settings, onboardingCompleted: true });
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
      return sendJson(res, 200, { ok: true, settings: appState.settings, records: appState.records });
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
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

function startListening(port, attemptsLeft = 10) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      startListening(port + 1, attemptsLeft - 1);
    } else {
      console.error('Failed to bind server:', err);
      process.exit(1);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    const actualPort = server.address().port;
    ensureDirectories();
    try {
      safeWriteFileSync(
        RUNTIME_FILE,
        JSON.stringify({ port: actualPort, pid: process.pid, startedAt: new Date().toISOString() }, null, 2)
      );
    } catch (_) {}
    console.log(`Salary Tracker server running at http://127.0.0.1:${actualPort}`);
  });
}

startListening(PREFERRED_PORT);
