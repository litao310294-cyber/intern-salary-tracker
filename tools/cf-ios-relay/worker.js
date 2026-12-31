// Cloudflare HTTPS Relay Worker for 薪动账本 iOS / Android bank notice ingestion.
// Route: https://ledger.crestkit.cn/api/ios/*
// Env vars:
//   BACKEND_URL       http://pay.crestkit.cn:17525/api/ios/notice
//   IOS_RELAY_SECRET  Secret (encrypted), matches /etc/salary-tracker.env on web1.

const DEVICE_RE = /^xd1_[a-f0-9]{64}$/;
const PUSH_RE = /^\/api\/ios\/push\/(xd1_[a-f0-9]{64})$/;

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function extractNotice(request) {
  const raw = await request.text();
  if (!raw || raw.length > 2048) return null;
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json')) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        const val = obj.notice ?? obj.text ?? obj.body ?? obj.content;
        return typeof val === 'string' ? val.trim() : null;
      }
    } catch {
      return null;
    }
  }
  if (ct.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(raw);
    const val = params.get('notice') ?? params.get('text') ?? params.get('body');
    return val ? val.trim() : null;
  }
  // Fallback: if user picked "File" or plain text body in Apple Shortcuts, accept raw text directly.
  try {
    const maybe = JSON.parse(raw);
    if (maybe && typeof maybe === 'object') {
      const val = maybe.notice ?? maybe.text ?? maybe.body;
      if (typeof val === 'string') return val.trim();
    }
  } catch {}
  return raw.trim();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/api/ios/health') {
      return json(200, { ok: true, relay: 'cf-https' });
    }
    if (request.method !== 'POST') {
      return json(405, { ok: false });
    }
    if (!env.BACKEND_URL || !env.IOS_RELAY_SECRET) {
      return json(503, { ok: false });
    }

    let device = '';
    let notice = '';
    const pushMatch = PUSH_RE.exec(url.pathname);
    if (pushMatch) {
      device = pushMatch[1];
      notice = (await extractNotice(request)) || '';
    } else if (url.pathname === '/api/ios/notice') {
      let obj;
      try {
        const raw = await request.text();
        if (raw.length > 2048) return json(413, { ok: false });
        obj = JSON.parse(raw);
      } catch {
        return json(400, { ok: false });
      }
      device = typeof obj?.device === 'string' ? obj.device.trim() : '';
      notice = typeof obj?.notice === 'string' ? obj.notice.trim() : '';
    } else {
      return json(404, { ok: false });
    }

    if (!DEVICE_RE.test(device)) {
      return json(401, { ok: false });
    }
    if (!notice || notice.length > 400 || /验证码|动态密码|校验码|一次性密码/.test(notice)) {
      return json(422, { ok: false });
    }

    const body = JSON.stringify({ device, notice });
    const ts = String(Date.now());
    const sig = await hmacHex(env.IOS_RELAY_SECRET, `${ts}.${body}`);
    const upstream = await fetch(env.BACKEND_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Relay-Timestamp': ts,
        'X-Relay-Signature': sig
      },
      body
    });
    const text = await upstream.text();
    return new Response(text || JSON.stringify({ ok: upstream.ok }), {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }
};
