package cn.crestkit.ledger;
import java.text.Normalizer;
import java.util.regex.*;

final class Rules {
 static final String[] ids={
  "com.tencent.mm","com.eg.android.AlipayGphone",
  "com.icbc","com.android.bankabc","cmb.pb","com.chinamworld.main",
  "com.chinamworld.bocmbci","com.bankcomm.Bankcomm","com.yitong.mbank.psbc",
  "cn.com.spdb.mobilebank.per","com.ecitic.bank.mobile","com.pingan.paces.ccms",
  "com.cib.cibmb","cn.com.cmbc.newmbank","com.cebbank.mobile.cemb",
  "com.cgbchina.xpt","com.hxb.mobile.client","com.mybank.android.phone","com.webank.wemoney"
 };
 static final String[] names={
  "微信（仅微信支付通知）","支付宝（仅真实收付款）",
  "中国工商银行","中国农业银行","招商银行","中国建设银行",
  "中国银行","交通银行","邮储银行",
  "浦发银行","中信银行","平安口袋银行",
  "兴业银行","民生银行","光大银行",
  "广发银行","华夏银行","网商银行","微众银行"
 };
 static final Pattern BLOCK=Pattern.compile("验证码|动态密码|校验码|一次性密码|短信口令|登录密码|重置密码|安全码|授权码");
 static final Pattern NOISE=Pattern.compile("积分|会员分|成长值|淘金币|京豆|能量|克能量|蚂蚁森林|蚂蚁庄园|芭芭拉|芭芭农场|步数|健康分|芝麻信用|芝麻分|优惠券|代金券|立减金|立减|立省|消费券|消费红包|数字人民币红包|红包雨|抢红包|开红包|拆红包|体验金|体验红包|刷卡金|返现|抽奖|中奖|瓜分|赢取|最高|满[0-9]|达标|折扣|领券|免费领|点击领取|去领取|待领取|去使用|快去|邀好友|邀请|为您节省|已为您节省|省了|待支付|请及时支付|请尽快支付|去支付|去付款|即将扣款|明日扣款|将于|即将过期|自动续费提醒|还款提醒|账单已出|预授权|消费贷|借呗|贷款|额度|可借|免息|分期|保额|保障|理赔|预期收益|七日年化|年化|昨日收益|累计收益|信用分|里程|经验值|活跃度|任务完成|失败|未成功|已取消|余额不足");
 static final Pattern BALANCE=Pattern.compile("(?:当前|可用|活期|账户)?余额(?:为|约|是)?[:：]?(?:人民币|RMB|CNY|￥|¥)?[0-9][0-9,]*(?:\\.[0-9]{1,2})?元?");
 static final Pattern REWARD_TAIL=Pattern.compile("(?:[，,。；;])?(?:本次|同时|已)?(?:获得|赠送|奖励|攒|抵扣|可得)[0-9][0-9,]*(?:\\.[0-9]+)?(?:个|克|g|分)?(?:会员)?(?:积分|能量|淘金币|京豆|健康分|成长值|立减金|红包)[^。]*$");
 static final Pattern WX_PAY=Pattern.compile("微信支付|微信收款|财付通|零钱通");
 static final Pattern APP_PREFIX=Pattern.compile("^(?:【[^】]{1,12}】)?(?:支付宝|微信支付|微信收款|财付通)[:：]?");
 static final Pattern REFUND=Pattern.compile("退款|退回|冲正|撤单");
 static final Pattern DEBIT=Pattern.compile("支出|消费|快捷支付|网上支付|银联支付|刷卡|扣款|扣费|付款|支付|转出|代扣|POS|已付|实付");
 static final Pattern CREDIT=Pattern.compile("转入|收入|入账|存入|到账|收款|代发工资|汇入|向你转账");
 static final Pattern ALIPAY_SPEND=Pattern.compile("^(?:交易提醒[:：]?)?[你您]有一笔([0-9]{1,8}(?:[.][0-9]{1,2})?)元的支出(?:[,。]?(?:点此|点击)?(?:查看)?(?:交易)?(?:详情|明细)?)?[。.]*$");
 static final Pattern CONFIRMED_WALLET=Pattern.compile("已支付|已付款|支付成功|付款成功|扣费成功|扣款成功|付款[0-9]|付款[:：,，]|支付(?:人民币|￥|¥|[0-9])|消费(?:人民币|￥|¥|[0-9])|支出(?:人民币|￥|¥|[0-9])|扣款(?:人民币|￥|¥|[0-9])|扣费(?:人民币|￥|¥|[0-9])|实付|已付|已扣款|已扣费|收款|到账|已到账|退款|已退回|转入|向你转账");
 static final String GAP="(?:\\([^)]{1,28}\\)|（[^）]{1,28}）|[,，:：]|了|金额为?|金额[:：]|共){0,2}";
 static final String MONEY="(?:(?:人民币|RMB|CNY|￥|¥)([0-9][0-9,]*(?:\\.[0-9]{1,2})?)元?|([0-9][0-9,]*(?:\\.[0-9]{1,2})?)元)";
 static final Pattern AMT_REFUND=Pattern.compile("(?:退款成功|收到退款|退款到账|已退款|已退回|退款|退回|冲正)"+GAP+MONEY);
 static final Pattern AMT_CREDIT=Pattern.compile("(?:收款到账|收款成功|已收款|收到转账|向你转账|支付宝到账|微信收款|代发工资|转入|收入|入账|存入|到账|收款|汇入)"+GAP+MONEY);
 static final Pattern AMT_DEBIT=Pattern.compile("(?:快捷支付|网上支付|银联支付|消费支出|成功支付|已成功付款|已成功支付|付款成功|支付成功|扣费成功|扣款成功|消费|支出|扣款|扣费|实付|已付|已支付|已付款|付款|支付|转出|代扣)"+GAP+MONEY);
 static final Pattern AMT_BEFORE=Pattern.compile(MONEY+"(?:已)?(?:支付成功|付款成功|扣款成功|扣费成功|消费成功|已支付|已付款|已扣款|已到账|已退款)");
 static final Pattern BAD_UNIT=Pattern.compile("^(?:积分|分|步|克|个|张|次|天|折|%|％|号|月|日|年|时|点|枚|份|笔|条|人|位|万分)");
 static final Pattern TAIL=Pattern.compile("(?:尾号为?|尾号|账户|卡号\\*+|账号\\*+)([0-9]{4})");
 static final Pattern KEY_RE=Pattern.compile("(xd1_[a-f0-9]{64})");

 static int bank(String pkg){
  for(int i=0;i<ids.length;i++)if(ids[i].equals(pkg))return i;
  return -1;
 }
 static String extractKey(String raw){
  if(raw==null)return null;
  Matcher m=KEY_RE.matcher(raw.trim());
  return m.find()?m.group(1):null;
 }
 final String summary,notice;
 private Rules(String text,String line){notice=text;summary=line;}

 static String matchStrictAmount(String body,Pattern verb){
  Pattern[] list={verb,AMT_BEFORE};
  for(Pattern p:list){
   Matcher m=p.matcher(body);
   if(m.find()){
    String after=body.substring(m.end());
    if(BAD_UNIT.matcher(after).find())continue;
    String raw=m.group(1)!=null?m.group(1):m.group(2);
    if(raw!=null&&!raw.isEmpty())return raw.replace(",","");
   }
  }
  return null;
 }

 static Rules parse(int bank,String raw){return parse(bank,null,raw);}
 static Rules parse(int bank,String title,String raw){
  if(bank<0||bank>=ids.length)return null;
  String t=title==null?"":Normalizer.normalize(title,Normalizer.Form.NFKC).replaceAll("\\s+","");
  String b=raw==null?"":Normalizer.normalize(raw,Normalizer.Form.NFKC).replaceAll("\\s+","");
  if(b.isEmpty())return null;
  if(bank==0&&!WX_PAY.matcher(t).matches())return null;
  // Canonicalize the Alipay amount-first notification for existing servers.
  if(bank==1&&!BLOCK.matcher(t).find()&&!NOISE.matcher(t).find()){
   Matcher spend=ALIPAY_SPEND.matcher(b);
   if(spend.matches()){t="";b="支出"+spend.group(1)+"元";}
  }
  String combined=b;
  if(!t.isEmpty()&&!b.contains(t)&&t.length()<=40)combined=t+"："+b;
  if(combined.length()>380||BLOCK.matcher(combined).find())return null;
  String clean=BALANCE.matcher(combined).replaceAll("").replaceAll("[，,]{2,}","，");
  clean=REWARD_TAIL.matcher(clean).replaceFirst("");
  if(NOISE.matcher(clean).find())return null;
  if(clean.length()>380)clean=clean.substring(0,380);

  String body=APP_PREFIX.matcher(clean).replaceFirst("");
  boolean isRefund=REFUND.matcher(body).find();
  boolean isDebit=DEBIT.matcher(body).find();
  boolean isCredit=CREDIT.matcher(body).find();
  if(!isRefund&&!isDebit&&!isCredit)return null;
  if((bank==0||bank==1)&&!CONFIRMED_WALLET.matcher(body).find())return null;

  String type;
  Pattern verb;
  if(isRefund){type="退款";verb=AMT_REFUND;}
  else if(isDebit&&body.contains("微信零钱充值账户")){type="转出";verb=AMT_DEBIT;}
  else if(!isDebit&&isCredit){type="入账";verb=AMT_CREDIT;}
  else{type="支出";verb=AMT_DEBIT;}

  String amt=matchStrictAmount(body,verb);
  if(amt==null)return null;
  double v;
  try{v=Double.parseDouble(amt);}catch(Exception e){return null;}
  if(v<=0||v>10000000)return null;

  String appTag=bank==0?"微信支付":bank==1?"支付宝":names[bank];
  // Only constant labels and parsed numeric fields can cross the network boundary.


  Matcher tm=TAIL.matcher(clean);
  String tail=tm.find()?(" · 尾号"+tm.group(1)):"";
  String amtFmt=String.format(java.util.Locale.US,"%.2f",v);
  Matcher when=Pattern.compile("(?:[0-9]{4}[年/-])?([0-9]{1,2})[月/-]([0-9]{1,2})日?[^0-9]{0,3}([01]?[0-9]|2[0-3]):([0-5][0-9])").matcher(clean);
  String stamp=when.find()?when.group(1)+"月"+when.group(2)+"日"+when.group(3)+":"+when.group(4):"";
  String channel="";
  for(String tag:new String[]{"微信支付","财付通","支付宝","美团支付","抖音支付","云闪付","银联","ApplePay"}){
   if(bank>1&&body.contains(tag)){channel=tag;break;}
  }
  String kind=type.equals("转出")?"微信零钱充值账户转出":type;
  if(type.equals("入账")){kind="到账";channel="";}
  String origin=bank<2&&type.equals("入账")?appTag+"：":"【"+appTag+"】";
  String outText=origin+tail+(stamp.isEmpty()?"":"于"+stamp)+channel+kind+amtFmt+"元";
  return new Rules(outText,appTag+tail+"  "+type+" ¥"+amtFmt);
 }
}
