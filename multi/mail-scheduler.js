'use strict';
const { createQueue } = require('./work-queue');
const { MailError } = require('../mail/imap');

// One shared budget across all workspaces. A cold start cannot occupy the two
// remaining connections needed by a user testing credentials or syncing manually.
const all = createQueue(8, 128);
const automatic = createQueue(6, 128);
module.exports = function schedule(task, signal, background = false) {
  const options = { timeout: background ? 180000 : 25000, signal, busy: () => new MailError('BUSY') };
  const start = () => all(task, options);
  return background ? automatic(start, options) : start();
};
