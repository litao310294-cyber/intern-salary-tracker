'use strict';
const {randomBytes,createHash}=require('node:crypto');
const {transactionDate,cents}=require('../mail/notice');
const hash=s=>createHash('sha256').update(s).digest('hex');
const day=86400000;

// Accept only compact forms observed on-device. No free-form merchant, balance or raw text persisted.
function parse(body,now){
  if(typeof body!=='string'||body.length>200)return null;
  const text=body.normalize('NFKC').replace(/\s+/g,'');
  const abc=/^您尾号为(\d{4})的农行借记卡于(\d{1,2})月(\d{1,2})日(\d\d:\d\d)发生一笔支出(\d{1,10}\.\d\d)元,详情请点击[。.]?$/.exec(text);
  const icbc=/^尾号(\d{4})卡(\d{1,2})月(\d{1,2})日(\d\d:\d\d)支出(?:\(充值财付通-微信零钱充值账户\))?(\d{1,10}\.\d\d)元。请点击查看详情。?$/.exec(text);
  const cmb=/^您账户(\d{4})于(\d{1,2})月(\d{1,2})日(\d\d:\d\d)在(财付通|支付宝|微信支付|美团支付|抖音支付|云闪付|银联)快捷支付(\d{1,10}\.\d\d)元。?$/.exec(text);
  const m=abc||icbc||cmb;
  if(!m||!/^([01]\d|2[0-3]):[0-5]\d$/.test(m[4]))return null;
  const date=transactionDate(now,+m[2],+m[3]), time=m[4], amount=cents(m.at(-1));
  const elapsed=now-Date.parse(date+'T'+time+':00+08:00');
  if(!date||!amount||elapsed < -60000||elapsed>2*day)return null;
  const wallet=!!icbc&&text.includes('微信零钱充值账户');
  return {source:abc?'abc-push':icbc?'icbc-push':'cmb-push',tail:m[1],date,time,received:now,
    amount,balance:null,merchant:'',channel:cmb?cmb[5]:wallet?'微信支付':'',
    label:cmb?'快捷支付':wallet?'微信零钱充值':abc?'农行支出':'工行支出',kind:wallet?'transferOut':'debit'};
}

function devices(db){
  db.exec(`CREATE TABLE IF NOT EXISTS ios_devices(
    owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    fingerprint TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, lastSeen INTEGER,
    minute INTEGER NOT NULL DEFAULT 0, hits INTEGER NOT NULL DEFAULT 0) STRICT`);
  const query=s=>db.prepare(s);
  function revoke(id){query('DELETE FROM ios_devices WHERE owner=?').run(id);}
  function status(id){
    return query('SELECT expires,lastSeen FROM ios_devices WHERE owner=? AND expires>?').get(id,Date.now())||{};
  }
  function issue(id){
    const device='xd1_'+randomBytes(32).toString('hex');
    query('INSERT OR REPLACE INTO ios_devices(owner,fingerprint,expires) VALUES(?,?,?)').run(id,hash(device),Date.now()+90*day);
    return {device,...status(id)};
  }
  function accept(payload,workspace,now=Date.now()){
    const code=payload?.device;
    if(typeof code!=='string'||!/^xd1_[a-f0-9]{64}$/.test(code))return 401;
    const fp=hash(code);
    const row=query('SELECT owner,minute,hits FROM ios_devices JOIN users ON users.id=owner WHERE fingerprint=? AND expires>? AND disabled=0 AND guest=0').get(fp,now);
    if(!row)return 401;
    const minute=Math.floor(now/60000);
    const hits=row.minute===minute?row.hits+1:1;
    if(hits>20)return 429;
    query('UPDATE ios_devices SET minute=?,hits=? WHERE fingerprint=?').run(minute,hits,fp);
    const parsed=parse(payload.notice,now);
    if(!parsed)return 422;
    const {source,tail,date,time,amount,kind}=parsed;
    const key=hash(JSON.stringify([source,tail,date,time,amount,kind]));
    const result=workspace({id:row.owner,guest:false}).ingestNotice({key,parsed,bookName:'ios'});
    if(!['added','duplicate'].includes(result.status))return 503;
    query('UPDATE ios_devices SET lastSeen=? WHERE fingerprint=?').run(now,fp);
    return 200;
  }
  return {issue,revoke,status,accept};
}
module.exports={devices,parse};
