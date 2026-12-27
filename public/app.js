(function () {
  const workspace = window.salaryWorkspace;
  const imageScope = workspace ? '&scope=' + workspace.imageScope : '';
  let unsaved = {};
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
  let storageReady = false;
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
      work: '工作中，今天的工资正在累计。',
      rich: '本班次计薪已完成，休息一下吧！'
    },
    chatgpt: {
      sleep: '龙娘待机中... 打卡后开启今日算薪任务~',
      work: '全速运转中⚡ 班次进度持续更新。',
      rich: '🐉 龙娘欢呼！班次完成啦！'
    },
    claude: {
      sleep: '翻书休息中... 今天尚未打卡，暂不计费哦~',
      work: '正在核对你的计薪进度📚',
      rich: '☀️ 本班次的工资已经记好啦！'
    },
    gemini: {
      sleep: '喵呜~ 星星猫娘待机中，打卡后开始跳钱！',
      work: '猫爪哒哒哒✨ 正在计薪。',
      rich: '🌟 今天的班次完成喵！'
    },
    kimi: {
      sleep: '月光安静陪伴中🌙 打卡后开始计算今日收入~',
      work: '月光陪你专注工作中。',
      rich: '🌙 班次完成，收工啦！'
    },
    qwen: {
      sleep: '轻摇折扇休息中🪭 打卡后开启今日算薪~',
      work: '有条不紊工作中。',
      rich: '🪭 折扇轻展，班次完成！'
    },
    glm: {
      sleep: '狐狸女仆闭目养神中🦊 打卡后开工~',
      work: '摇尾巴努力工作中。',
      rich: '🦊 小狐狸欢呼！班次完成啦！'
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
    if (slots[phase]) return `/api/mascot-image?slot=${phase}&v=${state.mascotCacheBust}${imageScope}`;
    if (slots.all) return `/api/mascot-image?slot=all&v=${state.mascotCacheBust}${imageScope}`;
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
    dailyPunchWrap: document.getElementById('dailyPunchWrap'),
    sessionPunchWrap: document.getElementById('sessionPunchWrap'),
    monthlyPunchWrap: document.getElementById('monthlyPunchWrap'),
    sessionButtonsGrid: document.getElementById('sessionButtonsGrid'),
    sessionChipsList: document.getElementById('sessionChipsList'),
    btnClearSessionsOnly: document.getElementById('btnClearSessionsOnly'),
    punchBlockTitle: document.getElementById('punchBlockTitle'),
    monthlyBoxTitle: document.getElementById('monthlyBoxTitle'),
    setPayMode: document.getElementById('setPayMode'),
    setMonthlyWage: document.getElementById('setMonthlyWage'),
    setDailyWrap: document.getElementById('setDailyWrap'),
    setSessionWrap: document.getElementById('setSessionWrap'),
    setMonthlyWrap: document.getElementById('setMonthlyWrap'),
    setSessionPresets: document.getElementById('setSessionPresets'),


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
    goalModeSelect: document.getElementById('goalModeSelect'),
    goalTitleInput: document.getElementById('goalTitleInput'),
    goalTargetInput: document.getElementById('goalTargetInput'),

    // 新手引导弹窗
    onboardingModal: document.getElementById('onboardingModal'),
    onboardingForm: document.getElementById('onboardingForm'),
    obPayMode: document.getElementById('obPayMode'),
    obWageLabel: document.getElementById('obWageLabel'),
    obWageHint: document.getElementById('obWageHint'),
    obFullWage: document.getElementById('obFullWage'),
    obWorkStart: document.getElementById('obWorkStart'),
    obWorkEnd: document.getElementById('obWorkEnd'),
    obCycleDay: document.getElementById('obCycleDay'),
    obPayday: document.getElementById('obPayday'),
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
    setCycleDay: document.getElementById('setCycleDay'),
    setPayday: document.getElementById('setPayday'),
    btnReopenOnboarding: document.getElementById('btnReopenOnboarding'),

    // 皮肤与人偶工坊弹窗
    skinModal: document.getElementById('skinModal'),
    skinThemeGrid: document.getElementById('skinThemeGrid'),
    skinWalkToggle: document.getElementById('skinWalkToggle'),
    skinBubbleToggle: document.getElementById('skinBubbleToggle'),
    skinProactiveToggle: document.getElementById('skinProactiveToggle'),
    quoteSleepInput: document.getElementById('quoteSleepInput'),
    quoteWorkInput: document.getElementById('quoteWorkInput'),
    quoteRichInput: document.getElementById('quoteRichInput'),
    btnSaveSkinQuotes: document.getElementById('btnSaveSkinQuotes')
  };

  // 文件异常时保留浏览器里的旧镜像和待同步记录，等待用户修复后重新读取。
  async function storageRequest(url, options) {
    const res = await (workspace?.request || fetch)(url, options);
    if (res.status === 503) {
      storageReady = false;
      clearTimeout(saveTimer);
      const problem = document.getElementById('storageProblem');
      const data = await res.clone().json().catch(() => ({}));
      document.getElementById('storageMessage').textContent = data.error || '暂时无法访问本地考勤文件。';
      if (!problem.open) problem.showModal();
    }
    return res;
  }

  function saveLocalMirror() {
    if (workspace) return;
    try {
      localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify({
        settings: state.settings,
        records: state.records
      }));
    } catch (_) {}
  }

  function loadDirtyQueue() {
    if (workspace) return { ...unsaved };
    try {
      const raw = localStorage.getItem(DIRTY_QUEUE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveDirtyQueue(q) {
    if (workspace) { unsaved = { ...q }; return; }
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
      const res = await storageRequest('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: q })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.records) state.records = data.records;
        saveDirtyQueue({});
        saveLocalMirror();
        setSaveStatus(workspace ? '✓ 工作区已保存' : '✓ 本地实时保存', false);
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
      sessions: Array.isArray(r.sessions) ? r.sessions : [],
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
      !(Array.isArray(rec.sessions) && rec.sessions.length > 0) &&
      !rec.breakfast &&
      !rec.lunch &&
      !rec.dinner &&
      !rec.transport &&
      !rec.extraAmount &&
      (!rec.note || rec.note.trim() === '')
    );
  }

  function getSessionPresets() {
    const raw = state.settings.sessionPresets;
    return Array.isArray(raw) && raw.length ? raw : [{ id: 'p1', label: '单节课', amount: 40 }, { id: 'p2', label: '连堂课', amount: 80 }];
  }

  function calcDayMetrics(rec) {
    const payMode = state.settings.payMode || 'daily';
    const { halfDayWage, fullDayWage } = state.settings;
    let units = 0;
    let attendanceWage = 0;
    const sessList = Array.isArray(rec.sessions) ? rec.sessions : [];
    const sessionCount = sessList.length;
    if (payMode === 'per_session') {
      attendanceWage = sessList.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      units = sessionCount;
    } else if (payMode === 'monthly') {
      attendanceWage = 0;
      units = 0;
    } else {
      if (rec.am && rec.pm) {
        units = 1;
        attendanceWage = fullDayWage;
      } else if (rec.am || rec.pm) {
        units = 0.5;
        attendanceWage = halfDayWage;
      }
    }
    const extra = Number(rec.extraAmount) || 0;
    return { units, sessionCount, attendanceWage, extra, grossPay: attendanceWage + extra };
  }

  function legacyCost(rec) {
    return rec.breakfast + rec.lunch + rec.dinner + rec.transport;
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
    const payMode = state.settings.payMode || 'daily';
    let fullDays = 0;
    let singleHalfCount = 0;
    let totalUnits = 0;
    let sessionCount = 0;
    let attendanceDaysCount = 0;
    let totalAttendanceWage = 0;
    let totalExtra = 0;

    for (const d of daysArray) {
      const key = formatDateKey(d);
      if (!state.records[key]) continue;
      const rec = getDayRecord(key);
      const m = calcDayMetrics(rec);

      if (payMode === 'per_session') {
        if (m.sessionCount > 0) attendanceDaysCount++;
        sessionCount += m.sessionCount;
      } else if (rec.am && rec.pm) {
        fullDays++;
        attendanceDaysCount++;
      } else if (rec.am || rec.pm) {
        singleHalfCount++;
        attendanceDaysCount++;
      }

      totalUnits += m.units;
      totalAttendanceWage += m.attendanceWage;
      totalExtra += m.extra;
    }

    const baseWage = payMode === 'monthly' ? (Number(state.settings.monthlyWage) || 0) : totalAttendanceWage;
    for(const d of daysArray){
      const k=formatDateKey(d);
      totalExtra+=(state.settings.bookAdjustments?.[k]||0)/100;
      if(payMode!=='per_session'){
        for(const entry of state.records[k]?.sessions||[]) totalExtra+=Number(entry.amount)||0;
      }
    }
    const totalGrossPay = baseWage + totalExtra;

    return {
      fullDays,
      singleHalfCount,
      totalUnits,
      sessionCount,
      attendanceDaysCount,
      totalAttendanceWage: baseWage,
      totalExtra,
      totalGrossPay
    };
  }

  // --- 按秒实时计算今日搬砖收入（严格按打卡状态驱动：未打卡不跳钱，半天按对应半程跳钱） ---
  let liveProgress = 0;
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

    const payMode = s.payMode || 'daily';
    if (payMode === 'per_session') {
      const m = calcDayMetrics(todayRec);
      earnedNow = m.grossPay;
      targetWage = m.grossPay || 1;
      els.liveStatusBadge.className = 'live-status-badge';
      els.liveStatusBadge.textContent = m.sessionCount ? `🎯 今日已记 ${m.sessionCount} 次` : '🎯 按次计薪 · 等待记次';
      els.liveEarnedCounter.textContent = state.privacyMode ? '¥***.***' : `¥${m.grossPay.toFixed(2)}`;
      els.liveRateHint.textContent = `（${getSessionPresets().map(p => `${p.label}¥${p.amount}`).join(' / ')}）`;
      els.breakevenPill.className = 'breakeven-pill';
      els.breakevenPill.textContent = '可重复点击右侧档位按钮';
    } else if (payMode === 'monthly') {
      earnedNow = Number(s.monthlyWage) || 0;
      targetWage = earnedNow || 1;
      els.liveStatusBadge.className = 'live-status-badge idle';
      els.liveStatusBadge.textContent = '💼 固定月薪 · 免打卡';
      els.liveEarnedCounter.textContent = state.privacyMode ? '¥***' : `¥${fmtNumRaw(earnedNow)}`;
      els.liveRateHint.textContent = '（每月固定工资）';
      els.breakevenPill.className = 'breakeven-pill';
      els.breakevenPill.textContent = `每月 ${s.payday || 5} 日发薪`;
    } else {
    if (state.demoTickerActive) {
      const demoTarget = hasPunch ? targetWage : s.fullDayWage;
      const baseStart = Math.max(0, demoTarget - 4.5);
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

    liveProgress = hasPunch && targetWage > 0 ? Math.min(100, earnedNow / targetWage * 100) : 0;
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
      els.breakevenPill.textContent = '打卡后开始计薪';
    } else {
      els.liveEarnedCounter.textContent = `¥${earnedNow.toFixed(3)}`;
      els.liveRateHint.textContent = `（+¥${ratePerMin.toFixed(2)}/分钟）`;

      const progress = targetWage > 0 ? Math.min(100, earnedNow / targetWage * 100) : 0;
      els.breakevenPill.className = 'breakeven-pill' + (progress >= 100 ? ' achieved' : '');
      els.breakevenPill.textContent = '本班次 ' + progress.toFixed(1) + '% · 应计 ' + fmtMoney(targetWage);
    }
    }

    // 同步伴生人偶动作与头顶气泡台词（优先自定义上传图 -> 其次 7 位 AI 娘 spritesheet.png）
    const activeSkin = normalizeSkinKey(s.skin);
    els.liveTickerBar.className = `live-ticker-bar skin-${activeSkin}`;

    let mascotPhase = 'sleep';
    if (state.privacyMode) {
      mascotPhase = 'boss';
    } else if (hasPunch || state.demoTickerActive) {
      mascotPhase = earnedNow >= targetWage ? 'rich' : 'work';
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

    let activeAlertTarget = '';
    if (state.privacyMode || s.showSpeechBubble === false) {
      els.tickerSpeechBubble.classList.add('hidden');
    } else if (Date.now() < spriteInteractUntilMs && spriteInteractQuote) {
      els.tickerSpeechBubble.textContent = spriteInteractQuote;
      els.tickerSpeechBubble.classList.remove('hidden');
      activeAlertTarget = 'ledger';
    } else {
      const alerts = (!state.demoTickerActive && typeof Bank !== 'undefined')
        ? Money.proactiveAlerts({
            entries: Bank.snapshot.entries || [],
            settings: s,
            largeLimit: Bank.largeLimit(),
            workInfo: { hasPunch, minsLeft: nowSec < endSec ? (endSec - nowSec) / 60 : 0 }
          })
        : [];
      if (alerts.length) {
        activeAlertTarget = alerts[0].target;
        els.tickerSpeechBubble.textContent = `🔔 ${alerts[0].text}`;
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
    }
    els.tickerSpeechBubble.dataset.target = activeAlertTarget;

    // 更新攒钱小目标进度（支持 净攒 / 卡余额 / 考勤应发 三口径）
    if (!s.goalEnabled) {
      els.goalBox.classList.add('hidden');
    } else {
      els.goalBox.classList.remove('hidden');
      const curCycle = state.cycleAnchor ? getCycleRange(state.cycleAnchor, s.cycleStartDay) : null;
      const curSummary = curCycle ? calcRangeSummary(curCycle.days) : { totalGrossPay: 0 };
      const g = Money.goalSummary({
        mode: s.goalMode || 'net',
        target: s.goalTarget,
        title: s.goalTitle,
        entries: typeof Bank !== 'undefined' ? (Bank.snapshot.entries || []) : [],
        cycleStart: curCycle?.startKey || '',
        cycleEnd: curCycle?.endKey || '',
        latestBalance: typeof Bank !== 'undefined' ? (Bank.latestBalance()?.balance ?? null) : null,
        earnedGross: curSummary.totalGrossPay
      });
      els.goalTitleText.textContent = g.title;
      els.goalBox.title = `${g.modeLabel} · ${g.hint}`;
      els.goalSavedAmount.textContent = !g.ready || g.saved == null ? '待同步' : fmtMoney(g.saved);
      els.goalTargetAmount.textContent = fmtMoney(g.target);
      els.goalPercentText.textContent = state.privacyMode || !g.ready ? '—' : g.pct.toFixed(1) + '%';
      els.goalProgressFill.style.width = (state.privacyMode ? 0 : g.pct) + '%';
    }
  }

  function renderAll(skipEditorInputs = false) {
    const s = state.settings;
    const endRuleDesc = s.cycleStartDay <= 1 ? '月末' : `次月${s.cycleStartDay - 1}日`;

    const payMode = s.payMode || 'daily';
    els.topDailyWageText.textContent = state.privacyMode
      ? (payMode === 'monthly' ? '¥***/月' : payMode === 'per_session' ? '按次计薪' : '¥***/天')
      : payMode === 'monthly'
        ? `固定月薪 ¥${fmtNumRaw(s.monthlyWage || 0)}/月`
        : payMode === 'per_session'
          ? `按次计薪 · ${getSessionPresets().map(p => `${p.label}¥${p.amount}`).join('/')}`
          : `¥${fmtNumRaw(s.fullDayWage)}/天（半天¥${fmtNumRaw(s.halfDayWage)}）`;
    els.topWorkHoursText.textContent = `${s.workStartTime}-${s.workEndTime}`;

    els.ruleSummaryText.textContent = '计薪周期 · 每月' + s.cycleStartDay + '日 — ' + endRuleDesc + ' · 每月' + s.payday + '日发工资';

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

    const payModeKpi = s.payMode || 'daily';
    if (payModeKpi === 'per_session') {
      els.kpiPunchedDaysCount.textContent = `${summary.attendanceDaysCount} 天有记录`;
      els.kpiTotalDays.textContent = String(summary.sessionCount);
      els.kpiTotalDays.nextElementSibling.textContent = '次';
      els.kpiDaysBreakdown.textContent = `按次档位：${getSessionPresets().map(p => p.label + '¥' + p.amount).join(' / ')}`;
    } else if (payModeKpi === 'monthly') {
      els.kpiPunchedDaysCount.textContent = '固定月薪';
      els.kpiTotalDays.textContent = '—';
      els.kpiTotalDays.nextElementSibling.textContent = '';
      els.kpiDaysBreakdown.textContent = '无需每日打卡 · 请假折算可在收入簿登记';
    } else {
      els.kpiPunchedDaysCount.textContent = `${summary.attendanceDaysCount} 个出勤日`;
      els.kpiTotalDays.textContent = fmtNumRaw(summary.totalUnits);
      els.kpiTotalDays.nextElementSibling.textContent = '天';
      els.kpiDaysBreakdown.textContent = `全天 ${summary.fullDays} 天 · 单半天 ${summary.singleHalfCount} 次`;
    }

    els.kpiPaydayTitle.textContent = `💰 ${s.payday}号会发工资（应发）`;
    els.kpiPaydayDateBadge.textContent = `${paydayDate.getMonth() + 1}月${paydayDate.getDate()}日发薪`;
    els.kpiGrossSalary.textContent = fmtMoney(summary.totalGrossPay);
    const extraLabel = state.privacyMode
      ? '***'
      : (summary.totalExtra >= 0 ? `+¥${fmtNumRaw(summary.totalExtra)}` : `-¥${fmtNumRaw(Math.abs(summary.totalExtra))}`);
    els.kpiGrossBreakdown.textContent = `考勤 ¥${fmtNum(summary.totalAttendanceWage)} · 加减 ${extraLabel} · ${paydayCountdown}`;

    Bank.setCycle(activeCycle);
    const costs = Bank.summary(activeCycle.startKey, activeCycle.endKey);
    els.kpiDailyDefaultBadge.textContent = costs ? costs.spentCount + ' 笔 · 按交易日' : '待同步';
    els.kpiTotalExpense.textContent = costs ? fmtMoney(costs.spent / 100) : '—';
    els.kpiExpenseBreakdown.textContent = costs
      ? '交通 ' + fmtMoney(costs.totals.transport / 100) + ' · 餐饮 ' + fmtMoney(costs.totals.food / 100) + ' · 待分类 ' + costs.counts.unknown + ' 笔'
      : '该周期暂无同步数据';
    els.kpiNetIncome.textContent = costs ? fmtMoney(summary.totalGrossPay - costs.spent / 100) : '—';
    els.kpiNetBreakdown.textContent = costs ? '仅扣已同步消费 · 转账和退款单列' : '同步后可查看参考结余';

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
        if ((state.settings.payMode || 'daily') === 'per_session' && metrics.sessionCount > 0) {
          midItems.push(`<div class="att-pill att-full">✓ ${metrics.sessionCount}次 ¥${fmtNum(metrics.attendanceWage)}</div>`);
        } else if (rec.am && rec.pm) {
          midItems.push(`<div class="att-pill att-full">✓ 全天 ¥${fmtNum(metrics.attendanceWage)}</div>`);
        } else if (rec.am) {
          midItems.push(`<div class="att-pill att-am">☀️ 上午 ¥${fmtNum(metrics.attendanceWage)}</div>`);
        } else if (rec.pm) {
          midItems.push(`<div class="att-pill att-pm">🌙 下午 ¥${fmtNum(metrics.attendanceWage)}</div>`);
        }
      }

      const bottomLeft = [];
      const day = Bank.summary(c.dateKey);
      if (day?.spent) bottomLeft.push('<span class="micro-exp">花' + fmtMoney(day.spent / 100) + '</span>');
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

  function renderEditor(activeCycle, skipInputs = false) {
    const selDate = parseDateKey(state.selectedDateKey);
    const todayKey = formatDateKey(getBeijingNow());
    const isToday = state.selectedDateKey === todayKey;
    const lunar = getLunarInfo(selDate);
    const weekday = WEEKDAY_NAMES[getMondayIndex(selDate)];
    const inActive = state.selectedDateKey >= activeCycle.startKey && state.selectedDateKey <= activeCycle.endKey;

    els.editorBanner.classList.toggle('revision-mode', !isToday);
    els.editorModePill.className = isToday ? 'mode-pill mode-today' : 'mode-pill mode-revision';
    els.editorModePill.textContent = isToday ? '📍 今日打卡' : '✏️ 修订考勤';
    els.btnEditorBackToday.classList.toggle('hidden', isToday);

    els.selectedDateTitle.textContent = `${selDate.getMonth() + 1}月${selDate.getDate()}日 ${weekday}`;
    const festivalNote = lunar.festival ? ` · ${lunar.festival}` : '';
    const cycleBelongNote = inActive ? '属于当前周期' : '非当前看板周期';
    els.selectedDateLunar.textContent = `${selDate.getFullYear()}年 · 农历${lunar.fullText}${festivalNote} · ${cycleBelongNote}`;

    const rec = getDayRecord(state.selectedDateKey);
    const metrics = calcDayMetrics(rec);
    const s = state.settings;

    const payMode = s.payMode || 'daily';
    if (els.dailyPunchWrap) els.dailyPunchWrap.hidden = payMode !== 'daily';
    if (els.sessionPunchWrap) els.sessionPunchWrap.hidden = payMode !== 'per_session';
    if (els.monthlyPunchWrap) els.monthlyPunchWrap.hidden = payMode !== 'monthly';
    if (payMode === 'per_session') {
      if (els.punchBlockTitle) els.punchBlockTitle.textContent = '🕒 按次记薪（可重复点击）';
      const presets = getSessionPresets();
      const sessList = Array.isArray(rec.sessions) ? rec.sessions : [];
      const counts = new Map();
      for (const item of sessList) counts.set(item.label + '|' + item.amount, (counts.get(item.label + '|' + item.amount) || 0) + 1);
      els.sessionButtonsGrid.innerHTML = presets.map((p, idx) => {
        const c = counts.get(p.label + '|' + p.amount) || 0;
        return `<button type="button" class="d-sess-btn${c > 0 ? ' has' : ''}" data-add-sess="${idx}">
          <span class="d-sess-top"><b>${escapeHtml(p.label)}</b><span>${state.privacyMode ? '***' : '+¥' + fmtNumRaw(p.amount)}</span></span>
          <small>${c > 0 ? `今日已记 ${c} 次 · 再点 +1` : '点击记 1 次'}</small>
        </button>`;
      }).join('');
      els.sessionChipsList.innerHTML = sessList.map(item => `
        <span class="d-sess-chip">
          <span>${escapeHtml(item.label)} ${state.privacyMode ? '***' : '¥' + fmtNumRaw(item.amount)}${item.time ? ' · ' + escapeHtml(item.time) : ''}</span>
          <button type="button" data-rem-sess="${escapeHtml(item.id)}" aria-label="删除">×</button>
        </span>`).join('');
      els.dayWagePreview.textContent = `当日按次：${fmtMoney(metrics.attendanceWage)}（${metrics.sessionCount}次）`;
    } else if (payMode === 'monthly') {
      if (els.punchBlockTitle) els.punchBlockTitle.textContent = '💼 固定月薪';
      if (els.monthlyBoxTitle) els.monthlyBoxTitle.textContent = `固定月薪 ${fmtMoney(s.monthlyWage || 0)}/月`;
      els.dayWagePreview.textContent = '无需打卡';
    } else {
      if (els.punchBlockTitle) els.punchBlockTitle.textContent = '🕒 出勤打卡（每半天一次）';
      els.amWageTag.textContent = `+¥${fmtNum(s.halfDayWage)}`;
      els.pmWageTag.textContent = `+¥${fmtNum(s.halfDayWage)}`;
      els.fullWageBtnText.textContent = `¥${fmtNum(s.fullDayWage)}`;
      els.btnPunchAM.classList.toggle('active', rec.am);
      els.btnPunchPM.classList.toggle('active', rec.pm);
      els.amStatusText.textContent = rec.am
        ? `✓ 已打卡${rec.amTime ? ' · ' + rec.amTime : ''}`
        : '点击打上午卡';
      els.pmStatusText.textContent = rec.pm
        ? `✓ 已打卡${rec.pmTime ? ' · ' + rec.pmTime : ''}`
        : '点击打下午卡';
      els.dayWagePreview.textContent = `当日考勤：${fmtMoney(metrics.attendanceWage)}`;
    }
    const day = Bank.summary(state.selectedDateKey);
    document.getElementById('dayExpenses').textContent = day ? fmtMoney(day.spent / 100) : '—';
    document.getElementById('dayDetails').textContent = day
      ? '交通 ' + fmtMoney(day.totals.transport / 100) + ' · 餐饮 ' + fmtMoney(day.totals.food / 100) + ' · 待分类 ' + day.counts.unknown + ' 笔'
      : '当天暂无同步数据，打卡不产生费用';
    const old = document.getElementById('legacyCosts');
    old.hidden = !legacyCost(rec);
    old.textContent = old.hidden ? '' : '旧版费用 ' + fmtMoney(legacyCost(rec)) + ' 已保留，不重复扣除';
    els.dayNetPreview.textContent = fmtMoney(metrics.grossPay);
    els.dayNetPreview.style.color = metrics.grossPay < 0 ? '#e11d48' : '#059669';
    els.dayTotalSpendHint.textContent = '补贴 / 扣款 ' + fmtMoney(metrics.extra, true);
    if (!skipInputs) {
      if (rec.extraAmount < 0) state.extraSign = -1;
      else if (rec.extraAmount > 0) state.extraSign = 1;
      updateExtraSignButtons();
      els.inputExtraAbs.value = rec.extraAmount ? Math.abs(rec.extraAmount) : '';
      els.inputNote.value = rec.note || '';
    }

  }

  function updateExtraSignButtons() {
    els.btnSignPlus.classList.toggle('active-plus', state.extraSign === 1);
    els.btnSignMinus.classList.toggle('active-minus', state.extraSign === -1);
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
        const res = await storageRequest('/api/day', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        clearDateDirty(dateKey, empty ? null : nowIso);
        setSaveStatus(workspace ? '✓ 已保存到个人工作区' : '✓ 已实时保存到本地', false);
      } catch (_) {
        setSaveStatus(workspace ? '未保存，请保持页面打开并检查网络' : '✓ 已存缓存(待写盘)', true);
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
    const res = await storageRequest('/api/settings', {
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

  function changeShift(rec, key) {
    const now = getNowHHMM();
    for (const part of ['am', 'pm']) {
      if (key !== part && key !== 'full' && key !== 'clear') continue;
      rec[part] = key === 'full' || (key === part && !rec[part]);
      rec[part + 'Time'] = rec[part] ? rec[part + 'Time'] || now : '';
    }
  }

  function applyPunchChange(mutator) {
    const dateKey = state.selectedDateKey;
    const rec = getDayRecord(dateKey);
    mutator(rec);
    persistDay(dateKey, rec, true);
    renderAll(false);
  }

  function handleFieldInput() {
    const dateKey = state.selectedDateKey;
    const rec = getDayRecord(dateKey);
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
    Bank.setPrivacy(state.privacyMode);
    renderAll(true);
    window.dispatchEvent(new Event('salaryprivacy'));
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
        box.innerHTML = `<img src="/api/mascot-image?slot=${slot}&v=${state.mascotCacheBust}${imageScope}" alt="${slot}" />`;
      } else {
        box.innerHTML = `<span>${icons[slot]}</span>`;
      }
    }

    els.skinWalkToggle.checked = s.petWalkEnabled !== false;
    els.skinBubbleToggle.checked = s.showSpeechBubble !== false;
    if (els.skinProactiveToggle) els.skinProactiveToggle.checked = s.proactivePetEnabled !== false;
    const cq = s.customQuotes || {};
    els.quoteSleepInput.value = cq.sleep || '';
    els.quoteWorkInput.value = cq.work || '';
    els.quoteRichInput.value = cq.rich || '';
  }

  function openSkinModal() {
    renderSkinStudioModal();
    els.skinModal.classList.remove('hidden');
  }

  function syncObModeLabels() {
    const mode = els.obPayMode?.value || 'daily';
    if (!els.obWageLabel || !els.obWageHint) return;
    if (mode === 'monthly') {
      els.obWageLabel.textContent = '💰 固定月薪（元/月）';
      els.obWageHint.textContent = '按月自动算薪，无需每天打卡';
      els.obFullWage.value = state.settings.monthlyWage || 0;
    } else if (mode === 'per_session') {
      els.obWageLabel.textContent = '💰 单次/单节课（元）';
      els.obWageHint.textContent = '保存后预设「记一次 / 记两次」按钮，可在设置里增改';
      els.obFullWage.value = state.settings.sessionPresets?.[0]?.amount || 40;
    } else {
      els.obWageLabel.textContent = '💰 每天工资（元/天）';
      els.obWageHint.textContent = '半天打卡将自动按一半折算';
      els.obFullWage.value = state.settings.fullDayWage || 200;
    }
  }

  function openOnboardingModal() {
    const s = state.settings;
    if (els.obPayMode) els.obPayMode.value = ['daily', 'per_session', 'monthly'].includes(s.payMode) ? s.payMode : 'daily';
    syncObModeLabels();
    els.obWorkStart.value = s.workStartTime || '09:00';
    els.obWorkEnd.value = s.workEndTime || '18:00';
    els.obCycleDay.value = s.cycleStartDay;
    els.obPayday.value = s.payday || 5;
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
          <td>${fmtMoney(m.attendanceWage)}</td>
          <td>${fmtMoney(m.extra, true)}</td>
          <td style="font-weight:700;color:#1d4ed8">${fmtMoney(m.grossPay)}</td>
          <td style="text-align:left;max-width:150px">${escapeHtml(rec.note || '')}</td>
        </tr>
      `);
    }

    els.ledgerTableBody.innerHTML = rowsHtml.length > 0
      ? rowsHtml.join('')
      : `<tr><td colspan="9" style="padding:28px;color:#94a3b8">该计薪周期暂无打卡记录</td></tr>`;

    const s = calcRangeSummary(activeCycle.days);
    els.ledgerTableFoot.innerHTML = `
      <tr>
        <td colspan="4">周期合计（${paydayDate.getMonth() + 1}月${paydayDate.getDate()}日应发：¥${fmtNum(s.totalGrossPay)}）</td>
        <td>${fmtNumRaw(s.totalUnits)} 天</td>
        <td>${fmtMoney(s.totalAttendanceWage)}</td>
        <td>${fmtMoney(s.totalExtra, true)}</td>
        <td style="color:#1d4ed8">${fmtMoney(s.totalGrossPay)}</td>
        <td></td>
      </tr>
    `;

    els.ledgerModal.classList.remove('hidden');
  }

  function exportCurrentCycleCSV(anchor) {
    const activeCycle = getCycleRange(anchor?.year != null ? anchor : state.cycleAnchor, state.settings.cycleStartDay);
    const paydayDate = getPaydayForCycle(activeCycle, state.settings.payday || 5);
    const s = calcRangeSummary(activeCycle.days);
    const headers = [
      '日期', '星期', '农历', '上午打卡', '下午打卡', '出勤天数',
      '考勤工资(元)', '工资补贴扣款(元)', '应发工资(元)',
      '备注'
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
        `"${String(rec.note || '').replace(/"/g, '""')}"`
      ].join(','));
    }

    lines.push([
      `周期合计(${formatDateKey(paydayDate)}发薪)`,
      `${activeCycle.startKey}至${activeCycle.endKey}`, '',
      `全天${s.fullDays}天`, `单半天${s.singleHalfCount}次`,
      fmtNumRaw(s.totalUnits), fmtNumRaw(s.totalAttendanceWage), fmtNumRaw(s.totalExtra), fmtNumRaw(s.totalGrossPay),
      ''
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
    els.btnTickerMascotClick.title = '点击桌宠看今日消费，点击气泡打开今日账本';
    els.btnTickerMascotClick.addEventListener('click', (e) => {
      if (e.target.closest('#tickerSpeechBubble')) {
        const tgt = els.tickerSpeechBubble.dataset.target;
        if (tgt === 'budget') {
          location.hash = 'ledger';
          setTimeout(() => Bank.openBudgetDialog?.(), 60);
        } else if (tgt === 'payroll' && window.salaryWorkspace) {
          location.assign(state.privacyMode ? '/payroll?private=1' : '/payroll');
        } else if (tgt === 'ledger') {
          location.hash = 'ledger';
        } else {
          Bank.viewDay(Money.localTime(Date.now()).slice(0, 10));
        }
        return;
      }
      if (e.target.closest('#tickerMascotStage')) {
        spriteInteractIdx = (spriteInteractIdx + 1) % INTERACT_QUOTES.length;
        spriteInteractAction = (spriteInteractIdx % 2 === 0) ? 'wave' : 'jump';
        const report = !state.privacyMode && !state.demoTickerActive && state.settings.showSpeechBubble !== false;
        spriteInteractQuote = report ? Bank.petText() : INTERACT_QUOTES[spriteInteractIdx];
        spriteInteractUntilMs = Date.now() + (report ? 5500 : 2200);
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
          const res = await storageRequest('/api/upload-mascot', {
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
          if (storageReady) alert(err.message || '图片上传失败');
        } finally {
          e.target.value = '';
        }
      });
    });

    document.querySelectorAll('[data-clear-slot]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slot = btn.dataset.clearSlot;
        const res = await storageRequest('/api/upload-mascot', {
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
        proactivePetEnabled: els.skinProactiveToggle ? els.skinProactiveToggle.checked : true,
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
      if (els.goalModeSelect) els.goalModeSelect.value = state.settings.goalMode || 'net';
      els.goalTitleInput.value = state.settings.goalTitle || '攒钱小目标';
      els.goalTargetInput.value = state.settings.goalTarget || 5000;
      els.goalModal.classList.remove('hidden');
    });

    els.goalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveSettingsToServer({
        goalEnabled: els.goalEnableCheck.checked,
        goalMode: els.goalModeSelect ? els.goalModeSelect.value : 'net',
        goalTitle: els.goalTitleInput.value.trim() || '攒钱小目标',
        goalTarget: Math.max(1, Number(els.goalTargetInput.value) || 5000)
      });
      els.goalModal.classList.add('hidden');
    });

    // 首次打开引导向导
    els.obPayMode?.addEventListener('change', syncObModeLabels);
    els.onboardingForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const mode = els.obPayMode?.value || 'daily';
      const val = Math.max(0, Number(els.obFullWage.value) || 0);
      const patch = {
        payMode: mode,
        workStartTime: els.obWorkStart.value || '09:00',
        workEndTime: els.obWorkEnd.value || '18:00',
        cycleStartDay: Math.min(28, Math.max(1, parseInt(els.obCycleDay.value, 10) || 25)),
        payday: Math.min(28, Math.max(1, parseInt(els.obPayday.value, 10) || 5)),
        goalTitle: els.obGoalTitle.value.trim() || '攒钱小目标',
        goalTarget: Math.max(1, Number(els.obGoalTarget.value) || 5000),
        goalEnabled: true,
        onboardingCompleted: true
      };
      if (mode === 'monthly') {
        patch.monthlyWage = val;
      } else if (mode === 'per_session') {
        const amt = Math.max(1, val || 40);
        patch.sessionPresets = [
          { id: 'p1', label: '记一次', amount: amt },
          { id: 'p2', label: '记两次', amount: Math.round(amt * 200) / 100 }
        ];
      } else {
        const full = val || 200;
        patch.fullDayWage = full;
        patch.halfDayWage = Math.round((full / 2) * 100) / 100;
        patch.autoHalfWage = true;
      }
      await saveSettingsToServer(patch);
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

    for (const [key, button] of Object.entries({ am: els.btnPunchAM, pm: els.btnPunchPM,
      full: els.btnPunchFullDay, clear: els.btnClearPunchOnly })) {
      button.addEventListener('click', () => applyPunchChange(rec => changeShift(rec, key)));
    }

    els.sessionButtonsGrid?.addEventListener('click', async e => {
      const btn = e.target.closest('[data-add-sess]');
      if (!btn) return;
      const p = getSessionPresets()[Number(btn.dataset.addSess)];
      if (!p) return;
      const dateKey = state.selectedDateKey;
      const res = await storageRequest('/api/day', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: dateKey, addSession: { label: p.label, amount: p.amount, time: Money.localTime(Date.now()).slice(11, 16) } })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.record) state.records[dateKey] = data.record;
        else delete state.records[dateKey];
        saveLocalMirror();
        renderAll(false);
      }
    });

    els.sessionChipsList?.addEventListener('click', async e => {
      const btn = e.target.closest('[data-rem-sess]');
      if (!btn) return;
      const dateKey = state.selectedDateKey;
      const res = await storageRequest('/api/day', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: dateKey, removeSessionId: btn.dataset.remSess })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.record) state.records[dateKey] = data.record;
        else delete state.records[dateKey];
        saveLocalMirror();
        renderAll(false);
      }
    });

    els.btnClearSessionsOnly?.addEventListener('click', async () => {
      const dateKey = state.selectedDateKey;
      const res = await storageRequest('/api/day', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: dateKey, clearSessions: true })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.record) state.records[dateKey] = data.record;
        else delete state.records[dateKey];
        saveLocalMirror();
        renderAll(false);
      }
    });

    // Desktop AI Agent FAB & Dialog
    const agentFab = document.getElementById('agentFab');
    const agentDlg = document.getElementById('agentDialog');
    const agentMsgs = document.getElementById('dAgentMsgs');
    const agentForm = document.getElementById('dAgentForm');
    const agentInput = document.getElementById('dAgentInput');
    const dAgentHistory = [];
    let dAgentBusy = false;
    function renderDAgent() {
      if (!dAgentHistory.length) {
        agentMsgs.innerHTML = `<div class="d-agent-empty"><p>直接问我你的考勤、工资、预算和账本：</p>
          <div class="d-agent-chips">${['本月花了多少钱？', '预算还剩多少？', '本月预计能拿多少工资？', '还有几笔待分类流水？'].map(q =>
            `<button type="button" data-dq="${escapeHtml(q)}">${escapeHtml(q)}</button>`).join('')}</div></div>`;
        return;
      }
      agentMsgs.innerHTML = dAgentHistory.map(m => `<div class="d-agent-msg ${m.role}"><div>${escapeHtml(m.content)}</div></div>`).join('') +
        (dAgentBusy ? '<div class="d-agent-msg assistant"><div>正在思考…</div></div>' : '');
      agentMsgs.scrollTop = agentMsgs.scrollHeight;
    }
    async function sendDAgent(text) {
      const msg = String(text || '').trim();
      if (!msg || dAgentBusy) return;
      dAgentHistory.push({ role: 'user', content: msg });
      dAgentBusy = true;
      renderDAgent();
      try {
        const res = await storageRequest('/api/agent/chat', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: msg, history: dAgentHistory.slice(0, -1) })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '暂时无法回复');
        dAgentHistory.push({ role: 'assistant', content: data.reply });
      } catch (err) {
        dAgentHistory.push({ role: 'assistant', content: err.message || '网络波动，请稍后重试。' });
      } finally {
        dAgentBusy = false;
        renderDAgent();
      }
    }
    agentFab?.addEventListener('click', () => { renderDAgent(); if (!agentDlg.open) agentDlg.showModal(); });
    document.getElementById('closeAgentDialog')?.addEventListener('click', () => agentDlg.close());
    agentMsgs?.addEventListener('click', e => {
      const b = e.target.closest('[data-dq]');
      if (b) sendDAgent(b.dataset.dq);
    });
    agentForm?.addEventListener('submit', e => {
      e.preventDefault();
      const v = agentInput.value;
      agentInput.value = '';
      sendDAgent(v);
    });

    document.getElementById('showDayBook').onclick = () => Bank.viewDay(state.selectedDateKey);
    els.inputExtraAbs.addEventListener('input', handleFieldInput);
    els.inputNote.addEventListener('input', handleFieldInput);

    els.btnSignPlus.addEventListener('click', () => {
      state.extraSign = 1;
      updateExtraSignButtons();
      handleFieldInput();
    });

    els.btnSignMinus.addEventListener('click', () => {
      state.extraSign = -1;
      updateExtraSignButtons();
      handleFieldInput();
    });

    els.btnResetDayAll.addEventListener('click', async () => {
      const dateKey = state.selectedDateKey;
      if (!state.records[dateKey]) return;
      const rec = getDayRecord(dateKey);
      Object.assign(rec, { am: false, pm: false, amTime: '', pmTime: '', extraAmount: 0, note: '' });
      await persistDay(dateKey, rec, true);
      renderAll(false);
    });

    els.btnShowLedger.addEventListener('click', openLedgerModal);

    const openDataDir = () => fetch('/api/open-data-dir', { method: 'POST' });
    els.btnOpenDataDir.addEventListener('click', openDataDir);
    document.getElementById('btnStorageFolder').addEventListener('click', openDataDir);
    document.getElementById('btnStorageRetry').addEventListener('click', () => window.location.reload());
    document.getElementById('storageProblem').addEventListener('cancel', (event) => event.preventDefault());

    function syncSettingsModeUI() {
      const m = els.setPayMode?.value || 'daily';
      if (els.setDailyWrap) els.setDailyWrap.hidden = m !== 'daily';
      if (els.setSessionWrap) els.setSessionWrap.hidden = m !== 'per_session';
      if (els.setMonthlyWrap) els.setMonthlyWrap.hidden = m !== 'monthly';
    }
    els.setPayMode?.addEventListener('change', syncSettingsModeUI);

    els.btnOpenSettings.addEventListener('click', () => {
      const s = state.settings;
      if (els.setPayMode) els.setPayMode.value = s.payMode || 'daily';
      els.setFullWage.value = s.fullDayWage;
      els.setHalfWage.value = s.halfDayWage;
      if (els.setMonthlyWage) els.setMonthlyWage.value = s.monthlyWage || '';
      if (els.setSessionPresets) {
        const presets = getSessionPresets();
        els.setSessionPresets.innerHTML = [0, 1, 2, 3].map(i => {
          const p = presets[i] || { label: '', amount: '' };
          return `<div class="d-preset-row">
            <input type="text" id="setPLabel_${i}" maxlength="12" placeholder="${i < 2 ? '按钮名称（如单节课）' : '留空不启用'}" value="${escapeHtml(p.label)}" />
            <input type="number" id="setPAmt_${i}" min="0" max="1000000" step="0.01" placeholder="金额(元)" value="${p.amount || ''}" />
          </div>`;
        }).join('');
      }
      els.setWorkStart.value = s.workStartTime || '09:00';
      els.setWorkEnd.value = s.workEndTime || '18:00';
      els.setTimezone.value = s.timezoneMode || 'UTC+8';
      els.setCycleDay.value = s.cycleStartDay;
      els.setPayday.value = s.payday || 5;
      syncSettingsModeUI();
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
      const payMode = els.setPayMode ? els.setPayMode.value : 'daily';
      const full = Number(els.setFullWage.value) || 0;
      const half = Number(els.setHalfWage.value) || 0;
      const sessionPresets = [];
      for (let i = 0; i < 4; i++) {
        const label = String(document.getElementById('setPLabel_' + i)?.value || '').trim();
        const amount = Number(document.getElementById('setPAmt_' + i)?.value);
        if (label && Number.isFinite(amount) && amount > 0) {
          sessionPresets.push({ id: 'p' + (sessionPresets.length + 1), label: label.slice(0, 12), amount: Math.round(amount * 100) / 100 });
        }
      }
      await saveSettingsToServer({
        payMode,
        fullDayWage: full,
        halfDayWage: half,
        autoHalfWage: Math.abs(half - full / 2) < 0.01,
        monthlyWage: Math.max(0, Number(els.setMonthlyWage?.value) || 0),
        ...(sessionPresets.length ? { sessionPresets } : {}),
        workStartTime: els.setWorkStart.value || '09:00',
        workEndTime: els.setWorkEnd.value || '18:00',
        timezoneMode: els.setTimezone.value || 'UTC+8',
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
        if (!parsed?.records || typeof parsed.records !== 'object' || Array.isArray(parsed.records)) {
          throw new Error('请选择有效的备份 JSON 文件');
        }
        const dates = Object.keys(parsed.records);
        const overlap = dates.filter(date => Object.hasOwn(state.records, date)).length;
        const settingsHint = parsed.settings ? '同时会更新工资和其他设置。' : '';
        if (!window.confirm(`备份包含 ${dates.length} 天记录，其中 ${overlap} 天与当前记录重叠。\n同一天的记录会以备份为准。${settingsHint}\n导入前会自动备份当前文件。是否继续？`)) return;
        const res = await storageRequest('/api/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed)
        });
        const data = await res.json();
        if (!res.ok) {
          if (storageReady) alert(data.error || '导入失败');
          return;
        }
        state.settings = data.settings;
        state.records = data.records;
        setTimezoneMode(state.settings.timezoneMode || 'UTC+8');
        state.cycleAnchor = getCycleAnchorForDate(parseDateKey(state.selectedDateKey), state.settings.cycleStartDay);
        saveLocalMirror();
        renderAll(false);
        openLedgerModal();
      } catch (_) {
        if (storageReady) alert('导入失败：请选择有效的备份 JSON 文件');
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
    if (hasSentCloseBeacon || !storageReady) return;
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
    if (workspace) {
      window.addEventListener('online', () => { if (storageReady) flushDirtyQueueToServer(); });
      window.addEventListener('pagehide', () => {
        if (!storageReady || !pendingDayPayload) return;
        clearTimeout(saveTimer);
        workspace.request('/api/close-and-save', { method: 'POST', keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pendingDay: pendingDayPayload }) }).catch(() => {});
      });
      return;
    }
    try {
      const es = new EventSource('/api/events');
      es.onopen = () => { if (storageReady) flushDirtyQueueToServer(); };
    } catch (_) {}
    window.addEventListener('beforeunload', notifyCloseAndSave);
    window.addEventListener('pagehide', notifyCloseAndSave);
  }

  async function init() {
    bindEvents();
    setupWindowLifecycle();
    window.addEventListener('ledgerchange', () => { if (storageReady) renderAll(true); });

    try {
      const mirrorRaw = !workspace && localStorage.getItem(LOCAL_MIRROR_KEY);
      if (mirrorRaw) {
        const mirror = JSON.parse(mirrorRaw);
        if (mirror.settings) state.settings = { ...state.settings, ...mirror.settings };
        if (mirror.records) state.records = { ...mirror.records };
      }
    } catch (_) {}

    try {
      const res = await storageRequest('/api/state');
      if (res.status === 503) return;
      if (workspace && !res.ok) throw new Error('工作区暂时无法读取');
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
          if (document.getElementById('storageProblem').open) return;
        }
      }
    } catch (err) {
      if (workspace) {
        document.getElementById('storageMessage').textContent = '无法加载个人工作区，请检查连接后重试。';
        document.getElementById('storageProblem').showModal();
        return;
      }
      console.error('Failed to load initial state:', err);
    }

    storageReady = true;
    setTimezoneMode(state.settings.timezoneMode || 'UTC+8');
    const now = getBeijingNow();
    state.selectedDateKey = formatDateKey(now);
    state.cycleAnchor = getCycleAnchorForDate(now, state.settings.cycleStartDay);
    state.monthViewAnchor = { year: now.getFullYear(), month: now.getMonth() };
    renderAll(false);
    window.dispatchEvent(new Event('attendancechange'));

    // 新用户首次打开自动弹出 15 秒配置向导
    if (!state.settings.onboardingCompleted && Object.keys(state.records).length === 0 && !(workspace && location.hash === '#ledger')) {
      openOnboardingModal();
    }

    // 100ms 高频丝滑刷新按秒实时跳钱栏
    setInterval(updateLiveTicker, 100);
  }

  window.Attendance = {
    ready: init(), get settings() { return state.settings; }, get privacy() { return state.privacyMode; },
    get dates() { return Object.keys(state.records); }, getDayRecord, calcDayMetrics, calcRangeSummary,
    getPaydayForCycle, changeShift, togglePrivacyMode, exportCurrentCycleCSV, exportAllBackupJSON,
    saveSettings: saveSettingsToServer,
    get progress() { return liveProgress; },
    matches(key, record) { return JSON.stringify(state.records[key]) === JSON.stringify(record); },
    update(data) {
      if (!storageReady || pendingDayPayload || Object.keys(loadDirtyQueue()).length) return false;
      state.settings = data.settings;
      state.records = data.records;
      setTimezoneMode(state.settings.timezoneMode || 'UTC+8');
      saveLocalMirror();
      renderAll(true);
      return true;
    },
    get readyToWrite() { return storageReady && !pendingDayPayload && !Object.keys(loadDirtyQueue()).length; }
  };
})();
