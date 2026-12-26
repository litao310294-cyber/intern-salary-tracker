// 中式日历引擎：周一至周日排布、农历转换、传统/公历节日、国务院法定节假日与调休标记、25号计薪周期计算

(function (global) {
  const WEEKDAY_NAMES = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
  const WEEKDAY_SHORT = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  const LUNAR_DAY_NAMES = [
    '',
    '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ];

  // 国务院办公厅法定节假日（休）与调休上班（班）安排（覆盖 2025 - 2027）
  const STATUTORY_SCHEDULE = {
    // 2025年
    '2025-01-01': { type: 'rest', label: '元旦' },
    '2025-01-26': { type: 'work', label: '调休' },
    '2025-01-28': { type: 'rest', label: '除夕' },
    '2025-01-29': { type: 'rest', label: '春节' },
    '2025-01-30': { type: 'rest', label: '春节' },
    '2025-01-31': { type: 'rest', label: '春节' },
    '2025-02-01': { type: 'rest', label: '春节' },
    '2025-02-02': { type: 'rest', label: '春节' },
    '2025-02-03': { type: 'rest', label: '春节' },
    '2025-02-04': { type: 'rest', label: '春节' },
    '2025-02-08': { type: 'work', label: '调休' },
    '2025-04-04': { type: 'rest', label: '清明' },
    '2025-04-05': { type: 'rest', label: '清明' },
    '2025-04-06': { type: 'rest', label: '清明' },
    '2025-04-27': { type: 'work', label: '调休' },
    '2025-05-01': { type: 'rest', label: '劳动节' },
    '2025-05-02': { type: 'rest', label: '劳动节' },
    '2025-05-03': { type: 'rest', label: '劳动节' },
    '2025-05-04': { type: 'rest', label: '劳动节' },
    '2025-05-05': { type: 'rest', label: '劳动节' },
    '2025-05-31': { type: 'rest', label: '端午' },
    '2025-06-01': { type: 'rest', label: '端午' },
    '2025-06-02': { type: 'rest', label: '端午' },
    '2025-09-28': { type: 'work', label: '调休' },
    '2025-10-01': { type: 'rest', label: '国庆' },
    '2025-10-02': { type: 'rest', label: '国庆' },
    '2025-10-03': { type: 'rest', label: '国庆' },
    '2025-10-04': { type: 'rest', label: '国庆' },
    '2025-10-05': { type: 'rest', label: '国庆' },
    '2025-10-06': { type: 'rest', label: '中秋' },
    '2025-10-07': { type: 'rest', label: '国庆' },
    '2025-10-08': { type: 'rest', label: '国庆' },
    '2025-10-11': { type: 'work', label: '调休' },

    // 2026年（国务院办公厅通知）
    '2026-01-01': { type: 'rest', label: '元旦' },
    '2026-01-02': { type: 'rest', label: '元旦' },
    '2026-01-03': { type: 'rest', label: '元旦' },
    '2026-01-04': { type: 'work', label: '调休' },
    '2026-02-14': { type: 'work', label: '调休' },
    '2026-02-15': { type: 'rest', label: '春节休' },
    '2026-02-16': { type: 'rest', label: '除夕' },
    '2026-02-17': { type: 'rest', label: '春节' },
    '2026-02-18': { type: 'rest', label: '春节' },
    '2026-02-19': { type: 'rest', label: '春节' },
    '2026-02-20': { type: 'rest', label: '春节' },
    '2026-02-21': { type: 'rest', label: '春节' },
    '2026-02-22': { type: 'rest', label: '春节' },
    '2026-02-23': { type: 'rest', label: '春节' },
    '2026-02-28': { type: 'work', label: '调休' },
    '2026-04-04': { type: 'rest', label: '清明' },
    '2026-04-05': { type: 'rest', label: '清明' },
    '2026-04-06': { type: 'rest', label: '清明' },
    '2026-05-01': { type: 'rest', label: '劳动节' },
    '2026-05-02': { type: 'rest', label: '劳动节' },
    '2026-05-03': { type: 'rest', label: '劳动节' },
    '2026-05-04': { type: 'rest', label: '劳动节' },
    '2026-05-05': { type: 'rest', label: '劳动节' },
    '2026-05-09': { type: 'work', label: '调休' },
    '2026-06-19': { type: 'rest', label: '端午' },
    '2026-06-20': { type: 'rest', label: '端午' },
    '2026-06-21': { type: 'rest', label: '端午' },
    '2026-09-20': { type: 'work', label: '调休' },
    '2026-09-25': { type: 'rest', label: '中秋' },
    '2026-09-26': { type: 'rest', label: '中秋' },
    '2026-09-27': { type: 'rest', label: '中秋' },
    '2026-10-01': { type: 'rest', label: '国庆' },
    '2026-10-02': { type: 'rest', label: '国庆' },
    '2026-10-03': { type: 'rest', label: '国庆' },
    '2026-10-04': { type: 'rest', label: '国庆' },
    '2026-10-05': { type: 'rest', label: '国庆' },
    '2026-10-06': { type: 'rest', label: '国庆' },
    '2026-10-07': { type: 'rest', label: '国庆' },
    '2026-10-10': { type: 'work', label: '调休' },

    // 2027年（国办发明电〔2026〕10号）
    '2027-01-01': { type: 'rest', label: '元旦' },
    '2027-01-02': { type: 'rest', label: '元旦' },
    '2027-01-03': { type: 'rest', label: '元旦' },
    '2027-01-31': { type: 'work', label: '调休' },
    '2027-02-05': { type: 'rest', label: '除夕' },
    '2027-02-06': { type: 'rest', label: '春节' },
    '2027-02-07': { type: 'rest', label: '春节' },
    '2027-02-08': { type: 'rest', label: '春节' },
    '2027-02-09': { type: 'rest', label: '春节' },
    '2027-02-10': { type: 'rest', label: '春节' },
    '2027-02-11': { type: 'rest', label: '春节' },
    '2027-02-12': { type: 'rest', label: '春节' },
    '2027-02-13': { type: 'rest', label: '春节' },
    '2027-02-14': { type: 'work', label: '调休' },
    '2027-04-03': { type: 'rest', label: '清明' },
    '2027-04-04': { type: 'rest', label: '清明' },
    '2027-04-05': { type: 'rest', label: '清明' },
    '2027-05-01': { type: 'rest', label: '劳动节' },
    '2027-05-02': { type: 'rest', label: '劳动节' },
    '2027-05-03': { type: 'rest', label: '劳动节' },
    '2027-05-04': { type: 'rest', label: '劳动节' },
    '2027-05-05': { type: 'rest', label: '劳动节' },
    '2027-05-08': { type: 'work', label: '调休' },
    '2027-06-09': { type: 'rest', label: '端午' },
    '2027-09-15': { type: 'rest', label: '中秋' },
    '2027-09-26': { type: 'work', label: '调休' },
    '2027-10-01': { type: 'rest', label: '国庆' },
    '2027-10-02': { type: 'rest', label: '国庆' },
    '2027-10-03': { type: 'rest', label: '国庆' },
    '2027-10-04': { type: 'rest', label: '国庆' },
    '2027-10-05': { type: 'rest', label: '国庆' },
    '2027-10-06': { type: 'rest', label: '国庆' },
    '2027-10-07': { type: 'rest', label: '国庆' },
    '2027-10-09': { type: 'work', label: '调休' }
  };

  const SOLAR_FESTIVALS = {
    '01-01': '元旦',
    '05-01': '劳动节',
    '10-01': '国庆节'
  };

  let chineseFormatter = null;
  try {
    chineseFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      month: 'short',
      day: 'numeric'
    });
  } catch (_) {}

  const lunarCache = new Map();

  let activeTimezoneMode = 'UTC+8';

  function setTimezoneMode(mode) {
    activeTimezoneMode = mode || 'UTC+8';
  }

  function getNowInTimezone(mode = activeTimezoneMode) {
    const m = String(mode || 'UTC+8').toUpperCase();
    if (m === 'LOCAL') return new Date();
    const match = /^UTC([+-]\d{1,2}(?:\.\d)?)$/.exec(m);
    const offsetHours = match ? parseFloat(match[1]) : 8;
    const shifted = new Date(Date.now() + offsetHours * 3600 * 1000);
    return new Date(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
      shifted.getUTCHours(),
      shifted.getUTCMinutes(),
      shifted.getUTCSeconds(),
      shifted.getUTCMilliseconds()
    );
  }

  function getBeijingNow() {
    return getNowInTimezone(activeTimezoneMode);
  }

  function formatDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function getMondayIndex(date) {
    return (date.getDay() + 6) % 7; // 0 = 周一 ... 6 = 周日
  }

  function extractRawLunar(date) {
    if (!chineseFormatter) return { monthStr: '', dayNum: 0 };
    const parts = chineseFormatter.formatToParts(date);
    let monthStr = '';
    let dayNum = 0;
    for (const p of parts) {
      if (p.type === 'month') monthStr = p.value;
      if (p.type === 'day') dayNum = parseInt(p.value, 10) || 0;
    }
    return { monthStr, dayNum };
  }

  function getLunarInfo(date) {
    const key = formatDateKey(date);
    if (lunarCache.has(key)) return lunarCache.get(key);

    const { monthStr, dayNum } = extractRawLunar(date);
    const dayStr = LUNAR_DAY_NAMES[dayNum] || '';
    const fullText = monthStr && dayStr ? `${monthStr}${dayStr}` : '';

    // 判断传统节日
    let festival = '';
    const isLeap = monthStr.includes('闰');
    if (!isLeap) {
      if (monthStr === '正月' && dayNum === 1) festival = '春节';
      else if (monthStr === '正月' && dayNum === 15) festival = '元宵';
      else if (monthStr === '五月' && dayNum === 5) festival = '端午';
      else if (monthStr === '七月' && dayNum === 7) festival = '七夕';
      else if (monthStr === '八月' && dayNum === 15) festival = '中秋';
      else if (monthStr === '九月' && dayNum === 9) festival = '重阳';
      else if ((monthStr === '腊月' || monthStr === '十二月') && dayNum === 8) festival = '腊八';
      else if ((monthStr === '腊月' || monthStr === '十二月') && (dayNum === 29 || dayNum === 30)) {
        const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
        const tLunar = extractRawLunar(tomorrow);
        if (tLunar.monthStr === '正月' && tLunar.dayNum === 1) {
          festival = '除夕';
        }
      }
    }

    const mmdd = key.slice(5);
    if (!festival && SOLAR_FESTIVALS[mmdd]) {
      festival = SOLAR_FESTIVALS[mmdd];
    }

    const statutory = STATUTORY_SCHEDULE[key] || null;
    if (!festival && statutory && statutory.label !== '调休' && statutory.label !== '春节休') {
      festival = statutory.label;
    }

    // 日历格显示优先级：节日 > 初一显示月份 > 其余显示农历日
    const shortDisplay = festival || (dayNum === 1 ? monthStr : dayStr);

    const info = {
      monthStr,
      dayNum,
      dayStr,
      fullText,
      festival,
      shortDisplay,
      statutory // { type: 'rest' | 'work', label } | null
    };
    lunarCache.set(key, info);
    return info;
  }

  /**
   * 根据任意日期与 cycleStartDay（默认25）定位所属的计薪周期起点年月
   * 例如 cycleStartDay = 25：
   *   2026-11-30 -> { year: 2026, month: 10 } -> 2026-11-25 ~ 2026-12-24
   *   2026-11-10 -> { year: 2026, month: 9 }  -> 2026-10-25 ~ 2026-11-24
   */
  function getCycleAnchorForDate(date, cycleStartDay = 25) {
    const y = date.getFullYear();
    const m = date.getMonth();
    const d = date.getDate();
    if (cycleStartDay <= 1) {
      return { year: y, month: m };
    }
    if (d >= cycleStartDay) {
      return { year: y, month: m };
    }
    const prev = new Date(y, m - 1, 1);
    return { year: prev.getFullYear(), month: prev.getMonth() };
  }

  function shiftAnchor(anchor, deltaMonths) {
    const d = new Date(anchor.year, anchor.month + deltaMonths, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  }

  function getCycleRange(anchor, cycleStartDay = 25) {
    let startDate;
    let endDate;
    if (cycleStartDay <= 1) {
      startDate = new Date(anchor.year, anchor.month, 1);
      endDate = new Date(anchor.year, anchor.month + 1, 0);
    } else {
      startDate = new Date(anchor.year, anchor.month, cycleStartDay);
      endDate = new Date(anchor.year, anchor.month + 1, cycleStartDay - 1);
    }

    const days = [];
    const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    while (cursor <= endDate) {
      days.push(new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()));
      cursor.setDate(cursor.getDate() + 1);
    }

    return {
      startDate,
      endDate,
      startKey: formatDateKey(startDate),
      endKey: formatDateKey(endDate),
      days
    };
  }

  /**
   * 生成周一至周日对齐的日历网格单元列表
   */
  function buildCalendarGrid(rangeStart, rangeEnd, activeCycleStartKey, activeCycleEndKey) {
    const startPad = getMondayIndex(rangeStart);
    const endPad = 6 - getMondayIndex(rangeEnd);

    const gridStart = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate() - startPad);
    const gridEnd = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), rangeEnd.getDate() + endPad);

    const rangeStartKey = formatDateKey(rangeStart);
    const rangeEndKey = formatDateKey(rangeEnd);
    const todayKey = formatDateKey(getBeijingNow());

    const cells = [];
    const cursor = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate());
    while (cursor <= gridEnd) {
      const d = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
      const dateKey = formatDateKey(d);
      const mondayIdx = getMondayIndex(d);
      const lunar = getLunarInfo(d);
      cells.push({
        date: d,
        dateKey,
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        day: d.getDate(),
        mondayIdx,
        weekdayName: WEEKDAY_NAMES[mondayIdx],
        weekdayShort: WEEKDAY_SHORT[mondayIdx],
        isWeekend: mondayIdx >= 5,
        isToday: dateKey === todayKey,
        inViewRange: dateKey >= rangeStartKey && dateKey <= rangeEndKey,
        inActiveCycle: dateKey >= activeCycleStartKey && dateKey <= activeCycleEndKey,
        lunar
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return cells;
  }

  if (typeof module === 'object' && module.exports) module.exports = STATUTORY_SCHEDULE;
  else global.CalendarEngine = {
    WEEKDAY_NAMES,
    WEEKDAY_SHORT,
    setTimezoneMode,
    getNowInTimezone,
    getBeijingNow,
    formatDateKey,
    parseDateKey,
    getMondayIndex,
    getLunarInfo,
    getCycleAnchorForDate,
    shiftAnchor,
    getCycleRange,
    buildCalendarGrid
  };
})(typeof window === 'undefined' ? {} : window);
