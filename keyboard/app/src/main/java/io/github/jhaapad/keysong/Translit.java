package io.github.jhaapad.keysong;

import java.util.ArrayList;
import java.util.List;

/** English letters to Devanagari, by sound, and the loose keys that let a typed spelling find a Hindi word. */
public final class Translit {
    private Translit() { }

    // ---------- roman to Devanagari, by rule ----------
    static final String[][] CONS = {
        {"chh", "छ"}, {"kh", "ख"}, {"gh", "घ"}, {"ch", "च"}, {"jh", "झ"}, {"th", "थ"}, {"dh", "ध"}, {"ph", "फ"}, {"bh", "भ"}, {"sh", "श"}, {"gy", "ज्ञ"},
        {"k", "क"}, {"g", "ग"}, {"c", "क"}, {"j", "ज"}, {"z", "ज़"}, {"t", "त"}, {"d", "द"}, {"n", "न"}, {"p", "प"}, {"f", "फ़"}, {"b", "ब"}, {"m", "म"},
        {"y", "य"}, {"r", "र"}, {"l", "ल"}, {"v", "व"}, {"w", "व"}, {"s", "स"}, {"h", "ह"}, {"q", "क़"}, {"x", "क्स"},
    };
    // vowel: roman, independent form, sign after a consonant
    static final String[][] VOW = {
        {"aa", "आ", "ा"}, {"ai", "ऐ", "ै"}, {"au", "औ", "ौ"}, {"ee", "ई", "ी"}, {"ii", "ई", "ी"}, {"oo", "ऊ", "ू"}, {"uu", "ऊ", "ू"}, {"ei", "ए", "े"}, {"ri", "रि", "ृ"},
        {"a", "अ", ""}, {"i", "इ", "ि"}, {"u", "उ", "ु"}, {"e", "ए", "े"}, {"o", "ओ", "ो"},
    };
    static final String VIRAMA = "्", ANUSVARA = "ं";

    /** One word of roman letters, as Devanagari by sound. */
    public static String toDev(String roman) {
        String s = roman.toLowerCase().replace("cch", "chchh");
        StringBuilder out = new StringBuilder();
        boolean pend = false; // the last thing written was a bare consonant
        String lastVowel = null;
        int i = 0;
        while (i < s.length()) {
            char ch = s.charAt(i);
            if (ch < 'a' || ch > 'z') { out.append(ch); pend = false; lastVowel = null; i++; continue; }
            // n before another consonant, or at the end after a long vowel, is a nasal mark
            if (ch == 'n' && lastVowel != null && i + 1 < s.length() && isCons(s, i + 1) && !s.startsWith("ny", i) && !(i + 1 < s.length() && s.charAt(i + 1) == 'n')) { out.append(ANUSVARA); lastVowel = null; i++; continue; }
            if (ch == 'n' && lastVowel != null && i + 1 == s.length() && !lastVowel.equals("a") && !lastVowel.equals("i") && !lastVowel.equals("u")) { out.append(ANUSVARA); i++; continue; }
            String[] v = match(VOW, s, i);
            // a short i at the end of a word is nearly always a long one in Hindi
            if (v != null && v[0].equals("i") && i + 1 == s.length() && pend) v = new String[]{"i", "ई", "ी"};
            // "ri" is only a vowel at the start of a word
            if (v != null && v[0].equals("ri") && (i > 0)) v = null;
            if (v != null) {
                if (pend) out.append(v[2]); else out.append(v[1]);
                pend = false; lastVowel = v[0]; i += v[0].length(); continue;
            }
            String[] c = match(CONS, s, i);
            if (c != null) {
                if (pend) out.append(VIRAMA);
                out.append(c[1]); pend = true; lastVowel = null; i += c[0].length(); continue;
            }
            out.append(ch); i++;
        }
        return out.toString();
    }
    static boolean isCons(String s, int i) { return match(CONS, s, i) != null && match(VOW, s, i) == null; }
    static String[] match(String[][] t, String s, int i) { for (String[] r : t) if (s.startsWith(r[0], i)) return r; return null; }

    // ---------- Devanagari to a plain roman key ----------
    /** A strict roman spelling of a Devanagari word, with the inherent a written except at the end. */
    public static String strictOf(String dev) {
        StringBuilder b = new StringBuilder();
        int n = dev.length();
        for (int i = 0; i < n; i++) {
            char c = dev.charAt(i);
            String base = consRoman(c);
            if (base != null) {
                // a nukta right after changes little in how people type it
                int j = i + 1;
                if (j < n && dev.charAt(j) == '\u093C') { j++; if (c == 'ड') base = "d"; else if (c == 'ढ') base = "dh"; else if (c == 'फ') base = "f"; else if (c == 'ज') base = "z"; }
                b.append(base);
                char nx = j < n ? dev.charAt(j) : 0;
                boolean sign = nx != 0 && (vowelSign(nx) != null || nx == '\u094D');
                if (!sign && j < n && !isMark(nx)) b.append('a');
                else if (!sign && j < n && isMark(nx)) b.append('a');
                i = j - 1; continue;
            }
            String vs = vowelSign(c); if (vs != null) { b.append(vs); continue; }
            String iv = indepVowel(c); if (iv != null) { b.append(iv); continue; }
            if (c == '\u0902' || c == '\u0901') { b.append('n'); continue; }
            if (c == '\u0903') { b.append('h'); continue; }
            // virama and anything else add nothing
        }
        return b.toString().replace("ii", "i").replace("uu", "u");
    }
    static boolean isMark(char c) { return c == '\u0902' || c == '\u0901' || c == '\u0903'; }
    static String consRoman(char c) {
        switch (c) {
            case 'क': return "k"; case 'ख': return "kh"; case 'ग': return "g"; case 'घ': return "gh"; case 'ङ': return "n";
            case 'च': return "ch"; case 'छ': return "chh"; case 'ज': return "j"; case 'झ': return "jh"; case 'ञ': return "n";
            case 'ट': return "t"; case 'ठ': return "th"; case 'ड': return "d"; case 'ढ': return "dh"; case 'ण': return "n";
            case 'त': return "t"; case 'थ': return "th"; case 'द': return "d"; case 'ध': return "dh"; case 'न': return "n";
            case 'प': return "p"; case 'फ': return "ph"; case 'ब': return "b"; case 'भ': return "bh"; case 'म': return "m";
            case 'य': return "y"; case 'र': return "r"; case 'ल': return "l"; case 'व': return "v"; case 'श': return "sh";
            case 'ष': return "sh"; case 'स': return "s"; case 'ह': return "h"; case 'ळ': return "l";
            case '\u0958': return "k"; case '\u0959': return "kh"; case '\u095A': return "g"; case '\u095B': return "z"; case '\u095C': return "d"; case '\u095D': return "dh"; case '\u095E': return "f"; case '\u095F': return "y";
            default: return null;
        }
    }
    static String vowelSign(char c) {
        switch (c) { case 'ा': return "aa"; case 'ि': return "i"; case 'ी': return "ii"; case 'ु': return "u"; case 'ू': return "uu"; case 'ृ': return "ri";
            case 'े': return "e"; case 'ै': return "ai"; case 'ो': return "o"; case 'ौ': return "au"; case 'ॉ': return "o"; case 'ॅ': return "e"; default: return null; }
    }
    static String indepVowel(char c) {
        switch (c) { case 'अ': return "a"; case 'आ': return "aa"; case 'इ': return "i"; case 'ई': return "ii"; case 'उ': return "u"; case 'ऊ': return "uu"; case 'ऋ': return "ri";
            case 'ए': return "e"; case 'ऐ': return "ai"; case 'ओ': return "o"; case 'औ': return "au"; case 'ऑ': return "o"; default: return null; }
    }

    // ---------- the same keys from what someone typed ----------
    /** A typed spelling, put in the same form as strictOf gives. */
    public static String strictOfTyped(String roman) {
        String s = roman.toLowerCase().replaceAll("[^a-z]", "");
        s = s.replace("ee", "ii").replace("oo", "uu").replace('w', 'v').replace('q', 'k').replace("ph", "f").replace('c', 'k').replace("kh", "kh");
        s = s.replace("kkh", "kh").replace("x", "ks");
        // "ch" was turned into "kh" above by c->k; put it back
        s = restoreCh(roman.toLowerCase().replaceAll("[^a-z]", ""), s);
        return s;
    }
    private static String restoreCh(String orig, String s) {
        // redo the simple swaps without touching "ch"
        String t = orig.replace("cch", "chch").replace("ee", "ii").replace("oo", "uu").replace('w', 'v').replace('q', 'k').replace("ph", "f").replace("x", "ks");
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < t.length(); i++) { char c = t.charAt(i); if (c == 'c' && !(i + 1 < t.length() && t.charAt(i + 1) == 'h')) b.append('k'); else b.append(c); }
        return b.toString().replace("ii", "i").replace("uu", "u");
    }
    /** Looser: no aspiration, no long vowels, no a at all. */
    public static String loose(String strict) {
        String s = strict.replace("f", "ph").replace("z", "j");
        // kh, gh, th, sh, chh... lose their h
        String t = s.replaceAll("([bcdfgjklmnpqrstvxyz])h+", "$1").replace("ai", "e").replace("au", "o").replace("ii", "i").replace("uu", "u").replace("ei", "e").replace("aa", "a");
        t = t.replace("a", "");
        // doubled letters are often typed once
        StringBuilder d = new StringBuilder(); for (int i = 0; i < t.length(); i++) if (i == 0 || t.charAt(i) != t.charAt(i - 1)) d.append(t.charAt(i));
        return d.toString();
    }
    /** Loosest: also o as u, e as i, y as i, and no final n. */
    public static String looser(String loose) {
        String t = loose.replace('o', 'u').replace('e', 'i').replace('y', 'i').replace('v', 'b');
        if (t.length() > 2 && t.endsWith("n")) t = t.substring(0, t.length() - 1);
        StringBuilder d = new StringBuilder(); for (int i = 0; i < t.length(); i++) if (i == 0 || t.charAt(i) != t.charAt(i - 1)) d.append(t.charAt(i));
        return d.toString();
    }
    static boolean isConsLetter(char c) { return c >= 'a' && c <= 'z' && "aeiou".indexOf(c) < 0 && c != 'h'; }

    public static List<String> keysOfTyped(String roman) { List<String> l = new ArrayList<>(); String s = strictOfTyped(roman); l.add(s); String lo = loose(s); l.add(lo); l.add(looser(lo)); return l; }
}
