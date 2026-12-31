(() => {
  'use strict';
  const app = document.getElementById('mobileApp');
  const back = document.getElementById('backMobile');
  const media = matchMedia('(max-width: 820px)');
  const engine = window.CalendarEngine;
  const attendance = window.Attendance;
  const bank = window.Bank;
  const money = window.Money || Money;
  const tabs = ['看账', '打卡', '我的'];

  const SKIN_ORDER = ['chatgpt', 'deepseek', 'claude', 'gemini', 'kimi', 'qwen', 'glm'];
  const SKIN_THEMES = {
    chatgpt: {
      name: 'GPT 白龙娘', tag: '白龙银紫', dark: false, pos: '72% 16%', thumbPos: '72% 16%',
      bg: '#F6F3FA', cardSolid: '#FFFFFF', soft: 'rgba(236, 231, 246, 0.72)', pill: '#FFFFFF',
      ink: '#1E1A2D', ink2: '#595172', muted: '#867EA0',
      line: 'rgba(30, 26, 45, 0.08)', line2: 'rgba(30, 26, 45, 0.14)', dash: 'rgba(99, 84, 207, 0.34)',
      accent: '#6354CF', accentInk: '#FFFFFF', accentSoft: 'rgba(99, 84, 207, 0.14)',
      warm: '#C96694', warmSoft: 'rgba(201, 102, 148, 0.15)', good: '#288868',
      veil: 'linear-gradient(180deg, rgba(246, 243, 250, 0.24) 0%, rgba(246, 243, 250, 0.32) 55%, rgba(246, 243, 250, 0.58) 100%)'
    },
    deepseek: {
      name: 'DeepSeek 鲸娘', tag: '碧海星蓝', dark: false, pos: '78% 18%', thumbPos: '80% 18%',
      bg: '#EFF6FC', cardSolid: '#FFFFFF', soft: 'rgba(227, 240, 252, 0.74)', pill: '#FFFFFF',
      ink: '#0F1B2E', ink2: '#475D7A', muted: '#7A90AD',
      line: 'rgba(15, 27, 46, 0.08)', line2: 'rgba(15, 27, 46, 0.14)', dash: 'rgba(30, 92, 230, 0.32)',
      accent: '#1E5CE6', accentInk: '#FFFFFF', accentSoft: 'rgba(30, 92, 230, 0.14)',
      warm: '#E06B34', warmSoft: 'rgba(224, 107, 52, 0.15)', good: '#168A58',
      veil: 'linear-gradient(180deg, rgba(239, 246, 252, 0.24) 0%, rgba(239, 246, 252, 0.32) 55%, rgba(239, 246, 252, 0.58) 100%)'
    },
    claude: {
      name: 'Claude 学者娘', tag: '晨光焦糖', dark: false, pos: '76% 14%', thumbPos: '76% 16%',
      bg: '#FBF5EC', cardSolid: '#FFFEFC', soft: 'rgba(244, 233, 217, 0.76)', pill: '#FFFEFC',
      ink: '#241D17', ink2: '#6B5A4D', muted: '#9A8879',
      line: 'rgba(36, 29, 23, 0.08)', line2: 'rgba(36, 29, 23, 0.14)', dash: 'rgba(196, 93, 59, 0.34)',
      accent: '#C45D3B', accentInk: '#FFFFFF', accentSoft: 'rgba(196, 93, 59, 0.14)',
      warm: '#C98229', warmSoft: 'rgba(201, 130, 41, 0.16)', good: '#2E7D5B',
      veil: 'linear-gradient(180deg, rgba(251, 245, 236, 0.22) 0%, rgba(251, 245, 236, 0.30) 55%, rgba(251, 245, 236, 0.56) 100%)'
    },
    gemini: {
      name: 'Gemini 猫娘', tag: '星芒幻紫', dark: false, pos: '50% 8%', thumbPos: '50% 12%',
      bg: '#F5F2FB', cardSolid: '#FFFFFF', soft: 'rgba(237, 231, 250, 0.74)', pill: '#FFFFFF',
      ink: '#1D1830', ink2: '#5B5178', muted: '#8C81A8',
      line: 'rgba(29, 24, 48, 0.08)', line2: 'rgba(29, 24, 48, 0.14)', dash: 'rgba(109, 76, 230, 0.32)',
      accent: '#6D4CE6', accentInk: '#FFFFFF', accentSoft: 'rgba(109, 76, 230, 0.14)',
      warm: '#D85B9E', warmSoft: 'rgba(216, 91, 158, 0.15)', good: '#228B6B',
      veil: 'linear-gradient(180deg, rgba(245, 242, 251, 0.28) 0%, rgba(245, 242, 251, 0.36) 55%, rgba(245, 242, 251, 0.62) 100%)'
    },
    kimi: {
      name: 'Kimi 月娘', tag: '星月午夜', dark: true, pos: '74% 14%', thumbPos: '74% 16%',
      bg: '#0C1428', cardSolid: '#15203B', soft: 'rgba(30, 44, 74, 0.72)', pill: '#283A61',
      ink: '#F2F6FF', ink2: '#B1C1E0', muted: '#788BB0',
      line: 'rgba(220, 235, 255, 0.10)', line2: 'rgba(220, 235, 255, 0.18)', dash: 'rgba(124, 168, 255, 0.38)',
      accent: '#7CA8FF', accentInk: '#07152D', accentSoft: 'rgba(124, 168, 255, 0.18)',
      warm: '#F5B763', warmSoft: 'rgba(245, 183, 99, 0.18)', good: '#4CE0A8',
      veil: 'linear-gradient(180deg, rgba(12, 20, 40, 0.32) 0%, rgba(12, 20, 40, 0.42) 55%, rgba(12, 20, 40, 0.68) 100%)'
    },
    qwen: {
      name: 'Qwen 折扇娘', tag: '青花雅靛', dark: false, pos: '74% 14%', thumbPos: '74% 16%',
      bg: '#F8F4EC', cardSolid: '#FFFEFC', soft: 'rgba(237, 233, 244, 0.74)', pill: '#FFFFFF',
      ink: '#1A1F33', ink2: '#555E78', muted: '#858FA8',
      line: 'rgba(26, 31, 51, 0.08)', line2: 'rgba(26, 31, 51, 0.14)', dash: 'rgba(61, 82, 168, 0.32)',
      accent: '#3D52A8', accentInk: '#FFFFFF', accentSoft: 'rgba(61, 82, 168, 0.14)',
      warm: '#C57838', warmSoft: 'rgba(197, 120, 56, 0.15)', good: '#298364',
      veil: 'linear-gradient(180deg, rgba(248, 244, 236, 0.24) 0%, rgba(248, 244, 236, 0.32) 55%, rgba(248, 244, 236, 0.58) 100%)'
    },
    glm: {
      name: 'GLM 狐娘', tag: '暗夜书房', dark: true, pos: '74% 12%', thumbPos: '74% 14%',
      bg: '#141210', cardSolid: '#201C19', soft: 'rgba(46, 39, 34, 0.74)', pill: '#3E352E',
      ink: '#F7F1E8', ink2: '#C7BBB0', muted: '#8F8378',
      line: 'rgba(255, 245, 232, 0.10)', line2: 'rgba(255, 245, 232, 0.18)', dash: 'rgba(216, 166, 87, 0.40)',
      accent: '#D8A657', accentInk: '#1A1308', accentSoft: 'rgba(216, 166, 87, 0.18)',
      warm: '#EC8A60', warmSoft: 'rgba(236, 138, 96, 0.18)', good: '#5AD198',
      veil: 'linear-gradient(180deg, rgba(20, 18, 16, 0.34) 0%, rgba(20, 18, 16, 0.46) 55%, rgba(20, 18, 16, 0.72) 100%)'
    }
  };

  function resolveSkin(raw) {
    const s = String(raw || 'chatgpt').toLowerCase();
    const alias = { whale: 'deepseek', cat: 'gemini', capy: 'claude', pixel: 'chatgpt', gpt: 'chatgpt' };
    const key = alias[s] || s;
    return SKIN_THEMES[key] ? key : 'chatgpt';
  }

  const CAT_COLOR = {
    food: '#F59E0B', transport: '#3B82F6', shopping: '#8B5CF6', ai: '#6366F1',
    living: '#0EA57A', health: '#EF4444', learning: '#4F46E5', fun: '#EC4899',
    subscription: '#0284C7', social: '#F43F5E', travel: '#06B6D4', vehicle: '#64748B',
    pet: '#CA8A04', other: '#94A3B8', unknown: '#D97706'
  };

  const SVG = {
    看账: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v2"/><path d="M3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 12h-4a2 2 0 0 0 0 4h4v-4Z"/>',
    'AI 伙伴': '<path d="M3 12Q11 11 12 3Q13 11 21 12Q13 13 12 21Q11 13 3 12Z"/>',
    收入: '<path d="M3 20H21M5 16V11M12 16V7M19 16V3"/>',
    打卡: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 15 2 2 4-4"/>',
    我的: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    sync: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="M2 2l20 20"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    note: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13 7 4 4"/>',
    chevL: '<path d="m15 18-6-6 6-6"/>',
    chevR: '<path d="m9 18 6-6-6-6"/>',
    chevD: '<path d="m6 9 6 6 6-6"/>',
    chevU: '<path d="m18 15-6-6-6 6"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/>',
    food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    transport: '<rect x="4" y="3" width="16" height="14" rx="3"/><path d="M4 11h16M8 17l-2 4m10-4 2 4M8.5 14h.01M15.5 14h.01"/>',
    shopping: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
    ai: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/><path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/>',
    living: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22V12h6v10"/>',
    health: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    learning: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    fun: '<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4m-2-2v4m7-1h.01M17 11h.01"/>',
    subscription: '<path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83"/>',
    social: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
    travel: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z"/>',
    vehicle: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2-4H8L6 10l-2.5 1.1C2.7 11.3 2 12.1 2 13v3c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    pet: '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>',
    other: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    salary: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    income: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    refund: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    transfer: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    unknown: '<circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3m.08 4h.01"/>',
    pending: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    ignored: '<circle cx="12" cy="12" r="9"/><path d="m4.9 4.9 14.2 14.2"/>'
  };

  const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24">${SVG[key] || SVG.other}</svg>`;
  const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const btn = (action, label, cls = '', value = '') =>
    `<button type="button" data-act="${action}" data-val="${esc(value)}" class="${cls}">${label}</button>`;
  const pad = n => String(n).padStart(2, '0');

  const amountPlain = cents => attendance.privacy ? '¥***' : cents == null ? '—' : '¥' + (cents / 100).toFixed(2);
  const wagePlain = yuan => {
    if (attendance.privacy) return '¥***';
    const num = Number(yuan) || 0;
    const isInt = Math.abs(num - Math.round(num)) < 0.005;
    return '¥' + num.toLocaleString('zh-CN', { minimumFractionDigits: isInt ? 0 : 2, maximumFractionDigits: 2 });
  };

  function heroMoney(value, decimals = 3) {
    if (attendance.privacy) return '<span class="cur">¥</span>***';
    const str = Math.abs(value).toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    const [whole, dec] = str.split('.');
    return `<span class="cur">¥</span>${whole}<span class="dec">.${dec}</span>`;
  }

  function moneyRich(cents, prefix = '') {
    if (attendance.privacy) return `<span class="m-money"><span class="m-money-sym">${esc(prefix)}¥</span>***</span>`;
    if (cents == null) return '<span class="m-money">—</span>';
    const neg = cents < 0;
    const abs = Math.abs(cents);
    const str = (abs / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const [whole, dec] = str.split('.');
    const sign = prefix || (neg ? '−' : '');
    return `<span class="m-money"><span class="m-money-sym">${esc(sign)}¥</span>${whole}<span class="m-money-dec">.${dec}</span></span>`;
  }

  const now = engine.getBeijingNow;
  const today = () => engine.formatDateKey(now());
  const dateLabel = key => {
    const date = engine.parseDateKey(key);
    return `${date.getMonth() + 1}月${date.getDate()}日 周${'日一二三四五六'[date.getDay()]}`;
  };
  const cycle = (day = attendance.settings.cycleStartDay, offsetVal = 0) =>
    engine.getCycleRange(engine.shiftAnchor(engine.getCycleAnchorForDate(now(), day), offsetVal), day);
  const rangeLabel = range => [range.startKey, range.endKey].map(key => key.slice(5).replace('-', '.')).join(' – ');
  const pending = item => {
    const info = money.classify(item);
    return info.provisional || ['unknown', 'pending'].includes(info.category);
  };

  function parseHHMMSec(hhmm, fallback) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
    if (!m) return fallback;
    return Number(m[1]) * 3600 + Number(m[2]) * 60;
  }

  function fmtHM(sec) {
    const totalMin = Math.round(sec / 60);
    return `${pad(Math.floor(totalMin / 60) % 24)}:${pad(totalMin % 60)}`;
  }

  function fmtHMS(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  }

  const unified = window.salaryWorkspace && new URLSearchParams(location.search).get('section') === 'attendance';
  const initialTab = unified ? 1 : Number(new URLSearchParams(location.search).get('tab'));
  let active = false, tab = [0, 1, 2].includes(initialTab) ? initialTab : 0;
  let period = '本月', ledgerOffset = 0, day = '', filter = '全部', major = '', minor = '', catAll = false, limit = 40;
  let ledgerView = new URLSearchParams(location.search).get('calendar') === '1' ? 'heat' : 'list', heatDay = '', searchOpen = false, searchQuery = '', rememberRule = false;
  const skippedIds = new Set();
  let calExpanded = false, offset = 0, month = false, cloud = false, busy = false, version = '', lastDay = '', generation = 0;
  let queue = [], index = 0, editing, revision, focusDay, sheetSign = 1, toastTimer, frameTimer;
  let petFrame = 0, petWaveUntil = 0, lastLiveKey = '', activeThemeSkin = '';
  let agentHistory = [], agentBusy = false, agentEnabled = null;
  const petCache = {};

  function getPetImg(skin) {
    const sk = resolveSkin(skin);
    if (petCache[sk]) return petCache[sk];
    const img = new Image();
    img.src = `/pets/${sk}/spritesheet.png`;
    img.onload = () => tick(false);
    petCache[sk] = img;
    return img;
  }

  app.innerHTML = `
    <div class="m-bg-stage" aria-hidden="true">
      <div class="m-bg-art"></div>
      <div class="m-bg-veil"></div>
    </div>
    <header class="m-header"></header>
    <main class="m-main"></main>
    <button type="button" class="m-agent-fab" data-act="agentsheet" aria-label="AI 助手">
      <canvas id="mAgentCanvas" width="192" height="208"></canvas>
      <span>问我</span>
    </button>
    <nav class="m-tabbar" aria-label="手机导航"></nav>
    <dialog class="m-sheet" aria-labelledby="sheetTitle"></dialog>
    <output class="m-toast" role="status" hidden></output>
  `;

  const find = selector => app.querySelector(selector);
  const bgArt = find('.m-bg-art');
  const bgVeil = find('.m-bg-veil');
  const headerEl = find('.m-header');
  const area = find('.m-main');
  const sheet = find('dialog.m-sheet');
  const toast = find('output.m-toast');

  function applySkinTheme(skinOverride) {
    const sk = resolveSkin(skinOverride ?? attendance.settings.skin);
    const th = SKIN_THEMES[sk];
    const glass = th.dark
      ? {
          card: 'rgba(18, 22, 32, 0.72)',
          headerBg: 'rgba(14, 18, 28, 0.62)',
          glassEdge: 'rgba(255, 255, 255, 0.13)',
          glassSeg: 'rgba(18, 22, 32, 0.56)',
          glassPill: 'rgba(24, 30, 44, 0.72)',
          glassTab: 'rgba(14, 18, 28, 0.80)',
          textHalo: 'rgba(0, 0, 0, 0.72)',
          strip: 'rgba(6, 16, 30, 0.42)',
          toastBg: '#263044',
          toastInk: '#F4F7FF',
          sheetBg: 'rgba(20, 24, 34, 0.94)',
          inputBg: 'rgba(34, 42, 60, 0.72)',
          shadow: '0 1px 0 rgba(255, 255, 255, 0.06), 0 12px 30px rgba(0, 0, 0, 0.40)'
        }
      : {
          card: 'rgba(255, 255, 255, 0.74)',
          headerBg: 'rgba(255, 255, 255, 0.52)',
          glassEdge: 'rgba(255, 255, 255, 0.72)',
          glassSeg: 'rgba(255, 255, 255, 0.62)',
          glassPill: 'rgba(255, 255, 255, 0.74)',
          glassTab: 'rgba(255, 255, 255, 0.78)',
          textHalo: 'rgba(255, 255, 255, 0.92)',
          strip: 'rgba(255, 255, 255, 0.72)',
          toastBg: 'rgba(26, 22, 36, 0.92)',
          toastInk: '#FFFFFF',
          sheetBg: 'rgba(255, 255, 255, 0.94)',
          inputBg: th.soft,
          shadow: '0 2px 6px rgba(24, 18, 48, 0.04), 0 10px 28px rgba(24, 18, 48, 0.07)'
        };

    const vars = {
      bg: th.bg,
      card: glass.card,
      'card-solid': th.cardSolid,
      soft: th.soft,
      pill: th.pill,
      ink: th.ink,
      'ink-2': th.ink2,
      muted: th.muted,
      line: th.line,
      'line-2': th.line2,
      dash: th.dash,
      accent: th.accent,
      'accent-ink': th.accentInk,
      'accent-soft': th.accentSoft,
      warm: th.warm,
      'warm-soft': th.warmSoft,
      good: th.good,
      strip: glass.strip,
      'glass-edge': glass.glassEdge,
      'glass-seg': glass.glassSeg,
      'glass-pill': glass.glassPill,
      'glass-tab': glass.glassTab,
      'header-bg': glass.headerBg,
      'text-halo': glass.textHalo,
      'toast-bg': glass.toastBg,
      'toast-ink': glass.toastInk,
      'sheet-bg': glass.sheetBg,
      'input-bg': glass.inputBg,
      shadow: glass.shadow
    };
    for (const [k, v] of Object.entries(vars)) app.style.setProperty('--' + k, v);
    document.documentElement.style.setProperty('--m-outer-bg', th.bg);

    if (activeThemeSkin !== sk) {
      activeThemeSkin = sk;
      bgArt.style.backgroundImage = `url('/pets/${sk}/wallpaper.jpg')`;
      bgArt.style.backgroundPosition = th.pos;
      bgVeil.style.background = th.veil;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', th.bg);
    }
  }

  function notify(text) {
    clearTimeout(toastTimer);
    toast.hidden = false;
    toast.textContent = text;
    (sheet.open ? sheet : app).append(toast);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  function syncInfo() {
    const data = bank.snapshot;
    if (data.guest) return { dotCls: '', status: '模拟账本', shortStatus: '体验' };
    if (data.cached && !data.error && !data.busy) {
      if (data.inboundEnabled && data.inboundAddress) {
        return {
          dotCls: 'online',
          status: data.lastInboundAt ? '自动收信 ' + money.localTime(data.lastInboundAt).slice(11, 16) : '专属邮箱就绪',
          shortStatus: data.lastInboundAt ? '已收信' : '已就绪'
        };
      }
      return { dotCls: '', status: '离线账本', shortStatus: '离线' };
    }
    if (!data.connected && data.inboundEnabled && data.inboundAddress) {
      if (data.forwardConfirm) {
        return { dotCls: 'error', status: '待确认转发', shortStatus: '待确认' };
      }
      return {
        dotCls: 'online',
        status: data.lastInboundAt ? '自动收信 ' + money.localTime(data.lastInboundAt).slice(11, 16) : '专属邮箱就绪',
        shortStatus: data.lastInboundAt ? '已收信' : '已就绪'
      };
    }
    const dotCls = data.error ? 'error' : data.connected ? 'online' : '';
    const status = data.working || data.busy
      ? '同步中'
      : data.error
        ? '需检查'
        : !data.connected
          ? '未连接'
          : data.lastCheck
            ? '已同步 ' + money.localTime(data.lastCheck).slice(11, 16)
            : '待同步';
    const shortStatus = status.replace(/^已同步 /, '');
    return { dotCls, status, shortStatus };
  }

  function periodTitle() {
    if (period === '本月') {
      const r = cycle(1, ledgerOffset);
      return `${r.startDate.getFullYear()}年${r.startDate.getMonth() + 1}月`;
    }
    if (period === '计薪期') return `计薪期 · ${rangeLabel(cycle(attendance.settings.cycleStartDay, ledgerOffset))}`;
    if (period === '今天') return `今天 · ${dateLabel(today())}`;
    if (period === '指定日' && day) return dateLabel(day);
    return '全部日期';
  }

  function renderHeader() {
    const sInfo = syncInfo();
    const sk = resolveSkin(attendance.settings.skin);
    const th = SKIN_THEMES[sk];
    const eyeIcon = attendance.privacy ? icon('eyeOff') : icon('eye');

    if (tab === 1) {
      const todayKey = today();
      const todayDate = engine.parseDateKey(todayKey);
      const lunar = engine.getLunarInfo(todayDate);
      headerEl.className = 'm-header punch-mode';
      headerEl.innerHTML = `
        <div class="m-punch-head-stack">
          <div class="m-punch-date">${dateLabel(todayKey)}</div>
          <button type="button" class="m-punch-sub" data-act="sync">
            <span>${lunar.fullText ? '农历' + esc(lunar.fullText) + ' ·' : ''}</span>
            <span class="m-sync-dot ${sInfo.dotCls}"></span>
            <span>${esc(sInfo.status)}</span>
          </button>
        </div>
        <div class="m-header-actions">
          <button type="button" class="m-avatar-btn" data-act="skinsheet" aria-label="切换角色与主题">
            <span class="m-avatar-thumb" style="background-image:url('/pets/${sk}/wallpaper.jpg');background-position:${th.thumbPos}"></span>
            <span>换角色</span>
          </button>
          <button type="button" class="m-icon-btn${attendance.privacy ? ' active' : ''}" data-act="privacy" aria-label="${attendance.privacy ? '显示金额' : '隐藏金额'}">${eyeIcon}</button>
        </div>
      `;
    } else if (tab === 0) {
      headerEl.className = 'm-header punch-mode';
      headerEl.innerHTML = `
        <div class="m-punch-head-stack">
          <button type="button" class="m-l-head-btn" data-act="periodsheet">
            <span>${esc(periodTitle())}</span>${icon('chevD')}
          </button>
          <button type="button" class="m-punch-sub" data-act="sync">
            <span class="m-sync-dot ${sInfo.dotCls}"></span>
            <span>${esc(sInfo.status)}</span>
          </button>
        </div>
        <div class="m-header-actions">
          <button type="button" class="m-icon-btn${searchOpen || searchQuery ? ' active' : ''}" data-act="searchtoggle" aria-label="搜索流水">${icon('search')}</button>
          <button type="button" class="m-icon-btn${attendance.privacy ? ' active' : ''}" data-act="privacy" aria-label="${attendance.privacy ? '显示金额' : '隐藏金额'}">${eyeIcon}</button>
        </div>
      `;
    } else {
      headerEl.className = 'm-header';
      headerEl.innerHTML = `
        <div class="m-header-left">
          <span class="m-page-title">${tabs[tab]}</span>
          <button type="button" class="m-sync-chip" data-act="sync">
            <span class="m-sync-dot ${sInfo.dotCls}"></span>${esc(sInfo.shortStatus)}
          </button>
        </div>
        <div class="m-header-actions">
          <button type="button" class="m-icon-btn${attendance.privacy ? ' active' : ''}" data-act="privacy" aria-label="${attendance.privacy ? '显示金额' : '隐藏金额'}">${eyeIcon}</button>
          <button type="button" class="m-icon-btn" data-act="sync" aria-label="立即同步">${icon('sync')}</button>
        </div>
      `;
    }
  }

  function resetList() {
    major = minor = heatDay = '';
    filter = '全部';
    catAll = false;
    limit = 40;
  }

  function scope() {
    if (period === '全部') return { days: attendance.dates.map(key => engine.parseDateKey(key)) };
    if (period === '本月') return cycle(1, ledgerOffset);
    if (period === '计薪期') return cycle(attendance.settings.cycleStartDay, ledgerOffset);
    const key = period === '今天' ? today() : day;
    return { startKey: key, endKey: key, days: [engine.parseDateKey(key)] };
  }

  function scopedItems() {
    const range = scope(), items = bank.snapshot.entries;
    return range.startKey ? money.range(items, range.startKey, range.endKey) : items;
  }

  function catIcon(group, channel = '', small = false) {
    const badge = channel.includes('微信')
      ? '<span class="m-ch-badge wx">微</span>'
      : channel.includes('支付宝')
        ? '<span class="m-ch-badge ali">支</span>'
        : '';
    return `<span class="m-cat-icon ${esc(group)}${small ? ' sm' : ''}">${icon(group)}${badge}</span>`;
  }

  function dailySpendMap(items) {
    const map = Object.create(null);
    for (const item of items) {
      const { category } = money.classify(item);
      if (!money.purchases.includes(category)) continue;
      const k = money.dateOf(item);
      map[k] = (map[k] || 0) + item.amount;
    }
    return map;
  }

  function chartBlock(range, byDay) {
    if (!['本月', '计薪期'].includes(period) || !range.days?.length) return { badge: '', html: '' };
    const totalDays = range.days.length;
    const todayKey = today();
    let upto = totalDays;
    if (todayKey < range.startKey) upto = 0;
    else if (todayKey <= range.endKey) {
      const idx = range.days.findIndex(d => engine.formatDateKey(d) === todayKey);
      upto = idx >= 0 ? idx + 1 : totalDays;
    }

    const thisCum = [];
    let acc = 0;
    for (let i = 0; i < upto; i++) {
      const k = engine.formatDateKey(range.days[i]);
      acc += byDay[k] || 0;
      thisCum.push(acc);
    }

    const prevRange = period === '本月'
      ? cycle(1, ledgerOffset - 1)
      : cycle(attendance.settings.cycleStartDay, ledgerOffset - 1);
    const prevByDay = dailySpendMap(money.range(bank.snapshot.entries, prevRange.startKey, prevRange.endKey));
    const prevCum = [];
    let pAcc = 0;
    for (let i = 0; i < prevRange.days.length; i++) {
      const k = engine.formatDateKey(prevRange.days[i]);
      pAcc += prevByDay[k] || 0;
      prevCum.push(pAcc);
    }
    const hasPrev = pAcc > 0;
    const prevAtSame = hasPrev && upto > 0 ? prevCum[Math.min(upto - 1, prevCum.length - 1)] : 0;
    const curAtSame = upto > 0 ? thisCum[upto - 1] : 0;

    let badge = '';
    const prevLabel = period === '本月' ? '上月' : '上期';
    if (hasPrev && upto > 0) {
      const diff = prevAtSame - curAtSame;
      badge = diff >= 0
        ? `<div class="m-cmp-pill good">比${prevLabel}同期少 ${amountPlain(diff)}</div>`
        : `<div class="m-cmp-pill bad">比${prevLabel}同期多 ${amountPlain(Math.abs(diff))}</div>`;
    } else if (curAtSame > 0) {
      badge = `<div class="m-cmp-pill neutral">${prevLabel}暂无同期数据 · 本期累计走势</div>`;
    }

    if (attendance.privacy || (curAtSame === 0 && !hasPrev)) {
      return { badge, html: '' };
    }

    const W = 335, H = 108, top = 10, bottom = 6;
    const denom = Math.max(1, totalDays - 1);
    const maxVal = Math.max(curAtSame, hasPrev ? pAcc : 0, 100) * 1.1;
    const xOf = (idx, len) => (idx / Math.max(1, len - 1)) * W;
    const yOf = v => H - bottom - (v / maxVal) * (H - top - bottom);

    const pCur = thisCum.map((v, i) => `${i ? 'L' : 'M'}${xOf(i, totalDays).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const areaCur = thisCum.length
      ? `${pCur} L${xOf(thisCum.length - 1, totalDays).toFixed(1)},${H - bottom} L0,${H - bottom} Z`
      : '';
    const pPrev = hasPrev
      ? prevCum.map((v, i) => `${i ? 'L' : 'M'}${xOf(i, prevCum.length).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ')
      : '';
    const cx = thisCum.length ? xOf(thisCum.length - 1, totalDays) : 0;
    const cy = thisCum.length ? yOf(thisCum[thisCum.length - 1]) : H - bottom;
    const midDate = range.days[Math.floor(denom / 2)];
    const fmtShort = d => `${d.getMonth() + 1}.${d.getDate()}`;

    const html = `<div class="m-chart-wrap">
      <div class="m-chart-legend">
        <span><i></i>${period === '本月' ? '本月' : '本期'}</span>
        ${hasPrev ? `<span><i class="dash"></i>${prevLabel}</span>` : ''}
      </div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;overflow:visible">
        <defs>
          <linearGradient id="mLedgerArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style="stop-color:var(--accent)" stop-opacity="0.20"/>
            <stop offset="100%" style="stop-color:var(--accent)" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <line x1="0" x2="${W}" y1="${H - bottom}" y2="${H - bottom}" style="stroke:var(--line-2)" stroke-width="1"/>
        ${pPrev ? `<path d="${pPrev}" fill="none" style="stroke:var(--muted)" stroke-width="1.6" stroke-dasharray="3 4" stroke-linecap="round"/>` : ''}
        ${areaCur ? `<path d="${areaCur}" stroke="none" fill="url(#mLedgerArea)"/>` : ''}
        ${pCur ? `<path d="${pCur}" fill="none" style="stroke:var(--accent)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
        ${thisCum.length ? `<circle cx="${cx}" cy="${cy}" r="8" stroke="none" style="fill:var(--accent)" opacity="0.18"/>
          <circle cx="${cx}" cy="${cy}" r="3.8" style="fill:var(--accent);stroke:var(--card-solid)" stroke-width="2"/>` : ''}
      </svg>
      <div class="m-chart-xl">
        <span>${fmtShort(range.startDate)}</span>
        <span>${fmtShort(midDate)}</span>
        <span>${fmtShort(range.endDate)}</span>
      </div>
    </div>`;

    return { badge, html };
  }

  const INLINE_PICKS = [
    ['food:lunch', '午餐'], ['food:dinner', '晚餐'], ['food:delivery', '外卖'],
    ['shopping:necessities', '日用品'], ['shopping:laundry', '洗衣洗鞋'],
    ['transport:bus', '公交'], ['transport:metro', '地铁']
  ];

  function reviewCardHtml(items) {
    const pend = items.filter(pending);
    if (!pend.length) {
      if (!bank.snapshot.connected || !items.length) return '';
      return `<div class="m-review-card done">${icon('check')}<span>当前范围流水都确认好了</span></div>`;
    }
    const item = pend.find(t => !skippedIds.has(t.id)) || pend[0];
    const idx = pend.indexOf(item) + 1;
    const isIn = item.kind === 'transferIn';
    const isPendingFmt = item.kind === 'pending';
    const hasMerchant = !isIn && !isPendingFmt && Boolean(money.merchantKey(item));
    const channel = money.channelOf(item);
    const title = (!attendance.privacy && item.title) || item.merchant || channel || item.label || '银行通知';
    const dateKey = money.dateOf(item);
    const dayStr = dateKey === today() ? '今天' : dateKey.slice(5).replace('-', '月') + '日';
    const timeStr = item.time?.slice(0, 5) || money.localTime(item.received).slice(11, 16);
    const sub = [dayStr + ' ' + timeStr, channel || (isIn ? '银行转入' : '')].filter(Boolean).join(' · ');

    const chips = isIn
      ? [['salary', '是工资'], ['transfer', '本人转账'], ['income', '其他入账']]
          .map(([code, lbl]) => `<button type="button" class="m-rv-chip" data-act="inlineassign" data-val="${esc(item.id + '|' + code)}">${lbl}</button>`).join('')
      : isPendingFmt
        ? `<button type="button" class="m-rv-chip ghost" data-act="edit" data-val="${esc(item.id)}" style="grid-column:span 3">补充备注与核对</button>`
        : INLINE_PICKS.map(([code, lbl]) => `<button type="button" class="m-rv-chip" data-act="inlineassign" data-val="${esc(item.id + '|' + code)}">${lbl}</button>`).join('')
          + `<button type="button" class="m-rv-chip ghost" data-act="edit" data-val="${esc(item.id)}">更多…</button>`;

    const footLeft = isIn
      ? '<span>普通转入会先暂计为工资</span>'
      : isPendingFmt
        ? '<span>未识别格式，暂不计入收支</span>'
        : hasMerchant
          ? `<button type="button" class="m-rule-toggle" data-act="ruletoggle"><span class="m-sw${rememberRule ? ' on' : ''}"></span><span>记住同商户同金额</span></button>`
          : '<span>只有支付渠道，只改这一笔</span>';

    return `<section class="m-review-card">
      <div class="m-rv-head">
        <span>待你确认<span class="m-rv-badge">${pend.length} 笔</span></span>
        <span class="m-rv-idx">${idx} / ${pend.length}</span>
      </div>
      <div class="m-rv-item">
        ${catIcon(isIn ? 'salary' : isPendingFmt ? 'pending' : 'unknown', channel)}
        <div class="m-tx-body">
          <div class="m-tx-title">${esc(title)}</div>
          <div class="m-tx-sub">${esc(sub)}</div>
        </div>
        <div class="m-tx-right">${signedHtml(item)}</div>
      </div>
      <div class="m-rv-chips${isIn || isPendingFmt ? ' three' : ''}">${chips}</div>
      <div class="m-rv-foot">
        ${footLeft}
        ${pend.length > 1 ? `<button type="button" class="m-text-btn" data-act="inlineskip" data-val="${esc(item.id)}">跳过</button>` : ''}
      </div>
    </section>`;
  }

  function categorySectionHtml(stats) {
    const groups = money.purchases
      .filter(key => stats.totals[key] > 0)
      .sort((a, b) => stats.totals[b] - stats.totals[a]);
    if (!groups.length) return '';
    const shown = catAll ? groups : groups.slice(0, 4);
    const toggleBtn = groups.length > 4
      ? btn('catall', catAll ? '收起' : `全部 ${groups.length} 类`, 'm-text-btn')
      : '';

    return `<div class="m-sec-head"><h3>支出分类</h3>${toggleBtn}</div>
    <div class="m-cat-card">
      ${shown.map(key => {
        const share = stats.spent > 0 ? (100 * stats.totals[key] / stats.spent) : 0;
        const color = CAT_COLOR[key] || '#0EA57A';
        return `<button type="button" class="m-cat-row${major && major !== key ? ' dim' : ''}" data-act="group" data-val="${esc(key)}">
          ${catIcon(key, '', true)}
          <div class="m-rank-body">
            <div class="m-rank-top">
              <span class="m-rank-name">${esc(money.labels[key])}<span class="m-rank-count">${stats.counts[key]} 笔</span></span>
              <span class="m-rank-right">
                <span class="m-rank-amt">${amountPlain(stats.totals[key])}</span>
                <span class="m-rank-pct">${attendance.privacy ? '' : share.toFixed(0) + '%'}</span>
              </span>
            </div>
            <div class="m-bar-track"><div class="m-bar-fill" style="width:${attendance.privacy ? 0 : Math.max(3, share).toFixed(1)}%;background:${color}"></div></div>
          </div>
        </button>`;
      }).join('')}
    </div>`;
  }

  function heatCalendarHtml(range, byDay) {
    const heatRange = ['本月', '计薪期'].includes(period) ? range : cycle(1, 0);
    const cells = engine.buildCalendarGrid(heatRange.startDate, heatRange.endDate, heatRange.startKey, heatRange.endKey);
    const vals = cells.filter(c => c.inViewRange).map(c => byDay[c.dateKey] || 0).filter(v => v > 0);
    const maxLog = Math.log(Math.max(...vals, 100));

    return `<div class="m-heat-card">
      <div class="m-wk-row">${['一', '二', '三', '四', '五', '六', '日'].map(c => `<span>${c}</span>`).join('')}</div>
      <div class="m-cap-grid">
        ${cells.map(cell => {
          const v = cell.inViewRange ? (byDay[cell.dateKey] || 0) : 0;
          const pct = v ? Math.round(14 + 74 * Math.min(1, Math.log(Math.max(v, 2)) / maxLog)) : 0;
          const bg = pct ? `color-mix(in srgb, var(--accent) ${pct}%, transparent)` : 'transparent';
          const fg = pct >= 56 ? 'var(--accent-ink)' : 'var(--ink)';
          const ring = cell.isToday && !pct ? 'box-shadow:inset 0 0 0 1.5px var(--ink);' : '';
          const cls = ['m-hcell', !cell.inViewRange ? 'out' : '', heatDay === cell.dateKey ? 'sel' : ''].filter(Boolean).join(' ');
          return `<button type="button" class="${cls}" data-act="${cell.inViewRange ? 'heatday' : ''}" data-val="${cell.dateKey}">
            <span class="m-hnum" style="background:${bg};color:${fg};${ring}">${cell.day}</span>
            <span class="m-hamt">${v && !attendance.privacy ? '¥' + Math.round(v / 100) : ''}</span>
          </button>`;
        }).join('')}
      </div>
    </div>`;
  }

  function signedHtml(item) {
    if (item.kind === 'pending') return '<span class="m-tx-amt">—</span>';
    const isIn = !money.outgoing(item);
    return `<span class="m-tx-amt${isIn ? ' in' : ''}">${moneyRich(item.amount, isIn ? '+' : '−')}</span>`;
  }

  function signedPlain(item) {
    return item.kind === 'pending' ? '—' : (money.outgoing(item) ? '−' : '+') + amountPlain(item.amount);
  }

  function transaction(item) {
    const { category, code, provisional } = money.classify(item);
    const channel = money.channelOf(item);
    const title = (!attendance.privacy && item.title) || item.merchant || channel || item.label || '银行通知';
    const byRule = !item.override && (item.merchantAmountCategory || item.merchantCategory);
    const flag = provisional ? ['待确认', 'warn']
      : category === 'unknown' ? ['待分类', 'warn']
      : category === 'pending' ? ['待核对', 'warn']
      : money.largePurchase(item, bank.largeLimit()) ? ['大额', 'large']
      : byRule ? ['规则', 'rule']
      : null;
    const timeStr = item.time?.slice(0, 5) || money.localTime(item.received).slice(11, 16);
    const catName = provisional ? '转入 · 暂计工资' : money.display(code);
    const sub = [timeStr, channel, catName].filter(Boolean).join(' · ');
    return `<div class="m-tx-item" data-act="edit" data-val="${esc(item.id)}">
      ${catIcon(category, channel)}
      <div class="m-tx-body">
        <div class="m-tx-title">${esc(title)}</div>
        <div class="m-tx-sub">${esc(sub)}</div>
        ${!attendance.privacy && item.note ? `<div class="m-tx-note">${esc(item.note)}</div>` : ''}
      </div>
      <div class="m-tx-right">
        ${signedHtml(item)}
        ${flag ? `<span class="m-tx-flag ${flag[1]}">${flag[0]}</span>` : ''}
      </div>
    </div>`;
  }

  function timeline(items) {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter(item => {
      const { category, code } = money.classify(item);
      if (major && (major !== category || (minor && minor !== code))) return false;
      if (heatDay && money.dateOf(item) !== heatDay) return false;
      if (ledgerView === 'list') {
        if (filter === '支出' && !money.purchases.includes(category)) return false;
        if (filter === '收入' && (money.outgoing(item) || item.kind === 'pending')) return false;
        if (filter === '大额' && !money.largePurchase(item, bank.largeLimit())) return false;
        if (filter === '待处理' && !pending(item)) return false;
      }
      if (q) {
        const hay = [item.title, item.merchant, item.note, item.label, money.channelOf(item), money.display(code), (item.amount / 100).toFixed(2)]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => money.dateOf(b).localeCompare(money.dateOf(a)) || b.received - a.received);

    const groups = new Map();
    for (const item of list) {
      const key = money.dateOf(item);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }

    let html = '', left = limit;
    for (const [key, rows] of groups) {
      if (left <= 0) break;
      const stats = money.summarize(rows);
      const dayTitle = `${key === today() ? '今天 · ' : ''}${dateLabel(key)}`;
      const sumParts = [];
      if (stats.spent) sumParts.push('支出 ' + amountPlain(stats.spent));
      if (stats.income) sumParts.push('收入 ' + amountPlain(stats.income));
      html += `<div class="m-day-group">
        <div class="m-day-head"><strong>${esc(dayTitle)}</strong><span>${sumParts.join(' · ')}</span></div>
        <div class="m-tx-list">${rows.slice(0, left).map(transaction).join('')}</div>
      </div>`;
      left -= rows.length;
    }

    if (!html) {
      return `<div class="m-card m-empty">${bank.snapshot.inboundEnabled && bank.snapshot.inboundAddress && !bank.snapshot.connected
        ? `<span>专属收信邮箱已就绪，招行消费后自动入账</span>${btn('mailSetup', '复制专属收信地址', 'm-ghost-btn')}`
        : bank.snapshot.cached ? '离线账本中暂无符合条件的流水' : bank.snapshot.connected ? '当前范围暂无符合条件的流水' :
        bank.snapshot.hosted ? btn('mailSetup', '连接邮箱，自动同步招行通知', 'm-ghost-btn') : '邮箱未连接'}</div>`;
    }
    return html + (list.length > limit ? btn('more', '加载更多流水', 'm-ghost-btn') : '');
  }

  const BUDGET_CATS = ['food', 'transport', 'ai', 'shopping', 'living', 'fun', 'subscription', 'learning', 'health', 'other'];

  function budgetCardHtml(stats) {
    const s = attendance.settings;
    if (!['本月', '计薪期'].includes(period)) return '';
    const report = money.budgetReport(stats, s);
    if (!report.total && !report.categories.length) {
      return `<div class="m-card m-budget-card empty">
        <div>
          <strong>本月预算</strong>
          <small>设定总预算和餐饮 / AI 消费上限，超支前主动提醒</small>
        </div>
        ${btn('budgetsheet', '设预算', 'm-pill-cta')}
      </div>`;
    }
    const bar = (item, title, showSub = true) => {
      const pct = Math.min(100, Math.max(0, item.pct));
      const remTxt = attendance.privacy
        ? '***'
        : item.remaining < 0
          ? `超支 ${amountPlain(Math.abs(item.remaining))}`
          : `剩 ${amountPlain(item.remaining)}`;
      return `<div class="m-bud-row ${item.level}">
        <div class="m-bud-top">
          <span>${esc(title)}</span>
          <b>${attendance.privacy ? '***' : `${amountPlain(item.spent)} / ${amountPlain(item.limit)}`}</b>
        </div>
        <div class="m-bud-track"><i style="width:${attendance.privacy ? 0 : pct.toFixed(1)}%"></i></div>
        ${showSub ? `<div class="m-bud-sub"><span>${attendance.privacy ? '已隐藏' : Math.round(item.pct) + '%'}</span><em>${esc(remTxt)}</em></div>` : ''}
      </div>`;
    };
    const topCats = report.categories.slice(0, 3);
    const moreCats = report.categories.length - topCats.length;
    return `<section class="m-card m-budget-card">
      <div class="m-card-head">
        <h3>${period === '计薪期' ? '本期预算' : '本月预算'}${report.overCount ? ` <span class="m-btag danger">超支 ${report.overCount}</span>` : report.warnCount ? ` <span class="m-btag warn">预警 ${report.warnCount}</span>` : ''}</h3>
        ${btn('budgetsheet', '管理', 'm-text-btn')}
      </div>
      ${report.total ? bar(report.total, '总预算', true) : ''}
      ${topCats.length ? `<div class="m-bud-cats">${topCats.map(c => bar(c, c.label, true)).join('')}</div>` : ''}
      ${moreCats > 0 ? `<div class="m-bud-more">还有 ${moreCats} 项分类预算 · 点管理查看全部</div>` : ''}
    </section>`;
  }

  function analyticsCardHtml() {
    const all = bank.snapshot.entries || [];
    if (!all.length) return '';
    const trend = money.monthlyTrend(all, 6);
    const cards = money.cardOverview(all);
    const hasTrend = trend.months.some(m => m.hasData);
    if (!hasTrend && !cards.hasBalance) return '';

    let chartHtml = '';
    if (hasTrend) {
      const W = 330, H = 96, top = 12, bottom = 20;
      const plotH = H - top - bottom;
      const maxVal = Math.max(trend.maxFlow, 100);
      const slot = W / trend.months.length;
      const bw = 11;
      const bars = trend.months.map((m, i) => {
        const cx = slot * i + slot / 2;
        const hIn = attendance.privacy ? 0 : Math.max(m.incoming ? 2 : 0, (m.incoming / maxVal) * plotH);
        const hSp = attendance.privacy ? 0 : Math.max(m.spent ? 2 : 0, (m.spent / maxVal) * plotH);
        const yIn = H - bottom - hIn;
        const ySp = H - bottom - hSp;
        return `<g>
          <rect x="${(cx - bw - 1.5).toFixed(1)}" y="${yIn.toFixed(1)}" width="${bw}" height="${hIn.toFixed(1)}" rx="3" stroke="none" style="fill:var(--good);opacity:${m.hasData ? 0.88 : 0.2}"/>
          <rect x="${(cx + 1.5).toFixed(1)}" y="${ySp.toFixed(1)}" width="${bw}" height="${hSp.toFixed(1)}" rx="3" stroke="none" style="fill:var(--warm);opacity:${m.hasData ? 0.9 : 0.2}"/>
          <text x="${cx.toFixed(1)}" y="${H - 4}" text-anchor="middle" stroke="none" style="fill:var(--muted);font-size:10px">${m.label}</text>
        </g>`;
      }).join('');
      const lastActive = [...trend.months].reverse().find(m => m.hasData) || trend.months.at(-1);
      const srText = attendance.privacy ? '***' : (lastActive.savingsRate == null ? '—' : lastActive.savingsRate.toFixed(0) + '%');
      chartHtml = `
        <div class="m-an-kpis">
          <div><small>近6月净结余</small><b class="${trend.totalNet < 0 ? 'neg' : 'pos'}">${attendance.privacy ? '***' : (trend.totalNet >= 0 ? '+' : '−') + amountPlain(Math.abs(trend.totalNet))}</b></div>
          <div><small>${lastActive.label}储蓄率</small><b>${srText}</b></div>
          <div><small>均月支出</small><b>${attendance.privacy ? '***' : amountPlain(Math.round(trend.totalSpent / Math.max(1, trend.months.filter(m => m.hasData).length)))}</b></div>
        </div>
        <div class="m-chart-legend" style="margin-top:8px">
          <span><i class="inc"></i>收入</span>
          <span><i class="exp"></i>支出</span>
        </div>
        <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;overflow:visible">${bars}</svg>`;
    }

    let cardsHtml = '';
    if (cards.hasBalance) {
      const total = Math.max(1, cards.cards.reduce((a, c) => a + Math.max(0, c.balance), 0));
      cardsHtml = `<div class="m-assets">
        <div class="m-assets-head">
          <span>银行卡资产</span>
          <b>${amountPlain(cards.totalBalance)}</b>
        </div>
        ${cards.cards.map(c => {
          const share = Math.min(100, Math.max(0, (Math.max(0, c.balance) / total) * 100));
          return `<div class="m-asset-row">
            <span>尾号 ${esc(c.tail)}</span>
            <div class="m-asset-bar"><i style="width:${attendance.privacy ? 0 : share.toFixed(1)}%"></i></div>
            <b>${amountPlain(c.balance)}</b>
          </div>`;
        }).join('')}
      </div>`;
    }

    return `<section class="m-card m-analytics-card">
      <div class="m-card-head">
        <h3>收支趋势与资产</h3>
        <span class="m-an-sub">近 6 个月</span>
      </div>
      ${chartHtml}
      ${cardsHtml}
    </section>`;
  }

  function ledger() {
    const range = scope();
    const items = scopedItems();
    const stats = money.summarize(items);
    const byDay = dailySpendMap(items);
    const latest = bank.ledgerBalance();
    const available = items.length || (range.startKey ? bank.summary(range.startKey, range.endKey) : bank.snapshot.lastCheck);
    const scopeName = { '计薪期': '本期', '本月': '本月', '今天': '今日', '全部': '累计', '指定日': '当日' }[period] || '本月';
    const chart = chartBlock(range, byDay);

    const filterChips = [];
    if (major) filterChips.push(`<button type="button" class="m-fchip" data-act="clearmajor">只看 ${esc(money.labels[major])} ${icon('close')}</button>`);
    if (heatDay) filterChips.push(`<button type="button" class="m-fchip" data-act="clearheatday">${esc(dateLabel(heatDay))} ${icon('close')}</button>`);
    if (period === '指定日' && day) filterChips.push(`<button type="button" class="m-fchip" data-act="clearpickday">返回本月 ${icon('close')}</button>`);
    if (searchQuery.trim()) filterChips.push(`<button type="button" class="m-fchip" data-act="clearsearch">搜索: ${esc(searchQuery.trim())} ${icon('close')}</button>`);

    return `
      ${searchOpen ? `<div class="m-search-bar">
        ${icon('search')}
        <input id="mSearchInput" type="search" placeholder="搜索商户、分类、备注或金额…" value="${esc(searchQuery)}" autocomplete="off">
        ${searchQuery ? `<button type="button" data-act="clearsearch" aria-label="清除搜索">${icon('close')}</button>` : ''}
      </div>` : ''}

      ${bank.tails.length > 1 ? `<div class="m-sub-rail" aria-label="按卡尾号筛选">
        ${btn('mailTail', '全部卡片', !bank.selectedTail ? 'm-sub-pill active' : 'm-sub-pill', '')}
        ${bank.tails.map(tail => btn('mailTail', '尾号 ' + tail, bank.selectedTail === tail ? 'm-sub-pill active' : 'm-sub-pill', tail)).join('')}
      </div>` : ''}
      <section class="m-l-hero">
        <div class="m-punch-hero-lbl">${scopeName}支出${stats.spentCount ? ` · ${stats.spentCount} 笔` : ''}${stats.totals.refund ? ` · 退 ${amountPlain(stats.totals.refund)}` : ''}</div>
        <div class="m-punch-hero-num">${available ? heroMoney(stats.spent / 100, 2) : '<span class="cur">¥</span>—'}</div>
        ${chart.badge}
        ${chart.html}
        <div class="m-l-meta">
          <div class="m-meta-box">
            <small>${scopeName}收入</small>
            <b class="in">${amountPlain(available ? stats.income : null)}</b>
            <span>${stats.provisionalCount ? `含 ${stats.provisionalCount} 笔待确认转入` : '工资与其他入账'}</span>
          </div>
          <div class="m-meta-box">
            <small>卡余额</small>
            <b>${amountPlain(latest?.balance)}</b>
            <span>${latest ? `尾号 ${esc(latest.tail)} · ${money.localTime(latest.received).slice(5, 16)}` : '等待含余额通知'}</span>
          </div>
        </div>
      </section>

      ${reviewCardHtml(items)}
      ${budgetCardHtml(stats)}
      ${categorySectionHtml(stats)}
      ${analyticsCardHtml()}

      ${major && money.subcategories[major]?.length ? `<div class="m-sub-rail">
        ${btn('minor', '全部' + money.labels[major], !minor ? 'm-sub-pill active' : 'm-sub-pill', '')}
        ${money.subcategories[major].map(part => btn('minor', esc(part.label), minor === part.code ? 'm-sub-pill active' : 'm-sub-pill', part.code)).join('')}
      </div>` : ''}

      <div class="m-sec-head">
        <h3>明细</h3>
        <div class="m-seg2">
          <button type="button" class="${ledgerView === 'list' ? 'on' : ''}" data-act="ledgerview" data-val="list">列表</button>
          <button type="button" class="${ledgerView === 'heat' ? 'on' : ''}" data-act="ledgerview" data-val="heat">日历</button>
        </div>
      </div>

      ${ledgerView === 'list'
        ? `<div class="m-filter-row filters">${['全部', '支出', '收入', '大额', '待处理'].map(text => btn('filter', text, filter === text ? 'm-filter-tab active' : 'm-filter-tab', text)).join('')}</div>`
        : heatCalendarHtml(range, byDay)}

      ${filterChips.length ? `<div class="m-fchips">${filterChips.join('')}</div>` : ''}
      ${ledgerView === 'heat' && !heatDay ? '<div class="m-punch-hint">点日期查看当天明细</div>' : timeline(items)}
    `;
  }

  /* ==================== Redesigned Attendance Logic ==================== */
  function liveState() {
    const s = attendance.settings;
    const startSec = parseHHMMSec(s.workStartTime, 9 * 3600);
    let endSec = parseHHMMSec(s.workEndTime, 18 * 3600);
    if (endSec <= startSec) endSec = startSec + 8 * 3600;
    const midSec = startSec + (endSec - startSec) / 2;

    const todayKey = today();
    const rec = attendance.getDayRecord(todayKey);
    const hasPunch = rec.am || rec.pm;

    let targetWage = s.fullDayWage;
    let activeStart = startSec;
    let activeEnd = endSec;
    if (rec.am && !rec.pm) {
      targetWage = s.halfDayWage;
      activeStart = startSec;
      activeEnd = midSec;
    } else if (!rec.am && rec.pm) {
      targetWage = s.halfDayWage;
      activeStart = midSec;
      activeEnd = endSec;
    }

    const activeSpan = Math.max(60, activeEnd - activeStart);
    const ratePerSec = targetWage / activeSpan;
    const ratePerHour = (ratePerSec * 3600).toFixed(1);

    const n = now();
    const nowSec = n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds() + n.getMilliseconds() / 1000;
    const phase = nowSec < startSec ? 'before' : nowSec < midSec ? 'am' : nowSec < endSec ? 'pm' : 'after';

    let earned = 0;
    let text = '';
    let petRow = 6;
    let kind = 'idle';

    if (attendance.privacy) {
      earned = 0;
      petRow = hasPunch ? (nowSec >= activeEnd ? 4 : 7) : 6;
      kind = 'privacy';
      text = '隐私模式已开启 · 金额已隐藏';
    } else if (!hasPunch) {
      earned = 0;
      petRow = 6;
      kind = 'none-' + phase;
      text = phase === 'after' ? '今天没有打卡记录' : '还没打卡 · 轻触下方班次开始计薪';
    } else if (nowSec < activeStart) {
      earned = 0;
      petRow = 0;
      kind = 'wait';
      const waitMin = Math.ceil((activeStart - nowSec) / 60);
      const shiftLbl = (!rec.am && rec.pm) ? '下午班' : '上班';
      text = `已打卡 · 距${shiftLbl} ${waitMin} 分钟`;
    } else if (nowSec >= activeEnd) {
      earned = targetWage;
      petRow = 4;
      kind = 'done-' + phase;
      text = (rec.am && !rec.pm && nowSec < endSec)
        ? '上午半天已完成 · 下午到岗可继续打卡'
        : '今日班次已完成 · 辛苦啦';
    } else {
      earned = Math.min(targetWage, Math.max(0, (nowSec - activeStart) * ratePerSec));
      petRow = 7;
      kind = 'work-' + phase;
      const label = (rec.am && rec.pm) ? '全天计薪中' : (rec.am ? '上午计薪中' : '下午计薪中');
      text = `${label} · 还剩 ${fmtHMS(activeEnd - nowSec)} · 时薪 ¥${ratePerHour}`;
    }

    const dayProgress = Math.min(1, Math.max(0, (nowSec - startSec) / (endSec - startSec)));
    const amPct = Math.min(1, Math.max(0, (nowSec - startSec) / (midSec - startSec))) * 100;
    const pmPct = Math.min(1, Math.max(0, (nowSec - midSec) / (endSec - midSec))) * 100;
    return {
      earned, text, petRow, kind, dayProgress, amPct, pmPct,
      startSec, midSec, endSec, nowSec, rec,
      structKey: `${kind}|${rec.am}${rec.pm}|${nowSec >= midSec}|${nowSec >= endSec}|${attendance.privacy}`
    };
  }

  function segmentBtn(part, rec, opts = {}) {
    const { isToday = false, small = false, L = null } = opts;
    const on = Boolean(rec[part]);
    const halfWage = wagePlain(attendance.settings.halfDayWage);
    const startSec = L ? (part === 'am' ? L.startSec : L.midSec) : parseHHMMSec(part === 'am' ? attendance.settings.workStartTime : '13:30', part === 'am' ? 9 * 3600 : 13.5 * 3600);
    const endSec = L ? (part === 'am' ? L.midSec : L.endSec) : parseHHMMSec(attendance.settings.workEndTime, 18 * 3600);
    const missed = isToday && !on && L && L.nowSec >= endSec;
    const pct = L ? (part === 'am' ? L.amPct : L.pmPct) : 0;

    let sub;
    if (on) sub = `${rec[part + 'Time'] || '已打卡'} ✓`;
    else if (missed) sub = '已过 · 未打卡';
    else sub = small ? '轻触补卡' : `轻触打卡 · ${fmtHM(startSec)}`;

    const cls = ['m-seg-btn', on ? 'on' : '', missed ? 'miss' : '', small ? 'small' : ''].filter(Boolean).join(' ');
    const strip = on && isToday && !small
      ? `<span class="m-seg-strip" id="mStrip-${part}" style="width:${pct.toFixed(2)}%"></span>`
      : '';

    return `<button type="button" class="${cls}" data-act="punch" data-val="${part}">
      <span class="m-seg-t1"><span>${part === 'am' ? '上午' : '下午'}</span><span>+${halfWage}</span></span>
      <span class="m-seg-t2">${esc(sub)}</span>
      ${strip}
    </button>`;
  }

  function buildWeekCells() {
    const todayDate = engine.parseDateKey(today());
    const monOffset = engine.getMondayIndex(todayDate);
    const monday = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - monOffset);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const key = engine.formatDateKey(d);
      const dow = d.getDay();
      out.push({
        date: d,
        dateKey: key,
        day: d.getDate(),
        isToday: key === today(),
        isWeekend: dow === 0 || dow === 6,
        inViewRange: true,
        lunar: engine.getLunarInfo(d)
      });
    }
    return out;
  }

  function capsuleCell(cell) {
    const rec = attendance.getDayRecord(cell.dateKey);
    const metrics = attendance.calcDayMetrics(rec);
    const lunar = cell.lunar;
    const isRest = lunar.statutory?.type === 'rest';
    const isWork = lunar.statutory?.type === 'work';
    const isPayday = cell.day === attendance.settings.payday;
    const payMode = attendance.settings.payMode || 'daily';
    const sessCount = Array.isArray(rec.sessions) ? rec.sessions.length : 0;
    const workday = (!cell.isWeekend && !isRest) || isWork;
    const showCap = payMode === 'daily' && (workday || rec.am || rec.pm);

    let sub = '', subCls = '';
    if (payMode === 'per_session' && (sessCount > 0 || metrics.extra !== 0)) {
      sub = attendance.privacy ? '***' : (sessCount ? `${sessCount}次` : (metrics.grossPay >= 0 ? '+' : '') + Math.round(metrics.grossPay));
      subCls = 'wage';
    } else if (payMode === 'daily' && (rec.am || rec.pm || metrics.extra !== 0)) {
      sub = attendance.privacy ? '***' : (metrics.grossPay >= 0 ? '+' : '') + Math.round(metrics.grossPay);
      subCls = 'wage';
    } else if (payMode === 'monthly' && metrics.extra !== 0) {
      sub = attendance.privacy ? '***' : (metrics.extra >= 0 ? '+' : '') + Math.round(metrics.extra);
      subCls = 'wage';
    } else if (isRest) {
      sub = lunar.festival || '休';
      subCls = 'warm';
    } else if (isPayday) {
      sub = '发薪';
      subCls = 'warm';
    } else if (isWork) {
      sub = '补班';
      subCls = 'warm';
    } else {
      sub = lunar.shortDisplay || '';
    }

    const cls = [
      'm-cap-cell',
      !cell.inViewRange ? 'out' : '',
      cell.isToday ? 'today' : '',
      isRest ? 'rest' : '',
      cell.isWeekend ? 'wkend' : ''
    ].filter(Boolean).join(' ');

    return `<button type="button" class="${cls}" data-act="date" data-val="${cell.dateKey}">
      <span class="m-cap-num">${cell.day}</span>
      <span class="m-cap-dots${showCap ? '' : ' hide'}"><i class="${rec.am ? 'on' : ''}"></i><i class="${rec.pm ? 'on' : ''}"></i></span>
      <span class="m-cap-sub ${subCls}">${esc(sub)}</span>
    </button>`;
  }

  function goalCardHtml(summaryRange, summary) {
    const s = attendance.settings;
    if (!s.goalEnabled) return '';
    const g = money.goalSummary({
      mode: s.goalMode || 'net',
      target: s.goalTarget,
      title: s.goalTitle,
      entries: bank.snapshot.entries || [],
      cycleStart: summaryRange.startKey,
      cycleEnd: summaryRange.endKey,
      latestBalance: bank.latestBalance()?.balance ?? null,
      earnedGross: summary.totalGrossPay
    });
    const savedTxt = attendance.privacy ? '***' : (!g.ready || g.saved == null ? '待同步' : '¥' + g.saved.toFixed(g.saved % 1 === 0 ? 0 : 2));
    return `<section class="m-goal-card">
      <div class="m-goal-top">
        <div class="m-goal-title-wrap">
          <span class="m-goal-title">${esc(g.title)}</span>
          <span class="m-goal-mode">${esc(g.modeLabel)}</span>
        </div>
        <button type="button" class="m-text-btn" data-act="goalsheet">设置</button>
      </div>
      <div class="m-goal-nums">
        <b>${esc(savedTxt)}</b>
        <span>/ ¥${Math.round(g.target)}</span>
        <em>${attendance.privacy || !g.ready ? '—' : g.pct.toFixed(1) + '%'}</em>
      </div>
      <div class="m-bud-track"><i style="width:${attendance.privacy ? 0 : g.pct.toFixed(1)}%"></i></div>
    </section>`;
  }

  function proactivePillHtml(L) {
    if (attendance.privacy) return '';
    const alerts = money.proactiveAlerts({
      entries: bank.snapshot.entries || [],
      settings: attendance.settings,
      largeLimit: bank.largeLimit(),
      workInfo: { hasPunch: Boolean(L.rec.am || L.rec.pm), minsLeft: L.nowSec < L.endSec ? (L.endSec - L.nowSec) / 60 : 0 }
    });
    if (!alerts.length) return '';
    const top = alerts[0];
    return `<button type="button" class="m-pet-alert ${esc(top.level)}" data-act="alertgo" data-val="${esc(top.target)}">
      <span class="m-pet-alert-dot"></span>
      <span class="m-pet-alert-txt">${esc(top.text)}</span>
      <span class="m-pet-alert-arr">›</span>
    </button>`;
  }

  function sessionPresetsOf() {
    const raw = attendance.settings.sessionPresets;
    if (Array.isArray(raw) && raw.length) return raw;
    return [{ id: 'p1', label: '单节课', amount: 40 }, { id: 'p2', label: '连堂课', amount: 80 }];
  }

  function sessionGridHtml(rec, key = '') {
    const presets = sessionPresetsOf();
    const list = Array.isArray(rec.sessions) ? rec.sessions : [];
    const counts = new Map();
    for (const item of list) counts.set(item.label + '|' + item.amount, (counts.get(item.label + '|' + item.amount) || 0) + 1);
    const buttons = presets.map((p, i) => {
      const c = counts.get(p.label + '|' + p.amount) || 0;
      return `<button type="button" class="m-sess-btn${c > 0 ? ' has' : ''}" data-act="addsession" data-val="${esc(key)}|${i}">
        <span class="m-sess-top"><b>${esc(p.label)}</b><span>${attendance.privacy ? '***' : '+¥' + p.amount}</span></span>
        <span class="m-sess-sub">${c > 0 ? `已记 ${c} 次 · 再点 +1` : '轻触记 1 次'}</span>
      </button>`;
    }).join('');
    const chips = list.length ? `<div class="m-sess-list">${list.map(item => `
      <span class="m-sess-chip">
        <span>${esc(item.label)} ${attendance.privacy ? '***' : '¥' + item.amount}${item.time ? ' · ' + esc(item.time) : ''}</span>
        <button type="button" data-act="remsession" data-val="${esc(key)}|${esc(item.id)}" aria-label="删除此条">×</button>
      </span>`).join('')}</div>` : '';
    return `<div class="m-sess-grid${presets.length === 1 ? ' single' : ''}">${buttons}</div>${chips}`;
  }

  function workplace() {
    const s = attendance.settings;
    const payMode = s.payMode || 'daily';
    const L = liveState();
    lastLiveKey = L.structKey;

    const todayKey = today();
    const todayRec = L.rec;
    const todayMetrics = attendance.calcDayMetrics(todayRec);

    const viewRange = calExpanded ? cycle(month ? 1 : s.cycleStartDay, offset) : cycle(s.cycleStartDay, 0);
    const summaryRange = calExpanded ? viewRange : cycle(s.cycleStartDay, 0);
    const summary = attendance.calcRangeSummary(summaryRange.days);
    const payday = attendance.getPaydayForCycle(summaryRange, s.payday);
    const remaining = Math.round((payday - engine.parseDateKey(todayKey)) / 86400000);
    const payCountdown = remaining > 0
      ? `<b>${remaining}<span>天</span></b>`
      : remaining === 0
        ? '<b>今天</b>'
        : '<b>已过</b>';

    const cells = calExpanded
      ? engine.buildCalendarGrid(viewRange.startDate, viewRange.endDate, viewRange.startKey, viewRange.endKey)
      : buildWeekCells();

    const rangeTitle = month
      ? `${viewRange.startDate.getFullYear()}年${viewRange.startDate.getMonth() + 1}月`
      : rangeLabel(viewRange);

    const extraTag = todayMetrics.extra !== 0
      ? ` · 含${todayMetrics.extra > 0 ? '补贴' : '扣款'} ${wagePlain(Math.abs(todayMetrics.extra))}`
      : '';

    const modeChip = (label) =>
      `<button type="button" class="m-quick-mode-btn" data-act="quickpay" aria-label="快捷切换计薪方式与单价">${esc(label)}${icon('chevD')}</button>`;

    let heroBlock = '', trackBlock = '', actsBlock = '', perNum = '', perMeta = '';
    if (payMode === 'per_session') {
      const todayCnt = Array.isArray(todayRec.sessions) ? todayRec.sessions.length : 0;
      const periodCnt = summary.sessionCount || 0;
      heroBlock = `
        <section class="m-punch-hero">
          <div class="m-punch-hero-top">
            <span class="m-punch-hero-lbl">今日计次收入 · ${todayCnt} 次</span>
            ${modeChip('计次 · 换模式/改价')}
          </div>
          <div class="m-punch-hero-num" id="mHeroNum">${heroMoney(todayMetrics.grossPay, 2)}</div>
          <div class="m-punch-cap">轻触下方卡片可重复计次 · 点「改金额」随时调整</div>
          ${proactivePillHtml(L)}
        </section>`;
      trackBlock = `<section class="m-daybar sess">
        <canvas id="mPetWalker" class="m-pet-walker" width="192" height="208" data-act="pet" style="left:calc(100% - 58px)"></canvas>
        ${sessionGridHtml(todayRec, todayKey)}
      </section>`;
      actsBlock = `<div class="m-acts-row">
        <span class="m-acts-summary">今日合计 <b>${wagePlain(todayMetrics.grossPay)}</b>${extraTag}</span>
        <div class="m-pill-group">
          <button type="button" class="m-glass-pill primary" data-act="quickpay">${icon('note')}改金额</button>
          <button type="button" class="m-glass-pill" data-act="clearsessions" data-val="${todayKey}">${icon('undo')}清空</button>
          <button type="button" class="m-glass-pill" data-act="date" data-val="${todayKey}">备注</button>
        </div>
      </div>`;
      perNum = wagePlain(summary.totalGrossPay);
      perMeta = `累计 ${periodCnt} 次${summary.totalExtra ? ` · 补贴 ${wagePlain(summary.totalExtra)}` : ''}`;
    } else if (payMode === 'monthly') {
      const mw = Number(s.monthlyWage) || 0;
      heroBlock = `
        <section class="m-punch-hero">
          <div class="m-punch-hero-top">
            <span class="m-punch-hero-lbl">固定月薪</span>
            ${modeChip('月薪 · 换模式/改价')}
          </div>
          <div class="m-punch-hero-num" id="mHeroNum">${heroMoney(mw, 2)}</div>
          <div class="m-punch-cap">${mw > 0 ? '无需每日打卡 · 收入簿登记请假及工作量' : '点右上按钮直接填月工资'}</div>
          ${proactivePillHtml(L)}
        </section>`;
      trackBlock = `<section class="m-daybar monthly">
        <canvas id="mPetWalker" class="m-pet-walker" width="192" height="208" data-act="pet" style="left:calc(100% - 58px)"></canvas>
        <div class="m-monthly-banner">
          <div>
            <strong>本期应发估算 ${wagePlain(mw + summary.totalExtra)}</strong>
            <small>固定月薪 ${wagePlain(mw)}${summary.totalExtra ? ` · 补贴/扣款 ${wagePlain(summary.totalExtra)}` : ''}</small>
          </div>
          <button type="button" class="m-pill-cta" data-act="quickpay">改月薪</button>
        </div>
      </section>`;
      actsBlock = `<div class="m-acts-row">
        <span class="m-acts-summary">需要请假折算？去<b>收入簿</b>精准扣薪</span>
        <div class="m-pill-group">
          <button type="button" class="m-glass-pill" data-act="payroll">收入簿</button>
          <button type="button" class="m-glass-pill" data-act="date" data-val="${todayKey}">${icon('note')}备注</button>
        </div>
      </div>`;
      perNum = wagePlain(mw + summary.totalExtra);
      perMeta = `固定月薪 · 补贴/扣款 ${wagePlain(summary.totalExtra)}`;
    } else {
      heroBlock = `
        <section class="m-punch-hero">
          <div class="m-punch-hero-top">
            <span class="m-punch-hero-lbl">今日已赚</span>
            ${modeChip(`日薪 ${wagePlain(s.fullDayWage)} · 切换`)}
          </div>
          <div class="m-punch-hero-num" id="mHeroNum">${heroMoney(L.earned, 3)}</div>
          <div class="m-punch-cap" id="mHeroCap">${esc(L.text)}</div>
          ${proactivePillHtml(L)}
        </section>`;
      trackBlock = `
        <section class="m-daybar">
          <canvas id="mPetWalker" class="m-pet-walker" width="192" height="208" data-act="pet" style="left:calc((100% - 50px) * ${L.dayProgress.toFixed(4)})"></canvas>
          <div class="m-track">
            ${segmentBtn('am', todayRec, { isToday: true, L })}
            ${segmentBtn('pm', todayRec, { isToday: true, L })}
          </div>
          <div class="m-ticks">
            <span>${fmtHM(L.startSec)}</span>
            <span>${fmtHM(L.midSec)}</span>
            <span>${fmtHM(L.endSec)}</span>
          </div>
        </section>`;
      actsBlock = `
        <div class="m-acts-row">
          <span class="m-acts-summary">当日工资 <b>${wagePlain(todayMetrics.grossPay)}</b>${extraTag}</span>
          <div class="m-pill-group">
            <button type="button" class="m-glass-pill" data-act="punch" data-val="full">${icon('bolt')}全天</button>
            <button type="button" class="m-glass-pill" data-act="punch" data-val="clear">${icon('undo')}撤销</button>
            <button type="button" class="m-glass-pill" data-act="date" data-val="${todayKey}">${icon('note')}备注</button>
          </div>
        </div>`;
      perNum = wagePlain(summary.totalGrossPay);
      perMeta = `出勤 ${summary.totalUnits} 天 · 全天 ${summary.fullDays} · 半天 ${summary.singleHalfCount}${summary.totalExtra ? ` · 补贴 ${wagePlain(summary.totalExtra)}` : ''}`;
    }

    return `
      ${heroBlock}
      ${trackBlock}
      ${actsBlock}

      <section class="m-period-card">
        <div class="m-per-top">
          <div>
            <div class="m-per-lbl">${month && calExpanded ? '本月应发' : '本期应发'} · ${rangeLabel(summaryRange)}</div>
            <div class="m-per-num">${perNum}</div>
            <div class="m-per-meta">${perMeta}</div>
          </div>
          <div class="m-pay-box">
            <small>${payday.getMonth() + 1}月${payday.getDate()}日发薪</small>
            ${payCountdown}
          </div>
        </div>
        <div class="m-divider"></div>
        ${calExpanded ? `<div class="m-cal-ctrl">
          <div class="m-seg2">
            <button type="button" class="${!month ? 'on' : ''}" data-act="calendar" data-val="cycle">计薪期</button>
            <button type="button" class="${month ? 'on' : ''}" data-act="calendar" data-val="month">自然月</button>
          </div>
          <div class="m-cal-arrows">
            <button type="button" data-act="shift" data-val="-1" aria-label="上一期">${icon('chevL')}</button>
            <span>${esc(rangeTitle)}</span>
            <button type="button" data-act="shift" data-val="1" aria-label="下一期">${icon('chevR')}</button>
            ${offset !== 0 ? btn('today', '今', 'm-text-btn') : ''}
          </div>
        </div>` : ''}
        <div class="m-wk-row">${['一', '二', '三', '四', '五', '六', '日'].map(c => `<span>${c}</span>`).join('')}</div>
        <div class="m-cap-grid">${cells.map(capsuleCell).join('')}</div>
        <button type="button" class="m-expand-btn" data-act="caltoggle">
          ${calExpanded ? '收起，只看本周' : '展开整月'} ${icon(calExpanded ? 'chevU' : 'chevD')}
        </button>
      </section>

      ${goalCardHtml(summaryRange, summary)}

      <div class="m-punch-hint">点任意一天可补卡、改补贴和备注</div>
    `;
  }

  const PET_FRAMES = { 0: 6, 1: 8, 2: 8, 3: 4, 4: 5, 6: 6, 7: 6 };

  function drawPetCanvas(canvas, row, frame) {
    if (!canvas) return;
    const img = getPetImg(attendance.settings.skin);
    const ctx = canvas.getContext('2d');
    const totalFrames = PET_FRAMES[row] || 6;
    ctx.clearRect(0, 0, 192, 208);
    if (img.complete && img.naturalWidth >= 192) {
      ctx.drawImage(img, (frame % totalFrames) * 192, row * 208, 192, 208, 0, 0, 192, 208);
    }
  }

  function tick(step = true) {
    if (!active || document.hidden) return;
    const waving = Date.now() < petWaveUntil;
    const fabCanvas = find('#mAgentCanvas');
    if (step) petFrame = waving ? (petFrame + 1) % 24 : 0;
    if (fabCanvas) drawPetCanvas(fabCanvas, waving ? 3 : 6, waving ? petFrame : 0);
    if (tab !== 1) return;
    const canvas = find('#mPetWalker');
    if (!canvas) return;
    const L = liveState();
    const payMode = attendance.settings.payMode || 'daily';
    if (payMode === 'daily') {
      if (L.structKey !== lastLiveKey && !sheet.open) {
        render();
        return;
      }
      const heroNum = find('#mHeroNum');
      if (heroNum) heroNum.innerHTML = heroMoney(L.earned, 3);
      const heroCap = find('#mHeroCap');
      if (heroCap) heroCap.textContent = L.text;
      canvas.style.left = `calc((100% - 50px) * ${L.dayProgress.toFixed(4)})`;
      const sAm = find('#mStrip-am');
      if (sAm) sAm.style.width = L.amPct.toFixed(2) + '%';
      const sPm = find('#mStrip-pm');
      if (sPm) sPm.style.width = L.pmPct.toFixed(2) + '%';
    }
    const row = waving ? 3 : 6;
    drawPetCanvas(canvas, row, waving ? petFrame : 0);
  }

  /* ==================== Tab 3: Profile & Character Theme Picker ==================== */
  function skinGridHtml(inSheet = false) {
    const cur = resolveSkin(attendance.settings.skin);
    return `<div class="m-skin-grid${inSheet ? ' in-sheet' : ''}">
      ${SKIN_ORDER.map(sk => {
        const th = SKIN_THEMES[sk];
        return `<button type="button" class="m-skin-card${sk === cur ? ' active' : ''}" data-act="skin" data-val="${sk}">
          <span class="m-skin-thumb" style="background-image:url('/pets/${sk}/wallpaper.jpg');background-position:${th.thumbPos}"></span>
          <span class="m-skin-info">
            <span class="m-skin-name">${esc(th.name)}</span>
            <span class="m-skin-tag"><i class="m-skin-dot" style="background:${th.accent}"></i>${esc(th.tag)}</span>
          </span>
        </button>`;
      }).join('')}
    </div>`;
  }

  function profile() {
    const data = bank.snapshot;
    const settings = attendance.settings;
    const row = (action, title, val = '', sub = '') => `
      <button type="button" class="m-list-row" data-act="${action}">
        <div>
          <span class="m-list-title">${esc(title)}</span>
          ${sub ? `<span class="m-list-sub">${esc(sub)}</span>` : ''}
        </div>
        <span class="m-list-val">${esc(val)}${icon('chevR')}</span>
      </button>`;

    return `
      ${window.salaryWorkspace ? `<div class="m-section-label">个人工作区</div>
        <div class="m-list-card">${row('account', window.salaryWorkspace.guest ? '体验账号' : '我的账号', '管理', window.salaryWorkspace.guest ? '退出体验并注册' : '登录与安全、记忆、导出和退出登录')}</div>` : ''}
      <div class="m-section-label">角色壁纸与联动配色</div>
      <div class="m-list-card">${skinGridHtml(false)}</div>

      <div class="m-section-label">薪资与周期</div>
      <div class="m-list-card">
        ${row('settings', '计薪方式与薪资', ({ daily: wagePlain(settings.fullDayWage) + '/天', per_session: '按次 · ' + sessionPresetsOf().length + '档', monthly: wagePlain(settings.monthlyWage || 0) + '/月' })[settings.payMode || 'daily'], `日薪 / 按次(几节课) / 固定月薪 · ${settings.cycleStartDay}日起算 · ${settings.payday}日发薪`)}
        ${window.salaryWorkspace ? row('payroll', '收入簿', '查看', '月薪请假 · 课时计件 · 收款核对') : ''}
        ${row('goalsheet', '储蓄目标', settings.goalEnabled ? (attendance.privacy ? '***' : '¥' + Math.round(settings.goalTarget || 5000)) : '已关闭', ({ net: '按银行净攒（收入-支出）', balance: '按银行卡余额', earned: '按考勤应发' })[settings.goalMode || 'net'])}
        ${!bank.snapshot.guest ? row('onboarding', '新手 3 步引导', '重看', '计薪方式与自动收信邮箱设置') : ''}
      </div>

      <div class="m-section-label">自动看账与提醒</div>
      <div class="m-list-card">
        ${data.iosProbe?.expires > Date.now() && /iPhone|iPad/.test(navigator.userAgent) ? `<a class="m-list-row" style="text-decoration:none" href="${esc(data.iosProbe.url)}" rel="noreferrer">
          <div><span class="m-list-title">添加银行快捷指令 · 联通测试</span>
          <span class="m-list-sub">iOS 27 · 添加后开启自动化，仅测试连接，不入账</span></div>
          <span class="m-list-val">添加${icon('chevR')}</span></a>` : ''}
        <div class="m-list-row">
          <div>
            <span class="m-list-title">${data.guest ? '模拟账本' : data.connected ? '招行邮件同步 · 已连接' : data.inboundEnabled && data.inboundAddress ? '招行自动收信 · 专属邮箱已就绪' : '招行邮件同步 · ' + (data.cached ? '离线' : '未连接')}</span>
            <span class="m-list-sub">${esc(data.guest ? '注册后可获取专属收信邮箱' : data.error || data.account || (data.inboundEnabled && data.inboundAddress ? data.inboundAddress : data.envManaged ? '服务端环境变量托管' : '请先绑定专属邮箱或 QQ 邮箱'))}${!data.guest && (data.lastInboundAt || data.lastCheck) ? ' · ' + money.localTime(data.lastInboundAt || data.lastCheck).slice(5, 16) : ''}</span>
          </div>
          ${data.guest ? '' : btn(data.connected ? 'sync' : 'mailSetup', data.connected ? '立即同步' : data.inboundEnabled && data.inboundAddress ? '复制地址' : '去绑定', 'm-text-btn')}
        </div>
        ${data.hosted && !data.guest ? row('mailSetup', '专属收信邮箱 / 自动转发', data.forwardConfirm ? '待确认!' : data.inboundAddress ? '一键跳转' : '管理', '一键打开 QQ/163/Gmail 设置规则与确认链接') : ''}
        ${row('budgetsheet', '预算管理', Number(settings.monthlyBudget) > 0 ? (attendance.privacy ? '***' : '¥' + Math.round(settings.monthlyBudget) + '/月') : '未设置', Object.keys(settings.categoryBudgets || {}).length ? `已设 ${Object.keys(settings.categoryBudgets).length} 项分类上限` : '总预算与餐饮/AI 等分类上限')}
        ${row('limit', '单笔大额提醒', bank.largeLimit() ? amountPlain(bank.largeLimit()) : '已关闭', '仅标记，不影响交易')}
        <button type="button" class="m-list-row" data-act="proactivetoggle">
          <div>
            <span class="m-list-title">桌宠主动提醒</span>
            <span class="m-list-sub">超预算、大额消费、发薪日、下班倒计时</span>
          </div>
          <span class="m-list-val">${settings.proactivePetEnabled !== false ? '已开启' : '已关闭'}${icon('chevR')}</span>
        </button>
      </div>

      <div class="m-section-label">数据与视图</div>
      <div class="m-list-card">
        ${row('csv', '导出当期考勤 CSV')}
        ${row('json', '导出考勤 JSON 备份')}
        ${row('desktop', '切换为桌面完整版')}
      </div>

      ${cloud ? btn('logout', '退出登录', 'm-logout-btn') : ''}
    `;
  }

  function render() {
    if (!active) return;
    lastDay = today();
    applySkinTheme();
    renderHeader();

    find('.m-tabbar').innerHTML = tabs.map((name, idx) =>
      `<button type="button" class="m-tab${tab === idx ? ' active' : ''}" data-act="tab" data-val="${idx}">${icon(name)}<span>${name}</span></button>`
    ).join('');

    const prevScroll = find('.filters')?.scrollLeft;
    area.innerHTML = [ledger, workplace, profile][tab]();
    if (unified) {
      find('.m-agent-fab').hidden = true;
      find('.m-tabbar').innerHTML = [['book','看账'],['attendance','打卡'],['ai','AI 伙伴'],['income','收入'],['me','我的']].map(([key,name]) =>
        '<button type="button" class="m-tab'+(key==='attendance'?' active':'')+'" data-act="section" data-val="'+key+'">'+icon(name)+'<span>'+name+'</span></button>').join('');
    } else if (window.salaryWorkspace && tab !== 2) {
      area.insertAdjacentHTML('afterbegin', '<button class="m-payroll-link" data-act="home"><strong>综合账本 · 记一笔</strong><b>›</b></button><button type="button" class="m-payroll-link" data-act="payroll"><span><strong>收入簿</strong><small>月薪请假 · 课时计件 · 核对到账</small></span><b>›</b></button>');
    }
    if (prevScroll && find('.filters')) find('.filters').scrollLeft = prevScroll;

    clearInterval(frameTimer);
    getPetImg(attendance.settings.skin);
    tick(false);
    frameTimer = setInterval(() => tick(true), 160);
  }

  /* ==================== Bottom Sheets ==================== */
  const options = (list, value) => list.map(([k, t]) => `<option value="${esc(k)}" ${k === value ? 'selected' : ''}>${esc(t)}</option>`).join('');

  function openSheet(title, content) {
    app.append(toast);
    sheet.innerHTML = `
      <div class="m-sheet-handle"></div>
      <div class="m-sheet-head">
        <h3 id="sheetTitle">${esc(title)}</h3>
        <button type="button" class="m-sheet-close" data-act="close" aria-label="关闭">${icon('close')}</button>
      </div>
      ${content}
    `;
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
  }

  function skinSheet() {
    openSheet(
      '切换角色与联动配色',
      `<p class="m-sheet-sub">选择任意角色，自动切换全屏壁纸、专属配色和 Q 版桌宠</p>${skinGridHtml(true)}`
    );
  }

  function periodSheet() {
    const curMonth = cycle(1, ledgerOffset);
    const curCycle = cycle(attendance.settings.cycleStartDay, ledgerOffset);
    const showNav = period === '本月' || period === '计薪期';
    const navLabel = period === '本月'
      ? `${curMonth.startDate.getFullYear()}年${curMonth.startDate.getMonth() + 1}月`
      : rangeLabel(curCycle);

    openSheet('选择看账范围', `
      <div class="m-period-grid">
        ${[
          ['本月', '按自然月', `${curMonth.startDate.getMonth() + 1}月整月`],
          ['计薪期', '按发薪周期', rangeLabel(curCycle)],
          ['今天', '只看今日', dateLabel(today())],
          ['全部', '全部已同步', '历史所有记录']
        ].map(([val, title, sub]) => `<button type="button" class="m-period-opt${period === val ? ' active' : ''}" data-act="period" data-val="${val}">
          <b>${title}</b><small>${esc(sub)}</small>
        </button>`).join('')}
      </div>
      ${showNav ? `<div class="m-month-nav">
        <button type="button" class="m-sheet-close" data-act="ledgershift" data-val="-1" aria-label="上一期">${icon('chevL')}</button>
        <span>${esc(navLabel)}</span>
        <button type="button" class="m-sheet-close" data-act="ledgershift" data-val="1" aria-label="下一期">${icon('chevR')}</button>
      </div>` : ''}
      ${ledgerOffset !== 0 && showNav ? btn('ledgernow', '回到当前周期', 'm-ghost-btn') : ''}
    `);
  }

  function dateSheet(key) {
    focusDay = key;
    const d = engine.parseDateKey(key);
    const rec = attendance.getDayRecord(key);
    const metrics = attendance.calcDayMetrics(rec);
    const lunar = engine.getLunarInfo(d);
    const dow = d.getDay();
    const dayType = lunar.statutory?.type === 'rest'
      ? (lunar.festival || '法定节假日')
      : lunar.statutory?.type === 'work'
        ? '调休补班'
        : (dow === 0 || dow === 6) ? '周末' : '工作日';

    sheetSign = rec.extraAmount < 0 ? -1 : 1;
    const daySpend = bank.summary(key)?.spent || 0;

    const extraSection = attendance.privacy
      ? '<p class="m-sheet-sub" style="margin-top:14px">显示金额后可编辑补贴与备注</p>'
      : `<form data-form="extra" data-key="${key}" style="margin-top:16px">
          <div class="m-form-group">
            <label class="m-form-label">工资补贴 / 扣款</label>
            <div class="m-extra-row">
              <div class="m-seg2">
                <button type="button" class="${sheetSign > 0 ? 'on' : ''}" data-act="sign" data-val="1">＋补贴</button>
                <button type="button" class="${sheetSign < 0 ? 'on' : ''}" data-act="sign" data-val="-1">－扣款</button>
              </div>
              <input class="m-input" type="number" name="extraAbs" min="0" step="0.01" placeholder="0" value="${rec.extraAmount ? Math.abs(rec.extraAmount) : ''}" style="flex:1">
            </div>
          </div>
          <div class="m-form-group">
            <label class="m-form-label">备注</label>
            <input class="m-input" type="text" name="note" maxlength="200" placeholder="加班补贴、调休、请假事由…" value="${esc(rec.note)}">
          </div>
          <button class="m-primary-btn" type="submit">保存补贴与备注</button>
        </form>`;

    const payMode = attendance.settings.payMode || 'daily';
    const dayActionHtml = payMode === 'per_session'
      ? `${sessionGridHtml(rec, key)}
         <div class="m-pill-group" style="margin-top:10px">
           <button type="button" class="m-glass-pill" data-act="clearsessions" data-val="${key}">${icon('undo')}清空这天</button>
         </div>`
      : `<div class="m-track">
           ${segmentBtn('am', rec, { small: true })}
           ${segmentBtn('pm', rec, { small: true })}
         </div>
         <div class="m-pill-group" style="margin-top:10px">
           <button type="button" class="m-glass-pill" data-act="punch" data-val="full">${icon('bolt')}全天</button>
           <button type="button" class="m-glass-pill" data-act="punch" data-val="clear">${icon('undo')}清空这天</button>
         </div>`;

    openSheet(
      `${dateLabel(key)}${key === today() ? ' · 今天' : ''}`,
      `<p class="m-sheet-sub">${lunar.fullText ? '农历' + esc(lunar.fullText) + ' · ' : ''}${esc(dayType)} · 当日收入 ${wagePlain(metrics.grossPay)}</p>
      ${unified && key > today() ? '<small>未来日期暂不能打卡</small>' : dayActionHtml}
      ${extraSection}
      <div class="m-sheet-footer-link">
        <span>这天银行支出 <b>${amountPlain(daySpend)}</b></span>
        ${btn('viewday', '去看账 ›', 'm-text-btn', key)}
      </div>`
    );
  }

  function budgetSheet() {
    const s = attendance.settings;
    const cb = s.categoryBudgets || {};
    const fields = BUDGET_CATS.map(key => `<div class="m-form-group">
      <label class="m-form-label">${esc(money.labels[key])}</label>
      <input class="m-input" type="number" name="cat_${key}" min="0" max="1000000" step="1" placeholder="不限" value="${cb[key] ? esc(cb[key]) : ''}">
    </div>`).join('');
    openSheet('预算管理', `<p class="m-sheet-sub">填 0 或留空表示不限制，达到 80% 预警，超出 100% 提醒（双端同步）</p>
      <form data-form="budget">
        <div class="m-form-group">
          <label class="m-form-label">每月总预算（元）</label>
          <input class="m-input" type="number" name="monthlyBudget" min="0" max="10000000" step="1" placeholder="例如 2000" value="${Number(s.monthlyBudget) > 0 ? esc(s.monthlyBudget) : ''}">
        </div>
        <div class="m-form-pair">${fields}</div>
        <button class="m-primary-btn" type="submit">保存预算</button>
      </form>`);
  }

  function goalSheet() {
    const s = attendance.settings;
    openSheet('储蓄目标设置', `<p class="m-sheet-sub">双端实时同步，默认按真实银行「净攒 = 收入 - 支出」计算</p>
      <form data-form="goal">
        <label class="m-check-row"><input type="checkbox" name="goalEnabled" ${s.goalEnabled ? 'checked' : ''}> 显示储蓄目标进度条</label>
        <div class="m-form-group"><label class="m-form-label">统计口径</label>
          <select class="m-select" name="goalMode">
            <option value="net" ${(s.goalMode || 'net') === 'net' ? 'selected' : ''}>按银行净攒（本期/本月 收入 − 支出）</option>
            <option value="balance" ${s.goalMode === 'balance' ? 'selected' : ''}>按银行卡余额（最近含余额通知）</option>
            <option value="earned" ${s.goalMode === 'earned' ? 'selected' : ''}>按考勤应发工资</option>
          </select>
        </div>
        <div class="m-form-group"><label class="m-form-label">目标名称</label>
          <input class="m-input" name="goalTitle" maxlength="30" required placeholder="例如：买新手机 / 旅行基金" value="${esc(s.goalTitle || '攒钱小目标')}">
        </div>
        <div class="m-form-group"><label class="m-form-label">目标金额（元）</label>
          <input class="m-input" type="number" name="goalTarget" min="1" step="1" required value="${esc(s.goalTarget || 5000)}">
        </div>
        <button class="m-primary-btn" type="submit">保存目标</button>
      </form>`);
  }

  function settingsSheet(compact = true) {
    const s = attendance.settings;
    const payMode = s.payMode || 'daily';
    const presets = sessionPresetsOf().slice(0, 4);
    const field = (key, title, type = 'number', attrs = 'min="0" step="0.01"') =>
      `<div class="m-form-group"><label class="m-form-label">${title}</label><input class="m-input" name="${key}" type="${type}" ${attrs} value="${esc(s[key] ?? '')}"></div>`;
    const rowHtml = (i, p = { label: '', amount: '' }, hidden = false) => `<div class="m-preset-row" data-prow="${i}" ${hidden ? 'hidden' : ''}>
      <input class="m-input" name="plabel_${i}" maxlength="12" placeholder="名称（如：单节课）" value="${esc(p.label)}">
      <input class="m-input" name="pamt_${i}" type="number" min="0" max="1000000" step="0.01" placeholder="元" value="${p.amount ? esc(p.amount) : ''}">
      <button type="button" class="m-preset-del" data-delrow="${i}" aria-label="删除此档">×</button>
    </div>`;
    const visibleCount = Math.max(1, presets.length);
    const presetRows = [0, 1, 2, 3].map(i => rowHtml(i, presets[i] || { label: '', amount: '' }, i >= visibleCount)).join('');
    openSheet(compact ? '切换工作方式与单价' : '计薪方式与薪资设置', `<form data-form="settings">
      <div class="m-form-group">
        <div class="m-seg3" role="radiogroup">
          ${[['daily', '按天日薪'], ['per_session', '按次/课时'], ['monthly', '固定月薪']].map(([v, t]) =>
            `<label class="m-seg3-opt"><input type="radio" name="payMode" value="${v}" ${payMode === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}
        </div>
      </div>
      <div id="mModeDaily" ${payMode === 'daily' ? '' : 'hidden'}>
        <div class="m-form-pair">${field('fullDayWage', '每天工资 (元)')}${field('halfDayWage', '半天工资 (元)')}</div>
        <label class="m-check-row"><input type="checkbox" name="autoHalfWage" ${s.autoHalfWage ? 'checked' : ''}> 半天自动按一半折算</label>
      </div>
      <div id="mModeSession" ${payMode === 'per_session' ? '' : 'hidden'}>
        <p class="m-sheet-sub" style="margin:2px 0 8px">直接改下方按钮的名称和金额，保存立刻生效：</p>
        <div id="mPresetList">${presetRows}</div>
        <button type="button" class="m-ghost-btn" id="mAddPresetBtn" ${visibleCount >= 4 ? 'hidden' : ''}>＋ 添加一个档位（最多 4 个）</button>
      </div>
      <div id="mModeMonthly" ${payMode === 'monthly' ? '' : 'hidden'}>
        ${field('monthlyWage', '每月固定工资 (元)', 'number', 'min="0" max="10000000" step="1"')}
      </div>
      <details class="m-more-cfg" ${compact ? '' : 'open'}>
        <summary>更多设置（上下班时间 / 发薪日 / 时区）</summary>
        <div class="m-more-cfg-body">
          <div class="m-form-pair">${field('workStartTime', '上班时间', 'time', '')}${field('workEndTime', '下班时间', 'time', '')}</div>
          <div class="m-form-group"><label class="m-form-label">计时时区</label><select class="m-select" name="timezoneMode">${document.getElementById('setTimezone').innerHTML}</select></div>
          <div class="m-form-pair">${field('cycleStartDay', '计薪起始日 (1–28)', 'number', 'min="1" max="28"')}${field('payday', '发薪日 (1–28)', 'number', 'min="1" max="28"')}</div>
        </div>
      </details>
      <button class="m-primary-btn" type="submit" style="margin-top:12px">保存</button>
    </form>`);
    const form = sheet.querySelector('form');
    const fields = form.elements;
    fields.timezoneMode.value = s.timezoneMode;
    const syncMode = () => {
      const m = fields.payMode.value;
      sheet.querySelector('#mModeDaily').hidden = m !== 'daily';
      sheet.querySelector('#mModeSession').hidden = m !== 'per_session';
      sheet.querySelector('#mModeMonthly').hidden = m !== 'monthly';
    };
    form.querySelectorAll('input[name="payMode"]').forEach(r => r.addEventListener('change', syncMode));
    const refreshAddBtn = () => {
      const rows = [...sheet.querySelectorAll('[data-prow]')];
      const shown = rows.filter(r => !r.hidden);
      const addBtn = sheet.querySelector('#mAddPresetBtn');
      if (addBtn) addBtn.hidden = shown.length >= 4;
      shown.forEach(r => {
        const del = r.querySelector('[data-delrow]');
        if (del) del.disabled = shown.length <= 1;
      });
    };
    sheet.querySelector('#mAddPresetBtn')?.addEventListener('click', () => {
      const next = [...sheet.querySelectorAll('[data-prow]')].find(r => r.hidden);
      if (!next) return;
      next.hidden = false;
      next.querySelector('input[type="text"], input:not([type])')?.focus();
      refreshAddBtn();
    });
    sheet.querySelectorAll('[data-delrow]').forEach(b => b.addEventListener('click', () => {
      const row = b.closest('[data-prow]');
      const shown = [...sheet.querySelectorAll('[data-prow]')].filter(r => !r.hidden);
      if (!row || shown.length <= 1) return;
      row.querySelectorAll('input').forEach(inp => { inp.value = ''; });
      row.hidden = true;
      refreshAddBtn();
    }));
    refreshAddBtn();
    const syncHalf = () => {
      fields.halfDayWage.readOnly = fields.autoHalfWage.checked;
      if (fields.autoHalfWage.checked && Number.isFinite(fields.fullDayWage.valueAsNumber)) {
        fields.halfDayWage.value = (fields.fullDayWage.valueAsNumber / 2).toFixed(2);
      }
    };
    fields.autoHalfWage.onchange = fields.fullDayWage.oninput = syncHalf;
    syncHalf();
  }

  function renderAgentMessages() {
    const box = sheet.querySelector('#mAgentMsgs');
    if (!box) return;
    if (!agentHistory.length) {
      box.innerHTML = `<div class="m-agent-empty">
        <p>我是你的薪动小助手，可以直接问我你的考勤、工资、预算和账本：</p>
        <div class="m-chip-grid">
          ${['本月花了多少钱？', '预算还剩多少？', '本月预计能拿多少工资？', '还有几笔待分类流水？'].map(q =>
            `<button type="button" class="m-chip-btn" data-act="agentquick" data-val="${esc(q)}">${esc(q)}</button>`).join('')}
        </div>
      </div>`;
      return;
    }
    box.innerHTML = agentHistory.map(m =>
      `<div class="m-agent-msg ${m.role}"><div>${esc(m.content)}</div></div>`
    ).join('') + (agentBusy ? '<div class="m-agent-msg assistant"><div>正在思考…</div></div>' : '');
    box.scrollTop = box.scrollHeight;
  }

  async function agentSheet() {
    if (agentEnabled === null) {
      try {
        const res = await (window.salaryWorkspace?.request || fetch)('/api/agent/status');
        agentEnabled = res.ok ? (await res.json()).enabled : false;
      } catch { agentEnabled = false; }
    }
    openSheet('AI 小助手', `
      ${agentEnabled === false ? '<p class="m-sheet-sub">AI 助手暂未配置服务 Key，请稍后再试。</p>' : ''}
      <div id="mAgentMsgs" class="m-agent-msgs"></div>
      <form data-form="agent" class="m-agent-form">
        <input class="m-input" name="message" maxlength="500" placeholder="问我：本月餐饮花了多少 / 预计工资…" autocomplete="off" ${agentEnabled === false ? 'disabled' : ''}>
        <button class="m-pill-cta" type="submit" ${agentEnabled === false || agentBusy ? 'disabled' : ''}>发送</button>
      </form>
    `);
    renderAgentMessages();
  }

  async function sendAgent(message) {
    const text = String(message || '').trim();
    if (!text || agentBusy) return;
    agentHistory.push({ role: 'user', content: text });
    agentBusy = true;
    renderAgentMessages();
    try {
      const res = await (window.salaryWorkspace?.request || fetch)('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history: agentHistory.slice(0, -1) })
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || '暂时无法回复');
      agentHistory.push({ role: 'assistant', content: data.reply });
    } catch (e) {
      agentHistory.push({ role: 'assistant', content: e.message || '网络波动，请稍后重试。' });
    } finally {
      agentBusy = false;
      renderAgentMessages();
    }
  }

  const picks = [
    'food:breakfast', 'food:lunch', 'food:dinner', 'food:delivery', 'food:drinks',
    'shopping:necessities', 'shopping:laundry', 'shopping:market', 'shopping:online',
    'shopping:haircut', 'transport:bus', 'transport:metro', 'transport:ride',
    'living:phone', 'ai:api', 'ai:sub'
  ];
  const quickGrid = action => picks.map(code => btn(action, esc(money.display(code).split(' / ')[1]), 'm-chip-btn', code)).join('');
  const lookup = id => bank.snapshot.entries.find(item => item.id === id);

  function origBox(item) {
    return `<div class="m-orig-box">
      <div class="m-orig-title">${esc([money.channelOf(item), item.label, item.merchant].filter(Boolean).join(' · ') || '待核对通知')}</div>
      <div class="m-orig-amt">${signedPlain(item)}</div>
      <div class="m-orig-meta">${esc([item.date, item.time, item.tail && '尾号 ' + item.tail].filter(Boolean).join(' · '))}</div>
      <div class="m-orig-meta">邮件收信 ${money.localTime(item.received).slice(0, 16)}</div>
    </div>`;
  }

  function advance() {
    while (index < queue.length) {
      const item = lookup(queue[index]);
      if (item && pending(item)) {
        editing = item;
        revision = bank.snapshot.revision;
        const choices = item.kind === 'transferIn'
          ? [['salary', '确认工资'], ['transfer', '本人转账'], ['income', '其他入账']].map(([c, t]) => btn('assign', t, 'm-chip-btn', c)).join('')
          : item.kind === 'pending'
            ? '<p class="m-sheet-sub" style="margin:8px 0">未识别通知，暂不计入收支。</p>'
            : quickGrid('assign');
        openSheet(
          `待处理 ${index + 1} / ${queue.length}`,
          `${origBox(item)}
          <div class="m-chip-grid">${choices}${btn('detail', item.kind === 'pending' ? '补充备注' : '更多分类…', 'm-chip-btn neutral')}</div>
          ${btn('skip', '先跳过这一笔', 'm-ghost-btn')}`
        );
        return;
      }
      index++;
    }
    sheet.close();
  }

  function editSheet(item) {
    editing = item;
    revision = bank.snapshot.revision;
    const selected = item.override?.split(':')[0] || 'auto';
    const groups = money.options(item).map(code => [code, money.display(code)]);
    openSheet('编辑流水', `${origBox(item)}
      <form data-form="edit">
        ${item.kind === 'debit' ? `<div class="m-chip-grid">${quickGrid('pick')}</div>` : ''}
        ${groups.length ? `<div class="m-form-pair">
          <div class="m-form-group"><label class="m-form-label">大类</label><select class="m-select" name="group">${options([['auto', '自动识别'], ...groups], selected)}</select></div>
          <div class="m-form-group"><label class="m-form-label">小类</label><select class="m-select" name="part"></select></div>
        </div>` : ''}
        ${money.merchantKey(item) ? `<div class="m-form-group"><label class="m-form-label">自动分类规则</label>
          <select class="m-select" name="rule">
            <option value="">只改这一笔</option>
            <option value="save_amount">记住同商户同金额</option>
            <option value="save">记住这个商户（任意金额）</option>
            <option value="forget_amount">删除同商户同金额规则</option>
            <option value="forget">删除该商户全部规则</option>
          </select></div>` : ''}
        <div class="m-form-group"><label class="m-form-label">自定义名称（选填）</label><input class="m-input" name="title" maxlength="48" placeholder="如：园区食堂、中转 API" value="${esc(item.title)}"></div>
        <div class="m-form-group"><label class="m-form-label">备注（选填）</label><textarea class="m-textarea" name="note" maxlength="240" placeholder="补充用途或说明">${esc(item.note)}</textarea></div>
        <button class="m-primary-btn" type="submit">保存修改</button>
        ${btn('restore', '恢复银行原记录', 'm-ghost-btn')}
      </form>`);
    const fields = sheet.querySelector('form').elements;
    if (fields.group) {
      fields.group.onchange = () => {
        const parts = money.subcategories[fields.group.value] || [];
        fields.part.innerHTML = options([['', '不细分'], ...parts.map(p => [p.code, p.label])], item.override);
        fields.part.disabled = !parts.length;
      };
      fields.group.onchange();
    }
  }

  let obMode = 'daily';
  function obSkipped() {
    try { return sessionStorage.getItem('salary_ob_skipped') === '1'; } catch { return false; }
  }
  function markObSkipped() {
    try { sessionStorage.setItem('salary_ob_skipped', '1'); } catch {}
  }
  function onboardingSheet(step = 1) {
    const s = attendance.settings;
    if (step === 1) {
      return openSheet('欢迎使用 · 第 1 / 3 步', `
        <div class="m-card" style="padding:14px;margin-bottom:12px;">
          <strong style="display:block;font-size:15px;margin-bottom:4px;">你需要用它「打卡算工资」吗？</strong>
          <small style="color:var(--muted);line-height:1.5;">不用担心，以后随时可以在「我的」里切换计薪方式。</small>
        </div>
        <button class="m-primary-btn" type="button" data-act="obstep" data-val="2">需要，帮我算工资</button>
        <button class="m-ghost-btn" type="button" data-act="obonlyledger" style="width:100%;margin-top:8px;">不用，我只看自动记账</button>
      `);
    }
    if (step === 2) {
      obMode = ['daily', 'per_session', 'monthly'].includes(s.payMode) ? s.payMode : 'daily';
      return openSheet('选择计薪方式 · 第 2 / 3 步', `
        <form data-form="onboarding">
          <div class="m-form-group">
            <label class="m-form-label">计薪方式（之后可在打卡页顶部随时切换）</label>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
              <button type="button" class="m-sub-pill ${obMode === 'daily' ? 'active' : ''}" data-act="obmode" data-val="daily">日薪打卡</button>
              <button type="button" class="m-sub-pill ${obMode === 'per_session' ? 'active' : ''}" data-act="obmode" data-val="per_session">计次打卡</button>
              <button type="button" class="m-sub-pill ${obMode === 'monthly' ? 'active' : ''}" data-act="obmode" data-val="monthly">固定月薪</button>
            </div>
          </div>
          <div class="m-form-group" id="obFieldDaily" ${obMode === 'daily' ? '' : 'hidden'}>
            <label class="m-form-label">每天工资（元/天，半天自动折半）</label>
            <input class="m-input" type="number" name="obFullDayWage" min="0" step="0.01" value="${esc(s.fullDayWage || 200)}">
          </div>
          <div class="m-form-group" id="obFieldSession" ${obMode === 'per_session' ? '' : 'hidden'}>
            <label class="m-form-label">每次 / 每节课金额（元）</label>
            <input class="m-input" type="number" name="obSessionAmount" min="0" step="0.01" value="${esc((s.sessionPresets?.[0]?.amount) || 40)}">
            <small style="color:var(--muted);display:block;margin-top:4px;">保存后会先帮你配好「记一次 / 记两次」快捷按钮，后续可点打卡页右上「设单价」增改最多 4 档。</small>
          </div>
          <div class="m-form-group" id="obFieldMonthly" ${obMode === 'monthly' ? '' : 'hidden'}>
            <label class="m-form-label">固定月薪（元/月）</label>
            <input class="m-input" type="number" name="obMonthlyWage" min="0" step="0.01" value="${esc(s.monthlyWage || 0)}">
          </div>
          <div class="m-ob-actions">
            <button type="button" class="m-ghost-btn" data-act="obstep" data-val="1">上一步</button>
            <button type="submit" class="m-primary-btn">下一步</button>
          </div>
        </form>
      `);
    }
    const addr = bank.snapshot.inboundEnabled && bank.snapshot.inboundAddress ? bank.snapshot.inboundAddress : '';
    return openSheet('自动收信邮箱 · 第 3 / 3 步', `
      <div class="m-card" style="padding:14px;margin-bottom:12px;">
        <strong style="display:block;font-size:15px;margin-bottom:6px;">免授权码开启招行自动记账</strong>
        <p style="margin:0 0 8px;font-size:13px;color:var(--muted);line-height:1.5;">不用改招行预留邮箱，只需在 QQ / 163 / Gmail 设置「把 95555@message.cmbchina.com 自动转发到下方地址」。</p>
        ${addr ? `<div style="padding:10px;border-radius:10px;background:rgba(8,107,86,.08);font-family:monospace;font-size:12.5px;word-break:break-all;margin-bottom:8px;">${esc(addr)}</div>
          <button type="button" class="m-primary-btn" data-act="copyinbound" data-val="${esc(addr)}">一键复制专属邮箱</button>` : `<button type="button" class="m-primary-btn" data-act="mailSetup">前往绑定邮箱</button>`}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
        <a class="m-ghost-btn" style="text-align:center;text-decoration:none;" href="https://mail.qq.com/" target="_blank" rel="noopener noreferrer">打开 QQ 邮箱</a>
        <a class="m-ghost-btn" style="text-align:center;text-decoration:none;" href="/guide" target="_blank" rel="noopener">看图文教程</a>
      </div>
      <button type="button" class="m-ghost-btn" style="width:100%;" data-act="obfinish">完成，开始使用</button>
    `);
  }

  /* ==================== API & Event Handlers ==================== */
  async function mailSave(action, body) {
    const result = await bank.request(action, { ...body, revision });
    if (!result?.saved) throw Error(result?.error || '未保存，请刷新后重试');
    if (!active || !sheet.open) return;
    render();
    if (queue.length) { index++; advance(); } else sheet.close();
  }

  async function api(route, payload) {
    const response = await (window.salaryWorkspace?.request || fetch)('/api/' + route, {
      cache: 'no-store',
      ...(payload ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {})
    });
    if (response.status === 401) location.replace('/login');
    if (!response.ok) throw Error('请求失败，请检查连接后重试');
    return response.json();
  }

  async function refresh(force = false) {
    const ticket = ++generation;
    const data = await api('state');
    if (!active || ticket !== generation) return;
    cloud = data.cloudAuth;
    const next = JSON.stringify([data.settings, data.records]);
    if (force || version !== next || lastDay !== today()) {
      if (!attendance.update(data)) throw Error('考勤缓存尚未同步，请稍后重试');
      version = next;
      render();
    }
  }

  async function write(route, payload) {
    if (!attendance.readyToWrite) throw Error('考勤缓存尚未同步，请稍后重试');
    generation++;
    await api(route, payload);
    await refresh(true);
  }

  async function saveDay(key, part, values = {}) {
    const latest = await api('state');
    if (!attendance.matches(key, latest.records[key])) {
      sheet.close();
      await refresh(true);
      throw Error('这天的考勤已变更，请核对后重试');
    }
    const rec = attendance.getDayRecord(key);
    if (part) attendance.changeShift(rec, part);
    if (unified && key !== today()) {
      for (const half of ['am','pm']) if (!latest.records[key]?.[half]) rec[half+'Time'] = '';
    }
    await write('day', { date: key, ...rec, ...values, ...(unified ? {expectedVersion:latest.records[key]?.updatedAt || ''} : {}), updatedAt: new Date().toISOString() });
  }

  async function guard(operation) {
    if (busy) return;
    busy = true;
    try { await operation(); }
    catch (error) { notify(error.message || '操作未完成'); }
    finally { busy = false; }
  }

  app.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target, values = Object.fromEntries(new FormData(form));
    guard(async () => {
      switch (form.dataset.form) {
        case 'extra': {
          const abs = Math.abs(Number(values.extraAbs) || 0);
          await saveDay(form.dataset.key, null, { extraAmount: abs ? sheetSign * abs : 0, note: values.note });
          break;
        }
        case 'agent': {
          const inp = form.elements.message;
          const msg = values.message;
          if (inp) inp.value = '';
          return sendAgent(msg);
        }
        case 'settings': {
          const payMode = values.payMode || 'daily';
          const sessionPresets = [];
          for (let i = 0; i < 4; i++) {
            const label = String(values['plabel_' + i] || '').trim();
            const amount = Number(values['pamt_' + i]);
            if (label && Number.isFinite(amount) && amount > 0) {
              sessionPresets.push({ id: 'p' + (sessionPresets.length + 1), label: label.slice(0, 12), amount: Math.round(amount * 100) / 100 });
            }
          }
          await write('settings', {
            payMode,
            fullDayWage: Number(values.fullDayWage) || 0,
            halfDayWage: Number(values.halfDayWage) || 0,
            monthlyWage: Math.max(0, Number(values.monthlyWage) || 0),
            ...(sessionPresets.length ? { sessionPresets } : {}),
            workStartTime: values.workStartTime,
            workEndTime: values.workEndTime,
            timezoneMode: values.timezoneMode,
            cycleStartDay: Number(values.cycleStartDay),
            payday: Number(values.payday),
            autoHalfWage: !!values.autoHalfWage,
            onboardingCompleted: true
          });
          break;
        }
        case 'onboarding': {
          const patch = { payMode: obMode, onboardingCompleted: true };
          if (obMode === 'daily') {
            const full = Math.max(0, Number(values.obFullDayWage) || 200);
            patch.fullDayWage = full;
            patch.halfDayWage = Math.round((full / 2) * 100) / 100;
            patch.autoHalfWage = true;
          } else if (obMode === 'per_session') {
            const amt = Math.max(1, Number(values.obSessionAmount) || 40);
            patch.sessionPresets = [
              { id: 'p1', label: '记一次', amount: amt },
              { id: 'p2', label: '记两次', amount: Math.round(amt * 200) / 100 }
            ];
          } else if (obMode === 'monthly') {
            patch.monthlyWage = Math.max(0, Number(values.obMonthlyWage) || 0);
          }
          await write('settings', patch);
          return onboardingSheet(3);
        }
        case 'budget': {
          const categoryBudgets = {};
          for (const key of BUDGET_CATS) {
            const val = Number(values['cat_' + key]);
            if (Number.isFinite(val) && val > 0) categoryBudgets[key] = Math.round(val * 100) / 100;
          }
          await write('settings', {
            monthlyBudget: Math.max(0, Number(values.monthlyBudget) || 0),
            categoryBudgets
          });
          break;
        }
        case 'goal':
          await write('settings', {
            goalEnabled: !!values.goalEnabled,
            goalMode: values.goalMode || 'net',
            goalTitle: String(values.goalTitle || '').trim() || '攒钱小目标',
            goalTarget: Math.max(1, Number(values.goalTarget) || 5000)
          });
          break;
        case 'limit':
          return mailSave('limit', { largeLimit: Math.round(Number(values.limit) * 100) });
        case 'edit':
          return mailSave('edit', {
            id: editing.id,
            title: values.title,
            note: values.note,
            category: values.part || values.group || 'auto',
            merchantAction: values.rule || undefined
          });
      }
      sheet.close();
      notify('已保存');
    });
  });

  function switchView(view) {
    const url = new URL(location.href);
    if (window.salaryWorkspace) url.searchParams.set('view', view);
    else try { localStorage.setItem('salary_view_pref', view); url.searchParams.delete('view'); }
    catch { url.searchParams.set('view', view); }
    location.replace(url.href);
  }

  back.onclick = () => switchView('mobile');
  sheet.onclose = () => { focusDay = null; queue = []; editing = null; app.append(toast); sheet.replaceChildren(); };

  app.addEventListener('input', event => {
    if (event.target.id !== 'mSearchInput') return;
    searchQuery = event.target.value;
    const pos = event.target.selectionStart;
    render();
    const inp = find('#mSearchInput');
    if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch {} }
  });

  app.addEventListener('click', event => {
    if (event.target === sheet && event.clientY < sheet.getBoundingClientRect().top) sheet.close();
    const target = event.target.closest('[data-act]');
    if (!target) return;
    const { act, val } = target.dataset;
    if (act === 'privacy') return attendance.togglePrivacyMode();
    if (act === 'close') return sheet.close();
    if (act === 'skinsheet') return skinSheet();
    if (act === 'periodsheet') return periodSheet();
    if (act === 'searchtoggle') {
      searchOpen = !searchOpen;
      if (!searchOpen) searchQuery = '';
      render();
      if (searchOpen) find('#mSearchInput')?.focus();
      return;
    }
    if (act === 'sign') {
      sheetSign = Number(val) < 0 ? -1 : 1;
      sheet.querySelectorAll('[data-act="sign"]').forEach(b => b.classList.toggle('on', Number(b.dataset.val) === sheetSign));
      return;
    }
    if (attendance.privacy && ['agentsheet', 'agentquick', 'quick', 'edit', 'triage', 'inlineassign', 'settings', 'opensettings', 'quickpay', 'budgetsheet', 'goalsheet', 'limit', 'csv', 'json'].includes(act)) {
      return notify('请先关闭隐私隐藏');
    }
    guard(async () => {
      switch (act) {
        case 'section':
          if (val === 'attendance') return scrollTo(0,0);
          if (attendance.privacy) return notify('请先退出隐私模式');
          return location.assign('/home?section='+val);
        case 'tab': tab = Number(val); scrollTo(0, 0); break;
        case 'mailTail': bank.selectTail(val); resetList(); break;
        case 'mailSetup': location.assign('/account#mail'); return;
        case 'sync': {
          if (bank.snapshot.guest) return notify('模拟账本不会连接真实邮箱');
          if (bank.snapshot.hosted && !bank.snapshot.connected) return location.assign('/account#mail');
          if (!bank.snapshot.connected) return notify('邮箱未连接');
          const p = bank.request('sync');
          renderHeader();
          const data = await p;
          notify(data && !data.error ? '已同步最新账本' : data?.error || '同步未完成，请稍后重试');
          return;
        }
        case 'punch': {
          const key = focusDay || today();
          const form = find('[data-form="extra"]');
          const draft = form && new FormData(form);
          await saveDay(key, val);
          if (sheet.open && focusDay) dateSheet(key);
          const updated = find('[data-form="extra"]');
          if (updated && draft) {
            for (const [name, value] of draft) {
              if (updated.elements[name]) updated.elements[name].value = value;
            }
          }
          if (!sheet.open) {
            const msg = val === 'full' ? '今天已记为全天' : val === 'clear' ? '已撤销今天的打卡' : (attendance.getDayRecord(key)[val] ? `${val === 'am' ? '上午' : '下午'}已打卡` : `已撤销${val === 'am' ? '上午' : '下午'}打卡`);
            notify(msg);
          }
          return;
        }
        case 'period': period = val; ledgerOffset = 0; resetList(); if (sheet.open) sheet.close(); break;
        case 'ledgershift': ledgerOffset += Number(val); resetList(); render(); return periodSheet();
        case 'ledgernow': ledgerOffset = 0; resetList(); render(); return periodSheet();
        case 'group': major = major === val ? '' : val; minor = ''; filter = '全部'; ledgerView = 'list'; limit = 40; break;
        case 'minor': minor = val; limit = 40; break;
        case 'catall': catAll = !catAll; break;
        case 'ledgerview': ledgerView = val; if (val === 'list') heatDay = ''; break;
        case 'heatday': heatDay = heatDay === val ? '' : val; break;
        case 'clearmajor': major = minor = ''; break;
        case 'clearheatday': heatDay = ''; break;
        case 'clearpickday': period = '本月'; day = ''; ledgerOffset = 0; resetList(); break;
        case 'clearsearch': searchQuery = ''; break;
        case 'ruletoggle': rememberRule = !rememberRule; break;
        case 'inlineskip': skippedIds.add(val); break;
        case 'inlineassign': {
          const [id, code] = val.split('|');
          const item = lookup(id);
          if (!item) return;
          const useRule = rememberRule && item.kind === 'debit' && Boolean(money.merchantKey(item));
          const rev = bank.snapshot.revision;
          const result = useRule
            ? await bank.request('edit', { id, category: code, title: item.title || '', note: item.note || '', merchantAction: 'save_amount', revision: rev })
            : await bank.request('category', { id, category: code, revision: rev });
          if (!result?.saved) throw Error(result?.error || '未保存，请刷新后重试');
          skippedIds.delete(id);
          render();
          notify(`已归为 ${money.display(code)}${useRule ? ' · 已记住同商户同金额' : ''}`);
          return;
        }
        case 'reset': resetList(); break;
        case 'filter': filter = val; limit = 40; break;
        case 'more': limit += 40; break;
        case 'triage':
        case 'quick':
          queue = val ? [val] : scopedItems().filter(pending).map(item => item.id);
          index = 0;
          return advance();
        case 'skip': index++; return advance();
        case 'assign': return mailSave('category', { id: editing.id, category: val });
        case 'edit': queue = []; return editSheet(lookup(val));
        case 'detail': return editSheet(editing);
        case 'pick':
        case 'restore': {
          const fields = sheet.querySelector('form').elements;
          if (fields.group) {
            fields.group.value = val ? val.split(':')[0] : 'auto';
            fields.group.onchange();
            fields.part.value = val;
          }
          if (!val) {
            fields.title.value = fields.note.value = '';
            if (fields.rule) fields.rule.value = '';
          }
          return;
        }
        case 'pet':
          petWaveUntil = Date.now() + 2200;
          petFrame = 0;
          tick(false);
          return notify(attendance.privacy ? '金额已隐藏' : bank.petText());
        case 'caltoggle':
          calExpanded = !calExpanded;
          if (!calExpanded) offset = 0;
          break;
        case 'shift': offset += Number(val); break;
        case 'today': offset = 0; break;
        case 'calendar': month = val === 'month'; offset = 0; break;
        case 'date': return dateSheet(val);
        case 'viewday':
          if (unified && attendance.privacy) return notify('请先退出隐私模式');
          if (unified) return location.assign('/home?section=book&day='+encodeURIComponent(val));
          sheet.close();
          day = val;
          period = '指定日';
          resetList();
          tab = 0;
          scrollTo(0, 0);
          break;
        case 'settings': return settingsSheet(false);
        case 'opensettings':
        case 'quickpay': return settingsSheet(true);
        case 'quickmode': {
          if (!['daily', 'per_session', 'monthly'].includes(val)) return;
          if ((attendance.settings.payMode || 'daily') === val) return;
          await write('settings', { payMode: val, onboardingCompleted: true });
          const hint = val === 'per_session'
            ? '已切换为计次打卡，点右上「设单价」可自定义档位'
            : val === 'monthly'
              ? '已切换为固定月薪'
              : '已切换为日薪打卡';
          notify(hint);
          return;
        }
        case 'agentsheet': return agentSheet();
        case 'agentquick': return sendAgent(val);
        case 'addsession': {
          const [key, idxStr] = val.split('|');
          const p = sessionPresetsOf()[Number(idxStr)];
          if (!p) return;
          const time = money.localTime(Date.now()).slice(11, 16);
          await write('day', { date: key || today(), addSession: { label: p.label, amount: p.amount, time } });
          if (sheet.open && focusDay) dateSheet(focusDay);
          notify(`已记 1 次：${p.label} +¥${p.amount}`);
          return;
        }
        case 'remsession': {
          const [key, id] = val.split('|');
          await write('day', { date: key || today(), removeSessionId: id });
          if (sheet.open && focusDay) dateSheet(focusDay);
          notify('已删除该条记录');
          return;
        }
        case 'clearsessions': {
          await write('day', { date: val || today(), clearSessions: true });
          if (sheet.open && focusDay) dateSheet(focusDay);
          notify('已清空当天记录');
          return;
        }
        case 'onboarding': return onboardingSheet(1);
        case 'obstep': return onboardingSheet(Number(val));
        case 'obonlyledger':
          await write('settings', { onboardingCompleted: true });
          if (unified) return location.assign('/home?section=book');
          tab = 0;
          render();
          return onboardingSheet(3);
        case 'obmode': {
          obMode = val;
          sheet.querySelectorAll('[data-act="obmode"]').forEach(b => b.classList.toggle('active', b.dataset.val === obMode));
          const fd = sheet.querySelector('#obFieldDaily'); if (fd) fd.hidden = obMode !== 'daily';
          const fs = sheet.querySelector('#obFieldSession'); if (fs) fs.hidden = obMode !== 'per_session';
          const fm = sheet.querySelector('#obFieldMonthly'); if (fm) fm.hidden = obMode !== 'monthly';
          return;
        }
        case 'copyinbound':
          try { await navigator.clipboard.writeText(val); notify('已复制专属收信邮箱'); }
          catch { notify('请长按复制：' + val); }
          return;
        case 'obfinish':
          markObSkipped();
          sheet.close();
          notify('设置完成，欢迎使用薪动账本！');
          return;
        case 'budgetsheet': return budgetSheet();
        case 'goalsheet': return goalSheet();
        case 'proactivetoggle': {
          const next = attendance.settings.proactivePetEnabled === false;
          await write('settings', { proactivePetEnabled: next });
          notify(next ? '已开启桌宠主动提醒' : '已关闭桌宠主动提醒');
          return;
        }
        case 'alertgo': {
          if (val === 'budget' && unified) return budgetSheet();
          if (val === 'ledger' && unified) return location.assign('/home?section=book');
          if (val === 'budget') { tab = 0; render(); return budgetSheet(); }
          if (val === 'payroll') return location.assign(attendance.privacy ? '/payroll?private=1' : '/payroll');
          if (val === 'ledger') { tab = 0; scrollTo(0, 0); break; }
          return;
        }
        case 'limit':
          revision = bank.snapshot.revision;
          return openSheet('单笔大额消费提醒', `<form data-form="limit">
            <div class="m-form-group"><label class="m-form-label">单笔达到（元，填 0 关闭提醒）</label>
            <input class="m-input" type="number" name="limit" required min="0" max="1000000" step="0.01" value="${bank.largeLimit() / 100}"></div>
            <button class="m-primary-btn" type="submit">保存提醒</button>
          </form>`);
        case 'skin': {
          const sk = resolveSkin(val);
          applySkinTheme(sk);
          await write('settings', { skin: sk });
          if (sheet.open) sheet.close();
          notify(`已切换为 ${SKIN_THEMES[sk].name} · ${SKIN_THEMES[sk].tag}`);
          return;
        }
        case 'csv': return attendance.exportCurrentCycleCSV(engine.getCycleAnchorForDate(now(), attendance.settings.cycleStartDay));
        case 'json': return attendance.exportAllBackupJSON();
        case 'desktop': return switchView('desktop');
        case 'account': return location.assign('/account');
        case 'home': if(!attendance.privacy)location.assign('/home');else notify('请先退出隐私模式'); return;
        case 'payroll': return location.assign(attendance.privacy ? '/payroll?private=1' : '/payroll');
        case 'logout': await api('auth/logout', {}); return location.replace('/login');
      }
      render();
    });
  });

  function activate() {
    let pref = new URLSearchParams(location.search).get('view');
    if (!['desktop', 'mobile'].includes(pref)) {
      if (!window.salaryWorkspace) try { pref = localStorage.getItem('salary_view_pref'); } catch {}
    }
    const enabled = unified || pref === 'mobile' || (pref !== 'desktop' && media.matches);
    back.hidden = enabled || !media.matches;
    if (active === enabled) return;
    active = enabled;
    document.documentElement.classList.toggle('is-mobile-ui', active);
    app.hidden = !active;
    if (!active) {
      clearInterval(frameTimer);
      sheet.close();
      area.replaceChildren();
      return;
    }
    document.getElementById('entryDialog').close();
    attendance.ready.then(async () => {
      render();
      await refresh(true);
      if (active && !attendance.settings.onboardingCompleted && !bank.snapshot.guest &&
          Object.keys(attendance.records || {}).length === 0 && !sheet.open && !obSkipped()) {
        onboardingSheet(1);
      }
    }).catch(error => notify(error.message));
  }

  function check() {
    if (!active || busy || document.hidden || sheet.open) return;
    refresh().catch(() => notify('未能刷新考勤'));
  }

  window.addEventListener('resize', activate);
  window.addEventListener('storage', activate);
  window.addEventListener('salaryprivacy', () => { sheet.close(); toast.hidden = true; render(); });
  window.addEventListener('ledgerchange', () => { if (active && version) render(); });
  window.addEventListener('mailstatus', () => { if (active) { renderHeader(); if (tab === 2) render(); } });
  document.addEventListener('visibilitychange', check);
  setInterval(check, 15000);
  activate();
})();
