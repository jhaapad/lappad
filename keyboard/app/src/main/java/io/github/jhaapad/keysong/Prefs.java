package io.github.jhaapad.keysong;

final class Prefs {
    static final String FILE = "keysong", STYLE = "style", SCALE = "scale", KEY = "key", BPM = "bpm", VOLUME = "volume", HAPTICS = "haptics", MUTED = "muted", BAND = "band", HEIGHT = "height", DARK = "dark";
    static final String SUGG = "sugg", GLIDE = "glide", AUTOCORR = "autocorr", DANDA = "danda", POPUP = "popup", HINDI = "hindi", GLIDE_NOTES = "glidenotes";
    static final String THEME = "theme", MODE = "notemode", OCTAVE = "octave", NOTELEN = "notelen", ECHO = "echo", SPACE_SND = "spacesnd", DEL_SND = "delsnd";
    static final String LAYOUT = "layout", NUMROW = "numrow", LABEL = "labelpct", RADIUS = "radius", SNIPPETS = "snippets", GAP = "gap";
    static final String[] THEMES = {"Night", "Day", "Amber", "Ocean", "Forest", "Rose", "Neon", "Paper", "Contrast"};
    static final String[] MODES = {"Melody from words", "Each letter a note", "Chords", "Drum kit", "Random in mood", "Up the scale", "Morse beeps"};
    static final String[] LAYOUTS = {"QWERTY", "AZERTY", "QWERTZ", "Colemak", "Dvorak"};
    static final String SNIPPETS_DEF = "brb=be right back\nomw=on my way\nty=thank you\nidk=I don't know";
    static final String CLIPS = "clips", CLIP_CODES = "clipcodes", CLIP_DAYS = "clipdays", BRAHMI = "brahmi", BRAHMI_KEY = "brahmikey", FLOAT = "float", FX = "floatx", FY = "floaty", EMOJI_RECENT = "emojirecent", MORSE_GAP = "morsegap", MORSE_RAW = "morseraw", MORSE_OUT = "morseout", MORSE_KEY = "morsekey";
    static final String[] MORSE_GAPS = {"Short (0.45 s)", "Normal (0.7 s)", "Long (1.1 s)"};
    private Prefs() { }
}
