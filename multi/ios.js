'use strict';
const {randomBytes,createHash}=require('node:crypto');
const {transactionDate,cents}=require('../mail/notice');
const hash=s=>createHash('sha256').update(s).digest('hex');
const day=86400000;

const BLOCK_RE=/验证码|动态密码|校验码|一次性密码|短信口令|登录密码|重置密码|安全码|授权码/;
// Reject marketing, points, coupons, Digital RMB promos, loans/credit limits, yields, installments, reminders, or failed txns
// EVEN WHEN they contain "元" (e.g. "数字人民币消费立减5元", "最高赢88元", "50000元消费贷额度").
const NOISE_RE=/积分|会员分|成长值|淘金币|京豆|能量|克能量|蚂蚁森林|蚂蚁庄园|芭芭拉|芭芭农场|步数|健康分|芝麻信用|芝麻分|优惠券|代金券|立减金|立减|立省|消费券|消费红包|数字人民币红包|红包雨|抢红包|开红包|拆红包|体验金|体验红包|刷卡金|返现|抽奖|中奖|瓜分|赢取|最高|满\d|达标|折扣|领券|免费领|点击领取|去领取|待领取|去使用|快去|邀好友|邀请|为您节省|已为您节省|省了|待支付|请及时支付|请尽快支付|去支付|去付款|即将扣款|明日扣款|将于|即将过期|自动续费提醒|还款提醒|账单已出|预授权|消费贷|借呗|贷款|额度|可借|免息|分期|保额|保障|理赔|预期收益|七日年化|年化|昨日收益|累计收益|信用分|里程|经验值|活跃度|任务完成|已获得\d+分|失败|未成功|已取消|余额不足|顺丰|快递|菜鸟|中通|圆通|韵达|申通|极兔|美团外卖|饿了么|滴滴|打车/;
const BALANCE_RE=/(?:当前|可用|活期|账户)?余额(?:为|约|是)?[:：]?(?:人民币|RMB|CNY|￥|¥)?\d[\d,]*(?:\.\d{1,2})?元?/g;
// Strip trailing reward/points clause from a genuine payment notification (e.g. "已支付5.00元，获得230积分")
const REWARD_TAIL_RE=/(?:[，,。；;]\s*)?(?:本次|同时|已)?(?:获得|赠送|奖励|攒|抵扣|可得)\s*\d[\d,]*(?:\.\d+)?\s*(?:个|克|g|分)?(?:会员)?(?:积分|能量|淘金币|京豆|健康分|成长值|立减金|红包)[^。]*$/g;

const BANK_LIST=[
  ['icbc','工行',/工商银行|工行|95588/],
  ['abc','农行',/农业银行|农行|95599/],
  ['cmb','招行',/招商银行|招行|一卡通|95555/],
  ['ccb','建行',/建设银行|建行|95533/],
  ['boc','中行',/中国银行|中行|95566/],
  ['bocom','交行',/交通银行|交行|95559/],
  ['psbc','邮储',/邮储银行|邮政储蓄|95580/],
  ['spdb','浦发',/浦发银行|浦发|95528/],
  ['citic','中信',/中信银行|中信|95558/],
  ['pingan','平安',/平安银行|平安口袋|95511/],
  ['cib','兴业',/兴业银行|兴业|95561/],
  ['cmbc','民生',/民生银行|民生|95568/],
  ['ceb','光大',/光大银行|光大|95595/],
  ['hxb','华夏',/华夏银行|华夏|95577/],
  ['cgb','广发',/广发银行|广发|95508/],
  ['czb','浙商',/浙商银行|浙商/],
  ['webank','微众',/微众银行|微众/],
  ['mybank','网商',/网商银行|网商/],
  ['bob','北京银行',/北京银行/],
  ['bos','上海银行',/上海银行/],
  ['tccb','天津银行',/天津银行/],
  ['trcb','农商行',/农商银行|农商行|农村商业银行/]
];

function beijingNowParts(now){
  const d=new Date(now+8*3600000);
  const pad=n=>String(n).padStart(2,'0');
  return {
    date:`${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`,
    time:`${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
  };
}

function parseAmountStr(raw){
  if(!raw)return 0;
  const clean=String(raw).replace(/,/g,'');
  if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(clean))return 0;
  const v=cents(clean);
  return v>0&&v<=1000000000?v:0;
}

// Strict adjacent-amount extraction:
// 1. Amount MUST have an explicit currency marker (¥/￥/RMB/CNY/人民币 or trailing 元).
// 2. ONLY optional parenthesized remark, colon, or "了" may sit between the completed transaction verb and the amount
//    (NO arbitrary filler text like "最高赢" / "立减" / "满20减" / "达标送"!).
// 3. Reject if immediately followed by non-currency units (积分/分/步/克/个/张/次/天/折/%/...).
function extractStrictAmount(text,kind){
  const BAD_UNIT=/^(?:积分|分|步|克|个|张|次|天|折|%|％|号|月|日|年|时|点|枚|份|笔|条|人|位|万分)/;
  const GAP='(?:\\([^)]{1,28}\\)|（[^）]{1,28}）|[,，:：]|了|金额为?|金额[:：]|共){0,2}';
  const MONEY='(?:(?:人民币|RMB|CNY|￥|¥)(\\d[\\d,]*(?:\\.\\d{1,2})?)元?|(\\d[\\d,]*(?:\\.\\d{1,2})?)元)';
  const verbPrefix=kind==='refund'
    ? '(?:退款成功|收到退款|退款到账|已退款|已退回|退款|退回|冲正)'
    : kind==='transferIn'
      ? '(?:收款到账|收款成功|已收款|收到转账|向你转账|支付宝到账|微信收款|代发工资|转入|收入|入账|存入|到账|收款|汇入)'
      : '(?:快捷支付|网上支付|银联支付|消费支出|成功支付|已成功付款|已成功支付|付款成功|支付成功|扣费成功|扣款成功|消费|支出|扣款|扣费|实付|已付|已支付|已付款|付款|支付|转出|代扣)';

  const tryMatch=(re)=>{
    const m=re.exec(text);
    if(!m)return 0;
    const raw=m[1]||m[2];
    const after=text.slice(m.index+m[0].length);
    if(BAD_UNIT.test(after))return 0;
    return parseAmountStr(raw);
  };

  const nearRe=new RegExp(verbPrefix+GAP+MONEY);
  const v1=tryMatch(nearRe);
  if(v1)return v1;

  const beforeRe=new RegExp(MONEY+'(?:已)?(?:支付成功|付款成功|扣款成功|扣费成功|消费成功|已支付|已付款|已扣款|已到账|已退款)');
  const v2=tryMatch(beforeRe);
  if(v2)return v2;

  return 0;
}

function parseGeneric(text,now){
  const noBal=text.replace(BALANCE_RE,'').replace(REWARD_TAIL_RE,'');
  if(NOISE_RE.test(noBal))return null;

  // Strip leading app name prefix ("支付宝：" / "微信支付：") so the app name NEVER triggers "支付"!
  const body=noBal.replace(/^(?:【[^】]{1,12}】)?(?:支付宝|微信支付|微信收款|财付通)[:：]?/,'');
  if(!body)return null;

  const isRefund=/退款|退回|冲正|撤单/.test(body);
  const isDebit=/支出|消费|快捷支付|网上支付|银联支付|刷卡|扣款|扣费|付款|支付|转出|代扣|POS|已付|实付/.test(body);
  const isCredit=/转入|收入|入账|存入|到账|收款|代发工资|汇入|向你转账/.test(body);
  if(!isRefund&&!isDebit&&!isCredit)return null;

  let kind='debit';
  if(isRefund)kind='refund';
  else if(isDebit&&/微信零钱充值账户|零钱通|余额宝转入|充值财付通/.test(body))kind='transferOut';
  else if(!isDebit&&isCredit)kind='transferIn';

  const amount=extractStrictAmount(body,kind);
  if(!amount)return null;

  const tailM=/(?:尾号为?|尾号|账户|卡号\*+|账号\*+|\*+)(\d{4})(?:的|卡|账户|借记卡|信用卡|储蓄卡|于|\)|）|$)/.exec(noBal)
    ||/(?:尾号为?|尾号|账户)(\d{4})/.exec(noBal);
  const tail=tailM?tailM[1]:'';

  const bank=BANK_LIST.find(([,,re])=>re.test(text));
  const isWechat=!bank&&/微信支付|微信收款|微信零钱|零钱通|财付通/.test(text);
  const isAlipay=!bank&&/支付宝|余额宝|花呗/.test(text);

  // When no bank name or card tail is present (e.g. Alipay/WeChat body-only push or legacy APK),
  // strictly require explicit completed-payment phrasing so random alerts are never accepted.
  if(!bank&&!tail){
    const confirmedPay=/已支付|已付款|支付成功|付款成功|扣费成功|扣款成功|付款\d|付款[:：,，]|支付(?:人民币|￥|¥|\d)|消费(?:人民币|￥|¥|\d)|支出(?:人民币|￥|¥|\d)|扣款(?:人民币|￥|¥|\d)|扣费(?:人民币|￥|¥|\d)|实付|已付|已扣款|已扣费|收款|到账|已到账|退款|已退回|转入|向你转账/.test(body);
    if(!confirmedPay)return null;
  }

  const fallback=beijingNowParts(now);
  let date=fallback.date, time=fallback.time, explicitDateTime=false;
  const fullDt=/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})日?[^\d]{0,3}([01]?\d|2[0-3]):([0-5]\d)/.exec(text);
  const onlyTime=!fullDt&&/([01]?\d|2[0-3]):([0-5]\d)/.exec(text);
  if(fullDt){
    const d=transactionDate(now,+fullDt[2],+fullDt[3]);
    if(!d)return null;
    date=d;
    time=`${String(fullDt[4]).padStart(2,'0')}:${fullDt[5]}`;
    explicitDateTime=true;
  }else if(onlyTime){
    time=`${String(onlyTime[1]).padStart(2,'0')}:${onlyTime[2]}`;
  }
  if(explicitDateTime){
    const elapsed=now-Date.parse(date+'T'+time+':00+08:00');
    if(elapsed<-120000||elapsed>2*day)return null;
  }

  const chM=/(微信支付|财付通|支付宝|美团支付|抖音支付|云闪付|银联|ApplePay)/i.exec(noBal);
  const channel=chM?(/applepay/i.test(chM[1])?'Apple Pay':chM[1]):'';

  let source='pay-push', prefix='移动支付';
  if(bank){source=bank[0]+'-push';prefix=bank[1];}
  else if(isWechat){source='wechat-push';prefix='微信支付';}
  else if(isAlipay){source='alipay-push';prefix='支付宝';}
  else if(tail){source='bank-push';prefix='银行';}

  const merchM=/(?:在|向)([^，。,\s:：()（）]{2,20}?)(?:快捷支付|网上支付|消费|支付|付款|支出)/.exec(body)
    ||/(?:商户|对方|收款方)[:：]([^，。,\s()（）]{2,20})/.exec(body);
  const rawMerch=merchM?merchM[1]:'';
  const merchant=rawMerch&&!/^\d+$/.test(rawMerch)&&rawMerch!==channel?rawMerch:'';

  const label=kind==='refund'?`${prefix}退款`
    :kind==='transferOut'?'微信零钱充值'
    :kind==='transferIn'?`${prefix}入账`
    :(prefix==='微信支付'?'微信支付':`${prefix}支出`);

  return {source,tail,date,time,received:now,amount,balance:null,merchant,channel:channel||(isWechat?'微信支付':isAlipay?'支付宝':''),label,kind};
}

// One notification -> at most ONE verified transaction record.
// Rejects OTPs, balances, points, promos, credit limits, yields, and non-transaction apps.
function parse(body,now){
  if(typeof body!=='string'||!body.trim()||body.length>400)return null;
  const text=body.normalize('NFKC').replace(/\s+/g,'');
  if(!text||BLOCK_RE.test(text))return null;
  const abc=/^您尾号为(\d{4})的农行借记卡于(\d{1,2})月(\d{1,2})日(\d\d:\d\d)发生一笔支出(\d{1,10}\.\d\d)元,详情请点击[。.]?$/.exec(text);
  const icbc=/^尾号(\d{4})卡(\d{1,2})月(\d{1,2})日(\d\d:\d\d)支出(?:\(充值财付通-微信零钱充值账户\))?(\d{1,10}\.\d\d)元。请点击查看详情。?$/.exec(text);
  const cmb=/^您账户(\d{4})于(\d{1,2})月(\d{1,2})日(\d\d:\d\d)在(财付通|支付宝|微信支付|美团支付|抖音支付|云闪付|银联)快捷支付(\d{1,10}\.\d\d)元。?$/.exec(text);
  const m=abc||icbc||cmb;
  if(m){
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(m[4]))return null;
    const date=transactionDate(now,+m[2],+m[3]), time=m[4], amount=cents(m.at(-1));
    const elapsed=now-Date.parse(date+'T'+time+':00+08:00');
    if(!date||!amount||elapsed < -60000||elapsed>2*day)return null;
    const wallet=!!icbc&&text.includes('微信零钱充值账户');
    return {source:abc?'abc-push':icbc?'icbc-push':'cmb-push',tail:m[1],date,time,received:now,
      amount,balance:null,merchant:'',channel:cmb?cmb[5]:wallet?'微信支付':'',
      label:cmb?'快捷支付':wallet?'微信零钱充值':abc?'农行支出':'工行支出',kind:wallet?'transferOut':'debit'};
  }
  return parseGeneric(text,now);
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
