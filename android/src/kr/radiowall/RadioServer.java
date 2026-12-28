package kr.radiowall;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** server.js와 같은 일을 휴대폰 안에서 하는 서버. 127.0.0.1에만 열린다. 안드로이드 클래스를 쓰지 않아 PC에서도 시험할 수 있다. */
public final class RadioServer {
    public interface Assets { InputStream open(String path) throws IOException; }
    private interface Work<T> { T run() throws Exception; }

    private static final String UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
    private static final Pattern FIRST_URL = Pattern.compile("https?://[^\\s\"'<>\\\\]+");
    private static final Pattern URI_ATTR = Pattern.compile("URI=\"([^\"]+)\"");
    private static final Pattern VIDEO_ID = Pattern.compile("[\\w-]{11}");
    private static final Pattern STATIC = Pattern.compile("/(?:[\\w-]+/)*[\\w.-]+\\.(html|js|css|svg|webmanifest|woff2|json)");

    private final Assets assets;
    private final ServerSocket socket;
    private final ExecutorService connections = Executors.newCachedThreadPool();
    // 유튜브 페이지 데이터는 깊게 중첩돼 있어 기본 스택으로는 부족할 수 있다.
    private final ExecutorService probes = Executors.newFixedThreadPool(8, r -> new Thread(null, r, "probe", 4 << 20));
    private final byte[] secret = new byte[32];
    private final JSONArray streams, bora, visual, stations, schedules;
    private final Map<String, JSONObject> byId = new HashMap<>();
    private final Map<String, Cache> scheduleCaches = new HashMap<>(); // 주소별. 날짜가 지난 것은 비운다
    private final Cache live = new Cache(3 * 60_000), health = new Cache(5 * 60_000);

    public RadioServer(Assets assets, int port) throws IOException, JSONException {
        this.assets = assets;
        new SecureRandom().nextBytes(secret);
        streams = data("streams");
        bora = data("bora");
        visual = data("visual");
        stations = data("stations");
        schedules = data("schedules");
        for (JSONArray list : new JSONArray[] {streams, bora}) {
            for (int i = 0; i < list.length(); i++) byId.put(list.getJSONObject(i).getString("id"), list.getJSONObject(i));
        }
        socket = new ServerSocket(port, 50, InetAddress.getByName("127.0.0.1"));
        Thread t = new Thread(this::accept, "radio-server");
        t.setDaemon(true);
        t.start();
    }

    public int port() { return socket.getLocalPort(); }

    public void close() {
        try { socket.close(); } catch (IOException ignored) { }
        connections.shutdownNow();
        probes.shutdownNow();
    }

    private JSONArray data(String name) throws IOException, JSONException {
        try (InputStream in = assets.open("data/" + name + ".json")) { return new JSONArray(text(in)); }
    }

    private void accept() {
        while (!socket.isClosed()) {
            try {
                Socket s = socket.accept();
                connections.execute(() -> serve(s));
            } catch (IOException | RuntimeException e) {
                if (socket.isClosed()) return;
            }
        }
    }

    private void serve(Socket s) {
        try (Socket client = s) {
            client.setSoTimeout(15_000);
            client.setTcpNoDelay(true);
            BufferedReader in = new BufferedReader(new InputStreamReader(client.getInputStream(), StandardCharsets.ISO_8859_1));
            String request = in.readLine();
            if (request == null) return;
            String range = null;
            for (String h; (h = in.readLine()) != null && !h.isEmpty();) {
                if (h.regionMatches(true, 0, "range:", 0, 6)) range = h.substring(6).trim();
            }
            String[] parts = request.split(" ");
            OutputStream out = client.getOutputStream();
            if (parts.length < 2 || !parts[0].equals("GET")) {
                error(out, 405, "GET만 지원합니다");
                return;
            }
            Reply reply = new Reply(out);
            try {
                route(parts[1], range, reply);
            } catch (Exception e) {
                if (!reply.started) error(out, 502, "방송사 서버에 연결하지 못했습니다 (" + e.getMessage() + ")");
            }
        } catch (IOException ignored) {
            // 화면을 닫거나 채널을 바꿔 연결이 끊긴 경우
        }
    }

    private void route(String target, String range, Reply reply) throws Exception {
        int q = target.indexOf('?');
        String path = q < 0 ? target : target.substring(0, q);
        if (path.equals("/")) path = "/index.html";
        if (path.equals("/api/channels")) {
            JSONArray list = new JSONArray();
            for (int i = 0; i < streams.length(); i++) list.put(without(streams.getJSONObject(i), "url", "resolver", "key"));
            reply.json(200, new JSONObject().put("streams", list).put("stations", stations)
                .put("visualCount", visual.length() + bora.length()).toString());
        } else if (path.equals("/api/live")) {
            reply.json(200, live.get(this::findLive));
        } else if (path.equals("/api/health")) {
            reply.json(200, health.get(this::checkHealth));
        } else if (path.startsWith("/api/schedule/")) {
            String text = schedule(path.substring(14));
            if (text == null) { reply.json(404, message("없는 편성표입니다")); return; }
            byte[] body = text.getBytes(StandardCharsets.UTF_8);
            reply.start(200, "text/plain; charset=utf-8", body.length, null).write(body);
        } else if (path.startsWith("/api/play/")) {
            JSONObject st = byId.get(path.substring(10));
            if (st == null) { reply.json(404, message("없는 채널입니다")); return; }
            String url = resolve(st);
            if (url == null) throw new IOException("재생 주소가 없습니다");
            reply.json(200, new JSONObject().put("src", proxyPath(url)).put("hls", isPlaylist(url, "")).toString());
        } else if (path.equals("/hls")) {
            proxy(q < 0 ? "" : target.substring(q + 1), range, reply);
        } else {
            file(path, reply);
        }
    }

    private void file(String path, Reply reply) throws IOException {
        Matcher m = STATIC.matcher(path);
        if (!m.matches()) { reply.json(404, message("없는 페이지입니다")); return; }
        byte[] body;
        try (InputStream in = assets.open("public" + path)) {
            body = bytes(in);
        } catch (IOException e) {
            reply.json(404, message("없는 페이지입니다"));
            return;
        }
        String type;
        switch (m.group(1)) {
            case "html": type = "text/html; charset=utf-8"; break;
            case "js": type = "text/javascript; charset=utf-8"; break;
            case "css": type = "text/css; charset=utf-8"; break;
            case "json": type = "application/json; charset=utf-8"; break;
            case "svg": type = "image/svg+xml"; break;
            case "woff2": type = "font/woff2"; break;
            default: type = "application/manifest+json";
        }
        reply.start(200, type, body.length, null).write(body);
    }

    /* ---------- 방송사 주소 ---------- */

    private String resolve(JSONObject st) throws IOException, JSONException {
        if (st.has("url")) return st.getString("url");
        String key = st.getString("key");
        switch (st.getString("resolver")) {
            case "kbs": return parseKbs(fetch("https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/" + key), "radio");
            case "kbsbora": return parseKbs(fetch("https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/" + key), "bora");
            case "sbsbora": return parseSbsBora(fetch("https://apis.sbs.co.kr/play-api/1.0/onair/channel/" + key + "?platform=pcweb&protocol=hls&ssl=Y"));
            case "mbc": return firstUrl(fetch("https://sminiplay.imbc.com/aacplay.ashx?agent=webapp&channel=" + key));
            case "mbcbora": return mbcBora(key);
            case "sbs": return firstUrl(fetch("https://apis.sbs.co.kr/play-api/1.0/livestream/" + key + "?protocol=hls&ssl=Y"));
            default: throw new IOException("알 수 없는 resolver");
        }
    }

    // MBC는 편성표에서 지금 하는 보이는 라디오를 찾은 뒤 그 방송의 주소를 받는다.
    private static String mbcBora(String key) throws IOException, JSONException {
        JSONObject p = parseMbcBora(fetch("https://miniapi.imbc.com/bora/scheduleList"), key.equals("sfm") ? "STFM" : "FM4U", System.currentTimeMillis());
        return p == null ? null : firstUrl(fetch("https://nminiplay.imbc.com/channelboraplay.ashx?agent=webapp&channel=" + key
            + "&bid=" + p.getString("BroadCastID") + "&startTime=" + p.getString("StartTime")));
    }

    static JSONObject parseMbcBora(String text, String channel, long t) throws JSONException {
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd HHmm", java.util.Locale.US);
        f.setTimeZone(java.util.TimeZone.getTimeZone("Asia/Seoul"));
        String[] now = f.format(new java.util.Date(t)).split(" ");
        JSONArray list = new JSONArray(text);
        for (int i = 0; i < list.length(); i++) {
            JSONObject p = list.getJSONObject(i);
            if (p.optString("Channel").equals(channel) && p.optString("BroadDate").equals(now[0])
                && p.getString("StartTime").compareTo(now[1]) <= 0 && now[1].compareTo(p.getString("EndTime")) < 0) return p;
        }
        return null;
    }

    static String parseKbs(String text, String type) throws JSONException {
        JSONArray items = new JSONObject(text).optJSONArray("channel_item");
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            if (item.optString("media_type").equals(type) && !item.optString("service_url").isEmpty()) return item.getString("service_url");
        }
        return null;
    }

    static String parseSbsBora(String text) throws JSONException {
        JSONObject onair = new JSONObject(text).optJSONObject("onair");
        if (onair == null || !"Y".equals(onair.getJSONObject("info").optString("onair_yn"))) return null;
        JSONObject source = onair.optJSONObject("source");
        if (source == null) return null;
        List<JSONObject> all = new ArrayList<>();
        if (source.optJSONObject("mediasource") != null) all.add(source.getJSONObject("mediasource"));
        JSONArray list = source.optJSONArray("mediasourcelist");
        for (int i = 0; list != null && i < list.length(); i++) all.add(list.getJSONObject(i));
        for (JSONObject m : all) if (!m.optString("mediaurl").isEmpty()) return m.getString("mediaurl");
        return null;
    }

    static String firstUrl(String text) {
        Matcher m = FIRST_URL.matcher(text.replace("\\/", "/"));
        return m.find() ? m.group() : null;
    }

    // 편성표 원문. 해석은 화면(public/schedule.js)이 한다.
    private String schedule(String path) throws Exception {
        Matcher m = Pattern.compile("(\\w+)/((\\d{4})(\\d\\d)(\\d\\d))").matcher(path);
        if (!m.matches()) return null;
        for (int i = 0; i < schedules.length(); i++) {
            JSONObject s = schedules.getJSONObject(i);
            if (!s.getString("id").equals(m.group(1))) continue;
            String url = s.getString("url").replace("{ymd}", m.group(2)).replace("{y}", m.group(3))
                .replace("{m}", String.valueOf(Integer.parseInt(m.group(4)))).replace("{d}", String.valueOf(Integer.parseInt(m.group(5))));
            Cache cache;
            synchronized (scheduleCaches) {
                if (scheduleCaches.size() > 40) scheduleCaches.clear();
                cache = scheduleCaches.get(url);
                if (cache == null) scheduleCaches.put(url, cache = new Cache(s.optInt("minutes", 180) * 60_000));
            }
            return cache.get(() -> fetch(url));
        }
        return null;
    }

    /* ---------- 상태 확인 ---------- */

    private String checkHealth() throws Exception {
        List<Future<Boolean>> jobs = new ArrayList<>();
        for (int i = 0; i < streams.length(); i++) {
            JSONObject st = streams.getJSONObject(i);
            jobs.add(probes.submit(() -> {
                try { return status(resolve(st)) < 400; } catch (Exception e) { return false; }
            }));
        }
        JSONObject out = new JSONObject();
        for (int i = 0; i < jobs.size(); i++) out.put(streams.getJSONObject(i).getString("id"), jobs.get(i).get());
        return out.toString();
    }

    private String findLive() throws Exception {
        List<JSONObject> all = new ArrayList<>();
        for (JSONArray list : new JSONArray[] {bora, visual}) for (int i = 0; i < list.length(); i++) all.add(list.getJSONObject(i));
        List<Future<JSONObject>> jobs = new ArrayList<>();
        for (JSONObject c : all) {
            jobs.add(probes.submit(() -> {
                JSONObject out = without(c, "url", "resolver", "key");
                try {
                    return out.put("videos", c.has("channel") ? youtube(c.getString("channel")) : boraLive(c));
                } catch (Exception e) {
                    return out.put("videos", new JSONArray()).put("error", String.valueOf(e.getMessage()));
                }
            }));
        }
        JSONArray out = new JSONArray();
        for (Future<JSONObject> j : jobs) out.put(j.get());
        return out.toString();
    }

    private JSONArray boraLive(JSONObject c) throws IOException, JSONException {
        JSONArray out = new JSONArray();
        String url = resolve(c);
        if (url == null) return out;
        int code = status(url);
        if (code >= 500) throw new IOException("HTTP " + code);
        if (code < 400) out.put(new JSONObject().put("id", c.getString("id")).put("hls", true)
            .put("title", "방송사 공식 영상. 스튜디오를 비추지 않을 때는 대기 화면이 나옵니다."));
        return out;
    }

    private JSONArray youtube(String channel) throws IOException, JSONException {
        String url = "https://www.youtube.com/channel/" + channel + "/streams";
        JSONArray videos;
        try {
            videos = parseLive(list(channel));
        } catch (IOException | JSONException e) { // 안 되면 페이지에서 읽는다
            try {
                videos = parseLive(fetch(url));
            } catch (IOException | JSONException again) { // 가끔 데이터가 빠진 페이지가 온다
                videos = parseLive(fetch(url));
            }
        }
        return playable(videos);
    }

    // 유튜브 화면이 쓰는 목록 데이터. 페이지 전체보다 절반 넘게 작다. params가 '실시간' 탭을 가리킨다.
    private static String list(String channel) throws IOException, JSONException {
        HttpURLConnection c = (HttpURLConnection) new URL("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false").openConnection();
        try {
            c.setConnectTimeout(8_000);
            c.setReadTimeout(10_000);
            c.setRequestProperty("User-Agent", UA);
            c.setRequestProperty("Content-Type", "application/json");
            c.setDoOutput(true);
            JSONObject client = new JSONObject().put("clientName", "WEB").put("clientVersion", "2.20261222.00.00").put("hl", "ko").put("gl", "KR");
            c.getOutputStream().write(new JSONObject().put("context", new JSONObject().put("client", client)).put("browseId", channel)
                .put("params", "EgdzdHJlYW1z8gYECgJ6AA%3D%3D").toString().getBytes(StandardCharsets.UTF_8));
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            String text = text(c.getInputStream());
            if (!text.contains("\"tabRenderer\"")) throw new IOException("유튜브 응답 형식이 바뀌었습니다");
            return text;
        } finally {
            c.disconnect();
        }
    }

    private static final Pattern BLOCKED = Pattern.compile("previewPlayabilityStatus\\\\*\":\\{\\\\*\"status\\\\*\":\\\\*\"(UNPLAYABLE|ERROR)");
    private final Map<String, Boolean> embeddable = new java.util.concurrent.ConcurrentHashMap<>();

    // 방송사가 다른 앱에서의 재생을 막아 둔 영상은 유튜브에서만 볼 수 있다.
    private boolean embeddable(String id) {
        Boolean known = embeddable.get(id);
        if (known != null) return known;
        try {
            HttpURLConnection c = open("https://www.youtube.com/embed/" + id, null);
            boolean ok;
            try { ok = !BLOCKED.matcher(text(c.getInputStream())).find(); } finally { c.disconnect(); }
            embeddable.put(id, ok);
            return ok;
        } catch (IOException e) {
            return true;
        }
    }

    private JSONArray playable(JSONArray videos) throws JSONException {
        for (int i = 0; i < videos.length(); i++) videos.getJSONObject(i).put("embed", embeddable(videos.getJSONObject(i).getString("id")));
        return videos;
    }

    static JSONArray parseLive(String html) throws IOException, JSONException {
        boolean json = html.startsWith("{");
        String mark = json ? "" : "var ytInitialData = ";
        int from = html.indexOf(mark), to = json ? html.length() : from < 0 ? -1 : html.indexOf(";</script>", from);
        if (to < 0) throw new IOException("유튜브 페이지 형식이 바뀌었습니다");
        Map<String, String> found = new LinkedHashMap<>();
        walk(new JSONObject(html.substring(from + mark.length(), to)), found);
        JSONArray out = new JSONArray();
        for (Map.Entry<String, String> e : found.entrySet()) out.put(new JSONObject().put("id", e.getKey()).put("title", e.getValue()));
        return out;
    }

    private static void walk(Object node, Map<String, String> found) {
        if (node instanceof JSONArray) {
            JSONArray a = (JSONArray) node;
            for (int i = 0; i < a.length(); i++) walk(a.opt(i), found);
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject o = (JSONObject) node;
        JSONObject v = o.optJSONObject("lockupViewModel");
        if (v != null) {
            String id = v.optString("contentId");
            if (VIDEO_ID.matcher(id).matches() && v.toString().contains("\"THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE\"")) {
                JSONObject t = v.optJSONObject("metadata");
                t = t == null ? null : t.optJSONObject("lockupMetadataViewModel");
                t = t == null ? null : t.optJSONObject("title");
                found.put(id, t == null ? "" : t.optString("content"));
            }
            return;
        }
        for (java.util.Iterator<String> it = o.keys(); it.hasNext();) walk(o.opt(it.next()), found);
    }

    /* ---------- HLS 중계 ---------- */

    // 이 서버가 서명한 주소만 중계한다. 휴대폰의 다른 앱이 프록시로 쓰지 못하게 막는다.
    private String sign(String url) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            StringBuilder hex = new StringBuilder();
            for (byte b : mac.doFinal(url.getBytes(StandardCharsets.UTF_8))) hex.append(String.format("%02x", b));
            return hex.toString();
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private String proxyPath(String url) {
        try {
            return "/hls?u=" + URLEncoder.encode(url, "UTF-8") + "&s=" + sign(url);
        } catch (java.io.UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    static boolean isPlaylist(String url, String type) {
        String path = url.replaceFirst("[?#].*", "");
        return type.toLowerCase().contains("mpegurl") || path.endsWith(".m3u8") || path.endsWith(".m3u");
    }

    private void proxy(String query, String range, Reply reply) throws IOException {
        String url = null, sig = "";
        for (String kv : query.split("&")) {
            if (kv.startsWith("u=")) url = URLDecoder.decode(kv.substring(2), "UTF-8");
            if (kv.startsWith("s=")) sig = kv.substring(2);
        }
        if (url == null || !url.matches("https?://.*") || !MessageDigest.isEqual(sign(url).getBytes(StandardCharsets.UTF_8), sig.getBytes(StandardCharsets.UTF_8))) {
            reply.json(403, message("허용되지 않은 주소입니다"));
            return;
        }
        HttpURLConnection c = open(url, range);
        try {
            int code = c.getResponseCode();
            String type = c.getContentType() == null ? "application/octet-stream" : c.getContentType();
            String base = c.getURL().toString();
            if (code < 400 && isPlaylist(base, type)) {
                byte[] body = rewrite(text(c.getInputStream()), base).getBytes(StandardCharsets.UTF_8);
                reply.start(200, "application/vnd.apple.mpegurl", body.length, null).write(body);
                return;
            }
            InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
            OutputStream out = reply.start(code, type, -1, c.getHeaderField("Content-Range"));
            byte[] buf = new byte[16 << 10];
            for (int n; in != null && (n = in.read(buf)) > 0;) {
                out.write(buf, 0, n);
                out.flush();
            }
        } finally {
            c.disconnect();
        }
    }

    String rewrite(String playlist, String base) throws IOException {
        URL root = new URL(base);
        StringBuilder out = new StringBuilder();
        for (String line : playlist.split("\r?\n")) {
            if (line.startsWith("#")) {
                Matcher m = URI_ATTR.matcher(line);
                StringBuffer sb = new StringBuffer();
                while (m.find()) m.appendReplacement(sb, Matcher.quoteReplacement("URI=\"" + wrap(root, m.group(1)) + "\""));
                line = m.appendTail(sb).toString();
            } else if (!line.trim().isEmpty()) {
                line = wrap(root, line.trim());
            }
            out.append(line).append('\n');
        }
        return out.toString();
    }

    private String wrap(URL root, String ref) throws IOException {
        // "ts:playlist.m3u8", "mp4:이름/…"처럼 콜론이 든 상대 주소를 프로토콜로 오해하지 않게 한다.
        if (ref.startsWith("data:")) return ref;
        boolean absolute = ref.matches("(?i)https?://.*");
        return proxyPath(new URL(root, absolute || ref.startsWith("/") ? ref : "./" + ref).toString());
    }

    /* ---------- HTTP ---------- */

    static HttpURLConnection open(String url, String range) throws IOException {
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8_000);
            c.setReadTimeout(15_000);
            c.setInstanceFollowRedirects(false); // 기본 기능은 http↔https 이동을 따라가지 않는다
            c.setRequestProperty("User-Agent", UA);
            c.setRequestProperty("Accept-Language", "ko");
            if (range != null) c.setRequestProperty("Range", range);
            if (url.startsWith("https://www.youtube.com/embed/")) c.setRequestProperty("Referer", "http://127.0.0.1/"); // 없으면 모두 막힌 것으로 나온다
            int code = c.getResponseCode();
            String to = c.getHeaderField("Location");
            if (code < 300 || code >= 400 || to == null) return c;
            url = new URL(new URL(url), to).toString();
            c.disconnect();
        }
        throw new IOException("이동이 너무 많습니다");
    }

    private static int status(String url) throws IOException {
        if (url == null) return 404;
        HttpURLConnection c = open(url, null);
        try { return c.getResponseCode(); } finally { c.disconnect(); }
    }

    static String fetch(String url) throws IOException {
        HttpURLConnection c = open(url, null);
        try {
            if (c.getResponseCode() >= 400) throw new IOException("HTTP " + c.getResponseCode());
            return text(c.getInputStream());
        } finally {
            c.disconnect();
        }
    }

    private static byte[] bytes(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16 << 10];
        for (int n; (n = in.read(buf)) > 0;) out.write(buf, 0, n);
        return out.toByteArray();
    }

    private static String text(InputStream in) throws IOException { return new String(bytes(in), StandardCharsets.UTF_8); }

    private static JSONObject without(JSONObject o, String... keys) throws JSONException {
        JSONObject copy = new JSONObject(o.toString());
        for (String k : keys) copy.remove(k);
        return copy;
    }

    private static String message(String m) { return "{\"error\":" + JSONObject.quote(m) + "}"; }

    private static void error(OutputStream out, int code, String m) throws IOException { new Reply(out).json(code, message(m)); }

    private static final class Reply {
        private final OutputStream out;
        boolean started;
        Reply(OutputStream out) { this.out = out; }

        OutputStream start(int code, String type, int length, String contentRange) throws IOException {
            started = true;
            StringBuilder h = new StringBuilder("HTTP/1.1 " + code + " -\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Type: " + type + "\r\n");
            if (length >= 0) h.append("Content-Length: ").append(length).append("\r\n");
            if (contentRange != null) h.append("Content-Range: ").append(contentRange).append("\r\n");
            out.write(h.append("\r\n").toString().getBytes(StandardCharsets.ISO_8859_1));
            return out;
        }
        void json(int code, String body) throws IOException {
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            start(code, "application/json; charset=utf-8", b.length, null).write(b);
        }
    }

    private static final class Cache {
        private final long ttl;
        private long at;
        private String value;
        Cache(long ttl) { this.ttl = ttl; }
        synchronized String get(Work<String> work) throws Exception {
            if (value == null || System.currentTimeMillis() - at > ttl) {
                value = work.run();
                at = System.currentTimeMillis();
            }
            return value;
        }
    }
}
