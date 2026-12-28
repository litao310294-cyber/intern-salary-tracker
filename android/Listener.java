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
  if((n.flags&Notification.FLAG_GROUP_SUMMARY)!=0||n.extras==null)return;
  CharSequence body=n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
  if(body==null||body.length()==0)body=n.extras.getCharSequence(Notification.EXTRA_TEXT);
  Rules r=Rules.parse(i,body==null?null:body.toString());
  if(r==null){p.edit().putString("status","收到所选银行的通知，格式未匹配，已忽略").apply();return;}
  String key=p.getString("key","");
  if(p.getString("row0","").equals(r.summary)&&System.currentTimeMillis()-p.getLong("last",0)<120000)return;
  SharedPreferences.Editor e=p.edit();
  for(int k=9;k>0;k--)e.putString("row"+k,p.getString("row"+(k-1),""));
  e.putString("row0",r.summary).putLong("last",System.currentTimeMillis()).putString("status",key.isEmpty()?"仅保存在本机":"正在同步").apply();
  if(!key.isEmpty())io.execute(()->{
   if(!key.equals(p.getString("key",""))||!p.getBoolean(Rules.ids[i],false))return;
   String status=send(key,r.notice);
   if(key.equals(p.getString("key","")))p.edit().putString("status",status).apply();
  });
 }
 static String send(String key,String text){
  HttpURLConnection c=null;
  try{
   c=(HttpURLConnection)new URL(HOST+"/api/ios/notice").openConnection();
   c.setConnectTimeout(6000);c.setReadTimeout(6000);c.setInstanceFollowRedirects(false);
   c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
   byte[] data=new JSONObject().put("device",key).put("notice",text).toString().getBytes("UTF-8");
   try(OutputStream out=c.getOutputStream()){out.write(data);}
   int code=c.getResponseCode();
   if(code==200){try(BufferedReader in=new BufferedReader(new InputStreamReader(c.getInputStream(),"UTF-8"))){
    if(new JSONObject(in.readLine()).optBoolean("ok"))return "账本已接收";}}
   return code==401?"授权失效，请重新绑定":"未同步，服务返回 "+code;
  }catch(Exception ignored){return "连接失败，仅保留本机摘要";}
  finally{if(c!=null)c.disconnect();}
 }
}