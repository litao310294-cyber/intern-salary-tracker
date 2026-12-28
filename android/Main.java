package cn.crestkit.ledger;
import android.app.*;
import android.os.*;
import android.content.*;
import android.provider.Settings;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import android.webkit.*;

public class Main extends Activity {
 static final int GREEN=0xff185449,INK=0xff202f2b,GRAY=0xff536761,PAPER=0xfff6f4ed;
 SharedPreferences prefs;
 LinearLayout root,box;
 ScrollView scroll;
 WebView web;
 TextView permission,log;
 int dp(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
 TextView label(String value,int size,int color){
  TextView t=new TextView(this);t.setText(value);t.setTextColor(color);t.setTextSize(size);
  t.setPadding(0,dp(5),0,dp(5));t.setLineSpacing(dp(3),1);box.addView(t);return t;
 }
 GradientDrawable bg(int color){
  GradientDrawable g=new GradientDrawable();g.setColor(color);g.setCornerRadius(dp(16));return g;
 }
 void card(String title){
  box=new LinearLayout(this);box.setOrientation(1);box.setBackground(bg(0xffffffff));
  box.setPadding(dp(17),dp(14),dp(17),dp(14));
  LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(14);root.addView(box,lp);
  label(title,19,INK).setTypeface(null,1);
 }
 void button(String text,boolean main,View.OnClickListener click){
  Button b=new Button(this);b.setText(text);b.setTextSize(15);b.setTextColor(main?0xffffffff:GREEN);
  b.setBackground(bg(main?GREEN:0xffe6f2ed));b.setOnClickListener(click);
  LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,dp(48));lp.topMargin=dp(8);box.addView(b,lp);
 }
 void insets(View v){
  if(Build.VERSION.SDK_INT>=35)v.setOnApplyWindowInsetsListener((s,w)->{
   android.graphics.Insets i=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
   s.setPadding(i.left,i.top,i.right,i.bottom);return w;
  });
 }
 public void onCreate(Bundle state){
  super.onCreate(state);prefs=getSharedPreferences("ledger",0);
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  scroll=new ScrollView(this);scroll.setBackgroundColor(PAPER);insets(scroll);
  root=new LinearLayout(this);root.setOrientation(1);root.setPadding(dp(18),dp(20),dp(18),dp(40));
  scroll.addView(root);box=root;label("薪动账本   /   ANDROID   0.1",13,GREEN);
  label("银行自动记账",28,INK).setTypeface(null,1);
  label("先选择银行，再授权通知访问。只识别部分支出与零钱充值，暂不统计收入。",15,GRAY);
  card("01   选择手机银行");
  for(int i=0;i<Rules.names.length;i++){
   final String id=Rules.ids[i];Switch b=new Switch(this);b.setText(Rules.names[i]);b.setTextSize(16);
   b.setMinimumHeight(dp(48));b.setChecked(prefs.getBoolean(id,false));box.addView(b);
   b.setOnCheckedChangeListener((s,on)->prefs.edit().putBoolean(id,on).apply());
  }
  label("请在对应银行 App 内开启动账提醒。开关只控制本应用处理哪些银行。",14,GRAY);
  card("02   通知访问");
  permission=label("",15,GREEN);
  label("系统授权范围可能包括其他应用的通知。助手先核对应用包名，仅处理勾选银行的新通知，忽略未匹配内容。可随时在系统设置撤销。",14,GRAY);
  button("管理通知访问权限",true,v->{
   try{startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));}
   catch(ActivityNotFoundException ex){message("请在系统设置中搜索「通知使用权」。");}
  });
  button("用内置样例自检",false,v->{
   String[] samples={"您尾号为1234的农行借记卡于1月2日08:00发生一笔支出1.00元，详情请点击","尾号1234卡1月2日08:00支出2.00元。请点击查看详情。","您账户1234于1月2日08:00在财付通快捷支付3.00元"};
   String result="仅验证文字识别，不测试系统权限或网络，不入账。";
   for(int i=0;i<3;i++){Rules r=Rules.parse(i,samples[i]);result+="\n\n"+(r==null?"未识别":r.summary);}
   message(result);
  });
  card("03   最近识别");
  log=label("",15,GRAY);
  button("清除本机记录",false,v->new AlertDialog.Builder(this).setMessage("清除本机最近 10 条摘要？云端账本不受影响。").setNegativeButton("取消",null).setPositiveButton("清除",(d,w)->{
   SharedPreferences.Editor e=prefs.edit();for(int i=0;i<10;i++)e.remove("row"+i);e.remove("status").remove("last").apply();refresh();
  }).show());
  card("云端账本   ·   可选");
  label("默认只在本机保留最近 10 条摘要。绑定后，所选银行新匹配的交易通知文本（含尾号、时间、金额和渠道）会发往 ledger.crestkit.cn。失败不会自动补传。",14,GRAY);
  button("打开网页版账本",true,v->openLedger());
  label("正式站可用后，在账号的邮件同步页生成设备授权码，复制后返回。苹果和安卓共用一个设备名额。退出网页不会断开绑定。",14,GRAY);
  Button bind=new Button(this);box.addView(bind);bind.setAllCaps(false);
  Runnable update=()->bind.setText(prefs.contains("key")?"停止同步并移除本机授权码":"粘贴设备授权码");
  update.run();bind.setOnClickListener(v->{
   if(prefs.contains("key")){prefs.edit().remove("key").putString("status","已停止同步，请在账号页撤销旧码").apply();update.run();return;}
   EditText field=new EditText(this);field.setInputType(129);field.setHint("账本设备码");field.setSaveEnabled(false);
   new AlertDialog.Builder(this).setTitle("授权同步新交易").setView(field).setNegativeButton("取消",null).setPositiveButton("同意并绑定",(d,w)->{
    String k=field.getText().toString().trim();
    if(!k.matches("xd1_[a-f0-9]{64}")){message("设备码格式不正确");return;}
    prefs.edit().putString("key",k).putString("status","已保存，等待首笔交易验证").apply();update.run();
   }).show();
  });
  setContentView(scroll);
 }
 void message(String s){new AlertDialog.Builder(this).setMessage(s).setPositiveButton("知道了",null).show();}
 void refresh(){
  boolean allowed=getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(new ComponentName(this,Listener.class));
  permission.setText(!allowed?"尚未授权":Listener.connected?"已授权 · 监听已连接":"已授权 · 等待系统连接");
  String s=prefs.getString("status","暂无记录，等待银行发送新通知");
  for(int i=0;i<10;i++)if(prefs.contains("row"+i))s+="\n\n"+prefs.getString("row"+i,"");
  log.setText(s);
 }
 final Runnable tick=new Runnable(){public void run(){refresh();permission.postDelayed(this,2000);}};
 protected void onResume(){super.onResume();tick.run();}
 protected void onPause(){permission.removeCallbacks(tick);super.onPause();}
 void openLedger(){
  web=new WebView(this);insets(web);WebSettings s=web.getSettings();
  s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
  s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  web.setWebChromeClient(new WebChromeClient());
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){return !req.getUrl().toString().startsWith(Listener.HOST+"/");}
   public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError e){
    if(req.isForMainFrame()&&web==v){v.post(()->{if(web==v){closeWeb();message("正式站暂时无法连接，可继续在本机使用。");}});}
   }
  });
  setContentView(web);web.loadUrl(Listener.HOST+"/");
 }
 void closeWeb(){setContentView(scroll);WebView old=web;web=null;old.destroy();}
 public void onBackPressed(){if(web==null)super.onBackPressed();else if(web.canGoBack())web.goBack();else closeWeb();}
 protected void onDestroy(){if(web!=null)web.destroy();super.onDestroy();}
}