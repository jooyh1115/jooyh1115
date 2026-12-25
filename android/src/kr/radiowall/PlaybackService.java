package kr.radiowall;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** 재생하는 동안 알림을 띄워 시스템이 앱을 멈추지 않게 한다. */
public final class PlaybackService extends Service {
    private static final String CHANNEL = "playback", SLEEP = "sleep", STOP = "stop", KEEP = "keep";
    private String title = "보이는 모디오";
    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;

    @SuppressWarnings("deprecation")
    @Override public void onCreate() {
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL, "재생 중", NotificationManager.IMPORTANCE_LOW));
        cpu = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "radiowall:play");
        wifi = ((WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE))
            .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "radiowall:play");
        cpu.acquire();
        wifi.acquire();
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        if (intent != null && intent.hasExtra("title")) title = intent.getStringExtra("title");
        PendingIntent open = PendingIntent.getActivity(this, 0,
            new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1,
            new Intent(this, PlaybackService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_radio)
            .setContentTitle(title).setContentText("재생 중").setContentIntent(open).setOngoing(true)
            .addAction(new Notification.Action.Builder(null, "정지", stop).build()).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(1, n);
        if (intent != null && STOP.equals(intent.getAction())) {
            if (MainActivity.current != null) MainActivity.current.stopPlayback();
            stopSelf();
        }
        if (intent != null && KEEP.equals(intent.getAction())) {
            if (MainActivity.current != null) MainActivity.current.keepListening();
            getSystemService(NotificationManager.class).cancel(2);
        }
        return START_NOT_STICKY;
    }

    /** 취침 확인 알림. 자는 사람을 깨우지 않게 소리 없이 띄운다. */
    static void sleepAsk(Context c, boolean on) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (!on) { nm.cancel(2); return; }
        NotificationChannel ch = new NotificationChannel(SLEEP, "취침 확인", NotificationManager.IMPORTANCE_HIGH);
        ch.setSound(null, null);
        nm.createNotificationChannel(ch);
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent keep = PendingIntent.getService(c, 2, new Intent(c, PlaybackService.class).setAction(KEEP), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(c, 1, new Intent(c, PlaybackService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        nm.notify(2, new Notification.Builder(c, SLEEP).setSmallIcon(R.drawable.ic_radio)
            .setContentTitle("아직 듣고 계세요?").setContentText("3분 안에 답이 없으면 꺼집니다").setContentIntent(open)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setCategory(Notification.CATEGORY_REMINDER)
            .addAction(new Notification.Action.Builder(null, "계속 듣기", keep).build())
            .addAction(new Notification.Action.Builder(null, "지금 끄기", stop).build()).build());
    }

    @Override public void onDestroy() {
        if (cpu.isHeld()) cpu.release();
        if (wifi.isHeld()) wifi.release();
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
