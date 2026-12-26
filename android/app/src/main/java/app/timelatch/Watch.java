package app.timelatch;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.app.KeyguardManager;
import android.provider.Browser;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Doimiy xizmat: ekran yoniq paytda har soniya faol ilova vaqtini hisoblaydi, limit tugasa yopadi, server bilan sinxronlaydi. */
public final class Watch extends Service {
    private static volatile Watch self;
    static final String VERSION = "android-" + BuildConfig.VERSION_NAME;
    private static final int NOTE = 1;

    private HandlerThread thread, netThread;
    private Handler h, net;
    private Store st;
    private final Tracker tr = new Tracker();
    private UsageStatsManager usm;
    private long lastEv, clip, wall, boot, savedAt, syncAt, noteAt, blockAt;
    private String lastId = "", noteText = "";
    private final Map<String, Long> lastSeen = new HashMap<>(), session = new HashMap<>(), notes = new HashMap<>();
    static final Map<String, Long> grants = java.util.Collections.synchronizedMap(new HashMap<>()); // "ha, ochilsin" deyilganlar
    private final Map<String, long[]> streak = new HashMap<>(); // majburiy tanaffus: {boshlandi, oxirgi}
    private long eyeStart, eyeLast;
    private Core.Pomo pomo = new Core.Pomo();
    private boolean ready;

    // ---------- Boshqarish ----------
    static void start(Context c) {
        if (Store.get(c).token.isEmpty()) return;
        try { c.startForegroundService(new Intent(c, Watch.class)); } catch (RuntimeException e) { /* fonda ruxsat yo'q: KeepJob yoki ilova ochilganda ishga tushadi */ }
    }
    static void poke() { Watch w = self; if (w != null) { w.h.removeCallbacks(w.loop); w.h.post(w.loop); } }
    static void syncSoon(Context c) { Watch w = self; if (w != null) w.net.post(() -> sync(w)); else start(c); }
    static void permsChanged(Context c) { start(c); MainActivity.push(); }
    static boolean running() { return self != null; }

    private final Runnable loop = new Runnable() {
        @Override public void run() {
            h.removeCallbacks(this);
            boolean on = ((PowerManager) getSystemService(POWER_SERVICE)).isInteractive();
            try { tick(on); } catch (RuntimeException e) { android.util.Log.e("Timelatch", "tick", e); }
            if (on) h.postDelayed(this, 1000);
        }
    };
    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            poke();
            if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) net.post(() -> sync(Watch.this));
        }
    };

    @android.annotation.SuppressLint("ForegroundServiceType") // turi asosiy manifestda bor, lint uni variant manifestidan qidiradi
    @Override public void onCreate() {
        super.onCreate();
        st = Store.get(this); Tr.lang = st.lang; usm = (UsageStatsManager) getSystemService(USAGE_STATS_SERVICE);
        channels(this);
        Notification n = running(Tr.g("run_b"));
        if (Build.VERSION.SDK_INT >= 34) startForeground(NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(NOTE, n);
        thread = new HandlerThread("watch"); thread.start(); h = new Handler(thread.getLooper());
        netThread = new HandlerThread("net"); netThread.start(); net = new Handler(netThread.getLooper());
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON); f.addAction(Intent.ACTION_SCREEN_OFF); f.addAction(Intent.ACTION_USER_PRESENT);
        registerReceiver(screen, f);
        self = this;
        h.post(loop);
    }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (st.token.isEmpty()) { stopForeground(true); stopSelf(); return START_NOT_STICKY; }
        poke(); syncAt = 0;
        return START_STICKY;
    }
    @Override public void onDestroy() {
        self = null; Ads.tick(this, new JSONObject(), Core.day(st.now())); // reklama bloki ham to'xtaydi
        unregisterReceiver(screen); h.removeCallbacksAndMessages(null); thread.quitSafely(); netThread.quitSafely(); st.save();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i) { return null; }

    // ---------- Har soniya ----------
    private void tick(boolean on) {
        long now = System.currentTimeMillis(), up = SystemClock.elapsedRealtime();
        boolean perm = Apps.usage(this);
        if (perm) {
            if (!ready) { begin(now); ready = true; }
            else if (Math.abs((now - wall) - (up - boot)) > 5000) { tr.at = lastEv = now; clip = Math.min(clip, now); } // telefon soati o'zgartirildi
            wall = now; boot = up;
            pump(now, on);
        }
        long t = st.now();
        if (perm && on && tr.active()) { enforce(tr.cur, t); extras(t); }
        pomoTick(t);
        if (up - savedAt > 30000 || !on) { savedAt = up; st.prune(t); st.save(); Widget.update(this); }
        if (up - noteAt > 5000) { noteAt = up; status(t, perm); if (Ads.HAS) Ads.tick(this, st.cfg, Core.day(t)); }
        if (syncAt == 0 || up - syncAt > 60000) { syncAt = up; net.post(() -> sync(this)); }
    }

    /** Xizmat to'xtab turgan vaqt ham tizim jurnalidan tiklanadi; birinchi marta — bugun yarim tundan beri. */
    private void begin(long now) {
        long from = st.trackedTo;
        if (from <= 0 || from > now) { java.util.Calendar c = Core.cal(now); c.set(java.util.Calendar.HOUR_OF_DAY, 0); c.set(java.util.Calendar.MINUTE, 0); c.set(java.util.Calendar.SECOND, 0); from = from > now ? now : c.getTimeInMillis(); }
        clip = Math.max(from, now - 3 * 86400000L);
        tr.at = lastEv = clip - 6 * 3600000L; // oldingi holat (qaysi ilova ochiq edi) shu yerdan aniqlanadi
        wall = now; boot = SystemClock.elapsedRealtime();
    }

    private boolean live;
    private final Tracker.Sink sink = (pkg, from, to) -> { from = Math.max(from, clip); if (from < to) count(pkg, st.trusted(from), st.trusted(to)); };

    private void pump(long now, boolean on) {
        UsageEvents ev = usm.queryEvents(lastEv + 1, now + 1000);
        UsageEvents.Event e = new UsageEvents.Event();
        live = false;
        while (ev != null && ev.hasNextEvent()) {
            ev.getNextEvent(e);
            int k = e.getEventType();
            if (k == Tracker.RESUMED || k == Tracker.PAUSED || (k >= 15 && k <= 18) || k == Tracker.SHUTDOWN || k == Tracker.STARTUP) tr.event(k, e.getPackageName(), e.getTimeStamp(), sink);
            lastEv = Math.max(lastEv, e.getTimeStamp());
        }
        // Jurnalda kechikish yoki kamchilik bo'lsa ham, hozirgi holat tizimdan so'raladi
        live = true;
        tr.advance(now, sink);
        tr.screen = on; tr.locked = ((KeyguardManager) getSystemService(KEYGUARD_SERVICE)).isKeyguardLocked();
        st.trackedTo = tr.at;
    }

    /** Hisob qaysi nomga yoziladi: brauzerda — sayt, aks holda ilova. */
    private String idOf(String pkg) {
        if (!live) return pkg;
        Sites.Page p = SiteService.page(pkg);
        if (p == null || p.key.isEmpty()) return pkg;
        if (p.key.contains(".") && ruled(pkg)) return pkg; // brauzerning o'ziga limit qo'yilgan: notanish saytlar uning hisobida qoladi
        return p.key;
    }
    private boolean ruled(String pkg) {
        JSONArray a = st.cfg.optJSONArray("rules");
        for (int i = 0; a != null && i < a.length(); i++) { JSONObject r = a.optJSONObject(i); if (r != null && r.optBoolean("on") && Core.matches(st.cfg, st.cats, r.optString("app"), pkg)) return true; }
        return false;
    }

    private void count(String pkg, long from, long to) {
        if (!st.cfg.optBoolean("track", true) || !Apps.counted(this, pkg)) return;
        String id = idOf(pkg), label = id.equals(pkg) ? Apps.name(this, pkg) : SiteService.page(pkg) == null ? "" : SiteService.page(pkg).label;
        st.add(id, label, from, to);
        String sec = section(pkg);
        if (live && !sec.isEmpty()) st.add(sec, "", from, to);
        Long seen = lastSeen.get(id);
        if (!id.equals(lastId) && (seen == null || from - seen > 30000)) st.open(id, label, from);
        if (seen == null || from - seen > 60000) session.put(id, from);
        lastId = id; lastSeen.put(id, to);
    }
    private static String section(String pkg) {
        Sites.Page p = SiteService.page(pkg); String[] s = p == null ? null : Sites.section(p);
        return s != null ? p.key + "#" + s[0] : SiteService.section(pkg);
    }

    // ---------- Bloklash ----------
    private void enforce(String pkg, long t) {
        if (Apps.safe(this, pkg)) return;
        JSONObject cfg = st.cfg; boolean br = Apps.browser(this, pkg);
        Sites.Page p = br ? SiteService.page(pkg) : null;
        if (p != null && !p.key.isEmpty()) {
            String kw = Core.keyword(cfg, p.url);
            if (!kw.isEmpty()) { closeSite(pkg, "kw:" + kw, "«" + kw + "»", "keyword", Tr.g("r_keyword"), 0, t); return; }
            if (cfg.optBoolean("adult") && Sites.adult(p.host)) { closeSite(pkg, "adult", p.host, "adult", Tr.g("r_adult"), 0, t); return; }
            Core.Verdict v = Core.check(cfg, st.cats, st, st.deviceId, p.key, pkg, t);
            if (v != null) { closeSite(pkg, p.key, p.label, v.reason, reason(v, t), Core.opensAt(cfg, v, st, t), t); return; }
        }
        // Shorts, Reels va boshqa bo'limlar
        String sec = section(pkg), opt = p != null && Sites.section(p) != null ? Sites.section(p)[1] : sec.equals("site:youtube#shorts") ? "yt_shorts" : sec.isEmpty() ? "" : "ig_reels";
        JSONObject in = cfg.optJSONObject("inSite"), lim = cfg.optJSONObject("inSiteLim");
        if (!sec.isEmpty() && in != null && in.optBoolean(opt)) {
            int m = lim == null ? 0 : lim.optInt(opt);
            if (m <= 0 || Core.used(cfg, st.cats, st, sec, t) >= m * 60) {
                if (p != null) { SiteService.forget(); browse(pkg, "https://" + p.host + "/"); }
                else if (SiteService.back()) h.post(() -> android.widget.Toast.makeText(this, Tr.g("r_section"), android.widget.Toast.LENGTH_SHORT).show());
                return;
            }
        }
        if (!br && !Apps.counted(this, pkg)) return;
        String name = Apps.name(this, pkg);
        Core.Verdict v = Core.check(cfg, st.cats, st, st.deviceId, pkg, br ? pkg : null, t);
        String id = idOf(pkg);
        if (v == null) {
            int m = Core.sessionLimit(cfg, st.cats, st.deviceId, id, t); Long s = session.get(id);
            if (m > 0 && s != null && t - s >= m * 60000L) v = new Core.Verdict("session", null);
        }
        if (v != null) {
            if (!show(pkg, name, reason(v, t), Core.opensAt(cfg, v, st, t), null)) return;
            event("block", pkg, name, v.reason, t); return;
        }
        if (Core.mindful(cfg, st.cats, id)) {
            Long g = grants.get(id);
            if (g == null || g < t) show(pkg, id.equals(pkg) || p == null ? name : p.label, "", 0, id);
        }
    }

    private boolean show(String pkg, String name, String why, long opens, String mind) {
        long up = SystemClock.uptimeMillis();
        if (up - blockAt < 1200) return false;
        blockAt = up;
        Intent i = new Intent(this, BlockActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION)
            .putExtra("name", name).putExtra("why", why).putExtra("opens", opens).putExtra("mind", mind).putExtra("pkg", pkg)
            .putExtra("sec", clamp(st.cfg.optInt("mindfulSec"), 60, 10)).putExtra("min", clamp(st.cfg.optInt("mindfulMin"), 240, 15));
        Context c = SiteService.self != null ? SiteService.self : this;
        if (!Apps.overlay(this) && SiteService.self == null) { note("!perm", Tr.g("closed", name), Tr.g("run_perm")); return false; }
        c.startActivity(i);
        return true;
    }
    private static int clamp(int v, int max, int def) { return v <= 0 || v > max ? def : v; }

    /** Bloklangan sayt o'rnida shu tabning o'zida tushuntirish sahifasi ochiladi — brauzer ishlayveradi. */
    private void closeSite(String pkg, String key, String label, String code, String why, long opens, long t) {
        long up = SystemClock.uptimeMillis();
        if (up - blockAt < 1200) return;
        blockAt = up; SiteService.forget();
        browse(pkg, BuildConfig.SITE + "stop.html#n=" + Uri.encode(label) + "&r=" + Uri.encode(why) + (opens > 0 ? "&o=" + Uri.encode(BlockActivity.when(opens, t)) : "") + "&l=" + Tr.cur());
        event("site_block", key, label, code, t);
    }
    private void browse(String pkg, String url) {
        Context c = SiteService.self != null ? SiteService.self : this;
        try { c.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(pkg).putExtra(Browser.EXTRA_APPLICATION_ID, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (RuntimeException e) { SiteService.back(); }
    }
    private void event(String kind, String app, String label, String reason, long t) { if (st.event(kind, app, label, reason, t)) net.postDelayed(() -> sync(this), 4000); }

    static String reason(Core.Verdict v, long t) {
        JSONObject r = v.rule == null ? new JSONObject() : v.rule;
        switch (v.reason) {
            case "schedule": return Tr.g("r_schedule", r.optString("from") + "–" + r.optString("to"));
            case "daily": return Tr.g("r_daily", Tr.dur(Core.minutes(r, t) * 60));
            case "mode": return Tr.g("r_mode", r.optString("name"));
            default: return Tr.has("r_" + v.reason) ? Tr.g("r_" + v.reason) : Tr.g("r_blocked");
        }
    }

    // ---------- Eslatmalar ----------
    private void extras(long t) {
        JSONObject cfg = st.cfg; String id = idOf(tr.cur);
        for (Core.Warn w : Core.warns(cfg, st.cats, st, st.deviceId, st.warned, t)) {
            String app = w.rule.optString("app"), l = w.rule.optString("label", app); if (l.isEmpty()) l = app;
            if (w.pct > 0) note("warn:" + app, Tr.g("warn_p", l, w.pct + "%"), Tr.g("warn_l", Tr.dur(w.left))); else note("warn:" + app, Tr.g("warn_t", l, Tr.dur(w.left)), Tr.g("warn_b"));
            event("warn", app, l, w.pct > 0 ? "p" + w.pct : "daily", t);
        }
        JSONArray a = cfg.optJSONArray("rules");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject r = a.optJSONObject(i);
            if (r == null || !"break".equals(r.optString("kind")) || !r.optBoolean("on") || r.optInt("minutes") <= 0 || r.optInt("break") <= 0 || Core.day(t).equals(r.optString("skip")) || !Core.forDevice(r, st.deviceId) || !Core.matches(cfg, st.cats, r.optString("app"), id)) continue;
            String k = r.optString("id"); long[] b = streak.get(k);
            if (st.breakUntil(k) > t) continue;
            if (b == null || t - b[1] > 120000) streak.put(k, b = new long[]{t, t});
            b[1] = t;
            if (t - b[0] >= r.optInt("minutes") * 60000L) { st.setBreak(k, t + r.optInt("break") * 60000L); streak.remove(k); note("!break:" + k, Tr.g("break_t", r.optString("label")), Tr.g("break_b", "" + r.optInt("break"))); }
        }
        if (cfg.optBoolean("eye")) {
            if (t - eyeLast > 120000) eyeStart = t;
            eyeLast = t;
            if (t - eyeStart >= 20 * 60000L) { eyeStart = t; note("!eye", Tr.g("eye_t"), Tr.g("eye_b")); }
        }
    }
    private void pomoTick(long t) {
        Core.Pomo p = Core.pomo(st.cfg, t), o = pomo; pomo = p;
        if (p.same(o) || (!p.on && !o.on)) return;
        String m = "" + (p.end - t + 59999) / 60000;
        JSONObject c = st.cfg.optJSONObject("pomo");
        if (p.on && p.work) note("!pomo", Tr.g("pomo_w", m), Tr.g("pomo_r", "" + p.round, "" + (c == null ? 0 : c.optInt("rounds"))));
        else if (p.on) note("!pomo", Tr.g("pomo_b", m), Tr.g("pomo_bb"));
        else if (c != null && t >= o.end) note("!pomo", Tr.g("pomo_e"), "");
    }

    static void channels(Context c) {
        NotificationManager m = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel r = new NotificationChannel("run", Tr.g("ch_run"), NotificationManager.IMPORTANCE_MIN); r.setShowBadge(false);
        m.createNotificationChannel(r);
        m.createNotificationChannel(new NotificationChannel("alert", Tr.g("ch_alert"), NotificationManager.IMPORTANCE_HIGH));
    }
    private PendingIntent openApp() { return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
    private Notification running(String text) {
        return new Notification.Builder(this, "run").setSmallIcon(R.drawable.ic_note).setColor(0xFF85552F).setContentTitle(text).setOngoing(true).setShowWhen(false).setContentIntent(openApp()).build();
    }
    private void status(long t, boolean perm) {
        String s; long end = st.cfg.optLong("focusUntil");
        if (end <= t && pomo.on && pomo.work) end = pomo.end;
        if (!perm || (!Apps.overlay(this) && SiteService.self == null)) s = Tr.g("run_perm");
        else if (end > t) s = Tr.g("run_focus", Tr.dur((int) ((end - t + 59999) / 60000 * 60)));
        else s = Tr.g("run_t", Tr.dur(st.total(t)));
        if (s.equals(noteText)) return;
        noteText = s;
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(NOTE, running(s));
    }
    private void note(String key, String title, String body) {
        JSONObject c = st.cfg; long t = st.now();
        if (!c.optBoolean("notif", true) && !key.startsWith("!")) return;
        if (key.startsWith("warn:") && !c.optBoolean("notifWarn", true)) return;
        if (Core.quiet(c, t) && !key.equals("!perm")) return;
        Long l = notes.get(key);
        if (l != null && t - l < 45000 && t >= l) return;
        notes.put(key, t);
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(key.hashCode(), new Notification.Builder(this, "alert").setSmallIcon(R.drawable.ic_note).setColor(0xFF85552F)
            .setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body)).setAutoCancel(true).setContentIntent(openApp()).build());
    }

    // ---------- Sinxronlash ----------
    private static final Object NET = new Object();
    static String deviceName() {
        String m = Build.MANUFACTURER, d = Build.MODEL;
        if (!d.toLowerCase(java.util.Locale.ROOT).startsWith(m.toLowerCase(java.util.Locale.ROOT))) d = m + " " + d;
        d = d.isEmpty() ? "phone" : Character.toUpperCase(d.charAt(0)) + d.substring(1);
        return "Android · " + (d.length() > 48 ? d.substring(0, 48) : d);
    }
    static void sync(Context c) {
        synchronized (NET) {
            Store st = Store.get(c);
            if (st.token.isEmpty()) return;
            JSONArray ev = st.takeEvents(); long now = System.currentTimeMillis(); boolean list = now - st.appsAt > 6 * 3600000L || now < st.appsAt;
            try {
                JSONObject b = new JSONObject().put("action", "sync").put("token", st.token).put("version", VERSION).put("name", deviceName()).put("usage", st.rows(st.now()))
                    .put("reset_seen", st.resetSeen).put("today", Core.day(st.now()));
                if (ev.length() > 0) b.put("events", ev);
                if (Ads.stat() != null) b.put("ads", Ads.stat());
                if (list) b.put("apps", Apps.list(c, st.cats));
                long sent = SystemClock.elapsedRealtime();
                JSONObject r = Api.call(b); long got = SystemClock.elapsedRealtime();
                if (r.optLong("now") > 0) st.setClock(r.optLong("now") + (got - sent) / 2, got);
                if (list) st.appsAt = now;
                JSONObject cfg = r.optJSONObject("config"), dev = r.optJSONObject("device");
                if (cfg == null) cfg = new JSONObject();
                if (cfg.optLong("statsResetAt") > st.resetSeen) st.reset(cfg.optLong("statsResetAt"));
                st.cfg = cfg; st.lastSync = now;
                if (dev != null) st.deviceId = dev.optString("id", st.deviceId);
                String l = cfg.optString("lang"); if (l.equals("uz") || l.equals("en") || l.equals("ru")) { st.lang = l; Tr.lang = l; }
                friends(c, st, r.optJSONArray("friend_reqs"));
                st.save();
                poke();
            } catch (Api.Http e) {
                st.returnEvents(ev);
                if (e.code == 401) { st.unpair(); st.save(); c.stopService(new Intent(c, Watch.class)); MainActivity.push(); Widget.update(c); } // saytda "Uzish" bosildi
            } catch (IOException | JSONException e) { st.returnEvents(ev); }
        }
    }
    private static void friends(Context c, Store st, JSONArray a) {
        Set<String> ids = new HashSet<>();
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject f = a.optJSONObject(i); if (f == null) continue;
            String id = f.optString("id"); ids.add(id);
            Watch w = self;
            if (!st.friends.contains(id) && w != null) w.note("!friend:" + id, Tr.g("friend_t", f.optString("name")), Tr.g("friend_b"));
        }
        st.friends.clear(); st.friends.addAll(ids);
    }
}
