package io.github.jhaapad.keysong;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Build;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/** A small polyphonic synth that streams to one low-latency AudioTrack and sleeps when silent. */
public final class Synth {
    public static final String[] STYLE_IDS = {"box", "piano", "marimba", "pop", "lofi", "chip"};
    public static final String[] STYLE_NAMES = {"Music box", "Piano", "Marimba", "Synth pop", "Lo-fi", "Chiptune"};
    static final int SR = 44100;
    static final double TAU = Math.PI * 2;

    /** One sounding thing: a note, a drum hit or a pre-rendered song. */
    abstract static class Voice { double t; double start; abstract double next(); abstract boolean done(); }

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
        final int style; final double f, len, v, end; double lp = 0, ph1 = 0, ph2 = 0, ph3 = 0, mph = 0;
        Note(int style, double midi, double len, double v) {
            this.style = style; this.f = hz(midi); this.len = len; this.v = v;
            switch (style) { case 0: end = 1.7; break; case 1: end = Math.max(.6, len * 3) + .1; break; case 2: end = .6; break; case 3: end = len + .6; break; case 4: end = Math.max(.8, len * 3) + .1; break; default: end = len + .2; }
        }
        boolean done() { return t > end; }
        double next() {
            double dt = 1.0 / SR, s; t += dt;
            switch (style) {
                case 0: { ph1 += 2 * f * dt; ph2 += 6.01 * f * dt; s = env(t, .002, .28 * v, 1.6) * (Math.sin(TAU * ph1) + .25 * Math.exp(-6 * t) * Math.sin(TAU * ph2)); break; }
                case 1: { ph1 += f * dt; ph2 += 2 * f * dt; double raw = tri(ph1) + .3 * Math.sin(TAU * ph2); lp += (raw - lp) * .31; s = env(t, .004, .3 * v, Math.max(.6, len * 3)) * lp; break; }
                case 2: { double ff = f * (1 + .02 * Math.exp(-t / .01)); ph1 += ff * dt; ph2 += 3.99 * f * dt; s = env(t, .002, .38 * v, .45) * Math.sin(TAU * ph1) + env(t, .001, .12 * v, .06) * Math.sin(TAU * ph2); break; }
                case 3: { ph1 += f * dt; ph2 += f * 1.006 * dt; double cut = 700 + 2500 * Math.exp(-t / .1); double a = 1 - Math.exp(-TAU * cut / SR); lp += ((saw(ph1) + saw(ph2)) * .5 - lp) * a; s = envSus(t, .005, .16 * v * 1.6, .2, .6, len, .15) * lp; break; }
                case 4: { mph += f * dt; double idx = 1.4 * Math.exp(-t * 5) + .05; ph1 += f * dt; double raw = Math.sin(TAU * ph1 + idx * Math.sin(TAU * mph)); lp += (raw - lp) * .19; s = env(t, .01, .3 * v, Math.max(.8, len * 3)) * lp; break; }
                default: { ph1 += f * dt; s = envSus(t, .001, .09 * v, .05, .8, len, .03) * sq(ph1); }
            }
            return s;
        }
    }

    static final class Drum extends Voice {
        final char kind; final double v; double ph, lp, hp; final Random r = new Random();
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

    /** A finished mono buffer, for playing back a whole message. */
    static final class Clip extends Voice {
        final float[] data; int pos; volatile boolean stop;
        Clip(float[] d) { data = d; }
        boolean done() { return stop || pos >= data.length; }
        double next() { return pos < data.length ? data[pos++] : 0; }
    }

    private final List<Voice> voices = new ArrayList<>();
    private AudioTrack track; private Thread thread; private volatile boolean running; private long lastSound;
    public volatile float volume = .8f;
    private Clip clip;

    public synchronized void play(int style, double midi, double len, double vel) { add(new Note(style, midi, len, vel)); }
    synchronized void add(Voice v) { if (voices.size() > 24) voices.remove(0); voices.add(v); lastSound = System.currentTimeMillis(); ensure(); notifyAll(); }

    private synchronized void ensure() {
        if (running) return;
        running = true;
        thread = new Thread(this::loop, "keysong-synth"); thread.setPriority(Thread.MAX_PRIORITY); thread.start();
    }

    private AudioTrack make() {
        int min = AudioTrack.getMinBufferSize(SR, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioTrack.Builder b = new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(SR).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(Math.max(min, 2048)).setTransferMode(AudioTrack.MODE_STREAM);
        if (Build.VERSION.SDK_INT >= 26) b.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY);
        return b.build();
    }

    private void loop() {
        short[] buf = new short[256];
        try {
            track = make(); track.play();
            while (running) {
                List<Voice> now;
                synchronized (this) {
                    if (voices.isEmpty() && System.currentTimeMillis() - lastSound > 4000) break;
                    now = new ArrayList<>(voices);
                }
                for (int i = 0; i < buf.length; i++) {
                    double s = 0; for (Voice v : now) if (!v.done()) s += v.next();
                    s = Math.tanh(s * volume * 1.4);
                    buf[i] = (short) (s * 32000);
                }
                synchronized (this) { voices.removeIf(Voice::done); }
                track.write(buf, 0, buf.length);
            }
        } catch (Throwable ignored) {
        } finally {
            try { if (track != null) { track.stop(); track.release(); } } catch (Throwable ignored) { }
            track = null;
            synchronized (this) { running = false; if (!voices.isEmpty()) ensure(); }
        }
    }

    public synchronized void release() { running = false; voices.clear(); }

    /** Plays a whole message as a short song with bass and drums. Returns its length in seconds. */
    public double playSong(Composer.Song song, int style, int bpm, boolean band) {
        stopSong();
        float[] d = render(song, style, bpm, band);
        clip = new Clip(d); add(clip); return d.length / (double) SR;
    }
    public synchronized void stopSong() { if (clip != null) clip.stop = true; clip = null; }
    public synchronized boolean songPlaying() { return clip != null && !clip.done(); }

    static float[] render(Composer.Song song, int style, int bpm, boolean band) {
        double step = 60.0 / bpm / 4; int total = (int) ((song.steps * step + 2) * SR);
        float[] out = new float[total];
        for (Composer.Ev e : song.ev) {
            mixInto(out, new Note(style, e.m + 12, e.dur * step, e.v), e.t * step, .9);
            if (e.stab) for (int m : song.chords[Math.min(song.chords.length - 1, e.t / 16)]) mixInto(out, new Note(style, m + 12, e.dur * step, .45), e.t * step, .9);
        }
        if (band) for (int b = 0; b < song.bars; b++) {
            int s0 = b * 16; int[] c = song.chords[b];
            for (int o : new int[]{0, 8}) mixInto(out, new Note(style == 5 ? 5 : 1, c[0] - 12, 6 * step, .9), (s0 + o) * step, .8);
            for (int s = 0; s < 16; s++) {
                double at = (s0 + s) * step;
                if (s == 0 || s == 8 || (style == 3 && s == 10)) mixInto(out, new Drum('k', 1), at, 1);
                if (s == 4 || s == 12) mixInto(out, new Drum('s', style == 0 ? .5 : .9), at, 1);
                if (s % 2 == 0) mixInto(out, new Drum('h', s % 4 == 0 ? .9 : .6), at, 1);
            }
        }
        return out;
    }
    static void mixInto(float[] out, Voice v, double at, double g) {
        int i = (int) (at * SR);
        while (i < out.length && !v.done()) { if (i >= 0) out[i] += (float) (v.next() * g); i++; }
    }
}
