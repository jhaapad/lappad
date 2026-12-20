package io.github.jhaapad.keysong;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.inputmethodservice.InputMethodService;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.Build;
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

/** The keyboard service. It reads only the text before the cursor in the box you are typing in,
 *  to know which note comes next, and keeps none of it. It has no internet permission. */
public final class KeysongIME extends InputMethodService implements KeyboardView.Listener {
    static final String SONG_URL = "https://jhaapad.github.io/lappad/keysong/#k=";
    KeyboardView kv; final Synth synth = new Synth(); SharedPreferences sp; boolean quiet; AudioManager am; final Handler h = new Handler(Looper.getMainLooper()); int checks;

    @Override public void onCreate() { super.onCreate(); Synth.init(this); sp = getSharedPreferences(Prefs.FILE, MODE_PRIVATE); am = (AudioManager) getSystemService(Context.AUDIO_SERVICE); }
    @Override public void onDestroy() { synth.release(); super.onDestroy(); }

    @Override public View onCreateInputView() { kv = new KeyboardView(this, this); applyPrefs(); return kv; }

    void applyPrefs() {
        if (kv == null) return;
        kv.haptics = sp.getBoolean(Prefs.HAPTICS, true); kv.heightPct = sp.getInt(Prefs.HEIGHT, 100); kv.dark = sp.getBoolean(Prefs.DARK, true);
        kv.setMuted(sp.getBoolean(Prefs.MUTED, false)); kv.setStyleName(Synth.STYLE_NAMES[style()]);
        synth.volume = sp.getInt(Prefs.VOLUME, 70) / 100f; kv.requestLayout(); kv.invalidate();
    }
    int style() { return Math.max(0, Math.min(5, sp.getInt(Prefs.STYLE, 0))); }

    @Override public void onStartInputView(EditorInfo ei, boolean restarting) {
        super.onStartInputView(ei, restarting);
        applyPrefs();
        int cls = ei.inputType & InputType.TYPE_MASK_CLASS, var = ei.inputType & InputType.TYPE_MASK_VARIATION;
        quiet = (cls == InputType.TYPE_CLASS_TEXT && (var == InputType.TYPE_TEXT_VARIATION_PASSWORD || var == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD || var == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD))
            || (cls == InputType.TYPE_CLASS_NUMBER && var == InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        kv.setQuiet(quiet); kv.clearNotes();
        kv.setPage(cls == InputType.TYPE_CLASS_NUMBER || cls == InputType.TYPE_CLASS_PHONE ? 1 : 0);
        boolean globe = true;
        if (Build.VERSION.SDK_INT >= 28) globe = shouldOfferSwitchingToNextInputMethod();
        kv.setShowGlobe(globe);
        setEnter(ei);
        if (!quiet && !sp.getBoolean(Prefs.MUTED, false)) { synth.open(); synth.warm(style(), composer(), step()); }
        checkSound();
        autoShift();
    }
    @Override public void onFinishInputView(boolean finishing) { super.onFinishInputView(finishing); synth.stopSong(); synth.close(); if (kv != null) kv.setPlaying(false); }
    @Override public void onWindowHidden() { super.onWindowHidden(); synth.stopSong(); synth.close(); }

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
    /** Plays a note now, unless the notes are off. */
    void note(double midi, double len, double vel) { if (quiet || sp.getBoolean(Prefs.MUTED, false)) return; synth.play(style(), midi, len, vel); if (++checks % 6 == 1) checkSound(); }
    final Runnable poll = new Runnable() { public void run() {
        boolean on = synth.songPlaying(); if (kv != null) kv.setPlaying(on);
        if (on) h.postDelayed(this, 150); else checkSound();
    } };

    void autoShift() {
        InputConnection ic = getCurrentInputConnection(); EditorInfo ei = getCurrentInputEditorInfo();
        if (ic == null || ei == null || kv == null || kv.shift == 2 || kv.page != 0) return;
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

    @Override public void onText(String s) {
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        String ctx = before(400) + s; // only enough to know where the tune is; read before the text goes in
        ic.commitText(s, 1);
        if (!quiet && !sp.getBoolean(Prefs.MUTED, false)) {
            Composer cm = composer(); Composer.Ev e = cm.lastNote(ctx); double step = step();
            if (e != null) {
                note(e.m + 12, e.dur * step, e.v); kv.addNote(e.m, e.kind);
                if (e.stab) { Composer.Song sg = cm.compose(ctx); for (int m : sg.chords[Math.min(sg.chords.length - 1, e.t / 16)]) note(m + 12, e.dur * step, .4); }
            } else {
                // keys that make no melody note still make a sound: space and enter play the chord's root
                Composer.Song sg = cm.compose(ctx); int[] ch = sg.chords[Math.min(sg.chords.length - 1, Math.max(0, sg.length - 1) / 16)];
                if (s.equals("\n")) { for (int m : ch) note(m, 3 * step, .45); kv.addNote(ch[0], 's'); }
                else if (s.equals(" ")) { note(ch[0], 2 * step, .42); kv.addNote(ch[0], 's'); }
                else if (!s.trim().isEmpty()) { note(ch[2] + 12, step, .35); kv.addNote(ch[2], 'x'); }
            }
        }
        autoShift();
    }
    @Override public void onDelete() {
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        if (!quiet && !sp.getBoolean(Prefs.MUTED, false)) {
            // deleting plays the note being taken away, softly and an octave down
            Composer.Ev e = composer().lastNote(before(400)); if (e != null) { note(e.m, step(), .38); kv.addNote(e.m - 12, 'x'); }
        }
        CharSequence sel = ic.getSelectedText(0);
        if (sel != null && sel.length() > 0) ic.commitText("", 1); else sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL);
        autoShift();
    }
    @Override public void onEnter() {
        InputConnection ic = getCurrentInputConnection(); EditorInfo ei = getCurrentInputEditorInfo(); if (ic == null || ei == null) return;
        int action = ei.imeOptions & EditorInfo.IME_MASK_ACTION;
        boolean multi = (ei.inputType & InputType.TYPE_TEXT_FLAG_MULTI_LINE) != 0;
        if ((ei.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) == 0 && action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED && !multi) {
            if (!quiet && !sp.getBoolean(Prefs.MUTED, false)) { Composer cm = composer(); Composer.Song sg = cm.compose(before(400)); int[] ch = sg.chords[Math.min(sg.chords.length - 1, Math.max(0, sg.length - 1) / 16)]; for (int m : ch) note(m + 12, 3 * step(), .5); kv.addNote(ch[0], 's'); }
            ic.performEditorAction(action);
        }
        else onText("\n");
    }
    @Override public void onSwitch() {
        if (Build.VERSION.SDK_INT >= 28) { if (!switchToNextInputMethod(false)) picker(); } else picker();
    }
    void picker() { InputMethodManager im = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE); if (im != null) im.showInputMethodPicker(); }
    @Override public void onSettings() { Intent i = new Intent(this, SettingsActivity.class); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); }

    @Override public void onPlayMessage() {
        if (synth.songPlaying()) { synth.stopSong(); kv.setPlaying(false); return; }
        if (quiet) { toast("Not in password fields"); return; }
        String t = whole().trim(); if (t.isEmpty()) { toast("Type a message first"); return; }
        if (sp.getBoolean(Prefs.MUTED, false)) { toast("Notes are off. Tap the speaker to turn them on."); return; }
        synth.playSong(composer().compose(t), style(), sp.getInt(Prefs.BPM, 108), sp.getBoolean(Prefs.BAND, true));
        kv.setPlaying(true); h.removeCallbacks(poll); h.postDelayed(poll, 150); checkSound();
    }
    @Override public void onSendSong() {
        if (quiet) { toast("Not in password fields"); return; }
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
