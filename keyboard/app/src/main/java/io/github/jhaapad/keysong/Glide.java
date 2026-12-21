package io.github.jhaapad.keysong;

import java.util.ArrayList;
import java.util.List;

/** Glide typing: match the shape of a finger's path over the keys against the shape each word would make. */
public final class Glide {
    static final int N = 40;
    final float[] kx = new float[26], ky = new float[26]; float keyW = 1; boolean ready;
    String[] words = new String[0]; double[] logf = new double[0];

    public void setKey(char c, float x, float y) { if (c >= 'a' && c <= 'z') { kx[c - 'a'] = x; ky[c - 'a'] = y; } }
    public void setKeyWidth(float w) { keyW = w; ready = true; }
    /** Words most common first. */
    public void setWords(String[] byFreq) { setWords(byFreq, 25000); }
    public void setWords(String[] byFreq, int max) {
        List<String> ok = new ArrayList<>();
        for (String w : byFreq) { if (w.length() < 2 && !w.equals("a") && !w.equals("i")) continue; if (w.matches("[a-z]+")) ok.add(w); if (ok.size() >= max) break; }
        words = ok.toArray(new String[0]); logf = new double[words.length];
        for (int i = 0; i < words.length; i++) logf[i] = Math.log(words.length + 1.0) - Math.log(i + 1.0); // rank-based prior
    }

    /** The best words for a path given as x,y pairs, best first. */
    public List<String> match(float[] xs, float[] ys, int count, int top) {
        List<String> out = new ArrayList<>(); if (!ready || count < 2 || words.length == 0) return out;
        float[][] g = resample(xs, ys, count);
        float sx = xs[0], sy = ys[0], ex = xs[count - 1], ey = ys[count - 1];
        double glen = length(xs, ys, count);
        double[] best = new double[top]; String[] bw = new String[top]; java.util.Arrays.fill(best, Double.MAX_VALUE);
        float r = keyW * 1.25f;
        for (int i = 0; i < words.length; i++) {
            String w = words[i]; int a = w.charAt(0) - 'a', z = w.charAt(w.length() - 1) - 'a';
            if (Math.hypot(kx[a] - sx, ky[a] - sy) > r || Math.hypot(kx[z] - ex, ky[z] - ey) > r) continue;
            float[] px = new float[w.length()], py = new float[w.length()]; int n = 0;
            for (int k = 0; k < w.length(); k++) { int c = w.charAt(k) - 'a'; if (n > 0 && px[n - 1] == kx[c] && py[n - 1] == ky[c]) continue; px[n] = kx[c]; py[n] = ky[c]; n++; }
            double wl = length(px, py, n);
            if (n > 1 && (wl > glen * 1.9 + keyW || wl < glen * .45 - keyW)) continue;
            float[][] p = n == 1 ? still(px[0], py[0]) : resample(px, py, n);
            double d = 0; for (int k = 0; k < N; k++) d += Math.hypot(p[0][k] - g[0][k], p[1][k] - g[1][k]);
            d /= N * keyW;
            double cost = d - .085 * logf[i];
            for (int s = 0; s < top; s++) if (cost < best[s]) { for (int t = top - 1; t > s; t--) { best[t] = best[t - 1]; bw[t] = bw[t - 1]; } best[s] = cost; bw[s] = w; break; }
        }
        for (String w : bw) if (w != null) out.add(w);
        return out;
    }
    static float[][] still(float x, float y) { float[][] o = new float[2][N]; java.util.Arrays.fill(o[0], x); java.util.Arrays.fill(o[1], y); return o; }
    static double length(float[] x, float[] y, int n) { double l = 0; for (int i = 1; i < n; i++) l += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]); return l; }
    static float[][] resample(float[] x, float[] y, int n) {
        float[][] o = new float[2][N]; double L = length(x, y, n);
        if (L == 0) return still(x[0], y[0]);
        double step = L / (N - 1), acc = 0; int k = 1; o[0][0] = x[0]; o[1][0] = y[0];
        double cx = x[0], cy = y[0]; int i = 1;
        while (k < N && i < n) {
            double seg = Math.hypot(x[i] - cx, y[i] - cy);
            if (acc + seg >= step && seg > 0) { double t = (step - acc) / seg; cx = cx + (x[i] - cx) * t; cy = cy + (y[i] - cy) * t; o[0][k] = (float) cx; o[1][k] = (float) cy; k++; acc = 0; }
            else { acc += seg; cx = x[i]; cy = y[i]; i++; }
        }
        while (k < N) { o[0][k] = x[n - 1]; o[1][k] = y[n - 1]; k++; }
        return o;
    }
}
