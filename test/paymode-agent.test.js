'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { createTrial } = require('../multiuser');
const { createAgent } = require('../multi/agent');

test('per_session presets, repeatable addSession/removeSessionId/clearSessions, and monthlyWage persist per user', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-paymode-'));
  const dir = path.join(base, 'trial');
  const keyFile = path.join(base, 'key');
  const server = createTrial({ dir, keyFile });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(done => server.close(done));
    fs.rmSync(base, { recursive: true, force: true });
  });

  const invite = fs.readFileSync(path.join(dir, 'bootstrap.txt'), 'utf8').trim();
  const regRes = await fetch(origin + '/api/account/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ username: 'tutorUser', password: 'sample-test-123', invite, remember: true })
  });
  const reg = await regRes.json();
  const cookie = regRes.headers.get('set-cookie').split(';')[0];
  const headers = { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, 'X-Workspace': reg.user.csrf };

  // Save per_session mode with 3 custom presets + monthlyWage
  const setRes = await fetch(origin + '/api/settings', {
    method: 'POST', headers,
    body: JSON.stringify({
      payMode: 'per_session',
      monthlyWage: 6500,
      sessionPresets: [
        { label: '单节课', amount: 40 },
        { label: '连堂课', amount: 80 },
        { label: '晚课', amount: 100 },
        { label: '', amount: 50 }
      ]
    })
  });
  assert.equal(setRes.status, 200);
  const { settings } = await setRes.json();
  assert.equal(settings.payMode, 'per_session');
  assert.equal(settings.monthlyWage, 6500);
  assert.equal(settings.sessionPresets.length, 3);
  assert.deepEqual(settings.sessionPresets.map(p => p.amount), [40, 80, 100]);

  // Add repeatable sessions on the same day (40 + 40 + 80 = 160)
  for (const s of [{ label: '单节课', amount: 40, time: '09:00' }, { label: '单节课', amount: 40, time: '10:30' }, { label: '连堂课', amount: 80, time: '14:00' }]) {
    const r = await fetch(origin + '/api/day', {
      method: 'POST', headers, body: JSON.stringify({ date: '2026-12-26', addSession: s })
    });
    assert.equal(r.status, 200);
  }
  let state = await (await fetch(origin + '/api/state', { headers })).json();
  const sessions = state.records['2026-12-26'].sessions;
  assert.equal(sessions.length, 3);
  assert.equal(sessions.reduce((a, b) => a + b.amount, 0), 160);

  // Remove 1 session by id
  await fetch(origin + '/api/day', {
    method: 'POST', headers, body: JSON.stringify({ date: '2026-12-26', removeSessionId: sessions[0].id })
  });
  state = await (await fetch(origin + '/api/state', { headers })).json();
  assert.equal(state.records['2026-12-26'].sessions.length, 2);

  // Clear sessions
  await fetch(origin + '/api/day', {
    method: 'POST', headers, body: JSON.stringify({ date: '2026-12-26', clearSessions: true })
  });
  state = await (await fetch(origin + '/api/state', { headers })).json();
  assert.equal(state.records['2026-12-26'], undefined);
});

test('agent falls back from primary OpenAI endpoint to Gemini v1beta and injects workspace context', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    if (url.includes('/v1/chat/completions')) {
      return { ok: false, status: 500, async json() { return {}; } };
    }
    return {
      ok: true, status: 200,
      async json() {
        return { candidates: [{ content: { parts: [{ text: '你本月已记 3 次课，合计 ¥160。' }] } }] };
      }
    };
  };
  const agent = createAgent({ env: { AGENT_API_KEY: 'test-only-placeholder' }, fetchImpl: fakeFetch });
  assert.equal(agent.enabled(), true);
  const res = await agent.chat({
    userId: 'u1',
    message: '本月我赚了多少钱？',
    context: {
      settings: { payMode: 'per_session', sessionPresets: [{ label: '单节课', amount: 40 }], monthlyBudget: 1000 },
      records: { '2026-12-26': { sessions: [{ label: '单节课', amount: 40 }] } },
      ledger: { entries: [] },
      memory: { enabled: true, items: [{ text: '周末喜欢上两节连堂课' }] }
    }
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.model, 'gemini-4-hydrogen');
  assert.match(res.data.reply, /160/);
  assert.equal(calls.length, 2);
  assert.match(calls[0].body.messages[0].content, /单节课/);
  assert.match(calls[0].body.messages[0].content, /周末喜欢上两节连堂课/);
});

test('pets static assets include private cache headers and guests cannot call /api/agent/chat', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-cache-'));
  const dir = path.join(base, 'trial');
  const keyFile = path.join(base, 'key');
  const server = createTrial({ dir, keyFile, agent: { env: {} } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(done => server.close(done));
    fs.rmSync(base, { recursive: true, force: true });
  });

  const gRes = await fetch(origin + '/api/account/guest', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{}'
  });
  const guest = await gRes.json();
  const cookie = gRes.headers.get('set-cookie').split(';')[0];

  const wp = await fetch(origin + '/pets/chatgpt/wallpaper.jpg', { headers: { Cookie: cookie } });
  assert.equal(wp.status, 200);
  assert.match(wp.headers.get('cache-control') || '', /max-age=604800/);

  const agentRes = await fetch(origin + '/api/agent/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookie, 'X-Workspace': guest.user.csrf },
    body: JSON.stringify({ message: 'hi' })
  });
  assert.equal(agentRes.status, 403);
});
