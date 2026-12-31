package cn.crestkit.ledger;
import android.service.notification.*;
import android.app.Notification;
import android.content.SharedPreferences;
import java.net.*;
import java.io.*;
import java.util.concurrent.*;
import org.json.*;

public class Listener extends NotificationListenerService {
 static final String HOST="https://ledger.crestkit.cn";
 static final String FALLBACK_HOST="http://124.221.212.36:17525";
 static final String WEB_URL="http://124.221.212.36:17525/account#mail";
 static final ExecutorService io=Executors.newSingleThreadExecutor();
 static volatile boolean connected;
 public void onListenerConnected(){connected=true;}
 public void onListenerDisconnected(){connected=false;}
 public void onDestroy(){connected=false;super.onDestroy();}
 public void onNotificationPosted(StatusBarNotification sb){
  int i=Rules.bank(sb.getPackageName());
  if(i<0)return;
  SharedPreferences p=getSharedPreferences("ledger",0);
  if(!p.getBoolean(Rules.ids[i],false))return;
  Notification n=sb.getNotification();
  if((n.flags&Notification.FLAG_GROUP_SUMMARY)!=0||n.extras==null){
   if(i==1)p.edit().putString("event",n.extras==null?"支付宝通知没有可读内容":"收到支付宝折叠摘要，等待单条交易通知").apply();
   return;
  }
  CharSequence title=n.extras.getCharSequence(Notification.EXTRA_TITLE);
  CharSequence body=n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
  if(body==null||body.length()==0)body=n.extras.getCharSequence(Notification.EXTRA_TEXT);
  Rules r=Rules.parse(i,title==null?null:title.toString(),body==null?null:body.toString());
  if(r==null){
   if(i>0)p.edit().putString("event","收到"+Rules.names[i]+"通知，未匹配交易，未发送").apply();
   return;
  }
  p.edit().putString("event","已识别单条交易通知").apply();
  String key=p.getString("key","");
  if(p.getString("row0","").equals(r.summary)&&System.currentTimeMillis()-p.getLong("last",0)<120000){
   p.edit().putString("event","两分钟内摘要相同，按重复通知跳过，未发送").apply();
   return;
  }
  SharedPreferences.Editor e=p.edit();
  for(int k=9;k>0;k--){String prev=p.getString("row"+(k-1),"");if(!prev.isEmpty())e.putString("row"+k,prev);else e.remove("row"+k);}
  e.putString("row0",r.summary).putLong("last",System.currentTimeMillis()).putString("status",key.isEmpty()?"仅保存在本机（尚未绑定授权码）":"正在同步到账本…").apply();
  if(!key.isEmpty())io.execute(()->{
   if(!key.equals(p.getString("key",""))||!p.getBoolean(Rules.ids[i],false))return;
   String status=send(key,r.notice,p.getBoolean("httpTest",false));
   if(key.equals(p.getString("key","")))p.edit().putString("status",status).apply();
  });
 }
 static int postOnce(String baseUrl,byte[] data,int timeoutMs) throws Exception {
  HttpURLConnection c=null;
  try{
   c=(HttpURLConnection)new URL(baseUrl+"/api/ios/notice").openConnection();
   c.setConnectTimeout(timeoutMs);c.setReadTimeout(timeoutMs);c.setInstanceFollowRedirects(false);
   c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json; charset=utf-8");
   try(OutputStream out=c.getOutputStream()){out.write(data);}
   int code=c.getResponseCode();
   if(code==200){
    try(BufferedReader in=new BufferedReader(new InputStreamReader(c.getInputStream(),"UTF-8"))){
     if(new JSONObject(in.readLine()).optBoolean("ok"))return 200;
    }
    return 502;
   }
   return code;
  }finally{if(c!=null)c.disconnect();}
 }
 static String send(String key,String text,boolean httpTest){
  byte[] data;
  try{
   data=new JSONObject().put("device",key).put("notice",text).toString().getBytes("UTF-8");
  }catch(Exception e){return "消息编码异常";}
  int code=-1;
  // 1. Try Cloudflare HTTPS first (5s timeout so China mobile networks fail over quickly)
  try{
   code=postOnce(HOST,data,5000);
   if(code==200)return "服务器已接收（可能已去重）";
   if(code==401)return "授权失效，请重新粘贴新授权码";
   if(code==422)return "服务器未匹配该文案，仅保留本机摘要";
  }catch(Exception ignored){code=-1;}
  // 2. Fallback directly to Tencent Cloud domestic endpoint if Cloudflare timed out or returned 5xx
  if(code<0||code>=500){
   if(!httpTest)return "HTTPS 连接失败，未使用明文备用通道。请核对网页，未自动补传";
   try{
    code=postOnce(FALLBACK_HOST,data,6000);
    if(code==200)return "服务器已接收（可能已去重）（国内直连）";
    if(code==401)return "授权失效，请重新粘贴新授权码";
    if(code==422)return "服务器未匹配该文案，仅保留本机摘要";
   }catch(Exception ignored){return "网络连接超时，仅保留本机摘要";}
  }
  return "未同步，服务返回 "+code;
 }
}
