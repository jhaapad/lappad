package io.github.jhaapad.keysong;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;

/** Text to notes, the same rules as the Keysong web page, so a message sounds the same in both. */
public final class Composer {
    public static final String[] SCALE_IDS = {"major", "minor", "penta", "dorian", "insen", "blues"};
    public static final String[] SCALE_NAMES = {"Happy", "Moody", "Floaty", "Jazzy", "Eastern", "Bluesy"};
    static final int[][] SCALES = {{0, 2, 4, 5, 7, 9, 11}, {0, 2, 3, 5, 7, 8, 10}, {0, 2, 4, 7, 9}, {0, 2, 3, 5, 7, 9, 10}, {0, 1, 5, 7, 10}, {0, 3, 5, 6, 7, 10}};
    public static final String[] KEYS = {"C", "C\u266f", "D", "E\u266d", "E", "F", "F\u266f", "G", "A\u266d", "A", "B\u266d", "B"};

    public static final class Ev {
        public int t, dur, d, m, i; public double v; public char kind; public boolean stab;
        Ev(int t, int dur, int d, int m, double v, int i, char kind) { this.t = t; this.dur = dur; this.d = d; this.m = m; this.v = v; this.i = i; this.kind = kind; }
    }
    public static final class Song {
        public final List<Ev> ev = new ArrayList<>();
        public int steps, bars, length;
        public int[][] chords; // per bar: three midi notes
    }

    final int[] sc; final int n, key; final int[] prog;
    public Composer(int scale, int key) {
        this.sc = SCALES[Math.max(0, Math.min(SCALES.length - 1, scale))]; this.n = sc.length; this.key = key;
        this.prog = n >= 7 ? new int[]{0, 4, 5, 3} : new int[]{0, 2, 3, 1};
    }
    static int fmod(int a, int b) { return ((a % b) + b) % b; }
    static int fdiv(int a, int b) { return (int) Math.floor((double) a / b); }
    public int midi(int d) { return 48 + key + sc[fmod(d, n)] + 12 * fdiv(d, n); }
    int chordAt(int step) { return prog[fdiv(step, 16) % prog.length]; }
    int[] tones(int root) { return n >= 7 ? new int[]{root, root + 2, root + 4} : new int[]{root, root + 2, root + 3}; }
    int fold(int d) { int lo = n - 1, hi = 2 * n + 3; while (d < lo || d > hi) d = d < lo ? 2 * lo - d : 2 * hi - d; return d; }
    int snap(int d, int step) {
        int lo = n - 1, hi = 2 * n + 3, r = chordAt(step), best = d, bd = 99;
        for (int o = -2; o <= 3; o++) for (int x : tones(r)) { int c = x + o * n; if (Math.abs(c - d) < bd && c >= lo && c <= hi) { bd = Math.abs(c - d); best = c; } }
        return best;
    }
    int homeNear(int d) { int lo = n - 1, hi = 2 * n + 3; int k = (int) Math.round((double) d / n); return Math.max(lo, Math.min(hi, k * n)); }

    static final int[] VSTEP = {-2, -1, 0, 1, 2};
    static final int[] CSTEP = {-1, 2, -2, 1, -3, 1, 3, -1};

    public Song compose(String text) {
        Song s = new Song(); int t = 0, prev = n + 2, i = 0;
        int[] cps = text.codePoints().toArray();
        for (int cp : cps) {
            String ch = new String(Character.toChars(cp));
            String base = Normalizer.normalize(ch, Normalizer.Form.NFD).replaceAll("[\\u0300-\\u036f]", "");
            String low = base.toLowerCase();
            char c0 = low.isEmpty() ? 0 : low.charAt(0);
            if (low.length() > 0 && c0 >= 'a' && c0 <= 'z') {
                int idx = c0 - 'a'; boolean upper = !base.equals(low), vowel = "aeiouy".indexOf(c0) >= 0;
                if (vowel) { int d = snap(fold(prev + VSTEP[idx % 5]), t); s.ev.add(new Ev(t, 2, d, midi(d), upper ? 1 : .85, i, 'v')); prev = d; t += 2; }
                else { int d = fold(prev + CSTEP[(idx * 7) % 8]); s.ev.add(new Ev(t, 1, d, midi(d), upper ? .95 : .62, i, 'c')); prev = d; t += 1; }
            } else if (cp >= '0' && cp <= '9') { int d = fold(n + (cp - '0')); s.ev.add(new Ev(t, 1, d, midi(d), .7, i, 'n')); prev = d; t += 1; }
            else if (cp == ' ') t += 1;
            else if (cp == ',' || cp == ';' || cp == ':') t += 2;
            else if (cp == '.') { int d = homeNear(prev); s.ev.add(new Ev(t, 4, d, midi(d), .9, i, 'e')); prev = d; t += 6; }
            else if (cp == '!') { int dd = fold(homeNear(prev) + (n >= 7 ? 4 : 3)); Ev e = new Ev(t, 3, dd, midi(dd), 1, i, 'b'); e.stab = true; s.ev.add(e); prev = dd; t += 5; }
            else if (cp == '?') { int d = fold(homeNear(prev) + 1); s.ev.add(new Ev(t, 4, d, midi(d), .85, i, 'a')); prev = d; t += 6; }
            else if (cp == '\n') t = (int) Math.ceil((t + 1) / 16.0) * 16;
            else if (cp == '-' || cp == 0x2013 || cp == 0x2014) t += 1;
            else if (!ch.trim().isEmpty()) { s.ev.add(new Ev(t, 1, prev, midi(prev) + 12, .4, i, 'x')); t += 1; }
            i++;
        }
        s.length = t; s.bars = Math.max(1, (int) Math.ceil((t + 4) / 16.0)); s.steps = s.bars * 16;
        s.chords = new int[s.bars][];
        for (int b = 0; b < s.bars; b++) { int[] tn = tones(chordAt(b * 16)); s.chords[b] = new int[]{midi(tn[0]), midi(tn[1]), midi(tn[2])}; }
        return s;
    }

    /** The note that the last character of this text plays, or null when it plays none. */
    public Ev lastNote(String text) {
        Song s = compose(text); int count = (int) text.codePoints().count();
        if (s.ev.isEmpty()) return null; Ev e = s.ev.get(s.ev.size() - 1);
        return e.i == count - 1 ? e : null;
    }
}
