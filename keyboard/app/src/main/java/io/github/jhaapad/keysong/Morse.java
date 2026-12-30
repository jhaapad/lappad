package io.github.jhaapad.keysong;

import java.util.HashMap;

/** International Morse code: letters, digits and the common signs, both ways. Dots are '.', dashes '-'. */
final class Morse {
    private Morse() { }
    private static final String[] PAIRS = {
        "a.-", "b-...", "c-.-.", "d-..", "e.", "f..-.", "g--.", "h....", "i..", "j.---", "k-.-", "l.-..", "m--",
        "n-.", "o---", "p.--.", "q--.-", "r.-.", "s...", "t-", "u..-", "v...-", "w.--", "x-..-", "y-.--", "z--..",
        "0-----", "1.----", "2..---", "3...--", "4....-", "5.....", "6-....", "7--...", "8---..", "9----.",
        "..-.-.-", ",--..--", "?..--..", "'.----.", "!-.-.--", "/-..-.", "(-.--.", ")-.--.-", "&.-...", ":---...",
        ";-.-.-.", "=-...-", "+.-.-.", "--....-", "_..--.-", "\".-..-.", "$...-..-", "@.--.-."};
    private static final HashMap<String, String> DECODE = new HashMap<>();
    private static final HashMap<Character, String> ENCODE = new HashMap<>();
    static {
        for (String p : PAIRS) { char c = p.charAt(0); String code = p.substring(1); DECODE.put(code, String.valueOf(c)); ENCODE.put(c, code); }
    }
    /** The letter for a run of dots and dashes, or null if there is none. */
    static String decode(String code) { return DECODE.get(code); }
    /** The dots and dashes for one character, or null. */
    static String encode(char c) { return ENCODE.get(Character.toLowerCase(c)); }
    /** Text written as dots and dashes: letters apart by a space, words by a slash. */
    static String encodeText(String t) {
        StringBuilder b = new StringBuilder();
        for (String w : t.trim().split("\\s+")) {
            if (w.isEmpty()) continue;
            if (b.length() > 0) b.append(" / ");
            StringBuilder lw = new StringBuilder();
            for (char c : w.toCharArray()) { String code = encode(c); if (code == null) continue; if (lw.length() > 0) lw.append(' '); lw.append(show(code)); }
            b.append(lw);
        }
        return b.toString();
    }
    /** True when the text is only dots, dashes, spaces and slashes, with at least one dot or dash. */
    static boolean isMorse(String t) {
        boolean any = false;
        for (char c : t.toCharArray()) { if (c == '.' || c == '-' || c == '\u2022' || c == '\u2014' || c == '\u00b7' || c == '\u2013' || c == '_') any = true; else if (c != ' ' && c != '/' && c != '|' && c != '\n') return false; }
        return any;
    }
    /** Dots and dashes back to text; a letter it can't read shows as ?. */
    static String decodeText(String t) {
        String n = t.replace('\u2022', '.').replace('\u00b7', '.').replace('\u2014', '-').replace('\u2013', '-').replace('_', '-').replace('|', '/');
        StringBuilder b = new StringBuilder();
        for (String w : n.trim().split("\\s*/\\s*|\\s{3,}")) {
            if (w.trim().isEmpty()) continue;
            if (b.length() > 0) b.append(' ');
            for (String l : w.trim().split("\\s+")) { String d = decode(l); b.append(d == null ? "?" : d); }
        }
        return b.toString();
    }
    /** Dots and dashes as they look on screen. */
    static String show(String code) { return code.replace('.', '\u2022').replace('-', '\u2014'); }
}
