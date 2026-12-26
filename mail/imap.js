'use strict';

const tls = require('node:tls');
const { createHash } = require('node:crypto');
const { SENDER, headers, isNotice, messageText, parseNotice } = require('./notice');
const { analyzeNotice, aggregate, dayStart } = require('./signals');

const host = 'imap.qq.com';
const day = 86400000;
const limit = 256 * 1024;
const batch = 60;
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const digest = value => createHash('sha256').update(value).digest('hex');

class MailError extends Error {}

function sinceDate(time) {
  const d = new Date(time + 8 * 3600000);
  return [d.getUTCDate(), months[d.getUTCMonth()], d.getUTCFullYear()].join('-');
}

function openSocket() {
  return tls.connect({ host, servername: host, port: 993, rejectUnauthorized: true, minVersion: 'TLSv1.2' });
}

// Responses can be split at any byte, including in UTF-8 or in the middle of CRLF.
// Literal data must never be interpreted as an IMAP command response.
function protocol(socket) {
  const stream = socket[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0);
  let seq = 0;
  async function more() {
    const chunk = await stream.next();
    if (chunk.done) throw new MailError('NETWORK');
    buffer = Buffer.concat([buffer, chunk.value]);
  }
  async function line() {
    let i;
    while ((i = buffer.indexOf('\r\n')) < 0) {
      if (buffer.length > 1024 * 1024) throw new MailError('PROTOCOL');
      await more();
    }
    const value = buffer.toString('latin1', 0, i);
    buffer = buffer.subarray(i + 2);
    return value;
  }
  async function command(text, failure = 'PROTOCOL') {
    const tag = 'S' + ++seq;
    socket.write(tag + ' ' + text + '\r\n');
    const lines = [];
    let literal;
    for (;;) {
      const response = await line();
      if (response.startsWith(tag + ' ')) {
        if (!/^OK\b/i.test(response.slice(tag.length + 1)) && failure) throw new MailError(failure);
        return { lines, literal };
      }
      if (/^\* BYE/i.test(response)) throw new MailError('NETWORK');
      lines.push(response);
      const count = /\{(\d+)\}$/.exec(response);
      if (!count) continue;
      const length = Number(count[1]);
      if (length > limit || length < 0 || literal) throw new MailError('PROTOCOL');
      while (buffer.length < length) await more();
      literal = buffer.subarray(0, length);
      buffer = buffer.subarray(length);
    }
  }
  return { line, command };
}

function credentials(address, code) {
  const username = String(address || '').trim().toLowerCase();
  const email = /^\d+$/.test(username) ? username + '@qq.com' : username;
  const token = String(code || '').replace(/[ \t]/g, '');
  if (!/^[a-z0-9][a-z0-9._-]{0,63}@(qq|foxmail)\.com$/.test(email) ||
      !/^[A-Za-z0-9]{8,64}$/.test(token)) throw new MailError('INPUT');
  return { email, code: token };
}

async function withInbox(account, connect, visit, signal) {
  if (signal?.aborted) throw new MailError('CLOSED');
  const { email, code } = credentials(account.email, account.code);
  const socket = connect();
  const abort = () => socket.destroy(new MailError('CLOSED'));
  signal?.addEventListener('abort', abort, { once: true });
  const expired = () => socket.destroy(new MailError('TIMEOUT'));
  const timer = setTimeout(expired, 90000);
  socket.setTimeout(15000, expired);
  try {
    const { line, command } = protocol(socket);
    if (!/^\* OK\b/i.test(await line())) throw new MailError('NETWORK');
    await command('LOGIN "' + email + '" "' + code + '"', 'AUTH');
    await command('ID ("name" "SalaryTracker" "version" "1.0")', null);
    const inbox = await command('EXAMINE INBOX', 'INBOX');
    const validity = /\[UIDVALIDITY (\d+)\]/i.exec(inbox.lines.join(' '))?.[1];
    if (!validity) throw new MailError('PROTOCOL');
    return await visit(command, validity);
  } catch (error) {
    if (error instanceof MailError) throw error;
    throw new MailError('NETWORK');
  } finally {
    signal?.removeEventListener('abort', abort);
    clearTimeout(timer);
    socket.destroy();
  }
}

// Authentication + read-only mailbox selection only. Do not search or fetch messages.
async function checkInbox(account, signal, connect = openSocket) {
  return withInbox(account, connect, () => true, signal);
}

async function searchNotices(command, start, before) {
  const dates = 'SINCE ' + sinceDate(start) + (before ? ' BEFORE ' + sinceDate(before) : '');
  const query = await command('UID SEARCH ' + dates + ' FROM "' + SENDER + '"');
  const found = query.lines.find(l => /^\* SEARCH(?: |$)/i.test(l));
  if (!found) throw new MailError('PROTOCOL');
  return found.split(/\s+/).filter(v => /^\d+$/.test(v)).map(Number);
}

async function getNotice(command, uid, validity, known, accept = () => true) {
  const prefix = 'UID FETCH ' + uid + ' (UID BODY.PEEK[';
  const head = await command(prefix + 'HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)])');
  if (!head.literal) return null;
  const fields = headers(head.literal);
  if (!isNotice(fields)) return null;
  const key = digest(fields['message-id'] || validity + '/' + uid);
  const received = Date.parse(fields.date);
  if (known.has(key) || !accept(key, received)) return null;
  const mail = await command(prefix + ']<0.' + limit + '>)');
  if (!mail.literal) return null;
  known.add(key);
  return { key, received, text: messageText(mail.literal.toString('latin1')) };
}

// Re-read notifications in memory only. Never use the live sync cursor as an audit
// cursor or feed this data back into the balance, categories or entry count.
async function inspectInbox(account, date, ledger, connect = openSocket) {
  const start = dayStart(date);
  return withInbox(account, connect, async (command, validity) => {
    let uids = await searchNotices(command, start, start + day);
    const known = new Set();
    const events = [];
    const saved = new Map(ledger.entries.map(item => [item.key, item]));
    const missing = !uids.length && ledger.entries.some(i => i.received >= start && i.received < start + day);
    if (missing) uids = await searchNotices(command, start - day);
    for (const uid of uids.slice(0, batch)) {
      const message = await getNotice(command, uid, validity, known, (key, received) =>
        !missing || (received >= start && received < start + day));
      if (!message) continue;
      const item = parseNotice(message.text, message.received || start);
      events.push(analyzeNotice(message.text, item, saved.get(message.key)));
    }
    return aggregate(date, events, Math.max(0, uids.length - batch));
  });
}

async function readInbox(account, ledger, connect = openSocket, now = Date.now(), signal) {
  return withInbox(account, connect, async (command, validity) => {
    // Overlap on reconnect to cover delayed delivery and server time zones.
    const retry = new Map(ledger.entries.filter(item => item.kind === 'pending' &&
      item.received >= now - 7 * day && !item.quickChecked).map(item => [item.key, item]));
    const start = !retry.size && ledger.lastSuccess ? Math.min(now, ledger.lastSuccess) - day : now - 7 * day;
    const uids = await searchNotices(command, start);
    const known = new Set(ledger.entries.map(item => item.key));
    const checked = new Set(ledger.validity === validity ? ledger.checked : []);
    const queue = uids.filter(n => !checked.has(n)).sort((a, b) => b - a);
    const added = [];
    const replacements = new Map();
    // Previously checked UIDs can still refer to unreadable payment formats.
    // Fetch bodies only for the matching pending IDs, and replace them in place.
    if (retry.size) {
      const scanned = new Set(ledger.quickScanned?.validity === validity ? ledger.quickScanned.ids : []);
      const candidates = uids.filter(id => !scanned.has(id)).reverse();
      for (const uid of candidates.slice(0, batch)) {
        const message = await getNotice(command, uid, validity, new Set(), key => retry.has(key));
        scanned.add(uid);
        if (!message) continue;
        const original = retry.get(message.key);
        const parsed = parseNotice(message.text, original.received);
        replacements.set(message.key, { ...original, ...parsed, quickChecked: true });
        retry.delete(message.key);
        if (!retry.size) break;
      }
      if (retry.size && candidates.length > batch) {
        ledger = { ...ledger, quickScanned: { validity, ids: [...scanned] } };
      } else {
        for (const [key, row] of retry) replacements.set(key, { ...row, quickChecked: true });
        ledger = { ...ledger, quickScanned: undefined };
      }
    }
    for (const uid of queue.slice(0, batch)) {
      const message = await getNotice(command, uid, validity, known);
      checked.add(uid);
      if (!message) continue;
      const parsed = parseNotice(message.text, message.received || now);
      added.push({ key: message.key, ...parsed, ...(parsed.kind === 'pending' ? { quickChecked: true } : {}) });
    }
    const remaining = Math.max(0, queue.length - batch);
    const entries = [...added, ...ledger.entries.map(item => replacements.get(item.key) || item)].sort((a, b) => b.received - a.received);
    return {
      entries, validity, checked: uids.filter(id => checked.has(id)), quickScanned: ledger.quickScanned,
      coverageStart: ledger.coverageStart || (ledger.lastCheck || now) - 7 * day,
      lastSuccess: remaining ? ledger.lastSuccess : now,
      lastCheck: now, remaining, added: added.length
    };
  }, signal);
}

module.exports = { credentials, digest, readInbox, inspectInbox, checkInbox, MailError };
