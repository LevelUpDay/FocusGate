package app.timelatch;

import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.CountDownTimer;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.Calendar;

/** Limit tugaganda ilova ustidan chiqadigan oyna, hamda "rostdan ochasizmi?" savoli. */
public final class BlockActivity extends Activity {
    private CountDownTimer timer; private boolean dark;

    static String when(long ms, long now) {
        Calendar c = Core.cal(ms); String t = Core.two(c.get(Calendar.HOUR_OF_DAY)) + ":" + Core.two(c.get(Calendar.MINUTE));
        return Tr.g(Core.day(ms).equals(Core.day(now)) ? "opens" : "opens_tm", t);
    }

    @Override protected void onCreate(Bundle b) { super.onCreate(b); draw(getIntent()); }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); draw(i); }
    @Override protected void onDestroy() { if (timer != null) timer.cancel(); super.onDestroy(); }
    @Override protected void onStop() { super.onStop(); finish(); }
    @Override public void onBackPressed() { home(); }

    private void home() {
        startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        finish();
    }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this); t.setText(s); t.setTextSize(sp); t.setTextColor(color); t.setGravity(Gravity.CENTER); t.setLineSpacing(0, 1.2f);
        if (bold) t.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        return t;
    }
    private Button button(String s, boolean main) {
        Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setTextSize(17); b.setStateListAnimator(null);
        b.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD)); b.setPadding(dp(20), dp(14), dp(20), dp(14)); b.setMinHeight(dp(54));
        GradientDrawable g = new GradientDrawable(); g.setCornerRadius(dp(14));
        if (main) g.setColor(dark ? 0xFFE0B98E : 0xFF6F4323); else { g.setColor(Color.TRANSPARENT); g.setStroke(dp(2), dark ? 0xFF6B5647 : 0xFFD9C4AC); }
        b.setBackground(g); b.setTextColor(main ? (dark ? 0xFF22170F : 0xFFFFFFFF) : (dark ? 0xFFF3E8DC : 0xFF2C1D12));
        return b;
    }

    private void draw(Intent i) {
        if (timer != null) timer.cancel();
        dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int bg = dark ? 0xFF17110D : 0xFFFFFFFF, ink = dark ? 0xFFF3E8DC : 0xFF2C1D12, soft = dark ? 0xFFC4B09D : 0xFF6B5647;
        String name = i.getStringExtra("name"), why = i.getStringExtra("why"), mind = i.getStringExtra("mind"); long opens = i.getLongExtra("opens", 0);
        if (name == null) { finish(); return; }
        LinearLayout box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setGravity(Gravity.CENTER); box.setPadding(dp(28), dp(48), dp(28), dp(48));
        ImageView im = new ImageView(this); im.setImageResource(R.drawable.gate); box.addView(im, new LinearLayout.LayoutParams(dp(96), dp(96)));
        TextView h = text(mind == null ? Tr.g("closed", name) : Tr.g("mind_t", name), 30, ink, true); h.setPadding(0, dp(24), 0, dp(10)); box.addView(h);
        box.addView(text(mind == null ? why : Tr.g("mind_b"), 18, soft, false));
        if (opens > 0) { TextView o = text(when(opens, Store.get(this).now()), 18, ink, true); o.setPadding(0, dp(6), 0, 0); box.addView(o); }
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT); lp.topMargin = dp(36);
        LinearLayout.LayoutParams l2 = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT); l2.topMargin = dp(12);
        if (mind == null) {
            Button ok = button(Tr.g("ok"), true); ok.setOnClickListener(v -> home()); box.addView(ok, lp);
            Button s = button(Tr.g("open_app"), false); s.setOnClickListener(v -> { startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); finish(); }); box.addView(s, l2);
        } else {
            int min = i.getIntExtra("min", 15), sec = i.getIntExtra("sec", 10); String yes = Tr.g("mind_y", Tr.dur(min * 60));
            Button n = button(Tr.g("mind_n"), true); n.setOnClickListener(v -> { Store st = Store.get(this); st.event("block", mind, name, "mindful", st.now()); home(); }); box.addView(n, lp);
            Button y = button(yes, false); y.setEnabled(false); y.setAlpha(.5f); box.addView(y, l2);
            y.setOnClickListener(v -> {
                Watch.grants.put(mind, Store.get(this).now() + min * 60000L);
                Intent go = getPackageManager().getLaunchIntentForPackage(getIntent().getStringExtra("pkg") + "");
                if (go != null) startActivity(go.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED));
                finish();
            });
            timer = new CountDownTimer(sec * 1000L, 250) {
                @Override public void onTick(long left) { y.setText(yes + " · " + (left + 999) / 1000); }
                @Override public void onFinish() { y.setText(yes); y.setEnabled(true); y.setAlpha(1); }
            }.start();
        }
        ScrollView sc = new ScrollView(this); sc.setFillViewport(true); sc.setBackgroundColor(bg); sc.setFitsSystemWindows(true); sc.addView(box, new ViewGroup.LayoutParams(-1, -1));
        setContentView(sc);
        getWindow().setStatusBarColor(bg); getWindow().setNavigationBarColor(bg);
        getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }
}
