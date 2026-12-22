package io.github.jhaapad.ginti;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.GridLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.FileWriter;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Ginti: count with big buttons, alone or with friends on other phones, and get the counts by time as a spreadsheet. */
public final class MainActivity extends Activity implements Link.Listener {
    static final String TYPE = "_ginti._tcp.";
    static final int BG = 0xff0c1012, PANEL = 0xff172024, HOT = 0xff5cd2ff;
    static final int[] COLS = {0xff5cd2ff, 0xffffb35c, 0xff7ee081, 0xffff7aa8, 0xffc49bff, 0xffffe066, 0xff6ef0d0, 0xffff8a65, 0xff9fb4ff, 0xffe0e0e0};
    static final String[][] KITS = {
        {"Traffic", "Car,Two-wheeler,Auto,E-rickshaw,Bus,Truck,Cycle,Pedestrian"},
        {"People", "Men,Women,Children,Older people"},
        {"Entry and exit", "In,Out"},
        {"Bus stop", "Boarded,Got off,Left behind"},
    };
    Ui u; SharedPreferences sp; final Handler h = new Handler(Looper.getMainLooper()); Link link; String mode = "home";
    String[] cats = {}; final Map<String, Integer> totals = new LinkedHashMap<>(), mine = new LinkedHashMap<>(); int binMin = 15;
    final List<String[]> log = new ArrayList<>(); long t0; boolean host; String me = Build.MODEL; File logFile;
    TextView head, sub; final List<TextView> btns = new ArrayList<>();

    @Override protected void onCreate(Bundle b) { super.onCreate(b); u = new Ui(this, BG, PANEL, HOT); sp = getSharedPreferences("ginti", MODE_PRIVATE); getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); home(); h.post(tick); }
    @Override protected void onDestroy() { super.onDestroy(); h.removeCallbacksAndMessages(null); if (link != null) link.close(); }
    @Override public void onBackPressed() { if (mode.equals("count")) { toast("Press Finish to end the count"); return; } if (!mode.equals("home")) { if (link != null) { link.close(); link = null; } home(); } else super.onBackPressed(); }

    LinearLayout page(String title, String s) {
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(BG); sv.setFitsSystemWindows(true);
        LinearLayout c = u.col(); c.setPadding(u.px(20), u.px(22), u.px(20), u.px(26)); sv.addView(c);
        c.addView(u.bold(title, 32, u.ink)); if (s != null) u.add(c, u.text(s, 15, u.dim), 6); setContentView(sv); return c;
    }
    void home() {
        mode = "home";
        LinearLayout c = page("Ginti", "Count with big buttons: vehicles at a junction, people at a gate, passengers at a stop. Count alone, or have friends join on their phones over the same Wi-Fi or hotspot and see one running total. At the end you get the counts in time blocks, ready for a spreadsheet.");
        u.add(c, u.bold("What are you counting?", 18, u.ink), 20);
        for (String[] k : KITS) { TextView b = u.button(k[0] + "  ·  " + k[1].replace(",", ", "), PANEL, u.ink); b.setGravity(Gravity.START); b.setTextSize(15); b.setOnClickListener(v -> setup(k[1])); u.add(c, b, 8); }
        EditText own = u.field("Or your own, with commas: Red, Blue, Green", false); own.setText(sp.getString("own", "")); u.add(c, own, 10);
        TextView ob = u.chip("Count these"); ob.setOnClickListener(v -> { String s = own.getText().toString().trim(); if (s.split(",").length < 1 || s.isEmpty()) { toast("Type the things to count, with commas"); return; } sp.edit().putString("own", s).apply(); setup(s); }); u.add(c, ob, 6);
        TextView join = u.button("Join a friend's count", HOT, 0xff00141c); join.setOnClickListener(v -> joinPage()); u.add(c, join, 26);
    }
    void setup(String list) {
        List<String> l = new ArrayList<>(); for (String s : list.split(",")) { s = s.trim(); if (!s.isEmpty() && !l.contains(s) && l.size() < 10) l.add(s); }
        cats = l.toArray(new String[0]);
        LinearLayout c = page("Count in blocks of", "The spreadsheet adds up the counts for each block of time. Traffic surveys usually use 15 minutes.");
        LinearLayout r = u.row(); u.add(c, r, 12);
        for (int m : new int[]{5, 10, 15, 30, 60}) { TextView t = u.chip(m + " min"); t.setOnClickListener(v -> { binMin = m; start(true); }); r.addView(t, m == 5 ? new LinearLayout.LayoutParams(-2, -2) : u.gap(8)); }
    }
    void joinPage() {
        mode = "join";
        LinearLayout c = page("Join a count", "Your friend starts the count on their phone first. Then it shows up here.");
        head = u.text("Looking…", 15, u.dim); u.add(c, head, 12);
        LinearLayout found = u.col(); found.setTag("found"); u.add(c, found, 8); foundBox = found;
        LinearLayout man = u.row(); EditText addr = u.field("or type the address their screen shows", false); man.addView(addr, new LinearLayout.LayoutParams(0, -2, 1));
        TextView go = u.chip("Join"); go.setOnClickListener(v -> { String s = addr.getText().toString().trim(); int i = s.lastIndexOf(':'); if (i > 0) link.connect(s.substring(0, i), num(s.substring(i + 1))); }); man.addView(go, u.gap(8)); u.add(c, man, 8);
        link = new Link(this, TYPE, this); link.look();
    }
    LinearLayout foundBox;

    // ---------- counting ----------
    void start(boolean asHost) {
        host = asHost; mode = "count"; t0 = System.currentTimeMillis(); totals.clear(); mine.clear(); log.clear();
        for (String s : cats) { totals.put(s, 0); mine.put(s, 0); }
        if (host) {
            logFile = new File(getExternalFilesDir(null), "count-" + stamp(t0) + ".csv");
            try (FileWriter w = new FileWriter(logFile)) { w.write("time,seconds,counter,item,change\n"); } catch (Exception ignored) { }
            if (link == null) { link = new Link(this, TYPE, this); link.host("Ginti: " + android.text.TextUtils.join(", ", cats)); }
        }
        LinearLayout c = u.col(); c.setBackgroundColor(BG); c.setPadding(u.px(10), u.px(10), u.px(10), u.px(10)); c.setFitsSystemWindows(true);
        LinearLayout top = u.row(); c.addView(top);
        LinearLayout tl = u.col(); top.addView(tl, new LinearLayout.LayoutParams(0, -2, 1));
        head = u.bold("0", 30, u.ink); tl.addView(head); sub = u.text("", 13, u.dim); tl.addView(sub);
        TextView fin = u.chip("Finish"); fin.setOnClickListener(v -> finishCount()); top.addView(fin);
        GridLayout g = new GridLayout(this); int colsN = cats.length <= 3 ? 1 : 2; g.setColumnCount(colsN); btns.clear();
        int rows = (cats.length + colsN - 1) / colsN;
        for (int i = 0; i < cats.length; i++) {
            final String cat = cats[i]; TextView b = u.bold("", 22, 0xff0c1012); b.setGravity(Gravity.CENTER); b.setBackground(u.round(COLS[i % COLS.length], 22));
            b.setOnClickListener(v -> tap(cat, 1)); b.setOnLongClickListener(v -> { tap(cat, -1); toast("Took one off " + cat); return true; });
            GridLayout.LayoutParams lp = new GridLayout.LayoutParams(GridLayout.spec(i / colsN, 1f), GridLayout.spec(i % colsN, 1f)); lp.width = 0; lp.height = 0; lp.setMargins(u.px(5), u.px(5), u.px(5), u.px(5));
            g.addView(b, lp); btns.add(b);
        }
        c.addView(g, u.lp(-1, 0, 1, 8));
        c.addView(u.text("Tap to add one. Press and hold to take one off.", 12, u.dim));
        setContentView(c); paint();
    }
    void tap(String cat, int d) {
        if (d < 0 && mine.get(cat) <= 0) return;
        mine.put(cat, mine.get(cat) + d); buzz(d > 0 ? 25 : 80);
        if (host) record(me, cat, d, System.currentTimeMillis());
        else if (link != null && link.connected()) { totals.put(cat, Math.max(0, totals.get(cat) + d)); link.send("TAP " + d + " " + cat); }
        else toast("Not connected to the count. Your taps are kept on this phone.");
        paint();
    }
    void record(String who, String cat, int d, long t) {
        if (!totals.containsKey(cat)) return;
        totals.put(cat, Math.max(0, totals.get(cat) + d));
        String[] row = {iso(t), String.valueOf((t - t0) / 1000), who, cat, String.valueOf(d)}; log.add(row);
        try (FileWriter w = new FileWriter(logFile, true)) { w.write(csvRow(row)); } catch (Exception ignored) { }
        if (link != null) link.send("TOT " + totals.get(cat) + " " + cat);
        paint();
    }
    void paint() {
        if (!mode.equals("count") || head == null) return;
        int all = 0; for (int v : totals.values()) all += v; head.setText(all + " counted");
        for (int i = 0; i < cats.length; i++) { int t = totals.get(cats[i]), m = mine.get(cats[i]); btns.get(i).setText(cats[i] + "\n" + t + (link != null && link.count() > 0 && m != t ? "\n(you " + m + ")" : "")); }
    }
    final Runnable tick = new Runnable() { public void run() { if (mode.equals("count") && sub != null) { long s = (System.currentTimeMillis() - t0) / 1000; sub.setText(String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, (s / 60) % 60, s % 60) + (host ? (link != null && link.count() > 0 ? " · " + link.count() + " friend" + (link.count() > 1 ? "s" : "") + " counting · " : " · ") + Link.myIp() + ":" + link.port : link != null && link.connected() ? " · joined" : " · not connected")); } h.postDelayed(this, 1000); } };

    // ---------- link ----------
    @Override public void onLine(String l) {
        String[] p = l.split(" ", 3);
        if (host) {
            if (p[0].equals("HELLO")) { link.send("CATS " + binMin + " " + android.text.TextUtils.join("|", cats)); for (String c : cats) link.send("TOT " + totals.get(c) + " " + c); }
            else if (p[0].equals("TAP") && p.length == 3) record("friend", p[2], num(p[1]), System.currentTimeMillis());
        } else {
            if (p[0].equals("CATS") && p.length == 3 && !mode.equals("count")) { binMin = num(p[1]); cats = p[2].split("\\|"); start(false); }
            else if (p[0].equals("TOT") && p.length == 3 && totals.containsKey(p[2])) { totals.put(p[2], num(p[1])); paint(); }
            else if (p[0].equals("END")) { toast("Your friend finished the count. The spreadsheet is on their phone."); mode = "done"; if (link != null) link.close(); link = null; home(); }
        }
    }
    @Override public void onState(String s) {
        if (mode.equals("join") && head != null) { head.setText(s); if (s.equals("Connected")) link.send("HELLO"); }
        if (mode.equals("count")) paint();
    }
    @SuppressWarnings("deprecation")
    @Override public void onFound(List<NsdServiceInfo> found) {
        if (!mode.equals("join") || foundBox == null || (link != null && link.connected())) return;
        foundBox.removeAllViews();
        for (NsdServiceInfo f : found) { TextView b = u.button(f.getServiceName(), HOT, 0xff00141c); b.setOnClickListener(v -> link.connect(f)); u.add(foundBox, b, 6); }
    }

    // ---------- the end ----------
    void finishCount() {
        if (!host) { if (link != null) link.close(); link = null; toast("You left the count. The spreadsheet is on the phone that started it."); home(); return; }
        if (link != null) { link.send("END"); link.close(); link = null; }
        mode = "done";
        String name = "Ginti " + stamp(t0);
        StringBuilder bins = new StringBuilder("block start,block end"); for (String c : cats) bins.append(',').append(q(c)); bins.append(",total\n");
        long span = Math.max(1, (System.currentTimeMillis() - t0)); int nb = (int) Math.ceil(span / (binMin * 60000.0)); int[][] m = new int[nb][cats.length];
        for (String[] r : log) { int b = (int) Math.min(nb - 1, Long.parseLong(r[1]) / (binMin * 60L)); int ci = Arrays.asList(cats).indexOf(r[3]); if (ci >= 0) m[b][ci] += num(r[4]); }
        for (int b = 0; b < nb; b++) { bins.append(hm(t0 + b * binMin * 60000L)).append(',').append(hm(t0 + (b + 1) * binMin * 60000L)); int tot = 0; for (int ci = 0; ci < cats.length; ci++) { bins.append(',').append(m[b][ci]); tot += m[b][ci]; } bins.append(',').append(tot).append('\n'); }
        Uri a = save(name + " by " + binMin + " min.csv", bins.toString()); StringBuilder ev = new StringBuilder("time,seconds,counter,item,change\n"); for (String[] r : log) ev.append(csvRow(r)); Uri e = save(name + " every tap.csv", ev.toString());
        LinearLayout c = page("Done", null);
        int all = 0; for (int v : totals.values()) all += v;
        u.add(c, u.text(all + " counted over " + (span / 60000) + " minutes, in " + nb + " blocks of " + binMin + " minutes.", 16, u.ink), 8);
        for (String s : cats) u.add(c, u.text(s + ": " + totals.get(s), 15, u.dim), 4);
        u.add(c, u.text(a != null ? "Two spreadsheets are in Download/Ginti: the counts by block, and every tap with its time and phone." : "The spreadsheets are in this app's folder.", 14, u.dim), 14);
        if (a != null) { TextView sh = u.button("Share the counts", HOT, 0xff00141c); sh.setOnClickListener(v -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/csv").putExtra(Intent.EXTRA_STREAM, a).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Share"))); u.add(c, sh, 14); }
        TextView again = u.chip("New count"); again.setOnClickListener(v -> home()); u.add(c, again, 10);
    }
    Uri save(String name, String text) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues cv = new ContentValues(); cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name); cv.put(MediaStore.MediaColumns.MIME_TYPE, "text/csv"); cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Ginti");
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                try (OutputStream o = getContentResolver().openOutputStream(uri)) { o.write(text.getBytes("UTF-8")); } return uri;
            }
            try (FileOutputStream o = new FileOutputStream(new File(getExternalFilesDir(null), name))) { o.write(text.getBytes("UTF-8")); }
        } catch (Exception ignored) { }
        return null;
    }
    static String q(String s) { return s.contains(",") || s.contains("\"") ? "\"" + s.replace("\"", "\"\"") + "\"" : s; }
    static String csvRow(String[] r) { StringBuilder b = new StringBuilder(); for (int i = 0; i < r.length; i++) { if (i > 0) b.append(','); b.append(q(r[i])); } return b.append('\n').toString(); }
    static String iso(long t) { return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT).format(new Date(t)); }
    static String hm(long t) { return new SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date(t)); }
    static String stamp(long t) { return new SimpleDateFormat("yyyy-MM-dd HHmm", Locale.ROOT).format(new Date(t)); }
    static int num(String s) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; } }
    void buzz(int ms) { try { Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE); if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, 120)); else v.vibrate(ms); } catch (Exception ignored) { } }
    void toast(String s) { android.widget.Toast.makeText(this, s, android.widget.Toast.LENGTH_SHORT).show(); }
}
