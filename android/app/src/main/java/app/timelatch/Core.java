package app.timelatch;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Qoidalar: kompyuterdagi agent/core.go va extension/rules.js bilan bir xil mantiq (Android'ga bog'liq emas, CoreTest tekshiradi).
 * Farqi: sayt yoki kompyuter dasturiga qo'yilgan limit telefondagi o'sha ilovaga ham tegishli (ALIAS).
 */
final class Core {
    private Core() {}

    static final class Verdict {
        final String reason; final JSONObject rule;
        Verdict(String reason, JSONObject rule) { this.reason = reason; this.rule = rule; }
    }

    static final class Pomo {
        boolean on, work; int round; long end;
        boolean same(Pomo o) { return on == o.on && work == o.work && round == o.round && end == o.end; }
    }

    static final class Warn { JSONObject rule; int pct, left; }

    /** Telefondagi ilova → o'sha xizmatning sayti va kompyuter dasturi. focusgate.js → PHONE_ALIAS bilan bir xil. */
    static final Map<String, String[]> ALIAS = new HashMap<>();
    static {
        String[] a = {
            "com.google.android.youtube=site:youtube", "com.instagram.android=site:instagram instagram.exe", "com.instagram.lite=site:instagram instagram.exe",
            "com.zhiliaoapp.musically=site:tiktok tiktok.exe", "com.ss.android.ugc.trill=site:tiktok tiktok.exe", "com.zhiliaoapp.musically.go=site:tiktok tiktok.exe",
            "com.facebook.katana=site:facebook", "com.facebook.lite=site:facebook", "com.twitter.android=site:x site:twitter",
            "com.reddit.frontpage=site:reddit", "tv.twitch.android.app=site:twitch", "com.netflix.mediaclient=site:netflix netflix.exe",
            "com.vkontakte.android=site:vk", "org.telegram.messenger=site:telegram telegram.exe", "org.telegram.messenger.web=site:telegram telegram.exe",
            "org.thunderdog.challegram=site:telegram telegram.exe", "com.discord=site:discord discord.exe", "com.pinterest=site:pinterest",
            "ru.kinopoisk=site:kinopoisk", "com.roblox.client=site:roblox robloxplayerbeta.exe", "com.whatsapp=site:web.whatsapp.com whatsapp.exe",
            "com.viber.voip=viber.exe", "com.spotify.music=site:spotify.com spotify.exe", "com.snapchat.android=site:snapchat.com",
            "com.linkedin.android=site:linkedin.com", "com.instagram.barcelona=site:threads.net", "com.duolingo=site:duolingo",
            "com.openai.chatgpt=site:chatgpt.com", "com.facebook.orca=messenger.exe", "org.thoughtcrime.securesms=signal.exe"
        };
        for (String s : a) { String[] p = s.split("=", 2); ALIAS.put(p[0], p[1].split(" ")); }
    }

    static final Map<String, String> CAT = new HashMap<>();
    static {
        String[] a = {
            "social=com.instagram.android com.instagram.lite com.zhiliaoapp.musically com.ss.android.ugc.trill com.facebook.katana com.facebook.lite com.twitter.android com.reddit.frontpage com.vkontakte.android org.telegram.messenger org.telegram.messenger.web org.thunderdog.challegram com.discord com.pinterest com.whatsapp com.whatsapp.w4b com.viber.voip com.snapchat.android com.linkedin.android com.instagram.barcelona com.facebook.orca org.thoughtcrime.securesms com.skype.raider com.imo.android.imoim site:instagram site:tiktok site:facebook site:x site:twitter site:vk site:telegram site:discord site:reddit site:pinterest",
            "fun=com.google.android.youtube com.google.android.apps.youtube.music tv.twitch.android.app com.netflix.mediaclient com.spotify.music ru.kinopoisk org.videolan.vlc com.mxtech.videoplayer.ad site:youtube site:netflix site:twitch site:kinopoisk",
            "games=com.roblox.client com.mojang.minecraftpe com.supercell.clashofclans com.supercell.brawlstars com.supercell.clashroyale com.tencent.ig com.dts.freefireth com.mobile.legends com.kiloo.subwaysurf site:roblox",
            "study=com.duolingo com.ichi2.anki org.coursera.android com.udemy.android org.khanacademy.android site:coursera site:udemy site:khanacademy site:duolingo",
            "work=com.google.android.gm com.google.android.apps.docs com.google.android.apps.docs.editors.docs com.google.android.apps.docs.editors.sheets com.google.android.calendar com.slack us.zoom.videomeetings com.microsoft.teams com.microsoft.office.outlook com.microsoft.office.officehubrow notion.id com.openai.chatgpt com.anthropic.claude",
            "web=com.android.chrome org.mozilla.firefox com.sec.android.app.sbrowser com.opera.browser com.opera.mini.native com.brave.browser com.microsoft.emmx com.yandex.browser com.duckduckgo.mobile.android com.vivaldi.browser com.mi.globalbrowser"
        };
        for (String s : a) { String[] p = s.split("=", 2); for (String k : p[1].split(" ")) CAT.put(k, p[0]); }
    }

    static boolean isSection(String app) { return app.indexOf('#') >= 0; }

    static String cat(JSONObject cfg, Map<String, String> found, String app) {
        JSONObject c = cfg.optJSONObject("cats");
        String v = c == null ? "" : c.optString(app, "");
        if (!v.isEmpty()) return v;
        v = CAT.get(app);
        if (v != null) return v;
        v = found == null ? null : found.get(app);
        if (v != null) return v;
        return app.startsWith("site:") ? "web" : "other";
    }

    /** Qoidadagi nishon (ilova, sayt yoki "cat:…") shu ilovaga tegishlimi. */
    static boolean matches(JSONObject cfg, Map<String, String> found, String target, String app) {
        if (target == null || target.isEmpty() || isSection(app)) return false;
        if (target.equalsIgnoreCase(app)) return true;
        if (target.startsWith("cat:")) return cat(cfg, found, app).equals(target.substring(4));
        String[] al = ALIAS.get(app);
        if (al != null) for (String x : al) if (x.equals(target)) return true;
        return false;
    }

    // ---------- Vaqt ----------
    static int hm(String s) {
        try { String[] p = s.split(":"); return Integer.parseInt(p[0].trim()) * 60 + Integer.parseInt(p[1].trim().substring(0, 2)); } catch (RuntimeException e) { return 0; }
    }
    static String two(int n) { return n < 10 ? "0" + n : "" + n; }
    static Calendar cal(long ms) { Calendar c = Calendar.getInstance(); c.setTimeInMillis(ms); return c; }
    static String day(long ms) { Calendar c = cal(ms); return c.get(Calendar.YEAR) + "-" + two(c.get(Calendar.MONTH) + 1) + "-" + two(c.get(Calendar.DAY_OF_MONTH)); }
    static int weekday(Calendar c) { int d = c.get(Calendar.DAY_OF_WEEK) - 1; return d == 0 ? 7 : d; }

    static boolean window(JSONArray days, String from, String to, long ms) {
        Calendar c = cal(ms);
        if (days != null && days.length() > 0) {
            int wd = weekday(c); boolean ok = false;
            for (int i = 0; i < days.length(); i++) ok |= days.optInt(i) == wd;
            if (!ok) return false;
        }
        int f = hm(from), t = hm(to), n = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        if (f == t) return true;
        return f < t ? n >= f && n < t : n >= f || n < t;
    }

    static boolean inRule(JSONObject r, long ms) {
        JSONArray d = r.optJSONArray("days");
        if (window(d, r.optString("from"), r.optString("to"), ms)) return true;
        JSONArray w = r.optJSONArray("ranges");
        for (int i = 0; w != null && i < w.length(); i++) {
            JSONObject x = w.optJSONObject(i);
            if (x != null && window(d, x.optString("from"), x.optString("to"), ms)) return true;
        }
        return false;
    }

    static int minutes(JSONObject r, long ms) {
        int m = r.optInt("minutes");
        JSONObject p = r.optJSONObject("perDay");
        String wd = "" + weekday(cal(ms));
        if (p != null && p.has(wd)) m = p.optInt(wd);
        JSONObject x = r.optJSONObject("extra");
        if (m > 0 && x != null && day(ms).equals(x.optString("day"))) m += x.optInt("min");
        return m;
    }

    static boolean quiet(JSONObject cfg, long ms) {
        JSONObject q = cfg.optJSONObject("quiet");
        return q != null && !q.optString("from").equals(q.optString("to")) && window(null, q.optString("from"), q.optString("to"), ms);
    }

    // ---------- Fokus ----------
    static Pomo pomo(JSONObject cfg, long ms) {
        Pomo o = new Pomo();
        JSONObject p = cfg.optJSONObject("pomo");
        if (p == null) return o;
        long t = p.optLong("start"); int work = p.optInt("work"), rounds = p.optInt("rounds"), every = p.optInt("every");
        if (t <= 0 || work <= 0 || rounds <= 0 || rounds > 24 || ms < t) return o;
        for (int i = 1; i <= rounds; i++) {
            t += work * 60000L;
            if (ms < t) { o.on = o.work = true; o.round = i; o.end = t; return o; }
            if (i == rounds) break;
            t += (every > 0 && i % every == 0 && p.optInt("long") > 0 ? p.optInt("long") : p.optInt("brk")) * 60000L;
            if (ms < t) { o.on = true; o.round = i; o.end = t; return o; }
        }
        return o;
    }

    static boolean focus(JSONObject cfg, long ms) {
        if (cfg.optLong("focusUntil") > ms || pomo(cfg, ms).work) return true;
        JSONArray e = cfg.optJSONArray("calEvents");
        for (int i = 0; e != null && i < e.length(); i++) {
            JSONObject x = e.optJSONObject(i);
            if (x != null && ms >= x.optLong("s") && ms < x.optLong("e")) return true;
        }
        JSONArray p = cfg.optJSONArray("focusPlans");
        for (int i = 0; p != null && i < p.length(); i++) {
            JSONObject x = p.optJSONObject(i);
            if (x == null || !x.optBoolean("on")) continue;
            int m = x.optInt("min"), s = hm(x.optString("at"));
            if (m <= 0 || m >= 1440) continue;
            if (window(x.optJSONArray("days"), x.optString("at"), two((s + m) / 60 % 24) + ":" + two((s + m) % 60), ms)) return true;
        }
        return false;
    }

    static boolean modeOn(JSONObject m, long ms) {
        return m.optBoolean("on") || (m.optBoolean("sched") && window(m.optJSONArray("days"), m.optString("from"), m.optString("to"), ms));
    }

    private static boolean listed(JSONObject cfg, Map<String, String> found, JSONArray l, String app, boolean needOn) {
        for (int i = 0; l != null && i < l.length(); i++) {
            JSONObject f = l.optJSONObject(i);
            if (f != null && (!needOn || f.optBoolean("on")) && matches(cfg, found, f.optString("app"), app)) return true;
        }
        return false;
    }

    /** Oq ro'yxatda telefonga tegishli narsa bormi: faqat kompyuter dasturlari tanlangan bo'lsa, telefon to'silmaydi. */
    static boolean forPhone(JSONArray l) {
        for (int i = 0; l != null && i < l.length(); i++) {
            JSONObject f = l.optJSONObject(i);
            if (f != null && !f.optString("app").isEmpty() && !f.optString("app").endsWith(".exe")) return true;
        }
        return false;
    }

    /** Oq ro'yxat: sayt uchun — ro'yxatda sayt bo'lmasa, ruxsat etilgan brauzerdagi hamma sayt ochiq. */
    private static boolean allowed(JSONObject cfg, Map<String, String> found, JSONArray l, String app, String browser) {
        if (listed(cfg, found, l, app, false)) return true;
        boolean sites = false;
        for (int i = 0; i < l.length(); i++) { JSONObject f = l.optJSONObject(i); sites |= f != null && f.optString("app").startsWith("site:"); }
        if (app.startsWith("site:")) return !sites && browser != null && listed(cfg, found, l, browser, false);
        return browser != null && sites; // brauzerning o'zi: ruxsat etilgan saytni ochish uchun kerak
    }

    static boolean mindful(JSONObject cfg, Map<String, String> found, String app) { return listed(cfg, found, cfg.optJSONArray("mindful"), app, true); }

    static boolean forDevice(JSONObject r, String me) {
        JSONArray d = r.optJSONArray("devs");
        if (d == null || d.length() == 0 || me == null || me.isEmpty()) return true;
        for (int i = 0; i < d.length(); i++) if (me.equals(d.optString(i))) return true;
        return false;
    }

    // ---------- Bugungi hisob ----------
    interface Usage {
        /** kun → ilova → soniya */
        Map<String, Integer> day(String day);
        long breakUntil(String ruleId);
    }

    static int used(JSONObject cfg, Map<String, String> found, Usage u, String target, long ms) {
        int n = usedDay(cfg, found, u, target, day(ms));
        int ds = cfg.optInt("dayStart");
        if (ds > 0 && ds <= 6 && cal(ms).get(Calendar.HOUR_OF_DAY) < ds) n += usedDay(cfg, found, u, target, day(ms - 86400000L));
        return n;
    }

    /** Shu qoida bo'yicha bugun boshqa qurilmalarda ketgan soniyalar (serverdan: awayOf). */
    static int away(JSONObject r, long ms) { JSONObject a = r.optJSONObject("away"); return a != null && day(ms).equals(a.optString("day")) ? a.optInt("sec") : 0; }

    private static int usedDay(JSONObject cfg, Map<String, String> found, Usage u, String target, String day) {
        int n = 0;
        for (Map.Entry<String, Integer> e : u.day(day).entrySet())
            if (matches(cfg, found, target, e.getKey()) || (isSection(target) && target.equals(e.getKey()))) n += e.getValue();
        return n;
    }

    /** Ilova yoki sayt hozir yopiqmi. browser — sayt ochilgan brauzer (yoki app'ning o'zi brauzer bo'lsa, uning nomi). */
    static Verdict check(JSONObject cfg, Map<String, String> found, Usage u, String me, String app, String browser, long ms) {
        boolean fo = focus(cfg, ms);
        if (fo && listed(cfg, found, cfg.optJSONArray("focusApps"), app, true)) return new Verdict("focus", null);
        if (fo && cfg.optBoolean("allowOnly")) {
            JSONArray l = cfg.optJSONArray("allowApps");
            if (forPhone(l) && !allowed(cfg, found, l, app, browser)) return new Verdict("allow", null);
        }
        JSONArray a = cfg.optJSONArray("modes");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject m = a.optJSONObject(i);
            if (m == null || !modeOn(m, ms)) continue;
            JSONArray l = m.optJSONArray("apps");
            if (m.optBoolean("allow")) { if (forPhone(l) && !allowed(cfg, found, l, app, browser)) return new Verdict("allow", m); }
            else if (listed(cfg, found, l, app, false)) return new Verdict("mode", m);
        }
        a = cfg.optJSONArray("over");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && matches(cfg, found, o.optString("app"), app)) return new Verdict(o.optString("reason", "blocked"), o);
        }
        String today = day(ms);
        a = cfg.optJSONArray("rules");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject r = a.optJSONObject(i);
            if (r == null || !r.optBoolean("on") || today.equals(r.optString("skip")) || !forDevice(r, me) || !matches(cfg, found, r.optString("app"), app)) continue;
            switch (r.optString("kind")) {
                case "always": return new Verdict("always", r);
                case "schedule": if (inRule(r, ms)) return new Verdict("schedule", r); break;
                case "break": if (u.breakUntil(r.optString("id")) > ms) return new Verdict("break", r); break;
                case "daily": { int m = minutes(r, ms); if (m > 0 && used(cfg, found, u, r.optString("app"), ms) + away(r, ms) >= m * 60) return new Verdict("daily", r); break; }
                default:
            }
        }
        return null;
    }

    static int sessionLimit(JSONObject cfg, Map<String, String> found, String me, String app, long ms) {
        JSONArray a = cfg.optJSONArray("rules");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject r = a.optJSONObject(i);
            if (r != null && r.optBoolean("on") && "session".equals(r.optString("kind")) && !day(ms).equals(r.optString("skip")) && forDevice(r, me) && r.optInt("minutes") > 0 && matches(cfg, found, r.optString("app"), app)) return r.optInt("minutes");
        }
        return 0;
    }

    /** Limit tugashiga 5 daqiqa qolganda va tanlangan foizlarda, har biri kuniga bir marta. */
    static List<Warn> warns(JSONObject cfg, Map<String, String> found, Usage u, String me, Set<String> seen, long ms) {
        List<Warn> out = new ArrayList<>();
        JSONArray a = cfg.optJSONArray("rules");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject r = a.optJSONObject(i);
            if (r == null || !r.optBoolean("on") || !"daily".equals(r.optString("kind")) || day(ms).equals(r.optString("skip")) || !forDevice(r, me)) continue;
            int m = minutes(r, ms), used = m <= 0 ? 0 : used(cfg, found, u, r.optString("app"), ms) + away(r, ms), left = m * 60 - used, best = -1;
            if (m <= 0 || left <= 0 || used <= 0) continue;
            String key = day(ms) + "|" + r.optString("app");
            JSONArray w = r.optJSONArray("warnAt");
            if (w == null || w.length() == 0) w = cfg.optJSONArray("warnAt");
            for (int j = 0; w != null && j < w.length(); j++) {
                int p = w.optInt(j);
                if (p > 0 && p < 100 && used * 100L >= m * 60L * p && seen.add(key + "|p" + p)) best = Math.max(best, p);
            }
            if (m > 5 && left <= 300 && seen.add(key)) best = 0;
            if (best >= 0) { Warn x = new Warn(); x.rule = r; x.pct = best; x.left = left; out.add(x); }
        }
        return out;
    }

    static String keyword(JSONObject cfg, String text) {
        String t = text.toLowerCase(Locale.ROOT);
        JSONArray a = cfg.optJSONArray("keywords");
        for (int i = 0; a != null && i < a.length(); i++) {
            String k = a.optString(i).toLowerCase(Locale.ROOT).trim();
            if (k.length() >= 3 && t.contains(k)) return k;
        }
        return "";
    }

    /** Blok qachon ochiladi: 0 — noma'lum. */
    static long opensAt(JSONObject cfg, Verdict v, Usage u, long ms) {
        Calendar c = cal(ms);
        switch (v.reason) {
            case "daily": case "opens": case "total":
                int ds = Math.max(0, Math.min(6, cfg.optInt("dayStart")));
                if (c.get(Calendar.HOUR_OF_DAY) >= ds) c.add(Calendar.DAY_OF_MONTH, 1);
                c.set(Calendar.HOUR_OF_DAY, ds); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0);
                return c.getTimeInMillis();
            case "break": return u.breakUntil(v.rule.optString("id"));
            case "schedule": {
                for (int i = 1; i <= 7 * 1440; i++) { long t = ms - ms % 60000 + i * 60000L; if (!inRule(v.rule, t)) return t; }
                return 0;
            }
            case "focus": case "allow": {
                if (cfg.optLong("focusUntil") > ms) return cfg.optLong("focusUntil");
                Pomo p = pomo(cfg, ms);
                return p.work ? p.end : 0;
            }
            default: return 0;
        }
    }
}
