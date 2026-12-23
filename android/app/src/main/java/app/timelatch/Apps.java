package app.timelatch;

import android.app.AppOpsManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.PowerManager;
import android.os.Process;
import android.provider.Settings;
import android.telecom.TelecomManager;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** O'rnatilgan ilovalar, brauzerlar, hech qachon yopilmaydiganlar va berilgan ruxsatlar. */
final class Apps {
    private Apps() {}
    private static final Map<String, String> names = new HashMap<>();
    private static final Map<String, Boolean> counted = new HashMap<>();
    private static Set<String> browsers, home;
    private static long at;

    private static synchronized void refresh(Context c) {
        if (browsers != null && System.currentTimeMillis() - at < 600000 && at <= System.currentTimeMillis()) return;
        at = System.currentTimeMillis(); names.clear(); counted.clear();
        PackageManager pm = c.getPackageManager();
        Set<String> b = new HashSet<>(), h = new HashSet<>();
        for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE), PackageManager.MATCH_ALL)) b.add(r.activityInfo.packageName);
        for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_ALL)) h.add(r.activityInfo.packageName);
        h.remove("com.android.settings"); // FallbackHome
        browsers = b; home = h;
    }
    static synchronized boolean browser(Context c, String pkg) { refresh(c); return browsers.contains(pkg); }

    /** Vaqti hisoblanadigan ilova: ochiladigan belgisi bor va bosh ekran emas. */
    static synchronized boolean counted(Context c, String pkg) {
        refresh(c);
        Boolean v = counted.get(pkg);
        if (v == null) counted.put(pkg, v = !pkg.equals(c.getPackageName()) && !home.contains(pkg) && !pkg.equals("com.android.systemui") && c.getPackageManager().getLaunchIntentForPackage(pkg) != null);
        return v;
    }

    /** Hech qachon yopilmaydi: qo'ng'iroq, sozlamalar, bosh ekran, do'kon — telefon ishlatib bo'lmaydigan holga tushmasin. */
    static synchronized boolean safe(Context c, String pkg) {
        refresh(c);
        if (pkg.equals(c.getPackageName()) || home.contains(pkg) || pkg.equals("com.android.settings") || pkg.equals("com.android.systemui") || pkg.equals("com.android.phone") || pkg.equals("com.android.emergency")
            || pkg.equals("com.google.android.dialer") || pkg.equals("com.samsung.android.dialer") || pkg.equals("com.samsung.android.incallui") || pkg.contains("packageinstaller") || pkg.contains("permissioncontroller")) return true;
        TelecomManager t = (TelecomManager) c.getSystemService(Context.TELECOM_SERVICE);
        return t != null && pkg.equals(t.getDefaultDialerPackage());
    }

    static synchronized String name(Context c, String pkg) {
        String n = names.get(pkg);
        if (n == null) {
            try { PackageManager pm = c.getPackageManager(); n = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString(); } catch (PackageManager.NameNotFoundException e) { n = pkg; }
            names.put(pkg, n);
        }
        return n;
    }

    private static String cat(ApplicationInfo a) {
        if ((a.flags & ApplicationInfo.FLAG_IS_GAME) != 0) return "games";
        switch (a.category) {
            case ApplicationInfo.CATEGORY_GAME: return "games";
            case ApplicationInfo.CATEGORY_SOCIAL: return "social";
            case ApplicationInfo.CATEGORY_VIDEO: case ApplicationInfo.CATEGORY_AUDIO: return "fun";
            case ApplicationInfo.CATEGORY_PRODUCTIVITY: return "work";
            default: return "";
        }
    }

    /** Ilovalar ro'yxati (nom, turkum, kichik ikonka) — saytda limit qo'yish uchun. */
    static JSONArray list(Context c, Map<String, String> cats) throws JSONException {
        PackageManager pm = c.getPackageManager(); JSONArray out = new JSONArray(); Set<String> seen = new HashSet<>();
        for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            ApplicationInfo a = r.activityInfo.applicationInfo; String p = a.packageName;
            if (p.equals(c.getPackageName()) || !p.equals(p.toLowerCase(java.util.Locale.ROOT)) && seen.contains(p.toLowerCase(java.util.Locale.ROOT)) || !seen.add(p)) continue;
            JSONObject o = new JSONObject().put("exe", p).put("name", pm.getApplicationLabel(a).toString());
            String k = Core.CAT.get(p); if (k == null) k = cat(a);
            if (!k.isEmpty()) { o.put("cat", k); synchronized (Store.get(c)) { cats.put(p, k); } }
            String i = icon(pm, a); if (i != null) o.put("icon", i);
            out.put(o);
        }
        return out;
    }
    private static String icon(PackageManager pm, ApplicationInfo a) {
        try {
            Drawable d = pm.getApplicationIcon(a);
            for (int s : new int[]{48, 32}) {
                Bitmap b = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888); d.setBounds(0, 0, s, s); d.draw(new Canvas(b));
                ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.PNG, 100, o); b.recycle();
                String u = "data:image/png;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
                if (u.length() <= 12000) return u;
            }
        } catch (RuntimeException e) { /* ikonkasiz ham bo'ladi */ }
        return null;
    }

    // ---------- Ruxsatlar ----------
    static boolean usage(Context c) {
        AppOpsManager m = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
        return m.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName()) == AppOpsManager.MODE_ALLOWED;
    }
    static boolean overlay(Context c) { return Settings.canDrawOverlays(c); }
    static boolean notif(Context c) { return ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).areNotificationsEnabled(); }
    static boolean battery(Context c) { return ((PowerManager) c.getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(c.getPackageName()); }
    static boolean sites(Context c) {
        String s = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        return SiteService.self != null || (s != null && s.contains(c.getPackageName() + "/"));
    }
}
