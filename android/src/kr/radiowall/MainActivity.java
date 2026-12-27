package kr.radiowall;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOME = "http://127.0.0.1:";
    static MainActivity current;
    private static int restarts;
    private RadioServer server;
    private WebView web;
    private Updater updater;
    private boolean playing;
    private FrameLayout root;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenDone;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(0x14, 0x39, 0x2f));
        setContentView(root);
        try {
            server = startServer();
        } catch (Exception e) {
            TextView t = new TextView(this);
            t.setText("앱을 시작하지 못했습니다: " + e.getMessage());
            t.setTextColor(Color.WHITE);
            root.addView(t);
            return;
        }
        updater = new Updater(this);
        web = new BackgroundWebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.addJavascriptInterface(new Bridge(), "RadioApp");
        web.setWebViewClient(new WebViewClient() {
            // 화면 엔진이 죽으면(메모리 부족 등) 앱까지 꺼지지 않게 화면을 새로 만든다.
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                root.removeView(v);
                v.destroy();
                web = null;
                if (restarts++ < 3) recreate(); else finish();
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (!r.isForMainFrame() || r.getUrl().toString().startsWith(HOME)) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                } catch (ActivityNotFoundException ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback done) {
                if (fullscreen != null) { done.onCustomViewHidden(); return; }
                fullscreen = view;
                fullscreenDone = done;
                view.setBackgroundColor(Color.BLACK);
                root.addView(view, new FrameLayout.LayoutParams(-1, -1));
                systemBars(false);
            }
            @Override public void onHideCustomView() { leaveFullscreen(); }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(HOME + server.port() + "/");
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    // 즐겨찾기는 주소(포트)별로 저장되므로 되도록 같은 포트를 쓴다.
    private RadioServer startServer() throws Exception {
        RadioServer.Assets assets = path -> getAssets().open(path);
        try {
            return new RadioServer(assets, 51730);
        } catch (java.net.BindException e) {
            return new RadioServer(assets, 0);
        }
    }

    @SuppressWarnings("deprecation")
    private void systemBars(boolean show) {
        getWindow().getDecorView().setSystemUiVisibility(show ? 0
            : View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private void leaveFullscreen() {
        if (fullscreen == null) return;
        root.removeView(fullscreen);
        fullscreen = null;
        fullscreenDone.onCustomViewHidden();
        systemBars(true);
    }

    void stopPlayback() {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.radioStop && radioStop()", null); });
    }

    void keepListening() {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.radioKeep && radioKeep()", null); });
    }

    void updateFailed(String why) { if (updater != null) updater.failed(why); }

    void showUpdate(String state, String version, String notes, String why, String url) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript("window.appUpdate && appUpdate(" + JSONObject.quote(state) + "," + JSONObject.quote(version) + "," + JSONObject.quote(notes) + "," + JSONObject.quote(why) + "," + JSONObject.quote(url) + ")", null);
        });
    }

    // 듣고 있지 않을 때 앱을 내려놓으면 받아 둔 새 버전을 조용히 설치한다.
    @Override protected void onStop() {
        super.onStop();
        if (updater != null && !playing && !isChangingConfigurations()) updater.install(false);
    }

    @Override protected void onResume() {
        super.onResume();
        if (updater != null) updater.resumed();
    }

    // 뒤로 가기로 방송이 끊기지 않게 앱을 닫지 않고 내려놓는다.
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (fullscreen != null) leaveFullscreen(); else moveTaskToBack(true);
    }

    @Override protected void onDestroy() {
        stopService(new Intent(this, PlaybackService.class));
        if (web != null) { root.removeView(web); web.destroy(); }
        if (server != null) server.close();
        if (current == this) current = null;
        super.onDestroy();
    }

    private final class Bridge {
        /** 빈 문자열이면 재생이 끝난 것. */
        @JavascriptInterface public void nowPlaying(String title) {
            runOnUiThread(() -> {
                playing = title != null && !title.isEmpty();
                Intent i = new Intent(MainActivity.this, PlaybackService.class);
                if (!playing) {
                    stopService(i);
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    return;
                }
                try {
                    startForegroundService(i.putExtra("title", title));
                } catch (IllegalStateException ignored) { } // 화면이 꺼진 채 채널이 바뀐 경우: 이미 켜진 서비스가 이어진다
            });
        }
        @JavascriptInterface public String version() { return updater.installedName(); }
        @JavascriptInterface public void checkUpdate() { updater.check(true); }
        @JavascriptInterface public void installUpdate() { runOnUiThread(() -> updater.install(true)); }
        @JavascriptInterface public void sleepAsk(boolean on) { runOnUiThread(() -> PlaybackService.sleepAsk(MainActivity.this, on)); }
        @JavascriptInterface public void watching(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }

    /** 화면이 꺼지거나 다른 앱으로 가도 계속 재생하도록, 항상 보이는 상태로 알린다. */
    private static final class BackgroundWebView extends WebView {
        BackgroundWebView(android.content.Context c) { super(c); }
        @Override protected void onWindowVisibilityChanged(int visibility) { super.onWindowVisibilityChanged(View.VISIBLE); }
    }
}
