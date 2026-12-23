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
    /** Cuts a string to at most n chars without splitting a letter that takes two. */
    static String cut(String s, int n) {
        if (s.length() <= n) return s;
        if (n > 0 && Character.isHighSurrogate(s.charAt(n - 1))) n--;
        return s.substring(0, n);
    }
}
