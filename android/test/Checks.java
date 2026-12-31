package cn.crestkit.ledger;
public class Checks{
 public static void main(String[] args){
  for(String amount:new String[]{"1.00","5.00"}){
   Rules hit=Rules.parse(1,"交易提醒","你有一笔"+amount+"元的支出，点此查看详情");
   assert hit!=null&&hit.notice.equals("【支付宝】支出"+amount+"元")&&hit.summary.contains(amount);
  }
  assert Rules.parse(1,"交易提醒","你有一笔1.00元的支出，点此查看…")!=null;
  assert Rules.parse(1,"余额宝","查看余额宝最新收益")==null;
  assert Rules.parse(1,"交易提醒","你有一笔1.00元的支出，待支付")==null;
  assert Rules.parse(1,"交易提醒","你有一笔1.00元的支出，验证码123456")==null;
  Rules privatePay=Rules.parse(1,"付款提醒","已支付5.50元，商户：虚构小店，备注：个人信息，余额83.20元");
  assert privatePay!=null&&privatePay.notice.equals("【支付宝】支出5.50元");
  assert Rules.parse(0,"普通聊天","微信支付已支付5.50元")==null;
  assert Rules.parse(1,"交易提醒","收款到账8.50元").notice.equals("支付宝：到账8.50元");
  // WeChat: accepts payment notice, strictly ignores normal chat messages
  Rules wx=Rules.parse(0,"微信支付","你已支付¥15.80元");
  assert wx!=null&&wx.summary.contains("¥15.80");
  assert Rules.parse(0,"张三","午饭我消费了25.00元")==null;
  assert Rules.parse(0,"微信支付","登录验证码123456支出10.00元")==null;

  // Alipay
  Rules ali=Rules.parse(1,"支付宝","你向便利蜂付款12.50元");
  assert ali!=null&&ali.summary.contains("¥12.50");

  // ICBC / ABC / CMB / CCB + balance stripping
  Rules icbc=Rules.parse(2,"中国工商银行","尾号1234卡12月28日16:01支出(充值财付通-微信零钱充值账户)0.10元，余额999.00元。");
  assert icbc!=null&&icbc.summary.contains("转出")&&!icbc.notice.contains("999.00");

  Rules abc=Rules.parse(3,"中国农业银行","您尾号为1234的农行借记卡于12月28日16:01发生一笔支出0.10元，详情请点击");
  assert abc!=null&&abc.summary.contains("¥0.10");

  Rules cmb=Rules.parse(4,"招商银行","您账户1234于12月28日16:01在财付通快捷支付20.01元");
  assert cmb!=null&&cmb.summary.contains("¥20.01");

  Rules ccb=Rules.parse(5,"中国建设银行","您尾号5678的储蓄卡消费支出人民币38.50元，活期余额12345.67元。");
  assert ccb!=null&&ccb.summary.contains("¥38.50")&&!ccb.notice.contains("12345.67");

  // Rejects 0.00, pure balance, OTP, and Alipay/WeChat points/energy/coupons/reminders!
  assert Rules.parse(2,"中国工商银行","尾号1234卡当前余额8888.00元")==null;
  assert Rules.parse(3,"中国农业银行","您尾号为1234的农行借记卡支出0.00元")==null;
  assert Rules.parse(1,"支付宝","您有230积分待领取")==null;
  assert Rules.parse(1,"支付宝","恭喜获得230个会员积分")==null;
  assert Rules.parse(1,"支付宝","健康分已涨至2350分")==null;
  assert Rules.parse(1,"支付宝","今日步数8520步，可领230克能量")==null;
  assert Rules.parse(1,"支付宝","花呗账单已出，待支付1200.00元")==null;
  assert Rules.parse(1,"支付宝","余额不足，支付15.00元失败")==null;
  assert Rules.parse(1,"支付宝","你有一张满30减5优惠券待领取")==null;
  assert Rules.parse(1,"支付宝","订单编号23098123，感谢使用")==null;
  // Yuan-bearing promos / Digital RMB promos / loans / cashback / yields / installments MUST be rejected!
  assert Rules.parse(1,"支付宝","使用数字人民币消费立减5元")==null;
  assert Rules.parse(1,"支付宝","你有20元数字人民币消费红包待领取")==null;
  assert Rules.parse(1,"支付宝","笔笔支付最高赢88元")==null;
  assert Rules.parse(1,"支付宝","刷脸支付立省3.50元")==null;
  assert Rules.parse(1,"支付宝","今日消费满20元即可瓜分百万现金")==null;
  assert Rules.parse(1,"支付宝","花呗分期付款享12期免息，首期仅需50元")==null;
  assert Rules.parse(1,"支付宝","本月已为您节省18.50元")==null;
  assert Rules.parse(1,"支付宝","昨日收益2.56元")==null;
  assert Rules.parse(2,"中国工商银行","您有一笔50000元消费贷额度可申请")==null;
  assert Rules.parse(4,"招商银行","信用卡消费达标送100元刷卡金")==null;
  assert Rules.bank("cn.gov.pbc.dcep")==-1;
  assert Rules.parse(1,"支付宝","付款成功：已支付5.00元").summary.contains("¥5.00");
  Rules aliWithPts=Rules.parse(1,"支付宝","向商家付款成功，实付5.00元，同时获得230积分");
  assert aliWithPts!=null&&aliWithPts.summary.contains("¥5.00")&&!aliWithPts.notice.contains("230");
  Rules bankDcep=Rules.parse(2,"中国工商银行","尾号1234卡12月30日19:00支出(数字人民币兑出)10.00元，余额500.00元");
  assert bankDcep!=null&&bankDcep.summary.contains("¥10.00")&&!bankDcep.notice.contains("500.00");
  assert Rules.bank("other")==-1;

  // Key extraction from both raw code and full HTTPS push URL
  String code="xd1_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  assert code.equals(Rules.extractKey(code));
  assert code.equals(Rules.extractKey("https://ledger.crestkit.cn/api/ios/push/"+code));
  assert Rules.extractKey("bad")==null;
  System.out.println("All Android Rules checks passed");
 }
}
