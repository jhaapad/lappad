package io.github.jhaapad.dohra;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Dohra: record a conversation on two phones at once, one near each person, and get one stereo file with each voice on its own side. */
public final class MainActivity extends Activity implements Link.Listener {
    static final String TYPE = "_dohra._tcp.";
    static final int BG = 0xff0e1014, PANEL = 0xff191d24, HOT = 0xffffa45c;
    Ui u; final Handler h = new Handler(Looper.getMainLooper()); Link link; String mode = "home"; SharedPreferences sp;
    TextView state, clock, meter, bigBtn, markBtn, otherLvl; LinearLayout foundBox, doneBox;
    // clock matching, on the lead phone
    double offset = 0, bestRtt = 1e9; int pings; boolean synced;
    double otherLevel; final List<double[]> marks = new ArrayList<>(); String takeName; double otherStartMs, otherEndMs;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); u = new Ui(this, BG, PANEL, HOT); sp = getSharedPreferences("dohra", MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        home(); h.post(tick);
    }
    @Override protected void onDestroy() { super.onDestroy(); h.removeCallbacksAndMessages(null); if (link != null) link.close(); }
    @Override public void onBackPressed() { if (RecService.on) { toast("Stop the recording first"); return; } if (!mode.equals("home")) { if (link != null) { link.close(); link = null; } home(); } else super.onBackPressed(); }

    LinearLayout page(String title, String sub) {
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(BG); sv.setFitsSystemWindows(true);
        LinearLayout c = u.col(); c.setPadding(u.px(22), u.px(24), u.px(22), u.px(28)); sv.addView(c);
        c.addView(u.bold(title, 32, u.ink)); if (sub != null) u.add(c, u.text(sub, 15, u.dim), 6);
        setContentView(sv); return c;
    }
    void home() {
        mode = "home";
        LinearLayout c = page("Dohra", "Record an interview on two phones at once, one near you and one near the other person. Dohra lines the two up to the millisecond and gives you one stereo file: your voice on the left, theirs on the right. Each voice comes out clear, and transcribing is easier when you can tell who spoke.");
        TextView a = u.button("This phone stays with me", HOT, 0xff1e0e00); a.setOnClickListener(v -> lead()); u.add(c, a, 22);
        TextView o = u.button("This phone goes near the other person", 0xff2a2f38, u.ink); o.setOnClickListener(v -> other()); u.add(c, o, 12);
        LinearLayout n = u.card(); u.add(c, n, 22);
        n.addView(u.bold("How", 16, u.ink));
        u.add(n, u.text("1. Both phones on the same Wi-Fi, or one phone's hotspot. No internet is needed.\n2. Open Dohra on both. Pick \"near the other person\" on the second phone first, then \"stays with me\" on yours.\n3. Start and stop from your phone. The second phone records too, then sends its sound to yours, which makes the stereo file.\n4. Ask for consent before you record, as you would with any recorder.", 14, u.dim), 6);
    }

    // ---------- the second phone ----------
    void other() {
        mode = "other";
        LinearLayout c = page("Near the other person", "Put this phone close to them, screen up. Recording is started and stopped from your own phone.");
        state = u.text("", 15, u.dim); u.add(c, state, 14);
        clock = u.bold("", 54, u.ink); u.add(c, clock, 10);
        meter = u.bold("", 18, HOT); u.add(c, meter, 4);
        if (!mic()) return;
        link = new Link(this, TYPE, this); link.host("Dohra on " + Build.MODEL);
    }

    // ---------- your phone ----------
    void lead() {
        mode = "lead";
        LinearLayout c = page("Your phone", null);
        state = u.text("Looking for the second phone…", 15, u.dim); u.add(c, state, 6);
        foundBox = u.col(); u.add(c, foundBox, 8);
        LinearLayout man = u.row(); EditText addr = u.field("or type the address the second phone shows", false); man.addView(addr, new LinearLayout.LayoutParams(0, -2, 1));
        TextView go = u.chip("Connect"); go.setOnClickListener(v -> { String s = addr.getText().toString().trim(); int i = s.lastIndexOf(':'); if (i > 0) link.connect(s.substring(0, i), num(s.substring(i + 1))); }); man.addView(go, u.gap(8)); u.add(c, man, 8);
        clock = u.bold("0:00", 54, u.ink); u.add(c, clock, 16);
        meter = u.bold("", 16, HOT); u.add(c, meter, 4);
        otherLvl = u.bold("", 16, 0xff7cc4ff); u.add(c, otherLvl, 2);
        LinearLayout r = u.row(); u.add(c, r, 16);
        bigBtn = u.button("Start recording", HOT, 0xff1e0e00); bigBtn.setOnClickListener(v -> { if (RecService.on) stopBoth(); else startBoth(); }); r.addView(bigBtn, new LinearLayout.LayoutParams(0, -2, 1));
        markBtn = u.chip("Mark"); markBtn.setOnClickListener(v -> { if (RecService.on) { marks.add(new double[]{RecService.now() - RecService.startMs, marks.size() + 1}); toast("Marked at " + fmt((long) (RecService.now() - RecService.startMs))); } }); r.addView(markBtn, u.gap(8));
        TextView solo = u.chip("Record on this phone only"); solo.setOnClickListener(v -> { if (!RecService.on) startBoth(); }); u.add(c, solo, 10);
        doneBox = u.col(); u.add(c, doneBox, 18);
        if (!mic()) return;
        link = new Link(this, TYPE, this); link.look();
    }
    boolean mic() {
        List<String> need = new ArrayList<>(); need.add(Manifest.permission.RECORD_AUDIO); if (Build.VERSION.SDK_INT >= 33) need.add(Manifest.permission.POST_NOTIFICATIONS);
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { requestPermissions(need.toArray(new String[0]), 5); return false; }
        return true;
    }
    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { if (mode.equals("lead")) lead(); else if (mode.equals("other")) other(); } else toast("Dohra needs the microphone to record."); }

    File dir() { File d = new File(getExternalFilesDir(Environment.DIRECTORY_MUSIC), "Dohra"); d.mkdirs(); return d; }
    void rec(String name) { Intent i = new Intent(this, RecService.class).putExtra("path", new File(dir(), name).getAbsolutePath()); if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i); }

    void startBoth() {
        takeName = "Dohra " + new SimpleDateFormat("yyyy-MM-dd HHmm", Locale.ROOT).format(new Date()); marks.clear(); doneBox.removeAllViews(); otherStartMs = 0;
        double at = RecService.now() + 700;
        if (link != null && link.connected()) link.send("REC " + (at + offset));
        h.postDelayed(() -> rec("me.pcm"), 700);
        state.setText(link != null && link.connected() ? "Recording on both phones" : "Recording on this phone only");
    }
    void stopBoth() {
        startService(new Intent(this, RecService.class).setAction("stop"));
        if (link != null && link.connected()) { link.send("STOP"); state.setText("Stopped. Waiting for the second phone's recording…"); }
        else h.postDelayed(() -> finish1(false), 1200);
    }

    // ---------- receiving the other recording and making the file ----------
    void receive(long bytes) {
        new Thread(() -> {
            try (ServerSocket ss = new ServerSocket(0)) {
                runOnUiThread(() -> link.send("UPLOAD " + ss.getLocalPort()));
                ss.setSoTimeout(20000);
                try (Socket s = ss.accept(); InputStream in = new BufferedInputStream(s.getInputStream()); OutputStream o = new BufferedOutputStream(new FileOutputStream(new File(dir(), "other.pcm")))) {
                    byte[] buf = new byte[1 << 15]; long got = 0; int n;
                    while (got < bytes && (n = in.read(buf, 0, (int) Math.min(buf.length, bytes - got))) > 0) { o.write(buf, 0, n); got += n; final int pct = (int) (100 * got / Math.max(1, bytes)); if ((got & 0xfffff) < n) runOnUiThread(() -> state.setText("Getting the second phone's recording… " + pct + "%")); }
                }
                runOnUiThread(() -> finish1(true));
            } catch (Exception e) { runOnUiThread(() -> { state.setText("Could not get the second phone's recording, so only yours is saved."); finish1(false); }); }
        }).start();
    }
    void finish1(boolean both) {
        state.setText(both ? "Lining the two up…" : "Saving…");
        final double ls = RecService.startMs, le = RecService.endMs; final File me = new File(dir(), "me.pcm"), oth = new File(dir(), "other.pcm"), out = new File(dir(), takeName + ".wav");
        new Thread(() -> {
            try {
                String note;
                if (both) { double corr = Merge.run(me, ls, le, oth, otherStartMs - offset, otherEndMs - offset, RecService.RATE, out, f -> runOnUiThread(() -> state.setText("Making the stereo file… " + (int) (f * 100) + "%"))); note = "Your voice is on the left, theirs on the right. Lined up by clock, then fine-tuned by " + Math.round(Math.abs(corr)) + " ms by listening."; }
                else { monoWav(me, out); note = "Only this phone's recording."; }
                Uri uri = publish(out, "audio/wav", MediaStore.Audio.Media.EXTERNAL_CONTENT_URI);
                if (!marks.isEmpty()) { File lab = new File(dir(), takeName + " marks.txt"); StringBuilder s = new StringBuilder(); for (double[] m : marks) s.append(String.format(Locale.ROOT, "%.2f\t%.2f\tMark %d\n", m[0] / 1000, m[0] / 1000, (int) m[1])); try (FileOutputStream fo = new FileOutputStream(lab)) { fo.write(s.toString().getBytes()); } publish(lab, "text/plain", Build.VERSION.SDK_INT >= 29 ? MediaStore.Downloads.EXTERNAL_CONTENT_URI : null); }
                me.delete(); oth.delete();
                runOnUiThread(() -> done(out, uri, note));
            } catch (Exception e) { runOnUiThread(() -> state.setText("Could not make the file: " + e.getMessage())); }
        }).start();
    }
    void monoWav(File pcm, File out) throws Exception {
        try (InputStream in = new BufferedInputStream(new FileInputStream(pcm)); OutputStream o = new BufferedOutputStream(new FileOutputStream(out))) {
            o.write(Merge.header(RecService.RATE, 1, pcm.length())); byte[] b = new byte[1 << 15]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n);
        }
    }
    /** Copy into the shared Music or Download folder so other apps can find it (Android 10+). */
    Uri publish(File f, String mime, Uri where) {
        if (Build.VERSION.SDK_INT < 29 || where == null) return null;
        try {
            ContentValues cv = new ContentValues(); cv.put(MediaStore.MediaColumns.DISPLAY_NAME, f.getName()); cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            cv.put(MediaStore.MediaColumns.RELATIVE_PATH, (where.equals(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI) ? Environment.DIRECTORY_MUSIC : Environment.DIRECTORY_DOWNLOADS) + "/Dohra");
            Uri u2 = getContentResolver().insert(where, cv); if (u2 == null) return null;
            try (OutputStream o = getContentResolver().openOutputStream(u2); InputStream in = new FileInputStream(f)) { byte[] b = new byte[1 << 15]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); }
            return u2;
        } catch (Exception e) { return null; }
    }
    MediaPlayer mpl;
    void done(File out, Uri uri, String note) {
        state.setText("Saved: " + out.getName());
        doneBox.removeAllViews();
        LinearLayout card = u.card(); doneBox.addView(card);
        card.addView(u.bold(out.getName(), 16, u.ink));
        u.add(card, u.text(note + (uri != null ? " It is in Music/Dohra" + (marks.isEmpty() ? "" : ", and your marks are in Download/Dohra as a label file for Audacity") + "." : " It is in this app's folder: " + out.getAbsolutePath()), 14, u.dim), 6);
        LinearLayout r = u.row(); u.add(card, r, 10);
        TextView play = u.chip("Play"); play.setOnClickListener(v -> { try { if (mpl != null) { mpl.release(); mpl = null; play.setText("Play"); return; } mpl = new MediaPlayer(); mpl.setDataSource(out.getAbsolutePath()); mpl.prepare(); mpl.start(); play.setText("Stop"); } catch (Exception e) { toast("Could not play it here"); } }); r.addView(play);
        if (uri != null) { TextView sh = u.chip("Share"); sh.setOnClickListener(v -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("audio/wav").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Share the recording"))); r.addView(sh, u.gap(8)); }
    }

    // ---------- link ----------
    @Override public void onLine(String l) {
        String[] p = l.split(" ");
        if (mode.equals("other")) {
            if (p[0].equals("PING")) link.send("PONG " + p[1] + " " + RecService.now());
            else if (p[0].equals("REC")) { double wait = Double.parseDouble(p[1]) - RecService.now(); h.postDelayed(() -> rec("other.pcm"), (long) Math.max(0, wait)); state.setText("Recording"); }
            else if (p[0].equals("STOP")) { startService(new Intent(this, RecService.class).setAction("stop")); state.setText("Stopped. Sending the recording to the other phone…"); h.postDelayed(this::ready, 1500); }
            else if (p[0].equals("UPLOAD")) upload(num(p[1]));
        } else if (mode.equals("lead")) {
            if (p[0].equals("PONG")) {
                double t1 = Double.parseDouble(p[1]), t2 = Double.parseDouble(p[2]), t3 = RecService.now(), rtt = t3 - t1;
                if (rtt < bestRtt) { bestRtt = rtt; offset = t2 - (t1 + t3) / 2; }
                if (++pings < 15) h.postDelayed(() -> link.send("PING " + RecService.now()), 60);
                else { synced = true; state.setText("Connected. Clocks matched to within " + Math.max(1, Math.round(bestRtt / 2)) + " ms."); }
            } else if (p[0].equals("LVL")) otherLevel = Double.parseDouble(p[1]);
            else if (p[0].equals("READY")) { otherStartMs = Double.parseDouble(p[2]); otherEndMs = Double.parseDouble(p[3]); receive(Long.parseLong(p[1])); }
            else if (p[0].equals("FAIL")) { state.setText("The second phone could not record: " + l.substring(5)); }
        }
    }
    void ready() {
        if (RecService.on) { h.postDelayed(this::ready, 500); return; }
        File f = new File(dir(), "other.pcm");
        if (!f.exists() || !RecService.error.isEmpty()) { link.send("FAIL " + (RecService.error.isEmpty() ? "no sound was recorded" : RecService.error)); return; }
        link.send("READY " + f.length() + " " + RecService.startMs + " " + RecService.endMs);
    }
    void upload(int port) {
        String host = link.peerHost(); File f = new File(dir(), "other.pcm");
        new Thread(() -> {
            try (Socket s = new Socket(host, port); OutputStream o = new BufferedOutputStream(s.getOutputStream()); InputStream in = new BufferedInputStream(new FileInputStream(f))) {
                byte[] b = new byte[1 << 15]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); o.flush();
                runOnUiThread(() -> state.setText("Sent. The stereo file is on the other phone. You can record again."));
                f.delete();
            } catch (Exception e) { runOnUiThread(() -> state.setText("Could not send the recording: " + e.getMessage())); }
        }).start();
    }
    @Override public void onState(String s) {
        if (state == null) return;
        if (s.equals("Connected")) { if (mode.equals("lead")) { foundBox.removeAllViews(); pings = 0; bestRtt = 1e9; link.send("PING " + RecService.now()); state.setText("Connected. Matching the clocks…"); } else state.setText("Connected to the other phone. Waiting for it to start."); }
        else state.setText(s);
    }
    @Override public void onFound(List<NsdServiceInfo> found) {
        if (!mode.equals("lead") || foundBox == null || link == null || link.connected()) return;
        foundBox.removeAllViews();
        for (NsdServiceInfo f : found) { TextView b = u.button("Connect to " + f.getServiceName(), HOT, 0xff1e0e00); b.setOnClickListener(v -> link.connect(f)); u.add(foundBox, b, 6); }
        if (found.size() == 1 && !auto) { auto = true; link.connect(found.get(0)); }
    }
    boolean auto;

    long lastLvl;
    final Runnable tick = new Runnable() { public void run() { draw(); h.postDelayed(this, 200); } };
    void draw() {
        if (clock == null) return;
        boolean on = RecService.on && RecService.startMs > 0;
        clock.setText(on ? fmt((long) (RecService.now() - RecService.startMs)) : mode.equals("lead") ? "0:00" : "");
        meter.setText(on ? (mode.equals("lead") ? "You       " : "This phone  ") + bar(RecService.level) : "");
        if (mode.equals("other") && on && link != null && System.currentTimeMillis() - lastLvl > 400) { lastLvl = System.currentTimeMillis(); link.send("LVL " + RecService.level); }
        if (mode.equals("lead")) { otherLvl.setText(on && link != null && link.connected() ? "Them     " + bar((float) otherLevel) : ""); bigBtn.setText(RecService.on ? "Stop" : "Start recording"); markBtn.setAlpha(RecService.on ? 1f : 0.4f); }
        if (!RecService.error.isEmpty() && state != null && !state.getText().toString().startsWith("Could")) state.setText(RecService.error);
    }
    static String bar(float l) { int n = Math.min(16, (int) (Math.sqrt(l) * 32)); StringBuilder s = new StringBuilder(); for (int i = 0; i < 16; i++) s.append(i < n ? '▮' : '▯'); return s.toString(); }
    static String fmt(long ms) { long s = ms / 1000; return s >= 3600 ? String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, (s / 60) % 60, s % 60) : String.format(Locale.ROOT, "%d:%02d", s / 60, s % 60); }
    static int num(String s) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; } }
    void toast(String s) { android.widget.Toast.makeText(this, s, android.widget.Toast.LENGTH_SHORT).show(); }
}
