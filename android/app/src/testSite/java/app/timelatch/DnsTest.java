package app.timelatch;

import static org.junit.Assert.*;

import org.junit.Test;

import java.io.ByteArrayOutputStream;
import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Collections;

public class DnsTest {
    private static byte[] ask(String host, int type) {
        ByteArrayOutputStream d = new ByteArrayOutputStream();
        d.write(0x12); d.write(0x34); d.write(1); d.write(0); d.write(0); d.write(1); for (int i = 0; i < 6; i++) d.write(0);
        for (String l : host.split("\\.")) { d.write(l.length()); for (char c : l.toCharArray()) d.write(c); }
        d.write(0); d.write(0); d.write(type); d.write(0); d.write(1);
        byte[] q = d.toByteArray(), p = new byte[28 + q.length];
        p[0] = 0x45; p[2] = (byte) (p.length >> 8); p[3] = (byte) p.length; p[8] = 64; p[9] = 17; p[12] = 10; p[13] = 111; p[14] = (byte) 222; p[15] = 1; p[16] = 10; p[17] = 111; p[18] = (byte) 222; p[19] = 2;
        p[20] = (byte) 0xC0; p[21] = 1; p[23] = 53; p[25] = (byte) (8 + q.length);
        System.arraycopy(q, 0, p, 28, q.length); return p;
    }
    @Test public void packets() throws Exception {
        byte[] p = ask("An.Yandex.RU", 1); int q = Dns.query(p, p.length);
        assertEquals(28, q); assertEquals("an.yandex.ru", Dns.name(p, q, p.length));
        byte[] d = Dns.blocked(p, q, p.length), r = Dns.wrap(p, q, d, d.length);
        assertEquals(0, Dns.sum(r, 0, 20, 0)); // IP nazorat yig'indisi
        assertEquals("10.111.222.2", InetAddress.getByAddress(java.util.Arrays.copyOfRange(r, 12, 16)).getHostAddress());
        assertEquals(53, r[21]); assertEquals(0xC0, r[22] & 255); assertEquals(0x12, r[28]); assertEquals(0x80, r[30] & 0x80); assertEquals(1, r[35]);
        for (int i = r.length - 4; i < r.length; i++) assertEquals(0, r[i]);
        byte[] six = ask("a.b", 28); assertEquals(d.length - 9 + 12, Dns.blocked(six, 28, six.length).length);
        byte[] h = ask("a.b", 65); byte[] e = Dns.blocked(h, 28, h.length); assertEquals(0, e[7]); assertEquals(h.length - 28, e.length);
        p[23] = 80; assertEquals(-1, Dns.query(p, p.length));
        for (int n = 0; n < p.length; n++) { p[23] = 53; int k = Dns.query(p, n); if (k > 0) Dns.name(p, k, n); } // kesik paket yiqitmaydi
    }
    @Test public void list() throws Exception {
        Ads.Block b = new Ads.Block(new String(Files.readAllBytes(Paths.get("../../downloads/ads.txt")), "US-ASCII"));
        assertTrue(b.size() > 20000);
        for (String s : new String[]{"an.yandex.ru", "x.an.yandex.ru", "googleads.g.doubleclick.net", "ms.applovin.com", "unityads.unity3d.com", "mgid.com"}) assertTrue(s, b.has(s, Collections.emptySet()));
        for (String s : new String[]{"yandex.ru", "google.com", "www.youtube.com", "kun.uz", "t.me", "levelupday.github.io", "fhfffabubxoqfwerawom.supabase.co", "instagram.com", "click.uz", "payme.uz", "localhost"}) assertFalse(s, b.has(s, Collections.emptySet()));
        assertFalse(b.has("a.mgid.com", Collections.singleton("mgid.com")));
    }
}
