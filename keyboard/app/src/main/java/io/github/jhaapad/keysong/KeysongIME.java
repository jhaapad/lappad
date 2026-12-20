package io.github.jhaapad.keysong;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.inputmethodservice.InputMethodService;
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
    KeyboardView kv; final Synth synth = new Synth(); SharedPreferences sp; boolean quiet;

    @Override public void onCreate() { super.onCreate(); sp = getSharedPreferences(Prefs.FILE, MODE_PRIVATE); }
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
        autoShift();
    }
    @Override public void onFinishInputView(boolean finishing) { super.onFinishInputView(finishing); synth.stopSong(); }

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
            Composer.Ev e = composer().lastNote(ctx);
            if (e != null) { double step = 60.0 / sp.getInt(Prefs.BPM, 108) / 4; synth.play(style(), e.m + 12, e.dur * step, e.v); kv.addNote(e.m, e.kind);
                if (e.stab) { Composer.Song sg = composer().compose(ctx); for (int m : sg.chords[Math.min(sg.chords.length - 1, e.t / 16)]) synth.play(style(), m + 12, e.dur * step, .4); } }
        }
        autoShift();
    }
    @Override public void onDelete() {
        InputConnection ic = getCurrentInputConnection(); if (ic == null) return;
        CharSequence sel = ic.getSelectedText(0);
        if (sel != null && sel.length() > 0) ic.commitText("", 1); else sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL);
        autoShift();
    }
    @Override public void onEnter() {
        InputConnection ic = getCurrentInputConnection(); EditorInfo ei = getCurrentInputEditorInfo(); if (ic == null || ei == null) return;
        int action = ei.imeOptions & EditorInfo.IME_MASK_ACTION;
        boolean multi = (ei.inputType & InputType.TYPE_TEXT_FLAG_MULTI_LINE) != 0;
        if ((ei.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) == 0 && action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED && !multi) ic.performEditorAction(action);
        else onText("\n");
    }
    @Override public void onSwitch() {
        if (Build.VERSION.SDK_INT >= 28) { if (!switchToNextInputMethod(false)) picker(); } else picker();
    }
    void picker() { InputMethodManager im = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE); if (im != null) im.showInputMethodPicker(); }
    @Override public void onSettings() { Intent i = new Intent(this, SettingsActivity.class); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); }

    @Override public void onPlayMessage() {
        if (synth.songPlaying()) { synth.stopSong(); return; }
        if (quiet) { toast("Not in password fields"); return; }
        String t = whole().trim(); if (t.isEmpty()) { toast("Type a message first"); return; }
        synth.playSong(composer().compose(t), style(), sp.getInt(Prefs.BPM, 108), sp.getBoolean(Prefs.BAND, true));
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
        if (!sp.getBoolean(Prefs.MUTED, false)) synth.play(s, composer().midi(composer().n + 2) + 12, .2, .8);
    }
    @Override public void onToggleMute() { boolean m = !sp.getBoolean(Prefs.MUTED, false); sp.edit().putBoolean(Prefs.MUTED, m).apply(); kv.setMuted(m); if (m) synth.stopSong(); }
    void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }
}
