package app.timelatch;

import android.content.Context;
import android.os.SystemClock;
import android.util.AtomicFile;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Telefondagi holat: token, sozlamalar, kunlik hisob, yuborilmagan hodisalar. Faqat ilovaning yopiq papkasida turadi. */
final class Store implements Core.Usage {
    static final class App { String label = ""; int sec, opens; double frac; final double[] hours = new double[24]; final int[] oh = new int[24]; }

    private static Store one;
    static synchronized Store get(Context c) { if (one == null) one = new Store(c.getApplicationContext()); return one; }

    private final AtomicFile file;
    String token = "", deviceId = "", lang = "";
    JSONObject cfg = new JSONObject();
    final Map<String, Map<String, App>> usage = new HashMap<>();
    final Map<String, String> cats = new HashMap<>();
    final Set<String> warned = new HashSet<>(), friends = new HashSet<>();
    private final Map<String, Long> breaks = new HashMap<>(), lastEvent = new HashMap<>();
    JSONArray events = new JSONArray();
    long resetSeen, appsAt, trackedTo, off, lastSync; // off — server vaqti minus tizim vaqti
    boolean clockSet; private long base, boot;
    String lastCmd = "";

    private Store(Context c) { file = new AtomicFile(new File(c.getNoBackupFilesDir(), "state.json")); load(); }

    // ---------- Ishonchli vaqt: soat o'zgartirilsa ham limit aldanmaydi ----------
    synchronized long now() { return clockSet ? base + SystemClock.elapsedRealtime() - boot : System.currentTimeMillis() + off; }
    synchronized void setClock(long server, long at) { base = server; boot = at; clockSet = true; off = now() - System.currentTimeMillis(); }
    synchronized long trusted(long wall) { return wall + (clockSet ? now() - System.currentTimeMillis() : off); }

    // ---------- Hisob ----------
    private App app(String day, String id, String label) {
        Map<String, App> d = usage.get(day);
        if (d == null) usage.put(day, d = new HashMap<>());
        App a = d.get(id);
        if (a == null) d.put(id, a = new App());
        if (label != null && !label.isEmpty()) a.label = label;
        return a;
    }

    /** Oraliq soatlar va kunlar bo'yicha bo'linadi (from/to — ishonchli vaqt, ms). */
    synchronized void add(String id, String label, long from, long to) {
        while (from < to) {
            Calendar c = Core.cal(from);
            c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
            long end = Math.min(to, c.getTimeInMillis() + 3600000L);
            if (end <= from) end = to;
            App a = app(Core.day(from), id, label);
            double s = (end - from) / 1000.0;
            a.frac += s; a.sec = (int) a.frac; a.hours[Core.cal(from).get(Calendar.HOUR_OF_DAY)] += s;
            from = end;
        }
    }
    synchronized void open(String id, String label, long at) { App a = app(Core.day(at), id, label); a.opens++; a.oh[Core.cal(at).get(Calendar.HOUR_OF_DAY)]++; }

    @Override public synchronized Map<String, Integer> day(String day) {
        Map<String, Integer> m = new HashMap<>(); Map<String, App> d = usage.get(day);
        if (d != null) for (Map.Entry<String, App> e : d.entrySet()) m.put(e.getKey(), e.getValue().sec);
        return m;
    }
    synchronized int total(long ms) { int n = 0; for (Map.Entry<String, Integer> e : day(Core.day(ms)).entrySet()) if (!Core.isSection(e.getKey())) n += e.getValue(); return n; }
    synchronized String label(String id, long ms) { Map<String, App> d = usage.get(Core.day(ms)); App a = d == null ? null : d.get(id); return a == null ? "" : a.label; }

    @Override public synchronized long breakUntil(String id) { Long v = breaks.get(id); return v == null ? 0 : v; }
    synchronized void setBreak(String id, long until) { breaks.put(id, until); }

    synchronized void prune(long ms) {
        Set<String> keep = new HashSet<>();
        for (int i = 0; i < 4; i++) keep.add(Core.day(ms - i * 86400000L));
        usage.keySet().retainAll(keep);
        for (Iterator<String> i = warned.iterator(); i.hasNext(); ) if (!keep.contains(i.next().split("\\|")[0])) i.remove();
        for (Iterator<Long> i = breaks.values().iterator(); i.hasNext(); ) if (i.next() < ms) i.remove();
    }

    synchronized JSONArray rows(long ms) throws JSONException {
        JSONArray out = new JSONArray();
        for (int i = 0; i < 3; i++) {
            String day = Core.day(ms - i * 86400000L); Map<String, App> d = usage.get(day);
            if (d == null) continue;
            for (Map.Entry<String, App> e : d.entrySet()) {
                App a = e.getValue();
                if (a.sec < 1) continue;
                JSONArray h = new JSONArray(), o = new JSONArray();
                for (int k = 0; k < 24; k++) { h.put(Math.min(3600, Math.round(a.hours[k]))); o.put(a.oh[k]); }
                out.put(new JSONObject().put("day", day).put("app", e.getKey()).put("label", a.label).put("seconds", a.sec).put("hours", h).put("opens", a.opens).put("open_hours", o));
            }
        }
        return out;
    }

    /** Bir xil hodisa daqiqasiga bir marta. */
    synchronized boolean event(String kind, String app, String label, String reason, long at) {
        Long l = lastEvent.get(kind + "|" + app);
        if (l != null && at - l < 60000 && at >= l) return false;
        lastEvent.put(kind + "|" + app, at);
        try { events.put(new JSONObject().put("kind", kind).put("app", app).put("label", label).put("reason", reason).put("at", at)); } catch (JSONException e) { return false; }
        while (events.length() > 200) events.remove(0);
        return true;
    }
    synchronized JSONArray takeEvents() { JSONArray e = events; events = new JSONArray(); return e; }
    synchronized void returnEvents(JSONArray e) { for (int i = 0; i < events.length(); i++) e.put(events.opt(i)); events = e; }

    synchronized void reset(long at) { usage.clear(); warned.clear(); events = new JSONArray(); resetSeen = at; }
    /** Akkauntdan uzilganda: qoidalar ham, hisob ham qolmaydi (telefon boshqa odamga o'tishi mumkin). */
    synchronized void unpair() { token = ""; deviceId = ""; cfg = new JSONObject(); usage.clear(); warned.clear(); friends.clear(); events = new JSONArray(); appsAt = 0; trackedTo = System.currentTimeMillis(); }

    // ---------- Fayl ----------
    synchronized void save() {
        FileOutputStream o = null;
        try {
            JSONObject u = new JSONObject();
            for (Map.Entry<String, Map<String, App>> d : usage.entrySet()) {
                JSONObject x = new JSONObject();
                for (Map.Entry<String, App> e : d.getValue().entrySet()) {
                    App a = e.getValue(); JSONArray h = new JSONArray(), oh = new JSONArray();
                    for (int k = 0; k < 24; k++) { h.put(Math.round(a.hours[k] * 10) / 10.0); oh.put(a.oh[k]); }
                    x.put(e.getKey(), new JSONObject().put("l", a.label).put("s", Math.round(a.frac * 10) / 10.0).put("h", h).put("o", a.opens).put("oh", oh));
                }
                u.put(d.getKey(), x);
            }
            JSONObject j = new JSONObject().put("token", token).put("deviceId", deviceId).put("lang", lang).put("cfg", cfg).put("usage", u).put("cats", new JSONObject(cats))
                .put("warned", new JSONArray(warned)).put("friends", new JSONArray(friends)).put("breaks", new JSONObject(breaks)).put("events", events)
                .put("resetSeen", resetSeen).put("appsAt", appsAt).put("trackedTo", trackedTo).put("off", clockSet ? now() - System.currentTimeMillis() : off).put("lastCmd", lastCmd);
            o = file.startWrite();
            o.write(j.toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(o);
        } catch (IOException | JSONException e) { if (o != null) file.failWrite(o); }
    }

    private void load() {
        try {
            JSONObject j = new JSONObject(new String(file.readFully(), StandardCharsets.UTF_8));
            token = j.optString("token"); deviceId = j.optString("deviceId"); lang = j.optString("lang"); lastCmd = j.optString("lastCmd");
            if (j.optJSONObject("cfg") != null) cfg = j.optJSONObject("cfg");
            if (j.optJSONArray("events") != null) events = j.optJSONArray("events");
            resetSeen = j.optLong("resetSeen"); appsAt = j.optLong("appsAt"); trackedTo = j.optLong("trackedTo"); off = j.optLong("off");
            strings(j.optJSONArray("warned"), warned); strings(j.optJSONArray("friends"), friends);
            JSONObject o = j.optJSONObject("cats");
            for (String k : keys(o)) cats.put(k, o.optString(k));
            o = j.optJSONObject("breaks");
            for (String k : keys(o)) breaks.put(k, o.optLong(k));
            JSONObject u = j.optJSONObject("usage");
            for (String d : keys(u)) { JSONObject x = u.optJSONObject(d);
                for (String k : keys(x)) { JSONObject v = x.optJSONObject(k); if (v == null) continue;
                    App a = app(d, k, v.optString("l")); a.frac = v.optDouble("s", 0); a.sec = (int) a.frac; a.opens = v.optInt("o");
                    JSONArray h = v.optJSONArray("h"), oh = v.optJSONArray("oh");
                    for (int i = 0; i < 24; i++) { if (h != null) a.hours[i] = h.optDouble(i, 0); if (oh != null) a.oh[i] = oh.optInt(i); } } }
        } catch (IOException | JSONException e) { /* birinchi ochilish */ }
    }
    static List<String> keys(JSONObject o) { if (o == null) return Arrays.asList(); java.util.ArrayList<String> l = new java.util.ArrayList<>(); for (Iterator<String> i = o.keys(); i.hasNext(); ) l.add(i.next()); return l; }
    private static void strings(JSONArray a, Set<String> to) { for (int i = 0; a != null && i < a.length(); i++) to.add(a.optString(i)); }
}
