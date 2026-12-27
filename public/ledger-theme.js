'use strict';
window.LedgerTheme=(()=>{
  const SKIN_THEMES = {
    chatgpt: {
      dark: false, pos: '72% 16%',
      bg: '#F6F3FA', cardSolid: '#FFFFFF', soft: 'rgba(236, 231, 246, 0.72)',
      ink: '#1E1A2D', ink2: '#595172', muted: '#867EA0',
      edge: 'rgba(30, 26, 45, 0.10)', accent: '#6354CF', accentInk: '#FFFFFF', accentSoft: 'rgba(99, 84, 207, 0.14)',
      warm: '#C96694', warmSoft: 'rgba(201, 102, 148, 0.16)', good: '#288868',
      veil: 'linear-gradient(180deg, rgba(246, 243, 250, 0.24) 0%, rgba(246, 243, 250, 0.34) 55%, rgba(246, 243, 250, 0.62) 100%)'
    },
    deepseek: {
      dark: false, pos: '78% 18%',
      bg: '#EFF6FC', cardSolid: '#FFFFFF', soft: 'rgba(227, 240, 252, 0.74)',
      ink: '#0F1B2E', ink2: '#475D7A', muted: '#7A90AD',
      edge: 'rgba(15, 27, 46, 0.10)', accent: '#1E5CE6', accentInk: '#FFFFFF', accentSoft: 'rgba(30, 92, 230, 0.14)',
      warm: '#E06B34', warmSoft: 'rgba(224, 107, 52, 0.16)', good: '#168A58',
      veil: 'linear-gradient(180deg, rgba(239, 246, 252, 0.24) 0%, rgba(239, 246, 252, 0.34) 55%, rgba(239, 246, 252, 0.62) 100%)'
    },
    claude: {
      dark: false, pos: '76% 14%',
      bg: '#FBF5EC', cardSolid: '#FFFEFC', soft: 'rgba(244, 233, 217, 0.76)',
      ink: '#241D17', ink2: '#6B5A4D', muted: '#9A8879',
      edge: 'rgba(36, 29, 23, 0.10)', accent: '#C45D3B', accentInk: '#FFFFFF', accentSoft: 'rgba(196, 93, 59, 0.14)',
      warm: '#C98229', warmSoft: 'rgba(201, 130, 41, 0.17)', good: '#2E7D5B',
      veil: 'linear-gradient(180deg, rgba(251, 245, 236, 0.22) 0%, rgba(251, 245, 236, 0.32) 55%, rgba(251, 245, 236, 0.60) 100%)'
    },
    gemini: {
      dark: false, pos: '50% 8%',
      bg: '#F5F2FB', cardSolid: '#FFFFFF', soft: 'rgba(237, 231, 250, 0.74)',
      ink: '#1D1830', ink2: '#5B5178', muted: '#8C81A8',
      edge: 'rgba(29, 24, 48, 0.10)', accent: '#6D4CE6', accentInk: '#FFFFFF', accentSoft: 'rgba(109, 76, 230, 0.14)',
      warm: '#D85B9E', warmSoft: 'rgba(216, 91, 158, 0.16)', good: '#228B6B',
      veil: 'linear-gradient(180deg, rgba(245, 242, 251, 0.28) 0%, rgba(245, 242, 251, 0.38) 55%, rgba(245, 242, 251, 0.64) 100%)'
    },
    kimi: {
      dark: true, pos: '74% 14%',
      bg: '#0C1428', cardSolid: '#15203B', soft: 'rgba(30, 44, 74, 0.72)',
      ink: '#F2F6FF', ink2: '#B1C1E0', muted: '#788BB0',
      edge: 'rgba(220, 235, 255, 0.14)', accent: '#7CA8FF', accentInk: '#07152D', accentSoft: 'rgba(124, 168, 255, 0.20)',
      warm: '#F5B763', warmSoft: 'rgba(245, 183, 99, 0.20)', good: '#4CE0A8',
      veil: 'linear-gradient(180deg, rgba(12, 20, 40, 0.34) 0%, rgba(12, 20, 40, 0.44) 55%, rgba(12, 20, 40, 0.72) 100%)'
    },
    qwen: {
      dark: false, pos: '74% 14%',
      bg: '#F8F4EC', cardSolid: '#FFFEFC', soft: 'rgba(237, 233, 244, 0.74)',
      ink: '#1A1F33', ink2: '#555E78', muted: '#858FA8',
      edge: 'rgba(26, 31, 51, 0.10)', accent: '#3D52A8', accentInk: '#FFFFFF', accentSoft: 'rgba(61, 82, 168, 0.14)',
      warm: '#C57838', warmSoft: 'rgba(197, 120, 56, 0.16)', good: '#298364',
      veil: 'linear-gradient(180deg, rgba(248, 244, 236, 0.24) 0%, rgba(248, 244, 236, 0.34) 55%, rgba(248, 244, 236, 0.62) 100%)'
    },
    glm: {
      dark: true, pos: '74% 12%',
      bg: '#141210', cardSolid: '#201C19', soft: 'rgba(46, 39, 34, 0.74)',
      ink: '#F7F1E8', ink2: '#C7BBB0', muted: '#8F8378',
      edge: 'rgba(255, 245, 232, 0.14)', accent: '#D8A657', accentInk: '#1A1308', accentSoft: 'rgba(216, 166, 87, 0.20)',
      warm: '#EC8A60', warmSoft: 'rgba(236, 138, 96, 0.20)', good: '#5AD198',
      veil: 'linear-gradient(180deg, rgba(20, 18, 16, 0.36) 0%, rgba(20, 18, 16, 0.48) 55%, rgba(20, 18, 16, 0.74) 100%)'
    }
  };
  let activeSkin = '';
  function resolveSkin(raw) {
    const s = String(raw || 'chatgpt').toLowerCase();
    const alias = { whale: 'deepseek', cat: 'gemini', capy: 'claude', pixel: 'chatgpt', gpt: 'chatgpt' };
    const key = alias[s] || s;
    return SKIN_THEMES[key] ? key : 'chatgpt';
  }
  function applyTheme(raw) {
    const sk = resolveSkin(raw);
    if (activeSkin === sk) return;
    activeSkin = sk;
    const th = SKIN_THEMES[sk];
    document.documentElement.dataset.skin = sk;
    document.documentElement.style.colorScheme = th.dark ? 'dark' : 'light';
    const root = document.documentElement.style;
    const vars = th.dark ? {
      card: 'rgba(18, 22, 32, 0.74)', headerBg: 'rgba(14, 18, 28, 0.66)',
      glassEdge: 'rgba(255, 255, 255, 0.13)', textHalo: 'rgba(0, 0, 0, 0.72)',
      dialogBg: 'rgba(20, 24, 34, 0.94)', inputBg: 'rgba(34, 42, 60, 0.76)',
      offBg: 'rgba(255, 255, 255, 0.04)', workBg: 'rgba(255, 255, 255, 0.10)',
      danger: '#FB7185', shadow: '0 2px 8px rgba(0, 0, 0, 0.30), 0 12px 32px rgba(0, 0, 0, 0.42)'
    } : {
      card: 'rgba(255, 255, 255, 0.74)', headerBg: 'rgba(255, 255, 255, 0.56)',
      glassEdge: 'rgba(255, 255, 255, 0.72)', textHalo: 'rgba(255, 255, 255, 0.90)',
      dialogBg: 'rgba(255, 255, 255, 0.94)', inputBg: th.soft,
      offBg: 'rgba(127, 127, 140, 0.07)', workBg: 'rgba(255, 255, 255, 0.68)',
      danger: '#BE3455', shadow: '0 2px 6px rgba(24, 18, 48, 0.05), 0 10px 28px rgba(24, 18, 48, 0.08)'
    };
    const tokens = {
      bg: th.bg, card: vars.card, 'card-solid': th.cardSolid, soft: th.soft,
      ink: th.ink, 'ink-2': th.ink2, muted: th.muted, edge: th.edge,
      accent: th.accent, 'accent-ink': th.accentInk, 'accent-soft': th.accentSoft,
      warm: th.warm, 'warm-soft': th.warmSoft, good: th.good,
      'glass-edge': vars.glassEdge, 'header-bg': vars.headerBg, 'text-halo': vars.textHalo,
      'dialog-bg': vars.dialogBg, 'input-bg': vars.inputBg,
      'off-bg': vars.offBg, 'work-bg': vars.workBg, danger: vars.danger, shadow: vars.shadow
    };
    for (const [k, v] of Object.entries(tokens)) root.setProperty('--' + k, v);
    const art = document.querySelector('.p-bg-art');
    const veil = document.querySelector('.p-bg-veil');
    if (art) {
      art.style.backgroundImage = `url('/pets/${sk}/wallpaper.jpg')`;
      art.style.backgroundPosition = th.pos;
    }
    if (veil) veil.style.background = th.veil;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', th.bg);
  }
  return {applyTheme,resolveSkin,get active(){return activeSkin}};
})();
