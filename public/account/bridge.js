(() => {
  'use strict';
  const encoded = document.currentScript.dataset.context;
  const { csrf, username, guest, imageScope, admin, canReturn } = JSON.parse(new TextDecoder().decode(
    Uint8Array.from(atob(encoded), char => char.charCodeAt(0))));
  document.currentScript.removeAttribute('data-context');
  let invalid = false;
  function expire() {
    if (invalid) return;
    invalid = true;
    document.documentElement.style.visibility = 'hidden';
    location.replace('/account');
  }
  async function request(url, options = {}) {
    if (invalid || !url.startsWith('/api/')) throw new Error('工作区已关闭');
    const headers = new Headers(options.headers);
    headers.set('X-Workspace', csrf);
    const res = await fetch(url, { ...options, headers, redirect: 'error', mode: 'same-origin' });
    if (res.status === 401 || res.status === 409) {
      expire();
      throw new Error('账号已变更');
    }
    return res;
  }
  window.salaryWorkspace = Object.freeze({ username, guest, request, imageScope, admin, canReturn });
  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel('salary-identity');
    channel.onmessage = expire;
  }
  addEventListener('pageshow', event => { if (event.persisted) expire(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) request('/api/mail/pet', { headers: { 'X-Salary-Mail': '1' } }).catch(() => {});
  });
  document.addEventListener('DOMContentLoaded', () => {
    if(location.pathname==='/home' && !document.getElementById('bankView')) return;
    const home=document.createElement('a');
    home.href='/home';home.textContent='综合账本';
    if(location.pathname==='/payroll'){document.querySelector('nav .logo').href='/home';return;}
    document.querySelector('.app-nav nav').prepend(home);
    const el = id => document.getElementById(id);
    const pay = document.createElement('a');
    pay.href = '/payroll';
    pay.textContent = '收入簿';
    pay.onclick = () => { pay.href = window.Attendance?.privacy ? '/payroll?private=1' : '/payroll'; };
    document.querySelector('.app-nav nav').append(pay);
    const choice = pay.cloneNode();
    choice.textContent = '拿月薪、按课时或按件计酬？到收入簿设置 →';
    document.querySelector('#onboardingModal p').after(choice);
    const entry = document.createElement('a');
    entry.href = '/account';
    entry.textContent = guest ? '体验账号 · 退出' : '我的账号';
    entry.title = username;
    document.querySelector('.app-nav nav').append(entry);
    for (const id of ['btnStorageFolder', 'btnOpenDataDir', 'btnLaunchWidget']) {
      el(id).style.display = 'none';
    }
    el('storageMessage').nextElementSibling.textContent = '请检查网络连接。若一直无法保存，请联系试用管理员。';
    el('saveIndicator').textContent = '已连接个人工作区';
    document.querySelector('.onboarding-badge').textContent = '欢迎使用薪动账本';
    document.querySelector('#onboardingModal p').textContent = '设置自己的工资与工作时间。考勤和账本会保存在此账号的独立工作区。';
    for (const label of document.querySelectorAll('.modal-subtitle')) {
      label.textContent = label.textContent.replace('本地自动持久保存', '保存到当前工作区');
    }
    if (guest) {
      const note = document.createElement('div');
      note.textContent = '体验模式 · 账本为虚构数据，退出后清除，请勿输入个人信息';
      note.style.cssText = 'background:#fef3c7;color:#92400e;padding:7px 12px;text-align:center;font-size:13px';
      document.body.prepend(note);
      el('inputImportJSON').closest('label').style.display = 'none';
      for (const input of document.querySelectorAll('input[type=file]')) input.disabled = true;
    }
  });
})();
