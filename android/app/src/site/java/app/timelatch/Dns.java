package app.timelatch;

/** IPv4 + UDP + DNS paketlari: savoldagi nomni o'qish va javob yasash (Android'ga bog'liq emas — DnsTest). */
final class Dns {
    private Dns() {}
    static final int A = 1, AAAA = 28;

    private static int u16(byte[] b, int i) { return (b[i] & 255) << 8 | b[i + 1] & 255; }
    private static void put(byte[] b, int i, int v) { b[i] = (byte) (v >> 8); b[i + 1] = (byte) v; }

    /** DNS savoli bo'lgan IPv4/UDP paketmi: DNS qismining boshlanishi, aks holda -1. */
    static int query(byte[] p, int len) {
        if (len < 28 || (p[0] & 0xF0) != 0x40 || p[9] != 17 || (u16(p, 6) & 0x3FFF) != 0) return -1;
        int ip = (p[0] & 15) * 4;
        if (ip < 20 || u16(p, 2) > len || ip + 8 + 12 > u16(p, 2) || u16(p, ip + 2) != 53) return -1;
        return ip + 8;
    }
    /** Birinchi savol nomi, kichik harfda; buzuq bo'lsa null. */
    static String name(byte[] p, int dns, int len) {
        if (u16(p, dns + 4) < 1) return null;
        StringBuilder s = new StringBuilder(); int i = dns + 12;
        while (i < len) {
            int n = p[i++] & 255;
            if (n == 0) return i + 4 <= len ? s.toString() : null;
            if (n > 63 || i + n > len || s.length() > 253) return null;
            if (s.length() > 0) s.append('.');
            for (int e = i + n; i < e; i++) { char c = (char) (p[i] & 255); s.append(c >= 'A' && c <= 'Z' ? (char) (c + 32) : c); }
        }
        return null;
    }
    /** Bloklangan nom uchun DNS javobi: 0.0.0.0 yoki ::, boshqa turlarga bo'sh javob. */
    static byte[] blocked(byte[] p, int dns, int len) {
        int e = dns + 12;
        while (p[e] != 0) e += (p[e] & 255) + 1;
        e += 5; int type = u16(p, e - 4), rd = type == A ? 4 : type == AAAA ? 16 : 0, q = e - dns;
        byte[] r = new byte[q + (rd > 0 ? 12 + rd : 0)];
        System.arraycopy(p, dns, r, 0, q);
        r[2] = (byte) (0x80 | p[dns + 2] & 0x01); r[3] = (byte) 0x80; // javob, RA, xatosiz
        put(r, 4, 1); put(r, 6, rd > 0 ? 1 : 0); put(r, 8, 0); put(r, 10, 0);
        if (rd > 0) { put(r, q, 0xC00C); put(r, q + 2, type); put(r, q + 4, 1); put(r, q + 8, 300); put(r, q + 10, rd); }
        return r;
    }
    /** Javobni so'ragan ilovaga qaytaradigan IPv4/UDP paket. */
    static byte[] wrap(byte[] p, int dns, byte[] d, int n) {
        int ip = dns - 8, all = 28 + n; byte[] o = new byte[all];
        o[0] = 0x45; put(o, 2, all); o[8] = 64; o[9] = 17;
        System.arraycopy(p, 16, o, 12, 4); System.arraycopy(p, 12, o, 16, 4);
        put(o, 10, sum(o, 0, 20, 0));
        put(o, 20, u16(p, ip + 2)); put(o, 22, u16(p, ip)); put(o, 24, 8 + n);
        System.arraycopy(d, 0, o, 28, n);
        int c = sum(o, 20, 8 + n, (u16(o, 12)) + u16(o, 14) + u16(o, 16) + u16(o, 18) + 17 + 8 + n);
        put(o, 26, c == 0 ? 0xFFFF : c);
        return o;
    }
    static int sum(byte[] b, int from, int n, long s) {
        for (int i = 0; i < n; i += 2) s += (b[from + i] & 255) << 8 | (i + 1 < n ? b[from + i + 1] & 255 : 0);
        while (s >> 16 != 0) s = (s & 0xFFFF) + (s >> 16);
        return (int) (~s & 0xFFFF);
    }
}
