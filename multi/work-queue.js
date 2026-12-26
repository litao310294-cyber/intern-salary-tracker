'use strict';

// Hold a slot until the operation actually settles. Timeouts apply only to waiting jobs.
function createQueue(parallel, capacity) {
  let running = 0;
  const waiting = new Set();
  async function start(job) {
    running++;
    job.detach();
    try { job.resolve(await job.task()); }
    catch (error) { job.reject(error); }
    finally {
      running--;
      const next = waiting.values().next().value;
      if (next) start(next);
    }
  }
  return function run(task, { timeout, busy, signal }) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      let timer;
      const job = { task, resolve, reject, detach() {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        waiting.delete(job);
      } };
      function cancel() {
        job.detach();
        reject(signal?.aborted ? signal.reason : busy());
      }
      if (running < parallel) return void start(job);
      if (waiting.size >= capacity) return reject(busy());
      waiting.add(job);
      signal?.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(cancel, timeout);
    });
  };
}

module.exports = { createQueue };
