package org.rafiq.quran;

import android.media.MediaRecorder;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Base64;
import org.json.JSONObject;
import java.io.*;

/** Single-threaded native microphone ownership; only completed audio reaches the WebView. */
final class NativeAudioCapture {
 interface Sink { void send(JSONObject event); }
 private static final int LIMIT=12*1024*1024, CHUNK=65536;
 private final File directory;
 private final Sink sink;
 private final HandlerThread thread=new HandlerThread("rafiq-audio");
 private final Handler worker;
 private volatile boolean closed=false;
 private MediaRecorder recorder;
 private File file;
 private String activeId;
 private boolean started=false;
 NativeAudioCapture(File cache,Sink sink){
  this.sink=sink;directory=new File(cache,"rafiq-recordings");directory.mkdirs();
  File[] old=directory.listFiles();if(old!=null)for(File f:old)if(f.getName().startsWith("attempt-")&&f.getName().endsWith(".m4a"))f.delete();
  thread.start();worker=new Handler(thread.getLooper());
 }
 private JSONObject event(String id,String type){JSONObject e=new JSONObject();try{e.put("id",id);e.put("type",type);}catch(Exception ignored){}return e;}
 private void emit(JSONObject e){if(!closed)sink.send(e);}
 void error(String id,String name,String message){JSONObject e=event(id,"error");try{e.put("name",name);e.put("message",message);}catch(Exception ignored){}emit(e);}
 void start(final String id){worker.post(()->{
  if(closed)return;
  if(activeId!=null){error(id,"InvalidStateError","يوجد تسجيل جارٍ؛ أوقفه أولًا.");return;}
  activeId=id;
  try{
   file=File.createTempFile("attempt-",".m4a",directory);
   recorder=new MediaRecorder();
   recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
   recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
   recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
   // AAC at 44.1 kHz: the AOSP default sampling rate is 8 kHz, too narrow to hear س/ص/ث/ش/ف apart (0.41 review F4).
   recorder.setAudioSamplingRate(44100);recorder.setAudioChannels(1);
   recorder.setAudioEncodingBitRate(64000); // review 1.0 (10 Nov 2026): 64 kbps mono AAC keeps the consonants clear and takes a third less room than 96
   recorder.setAudioChannels(1);
   recorder.setOutputFile(file.getAbsolutePath());
   recorder.setMaxFileSize(LIMIT);
   recorder.setOnErrorListener((r,what,extra)->finish(id,false,"NotReadableError","توقف مسجل الهاتف. أغلق التطبيقات التي تستخدم الميكروفون ثم أعد المحاولة."));
   recorder.setOnInfoListener((r,what,extra)->{if(what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED)finish(id,false,"QuotaExceededError","بلغ التسجيل الحد المسموح؛ المحاولة السابقة محفوظة.");});
   recorder.prepare();recorder.start();started=true;emit(event(id,"started"));
  }catch(SecurityException e){finish(id,false,"NotAllowedError","لم يسمح الهاتف بالوصول إلى الميكروفون.");}
  catch(Exception e){finish(id,false,"NotReadableError","تعذر بدء مسجل الهاتف. تحقق من إتاحة الميكروفون وأغلق أي مكالمة أو تسجيل آخر.");}
 });}
 void stop(final String id,final boolean keep){worker.post(()->finish(id,keep,null,null));}
 void stopActive(final boolean keep){worker.post(()->{if(activeId!=null)finish(activeId,keep,null,null);});}
 private void finish(String id,boolean keep,String name,String message){
  if(activeId==null||!activeId.equals(id))return;
  final File completed=file;
  try{if(recorder!=null&&started)recorder.stop();}
  catch(Exception e){if(name==null){name="DataError";message="لم يكتمل التسجيل. سجّل لبضع ثوانٍ ثم أوقفه؛ المحاولة السابقة محفوظة.";}}
  finally{if(recorder!=null){try{recorder.release();}catch(Exception ignored){}}recorder=null;file=null;activeId=null;started=false;}
  try{
   if(name!=null){error(id,name,message);return;}
   if(!keep)return;
   if(completed==null||completed.length()<1||completed.length()>LIMIT){error(id,"DataError","حجم التسجيل غير صالح؛ المحاولة السابقة محفوظة.");return;}
   byte[] bytes;
   try(InputStream in=new FileInputStream(completed);ByteArrayOutputStream out=new ByteArrayOutputStream()){
    byte[] buffer=new byte[8192];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>LIMIT)throw new IOException("too large");out.write(buffer,0,n);}bytes=out.toByteArray();
   }
   String encoded=Base64.encodeToString(bytes,Base64.NO_WRAP);int count=0;
   for(int offset=0;offset<encoded.length();offset+=CHUNK){JSONObject chunk=event(id,"chunk");chunk.put("index",count++);chunk.put("data",encoded.substring(offset,Math.min(encoded.length(),offset+CHUNK)));emit(chunk);}
   JSONObject end=event(id,"finished");end.put("mime","audio/mp4");end.put("bytes",bytes.length);end.put("chunks",count);emit(end);
  }catch(Exception e){error(id,"DataError","تعذر نقل التسجيل إلى المسودة؛ المحاولة السابقة محفوظة.");}
  finally{if(completed!=null)completed.delete();}
 }
 void destroy(){closed=true;worker.post(()->{if(activeId!=null)finish(activeId,false,null,null);thread.quitSafely();});}
}
