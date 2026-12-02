(function () {
  const {
    setTimezoneMode,
    getBeijingNow,
    formatDateKey,
    parseDateKey,
    getLunarInfo,
    getMondayIndex,
    WEEKDAY_NAMES,
    WEEKDAY_SHORT,
    getCycleAnchorForDate,
    shiftAnchor,
    getCycleRange,
    buildCalendarGrid
  } = window.CalendarEngine;

  const LOCAL_MIRROR_KEY = 'salary_tracker_local_mirror_v4';
  const DIRTY_QUEUE_KEY = 'salary_tracker_dirty_queue_v4';

  const state = {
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
      mascotSlots: { all: '', sleep: '', work: '', rich: '' },
      customQuotes: { sleep: '', work: '', rich: '' },
      onboardingCompleted: true
    },
    templateMascots: {},
    mascotCacheBust: Date.now(),
    records: {},
    viewMode: 'cycle',
    cycleAnchor: { year: 2026, month: 11 },
    monthViewAnchor: { year: 2026, month: 11 },
    selectedDateKey: formatDateKey(getBeijingNow()),
    extraSign: 1,

    // 老板键脱敏模式 & 实时跳钱演示模式
    privacyMode: false,
    demoTickerActive: false,
    demoStartedAtMs: 0
  };

  let saveTimer = null;
  let pendingDayPayload = null;
  let hasSentCloseBeacon = false;
  let lastRenderedMascotSig = '';
  let spriteAnimTimer = null;
  let spriteFrameIdx = 0;
  let spriteInteractUntilMs = 0;
  let spriteInteractAction = 'wave';
  let spriteInteractQuote = '';
  let spriteInteractIdx = 0;
  let currentSpriteState = { skin: 'deepseek', phase: 'sleep' };
  const spriteImgCache = {};

  const INTERACT_QUOTES = [
    '👋 嗨！被你点到啦，今天也在元气满满搬砖中~',
    '✨ 摸摸头！每一秒都在悄悄变成小钱钱哦~',
    '🎉 嘿嘿，离发薪日又近了一步！继续冲！',
    '🥤 别太累啦，喝口水伸个懒腰，我陪你一起赚~'
  ];

  const PET_SKINS = ['deepseek', 'chatgpt', 'claude', 'gemini', 'kimi', 'qwen', 'glm'];

  const SPRITE_ROW_MAP = {
    idle: { row: 0, frames: 6, ms: 160 },
    walkRight: { row: 1, frames: 8, ms: 110 },
    walkLeft: { row: 2, frames: 8, ms: 110 },
    wave: { row: 3, frames: 4, ms: 150 },
    jump: { row: 4, frames: 5, ms: 140 },
    sleep: { row: 6, frames: 6, ms: 180 }, // waiting
    work: { row: 7, frames: 6, ms: 140 },  // work
    rich: { row: 4, frames: 5, ms: 140 }   // jump celebration
  };

  function normalizeSkinKey(skin) {
    const s = String(skin || 'deepseek').toLowerCase();
    const map = { whale: 'deepseek', cat: 'gemini', capy: 'claude', pixel: 'chatgpt', gpt: 'chatgpt' };
    const m = map[s] || s;
    return PET_SKINS.includes(m) ? m : 'deepseek';
  }

  const DEFAULT_BUBBLE_QUOTES = {
    deepseek: {
      sleep: '呼呼 Zzz... 今天还没打卡喂白饭，先休息不跳钱~',
      work: '边吃白饭边干活💦 努力赚回今日三餐路费中！',
      rich: '✨ 白饭钱已赚回！接下来每一秒都是纯赚！'
    },
    chatgpt: {
      sleep: '龙娘待机中... 打卡后开启今日算薪任务~',
      work: '全速运转中⚡ 正在为你赚回今天的餐交成本！',
      rich: '🐉 龙娘欢呼！今日花销已回本，每秒都在纯赚！'
    },
    claude: {
      sleep: '翻书休息中... 今天尚未打卡，暂不计费哦~',
      work: '认真核对每一分收入📚 正在冲刺今日回本线！',
      rich: '☀️ 今日饭钱已稳稳回本，现在每一秒都是净收益~'
    },
    gemini: {
      sleep: '喵呜~ 星星猫娘待机中，打卡后开始跳钱！',
      work: '猫爪哒哒哒✨ 正在努力赚回今天的餐交费~',
      rich: '🌟 星星闪耀！餐交已赚回，进入纯赚模式喵！'
    },
    kimi: {
      sleep: '月光安静陪伴中🌙 打卡后开始计算今日收入~',
      work: '长文速读搬砖中... 距离回本越来越近啦！',
      rich: '🌙 月亮少女庆祝！今日开销已回本，纯赚中~'
    },
    qwen: {
      sleep: '轻摇折扇休息中🪭 打卡后开启今日算薪~',
      work: '有条不紊干活中，稳步赚回今日三餐路费！',
      rich: '🪭 折扇轻展！今日餐交已回本，稳稳纯赚！'
    },
    glm: {
      sleep: '狐狸女仆闭目养神中🦊 打卡后开工~',
      work: '摇尾巴努力工作中💦 目标赚回今日餐交！',
      rich: '🦊 小狐狸欢呼！餐交已赚回，纯赚进行时！'
    }
  };

  function getSpriteImage(skin) {
    const sk = normalizeSkinKey(skin);
    if (spriteImgCache[sk]) return spriteImgCache[sk];
    const url = (state.templateMascots || {})[`pet_${sk}`] || `/pets/${sk}/spritesheet.png`;
    const img = new Image();
    img.src = url;
    spriteImgCache[sk] = img;
    return img;
  }

  function startSpriteLoopIfNeeded() {
    if (spriteAnimTimer) return;
    spriteAnimTimer = setInterval(() => {
      const canvas = document.getElementById('tickerSpriteCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const { skin, phase } = currentSpriteState;
      const img = getSpriteImage(skin);
      if (!img.complete || img.naturalWidth === 0) return;

      const isInteracting = Date.now() < spriteInteractUntilMs;
      const actionKey = isInteracting ? spriteInteractAction : (SPRITE_ROW_MAP[phase] ? phase : 'idle');
      const spec = SPRITE_ROW_MAP[actionKey] || SPRITE_ROW_MAP.idle;

      spriteFrameIdx = (spriteFrameIdx + 1) % spec.frames;
      const cellW = 192;
      const cellH = 208;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(
        img,
        spriteFrameIdx * cellW,
        spec.row * cellH,
        cellW,
        cellH,
        0,
        0,
        canvas.width,
        canvas.height
      );
    }, 145);
  }

  function getFallbackMascotSVG(skin, phase) {
    if (phase === 'boss') {
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="#475569" stroke="#94a3b8" stroke-width="2.5"/><path d="M32 20v12l8 5" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" fill="none"/></svg>`;
    }
    const sk = ['whale', 'cat', 'capy', 'pixel'].includes(skin) ? skin : 'whale';
    if (sk === 'cat') {
      const eyes = phase === 'sleep'
        ? `<path d="M21 32q3 3 6 0M37 32q3 3 6 0" stroke="#334155" stroke-width="2.2" fill="none"/>`
        : (phase === 'rich'
          ? `<rect x="19" y="27" width="11" height="6" rx="2" fill="#1e293b"/><rect x="34" y="27" width="11" height="6" rx="2" fill="#1e293b"/><line x1="30" y1="30" x2="34" y2="30" stroke="#1e293b" stroke-width="2"/>`
          : `<circle cx="24" cy="31" r="2.6" fill="#1e293b"/><circle cx="40" cy="31" r="2.6" fill="#1e293b"/>`);
      return `<svg viewBox="0 0 64 64"><polygon points="16,25 18,11 28,20" fill="#fff" stroke="#f43f5e" stroke-width="2"/><polygon points="48,25 46,11 36,20" fill="#fff" stroke="#f43f5e" stroke-width="2"/><ellipse cx="32" cy="35" rx="19" ry="15" fill="#fff" stroke="#fda4af" stroke-width="2"/>${eyes}<path d="M29 36q3 3 6 0" stroke="#f43f5e" stroke-width="2" fill="none"/></svg>`;
    }
    if (sk === 'capy') {
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="13" r="5" fill="#f97316"/><circle cx="20" cy="21" r="4" fill="#92400e"/><circle cx="44" cy="21" r="4" fill="#92400e"/><rect x="14" y="19" width="36" height="30" rx="14" fill="#b45309" stroke="#78350f" stroke-width="2"/><line x1="21" y1="29" x2="26" y2="29" stroke="#292524" stroke-width="2.5"/><line x1="38" y1="29" x2="43" y2="29" stroke="#292524" stroke-width="2.5"/></svg>`;
    }
    if (sk === 'pixel') {
      const glow = phase === 'rich' ? '#a3e635' : (phase === 'sleep' ? '#64748b' : '#22d3ee');
      const txt = phase === 'sleep' ? '--' : (phase === 'rich' ? '¥¥' : '^^');
      return `<svg viewBox="0 0 64 64"><rect x="29" y="8" width="6" height="8" fill="#a855f7"/><rect x="13" y="16" width="38" height="32" rx="6" fill="#1e1b4b" stroke="#a855f7" stroke-width="2.5"/><rect x="18" y="22" width="28" height="18" rx="3" fill="#09090b"/><text x="32" y="35" text-anchor="middle" font-family="monospace" font-size="12" font-weight="bold" fill="${glow}">${txt}</text></svg>`;
    }
    // default whale
    const crown = phase === 'rich' ? `<polygon points="22,13 26,5 32,11 38,5 42,13" fill="#fbbf24"/>` : '';
    const wEyes = phase === 'sleep'
      ? `<path d="M21 31q3 3 6 0M37 31q3 3 6 0" stroke="#0f172a" stroke-width="2.2" fill="none"/>`
      : `<circle cx="24" cy="30" r="2.8" fill="#0f172a"/><circle cx="39" cy="30" r="2.8" fill="#0f172a"/>`;
    return `<svg viewBox="0 0 64 64">${crown}<path d="M12 34c0-13 9-21 21-21s20 8 20 20c0 4 5 5 8 2 0 7-5 11-11 10-4 5-11 7-18 7-12 0-20-7-20-18z" fill="#38bdf8" stroke="#0284c7" stroke-width="2"/><path d="M16 38c4 8 24 8 29 1-6 2-22 2-29-1z" fill="#f0f9ff"/>${wEyes}</svg>`;
  }

  function resolveMascotDisplayUrl(skin, phase) {
    if (phase === 'boss') return '';
    const slots = state.settings.mascotSlots || {};
    if (slots[phase]) return `/api/mascot-image?slot=${phase}&v=${state.mascotCacheBust}`;
    if (slots.all) return `/api/mascot-image?slot=all&v=${state.mascotCacheBust}`;
    const sk = normalizeSkinKey(skin);
    const tmpl = state.templateMascots || {};
    if (tmpl[`${sk}_${phase}`]) return tmpl[`${sk}_${phase}`];
    if (tmpl[`${sk}_all`]) return tmpl[`${sk}_all`];
    return '';
  }

  function resolveSpeechQuote(skin, phase) {
    const sk = normalizeSkinKey(skin);
    const custom = state.settings.customQuotes || {};
    if (custom[phase] && custom[phase].trim()) return custom[phase].trim();
    return (DEFAULT_BUBBLE_QUOTES[sk] && DEFAULT_BUBBLE_QUOTES[sk][phase]) || '';
  }

  const els = {
    topDailyWageText: document.getElementById('topDailyWageText'),
    topWorkHoursText: document.getElementById('topWorkHoursText'),
    btnQuickWage: document.getElementById('btnQuickWage'),
    ruleSummaryText: document.getElementById('ruleSummaryText'),

    btnLaunchWidget: document.getElementById('btnLaunchWidget'),
    btnOpenSkinModal: document.getElementById('btnOpenSkinModal'),
    btnPrivacyToggle: document.getElementById('btnPrivacyToggle'),
    privacyIcon: document.getElementById('privacyIcon'),
    privacyBtnText: document.getElementById('privacyBtnText'),

    // 实时跳钱栏与攒钱目标
    liveTickerBar: document.getElementById('liveTickerBar'),
    btnTickerMascotClick: document.getElementById('btnTickerMascotClick'),
    tickerMascotStage: document.getElementById('tickerMascotStage'),
    tickerSpeechBubble: document.getElementById('tickerSpeechBubble'),
    liveStatusBadge: document.getElementById('liveStatusBadge'),
    liveEarnedCounter: document.getElementById('liveEarnedCounter'),
    liveRateHint: document.getElementById('liveRateHint'),
    breakevenPill: document.getElementById('breakevenPill'),
    btnToggleDemo: document.getElementById('btnToggleDemo'),
    goalBox: document.getElementById('goalBox'),
    goalTitleText: document.getElementById('goalTitleText'),
    goalSavedAmount: document.getElementById('goalSavedAmount'),
    goalTargetAmount: document.getElementById('goalTargetAmount'),
    goalPercentText: document.getElementById('goalPercentText'),
    goalProgressFill: document.getElementById('goalProgressFill'),
    btnEditGoal: document.getElementById('btnEditGoal'),

    cycleRangeTitle: document.getElementById('cycleRangeTitle'),
    cycleCurrentBadge: document.getElementById('cycleCurrentBadge'),
    btnPrevPeriod: document.getElementById('btnPrevPeriod'),
    btnNextPeriod: document.getElementById('btnNextPeriod'),
    btnJumpToday: document.getElementById('btnJumpToday'),
    viewBtnCycle: document.getElementById('viewBtnCycle'),
    viewBtnMonth: document.getElementById('viewBtnMonth'),

    kpiPunchedDaysCount: document.getElementById('kpiPunchedDaysCount'),
    kpiTotalDays: document.getElementById('kpiTotalDays'),
    kpiDaysBreakdown: document.getElementById('kpiDaysBreakdown'),
    kpiPaydayTitle: document.getElementById('kpiPaydayTitle'),
    kpiPaydayDateBadge: document.getElementById('kpiPaydayDateBadge'),
    kpiGrossSalary: document.getElementById('kpiGrossSalary'),
    kpiGrossBreakdown: document.getElementById('kpiGrossBreakdown'),
    kpiDailyDefaultBadge: document.getElementById('kpiDailyDefaultBadge'),
    kpiTotalExpense: document.getElementById('kpiTotalExpense'),
    kpiExpenseBreakdown: document.getElementById('kpiExpenseBreakdown'),
    kpiNetIncome: document.getElementById('kpiNetIncome'),
    kpiNetBreakdown: document.getElementById('kpiNetBreakdown'),

    calendarGrid: document.getElementById('calendarGrid'),

    editorBanner: document.getElementById('editorBanner'),
    editorModePill: document.getElementById('editorModePill'),
    selectedDateTitle: document.getElementById('selectedDateTitle'),
    selectedDateLunar: document.getElementById('selectedDateLunar'),
    btnEditorBackToday: document.getElementById('btnEditorBackToday'),

    dayWagePreview: document.getElementById('dayWagePreview'),
    btnPunchAM: document.getElementById('btnPunchAM'),
    btnPunchPM: document.getElementById('btnPunchPM'),
    amWageTag: document.getElementById('amWageTag'),
    pmWageTag: document.getElementById('pmWageTag'),
    amStatusText: document.getElementById('amStatusText'),
    pmStatusText: document.getElementById('pmStatusText'),
    btnPunchFullDay: document.getElementById('btnPunchFullDay'),
    fullWageBtnText: document.getElementById('fullWageBtnText'),
    btnClearPunchOnly: document.getElementById('btnClearPunchOnly'),

    btnApplyDefaultMeals: document.getElementById('btnApplyDefaultMeals'),
    dayMealTransportPreview: document.getElementById('dayMealTransportPreview'),
    inputBreakfast: document.getElementById('inputBreakfast'),
    inputLunch: document.getElementById('inputLunch'),
    inputDinner: document.getElementById('inputDinner'),
    inputTransport: document.getElementById('inputTransport'),
    hintBreakfast: document.getElementById('hintBreakfast'),
    hintLunch: document.getElementById('hintLunch'),
    hintDinner: document.getElementById('hintDinner'),
    hintTransport: document.getElementById('hintTransport'),
    chipDefaultTransport: document.getElementById('chipDefaultTransport'),

    btnSignPlus: document.getElementById('btnSignPlus'),
    btnSignMinus: document.getElementById('btnSignMinus'),
    inputExtraAbs: document.getElementById('inputExtraAbs'),
    inputNote: document.getElementById('inputNote'),

    dayNetPreview: document.getElementById('dayNetPreview'),
    dayTotalSpendHint: document.getElementById('dayTotalSpendHint'),
    saveIndicator: document.getElementById('saveIndicator'),
    btnResetDayAll: document.getElementById('btnResetDayAll'),

    // 快捷日薪弹窗
    quickWageModal: document.getElementById('quickWageModal'),
    quickWageForm: document.getElementById('quickWageForm'),
    qwFullWage: document.getElementById('qwFullWage'),
    qwAutoHalf: document.getElementById('qwAutoHalf'),
    qwHalfPreview: document.getElementById('qwHalfPreview'),
    qwCustomHalfWrap: document.getElementById('qwCustomHalfWrap'),
    qwHalfWage: document.getElementById('qwHalfWage'),
    qwWorkStart: document.getElementById('qwWorkStart'),
    qwWorkEnd: document.getElementById('qwWorkEnd'),
    qwTimezone: document.getElementById('qwTimezone'),
    presetWageGroup: document.getElementById('presetWageGroup'),

    // 目标弹窗
    goalModal: document.getElementById('goalModal'),
    goalForm: document.getElementById('goalForm'),
    goalEnableCheck: document.getElementById('goalEnableCheck'),
    goalTitleInput: document.getElementById('goalTitleInput'),
    goalTargetInput: document.getElementById('goalTargetInput'),

    // 新手引导弹窗
    onboardingModal: document.getElementById('onboardingModal'),
    onboardingForm: document.getElementById('onboardingForm'),
    obFullWage: document.getElementById('obFullWage'),
    obWorkStart: document.getElementById('obWorkStart'),
    obWorkEnd: document.getElementById('obWorkEnd'),
    obCycleDay: document.getElementById('obCycleDay'),
    obPayday: document.getElementById('obPayday'),
    obBreakfast: document.getElementById('obBreakfast'),
    obLunch: document.getElementById('obLunch'),
    obDinner: document.getElementById('obDinner'),
    obTransport: document.getElementById('obTransport'),
    obGoalTitle: document.getElementById('obGoalTitle'),
    obGoalTarget: document.getElementById('obGoalTarget'),

    // 账单与设置
    btnShowLedger: document.getElementById('btnShowLedger'),
    btnOpenDataDir: document.getElementById('btnOpenDataDir'),
    btnOpenSettings: document.getElementById('btnOpenSettings'),
    ledgerModal: document.getElementById('ledgerModal'),
    ledgerModalSubtitle: document.getElementById('ledgerModalSubtitle'),
    ledgerTableBody: document.getElementById('ledgerTableBody'),
    ledgerTableFoot: document.getElementById('ledgerTableFoot'),
    btnExportCSV: document.getElementById('btnExportCSV'),
    btnExportJSON: document.getElementById('btnExportJSON'),
    inputImportJSON: document.getElementById('inputImportJSON'),

    settingsModal: document.getElementById('settingsModal'),
    settingsForm: document.getElementById('settingsForm'),
    setHalfWage: document.getElementById('setHalfWage'),
    setFullWage: document.getElementById('setFullWage'),
    setWorkStart: document.getElementById('setWorkStart'),
    setWorkEnd: document.getElementById('setWorkEnd'),
    setTimezone: document.getElementById('setTimezone'),
    setDefaultBreakfast: document.getElementById('setDefaultBreakfast'),
    setDefaultLunch: document.getElementById('setDefaultLunch'),
    setDefaultDinner: document.getElementById('setDefaultDinner'),
    setDefaultTransport: document.getElementById('setDefaultTransport'),
    setCycleDay: document.getElementById('setCycleDay'),
    setPayday: document.getElementById('setPayday'),
    btnReopenOnboarding: document.getElementById('btnReopenOnboarding'),

    // 皮肤与人偶工坊弹窗
    skinModal: document.getElementById('skinModal'),
    skinThemeGrid: document.getElementById('skinThemeGrid'),
    skinWalkToggle: document.getElementById('skinWalkToggle'),
    skinBubbleToggle: document.getElementById('skinBubbleToggle'),
    quoteSleepInput: document.getElementById('quoteSleepInput'),
    quoteWorkInput: document.getElementById('quoteWorkInput'),
    quoteRichInput: document.getElementById('quoteRichInput'),
    btnSaveSkinQuotes: document.getElementById('btnSaveSkinQuotes')
  };

  function saveLocalMirror() {
    try {
      localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify({
        settings: state.settings,
        records: state.records
      }));
    } catch (_) {}
  }

  function loadDirtyQueue() {
    try {
      const raw = localStorage.getItem(DIRTY_QUEUE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveDirtyQueue(q) {
    try {
      if (!q || Object.keys(q).length === 0) localStorage.removeItem(DIRTY_QUEUE_KEY);
      else localStorage.setItem(DIRTY_QUEUE_KEY, JSON.stringify(q));
    } catch (_) {}
  }

  function markDateDirty(dateKey, recordOrNull) {
    const q = loadDirtyQueue();
    q[dateKey] = recordOrNull;
    saveDirtyQueue(q);
  }

  function clearDateDirty(dateKey, expectedUpdatedAt) {
    const q = loadDirtyQueue();
    if (!(dateKey in q)) return;
    const item = q[dateKey];
    if (item === null && expectedUpdatedAt === null) delete q[dateKey];
    else if (item && item.updatedAt === expectedUpdatedAt) delete q[dateKey];
    saveDirtyQueue(q);
  }

  async function flushDirtyQueueToServer() {
    const q = loadDirtyQueue();
    if (Object.keys(q).length === 0) return true;
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: q })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.records) state.records = data.records;
        saveDirtyQueue({});
        saveLocalMirror();
        setSaveStatus('✓ 本地实时保存', false);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function fmtMoney(num, withSign = false) {
    if (state.privacyMode) return withSign ? '***' : '¥***';
    const n = Math.round((Number(num) || 0) * 100) / 100;
    const absStr = Number.isInteger(n) ? String(Math.abs(n)) : Math.abs(n).toFixed(2).replace(/\.?0+$/, '');
    if (n < 0) return `-¥${absStr}`;
    if (withSign && n > 0) return `+¥${absStr}`;
    return `¥${absStr}`;
  }

  function fmtNum(num) {
    if (state.privacyMode) return '***';
    const n = Math.round((Number(num) || 0) * 100) / 100;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
  }

  function fmtNumRaw(num) {
    const n = Math.round((Number(num) || 0) * 100) / 100;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
  }

  function getNowHHMM() {
    const now = getBeijingNow();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  function formatCNDate(date) {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function parseHHMMToSeconds(hhmm, fallbackSec) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m) return fallbackSec;
    return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60;
  }

  function getDayRecord(dateKey) {
    const r = state.records[dateKey];
    if (!r) {
      return {
        am: false,
        pm: false,
        amTime: '',
        pmTime: '',
        breakfast: 0,
        lunch: 0,
        dinner: 0,
        transport: 0,
        breakfastManual: false,
        lunchManual: false,
        dinnerManual: false,
        transportManual: false,
        extraAmount: 0,
        note: '',
        updatedAt: ''
      };
    }
    return {
      am: Boolean(r.am),
      pm: Boolean(r.pm),
      amTime: r.amTime || '',
      pmTime: r.pmTime || '',
      breakfast: Number(r.breakfast) || 0,
      lunch: Number(r.lunch) || 0,
      dinner: Number(r.dinner) || 0,
      transport: Number(r.transport) || 0,
      breakfastManual: Boolean(r.breakfastManual),
      lunchManual: Boolean(r.lunchManual),
      dinnerManual: Boolean(r.dinnerManual),
      transportManual: Boolean(r.transportManual),
      extraAmount: Number(r.extraAmount) || 0,
      note: r.note || '',
      updatedAt: r.updatedAt || ''
    };
  }

  function isRecordEmpty(rec) {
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

  function calcDayMetrics(rec) {
    const { halfDayWage, fullDayWage } = state.settings;
    let units = 0;
    let attendanceWage = 0;
    if (rec.am && rec.pm) {
      units = 1;
      attendanceWage = fullDayWage;
    } else if (rec.am || rec.pm) {
      units = 0.5;
      attendanceWage = halfDayWage;
    }
    const breakfast = Number(rec.breakfast) || 0;
    const lunch = Number(rec.lunch) || 0;
    const dinner = Number(rec.dinner) || 0;
    const transport = Number(rec.transport) || 0;
    const extra = Number(rec.extraAmount) || 0;

    const totalExpense = breakfast + lunch + dinner + transport;
    const grossPay = attendanceWage + extra;
    const netRemain = grossPay - totalExpense;

    return {
      units,
      attendanceWage,
      breakfast,
      lunch,
      dinner,
      transport,
      totalExpense,
      extra,
      grossPay,
      netRemain
    };
  }

  function getPaydayForCycle(cycleRange, paydayNum = 5) {
    const end = cycleRange.endDate;
    return new Date(end.getFullYear(), end.getMonth() + 1, paydayNum);
  }

  function getCyclePaidOnMonth(year, monthZeroIndexed, cycleStartDay = 25) {
    const anchor = cycleStartDay <= 1
      ? { year: new Date(year, monthZeroIndexed - 1, 1).getFullYear(), month: new Date(year, monthZeroIndexed - 1, 1).getMonth() }
      : { year: new Date(year, monthZeroIndexed - 2, 1).getFullYear(), month: new Date(year, monthZeroIndexed - 2, 1).getMonth() };
    return getCycleRange(anchor, cycleStartDay);
  }

  function calcRangeSummary(daysArray) {
    let fullDays = 0;
    let singleHalfCount = 0;
    let totalUnits = 0;
    let attendanceDaysCount = 0;
    let totalAttendanceWage = 0;
    let totalExtra = 0;
    let totalBreakfast = 0;
    let totalLunch = 0;
    let totalDinner = 0;
    let totalTransport = 0;

    for (const d of daysArray) {
      const key = formatDateKey(d);
      if (!state.records[key]) continue;
      const rec = getDayRecord(key);
      const m = calcDayMetrics(rec);

      if (rec.am && rec.pm) {
        fullDays++;
        attendanceDaysCount++;
      } else if (rec.am || rec.pm) {
        singleHalfCount++;
        attendanceDaysCount++;
      }

      totalUnits += m.units;
      totalAttendanceWage += m.attendanceWage;
      totalExtra += m.extra;
      totalBreakfast += m.breakfast;
      totalLunch += m.lunch;
      totalDinner += m.dinner;
      totalTransport += m.transport;
    }

    const totalExpense = totalBreakfast + totalLunch + totalDinner + totalTransport;
    const totalGrossPay = totalAttendanceWage + totalExtra;
    const totalNetRemain = totalGrossPay - totalExpense;

    return {
      fullDays,
      singleHalfCount,
      totalUnits,
      attendanceDaysCount,
      totalAttendanceWage,
      totalExtra,
      totalBreakfast,
      totalLunch,
      totalDinner,
      totalTransport,
      totalExpense,
      totalGrossPay,
      totalNetRemain
    };
  }

  function calcAllTimeNetSaved() {
    let sumNet = 0;
    for (const key of Object.keys(state.records)) {
      const rec = getDayRecord(key);
      sumNet += calcDayMetrics(rec).netRemain;
    }
    return sumNet;
  }

  // --- 按秒实时计算今日搬砖收入（严格按打卡状态驱动：未打卡不跳钱，半天按对应半程跳钱） ---
  function updateLiveTicker() {
    const s = state.settings;
    const startSec = parseHHMMToSeconds(s.workStartTime, 9 * 3600);
    let endSec = parseHHMMToSeconds(s.workEndTime, 18 * 3600);
    if (endSec <= startSec) endSec = startSec + 8 * 3600;

    const spanSec = endSec - startSec;
    const midSec = startSec + spanSec / 2;
    const todayKey = formatDateKey(getBeijingNow());
    const todayRec = getDayRecord(todayKey);
    const hasPunch = todayRec.am || todayRec.pm;
    const defaultDailyCost = s.defaultBreakfast + s.defaultLunch + s.defaultDinner + s.defaultTransport;
    const todayCost = hasPunch ? calcDayMetrics(todayRec).totalExpense : defaultDailyCost;

    // 确定当日跳钱区间与上限（未打卡时仅用于演示预览计算基准）
    let targetWage = s.fullDayWage;
    let activeStartSec = startSec;
    let activeEndSec = endSec;
    if (todayRec.am && !todayRec.pm) {
      targetWage = s.halfDayWage;
      activeStartSec = startSec;
      activeEndSec = midSec;
    } else if (!todayRec.am && todayRec.pm) {
      targetWage = s.halfDayWage;
      activeStartSec = midSec;
      activeEndSec = endSec;
    }

    const activeSpanSec = Math.max(60, activeEndSec - activeStartSec);
    const ratePerSec = targetWage / activeSpanSec;
    const ratePerMin = ratePerSec * 60;

    const now = getBeijingNow();
    const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000;

    let earnedNow = 0;
    let statusText = '';
    let statusCls = 'live-status-badge';

    if (state.demoTickerActive) {
      const demoTarget = hasPunch ? targetWage : s.fullDayWage;
      const baseStart = Math.max(0, todayCost - 4.5);
      const elapsedSec = (Date.now() - state.demoStartedAtMs) / 1000;
      const demoSpan = Math.max(20, demoTarget - baseStart);
      earnedNow = baseStart + ((elapsedSec * 0.85) % (demoSpan + 5));
      if (earnedNow > demoTarget) earnedNow = demoTarget;
      statusText = '🎬 演示跳钱中';
      statusCls = 'live-status-badge demo';
    } else if (!hasPunch) {
      // 未打卡（休息 / 请假 / 待打卡）：严格保持 0 元不计算
      earnedNow = 0;
      statusText = '☕ 今日未打卡（请假/休息中）';
      statusCls = 'live-status-badge idle';
    } else if (nowSec < activeStartSec) {
      earnedNow = 0;
      const waitMin = Math.ceil((activeStartSec - nowSec) / 60);
      const shiftLabel = (!todayRec.am && todayRec.pm) ? '下午班' : '上班';
      statusText = `🌅 已打卡 · 距${shiftLabel} ${waitMin} 分钟`;
      statusCls = 'live-status-badge idle';
    } else if (nowSec >= activeEndSec) {
      earnedNow = targetWage;
      if (todayRec.am && !todayRec.pm && nowSec < endSec) {
        statusText = '✓ 上午半天已完成（打下午卡继续跳钱）';
      } else {
        statusText = '🌙 今日考勤时段已完成';
      }
      statusCls = 'live-status-badge idle';
    } else {
      earnedNow = Math.min(targetWage, Math.max(0, (nowSec - activeStartSec) * ratePerSec));
      const remainSec = Math.max(0, Math.floor(activeEndSec - nowSec));
      const rh = String(Math.floor(remainSec / 3600)).padStart(2, '0');
      const rm = String(Math.floor((remainSec % 3600) / 60)).padStart(2, '0');
      const rs = String(remainSec % 60).padStart(2, '0');
      const modePrefix = (todayRec.am && todayRec.pm)
        ? '全天搬砖中'
        : (todayRec.am ? '上午搬砖中' : '下午搬砖中');
      statusText = `⚡ ${modePrefix} · 剩余 ${rh}:${rm}:${rs}`;
    }

    els.liveStatusBadge.className = statusCls;
    els.liveStatusBadge.textContent = statusText;

    if (state.privacyMode) {
      els.liveEarnedCounter.textContent = '¥***.***';
      els.liveRateHint.textContent = '（金额已隐藏）';
      els.breakevenPill.className = 'breakeven-pill';
      els.breakevenPill.textContent = '🙈 隐私保护模式开启中（按 Alt+H 恢复）';
    } else if (!hasPunch && !state.demoTickerActive) {
      els.liveEarnedCounter.textContent = '¥0.000';
      els.liveRateHint.textContent = '（待打卡）';
      els.breakevenPill.className = 'breakeven-pill';
      els.breakevenPill.textContent = '📌 在右侧点击「上午 / 下午 / 全天打卡」后开始按秒计算今日工资';
    } else {
      els.liveEarnedCounter.textContent = `¥${earnedNow.toFixed(3)}`;
      els.liveRateHint.textContent = `（+¥${ratePerMin.toFixed(2)}/分钟）`;

      if (todayCost <= 0) {
        els.breakevenPill.className = 'breakeven-pill achieved';
        els.breakevenPill.textContent = `🔥 今日0花销，纯赚 +¥${earnedNow.toFixed(2)}！`;
      } else if (earnedNow >= todayCost) {
        const netNow = earnedNow - todayCost;
        els.breakevenPill.className = 'breakeven-pill achieved';
        els.breakevenPill.textContent = `🎉 今日餐交(¥${fmtNumRaw(todayCost)})已赚回！当前纯赚 +¥${netNow.toFixed(2)}`;
      } else {
        const diff = todayCost - earnedNow;
        els.breakevenPill.className = 'breakeven-pill';
        els.breakevenPill.textContent = `🍜 饭钱路费回本进度：¥${earnedNow.toFixed(2)} / ¥${fmtNumRaw(todayCost)}（还差 ¥${diff.toFixed(2)} 回本）`;
      }
    }

    // 同步伴生人偶动作与头顶气泡台词（优先自定义上传图 -> 其次 7 位 AI 娘 spritesheet.png）
    const activeSkin = normalizeSkinKey(s.skin);
    els.liveTickerBar.className = `live-ticker-bar skin-${activeSkin}`;

    let mascotPhase = 'sleep';
    if (state.privacyMode) {
      mascotPhase = 'boss';
    } else if (hasPunch || state.demoTickerActive) {
      mascotPhase = (todayCost <= 0 || earnedNow >= todayCost) ? 'rich' : 'work';
    }

    currentSpriteState = { skin: activeSkin, phase: mascotPhase };
    const customUrl = resolveMascotDisplayUrl(activeSkin, mascotPhase);
    const useSprite = !customUrl && mascotPhase !== 'boss';
    const sig = `${activeSkin}|${mascotPhase}|${customUrl}|${useSprite}`;

    if (sig !== lastRenderedMascotSig) {
      lastRenderedMascotSig = sig;
      if (customUrl) {
        els.tickerMascotStage.innerHTML = `<img src="${customUrl}" alt="mascot" />`;
      } else if (useSprite) {
        els.tickerMascotStage.innerHTML = `<canvas id="tickerSpriteCanvas" width="160" height="176"></canvas>`;
        startSpriteLoopIfNeeded();
      } else {
        els.tickerMascotStage.innerHTML = getFallbackMascotSVG(activeSkin, mascotPhase);
      }
    }

    if (state.privacyMode || s.showSpeechBubble === false) {
      els.tickerSpeechBubble.classList.add('hidden');
    } else if (Date.now() < spriteInteractUntilMs && spriteInteractQuote) {
      els.tickerSpeechBubble.textContent = spriteInteractQuote;
      els.tickerSpeechBubble.classList.remove('hidden');
    } else {
      const qTxt = resolveSpeechQuote(activeSkin, mascotPhase);
      if (qTxt) {
        els.tickerSpeechBubble.textContent = `💬 ${qTxt}`;
        els.tickerSpeechBubble.classList.remove('hidden');
      } else {
        els.tickerSpeechBubble.classList.add('hidden');
      }
    }

    // 更新攒钱小目标进度
    if (!s.goalEnabled) {
      els.goalBox.classList.add('hidden');
    } else {
      els.goalBox.classList.remove('hidden');
      const allNet = calcAllTimeNetSaved();
      const target = Math.max(1, Number(s.goalTarget) || 5000);
      const pct = Math.min(100, Math.max(0, (allNet / target) * 100));
      els.goalTitleText.textContent = `🎯 ${s.goalTitle || '攒钱小目标'}`;
      els.goalSavedAmount.textContent = state.privacyMode ? '¥***' : `¥${fmtNumRaw(allNet)}`;
      els.goalTargetAmount.textContent = state.privacyMode ? '¥***' : `¥${fmtNumRaw(target)}`;
      els.goalPercentText.textContent = `${pct.toFixed(1)}%`;
      els.goalProgressFill.style.width = `${pct}%`;
    }
  }

  function renderAll(skipEditorInputs = false) {
    const s = state.settings;
    const dailyDefaultSum = s.defaultBreakfast + s.defaultLunch + s.defaultDinner + s.defaultTransport;
    const endRuleDesc = s.cycleStartDay <= 1 ? '月末' : `次月${s.cycleStartDay - 1}日`;

    els.topDailyWageText.textContent = state.privacyMode
      ? '¥***/天'
      : `¥${fmtNumRaw(s.fullDayWage)}/天（半天¥${fmtNumRaw(s.halfDayWage)}）`;
    els.topWorkHoursText.textContent = `${s.workStartTime}-${s.workEndTime}`;

    els.ruleSummaryText.textContent =
      `计薪周期：每月${s.cycleStartDay}日 — ${endRuleDesc} · 每月${s.payday}号发工资 · 打卡默认：早¥${fmtNum(s.defaultBreakfast)} 午¥${fmtNum(s.defaultLunch)} 晚¥${fmtNum(s.defaultDinner)} 交通¥${fmtNum(s.defaultTransport)}（共¥${fmtNum(dailyDefaultSum)}/天）`;

    els.btnPrivacyToggle.classList.toggle('privacy-active', state.privacyMode);
    els.privacyIcon.textContent = state.privacyMode ? '🙈' : '👁';
    els.privacyBtnText.textContent = state.privacyMode ? '显示金额' : '隐藏金额';

    const today = getBeijingNow();
    const todayZero = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const currentAnchor = getCycleAnchorForDate(today, s.cycleStartDay);
    const activeCycle = getCycleRange(state.cycleAnchor, s.cycleStartDay);
    const isCurrentCycle =
      state.cycleAnchor.year === currentAnchor.year &&
      state.cycleAnchor.month === currentAnchor.month;

    if (state.viewMode === 'cycle') {
      els.cycleRangeTitle.textContent = `${formatCNDate(activeCycle.startDate)} — ${formatCNDate(activeCycle.endDate)}`;
      els.cycleCurrentBadge.textContent = isCurrentCycle ? '当前计薪期' : '历史/其他周期';
      els.cycleCurrentBadge.classList.toggle('history', !isCurrentCycle);
    } else {
      const mTitle = `${state.monthViewAnchor.year}年${state.monthViewAnchor.month + 1}月`;
      els.cycleRangeTitle.textContent = `${mTitle}（看板统计周期：${activeCycle.startDate.getMonth() + 1}.${activeCycle.startDate.getDate()} - ${activeCycle.endDate.getMonth() + 1}.${activeCycle.endDate.getDate()}）`;
      els.cycleCurrentBadge.textContent = '自然月视图';
      els.cycleCurrentBadge.classList.add('history');
    }

    els.viewBtnCycle.classList.toggle('active', state.viewMode === 'cycle');
    els.viewBtnMonth.classList.toggle('active', state.viewMode === 'month');

    const summary = calcRangeSummary(activeCycle.days);
    const paydayDate = getPaydayForCycle(activeCycle, s.payday);
    const diffDays = Math.round((paydayDate - todayZero) / 86400000);
    let paydayCountdown = '';
    if (diffDays > 0) paydayCountdown = `距发薪 ${diffDays} 天`;
    else if (diffDays === 0) paydayCountdown = '🎉 今天发薪';
    else paydayCountdown = '已过发薪日';

    els.kpiPunchedDaysCount.textContent = `${summary.attendanceDaysCount} 个出勤日`;
    els.kpiTotalDays.textContent = fmtNumRaw(summary.totalUnits);
    els.kpiDaysBreakdown.textContent = `全天 ${summary.fullDays} 天 · 单半天 ${summary.singleHalfCount} 次`;

    els.kpiPaydayTitle.textContent = `💰 ${s.payday}号会发工资（应发）`;
    els.kpiPaydayDateBadge.textContent = `${paydayDate.getMonth() + 1}月${paydayDate.getDate()}日发薪`;
    els.kpiGrossSalary.textContent = fmtMoney(summary.totalGrossPay);
    const extraLabel = state.privacyMode
      ? '***'
      : (summary.totalExtra >= 0 ? `+¥${fmtNumRaw(summary.totalExtra)}` : `-¥${fmtNumRaw(Math.abs(summary.totalExtra))}`);
    els.kpiGrossBreakdown.textContent = `考勤 ¥${fmtNum(summary.totalAttendanceWage)} · 加减 ${extraLabel} · ${paydayCountdown}`;

    els.kpiDailyDefaultBadge.textContent = `默认 ¥${fmtNum(dailyDefaultSum)}/上班日`;
    els.kpiTotalExpense.textContent = summary.totalExpense > 0 ? (state.privacyMode ? '-¥***' : `-${fmtMoney(summary.totalExpense)}`) : '¥0';
    els.kpiExpenseBreakdown.textContent =
      `早 ¥${fmtNum(summary.totalBreakfast)} · 午 ¥${fmtNum(summary.totalLunch)} · 晚 ¥${fmtNum(summary.totalDinner)} · 交通 ¥${fmtNum(summary.totalTransport)}`;

    els.kpiNetIncome.textContent = fmtMoney(summary.totalNetRemain);
    els.kpiNetBreakdown.textContent =
      `= ${s.payday}号发薪 ¥${fmtNum(summary.totalGrossPay)} − 当期花销 ¥${fmtNum(summary.totalExpense)}`;

    updateLiveTicker();
    renderCalendar(activeCycle);
    renderEditor(activeCycle, skipEditorInputs);
  }

  function renderCalendar(activeCycle) {
    let rangeStart;
    let rangeEnd;
    if (state.viewMode === 'cycle') {
      rangeStart = activeCycle.startDate;
      rangeEnd = activeCycle.endDate;
    } else {
      rangeStart = new Date(state.monthViewAnchor.year, state.monthViewAnchor.month, 1);
      rangeEnd = new Date(state.monthViewAnchor.year, state.monthViewAnchor.month + 1, 0);
    }

    const paydayNum = state.settings.payday || 5;
    const cells = buildCalendarGrid(rangeStart, rangeEnd, activeCycle.startKey, activeCycle.endKey);
    const htmlParts = [];

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const rec = state.records[c.dateKey] ? getDayRecord(c.dateKey) : null;
      const metrics = rec ? calcDayMetrics(rec) : null;
      const isPayday = c.day === paydayNum;

      const classes = ['day-cell'];
      if (!c.inViewRange) classes.push('outside-view');
      if (c.isToday) classes.push('is-today');
      if (isPayday) classes.push('is-payday');
      if (c.dateKey === state.selectedDateKey) classes.push('selected');
      if (rec) {
        if (rec.am && rec.pm) classes.push('punched-full');
        else if (rec.am || rec.pm) classes.push('punched-half');
      }

      const showMonthPrefix = c.day === 1 || i === 0;
      const monthPrefixHtml = showMonthPrefix ? `<span class="solar-month-prefix">${c.month}月</span>` : '';
      const solarClass = c.isWeekend ? 'solar-num weekend-text' : 'solar-num';

      const badges = [];
      if (c.isToday) badges.push('<span class="badge-today">今</span>');
      if (isPayday) badges.push('<i class="badge-mini payday">发薪</i>');
      if (c.lunar.statutory) {
        if (c.lunar.statutory.type === 'rest') badges.push('<i class="badge-mini rest">休</i>');
        else if (c.lunar.statutory.type === 'work') badges.push('<i class="badge-mini work">班</i>');
      }

      const lunarCls = c.lunar.festival ? 'lunar-text festival' : 'lunar-text';

      const midItems = [];
      if (isPayday) {
        const paidCycle = getCyclePaidOnMonth(c.year, c.month - 1, state.settings.cycleStartDay);
        const paidSummary = calcRangeSummary(paidCycle.days);
        if (paidSummary.totalGrossPay > 0) {
          midItems.push(`<div class="att-pill att-payday" title="发放 ${paidCycle.startKey} 至 ${paidCycle.endKey} 周期工资">💰 发¥${fmtNum(paidSummary.totalGrossPay)}</div>`);
        }
      }
      if (rec) {
        if (rec.am && rec.pm) {
          midItems.push(`<div class="att-pill att-full">✓ 全天 ¥${fmtNum(metrics.attendanceWage)}</div>`);
        } else if (rec.am) {
          midItems.push(`<div class="att-pill att-am">☀️ 上午 ¥${fmtNum(metrics.attendanceWage)}</div>`);
        } else if (rec.pm) {
          midItems.push(`<div class="att-pill att-pm">🌙 下午 ¥${fmtNum(metrics.attendanceWage)}</div>`);
        }
      }

      const bottomLeft = [];
      if (metrics && metrics.totalExpense > 0) {
        bottomLeft.push(`<span class="micro-exp">花¥${fmtNum(metrics.totalExpense)}</span>`);
      }
      if (metrics && metrics.extra !== 0) {
        const cls = metrics.extra > 0 ? 'micro-extra-pos' : 'micro-extra-neg';
        const sign = metrics.extra > 0 ? '+' : '-';
        bottomLeft.push(`<span class="${cls}">${sign}¥${fmtNum(Math.abs(metrics.extra))}</span>`);
      }
      const noteHtml = rec && rec.note
        ? `<span class="micro-note" title="${escapeHtml(rec.note)}">${escapeHtml(rec.note)}</span>`
        : '';

      htmlParts.push(`
        <div class="${classes.join(' ')}" data-date="${c.dateKey}">
          <div>
            <div class="day-top">
              <span class="${solarClass}">${monthPrefixHtml}${c.day}</span>
              <span class="day-badges">${badges.join('')}</span>
            </div>
            <div class="${lunarCls}">${escapeHtml(c.lunar.shortDisplay || '')}</div>
          </div>
          <div class="day-mid">${midItems.join('')}</div>
          <div class="day-bottom">
            <span>${bottomLeft.join(' ')}</span>
            ${noteHtml}
          </div>
        </div>
      `);
    }

    els.calendarGrid.innerHTML = htmlParts.join('');
  }

  function updateFieldHint(el, isManual, defaultVal) {
    if (isManual) {
      el.textContent = '已手动改';
      el.classList.add('manual');
    } else {
      el.textContent = `默认¥${fmtNum(defaultVal)}`;
      el.classList.remove('manual');
    }
  }

  function renderEditor(activeCycle, skipInputs = false) {
    const selDate = parseDateKey(state.selectedDateKey);
    const todayKey = formatDateKey(getBeijingNow());
    const isToday = state.selectedDateKey === todayKey;
    const lunar = getLunarInfo(selDate);
    const weekday = WEEKDAY_NAMES[getMondayIndex(selDate)];
    const inActive = state.selectedDateKey >= activeCycle.startKey && state.selectedDateKey <= activeCycle.endKey;

    els.editorBanner.classList.toggle('revision-mode', !isToday);
    els.editorModePill.className = isToday ? 'mode-pill mode-today' : 'mode-pill mode-revision';
    els.editorModePill.textContent = isToday ? '📍 今日打卡与餐交' : '✏️ 考勤与餐费修订模式';
    els.btnEditorBackToday.classList.toggle('hidden', isToday);

    els.selectedDateTitle.textContent = `${selDate.getMonth() + 1}月${selDate.getDate()}日 ${weekday}`;
    const festivalNote = lunar.festival ? ` · ${lunar.festival}` : '';
    const cycleBelongNote = inActive ? '属于当前周期' : '非当前看板周期';
    els.selectedDateLunar.textContent = `${selDate.getFullYear()}年 · 农历${lunar.fullText}${festivalNote} · ${cycleBelongNote}`;

    const rec = getDayRecord(state.selectedDateKey);
    const metrics = calcDayMetrics(rec);
    const s = state.settings;

    els.amWageTag.textContent = `+¥${fmtNum(s.halfDayWage)}`;
    els.pmWageTag.textContent = `+¥${fmtNum(s.halfDayWage)}`;
    els.fullWageBtnText.textContent = `¥${fmtNum(s.fullDayWage)}`;
    els.chipDefaultTransport.dataset.val = String(s.defaultTransport);
    els.chipDefaultTransport.textContent = fmtNumRaw(s.defaultTransport);

    els.btnPunchAM.classList.toggle('active', rec.am);
    els.btnPunchPM.classList.toggle('active', rec.pm);
    els.amStatusText.textContent = rec.am
      ? `✓ 已打卡${rec.amTime ? ' · ' + rec.amTime : ''}`
      : '点击打上午卡';
    els.pmStatusText.textContent = rec.pm
      ? `✓ 已打卡${rec.pmTime ? ' · ' + rec.pmTime : ''}`
      : '点击打下午卡';

    els.dayWagePreview.textContent = `当日考勤：${fmtMoney(metrics.attendanceWage)}`;
    els.dayMealTransportPreview.textContent = `花销：${fmtMoney(metrics.totalExpense)}`;
    els.dayNetPreview.textContent = fmtMoney(metrics.netRemain);
    els.dayNetPreview.style.color = metrics.netRemain < 0 ? '#e11d48' : '#059669';
    els.dayTotalSpendHint.textContent = `（工资 ¥${fmtNum(metrics.grossPay)} − 花销 ¥${fmtNum(metrics.totalExpense)}）`;

    updateFieldHint(els.hintBreakfast, rec.breakfastManual, s.defaultBreakfast);
    updateFieldHint(els.hintLunch, rec.lunchManual, s.defaultLunch);
    updateFieldHint(els.hintDinner, rec.dinnerManual, s.defaultDinner);
    updateFieldHint(els.hintTransport, rec.transportManual, s.defaultTransport);

    if (!skipInputs) {
      els.inputBreakfast.value = rec.breakfast ? rec.breakfast : (rec.breakfastManual ? '0' : '');
      els.inputLunch.value = rec.lunch ? rec.lunch : (rec.lunchManual ? '0' : '');
      els.inputDinner.value = rec.dinner ? rec.dinner : (rec.dinnerManual ? '0' : '');
      els.inputTransport.value = rec.transport ? rec.transport : (rec.transportManual ? '0' : '');

      if (rec.extraAmount < 0) state.extraSign = -1;
      else if (rec.extraAmount > 0) state.extraSign = 1;
      updateExtraSignButtons();
      els.inputExtraAbs.value = rec.extraAmount ? Math.abs(rec.extraAmount) : '';
      els.inputNote.value = rec.note || '';
    }

    highlightMatchingChips('breakfast', rec.breakfast, rec.breakfastManual);
    highlightMatchingChips('lunch', rec.lunch, rec.lunchManual);
    highlightMatchingChips('dinner', rec.dinner, rec.dinnerManual);
    highlightMatchingChips('transport', rec.transport, rec.transportManual);
  }

  function updateExtraSignButtons() {
    els.btnSignPlus.classList.toggle('active-plus', state.extraSign === 1);
    els.btnSignMinus.classList.toggle('active-minus', state.extraSign === -1);
  }

  function highlightMatchingChips(targetName, val, isManual) {
    const group = document.querySelector(`.quick-chips[data-target="${targetName}"]`);
    if (!group) return;
    const numVal = Number(val) || 0;
    const rawRec = state.records[state.selectedDateKey];
    group.querySelectorAll('.chip').forEach((btn) => {
      const chipVal = Number(btn.dataset.val);
      const isZeroExplicit = chipVal === 0 && rawRec && isManual && numVal === 0;
      const isSelected = (chipVal > 0 && chipVal === numVal) || isZeroExplicit;
      btn.classList.toggle('selected', Boolean(isSelected));
    });
  }

  function setSaveStatus(text, warning = false) {
    els.saveIndicator.textContent = text;
    els.saveIndicator.style.color = warning ? '#d97706' : '#059669';
  }

  async function persistDay(dateKey, recordObj, immediate = false) {
    const nowIso = new Date().toISOString();
    const nextObj = { ...recordObj, updatedAt: nowIso };
    const empty = isRecordEmpty(nextObj);

    if (empty) {
      delete state.records[dateKey];
      markDateDirty(dateKey, null);
    } else {
      state.records[dateKey] = nextObj;
      markDateDirty(dateKey, nextObj);
    }
    saveLocalMirror();

    const payload = { date: dateKey, clear: empty, ...nextObj };
    pendingDayPayload = payload;

    const doSend = async () => {
      pendingDayPayload = null;
      try {
        const res = await fetch('/api/day', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        clearDateDirty(dateKey, empty ? null : nowIso);
        setSaveStatus('✓ 已实时保存到本地', false);
      } catch (_) {
        setSaveStatus('✓ 已存缓存(待写盘)', true);
      }
    };

    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }

    if (immediate) {
      await doSend();
    } else {
      setSaveStatus('✓ 保存中...', false);
      saveTimer = setTimeout(doSend, 80);
    }
  }

  async function saveSettingsToServer(patch) {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    });
    if (res.ok) {
      const data = await res.json();
      state.settings = data.settings;
      setTimezoneMode(state.settings.timezoneMode || 'UTC+8');
      saveLocalMirror();
      state.cycleAnchor = getCycleAnchorForDate(parseDateKey(state.selectedDateKey), state.settings.cycleStartDay);
      renderAll(false);
    }
  }

  function applyPunchChange(mutator) {
    const dateKey = state.selectedDateKey;
    const rec = getDayRecord(dateKey);
    const hadPunchBefore = rec.am || rec.pm;

    mutator(rec);

    const hasPunchNow = rec.am || rec.pm;
    const s = state.settings;

    if (!hadPunchBefore && hasPunchNow) {
      if (!rec.breakfastManual) rec.breakfast = s.defaultBreakfast;
      if (!rec.lunchManual) rec.lunch = s.defaultLunch;
      if (!rec.dinnerManual) rec.dinner = s.defaultDinner;
      if (!rec.transportManual) rec.transport = s.defaultTransport;
    } else if (!hasPunchNow) {
      if (!rec.breakfastManual) rec.breakfast = 0;
      if (!rec.lunchManual) rec.lunch = 0;
      if (!rec.dinnerManual) rec.dinner = 0;
      if (!rec.transportManual) rec.transport = 0;
    }

    persistDay(dateKey, rec, true);
    renderAll(false);
  }

  function handleFieldInput(changedField) {
    const dateKey = state.selectedDateKey;
    const rec = getDayRecord(dateKey);
    const hasPunch = rec.am || rec.pm;
    const s = state.settings;

    function applyManualInput(inputEl, fieldName, manualFlag, defaultVal) {
      if (changedField !== fieldName) return;
      const raw = inputEl.value.trim();
      if (raw === '') {
        rec[manualFlag] = false;
        rec[fieldName] = hasPunch ? defaultVal : 0;
      } else {
        rec[manualFlag] = true;
        rec[fieldName] = Math.max(0, Number(raw) || 0);
      }
    }

    applyManualInput(els.inputBreakfast, 'breakfast', 'breakfastManual', s.defaultBreakfast);
    applyManualInput(els.inputLunch, 'lunch', 'lunchManual', s.defaultLunch);
    applyManualInput(els.inputDinner, 'dinner', 'dinnerManual', s.defaultDinner);
    applyManualInput(els.inputTransport, 'transport', 'transportManual', s.defaultTransport);

    const extraAbs = Math.max(0, Number(els.inputExtraAbs.value) || 0);
    rec.extraAmount = extraAbs === 0 ? 0 : extraAbs * state.extraSign;
    rec.note = els.inputNote.value;

    persistDay(dateKey, rec, false);
    renderAll(true);
  }

  function selectDate(dateKey, syncCycle = false) {
    state.selectedDateKey = dateKey;
    if (syncCycle) {
      const d = parseDateKey(dateKey);
      state.cycleAnchor = getCycleAnchorForDate(d, state.settings.cycleStartDay);
      state.monthViewAnchor = { year: d.getFullYear(), month: d.getMonth() };
    }
    renderAll(false);
  }

  function jumpToToday() {
    const now = getBeijingNow();
    const todayKey = formatDateKey(now);
    state.cycleAnchor = getCycleAnchorForDate(now, state.settings.cycleStartDay);
    state.monthViewAnchor = { year: now.getFullYear(), month: now.getMonth() };
    state.selectedDateKey = todayKey;
    renderAll(false);
  }

  function togglePrivacyMode() {
    state.privacyMode = !state.privacyMode;
    renderAll(true);
  }

  function openQuickWageModal() {
    const s = state.settings;
    els.qwFullWage.value = s.fullDayWage;
    els.qwAutoHalf.checked = Boolean(s.autoHalfWage);
    els.qwHalfWage.value = s.halfDayWage;
    els.qwHalfPreview.textContent = `¥${fmtNumRaw(s.fullDayWage / 2)}`;
    els.qwCustomHalfWrap.classList.toggle('hidden', Boolean(s.autoHalfWage));
    els.qwWorkStart.value = s.workStartTime || '09:00';
    els.qwWorkEnd.value = s.workEndTime || '18:00';
    els.qwTimezone.value = s.timezoneMode || 'UTC+8';
    els.quickWageModal.classList.remove('hidden');
  }

  function renderSkinStudioModal() {
    const s = state.settings;
    const activeSkin = normalizeSkinKey(s.skin);
    els.skinThemeGrid.querySelectorAll('.skin-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.skin === activeSkin);
    });

    const slots = s.mascotSlots || {};
    const icons = { all: '🌟', sleep: '☕', work: '💦', rich: '🎉' };
    for (const slot of ['all', 'sleep', 'work', 'rich']) {
      const box = document.getElementById(`slotPreview_${slot}`);
      if (!box) continue;
      if (slots[slot]) {
        box.innerHTML = `<img src="/api/mascot-image?slot=${slot}&v=${state.mascotCacheBust}" alt="${slot}" />`;
      } else {
        box.innerHTML = `<span>${icons[slot]}</span>`;
      }
    }

    els.skinWalkToggle.checked = s.petWalkEnabled !== false;
    els.skinBubbleToggle.checked = s.showSpeechBubble !== false;
    const cq = s.customQuotes || {};
    els.quoteSleepInput.value = cq.sleep || '';
    els.quoteWorkInput.value = cq.work || '';
    els.quoteRichInput.value = cq.rich || '';
  }

  function openSkinModal() {
    renderSkinStudioModal();
    els.skinModal.classList.remove('hidden');
  }

  function openOnboardingModal() {
    const s = state.settings;
    els.obFullWage.value = s.fullDayWage;
    els.obWorkStart.value = s.workStartTime || '09:00';
    els.obWorkEnd.value = s.workEndTime || '18:00';
    els.obCycleDay.value = s.cycleStartDay;
    els.obPayday.value = s.payday || 5;
    els.obBreakfast.value = s.defaultBreakfast;
    els.obLunch.value = s.defaultLunch;
    els.obDinner.value = s.defaultDinner;
    els.obTransport.value = s.defaultTransport;
    els.obGoalTitle.value = s.goalTitle || '攒钱小目标';
    els.obGoalTarget.value = s.goalTarget || 5000;
    els.onboardingModal.classList.remove('hidden');
  }

  function openLedgerModal() {
    const activeCycle = getCycleRange(state.cycleAnchor, state.settings.cycleStartDay);
    const paydayDate = getPaydayForCycle(activeCycle, state.settings.payday || 5);
    els.ledgerModalSubtitle.textContent =
      `统计周期：${formatCNDate(activeCycle.startDate)} — ${formatCNDate(activeCycle.endDate)}（预计 ${formatCNDate(paydayDate)} 发工资）`;

    const rowsHtml = [];
    for (const d of activeCycle.days) {
      const key = formatDateKey(d);
      if (!state.records[key]) continue;
      const rec = getDayRecord(key);
      const m = calcDayMetrics(rec);
      const wk = WEEKDAY_SHORT[getMondayIndex(d)];

      rowsHtml.push(`
        <tr>
          <td>${key}</td>
          <td>${wk}</td>
          <td>${rec.am ? '✓ 已打' : '-'}</td>
          <td>${rec.pm ? '✓ 已打' : '-'}</td>
          <td>${fmtNumRaw(m.units)} 天</td>
          <td style="font-weight:700;color:#1d4ed8">¥${fmtNum(m.grossPay)}</td>
          <td>${m.breakfast ? '¥' + fmtNum(m.breakfast) : '-'}</td>
          <td>${m.lunch ? '¥' + fmtNum(m.lunch) : '-'}</td>
          <td>${m.dinner ? '¥' + fmtNum(m.dinner) : '-'}</td>
          <td>${m.transport ? '¥' + fmtNum(m.transport) : '-'}</td>
          <td class="text-rose">-¥${fmtNum(m.totalExpense)}</td>
          <td style="font-weight:700;color:${m.netRemain < 0 ? '#e11d48' : '#059669'}">${fmtMoney(m.netRemain)}</td>
          <td style="text-align:left;max-width:150px">${escapeHtml(rec.note || '')}</td>
        </tr>
      `);
    }

    els.ledgerTableBody.innerHTML = rowsHtml.length > 0
      ? rowsHtml.join('')
      : `<tr><td colspan="13" style="padding:28px;color:#94a3b8">该计薪周期暂无打卡记录</td></tr>`;

    const s = calcRangeSummary(activeCycle.days);
    els.ledgerTableFoot.innerHTML = `
      <tr>
        <td colspan="4">周期合计（${paydayDate.getMonth() + 1}月${paydayDate.getDate()}日应发：¥${fmtNum(s.totalGrossPay)}）</td>
        <td>${fmtNumRaw(s.totalUnits)} 天</td>
        <td style="color:#1d4ed8">¥${fmtNum(s.totalGrossPay)}</td>
        <td>¥${fmtNum(s.totalBreakfast)}</td>
        <td>¥${fmtNum(s.totalLunch)}</td>
        <td>¥${fmtNum(s.totalDinner)}</td>
        <td>¥${fmtNum(s.totalTransport)}</td>
        <td class="text-rose">-¥${fmtNum(s.totalExpense)}</td>
        <td>${fmtMoney(s.totalNetRemain)}</td>
        <td></td>
      </tr>
    `;

    els.ledgerModal.classList.remove('hidden');
  }

  function exportCurrentCycleCSV() {
    const activeCycle = getCycleRange(state.cycleAnchor, state.settings.cycleStartDay);
    const paydayDate = getPaydayForCycle(activeCycle, state.settings.payday || 5);
    const s = calcRangeSummary(activeCycle.days);
    const headers = [
      '日期', '星期', '农历', '上午打卡', '下午打卡', '出勤天数',
      '考勤工资(元)', '工资补贴扣款(元)', '应发工资(元)',
      '早餐(元)', '午餐(元)', '晚餐(元)', '交通费(元)', '当日总花销(元)',
      '扣花销净剩(元)', '备注'
    ];
    const lines = [headers.join(',')];

    for (const d of activeCycle.days) {
      const key = formatDateKey(d);
      if (!state.records[key]) continue;
      const rec = getDayRecord(key);
      const m = calcDayMetrics(rec);
      const wk = WEEKDAY_NAMES[getMondayIndex(d)];
      const lunar = getLunarInfo(d);

      lines.push([
        key, wk, lunar.fullText,
        rec.am ? '是' : '否', rec.pm ? '是' : '否',
        fmtNumRaw(m.units), fmtNumRaw(m.attendanceWage), fmtNumRaw(m.extra), fmtNumRaw(m.grossPay),
        fmtNumRaw(m.breakfast), fmtNumRaw(m.lunch), fmtNumRaw(m.dinner), fmtNumRaw(m.transport),
        fmtNumRaw(m.totalExpense), fmtNumRaw(m.netRemain),
        `"${String(rec.note || '').replace(/"/g, '""')}"`
      ].join(','));
    }

    lines.push([
      `周期合计(${formatDateKey(paydayDate)}发薪)`,
      `${activeCycle.startKey}至${activeCycle.endKey}`, '',
      `全天${s.fullDays}天`, `单半天${s.singleHalfCount}次`,
      fmtNumRaw(s.totalUnits), fmtNumRaw(s.totalAttendanceWage), fmtNumRaw(s.totalExtra), fmtNumRaw(s.totalGrossPay),
      fmtNumRaw(s.totalBreakfast), fmtNumRaw(s.totalLunch), fmtNumRaw(s.totalDinner), fmtNumRaw(s.totalTransport),
      fmtNumRaw(s.totalExpense), fmtNumRaw(s.totalNetRemain), ''
    ].join(','));

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `工资考勤明细_${activeCycle.startKey}_至_${activeCycle.endKey}.csv`);
  }

  function exportAllBackupJSON() {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      records: state.records
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    triggerDownload(blob, `考勤算薪备份_${formatDateKey(getBeijingNow())}.json`);
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bindEvents() {
    // 顶部快捷日薪设置入口
    els.btnQuickWage.addEventListener('click', openQuickWageModal);

    els.qwFullWage.addEventListener('input', () => {
      const full = Number(els.qwFullWage.value) || 0;
      els.qwHalfPreview.textContent = `¥${fmtNumRaw(full / 2)}`;
      if (els.qwAutoHalf.checked) {
        els.qwHalfWage.value = Math.round((full / 2) * 100) / 100;
      }
    });

    els.qwAutoHalf.addEventListener('change', () => {
      const auto = els.qwAutoHalf.checked;
      els.qwCustomHalfWrap.classList.toggle('hidden', auto);
      if (auto) {
        const full = Number(els.qwFullWage.value) || 0;
        els.qwHalfWage.value = Math.round((full / 2) * 100) / 100;
      }
    });

    els.presetWageGroup.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-wage]');
      if (!chip) return;
      const w = Number(chip.dataset.wage) || 200;
      els.qwFullWage.value = w;
      els.qwHalfPreview.textContent = `¥${fmtNumRaw(w / 2)}`;
      if (els.qwAutoHalf.checked) els.qwHalfWage.value = w / 2;
    });

    els.quickWageForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const full = Number(els.qwFullWage.value) || 0;
      const autoHalf = els.qwAutoHalf.checked;
      await saveSettingsToServer({
        fullDayWage: full,
        autoHalfWage: autoHalf,
        halfDayWage: autoHalf ? full / 2 : (Number(els.qwHalfWage.value) || 0),
        workStartTime: els.qwWorkStart.value || '09:00',
        workEndTime: els.qwWorkEnd.value || '18:00',
        timezoneMode: els.qwTimezone.value || 'UTC+8'
      });
      els.quickWageModal.classList.add('hidden');
    });

    // 开启原生无边框桌面悬浮小条
    els.btnLaunchWidget.addEventListener('click', async () => {
      const res = await fetch('/api/launch-widget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demo: state.demoTickerActive })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || '无法打开桌面悬浮条');
      }
    });

    // 皮肤与人偶配置中心交互（点击小人偶招手互动，点击配置按钮打开弹窗）
    els.btnOpenSkinModal.addEventListener('click', openSkinModal);
    els.btnTickerMascotClick.addEventListener('click', (e) => {
      if (e.target.closest('#tickerMascotStage')) {
        spriteInteractIdx = (spriteInteractIdx + 1) % INTERACT_QUOTES.length;
        spriteInteractAction = (spriteInteractIdx % 2 === 0) ? 'wave' : 'jump';
        spriteInteractQuote = INTERACT_QUOTES[spriteInteractIdx];
        spriteInteractUntilMs = Date.now() + 2200;
        spriteFrameIdx = 0;
        updateLiveTicker();
        return;
      }
      openSkinModal();
    });

    els.skinThemeGrid.addEventListener('click', async (e) => {
      const card = e.target.closest('.skin-card');
      if (!card) return;
      await saveSettingsToServer({ skin: card.dataset.skin });
      renderSkinStudioModal();
    });

    document.querySelectorAll('[data-upload-slot]').forEach((input) => {
      input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const slot = input.dataset.uploadSlot;
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          const res = await fetch('/api/upload-mascot', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slot, dataUrl })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || '上传失败');
          state.settings = data.settings;
          state.mascotCacheBust = Date.now();
          lastRenderedMascotSig = '';
          saveLocalMirror();
          renderSkinStudioModal();
          renderAll(true);
        } catch (err) {
          alert(err.message || '图片上传失败');
        } finally {
          e.target.value = '';
        }
      });
    });

    document.querySelectorAll('[data-clear-slot]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slot = btn.dataset.clearSlot;
        const res = await fetch('/api/upload-mascot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slot, clear: true })
        });
        if (res.ok) {
          const data = await res.json();
          state.settings = data.settings;
          state.mascotCacheBust = Date.now();
          lastRenderedMascotSig = '';
          saveLocalMirror();
          renderSkinStudioModal();
          renderAll(true);
        }
      });
    });

    els.btnSaveSkinQuotes.addEventListener('click', async () => {
      await saveSettingsToServer({
        petWalkEnabled: els.skinWalkToggle.checked,
        showSpeechBubble: els.skinBubbleToggle.checked,
        customQuotes: {
          sleep: els.quoteSleepInput.value.trim(),
          work: els.quoteWorkInput.value.trim(),
          rich: els.quoteRichInput.value.trim()
        }
      });
      els.skinModal.classList.add('hidden');
    });

    // 老板键（按钮 + Alt+H 快捷键）
    els.btnPrivacyToggle.addEventListener('click', togglePrivacyMode);
    window.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        togglePrivacyMode();
      }
    });

    // 演示跳钱开关
    els.btnToggleDemo.addEventListener('click', () => {
      state.demoTickerActive = !state.demoTickerActive;
      state.demoStartedAtMs = Date.now();
      els.btnToggleDemo.classList.toggle('active', state.demoTickerActive);
      els.btnToggleDemo.textContent = state.demoTickerActive ? '⏹ 退出演示' : '▶ 演示跳钱';
      updateLiveTicker();
    });

    // 攒钱目标设置
    els.btnEditGoal.addEventListener('click', () => {
      els.goalEnableCheck.checked = Boolean(state.settings.goalEnabled);
      els.goalTitleInput.value = state.settings.goalTitle || '攒钱小目标';
      els.goalTargetInput.value = state.settings.goalTarget || 5000;
      els.goalModal.classList.remove('hidden');
    });

    els.goalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveSettingsToServer({
        goalEnabled: els.goalEnableCheck.checked,
        goalTitle: els.goalTitleInput.value.trim() || '攒钱小目标',
        goalTarget: Math.max(1, Number(els.goalTargetInput.value) || 5000)
      });
      els.goalModal.classList.add('hidden');
    });

    // 首次打开引导向导
    els.onboardingForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const full = Number(els.obFullWage.value) || 200;
      await saveSettingsToServer({
        fullDayWage: full,
        halfDayWage: Math.round((full / 2) * 100) / 100,
        autoHalfWage: true,
        workStartTime: els.obWorkStart.value || '09:00',
        workEndTime: els.obWorkEnd.value || '18:00',
        cycleStartDay: Math.min(28, Math.max(1, parseInt(els.obCycleDay.value, 10) || 25)),
        payday: Math.min(28, Math.max(1, parseInt(els.obPayday.value, 10) || 5)),
        defaultBreakfast: Number(els.obBreakfast.value) || 0,
        defaultLunch: Number(els.obLunch.value) || 0,
        defaultDinner: Number(els.obDinner.value) || 0,
        defaultTransport: Number(els.obTransport.value) || 0,
        goalTitle: els.obGoalTitle.value.trim() || '攒钱小目标',
        goalTarget: Math.max(1, Number(els.obGoalTarget.value) || 5000),
        goalEnabled: true,
        onboardingCompleted: true
      });
      els.onboardingModal.classList.add('hidden');
    });

    els.btnReopenOnboarding.addEventListener('click', () => {
      els.settingsModal.classList.add('hidden');
      openOnboardingModal();
    });

    // 日历与打卡交互
    els.calendarGrid.addEventListener('click', (e) => {
      const cell = e.target.closest('.day-cell');
      if (!cell) return;
      selectDate(cell.dataset.date, false);
    });

    els.btnPrevPeriod.addEventListener('click', () => {
      if (state.viewMode === 'cycle') state.cycleAnchor = shiftAnchor(state.cycleAnchor, -1);
      else {
        state.monthViewAnchor = shiftAnchor(state.monthViewAnchor, -1);
        state.cycleAnchor = shiftAnchor(state.cycleAnchor, -1);
      }
      renderAll(false);
    });

    els.btnNextPeriod.addEventListener('click', () => {
      if (state.viewMode === 'cycle') state.cycleAnchor = shiftAnchor(state.cycleAnchor, 1);
      else {
        state.monthViewAnchor = shiftAnchor(state.monthViewAnchor, 1);
        state.cycleAnchor = shiftAnchor(state.cycleAnchor, 1);
      }
      renderAll(false);
    });

    els.btnJumpToday.addEventListener('click', jumpToToday);
    els.btnEditorBackToday.addEventListener('click', jumpToToday);

    els.viewBtnCycle.addEventListener('click', () => {
      state.viewMode = 'cycle';
      renderAll(false);
    });

    els.viewBtnMonth.addEventListener('click', () => {
      state.viewMode = 'month';
      const selDate = parseDateKey(state.selectedDateKey);
      state.monthViewAnchor = { year: selDate.getFullYear(), month: selDate.getMonth() };
      renderAll(false);
    });

    els.btnPunchAM.addEventListener('click', () => {
      applyPunchChange((rec) => {
        rec.am = !rec.am;
        rec.amTime = rec.am ? getNowHHMM() : '';
      });
    });

    els.btnPunchPM.addEventListener('click', () => {
      applyPunchChange((rec) => {
        rec.pm = !rec.pm;
        rec.pmTime = rec.pm ? getNowHHMM() : '';
      });
    });

    els.btnPunchFullDay.addEventListener('click', () => {
      applyPunchChange((rec) => {
        const nowStr = getNowHHMM();
        rec.am = true;
        rec.pm = true;
        if (!rec.amTime) rec.amTime = nowStr;
        if (!rec.pmTime) rec.pmTime = nowStr;
      });
    });

    els.btnClearPunchOnly.addEventListener('click', () => {
      applyPunchChange((rec) => {
        rec.am = false;
        rec.pm = false;
        rec.amTime = '';
        rec.pmTime = '';
      });
    });

    els.btnApplyDefaultMeals.addEventListener('click', () => {
      const dateKey = state.selectedDateKey;
      const rec = getDayRecord(dateKey);
      const s = state.settings;
      rec.breakfast = s.defaultBreakfast;
      rec.lunch = s.defaultLunch;
      rec.dinner = s.defaultDinner;
      rec.transport = s.defaultTransport;
      rec.breakfastManual = false;
      rec.lunchManual = false;
      rec.dinnerManual = false;
      rec.transportManual = false;
      persistDay(dateKey, rec, true);
      renderAll(false);
    });

    els.inputBreakfast.addEventListener('input', () => handleFieldInput('breakfast'));
    els.inputLunch.addEventListener('input', () => handleFieldInput('lunch'));
    els.inputDinner.addEventListener('input', () => handleFieldInput('dinner'));
    els.inputTransport.addEventListener('input', () => handleFieldInput('transport'));
    els.inputExtraAbs.addEventListener('input', () => handleFieldInput('extra'));
    els.inputNote.addEventListener('input', () => handleFieldInput('note'));

    document.querySelectorAll('.quick-chips').forEach((group) => {
      group.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        const target = group.dataset.target;
        const val = Number(chip.dataset.val) || 0;
        const dateKey = state.selectedDateKey;
        const rec = getDayRecord(dateKey);

        if (target === 'breakfast') { rec.breakfast = val; rec.breakfastManual = true; }
        else if (target === 'lunch') { rec.lunch = val; rec.lunchManual = true; }
        else if (target === 'dinner') { rec.dinner = val; rec.dinnerManual = true; }
        else if (target === 'transport') { rec.transport = val; rec.transportManual = true; }
        persistDay(dateKey, rec, true);
        renderAll(false);
      });
    });

    els.btnSignPlus.addEventListener('click', () => {
      state.extraSign = 1;
      updateExtraSignButtons();
      handleFieldInput('extra');
    });

    els.btnSignMinus.addEventListener('click', () => {
      state.extraSign = -1;
      updateExtraSignButtons();
      handleFieldInput('extra');
    });

    els.btnResetDayAll.addEventListener('click', async () => {
      const dateKey = state.selectedDateKey;
      if (!state.records[dateKey]) return;
      delete state.records[dateKey];
      await persistDay(dateKey, getDayRecord(dateKey), true);
      renderAll(false);
    });

    els.btnShowLedger.addEventListener('click', openLedgerModal);

    els.btnOpenDataDir.addEventListener('click', async () => {
      await fetch('/api/open-data-dir', { method: 'POST' });
    });

    els.btnOpenSettings.addEventListener('click', () => {
      const s = state.settings;
      els.setFullWage.value = s.fullDayWage;
      els.setHalfWage.value = s.halfDayWage;
      els.setWorkStart.value = s.workStartTime || '09:00';
      els.setWorkEnd.value = s.workEndTime || '18:00';
      els.setTimezone.value = s.timezoneMode || 'UTC+8';
      els.setDefaultBreakfast.value = s.defaultBreakfast;
      els.setDefaultLunch.value = s.defaultLunch;
      els.setDefaultDinner.value = s.defaultDinner;
      els.setDefaultTransport.value = s.defaultTransport;
      els.setCycleDay.value = s.cycleStartDay;
      els.setPayday.value = s.payday || 5;
      els.settingsModal.classList.remove('hidden');
    });

    // 在全部设置中修改全天日薪时，若原先是两倍关系则贴心联动半天工资
    els.setFullWage.addEventListener('input', () => {
      if (state.settings.autoHalfWage) {
        const full = Number(els.setFullWage.value) || 0;
        els.setHalfWage.value = Math.round((full / 2) * 100) / 100;
      }
    });

    els.settingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const full = Number(els.setFullWage.value) || 0;
      const half = Number(els.setHalfWage.value) || 0;
      await saveSettingsToServer({
        fullDayWage: full,
        halfDayWage: half,
        autoHalfWage: Math.abs(half - full / 2) < 0.01,
        workStartTime: els.setWorkStart.value || '09:00',
        workEndTime: els.setWorkEnd.value || '18:00',
        timezoneMode: els.setTimezone.value || 'UTC+8',
        defaultBreakfast: Number(els.setDefaultBreakfast.value) || 0,
        defaultLunch: Number(els.setDefaultLunch.value) || 0,
        defaultDinner: Number(els.setDefaultDinner.value) || 0,
        defaultTransport: Number(els.setDefaultTransport.value) || 0,
        cycleStartDay: Math.min(28, Math.max(1, parseInt(els.setCycleDay.value, 10) || 25)),
        payday: Math.min(28, Math.max(1, parseInt(els.setPayday.value, 10) || 5))
      });
      els.settingsModal.classList.add('hidden');
    });

    els.btnExportCSV.addEventListener('click', exportCurrentCycleCSV);
    els.btnExportJSON.addEventListener('click', exportAllBackupJSON);

    els.inputImportJSON.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const res = await fetch('/api/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed)
        });
        if (!res.ok) throw new Error('导入失败');
        const data = await res.json();
        state.settings = data.settings;
        state.records = data.records;
        saveLocalMirror();
        renderAll(false);
        openLedgerModal();
      } catch (_) {
        alert('导入失败：请选择有效的备份 JSON 文件');
      } finally {
        e.target.value = '';
      }
    });

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.close).classList.add('hidden');
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && backdrop.id !== 'onboardingModal') {
          backdrop.classList.add('hidden');
        }
      });
    });
  }

  function notifyCloseAndSave() {
    if (hasSentCloseBeacon) return;
    hasSentCloseBeacon = true;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    try {
      const blob = new Blob([JSON.stringify({ pendingDay: pendingDayPayload })], { type: 'application/json' });
      if (navigator.sendBeacon) navigator.sendBeacon('/api/close-and-save', blob);
    } catch (_) {}
  }

  function setupWindowLifecycle() {
    try {
      const es = new EventSource('/api/events');
      es.onopen = () => { flushDirtyQueueToServer(); };
    } catch (_) {}
    window.addEventListener('beforeunload', notifyCloseAndSave);
    window.addEventListener('pagehide', notifyCloseAndSave);
  }

  async function init() {
    bindEvents();
    setupWindowLifecycle();

    try {
      const mirrorRaw = localStorage.getItem(LOCAL_MIRROR_KEY);
      if (mirrorRaw) {
        const mirror = JSON.parse(mirrorRaw);
        if (mirror.settings) state.settings = { ...state.settings, ...mirror.settings };
        if (mirror.records) state.records = { ...mirror.records };
      }
    } catch (_) {}

    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const data = await res.json();
        state.settings = { ...state.settings, ...(data.settings || {}) };
        state.templateMascots = data.templateMascots || {};
        const merged = { ...(data.records || {}) };
        const dirty = loadDirtyQueue();
        for (const [k, v] of Object.entries(dirty)) {
          if (v === null) delete merged[k];
          else merged[k] = v;
        }
        state.records = merged;
        saveLocalMirror();
        if (Object.keys(dirty).length > 0) {
          await flushDirtyQueueToServer();
        }
      }
    } catch (err) {
      console.error('Failed to load initial state:', err);
    }

    setTimezoneMode(state.settings.timezoneMode || 'UTC+8');
    const now = getBeijingNow();
    state.selectedDateKey = formatDateKey(now);
    state.cycleAnchor = getCycleAnchorForDate(now, state.settings.cycleStartDay);
    state.monthViewAnchor = { year: now.getFullYear(), month: now.getMonth() };
    renderAll(false);

    // 新用户首次打开自动弹出 15 秒配置向导
    if (!state.settings.onboardingCompleted && Object.keys(state.records).length === 0) {
      openOnboardingModal();
    }

    // 100ms 高频丝滑刷新按秒实时跳钱栏
    setInterval(updateLiveTicker, 100);
  }

  init();
})();
