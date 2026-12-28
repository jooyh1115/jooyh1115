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
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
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
    private static final int SAVE = 1;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private WebView web;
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
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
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

    private final class Bridge {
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
