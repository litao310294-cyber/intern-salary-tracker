'use strict';
const {cents, transactionDate}=require('./notice');

// Only the observed debit template. A bank outflow could be a wallet top-up.
// No merchant, payment channel, precise seconds or transaction ID are implied.
function parseAbcPush(body,received) {
  if (typeof body !== 'string' || body.length>256 ||
      !Number.isSafeInteger(received) || received<0 || received>8e15) return null;
  const text=body.normalize('NFKC').replace(/\s+/g,'');
  const m=/^您尾号为(\d{4})的农行借记卡于(\d{1,2})月(\d{1,2})日([01]\d|2[0-3]):([0-5]\d)发生一笔支出(\d{1,12}\.\d{2})元,详情请点击[。.]?$/.exec(text);
  if (!m) return null;
  const date=transactionDate(received,+m[2],+m[3]),amount=cents(m[6]);
  if (!date || !amount) return null;
  const time=m[4]+':'+m[5];
  if (Date.parse(date+'T'+time+':00+08:00')>received+60000) return null;
  return {source:'abc-push',tail:m[1],date,time,amount,direction:'out',needsReview:true};
}
module.exports={parseAbcPush};