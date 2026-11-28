package org.rafiq.quran;
import java.io.*;import java.util.*;
// Demonstration: what a family sees when a streamed .rqbackup passes the bridge's 2 GiB ceiling (NativePackageExport.MAX_STREAM).
public final class StreamCeilingDemo {
 public static void main(String[] a) throws Exception {
  File dir=new File(a[0]);NativePackageExport x=new NativePackageExport(dir);
  byte[] chunk=new byte[NativePackageExport.CHUNK_BYTES];new Random(1).nextBytes(chunk);
  String b64=Base64.getEncoder().encodeToString(chunk),sha=NativePackageExport.digest(chunk);
  String id="export_1_1";x.begin(id,"rafiq-backup-demo.rqbackup",0);long got=0;int i=0;
  try{while(true){got=x.append(id,i++,b64,sha);}}
  catch(IOException e){System.out.println("refused after "+got+" bytes ("+(got/1048576)+" MiB), chunk "+i+": «"+e.getMessage()+"»");}
  File[] left=dir.listFiles();System.out.println("temp files left: "+(left==null?0:left.length)+"; still busy: "+x.busy());
 }
}
