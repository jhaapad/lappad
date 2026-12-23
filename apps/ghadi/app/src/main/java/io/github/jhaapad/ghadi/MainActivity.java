package io.github.jhaapad.ghadi;

import android.app.Activity;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.List;
import java.util.Locale;

/** Ghadi: a talk timer. One device shows the time to the speaker; the chair runs it from a second phone, or from the same device. */
public final class MainActivity extends Activity implements Link.Listener {
    static final String TYPE = "_ghadi._tcp.";
    static final int BG = 0xff0d1110, PANEL = 0xff18201d, HOT = 0xff6ee7a8, AMBER = 0xffffb648, RED = 0xffff4d4d;
    Ui u; SharedPreferences sp; final Handler h = new Handler(Looper.getMainLooper()); Link link;
    String mode = "home"; // home, show, remote
    // timer, kept by the device that shows it
    int total = 600; boolean running; long endAt; long pausedLeft = 600_000; String msg = ""; int warn1 = 120, warn2 = 60; boolean sound; int marked = 3;
    // what the remote last heard
    boolean rRunning; long rLeft = 600_000; int rTotal = 600; String rMsg = "";
    FrameLayout showRoot; TextView bigTime, bigMsg, status, goBtn; LinearLayout controls; View remoteBox; TextView rTime, rStatus, rGo; LinearLayout foundBox;
    ToneGenerator tone; View bar; TextView line;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        u = new Ui(this, BG, PANEL, HOT); sp = getSharedPreferences("ghadi", MODE_PRIVATE);
        total = sp.getInt("total", 600); pausedLeft = total * 1000L; warn1 = sp.getInt("warn1", 120); warn2 = sp.getInt("warn2", 60); sound = sp.getBoolean("sound", false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        home();
        h.post(tick);
    }
    @Override protected void onDestroy() { super.onDestroy(); if (link != null) link.close(); h.removeCallbacksAndMessages(null); if (tone != null) tone.release(); }
    @Override public void onBackPressed() { if (!mode.equals("home")) { if (link != null) { link.close(); link = null; } home(); } else super.onBackPressed(); }

    // ---------- home ----------
    void home() {
        mode = "home";
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(BG); sv.setFitsSystemWindows(true);
        LinearLayout c = u.col(); c.setPadding(u.px(22), u.px(28), u.px(22), u.px(28)); sv.addView(c);
        c.addView(u.bold("Ghadi", 40, u.ink));
        u.add(c, u.text("A talk timer for seminars, conferences and viva rooms. One device faces the speaker and shows the time in big colours. The chair runs it from their own phone, with no internet, over the same Wi-Fi or hotspot.", 16, u.dim), 6);
        TextView a = u.button("This device faces the speaker", HOT, 0xff04140b); a.setOnClickListener(v -> show(false)); u.add(c, a, 26);
        TextView r = u.button("This phone is the chair's remote", 0xff2a3430, u.ink); r.setOnClickListener(v -> remote()); u.add(c, r, 12);
        TextView s = u.button("Use one device for both", 0xff2a3430, u.ink); s.setOnClickListener(v -> show(true)); u.add(c, s, 12);
        TextView st = u.button("How the screen looks", 0xff2a3430, u.ink); st.setOnClickListener(v -> settings()); u.add(c, st, 12);
        u.add(c, u.text("For two devices: open Ghadi on both, put the speaker's one in front of the speaker, and pick the chair's remote on the other. They find each other on the same Wi-Fi. If they don't, type the address the speaker's screen shows.", 14, u.dim), 22);
        setContentView(sv);
        getWindow().getDecorView().setSystemUiVisibility(0);
    }

    // ---------- how the speaker's screen looks ----------
    static final String[] SCHEMES = {"Green, amber, red", "Calm blues", "High contrast", "Colour-blind safe", "Text only"};
    // normal, warning, last minute, time up (two flashes), ink on warning
    static final int[][] PAL = {{BG, AMBER, RED, RED, 0xff7a1414}, {0xff0b1424, 0xff2c4a8c, 0xff6a2c8c, 0xffb02c8c, 0xff4a1440}, {0xff000000, 0xffffff00, 0xffff0000, 0xffffffff, 0xffff0000}, {0xff0b1424, 0xffe69f00, 0xff0072b2, 0xffffffff, 0xff000000}, {0xff000000, 0xff000000, 0xff000000, 0xff000000, 0xff000000}};
    static final String[] TONES = {"Soft beep", "Bell", "Double beep", "Long tone"};
    static final int[] TONE_IDS = {ToneGenerator.TONE_PROP_BEEP, ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, ToneGenerator.TONE_PROP_BEEP2, ToneGenerator.TONE_CDMA_ABBR_ALERT};
    int scheme() { return sp.getInt("scheme", 0); }
    void settings() {
        mode = "settings";
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(BG); sv.setFitsSystemWindows(true);
        LinearLayout c = u.col(); c.setPadding(u.px(22), u.px(28), u.px(22), u.px(28)); sv.addView(c);
        c.addView(u.bold("How the screen looks", 28, u.ink));
        pick(c, "Colours", SCHEMES, "scheme");
        pick(c, "The big number shows", new String[]{"Time left", "Time used"}, "countup");
        pick(c, "When time is up", new String[]{"Flash", "Stay red"}, "noflash");
        pick(c, "Chime sound (turn on with Sound)", TONES, "tone");
        pick(c, "Chime volume", new String[]{"Quiet", "Medium", "Loud"}, "vol");
        pick(c, "A bar along the bottom showing time used", new String[]{"Show", "Hide"}, "nobar");
        pick(c, "Small line with the clock and the planned length", new String[]{"Show", "Hide"}, "noline");
        TextView back = u.button("Done", HOT, 0xff04140b); back.setOnClickListener(v -> home()); u.add(c, back, 26);
        setContentView(sv);
    }
    void pick(LinearLayout c, String title, String[] names, String key) {
        u.add(c, u.text(title, 14, u.dim), 20);
        LinearLayout wrap = u.col(); u.add(c, wrap, 6); LinearLayout row = null; TextView[] chips = new TextView[names.length];
        for (int i = 0; i < names.length; i++) {
            if (i % 2 == 0) { row = u.row(); u.add(wrap, row, 6); }
            final int idx = i; chips[i] = u.chip(names[i]); u.on(chips[i], sp.getInt(key, key.equals("vol") ? 1 : 0) == i);
            chips[i].setOnClickListener(v -> { sp.edit().putInt(key, idx).apply(); for (int k = 0; k < chips.length; k++) u.on(chips[k], k == idx); if (key.equals("tone") || key.equals("vol")) { if (tone != null) { tone.release(); tone = null; } chime(1); } });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, 1); lp.rightMargin = u.px(6); row.addView(chips[i], lp);
        }
        if (names.length % 2 == 1) row.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
    }

    // ---------- the screen the speaker sees ----------
    void show(boolean solo) {
        mode = "show";
        showRoot = new FrameLayout(this); showRoot.setBackgroundColor(BG);
        LinearLayout c = u.col(); c.setGravity(Gravity.CENTER); showRoot.addView(c, new FrameLayout.LayoutParams(-1, -1));
        bigTime = u.bold("10:00", 120, u.ink); bigTime.setGravity(Gravity.CENTER); bigTime.setTypeface(android.graphics.Typeface.create("sans-serif-condensed", android.graphics.Typeface.BOLD));
        c.addView(bigTime, new LinearLayout.LayoutParams(-1, -2));
        bigMsg = u.bold("", 34, u.ink); bigMsg.setGravity(Gravity.CENTER); bigMsg.setPadding(u.px(16), 0, u.px(16), 0); c.addView(bigMsg, new LinearLayout.LayoutParams(-1, -2));
        bar = new View(this); FrameLayout.LayoutParams bl = new FrameLayout.LayoutParams(0, u.px(10), Gravity.BOTTOM | Gravity.START); showRoot.addView(bar, bl);
        line = u.text("", 15, 0xccffffff); line.setGravity(Gravity.CENTER); c.addView(line, new LinearLayout.LayoutParams(-1, -2));
        status = u.text("", 13, 0x99ffffff); status.setGravity(Gravity.CENTER); FrameLayout.LayoutParams sl = new FrameLayout.LayoutParams(-1, -2, Gravity.TOP); sl.topMargin = u.px(14); showRoot.addView(status, sl);
        controls = controlPanel(true); FrameLayout.LayoutParams cl = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM); showRoot.addView(controls, cl);
        controls.setVisibility(solo ? View.VISIBLE : View.GONE);
        bigTime.setOnClickListener(v -> controls.setVisibility(controls.getVisibility() == View.VISIBLE ? View.GONE : View.VISIBLE));
        setContentView(showRoot);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        if (!solo) { link = new Link(this, TYPE, this); link.host("Ghadi on " + Build.MODEL); }
        status.setText(solo ? "Tap the time to hide or show the buttons" : "Starting…");
        fit();
    }
    void fit() { bigTime.post(() -> { float w = showRoot.getWidth(); if (w <= 0) return; bigTime.setTextSize(TypedValue.COMPLEX_UNIT_PX, Math.min(w / 3.3f, showRoot.getHeight() * 0.42f)); }); }
    @Override public void onConfigurationChanged(android.content.res.Configuration c) { super.onConfigurationChanged(c); if (mode.equals("show")) fit(); }

    /** The buttons: used under the timer when one device does both, and on the chair's remote. */
    LinearLayout controlPanel(boolean local) {
        LinearLayout p = u.col(); p.setBackgroundColor(0xee0d1110); p.setPadding(u.px(12), u.px(10), u.px(12), u.px(14));
        LinearLayout r1 = u.row();
        TextView go = u.button("Start", HOT, 0xff04140b); go.setOnClickListener(v -> cmd(running(local) ? "PAUSE" : "GO", local)); r1.addView(go, new LinearLayout.LayoutParams(0, -2, 1.4f));
        if (local) goBtn = go; else rGo = go;
        TextView rs = u.chip("Reset"); rs.setOnClickListener(v -> cmd("RESET", local)); r1.addView(rs, u.gap(8));
        TextView m1 = u.chip("−1 min"); m1.setOnClickListener(v -> cmd("ADD -60", local)); r1.addView(m1, u.gap(8));
        TextView p1 = u.chip("+1 min"); p1.setOnClickListener(v -> cmd("ADD 60", local)); r1.addView(p1, u.gap(8));
        p.addView(r1);
        HorizontalScrollView hs = new HorizontalScrollView(this); hs.setHorizontalScrollBarEnabled(false); LinearLayout r2 = u.row(); hs.addView(r2);
        r2.addView(u.text("Talk  ", 13, u.dim));
        for (int m : new int[]{3, 5, 7, 10, 12, 15, 20, 30, 45}) { TextView t = u.chip(m + " min"); t.setOnClickListener(v -> cmd("SET " + (m * 60), local)); r2.addView(t, u.gap(6)); }
        p.addView(hs, u.lp(-1, -2, 0, 10));
        HorizontalScrollView hs2 = new HorizontalScrollView(this); hs2.setHorizontalScrollBarEnabled(false); LinearLayout r3 = u.row(); hs2.addView(r3);
        r3.addView(u.text("Show  ", 13, u.dim));
        for (String s : new String[]{"2 minutes left", "Please wrap up", "Time for questions", "Slow down a little", "A little louder", "Last question", "Thank you"}) { TextView t = u.chip(s); t.setOnClickListener(v -> cmd("MSG " + s, local)); r3.addView(t, u.gap(6)); }
        TextView clr = u.chip("Clear"); clr.setOnClickListener(v -> cmd("CLR", local)); r3.addView(clr, u.gap(6));
        p.addView(hs2, u.lp(-1, -2, 0, 8));
        LinearLayout r4 = u.row(); EditText own = u.field("Your own message", false); r4.addView(own, new LinearLayout.LayoutParams(0, -2, 1));
        TextView send = u.chip("Show it"); send.setOnClickListener(v -> { String s = own.getText().toString().trim(); if (!s.isEmpty()) { cmd("MSG " + s, local); own.setText(""); } }); r4.addView(send, u.gap(8));
        p.addView(r4, u.lp(-1, -2, 0, 8));
        HorizontalScrollView hs3 = new HorizontalScrollView(this); hs3.setHorizontalScrollBarEnabled(false); LinearLayout r5 = u.row(); hs3.addView(r5);
        r5.addView(u.text("Amber at  ", 13, u.dim));
        for (int s : new int[]{60, 120, 180, 300}) { TextView t = u.chip(clock(s * 1000L)); t.setOnClickListener(v -> cmd("WARN " + s + " " + Math.min(warn2, s / 2), local)); r5.addView(t, u.gap(6)); }
        r5.addView(u.text("   Red at  ", 13, u.dim));
        for (int s : new int[]{30, 60, 120}) { TextView t = u.chip(clock(s * 1000L)); t.setOnClickListener(v -> cmd("WARN " + Math.max(warn1, s + 30) + " " + s, local)); r5.addView(t, u.gap(6)); }
        TextView snd = u.chip("Chime at the marks"); snd.setOnClickListener(v -> cmd("SOUND", local)); r5.addView(snd, u.gap(12));
        p.addView(hs3, u.lp(-1, -2, 0, 8));
        return p;
    }
    boolean running(boolean local) { return local ? running : rRunning; }
    void cmd(String c, boolean local) { if (local) apply(c); else if (link != null && link.connected()) link.send(c); else toast("Not connected yet"); }

    void apply(String c) {
        long now = SystemClock.elapsedRealtime();
        if (c.equals("GO")) { if (!running) { running = true; endAt = now + pausedLeft; } }
        else if (c.equals("PAUSE")) { if (running) { pausedLeft = endAt - now; running = false; } }
        else if (c.equals("RESET")) { running = false; pausedLeft = total * 1000L; marked = 3; }
        else if (c.startsWith("SET ")) { total = Math.max(30, num(c.substring(4))); sp.edit().putInt("total", total).apply(); running = false; pausedLeft = total * 1000L; marked = 3; }
        else if (c.startsWith("ADD ")) { long d = num(c.substring(4)) * 1000L; if (running) endAt += d; else pausedLeft += d; }
        else if (c.startsWith("MSG ")) { msg = c.substring(4); buzz(); }
        else if (c.equals("CLR")) msg = "";
        else if (c.startsWith("WARN ")) { String[] p = c.split(" "); warn1 = num(p[1]); warn2 = num(p[2]); sp.edit().putInt("warn1", warn1).putInt("warn2", warn2).apply(); toast("Amber at " + clock(warn1 * 1000L) + ", red at " + clock(warn2 * 1000L)); }
        else if (c.equals("SOUND")) { sound = !sound; sp.edit().putBoolean("sound", sound).apply(); toast(sound ? "A soft chime at amber, red and time up" : "No chime"); }
        broadcast();
    }
    static int num(String s) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; } }
    long left() { return running ? endAt - SystemClock.elapsedRealtime() : pausedLeft; }

    final Runnable tick = new Runnable() { public void run() { draw(); h.postDelayed(this, 200); } };
    long lastSent;
    void draw() {
        if (mode.equals("show") && bigTime != null) {
            long l = left(); int[] P = PAL[Math.min(PAL.length - 1, scheme())]; int col = P[0], ink = u.ink; boolean textOnly = scheme() == 4;
            boolean flashOn = sp.getInt("noflash", 0) == 0 && (SystemClock.elapsedRealtime() / 500) % 2 == 0;
            if (l <= 0) { col = flashOn ? P[3] : P[4]; if (scheme() == 2 || scheme() == 3) ink = flashOn ? 0xff000000 : 0xffffffff; if (textOnly) ink = flashOn ? RED : 0xffffffff; }
            else if (l <= warn2 * 1000L) { col = P[2]; if (textOnly) ink = RED; if (scheme() == 2) ink = 0xffffffff; }
            else if (l <= warn1 * 1000L) { col = P[1]; ink = scheme() == 1 ? 0xffffffff : 0xff1a1000; if (textOnly) ink = AMBER; }
            showRoot.setBackgroundColor(col); bigTime.setTextColor(ink); bigMsg.setTextColor(ink); line.setTextColor(ink == u.ink ? 0xccffffff : ink);
            boolean up = sp.getInt("countup", 0) == 1; long used = total * 1000L - l;
            bigTime.setText(up ? clock(Math.max(0, used)) : l < 0 ? "+" + clock(-l) : clock(l));
            line.setVisibility(sp.getInt("noline", 0) == 0 ? View.VISIBLE : View.GONE);
            line.setText(new java.text.SimpleDateFormat("h:mm a", java.util.Locale.getDefault()).format(new java.util.Date()) + "  ·  " + clock(total * 1000L) + " planned" + (up && l < 0 ? "  ·  " + clock(-l) + " over" : ""));
            if (sp.getInt("nobar", 0) == 0) { FrameLayout.LayoutParams blp = (FrameLayout.LayoutParams) bar.getLayoutParams(); blp.width = (int) (showRoot.getWidth() * Math.min(1, Math.max(0, used / (double) (total * 1000L)))); bar.setLayoutParams(blp); bar.setBackgroundColor(ink == u.ink ? HOT : ink); bar.setVisibility(View.VISIBLE); } else bar.setVisibility(View.GONE);
            bigMsg.setText(msg); bigMsg.setVisibility(msg.isEmpty() ? View.GONE : View.VISIBLE);
            if (goBtn != null) goBtn.setText(running ? "Pause" : l < total * 1000L ? "Go on" : "Start");
            int stage = l <= 0 ? 0 : l <= warn2 * 1000L ? 1 : l <= warn1 * 1000L ? 2 : 3;
            if (running && stage < marked) { marked = stage; buzz(); if (sound) chime(stage); }
            if (link != null && link.connected() && SystemClock.elapsedRealtime() - lastSent > 900) broadcast();
        } else if (mode.equals("remote") && rTime != null) {
            long l = rRunning ? rLeft - (SystemClock.elapsedRealtime() - rHeardAt) : rLeft;
            rTime.setText(l < 0 ? "+" + clock(-l) : clock(l));
            rTime.setTextColor(l <= 0 ? RED : l <= warn2 * 1000L ? RED : l <= warn1 * 1000L ? AMBER : u.ink);
            if (rGo != null) rGo.setText(rRunning ? "Pause" : l < rTotal * 1000L ? "Go on" : "Start");
        }
    }
    void broadcast() { if (link == null || !link.connected()) return; lastSent = SystemClock.elapsedRealtime(); link.send("ST " + (running ? 1 : 0) + " " + left() + " " + total + " " + warn1 + " " + warn2 + " " + msg); }
    void buzz() { try { Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE); if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(180, VibrationEffect.DEFAULT_AMPLITUDE)); else v.vibrate(180); } catch (Exception ignored) { } }
    void chime(int stage) { try { if (tone == null) tone = new ToneGenerator(AudioManager.STREAM_MUSIC, new int[]{30, 60, 95}[Math.min(2, sp.getInt("vol", 1))]); int t = TONE_IDS[Math.min(TONE_IDS.length - 1, sp.getInt("tone", 0))]; tone.startTone(stage == 0 ? ToneGenerator.TONE_PROP_BEEP2 : t, stage == 0 ? 600 : 260); } catch (Exception ignored) { } }
    static String clock(long ms) { long s = (ms + 999) / 1000; return s >= 3600 ? String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, (s / 60) % 60, s % 60) : String.format(Locale.ROOT, "%d:%02d", s / 60, s % 60); }

    // ---------- the chair's remote ----------
    long rHeardAt;
    void remote() {
        mode = "remote";
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(BG); sv.setFitsSystemWindows(true);
        LinearLayout c = u.col(); c.setPadding(u.px(16), u.px(18), u.px(16), u.px(24)); sv.addView(c);
        c.addView(u.bold("Chair's remote", 26, u.ink));
        rStatus = u.text("Looking for the speaker's screen…", 14, u.dim); u.add(c, rStatus, 4);
        foundBox = u.col(); u.add(c, foundBox, 8);
        LinearLayout manual = u.row(); EditText addr = u.field("or type the address, like 192.168.1.5:41234", false); manual.addView(addr, new LinearLayout.LayoutParams(0, -2, 1));
        TextView conn = u.chip("Connect"); conn.setOnClickListener(v -> { String s = addr.getText().toString().trim(); int i = s.lastIndexOf(':'); if (i > 0) link.connect(s.substring(0, i), num(s.substring(i + 1))); else toast("Type it as address:port"); }); manual.addView(conn, u.gap(8));
        u.add(c, manual, 8);
        rTime = u.bold("–:––", 72, u.ink); rTime.setGravity(Gravity.CENTER); u.add(c, rTime, 14);
        LinearLayout panel = controlPanel(false); u.add(c, panel, 6);
        setContentView(sv);
        link = new Link(this, TYPE, this); link.look();
    }

    // ---------- link ----------
    @Override public void onLine(String l) {
        if (mode.equals("show")) { if (l.startsWith("HELLO")) broadcast(); else apply(l); }
        else if (mode.equals("remote") && l.startsWith("ST ")) {
            String[] p = l.split(" ", 7); if (p.length < 6) return;
            rRunning = p[1].equals("1"); rLeft = Long.parseLong(p[2]); rTotal = num(p[3]); warn1 = num(p[4]); warn2 = num(p[5]); rMsg = p.length > 6 ? p[6] : ""; rHeardAt = SystemClock.elapsedRealtime();
            rStatus.setText(rMsg.isEmpty() ? "Connected" : "Connected · showing: " + rMsg);
        }
    }
    @Override public void onState(String s) {
        if (mode.equals("show") && status != null) status.setText(s.equals("Connected") ? "The chair is connected · tap the time for buttons" : s);
        if (mode.equals("remote") && rStatus != null) { rStatus.setText(s); if (s.equals("Connected")) { link.send("HELLO"); foundBox.removeAllViews(); } }
    }
    @Override public void onFound(List<NsdServiceInfo> found) {
        if (!mode.equals("remote") || foundBox == null || (link != null && link.connected())) return;
        foundBox.removeAllViews();
        for (NsdServiceInfo f : found) { TextView b = u.button("Connect to " + f.getServiceName(), HOT, 0xff04140b); b.setOnClickListener(v -> link.connect(f)); u.add(foundBox, b, 6); }
        if (found.size() == 1 && !autoTried) { autoTried = true; link.connect(found.get(0)); }
    }
    boolean autoTried;
    void toast(String s) { android.widget.Toast.makeText(this, s, android.widget.Toast.LENGTH_SHORT).show(); }
}
