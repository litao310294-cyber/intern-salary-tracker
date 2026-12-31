'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { createWorkspace } = require('./server');
const { createAccounts } = require('./multi/accounts');
const { createMemory } = require('./multi/memory');
const { createPayroll, InputError } = require('./multi/payroll');
const {createFinance}=require('./multi/finance');
const Money=require('./public/money');
const {createClassifier} = require('./multi/classifier');
const { createAgent } = require('./multi/agent');
const {
  headers: mailHeaders, isNotice, isForwardedNotice, stripQuotes,
  forwardedNoticeKey, messageText, rawHtmlParts, extractForwardConfirm, parseNotice
} = require('./mail/notice');

const PUBLIC = path.join(__dirname, 'public');
const responseTypes = {
  '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.gif': 'image/gif'
};
const allowed = new Set(['GET /api/state', 'GET /api/mascot-image',
  'POST /api/day', 'POST /api/settings', 'POST /api/import', 'POST /api/upload-mascot',
  'POST /api/sync', 'POST /api/close-and-save']);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
function asset(res, name, cacheControl = '') {
  const target = path.resolve(PUBLIC, '.' + name);
  const type = responseTypes[path.extname(target)];
  if (!target.startsWith(PUBLIC + path.sep) || !type || !fs.statSync(target, { throwIfNoEntry: false })?.isFile()) {
    return json(res, 404, { error: '资源不存在' });
  }
  res.writeHead(200, { 'Content-Type': type, ...(cacheControl ? { 'Cache-Control': cacheControl } : {}) });
  fs.createReadStream(target).on('error', () => res.destroy()).pipe(res);
}
function masterKey(file, isNew) {
  if (isNew && !fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, crypto.randomBytes(32), { mode: 0o600, flag: 'wx' });
  }
  if (!fs.existsSync(file) || fs.statSync(file).size !== 32) {
    throw new Error('邮箱密钥文件缺失或损坏，请先恢复原密钥。');
  }
  return fs.readFileSync(file);
}
async function memoryBody(req, limit=4096) {
  let raw = '';
  req.setEncoding('utf8');
  for await (const part of req) {
    if (raw.length + part.length > limit) return null;
    raw += part;
  }
  try { return JSON.parse(raw); } catch { return null; }
}

async function rawBody(req, limit = 384 * 1024) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > limit) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}
function extractEmail(value) {
  const s = String(value || '').trim();
  const m = /^(?:[^<>]*<([^<>]+)>|([^<>\s]+))$/.exec(s);
  return m ? (m[1] || m[2]).trim().toLowerCase() : '';
}
function verifyInboundSignature(secret, ts, bodyBuf, sigHex, maxSkewMs = 300_000) {
  if (!/^\d{10,16}$/.test(ts || '') || !/^[0-9a-f]{64}$/i.test(sigHex || '')) return false;
  const parsedTs = Number(ts);
  if (!Number.isFinite(parsedTs) || Math.abs(Date.now() - parsedTs) > maxSkewMs) return false;
  const expected = crypto.createHmac('sha256', secret)
    .update(ts + '.')
    .update(bodyBuf)
    .digest();
  const got = Buffer.from(sigHex, 'hex');
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

function createTrial({ dir, keyFile, origin = '', allowInsecureHttp = false, trustProxy = false, agent: agentOpts, inboundMail: inboundOpts, iosRelay: iosRelayOpts, shortcutPilot = process.env }) {
  // Only distribute a reviewed public connectivity test. Never embed account tokens.
  const pilotId = shortcutPilot.IOS_PROBE_SHORTCUT_ID || '';
  const pilotEnd = Date.parse(shortcutPilot.IOS_PROBE_EXPIRES || '');
  const iosRelayOrigin = String(iosRelayOpts?.origin ?? process.env.IOS_RELAY_ORIGIN ?? '').trim().replace(/\/+$/, '');
  const iosRelaySecret = String(iosRelayOpts?.secret ?? process.env.IOS_RELAY_SECRET ?? '');
  const iosRelayEnabled = Boolean(
    /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(iosRelayOrigin) &&
    iosRelaySecret.length >= 16
  );
  const inboundDomain = String(inboundOpts?.domain ?? process.env.INBOUND_MAIL_DOMAIN ?? '').trim().toLowerCase();
  const inboundSecret = String(inboundOpts?.secret ?? process.env.INBOUND_MAIL_SECRET ?? '');
  const inboundMaxSkewMs = Number(inboundOpts?.maxSkewMs ?? 300_000);
  const inboundEnabled = Boolean(
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(inboundDomain) &&
    inboundSecret.length >= 16
  );
  dir = path.resolve(dir);
  const root = path.join(dir, 'workspaces');
  const hasOrigin = !!origin;
  let expectedHost = null;
  let secure = false;
  if (hasOrigin) {
    let parsed;
    try { parsed = new URL(origin); } catch {
      throw new Error('TRIAL_ORIGIN 必须是完整 HTTPS 来源，末尾不带斜杠');
    }
    if (parsed.origin !== origin) {
      throw new Error('TRIAL_ORIGIN 必须是完整 HTTPS 来源，末尾不带斜杠');
    }
    if (origin.startsWith('https://')) {
      secure = true;
    } else if (allowInsecureHttp && origin.startsWith('http://')) {
      secure = false;
    } else {
      throw new Error('TRIAL_ORIGIN 必须是完整 HTTPS 来源，末尾不带斜杠');
    }
    expectedHost = parsed.host;
  }
  const key = masterKey(keyFile, !fs.existsSync(root));
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const active = new Map();
  function workspacePath(id) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) throw new Error('Invalid workspace id');
    return path.join(root, id);
  }
  function release(id) {
    active.get(id)?.close();
    active.delete(id);
  }
  const accounts = createAccounts({
    dir, secure,
    onRevoke(id) {
      accounts.ios.revoke(id);
      release(id);
      if (accounts.listIds().includes(id)) resume(id);
    },
    onEnable: resume,
    onRemove(id) {
      release(id);
      // ID is a server-generated UUID. No request path or username enters this path.
      fs.rmSync(workspacePath(id), { recursive: true, force: true });
    },
    ...(trustProxy ? {
      getClientAddress: req => req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress
    } : {})
  });
  const pings=new Map();
  function clearPings(){
    for(const [id,entry] of pings)if(entry.expires<=Date.now())pings.delete(id);
  }
  const agent = agentOpts?.chat ? agentOpts : createAgent({...agentOpts, meter:accounts.meter});
  function workspace({ id, guest }) {
    if (!active.has(id)) {
      const home = workspacePath(id);
      const perUser = crypto.hkdfSync('sha256', key, id, 'salary-trial/mail/v1', 32);
      const service = createWorkspace({ dir: home, hosted: true, guest, key: Buffer.from(perUser) });
      active.set(id, { ...service, memory: createMemory(home), finance:createFinance(home), classifier:createClassifier(home), payroll: createPayroll(home) });
    }
    return active.get(id);
  }
  // Only resume existing accounts, never infer a workspace from a user-supplied directory.
  function resume(id) {
    if (fs.existsSync(path.join(workspacePath(id), 'mail', 'connection.bin'))) workspace({ id, guest: false });
  }
  for (const id of accounts.listIds()) resume(id);
  function inboundAddressFor(user) {
    if (!inboundEnabled || !user || user.guest) return '';
    const alias = accounts.mailAlias(user.id);
    return alias ? alias + '@' + inboundDomain : '';
  }
  async function handleInboundMail(req, res) {
    if (!inboundEnabled) return json(res, 503, { error: '专属收信服务未启用' });
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
      return json(res, 415, { error: '需要 JSON 请求' });
    }
    const buf = await rawBody(req, 384 * 1024);
    if (!buf) return json(res, 413, { error: '邮件过大' });
    const ts = String(req.headers['x-inbound-timestamp'] || '');
    const sig = String(req.headers['x-inbound-signature'] || '');
    if (!verifyInboundSignature(inboundSecret, ts, buf, sig, inboundMaxSkewMs)) {
      return json(res, 401, { error: '签名无效' });
    }
    let payload;
    try { payload = JSON.parse(buf.toString('utf8')); } catch { return json(res, 400, { error: '格式无效' }); }
    if (!payload || typeof payload !== 'object') return json(res, 400, { error: '格式无效' });
    const to = extractEmail(payload.to);
    const suffix = '@' + inboundDomain;
    if (!to.endsWith(suffix)) return json(res, 200, { ok: true, status: 'ignored', reason: 'unknown_domain' });
    const alias = to.slice(0, -suffix.length);
    const owner = accounts.ownerByMailAlias(alias);
    if (!owner) return json(res, 200, { ok: true, status: 'ignored', reason: 'unknown_alias' });
    let rawBuf;
    if (typeof payload.rawBase64 === 'string' && payload.rawBase64.length > 0) {
      rawBuf = Buffer.from(payload.rawBase64, 'base64');
    } else if (typeof payload.raw === 'string' && payload.raw.length > 0) {
      rawBuf = Buffer.from(payload.raw, 'latin1');
    } else {
      return json(res, 400, { error: '缺少邮件内容' });
    }
    if (rawBuf.length > 256 * 1024) return json(res, 413, { error: '邮件过大' });
    const fields = mailHeaders(rawBuf);
    const rawStr = rawBuf.toString('latin1');
    const received = Date.parse(fields.date) || Date.now();
    const text = messageText(rawStr);
    if (isNotice(fields)) {
      const key = hash(fields['message-id'] || rawBuf);
      const parsed = parseNotice(text, received);
      const result = workspace(owner).ingestNotice({ key, parsed, bookName: alias });
      if (result.status === 'busy') return json(res, 503, { error: '工作区同步中，请稍后重试' });
      if (result.status === 'closed' || result.status === 'invalid') return json(res, 500, { error: '无法入账' });
      return json(res, 200, { ok: true, status: result.status, source: 'direct', kind: parsed.kind });
    }
    const cleanText = stripQuotes(text);
    if (isForwardedNotice(fields, cleanText)) {
      const parsed = parseNotice(cleanText, received);
      if (parsed.kind !== 'pending') {
        const key = hash(forwardedNoticeKey(cleanText, parsed, rawBuf));
        const result = workspace(owner).ingestNotice({ key, parsed, bookName: alias });
        if (result.status === 'busy') return json(res, 503, { error: '工作区同步中，请稍后重试' });
        if (result.status === 'closed' || result.status === 'invalid') return json(res, 500, { error: '无法入账' });
        return json(res, 200, { ok: true, status: result.status, source: 'forwarded', kind: parsed.kind });
      }
    }
    const confirm = extractForwardConfirm(fields, text, rawHtmlParts(rawStr), received);
    if (confirm) {
      const result = workspace(owner).saveForwardConfirm({ confirm, bookName: alias });
      if (result.status === 'busy') return json(res, 503, { error: '工作区同步中，请稍后重试' });
      if (result.status === 'closed' || result.status === 'invalid') return json(res, 500, { error: '无法保存确认信息' });
      return json(res, 200, { ok: true, status: 'confirm_saved', provider: confirm.provider });
    }
    return json(res, 200, { ok: true, status: 'ignored', reason: 'not_cmb_notice' });
  }
  const page = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const homePage=fs.readFileSync(path.join(PUBLIC,'home.html'),'utf8');
  const payrollPage = fs.readFileSync(path.join(PUBLIC, 'payroll.html'), 'utf8');
  async function route(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if (req.method === 'POST' && req.url === '/api/mail/inbound') {
      return handleInboundMail(req, res);
    }
    const host = req.headers.host;
    const here = hasOrigin ? origin : 'http://' + host;
    const local = ['127.0.0.1:', 'localhost:'].some(prefix => host === prefix + req.socket.localPort);
    const hostOk = hasOrigin ? host === expectedHost : local;
    const iosReady = ['https://pay.crestkit.cn', 'https://ledger.crestkit.cn'].includes(origin) && hostOk && (req.socket.encrypted ||
      (trustProxy && ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
       req.headers['x-forwarded-proto']==='https'));
    if (req.url==='/api/ios/notice' && req.method==='POST') {
      if (req.headers.cookie || req.headers.origin) return json(res,403,{ok:false});
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) return json(res,415,{ok:false});
      const buf = await rawBody(req, 2048);
      if (!buf) return json(res, 413, { ok: false });
      const ts = String(req.headers['x-relay-timestamp'] || '');
      const sig = String(req.headers['x-relay-signature'] || '');
      const relayAuthed = iosRelayEnabled && verifyInboundSignature(iosRelaySecret, ts, buf, sig, inboundMaxSkewMs);
      const directHttpAllowed = allowInsecureHttp && hostOk;
      if (!iosReady && !relayAuthed && !directHttpAllowed) return json(res, 403, { ok: false });
      let payload;
      try { payload = JSON.parse(buf.toString('utf8')); } catch { return json(res, 400, { ok: false }); }
      const status = accounts.ios.accept(payload, workspace);
      console.info('ios_notice', 'status=' + status, 'via=' + (relayAuthed ? 'relay' : iosReady ? 'https' : 'direct-http'), 'len=' + (typeof payload?.notice === 'string' ? payload.notice.length : 0));
      return json(res, status, { ok: status === 200 });
    }
    if (req.method === 'GET' && req.url === '/api/health' && (local || (hasOrigin && host === expectedHost))) {
      return json(res, 200, { status: 'ok', app: 'salary-tracker', multiuser: true });
    }
    if(req.url.startsWith('/api/ios/ping/')){
      if(!hostOk||req.method!=='POST'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||
        !/^\/api\/ios\/ping\/[a-f0-9]{48}$/.test(req.url))return json(res,400,{ok:false});
      const body=await memoryBody(req,80);
      if(body?.ping!=='ok'||Object.keys(body).length!==1)return json(res,400,{ok:false});
      clearPings();
      const item=pings.get(hash(req.url.slice(-48)));
      if(!item)return json(res,410,{ok:false});
      if(!item.seen){item.seen=Date.now();item.expires=Date.now()+3600000;}
      console.info('ios_ping_ok', 'owner=' + item.owner.slice(0, 8));
      return json(res,200,{ok:true});
    }
    const reqOrigin = req.headers.origin;
    const sfs = req.headers['sec-fetch-site'];
    const isJson = /^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '');
    const hasWorkspaceHeader = Boolean(req.headers['x-workspace']);
    const missingOriginSafe = reqOrigin === undefined && hostOk && sfs !== 'cross-site' &&
      (hasWorkspaceHeader || isJson);
    // Some iOS Safari builds send Origin: null on same-origin HTTP fetch POSTs.
    // Allow it ONLY for authenticated workspace requests carrying X-Workspace CSRF
    // (enforced against the live session right below); foreign origins remain blocked.
    const safariNullOriginSafe = reqOrigin === 'null' && hostOk && sfs !== 'cross-site' &&
      req.method !== 'GET' && hasWorkspaceHeader && !req.url.startsWith('/api/account/');
    const safeReadMethod = req.method === 'GET' || req.method === 'HEAD';
    if (!hostOk ||
        (reqOrigin !== undefined && reqOrigin !== here && !safariNullOriginSafe) ||
        (!safeReadMethod && reqOrigin !== here && !missingOriginSafe && !safariNullOriginSafe) ||
        (sfs === 'cross-site' && req.url.startsWith('/api/'))) {
      console.warn('origin_block', req.method, req.url.split('?')[0],
        'hostOk=' + hostOk, 'origin=' + (reqOrigin === undefined ? 'none' : reqOrigin === here ? 'match' : 'mismatch:' + reqOrigin.slice(0, 40)),
        'sfs=' + (sfs || 'none'));
      return json(res, 403, { error: '请从当前站点访问。' });
    }
    if (!req.url.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) {
      return json(res, 400, { error: '路径无效' });
    }
    const url = new URL(req.url, here);
    const name = url.pathname;
    if (!safeReadMethod && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
      return json(res, 415, { error: '需要 JSON 请求' });
    }
    if (req.method === 'GET' && ['/admin','/admin/'].includes(name)) {
      res.writeHead(303,{Location:'/account#admin'});
      return res.end();
    }
    if (req.method === 'GET' && ['/account', '/account/', '/login'].includes(name)) {
      return asset(res, '/account/account.html');
    }
    if (req.method === 'GET' && name === '/banks24.shortcut') {
      res.writeHead(303, { Location: '/guide#banks' });
      return res.end();
    }
    if (safeReadMethod && ['/bankpick.shortcut','/ledger-ios.shortcut','/ledger-ping.shortcut','/ledger-android.apk'].includes(name)) {
      const file = path.join(PUBLIC, name.slice(1));
      if (!fs.existsSync(file)) return json(res, 404, { error: '安装包尚未发布' });
      const payload = fs.readFileSync(file);
      const isApk = name.endsWith('.apk');
      const baseHeaders = {
        'Content-Type': isApk ? 'application/vnd.android.package-archive' : 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="' + (isApk ? 'xindong-ledger.apk' : name.slice(1)) + '"',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store'
      };
      if (req.method === 'HEAD') {
        res.writeHead(200, { ...baseHeaders, 'Content-Length': payload.length });
        return res.end();
      }
      const rangeHeader = req.headers.range;
      const rm = typeof rangeHeader === 'string' && /^bytes=(\d+)-(\d*)$/.exec(rangeHeader.trim());
      if (rm) {
        const start = Number(rm[1]);
        const end = rm[2] ? Math.min(Number(rm[2]), payload.length - 1) : payload.length - 1;
        if (start >= payload.length || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${payload.length}` });
          return res.end();
        }
        const chunk = payload.subarray(start, end + 1);
        res.writeHead(206, {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${payload.length}`,
          'Content-Length': chunk.length
        });
        return res.end(chunk);
      }
      res.writeHead(200, { ...baseHeaders, 'Content-Length': payload.length });
      return res.end(payload);
    }
    if (req.method === 'GET' && ['/guide', '/guide/'].includes(name)) {
      return asset(res, '/guide.html');
    }
    if (req.method === 'GET' && /^\/(?:account\/[a-z0-9_-]+\.(?:css|js)|favicon\.svg|manifest\.json)$/.test(name)) {
      return asset(res, name);
    }
    const user = accounts.current(req);
    if (!name.startsWith('/api/')) {
      if (!user) {
        res.writeHead(303, { Location: '/account' });
        return res.end();
      }
      if (req.method !== 'GET') return json(res, 405, { error: '请求方法错误' });
      if (['/', '/index.html', '/classic'].includes(name)) {
        const target = new Map([['0','book'],['1','attendance'],['2','me']]).get(url.searchParams.get('tab'));
        res.writeHead(303, { Location: target ? '/home?section=' + target : '/home' });
        return res.end();
      }
      if (name === '/home' || name === '/payroll') {
        // Pin the document to its initial session, including on cookie replacement in other tabs.
        const context = Buffer.from(JSON.stringify({ csrf: user.csrf, username: user.username,
          guest: user.guest, admin:user.role==='admin', canReturn:!!user.canReturn, imageScope: hash(user.csrf) })).toString('base64');
        const tag = '<script src="/account/bridge.js" data-context="' + context + '"></script>';
        res.writeHead(200, { 'Content-Type': responseTypes['.html'] });
        return res.end((name === '/payroll' ? payrollPage : url.searchParams.get('section') === 'attendance' ? page : homePage).replace('<head>', '<head>' + tag));
      }
      if (name === '/bank.html') {
        res.writeHead(303, { Location: '/home?section=book' });
        return res.end();
      }
      if (/\.html$/i.test(name)) return json(res, 404, { error: '页面不存在' });
      const cache = name.startsWith('/pets/') ? 'private, max-age=604800' : '';
      return asset(res, name, cache);
    }
    if (name === '/api/account/me' && req.method === 'GET') return accounts.route(req, res, url);
    const image = name === '/api/mascot-image' && req.method === 'GET';
    if (user && (image ? url.searchParams.get('scope') !== hash(user.csrf) :
        req.headers['x-workspace'] !== user.csrf)) {
      return json(res, 409, { error: '登录账号已变更，请重新打开工作区。' });
    }
    if (name.startsWith('/api/account/')) return accounts.route(req, res, url);
    if (!user) return json(res, 401, { error: '请先登录' });
    const iosDeviceReady = iosReady || iosRelayEnabled;
    const iosBaseOrigin = iosReady ? origin : iosRelayEnabled ? iosRelayOrigin : '';
    if (name==='/api/ios/device' && req.method==='POST') {
      if (!iosDeviceReady || user.guest || user.canReturn) return json(res,403,{error:'仅在正式 HTTPS 账号开放'});
      const body=await memoryBody(req);
      if(body?.action==='issue') return json(res,200,{...accounts.ios.issue(user.id), pushOrigin: iosBaseOrigin});
      if(body?.action==='revoke'){accounts.ios.revoke(user.id);return json(res,200,{ok:true});}
      return json(res,400,{error:'操作无效'});
    }
    if(name==='/api/ios/test' && req.method==='POST'){
      const body=await memoryBody(req);
      if(user.guest||user.canReturn||accounts.current(req)?.csrf!==user.csrf)return json(res,403,{error:'请登录个人账号'});
      clearPings();
      let current;
      for(const [id,item] of pings)if(item.owner===user.id){
        current=item;
        if(body?.action==='issue'||body?.action==='cancel')pings.delete(id);
      }
      if(body?.action==='issue'){
        const token=crypto.randomBytes(24).toString('hex');
        const expires=Date.now()+1800000;
        pings.set(hash(token),{owner:user.id,expires,seen:0});
        return json(res,200,{path:'/api/ios/ping/'+token,expires});
      }
      return json(res,200,body?.action==='status'&&current?{seen:current.seen,expires:current.expires}:{});
    }
    if(name==='/api/finance' && ['GET','POST'].includes(req.method)){
      const body=req.method==='POST'?await memoryBody(req,1600000):undefined;
      if(accounts.current(req)?.csrf!==user.csrf)return json(res,401,{error:'请重新登录'});
      const store=workspace(user);
      const input=store.payrollInputs();
      const today=Money.localTime(Date.now()).slice(0,10);
      try{
        const data=store.finance.run(body,input.entries,store.payroll.read().receipts);
        const payroll=store.payroll.run(today.slice(0,7),undefined,{...input,entries:data.entries.filter(x=>!x.manual)});
        const attendance=Object.fromEntries(Object.entries(input.records).map(([key,x])=>
          [key,{am:!!x.am,pm:!!x.pm,version:x.updatedAt||''}]));
        const day=input.records[today]||{};
        const punch={am:!!day.am,pm:!!day.pm,version:day.updatedAt||'',sessions:day.sessions||[]};
        const {payMode,payday,fullDayWage,workStartTime,workEndTime,monthlyBudget,categoryBudgets,skin}=input.settings;
        const batchPreview=user.guest?[]:store.classifier.list(data);
        return json(res,200,{...data,batchPreview,today,punch,attendance,payroll,payMode,payday,fullDayWage,workStartTime,workEndTime,monthlyBudget,categoryBudgets,skin});
      }catch(e){if(e instanceof InputError)return json(res,400,{error:e.message});throw e}
    }
    if (name === '/api/agent/classify' && req.method === 'POST') {
      if (user.guest) return json(res,403,{error:'请使用正式账号登录'});
      const body=await memoryBody(req,4096);
      if (accounts.current(req)?.csrf !== user.csrf) return json(res,401,{error:'请重新登录'});
      const store=workspace(user);
      const data=store.finance.run(undefined,store.payrollInputs().entries,store.payroll.read().receipts);
      const result=await store.classifier.run(data,body||{},agent,user.id);
      return json(res,result.status,result.data);
    }
    if (name === '/api/agent/status' && req.method === 'GET') {
      return json(res, 200, { enabled: agent.enabled(), model: agent.enabled() ? agent.model : '' });
    }
    if (name === '/api/agent/chat' && req.method === 'POST') {
      if (user.guest) return json(res, 403, { error: '体验账号暂未开放 AI 助手，请使用正式账号登录' });
      const body = await memoryBody(req,24000);
      if (accounts.current(req)?.csrf !== user.csrf) return json(res, 401, { error: '请重新登录' });
      if (!body || typeof body !== 'object') return json(res, 400, { error: '请求格式无效' });
      const store = workspace(user);
      const snap = store.snapshot();
      const data=store.finance.run(undefined,snap.ledger.entries,store.payroll.read().receipts);
      const scope=data.scope;
      if(!scope.summary)return json(res,403,{error:'请先在首页 → 我的 → AI 数据授权中允许发送收支摘要。'});
      const payroll=store.payroll.run(Money.localTime(Date.now()).slice(0,7),undefined,{...store.payrollInputs(),entries:data.entries.filter(x=>!x.manual)});
      const history=scope.history&&body.revision===data.revision&&Array.isArray(body.history)?body.history.slice(-6).filter(x=>['user','assistant'].includes(x?.role)&&typeof x.content==='string').map(x=>({role:x.role,content:x.content.slice(0,500)})):[];
      const result = await agent.chat({
        userId: user.id,
        message: body.message,
        history,
        context: { settings: snap.settings, records: snap.records, ledger: {entries:data.ledger}, payroll, scope, memory: scope.memory?store.memory.context():{} }
      });
      return json(res, result.status, result.data);
    }
    if (name === '/api/payroll' && ['GET', 'POST'].includes(req.method)) {
      const body = req.method === 'POST' ? await memoryBody(req) : undefined;
      if (accounts.current(req)?.csrf !== user.csrf) return json(res, 401, { error: '请重新登录' });
      const store = workspace(user);
      try {
        const input=store.payrollInputs();
        const overlay=store.finance.read().meta;
        input.entries=input.entries.map(x=>({...x,...overlay[x.id]}));
        return json(res, 200, store.payroll.run(url.searchParams.get('month'), body, input));
      } catch (e) {
        if (e instanceof InputError) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    if (name.startsWith('/api/workspace/')) {
      if (user.guest) return json(res, 403, { error: '请注册正式账号后使用' });
      if (url.search) return json(res, 400, { error: '此接口仅支持当前会话' });
      const store = workspace(user);
      if (name === '/api/workspace/export' && req.method === 'GET') {
        const snapshot = store.snapshot();
        res.setHeader('Content-Disposition', 'attachment; filename="salary-workspace.json"');
        return json(res, 200, { version: 1, exportedAt: new Date().toISOString(), ...snapshot, finance:store.finance.read(), payroll: store.payroll.read(), memory: store.memory.read() });
      }
      if (name === '/api/workspace/context' && req.method === 'GET') {
        return json(res, 200, store.memory.context());
      }
      if (name === '/api/workspace/memory' && ['GET', 'POST', 'DELETE'].includes(req.method)) {
        const body = req.method === 'GET' ? null : await memoryBody(req);
        if (accounts.current(req)?.csrf !== user.csrf) return json(res, 401, { error: '请重新登录' });
        const result = store.memory.update(req.method, body);
        if (!result) return json(res, 400, { error: '请先开启记忆。每条限 1–500 字，最多 100 条，删除时请选择已有记录。' });
        return json(res, 200, result);
      }
    }
    if (name === '/api/mail/status' && req.method === 'GET') {
      if (req.headers['x-salary-mail'] !== '1') return json(res, 403, { error: '请从薪动账本窗口打开银行账本。' });
      const data = workspace(user).mailStatus(url.searchParams.get('rev'));
      const inboundAddress = inboundAddressFor(user);
      const iosProbe = !user.guest && /^[a-f0-9]{32}$/i.test(pilotId) && Date.now() < pilotEnd
        ? { url: 'https://www.icloud.com/shortcuts/' + pilotId, expires: pilotEnd } : undefined;
      const iosDevice=iosDeviceReady && !user.guest && !user.canReturn ? {...accounts.ios.status(user.id), pushOrigin: iosBaseOrigin} : undefined;
      return json(res, 200, { ...data, inboundEnabled: Boolean(inboundAddress), inboundAddress, iosProbe, iosDevice });
    }
    if (!allowed.has(req.method + ' ' + name) && !name.startsWith('/api/mail/')) {
      return json(res, 404, { error: '未开放此功能' });
    }
    if (user.guest && ['/api/import', '/api/upload-mascot', '/api/sync'].includes(name)) {
      return json(res, 403, { error: '体验账号不支持导入或上传文件' });
    }
    if (user.guest && req.method === 'POST' && !(Number(req.headers['content-length']) <= 4096)) {
      return json(res, 413, { error: '单次体验操作最多 4 KB' });
    }
    return workspace(user).handle(req, res);
  }
  const server = http.createServer((req, res) => {
    route(req, res).catch(() => {
      if (res.headersSent) return res.destroy();
      json(res, 500, { error: '工作区暂时不可用，请稍后重试' });
    });
  });
  server.on('close', () => {
    for (const id of active.keys()) release(id);
    accounts.close();
    key.fill(0);
  });
  return server;
}
module.exports = { createTrial };

if (require.main === module) {
  const dir = path.resolve(process.env.TRIAL_DIR || path.join(__dirname, 'trial-data'));
  const keyFile = process.env.TRIAL_KEY_FILE || path.join(os.homedir(), '.salary-trial', hash(dir).slice(0, 16) + '.key');
  const port = Number(process.env.TRIAL_PORT || 17526);
  const origin = process.env.TRIAL_ORIGIN || '';
  const bindHost = process.env.TRIAL_BIND_HOST?.trim() || '127.0.0.1';
  const allowInsecureHttp = process.env.TRIAL_ALLOW_INSECURE_HTTP === '1';
  const trustProxy = process.env.TRIAL_TRUST_PROXY === '1';
  const server = createTrial({ dir, keyFile, origin, allowInsecureHttp, trustProxy });
  server.once('error', error => {
    console.error(error.code === 'EADDRINUSE' ? '试用端口已被占用，请检查已有服务或另设 TRIAL_PORT。' : '试用服务启动失败。');
    process.exitCode = 1;
    server.close();
  });
  server.listen(port, bindHost, () => {
    console.log('薪动账本 · 好友试用  ' + (origin || 'http://127.0.0.1:' + server.address().port) + '/account');
    const bootstrap = path.join(dir, 'bootstrap.txt');
    if (fs.existsSync(bootstrap)) console.log('首次管理员邀请码保存在 ' + bootstrap);
    if (!origin && process.platform === 'win32' && process.argv.includes('--open')) {
      require('node:child_process').execFile('explorer.exe', [
        'http://127.0.0.1:' + server.address().port + (process.argv.includes('--preview')?'/account#login':'/account')
      ], { windowsHide: true }, () => {});
    }
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close());
}
