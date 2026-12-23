package io.github.jhaapad.keysong;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;

/**
 * A small polyphonic synth for a keyboard. Notes are rendered once into memory and then mixed,
 * so a key press costs almost nothing. While the keyboard is on screen the audio stream stays
 * open, so the first note of a word sounds the moment the key goes down. Sound goes out on the
 * media volume, which phones do not silence in vibrate mode the way they silence system sounds.
 */
public final class Synth {
    public static final String[] STYLE_IDS = {"box", "piano", "marimba", "pop", "lofi", "chip", "bell", "organ", "pluck", "strings", "kalimba", "glass"};
    public static final String[] STYLE_NAMES = {"Music box", "Piano", "Marimba", "Synth pop", "Lo-fi", "Chiptune", "Bell", "Organ", "Plucked string", "Strings", "Kalimba", "Glass"};
    static int SR = 48000;
    static int BURST = 192;
    static final double TAU = Math.PI * 2;
    private static boolean inited;

    /** Reads the phone's own output rate, so the stream can take the fast path. */
    public static synchronized void init(Context c) {
        if (inited) return; inited = true;
        try {
            AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
            String r = am.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE), f = am.getProperty(AudioManager.PROPERTY_OUTPUT_FRAMES_PER_BUFFER);
            int rate = r == null ? 48000 : Integer.parseInt(r); if (rate >= 22050 && rate <= 96000) SR = rate;
            int fr = f == null ? 192 : Integer.parseInt(f); if (fr >= 32 && fr <= 2048) BURST = fr;
        } catch (Throwable ignored) { }
    }

    /** One sounding thing: a note, a drum hit or a pre-rendered clip. */
    abstract static class Voice { double t; abstract double next(); abstract boolean done(); }

    static double env(double t, double a, double peak, double dec) { if (t < 0) return 0; if (t < a) return peak * t / a; return peak * Math.exp(-9.21 * (t - a) / dec); }
    static double envSus(double t, double a, double peak, double dec, double sus, double len, double rel) {
        if (t < 0) return 0; if (t < a) return peak * t / a;
        double v = peak * sus + (peak - peak * sus) * Math.exp(-3 * (t - a) / dec);
        if (t > len) v *= Math.exp(-3 * (t - len) / rel);
        return v;
    }
    static double tri(double ph) { double x = ph - Math.floor(ph); return 4 * Math.abs(x - .5) - 1; }
    static double saw(double ph) { double x = ph - Math.floor(ph); return 2 * x - 1; }
    static double sq(double ph) { double x = ph - Math.floor(ph); return x < .5 ? 1 : -1; }
    static double hz(double m) { return 440 * Math.pow(2, (m - 69) / 12.0); }

    static final class Note extends Voice {
        final int style; final double f, len, v, end; double lp = 0, ph1 = 0, ph2 = 0, ph3 = 0, mph = 0; double[] ks; int ksi; double ksl;
        Note(int style, double midi, double len, double v) {
            this.style = style; this.f = hz(midi); this.len = len; this.v = v;
            switch (style) { case 0: end = 1.7; break; case 1: end = Math.max(.6, len * 3) + .1; break; case 2: end = .6; break; case 3: end = len + .6; break; case 4: end = Math.max(.8, len * 3) + .1; break; case 6: end = 2.6; break; case 7: end = len + .25; break; case 8: end = 1.4; break; case 9: end = len + .9; break; case 10: end = 1.1; break; case 11: end = 2.2; break; default: end = len + .2; }
        }
        boolean done() { return t > end; }
        double next() {
            double dt = 1.0 / SR, s; t += dt;
            switch (style) {
                case 0: { ph1 += 2 * f * dt; ph2 += 6.01 * f * dt; s = env(t, .002, .28 * v, 1.6) * (Math.sin(TAU * ph1) + .25 * Math.exp(-6 * t) * Math.sin(TAU * ph2)); break; }
                case 1: { ph1 += f * dt; ph2 += 2 * f * dt; double raw = tri(ph1) + .3 * Math.sin(TAU * ph2); lp += (raw - lp) * .31 * 44100.0 / SR; s = env(t, .004, .3 * v, Math.max(.6, len * 3)) * lp; break; }
                case 2: { double ff = f * (1 + .02 * Math.exp(-t / .01)); ph1 += ff * dt; ph2 += 3.99 * f * dt; s = env(t, .002, .38 * v, .45) * Math.sin(TAU * ph1) + env(t, .001, .12 * v, .06) * Math.sin(TAU * ph2); break; }
                case 3: { ph1 += f * dt; ph2 += f * 1.006 * dt; double cut = 700 + 2500 * Math.exp(-t / .1); double a = 1 - Math.exp(-TAU * cut / SR); lp += ((saw(ph1) + saw(ph2)) * .5 - lp) * a; s = envSus(t, .005, .16 * v * 1.6, .2, .6, len, .15) * lp; break; }
                case 4: { mph += f * dt; double idx = 1.4 * Math.exp(-t * 5) + .05; ph1 += f * dt; double raw = Math.sin(TAU * ph1 + idx * Math.sin(TAU * mph)); lp += (raw - lp) * .19 * 44100.0 / SR; s = env(t, .01, .3 * v, Math.max(.8, len * 3)) * lp; break; }
                case 6: { mph += f * 3.5 * dt; ph1 += f * dt; double idx = 3 * Math.exp(-t * 2.5); s = env(t, .002, .26 * v, 2.4) * Math.sin(TAU * ph1 + idx * Math.sin(TAU * mph)); break; }
                case 7: { ph1 += f * dt; ph2 += 2 * f * dt; ph3 += 3 * f * dt; double raw = Math.sin(TAU * ph1) + .5 * Math.sin(TAU * ph2) + .3 * Math.sin(TAU * ph3) + .15 * Math.sin(TAU * ph1 * 4); s = envSus(t, .02, .12 * v, .1, .9, len, .2) * raw; break; }
                case 8: {
                    if (ks == null) { int n = Math.max(2, (int) Math.round(SR / f)); ks = new double[n]; java.util.Random r = new java.util.Random(n); for (int i = 0; i < n; i++) ks[i] = r.nextDouble() * 2 - 1; }
                    int n = ks.length, j = (ksi + 1) % n; double o = ks[ksi]; ks[ksi] = .4985 * (ks[ksi] + ks[j]); ksi = j; lp += (o - lp) * .6; s = .32 * v * lp * Math.min(1, t / .002); break; }
                case 9: { ph1 += f * dt; ph2 += f * 1.004 * dt; ph3 += f * .996 * dt; double raw = (saw(ph1) + saw(ph2) + saw(ph3)) / 3; lp += (raw - lp) * .08 * 44100.0 / SR; s = envSus(t, .18, .2 * v, .3, .85, len, .6) * lp; break; }
                case 10: { ph1 += f * dt; ph2 += f * 5.4 * dt; s = env(t, .002, .34 * v, .9) * Math.sin(TAU * ph1) + env(t, .001, .1 * v, .08) * Math.sin(TAU * ph2); break; }
                case 11: { ph1 += f * dt; ph2 += f * 2.76 * dt; ph3 += f * 5.4 * dt; s = env(t, .004, .2 * v, 2) * Math.sin(TAU * ph1) + env(t, .004, .08 * v, .9) * Math.sin(TAU * ph2) + env(t, .002, .04 * v, .3) * Math.sin(TAU * ph3); break; }
                default: { ph1 += f * dt; s = envSus(t, .001, .09 * v, .05, .8, len, .03) * sq(ph1); }
            }
            return s;
        }
    }

    static final class Drum extends Voice {
        final char kind; final double v; double ph, lp; final Random r = new Random();
        Drum(char kind, double v) { this.kind = kind; this.v = v; }
        boolean done() { return t > (kind == 'k' ? .3 : kind == 's' ? .2 : .06); }
        double next() {
            double dt = 1.0 / SR; t += dt;
            if (kind == 'k') { double f = 42 + 108 * Math.exp(-t / .06); ph += f * dt; return env(t, .001, .7 * v, .28) * Math.sin(TAU * ph); }
            double nz = r.nextDouble() * 2 - 1; lp += (nz - lp) * (kind == 's' ? .2 : .6); double hpv = nz - lp;
            if (kind == 's') { ph += 190 * dt; return env(t, .001, .32 * v, .16) * hpv + env(t, .001, .2 * v, .08) * tri(ph); }
            return env(t, .001, .1 * v, .04) * hpv;
        }
    }

    /** A finished mono buffer played at a gain. */
    static final class Clip extends Voice {
        final float[] data; final float gain; int pos; volatile boolean stop;
        Clip(float[] d, float g) { data = d; gain = g; }
        boolean done() { return stop || pos >= data.length; }
        double next() { return pos < data.length ? data[pos++] * gain : 0; }
    }

    // ---- note cache: every note is rendered once, at full strength ----
    private static final ConcurrentHashMap<Long, float[]> cache = new ConcurrentHashMap<>();
    static float[] note(int style, int midi, double len) {
        int lb = (int) Math.max(1, Math.min(255, Math.round(len * 20)));
        long k = ((long) style << 32) | ((long) (midi & 0xff) << 16) | ((long) lb << 8) | (SR / 1000 & 0xff);
        float[] d = cache.get(k);
        if (d == null) {
            Note n = new Note(style, midi, lb / 20.0, 1); d = new float[(int) ((n.end + .02) * SR)];
            for (int i = 0; i < d.length; i++) d[i] = (float) n.next();
            if (cache.size() > 600) cache.clear();
            cache.put(k, d);
        }
        return d;
    }

    private final List<Voice> voices = new ArrayList<>();
    private Thread thread; private volatile boolean running, keepOpen; private long lastSound;
    public volatile float volume = .8f;
    private volatile Clip clip; private volatile boolean rendering;
    /** Why the last attempt to make sound failed, or null when it is fine. */
    public volatile String error;
    /** True once the stream has really started on this phone. */
    public volatile boolean started;

    /** Plays one drum hit now: k kick, s snare, h hat. */
    public void drum(char kind, double vel) { add(new Drum(kind, vel)); }
    /** Plays one note now. */
    public void play(int style, double midi, double len, double vel) {
        float[] d = note(style, (int) Math.round(midi), len);
        add(new Clip(d, (float) vel));
    }
    synchronized void add(Voice v) { if (voices.size() > 32) voices.remove(0); voices.add(v); lastSound = System.currentTimeMillis(); ensure(); }

    /** Keeps the stream open while the keyboard is showing, so notes start without delay. */
    public synchronized void open() { keepOpen = true; lastSound = System.currentTimeMillis(); ensure(); }
    /** Lets the stream close a few seconds after the keyboard goes away. */
    public synchronized void close() { keepOpen = false; lastSound = System.currentTimeMillis(); }

    /** Renders the notes of one instrument in the background, so the first press is instant too. */
    public void warm(final int style, final Composer cm, final double step) {
        Thread t = new Thread(() -> {
            try { for (int d = cm.n - 1; d <= 2 * cm.n + 3; d++) { int m = cm.midi(d) + 12; note(style, m, step); note(style, m, 2 * step); } } catch (Throwable ignored) { }
        }, "keysong-warm");
        t.setPriority(Thread.MIN_PRIORITY); t.start();
    }

    private synchronized void ensure() {
        if (running) return;
        running = true;
        thread = new Thread(this::loop, "keysong-synth"); thread.setPriority(Thread.MAX_PRIORITY); thread.start();
    }

    private AudioTrack make() {
        int min = AudioTrack.getMinBufferSize(SR, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        int size = Math.max(min, BURST * 2 * 4);
        AudioTrack.Builder b = new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(SR).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(size).setTransferMode(AudioTrack.MODE_STREAM);
        if (Build.VERSION.SDK_INT >= 26) b.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY);
        AudioTrack t = b.build();
        if (t.getState() != AudioTrack.STATE_INITIALIZED) {
            t.release();
            // fall back to the plainest stream the phone can give
            t = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(SR).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setBufferSizeInBytes(Math.max(min, 8192)).setTransferMode(AudioTrack.MODE_STREAM).build();
        }
        if (t.getState() != AudioTrack.STATE_INITIALIZED) { t.release(); throw new IllegalStateException("the phone did not open an audio stream"); }
        return t;
    }

    private void loop() {
        AudioTrack track = null;
        int frames = Math.max(64, Math.min(512, BURST));
        short[] buf = new short[frames]; double[] mix = new double[frames];
        try {
            track = make();
            track.play();
            if (track.getPlayState() != AudioTrack.PLAYSTATE_PLAYING) throw new IllegalStateException("the audio stream would not play");
            started = true; error = null;
            while (true) {
                Voice[] now;
                synchronized (this) {
                    if (!keepOpen && voices.isEmpty() && System.currentTimeMillis() - lastSound > 3000) break;
                    now = voices.toArray(new Voice[0]);
                }
                java.util.Arrays.fill(mix, 0);
                for (Voice v : now) for (int i = 0; i < frames && !v.done(); i++) mix[i] += v.next();
                float vol = volume * 1.4f;
                for (int i = 0; i < frames; i++) buf[i] = (short) (Math.tanh(mix[i] * vol) * 32000);
                synchronized (this) { voices.removeIf(Voice::done); }
                int w = track.write(buf, 0, frames);
                if (w < 0) throw new IllegalStateException("the audio stream stopped (code " + w + ")");
            }
        } catch (Throwable e) {
            error = e.getMessage() == null ? e.toString() : e.getMessage();
            synchronized (this) { voices.clear(); }
        } finally {
            try { if (track != null) { track.pause(); track.flush(); track.stop(); track.release(); } } catch (Throwable ignored) { }
            synchronized (this) {
                running = false;
                if (error == null && (keepOpen || !voices.isEmpty())) ensure();
            }
        }
    }

    public synchronized void release() { keepOpen = false; voices.clear(); lastSound = 0; }

    /** Plays a whole message as a short song with bass and drums. Rendering happens off the main thread. */
    public void playSong(final Composer.Song song, final int style, final int bpm, final boolean band) {
        stopSong(); rendering = true;
        Thread t = new Thread(() -> {
            try {
                float[] d = render(song, style, bpm, band);
                if (!rendering) return;
                Clip c = new Clip(d, 1f); clip = c; add(c);
            } catch (Throwable e) { error = e.toString(); }
            finally { rendering = false; }
        }, "keysong-song");
        t.start();
    }
    public void stopSong() { rendering = false; Clip c = clip; if (c != null) c.stop = true; clip = null; }
    public boolean songPlaying() { Clip c = clip; return rendering || (c != null && !c.done()); }

    static float[] render(Composer.Song song, int style, int bpm, boolean band) {
        double step = 60.0 / bpm / 4; int total = (int) ((song.steps * step + 2) * SR);
        float[] out = new float[total];
        for (Composer.Ev e : song.ev) {
            mixInto(out, note(style, e.m + 12, e.dur * step), e.t * step, .9 * e.v);
            if (e.stab) for (int m : song.chords[Math.min(song.chords.length - 1, e.t / 16)]) mixInto(out, note(style, m + 12, e.dur * step), e.t * step, .9 * .45);
        }
        if (band) for (int b = 0; b < song.bars; b++) {
            int s0 = b * 16; int[] c = song.chords[b];
            for (int o : new int[]{0, 8}) mixInto(out, note(style == 5 ? 5 : 1, c[0] - 12, 6 * step), (s0 + o) * step, .8 * .9);
            for (int s = 0; s < 16; s++) {
                double at = (s0 + s) * step;
                if (s == 0 || s == 8 || (style == 3 && s == 10)) mixInto(out, new Drum('k', 1), at, 1);
                if (s == 4 || s == 12) mixInto(out, new Drum('s', style == 0 ? .5 : .9), at, 1);
                if (s % 2 == 0) mixInto(out, new Drum('h', s % 4 == 0 ? .9 : .6), at, 1);
            }
        }
        return out;
    }
    static void mixInto(float[] out, float[] d, double at, double g) {
        int i = (int) (at * SR);
        for (int j = 0; j < d.length && i + j < out.length; j++) if (i + j >= 0) out[i + j] += (float) (d[j] * g);
    }
    static void mixInto(float[] out, Voice v, double at, double g) {
        int i = (int) (at * SR);
        while (i < out.length && !v.done()) { if (i >= 0) out[i] += (float) (v.next() * g); i++; }
    }
}
