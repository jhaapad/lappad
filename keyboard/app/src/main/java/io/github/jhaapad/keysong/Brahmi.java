package io.github.jhaapad.keysong;

/** Turns Devanagari into Brahmi letter by letter. The two scripts line up almost one to one in Unicode, so Hindi typing can write Brahmi. */
final class Brahmi {
    private Brahmi() { }
    static final int VIRAMA = 0x11046, AA = 0x11038, DANDA = 0x11047;

    /** One Brahmi code point (or -1 to drop, 0 to keep as is) for each Devanagari code point from U+0900 to U+097F. */
    private static final int[] MAP = new int[0x80];
    static {
        put(0x901, 0x11000); put(0x902, 0x11001); put(0x903, 0x11002);
        // vowels: a aa i ii u uu r rr l ll e ai o au
        int[] vow = {0x905, 0x906, 0x907, 0x908, 0x909, 0x90A, 0x90B, 0x960, 0x90C, 0x961, 0x90F, 0x910, 0x913, 0x914};
        for (int i = 0; i < vow.length; i++) put(vow[i], 0x11005 + i);
        put(0x90D, 0x1100F); put(0x90E, 0x1100F); put(0x911, 0x11011); put(0x912, 0x11011); // candra e/o and short e/o as e/o
        // consonants ka .. na line up exactly
        for (int i = 0; i <= 0x13; i++) put(0x915 + i, 0x11013 + i);
        put(0x929, 0x11026); // nnna as na
        for (int i = 0; i <= 6; i++) put(0x92A + i, 0x11027 + i); // pa pha ba bha ma ya ra
        put(0x931, 0x1102D); put(0x932, 0x1102E); put(0x933, 0x11034); put(0x934, 0x11034);
        put(0x935, 0x1102F); put(0x936, 0x11030); put(0x937, 0x11031); put(0x938, 0x11032); put(0x939, 0x11033);
        // vowel signs
        put(0x93E, 0x11038); put(0x93F, 0x1103A); put(0x940, 0x1103B); put(0x941, 0x1103C); put(0x942, 0x1103D);
        put(0x943, 0x1103E); put(0x944, 0x1103F); put(0x962, 0x11040); put(0x963, 0x11041);
        put(0x945, 0x11042); put(0x946, 0x11042); put(0x947, 0x11042); put(0x948, 0x11043);
        put(0x949, 0x11044); put(0x94A, 0x11044); put(0x94B, 0x11044); put(0x94C, 0x11045);
        put(0x94D, VIRAMA); put(0x964, 0x11047); put(0x965, 0x11048);
        put(0x93C, -1); // nukta has no Brahmi form: dropped
        // nukta letters as their base letters
        int[] nuk = {0x915, 0x916, 0x917, 0x91C, 0x921, 0x922, 0x92B, 0x92F};
        for (int i = 0; i < nuk.length; i++) put(0x958 + i, MAP[nuk[i] - 0x900]);
        for (int i = 0; i < 10; i++) put(0x966 + i, 0x11066 + i);
    }
    private static void put(int dev, int br) { if (dev >= 0x900 && dev < 0x980) MAP[dev - 0x900] = br; }

    static boolean isBrahmi(int cp) { return cp >= 0x11000 && cp <= 0x1107F; }
    static boolean has(CharSequence s) { for (int i = 0; i < s.length(); i++) if (Character.isHighSurrogate(s.charAt(i)) && i + 1 < s.length() && isBrahmi(Character.toCodePoint(s.charAt(i), s.charAt(i + 1)))) return true; return false; }

    static String fromDev(String s) {
        if (s == null) return null;
        StringBuilder b = new StringBuilder(s.length() * 2);
        for (int i = 0; i < s.length(); ) {
            int cp = s.codePointAt(i); i += Character.charCount(cp);
            if (cp == 0x950) { b.appendCodePoint(0x11011).appendCodePoint(0x11001); continue; } // om
            if (cp >= 0x900 && cp < 0x980) { int m = MAP[cp - 0x900]; if (m > 0) b.appendCodePoint(m); else if (m == 0) b.appendCodePoint(cp); continue; }
            b.appendCodePoint(cp);
        }
        return b.toString();
    }
    // ---------- back the other way: Brahmi to Devanagari, and either to Roman letters (IAST) ----------
    private static final java.util.HashMap<Integer, Integer> REV = new java.util.HashMap<>();
    static {
        int[][] pref = {{0x901, 0x903}, {0x905, 0x90C}, {0x90F, 0x910}, {0x913, 0x939}, {0x93E, 0x944}, {0x947, 0x948}, {0x94B, 0x94D}, {0x960, 0x96F}, {0x900, 0x97F}};
        for (int[] r : pref) for (int d = r[0]; d <= r[1]; d++) { int b = MAP[d - 0x900]; if (b > 0 && !REV.containsKey(b)) REV.put(b, d); }
        REV.put(0x11039, 0x93E); // Bhattiprolu aa
    }
    static String toDev(String s) {
        StringBuilder b = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); ) { int cp = s.codePointAt(i); i += Character.charCount(cp); Integer d = isBrahmi(cp) ? REV.get(cp) : null; b.appendCodePoint(d != null ? d : cp); }
        return b.toString();
    }
    private static final String[] IV = {"a", "\u0101", "i", "\u012b", "u", "\u016b", "\u1e5b", "\u1e37"}; // 0905..090C
    private static final String[] IC = {"k", "kh", "g", "gh", "\u1e45", "c", "ch", "j", "jh", "\u00f1", "\u1e6d", "\u1e6dh", "\u1e0d", "\u1e0dh", "\u1e47", "t", "th", "d", "dh", "n", "n", "p", "ph", "b", "bh", "m", "y", "r", "r", "l", "\u1e37", "\u1e37", "v", "\u015b", "\u1e63", "s", "h"}; // 0915..0939
    static String vowelOf(int d) {
        switch (d) {
            case 0x905: return "a"; case 0x906: case 0x93E: return "\u0101"; case 0x907: case 0x93F: return "i"; case 0x908: case 0x940: return "\u012b";
            case 0x909: case 0x941: return "u"; case 0x90A: case 0x942: return "\u016b"; case 0x90B: case 0x943: return "\u1e5b"; case 0x960: case 0x944: return "\u1e5d";
            case 0x90C: case 0x962: return "\u1e37"; case 0x961: case 0x963: return "\u1e39";
            case 0x90F: case 0x947: case 0x90D: case 0x945: case 0x90E: case 0x946: return "e"; case 0x910: case 0x948: return "ai";
            case 0x913: case 0x94B: case 0x911: case 0x949: case 0x912: case 0x94A: return "o"; case 0x914: case 0x94C: return "au";
        }
        return null;
    }
    /** Devanagari or Brahmi in Roman letters with marks (IAST), the way Brahmi inscriptions are usually written out: every consonant keeps its a unless a halant or a vowel sign says otherwise. */
    static String toRoman(String s) {
        String d = toDev(s);
        StringBuilder b = new StringBuilder(d.length() + 8);
        boolean pend = false;
        for (int i = 0; i < d.length(); ) {
            int cp = d.codePointAt(i); i += Character.charCount(cp);
            if (cp == 0x93C) continue; // nukta
            boolean sign = cp >= 0x93E && cp <= 0x94C || cp == 0x962 || cp == 0x963;
            if (sign) { String v = vowelOf(cp); if (v != null) b.append(v); pend = false; continue; }
            if (cp == 0x94D) { pend = false; continue; }
            if (pend) { b.append('a'); pend = false; }
            if (cp >= 0x915 && cp <= 0x939) { b.append(IC[cp - 0x915]); pend = true; continue; }
            if (cp >= 0x958 && cp <= 0x95F) { int base = MAP[cp - 0x900]; Integer dv = REV.get(base); if (dv != null && dv >= 0x915 && dv <= 0x939) { b.append(IC[dv - 0x915]); pend = true; continue; } }
            String v = vowelOf(cp); if (v != null) { b.append(v); continue; }
            switch (cp) {
                case 0x902: b.append("\u1e43"); break; case 0x901: b.append("m\u0310"); break; case 0x903: b.append("\u1e25"); break;
                case 0x964: b.append('.'); break; case 0x965: b.append(".."); break; case 0x950: b.append("o\u1e43"); break;
                default: if (cp >= 0x966 && cp <= 0x96F) b.append((char) ('0' + cp - 0x966)); else b.appendCodePoint(cp);
            }
        }
        if (pend) b.append('a');
        return b.toString();
    }
    /** Cuts a string to at most n chars without splitting a letter that takes two. */
    static String cut(String s, int n) {
        if (s.length() <= n) return s;
        if (n > 0 && Character.isHighSurrogate(s.charAt(n - 1))) n--;
        return s.substring(0, n);
    }
}
