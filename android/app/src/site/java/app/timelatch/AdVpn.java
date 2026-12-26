package app.timelatch;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.system.OsConstants;
import android.system.StructPollfd;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * Mahalliy VPN: tashqi serverga ulanmaydi. Undan faqat DNS savollari ("an.yandex.ru qayerda?") o'tadi, qolgan trafik odatdagidek ketadi.
 * Reklama domeniga "bunday joy yo'q" deb javob beriladi, qolgan savollar telefonning o'z DNS serveriga uzatiladi. Savollar hech qayerga yozilmaydi.
 */
@SuppressLint("VpnServicePolicy")
public final class AdVpn extends VpnService {
    private static final String ME = "10.111.222.1", DNS = "10.111.222.2";
    private static volatile AdVpn self;
    private ParcelFileDescriptor tun; private java.io.FileDescriptor[] wake; private volatile boolean stop;
    private final ThreadPoolExecutor pool = new ThreadPoolExecutor(12, 12, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(256), new ThreadPoolExecutor.DiscardOldestPolicy());

    static boolean running() { return self != null; }
    static void stop() { AdVpn a = self; if (a != null) a.close(); }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (tun != null || stop) return START_NOT_STICKY;
        try {
            Builder b = new Builder().setSession("Timelatch").addAddress(ME, 32).addDnsServer(DNS).addRoute(DNS, 32).setMtu(1500)
                .allowBypass().allowFamily(OsConstants.AF_INET).allowFamily(OsConstants.AF_INET6).addDisallowedApplication(getPackageName());
            if (Build.VERSION.SDK_INT >= 29) b.setMetered(false);
            wake = android.system.Os.pipe();
            tun = b.establish();
        } catch (Exception e) { android.util.Log.e("Timelatch", "vpn", e); }
        if (tun == null) { stopSelf(); return START_NOT_STICKY; }
        self = this; pool.allowCoreThreadTimeOut(true);
        ParcelFileDescriptor t = tun;
        new Thread(() -> loop(t), "ads").start();
        return START_NOT_STICKY; // qayta yoqishni Watch hal qiladi
    }
    @Override public void onRevoke() { close(); } // boshqa VPN yoqildi yoki sozlamadan o'chirildi
    @Override public void onDestroy() { close(); super.onDestroy(); }
    private synchronized void close() {
        stop = true; if (self == this) self = null;
        if (tun != null) try { android.system.Os.write(wake[1], new byte[1], 0, 1); } catch (Exception e) { /* loop o'zi tugagan */ }
        tun = null; pool.shutdownNow(); stopSelf();
    }

    private void loop(ParcelFileDescriptor t) {
        FileInputStream in = new FileInputStream(t.getFileDescriptor()); FileOutputStream out = new FileOutputStream(t.getFileDescriptor());
        byte[] b = new byte[4096];
        StructPollfd a = new StructPollfd(), w = new StructPollfd(); a.fd = t.getFileDescriptor(); w.fd = wake[0]; a.events = w.events = (short) OsConstants.POLLIN;
        try {
            while (!stop) {
                android.system.Os.poll(new StructPollfd[]{a, w}, -1); // paket kelguncha uxlaydi
                if (stop || w.revents != 0) break;
                int n = in.read(b); if (n <= 0) { if (n < 0) break; continue; }
                int q = Dns.query(b, n); if (q < 0) continue;
                String host = Dns.name(b, q, n); if (host == null) continue;
                Ads.Block bl = Ads.block;
                if (bl != null && bl.has(host, Ads.allow)) { Ads.hits.incrementAndGet(); byte[] d = Dns.blocked(b, q, n); send(out, Dns.wrap(b, q, d, d.length)); continue; }
                byte[] p = java.util.Arrays.copyOf(b, n);
                if (!stop) pool.execute(() -> ask(p, q, out));
            }
        } catch (IOException | RuntimeException | android.system.ErrnoException e) { if (!stop) android.util.Log.e("Timelatch", "dns", e); }
        close();
        try { t.close(); android.system.Os.close(wake[0]); android.system.Os.close(wake[1]); } catch (IOException | android.system.ErrnoException e) { /* yopilgan */ }
    }
    private void send(FileOutputStream out, byte[] p) throws IOException { synchronized (out) { out.write(p); } }

    /** Savolni telefonning o'z DNS serveriga uzatadi. */
    private void ask(byte[] p, int q, FileOutputStream out) {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        Network net = cm.getActiveNetwork(); LinkProperties lp = net == null ? null : cm.getLinkProperties(net);
        List<InetAddress> to = new ArrayList<>(); if (lp != null) to.addAll(lp.getDnsServers());
        try { if (to.isEmpty()) to.add(InetAddress.getByName("8.8.8.8")); } catch (IOException e) { return; }
        byte[] r = new byte[4096];
        for (int i = 0; i < Math.min(to.size(), 3) && !stop; i++) try (DatagramSocket s = new DatagramSocket()) {
            protect(s); if (net != null) net.bindSocket(s);
            s.setSoTimeout(3000); s.connect(to.get(i), 53);
            s.send(new DatagramPacket(p, q, p.length - q));
            DatagramPacket a = new DatagramPacket(r, r.length);
            do s.receive(a); while (a.getLength() < 12 || r[0] != p[q] || r[1] != p[q + 1]);
            // Tunnel o'lchamidan katta javob: "qisqartirildi" belgisi bilan, ilova kichikrog'ini so'raydi
            int n = a.getLength(); if (n > 1472) { r[2] |= 2; n = 1472; }
            send(out, Dns.wrap(p, q, r, n)); return;
        } catch (IOException | RuntimeException e) { /* keyingi server */ }
    }
}
