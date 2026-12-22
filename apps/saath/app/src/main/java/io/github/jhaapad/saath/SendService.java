package io.github.jhaapad.saath;

import android.app.Activity;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.IBinder;

import java.io.OutputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Copies the sound other apps play and sends it to every phone that connects. Android 10 and newer. */
public final class SendService extends Service implements Link.Listener, Link.Raw {
    static final int RATE = 48000;
    MediaProjection mp; AudioRecord rec; Link link; Thread loop; volatile boolean on;
    final CopyOnWriteArrayList<OutputStream> outs = new CopyOnWriteArrayList<>();

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        if (in == null || "stop".equals(in.getAction())) { stopSelf(); return START_NOT_STICKY; }
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, Hub.note(this, "Saath is sharing this device's sound", "Open Saath to stop"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        else { stopSelf(); return START_NOT_STICKY; }
        int code = in.getIntExtra("code", Activity.RESULT_CANCELED); Intent data = in.getParcelableExtra("data");
        if (data == null || on) return START_NOT_STICKY;
        try {
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
            mp = mpm.getMediaProjection(code, data);
            mp.registerCallback(new MediaProjection.Callback() { @Override public void onStop() { stopSelf(); } }, null);
            AudioPlaybackCaptureConfiguration cfg = new AudioPlaybackCaptureConfiguration.Builder(mp)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA).addMatchingUsage(AudioAttributes.USAGE_GAME).addMatchingUsage(AudioAttributes.USAGE_UNKNOWN).build();
            AudioFormat fmt = new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_IN_STEREO).build();
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_STEREO, AudioFormat.ENCODING_PCM_16BIT);
            rec = new AudioRecord.Builder().setAudioFormat(fmt).setBufferSizeInBytes(Math.max(min, 3840) * 4).setAudioPlaybackCaptureConfig(cfg).build();
            rec.startRecording();
        } catch (SecurityException e) { Hub.sendState = "Saath needs the microphone permission to copy the sound."; stopSelf(); return START_NOT_STICKY; }
        catch (Exception e) { Hub.sendState = "Could not start: " + e.getMessage(); stopSelf(); return START_NOT_STICKY; }
        on = true; Hub.sending = true;
        link = new Link(this, MainActivity.TYPE, this); link.host("Saath on " + Build.MODEL);
        loop = new Thread(this::pump, "saath-send"); loop.setPriority(Thread.MAX_PRIORITY); loop.start();
        return START_NOT_STICKY;
    }

    void pump() {
        byte[] buf = new byte[3840]; // 20 ms of stereo sound
        while (on) {
            int n = rec.read(buf, 0, buf.length); if (n <= 0) continue;
            long sum = 0; for (int i = 0; i + 1 < n; i += 8) { int v = (short) ((buf[i] & 255) | (buf[i + 1] << 8)); sum += (long) v * v; }
            Hub.level = (float) Math.sqrt(sum / Math.max(1.0, n / 8.0)) / 32768f;
            for (OutputStream o : outs) { try { o.write(buf, 0, n); } catch (Exception e) { outs.remove(o); Hub.listeners = outs.size(); } }
        }
    }

    @Override public void onSocket(Socket s, boolean incoming) {
        try { s.setSendBufferSize(64 * 1024); OutputStream o = s.getOutputStream(); o.write(("SAATH " + RATE + " 2\n").getBytes(StandardCharsets.US_ASCII)); outs.add(o); Hub.listeners = outs.size(); }
        catch (Exception e) { link.drop(s); }
    }
    @Override public void onLine(String line) { }
    @Override public void onState(String st) { Hub.sendState = st.equals("Connected") || st.equals("Disconnected") ? "" : st; }
    @Override public void onFound(List<NsdServiceInfo> f) { }

    @Override public void onDestroy() {
        on = false; Hub.sending = false; Hub.listeners = 0; Hub.level = 0;
        try { if (loop != null) loop.join(300); } catch (Exception ignored) { }
        try { if (rec != null) { rec.stop(); rec.release(); } } catch (Exception ignored) { }
        try { if (mp != null) mp.stop(); } catch (Exception ignored) { }
        if (link != null) link.close();
        super.onDestroy();
    }
}
