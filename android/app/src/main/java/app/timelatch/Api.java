package app.timelatch;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Server: supabase/functions/focusgate (kompyuter dasturi bilan bir xil manzil va xabarlar). */
final class Api {
    private Api() {}
    static final class Http extends IOException { final int code; Http(int c) { super("http " + c); code = c; } }

    static JSONObject call(JSONObject body) throws IOException, JSONException {
        HttpURLConnection c = (HttpURLConnection) new URL(BuildConfig.API).openConnection();
        try {
            c.setConnectTimeout(15000); c.setReadTimeout(20000); c.setRequestMethod("POST"); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("User-Agent", "Timelatch-Android/" + BuildConfig.VERSION_NAME);
            byte[] b = body.toString().getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(b.length);
            c.getOutputStream().write(b);
            int code = c.getResponseCode();
            if (code >= 300) throw new Http(code);
            InputStream in = c.getInputStream(); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] x = new byte[8192];
            for (int n; (n = in.read(x)) > 0; ) { o.write(x, 0, n); if (o.size() > 4 << 20) throw new IOException("too big"); }
            return new JSONObject(o.toString("UTF-8"));
        } finally { c.disconnect(); }
    }
}
