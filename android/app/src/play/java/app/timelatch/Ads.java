package app.timelatch;

import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

/** Play Market yig'masi: Play qoidasi boshqa ilovalardagi reklamani bloklashga ruxsat bermaydi, shuning uchun bu yerda blok yo'q. */
final class Ads {
    private Ads() {}
    static final boolean HAS = false;
    static boolean want(JSONObject cfg) { return false; }
    static boolean allowed(Context c) { return false; }
    static Intent prepare(Context c) { return null; }
    static void tick(Context c, JSONObject cfg, String today) {}
    static JSONObject stat() { return null; }
}
