package io.github.jhaapad.saath;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.List;

/** Saath: play one device's sound on another over Wi-Fi, so two people can watch one screen with their own earphones. */
public final class MainActivity extends Activity implements Link.Listener {
    static final String TYPE = "_saath._tcp.";
    static final int BG = 0xff0f0d16, PANEL = 0xff1b1726, HOT = 0xffb69cff;
    Ui u; final Handler h = new Handler(Looper.getMainLooper()); Link finder; String mode = "home";
    TextView state, meter, mainBtn; LinearLayout foundBox;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); u = new Ui(this, BG, PANEL, HOT);
        Hub.delayMs = getSharedPreferences("saath", MODE_PRIVATE).getInt("delay", 120);
        if (Hub.sending) send(); else if (Hub.playing) play(); else home();
        h.post(tick);
    }
    @Override protected void onDestroy() { super.onDestroy(); h.removeCallbacksAndMessages(null); if (finder != null) finder.close(); }
    @Override public void onBackPressed() { if (!mode.equals("home")) { if (finder != null) { finder.close(); finder = null; } home(); } else super.onBackPressed(); }

    LinearLayout page(String title, String sub) {
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(BG); sv.setFitsSystemWindows(true);
        LinearLayout c = u.col(); c.setPadding(u.px(22), u.px(26), u.px(22), u.px(28)); sv.addView(c);
        c.addView(u.bold(title, 34, u.ink)); if (sub != null) u.add(c, u.text(sub, 16, u.dim), 6);
        setContentView(sv); return c;
    }

    void home() {
        mode = "home";
        LinearLayout c = page("Saath", "Play one device's sound on another, over the same Wi-Fi or hotspot. Watch on the tablet and listen on your phone with your own earphones, or let two people listen to one screen.");
        TextView s = u.button("Send this device's sound", HOT, 0xff120a24); s.setOnClickListener(v -> send()); u.add(c, s, 24);
        if (Build.VERSION.SDK_INT < 29) { s.setEnabled(false); s.setAlpha(0.4f); u.add(c, u.text("Sending needs Android 10 or newer. This device can still listen.", 14, u.dim), 6); }
        TextView p = u.button("Play sound from another device", 0xff2a2438, u.ink); p.setOnClickListener(v -> play()); u.add(c, p, 12);
        LinearLayout note = u.card(); u.add(c, note, 24);
        note.addView(u.bold("What works", 16, u.ink));
        u.add(note, u.text("YouTube, music apps, most video players and games let their sound be shared. Netflix, Prime Video and some other streaming apps block it on purpose, so the phone stays silent for them, and so do apps that turn sharing off. Phone calls are never shared.", 14, u.dim), 6);
        u.add(note, u.text("There is always a small delay, about a tenth of a second on good Wi-Fi. Pick Low delay on the listening phone for videos where lips must match.", 14, u.dim), 8);
    }

    // ---------- sending ----------
    void send() {
        mode = "send";
        LinearLayout c = page("Send sound", "Other phones running Saath on this Wi-Fi can now pick this device and hear what it plays.");
        state = u.text("", 15, u.dim); u.add(c, state, 16);
        meter = u.bold("", 18, HOT); u.add(c, meter, 8);
        mainBtn = u.button("", HOT, 0xff120a24); mainBtn.setOnClickListener(v -> { if (Hub.sending) stopService(new Intent(this, SendService.class)); else askToSend(); }); u.add(c, mainBtn, 18);
        u.add(c, u.text("Android asks before any app can copy sound. Pick \"Entire screen\" or \"Share\" when it asks; Saath only takes the sound, never the picture.", 14, u.dim), 16);
        u.add(c, u.text("If the listening phone goes quiet when you turn this device's volume all the way down, keep the volume low instead of off.", 14, u.dim), 8);
    }
    void askToSend() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS}, 7);
        else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 7);
        else project();
    }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (code != 7) return;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) project();
        else Hub.sendState = "Android only lets an app copy other apps' sound with the microphone permission. Saath never records the microphone.";
    }
    void project() { MediaProjectionManager m = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE); startActivityForResult(m.createScreenCaptureIntent(), 9); }
    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req != 9) return;
        if (res != RESULT_OK || data == null) { Hub.sendState = "Sharing was not allowed."; return; }
        Intent i = new Intent(this, SendService.class).putExtra("code", res).putExtra("data", data);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
        Hub.sendState = "";
    }

    // ---------- playing ----------
    void play() {
        mode = "play";
        LinearLayout c = page("Play sound", "Pick the device that is sending. Both must be on the same Wi-Fi or hotspot.");
        state = u.text("", 15, u.dim); u.add(c, state, 14);
        meter = u.bold("", 18, HOT); u.add(c, meter, 6);
        foundBox = u.col(); u.add(c, foundBox, 8);
        LinearLayout man = u.row(); EditText addr = u.field("or type the address, like 192.168.1.7:40123", false); man.addView(addr, new LinearLayout.LayoutParams(0, -2, 1));
        TextView go = u.chip("Connect"); go.setOnClickListener(v -> { String s = addr.getText().toString().trim(); int i = s.lastIndexOf(':'); if (i > 0) startPlay(s.substring(0, i), parse(s.substring(i + 1))); }); man.addView(go, u.gap(8));
        u.add(c, man, 10);
        u.add(c, u.text("Delay", 14, u.dim), 18);
        LinearLayout dl = u.row(); u.add(c, dl, 6);
        int[][] opts = {{60, 0}, {120, 1}, {300, 2}}; String[] names = {"Low delay", "Normal", "Smooth"};
        TextView[] chips = new TextView[3];
        for (int k = 0; k < 3; k++) { final int ms = opts[k][0]; chips[k] = u.chip(names[k]); u.on(chips[k], Hub.delayMs == ms); chips[k].setOnClickListener(v -> { Hub.delayMs = ms; getSharedPreferences("saath", MODE_PRIVATE).edit().putInt("delay", ms).apply(); for (int j = 0; j < 3; j++) u.on(chips[j], opts[j][0] == ms); }); dl.addView(chips[k], k == 0 ? new LinearLayout.LayoutParams(-2, -2) : u.gap(8)); }
        u.add(c, u.text("Smooth holds more sound back, for weak Wi-Fi. Low delay keeps lips in step on videos.", 13, u.dim), 6);
        mainBtn = u.button("Stop playing", 0xff2a2438, u.ink); mainBtn.setOnClickListener(v -> stopService(new Intent(this, PlayService.class))); u.add(c, mainBtn, 20);
        if (finder != null) finder.close();
        finder = new Link(this, TYPE, this); finder.look();
    }
    static int parse(String s) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; } }
    @SuppressWarnings("deprecation")
    void startPlay(String host, int port) {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 8);
        Intent i = new Intent(this, PlayService.class).putExtra("host", host).putExtra("port", port);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
    }

    // ---------- finding senders ----------
    @SuppressWarnings("deprecation")
    @Override public void onFound(List<NsdServiceInfo> found) {
        if (foundBox == null) return; foundBox.removeAllViews();
        for (NsdServiceInfo f : found) { TextView b = u.button("Listen to " + f.getServiceName(), HOT, 0xff120a24); b.setOnClickListener(v -> startPlay(f.getHost().getHostAddress(), f.getPort())); u.add(foundBox, b, 8); }
    }
    @Override public void onLine(String l) { }
    @Override public void onState(String s) { if (mode.equals("play") && !Hub.playing) Hub.playState = s; }

    final Runnable tick = new Runnable() { public void run() { refresh(); h.postDelayed(this, 250); } };
    void refresh() {
        if (state == null) return;
        if (mode.equals("send")) {
            String st = Hub.sendState;
            state.setText(Hub.sending ? (Hub.listeners == 0 ? "Sharing. Waiting for a phone to connect" + (st.isEmpty() ? "." : " · " + st) : "Sharing with " + Hub.listeners + (Hub.listeners == 1 ? " phone." : " phones.")) : (st.isEmpty() ? "Not sharing." : st));
            mainBtn.setText(Hub.sending ? "Stop sharing" : "Start sharing");
            meter.setText(Hub.sending ? bar(Hub.level) : "");
        } else if (mode.equals("play")) {
            state.setText(Hub.playing ? Hub.playState : (Hub.playState.isEmpty() ? "Not playing." : Hub.playState));
            meter.setText(Hub.playing ? bar(Hub.level) : "");
            mainBtn.setVisibility(Hub.playing ? View.VISIBLE : View.GONE);
            foundBox.setVisibility(Hub.playing ? View.GONE : View.VISIBLE);
        }
    }
    static String bar(float l) { int n = Math.min(20, (int) (Math.sqrt(l) * 40)); StringBuilder s = new StringBuilder("Sound  "); for (int i = 0; i < 20; i++) s.append(i < n ? '▮' : '▯'); return s.toString(); }
}
