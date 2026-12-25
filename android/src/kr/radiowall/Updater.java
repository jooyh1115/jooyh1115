package kr.radiowall;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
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
    private volatile String state = "";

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
    synchronized void check() {
        if (checking) return;
        checking = true;
        new Thread(() -> {
            try {
                UpdateFeed latest = UpdateFeed.latest(UpdateFeed.BASE);
                if (latest.code > installed().versionCode) {
                    apk = latest.download(app.getCacheDir());
                    ready = latest;
                    state = "ready";
                    report();
                }
            } catch (Exception ignored) {
                // 인터넷이 없거나 저장소에 닿지 않으면 다음 확인 때 다시 시도한다
            } finally {
                synchronized (this) { checking = false; }
            }
        }, "update").start();
    }

    void report() {
        if (ready == null) return;
        boolean blocked = state.equals("ready") && !app.getPackageManager().canRequestPackageInstalls();
        app.showUpdate(blocked ? "permission" : state, ready.name, ready.notes);
    }

    void failed() { state = "failed"; report(); }

    void install(boolean asked) {
        File file = apk;
        if (file == null || state.equals("installing")) return;
        if (!app.getPackageManager().canRequestPackageInstalls()) {
            if (asked) app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName())));
            return;
        }
        if (asked) { state = "installing"; report(); }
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
                if (asked) failed();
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
                MainActivity.current.updateFailed();
            }
        }
        private static void abandon(Context c, int id) {
            try { c.getPackageManager().getPackageInstaller().abandonSession(id); } catch (RuntimeException ignored) { }
        }
    }
}
