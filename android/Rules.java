package cn.crestkit.ledger;
import java.text.Normalizer;
import java.util.regex.*;
final class Rules {
 static final String[] ids={"com.android.bankabc","com.icbc","cmb.pb"};
 static final String[] names={"中国农业银行","中国工商银行","招商银行"};
 static final String date="([0-9]{1,2}月[0-9]{1,2}日(?:[01][0-9]|2[0-3]):[0-5][0-9])";
 static final String sum="([0-9]{1,10}\\.[0-9]{2})元";
 static final Pattern[] patterns={
  Pattern.compile("您尾号为([0-9]{4})的农行借记卡于"+date+"发生一笔支出"+sum+",详情请点击[。.]?"),
  Pattern.compile("尾号([0-9]{4})卡"+date+"支出(?:\\(充值财付通-微信零钱充值账户\\))?"+sum+"。请点击查看详情。?"),
  Pattern.compile("您账户([0-9]{4})于"+date+"在(?:财付通|支付宝|微信支付|美团支付|抖音支付|云闪付|银联)快捷支付"+sum+"。?")
 };
 static int bank(String pkg){
  for(int i=0;i<ids.length;i++)if(ids[i].equals(pkg))return i;
  return -1;
 }
 final String summary,notice;
 private Rules(String text,String line){notice=text;summary=line;}
 static Rules parse(int bank,String raw){
  if(bank<0||bank>=ids.length||raw==null||raw.length()>200)return null;
  String text=Normalizer.normalize(raw,Normalizer.Form.NFKC).replaceAll("\\s+","");
  Matcher m=patterns[bank].matcher(text);
  if(!m.matches()||Long.parseLong(m.group(3).replace(".",""))==0)return null;
  String type=text.contains("微信零钱充值账户")?"转出":"支出";
  return new Rules(text,names[bank]+"  ·  "+m.group(1)+"  "+type+" ¥"+m.group(3)+"\n"+m.group(2));
 }
}