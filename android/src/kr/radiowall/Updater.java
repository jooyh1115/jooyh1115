package kr.radiowall;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;

/** 새 버전 확인 → 내려받기 → 설치. 서명이 다른 파일은 안드로이드가 설치를 거부한다. */
final class Updater {
    private static final String ASKED = "asked"; // 사용자가 직접 업데이트를 눌렀는지
    private final MainActivity app;
    private boolean checking;
    private volatile UpdateFeed ready;
    private volatile File apk;
    private volatile String state = "", why = "";
    private long checkedAt;
    private final Handler main = new Handler(Looper.getMainLooper());

    Updater(MainActivity app) { this.app = app; }

    private PackageInfo installed() {
        try {
            return app.getPackageManager().getPackageInfo(app.getPackageName(), 0);
        } catch (PackageManager.NameNotFoundException e) {
            throw new IllegalStateException(e);
        }
    }

    String installedName() { return installed().versionName; }

    @SuppressWarnings("deprecation")
    synchronized void check(boolean now) {
        if (checking || state.equals("installing") || (!now && System.currentTimeMillis() - checkedAt < 5 * 60_000)) return;
        checking = true;
        checkedAt = System.currentTimeMillis();
        new Thread(() -> {
            try {
                UpdateFeed latest = UpdateFeed.latest(UpdateFeed.BASE);
                if (latest.code > installed().versionCode) {
                    apk = latest.download(app.getCacheDir());
                    ready = latest;
                    state = "ready";
                    report();
                } else {
                    app.showUpdate("latest", installedName(), "", "", "");
                }
            } catch (Exception e) { // 다음에 앱을 열 때 다시 시도한다
                checkedAt = 0;
                if (ready == null) app.showUpdate("offline", installedName(), "", String.valueOf(e.getMessage()), "");
            } finally {
                synchronized (this) { checking = false; }
            }
        }, "update").start();
    }

    void report() {
        if (ready == null) return;
        boolean blocked = state.equals("ready") && !app.getPackageManager().canRequestPackageInstalls();
        app.showUpdate(blocked ? "permission" : state, ready.name, ready.notes, why, ready.url);
    }

    /** 앱으로 돌아올 때마다 새 버전을 확인한다. 설치 창을 닫고 돌아왔으면 버튼을 되살린다. */
    void resumed() {
        report();
        check(false);
        if (state.equals("installing")) main.postDelayed(() -> { if (state.equals("installing")) { state = "ready"; report(); } }, 8_000);
    }

    void failed(String reason) { why = reason == null ? "" : reason; state = "failed"; report(); }

    void install(boolean asked) {
        File file = apk;
        if (file == null || state.equals("installing")) return;
        if (!file.exists()) { // 저장 공간을 비우면서 지워진 경우 다시 받는다
            apk = null;
            ready = null;
            check(true);
            return;
        }
        if (!app.getPackageManager().canRequestPackageInstalls()) {
            if (asked) app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName())));
            return;
        }
        if (asked) {
            state = "installing";
            report();
            app.getSharedPreferences(ASKED, 0).edit().putBoolean(ASKED, true).apply();
            main.postDelayed(() -> { if (state.equals("installing")) failed("휴대폰이 응답하지 않습니다"); }, 60_000);
        }
        new Thread(() -> {
            PackageInstaller installer = app.getPackageManager().getPackageInstaller();
            try {
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                p.setAppPackageName(app.getPackageName());
                if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int id = installer.createSession(p);
                try (PackageInstaller.Session s = installer.openSession(id)) {
                    try (InputStream in = new FileInputStream(file); OutputStream out = s.openWrite("app", 0, file.length())) {
                        byte[] buf = new byte[64 << 10];
                        for (int n; (n = in.read(buf)) > 0;) out.write(buf, 0, n);
                        s.fsync(out);
                    }
                    Intent done = new Intent(app, Result.class).putExtra(ASKED, asked);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    s.commit(PendingIntent.getBroadcast(app, asked ? 1 : 0, done, flags).getIntentSender());
                }
            } catch (Exception e) {
                if (asked) failed(e.getMessage());
            }
        }, "install").start();
    }

    public static final class Result extends BroadcastReceiver {
        @SuppressWarnings("deprecation")
        @Override public void onReceive(Context c, Intent i) {
            int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            boolean asked = i.getBooleanExtra(ASKED, false);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (asked && confirm != null) c.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                else abandon(c, i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)); // 다음에 앱을 열면 안내가 다시 보인다
            } else if (status != PackageInstaller.STATUS_SUCCESS && asked && MainActivity.current != null) {
                MainActivity.current.updateFailed(reason(status, i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)));
            }
        }
        private static String reason(int status, String message) {
            switch (status) {
                case PackageInstaller.STATUS_FAILURE_ABORTED: return "설치 창이 닫혔습니다";
                case PackageInstaller.STATUS_FAILURE_BLOCKED: return "휴대폰의 보안 설정이 막았습니다. '보안 위험 자동 차단'을 잠시 꺼 주세요";
                case PackageInstaller.STATUS_FAILURE_STORAGE: return "저장 공간이 부족합니다";
                default: return message;
            }
        }
        private static void abandon(Context c, int id) {
            try { c.getPackageManager().getPackageInstaller().abandonSession(id); } catch (RuntimeException ignored) { }
        }
    }

    /** 업데이트하면 앱이 닫히므로, 직접 누른 경우 다시 열 수 있게 알려 준다. */
    public static final class Replaced extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            android.content.SharedPreferences p = c.getSharedPreferences(ASKED, 0);
            if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction()) || !p.getBoolean(ASKED, false)) return;
            p.edit().remove(ASKED).apply();
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel("update", "업데이트", NotificationManager.IMPORTANCE_HIGH));
            PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
            nm.notify(3, new Notification.Builder(c, "update").setSmallIcon(R.drawable.ic_radio).setAutoCancel(true)
                .setContentTitle("업데이트가 끝났습니다").setContentText("눌러서 보이는 모디오 열기").setContentIntent(open).build());
        }
    }
}
