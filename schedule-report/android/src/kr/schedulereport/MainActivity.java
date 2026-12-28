package kr.schedulereport;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = "citizenyty.nayana.kr";
    private static final String SITE = "http://" + HOST + "/m/";
    private static final int SAVE = 1;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private FrameLayout root;
    private WebView web;
    private SiteLogin siteLogin;
    private String pendingText;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { finish(); return true; }
        });
        root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        web.loadUrl("file:///android_asset/index.html");
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (siteLogin != null) { siteLogin.back(); return; }
        web.evaluateJavascript("appBack()", handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        String text = pendingText;
        if (request != SAVE) return;
        pendingText = null;
        if (result != RESULT_OK || data == null || data.getData() == null || text == null) return;
        Uri to = data.getData();
        try (OutputStream out = getContentResolver().openOutputStream(to)) {
            out.write(text.getBytes("UTF-8"));
            toast("저장했습니다");
        } catch (Exception e) {
            toast("저장하지 못했습니다: " + e.getMessage());
        }
    }

    @Override protected void onDestroy() {
        pool.shutdownNow();
        if (siteLogin != null) siteLogin.close();
        web.destroy();
        super.onDestroy();
    }

    private void toast(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private static JSONObject fetch(String json) throws Exception {
        JSONObject q = new JSONObject(json);
        String url = q.getString("url");
        if (!HOST.equals(Uri.parse(url).getHost())) throw new SecurityException("허용되지 않은 주소");
        Map<String, String> headers = new HashMap<>();
        JSONObject h = q.getJSONObject("headers");
        for (Iterator<String> i = h.keys(); i.hasNext(); ) { String k = i.next(); headers.put(k, h.getString(k)); }
        Http.Reply r = Http.send(url, q.getString("method"), headers, q.has("body") ? q.getString("body") : null);
        JSONArray out = new JSONArray();
        for (Map.Entry<String, List<String>> e : r.headers.entrySet()) {
            if (e.getKey() != null) for (String v : e.getValue()) out.put(new JSONArray().put(e.getKey()).put(v));
        }
        return new JSONObject().put("status", r.status).put("headers", out).put("body", Base64.encodeToString(r.body, Base64.NO_WRAP));
    }

    /** 사이트의 진짜 로그인 화면. 아이디와 비밀번호를 대신 넣어 주고, 안 되면 사람이 직접 로그인한다. */
    private final class SiteLogin {
        private final WebView site = new WebView(MainActivity.this); // 앱 기능(Native)은 넘겨주지 않는다
        private final String script;
        private final String args;
        private boolean filled;

        SiteLogin(String id, String password) throws Exception {
            try (InputStream in = getAssets().open("site-login.js")) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                script = out.toString("UTF-8").trim();
            }
            args = JSONObject.quote(id) + "," + JSONObject.quote(password);
            filled = password.isEmpty();
            WebSettings s = site.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setAllowFileAccess(false);
            s.setUseWideViewPort(true);
            s.setLoadWithOverviewMode(true);
            s.setBuiltInZoomControls(true);
            s.setDisplayZoomControls(false);
            site.setWebChromeClient(new WebChromeClient()); // 사이트의 안내창(alert)을 보여 준다
            site.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
                @Override public void onPageFinished(WebView v, String url) { check(); }
                @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { finish("{\"error\":\"로그인 화면이 멈췄습니다. 다시 눌러 주세요.\"}"); return true; }
            });
            root.addView(site, new FrameLayout.LayoutParams(-1, -1));
            CookieManager.getInstance().removeAllCookies(done -> { if (siteLogin == this) site.loadUrl(SITE); });
        }

        private void check() {
            if (siteLogin != this) return;
            site.evaluateJavascript(script + "(" + args + "," + !filled + ")", state -> {
                if (siteLogin != this) return;
                if ("\"form\"".equals(state)) {
                    if (filled) toast("자동 로그인이 안 되면 이 화면에서 직접 로그인하세요");
                    filled = true;
                } else if ("\"in\"".equals(state)) {
                    CookieManager cookies = CookieManager.getInstance();
                    String url = site.getUrl();
                    String all = cookies.getCookie(SITE) + ";" + cookies.getCookie(url) + ";" + cookies.getCookie("http://" + HOST + "/");
                    finish("{\"url\":" + JSONObject.quote(url) + ",\"cookie\":" + JSONObject.quote(all) + ",\"agent\":" + JSONObject.quote(site.getSettings().getUserAgentString()) + "}");
                }
            });
        }

        void back() {
            finish("{\"error\":\"로그인을 마치지 않았습니다.\"}");
        }

        private void finish(String reply) {
            if (siteLogin != this) return;
            close();
            web.evaluateJavascript("nativeLogin(" + reply + ")", null);
        }

        void close() {
            siteLogin = null;
            root.removeView(site);
            site.post(site::destroy);
        }
    }

    private final class Bridge {
        @JavascriptInterface public void login(String id, String password) {
            runOnUiThread(() -> {
                try {
                    if (siteLogin != null) siteLogin.close();
                    siteLogin = new SiteLogin(id, password);
                } catch (Exception e) {
                    siteLogin = null;
                    web.evaluateJavascript("nativeLogin({error:" + JSONObject.quote("로그인 화면을 열지 못했습니다: " + e.getMessage()) + "})", null);
                }
            });
        }

        @JavascriptInterface public void request(int id, String json) {
            pool.execute(() -> {
                String reply;
                try {
                    reply = fetch(json).toString();
                } catch (Exception e) {
                    reply = "{\"error\":" + JSONObject.quote(e instanceof java.net.UnknownHostException ? "인터넷 연결을 확인하세요" : String.valueOf(e.getMessage())) + "}";
                }
                String script = "nativeDone(" + id + "," + reply + ")";
                runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(script, null); });
            });
        }

        @JavascriptInterface public void print(String title) {
            runOnUiThread(() -> getSystemService(PrintManager.class).print(title, web.createPrintDocumentAdapter(title),
                new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build()));
        }

        @JavascriptInterface public void saveText(String name, String text) {
            runOnUiThread(() -> {
                pendingText = text;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("text/plain").putExtra(Intent.EXTRA_TITLE, name), SAVE);
                } catch (ActivityNotFoundException e) { toast("파일을 저장할 앱이 없습니다"); }
            });
        }

        /** 일정을 모으는 동안 화면이 꺼져 멈추지 않게 한다. */
        @JavascriptInterface public void busy(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }
}
