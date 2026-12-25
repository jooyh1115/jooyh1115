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
    private static final String CHANNEL = "playback", STOP = "stop";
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
        String title = intent == null ? null : intent.getStringExtra("title");
        PendingIntent open = PendingIntent.getActivity(this, 0,
            new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1,
            new Intent(this, PlaybackService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_radio)
            .setContentTitle(title == null ? "보이는 모디오" : title).setContentText("재생 중").setContentIntent(open).setOngoing(true)
            .addAction(new Notification.Action.Builder(null, "정지", stop).build()).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(1, n);
        if (intent != null && STOP.equals(intent.getAction())) {
            if (MainActivity.current != null) MainActivity.current.stopPlayback();
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        if (cpu.isHeld()) cpu.release();
        if (wifi.isHeld()) wifi.release();
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
