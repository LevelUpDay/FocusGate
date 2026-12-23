package app.timelatch;

/**
 * Tizim jurnalidagi hodisalardan (UsageEvents) faol ilova va vaqt oraliqlari chiqariladi. Xizmat o'chib qolgan bo'lsa ham
 * (batareya tejash, qayta yoqish) o'tib ketgan vaqt jurnaldan to'liq tiklanadi. Android'ga bog'liq emas — TrackerTest tekshiradi.
 */
final class Tracker {
    static final int RESUMED = 1, PAUSED = 2, SCREEN_ON = 15, SCREEN_OFF = 16, LOCKED = 17, UNLOCKED = 18, SHUTDOWN = 26, STARTUP = 27;

    interface Sink { void span(String pkg, long from, long to); }

    String cur = "";        // hozir oldinda turgan ilova ("" — hech qaysi)
    boolean screen = true, locked;
    long at;                // shu paytgacha hisoblangan (tizim vaqti, ms)

    boolean active() { return screen && !locked && !cur.isEmpty(); }

    void advance(long to, Sink s) {
        if (to <= at) return;
        if (active()) s.span(cur, at, to);
        at = to;
    }

    void event(int type, String pkg, long ts, Sink s) {
        if (type == STARTUP) { cur = ""; at = Math.max(at, ts); } // telefon o'chib qolgan: oradagi vaqt hisoblanmaydi
        advance(ts, s);
        switch (type) {
            case RESUMED: cur = pkg == null ? "" : pkg; screen = true; break;
            case PAUSED: if (cur.equals(pkg)) cur = ""; break;
            case SCREEN_ON: screen = true; break;
            case SCREEN_OFF: screen = false; break;
            case LOCKED: locked = true; break;
            case UNLOCKED: locked = false; break;
            case SHUTDOWN: cur = ""; screen = false; break;
            case STARTUP: cur = ""; screen = true; break;
            default:
        }
    }
}
