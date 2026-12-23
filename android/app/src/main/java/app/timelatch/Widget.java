package app.timelatch;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Bosh ekran vidjeti: bugungi vaqt va eng ko'p ishlatilgan uchta ilova. */
public final class Widget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { update(c); }

    static void update(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c); ComponentName me = new ComponentName(c, Widget.class);
        if (m == null || m.getAppWidgetIds(me).length == 0) return;
        Store st = Store.get(c); long t = st.now(); Tr.lang = st.lang;
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        List<Map.Entry<String, Integer>> l = new ArrayList<>();
        for (Map.Entry<String, Integer> e : st.day(Core.day(t)).entrySet()) if (!Core.isSection(e.getKey()) && e.getValue() >= 60) l.add(e);
        l.sort((a, b) -> b.getValue() - a.getValue());
        int total = st.total(t);
        v.setTextViewText(R.id.total, total < 60 ? Tr.g("w_empty") : Tr.dur(total));
        int[] rows = {R.id.r1, R.id.r2, R.id.r3};
        for (int i = 0; i < 3; i++) {
            v.setViewVisibility(rows[i], i < l.size() ? View.VISIBLE : View.GONE);
            if (i < l.size()) { String n = st.label(l.get(i).getKey(), t); v.setTextViewText(rows[i], (n.isEmpty() ? l.get(i).getKey() : n) + "  " + Tr.dur(l.get(i).getValue())); }
        }
        v.setOnClickPendingIntent(R.id.box, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        m.updateAppWidget(me, v);
    }
}
