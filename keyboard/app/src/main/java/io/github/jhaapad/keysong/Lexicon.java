package io.github.jhaapad.keysong;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

/** Word lists for suggestions: English completions and fixes, and Hindi words found from how they are typed. */
public final class Lexicon {
    // ---------- English ----------
    String[] enWords = new String[0]; int[] enFreq = new int[0];  // sorted by word
    Map<String, Integer> enIndex = new HashMap<>();
    public String[] enByFreq = new String[0];

    public void loadEnglish(InputStream in) throws IOException {
        List<String[]> rows = read(in);
        enByFreq = new String[rows.size()];
        for (int i = 0; i < rows.size(); i++) enByFreq[i] = rows.get(i)[0];
        rows.sort((a, b) -> a[0].compareTo(b[0]));
        enWords = new String[rows.size()]; enFreq = new int[rows.size()];
        for (int i = 0; i < rows.size(); i++) { enWords[i] = rows.get(i)[0]; enFreq[i] = Integer.parseInt(rows.get(i)[1]); enIndex.put(enWords[i], i); }
        for (String f : FRAGMENTS) { Integer x = enIndex.get(f); if (x != null) enFreq[x] = 0; }
        Integer dn = enIndex.get("don"); if (dn != null) enFreq[dn] = Math.min(enFreq[dn], 200);
        for (String c : CONTRACT) { String lc = c.toLowerCase(), bare = lc.replace("'", ""); contraction.put(bare, lc);
            Integer b = enIndex.get(bare); if (b != null && !"its wed well were hell shell lets hes shes ill id".contains(bare)) enFreq[b] = 0; }
        // "dont" finds "don't"; a bare form that is mostly a slip for the contraction drops out
        for (int i = 0; i < enWords.length; i++) if (enWords[i].indexOf('\'') > 0) {
            String bare = enWords[i].replace("'", ""); contraction.put(bare, enWords[i]);
            Integer b = enIndex.get(bare); if (b != null && enFreq[b] * 3 < enFreq[i]) enFreq[b] = 0;
        }
        for (int i = 0; i < enWords.length; i++) { char f = enWords[i].charAt(0); if (f >= 'a' && f <= 'z') { if (byFirst[f - 'a'] == null) byFirst[f - 'a'] = new ArrayList<>(); byFirst[f - 'a'].add(i); } }
    }
    final Map<String, String> contraction = new HashMap<>();
    static final String[] CONTRACT = ("I'm I've I'd I'll don't can't won't didn't doesn't isn't aren't wasn't weren't haven't hasn't hadn't wouldn't couldn't shouldn't " +
        "mustn't needn't you're you've you'll you'd they're they've they'll that's what's who's where's there's here's how's let's he's she's it'll ain't y'all").split(" ");
    static final java.util.Set<String> FRAGMENTS = new java.util.HashSet<>(Arrays.asList("ll", "re", "ve", "didn", "doesn", "isn", "wasn", "couldn", "wouldn", "shouldn", "haven", "hasn", "aren", "weren", "hadn", "mustn", "needn", "ain"));
    @SuppressWarnings("unchecked") final List<Integer>[] byFirst = new List[26];
    static List<String[]> read(InputStream in) throws IOException {
        List<String[]> rows = new ArrayList<>();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String l; while ((l = r.readLine()) != null) { int t = l.indexOf('\t'); if (t > 0) rows.add(new String[]{l.substring(0, t), l.substring(t + 1).trim()}); }
        }
        return rows;
    }
    public boolean isWord(String w) { return enIndex.containsKey(w.toLowerCase()); }
    public int freq(String w) { Integer i = enIndex.get(w.toLowerCase()); return i == null ? 0 : enFreq[i]; }

    // keys next to each other on a QWERTY keyboard, so a slip costs less than a real mistake
    static final String[] ROWS = {"qwertyuiop", "asdfghjkl", "zxcvbnm"};
    static boolean near(char a, char b) {
        int ra = -1, ca = 0, rb = -1, cb = 0;
        for (int r = 0; r < 3; r++) { int x = ROWS[r].indexOf(a), y = ROWS[r].indexOf(b); if (x >= 0) { ra = r; ca = x; } if (y >= 0) { rb = r; cb = y; } }
        if (ra < 0 || rb < 0) return false;
        double xa = ca + ra * .5, xb = cb + rb * .5;
        return Math.abs(ra - rb) <= 1 && Math.abs(xa - xb) <= 1.01;
    }
    /** Edit distance where a neighbouring key costs half and swapping two letters costs one. */
    static double dist(String a, String b, double cap) {
        int n = a.length(), m = b.length(); if (Math.abs(n - m) > cap) return 99;
        double[][] d = new double[n + 1][m + 1];
        for (int i = 0; i <= n; i++) d[i][0] = i; for (int j = 0; j <= m; j++) d[0][j] = j;
        for (int i = 1; i <= n; i++) {
            double rowMin = 99;
            for (int j = 1; j <= m; j++) {
                char x = a.charAt(i - 1), y = b.charAt(j - 1);
                double sub = x == y ? 0 : near(x, y) ? .5 : 1;
                double v = Math.min(Math.min(d[i - 1][j] + 1, d[i][j - 1] + .7), d[i - 1][j - 1] + sub);
                if (i > 1 && j > 1 && x == b.charAt(j - 2) && a.charAt(i - 2) == y) v = Math.min(v, d[i - 2][j - 2] + 1);
                d[i][j] = v; rowMin = Math.min(rowMin, v);
            }
            if (rowMin > cap) return 99;
        }
        return d[n][m];
    }

    /** Up to n English suggestions for the word being typed: the best fix or completion first. */
    public List<String> english(String typed, int n) {
        String w = typed.toLowerCase(); if (w.isEmpty() || enWords.length == 0) return Collections.emptyList();
        Map<String, Double> score = new HashMap<>();
        Integer exact = enIndex.get(w);
        if (exact != null && enFreq[exact] > 0) score.put(w, Math.log(1 + enFreq[exact]) + 4);
        String con = contraction.get(w.replace("'", ""));
        if (con != null) { Integer ci = enIndex.get(con); double base = ci != null ? Math.log(1 + enFreq[ci]) : exact != null ? Math.log(1 + 50000) : 10; score.merge(con, base + (exact == null || enFreq[exact] == 0 ? 6 : 1), Math::max); }
        // completions
        int lo = lower(w), seen = 0;
        for (int i = lo; i < enWords.length && enWords[i].startsWith(w) && seen < 6000; i++, seen++) {
            if (enWords[i].equals(w) || enFreq[i] == 0) continue;
            double s = Math.log(1 + enFreq[i]) - .35 * (enWords[i].length() - w.length());
            score.merge(enWords[i], s, Math::max);
        }
        // fixes, for words of two letters or more
        if (w.length() >= 2) {
            double cap = w.length() <= 3 ? 1 : w.length() <= 6 ? 1.5 : 2;
            for (int L = 0; L < 26; L++) {
                char f = (char) ('a' + L); if (byFirst[L] == null || (f != w.charAt(0) && !near(f, w.charAt(0)))) continue;
                for (int i : byFirst[L]) {
                String c = enWords[i]; if (Math.abs(c.length() - w.length()) > cap || enFreq[i] == 0) continue;
                double d = dist(w, c, cap); if (d > cap || d == 0) continue;
                double s = Math.log(1 + enFreq[i]) - 3.2 * d;
                score.merge(c, s, Math::max);
                }
            }
        }
        List<Map.Entry<String, Double>> es = new ArrayList<>(score.entrySet());
        es.sort((a, b) -> Double.compare(b.getValue(), a.getValue()));
        List<String> out = new ArrayList<>();
        for (Map.Entry<String, Double> e : es) { out.add(caseLike(typed, e.getKey())); if (out.size() >= n) break; }
        return out;
    }
    /** The best fix for a finished word, or null when it should stay as typed. */
    public String autocorrect(String typed) {
        String w = typed.toLowerCase(); if (w.length() < 2 || isWord(w)) return null;
        List<String> s = english(typed, 1); if (s.isEmpty()) return null;
        String best = s.get(0).toLowerCase(); if (best.startsWith(w)) return null; // still a completion, not a fix
        return dist(w, best, 2) <= (w.length() <= 4 ? 1 : 2) ? s.get(0) : null;
    }
    int lower(String p) { int lo = 0, hi = enWords.length; while (lo < hi) { int m = (lo + hi) >>> 1; if (enWords[m].compareTo(p) < 0) lo = m + 1; else hi = m; } return lo; }
    static String caseLike(String typed, String w) {
        if (w.equals("i") || w.startsWith("i'")) return "I" + w.substring(1);
        if (typed.length() > 1 && typed.equals(typed.toUpperCase()) && !typed.equals(typed.toLowerCase())) return w.toUpperCase();
        if (!typed.isEmpty() && Character.isUpperCase(typed.charAt(0))) return Character.toUpperCase(w.charAt(0)) + w.substring(1);
        return w;
    }

    // ---------- Hindi ----------
    static final class Hw { final String w, strict, loose; final int f; Hw(String w, int f) { this.w = w; this.f = f; strict = Translit.strictOf(w); loose = Translit.loose(strict); } }
    final Map<String, List<Hw>> hiByLooser = new HashMap<>();
    int hiCount;

    /** English-letter spellings of the Hindi words, most common first, and the word each stands for. */
    public String[] hiRomanByFreq = new String[0]; public final Map<String, String> hiRomanToDev = new HashMap<>();
    public void loadHindi(InputStream in) throws IOException {
        List<String> roman = new ArrayList<>();
        for (String[] r : read(in)) {
            List<String> sp = roman.size() < 40000 ? Translit.spellingsOf(r[0]) : Collections.singletonList(Translit.typicalOf(r[0]));
            for (String typ : sp) if (typ.length() >= 1 && typ.matches("[a-z]+") && !hiRomanToDev.containsKey(typ)) { hiRomanToDev.put(typ, r[0]); roman.add(typ); }
            Hw h = new Hw(r[0], Integer.parseInt(r[1]));
            hiByLooser.computeIfAbsent(Translit.looser(h.loose), k -> new ArrayList<>()).add(h);
            hiCount++;
        }
        hiRomanByFreq = roman.toArray(new String[0]);
    }
    /** Devanagari words for what was typed in English letters, best first, with the by-sound spelling among them. */
    public List<String> hindi(String typed, int n) {
        String rule = Translit.toDev(typed);
        Map<String, Double> best = new HashMap<>();
        // people often write a short a as u ("hum" for ham), so try that spelling too, a little weaker
        String[] tries = typed.toLowerCase().matches(".*[^aeiou]u[^aeiou].*") ? new String[]{typed, typed.toLowerCase().replaceFirst("([^aeiou])u([^aeiou])", "$1a$2")} : new String[]{typed};
        for (int t = 0; t < tries.length; t++) {
            List<String> keys = Translit.keysOfTyped(tries[t]);
            String strict = keys.get(0), loose = keys.get(1), looser = keys.get(2);
            for (Hw h : hiByLooser.getOrDefault(looser, Collections.emptyList())) {
                double w = h.strict.equals(strict) ? 100 : h.loose.equals(loose) ? 12 : .2;
                w /= 1 + Math.abs(h.strict.length() - strict.length()) * .25;
                if (t > 0) w *= .6;
                best.merge(h.w, h.f * w, Math::max);
            }
        }
        List<double[]> sc = new ArrayList<>(); List<String> words = new ArrayList<>();
        for (Map.Entry<String, Double> e : best.entrySet()) { words.add(e.getKey()); sc.add(new double[]{e.getValue()}); }
        LinkedHashSet<String> out = new LinkedHashSet<>();
        Integer[] idx = new Integer[words.size()]; for (int i = 0; i < idx.length; i++) idx[i] = i;
        Arrays.sort(idx, (a, b) -> Double.compare(sc.get(b)[0], sc.get(a)[0]));
        // the by-sound spelling goes first when no word is a good match, else second
        double top = idx.length > 0 ? sc.get(idx[0])[0] : 0;
        if (top < 60) out.add(rule);
        for (Integer i : idx) { out.add(words.get(i)); if (out.size() >= n) break; }
        out.add(rule);
        List<String> l = new ArrayList<>(out);
        return l.size() > n ? l.subList(0, n) : l;
    }
}
