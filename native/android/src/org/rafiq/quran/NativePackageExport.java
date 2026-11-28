package org.rafiq.quran;

import java.io.*;
import java.security.MessageDigest;
import java.util.*;

/** Bounded, sequential, checksummed package spool. No Android or UI dependencies. */
public final class NativePackageExport {
 public static final long MAX_BYTES=96L*1024*1024;
 // 1.0 (A13): a full learning backup is written while it is produced, so its size is not known in advance. A stream may grow to MAX_STREAM;
 // free space is checked at the start and every few megabytes, so a full phone fails early with a clear message, never half way silently.
 public static final long MAX_STREAM=2048L*1024*1024,STREAM_RESERVE=32L*1024*1024;
 public static final int CHUNK_BYTES=128*1024;
 private static final Set<File> LIVE=Collections.synchronizedSet(new HashSet<File>());
 private final File directory;
 private String id,name;
 private File file;
 private OutputStream output;
 private long expected,received;
 private int index;
 private boolean sealed,copying,streaming;
 public NativePackageExport(File directory){this.directory=directory;File[] old=directory.listFiles();if(old!=null)for(File f:old)if(f.isFile()&&f.getName().startsWith("rafiq-export-")&&f.getName().endsWith(".tmp")&&!LIVE.contains(f))f.delete();}
 public static boolean validId(String id){return id!=null&&id.matches("export_[0-9]+_[0-9]+");}
 public static boolean validName(String name){return name!=null&&name.length()<=180&&name.matches("rafiq-[A-Za-z0-9-]+\\.(rqpack|rqaudio|rqteacher|rqidentity|rqtiming|rqrecitertiming|rqrecovery|rqbackup|m4a|webm|ogg|wav|mp3)");}
 public synchronized void begin(String request,String filename,long bytes)throws IOException{
  if(id!=null)throw new IOException("يوجد حفظ جارٍ؛ أكمله أو ألغِه أولًا.");
  boolean stream=bytes==0&&filename!=null&&filename.endsWith(".rqbackup");
  if(!validId(request)||!validName(filename)||!stream&&(bytes<1||bytes>MAX_BYTES))throw new IOException("اسم الملف أو حجمه غير صالح؛ الحد ٩٦ ميغابايت.");
  // 0.41 review F9: refuse early when the phone is nearly full instead of failing half way with a raw system message.
  if(directory.getUsableSpace()<(stream?STREAM_RESERVE:bytes)+16L*1024*1024)throw new IOException("لا توجد مساحة كافية في الهاتف لتجهيز الملف؛ احذف بعض الملفات ثم أعد المحاولة.");
  File tmp=File.createTempFile("rafiq-export-",".tmp",directory);
  try{output=new BufferedOutputStream(new FileOutputStream(tmp),CHUNK_BYTES);}catch(IOException e){tmp.delete();throw e;}
  file=tmp;LIVE.add(tmp);id=request;name=filename;expected=bytes;received=0;index=0;sealed=false;copying=false;streaming=stream;
 }
 private void require(String request)throws IOException{if(id==null||!id.equals(request))throw new IOException("طلب حفظ قديم أو غير معروف.");}
 public synchronized long append(String request,int sequence,String base64,String sha256)throws IOException{
  require(request);
  try{
   if(sealed||sequence!=index||base64==null||base64.length()>((CHUNK_BYTES+2)/3)*4||sha256==null||!sha256.matches("[a-f0-9]{64}"))throw new IOException("ترتيب أجزاء الملف أو بصمتها غير صالح.");
   byte[] bytes;try{bytes=java.util.Base64.getDecoder().decode(base64);}catch(IllegalArgumentException e){throw new IOException("جزء ملف غير صالح.");}
   if(streaming){if(received+bytes.length>MAX_STREAM)throw new IOException("النسخة أكبر من ٢ غيغابايت، وهو حد الملف الواحد على هذا الجهاز. احذف صوت التسجيلات القديمة من «الإعدادات» ثم أعد المحاولة.");if(bytes.length<1||bytes.length>CHUNK_BYTES)throw new IOException("حجم جزء الملف غير مطابق.");if(index%64==0&&directory.getUsableSpace()<STREAM_RESERVE)throw new IOException("امتلأت مساحة الهاتف أثناء تجهيز النسخة؛ لم يُحفظ شيء. احذف بعض الملفات ثم أعد المحاولة.");}
   else{long remaining=expected-received;
   if(bytes.length!=Math.min((long)CHUNK_BYTES,remaining)||remaining<=0)throw new IOException("حجم جزء الملف غير مطابق.");}
   if(!sha256.equals(digest(bytes)))throw new IOException("فشل التحقق من سلامة جزء الملف؛ أعد التجهيز.");
   output.write(bytes);received+=bytes.length;index++;return received;
  }catch(IOException e){clear();throw e;}
 }
 public static String digest(byte[] bytes)throws IOException{try{byte[] hash=MessageDigest.getInstance("SHA-256").digest(bytes);StringBuilder s=new StringBuilder();for(byte b:hash)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}catch(Exception e){throw new IOException("تعذر التحقق من سلامة الملف.",e);}}
 public synchronized File finish(String request)throws IOException{
  require(request);
  try{if(streaming&&!sealed){if(received<1)throw new IOException("الملف غير مكتمل؛ لم تُفتح نافذة الحفظ.");expected=received;}if(sealed||received!=expected)throw new IOException("الملف غير مكتمل؛ لم تُفتح نافذة الحفظ.");output.close();output=null;if(file.length()!=expected)throw new IOException("حجم الملف المؤقت غير مطابق.");sealed=true;return file;}catch(IOException e){clear();throw e;}
 }
 public synchronized File startCopy(String request)throws IOException{require(request);if(!sealed||copying)throw new IOException("الملف غير جاهز للحفظ.");copying=true;return file;}
 public static void copyTo(File source,OutputStream target,long expected)throws IOException{
  try(OutputStream out=target;InputStream in=new FileInputStream(source)){
   if(out==null)throw new IOException("No output");long copied=0;byte[] buffer=new byte[65536];int n;
   while((n=in.read(buffer))!=-1){out.write(buffer,0,n);copied+=n;}
   if(copied!=expected)throw new IOException("Incomplete copy");out.flush();
  }
 }
 public synchronized boolean complete(String request){if(id==null||!id.equals(request))return false;clear();return true;}
 public synchronized boolean cancel(String request){if(id==null||!id.equals(request)||copying)return false;clear();return true;}
 public synchronized String cancelReceiving(){if(id==null||sealed)return null;String request=id;clear();return request;}
 public synchronized boolean busy(){return id!=null;}
 public synchronized long size(String request)throws IOException{require(request);return expected;}
 public synchronized String name(String request)throws IOException{require(request);return name;}
 public synchronized void destroy(){if(!copying)clear();}
 private void clear(){try{if(output!=null)output.close();}catch(IOException ignored){}output=null;if(file!=null){file.delete();LIVE.remove(file);}file=null;id=null;name=null;expected=received=0;index=0;sealed=copying=streaming=false;}
}
