package io.github.jhaapad.saath;

import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.IBinder;

import java.io.InputStream;
import java.net.Socket;
import java.util.List;

/** Plays the sound another device sends, keeping only a little in hand so it stays close to the picture. */
public final class PlayService extends Service implements Link.Listener, Link.Raw {
    Link link; volatile boolean on; AudioTrack track;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        if (in == null || "stop".equals(in.getAction())) { stopSelf(); return START_NOT_STICKY; }
        if (Build.VERSION.SDK_INT >= 29) startForeground(2, Hub.note(this, "Saath is playing sound from another device", "Open Saath to stop"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(2, Hub.note(this, "Saath is playing sound from another device", "Open Saath to stop"));
        if (link != null) link.close();
        on = true; Hub.playing = true; Hub.playState = "Connecting…";
        link = new Link(this, MainActivity.TYPE, this);
        link.connect(in.getStringExtra("host"), in.getIntExtra("port", 0));
        return START_NOT_STICKY;
    }

    @Override public void onSocket(Socket s, boolean incoming) {
        // runs on the link's own thread, so it can stay here for as long as the sound flows
        try {
            s.setReceiveBufferSize(256 * 1024);
            InputStream in = s.getInputStream();
            StringBuilder head = new StringBuilder(); int c; while ((c = in.read()) != -1 && c != '\n' && head.length() < 64) head.append((char) c);
            String[] p = head.toString().split(" ");
            if (p.length < 3 || !p[0].equals("SAATH")) { Hub.playState = "That device is not sending Saath sound."; link.drop(s); return; }
            int rate = Integer.parseInt(p[1]);
            int min = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT);
            track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build())
                .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
                .setBufferSizeInBytes(Math.max(min, rate * 4 / 25)).setTransferMode(AudioTrack.MODE_STREAM).build();
            if (Build.VERSION.SDK_INT >= 26) try { track.setBufferSizeInFrames(Math.max(min / 4, rate / 25)); } catch (Exception ignored) { }
            track.play(); Hub.playState = "Playing";
            byte[] buf = new byte[3840]; int bytesPerMs = rate * 4 / 1000;
            while (on) {
                // if sound has piled up (Wi-Fi hiccup), skip ahead so it stays in step with the other screen
                int backlog = in.available(), keep = Hub.delayMs * bytesPerMs;
                if (backlog > keep + 250 * bytesPerMs) { long skip = (backlog - keep) / 4 * 4; while (skip > 0) { long k = in.skip(skip); if (k <= 0) break; skip -= k; } }
                int n = 0; while (n < buf.length) { int k = in.read(buf, n, buf.length - n); if (k < 0) throw new java.io.EOFException(); n += k; }
                long sum = 0; for (int i = 0; i + 1 < n; i += 8) { int v = (short) ((buf[i] & 255) | (buf[i + 1] << 8)); sum += (long) v * v; }
                Hub.level = (float) Math.sqrt(sum / Math.max(1.0, n / 8.0)) / 32768f;
                track.write(buf, 0, n);
            }
        } catch (Exception e) { if (on) Hub.playState = "The sound stopped: the other device stopped sharing or the Wi-Fi dropped."; }
        finally { try { if (track != null) { track.stop(); track.release(); track = null; } } catch (Exception ignored) { } Hub.level = 0; }
    }
    @Override public void onLine(String line) { }
    @Override public void onState(String st) { if (!st.equals("Connected")) Hub.playState = st; }
    @Override public void onFound(List<NsdServiceInfo> f) { }

    @Override public void onDestroy() { on = false; Hub.playing = false; if (link != null) link.close(); super.onDestroy(); }
}
