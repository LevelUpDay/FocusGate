package app.timelatch;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.VpnService;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

/** Reklama bloki (saytdan yuklangan ilovada): sozlama, domenlar ro'yxati va hisob. Ishni AdVpn bajaradi. */
final class Ads {
    private Ads() {}
    static final boolean HAS = true;
    static final AtomicInteger hits = new AtomicInteger();
    static volatile Block block; static volatile Set<String> allow = new HashSet<>();
    private static volatile boolean loading; private static volatile long tried;
    private static JSONObject stat;

    /** Domenlar 32 bitli iz ko'rinishida: 59 ming domen — 240 KB xotira. */
    static final class Block {
        private final int[] h;
        Block(String text) {
            int[] a = new int[90000]; int n = 0;
            for (int i = 0, e; i < text.length(); i = e + 1) {
                e = text.indexOf('\n', i); if (e < 0) e = text.length();
                if (e - i < 4 || text.charAt(i) == '#') continue;
                if (n == a.length) a = java.util.Arrays.copyOf(a, n * 2);
                a[n++] = hash(text, i, text.charAt(e - 1) == '\r' ? e - 1 : e);
            }
            h = java.util.Arrays.copyOf(a, n); java.util.Arrays.sort(h);
        }
        int size() { return h.length; }
        static int hash(String s, int from, int to) { int x = 0x811C9DC5; for (int i = from; i < to; i++) { x ^= s.charAt(i); x *= 16777619; } return x; }
        /** Domenning o'zi yoki yuqori domeni ro'yxatdami. */
        boolean has(String host, Set<String> ok) {
            boolean bad = false;
            for (int i = 0; host.indexOf('.', i) > 0; i = host.indexOf('.', i) + 1) {
                if (ok.contains(host.substring(i))) return false;
                if (!bad && java.util.Arrays.binarySearch(h, hash(host, i, host.length())) >= 0) bad = true;
            }
            return bad;
        }
    }

    static boolean want(JSONObject cfg) { JSONObject a = cfg.optJSONObject("ads"); return a != null && a.optBoolean("phone") && !a.optBoolean("off"); }
    static Intent prepare(Context c) { try { return VpnService.prepare(c); } catch (RuntimeException e) { return null; } }
    static boolean allowed(Context c) { try { return VpnService.prepare(c) == null; } catch (RuntimeException e) { return false; } }

    /** Bir necha soniyada bir: sozlama va ruxsatga qarab yoqadi yoki o'chiradi, hisobni saqlaydi. */
    static void tick(Context c, JSONObject cfg, String today) {
        boolean on = want(cfg), ok = on && allowed(c);
        count(c, today, !on ? null : !ok ? "perm" : block == null && !loading ? "err" : "on");
        if (!ok) { AdVpn.stop(); return; }
        Set<String> s = new HashSet<>(); JSONArray a = cfg.optJSONObject("ads").optJSONArray("allow");
        for (int i = 0; a != null && i < a.length(); i++) s.add(a.optString(i));
        allow = s;
        long now = System.currentTimeMillis();
        File f = file(c);
        if (!loading && (block == null || now - f.lastModified() > 3 * 86400000L) && Math.abs(now - tried) > 60000) { loading = true; tried = now; new Thread(() -> { try { load(c, f); } finally { loading = false; } }).start(); }
        if (block != null && !AdVpn.running()) try { c.startService(new Intent(c, AdVpn.class)); } catch (RuntimeException e) { /* keyingi safar */ }
    }

    private static File file(Context c) { return new File(c.getNoBackupFilesDir(), "ads.txt"); }
    private static void load(Context c, File f) {
        if (block == null && f.exists()) try (InputStream in = new FileInputStream(f)) { use(read(in)); } catch (IOException e) { /* qaytadan yuklanadi */ }
        if (block != null && Math.abs(System.currentTimeMillis() - f.lastModified()) < 3 * 86400000L) return;
        HttpURLConnection u = null;
        try {
            u = (HttpURLConnection) new URL(BuildConfig.SITE + "downloads/ads.txt").openConnection(); u.setConnectTimeout(15000); u.setReadTimeout(30000);
            if (u.getResponseCode() != 200) return;
            String t = read(u.getInputStream());
            if (!use(t)) return;
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(t.getBytes(java.nio.charset.StandardCharsets.US_ASCII)); }
        } catch (IOException e) { /* internet yo'q: eskisi ishlayveradi */ } finally { if (u != null) u.disconnect(); }
    }
    private static boolean use(String t) { Block b = new Block(t); if (b.size() == 0 || !t.startsWith("#")) return false; block = b; return true; }
    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > 8 << 20) throw new IOException("too big"); }
        return o.toString("US-ASCII");
    }

    private static synchronized void count(Context c, String d, String s) {
        SharedPreferences p = c.getSharedPreferences("ads", 0); int n = hits.getAndSet(0), day = d.equals(p.getString("d", "")) ? p.getInt("n", 0) : 0, all = p.getInt("t", 0);
        if (n > 0) p.edit().putString("d", d).putInt("n", day + n).putInt("t", all + n).apply();
        if (s == null && all + n == 0) { stat = null; return; }
        try { stat = new JSONObject().put("d", d).put("n", day + n).put("t", all + n).put("s", s == null ? "" : s); } catch (JSONException e) { stat = null; }
    }
    static synchronized JSONObject stat() { return stat; }
}
