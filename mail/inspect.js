'use strict';

const path = require('node:path');
const { createMailService } = require('./service');
const { dayStart } = require('./signals');

async function main(date) {
  try {
    dayStart(date);
  } catch {
    console.error('请指定一个北京时间日期，格式为 YYYY-MM-DD。');
    process.exitCode = 1;
    return;
  }
  const service = createMailService({ dir: path.join(__dirname, '..', 'data', 'mail') });
  try {
    const report = await service.inspect(date);
    console.log(JSON.stringify(report, null, 2));
  } catch {
    console.error('无法完成招行通知的只读核对。请以本地账本为限，不能据此判定邮件缺少字段。');
    process.exitCode = 1;
  }
}

if (require.main === module) void main(process.argv[2]);
