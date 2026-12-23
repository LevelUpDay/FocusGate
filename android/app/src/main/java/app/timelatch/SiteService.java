package app.timelatch;

import android.accessibilityservice.AccessibilityService;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Ixtiyoriy xizmat: brauzerning manzil qatoridan sayt nomi olinadi, YouTube va Instagram'da Shorts/Reels ochilgani bilinadi.
 * Faqat accessibility.xml dagi ilovalar ko'rinadi. Sahifa matni, parol va yozishmalar o'qilmaydi; to'liq manzil saqlanmaydi va yuborilmaydi.
 */
public final class SiteService extends AccessibilityService {
    static volatile SiteService self;
    private static volatile String pkg = "";
    private static volatile Sites.Page page;
    private static volatile String appSection = ""; // "site:youtube#shorts"
    private static volatile long backAt;

    private static final Map<String, String[]> BARS = new HashMap<>();
    static {
        String[] chromium = {"url_bar"};
        for (String p : new String[]{"com.android.chrome", "com.chrome.beta", "com.brave.browser", "com.microsoft.emmx", "com.vivaldi.browser", "com.kiwibrowser.browser"}) BARS.put(p, chromium);
        BARS.put("com.opera.browser", new String[]{"url_field", "url_bar"});
        BARS.put("com.opera.mini.native", new String[]{"url_field"});
        BARS.put("com.sec.android.app.sbrowser", new String[]{"location_bar_edit_text", "custom_tab_toolbar_url_bar_text"});
        BARS.put("org.mozilla.firefox", new String[]{"mozac_browser_toolbar_url_view", "url_bar_title", "ADDRESSBAR_URL_BOX"});
        BARS.put("com.yandex.browser", new String[]{"bro_omnibar_address_title_text", "bro_omnibox_collapsed_title"});
        BARS.put("com.duckduckgo.mobile.android", new String[]{"omnibarTextInput"});
        BARS.put("com.mi.globalbrowser", new String[]{"url", "address_bar_text"});
    }
    static final String YT = "com.google.android.youtube", IG = "com.instagram.android";

    private final Handler h = new Handler(Looper.getMainLooper());
    private String next = ""; private boolean queued; private long done;
    private final Runnable read = new Runnable() { @Override public void run() { queued = false; done = SystemClock.uptimeMillis(); try { read(next); } catch (RuntimeException e) { /* oyna yopilib ulgurgan */ } } };

    /** Shu brauzerda ochiq sahifa (noma'lum bo'lsa — null). */
    static Sites.Page page(String p) { return self != null && p.equals(pkg) ? page : null; }
    static String section(String p) { return self != null && p.equals(pkg) ? appSection : ""; }

    @Override protected void onServiceConnected() { self = this; Watch.permsChanged(this); }
    @Override public void onInterrupt() {}
    @Override public void onDestroy() { self = null; pkg = ""; page = null; appSection = ""; super.onDestroy(); }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        CharSequence p = e.getPackageName();
        if (p == null || (!BARS.containsKey(p.toString()) && !YT.contentEquals(p) && !IG.contentEquals(p))) return;
        next = p.toString();
        if (queued) return;
        queued = true;
        h.postDelayed(read, Math.max(60, 400 - (SystemClock.uptimeMillis() - done)));
    }

    private void read(String p) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || root.getPackageName() == null || !p.contentEquals(root.getPackageName())) return;
        if (!p.equals(pkg)) { page = null; appSection = ""; pkg = p; }
        if (p.equals(YT)) { appSection = seen(root, YT, "reel_recycler") || seen(root, YT, "reel_player_page_container") ? "site:youtube#shorts" : ""; Watch.poke(); return; }
        if (p.equals(IG)) { appSection = seen(root, IG, "clips_viewer_view_pager") ? "site:instagram#reels" : ""; Watch.poke(); return; }
        for (String id : BARS.get(p)) {
            List<AccessibilityNodeInfo> l = root.findAccessibilityNodeInfosByViewId(id.startsWith("ADDRESS") ? id : p + ":id/" + id);
            if (l == null || l.isEmpty()) continue;
            AccessibilityNodeInfo n = l.get(0);
            if (n.isFocused()) return; // foydalanuvchi yozmoqda
            CharSequence t = n.getText();
            if ((t == null || t.length() == 0) && n.getContentDescription() != null) t = n.getContentDescription().toString().trim().split("\\s")[0];
            if (t == null) return;
            page = Sites.parse(t.toString(), Store.get(this).cfg);
            Watch.poke();
            return;
        }
        // Manzil qatori yashirin (sahifa pastga surilgan yoki video to'liq ekranda) — oxirgi sayt o'zgarmaydi
    }

    private static boolean seen(AccessibilityNodeInfo root, String p, String id) {
        List<AccessibilityNodeInfo> l = root.findAccessibilityNodeInfosByViewId(p + ":id/" + id);
        if (l != null) for (AccessibilityNodeInfo n : l) if (n.isVisibleToUser()) return true;
        return false;
    }

    static boolean back() {
        SiteService s = self; long now = SystemClock.uptimeMillis();
        if (s == null || now - backAt < 1500) return false;
        backAt = now; appSection = "";
        return s.performGlobalAction(GLOBAL_ACTION_BACK);
    }
    /** Blok sahifasi ochilgach eski manzil bilan qayta yopib yubormaslik uchun. */
    static void forget() { page = null; }
}
