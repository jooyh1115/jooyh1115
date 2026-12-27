package kr.radiowall;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.security.MessageDigest;
import org.json.JSONArray;
import org.json.JSONObject;

/** 저장소의 release/version.json을 보고 새 APK를 받아 온다. */
final class UpdateFeed {
    static final String BASE = "https://raw.githubusercontent.com/jooyh1115/jooyh1115/HEAD/release/";
    final int code;
    final String name;
    final String notes; // 바뀐 내용, 한 줄에 하나
    final String url;
    private final String sha256;

    private UpdateFeed(String base, JSONObject o) throws org.json.JSONException {
        code = o.getInt("versionCode");
        name = o.getString("versionName");
        JSONArray list = o.optJSONArray("notes");
        StringBuilder lines = new StringBuilder();
        for (int i = 0; list != null && i < list.length(); i++) lines.append(i > 0 ? "\n" : "").append(list.getString(i));
        notes = lines.toString();
        sha256 = o.getString("sha256");
        url = base + o.getString("file");
    }

    static UpdateFeed latest(String base) throws Exception { return new UpdateFeed(base, new JSONObject(RadioServer.fetch(base + "version.json?t=" + System.currentTimeMillis()))); }

    /** 이미 받아 둔 온전한 파일이 있으면 다시 받지 않는다. */
    File download(File dir) throws Exception {
        File apk = new File(dir, "update-" + code + ".apk");
        if (apk.exists() && sha(apk).equals(sha256)) return apk;
        File[] old = dir.listFiles((d, n) -> n.startsWith("update-"));
        if (old != null) for (File f : old) f.delete();
        File part = new File(dir, "update-part");
        HttpURLConnection c = RadioServer.open(url, null);
        try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(part)) {
            byte[] buf = new byte[64 << 10];
            for (int n; (n = in.read(buf)) > 0;) out.write(buf, 0, n);
        } finally {
            c.disconnect();
        }
        if (!sha(part).equals(sha256)) { part.delete(); throw new IOException("받은 파일이 온전하지 않습니다"); }
        if (!part.renameTo(apk)) throw new IOException("파일을 저장하지 못했습니다");
        return apk;
    }

    private static String sha(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new java.io.FileInputStream(f)) {
            byte[] buf = new byte[64 << 10];
            for (int n; (n = in.read(buf)) > 0;) md.update(buf, 0, n);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : md.digest()) hex.append(String.format("%02x", b));
        return hex.toString();
    }
}
