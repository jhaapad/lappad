package io.github.jhaapad.keysong;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;

/** Setup and settings, built in code so the app needs no libraries. */
public final class SettingsActivity extends Activity {
    SharedPreferences sp; LinearLayout box; float dp; TextView status; final Synth synth = new Synth();

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Synth.init(this);
        sp = getSharedPreferences(Prefs.FILE, MODE_PRIVATE); dp = getResources().getDisplayMetrics().density;
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(0xff0c0d12); sv.setFitsSystemWindows(true);
        box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); int p = (int) (20 * dp); box.setPadding(p, p, p, p * 2);
        sv.addView(box); setContentView(sv);

        TextView title = text("Keysong", 30, Color.WHITE); title.setTypeface(Typeface.DEFAULT_BOLD); box.addView(title);
        box.addView(text("A phone keyboard where every key plays a note. Your words turn into a tune as you type, by the same rules as Keysong on lappad.", 15, 0xffb7bccb));

        head("Set it up");
        status = text("", 14, 0xffffb35c); box.addView(status);
        box.addView(button("1. Turn on Keysong", v -> startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS))));
        box.addView(text("Android warns that any keyboard can read what you type. Keysong has no internet permission, so nothing can leave your phone, it keeps nothing you type, and it stays silent in password fields.", 13, 0xff8d93a5));
        box.addView(button("2. Switch to Keysong", v -> { InputMethodManager im = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE); if (im != null) im.showInputMethodPicker(); }));
        box.addView(text("Later, the globe key on Keysong switches back to your usual keyboard.", 13, 0xff8d93a5));
        EditText try1 = new EditText(this); try1.setHint("3. Try it here"); try1.setTextColor(Color.WHITE); try1.setHintTextColor(0xff6c7183); box.addView(try1);

        head("Sound");
        soundStatus = text("", 14, 0xffb7bccb);
        box.addView(button("Test the sound", v -> testSound()));
        box.addView(soundStatus);
        choice("Instrument", Synth.STYLE_NAMES, Prefs.STYLE, 0);
        choice("What each key plays", Prefs.MODES, Prefs.MODE, 0);
        choice("Morse: the pause that ends a letter", Prefs.MORSE_GAPS, Prefs.MORSE_GAP, 1);
        box.addView(text("Melody from words turns your words into a tune. Each letter a note always gives a letter the same note, so you can learn to play words. Chords plays a chord per letter, Drum kit turns letters into drums, and Up the scale climbs one note per letter until a space.", 13, 0xff8d93a5));
        choice("Mood", Composer.SCALE_NAMES, Prefs.SCALE, 0);
        choice("Key", Composer.KEYS, Prefs.KEY, 0);
        slider("Octave (0 is normal)", Prefs.OCTAVE, 2, 0, 4, "", -2);
        slider("Note length", Prefs.NOTELEN, 100, 40, 300, "%");
        check("Echo after each note", Prefs.ECHO, false);
        check("Space plays a note", Prefs.SPACE_SND, true);
        check("Delete plays a note", Prefs.DEL_SND, true);
        slider("Volume", Prefs.VOLUME, 70, 5, 100, "%");
        slider("Song speed (for Play)", Prefs.BPM, 108, 60, 180, " beats a minute");
        check("Drums and bass when you press Play", Prefs.BAND, true);
        check("Mute notes (keep typing silently)", Prefs.MUTED, false);

        head("Typing");
        check("Word suggestions above the keys", Prefs.SUGG, true);
        check("Glide typing: slide across the letters to write a word, in English or in Hindi", Prefs.GLIDE, true);
        check("Notes while gliding", Prefs.GLIDE_NOTES, true);
        check("Autocorrect: fix typos when you press space (English)", Prefs.AUTOCORR, false);
        check("Show a bubble over the key you press", Prefs.POPUP, true);
        check("Morse on the language key: after Brahmi comes Morse writing, where every letter you type goes in as dots and dashes", Prefs.MORSE_KEY, true);
        check("Brahmi on the language key: after \u0939\u093f comes Brahmi, written the same way but in Brahmi letters", Prefs.BRAHMI_KEY, true);
        box.addView(text("Hindi: tap \u0939\u093f on the keyboard, then type how the word sounds in English letters, like \"kya haal hai\". The bar shows Devanagari words to pick, and space takes the one in the middle. Tap the language key again for Brahmi: the same typing writes Brahmi letters, and the key beside ?123 opens a grid of every Brahmi letter with its Devanagari name, the vowel signs shown on ka, a halant and the joined letters. Tap EN to go back to English.\n\nHold delete to keep deleting; after a moment it takes a word at a time.", 13, 0xff8d93a5));

        head("Keyboard");
        check("Vibrate on each key", Prefs.HAPTICS, true);
        choice("Colours", Prefs.THEMES, Prefs.THEME, sp.getBoolean(Prefs.DARK, true) ? 0 : 1);
        choice("Letter layout", Prefs.LAYOUTS, Prefs.LAYOUT, 0);
        check("Number row above the letters", Prefs.NUMROW, true);
        check("Floating keyboard: a smaller keyboard you can drag anywhere on the screen (also the button beside the clipboard)", Prefs.FLOAT, false);
        slider("Key height", Prefs.HEIGHT, 100, 70, 140, "%");
        slider("Letter size", Prefs.LABEL, 100, 70, 140, "%");
        slider("Key roundness", Prefs.RADIUS, 6, 0, 20, "");
        slider("Space between keys", Prefs.GAP, 100, 30, 200, "%");

        head("Clipboard");
        box.addView(text("Tap the clipboard button on the keyboard's top bar to see what you copied, sorted into links, numbers, email, addresses, Hindi and text. Search it, tap a clip to paste it, and tap the star to keep a clip for good. It stays on this phone only.", 13, 0xff8d93a5));
        check("Keep a clipboard history", Prefs.CLIPS, true);
        check("Skip things that look like one-time codes", Prefs.CLIP_CODES, true);
        slider("Forget unstarred clips after", Prefs.CLIP_DAYS, 30, 1, 90, " days");
        box.addView(text("Nothing is kept from password fields, or when an app marks what it copied as sensitive.", 13, 0xff8d93a5));
        box.addView(button("Clear the whole clipboard history", v -> { new Clips(this).clearAll(); android.widget.Toast.makeText(this, "Clipboard history cleared, starred clips too", android.widget.Toast.LENGTH_SHORT).show(); }));

        head("Shortcuts");
        box.addView(text("Type a shortcut and press space to get the full text. One per line, like omw=on my way.", 13, 0xff8d93a5));
        EditText snip = new EditText(this); snip.setTextColor(Color.WHITE); snip.setText(sp.getString(Prefs.SNIPPETS, Prefs.SNIPPETS_DEF)); snip.setMinLines(4); snip.setGravity(Gravity.TOP); box.addView(snip);
        box.addView(button("Save shortcuts", v -> { sp.edit().putString(Prefs.SNIPPETS, snip.getText().toString()).apply(); android.widget.Toast.makeText(this, "Shortcuts saved", android.widget.Toast.LENGTH_SHORT).show(); }));

        head("Your setup");
        box.addView(button("Copy my settings", v -> { android.content.ClipboardManager cb = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE); cb.setPrimaryClip(android.content.ClipData.newPlainText("Keysong settings", exportPrefs())); android.widget.Toast.makeText(this, "Copied. Paste it on another phone and tap Load.", android.widget.Toast.LENGTH_LONG).show(); }));
        box.addView(button("Load settings from the clipboard", v -> { android.content.ClipboardManager cb = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE); android.content.ClipData d = cb.getPrimaryClip(); if (d != null && d.getItemCount() > 0 && importPrefs(String.valueOf(d.getItemAt(0).getText()))) recreate(); else android.widget.Toast.makeText(this, "No Keysong settings on the clipboard", android.widget.Toast.LENGTH_SHORT).show(); }));
        box.addView(button("Back to the original settings", v -> { sp.edit().clear().apply(); recreate(); }));

        head("On the keyboard");
        box.addView(text("Word lists: English and Hindi word frequencies from the FrequencyWords project by Hermit Dave, built from OpenSubtitles, shared under CC BY-SA 4.0.", 12, 0xff6c7183));
        box.addView(text("Play: hear the whole message as a song before you send it.\nSend as song: adds a link to the message. Whoever opens it hears your words as music on lappad.\nThe style button cycles instruments. Mute keeps the tune quiet.\n\nConsonants step up or down from the note before. Vowels land on the chord. A full stop comes home, a question mark hangs in the air, and an exclamation mark hits a chord.", 14, 0xffb7bccb));
    }
    @Override protected void onResume() { super.onResume(); refresh(); synth.open(); }
    @Override protected void onPause() { synth.close(); super.onPause(); }
    TextView soundStatus; final Handler hd = new Handler(Looper.getMainLooper());

    /** Plays a short run of notes and says plainly whether the phone let them out. */
    void testSound() {
        synth.volume = sp.getInt(Prefs.VOLUME, 70) / 100f; synth.error = null;
        Composer cm = new Composer(sp.getInt(Prefs.SCALE, 0), sp.getInt(Prefs.KEY, 0)); int st = sp.getInt(Prefs.STYLE, 0);
        for (int k = 0; k < 5; k++) { final int d = cm.n + k * 2; hd.postDelayed(() -> synth.play(st, cm.midi(d) + 12, .3, .8), k * 180L); }
        soundStatus.setText("Playing five notes...");
        hd.postDelayed(() -> {
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            int vol = am.getStreamVolume(AudioManager.STREAM_MUSIC), max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            String s;
            if (synth.error != null) s = "The phone did not let the sound out: " + synth.error + ". Share this line so it can be fixed.";
            else if (vol == 0) s = "The notes played, but your media volume is at zero. Press volume up while a note plays.";
            else s = "Sound is working. Notes play on your media volume, now at " + Math.round(100f * vol / Math.max(1, max)) + "%. If you heard nothing, raise the media volume.";
            soundStatus.setText(s);
        }, 1200);
    }
    @Override protected void onDestroy() { synth.release(); super.onDestroy(); }

    void refresh() {
        InputMethodManager im = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE); boolean on = false;
        if (im != null) for (InputMethodInfo i : im.getEnabledInputMethodList()) if (i.getPackageName().equals(getPackageName())) on = true;
        String cur = Settings.Secure.getString(getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
        boolean active = cur != null && cur.startsWith(getPackageName());
        status.setText(active ? "Keysong is your keyboard now." : on ? "Keysong is turned on. Now switch to it." : "Keysong is not turned on yet.");
    }

    TextView text(String s, int sp, int c) { TextView t = new TextView(this); t.setText(s); t.setTextSize(sp); t.setTextColor(c); t.setPadding(0, (int) (6 * dp), 0, (int) (6 * dp)); t.setLineSpacing(0, 1.15f); return t; }
    void head(String s) { TextView t = text(s.toUpperCase(), 12, 0xffffb35c); t.setTypeface(Typeface.DEFAULT_BOLD); t.setLetterSpacing(.12f); t.setPadding(0, (int) (26 * dp), 0, (int) (4 * dp)); box.addView(t); }
    Button button(String s, View.OnClickListener l) { Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setTextColor(0xff101218); GradientDrawable g = new GradientDrawable(); g.setColor(0xffffb35c); g.setCornerRadius(24 * dp); b.setBackground(g); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, (int) (48 * dp)); lp.topMargin = (int) (8 * dp); b.setLayoutParams(lp); b.setOnClickListener(l); return b; }
    void check(String s, String key, boolean def) { CheckBox c = new CheckBox(this); c.setText(s); c.setTextColor(Color.WHITE); c.setChecked(sp.getBoolean(key, def)); c.setOnCheckedChangeListener((v, on) -> sp.edit().putBoolean(key, on).apply()); box.addView(c); }
    void slider(String s, String key, int def, int min, int max, String unit) { slider(s, key, def, min, max, unit, 0); }
    /** The settings as one line of text, to copy to another phone. Shortcuts stay out because they may be personal. */
    String exportPrefs() {
        org.json.JSONObject j = new org.json.JSONObject();
        try { for (java.util.Map.Entry<String, ?> e : sp.getAll().entrySet()) if (!e.getKey().equals(Prefs.SNIPPETS)) j.put(e.getKey(), e.getValue()); } catch (org.json.JSONException ignored) { }
        return "keysong:" + j.toString();
    }
    boolean importPrefs(String s) {
        if (s == null || !s.startsWith("keysong:")) return false;
        try { org.json.JSONObject j = new org.json.JSONObject(s.substring(8)); SharedPreferences.Editor ed = sp.edit(); java.util.Iterator<String> it = j.keys();
            while (it.hasNext()) { String k = it.next(); Object v = j.get(k); if (v instanceof Boolean) ed.putBoolean(k, (Boolean) v); else if (v instanceof Integer) ed.putInt(k, (Integer) v); else if (v instanceof String) ed.putString(k, (String) v); }
            ed.apply(); return true; } catch (Exception e) { return false; }
    }
    void slider(String s, String key, int def, int min, int max, String unit, int shown) {
        final int off = shown;
        TextView t = text(s + ": " + (sp.getInt(key, def) + off) + unit, 14, Color.WHITE); box.addView(t);
        SeekBar sb = new SeekBar(this); sb.setMax(max - min); sb.setProgress(sp.getInt(key, def) - min);
        sb.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onProgressChanged(SeekBar b, int v, boolean u) { sp.edit().putInt(key, v + min).apply(); t.setText(s + ": " + (v + min + off) + unit); }
            public void onStartTrackingTouch(SeekBar b) { } public void onStopTrackingTouch(SeekBar b) { }
        }); box.addView(sb);
    }
    void choice(String s, String[] names, String key, int def) {
        box.addView(text(s, 14, 0xff8d93a5));
        LinearLayout wrap = new LinearLayout(this); wrap.setOrientation(LinearLayout.VERTICAL); box.addView(wrap);
        LinearLayout row = null;
        for (int i = 0; i < names.length; i++) {
            if (i % 3 == 0) { row = new LinearLayout(this); wrap.addView(row); }
            final int idx = i; TextView c = text(names[i], 14, Color.WHITE); c.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, (int) (40 * dp), 1); lp.setMargins((int) (3 * dp), (int) (3 * dp), (int) (3 * dp), (int) (3 * dp)); c.setLayoutParams(lp);
            c.setOnClickListener(v -> { sp.edit().putInt(key, idx).apply(); paint(wrap, idx); synth.volume = sp.getInt(Prefs.VOLUME, 70) / 100f; Composer cm = new Composer(sp.getInt(Prefs.SCALE, 0), sp.getInt(Prefs.KEY, 0)); int st = sp.getInt(Prefs.STYLE, 0); for (int k = 0; k < 3; k++) synth.play(st, cm.midi(cm.n + 2 * k) + 12, .25, .7); });
            row.addView(c);
        }
        while (row.getChildCount() < 3) { View sp0 = new View(this); sp0.setLayoutParams(new LinearLayout.LayoutParams(0, 1, 1)); row.addView(sp0); }
        paint(wrap, sp.getInt(key, def));
    }
    void paint(LinearLayout wrap, int sel) {
        int i = 0;
        for (int r = 0; r < wrap.getChildCount(); r++) { LinearLayout row = (LinearLayout) wrap.getChildAt(r); for (int k = 0; k < row.getChildCount(); k++) { View v = row.getChildAt(k); if (!(v instanceof TextView)) continue; GradientDrawable g = new GradientDrawable(); g.setCornerRadius(20 * dp); g.setColor(i == sel ? 0xffffb35c : 0xff1f2230); v.setBackground(g); ((TextView) v).setTextColor(i == sel ? 0xff101218 : Color.WHITE); i++; } }
    }
}
