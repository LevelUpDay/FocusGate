package app.timelatch;

import static org.junit.Assert.*;

import org.json.JSONObject;
import org.junit.Test;

import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

public class CoreTest {
    static final class U implements Core.Usage {
        final Map<String, Map<String, Integer>> d = new HashMap<>(); long br;
        U put(long t, String app, int sec) { d.computeIfAbsent(Core.day(t), k -> new HashMap<>()).put(app, sec); return this; }
        @Override public Map<String, Integer> day(String k) { return d.getOrDefault(k, new HashMap<>()); }
        @Override public long breakUntil(String id) { return br; }
    }
    static final String YT = "com.google.android.youtube", TG = "org.telegram.messenger", CH = "com.android.chrome";
    static long at(int day, int h, int m) { Calendar c = Calendar.getInstance(); c.set(2026, Calendar.DECEMBER, day, h, m, 0); c.set(Calendar.MILLISECOND, 0); return c.getTimeInMillis(); } // 21-dekabr 2026 — dushanba
    static JSONObject j(String s) throws Exception { return new JSONObject(s.replace('\'', '"')); }
    static String why(JSONObject c, U u, String app, long t) { Core.Verdict v = Core.check(c, null, u, "me", app, app.equals(CH) ? CH : app.startsWith("site:") ? CH : null, t); return v == null ? "" : v.reason; }

    @Test public void daily() throws Exception {
        long t = at(21, 12, 0);
        JSONObject c = j("{'rules':[{'id':'a','app':'site:youtube','kind':'daily','minutes':30,'on':true,'perDay':{'2':10}}]}");
        assertEquals("", why(c, new U().put(t, YT, 1799), YT, t));
        assertEquals("daily", why(c, new U().put(t, YT, 1200).put(t, "site:youtube", 600), YT, t)); // ilova va sayt birga
        assertEquals("daily", why(c, new U().put(t, YT, 1200).put(t, "site:youtube", 600), "site:youtube", t));
        assertEquals("", why(c, new U().put(t, TG, 9999), TG, t));
        assertEquals("daily", why(c, new U().put(at(22, 12, 0), YT, 600), YT, at(22, 12, 0))); // seshanba — 10 daqiqa
        assertEquals("", why(j("{'rules':[{'app':'" + YT + "','kind':'daily','minutes':1,'on':true,'skip':'2026-12-21'}]}"), new U().put(t, YT, 999), YT, t));
        assertEquals("", why(j("{'rules':[{'app':'" + YT + "','kind':'daily','minutes':1,'on':true,'devs':['pc']}]}"), new U().put(t, YT, 999), YT, t));
        assertEquals("", why(j("{'rules':[{'app':'" + YT + "','kind':'daily','minutes':10,'on':true,'extra':{'day':'2026-12-21','min':10}}]}"), new U().put(t, YT, 900), YT, t));
    }
    @Test public void otherDevices() throws Exception {
        long t = at(21, 12, 0); JSONObject c = j("{'rules':[{'app':'site:youtube','kind':'daily','minutes':30,'on':true,'away':{'day':'2026-12-21','sec':1200}}]}");
        assertEquals("", why(c, new U().put(t, YT, 599), YT, t)); assertEquals("daily", why(c, new U().put(t, YT, 600), YT, t)); // kompyuterda 20 + telefonda 10 daqiqa
        assertEquals("", why(c, new U().put(at(22, 12, 0), YT, 600), YT, at(22, 12, 0)));
    }
    @Test public void dayStart() throws Exception {
        JSONObject c = j("{'dayStart':4,'rules':[{'app':'" + YT + "','kind':'daily','minutes':10,'on':true}]}"); long t = at(22, 1, 0);
        assertEquals("daily", why(c, new U().put(at(21, 20, 0), YT, 600), YT, t));
        assertEquals("", why(c, new U().put(at(21, 20, 0), YT, 600), YT, at(22, 5, 0)));
        assertEquals(at(22, 4, 0), Core.opensAt(c, new Core.Verdict("daily", null), new U(), t));
        assertEquals(at(23, 4, 0), Core.opensAt(c, new Core.Verdict("daily", null), new U(), at(22, 9, 0)));
    }
    @Test public void category() throws Exception {
        long t = at(21, 12, 0); JSONObject c = j("{'cats':{'uz.my.app':'social'},'rules':[{'app':'cat:social','kind':'daily','minutes':10,'on':true}]}");
        U u = new U().put(t, TG, 400).put(t, "uz.my.app", 200).put(t, "site:instagram#reels", 9999);
        assertEquals("daily", why(c, u, TG, t)); assertEquals("", why(c, u, YT, t));
        assertEquals("", why(c, new U().put(t, TG, 599).put(t, "site:instagram#reels", 9999), TG, t)); // bo'lim ikki marta hisoblanmaydi
    }
    @Test public void schedule() throws Exception {
        JSONObject c = j("{'rules':[{'app':'telegram.exe','kind':'schedule','on':true,'days':[1],'from':'22:00','to':'06:00','ranges':[{'from':'12:00','to':'13:00'}]}]}");
        assertEquals("schedule", why(c, new U(), TG, at(21, 23, 0))); assertEquals("schedule", why(c, new U(), TG, at(21, 12, 30)));
        assertEquals("", why(c, new U(), TG, at(21, 15, 0))); assertEquals("", why(c, new U(), TG, at(22, 23, 0)));
        Core.Verdict v = Core.check(c, null, new U(), "", TG, null, at(21, 12, 30));
        assertEquals(at(21, 13, 0), Core.opensAt(c, v, new U(), at(21, 12, 30)));
    }
    @Test public void focusAndAllow() throws Exception {
        long t = at(21, 12, 0);
        JSONObject c = j("{'focusUntil':" + (t + 60000) + ",'focusApps':[{'app':'site:youtube','on':true},{'app':'" + TG + "','on':false}]}");
        assertEquals("focus", why(c, new U(), YT, t)); assertEquals("", why(c, new U(), TG, t)); assertEquals("", why(c, new U(), YT, t + 61000));
        c = j("{'focusUntil':" + (t + 60000) + ",'allowOnly':true,'allowApps':[{'app':'" + TG + "'},{'app':'site:kun.uz'}]}");
        assertEquals("allow", why(c, new U(), YT, t)); assertEquals("", why(c, new U(), TG, t)); assertEquals("", why(c, new U(), CH, t));
        assertEquals("", why(c, new U(), "site:kun.uz", t)); assertEquals("allow", why(c, new U(), "site:x", t));
        c.put("allowApps", j("{'a':[{'app':'code.exe'}]}").getJSONArray("a")); assertEquals("", why(c, new U(), YT, t)); // faqat kompyuter dasturlari: telefon to'silmaydi
        c = j("{'focusPlans':[{'on':true,'at':'23:30','min':60,'days':[]}],'focusApps':[{'app':'" + YT + "','on':true}]}");
        assertEquals("focus", why(c, new U(), YT, at(21, 23, 45))); assertEquals("", why(c, new U(), YT, at(21, 0, 45)));
        c = j("{'calEvents':[{'s':" + t + ",'e':" + (t + 1000) + "}]}"); assertTrue(Core.focus(c, t)); assertFalse(Core.focus(c, t + 1000));
    }
    @Test public void modesOverBreak() throws Exception {
        long t = at(21, 12, 0);
        assertEquals("mode", why(j("{'modes':[{'name':'Ish','on':true,'apps':[{'app':'cat:fun'}]}]}"), new U(), YT, t));
        assertEquals("mode", why(j("{'modes':[{'name':'Ish','sched':true,'from':'11:00','to':'13:00','apps':[{'app':'cat:fun'}]}]}"), new U(), YT, t));
        assertEquals("weekly", why(j("{'over':[{'app':'site:youtube','reason':'weekly'}]}"), new U(), YT, t));
        U u = new U(); u.br = t + 1; assertEquals("break", why(j("{'rules':[{'id':'b','app':'cat:fun','kind':'break','on':true,'minutes':20,'break':5}]}"), u, YT, t));
        assertEquals(5, Core.sessionLimit(j("{'rules':[{'app':'cat:fun','kind':'session','on':true,'minutes':5}]}"), null, "me", YT, t));
    }
    @Test public void pomodoro() throws Exception {
        long s = at(21, 9, 0); JSONObject c = j("{'pomo':{'start':" + s + ",'work':25,'brk':5,'long':15,'every':2,'rounds':3}}");
        Core.Pomo p = Core.pomo(c, s); assertTrue(p.work); assertEquals(1, p.round);
        p = Core.pomo(c, s + 26 * 60000); assertTrue(p.on); assertFalse(p.work);
        p = Core.pomo(c, s + 56 * 60000); assertFalse(p.work); assertEquals(s + 70 * 60000, p.end); // 25+5+25+15
        assertFalse(Core.pomo(c, s + 95 * 60000).on);
    }
    @Test public void warnings() throws Exception {
        long t = at(21, 12, 0); Set<String> seen = new HashSet<>();
        JSONObject c = j("{'warnAt':[50,80],'rules':[{'app':'" + YT + "','label':'YouTube','kind':'daily','minutes':20,'on':true}]}");
        assertEquals(0, Core.warns(c, null, new U().put(t, YT, 500), "me", seen, t).size());
        assertEquals(50, Core.warns(c, null, new U().put(t, YT, 700), "me", seen, t).get(0).pct);
        assertEquals(0, Core.warns(c, null, new U().put(t, YT, 710), "me", seen, t).size());
        assertEquals(0, Core.warns(c, null, new U().put(t, YT, 970), "me", seen, t).get(0).pct); // 80% va "5 daqiqa qoldi" birga — bitta xabar
        assertEquals(0, Core.warns(c, null, new U().put(t, YT, 1000), "me", seen, t).size());
    }
    @Test public void sites() throws Exception {
        JSONObject c = j("{'rules':[{'app':'site:shop','label':'Do\\u02bckon'}]}");
        assertEquals("site:youtube", Sites.parse("m.youtube.com/shorts/abc", c).key);
        assertEquals("shorts", Sites.section(Sites.parse("https://m.youtube.com/shorts/abc?x=1", c))[0]);
        assertNull(Sites.section(Sites.parse("youtube.com/watch?v=1", c)));
        assertEquals("site:bbc.co.uk", Sites.parse("news.bbc.co.uk", c).key); assertEquals("site:kun.uz", Sites.parse("https://kun.uz/uz/news", c).key);
        assertEquals("site:shop", Sites.parse("myshop.uz", c).key); assertEquals("", Sites.parse(Sites.HOME + "/FocusGate/", c).key);
        assertEquals("site:x", Sites.parse("x.com", c).key); assertEquals("site:netflix", Sites.parse("netflix.com", c).key);
        for (String s : new String[]{"", "Search or type URL", "kun uz", "chrome://newtab", "192.168.1.1", "localhost", "youtube"}) assertNull(s, Sites.parse(s, c));
        assertTrue(Sites.adult("ru.pornhub.com")); assertFalse(Sites.adult("kun.uz"));
        assertEquals("kazino", Core.keyword(j("{'keywords':['kazino','ab']}"), "https://google.com/search?q=Kazino")); assertEquals("", Core.keyword(j("{'keywords':['ab']}"), "https://abc.uz"));
    }
    @Test public void tracker() throws Exception {
        Tracker t = new Tracker(); Map<String, Long> s = new HashMap<>(); Tracker.Sink k = (p, a, b) -> s.merge(p, b - a, Long::sum); t.at = 0;
        t.event(Tracker.RESUMED, "a", 1000, k); t.event(Tracker.PAUSED, "a", 5000, k); t.event(Tracker.RESUMED, "b", 5100, k);
        t.event(Tracker.SCREEN_OFF, "android", 9100, k); t.advance(99000, k); // ekran o'chiq: hisoblanmaydi
        t.event(Tracker.SCREEN_ON, "android", 100000, k); t.event(Tracker.LOCKED, "android", 100000, k); t.event(Tracker.UNLOCKED, "android", 103000, k); t.advance(104000, k);
        assertEquals(4000L, (long) s.get("a")); assertEquals(5000L, (long) s.get("b"));
        t.event(Tracker.STARTUP, "android", 9999999, k); t.advance(10000000, k); assertEquals(5000L, (long) s.get("b")); // to'satdan o'chgan telefon
    }
}
