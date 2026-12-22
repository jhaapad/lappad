package io.github.jhaapad.dohra;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.AudioTimestamp;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;

/** Records the microphone to a raw file, and notes exactly when the first sound was taken, on System.nanoTime's clock. */
public final class RecService extends Service {
    static final int RATE = 16000;
    static volatile boolean on; static volatile long startMs, samples, endMs; static volatile float level; static volatile File file; static volatile String error = "";
    Thread t; AudioRecord rec;

    static double now() { return System.nanoTime() / 1e6; }
    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        if (in == null || "stop".equals(in.getAction())) { on = false; stopSelf(); return START_NOT_STICKY; }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("dohra") == null) nm.createNotificationChannel(new NotificationChannel("dohra", "Dohra", NotificationManager.IMPORTANCE_LOW));
        PendingIntent pi = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
        Notification n = (Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "dohra") : new Notification.Builder(this)).setContentTitle("Dohra is recording").setContentText("Open Dohra to stop").setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentIntent(pi).setOngoing(true).build();
        if (Build.VERSION.SDK_INT >= 30) startForeground(3, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE); else startForeground(3, n);
        if (on) return START_NOT_STICKY;
        file = new File(in.getStringExtra("path")); error = "";
        try {
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            rec = new AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE) * 2);
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("the microphone is busy");
        } catch (Exception e) { error = "Could not use the microphone: " + e.getMessage(); stopSelf(); return START_NOT_STICKY; }
        on = true; samples = 0; startMs = 0; endMs = 0;
        t = new Thread(this::loop, "dohra-rec"); t.setPriority(Thread.MAX_PRIORITY); t.start();
        return START_NOT_STICKY;
    }

    void loop() {
        byte[] buf = new byte[RATE / 10 * 2]; // 100 ms
        try (BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(file), 1 << 16)) {
            double t0 = now(); rec.startRecording(); boolean stamped = false;
            AudioTimestamp ts = new AudioTimestamp();
            while (on) {
                int n = rec.read(buf, 0, buf.length); if (n <= 0) continue;
                if (!stamped) {
                    // when was frame 0 taken? the audio hardware's own timestamp is best; otherwise, now minus what we just read
                    if (Build.VERSION.SDK_INT >= 24 && rec.getTimestamp(ts, AudioTimestamp.TIMEBASE_MONOTONIC) == AudioRecord.SUCCESS && ts.framePosition > 0) startMs = (long) (ts.nanoTime / 1e6 - ts.framePosition * 1000.0 / RATE);
                    else startMs = (long) (now() - (samples + n / 2) * 1000.0 / RATE);
                    if (startMs < t0 - 2000 || startMs > now()) startMs = (long) (now() - n / 2 * 1000.0 / RATE);
                    stamped = true;
                }
                out.write(buf, 0, n); samples += n / 2;
                long sum = 0; for (int i = 0; i + 1 < n; i += 2) { int v = (short) ((buf[i] & 255) | (buf[i + 1] << 8)); sum += (long) v * v; }
                level = (float) Math.sqrt(sum / (n / 2.0)) / 32768f;
            }
            endMs = (long) now();
        } catch (Exception e) { error = "Recording stopped: " + e.getMessage(); }
        try { rec.stop(); rec.release(); } catch (Exception ignored) { }
        on = false; level = 0;
    }
    @Override public void onDestroy() { on = false; try { if (t != null) t.join(1500); } catch (Exception ignored) { } super.onDestroy(); }
}
