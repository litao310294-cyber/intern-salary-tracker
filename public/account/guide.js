(() => {
  'use strict';
  const toast = document.getElementById('toast');
  let timer;
  function show(text) {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { toast.hidden = true; }, 2400);
  }
  document.addEventListener('click', async event => {
    const btn = event.target.closest('button[data-copy]');
    if (!btn) return;
    const value = btn.dataset.copy;
    try {
      await navigator.clipboard.writeText(value);
      show('已复制：' + value);
    } catch {
      show('请长按复制：' + value);
    }
  });
})();
