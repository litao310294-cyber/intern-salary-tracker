(() => {
  'use strict';

  const app = document.getElementById('app');
  const toast = document.getElementById('toast');
  const poster = document.getElementById('illustration');
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('salary-identity') : null;
  const attendance = '/home?section=attendance';
  const ledger = '/home?section=book';
  const identity = '/api/account/';
  const memoryPath = '/api/workspace/memory';
  const mailPath = '/api/mail/';
  let user = null, bootstrap = false, busy = false, toastTimer, view = '', generation = 0;
  const paths = {
    home: 'M3 10 12 3 21 10V21H15V14H9V21H3Z',
    mail: 'M3 5H21V19H3ZM3 6 12 13 21 6',
    memory: 'M4 4H18Q20 4 20 6V20H6Q4 20 4 18ZM4 18Q4 16 6 16H20M8 8H16M8 12H12',
    security: 'M12 2 21 6V11Q21 18 12 22 3 18 3 11V6ZM8 12 11 15 16 9',
    data: 'M12 3V15M7 10 12 15 17 10M4 15V20H20V15',
    feedback: 'M3 4H21V17H11L5 21V17H3ZM8 9H16M8 13H13',
    admin: 'M4 20V18Q4 14 10 14T16 18V20M10 3A4 4 0 1 0 10 11 4 4 0 1 0 10 3M17 10H23M20 7V13',
    calendar: 'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M9 15 11 17 15 13',
    wallet: 'M21 8H5A2 2 0 0 1 5 4H18V8M3 6V18Q3 20 5 20H21V8M21 12H15V16H21',
    exit: 'M10 4H4V20H10M10 12H21M16 7 21 12 16 17',
    next: 'M4 12H20M14 6 20 12 14 18',
    copy: 'M8 8H20V21H8ZM4 16V3H15',
    eye: 'M2 12Q12 -3 22 12 12 27 2 12ZM15 12A3 3 0 1 0 9 12A3 3 0 1 0 15 12Z',
    hidden: 'M2 2 22 22M3 10 2 12Q9 23 16 18M8 6Q16 2 22 12L20 15M10 10A3 3 0 0 0 14 14'
  };
  const icon = key => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
  const brand = '<div class="brand"><b>¥</b>薪动账本</div>';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const when = date => date ? escape(new Date(date).toLocaleString('zh-CN', {hour12:false})) : '暂无';
  const byId = id => document.getElementById(id);
  const field = (name, label, options) => `<label class="field" for="${name}">${label}</label><input id="${name}" name="${name}" ${options} required>`;
  const button = (action, text, style = 'outline', more = '') => `<button type="button" class="${style}" data-action="${action}" ${more}>${text}</button>`;
  const submit = (text, style = 'primary') => `<button type="submit" class="${style}">${text}</button>`;
  const secret = (name, label, reuse = false) => `
    <label class="field" for="${name}">${label}</label>
    <div class="secret"><input id="${name}" name="${name}" type="password" autocomplete="${reuse ? 'current-password' : 'new-password'}" minlength="10" maxlength="128" required placeholder="${reuse ? '输入当前密码' : '10–128 个字符'}">
    ${button('eye', icon('eye'), 'eye', 'aria-label="显示密码"')}</div>`;
  const plain = 'spellcheck="false" autocapitalize="none" autocorrect="off"';
  const role = () => user.guest ? '体验账号' : user.role === 'admin' ? '管理员' : '个人账号';

  function notice(text, error = false) {
    toast.textContent = text;
    toast.classList.toggle('bad', error);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.hidden = true, error ? 6600 : 3600);
  }

  function refreshIdentity() {
    app.replaceChildren();
    location.reload();
  }
  if (channel) channel.onmessage = event => {
    if (event.data === 'changed') refreshIdentity();
  };
  addEventListener('pagehide', event => {
    if (event.persisted) app.replaceChildren();
  });
  addEventListener('pageshow', event => {
    if (event.persisted) refreshIdentity();
  });

  async function request(path, data, method = data ? 'POST' : 'GET') {
    const headers = {};
    if (user) headers['X-Workspace'] = user.csrf;
    if (data) headers['Content-Type'] = 'application/json';
    if (path.startsWith(mailPath)) headers['X-Salary-Mail'] = '1';
    let response;
    try {
      response = await fetch(path, {
        method, cache: 'no-store', headers, redirect: 'error',
        body: data ? JSON.stringify(data) : undefined
      });
    } catch {
      throw new Error('暂时连不上服务，请稍后重试。');
    }
    if (user && response.status === 401) {
      refreshIdentity();
      throw new Error('登录已过期，请重新登录。');
    }
    if (response.ok && path === '/api/workspace/export') return response.blob();
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.error || '操作未成功，请稍后重试。');
    return result;
  }

  async function run(task) {
    if (busy) return;
    busy = true;
    const start = generation;
    app.setAttribute('aria-busy', 'true');
    try {
      await task();
    } catch (error) {
      if (start === generation) {
        const warning = byId('warning');
        if (warning) {
          warning.textContent = error.message;
          warning.hidden = false;
        } else notice(error.message, true);
      }
    } finally {
      busy = false;
      app.removeAttribute('aria-busy');
    }
  }

  function authFrame(content) {
    document.body.classList.add('welcome');
    app.innerHTML = `<main class="signin"><section class="auth">${brand}${content}</section></main>`;
    app.querySelector('.signin').prepend(poster.content.cloneNode(true));
  }

  function auth(mode) {
    const reset = mode === 'reset';
    const register = mode === 'register';
    const heading = reset ? '重置密码' : register ? bootstrap ? '创建管理员账号' : '创建个人账号' : '欢迎回来';
    const subtitle = reset ? '输入创建账号或上次改密后保存的恢复码。'
      : register ? bootstrap ? '在运行服务的电脑上打开 trial-data/bootstrap.txt，使用其中的一次性邀请码。' : '凭邀请码加入内测，创建你的独立工作区。'
      : '登录后继续查看你的考勤和收支。';
    document.title = `${heading} · 薪动账本`;
    authFrame(`
      <h1>${heading}</h1><p>${subtitle}</p>
      ${reset ? '' : `<nav class="segments" aria-label="进入工作区">
        <a href="#login" ${!register ? 'aria-current="page"' : ''}>登录</a>
        <a href="#register" ${register ? 'aria-current="page"' : ''}>邀请注册</a>
      </nav>`}
      <form id="${mode}">
        ${field('username', '用户名', `autocomplete="username" ${plain} minlength="3" maxlength="32" placeholder="用户名或手机号"`)}
        ${register ? '<p class="hint">3–32 位，支持中文、字母、数字和 _ . -。管理员可见用户名。手机号仅作用户名，暂不支持短信找回。</p>' : ''}
        ${reset ? field('recoveryCode', '恢复码', `autocomplete="off" ${plain} placeholder="输入上次保存的恢复码" maxlength="160"`) : ''}
        ${secret('password', reset ? '新密码' : '密码', mode === 'login')}
        ${register || reset ? secret('confirmPassword', '再次输入密码') : ''}
        ${register ? field('invite', '邀请码', `autocomplete="off" ${plain} maxlength="160" placeholder="输入一次性邀请码"`) : ''}
        ${reset ? '' : `<div class="line"><label class="check"><input name="remember" type="checkbox">记住我 30 天</label>
          ${register ? '' : '<a href="#reset">忘记密码？</a>'}</div>`}
        <p class="warning" id="warning" role="alert" hidden></p>
        ${submit(reset ? '重置密码' : register ? '创建账号' : '登录', 'primary wide')}
      </form>
      ${mode === 'login' ? `<div class="try">${button('guest', '免注册体验 2 小时 ' + icon('next'), 'text')}</div>`
        : reset ? '<a class="back" href="#login">返回登录</a>' : ''}`);
  }

  function codeBox(value) {
    return `<div class="code"><code>${escape(value)}</code>${button('copy', icon('copy') + '复制', 'outline')}</div>`;
  }

  function recovery(code) {
    view = 'recovery';
    document.title = '保存恢复码 · 薪动账本';
    authFrame(`<span class="tile">${icon('security')}</span><h1>保存你的恢复码</h1>
      <p>忘记密码时，需要用它找回账号。新恢复码只显示这一次，请保存在自己的密码管理器里。</p>
      ${codeBox(code)}
      <p class="hint">请勿转发给他人。若之前已有恢复码，旧码已失效。</p>
      ${button('saved', user ? '已保存，进入我的工作区' : '已保存，返回登录', 'primary wide')}`);
  }

  function overview() {
    return `<section class="hero">
      <div><small>${user.guest ? '体验空间' : '我的工作区'}</small><h1>你好，${escape(user.username)}</h1>
      <p>${user.guest ? '体验数据最多保留 2 小时。请勿填写真实个人信息。退出后可使用邀请码注册。' : '工资设置、考勤和收支记录都归这个账号单独管理。'}</p></div>
      <div class="buttons"><a class="btn white" href="/home">综合账本</a><a class="btn white" href="${attendance}">${icon('calendar')}考勤算薪</a>
      <a class="btn glass" href="/payroll">收入簿</a>
      <a class="btn glass" href="${ledger}">${icon('wallet')}收支记账</a></div>
    </section>
    ${user.guest ? `<section class="panel"><h2>准备好使用自己的账号了？</h2>
      <p>体验记录不会转入正式账号。注册后即可绑定邮箱，设置个人记忆。</p>
      <div class="buttons">${button('endGuest', '退出体验并注册', 'primary')}</div></section>` : `
    <section class="panel"><h2>开始使用</h2>
      ${step('calendar', '选择计薪方式', '设置月薪、日薪、按课时或按件收入，登记请假和到账。', '/payroll')}
      ${step('mail', '连接自己的 QQ 邮箱', '用招商银行一卡通的变动通知同步收支，可随时跳过。', '#mail')}
      ${step('wallet', '核对每一笔收支', '在账本里修改分类和备注，确认转入款项的来源。', ledger)}
    </section>
    ${user.role === 'admin' ? `<section class="panel compact">${step('admin', '邀请好友试用', '生成一次性邀请码，管理试用账号和反馈。', '#admin')}</section>` : ''}`}`;
  }

  function step(symbol, title, desc, href) {
    return `<a class="row step" href="${href}"><span class="tile">${icon(symbol)}</span>
      <div><h3>${title}</h3><p>${desc}</p></div>${icon('next')}</a>`;
  }

  function mail(state) {
    const pilot = state.iosDevice ? `<section class="panel">
      <div class="line"><h2>手机自动记账（iPhone + 安卓通用）</h2><span class="pill ${state.iosDevice.expires ? 'ok' : ''}">${state.iosDevice.expires ? '已开启' : '未开启'}</span></div>
      <p><strong>自动记账由你开启，随时可以撤销。</strong>无需提供银行卡密码、支付密码或短信验证码。</p>
      <p><strong>谁能看到？</strong> 同步后，服务器保存交易记录。具备相应权限的运维人员可能查看账目。隐藏金额只影响屏幕显示。</p>
      ${location.protocol==='http:'?'<p role="alert"><strong>当前网页使用 HTTP。</strong> 授权码和账目信息可能被截获，请勿用真实数据测试。</p>':''}
      <details class="mt"><summary>手机会读取、发送和保存什么？</summary>
      <p><strong>安卓 v0.9</strong> 系统通知权限可能覆盖所有应用。助手先核对来源，仅在本机分析所选应用的通知标题和内容，可能包含聊天消息。未绑定时仅在本机保留最近 10 条摘要。</p>
      <p>绑定后只发送设备码、来源、金额、交易类型，以及识别出的卡尾号、时间和支付渠道。通知原文、商户备注和余额不作为上传字段。自动识别可能出错，请核对。明文备用通道默认关闭，旧版可能自动降级到 HTTP，请更新。</p>
      <p><strong>iPhone 快捷指令</strong> 根据动作配置，可能把通知正文发给中转服务和账本服务器。请先检查筛选条件，避免转发聊天、验证码或余额。</p>
      <p><strong>停止与清除</strong> 在网页撤销设备码可停止该码写入。安卓可在系统设置关闭通知使用权，iPhone 可关闭自动化。清除本机记录或撤销授权不会删除云端历史账目。</p></details>
      <p class="hint">授权码用于写入账本，请勿分享授权码、专属链接或绑定后的快捷指令。</p>
      <p class="hint">${state.iosDevice.expires ? '有效期至 '+when(state.iosDevice.expires)+' · '+(state.iosDevice.lastSeen?'最近入账 '+when(state.iosDevice.lastSeen):'等待首笔消费通知') : '所有注册用户均可自助开启：先生成你的专属授权码，再按手机系统选下方按钮（90 天有效，随时可撤销重建）'}</p>
      <div class="buttons">
        ${state.iosDevice.expires ? button('iosIssue','重新生成授权码 / 链接','outline') + button('iosRevoke','撤销','danger') : button('iosIssue','生成专属授权码与链接','primary')}
        <a class="btn outline" href="/ledger-android.apk?v=9" download="xindong-ledger.apk" rel="noreferrer">下载安卓记账助手 APK</a>
        <a class="btn outline" href="/ledger-ios.shortcut" rel="noreferrer">下载 iPhone 快捷指令</a>
      </div>
      <div id="iosResult" role="status"></div>
      <details class="mt"><summary>安卓手机 3 步配置（直接装官方小 APK，免第三方软件）</summary>
        <ol class="mt">
          <li><h3>安装并打开「薪动账本」APK</h3><p>点上方「下载安卓记账助手 APK」（v0.9），安装后打开。</p></li>
          <li><h3>粘贴你的专属授权码</h3><p>点上方「生成专属授权码与链接」复制 <code>xd1_...</code>（或整条链接），在 APK 里点「粘贴设备授权码」绑定。</p></li>
          <li><h3>勾选银行并开通知权限</h3><p>勾选你要自动记账的银行 / 微信支付 / 支付宝，点「管理通知使用权」放行。小米/vivo/OPPO/华为若权限置灰，先点 APK 里的「应用详情」允许受限设置并将省电设为无限制。</p></li>
        </ol>
      </details>
      <details class="mt"><summary>iPhone 两种配置方式（二选一，30 秒搞定）</summary>
        <ol class="mt">
          <li><h3>方式 A（推荐 · 一键导入快捷指令）</h3><p>点上方「生成专属授权码与链接」→ 复制 <strong>设备授权码（xd1_…）</strong> → 点「下载 iPhone 快捷指令」导入 → 弹窗里粘贴授权码 → 在自动化里勾选要记账的银行/微信/支付宝 App 并开启「立即运行」即可。</p></li>
          <li><h3>方式 B（免下载 · 1 条链接手动建）</h3><p>在 iPhone「快捷指令」→「自动化」→「＋」→「收到通知」→ 选银行/微信/支付宝并勾选「立即运行」→ 添加「获取 URL 内容」→ 粘贴上方生成的 <strong>专属 HTTPS 推送链接</strong> → 展开选择 <strong>POST</strong>，请求体选 <strong>JSON</strong>（键填 <code>notice</code>，值选「快捷指令输入」；或请求体直接选「文件」并选「快捷指令输入」）→ 完成。</p></li>
        </ol>
      </details>
    </section>` : state.iosProbe?.expires > Date.now() ? `<section class="panel">
      <h2>iPhone 银行通知 · 联通测试</h2>
      <p>在 iOS 27 上添加后，检查银行列表并开启自动化。仅发送连接请求，不传通知正文，不入账。测试截止 ${when(state.iosProbe.expires)}。</p>
      <a class="btn primary" rel="noreferrer" href="${escape(state.iosProbe.url)}">添加银行快捷指令</a>
    </section>` : '';
    const linked = state.connected;
    const inbound = state.inboundEnabled && state.inboundAddress ? state.inboundAddress : '';
    const fc = state.forwardConfirm;
    const confirmCard = fc ? `<section class="panel">
      <div class="line"><h2>收到转发确认邮件！</h2><span class="pill ok">${escape(fc.provider || '待确认')}</span></div>
      <p><strong>${escape(fc.subject || '邮箱自动转发确认')}</strong>（${when(fc.received)}）</p>
      <p class="hint">点击下方链接即可完成邮箱自动转发验证；验证完成后点「已确认，清除」。此信息 24 小时后自动失效。</p>
      ${fc.code ? `<p class="mt">验证码 / 确认码：</p>${codeBox(fc.code)}` : ''}
      <div class="buttons">
        ${(fc.urls || []).map((u, i) => /^https:\/\//i.test(u) ? `<a class="btn primary" href="${escape(u)}" target="_blank" rel="noopener noreferrer">${i === 0 ? '一键打开确认链接' : '备用确认链接 ' + (i + 1)}</a>` : '').join('')}
        ${button('dismissConfirm', '已确认，清除', 'outline')}
      </div>
    </section>` : '';
    const inboundCard = inbound ? `${confirmCard}<section class="panel">
      <div class="line"><h2>专属收信邮箱（推荐 · 免授权码）</h2><span class="pill ok">${state.lastInboundAt ? '自动收信中' : '已就绪'}</span></div>
      <p>不用去招行改预留邮箱、<strong>无需授权码</strong>！把原有邮箱的招行通知自动转发到下方专属地址即可。解析入账后立即丢弃原文。</p>
      ${codeBox(inbound)}
      <p class="hint">支持招行直发与 QQ/163/Gmail 等自动转发 · 仅保留来自 95555@message.cmbchina.com 的「一卡通账户变动通知」${state.lastInboundAt ? ' · 最近收信 ' + when(state.lastInboundAt) : ''}${state.inboundCount ? ' · 已自动入账 ' + state.inboundCount + ' 笔' : ''}</p>
      <div class="buttons">
        <a class="btn primary" href="https://mail.qq.com/" target="_blank" rel="noopener noreferrer">一键打开 QQ 邮箱</a>
        <a class="btn outline" href="https://mail.163.com/" target="_blank" rel="noopener noreferrer">打开 163 邮箱</a>
        <a class="btn outline" href="https://mail.google.com/mail/u/0/#settings/fwdandpop" target="_blank" rel="noopener noreferrer">打开 Gmail 设置</a>
        ${button('copySender', icon('copy') + '复制招行发件地址', 'outline')}
      </div>
      <ol>
        <li><h3>方式 A（推荐 · 不改招行）：设置邮箱自动转发</h3><p>点上方「一键打开 QQ 邮箱」（或其他邮箱）→「设置」→「收信规则」→ 添加规则：发件人包含 <strong>95555@message.cmbchina.com</strong> → 自动转发到上方专属地址。QQ 邮箱发出的转发确认邮件会自动显示在本页顶部，点一下即可完成验证！</p></li>
        <li><h3>方式 B：招行 App 直接填专属地址</h3><p>若你在招行 App 可修改一卡通通知邮箱，搜索「账务变动通知」→ 一卡通 → 开启 Email 通知并粘贴上方专属地址（建议起点设为 0 元）。</p></li>
        <li><h3>自动入账看账</h3><p>消费或入账后几秒内自动出现在账本中，可在「收支记账」页修改分类和备注。</p></li>
      </ol>
      <div class="buttons"><a class="btn outline" href="${ledger}">查看账本</a><a class="btn outline" href="/guide" target="_blank" rel="noopener">查看图文教程（可发给好友）</a></div>
    </section>` : '';
    const imapBody = `<div class="line"><h2>QQ 邮箱（IMAP）</h2><span class="pill ${linked && !state.error ? 'ok' : ''}">${state.error ? '请检查' : linked ? '已连接' : '未连接'}</span></div>
      ${state.error ? `<p class="warning" role="alert">${escape(state.error)}</p>` : ''}
      ${linked ? `<h3 class="mt">${escape(state.account)}</h3>
        <p>${state.remembered ? '已加密保存授权码，退出或重启后仍可继续同步。' : '临时连接在主动退出、撤销登录或服务重启后失效。'}</p>
        <p>最近检查时间 ${when(state.lastCheck)}${state.busy ? ' · 正在同步…' : ''}</p>
        <div class="buttons">${button('sync', '立即同步', 'primary', state.busy ? 'disabled' : '')}<a class="btn outline" href="${ledger}">查看账本</a>
        ${button('disconnect', '断开并清除授权码', 'danger')}</div>`
      : `<p>当前支持招商银行一卡通通知。每次可连接一个邮箱。</p>
        <form id="connect" autocomplete="off">
          ${field('email', 'QQ 号或 QQ 邮箱地址', `maxlength="80" ${plain} inputmode="email" placeholder="输入 QQ 号或完整邮箱地址"`)}
          ${field('code', 'IMAP 授权码', `type="password" maxlength="80" autocomplete="off" placeholder="请勿输入 QQ 登录密码"`)}
          ${state.canRemember ? '<label class="check mt"><input name="remember" type="checkbox">加密保存授权码，服务重启后继续同步</label>' : ''}
          <p class="hint">授权码交由本服务连接邮箱。仅测试连接不会保存授权码。加密保存后，退出或重启后仍可继续同步。临时连接在主动退出、撤销登录或服务重启后失效。</p>
          <div class="buttons">${submit('连接并同步')}${button('test', '仅测试连接')}${state.remembered ? button('disconnect', '清除已存授权码', 'danger') : ''}</div>
          <p id="mailResult" role="status"></p>
        </form>`}`;
    if (inbound) {
      return `${pilot}${inboundCard}
      <section class="panel"><details ${linked || state.error ? 'open' : ''}>
        <summary>备用方式：连接自己的 QQ 邮箱（IMAP 授权码）</summary>
        <div class="mt">${imapBody}</div>
        <details class="mt"><summary>想更换或取消 QQ 邮箱绑定？</summary><p>先断开当前连接，再填写新邮箱。断开后仍能查看和分类已同步的流水。要彻底撤销授权，请同时在 QQ 邮箱授权管理中删除授权码。</p></details>
      </details></section>`;
    }
    return `${pilot}<section class="panel">${imapBody}</section>
    <section class="panel guide"><h2>第一次连接</h2>
      <ol>
        <li><h3>开通招行邮件通知</h3><p>在招商银行 App 搜索「账务变动通知」，选中一卡通，开启 Email 通知并填写自己的 QQ 邮箱。需要记录小额交易时，可将通知起点设为 0 元。是否包含余额由你决定。</p></li>
        <li><h3>确认收件箱有通知</h3><p>查看是否收到来自 95555@message.cmbchina.com 的「一卡通账户变动通知」。只有经这张卡入账或扣款且收到对应邮件的交易才会同步。</p></li>
        <li><h3>生成 QQ 邮箱授权码</h3><p>登录网页版 QQ 邮箱，从「设置」进入「账号与安全」，在安全设置中找到 IMAP/SMTP 服务，开启后生成授权码。请只在你信任的服务里输入，切勿发送给好友或管理员。</p></li>
        <li><h3>测试后同步</h3><p>在上方填写 QQ 号和授权码，先点「仅测试连接」，再点「连接并同步」。测试通过只代表能登录邮箱，实际交易请在收支账本核对。</p></li>
      </ol>
      <details><summary>想更换或取消绑定？</summary><p>先断开当前连接，再填写新邮箱。断开后仍能查看和分类已同步的流水。换邮箱会切换到独立账本，原账本仍保留在工作区。要彻底撤销邮箱授权，请同时在 QQ 邮箱的授权管理中删除对应授权码。</p></details>
    </section>`;
  }

  function memory({enabled, items}) {
    return `<section class="panel">
      <div class="row"><div><h2>允许 Agent 使用个人记忆</h2>
        <p>默认关闭。关闭后保留已存内容，你仍可以查看和删除。这里只管理记忆，不会发起对话。</p></div>
        ${button('toggle', '<span></span>', 'switch', `role="switch" aria-checked="${!!enabled}" aria-label="允许 Agent 使用个人记忆"`)}</div>
      ${enabled ? `<form id="addMemory">
        <label class="field" for="text">添加一条偏好</label>
        <textarea id="text" name="text" rows="3" maxlength="500" placeholder="例如，我希望按自然月看收支。请勿填写密码、授权码等敏感信息。" required></textarea>
        <div class="buttons">${submit('保存记忆')}</div>
      </form>` : ''}
    </section>
    <section class="panel"><div class="line"><h2>已保存的记忆 · ${items.length}</h2>
      ${items.length ? button('clear', '清空全部', 'danger') : ''}</div>
      ${items.map(item => `<div class="row"><div><div class="preserve">${escape(item.text)}</div>
        <p>${when(item.updatedAt)}</p></div>${button('forget', '删除', 'danger', `data-id="${escape(item.id)}"`)}</div>`).join('') || '<p>暂无记忆。</p>'}</section>`;
  }

  function security({devices}) {
    return `<section class="panel"><h2>登录设备</h2><p>以下列出仍然有效的登录会话。</p>
      ${devices.map(d => `<div class="row"><div><h3>${escape(d.label || '浏览器')}</h3>
        <p>最近使用 ${when(d.lastSeenAt)}<br>到期时间 ${when(d.expiresAt)}</p></div>
        ${d.current ? '<span class="pill ok">当前设备</span>' : button('revoke', '退出设备', 'outline', `data-id="${escape(d.id)}"`)}</div>`).join('')}
    </section>
    <section class="panel"><h2>修改密码</h2>
      <p>修改后所有设备都会退出登录。请保存新恢复码，旧恢复码将失效。</p>
      <form id="changePassword">
        <input type="text" name="username" autocomplete="username" value="${escape(user.username)}" hidden readonly>
        ${secret('currentPassword', '当前密码', true)}${secret('password', '新密码')}${secret('confirmPassword', '再次输入新密码')}
        <div class="buttons">${submit('修改密码')}</div>
      </form></section>`;
  }

  function data() {
    return `<section class="panel"><h2>导出工作区</h2><p>下载个人工作区数据。文件可能包含工资和账本信息，请妥善保管。</p>
      <div class="buttons">${button('download', icon('data') + '下载数据', 'primary')}</div></section>
      ${user.role === 'admin' || user.canReturn ? '<section class="panel"><h2>管理员账号</h2><p>管理员账号暂不支持自行注销。</p></section>' :
      `<section class="panel"><h2>永久注销账号</h2><p>账号和工作区内的考勤、收支、邮箱配置及记忆将一并删除，无法撤销。请先导出要保留的数据。</p>
        <details><summary class="red">我要注销此账号</summary>
          <form id="delete">
            <input type="text" name="username" autocomplete="username" value="${escape(user.username)}" hidden readonly>
            ${secret('password', '输入当前密码确认身份', true)}
            <label class="check mt"><input type="checkbox" required>我已备份所需数据，确认永久删除</label>
            <div class="buttons">${submit('永久注销账号', 'destroy')}</div>
          </form></details></section>`}`;
  }

  function feedback() {
    return `<section class="panel"><h2>向内测管理员反馈</h2>
      <p>反馈会连同用户名一起提交。请勿包含真实账单、手机号、银行卡号、密码或授权码。</p>
      <form id="feedback">
        <label class="field" for="message">问题或建议</label>
        <textarea rows="6" name="message" id="message" maxlength="1000" placeholder="你做了什么操作？看到了什么结果？希望怎样改进？" required></textarea>
        <div class="buttons">${submit('提交反馈')}</div>
      </form></section>`;
  }

  const price = n => '¥' + ((n || 0)/1e6).toFixed(4);
  const fields = {perMinute:'每分钟次数',dailyCalls:'每人每日次数',dailyTokens:'每人每日 Token',
    userDay:'每人每天（元）',siteDay:'平台每天（元）',siteMonth:'平台每月（元）',
    input:'主模型输入',output:'主模型输出',backupInput:'备用输入',backupOutput:'备用输出'};
  let roster = [];
  function liveCosts(m) {
    const s=m.settings;
    const rows=new Map(m.usage.map(x=>[x.owner,x]));
    return `<div class="row"><h2>在线 AI · ${m.enabled===false || !s.enabled?'已暂停':'费用预估'}</h2>
      <span>${escape(m.day)} · 北京时间</span></div>
      <p>今日 ${price(m.dayCost)} / ¥${s.siteDay}　 本月 ${price(m.monthCost)} / ¥${s.siteMonth}</p>
      <p>近 24 小时活跃会话用户 ${m.active} 人 · 今日调用 ${m.calls} 次 · AI 用户 ${m.usage.length} 人</p>
      <p>${m.usage.reduce((n,x)=>n+x.input+x.output,0)} Token · 其中 ${m.usage.reduce((n,x)=>n+x.estimates,0)} 次按预留量估算 · 失败 ${m.usage.reduce((n,x)=>n+x.failures,0)} 次</p>
      <p class="hint">每 15 秒刷新。按后台单价估算，含备用调用、未结算和失败预留。供应商账单为准。用途按关键词粗分，不保留聊天原文。</p>
      ${m.models.map(x=>`<p>${escape(x.model)} · ${escape(x.purpose)} · ${x.calls} 次 · ${price(x.cost)}</p>`).join('')}
      <h3>账号用量</h3>
      ${roster.map(u=>{
        const x=rows.get(u.id), paused=m.paused.includes(u.id);
        const factor=m.factors[u.id]||1;
        const warn=x && Math.max(x.calls/s.dailyCalls,(x.input+x.output)/s.dailyTokens,x.cost/1e6/s.userDay)>=0.8*factor;
        return `<div class="row"><div><b>${escape(u.username)}</b> ${warn?' · 接近或达到上限':''}
          <p>${x?x.calls+' 次 · 输入 '+x.input+' / 输出 '+x.output+' · '+price(x.cost)+' · 最近 '+when(x.last):'今天未调用'}</p></div>
          ${button('aiFactor','日额度 ×'+factor,'outline','data-id="'+escape(u.id)+'" data-factor="'+factor+'"')}${button('pauseAI',paused?'恢复 AI':'暂停 AI','outline','data-id="'+escape(u.id)+'" data-paused="'+paused+'"')}</div>`;
      }).join('')}`;
  }
  function operations(m) {
    return `<section class="panel"><div class="buttons">${button('userView','切换为普通用户','primary')}${button('logout','退出登录')}</div>
      <p>切换后仅当前会话降权，仍使用自己的真实账本。恢复管理权限需重新验证密码。</p></section>
      <section class="panel"><div id="liveCosts">${liveCosts(m)}</div>
      <details><summary>调整用量和单价</summary><form id="aiBudget">
      <label>在线服务<select name="enabled"><option value="yes">开启</option><option value="no" ${m.settings.enabled?'':'selected'}>暂停全站在线 AI</option></select></label>
      <label>模型策略<select name="route">${Object.entries({auto:'主模型失败时使用备用模型',primary:'只使用主模型',backup:'只使用备用模型'}).map(([k,v])=>'<option value="'+k+'" '+(m.settings.route===k?'selected':'')+'>'+v+'</option>').join('')}</select></label>
      <p>单价按人民币元 / 百万 Token 填写。变更仅用于后续请求。</p>
      ${Object.entries(fields).map(([key,name])=>`<label>${name}<input name="${key}" type="number" step="${['dailyCalls','dailyTokens','perMinute'].includes(key)?1:'any'}" min="${['dailyCalls','dailyTokens','perMinute'].includes(key)?1:0.000001}" max="1000000" required value="${m.settings[key]}"></label>`).join('')}
      <button class="primary">保存设置</button></form></details></section>`;
  }
  setInterval(async ()=>{
    const el=byId('liveCosts');
    if(!el || document.hidden || busy || user?.role!=='admin') return;
    try {
      const m=await request(identity+'meter');
      if(el.isConnected && !busy) el.innerHTML=liveCosts(m);
    } catch { if(el.isConnected) el.textContent='刷新失败，请重新打开管理页。'; }
  },15000);
  function admin({users, feedback, meter}) {
    roster=users;
    return operations(meter)+`<section class="panel"><div class="row"><div><h2>邀请好友</h2>
      <p>每个邀请码只能使用一次，7 天内有效。请私下发给受邀人。</p>
      ${['127.0.0.1','localhost'].includes(location.hostname) ? '<p class="hint">当前地址只在本机有效。好友远程加入需要能访问的 HTTPS 站点。</p>' : ''}</div>
      <div class="buttons">${button('invite', '生成邀请码', 'primary')}
      ${button('inviteTen', '批量生成 10 个', 'outline')}</div></div><div id="invitation" role="status"></div>
    </section>
    <section class="panel"><h2>试用账号 · ${users.length}</h2>
      ${users.map(u => `<div class="row"><div><h3>${escape(u.username)}</h3><p>${u.disabled ? '已停用 · ' : ''}注册于 ${when(u.createdAt)}</p></div>
        ${u.role === 'admin' ? '<span class="pill ok">管理员</span>' : button('disable', u.disabled ? '重新启用' : '停用', u.disabled ? 'outline' : 'danger', `data-id="${escape(u.id)}" data-disabled="${!!u.disabled}"`)}</div>`).join('')}
    </section>
    <section class="panel"><h2>收到的反馈 · ${feedback.length}</h2>
      ${feedback.map(f => `<div class="row"><div><h3>${escape(f.username)}</h3><p class="preserve">${escape(f.message)}</p><p>${when(f.createdAt)}</p></div></div>`).join('') || '<p>暂无反馈。</p>'}
    </section>`;
  }

  const tabs = {
    home: ['工作区', overview],
    mail: ['邮箱同步', mail, mailPath + 'status'],
    memory: ['个人记忆', memory, memoryPath],
    security: ['账号安全', security, identity + 'devices'],
    data: ['数据管理', data],
    feedback: ['意见反馈', feedback],
    admin: ['运营管理', admin, identity + 'admin']
  };

  let themedUser, themeScript;
  function syncTheme() {
    if (user === themedUser) return;
    themedUser = user;
    if (!user) {
      window.LedgerTheme?.applyTheme('deepseek');
      return;
    }
    const current = user;
    if (!window.LedgerTheme && !themeScript) {
      themeScript = document.createElement('script');
      themeScript.src = '/ledger-theme.js?v=20261230';
      themeScript.onerror = () => { themeScript = null; };
      document.head.append(themeScript);
    }
    const month = new Date().toISOString().slice(0, 7);
    fetch('/api/payroll?month=' + month, {
      headers: { 'X-Workspace': current.csrf }, cache: 'no-store', redirect: 'error'
    }).then(response => response.ok ? response.json() : null).catch(() => null).then(data => {
      const apply = () => {
        if (user === current) window.LedgerTheme?.applyTheme(data?.skin || 'deepseek');
      };
      if (window.LedgerTheme) apply();
      else themeScript?.addEventListener('load', apply, { once: true });
    });
  }

  async function render(result) {
    syncTheme();
    if (view === 'recovery') return;
    const ticket = ++generation;
    const hash = location.hash.slice(1);
    if (!user) {
      view = ['login', 'register', 'reset'].includes(hash) ? hash : bootstrap ? 'register' : 'login';
      auth(view);
      return;
    }
    const available = Object.keys(tabs).filter(key => user.guest ? key === 'home' : key !== 'admin' || user.role === 'admin');
    view = available.includes(hash) ? hash : 'home';
    const [title, panel, path] = tabs[view];
    document.title = `${title} · 薪动账本`;
    document.body.classList.remove('welcome');
    app.innerHTML = `<header><div class="top">${brand}
      <nav aria-label="功能切换"><a href="${attendance}">考勤算薪</a><a href="${ledger}">收支记账</a><a href="#home" aria-current="page">我的账号</a></nav>
      ${button('logout', icon('exit') + '退出登录', 'text')}</div></header>
      <div class="layout"><aside>
        <div class="profile"><span>${escape(Array.from(user.username)[0])}</span><div><h3>${escape(user.username)}</h3><p>${role()}</p></div></div>
        <nav aria-label="账号管理">${available.map(key => `<a href="#${key}" ${key === view ? 'aria-current="page"' : ''}>${icon(key)}${tabs[key][0]}</a>`).join('')}</nav>
      </aside><main id="panel">
        ${view === 'home' ? '' : `<h1>${title}</h1>`}
        ${user.canReturn?`<section class="panel"><details ${hash==='admin'?'open':''}><summary>恢复管理员身份</summary><form id="returnAdmin"><label>当前密码<input type="password" name="password" autocomplete="current-password" required></label><button class="primary">验证并返回管理</button></form></details></section>`:''}
      <div id="content"><p role="status">加载中…</p></div>
      </main></div>`;
    try {
      const data = result || (path ? await request(path) : {});
      if (ticket === generation) byId('content').innerHTML = panel(data);
    } catch (error) {
      if (ticket === generation) {
        byId('content').innerHTML = `<div class="panel"><p class="warning">${escape(error.message)}</p>${button('retry', '重试')}</div>`;
      }
    }
  }

  function go(hash) {
    view = '';
    history.replaceState(null, '', '/account#' + hash);
    render();
  }

  async function accountAction(action, body) {
    if (body.confirmPassword !== undefined && body.confirmPassword !== body.password) {
      throw new Error('两次输入的密码不一致。');
    }
    delete body.confirmPassword;
    if (action === 'delete' && !confirm('确认永久注销账号并删除整个工作区？操作无法撤销。')) return;
    const result = await request(identity + action, body);
    if (action === 'feedback') {
      if (view === 'feedback') byId('feedback').reset();
      return notice('已将反馈发送给管理员。');
    }
    user = result.user || null;
    bootstrap = false;
    channel?.postMessage('changed');
    toast.hidden = true;
    if (result.recoveryCode) return recovery(result.recoveryCode);
    if (action === 'returnAdmin' || (action === 'login' && location.hash==='#admin' && user.role==='admin')) return go('admin');
    if (action === 'login' || action === 'guest' || action === 'userView') {
      location.replace('/home');
    } else if (action === 'delete') {
      go('login');
      notice('账号已注销。');
    } else {
      go('login');
    }
  }

  async function mailAction(action, form) {
    if (action === 'disconnect' && !confirm('断开当前邮箱并清除授权码？已同步的历史记录会保留。')) return;
    const data = {};
    if (form) {
      if (!form.reportValidity()) return;
      data.email = form.elements.email.value.trim();
      data.code = form.elements.code.value.trim();
      if (action === 'connect') {
        data.remember = !!form.elements.remember?.checked;
        form.elements.code.value = '';
      }
    }
    const ticket = generation;
    if (byId('mailResult')) byId('mailResult').textContent = action === 'test' ? '正在测试连接…' : '正在连接邮箱…';
    let result;
    try {
      result = await request(mailPath + action, data);
    } finally {
      if (ticket === generation && byId('mailResult')) byId('mailResult').textContent = '';
    }
    if (ticket !== generation) return;
    if (action === 'test') {
      if (!result.tested) throw new Error(result.error || '连接测试未通过。');
      byId('mailResult').textContent = '测试通过，点击「连接并同步」开始记账。';
      return;
    }
    if (result.error && action === 'connect' && !result.connected) throw new Error(result.error);
    await render(result);
    if (!result.error) notice(action === 'disconnect' ? '已清除邮箱授权。' : '邮箱状态已更新。');
  }

  async function updateMemory(data, method) {
    const ticket = generation;
    const result = await request(memoryPath, data, method);
    if (ticket === generation) await render(result);
  }

  app.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    run(async () => {
      if (byId('warning')) byId('warning').hidden = true;
      if (form.id === 'connect') return mailAction('connect', form);
      const body = Object.fromEntries(new FormData(form));
      if (form.id === 'returnAdmin') return accountAction('returnAdmin',body);
      if (form.id === 'aiBudget') {
        if (!confirm('确认更新全站 AI 用量上限和估算单价？')) return;
        const data={enabled:body.enabled==='yes',route:body.route};
        for(const key of Object.keys(fields)) data[key]=Number(body[key]);
        await request(identity+'aiBudget',data);
        await render();
        return notice('AI 用量设置已更新');
      }
      if (form.id === 'addMemory') return updateMemory({ text: body.text.trim() });
      if (form.elements.remember) body.remember = form.elements.remember.checked;
      for (const key of ['username', 'recoveryCode', 'invite', 'message']) {
        if (key in body) body[key] = body[key].trim();
      }
      return accountAction(form.id === 'changePassword' ? 'password' : form.id, body);
    });
  });

  app.addEventListener('click', event => {
    if (busy && event.target.closest('a')) {
      event.preventDefault();
      return;
    }
    const btn = event.target.closest('button[data-action]');
    if (!btn || busy) return;
    const { action, id, disabled } = btn.dataset;
    if (action==='iosIssue' || action==='iosRevoke') return run(async()=>{
      const result=byId('iosResult');
      if(action==='iosRevoke' && !confirm('撤销后，旧链接/设备将无法继续写入账本。'))return;
      const data=await request('/api/ios/device',{action:action==='iosIssue'?'issue':'revoke'});
      if(!data.device)return render();
      if(!result?.isConnected)return;
      btn.hidden=true;
      const origin = data.pushOrigin || 'https://ledger.crestkit.cn';
      const pushUrl = origin + '/api/ios/push/' + data.device;
      result.innerHTML='<p class="mt"><strong>① 设备授权码（安卓 APK / iPhone 快捷指令通用，仅显示一次）：</strong></p>'
        + codeBox(data.device)
        + '<p class="mt"><strong>② 专属 HTTPS 推送链接（iPhone 手动建快捷指令直接粘贴到 URL 栏）：</strong></p>'
        + codeBox(pushUrl)
        + '<p class="hint">以上两者绑定同一账号，切勿发给他人。微信内若无法下载 APK，请点右上角「…」选择「在浏览器打开」。</p>'
        + '<div class="buttons"><a class="btn primary" href="/ledger-android.apk?v=9" download="xindong-ledger.apk" rel="noreferrer">下载安卓 APK</a><a class="btn outline" href="/ledger-ios.shortcut" rel="noreferrer">下载 iPhone 快捷指令</a>'+button('iosRevoke','撤销此授权','danger')+'</div>';
    });
    run(async () => {
      if (byId('warning')) byId('warning').hidden = true;
      switch (action) {
        case 'retry': return render();
        case 'userView': return accountAction('userView',{});
        case 'aiFactor': {
          const v=prompt('调整此账号每日次数、Token 和费用的倍数（0.5、1、2 或 5）。平台总上限仍然有效。',btn.dataset.factor);
          if(v===null)return;
          await request(identity+'aiFactor',{id,factor:Number(v)});
          return render();
        }
        case 'pauseAI':
          await request(identity+'pauseAI',{id,paused:btn.dataset.paused!=='true'});
          return render();
        case 'eye': {
          const input = btn.previousElementSibling;
          const reveal = input.type === 'password';
          input.type = reveal ? 'text' : 'password';
          btn.innerHTML = icon(reveal ? 'hidden' : 'eye');
          btn.setAttribute('aria-label', reveal ? '隐藏密码' : '显示密码');
          return;
        }
        case 'guest':
        case 'logout': return accountAction(action, {});
        case 'endGuest': await accountAction('logout', {}); return go('register');
        case 'saved': return go(user ? 'home' : 'login');
        case 'copy':
          try {
            await navigator.clipboard.writeText(btn.previousElementSibling.textContent);
            notice('已复制，请妥善保管。');
          } catch {
            const selection = window.getSelection();
            selection.selectAllChildren(btn.previousElementSibling);
            notice('请手动复制选中的内容。');
          }
          return;
        case 'toggle': return updateMemory({ enabled: btn.getAttribute('aria-checked') !== 'true' });
        case 'forget':
          if (confirm('确认删除这条个人记忆？')) return updateMemory({id}, 'DELETE');
          return;
        case 'clear':
          if (confirm('确认永久删除全部个人记忆？')) return updateMemory({all:true}, 'DELETE');
          return;
        case 'revoke':
          if (!confirm('将此设备退出登录？')) return;
          await request(identity + 'revoke', {id});
          return render();
        case 'download': {
          const blob = await request('/api/workspace/export');
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = '薪动账本-工作区-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(link.href), 60000);
          return;
        }
        case 'inviteTen':
        case 'invite': {
          if (byId('invitation')?.childElementCount && !confirm('请先保存本页已有的邀请码。继续生成后旧码仍有效，但无法再次查看。')) return;
          const result = await request(identity + 'invite', { count: action === 'inviteTen' ? 10 : 1 });
          if (view === 'admin' && byId('invitation')) {
            const codes = result.invites || [result.invite];
            byId('invitation').innerHTML = `<p>共 ${codes.length} 个，${when(result.expiresAt)} 到期。每人一个，请在离开页面前分别复制。</p>` +
              codes.map(codeBox).join('');
          }
          return;
        }
        case 'disable':
          if (disabled !== 'true' && !confirm('停用这个账号并撤销其所有登录会话？')) return;
          await request(identity + 'disable', {id, disabled: disabled !== 'true'});
          return render();
        case 'copySender':
          try {
            await navigator.clipboard.writeText('95555@message.cmbchina.com');
            notice('已复制招行发件地址：95555@message.cmbchina.com');
          } catch {
            notice('请手动复制：95555@message.cmbchina.com');
          }
          return;
        case 'dismissConfirm':
          await request(mailPath + 'dismiss-confirm', {});
          notice('已清除转发确认提示。');
          return render();
        case 'test': return mailAction('test', byId('connect'));
        case 'sync':
        case 'disconnect': return mailAction(action);
      }
    });
  });

  async function start() {
    try {
      const result = await request(identity + 'me');
      user = result.user;
      bootstrap = result.bootstrap;
      await render();
    } catch (error) {
      app.innerHTML = '<main class="starting"><h1>暂时无法打开工作区</h1><p>请检查网络并刷新重试。</p><a href="/account">刷新页面</a></main>';
    }
  }
  addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || busy || !user) return;
    try {
      const previous = user;
      const result = await request(identity + 'me');
      if (previous === user && result.user?.csrf !== user.csrf) refreshIdentity();
    } catch { /* 操作时重新确认会话。 */ }
  });
  start();
})();
