package io.github.jhaapad.keysong;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.inputmethodservice.InputMethodService;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.Base64;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.ExtractedText;
import android.view.inputmethod.ExtractedTextRequest;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputMethodManager;
import android.widget.Toast;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The keyboard service. It reads only the text near the cursor in the box you are typing in, to know which
 *  note comes next and which word you are typing, and keeps none of it. It has no internet permission. */
public final class KeysongIME extends InputMethodService implements KeyboardView.Listener {
    static final String SONG_URL = "https://jhaapad.github.io/lappad/keysong/#k=";
    KeyboardView kv; final Synth synth = new Synth(); SharedPreferences sp; boolean quiet, noSuggest, noAutocorrect; AudioManager am;
    final Handler h = new Handler(Looper.getMainLooper()); int checks;
    // word lists load once, in the background
    static final Lexicon lex = new Lexicon(); static final Glide glide = new Glide(), glideHi = new Glide(); static volatile boolean lexReady; static boolean lexLoading;
    final ExecutorService worker = Executors.newSingleThreadExecutor(); volatile int sugSeq;
    // Hindi: the English letters typed for the word in progress, shown as Devanagari while you type
    final StringBuilder roman = new StringBuilder(); List<String> hiCands = Collections.emptyList(); String romanTail = "";
    // what the bar's words would replace
    String engWord = ""; List<String> barWords = Collections.emptyList(); int lastAutoLen = 0; List<String> glideAlts = null; boolean autoSpace;

    @Override public void onCreate() {
        super.onCreate(); Synth.init(this); sp = getSharedPreferences(Prefs.FILE, MODE_PRIVATE); am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        clips = new Clips(this); cbm = (android.content.ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE); if (cbm != null) cbm.addPrimaryClipChangedListener(clipL);
        loadWords();
    }
    void loadWords() {
        synchronized (KeysongIME.class) { if (lexReady || lexLoading) return; lexLoading = true; }
        new Thread(() -> {
            try { lex.loadEnglish(getAssets().open("en.tsv")); lex.loadHindi(getAssets().open("hi.tsv")); glide.setWords(lex.enByFreq); glideHi.setWords(lex.hiRomanByFreq, 40000); lexReady = true; }
            catch (Throwable ignored) { }
            finally { lexLoading = false; }
        }, "keysong-words").start();
    }
    @Override public void onDestroy() { if (cbm != null) cbm.removePrimaryClipChangedListener(clipL); synth.release(); worker.shutdownNow(); super.onDestroy(); }

    @Override public View onCreateInputView() { kv = new KeyboardView(this, this); kv.glide = glide; kv.glideHi = glideHi; applyPrefs(); return kv; }

    void applyPrefs() {
        if (kv == null) return;
        kv.haptics = sp.getBoolean(Prefs.HAPTICS, true); kv.heightPct = sp.getInt(Prefs.HEIGHT, 100); kv.setTheme(sp.getInt(Prefs.THEME, sp.getBoolean(Prefs.DARK, true) ? 0 : 1)); kv.labelPct = sp.getInt(Prefs.LABEL, 100); kv.radius = sp.getInt(Prefs.RADIUS, 6); kv.gapPct = sp.getInt(Prefs.GAP, 100); kv.setLayout(sp.getInt(Prefs.LAYOUT, 0), sp.getBoolean(Prefs.NUMROW, true));
        kv.morseRaw = sp.getBoolean(Prefs.MORSE_RAW, false); kv.setMorseOut(morseOut(), sp.getBoolean(Prefs.BRAHMI_KEY, true), sp.getBoolean(Prefs.MORSE_KEY, true));
        kv.setFloating(sp.getBoolean(Prefs.FLOAT, false), sp.getFloat(Prefs.FX, .5f), sp.getFloat(Prefs.FY, 1f));
        kv.popups = sp.getBoolean(Prefs.POPUP, true); kv.glideOn = sp.getBoolean(Prefs.GLIDE, true);
        kv.setMuted(sp.getBoolean(Prefs.MUTED, false)); kv.setStyleName(Synth.STYLE_NAMES[style()]); kv.setHindi(hindi()); kv.setBrahmi(brahmi(), sp.getBoolean(Prefs.BRAHMI_KEY, true));
        synth.volume = sp.getInt(Prefs.VOLUME, 70) / 100f; kv.requestLayout(); kv.invalidate();
    }
    int style() { return Math.max(0, Math.min(Synth.STYLE_NAMES.length - 1, sp.getInt(Prefs.STYLE, 0))); }
    int mode() { return sp.getInt(Prefs.MODE, 0); }
    final java.util.Random rnd = new java.util.Random(); int upDeg = 0;
    boolean hindi() { return sp.getBoolean(Prefs.HINDI, false); }
    /** Morse writing: the letter keys type dots and dashes. */
    boolean morseOut() { return !hindi() && sp.getBoolean(Prefs.MORSE_OUT, false) && sp.getBoolean(Prefs.MORSE_KEY, true); }
    /** Hindi typing that writes Brahmi letters instead of Devanagari. */
    boolean brahmi() { return hindi() && sp.getBoolean(Prefs.BRAHMI, false) && sp.getBoolean(Prefs.BRAHMI_KEY, true); }
    String sc(String dev) { return brahmi() ? Brahmi.fromDev(dev) : dev; }
    boolean notes() { return !quiet && !sp.getBoolean(Prefs.MUTED, false); }

    @Override public void onStartInputView(EditorInfo ei, boolean restarting) {
        super.onStartInputView(ei, restarting);
        applyPrefs();
        int cls = ei.inputType & InputType.TYPE_MASK_CLASS, var = ei.inputType & InputType.TYPE_MASK_VARIATION;
        quiet = (cls == InputType.TYPE_CLASS_TEXT && (var == InputType.TYPE_TEXT_VARIATION_PASSWORD || var == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD || var == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD))
            || (cls == InputType.TYPE_CLASS_NUMBER && var == InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        boolean addr = cls == InputType.TYPE_CLASS_TEXT && (var == InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS || var == InputType.TYPE_TEXT_VARIATION_URI || var == InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS);
        noSuggest = quiet || addr || cls != InputType.TYPE_CLASS_TEXT || (ei.inputType & InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS) != 0 && !hindi();
        noAutocorrect = noSuggest || (ei.inputType & InputType.TYPE_TEXT_FLAG_AUTO_CORRECT) == 0 && (ei.inputType & InputType.TYPE_TEXT_FLAG_AUTO_COMPLETE) == 0 && var != InputType.TYPE_TEXT_VARIATION_NORMAL;
        kv.setQuiet(quiet); kv.clearNotes();
        kv.setPage(cls == InputType.TYPE_CLASS_NUMBER || cls == InputType.TYPE_CLASS_PHONE ? 6 : cls == InputType.TYPE_CLASS_DATETIME ? 1 : 0);
        boolean globe = true;
        if (Build.VERSION.SDK_INT >= 28) globe = shouldOfferSwitchingToNextInputMethod();
        kv.setShowGlobe(globe);
        setEnter(ei);
        resetWord(); autoSpace = false;
        if (notes()) { synth.open(); synth.warm(style(), composer(), step()); }
        clipQuery = null; clipFilter = ""; kv.setClipOpen(false); emojiQuery = null; convFull = null; morse.setLength(0); h.removeCallbacks(morseCommit); kv.setEmojiRow(null, null); kv.setEmojiOpen(false); captureClip(); clips.forgetOlderThan(sp.getInt(Prefs.CLIP_DAYS, 30));
        checkSound();
        autoShift(); refreshSuggestions();
        loadWords();
    }
    @Override public void onFinishInputView(boolean finishing) { commitRoman(false); super.onFinishInputView(finishing); synth.stopSong(); synth.close(); if (kv != null) kv.setPlaying(false); }
    @Override public void onWindowHidden() { super.onWindowHidden(); synth.stopSong(); synth.close(); }

    /** The cursor moved by itself (a tap in the text, or the app changed it): drop the word in progress. */
    @Override public void onUpdateSelection(int oldSelStart, int oldSelEnd, int newSelStart, int newSelEnd, int candStart, int candEnd) {
        super.onUpdateSelection(oldSelStart, oldSelEnd, newSelStart, newSelEnd, candStart, candEnd);
        if (roman.length() > 0 && (candEnd < 0 || newSelStart != candEnd || newSelEnd != candEnd)) {
            InputConnection ic = getCurrentInputConnection(); if (ic != null) ic.finishComposingText(); resetWord();
        }
        // our own edits move the cursor too; only a move the person made clears the bar
        if (roman.length() == 0 && System.currentTimeMillis() - ownEdit > 400) { glideAlts = null; autoSpace = false; refreshSuggestions(); }
    }
    long ownEdit;

    double step() { return 60.0 / sp.getInt(Prefs.BPM, 108) / 4; }
    void setEnter(EditorInfo ei) {
        if (kv == null) return; String l = null;
        boolean multi = (ei.inputType & InputType.TYPE_TEXT_FLAG_MULTI_LINE) != 0;
        if ((ei.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) == 0 && !multi) switch (ei.imeOptions & EditorInfo.IME_MASK_ACTION) {
            case EditorInfo.IME_ACTION_GO: l = "Go"; break; case EditorInfo.IME_ACTION_SEARCH: l = "Search"; break; case EditorInfo.IME_ACTION_SEND: l = "Send"; break;
            case EditorInfo.IME_ACTION_NEXT: l = "Next"; break; case EditorInfo.IME_ACTION_DONE: l = "Done"; break; default: l = null;
        }
        kv.setEnterLabel(l);
    }
    /** Shows a line on the toolbar when the phone is set so that no note could be heard. */
    void checkSound() {
        if (kv == null) return;
        String hint = null;
        try { if (am != null && am.getStreamVolume(AudioManager.STREAM_MUSIC) == 0) hint = "Media volume is off"; } catch (Throwable ignored) { }
        if (hint == null && synth.error != null) hint = "No sound. Open settings";
        kv.setHint(sp.getBoolean(Prefs.MUTED, false) || quiet ? null : hint);
    }
    void note(double midi, double len, double vel) {
        if (!notes()) return;
        final double m = midi + 12 * (sp.getInt(Prefs.OCTAVE, 2) - 2), l = len * sp.getInt(Prefs.NOTELEN, 100) / 100.0; final int st = style();
        synth.play(st, m, l, vel);
        if (sp.getBoolean(Prefs.ECHO, false)) { h.postDelayed(() -> synth.play(st, m, l, vel * .38), 210); h.postDelayed(() -> synth.play(st, m, l, vel * .16), 420); }
        if (++checks % 6 == 1) checkSound();
    }
    final Runnable poll = new Runnable() { public void run() {
        boolean on = synth.songPlaying(); if (kv != null) kv.setPlaying(on);
        if (on) h.postDelayed(this, 150); else checkSound();
    } };

    void autoShift() {
        InputConnection ic = getCurrentInputConnection(); EditorInfo ei = getCurrentInputEditorInfo();
        if (ic == null || ei == null || kv == null || kv.shift == 2 || kv.page != 0) return;
        if (hindi()) { kv.setShift(0); return; }
        int caps = ei.inputType != InputType.TYPE_NULL ? ic.getCursorCapsMode(ei.inputType) : 0;
        kv.setShift(caps != 0 ? 1 : 0);
    }

    String before(int n) { InputConnection ic = getCurrentInputConnection(); if (ic == null) return ""; CharSequence cs = ic.getTextBeforeCursor(n, 0); return cs == null ? "" : cs.toString(); }
    String whole() {
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return "";
        ExtractedText et = ic.getExtractedText(new ExtractedTextRequest(), 0);
        if (et != null && et.text != null) return et.text.toString();
        CharSequence b = ic.getTextBeforeCursor(5000, 0), a = ic.getTextAfterCursor(5000, 0);
        return (b == null ? "" : b) + "" + (a == null ? "" : a);
    }
    Composer composer() { return new Composer(sp.getInt(Prefs.SCALE, 0), sp.getInt(Prefs.KEY, 0)); }

    // ---------- the tune ----------
    /** Plays the note that this character makes after the text before it. */
    void playFor(String ctx, String s) {
        if (!notes() || kv == null) return;
        if (s.equals(" ") && !sp.getBoolean(Prefs.SPACE_SND, true)) return;
        if (mode() == 6) { morseBeeps(s); return; }
        if (mode() != 0 && altMode(s)) return;
        Composer cm = composer(); Composer.Ev e = cm.lastNote(ctx + s); double step = step();
        if (e != null) {
            note(e.m + 12, e.dur * step, e.v); kv.addNote(e.m, e.kind);
            if (e.stab) { Composer.Song sg = cm.compose(ctx + s); for (int m : sg.chords[Math.min(sg.chords.length - 1, e.t / 16)]) note(m + 12, e.dur * step, .4); }
        } else {
            // keys that make no melody note still make a sound: space and enter play the chord's root
            Composer.Song sg = cm.compose(ctx + s); int[] ch = sg.chords[Math.min(sg.chords.length - 1, Math.max(0, sg.length - 1) / 16)];
            if (s.equals("\n")) { for (int m : ch) note(m, 3 * step, .45); kv.addNote(ch[0], 's'); }
            else if (s.equals(" ")) { note(ch[0], 2 * step, .42); kv.addNote(ch[0], 's'); }
            else if (!s.trim().isEmpty()) { note(ch[2] + 12, step, .35); kv.addNote(ch[2], 'x'); }
        }
    }
    /** The other ways a key can sound: a fixed note per letter, chords, drums, random notes, or a climbing scale. */
    boolean altMode(String s) {
        Composer cm = composer(); double step = step(); char c = s.isEmpty() ? ' ' : Character.toLowerCase(s.charAt(0));
        boolean letter = c >= 'a' && c <= 'z', vowel = "aeiou".indexOf(c) >= 0;
        int deg = letter ? ((c - 'a') * 3) % 15 : 0;
        switch (mode()) {
            case 1: if (letter) { int m = cm.midi(cm.n + deg - 4) + 12; note(m, 2 * step, .7); kv.addNote(m - 12, vowel ? 'v' : 'c'); } else { int m = cm.midi(cm.n) ; note(m, 2 * step, .45); kv.addNote(m, 's'); } return true;
            case 2: { int d = letter ? deg % 7 : 0; for (int k = 0; k < 3; k++) note(cm.midi(cm.n + d + 2 * k) + (letter ? 12 : 0), 3 * step, letter ? .45 : .35); kv.addNote(cm.midi(cm.n + d), 'a'); return true; }
            case 3: {
                if (s.equals(" ")) { synth.drum('k', .9); synth.drum('h', .5); kv.addNote(48, 'b'); }
                else if (s.equals("\n") || ".!?".indexOf(c) >= 0) { synth.drum('k', 1); synth.drum('s', .9); kv.addNote(60, 'e'); }
                else if (vowel) { synth.drum('s', .8); kv.addNote(62, 'v'); }
                else if (letter) { synth.drum(c % 3 == 0 ? 'k' : 'h', c % 3 == 0 ? .8 : .7); kv.addNote(c % 3 == 0 ? 50 : 72, 'c'); }
                else { synth.drum('h', .5); kv.addNote(70, 'x'); }
                return true; }
            case 4: { int m = cm.midi(cm.n + rnd.nextInt(10) - 2) + 12; note(m, 2 * step, letter ? .7 : .4); kv.addNote(m - 12, letter ? (vowel ? 'v' : 'c') : 's'); return true; }
            case 5: { if (s.equals(" ") || s.equals("\n")) { upDeg = 0; int m = cm.midi(cm.n); note(m, 3 * step, .5); kv.addNote(m, 's'); } else { int m = cm.midi(cm.n + (upDeg++ % 15)) + 12; note(m, 2 * step, .65); kv.addNote(m - 12, 'a'); } return true; }
            default: return false;
        }
    }
    /** Turns a typed shortcut into its full text when space is pressed, from the list in settings. */
    boolean expandSnippet(InputConnection ic) {
        String w = currentWord(); if (w.isEmpty()) return false;
        for (String line : sp.getString(Prefs.SNIPPETS, Prefs.SNIPPETS_DEF).split("\n")) {
            int eq = line.indexOf('='); if (eq <= 0) continue;
            if (line.substring(0, eq).trim().equals(w)) { ic.deleteSurroundingText(w.length(), 0); ic.commitText(line.substring(eq + 1).trim(), 1); return true; }
        }
        return false;
    }
    // ---------- clipboard history ----------
    Clips clips; android.content.ClipboardManager cbm; String clipQuery = null, clipFilter = ""; List<Clips.Item> clipMatches = Collections.emptyList();
    final android.content.ClipboardManager.OnPrimaryClipChangedListener clipL = this::captureClip;
    /** Keeps what was just copied, unless it came from a password field, is marked sensitive, or looks like a one-time code. */
    void captureClip() {
        if (cbm == null || !sp.getBoolean(Prefs.CLIPS, true) || quiet) return;
        try {
            android.content.ClipData d = cbm.getPrimaryClip(); if (d == null || d.getItemCount() == 0) return;
            android.content.ClipDescription ds = d.getDescription();
            if (ds != null && ds.getExtras() != null && ds.getExtras().getBoolean("android.content.extra.IS_SENSITIVE", false)) return;
            CharSequence t = d.getItemAt(0).coerceToText(this); if (t == null) return;
            String s = t.toString(); if (sp.getBoolean(Prefs.CLIP_CODES, true) && Clips.looksLikeCode(s)) return;
            clips.add(s); if (kv != null && kv.clipOpen) kv.invalidate();
        } catch (Throwable ignored) { }
    }
    @Override public List<Clips.Item> clipList(String cat) { return clips.find(cat, clipFilter); }
    @Override public void onClipPaste(Clips.Item it) { InputConnection ic = getCurrentInputConnection(); if (ic == null) return; commitRoman(true); ic.commitText(it.text, 1); clips.used(it); onClipToggle(false); }
    @Override public void onClipPin(Clips.Item it) { clips.pin(it); }
    @Override public void onClipDelete(Clips.Item it) { clips.remove(it); }
    @Override public void onClipClear() { clips.clearUnpinned(); kv.setHint(null); kv.invalidate(); }
    @Override public void onClipToggle(boolean open) { clipQuery = null; if (!open) clipFilter = ""; kv.setHint(open && !clipFilter.isEmpty() ? "Showing clips with \u201c" + clipFilter + "\u201d" : null); kv.setClipOpen(open); if (!open) refreshSuggestions(); }
    @Override public void onClipSearch() { clipQuery = ""; kv.setClipOpen(false); clipSearchUpdate(); }
    void clipSearchUpdate() {
        clipMatches = clips.find("All", clipQuery); List<String> show = new ArrayList<>();
        for (int i = 0; i < Math.min(3, clipMatches.size()); i++) { String t = clipMatches.get(i).text.replace('\n', ' ').trim(); show.add(t.length() > 28 ? Brahmi.cut(t, 27) + "\u2026" : t); }
        kv.setSuggestions(show, 0); kv.setHint(clipMatches.isEmpty() ? "No clip has \u201c" + clipQuery + "\u201d" : "Search clips: " + clipQuery + "  \u00b7  enter shows all");
    }
    /** The tune's context: the text itself in English, the letters you typed in Hindi. */
    String tuneContext() { return hindi() ? romanTail : before(400); }
    void tailAdd(String s) { romanTail = (romanTail + s); if (romanTail.length() > 400) romanTail = romanTail.substring(romanTail.length() - 400); }

    // ---------- floating ----------
    @Override public void onToggleFloat() {
        boolean on = !sp.getBoolean(Prefs.FLOAT, false); sp.edit().putBoolean(Prefs.FLOAT, on).apply();
        kv.setFloating(on, sp.getFloat(Prefs.FX, .5f), sp.getFloat(Prefs.FY, 1f));
        toast(on ? "Floating: drag the bar at the top to move it, tap the arrow to put it back" : "Back at the bottom");
    }
    @Override public void onFloatMoved(float x, float y) { sp.edit().putFloat(Prefs.FX, x).putFloat(Prefs.FY, y).apply(); }
    /** While floating, the app keeps the whole screen and only the keyboard's panel takes touches. */
    @Override public void onComputeInsets(Insets out) {
        super.onComputeInsets(out);
        if (kv == null || !kv.floating || !kv.isShown()) return;
        int[] loc = new int[2]; kv.getLocationInWindow(loc);
        int bottom = loc[1] + kv.getHeight();
        out.contentTopInsets = bottom; out.visibleTopInsets = bottom;
        out.touchableInsets = Insets.TOUCHABLE_INSETS_REGION;
        android.graphics.Rect r = kv.panelRect(); r.offset(loc[0], loc[1]); out.touchableRegion.set(r);
    }

    // ---------- emoji ----------
    Emoji emojiData; String emojiQuery = null;
    Emoji emoji() { if (emojiData == null) emojiData = new Emoji(this, sp); return emojiData; }
    @Override public List<String> emojiList(int cat) { return emoji().list(cat); }
    @Override public void onEmoji(String e) {
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        ownEdit = System.currentTimeMillis(); commitRoman(true); ic.commitText(e, 1); emoji().used(e);
        if (notes()) { Composer.Ev ev = composer().lastNote(tuneContext() + "e"); if (ev != null) { note(ev.m, step(), .5); kv.addNote(ev.m, ev.kind); } }
    }
    @Override public void onEmojiToggle(boolean open) {
        if (open) { commitRoman(true); clipQuery = null; kv.setClipOpen(false); emoji(); }
        kv.setEmojiOpen(open); if (!open) refreshSuggestions();
    }
    @Override public void onEmojiSearch() { emojiQuery = ""; kv.setEmojiOpen(false); emojiSearchUpdate(); }
    @Override public void onEmojiSearchEnd() { emojiQuery = null; kv.setEmojiRow(null, null); refreshSuggestions(); }
    void emojiSearchUpdate() { List<String> r = emojiQuery.trim().isEmpty() ? emoji().list(0) : emoji().search(emojiQuery, 7); kv.setEmojiRow(emojiQuery, r.size() > 7 ? r.subList(0, 7) : r); }

    // ---------- Morse: dots and dashes in, a letter out after a short pause ----------
    final StringBuilder morse = new StringBuilder();
    final Runnable morseCommit = this::commitMorse;
    int morseGap() { int[] g = {450, 700, 1100}; return g[Math.max(0, Math.min(2, sp.getInt(Prefs.MORSE_GAP, 1)))]; }
    void beep(double len, long at) { if (!notes()) return; final int st = style(); h.postDelayed(() -> synth.play(st, 81 + 12 * (sp.getInt(Prefs.OCTAVE, 2) - 2), len, .6), at); }
    @Override public void onMorse(char c) {
        convFull = null; morse.append(c); if (!kv.morseRaw) beep(c == '.' ? .07 : .21, 0); // typed dots and dashes are plain text: no beep
        kv.addNote(c == '.' ? 69 : 64, c == '.' ? 'e' : 'c');
        h.removeCallbacks(morseCommit); h.postDelayed(morseCommit, morseGap());
        String d = Morse.decode(morse.toString());
        List<String> bar = new ArrayList<>(); bar.add(Morse.show(morse.toString()) + "  " + (d == null ? "?" : d.toUpperCase(java.util.Locale.ROOT)));
        barWords = bar; kv.setSuggestions(bar, 0);
    }
    void commitMorse() {
        h.removeCallbacks(morseCommit);
        if (morse.length() == 0) return;
        String d = Morse.decode(morse.toString()); String shown = Morse.show(morse.toString()); morse.setLength(0);
        barWords = Collections.emptyList(); kv.setSuggestions(barWords, 0);
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        if (kv.morseRaw) { ownEdit = System.currentTimeMillis(); commitRoman(true); ic.commitText(shown + " ", 1); return; } // the dots and dashes themselves
        if (d == null) { toast("No letter is " + shown); return; }
        ownEdit = System.currentTimeMillis(); commitRoman(true);
        if (kv.shift > 0) { d = d.toUpperCase(java.util.Locale.ROOT); if (kv.shift == 1) kv.setShift(0); }
        ic.commitText(d, 1);
    }
    @Override public void onMorseOut() {
        boolean raw = !sp.getBoolean(Prefs.MORSE_RAW, false); sp.edit().putBoolean(Prefs.MORSE_RAW, raw).apply(); kv.morseRaw = raw; kv.invalidate();
        toast(raw ? "Sends the dots and dashes; convert turns them back into letters" : "Sends letters");
    }
    /** The Morse beeps mode: each letter you type beeps its own dots and dashes. */
    boolean morseBeeps(String s) {
        String code = s.length() == 1 ? Morse.encode(s.charAt(0)) : null;
        if (code == null) return s.equals(" ");
        long t = 0; for (char c : code.toCharArray()) { beep(c == '.' ? .07 : .21, t); t += c == '.' ? 110 : 250; }
        kv.addNote(code.length() * 3 + 60, 'e'); return true;
    }

    // ---------- converting between Brahmi, Devanagari and Roman letters ----------
    List<String> convFull; String convSrc; boolean convSel, convPaste;
    @Override public void onConvert() {
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        commitRoman(true);
        CharSequence sel = ic.getSelectedText(0); String src;
        if (sel != null && sel.length() > 0) { src = sel.toString(); convSel = true; }
        else { CharSequence b = ic.getTextBeforeCursor(300, 0); src = b == null ? "" : b.toString(); int nl = src.lastIndexOf('\n'); if (nl >= 0) src = src.substring(nl + 1); if (src.length() > 0 && Character.isLowSurrogate(src.charAt(0))) src = src.substring(1); convSel = false; }
        if (src.trim().isEmpty()) {
            // nothing typed on this line: convert what was copied last instead
            String clip = null;
            try { android.content.ClipData d = cbm == null ? null : cbm.getPrimaryClip(); if (d != null && d.getItemCount() > 0 && d.getItemAt(0).getText() != null) clip = d.getItemAt(0).getText().toString(); } catch (Exception ignored) { }
            if (clip == null || clip.trim().isEmpty()) { toast("Type, select or copy some text first, then tap convert"); return; }
            convertText(clip, true); return;
        }
        convPaste = false; convertText(src, false);
    }
    @Override public void onClipConvert(Clips.Item it) { commitRoman(true); convertText(it.text, true); }
    /** Shows the text in Devanagari, Roman letters and Brahmi on the bar. paste: the picked one goes in at the cursor and onto the clipboard, nothing is replaced. */
    void convertText(String src, boolean paste) {
        convPaste = paste;
        boolean isB = Brahmi.has(src), isD = src.matches("(?s).*[\u0900-\u097F].*");
        convSrc = src; convFull = new ArrayList<>();
        if (Morse.isMorse(src)) convFull.add(Morse.decodeText(src)); // dots and dashes back to letters
        else if (isB || isD) {
            String dev = isB ? Brahmi.toDev(src) : src;
            convFull.add(dev); convFull.add(Brahmi.toRoman(src)); convFull.add(Brahmi.fromDev(dev));
        } else {
            String dev = Translit.toDev(src);
            convFull.add(Morse.encodeText(src)); convFull.add(dev); convFull.add(Brahmi.fromDev(dev));
        }
        List<String> show = new ArrayList<>(); for (String x : convFull) { String t = x.trim(); if (t.length() > 26) { int st = t.length() - 25; if (Character.isLowSurrogate(t.charAt(st))) st++; t = "\u2026" + t.substring(st); } show.add(t); }
        barWords = show; kv.setSuggestions(show, -1);
        toast(paste ? "Tap a version to paste it; it is copied too" : convSel ? "Tap a version to replace what you selected" : "Tap a version to replace this line");
    }

    // ---------- typing ----------
    @Override public void onText(String s) {
        if (clipQuery != null) { clipQuery += s.toLowerCase(java.util.Locale.ROOT); clipSearchUpdate(); return; }
        if (morse.length() > 0 && (s.equals(" ") || s.equals("\n"))) { commitMorse(); if (s.equals(" ")) return; }
        else if (morse.length() > 0) commitMorse();
        else if (kv != null && kv.page == 7 && kv.morseRaw && s.equals(" ")) { InputConnection ic0 = getCurrentInputConnection(); if (ic0 != null) { ownEdit = System.currentTimeMillis(); ic0.commitText("/ ", 1); } return; } // a word gap in Morse
        if (emojiQuery != null) { if (s.equals("\n")) { onEmojiSearchEnd(); onEmojiToggle(true); } else { emojiQuery += s.toLowerCase(java.util.Locale.ROOT); emojiSearchUpdate(); } return; }
        convFull = null;
        ownEdit = System.currentTimeMillis();
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        String ctx = tuneContext(); // read before the text goes in
        boolean letter = s.length() == 1 && Character.isLetter(s.charAt(0)) && s.charAt(0) < 128;
        if (hindi() && !quiet) {
            if (letter) {
                roman.append(Character.toLowerCase(s.charAt(0))); tailAdd(s.toLowerCase());
                showRoman(ic); playFor(ctx, s); glideAlts = null; autoSpace = false; return;
            }
            commitRoman(true);
            String raw = s; // the . key types a full stop; the danda has its own key
            boolean punct = ".,?!;:\u0964".contains(raw) || raw.equals(Brahmi.fromDev("\u0964"));
            String out = sc(raw);
            if (autoSpace && punct) { ic.deleteSurroundingText(1, 0); out = out + " "; }
            else autoSpace = false;
            ic.commitText(out, 1); tailAdd(s); playFor(ctx, s); refreshSuggestions(); return;
        }
        if (morseOut() && !quiet) {
            // Morse writing: every letter typed goes in as its dots and dashes, a space between letters, a slash between words
            String code = s.length() == 1 ? Morse.encode(s.charAt(0)) : null;
            String out = code != null ? Morse.show(code) + " " : s.equals(" ") ? "/ " : s;
            ic.commitText(out, 1); playFor(ctx, s); return;
        }
        // English
        boolean expanded = s.equals(" ") && expandSnippet(ic);
        if (!expanded && s.equals(" ") && !noAutocorrect && sp.getBoolean(Prefs.AUTOCORR, false) && lexReady && glideAlts == null) {
            String w = currentWord(); String fix = w.isEmpty() ? null : lex.autocorrect(w);
            if (fix != null) { ic.deleteSurroundingText(w.length(), 0); ic.commitText(fix, 1); }
        }
        if (autoSpace && s.length() == 1 && ".,?!;:".contains(s)) { ic.deleteSurroundingText(1, 0); ic.commitText(s + " ", 1); }
        else { if (autoSpace && letter) { /* a letter after a picked word starts a new word after the space */ } ic.commitText(s, 1); autoSpace = false; }
        glideAlts = null;
        playFor(ctx, s);
        autoShift(); refreshSuggestions();
    }
    /** Shows the Hindi word in progress in the text, underlined, and the choices in the bar. */
    void showRoman(InputConnection ic) {
        String r = roman.toString();
        hiCands = lexReady ? lex.hindi(r, 4) : Collections.singletonList(Translit.toDev(r));
        if (brahmi()) { List<String> b = new ArrayList<>(); for (String x : hiCands) { String y = Brahmi.fromDev(x); if (!b.contains(y)) b.add(y); } hiCands = b; }
        String best = hiCands.isEmpty() ? sc(Translit.toDev(r)) : hiCands.get(0);
        ic.setComposingText(best, 1);
        List<String> bar = new ArrayList<>();
        bar.add(best);                                     // middle: what space picks
        bar.add(r);                                        // left: keep the English letters
        if (hiCands.size() > 1) bar.add(hiCands.get(1));   // right: the next best
        barWords = bar; if (kv != null) kv.setSuggestions(bar, 0);
    }
    /** Puts the Hindi word in progress into the text for good. */
    void commitRoman(boolean pick) {
        if (roman.length() == 0) return;
        InputConnection ic = getCurrentInputConnection();
        if (ic != null) { if (pick) { String best = hiCands.isEmpty() ? sc(Translit.toDev(roman.toString())) : hiCands.get(0); ic.commitText(best, 1); } else ic.finishComposingText(); }
        resetWord();
    }
    void resetWord() { roman.setLength(0); hiCands = Collections.emptyList(); engWord = ""; barWords = Collections.emptyList(); if (kv != null) kv.setSuggestions(barWords, 0); }

    String currentWord() {
        String b = before(48); int i = b.length();
        while (i > 0 && (Character.isLetter(b.charAt(i - 1)) || b.charAt(i - 1) == '\'')) i--;
        return b.substring(i);
    }
    /** Works out English words for the bar off the main thread, so typing never waits on it. */
    void refreshSuggestions() {
        if (kv == null) return;
        if (roman.length() > 0) return;
        if (glideAlts != null) return;
        if (noSuggest || hindi() || morseOut() || !sp.getBoolean(Prefs.SUGG, true) || !lexReady) { barWords = Collections.emptyList(); kv.setSuggestions(barWords, 0); return; }
        final String w = currentWord(); engWord = w;
        if (w.isEmpty()) { barWords = Collections.emptyList(); kv.setSuggestions(barWords, 0); return; }
        final int seq = ++sugSeq;
        worker.execute(() -> {
            List<String> s = lex.english(w, 3);
            h.post(() -> {
                if (seq != sugSeq || kv == null || roman.length() > 0) return;
                List<String> bar = new ArrayList<>(s);
                // keep what was typed on the bar when it is not a word, so it can be kept as it is
                if (!lex.isWord(w) && !bar.contains(w)) { if (bar.size() >= 3) bar.remove(2); bar.add(Math.min(1, bar.size()), w); }
                barWords = bar; kv.setSuggestions(bar, 0);
            });
        });
    }

    @Override public void onSuggestion(int i) {
        if (clipQuery != null) { if (i < clipMatches.size()) { Clips.Item it = clipMatches.get(i); clipQuery = null; clipFilter = ""; onClipPaste(it); } return; }
        if (morse.length() > 0) { commitMorse(); return; }
        if (convFull != null) {
            InputConnection ic = getCurrentInputConnection();
            if (ic != null && i < convFull.size()) {
                ownEdit = System.currentTimeMillis(); String v = convFull.get(i);
                if (convPaste) {
                    ic.commitText(v, 1);
                    try { if (cbm != null) cbm.setPrimaryClip(android.content.ClipData.newPlainText("Keysong", v)); } catch (Exception ignored) { }
                    if (kv.clipOpen) onClipToggle(false);
                } else { if (!convSel) ic.deleteSurroundingText(convSrc.length(), 0); ic.commitText(v, 1); }
            }
            convFull = null; convPaste = false; resetWord(); return;
        }
        ownEdit = System.currentTimeMillis();
        InputConnection ic = getCurrentInputConnection(); if (ic == null || i >= barWords.size()) return;
        String pick = barWords.get(i); String ctx = tuneContext();
        if (roman.length() > 0) {
            ic.commitText(pick + " ", 1); tailAdd(" "); resetWord();
        } else if (glideAlts != null) {
            ic.deleteSurroundingText(lastAutoLen, 0); String t = pick + " "; ic.commitText(t, 1); lastAutoLen = t.length();
            List<String> rest = new ArrayList<>(glideAlts); rest.remove(pick); rest.add(0, pick); glideAlts = rest; barWords = rest; kv.setSuggestions(rest, 0);
        } else {
            String w = engWord; if (!w.isEmpty()) ic.deleteSurroundingText(w.length(), 0);
            String t = pick + " "; ic.commitText(t, 1); lastAutoLen = t.length();
            barWords = Collections.emptyList(); kv.setSuggestions(barWords, 0);
        }
        autoSpace = true; chord(ctx);
        autoShift(); if (glideAlts == null) refreshSuggestions();
    }
    /** A soft chord to mark a whole word going in. */
    void chord(String ctx) {
        if (!notes()) return; Composer cm = composer(); Composer.Song sg = cm.compose(ctx + " ");
        int[] ch = sg.chords[Math.min(sg.chords.length - 1, Math.max(0, sg.length - 1) / 16)]; for (int m : ch) note(m + 12, 2 * step(), .3); if (kv != null) kv.addNote(ch[0], 's');
    }

    @Override public void onDelete() {
        if (morseOut() && morse.length() == 0 && clipQuery == null && emojiQuery == null) {
            // take back a whole Morse letter, or a word slash, at a time
            InputConnection ic = getCurrentInputConnection(); String b = before(48);
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?:[\u2022\u2014]+ |/ )$").matcher(b);
            if (ic != null && (ic.getSelectedText(0) == null || ic.getSelectedText(0).length() == 0) && m.find()) { ownEdit = System.currentTimeMillis(); ic.deleteSurroundingText(m.group().length(), 0); return; }
        }
        if (morse.length() > 0) { morse.setLength(morse.length() - 1); h.removeCallbacks(morseCommit); if (morse.length() > 0) { onMorseRedraw(); h.postDelayed(morseCommit, morseGap()); } else { barWords = Collections.emptyList(); kv.setSuggestions(barWords, 0); } return; }
        if (emojiQuery != null) { if (emojiQuery.isEmpty()) { onEmojiSearchEnd(); onEmojiToggle(true); } else { emojiQuery = emojiQuery.substring(0, emojiQuery.length() - 1); emojiSearchUpdate(); } return; }
        if (convFull != null) { convFull = null; resetWord(); }
        if (clipQuery != null) { if (clipQuery.isEmpty()) { clipQuery = null; onClipToggle(true); } else { clipQuery = clipQuery.substring(0, clipQuery.length() - 1); clipSearchUpdate(); } return; }
        ownEdit = System.currentTimeMillis();
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        if (roman.length() > 0) {
            roman.setLength(roman.length() - 1); if (romanTail.length() > 0) romanTail = romanTail.substring(0, romanTail.length() - 1);
            if (roman.length() == 0) { ic.setComposingText("", 1); ic.finishComposingText(); resetWord(); }
            else showRoman(ic);
            if (notes() && sp.getBoolean(Prefs.DEL_SND, true)) { Composer.Ev e = composer().lastNote(romanTail); if (e != null) { note(e.m, step(), .3); kv.addNote(e.m - 12, 'x'); } }
            return;
        }
        if (notes() && sp.getBoolean(Prefs.DEL_SND, true)) {
            // deleting plays the note being taken away, softly and an octave down
            Composer.Ev e = composer().lastNote(hindi() ? romanTail : before(400)); if (e != null) { note(e.m, step(), .38); kv.addNote(e.m - 12, 'x'); }
        }
        if (hindi() && romanTail.length() > 0) romanTail = romanTail.substring(0, romanTail.length() - 1);
        CharSequence sel = ic.getSelectedText(0);
        if (sel != null && sel.length() > 0) ic.commitText("", 1);
        else { CharSequence b2 = ic.getTextBeforeCursor(2, 0);
            // a Brahmi letter takes two chars: take it away whole, not half of it
            if (b2 != null && b2.length() == 2 && Character.isSurrogatePair(b2.charAt(0), b2.charAt(1))) ic.deleteSurroundingTextInCodePoints(1, 0);
            else sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL); }
        glideAlts = null; autoSpace = false;
        autoShift(); refreshSuggestions();
    }
    /** Held delete: a whole word at a time. */
    @Override public void onDeleteWord() {
        if (clipQuery != null) { clipQuery = ""; clipSearchUpdate(); return; }
        if (emojiQuery != null) { emojiQuery = ""; emojiSearchUpdate(); return; }
        ownEdit = System.currentTimeMillis();
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        if (roman.length() > 0) { ic.setComposingText("", 1); ic.finishComposingText(); resetWord(); return; }
        String b = before(64); int i = b.length();
        while (i > 0 && Character.isWhitespace(b.charAt(i - 1))) i--;
        while (i > 0 && !Character.isWhitespace(b.charAt(i - 1))) i--;
        int n = b.length() - i; if (n == 0) return;
        ic.deleteSurroundingText(n, 0);
        if (notes() && sp.getBoolean(Prefs.DEL_SND, true)) { Composer.Ev e = composer().lastNote(before(400)); if (e != null) note(e.m - 12, step(), .3); }
        glideAlts = null; autoSpace = false; autoShift(); refreshSuggestions();
    }
    void onMorseRedraw() { String d = Morse.decode(morse.toString()); List<String> bar = new ArrayList<>(); bar.add(Morse.show(morse.toString()) + "  " + (d == null ? "?" : d.toUpperCase(java.util.Locale.ROOT))); barWords = bar; kv.setSuggestions(bar, 0); }
    @Override public void onEnter() {
        if (morse.length() > 0) commitMorse();
        if (emojiQuery != null) { onEmojiSearchEnd(); onEmojiToggle(true); return; }
        if (clipQuery != null) { clipFilter = clipQuery; clipQuery = null; onClipToggle(true); return; }
        ownEdit = System.currentTimeMillis();
        InputConnection ic = getCurrentInputConnection(); EditorInfo ei = getCurrentInputEditorInfo(); if (ic == null || ei == null) return;
        commitRoman(true);
        int action = ei.imeOptions & EditorInfo.IME_MASK_ACTION;
        boolean multi = (ei.inputType & InputType.TYPE_TEXT_FLAG_MULTI_LINE) != 0;
        if ((ei.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) == 0 && action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED && !multi) {
            if (notes()) chord(tuneContext());
            ic.performEditorAction(action);
        }
        else onText("\n");
    }
    @Override public void onLanguage() {
        ownEdit = System.currentTimeMillis();
        commitRoman(true);
        boolean bKey = sp.getBoolean(Prefs.BRAHMI_KEY, true), mKey = sp.getBoolean(Prefs.MORSE_KEY, true);
        // English, Hindi, Brahmi, Morse writing, then English again
        int cur = morseOut() ? 3 : !hindi() ? 0 : brahmi() ? 2 : 1;
        int next = cur == 0 ? 1 : cur == 1 ? (bKey ? 2 : mKey ? 3 : 0) : cur == 2 ? (mKey ? 3 : 0) : 0;
        sp.edit().putBoolean(Prefs.HINDI, next == 1 || next == 2).putBoolean(Prefs.BRAHMI, next == 2).putBoolean(Prefs.MORSE_OUT, next == 3).apply();
        kv.setHindi(next == 1 || next == 2); kv.setBrahmi(next == 2, bKey); kv.setMorseOut(next == 3, bKey, mKey); romanTail = "";
        toast(next == 1 ? "\u0939\u093f\u0928\u094d\u0926\u0940: type the sound in English letters" : next == 2 ? "Brahmi: type the sound in English letters, or tap " + Brahmi.fromDev("\u0915\u0916") + " for the letters" : next == 3 ? "Morse: every letter you type goes in as dots and dashes" : "English");
        autoShift(); refreshSuggestions();
    }

    // ---------- glide ----------
    String glidePre = "";
    @Override public void onGlideStart() {
        // while searching clips or emoji, the letter that went in is in the search words, not the text
        if (clipQuery != null) { if (!clipQuery.isEmpty()) clipQuery = clipQuery.substring(0, clipQuery.length() - 1); clipSearchUpdate(); return; }
        if (emojiQuery != null) { if (!emojiQuery.isEmpty()) emojiQuery = emojiQuery.substring(0, emojiQuery.length() - 1); emojiSearchUpdate(); return; }
        ownEdit = System.currentTimeMillis();
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        if (hindi() && roman.length() > 0) {
            // the letter that went in when the finger landed is in the Hindi word in progress
            roman.setLength(roman.length() - 1); if (romanTail.length() > 0) romanTail = romanTail.substring(0, romanTail.length() - 1);
            if (roman.length() > 0) commitRoman(true); else { ic.setComposingText("", 1); ic.finishComposingText(); resetWord(); }
        } else ic.deleteSurroundingText(1, 0); // the letter that went in when the finger landed
        glidePre = tuneContext();
    }
    @Override public void onGlideKey(char c) {
        if (!notes() || !sp.getBoolean(Prefs.GLIDE_NOTES, true)) return;
        Composer.Ev e = composer().lastNote(glidePre + c); glidePre = glidePre + c;
        if (e != null) { note(e.m + 12, step() * .8, e.v * .6); kv.addNote(e.m, e.kind); }
    }
    @Override public void onGlideEnd(float[] xs, float[] ys, int n, boolean caps) {
        if (clipQuery != null || emojiQuery != null) return;
        ownEdit = System.currentTimeMillis();
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        boolean hi = hindi();
        List<String> m = lexReady ? (hi ? glideHi.match(xs, ys, n, 8) : glide.match(xs, ys, n, 4)) : Collections.<String>emptyList();
        if (m.isEmpty()) { if (!lexReady) toast("Word list still loading"); return; }
        List<String> out = new ArrayList<>();
        if (hi) { for (String r : m) { String d = lex.hiRomanToDev.get(r); if (d != null) d = sc(d); if (d != null && !out.contains(d)) out.add(d); if (out.size() >= 3) break; } tailAdd(m.get(0) + " "); }
        else for (String w : m) { String t = Lexicon.caseLike(caps ? "X" : "x", w); if (caps && !t.isEmpty()) t = Character.toUpperCase(t.charAt(0)) + t.substring(1); out.add(t); }
        if (out.isEmpty()) return;
        String b = before(1); String pre = (!b.isEmpty() && !Character.isWhitespace(b.charAt(0)) && "([{\"'".indexOf(b.charAt(0)) < 0) ? " " : "";
        String t = pre + out.get(0) + " "; ic.commitText(t, 1); lastAutoLen = out.get(0).length() + 1;
        glideAlts = out; barWords = out; kv.setSuggestions(out, 0); autoSpace = true;
        if (pre.length() > 0) lastAutoLen = out.get(0).length() + 1; // only the word and its space are swapped later
        chord(tuneContext());
        autoShift();
    }

    @Override public void onSwitch() {
        commitRoman(true);
        if (Build.VERSION.SDK_INT >= 28) { if (!switchToNextInputMethod(false)) picker(); } else picker();
    }
    void picker() { InputMethodManager im = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE); if (im != null) im.showInputMethodPicker(); }
    @Override public void onSettings() { Intent i = new Intent(this, SettingsActivity.class); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); }

    @Override public void onPlayMessage() {
        if (synth.songPlaying()) { synth.stopSong(); kv.setPlaying(false); return; }
        if (quiet) { toast("Not in password fields"); return; }
        commitRoman(true);
        String t = whole().trim(); if (t.isEmpty()) { toast("Type a message first"); return; }
        if (sp.getBoolean(Prefs.MUTED, false)) { toast("Notes are off. Tap the speaker to turn them on."); return; }
        // a Hindi message plays from the letters as typed when we have them, else from its sounds
        String tune = hindi() && !romanTail.trim().isEmpty() ? romanTail : t;
        synth.playSong(composer().compose(tune), style(), sp.getInt(Prefs.BPM, 108), sp.getBoolean(Prefs.BAND, true));
        kv.setPlaying(true); h.removeCallbacks(poll); h.postDelayed(poll, 150); checkSound();
    }
    @Override public void onSendSong() {
        if (quiet) { toast("Not in password fields"); return; }
        commitRoman(true);
        String t = whole().trim(); if (t.isEmpty()) { toast("Type a message first"); return; }
        try {
            JSONObject j = new JSONObject();
            j.put("t", t); j.put("s", Synth.STYLE_IDS[style()]); j.put("k", sp.getInt(Prefs.KEY, 0)); j.put("m", Composer.SCALE_IDS[sp.getInt(Prefs.SCALE, 0)]);
            j.put("b", sp.getInt(Prefs.BPM, 108)); boolean band = sp.getBoolean(Prefs.BAND, true); j.put("d", band ? 1 : 0); j.put("a", band ? 1 : 0); j.put("p", band ? 1 : 0);
            String b64 = Base64.encodeToString(j.toString().getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
            InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
            ic.commitText("\n\u266b Hear this as a song: " + SONG_URL + b64, 1);
            toast("Added a link that plays your message as a song");
        } catch (Exception e) { toast("Could not make the link"); }
    }
    @Override public void onCycleStyle() {
        int s = (style() + 1) % Synth.STYLE_NAMES.length; sp.edit().putInt(Prefs.STYLE, s).apply(); kv.setStyleName(Synth.STYLE_NAMES[s]);
        if (!sp.getBoolean(Prefs.MUTED, false)) { Composer cm = composer(); synth.play(s, cm.midi(cm.n + 2) + 12, .3, .8); synth.warm(s, cm, step()); }
    }
    @Override public void onToggleMute() { boolean m = !sp.getBoolean(Prefs.MUTED, false); sp.edit().putBoolean(Prefs.MUTED, m).apply(); kv.setMuted(m); if (m) { synth.stopSong(); synth.close(); kv.setPlaying(false); } else { synth.open(); Composer cm = composer(); synth.play(style(), cm.midi(cm.n + 2) + 12, .3, .8); } checkSound(); }
    void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }
}
