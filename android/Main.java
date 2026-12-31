package cn.crestkit.ledger;
import android.app.*;
import android.os.*;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.provider.Settings;
import android.view.*;
import android.widget.*;

public class Main extends Activity {
 static final int PAPER=0xffeff6fc,WHITE=0xffffffff,BLUE=0xff1e5ce6,SOFT=0xffe5eeff;
 static final int INK=0xff0f1b2e,GRAY=0xff475d7a,MUTED=0xff7a90ad;
 static final int SUCCESS=0xff15803d,SUCCESS_BG=0xffe6f7ee,WARN=0xffc2570a,WARN_BG=0xfffef3e6;
 SharedPreferences prefs;
 LinearLayout root,box,moreBanksBox;
 ScrollView scroll;
 TextView permission,log,accountChip,listenerChip,batteryChip;
 boolean moreOpen;

 int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
 GradientDrawable bg(int color,int radius){
  GradientDrawable shape=new GradientDrawable();
  shape.setColor(color);shape.setCornerRadius(dp(radius));return shape;
 }
 LinearLayout.LayoutParams row(int margin){
  LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-1,-2);
  params.topMargin=dp(margin);return params;
 }
 TextView text(String value,int size,int color){
  TextView view=new TextView(this);
  view.setText(value);view.setTextColor(color);view.setTextSize(size);
  view.setLineSpacing(dp(3),1);view.setIncludeFontPadding(false);return view;
 }
 TextView label(String value,int size,int color){
  TextView view=text(value,size,color);box.addView(view,row(10));return view;
 }
 TextView chip(LinearLayout parent){
  TextView view=text("",12,WHITE);view.setGravity(Gravity.CENTER);view.setTypeface(null,1);
  view.setBackground(bg(0x30ffffff,14));view.setPadding(dp(3),dp(8),dp(3),dp(8));
  LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(0,-2,1);
  if(parent.getChildCount()>0)params.leftMargin=dp(6);
  parent.addView(view,params);return view;
 }
 void hero(){
  box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
  GradientDrawable banner=new GradientDrawable(GradientDrawable.Orientation.TL_BR,
    new int[]{0xff1442b8,BLUE,0xff3b82f6});
  banner.setCornerRadius(dp(24));box.setBackground(banner);
  box.setPadding(dp(18),dp(20),dp(18),dp(18));root.addView(box,row(0));
  TextView badge=text("薪动账本 · ANDROID 0.9",12,WHITE);
  badge.setTypeface(null,1);badge.setLetterSpacing(.05f);badge.setBackground(bg(0x30ffffff,24));
  badge.setPadding(dp(11),dp(6),dp(11),dp(6));box.addView(badge,-2,-2);
  label("通知自动记账",26,WHITE).setTypeface(null,1);
  label("你选择来源，手机本地识别。未绑定时，交易摘要只留在本机。",14,0xffedf5ff);
  LinearLayout chips=new LinearLayout(this);chips.setGravity(Gravity.CENTER_VERTICAL);
  box.addView(chips,row(16));
  accountChip=chip(chips);listenerChip=chip(chips);batteryChip=chip(chips);
 }
 void card(int number,String title){
  box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
  GradientDrawable surface=bg(WHITE,22);surface.setStroke(dp(1),0xffe1ecf8);
  box.setBackground(surface);box.setElevation(dp(3));
  box.setPadding(dp(18),dp(18),dp(18),dp(18));root.addView(box,row(14));
  LinearLayout heading=new LinearLayout(this);heading.setGravity(Gravity.CENTER_VERTICAL);
  TextView step=text(String.valueOf(number),14,WHITE);step.setTypeface(null,1);
  step.setGravity(Gravity.CENTER);step.setBackground(bg(BLUE,16));heading.addView(step,dp(28),dp(28));
  TextView caption=text(title,18,INK);caption.setTypeface(null,1);caption.setPadding(dp(10),0,0,0);
  heading.addView(caption);box.addView(heading,row(0));
 }
 Button button(String title,boolean main,View.OnClickListener click){
  Button action=new Button(this);action.setText(title);action.setTextSize(main?15:14);
  action.setAllCaps(false);action.setTextColor(main?WHITE:BLUE);action.setTypeface(null,1);
  try{action.setStateListAnimator(null);}catch(Throwable ignored){}
  action.setElevation(0);action.setMinHeight(dp(48));
  action.setMinimumHeight(dp(48));action.setPadding(dp(12),dp(11),dp(12),dp(11));
  GradientDrawable baseBg=bg(main?BLUE:SOFT,14);
  try{
   action.setBackground(new RippleDrawable(ColorStateList.valueOf(main?0x38ffffff:0x251e5ce6),baseBg,null));
  }catch(Throwable ignored){action.setBackground(baseBg);}
  action.setOnClickListener(click);box.addView(action,row(10));return action;
 }
 void insets(View v){
  if(Build.VERSION.SDK_INT>=35){
   try{
    v.setOnApplyWindowInsetsListener((s,w)->{
     android.graphics.Insets i=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
     s.setPadding(i.left,i.top,i.right,i.bottom);return w;
    });
   }catch(Throwable ignored){}
  }
 }
 void addSwitch(LinearLayout parent,int index){
  final String id=Rules.ids[index];
  if(index>0){
   View divider=new View(this);divider.setBackgroundColor(0xffedf2f9);parent.addView(divider,-1,dp(1));
  }
  Switch source=new Switch(this);source.setText(Rules.names[index]);source.setTextSize(15);
  source.setTextColor(INK);source.setMinimumHeight(dp(50));source.setSwitchPadding(dp(10));
  try{
   int[][] states={{android.R.attr.state_checked},{}};
   source.setThumbTintList(new ColorStateList(states,new int[]{BLUE,MUTED}));
   source.setTrackTintList(new ColorStateList(states,new int[]{0xffb5cfff,0xffdfe8f3}));
  }catch(Throwable ignored){}
  source.setChecked(prefs.getBoolean(id,false));parent.addView(source,row(0));
  source.setOnCheckedChangeListener((button,on)->prefs.edit().putBoolean(id,on).apply());
 }
 public void onCreate(Bundle state){
  super.onCreate(state);
  try{
   prefs=getSharedPreferences("ledger",0);
   getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
   scroll=new ScrollView(this);scroll.setBackgroundColor(PAPER);insets(scroll);
   root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
   root.setPadding(dp(18),dp(18),dp(18),dp(40));scroll.addView(root);hero();

   card(1,"绑定账本账号（可选）");Switch fallback=new Switch(this);
   label("绑定后发送设备码和交易摘要。服务器会保存账目，具备相应权限的运维人员可能查看。网页退出登录不会停止同步。",14,GRAY);
   label("打开网页版「我的 → 手机自动记账」，生成设备授权码或推送链接，再回到这里粘贴。",14,GRAY);
   Button bind=button("",true,null);
   Runnable update=()->bind.setText(prefs.contains("key")?"已绑定 · 更换或解绑":"粘贴授权码 / 推送链接");
   update.run();
   bind.setOnClickListener(v->{
    if(prefs.contains("key")){
     new AlertDialog.Builder(this).setTitle("已绑定账本").setMessage("可以停止同步，或直接替换为新的授权码。")
      .setNeutralButton("取消",null)
      .setNegativeButton("停止同步",(d,w)->{prefs.edit().remove("key").remove("httpTest").putString("status","已停止同步").apply();fallback.setChecked(false);update.run();refresh();})
      .setPositiveButton("更换新码",(d,w)->promptBind(update)).show();
     return;
    }
    promptBind(update);
   });

   fallback.setText("内测选项 · 允许明文备用通道");fallback.setChecked(prefs.getBoolean("httpTest",false));box.addView(fallback);
   label("默认关闭。开启后若 HTTPS 失败，授权码与交易摘要可能被他人截获。仅用于虚构数据测试。当前网页取码使用 HTTP，可能泄露授权码，请勿使用真实数据。",13,WARN);
   fallback.setOnCheckedChangeListener((b,on)->{if(!on){prefs.edit().remove("httpTest").apply();return;}
    new AlertDialog.Builder(this).setTitle("允许明文传输？").setMessage("仅限测试数据，真实账目请保持关闭。").setPositiveButton("仅供测试",(d,w)->prefs.edit().putBoolean("httpTest",true).apply()).setNegativeButton("取消",(d,w)->b.setChecked(false)).setOnCancelListener(d->b.setChecked(false)).show();});
   button("打开内测取码页（HTTP）",false,v->{
    try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(Listener.WEB_URL)));}
    catch(ActivityNotFoundException ex){message("请在浏览器打开 "+Listener.WEB_URL);}
   });

   card(2,"选择记账来源");
   for(int i=0;i<7;i++)addSwitch(box,i);
   moreBanksBox=new LinearLayout(this);moreBanksBox.setOrientation(LinearLayout.VERTICAL);moreBanksBox.setVisibility(View.GONE);
   for(int i=7;i<Rules.names.length;i++)addSwitch(moreBanksBox,i);
   box.addView(moreBanksBox);
   Button toggleMore=button("展开更多银行（"+(Rules.names.length-7)+" 家）",false,null);
   toggleMore.setOnClickListener(v->{
    moreOpen=!moreOpen;
    moreBanksBox.setVisibility(moreOpen?View.VISIBLE:View.GONE);
    toggleMore.setText(moreOpen?"收起更多银行":"展开更多银行（"+(Rules.names.length-7)+" 家）");
   });
   label("系统通知权限范围较广。助手先核对来源，再在本机检查所选应用的通知标题和内容。微信消息也可能出现在通知中。识别可能出错。",13,GRAY);

   card(3,"开启通知权限与保活");
   permission=label("",14,WARN);permission.setTypeface(null,1);
   permission.setPadding(dp(14),dp(11),dp(14),dp(11));
   label("无需提供支付密码或银行登录信息。可在系统设置撤销通知使用权。",14,GRAY);
   button("管理通知使用权",true,v->{
    try{startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));}
    catch(ActivityNotFoundException ex){message("请在系统设置中搜索「通知使用权」。");}
   });
   button("应用详情（受限设置 / 省电无限制）",false,v->{
    try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}
    catch(ActivityNotFoundException ex){message("请在系统设置 → 应用管理中找到「薪动账本」。");}
   });
   label("小米 / vivo / OPPO / 华为提示：若「通知使用权」置灰，先点「应用详情」右上角允许受限设置；并在电池设置中设为「无限制」+ 允许自启动。",13,GRAY);
   button("内置样例自检",false,v->{
    String[][] samples={
     {"0","微信支付","你已支付¥15.80元"},
     {"1","支付宝","你向便利蜂付款12.50元"},
     {"2","中国工商银行","尾号1234卡12月30日09:30支出28.00元，余额999.00元。"},
     {"5","中国建设银行","您尾号5678的储蓄卡消费支出人民币38.50元，活期余额12345.67元。"}
    };
    StringBuilder sb=new StringBuilder("仅验证本机识别与余额剥离，不入账：");
    for(String[] s:samples){
     Rules r=Rules.parse(Integer.parseInt(s[0]),s[1],s[2]);
     sb.append("\n\n").append(r==null?"未识别":r.summary);
    }
    message(sb.toString());
   });

   card(4,"最近识别与同步状态");
   label("本机保留最近 10 条摘要。清除仅影响本机，停止同步后可在网页撤销设备码。",13,GRAY);
   log=label("",14,GRAY);log.setBackground(bg(0xfff4f8fd,14));
   log.setPadding(dp(14),dp(14),dp(14),dp(14));log.setLineSpacing(dp(5),1);
   Button clear=button("清除本机记录",false,v->new AlertDialog.Builder(this).setMessage("清除本机最近 10 条摘要？云端账本不受影响。").setNegativeButton("取消",null).setPositiveButton("清除",(d,w)->{
    SharedPreferences.Editor e=prefs.edit();for(int i=0;i<10;i++)e.remove("row"+i);e.remove("event").remove("status").remove("last").apply();refresh();
   }).show());
   LinearLayout.LayoutParams clearParams=row(10);
   clearParams.width=-2;clearParams.gravity=Gravity.END;clear.setLayoutParams(clearParams);

   setContentView(scroll);
   if(Build.VERSION.SDK_INT>=35){
    scroll.post(()->{
     try{
      WindowInsetsController controller=getWindow().getInsetsController();
      int icons=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
      if(controller!=null)controller.setSystemBarsAppearance(icons,icons);
     }catch(Throwable ignored){}
    });
   }
  }catch(Throwable t){
   TextView fallback=new TextView(this);
   fallback.setPadding(40,80,40,40);fallback.setTextColor(0xff111111);fallback.setBackgroundColor(0xffffffff);
   fallback.setText("薪动账本启动遇到兼容异常，请截图反馈：\n"+t.getClass().getSimpleName()+": "+t.getMessage());
   setContentView(fallback);
  }
 }
 void promptBind(Runnable onDone){
  EditText field=new EditText(this);field.setTextColor(INK);field.setHintTextColor(GRAY);field.setTextSize(15);
  field.setBackground(bg(0xfff4f8fd,14));field.setPadding(dp(14),dp(14),dp(14),dp(14));
  field.setHighlightColor(0x301e5ce6);field.setInputType(129);field.setHint("粘贴 xd1_... 授权码或整条 HTTPS 链接");field.setSaveEnabled(false);
  FrameLayout fieldWrap=new FrameLayout(this);fieldWrap.setPadding(dp(20),dp(12),dp(20),0);
  fieldWrap.addView(field,-1,-2);
  new AlertDialog.Builder(this).setTitle("允许同步交易摘要？").setMessage("发送设备码、来源、收支类型及金额。有时还包括卡尾号、时间和支付渠道。不发送通知原文或备注。云端可读取账目，停止同步不会删除历史。").setView(fieldWrap).setNegativeButton("取消",null).setPositiveButton("同意并绑定",(d,w)->{
   String k=Rules.extractKey(field.getText().toString());
   if(k==null){message("未识别到有效授权码（应包含 xd1_ 开头的 64 位字符）");return;}
   prefs.edit().putString("key",k).putString("status","已绑定，等待首笔消费通知自动同步").apply();
   onDone.run();refresh();
  }).show();
 }
 void message(String s){new AlertDialog.Builder(this).setMessage(s).setPositiveButton("知道了",null).show();}
 boolean hasListenerAccess(ComponentName cn){
  try{
   NotificationManager nm=getSystemService(NotificationManager.class);
   if(nm!=null)return nm.isNotificationListenerAccessGranted(cn);
  }catch(Throwable ignored){}
  try{
   String flat=Settings.Secure.getString(getContentResolver(),"enabled_notification_listeners");
   return flat!=null&&(flat.contains(cn.flattenToString())||flat.contains(getPackageName()));
  }catch(Throwable ignored){}
  return false;
 }
 void statusChip(TextView chip,String name,String value){
  if(chip==null)return;
  android.content.res.Configuration config=getResources().getConfiguration();
  boolean compact=config.screenWidthDp < 90+280*config.fontScale;
  String caption=name+(compact?"\n":"：")+value;
  if(!caption.contentEquals(chip.getText()))chip.setText(caption);
 }
 void refresh(){
  if(permission==null||log==null||prefs==null)return;
  try{
   ComponentName cn=new ComponentName(this,Listener.class);
   boolean allowed=hasListenerAccess(cn);
   if(allowed&&!Listener.connected)try{android.service.notification.NotificationListenerService.requestRebind(cn);}catch(Throwable ignored){}
   boolean bgOk=false;
   try{
    PowerManager pm=getSystemService(PowerManager.class);
    bgOk=pm!=null&&pm.isIgnoringBatteryOptimizations(getPackageName());
   }catch(Throwable ignored){}
   boolean listening=allowed&&Listener.connected;
   statusChip(accountChip,"账号",prefs.contains("key")?"已绑定":"未绑定");
   statusChip(listenerChip,"监听",!allowed?"待授权":listening?"运行中":"重连中");
   statusChip(batteryChip,"保活",bgOk?"已放行":"建议开启");
   String summary=(!allowed?"通知权限：尚未开启":listening?"通知权限：已开启 · 监听中":"通知权限：已开启 · 重连中")
     +"\n后台保活："+(bgOk?"已放行":"未放行");
   if(!summary.contentEquals(permission.getText())){
    permission.setText(summary);permission.setTextColor(listening?SUCCESS:WARN);
    permission.setBackground(bg(listening?SUCCESS_BG:WARN_BG,14));
   }
   String s="最近通知 · "+prefs.getString("event","等待新通知")+"\n最近交易 · "+prefs.getString("status","尚无同步记录");
   for(int i=0;i<10;i++){String row=prefs.getString("row"+i,"");if(!row.isEmpty())s+="\n\n"+row;}
   if(!s.contentEquals(log.getText()))log.setText(s);
  }catch(Throwable ignored){}
 }
 final Runnable tick=new Runnable(){public void run(){refresh();if(permission!=null)permission.postDelayed(this,2000);}};
 protected void onResume(){super.onResume();if(permission!=null)tick.run();}
 protected void onPause(){if(permission!=null)permission.removeCallbacks(tick);super.onPause();}
}
