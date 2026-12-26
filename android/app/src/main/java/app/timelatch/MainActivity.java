package app.timelatch;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Asosiy oyna: ichida sayt ochiladi (kompyuter dasturidagi kabi), telefonning o'zi bilan TLNative orqali gaplashadi (desk.js). */
public final class MainActivity extends Activity {
    private static volatile MainActivity self;
    private WebView web; private FrameLayout root;
    private ValueCallback<Uri[]> picker;
    private String login = ""; private boolean failed;
    /** Internet kelishi bilan sahifa o'zi ochiladi. */
    private final Runnable retry = new Runnable() { @Override public void run() {
        if (self != MainActivity.this || !failed) return;
        if (getSystemService(android.net.ConnectivityManager.class).getActiveNetwork() == null) { web.postDelayed(this, 3000); return; }
        failed = false; web.loadUrl(BuildConfig.SITE + "?src=android");
    } };
    private static volatile boolean pairing;

    static void push() { MainActivity a = self; if (a != null) a.runOnUiThread(a::state); }

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        self = this; Tr.lang = Store.get(this).lang;
        root = new FrameLayout(this); root.setBackgroundColor(0xFFFFFFFF);
        web = new WebView(this); web.setBackgroundColor(0);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, in) -> { Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED; });
        }
        bars(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " Timelatch/" + BuildConfig.VERSION_NAME);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web.addJavascriptInterface(new Bridge(), "TLNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return leave(r.getUrl()); }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) { failed = true; v.loadDataWithBaseURL(null, offline(), "text/html", "utf-8", null); web.removeCallbacks(retry); web.postDelayed(retry, 4000); } }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                try { startActivityForResult(p.createIntent(), 7); } catch (ActivityNotFoundException e) { picker = null; return false; }
                return true;
            }
        });
        web.loadUrl(BuildConfig.SITE + "?src=android");
        intent(getIntent());
    }

    private static boolean ours(String u) { return u != null && u.startsWith(BuildConfig.SITE); }
    /** Boshqa saytlar ilova ichida emas, brauzerda ochiladi. */
    private boolean leave(Uri u) {
        if (ours(u.toString())) return false;
        external(u.toString());
        return true;
    }
    private void external(String u) {
        Uri x = Uri.parse(u); String k = x.getScheme() + "";
        if (!k.equals("https") && !k.equals("mailto") && !k.equals("tg") && !(BuildConfig.DEBUG && k.equals("http"))) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, x).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { /* ochadigan ilova yo'q */ }
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); intent(i); }
    /** timelatch://login?code=… — Google orqali kirishdan qaytish (desk.html). Kod PKCE bilan himoyalangan, boshqa joyda yaramaydi. */
    private void intent(Intent i) {
        Uri u = i == null ? null : i.getData();
        if (u == null || !"timelatch".equals(u.getScheme()) || !"login".equals(u.getHost())) return;
        String c = u.getQueryParameter("code");
        if (c != null && c.matches("[\\w-]{8,200}")) { login = c; state(); }
    }
    @Override protected void onResume() {
        super.onResume(); web.onResume();
        KeepJob.plan(this); Watch.start(this);
        if (failed) { failed = false; web.loadUrl(BuildConfig.SITE + "?src=android"); } else state();
    }
    @Override protected void onPause() { web.removeCallbacks(retry); web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { if (self == this) self = null; root.removeView(web); web.destroy(); super.onDestroy(); }
    @Override public void onBackPressed() { web.evaluateJavascript("!!(window.FGDesk&&FGDesk.back&&FGDesk.back())", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
    @Override protected void onActivityResult(int q, int r, Intent d) { if (q == 7 && picker != null) { picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r, d)); picker = null; } if (q == 8) adsOn(); }
    private void adsOn() { Watch.syncSoon(this); Watch.poke(); state(); }
    @Override public void onRequestPermissionsResult(int q, String[] p, int[] r) { state(); }

    private void bars(boolean dark) {
        root.setBackgroundColor(dark ? 0xFF17110D : 0xFFFFFFFF);
        getWindow().setStatusBarColor(0); getWindow().setNavigationBarColor(0);
        if (Build.VERSION.SDK_INT < 30) { getWindow().setStatusBarColor(dark ? 0xFF17110D : 0xFFFFFFFF); getWindow().setNavigationBarColor(dark ? 0xFF17110D : 0xFFFFFFFF); }
        int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR, v = web.getSystemUiVisibility();
        web.setSystemUiVisibility(dark ? v & ~f : v | f);
    }

    // ---------- Sahifa bilan xabarlar ----------
    private final class Bridge {
        @JavascriptInterface public String info() { return "{\"v\":\"" + BuildConfig.VERSION_NAME + "\",\"os\":\"android\",\"ads\":" + Ads.HAS + "}"; }
        @JavascriptInterface public void post(String raw) { if (raw != null && raw.length() < 24 << 20) runOnUiThread(() -> { if (self == MainActivity.this && ours(web.getUrl())) onPost(raw); }); }
    }
    private void send(JSONObject o) { web.evaluateJavascript("window.FGDesk&&FGDesk.on&&FGDesk.on(" + o.toString().replace("\u2028", "").replace("\u2029", "") + ")", null); }
    private JSONObject msg(String t) { try { return new JSONObject().put("t", t); } catch (JSONException e) { return new JSONObject(); } }

    private void state() {
        if (web == null || !ours(web.getUrl())) return;
        Store st = Store.get(this);
        try {
            JSONObject p = new JSONObject().put("usage", Apps.usage(this)).put("overlay", Apps.overlay(this)).put("notif", Apps.notif(this)).put("battery", Apps.battery(this)).put("sites", Apps.sites(this));
            if (Ads.want(st.cfg)) p.put("ads", Ads.allowed(this));
            send(msg("state").put("paired", !st.token.isEmpty()).put("id", st.deviceId).put("port", 1).put("perm", p));
            if (!login.isEmpty()) { send(msg("oauth").put("code", login)); login = ""; }
        } catch (JSONException e) { /* bo'lmaydi */ }
    }

    private void onPost(String raw) {
        JSONObject m;
        try { m = new JSONObject(raw); } catch (JSONException e) { return; }
        switch (m.optString("t")) {
            case "hello": state(); break;
            case "pair": if (!Store.get(this).token.isEmpty() && !m.optBoolean("force")) state(); else pair(); break;
            case "open": external(m.optString("url")); break;
            case "save": file(m.optString("name"), m.optString("b64")); break;
            case "perm": ask(m.optString("k")); break;
            case "sync": Watch.syncSoon(this); break;
            case "theme": bars(m.optBoolean("dark")); break;
            case "share": startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, m.optString("text")), null)); break;
            default:
        }
    }

    /** Akkauntga ulash: kod so'raladi, sahifa tasdiqlaydi, foydalanuvchi hech narsa yozmaydi. */
    private void pair() {
        if (pairing) return;
        pairing = true;
        new Thread(() -> {
            boolean ok = false;
            try {
                String code = Api.call(msg("").put("action", "pair_start").put("name", Watch.deviceName())).optString("code");
                runOnUiThread(() -> { try { send(msg("code").put("code", code)); } catch (JSONException e) { /* bo'lmaydi */ } });
                for (int i = 0; i < 80 && !ok && !code.isEmpty(); i++) {
                    Thread.sleep(1000);
                    String tok = Api.call(new JSONObject().put("action", "pair_poll").put("code", code)).optString("token");
                    if (tok.isEmpty()) continue;
                    Store st = Store.get(this);
                    if (!st.token.isEmpty()) st.unpair();
                    st.token = tok; st.appsAt = 0; st.save(); ok = true;
                }
            } catch (IOException | JSONException | InterruptedException e) { /* pastda aytiladi */ }
            if (ok) Watch.sync(this);
            pairing = false; boolean done = ok;
            runOnUiThread(() -> { if (done) { Watch.start(this); state(); } else send(msg("pairfail")); });
        }).start();
    }

    // ---------- Ruxsatlar: har biridan oldin nima uchun kerakligi aytiladi ----------
    private void ask(String k) {
        switch (k) {
            case "usage": explain("d_usage", () -> go(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:" + getPackageName())), new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))); break;
            case "sites": explain("d_site", () -> go(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS), null)); break;
            case "overlay": explain("d_over", () -> go(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())), new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION))); break;
            case "notif":
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED && !getPreferences(0).getBoolean("askedNotif", false)) { getPreferences(0).edit().putBoolean("askedNotif", true).apply(); requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 5); }
                else go(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()), null);
                break;
            case "ads": explain("d_ads", () -> { Intent i = Ads.prepare(this); if (i == null) adsOn(); else try { startActivityForResult(i, 8); } catch (RuntimeException e) { /* bu telefonda VPN yo'q */ } }); break;
            case "battery": go(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())), new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); break;
            default:
        }
    }
    private void explain(String k, Runnable yes) {
        new AlertDialog.Builder(this).setTitle(Tr.g(k + "_t")).setMessage(Tr.g(k + "_b")).setPositiveButton(Tr.g("agree"), (d, w) -> yes.run()).setNegativeButton(Tr.g("no"), null).show();
    }
    private void go(Intent a, Intent b) { try { startActivity(a); } catch (RuntimeException e) { if (b != null) try { startActivity(b); } catch (RuntimeException x) { /* bu telefonda yo'q */ } } }

    // ---------- Fayl va oflayn sahifa ----------
    private void file(String name, String b64) {
        String n = name.replaceAll("[^\\p{L}\\p{N}._ -]+", "-").replaceAll("^[. ]+", ""), e = n.toLowerCase(java.util.Locale.ROOT);
        String type = e.endsWith(".csv") ? "text/csv" : e.endsWith(".json") ? "application/json" : e.endsWith(".png") ? "image/png" : null;
        try {
            if (type == null) throw new IOException(n);
            byte[] d = Base64.decode(b64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.DISPLAY_NAME, n); v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) throw new IOException(n);
                try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(d); }
            } else try (OutputStream o = new FileOutputStream(new File(getExternalFilesDir(null), n))) { o.write(d); }
            send(msg("saved").put("name", n));
        } catch (IOException | RuntimeException | JSONException x) { send(msg("savefail")); }
    }
    private String offline() {
        return "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><body style='margin:0;min-height:100vh;display:grid;place-items:center;background:#fff;color:#2C1D12;font:17px system-ui,sans-serif;text-align:center'><div style='padding:24px'><h2 style='margin:0 0 8px'>"
            + Tr.g("off_t") + "</h2><p style='margin:0 0 22px;color:#6b5647'>" + Tr.g("off_b") + "</p><a href='" + BuildConfig.SITE + "?src=android' style='display:inline-block;border-radius:12px;background:#6F4323;color:#fff;font-weight:600;text-decoration:none;padding:14px 26px'>" + Tr.g("off_r") + "</a></div>";
    }
}
