package kr.schedulereport;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.Map;

/** 요청 하나를 그대로 보낸다. 쿠키와 리다이렉트는 화면 쪽(lib/client.js)이 처리한다. */
final class Http {
    private static final int MAX = 30 * 1024 * 1024;

    static final class Reply {
        int status;
        Map<String, List<String>> headers;
        byte[] body;
    }

    static Reply send(String url, String method, Map<String, String> headers, String body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(15_000);
            c.setReadTimeout(90_000);
            c.setRequestMethod(method);
            for (Map.Entry<String, String> h : headers.entrySet()) c.setRequestProperty(h.getKey(), h.getValue());
            if (body != null) {
                c.setDoOutput(true);
                c.getOutputStream().write(body.getBytes("US-ASCII")); // 화면 쪽에서 이미 %XX로 바꿨다
            }
            Reply r = new Reply();
            r.status = c.getResponseCode();
            r.headers = c.getHeaderFields();
            InputStream in = r.status >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (in != null) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) > 0; ) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX) throw new IOException("응답이 너무 큼");
                }
            }
            r.body = out.toByteArray();
            return r;
        } finally {
            c.disconnect();
        }
    }
}
