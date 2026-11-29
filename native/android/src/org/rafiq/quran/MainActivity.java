package org.rafiq.quran;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.util.*;
import org.json.JSONObject;

/** Local-content-only WebView shell. No remote HTML is ever loaded into the bridge origin. */
public final class MainActivity extends Activity {
 private static final String HOST="appassets.androidplatform.net", ORIGIN="https://"+HOST;
 private static final int PICK_FILE=10,SAVE_FILE=11,MIC=12;
 // 0.42: Android rebuilds the activity for changes it never lets an app declare (CONFIG_ASSETS_PATHS: a Play-services
 // update, new wallpaper colours). Seen on the CI emulator: the family was logged out and a running recording was lost.
 // Everything the page depends on therefore lives here, outside any one activity instance, and the WebView is re-parented.
 private static volatile MainActivity current;
 private static WebView web;
 private static ValueCallback<Uri[]> chooser;
 private static PermissionRequest micRequest;
 private static NativeAudioCapture nativeAudio;
 private static String nativeMicRequest;
 private static volatile boolean keepAwake=false;
 private static final int NATIVE_MIC=13;
 private static final int NOTIFY=14;
 private static volatile boolean foreground=false; private static volatile boolean printing=false;
 private static NativePackageExport packageExport;
 private static String pendingExportId;
 private static long legacyExportSequence=0;
 private static final Set<String> assetPaths=Collections.synchronizedSet(new HashSet<String>());
 private static MainActivity A(){return current;}

 @Override public void onCreate(Bundle saved){
  super.onCreate(saved);
  current=this;
  if(assetPaths.isEmpty())collectAssets("app");
  try{ReminderReceiver.applyAll(this);}catch(RuntimeException ignored){}
  if(packageExport==null)packageExport=new NativePackageExport(getCacheDir());
  if(nativeAudio==null)nativeAudio=new NativeAudioCapture(getCacheDir(),event->{MainActivity a=current;if(a!=null)a.runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.RQNativeAudioEvent&&window.RQNativeAudioEvent("+event.toString()+")",null);});});
  getWindow().setStatusBarColor(Color.rgb(24,75,65));
  getWindow().setNavigationBarColor(Color.rgb(24,75,65));
  FrameLayout root=new FrameLayout(this);
  // Android 15 draws edge to edge (targetSdk 35): the status-bar colour is ignored, so the inset area itself carries the app colour (0.41 review F10).
  root.setBackgroundColor(Color.rgb(24,75,65));
  root.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets;});
  // Only a debuggable (CI emulator) build exposes the WebView to DevTools; the signed release is never debuggable.
  if((getApplicationInfo().flags&android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0)WebView.setWebContentsDebuggingEnabled(true);
  final boolean reuse=web!=null;
  if(reuse){((android.content.MutableContextWrapper)web.getContext()).setBaseContext(this);if(web.getParent()!=null)((android.view.ViewGroup)web.getParent()).removeView(web);}
  else web=new WebView(new android.content.MutableContextWrapper(this));
  root.addView(web,new FrameLayout.LayoutParams(-1,-1));setContentView(root);
  if(keepAwake)getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  installClients();
  if(reuse)return;
  WebSettings settings=web.getSettings();
  settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
  settings.setAllowFileAccess(false);settings.setAllowContentAccess(true);
  settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setSupportMultipleWindows(false);
  settings.setMediaPlaybackRequiresUserGesture(false);
  web.addJavascriptInterface(new NativeBridge(),"RQNative");
  web.loadUrl(ORIGIN+"/index.html");
 }
 // The clients call back into an activity (permissions, pickers), so each new instance installs its own.
 private void installClients(){
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){if(view!=web)return true;try{((android.view.ViewGroup)view.getParent()).removeView(view);view.destroy();}catch(RuntimeException ignored){}web=null;Toast.makeText(MainActivity.this,"أُعيد فتح التطبيق بعد نفاد الذاكرة؛ المحفوظ باقٍ.",Toast.LENGTH_LONG).show();recreate();return true;}
   @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
    Uri u=req.getUrl();String path=u.getPath();
    if("https".equals(u.getScheme())&&HOST.equals(u.getHost()))return localResponse(path);
    /* build 30 (وضع المرافقة): the child's device reads today's passage from the family server; build 32: and sends its own recordings and reads their verdicts.
       These four functions only; the device code reaches nothing else on the server */
    if(!req.isForMainFrame()&&"https".equals(u.getScheme())&&u.getPort()==-1&&u.getHost()!=null&&u.getHost().matches("[a-z0-9-]{1,63}\\.supabase\\.co")&&path!=null&&path.matches("/rest/v1/rpc/(passage_for_device|recording_begin|recording_chunk|recording_verdicts|basair_state|basair_audio_get|basair_log_put)")&&u.getQuery()==null)return null;
    if(!req.isForMainFrame()&&"https".equals(u.getScheme())&&"cdn.mp3quran.net".equals(u.getHost())&&path!=null&&path.matches("/audio/abdulrahman-oosi/r1/[0-9]{3}\\.mp3"))return null;
    if(!req.isForMainFrame()&&"https".equals(u.getScheme())&&"everyayah.com".equals(u.getHost())&&path!=null&&path.matches("/data/(Husary_128kbps|Husary_64kbps|Husary_Muallim_128kbps|Ayman_Sowaid_64kbps)/[0-9]{6}\\.mp3"))return null;
    if(!req.isForMainFrame()&&"https".equals(u.getScheme())&&"huggingface.co".equals(u.getHost())&&path!=null&&path.matches("/datasets/zaibihassan/Quranic-Recitation-Data/resolve/2b942537e5781ab3319a53e2171a61958c9d640f/Ayman Suwaid \\(Muallim\\)/Full Surah/[0-9]{3}/[0-9]{3}\\.opus"))return null;
    if(!req.isForMainFrame()&&"https".equals(u.getScheme())&&"us.aws.cdn.hf.co".equals(u.getHost())&&path!=null&&path.matches("/xet-bridge-us/6a0a0ec3356755af663515e1/[a-f0-9]{64}"))return null;
    return errorResponse(403,"Blocked");
   }
   @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
    Uri u=req.getUrl();if(isLocal(u))return false;if(req.isForMainFrame())openExternal(u);return true;
   }
   @Override public void onReceivedSslError(WebView view,android.webkit.SslErrorHandler h,android.net.http.SslError e){h.cancel();}
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
    if(chooser!=null)chooser.onReceiveValue(null);chooser=callback;
    boolean audio=false;for(String t:params.getAcceptTypes())if(t!=null&&t.startsWith("audio/"))audio=true;
    Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT);pick.addCategory(Intent.CATEGORY_OPENABLE);pick.setType(audio?"audio/*":"*/*");pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
    try{startActivityForResult(pick,PICK_FILE);}catch(Exception e){chooser.onReceiveValue(null);chooser=null;message("تعذر فتح منتقي الملفات");}return true;
   }
   @Override public void onPermissionRequest(final PermissionRequest r){runOnUiThread(()->{
    if(!ORIGIN.equals(r.getOrigin().toString())&&! (ORIGIN+"/").equals(r.getOrigin().toString())){r.deny();return;}
    // Microphone for recordings, camera only for scanning a teacher's QR (review 0.37: the scan button could never work in the APK). Nothing else is ever granted.
    List<String> asked=new ArrayList<>(),need=new ArrayList<>();
    for(String res:r.getResources()){if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)){asked.add(res);if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)need.add(Manifest.permission.RECORD_AUDIO);}else if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)){asked.add(res);if(checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)need.add(Manifest.permission.CAMERA);}}
    if(asked.isEmpty()||asked.size()!=r.getResources().length){r.deny();return;}
    if(need.isEmpty())r.grant(asked.toArray(new String[0]));
    else {if(micRequest!=null)micRequest.deny();micRequest=r;requestPermissions(need.toArray(new String[0]),MIC);}
   });}
   @Override public void onPermissionRequestCanceled(PermissionRequest r){if(micRequest==r)micRequest=null;}
  });

 }
 private void collectAssets(String directory){try{String[] list=getAssets().list(directory);if(list==null)return;for(String name:list){String p=directory+"/"+name;String[] sub=getAssets().list(p);if(sub!=null&&sub.length>0)collectAssets(p);else assetPaths.add(p.substring(3));}}catch(IOException e){throw new IllegalStateException(e);}}
 private boolean isLocal(Uri u){return "https".equals(u.getScheme())&&HOST.equals(u.getHost())&&u.getPort()==-1;}
 private WebResourceResponse localResponse(String path){
  if(path==null||path.equals("/"))path="/index.html";
  if(!assetPaths.contains(path))return errorResponse(404,"Not found");
  String mime=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".json")||path.endsWith(".webmanifest")?"application/json":path.endsWith(".svg")?"image/svg+xml":path.endsWith(".ttf")?"font/ttf":path.endsWith(".txt")?"text/plain":"text/html";
  Map<String,String> headers=new HashMap<String,String>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
  headers.put("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://everyayah.com https://cdn.mp3quran.net https://huggingface.co https://us.aws.cdn.hf.co https://*.supabase.co; media-src 'self' data: blob: https://everyayah.com https://cdn.mp3quran.net; img-src 'self' data: blob:; font-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
  try{return new WebResourceResponse(mime,"UTF-8",200,"OK",headers,getAssets().open("app"+path));}catch(IOException e){return errorResponse(404,"Not found");}
 }
 private WebResourceResponse errorResponse(int code,String msg){return new WebResourceResponse("text/plain","UTF-8",code,msg,Collections.<String,String>emptyMap(),new ByteArrayInputStream(msg.getBytes()));}
 private void openExternal(Uri uri){if(!"https".equals(uri.getScheme()))return;String h=uri.getHost();if(!"tanzil.net".equals(h)&&!"everyayah.com".equals(h)&&!"www.mp3quran.net".equals(h)&&!"software.sil.org".equals(h))return;try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(Exception e){message("لا يوجد متصفح لفتح الرابط");}}
 private void message(final String text){runOnUiThread(()->Toast.makeText(this,text,Toast.LENGTH_LONG).show());}
 // System exceptions arrive in English (ENOSPC, provider errors); the family sees one Arabic sentence.
 static String arabicError(Exception e){String m=e.getMessage();if(m!=null&&m.matches(".*[\u0600-\u06FF].*"))return m;return "تعذر حفظ الملف على الهاتف؛ تحقق من المساحة المتاحة ثم أعد المحاولة.";}
 public static final class NativeBridge {
  // Owner decision (10 Nov 2026): the device that the account password opened once keeps the account key for the children (dist/device-core.js).
  // The page hands over the key already wrapped by its own non-extractable key; here it is wrapped again by a key of the system keystore, which
  // never leaves the device (hardware-backed where the device has it). A copy of the app's files alone cannot open the account. Text in, text out
  // (Base64 of iv || ciphertext); an empty string means «not possible», and the page then asks for the account password.
  private static final String DEVICE_ALIAS="rafiq-device-v1";
  private static javax.crypto.SecretKey deviceKey() throws Exception{
   java.security.KeyStore ks=java.security.KeyStore.getInstance("AndroidKeyStore");ks.load(null);
   java.security.Key k=ks.getKey(DEVICE_ALIAS,null);if(k instanceof javax.crypto.SecretKey)return (javax.crypto.SecretKey)k;
   javax.crypto.KeyGenerator g=javax.crypto.KeyGenerator.getInstance(android.security.keystore.KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
   g.init(new android.security.keystore.KeyGenParameterSpec.Builder(DEVICE_ALIAS,android.security.keystore.KeyProperties.PURPOSE_ENCRYPT|android.security.keystore.KeyProperties.PURPOSE_DECRYPT)
    .setBlockModes(android.security.keystore.KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(android.security.keystore.KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
   return g.generateKey();}
  @JavascriptInterface public String deviceWrap(String text){
   try{if(text==null||text.isEmpty()||text.length()>4096)return "";
    javax.crypto.Cipher c=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");c.init(javax.crypto.Cipher.ENCRYPT_MODE,deviceKey());
    byte[] iv=c.getIV(),ct=c.doFinal(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)),out=new byte[1+iv.length+ct.length];
    out[0]=(byte)iv.length;System.arraycopy(iv,0,out,1,iv.length);System.arraycopy(ct,0,out,1+iv.length,ct.length);
    return Base64.encodeToString(out,Base64.NO_WRAP);
   }catch(Exception e){return "";}}
  @JavascriptInterface public String deviceUnwrap(String text){
   try{if(text==null||text.isEmpty()||text.length()>8192)return "";
    byte[] in=Base64.decode(text,Base64.NO_WRAP);int n=in[0];if(n<12||n>16||in.length<1+n+16)return "";
    javax.crypto.Cipher c=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");c.init(javax.crypto.Cipher.DECRYPT_MODE,deviceKey(),new javax.crypto.spec.GCMParameterSpec(128,in,1,n));
    return new String(c.doFinal(in,1+n,in.length-1-n),java.nio.charset.StandardCharsets.UTF_8);
   }catch(Exception e){return "";}}
  // Build 28 (owner, 19 Nov 2026): the child's instructions are spoken by the device's Arabic voice when no one at home has recorded them. Static,
  // like the rest of the bridge: one engine for the process, created on the UI thread at first use. 0 starting, 1 Arabic ready, 2 no Arabic voice.
  private static android.speech.tts.TextToSpeech tts;private static volatile int ttsState=0;
  private static void ttsStart(){if(tts!=null||A()==null)return;tts=new android.speech.tts.TextToSpeech(A().getApplicationContext(),status->{
   if(status!=android.speech.tts.TextToSpeech.SUCCESS){ttsState=2;return;}
   int r=tts.setLanguage(new Locale("ar"));ttsState=(r==android.speech.tts.TextToSpeech.LANG_MISSING_DATA||r==android.speech.tts.TextToSpeech.LANG_NOT_SUPPORTED)?2:1;if(ttsState==1)tts.setSpeechRate(0.85f);});}
  @JavascriptInterface public int speechVersion(){return 1;}
  @JavascriptInterface public int speechState(){if(tts==null&&A()!=null)A().runOnUiThread(NativeBridge::ttsStart);return ttsState;}
  @JavascriptInterface public void speak(final String text){if(text==null||text.isEmpty()||text.length()>400)return;if(A()!=null)A().runOnUiThread(()->{ttsStart();if(ttsState==1)tts.speak(text,android.speech.tts.TextToSpeech.QUEUE_FLUSH,null,"rq");});}
  @JavascriptInterface public void stopSpeaking(){if(A()!=null)A().runOnUiThread(()->{if(tts!=null)tts.stop();});}
  @JavascriptInterface public int audioCaptureVersion(){return 1;}
  @JavascriptInterface public void startAudioCapture(final String id){
   if(id==null||!id.matches("mic_[0-9]+_[0-9]+"))return;
   A().runOnUiThread(()->{
    if(!foreground){nativeAudio.error(id,"NotAllowedError","افتح التطبيق في الواجهة ثم أعد التسجيل.");return;}
    if(nativeMicRequest!=null){nativeAudio.error(id,"InvalidStateError","يوجد طلب ميكروفون بانتظار الإذن.");return;}
    if(A().checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)nativeAudio.start(id);
    else {nativeMicRequest=id;A().requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},NATIVE_MIC);}
   });
  }
  @JavascriptInterface public void stopAudioCapture(final String id){if(id!=null&&id.matches("mic_[0-9]+_[0-9]+"))A().runOnUiThread(()->nativeAudio.stop(id,true));}
  @JavascriptInterface public void cancelAudioCapture(final String id){if(id!=null&&id.matches("mic_[0-9]+_[0-9]+"))A().runOnUiThread(()->{if(id.equals(nativeMicRequest))nativeMicRequest=null;nativeAudio.stop(id,false);});}
  @JavascriptInterface public void openMicrophoneSettings(){A().runOnUiThread(()->{try{A().startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+A().getPackageName())));}catch(Exception e){A().message("افتح إعدادات التطبيق ثم الأذونات ثم الميكروفون.");}});}
  @JavascriptInterface public void cancelMicrophoneRequest(){A().runOnUiThread(()->{if(micRequest!=null){micRequest.deny();micRequest=null;}});}

  @JavascriptInterface public int packageExportVersion(){return 3;}/* 3: streamed .rqbackup (size 0 at begin) */
  @JavascriptInterface public long lastBackupSaved(){return A().getSharedPreferences("rafiq-export-status",MODE_PRIVATE).getLong("last-backup-saved",0);}
  @JavascriptInterface public String beginPackageExport(String id,String name,long bytes){try{if(!foreground)throw new IOException("افتح التطبيق قبل تجهيز الملف.");packageExport.begin(id,name,bytes);return A().exportReply(id,true,0,"");}catch(Exception e){return A().exportReply(id,false,0,arabicError(e));}}
  @JavascriptInterface public String appendPackageChunk(String id,int index,String base64,String sha256){try{return A().exportReply(id,true,packageExport.append(id,index,base64,sha256),"");}catch(Exception e){return A().exportReply(id,false,0,arabicError(e));}}
  @JavascriptInterface public String finishPackageExport(String id){try{packageExport.finish(id);long bytes=packageExport.size(id);/* 1.0: after finish, so a streamed backup reports its final size (it was 0 before, and the page refused the reply) */A().requestExportSave(id);return A().exportReply(id,true,bytes,"");}catch(Exception e){return A().exportReply(id,false,0,arabicError(e));}}
  @JavascriptInterface public void cancelPackageExport(String id){if(packageExport.cancel(id))A().exportEvent(id,"canceled",0,"أُلغي تجهيز الملف؛ بيانات التطبيق باقية.");}
  @JavascriptInterface public void savePackage(final String name,final String base64){
   if(!NativePackageExport.validName(name)||base64==null||base64.length()>33554432){A().message("الحزمة غير صالحة أو تتجاوز حد الحفظ القديم؛ حدّث التطبيق.");return;}
   final String id="export_"+System.currentTimeMillis()+"_"+(++legacyExportSequence);
   new Thread(()->{try{if(!foreground)throw new IOException("افتح التطبيق قبل الحفظ.");byte[] bytes=Base64.decode(base64,Base64.NO_WRAP);if(bytes.length>24*1024*1024)throw new IOException("حد الحفظ القديم ٢٤ ميغابايت.");packageExport.begin(id,name,bytes.length);int index=0;for(int at=0;at<bytes.length;at+=NativePackageExport.CHUNK_BYTES){byte[] part=Arrays.copyOfRange(bytes,at,Math.min(bytes.length,at+NativePackageExport.CHUNK_BYTES));packageExport.append(id,index++,Base64.encodeToString(part,Base64.NO_WRAP),NativePackageExport.digest(part));}packageExport.finish(id);A().requestExportSave(id);}catch(Exception e){packageExport.cancel(id);A().message("تعذر تجهيز الملف؛ تحقق من المساحة وأعد المحاولة.");}}).start();
  }
  // Daily rhythm reminders: JSON {child:"name", slots:{morning:{on:true,hour:7,minute:0},...}}. Stored in app prefs only.
  @JavascriptInterface public int reminderVersion(){return 1;}
  @JavascriptInterface public boolean reminderPermission(){android.app.NotificationManager nm=(android.app.NotificationManager)A().getSystemService(NOTIFICATION_SERVICE);if(nm!=null&&!nm.areNotificationsEnabled())return false;if(android.os.Build.VERSION.SDK_INT<33)return true;return A().checkSelfPermission("android.permission.POST_NOTIFICATIONS")==PackageManager.PERMISSION_GRANTED;}
  @JavascriptInterface public void notifyWaiting(final String text){if(text!=null&&text.length()<=200)A().runOnUiThread(()->ReminderReceiver.waiting(A(),text));}
  @JavascriptInterface public void requestReminderPermission(){if(android.os.Build.VERSION.SDK_INT>=33)A().runOnUiThread(()->A().requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},NOTIFY));}
  @JavascriptInterface public String setReminders(String json){
   try{JSONObject o=new JSONObject(json);android.content.SharedPreferences.Editor e=A().getSharedPreferences(ReminderReceiver.PREFS,MODE_PRIVATE).edit();
    String child=o.optString("child","");if(child.length()>40)child=child.substring(0,40);e.putString("child",child);
    JSONObject slots=o.optJSONObject("slots");
    for(int i=0;i<ReminderReceiver.SLOTS.length;i++){JSONObject s=slots==null?null:slots.optJSONObject(ReminderReceiver.SLOTS[i]);boolean on=s!=null&&s.optBoolean("on",false);int hour=s==null?ReminderReceiver.DEFAULT_HOUR[i]:s.optInt("hour",ReminderReceiver.DEFAULT_HOUR[i]),minute=s==null?0:s.optInt("minute",0);if(hour<0||hour>23||minute<0||minute>59)throw new IllegalArgumentException("وقت غير صالح");e.putBoolean("on-"+ReminderReceiver.SLOTS[i],on);e.putInt("hour-"+ReminderReceiver.SLOTS[i],hour);e.putInt("minute-"+ReminderReceiver.SLOTS[i],minute);}
    e.apply();ReminderReceiver.applyAll(A());return "{\"ok\":true}";
   }catch(Exception ex){return "{\"ok\":false}";}
  }
  @JavascriptInterface public String getReminders(){
   try{android.content.SharedPreferences p=A().getSharedPreferences(ReminderReceiver.PREFS,MODE_PRIVATE);JSONObject slots=new JSONObject();for(int i=0;i<ReminderReceiver.SLOTS.length;i++)slots.put(ReminderReceiver.SLOTS[i],new JSONObject().put("on",p.getBoolean("on-"+ReminderReceiver.SLOTS[i],false)).put("hour",p.getInt("hour-"+ReminderReceiver.SLOTS[i],ReminderReceiver.DEFAULT_HOUR[i])).put("minute",p.getInt("minute-"+ReminderReceiver.SLOTS[i],0)));return new JSONObject().put("child",p.getString("child","")).put("slots",slots).put("permission",reminderPermission()).toString();}catch(Exception ex){return "{}";}
  }
  // F1 (0.41 review): a child reciting does not touch the screen; the page keeps it on while recording or during talqin.
  @JavascriptInterface public void setKeepAwake(final boolean on){A().runOnUiThread(()->{keepAwake=on;if(on)A().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else A().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);});}
  @JavascriptInterface public void printPage(){printing=true;A().runOnUiThread(()->{PrintManager pm=(PrintManager)A().getSystemService(PRINT_SERVICE);if(pm!=null)pm.print("Rafiq-Quran",web.createPrintDocumentAdapter("Rafiq-Quran"),null);});}
  @JavascriptInterface public void openLink(final String url){A().runOnUiThread(()->{Uri u=Uri.parse(url);if(A().isLocal(u)){if(assetPaths.contains(u.getPath()))web.loadUrl(url);}else A().openExternal(u);});}
 }
 private String exportReply(String id,boolean ok,long bytes,String message){try{return new JSONObject().put("id",id).put("ok",ok).put("bytes",bytes).put("message",message==null?"تعذر تجهيز الملف؛ تحقق من مساحة الهاتف.":message).toString();}catch(Exception e){return "{\"ok\":false}";}}
 private void exportEvent(String id,String type,long bytes,String message){try{final String event=new JSONObject().put("id",id).put("type",type).put("bytes",bytes).put("message",message).toString();runOnUiThread(()->{if(web!=null&&!isDestroyed())web.evaluateJavascript("window.RQNativeExportEvent&&window.RQNativeExportEvent("+event+")",null);});}catch(Exception ignored){}}
 private void requestExportSave(final String id){runOnUiThread(()->{try{if(!foreground||isDestroyed())throw new IOException("عاد التطبيق إلى الخلفية؛ أعد تجهيز الملف.");String name=packageExport.name(id);pendingExportId=id;Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT);save.addCategory(Intent.CATEGORY_OPENABLE);save.setType("application/octet-stream");save.putExtra(Intent.EXTRA_TITLE,name);startActivityForResult(save,SAVE_FILE);}catch(Exception e){packageExport.complete(id);pendingExportId=null;exportEvent(id,"error",0,"تعذر فتح نافذة الحفظ؛ أعد المحاولة.");message("تعذر فتح نافذة الحفظ.");}});}
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);
  if(request==PICK_FILE){if(chooser!=null){Uri[] selected=null;if(result==RESULT_OK&&data!=null){ClipData clips=data.getClipData();if(clips!=null){LinkedHashSet<Uri> uris=new LinkedHashSet<>();for(int i=0;i<clips.getItemCount();i++){Uri uri=clips.getItemAt(i).getUri();if(uri!=null)uris.add(uri);}if(!uris.isEmpty())selected=uris.toArray(new Uri[0]);}else if(data.getData()!=null)selected=new Uri[]{data.getData()};}chooser.onReceiveValue(selected);chooser=null;}}
  if(request==SAVE_FILE){final String id=pendingExportId;pendingExportId=null;if(id==null)return;if(result!=RESULT_OK||data==null||data.getData()==null){packageExport.complete(id);exportEvent(id,"canceled",0,"أُلغي اختيار مكان الحفظ؛ بيانات التطبيق باقية.");return;}
   final Uri uri=data.getData();final File tmp;final long expected;final String filename;try{filename=packageExport.name(id);expected=packageExport.size(id);tmp=packageExport.startCopy(id);}catch(Exception e){packageExport.complete(id);exportEvent(id,"error",0,"لم يعد الملف المؤقت متاحًا؛ أعد تجهيز النسخة.");return;}
   new Thread(()->{boolean success=false;try{java.io.OutputStream out;try{out=getContentResolver().openOutputStream(uri,"wt");}catch(Exception wt){out=getContentResolver().openOutputStream(uri,"w");}NativePackageExport.copyTo(tmp,out,expected);success=true;}catch(Exception ignored){}packageExport.complete(id);if(success){try{if(filename.startsWith("rafiq-backup-"))getSharedPreferences("rafiq-export-status",MODE_PRIVATE).edit().putLong("last-backup-saved",System.currentTimeMillis()).apply();}catch(Exception ignored){}exportEvent(id,"saved",expected,"حُفظ الملف في المكان الذي اخترته.");message(filename.endsWith(".rqrecovery")?"حُفظ ملف الاستعادة. احتفظ به بأمان خارج الهاتف ولا ترسله مع ملفات التعلم.":"حُفظ الملف. يمكنك إرفاقه في واتساب أو البريد.");}else{exportEvent(id,"error",0,"تعذر حفظ الملف؛ قد يوجد ملف ناقص في المكان المختار. أعد الحفظ وتحقق من المساحة.");message("تعذر حفظ الملف؛ أعد المحاولة وتحقق من المساحة.");}}).start();
  }
 }
 @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){super.onRequestPermissionsResult(request,permissions,results);if(request==NOTIFY){final boolean ok=results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED;runOnUiThread(()->{if(web!=null&&!isDestroyed())web.evaluateJavascript("window.RQNativeReminderPermission&&window.RQNativeReminderPermission("+ok+")",null);});return;}if(request==NATIVE_MIC){String id=nativeMicRequest;nativeMicRequest=null;if(id!=null){if(foreground&&results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)nativeAudio.start(id);else nativeAudio.error(id,"NotAllowedError","لم يسمح الهاتف بالوصول إلى الميكروفون.");}return;}if(request==MIC&&micRequest!=null){boolean all=results.length>0;for(int g:results)if(g!=PackageManager.PERMISSION_GRANTED)all=false;if(all)micRequest.grant(micRequest.getResources());else micRequest.deny();micRequest=null;}}
 @Override protected void onStart(){super.onStart();foreground=true;}
 @Override protected void onResume(){super.onResume();printing=false;if(web!=null)web.evaluateJavascript("window.RQRebuilding&&setTimeout(()=>{window.RQRebuilding=0},2000)",null);}
 // A system rebuild (isChangingConfigurations) keeps the same page; it is told so before its WebView is detached, so it does not lock or stop recording.
 @Override protected void onPause(){if(isChangingConfigurations()&&web!=null)web.evaluateJavascript("window.RQRebuilding=Date.now()+15000",null);super.onPause();}
 // While the system print dialog covers the app, the page must stay as it is: the print adapter writes the live document (0.41 review F5).
 @Override protected void onStop(){if(isChangingConfigurations()){super.onStop();return;}if(printing){foreground=false;super.onStop();return;}getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);keepAwake=false;foreground=false;if(packageExport!=null){String canceled=packageExport.cancelReceiving();if(canceled!=null)exportEvent(canceled,"canceled",0,"توقف تجهيز الملف عند مغادرة التطبيق؛ أعد التجهيز.");}if(nativeMicRequest!=null){nativeAudio.error(nativeMicRequest,"AbortError","أُلغي طلب التسجيل عند مغادرة التطبيق.");nativeMicRequest=null;}if(nativeAudio!=null)nativeAudio.stopActive(true);super.onStop();if(web!=null)web.evaluateJavascript("window.RQApp&&window.RQApp.onBackground()",null);}
 @Override public void onBackPressed(){if(web==null){super.onBackPressed();return;}web.evaluateJavascript("(window.RQApp&&window.RQApp.onBack&&window.RQApp.onBack())===true",v->{if("true".equals(v))return;if(web.canGoBack())web.goBack();else moveTaskToBack(true);});}
 @Override protected void onDestroy(){if(isChangingConfigurations()&&web!=null){if(web.getParent()!=null)((android.view.ViewGroup)web.getParent()).removeView(web);((android.content.MutableContextWrapper)web.getContext()).setBaseContext(getApplicationContext());super.onDestroy();return;}if(current==this)current=null;if(packageExport!=null)packageExport.destroy();if(nativeAudio!=null)nativeAudio.destroy();nativeMicRequest=null;if(micRequest!=null)micRequest.deny();if(chooser!=null)chooser.onReceiveValue(null);if(web!=null){web.removeJavascriptInterface("RQNative");web.destroy();}web=null;nativeAudio=null;packageExport=null;micRequest=null;chooser=null;pendingExportId=null;keepAwake=false;super.onDestroy();}
}
