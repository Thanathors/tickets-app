package app.davids;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Locale;

public class HomeWidget extends AppWidgetProvider {
    static final String ACTION_REFRESH = "app.davids.REFRESH";
    private static final int[] ROW = {R.id.row1, R.id.row2, R.id.row3, R.id.row4, R.id.row5};
    private static final int[] DATE = {R.id.d1, R.id.d2, R.id.d3, R.id.d4, R.id.d5};
    private static final int[] TEXT = {R.id.t1, R.id.t2, R.id.t3, R.id.t4, R.id.t5};
    private static final String[] GO = {"todo", "notes", "tickets", "devlog", "wiki", "apps"};
    private static final int[] TILE = {R.id.b_todo, R.id.b_notes, R.id.b_tickets, R.id.b_devlog, R.id.b_wiki, R.id.b_apps};
    private static final String[] DOW = {"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"};
    private static final String[] MON = {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        draw(c, m, ids);                                      // instantly, from the last fetch
        refreshAsync(c, goAsync());                           // then from GitHub
    }

    @Override public void onReceive(Context c, Intent i) {
        if (ACTION_REFRESH.equals(i.getAction())) { refreshAsync(c, goAsync()); return; }
        super.onReceive(c, i);
    }

    static void refreshAsync(Context c, PendingResult p) {
        new Thread(() -> {
            try { Fetcher.refresh(c); drawAll(c); } finally { if (p != null) p.finish(); }
        }).start();
    }

    static void drawAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        draw(c, m, m.getAppWidgetIds(new ComponentName(c, HomeWidget.class)));
    }

    /** Opens the app, at a section when `go` is given (the web side reads it from the link). */
    private static PendingIntent open(Context c, int code, String go) {
        Intent i = new Intent(c, MainActivity.class);
        if (go == null) i.setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        else i.setAction(Intent.ACTION_VIEW).setData(Uri.parse("app.davids://open?go=" + go));
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static String two(int n) { return n < 10 ? "0" + n : "" + n; }
    private static String ymd(Calendar c) { return c.get(Calendar.YEAR) + "-" + two(c.get(Calendar.MONTH) + 1) + "-" + two(c.get(Calendar.DAY_OF_MONTH)); }
    private static Calendar of(String d) {
        Calendar c = Calendar.getInstance(); c.clear();
        c.set(Integer.parseInt(d.substring(0, 4)), Integer.parseInt(d.substring(5, 7)) - 1, Integer.parseInt(d.substring(8, 10)));
        return c;
    }

    /** Same wording as the web app: Today, Tomorrow, Wed 17, Jan 4 (plus the time when there is one). */
    private static String label(String due, Calendar today) {
        Calendar d = of(due.substring(0, 10));
        long n = Math.round((d.getTimeInMillis() - today.getTimeInMillis()) / 86400000.0);
        String s = n == 0 ? "Today" : n == 1 ? "Tomorrow" : n > 1 && n < 7 ? DOW[d.get(Calendar.DAY_OF_WEEK) - 1] + " " + d.get(Calendar.DAY_OF_MONTH)
                : MON[d.get(Calendar.MONTH)] + " " + d.get(Calendar.DAY_OF_MONTH) + (d.get(Calendar.YEAR) != today.get(Calendar.YEAR) ? ", " + d.get(Calendar.YEAR) : "");
        return due.length() > 10 ? s + " " + due.substring(11, 16) : s;
    }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_home);
        Calendar now = Calendar.getInstance(), today = Calendar.getInstance();
        today.set(Calendar.HOUR_OF_DAY, 0); today.set(Calendar.MINUTE, 0); today.set(Calendar.SECOND, 0); today.set(Calendar.MILLISECOND, 0);
        String t = ymd(today), nowT = two(now.get(Calendar.HOUR_OF_DAY)) + ":" + two(now.get(Calendar.MINUTE));
        Calendar endC = (Calendar) today.clone(); endC.add(Calendar.DAY_OF_MONTH, 14); String end = ymd(endC);

        // not done, due within two weeks (or already late), earliest first
        ArrayList<JSONObject> soon = new ArrayList<>();
        try {
            JSONArray all = new JSONArray(Store.cache(c));
            for (int i = 0; i < all.length(); i++) {
                JSONObject o = all.getJSONObject(i);
                if (!o.optBoolean("done") && o.getString("due").substring(0, 10).compareTo(end) <= 0) soon.add(o);
            }
            Collections.sort(soon, (a, b) -> a.optString("due").compareTo(b.optString("due")));
        } catch (Exception ignored) { }

        v.setViewVisibility(R.id.empty, View.GONE);
        v.setViewVisibility(R.id.more, View.GONE);
        for (int i = 0; i < ROW.length; i++) v.setViewVisibility(ROW[i], View.GONE);
        if (!Store.configured(c)) {
            v.setTextViewText(R.id.empty, "Open David's and connect it in Settings.");
            v.setViewVisibility(R.id.empty, View.VISIBLE);
        } else if (soon.isEmpty()) {
            v.setTextViewText(R.id.empty, "Nothing due in the next two weeks.");
            v.setViewVisibility(R.id.empty, View.VISIBLE);
        } else {
            for (int i = 0; i < ROW.length && i < soon.size(); i++) {
                JSONObject o = soon.get(i);
                String due = o.optString("due"), day = due.substring(0, 10);
                boolean over = day.compareTo(t) < 0 || (day.equals(t) && due.length() > 10 && due.substring(11, 16).compareTo(nowT) < 0);
                int color = over ? 0xFFE07A7A : day.equals(t) ? 0xFFE0A84A : 0xFF97A3B4;
                v.setViewVisibility(ROW[i], View.VISIBLE);
                v.setTextViewText(DATE[i], label(due, today));
                v.setTextColor(DATE[i], color);
                v.setTextViewText(TEXT[i], o.optString("title"));
            }
            if (soon.size() > ROW.length) {
                v.setTextViewText(R.id.more, "+" + (soon.size() - ROW.length) + " more");
                v.setViewVisibility(R.id.more, View.VISIBLE);
            }
        }

        v.setOnClickPendingIntent(R.id.panel, open(c, 100, null));
        v.setOnClickPendingIntent(R.id.title, open(c, 102, null));
        for (int i = 0; i < TILE.length; i++) v.setOnClickPendingIntent(TILE[i], open(c, i, GO[i]));
        Intent r = new Intent(c, HomeWidget.class).setAction(ACTION_REFRESH);
        v.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 103, r, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        for (int id : ids) m.updateAppWidget(id, v);
    }
}
