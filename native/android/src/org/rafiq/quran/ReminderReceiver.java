package org.rafiq.quran;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.util.Calendar;

/** Daily local reminders for the child's rhythm (talqin / second repeat / recitation). Text only, no network, no data leaves the phone. */
public final class ReminderReceiver extends BroadcastReceiver {
 static final String CHANNEL="rafiq-rhythm", PREFS="rafiq-reminders", ACTION="org.rafiq.quran.REMINDER";
 static final String[] SLOTS={"morning","afternoon","evening"};
 static final int[] DEFAULT_HOUR={7,16,20};
 static final String[] TITLE={"وقت التلقين","وقت الترديد","وقت التسميع"};
 static final String[] BODY={"خمس دقائق مع الشيخ: اسمع وردّد.","ثلاث دقائق: ردّد آيات اليوم مرة أخرى.","سمّع درس اليوم مرة ثانية من حفظك قبل النوم."};

 @Override public void onReceive(Context context,Intent intent){
  if(intent==null)return;
  if(Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())){applyAll(context);return;}
  if(!ACTION.equals(intent.getAction()))return;
  int slot=intent.getIntExtra("slot",-1);if(slot<0||slot>=SLOTS.length)return;
  SharedPreferences p=context.getSharedPreferences(PREFS,Context.MODE_PRIVATE);
  if(!p.getBoolean("on-"+SLOTS[slot],false))return;
  String name=p.getString("child","");
  NotificationManager nm=(NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);if(nm==null)return;
  nm.createNotificationChannel(new NotificationChannel(CHANNEL,"إيقاع اليوم",NotificationManager.IMPORTANCE_DEFAULT));
  Intent open=new Intent(context,MainActivity.class);// SINGLE_TOP keeps a running session (an open restore, a form, encryption setup) instead of recreating the activity (review 0.37).
  open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent tap=PendingIntent.getActivity(context,slot,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  Notification n=new Notification.Builder(context,CHANNEL).setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle(TITLE[slot]+(name.isEmpty()?"":" · "+name)).setContentText(BODY[slot]).setContentIntent(tap).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(new Notification.Builder(context,CHANNEL).setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("رفيق القرآن").setContentText("تذكير بإيقاع اليوم").build()).build();
  nm.notify(100+slot,n);
  schedule(context,slot,p.getInt("hour-"+SLOTS[slot],DEFAULT_HOUR[slot]),p.getInt("minute-"+SLOTS[slot],0));
 }

 /** (Re)arms one slot for its next occurrence; inexact so no special alarm permission is needed. */
 static void schedule(Context context,int slot,int hour,int minute){
  AlarmManager am=(AlarmManager)context.getSystemService(Context.ALARM_SERVICE);if(am==null)return;
  PendingIntent pi=pending(context,slot);
  Calendar c=Calendar.getInstance();c.set(Calendar.HOUR_OF_DAY,hour);c.set(Calendar.MINUTE,minute);c.set(Calendar.SECOND,0);c.set(Calendar.MILLISECOND,0);
  if(c.getTimeInMillis()<=System.currentTimeMillis()+60000)c.add(Calendar.DAY_OF_YEAR,1);
  am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,c.getTimeInMillis(),pi);
 }
 static void cancel(Context context,int slot){AlarmManager am=(AlarmManager)context.getSystemService(Context.ALARM_SERVICE);if(am!=null)am.cancel(pending(context,slot));}
 static PendingIntent pending(Context context,int slot){Intent i=new Intent(context,ReminderReceiver.class);i.setAction(ACTION);i.putExtra("slot",slot);return PendingIntent.getBroadcast(context,slot,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
 /** Review of build 5 (م9): a recital that waits for the adults' judgement; one notification, replaced by the next. The lock screen shows only «رفيق القرآن». */
 static void waiting(Context context,String text){
  NotificationManager nm=(NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);if(nm==null||text==null||text.isEmpty()||text.length()>200)return;
  nm.createNotificationChannel(new NotificationChannel("rafiq-waiting","تسميع ينتظر الكبار",NotificationManager.IMPORTANCE_DEFAULT));
  Intent open=new Intent(context,MainActivity.class);open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent tap=PendingIntent.getActivity(context,50,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  Notification n=new Notification.Builder(context,"rafiq-waiting").setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("تسميع ينتظر حكمك").setContentText(text).setContentIntent(tap).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(new Notification.Builder(context,"rafiq-waiting").setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("رفيق القرآن").setContentText("تسميع ينتظر الكبار").build()).build();
  nm.notify(200,n);
 }
 static void applyAll(Context context){SharedPreferences p=context.getSharedPreferences(PREFS,Context.MODE_PRIVATE);for(int s=0;s<SLOTS.length;s++){if(p.getBoolean("on-"+SLOTS[s],false))schedule(context,s,p.getInt("hour-"+SLOTS[s],DEFAULT_HOUR[s]),p.getInt("minute-"+SLOTS[s],0));else cancel(context,s);}}
}
