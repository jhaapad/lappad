package io.github.jhaapad.keysong;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.SparseArray;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** The keyboard, drawn by hand: a bar of word suggestions or tools, then a standard layout of keys. */
public final class KeyboardView extends View {
    public interface Listener {
        void onText(String s); void onDelete(); void onDeleteWord(); void onEnter(); void onSwitch(); void onSettings();
        void onPlayMessage(); void onSendSong(); void onCycleStyle(); void onToggleMute(); void onLanguage();
        void onSuggestion(int i); void onGlideStart(); void onGlideKey(char c); void onGlideEnd(float[] xs, float[] ys, int n, boolean caps);
        List<Clips.Item> clipList(String cat); void onClipPaste(Clips.Item it); void onClipPin(Clips.Item it); void onClipDelete(Clips.Item it); void onClipClear(); void onClipSearch(); void onClipToggle(boolean open); void onClipConvert(Clips.Item it);
        void onToggleFloat(); void onFloatMoved(float fx, float fy);
        List<String> emojiList(int cat); void onEmoji(String e); void onEmojiToggle(boolean open); void onEmojiSearch(); void onEmojiSearchEnd(); void onConvert(); void onMorse(char c); void onMorseOut();
    }
    static final int SHIFT = -1, DEL = -2, ENTER = -3, SYM = -4, ABC = -5, GLOBE = -6, SPACE = -7, MORE = -8, LANG = -9, BGRID = -10, BPAGE = -11, NUMPAD = -12, DOT = -13, DASH = -14, MORSE = -15, MOUT = -16;
    public boolean morseRaw = false, morseOut = false, morseKey = true;
    public void setMorseOut(boolean on, boolean bKey, boolean mKey) { if (on != morseOut || mKey != morseKey) { morseOut = on; morseKey = mKey; brahmiKey = bKey; build(); layoutW = -1; invalidate(); } }
    /** What the language key changes to next: Hindi, Brahmi, Morse writing or English. */
    String langLabel() {
        if (morseOut) return "EN";
        if (!hindi) return "\u0939\u093f";
        if (!brahmi && brahmiKey) return Brahmi.fromDev("\u092c\u094d\u0930");
        return morseKey ? "\u2022\u2014" : "EN";
    } // Morse page writes the dots and dashes themselves, not letters
    static final int PLAY = -20, SEND = -21, STYLE = -22, MUTE = -23, GEAR = -24, TOOLS = -25, CLIP = -26, MUSIC = -27, FLOAT = -28, EMOJI = -29, CONV = -31, SUG0 = -30;

    static final class Key { final String label; final int code; final float w; final RectF r = new RectF(); int glow; long glowAt; String out, hint; Key(String l, int c, float w) { label = l; code = c; this.w = w; }
        Key(String l, String out, String hint, float w) { this(l, out.codePointAt(0), w); this.out = out; this.hint = hint; } }

    final Listener ls; final float dp; final Handler h = new Handler(Looper.getMainLooper());
    final Paint keyP = new Paint(Paint.ANTI_ALIAS_FLAG), txtP = new Paint(Paint.ANTI_ALIAS_FLAG), noteP = new Paint(Paint.ANTI_ALIAS_FLAG), icoP = new Paint(Paint.ANTI_ALIAS_FLAG), trailP = new Paint(Paint.ANTI_ALIAS_FLAG);
    List<List<Key>> rows = new ArrayList<>(); final List<Key> bar = new ArrayList<>(); final List<Key> sugBar = new ArrayList<>();
    int page = 0; // 0 letters, 1 symbols, 2 more symbols
    int shift = 0; // 0 off, 1 once, 2 locked
    long lastShift; boolean showGlobe = true, quiet = false, muted = false, playing = false, hindi = false, toolsOpen = false, brahmi = false, brahmiKey = true, musicOpen = false;
    // floating: the keyboard is a smaller panel the finger can move; the rest of the view is see-through and takes no touches
    public boolean floating = false; float panelW, panelH, fx = -1, fy = -1, fxFrac = .5f, fyFrac = 1f, handleH; final android.graphics.RectF dockR = new android.graphics.RectF(); boolean dragging; float dragDX, dragDY;
    Typeface bFont;
    String styleName = "", hint = null, enterLabel = null;
    List<String> sugg = Collections.emptyList(); int sugBold = 1;
    float keyH, barH, insetB, insetL, insetR, layoutW = -1; final SparseArray<Key> down = new SparseArray<>();
    final int[] recentM = new int[48]; final char[] recentK = new char[48]; int recentN = 0; long flashAt = 0;
    public boolean haptics = true, popups = true, glideOn = true; public int heightPct = 100; public boolean dark = true;
    public Glide glide, glideHi;
    public int labelPct = 100, radius = 6, gapPct = 100; int layoutIdx = 0; boolean numRow = false;
    // bg, key, special key, ink, dim ink, accent, shadow, pressed, bubble
    static final int[][] PALETTES = {
        {0xff16171b, 0xff2d2f36, 0xff22242a, 0xffeceef3, 0x80eceef3, 0xffffb35c, 0xff0c0d10, 0xff4a4e5a, 0xff3e424e},
        {0xffe6e8ec, 0xffffffff, 0xffcfd3da, 0xff1c1f27, 0x801c1f27, 0xfff08a24, 0xffb9bec7, 0xffb9bfca, 0xffffffff},
        {0xff1d140b, 0xff3a2a18, 0xff2c2013, 0xffffe6c2, 0x80ffe6c2, 0xffffa938, 0xff0f0a05, 0xff5a4227, 0xff4a3622},
        {0xff0a1622, 0xff15304a, 0xff10263a, 0xffdff1ff, 0x80dff1ff, 0xff4fd1ff, 0xff050b12, 0xff21486a, 0xff1d3d5a},
        {0xff0e1a12, 0xff1e3626, 0xff172b1e, 0xffe3f5e7, 0x80e3f5e7, 0xff7ee08a, 0xff07100a, 0xff2f5039, 0xff284532},
        {0xff1f0f17, 0xff3d1f2e, 0xff301825, 0xffffe3ef, 0x80ffe3ef, 0xffff7eb3, 0xff10070b, 0xff5a2f45, 0xff4d283b},
        {0xff050507, 0xff121218, 0xff0c0c11, 0xfff0f0ff, 0x80f0f0ff, 0xffff2fd6, 0xff000000, 0xff2a1a33, 0xff1f1f2a},
        {0xfff3ede1, 0xfffffbf2, 0xffe4dccb, 0xff2b2620, 0x802b2620, 0xffc4572e, 0xffcfc5b2, 0xffd9cfbc, 0xfffffbf2},
        {0xff000000, 0xff1a1a1a, 0xff000000, 0xffffffff, 0xb0ffffff, 0xffffff00, 0xff6a6a6a, 0xff444444, 0xff333333}};
    static final String[][] LAYOUT_ROWS = {{"qwertyuiop", "asdfghjkl", "zxcvbnm"}, {"azertyuiop", "qsdfghjklm", "wxcvbn"}, {"qwertzuiop", "asdfghjkl", "yxcvbnm"}, {"qwfpgjluy", "arstdhneio", "zxcvbkm"}, {"pyfgcrl", "aoeuidhtns", "qjkxbmwvz"}};
    int[] pal = PALETTES[0];
    public void setTheme(int t) { pal = PALETTES[Math.max(0, Math.min(PALETTES.length - 1, t))]; dark = t != 1 && t != 7; invalidate(); }
    public void setLayout(int l, boolean nums) { if (l != layoutIdx || nums != numRow) { layoutIdx = Math.max(0, Math.min(LAYOUT_ROWS.length - 1, l)); numRow = nums; build(); layoutW = -1; requestLayout(); invalidate(); } }

    public KeyboardView(Context c, Listener l) {
        super(c); ls = l; dp = c.getResources().getDisplayMetrics().density;
        txtP.setTextAlign(Paint.Align.CENTER); txtP.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        icoP.setStyle(Paint.Style.STROKE); icoP.setStrokeCap(Paint.Cap.ROUND); icoP.setStrokeJoin(Paint.Join.ROUND);
        trailP.setStyle(Paint.Style.STROKE); trailP.setStrokeCap(Paint.Cap.ROUND); trailP.setStrokeJoin(Paint.Join.ROUND);
        build();
    }

    // ---------- keep clear of the phone's navigation bar ----------
    @Override public WindowInsets onApplyWindowInsets(WindowInsets in) {
        float b, l, r;
        if (Build.VERSION.SDK_INT >= 30) {
            android.graphics.Insets n = in.getInsets(WindowInsets.Type.navigationBars() | WindowInsets.Type.tappableElement());
            b = n.bottom; l = n.left; r = n.right;
        } else { b = in.getSystemWindowInsetBottom(); l = in.getSystemWindowInsetLeft(); r = in.getSystemWindowInsetRight(); }
        if (b != insetB || l != insetL || r != insetR) { insetB = b; insetL = l; insetR = r; layoutW = -1; requestLayout(); invalidate(); }
        return in;
    }
    @Override protected void onAttachedToWindow() { super.onAttachedToWindow(); requestApplyInsets(); }

    public void setPage(int p) { page = p; build(); layoutW = -1; requestLayout(); invalidate(); }
    public void setShift(int s) { if (s != shift) { shift = s; invalidate(); } } // no rebuild, so a held key stays the same key
    public void setQuiet(boolean q) { quiet = q; invalidate(); }
    public void setMuted(boolean m) { muted = m; invalidate(); }
    public void setPlaying(boolean p) { if (p != playing) { playing = p; invalidate(); } }
    public void setHint(String s) { if (s == null ? hint != null : !s.equals(hint)) { hint = s; invalidate(); } }
    public void setStyleName(String s) { styleName = s; invalidate(); }
    public void setEnterLabel(String s) { enterLabel = s; invalidate(); }
    public void setBrahmi(boolean on, boolean keyOn) { if (on != brahmi || keyOn != brahmiKey) { brahmi = on; brahmiKey = keyOn; if (!on && page >= 3) page = 0; build(); layoutW = -1; requestLayout(); invalidate(); } }
    Typeface brahmiFont() { if (bFont == null) { try { bFont = Typeface.createFromAsset(getContext().getAssets(), "NotoSansBrahmi.ttf"); } catch (Exception e) { bFont = Typeface.DEFAULT; } } return bFont; }
    /** The Brahmi key grid: Devanagari letters for the hints, turned into Brahmi for the keys. Vowel signs sit on ka so their real joined shape shows. */
    static final String[] B_SIGNS = {"\u093e", "\u093f", "\u0940", "\u0941", "\u0942", "\u0947", "\u0948", "\u094b", "\u094c", "\u094d"};
    static final String B_ROW1 = "\u0915\u0916\u0917\u0918\u0919\u091a\u091b\u091c\u091d\u091e", B_ROW2 = "\u091f\u0920\u0921\u0922\u0923\u0924\u0925\u0926\u0927\u0928", B_ROW3 = "\u092a\u092b\u092c\u092d\u092e\u092f\u0930\u0932\u0935\u0933";
    static final String[] B_CONJ = {"\u0936", "\u0937", "\u0938", "\u0939", "\u0915\u094d\u0937", "\u0924\u094d\u0930", "\u091c\u094d\u091e", "\u0936\u094d\u0930"};
    static final String B_VOW = "\u0905\u0906\u0907\u0908\u0909\u090a\u090f\u0910\u0913\u0914";
    static final String[] B_MORE = {"\u090b", "\u0943", "\u0902", "\u0901", "\u0903", "\u0964", "\u0965", "\u0930\u094d", "\u094d\u0930", "\u094d\u092f"};
    List<Key> bKeys(String dev) { List<Key> l = new ArrayList<>(); for (int cp : dev.codePoints().toArray()) l.add(bKey(new String(Character.toChars(cp)))); return l; }
    Key bKey(String dev) {
        String out = Brahmi.fromDev(dev); String label = out; int first = dev.codePointAt(0);
        boolean sign = (first >= 0x93e && first <= 0x94d) || first == 0x902 || first == 0x901 || first == 0x903 || first == 0x962 || first == 0x963;
        if (sign) label = Brahmi.fromDev("\u0915") + out; // shown on ka
        return new Key(label, out, sign ? "\u0915" + dev : dev, 1f);
    }
    public void setHindi(boolean on) { if (on != hindi) { hindi = on; build(); layoutW = -1; invalidate(); } }
    public void setShowGlobe(boolean g) { if (g != showGlobe) { showGlobe = g; build(); layoutW = -1; invalidate(); } }
    /** Words for the bar. boldIndex is the one space would pick. */
    public void setSuggestions(List<String> s, int boldIndex) { sugg = s == null ? Collections.<String>emptyList() : s; sugBold = boldIndex; if (!sugg.isEmpty()) toolsOpen = false; invalidate(); }
    public void clearNotes() { recentN = 0; invalidate(); }
    /** Shows a note on the toolbar and lights the key that played it. */
    public void addNote(int midi, char kind) {
        if (recentN == recentM.length) { System.arraycopy(recentM, 1, recentM, 0, recentN - 1); System.arraycopy(recentK, 1, recentK, 0, recentN - 1); recentN--; }
        recentM[recentN] = midi; recentK[recentN] = kind; recentN++; flashAt = System.currentTimeMillis();
        int col = colour(kind, true);
        for (int i = 0; i < down.size(); i++) { Key k = down.valueAt(i); if (k != null && System.currentTimeMillis() - k.glowAt > 60) { k.glow = col; k.glowAt = flashAt; } }
        invalidate();
    }

    void build() {
        rows = new ArrayList<>();
        if (page == 0) {
            String[] L = LAYOUT_ROWS[layoutIdx];
            if (numRow) rows.add(keys("1234567890"));
            rows.add(keys(L[0])); rows.add(keys(L[1]));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("", SHIFT, 1.5f)); r3.addAll(keys(L[2])); r3.add(new Key("", DEL, 1.5f)); rows.add(r3);
        } else if (page == 3) {
            List<Key> r0 = new ArrayList<>(); for (String sg : B_SIGNS) r0.add(bKey(sg)); rows.add(r0);
            rows.add(bKeys(B_ROW1)); rows.add(bKeys(B_ROW2)); rows.add(bKeys(B_ROW3));
            List<Key> r5 = new ArrayList<>(); r5.add(new Key(Brahmi.fromDev("\u0905"), BPAGE, 1.3f)); for (String cj : B_CONJ) r5.add(bKey(cj)); r5.add(new Key("", DEL, 1.3f)); rows.add(r5);
        } else if (page == 4) {
            rows.add(bKeys(B_VOW));
            List<Key> m = new ArrayList<>(); for (String x : B_MORE) m.add(bKey(x)); rows.add(m);
            rows.add(bKeys("\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f\u0966"));
            List<Key> r5 = new ArrayList<>(); r5.add(new Key(Brahmi.fromDev("\u0915"), BPAGE, 1.5f)); r5.addAll(bKeys("\u0960\u0944\u090c\u0961\u0962\u0963")); r5.addAll(keys("?!")); r5.add(new Key("", DEL, 1.5f)); rows.add(r5);
        } else if (page == 6) {
            // a phone-style number pad: big digits in threes, signs down the right
            float s6 = 4f / 6f;
            List<Key> r0 = new ArrayList<>(); for (String x : new String[]{"+", "*", "#", "/"}) r0.add(new Key(x, x.charAt(0), s6)); r0.add(new Key("", SPACE, 2 * s6)); rows.add(r0);
            List<Key> r1 = keys("123"); r1.add(new Key("\u2212", '-', 1f)); rows.add(r1);
            List<Key> r2 = keys("456"); r2.add(new Key(",", ',', 1f)); rows.add(r2);
            List<Key> r3 = keys("789"); r3.add(new Key("", DEL, 1f)); rows.add(r3);
            List<Key> r4 = new ArrayList<>(); r4.add(new Key("ABC", ABC, 1f)); r4.add(new Key("0", '0', 1f)); r4.add(new Key(".", '.', 1f)); r4.add(new Key("", ENTER, 1f)); rows.add(r4);
        } else if (page == 7) {
            // Morse: tap dots and dashes; a short pause, or space, ends the letter
            List<Key> r1 = new ArrayList<>(); r1.add(new Key("\u2022", DOT, 3f)); r1.add(new Key("\u2014", DASH, 3f)); rows.add(r1);
            List<Key> r2 = new ArrayList<>(); r2.add(new Key("ABC", ABC, 1f)); r2.add(new Key("", MOUT, 1f)); r2.add(new Key("", SPACE, 2f)); r2.add(new Key("", DEL, 1f)); r2.add(new Key("", ENTER, 1f)); rows.add(r2);
        } else if (page == 1) {
            rows.add(keys("1234567890")); rows.add(keys("@#\u20b9_&-+()/"));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("=\\<", MORE, 1.5f)); r3.addAll(keys("*\"',:;!?")); r3.add(new Key("", DEL, 1.5f)); rows.add(r3);
        } else {
            rows.add(keys("~`|\u2022\u221a\u03c0\u00f7\u00d7\u00b6\u0394")); rows.add(keys("$\u20ac\u00a3\u00a5^\u00b0={}%"));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("?123", SYM, 1.5f)); r3.addAll(keys("\\[]<>\u2026\u00a9")); r3.add(new Key("", DEL, 1.5f)); rows.add(r3);
        }
        if (page != 6 && page != 7) {
        List<Key> r4 = new ArrayList<>();
        r4.add(new Key(page == 0 ? "?123" : "ABC", page == 0 ? SYM : ABC, 1.5f));
        if (brahmi && page == 0) r4.add(new Key(Brahmi.fromDev("\u0915\u0916"), BGRID, 1f));
        else if (page == 1 || page == 2) r4.add(new Key("123", NUMPAD, 1f)); // the number pad, from the symbols
        else r4.add(new Key(",", ',', 1f));
        if (page == 1 || page == 2) r4.add(new Key("\u2022\u2014", MORSE, 1f)); // Morse code
        else r4.add(new Key(langLabel(), LANG, 1f));
        if (showGlobe) r4.add(new Key("", GLOBE, 1f));
        float sp = (showGlobe ? 3f : 4f) - (hindi ? 1f : 0f);
        r4.add(new Key("", SPACE, sp));
        if (hindi) r4.add(new Key(".", '.', 1f)); // a plain full stop too, beside the danda
        r4.add(brahmi ? new Key(Brahmi.fromDev("\u0964"), Brahmi.fromDev("\u0964"), null, 1f) : new Key(hindi ? "\u0964" : ".", hindi ? 0x964 : '.', 1f)); r4.add(new Key("", ENTER, 1.5f));
        rows.add(r4);
        }
        bar.clear();
        bar.add(new Key("", PLAY, 1f)); bar.add(new Key("Send as song", SEND, 2.6f)); bar.add(new Key("", STYLE, 2.6f)); bar.add(new Key("", MUTE, 1f)); bar.add(new Key("", GEAR, 1f)); bar.add(new Key("", CLIP, 1f)); bar.add(new Key("", MUSIC, 1f)); bar.add(new Key("", FLOAT, 1f)); bar.add(new Key("", EMOJI, 1f)); bar.add(new Key("", CONV, 1f));
        sugBar.clear(); sugBar.add(new Key("", TOOLS, 1f)); for (int i = 0; i < 3; i++) sugBar.add(new Key("", SUG0 - i, 1f));
    }
    List<Key> keys(String s) { List<Key> l = new ArrayList<>(); for (int cp : s.codePoints().toArray()) { String c = new String(Character.toChars(cp)); l.add(new Key(c, cp, 1f)); } return l; }

    @Override protected void onMeasure(int wm, int hm) {
        int w = MeasureSpec.getSize(wm);
        keyH = 54 * dp * heightPct / 100f * (page == 7 ? 1.6f : page >= 3 && page != 6 ? .8f : 1f) * (floating ? .86f : 1f); barH = 44 * dp;
        if (floating) {
            handleH = 22 * dp; panelW = Math.max(Math.min(w, 300 * dp), w * .8f); panelH = handleH + barH + keyH * rows.size() + 8 * dp;
            int screenH = getResources().getDisplayMetrics().heightPixels;
            float room = Math.min(screenH * .42f, 320 * dp);
            int hh = (int) (panelH + room + insetB);
            setMeasuredDimension(w, hh);
            float maxX = Math.max(0, w - panelW), maxY = Math.max(0, hh - insetB - panelH);
            fx = fxFrac * maxX; fy = fyFrac * maxY;
            return;
        }
        int hh = (int) (barH + keyH * rows.size() + 6 * dp + insetB);
        setMeasuredDimension(w, hh);
    }
    float areaW() { return floating ? panelW : getWidth() - insetL - insetR; }
    float areaX() { return floating ? 0 : insetL; }
    float fullW() { return floating ? panelW : getWidth(); }
    /** The panel's place in the view, for the parts of the window that take touches. */
    public android.graphics.Rect panelRect() { return new android.graphics.Rect((int) fx, (int) fy, (int) (fx + panelW), (int) (fy + panelH)); }
    public void setFloating(boolean on, float xf, float yf) { floating = on; fxFrac = xf; fyFrac = yf; layoutW = -1; requestLayout(); invalidate(); }
    boolean showingSugg() { return !sugg.isEmpty() && !toolsOpen; }

    void layout() {
        float W = areaW(), x0 = areaX(), gx = 3 * dp * gapPct / 100f, gy = 4.5f * dp * gapPct / 100f, top = barH;
        float bh = 32 * dp, by = (barH - bh) / 2, iw = 40 * dp;
        for (Key k : bar) k.r.setEmpty();
        Key music = bar.get(6);
        music.r.set(x0 + 6 * dp, by, x0 + 6 * dp + iw, by + bh);
        if (musicOpen) {
            // the music tools, only while the music button is open: play, send as song, instrument, silent
            float rem = W - 12 * dp - 3 * iw - 16 * dp, half = Math.min(150 * dp, rem / 2);
            bar.get(0).r.set(music.r.right + 4 * dp, by, music.r.right + 4 * dp + iw, by + bh);
            bar.get(1).r.set(bar.get(0).r.right + 4 * dp, by, bar.get(0).r.right + 4 * dp + half, by + bh);
            bar.get(2).r.set(bar.get(1).r.right + 4 * dp, by, bar.get(1).r.right + 4 * dp + half, by + bh);
            bar.get(3).r.set(bar.get(2).r.right + 4 * dp, by, bar.get(2).r.right + 4 * dp + iw, by + bh);
        } else {
            float right = x0 + W - 6 * dp;
            bar.get(4).r.set(right - iw, by, right, by + bh);
            bar.get(5).r.set(right - 2 * iw - 2 * dp, by, right - iw - 2 * dp, by + bh);
            bar.get(7).r.set(right - 3 * iw - 4 * dp, by, right - 2 * iw - 4 * dp, by + bh);
            bar.get(8).r.set(right - 4 * iw - 6 * dp, by, right - 3 * iw - 6 * dp, by + bh);
            bar.get(9).r.set(right - 5 * iw - 8 * dp, by, right - 4 * iw - 8 * dp, by + bh);
        }
        // suggestion bar: a small music button, then three words, the likeliest in the middle
        sugBar.get(0).r.set(x0 + 4 * dp, 0, x0 + 4 * dp + 38 * dp, barH);
        float sl = sugBar.get(0).r.right, sw = (x0 + W - 4 * dp - sl) / 3;
        int[] order = {1, 0, 2}; // cell positions for suggestion 0, 1, 2 are middle, left, right
        for (int i = 0; i < 3; i++) { int pos = order[i]; sugBar.get(1 + i).r.set(sl + pos * sw, 0, sl + (pos + 1) * sw, barH); }
        for (int ri = 0; ri < rows.size(); ri++) {
            List<Key> row = rows.get(ri); float units = 0; for (Key k : row) units += k.w;
            float unit = (W - 4 * dp) / (page == 6 || page == 7 ? units : Math.max(10f, units)), rowW = unit * units, x = x0 + (W - rowW) / 2;
            float y = top + ri * keyH;
            for (Key k : row) { k.r.set(x + gx, y + gy, x + k.w * unit - gx, y + keyH - gy); x += k.w * unit; }
        }
        // tell glide where the letters are, once per size
        if (glide != null && page == 0 && layoutW != fullW()) {
            for (Glide gl : new Glide[]{glide, glideHi}) { if (gl == null) continue;
                for (List<Key> row : rows) for (Key k : row) if (k.code >= 'a' && k.code <= 'z') gl.setKey((char) k.code, k.r.centerX(), k.r.centerY());
                gl.setKeyWidth(rows.get(0).get(0).r.width() + 2 * gx); }
            layoutW = fullW();
        }
    }

    @Override protected void onDraw(Canvas c) {
        layout();
        long now = System.currentTimeMillis();
        int bg = pal[0], key = pal[1], key2 = pal[2], fg = pal[3], dim = pal[4], accent = pal[5], shadow = pal[6]; float rr = radius * dp;
        if (floating) {
            // the panel, a handle to move it and a button to put it back at the bottom
            float r0 = 16 * dp;
            keyP.setColor(0x55000000); c.drawRoundRect(fx, fy + 3 * dp, fx + panelW, fy + panelH + 3 * dp, r0, r0, keyP);
            keyP.setColor(bg); c.drawRoundRect(fx, fy, fx + panelW, fy + panelH, r0, r0, keyP);
            keyP.setColor(dragging ? accent : dim); c.drawRoundRect(fx + panelW / 2 - 22 * dp, fy + 8 * dp, fx + panelW / 2 + 22 * dp, fy + 12 * dp, 2 * dp, 2 * dp, keyP);
            dockR.set(fx + panelW - 46 * dp, fy, fx + panelW - 6 * dp, fy + handleH);
            ink(dim); float dx = dockR.centerX(), dy = dockR.centerY(); c.drawLine(dx - 7 * dp, dy + 5 * dp, dx + 7 * dp, dy + 5 * dp, icoP); c.drawLine(dx, dy - 6 * dp, dx, dy + 2 * dp, icoP); c.drawLine(dx - 4 * dp, dy - 1 * dp, dx, dy + 2 * dp, icoP); c.drawLine(dx + 4 * dp, dy - 1 * dp, dx, dy + 2 * dp, icoP);
            c.save(); c.translate(fx, fy + handleH);
            drawBody(c, now, bg, key, key2, fg, dim, accent, shadow, rr);
            c.restore();
        } else {
            c.drawColor(bg);
            drawBody(c, now, bg, key, key2, fg, dim, accent, shadow, rr);
        }
        boolean anim = now - flashAt < 320;
        if (anim) postInvalidateDelayed(30);
    }
    void drawBody(Canvas c, long now, int bg, int key, int key2, int fg, int dim, int accent, int shadow, float rr) {
        if (emojiRow != null) drawEmojiRow(c, fg, dim, accent, key2);
        else if (showingSugg()) drawSuggestions(c, fg, dim, accent, key2);
        else drawTools(c, now, fg, dim, accent, key2, bg);
        if (clipOpen) { drawClips(c, fg, dim, accent, key, key2, bg); return; }
        if (emojiOpen) { drawEmoji(c, fg, dim, accent, key, key2, bg); return; }
        // keys
        Key popKey = null;
        for (List<Key> row : rows) for (Key k : row) {
            boolean special = k.code < 0 && k.code != SPACE, pressed = down.indexOfValue(k) >= 0;
            if (pressed && k.code > 0 && popups && !gliding) popKey = k;
            int col = special ? key2 : key;
            if (k.code == ENTER) col = accent;
            if (k.code == SHIFT && shift > 0) col = shift == 2 ? accent : pal[7];
            if (k.code == LANG && (hindi || morseOut)) col = blend(accent, key2, .72f);
            if (pressed) col = k.code == ENTER ? blend(accent, 0xff000000, .15f) : pal[7];
            float age = (now - k.glowAt) / 260f;
            if (age < 1 && k.glow != 0) col = blend(k.glow, col, Math.max(0, age));
            keyP.setColor(shadow); c.drawRoundRect(k.r.left, k.r.top + 1.2f * dp, k.r.right, k.r.bottom + 1.2f * dp, rr, rr, keyP);
            keyP.setColor(col); c.drawRoundRect(k.r, rr, rr, keyP);
            int ink = (k.code == ENTER || (k.code == SHIFT && shift == 2)) ? (dark ? 0xff16171b : 0xffffffff) : fg;
            float cx = k.r.centerX(), cy = k.r.centerY();
            switch (k.code) {
                case SHIFT: arrowUp(c, cx, cy, ink, shift > 0); break;
                case DEL: backspace(c, cx, cy, ink); break;
                case ENTER: if (enterLabel != null) { txtP.setColor(ink); txtP.setTextSize(14 * dp); drawFit(c, enterLabel, cx, cy + 5 * dp, k.r.width() - 8 * dp); } else enter(c, cx, cy, ink); break;
                case GLOBE: globe(c, cx, cy, fg); break;
                case LANG: txtP.setColor(hindi || morseOut ? accent : fg); txtP.setTextSize(15 * dp); font(k.label); c.drawText(k.label, cx, cy + 5 * dp, txtP); plain(); break;
                case SPACE: txtP.setColor(dim); txtP.setTextSize(12.5f * dp); drawFit(c, morseOut ? "Morse \u2022\u2014" : brahmi ? "Brahmi" : hindi ? "\u0939\u093f\u0928\u094d\u0926\u0940" : "Keysong", cx, cy + 4.5f * dp, k.r.width() - 10 * dp); break;
                case MOUT: txtP.setColor(accent); txtP.setTextSize(12 * dp); c.drawText(morseRaw ? "sends \u2022\u2014" : "sends A", cx, cy + 4.5f * dp, txtP); break;
                case BGRID: case BPAGE: txtP.setColor(accent); txtP.setTextSize(17 * dp); font(k.label); c.drawText(k.label, cx, cy + 6 * dp, txtP); plain(); break;
                default: {
                    String l = label(k);
                    txtP.setColor(ink);
                    int n = l.codePointCount(0, l.length());
                    float size = (k.code == DOT || k.code == DASH ? 44 : k.code > 0 && n == 1 ? 22 : k.out != null && n <= 3 ? 20 : 14.5f) * dp * Math.min(1f, Math.max(.85f, heightPct / 100f)) * labelPct / 100f;
                    if (page >= 3) size *= .92f;
                    txtP.setTextSize(size); font(l);
                    c.drawText(l, cx, cy + size * (page >= 3 ? .45f : .36f), txtP); plain();
                    if (k.hint != null) { txtP.setColor(dim); txtP.setTextSize(9.5f * dp); txtP.setTextAlign(Paint.Align.RIGHT); c.drawText(k.hint, k.r.right - 3 * dp, k.r.top + 10 * dp, txtP); txtP.setTextAlign(Paint.Align.CENTER); }
                }
            }
        }
        // the glide trail
        if (gliding && gn > 1) {
            trailP.setColor(accent); 
            for (int i = 1; i < gn; i++) { float t = (float) i / gn; trailP.setAlpha((int) (60 + 195 * t)); trailP.setStrokeWidth((2 + 5 * t) * dp); c.drawLine(gx[i - 1], gy[i - 1], gx[i], gy[i], trailP); }
        }
        // a bubble over the pressed key, like most phone keyboards
        if (popKey != null) {
            Key k = popKey; float pw = k.r.width() * 1.35f + 6 * dp, ph = keyH * 1.12f, cx = k.r.centerX();
            float left = Math.max(2 * dp, Math.min(fullW() - 2 * dp - pw, cx - pw / 2)), bottom = k.r.top + keyH * .32f, topY = bottom - ph;
            int pc = (now - k.glowAt) < 260 && k.glow != 0 ? blend(k.glow, pal[8], .35f) : pal[8];
            keyP.setColor(0x66000000); c.drawRoundRect(left, topY + 2 * dp, left + pw, bottom + 2 * dp, 10 * dp, 10 * dp, keyP);
            keyP.setColor(pc); c.drawRoundRect(left, topY, left + pw, bottom, 10 * dp, 10 * dp, keyP);
            txtP.setColor(fg); txtP.setTextSize(30 * dp); font(label(k)); c.drawText(label(k), left + pw / 2, topY + ph * .58f, txtP); plain();
        }
    }
    void font(String s) { if (Brahmi.has(s)) txtP.setTypeface(brahmiFont()); }
    void plain() { txtP.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL)); }
    String label(Key k) { String l = k.label; if (page == 0 && k.code > 0 && shift > 0) l = l.toUpperCase(); return l; }

    void drawSuggestions(Canvas c, int fg, int dim, int accent, int key2) {
        Key t = sugBar.get(0);
        if (down.indexOfValue(t) >= 0) { keyP.setColor(key2); c.drawCircle(t.r.centerX(), t.r.centerY(), 16 * dp, keyP); }
        txtP.setColor(accent); txtP.setTextSize(17 * dp); c.drawText("\u266a", t.r.centerX(), t.r.centerY() + 6 * dp, txtP);
        for (int i = 0; i < 3; i++) {
            Key k = sugBar.get(1 + i); if (i >= sugg.size()) continue;
            if (down.indexOfValue(k) >= 0) { keyP.setColor(key2); c.drawRoundRect(k.r.left + 2 * dp, 4 * dp, k.r.right - 2 * dp, barH - 4 * dp, 10 * dp, 10 * dp, keyP); }
            txtP.setColor(i == 0 ? fg : dim);
            txtP.setTypeface(i == sugBold ? Typeface.create("sans-serif-medium", Typeface.BOLD) : Typeface.create("sans-serif", Typeface.NORMAL));
            txtP.setTextSize(16 * dp); if (Brahmi.has(sugg.get(i))) txtP.setTypeface(brahmiFont()); drawFit(c, sugg.get(i), k.r.centerX(), barH / 2 + 5.5f * dp, k.r.width() - 10 * dp);
            txtP.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        }
        // thin dividers
        keyP.setColor(dim & 0x30ffffff);
        for (int i = 1; i <= 3; i++) { Key k = sugBar.get(i); if (k.r.left > sugBar.get(0).r.right + 1) c.drawRect(k.r.left, 12 * dp, k.r.left + 1, barH - 12 * dp, keyP); }
    }
    void drawTools(Canvas c, long now, int fg, int dim, int accent, int key2, int bg) {
        Key pl = bar.get(0), se = bar.get(1), st = bar.get(2), mu = bar.get(3), ge = bar.get(4), mus = bar.get(6), fl = bar.get(7);
        { // the music button: a note in a circle, filled while its tools are open
          boolean on = down.indexOfValue(mus) >= 0;
          if (musicOpen || on) { keyP.setColor(on ? pal[7] : key2); c.drawRoundRect(mus.r, 16 * dp, 16 * dp, keyP); }
          txtP.setColor(accent); txtP.setTextSize(19 * dp); c.drawText(musicOpen ? "\u00d7" : "\u266a", mus.r.centerX(), mus.r.centerY() + 6.5f * dp, txtP); }
        if (musicOpen) {
            for (int i = 0; i < 4; i++) { Key k = bar.get(i); boolean on = down.indexOfValue(k) >= 0; if (k.code == SEND || k.code == STYLE || on) { keyP.setColor(on ? pal[7] : key2); c.drawRoundRect(k.r, 16 * dp, 16 * dp, keyP); } }
            { float cx = pl.r.centerX(), cy = pl.r.centerY(), s = 7 * dp; noteP.setColor(accent); c.drawCircle(cx, cy, 14 * dp, noteP); noteP.setColor(dark ? 0xff16171b : 0xffffffff);
              if (playing) c.drawRect(cx - s * .62f, cy - s * .62f, cx + s * .62f, cy + s * .62f, noteP);
              else { Path p = new Path(); p.moveTo(cx - s * .5f, cy - s * .75f); p.lineTo(cx + s * .85f, cy); p.lineTo(cx - s * .5f, cy + s * .75f); p.close(); c.drawPath(p, noteP); } }
            txtP.setColor(accent); txtP.setTextSize(12.5f * dp); drawFit(c, se.label, se.r.centerX(), se.r.centerY() + 4.3f * dp, se.r.width() - 10 * dp);
            txtP.setColor(fg); drawFit(c, styleName, st.r.centerX(), st.r.centerY() + 4.3f * dp, st.r.width() - 12 * dp);
            speaker(c, mu.r.centerX(), mu.r.centerY(), muted ? dim : fg, muted);
            return;
        }
        Key em = bar.get(8), cv = bar.get(9);
        for (Key k : new Key[]{ge, bar.get(5), fl, em, cv}) if (!k.r.isEmpty() && down.indexOfValue(k) >= 0) { keyP.setColor(pal[7]); c.drawRoundRect(k.r, 16 * dp, 16 * dp, keyP); }
        txtP.setColor(emojiOpen ? accent : fg); txtP.setTextSize(18 * dp); c.drawText("\u263a", em.r.centerX(), em.r.centerY() + 6 * dp, txtP);
        if (!cv.r.isEmpty()) { txtP.setColor(fg); txtP.setTextSize(13 * dp); txtP.setTypeface(brahmiFont()); c.drawText(hindi ? Brahmi.fromDev("\u0905") + "\u21c4" + "a" : "a\u21c4\u2022\u2014", cv.r.centerX(), cv.r.centerY() + 4.5f * dp, txtP); plain(); }
        gear(c, ge.r.centerX(), ge.r.centerY(), fg, bg);
        Key cl = bar.get(5); clipIcon(c, cl.r.centerX(), cl.r.centerY(), clipOpen ? accent : fg);
        floatIcon(c, fl.r.centerX(), fl.r.centerY(), floating ? accent : fg);
        float tl = mus.r.right + 8 * dp, tr = (cv.r.isEmpty() ? em.r.left : cv.r.left) - 8 * dp, ty = 9 * dp, th = barH - 18 * dp;
        if (hint == null && page == 7 && !quiet) { txtP.setColor(dim); txtP.setTextSize(12 * dp); drawFit(c, morseRaw ? "Sends dots and dashes; space between words" : "Tap \u2022 and \u2014; pause or space ends a letter", (tl + tr) / 2, barH / 2 + 4 * dp, tr - tl); }
        else if (hint != null) { txtP.setColor(accent); txtP.setTextSize(11.5f * dp); drawFit(c, hint, (tl + tr) / 2, barH / 2 + 4 * dp, tr - tl); }
        else if (quiet) { txtP.setColor(dim); txtP.setTextSize(12 * dp); drawFit(c, "Quiet in password fields", (tl + tr) / 2, barH / 2 + 4 * dp, tr - tl); }
        else if (recentN == 0) { txtP.setColor(dim); txtP.setTextSize(12 * dp); drawFit(c, muted ? "Notes are off" : "Every key plays a note", (tl + tr) / 2, barH / 2 + 4 * dp, tr - tl); }
        else if (tr - tl > 20 * dp) {
            int lo = 127, hi = 0; for (int i = 0; i < recentN; i++) { lo = Math.min(lo, recentM[i]); hi = Math.max(hi, recentM[i]); }
            lo -= 2; hi += 2; float bw = (tr - tl) / 24f; int n = Math.min(recentN, 24);
            for (int i = recentN - n; i < recentN; i++) {
                float px = tr - (recentN - i) * bw, py = ty + th - (recentM[i] - lo) / (float) (hi - lo) * th;
                boolean fresh = i == recentN - 1 && now - flashAt < 300;
                noteP.setColor(colour(recentK[i], fresh));
                c.drawRoundRect(px + 1 * dp, py - 2.5f * dp, px + bw - 1 * dp, py + 2.5f * dp, 2.5f * dp, 2.5f * dp, noteP);
            }
        }
    }
    void floatIcon(Canvas c, float x, float y, int col) {
        ink(col); float w = 9 * dp, hh = 6.5f * dp; c.drawRoundRect(x - w, y - hh, x + w, y + hh, 2.5f * dp, 2.5f * dp, icoP);
        c.drawLine(x - 4 * dp, y + 2.5f * dp, x + 4 * dp, y + 2.5f * dp, icoP); c.drawLine(x - 4 * dp, y - 1.5f * dp, x + 4 * dp, y - 1.5f * dp, icoP);
    }

    // ---------- emoji ----------
    public boolean emojiOpen = false; int emojiCat = 1; float emojiScroll = 0; List<String> emojiShown = Collections.emptyList();
    final RectF[] eChipR = new RectF[Emoji.ICONS.length]; final RectF eBack = new RectF(), eSearch = new RectF(), eSpace = new RectF(), eDel = new RectF();
    String emojiQuery; List<String> emojiRow; final RectF eRowClose = new RectF();
    public void setEmojiOpen(boolean o) { emojiOpen = o; emojiScroll = 0; if (o) { clipOpen = false; toolsOpen = true; musicOpen = false; sugg = Collections.emptyList(); emojiCat = ls.emojiList(0).isEmpty() ? 1 : 0; } invalidate(); }
    public void setEmojiRow(String q, List<String> row) { emojiQuery = q; emojiRow = row; invalidate(); }
    float eCell() { return areaW() / 8f; }
    void drawEmoji(Canvas c, int fg, int dim, int accent, int key, int key2, int bg) {
        float W = areaW(), x0 = areaX(), top = panelTop(), bot = panelBottom(), chipH = 34 * dp, btnH = 40 * dp;
        float cw = (W - 8 * dp) / Emoji.ICONS.length;
        for (int i = 0; i < Emoji.ICONS.length; i++) {
            if (eChipR[i] == null) eChipR[i] = new RectF();
            eChipR[i].set(x0 + 4 * dp + i * cw + 1.5f * dp, top + 4 * dp, x0 + 4 * dp + (i + 1) * cw - 1.5f * dp, top + chipH);
            if (i == emojiCat) { keyP.setColor(key2); c.drawRoundRect(eChipR[i], 14 * dp, 14 * dp, keyP); }
            txtP.setColor(fg); txtP.setTextSize(17 * dp); c.drawText(Emoji.ICONS[i], eChipR[i].centerX(), eChipR[i].centerY() + 6 * dp, txtP);
        }
        emojiShown = ls.emojiList(emojiCat);
        float lt = top + chipH + 6 * dp, lb = bot - btnH - 6 * dp, cell = eCell();
        int rowsN = (emojiShown.size() + 7) / 8;
        float maxScroll = Math.max(0, rowsN * cell - (lb - lt)); emojiScroll = Math.max(0, Math.min(maxScroll, emojiScroll));
        c.save(); c.clipRect(x0, lt, x0 + W, lb);
        if (emojiShown.isEmpty()) { txtP.setColor(dim); txtP.setTextSize(13 * dp); drawFit(c, "Emoji you use show up here", x0 + W / 2, (lt + lb) / 2, W - 30 * dp); }
        txtP.setTextSize(Math.min(28 * dp, cell * .62f)); txtP.setColor(fg);
        for (int i = 0; i < emojiShown.size(); i++) {
            float y = lt + (i / 8) * cell - emojiScroll; if (y + cell < lt || y > lb) continue;
            float x = x0 + (i % 8) * cell;
            c.drawText(emojiShown.get(i), x + cell / 2, y + cell * .68f, txtP);
        }
        c.restore();
        float bw = (W - 16 * dp) / 5f, byy = bot - btnH - 2 * dp;
        eBack.set(x0 + 4 * dp, byy, x0 + 4 * dp + bw, byy + btnH);
        eSearch.set(eBack.right + 2 * dp, byy, eBack.right + 2 * dp + bw, byy + btnH);
        eSpace.set(eSearch.right + 2 * dp, byy, eSearch.right + 2 * dp + bw * 2, byy + btnH);
        eDel.set(eSpace.right + 2 * dp, byy, x0 + W - 4 * dp, byy + btnH);
        for (RectF r : new RectF[]{eBack, eSearch, eSpace, eDel}) { keyP.setColor(r == eSpace ? key : key2); c.drawRoundRect(r, radius * dp, radius * dp, keyP); }
        txtP.setColor(fg); txtP.setTextSize(14 * dp);
        c.drawText("ABC", eBack.centerX(), eBack.centerY() + 5 * dp, txtP);
        c.drawText("Search", eSearch.centerX(), eSearch.centerY() + 5 * dp, txtP);
        backspace(c, eDel.centerX(), eDel.centerY(), fg);
    }
    void drawEmojiRow(Canvas c, int fg, int dim, int accent, int key2) {
        float W = areaW(), x0 = areaX();
        eRowClose.set(x0 + 4 * dp, 0, x0 + 40 * dp, barH);
        txtP.setColor(accent); txtP.setTextSize(20 * dp); c.drawText("\u00d7", eRowClose.centerX(), barH / 2 + 7 * dp, txtP);
        float ql = eRowClose.right + 2 * dp, qw = Math.min(110 * dp, W * .28f);
        txtP.setTextAlign(Paint.Align.LEFT); txtP.setColor(dim); txtP.setTextSize(13 * dp);
        String q = emojiQuery == null || emojiQuery.isEmpty() ? "type a word" : emojiQuery;
        float ts = txtP.getTextSize(); while (txtP.measureText(q) > qw && txtP.getTextSize() > 8 * dp) txtP.setTextSize(txtP.getTextSize() - .5f * dp);
        c.drawText(q, ql, barH / 2 + 4.5f * dp, txtP); txtP.setTextSize(ts); txtP.setTextAlign(Paint.Align.CENTER);
        float l = ql + qw + 4 * dp, cell = (x0 + W - 4 * dp - l) / 7f;
        txtP.setColor(fg); txtP.setTextSize(Math.min(24 * dp, cell * .7f));
        for (int i = 0; i < Math.min(7, emojiRow.size()); i++) c.drawText(emojiRow.get(i), l + i * cell + cell / 2, barH / 2 + 8 * dp, txtP);
        if (emojiRow.isEmpty() && emojiQuery != null && !emojiQuery.isEmpty()) { txtP.setColor(dim); txtP.setTextSize(12 * dp); c.drawText("No emoji for that word", l + 3.5f * cell, barH / 2 + 4 * dp, txtP); }
    }
    boolean emojiRowTouch(float x) {
        if (eRowClose.contains(x, barH / 2)) { ls.onEmojiSearchEnd(); return true; }
        float W = areaW(), x0 = areaX(), ql = eRowClose.right + 2 * dp, qw = Math.min(110 * dp, W * .28f), l = ql + qw + 4 * dp, cell = (x0 + W - 4 * dp - l) / 7f;
        int i = (int) Math.floor((x - l) / cell);
        if (x >= l && i >= 0 && i < Math.min(7, emojiRow.size())) ls.onEmoji(emojiRow.get(i));
        return true;
    }
    float edX, edY, eLastY; boolean eScrolled, emojiGesture;
    boolean emojiTouch(MotionEvent e) {
        int a = e.getActionMasked(); float x = e.getX(), y = e.getY();
        if (a == MotionEvent.ACTION_DOWN) { edX = x; edY = y; eLastY = y; eScrolled = false; return true; }
        if (a == MotionEvent.ACTION_MOVE) { if (Math.abs(y - edY) > 8 * dp) eScrolled = true; if (eScrolled) { emojiScroll -= y - eLastY; eLastY = y; invalidate(); } return true; }
        if (a != MotionEvent.ACTION_UP || eScrolled) return true;
        if (haptics) performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
        for (int i = 0; i < eChipR.length; i++) if (eChipR[i] != null && eChipR[i].contains(x, y)) { emojiCat = i; emojiScroll = 0; invalidate(); return true; }
        if (eBack.contains(x, y)) { ls.onEmojiToggle(false); return true; }
        if (eSearch.contains(x, y)) { ls.onEmojiSearch(); return true; }
        if (eSpace.contains(x, y)) { ls.onText(" "); return true; }
        if (eDel.contains(x, y)) { ls.onDelete(); return true; }
        float W = areaW(), x0 = areaX(), lt = panelTop() + 40 * dp, cell = eCell();
        if (y > lt && y < eBack.top - 2 * dp && x >= x0 && x < x0 + W) {
            int i = (int) Math.floor((y - lt + emojiScroll) / cell) * 8 + (int) Math.floor((x - x0) / cell);
            if (i >= 0 && i < emojiShown.size()) ls.onEmoji(emojiShown.get(i));
        }
        return true;
    }

    // ---------- clipboard panel ----------
    public boolean clipOpen = false; int clipCat = 0; float clipScroll = 0; List<Clips.Item> clipShown = Collections.emptyList();
    final RectF[] chipR = new RectF[Clips.CATS.length]; final RectF btnSearch = new RectF(), btnClear = new RectF(), btnBack = new RectF();
    public void setClipOpen(boolean o) { clipOpen = o; clipScroll = 0; if (o) { emojiOpen = false; toolsOpen = true; sugg = Collections.emptyList(); } invalidate(); }
    float panelTop() { return barH; } float panelBottom() { return barH + keyH * rows.size(); }
    void clipIcon(Canvas c, float x, float y, int col) {
        ink(col); float w = 6.5f * dp, hh = 8.5f * dp; c.drawRoundRect(x - w, y - hh + 2 * dp, x + w, y + hh, 2 * dp, 2 * dp, icoP);
        c.drawRect(x - 3 * dp, y - hh, x + 3 * dp, y - hh + 3.5f * dp, icoP); c.drawLine(x - 3 * dp, y, x + 3 * dp, y, icoP); c.drawLine(x - 3 * dp, y + 3.5f * dp, x + 1.5f * dp, y + 3.5f * dp, icoP);
    }
    void drawClips(Canvas c, int fg, int dim, int accent, int key, int key2, int bg) {
        float W = areaW(), x0 = areaX(), top = panelTop(), bot = panelBottom(), chipH = 34 * dp, rowH = 46 * dp, btnH = 40 * dp;
        float cw = (W - 8 * dp) / Clips.CATS.length;
        for (int i = 0; i < Clips.CATS.length; i++) {
            if (chipR[i] == null) chipR[i] = new RectF();
            chipR[i].set(x0 + 4 * dp + i * cw + 1.5f * dp, top + 4 * dp, x0 + 4 * dp + (i + 1) * cw - 1.5f * dp, top + chipH);
            keyP.setColor(i == clipCat ? accent : key2); c.drawRoundRect(chipR[i], 14 * dp, 14 * dp, keyP);
            txtP.setColor(i == clipCat ? (dark ? 0xff16171b : 0xffffffff) : fg); txtP.setTextSize(11.5f * dp); drawFit(c, Clips.CATS[i], chipR[i].centerX(), chipR[i].centerY() + 4 * dp, chipR[i].width() - 4 * dp);
        }
        clipShown = ls.clipList(Clips.CATS[clipCat]);
        float lt = top + chipH + 6 * dp, lb = bot - btnH - 6 * dp;
        float maxScroll = Math.max(0, clipShown.size() * rowH - (lb - lt)); clipScroll = Math.max(0, Math.min(maxScroll, clipScroll));
        c.save(); c.clipRect(x0, lt, x0 + W, lb);
        if (clipShown.isEmpty()) { txtP.setColor(dim); txtP.setTextSize(13 * dp); drawFit(c, clipCat == 1 ? "Tap the star on a clip to keep it here for good" : "Copy something and it shows up here", x0 + W / 2, (lt + lb) / 2, W - 30 * dp); }
        for (int i = 0; i < clipShown.size(); i++) {
            float y = lt + i * rowH - clipScroll; if (y + rowH < lt || y > lb) continue;
            Clips.Item it = clipShown.get(i);
            keyP.setColor(key); c.drawRoundRect(x0 + 6 * dp, y + 3 * dp, x0 + W - 6 * dp, y + rowH - 3 * dp, 10 * dp, 10 * dp, keyP);
            String t = it.text.replace('\n', ' ').trim(); txtP.setTextAlign(Paint.Align.LEFT); txtP.setColor(fg); txtP.setTextSize(14.5f * dp);
            if (Brahmi.has(t)) txtP.setTypeface(brahmiFont()); else plain();
            float maxW = W - 144 * dp; if (txtP.measureText(t) > maxW) { int n = txtP.breakText(t, true, maxW - txtP.measureText("…"), null); t = Brahmi.cut(t, Math.max(0, n)) + "…"; }
            c.drawText(t, x0 + 16 * dp, y + rowH / 2 + 2 * dp, txtP);
            txtP.setColor(dim); txtP.setTextSize(10 * dp); c.drawText(it.cat, x0 + 16 * dp, y + rowH - 8 * dp, txtP); txtP.setTextAlign(Paint.Align.CENTER);
            txtP.setColor(it.pinned ? accent : dim); txtP.setTextSize(20 * dp); c.drawText(it.pinned ? "★" : "☆", x0 + W - 62 * dp, y + rowH / 2 + 7 * dp, txtP);
            txtP.setColor(dim); txtP.setTextSize(18 * dp); c.drawText("×", x0 + W - 26 * dp, y + rowH / 2 + 6 * dp, txtP);
            txtP.setColor(fg); txtP.setTextSize(17 * dp); c.drawText("\u21c4", x0 + W - 102 * dp, y + rowH / 2 + 6 * dp, txtP); // convert to another script
        }
        c.restore(); plain();
        float bw = (W - 16 * dp) / 3, by = bot - btnH;
        btnSearch.set(x0 + 4 * dp, by, x0 + 4 * dp + bw, bot - 4 * dp); btnClear.set(btnSearch.right + 4 * dp, by, btnSearch.right + 4 * dp + bw, bot - 4 * dp); btnBack.set(btnClear.right + 4 * dp, by, x0 + W - 4 * dp, bot - 4 * dp);
        for (RectF r : new RectF[]{btnSearch, btnClear, btnBack}) { keyP.setColor(r == btnBack ? accent : key2); c.drawRoundRect(r, 10 * dp, 10 * dp, keyP); }
        txtP.setTextSize(13.5f * dp); txtP.setColor(fg); c.drawText("Search", btnSearch.centerX(), btnSearch.centerY() + 5 * dp, txtP); c.drawText("Clear unpinned", btnClear.centerX(), btnClear.centerY() + 5 * dp, txtP);
        txtP.setColor(dark ? 0xff16171b : 0xffffffff); c.drawText("ABC", btnBack.centerX(), btnBack.centerY() + 5 * dp, txtP);
    }
    float cdY, cdX, cLastY; boolean cScrolled, clipGesture; long clearAt;
    boolean clipTouch(MotionEvent e) {
        int a = e.getActionMasked(); float x = e.getX(), y = e.getY();
        if (a == MotionEvent.ACTION_DOWN) { cdX = x; cdY = y; cLastY = y; cScrolled = false; return true; }
        if (a == MotionEvent.ACTION_MOVE) { if (Math.abs(y - cdY) > 8 * dp) cScrolled = true; if (cScrolled) { clipScroll -= y - cLastY; cLastY = y; invalidate(); } return true; }
        if (a != MotionEvent.ACTION_UP || cScrolled) return true;
        if (haptics) performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
        for (int i = 0; i < chipR.length; i++) if (chipR[i] != null && chipR[i].contains(x, y)) { clipCat = i; clipScroll = 0; invalidate(); return true; }
        if (btnBack.contains(x, y)) { ls.onClipToggle(false); return true; }
        if (btnSearch.contains(x, y)) { ls.onClipSearch(); return true; }
        if (btnClear.contains(x, y)) { long now = System.currentTimeMillis(); if (now - clearAt < 1500) { ls.onClipClear(); clearAt = 0; } else { clearAt = now; setHint("Tap Clear unpinned again to clear"); } invalidate(); return true; }
        float W = areaW(), x0 = areaX(), lt = panelTop() + 40 * dp, rowH = 46 * dp;
        int i = (int) Math.floor((y - lt + clipScroll) / rowH);
        if (y > lt && y < panelBottom() - 46 * dp && i >= 0 && i < clipShown.size()) {
            Clips.Item it = clipShown.get(i);
            if (x > x0 + W - 44 * dp) ls.onClipDelete(it); else if (x > x0 + W - 84 * dp) ls.onClipPin(it); else if (x > x0 + W - 122 * dp) ls.onClipConvert(it); else ls.onClipPaste(it);
            invalidate();
        }
        return true;
    }

    void drawFit(Canvas c, String s, float cx, float y, float maxW) {
        if (s == null) return; float ts = txtP.getTextSize();
        while (txtP.measureText(s) > maxW && txtP.getTextSize() > 8 * dp) txtP.setTextSize(txtP.getTextSize() - .5f * dp);
        c.drawText(s, cx, y, txtP); txtP.setTextSize(ts);
    }
    static int blend(int a, int b, float t) {
        int ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
        return 0xff000000 | ((int) (ar + (br - ar) * t) << 16) | ((int) (ag + (bg - ag) * t) << 8) | (int) (ab + (bb - ab) * t);
    }

    // ---------- small line icons, so the keys look the same on every phone ----------
    void ink(int col) { icoP.setColor(col); icoP.setStyle(Paint.Style.STROKE); icoP.setStrokeWidth(1.9f * dp); }
    void arrowUp(Canvas c, float x, float y, int col, boolean fill) {
        Path p = new Path(); float s = 8 * dp;
        p.moveTo(x, y - s); p.lineTo(x + s, y); p.lineTo(x + s * .45f, y); p.lineTo(x + s * .45f, y + s * .8f); p.lineTo(x - s * .45f, y + s * .8f); p.lineTo(x - s * .45f, y); p.lineTo(x - s, y); p.close();
        ink(col); if (fill) icoP.setStyle(Paint.Style.FILL_AND_STROKE); c.drawPath(p, icoP);
    }
    void backspace(Canvas c, float x, float y, int col) {
        float w = 10 * dp, hh = 7 * dp; Path p = new Path();
        p.moveTo(x - w, y); p.lineTo(x - w * .45f, y - hh); p.lineTo(x + w, y - hh); p.lineTo(x + w, y + hh); p.lineTo(x - w * .45f, y + hh); p.close();
        ink(col); c.drawPath(p, icoP);
        float m = x + w * .28f, d = 3 * dp; c.drawLine(m - d, y - d, m + d, y + d, icoP); c.drawLine(m - d, y + d, m + d, y - d, icoP);
    }
    void enter(Canvas c, float x, float y, int col) {
        ink(col); icoP.setStrokeWidth(2.1f * dp); float s = 8 * dp;
        Path p = new Path(); p.moveTo(x + s, y - s * .8f); p.lineTo(x + s, y + s * .2f); p.lineTo(x - s, y + s * .2f); c.drawPath(p, icoP);
        Path a = new Path(); a.moveTo(x - s * .45f, y - s * .35f); a.lineTo(x - s, y + s * .2f); a.lineTo(x - s * .45f, y + s * .75f); c.drawPath(a, icoP);
    }
    void globe(Canvas c, float x, float y, int col) {
        ink(col); float r = 8 * dp; c.drawCircle(x, y, r, icoP); c.drawOval(x - r * .45f, y - r, x + r * .45f, y + r, icoP); c.drawLine(x - r, y, x + r, y, icoP);
    }
    void speaker(Canvas c, float x, float y, int col, boolean off) {
        ink(col); float s = 7 * dp; Path p = new Path();
        p.moveTo(x - s * 1.1f, y - s * .4f); p.lineTo(x - s * .5f, y - s * .4f); p.lineTo(x + s * .2f, y - s); p.lineTo(x + s * .2f, y + s); p.lineTo(x - s * .5f, y + s * .4f); p.lineTo(x - s * 1.1f, y + s * .4f); p.close();
        c.drawPath(p, icoP);
        if (off) { c.drawLine(x + s * .55f, y - s * .45f, x + s * 1.35f, y + s * .45f, icoP); c.drawLine(x + s * .55f, y + s * .45f, x + s * 1.35f, y - s * .45f, icoP); }
        else { RectF a = new RectF(x - s * .2f, y - s * .8f, x + s * 1.1f, y + s * .8f); c.drawArc(a, -45, 90, false, icoP); RectF b = new RectF(x - s * .6f, y - s * 1.3f, x + s * 1.55f, y + s * 1.3f); c.drawArc(b, -45, 90, false, icoP); }
    }
    void gear(Canvas c, float x, float y, int col, int hole) {
        noteP.setColor(col); float r = 6.2f * dp;
        for (int i = 0; i < 8; i++) { double a = i * Math.PI / 4; float tx = x + (float) Math.cos(a) * r * 1.25f, ty = y + (float) Math.sin(a) * r * 1.25f; c.drawCircle(tx, ty, 2.1f * dp, noteP); }
        c.drawCircle(x, y, r, noteP); noteP.setColor(hole); c.drawCircle(x, y, 2.6f * dp, noteP);
    }

    int colour(char kind, boolean flash) {
        int hue; switch (kind) { case 'v': hue = 300; break; case 'c': hue = 190; break; case 'e': hue = 50; break; case 'b': hue = 20; break; case 'a': hue = 120; break; case 'n': hue = 260; break; case 's': hue = 35; break; default: hue = 0; }
        float[] hsv = {hue, kind == 'x' ? 0 : .62f, flash ? 1f : .9f}; int a = flash ? 255 : 210;
        return android.graphics.Color.HSVToColor(a, hsv);
    }

    Key at(float x, float y) {
        if (y < barH) {
            List<Key> b = showingSugg() ? sugBar : bar;
            for (Key k : b) {
                if (k.code <= SUG0 && SUG0 - k.code >= sugg.size()) continue;
                if (k.r.isEmpty()) continue;
                if (k.r.left - 4 * dp < x && x < k.r.right + 4 * dp) return k;
            }
            return null;
        }
        Key best = null; float bd = Float.MAX_VALUE;
        for (List<Key> row : rows) for (Key k : row) { float dx = Math.max(0, Math.max(k.r.left - x, x - k.r.right)), dy = Math.max(0, Math.max(k.r.top - y, y - k.r.bottom)), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k; } }
        return bd < (14 * dp) * (14 * dp) ? best : null;
    }

    // ---------- holding delete keeps deleting, faster, then a word at a time ----------
    int delId = -1, delCount = 0;
    final Runnable repeat = new Runnable() { public void run() {
        if (delId < 0 || down.get(delId) == null) return;
        delCount++;
        if (delCount > 14) { ls.onDeleteWord(); h.postDelayed(this, 160); }
        else { ls.onDelete(); h.postDelayed(this, delCount > 6 ? 40 : 65); }
        if (haptics && delCount % 3 == 0) performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
    } };

    // ---------- glide ----------
    boolean gliding, glideCaps; int glideId = -1; float gsx, gsy; Key glideStartKey; char glideLast;
    float[] gx = new float[600], gy = new float[600]; int gn;
    boolean canGlide(Key k) { return glideOn && !morseOut && glide != null && page == 0 && !quiet && k.code >= 'a' && k.code <= 'z' && down.size() == 1; }

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (!floating) return touch(e);
        int a = e.getActionMasked();
        float x = e.getX(), y = e.getY();
        if (a == MotionEvent.ACTION_DOWN && y >= fy && y < fy + handleH && x >= fx && x <= fx + panelW) {
            if (dockR.contains(x, y)) { ls.onToggleFloat(); return true; }
            dragging = true; dragDX = x - fx; dragDY = y - fy; invalidate(); return true;
        }
        if (dragging) {
            if (a == MotionEvent.ACTION_MOVE) {
                float maxX = Math.max(0, getWidth() - panelW), maxY = Math.max(0, getHeight() - insetB - panelH);
                fx = Math.max(0, Math.min(maxX, x - dragDX)); fy = Math.max(0, Math.min(maxY, y - dragDY));
                fxFrac = maxX > 0 ? fx / maxX : .5f; fyFrac = maxY > 0 ? fy / maxY : 1f; invalidate();
            } else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) { dragging = false; ls.onFloatMoved(fxFrac, fyFrac); requestLayout(); invalidate(); }
            return true;
        }
        MotionEvent m = MotionEvent.obtain(e); m.offsetLocation(-fx, -(fy + handleH));
        boolean r = touch(m); m.recycle(); return r;
    }
    boolean touch(MotionEvent e) {
        int a = e.getActionMasked(), idx = e.getActionIndex(), id = e.getPointerId(idx);
        if (a == MotionEvent.ACTION_DOWN && emojiRow != null && e.getY() < barH) { emojiRowTouch(e.getX()); return true; }
        if (a == MotionEvent.ACTION_DOWN) emojiGesture = emojiOpen && e.getY() >= barH;
        if (emojiGesture) { boolean r = emojiTouch(e); if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) emojiGesture = false; return r; }
        if (a == MotionEvent.ACTION_DOWN) clipGesture = clipOpen && e.getY() >= barH;
        if (clipGesture) { boolean r = clipTouch(e); if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) clipGesture = false; return r; }
        if (a == MotionEvent.ACTION_DOWN || a == MotionEvent.ACTION_POINTER_DOWN) {
            if (gliding) return true;
            Key k = at(e.getX(idx), e.getY(idx)); if (k == null) return true;
            down.put(id, k); if (haptics) performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            if (canGlide(k) && a == MotionEvent.ACTION_DOWN) { glideId = id; gsx = e.getX(idx); gsy = e.getY(idx); gn = 0; glideStartKey = k; glideLast = (char) k.code; glideCaps = shift > 0; addPoint(gsx, gsy); }
            else glideId = -1;
            // characters, space, delete and enter act the moment the finger lands, so the note is instant
            if (k.code == DEL) { delId = id; delCount = 0; ls.onDelete(); h.removeCallbacks(repeat); h.postDelayed(repeat, 380); }
            else if (k.code > 0 || k.code == SPACE || k.code == ENTER || k.code == DOT || k.code == DASH) press(k);
            invalidate();
        } else if (a == MotionEvent.ACTION_MOVE) {
            if (glideId >= 0) {
                int pi = e.findPointerIndex(glideId); if (pi < 0) return true;
                for (int hI = 0; hI < e.getHistorySize(); hI++) addPoint(e.getHistoricalX(pi, hI), e.getHistoricalY(pi, hI));
                float x = e.getX(pi), y = e.getY(pi); addPoint(x, y);
                float kw = glideStartKey.r.width();
                if (!gliding && Math.hypot(x - gsx, y - gsy) > kw * .8f && y > barH) { gliding = true; ls.onGlideStart(); }
                if (gliding) {
                    Key k = at(x, y);
                    if (k != null && k.code >= 'a' && k.code <= 'z' && k.code != glideLast) {
                        // only count a key the finger is well inside, not one it brushes
                        if (Math.abs(x - k.r.centerX()) < k.r.width() * .38f && Math.abs(y - k.r.centerY()) < k.r.height() * .38f) { glideLast = (char) k.code; ls.onGlideKey(glideLast); }
                    }
                    invalidate();
                }
            }
        } else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_POINTER_UP) {
            Key k = down.get(id); down.remove(id);
            if (id == glideId && gliding) {
                gliding = false; glideId = -1;
                float[] xs = java.util.Arrays.copyOf(gx, gn), ys = java.util.Arrays.copyOf(gy, gn);
                ls.onGlideEnd(xs, ys, gn, glideCaps); gn = 0; invalidate(); return true;
            }
            if (id == glideId) glideId = -1;
            if (k != null && k.code < 0 && k.code != DEL && k.code != SPACE && k.code != ENTER && k.code != DOT && k.code != DASH) press(k);
            if (id == delId) { delId = -1; h.removeCallbacks(repeat); }
            invalidate();
        } else if (a == MotionEvent.ACTION_CANCEL) { down.clear(); delId = -1; gliding = false; glideId = -1; gn = 0; h.removeCallbacks(repeat); invalidate(); }
        return true;
    }
    void addPoint(float x, float y) { if (gn < gx.length) { if (gn > 0 && Math.abs(gx[gn - 1] - x) + Math.abs(gy[gn - 1] - y) < 2 * dp) return; gx[gn] = x; gy[gn] = y; gn++; } }

    void press(Key k) {
        if (k.code <= SUG0 && k.code > SUG0 - 3) { ls.onSuggestion(SUG0 - k.code); return; }
        switch (k.code) {
            case SHIFT: { long now = System.currentTimeMillis(); setShift(shift == 0 ? 1 : (shift == 1 && now - lastShift < 350) ? 2 : 0); lastShift = now; break; }
            case SYM: setPage(1); break; case ABC: setPage(0); break; case MORE: setPage(2); break;
            case NUMPAD: setPage(6); break;
            case MORSE: setPage(7); break;
            case MOUT: ls.onMorseOut(); break;
            case DOT: ls.onMorse('.'); break; case DASH: ls.onMorse('-'); break;
            case BGRID: setPage(3); break; case BPAGE: setPage(page == 3 ? 4 : 3); break;
            case ENTER: ls.onEnter(); break; case GLOBE: ls.onSwitch(); break; case SPACE: ls.onText(" "); break; case LANG: ls.onLanguage(); break;
            case TOOLS: toolsOpen = true; musicOpen = true; invalidate(); break;
            case MUSIC: musicOpen = !musicOpen; if (!musicOpen && !sugg.isEmpty()) toolsOpen = false; invalidate(); break;
            case FLOAT: ls.onToggleFloat(); break;
            case EMOJI: ls.onEmojiToggle(!emojiOpen); break;
            case CONV: ls.onConvert(); break;
            case CLIP: ls.onClipToggle(!clipOpen); break; case PLAY: ls.onPlayMessage(); break; case SEND: ls.onSendSong(); break; case STYLE: ls.onCycleStyle(); break; case MUTE: ls.onToggleMute(); break; case GEAR: ls.onSettings(); break;
            default: {
                if (k.out != null) { ls.onText(k.out); break; }
                String s = new String(Character.toChars(k.code));
                if (page == 0 && shift > 0) s = s.toUpperCase();
                ls.onText(s);
                if (shift == 1) setShift(0);
            }
        }
    }
}
