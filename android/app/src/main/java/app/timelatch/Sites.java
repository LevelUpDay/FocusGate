package app.timelatch;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Manzil → sayt kaliti (extension/rules.js → siteOf bilan bir xil). */
final class Sites {
    private Sites() {}
    static final String HOME = "levelupday.github.io";
    private static final Map<String, String[]> KNOWN = new LinkedHashMap<>();
    static {
        String[] a = {"youtube.com=site:youtube=YouTube", "youtu.be=site:youtube=YouTube", "instagram.com=site:instagram=Instagram", "tiktok.com=site:tiktok=TikTok",
            "facebook.com=site:facebook=Facebook", "fb.com=site:facebook=Facebook", "x.com=site:x=X (Twitter)", "twitter.com=site:x=X (Twitter)", "reddit.com=site:reddit=Reddit",
            "twitch.tv=site:twitch=Twitch", "netflix.com=site:netflix=Netflix", "vk.com=site:vk=VK", "web.telegram.org=site:telegram=Telegram Web", "discord.com=site:discord=Discord", "pinterest.com=site:pinterest=Pinterest"};
        for (String s : a) { String[] p = s.split("=", 3); KNOWN.put(p[0], new String[]{p[1], p[2]}); }
    }
    private static final Pattern ADULT = Pattern.compile("(^|\\.)(pornhub|xvideos|xnxx|xhamster|redtube|youporn|spankbang|onlyfans|chaturbate|brazzers|stripchat|bongacams|livejasmin|eporner|tnaflix|beeg|rule34|nhentai|hentaihaven)\\.");

    static final class Page { String host = "", path = "", url = "", key = "", label = ""; }

    private static boolean is(String h, String d) { return h.equals(d) || h.endsWith("." + d); }

    /** Manzil qatoridagi matn sayt bo'lmasa — null. */
    static Page parse(String text, JSONObject cfg) {
        if (text == null) return null;
        String s = text.trim().replace("\u200e", "");
        if (s.isEmpty() || s.length() > 4000 || s.matches(".*\\s.*")) return null;
        if (!s.contains("://")) s = "https://" + s;
        Page p = new Page();
        int q = s.indexOf("://") + 3, e = q;
        while (e < s.length() && "/?#".indexOf(s.charAt(e)) < 0) e++;
        if (!s.startsWith("http")) return null;
        String h = s.substring(q, e).toLowerCase(Locale.ROOT);
        h = h.substring(h.lastIndexOf('@') + 1).replaceAll(":\\d+$", "");
        if (h.endsWith(".")) h = h.substring(0, h.length() - 1);
        if (h.startsWith("www.")) h = h.substring(4);
        if (!h.contains(".") || h.matches("[\\d.]+") || h.startsWith("[") || !h.matches("[\\p{L}\\p{N}._-]+")) return null;
        p.host = h; p.url = s;
        String rest = s.substring(e); int k = rest.length();
        for (int i = 0; i < rest.length(); i++) if (rest.charAt(i) == '?' || rest.charAt(i) == '#') { k = i; break; }
        p.path = rest.substring(0, k);
        if (h.equals(HOME)) return p;
        JSONArray r = cfg.optJSONArray("rules");
        for (int i = 0; r != null && i < r.length(); i++) {
            JSONObject x = r.optJSONObject(i); String app = x == null ? "" : x.optString("app");
            if (!app.startsWith("site:") || known(app)) continue;
            String kw = app.substring(5);
            if (!kw.isEmpty() && (kw.contains(".") ? is(h, kw) : h.contains(kw))) { p.key = app; p.label = x.optString("label", kw); if (p.label.isEmpty()) p.label = kw; return p; }
        }
        for (Map.Entry<String, String[]> m : KNOWN.entrySet()) if (is(h, m.getKey())) { p.key = m.getValue()[0]; p.label = m.getValue()[1]; return p; }
        String[] d = h.split("\\."); int n = d.length > 2 && d[d.length - 2].matches("co|com|org|net|gov|edu|ac") ? 3 : 2;
        StringBuilder b = new StringBuilder();
        for (int i = Math.max(0, d.length - n); i < d.length; i++) b.append(b.length() > 0 ? "." : "").append(d[i]);
        p.label = b.toString(); p.key = "site:" + p.label;
        return p;
    }

    private static boolean known(String key) { for (String[] v : KNOWN.values()) if (v[0].equals(key)) return true; return false; }
    static boolean adult(String host) { return ADULT.matcher(host).find() || host.contains("porn") || host.contains("xxx"); }

    /** Sayt bo'limi va uning sozlamasi: {bo'lim, cfg.inSite kaliti} yoki null. */
    static String[] section(Page p) {
        String h = p.host.replaceFirst("^(m|mobile)\\.", ""), t = p.path;
        if (is(h, "youtube.com") && t.startsWith("/shorts")) return new String[]{"shorts", "yt_shorts"};
        if (is(h, "instagram.com")) {
            if (t.matches("/reels?(/.*)?")) return new String[]{"reels", "ig_reels"};
            if (t.startsWith("/explore")) return new String[]{"explore", "ig_explore"};
            if (t.startsWith("/stories")) return new String[]{"stories", "ig_stories"};
        }
        if (is(h, "facebook.com")) {
            if (t.matches("/(reel|reels|watch)(/.*)?")) return new String[]{"reels", "fb_reels"};
            if (t.startsWith("/stories")) return new String[]{"stories", "fb_stories"};
            if (t.startsWith("/marketplace")) return new String[]{"market", "fb_market"};
        }
        if (is(h, "tiktok.com") && (t.isEmpty() || t.equals("/") || t.startsWith("/foryou"))) return new String[]{"fyp", "tt_fyp"};
        if (is(h, "x.com") && t.startsWith("/explore")) return new String[]{"explore", "x_explore"};
        if (is(h, "reddit.com") && t.matches("/r/(popular|all)(/.*)?")) return new String[]{"popular", "rd_popular"};
        return null;
    }
}
