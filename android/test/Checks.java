package cn.crestkit.ledger;
public class Checks{
 public static void main(String[] args){
 String[] cases={"您尾号为1234的农行借记卡于12月28日16:01发生一笔支出0.10元，详情请点击","尾号1234卡12月28日16:01支出(充值财付通-微信零钱充值账户)0.10元。请点击查看详情。","您账户1234于12月28日16:01在财付通快捷支付0.10元"};
 for(int i=0;i<3;i++){
  String t=cases[i];
  assert Rules.parse(i,t).summary.contains("¥0.10");
  assert Rules.parse(i,t+"验证码123456")==null;
  assert Rules.parse(i,t+"余额12元")==null;
  assert Rules.parse(i,t.replace("0.10","0.00"))==null;
  assert Rules.parse((i+1)%3,t)==null;
 }
 assert Rules.bank("other")==-1;
 System.out.println("16 checks passed");
 }
}