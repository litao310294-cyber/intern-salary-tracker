'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// A caller receives only the store of its own authenticated workspace.
// The account owner can still inspect/delete saved notes while Agent access is off.
function createMemory(directory) {
  const file = path.join(directory, 'memory.json');
  function read() {
    if (!fs.existsSync(file)) return { enabled: false, items: [] };
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof state.enabled !== 'boolean' || !Array.isArray(state.items)) throw new Error('Invalid memory');
    return state;
  }
  function update(method, body) {
    const state = read();
    if (method === 'GET') return state;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1) return null;
    if (method === 'POST' && typeof body.enabled === 'boolean') {
      state.enabled = body.enabled;
    } else if (method === 'POST' && state.enabled && typeof body.text === 'string') {
      const text = body.text.trim();
      if (!text || text.length > 500 || state.items.length >= 100) return null;
      state.items.unshift({ id: randomUUID(), text, updatedAt: new Date().toISOString() });
    } else if (method === 'DELETE' && body.all === true) {
      state.items = [];
    } else if (method === 'DELETE' && state.items.some(note => note.id === body.id)) {
      state.items = state.items.filter(note => note.id !== body.id);
    } else {
      return null;
    }
    const tmp = file + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return state;
  }
  function context() {
    const state = read();
    return state.enabled ? state : { enabled: false, items: [] };
  }
  return { read, update, context };
}
module.exports = { createMemory };
