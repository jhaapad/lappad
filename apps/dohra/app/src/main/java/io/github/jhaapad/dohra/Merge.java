package io.github.jhaapad.dohra;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;

/** Lines up two recordings of the same conversation and writes one stereo WAV: this phone on the left, the other on the right. Plain Java. */
public final class Merge {
    public interface Progress { void at(float f); }

    /** Reads 16-bit mono samples from a raw file by index, a block at a time. */
    static final class Reader implements AutoCloseable {
        final RandomAccessFile f; final long n; final short[] blk = new short[1 << 15]; long base = -1; final byte[] raw = new byte[blk.length * 2];
        Reader(File file) throws IOException { f = new RandomAccessFile(file, "r"); n = f.length() / 2; }
        float at(long i) throws IOException {
            if (i < 0 || i >= n) return 0;
            if (base < 0 || i < base || i >= base + blk.length) { base = i; f.seek(i * 2); int got = f.read(raw, 0, (int) Math.min(raw.length, (n - i) * 2)); for (int k = 0; k < blk.length; k++) blk[k] = k * 2 + 1 < got ? (short) ((raw[k * 2] & 255) | (raw[k * 2 + 1] << 8)) : 0; }
            return blk[(int) (i - base)];
        }
        float frac(double x) throws IOException { long i = (long) Math.floor(x); float a = at(i), b = at(i + 1); return (float) (a + (b - a) * (x - i)); }
        public void close() throws IOException { f.close(); }
    }

    /** Envelope of loudness every 10 ms over the first `seconds`. */
    static float[] env(Reader r, double rate, double startIndex, double step, int seconds) throws IOException {
        int frames = seconds * 100, per = (int) Math.round(rate / 100); float[] e = new float[frames];
        for (int k = 0; k < frames; k++) { double s = 0; for (int j = 0; j < per; j += 2) { float v = r.frac(startIndex + (k * per + j) * step); s += v * v; } e[k] = (float) Math.log(1 + Math.sqrt(s / (per / 2.0))); }
        return e;
    }
    /** How many 10 ms frames b lags behind a, within ±maxLag, by correlation of the loudness envelopes. */
    static int bestLag(float[] a, float[] b, int maxLag) {
        double ma = 0, mb = 0; for (float v : a) ma += v; for (float v : b) mb += v; ma /= a.length; mb /= b.length;
        int best = 0; double bc = -1e18;
        for (int L = -maxLag; L <= maxLag; L++) { double c = 0; int cnt = 0; for (int k = 0; k < a.length; k++) { int j = k + L; if (j < 0 || j >= b.length) continue; c += (a[k] - ma) * (b[j] - mb); cnt++; } if (cnt > 0) c /= cnt; if (c > bc) { bc = c; best = L; } }
        return best;
    }

    /**
     * lead: this phone's recording; its first sample was taken at leadStart ms and its last at leadEnd ms.
     * other: the other phone's recording, with start and end already converted to this phone's clock.
     * Returns the fine correction found by listening, in ms.
     */
    public static double run(File lead, double leadStart, double leadEnd, File other, double otherStart, double otherEnd, int rate, File out, Progress p) throws IOException {
        try (Reader L = new Reader(lead); Reader O = new Reader(other)) {
            double lr = L.n / Math.max(1, leadEnd - leadStart), or = O.n / Math.max(1, otherEnd - otherStart); // samples per ms, as each phone's sound card really ran
            double shift = otherStart - leadStart; // ms the other phone started after this one
            // fine-tune by matching loudness: both phones hear both voices
            int secs = (int) Math.min(120, Math.min(L.n / rate, O.n / rate) - 2), corr = 0;
            if (secs >= 10) {
                float[] a = env(L, rate, 0, 1, secs);
                double oStart = (0 - shift) * or, step = or / lr; // other-phone index for lead index 0, and its step per lead sample
                float[] b = env(O, rate, oStart, step, secs);
                corr = bestLag(a, b, 40) * 10; // ms
            }
            shift -= corr;
            long total = L.n; long dataBytes = total * 4;
            try (BufferedOutputStream w = new BufferedOutputStream(new FileOutputStream(out), 1 << 16)) {
                w.write(header(rate, 2, dataBytes));
                byte[] fr = new byte[4096]; int k = 0;
                for (long i = 0; i < total; i++) {
                    float a = L.at(i); double t = i / lr - shift; float b = t < 0 ? 0 : O.frac(t * or);
                    int ai = clamp(a), bi = clamp(b);
                    fr[k++] = (byte) ai; fr[k++] = (byte) (ai >> 8); fr[k++] = (byte) bi; fr[k++] = (byte) (bi >> 8);
                    if (k == fr.length) { w.write(fr, 0, k); k = 0; }
                    if (p != null && (i & 0xffff) == 0) p.at((float) i / total);
                }
                w.write(fr, 0, k);
            }
            return corr;
        }
    }
    static int clamp(float v) { return Math.max(-32768, Math.min(32767, Math.round(v))); }
    public static byte[] header(int rate, int ch, long dataBytes) {
        byte[] h = new byte[44]; long byteRate = (long) rate * ch * 2;
        put(h, 0, "RIFF"); le(h, 4, 36 + dataBytes, 4); put(h, 8, "WAVEfmt "); le(h, 16, 16, 4); le(h, 20, 1, 2); le(h, 22, ch, 2); le(h, 24, rate, 4); le(h, 28, byteRate, 4); le(h, 32, ch * 2, 2); le(h, 34, 16, 2); put(h, 36, "data"); le(h, 40, dataBytes, 4);
        return h;
    }
    static void put(byte[] b, int o, String s) { for (int i = 0; i < 4; i++) b[o + i] = (byte) s.charAt(i); }
    static void le(byte[] b, int o, long v, int n) { for (int i = 0; i < n; i++) b[o + i] = (byte) (v >> (8 * i)); }
}
