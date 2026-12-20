package io.github.jhaapad.keysong;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.Handler;
import android.os.Looper;
import android.util.SparseArray;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;

import java.util.ArrayList;
import java.util.List;

/** The keyboard, drawn by hand: a strip of recent notes and song buttons on top, then the keys. */
public final class KeyboardView extends View {
    public interface Listener {
        void onText(String s); void onDelete(); void onEnter(); void onSwitch(); void onSettings();
        void onPlayMessage(); void onSendSong(); void onCycleStyle(); void onToggleMute();
    }
    static final int SHIFT = -1, DEL = -2, ENTER = -3, SYM = -4, ABC = -5, GLOBE = -6, SPACE = -7, MORE = -8;
    static final int PLAY = -20, SEND = -21, STYLE = -22, MUTE = -23, GEAR = -24;

    static final class Key { final String label; final int code; final float w; final RectF r = new RectF(); Key(String l, int c, float w) { label = l; code = c; this.w = w; } }

    final Listener ls; final float dp; final Handler h = new Handler(Looper.getMainLooper());
    final Paint keyP = new Paint(Paint.ANTI_ALIAS_FLAG), txtP = new Paint(Paint.ANTI_ALIAS_FLAG), noteP = new Paint(Paint.ANTI_ALIAS_FLAG), stripP = new Paint(Paint.ANTI_ALIAS_FLAG);
    List<List<Key>> rows = new ArrayList<>(); final List<Key> strip = new ArrayList<>();
    int page = 0; // 0 letters, 1 symbols, 2 more symbols
    int shift = 0; // 0 off, 1 once, 2 locked
    long lastShift; boolean showGlobe = true, quiet = false, muted = false; String styleName = "";
    float keyH; final SparseArray<Key> down = new SparseArray<>();
    // recent notes for the strip: midi and colour kind
    final int[] recentM = new int[40]; final char[] recentK = new char[40]; int recentN = 0; long flashAt = 0;
    public boolean haptics = true; public int heightPct = 100; public boolean dark = true;

    public KeyboardView(Context c, Listener l) {
        super(c); ls = l; dp = c.getResources().getDisplayMetrics().density;
        txtP.setTextAlign(Paint.Align.CENTER); txtP.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        build();
    }

    public void setPage(int p) { page = p; build(); requestLayout(); invalidate(); }
    public void setShift(int s) { shift = s; build(); invalidate(); }
    public void setQuiet(boolean q) { quiet = q; invalidate(); }
    public void setMuted(boolean m) { muted = m; invalidate(); }
    public void setStyleName(String s) { styleName = s; invalidate(); }
    public void setShowGlobe(boolean g) { if (g != showGlobe) { showGlobe = g; build(); invalidate(); } }
    public void clearNotes() { recentN = 0; invalidate(); }
    public void addNote(int midi, char kind) {
        if (recentN == recentM.length) { System.arraycopy(recentM, 1, recentM, 0, recentN - 1); System.arraycopy(recentK, 1, recentK, 0, recentN - 1); recentN--; }
        recentM[recentN] = midi; recentK[recentN] = kind; recentN++; flashAt = System.currentTimeMillis(); invalidate();
    }

    void build() {
        rows = new ArrayList<>();
        if (page == 0) {
            rows.add(keys("qwertyuiop")); rows.add(keys("asdfghjkl"));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("\u21e7", SHIFT, 1.5f)); r3.addAll(keys("zxcvbnm")); r3.add(new Key("\u232b", DEL, 1.5f)); rows.add(r3);
        } else if (page == 1) {
            rows.add(keys("1234567890")); rows.add(keys("@#\u20b9_&-+()/"));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("=\\<", MORE, 1.5f)); r3.addAll(keys("*\"':;!?")); r3.add(new Key("\u232b", DEL, 1.5f)); rows.add(r3);
        } else {
            rows.add(keys("~`|\u2022\u221a\u03c0\u00f7\u00d7\u00b6\u0394")); rows.add(keys("$\u20ac\u00a3\u00a5^\u00b0={}%"));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("?123", SYM, 1.5f)); r3.addAll(keys("\\[]<>\u2026\u00a9")); r3.add(new Key("\u232b", DEL, 1.5f)); rows.add(r3);
        }
        List<Key> r4 = new ArrayList<>();
        r4.add(new Key(page == 0 ? "?123" : "ABC", page == 0 ? SYM : ABC, 1.5f));
        if (showGlobe) r4.add(new Key("\ud83c\udf10", GLOBE, 1f));
        r4.add(new Key(",", ',', 1f)); r4.add(new Key("", SPACE, showGlobe ? 4f : 5f)); r4.add(new Key(".", '.', 1f)); r4.add(new Key("\u23ce", ENTER, 1.5f));
        rows.add(r4);
        strip.clear();
        strip.add(new Key("\u25b6  Play", PLAY, 1.2f)); strip.add(new Key("Send as song", SEND, 1.6f)); strip.add(new Key("style", STYLE, 1.4f)); strip.add(new Key("mute", MUTE, .8f)); strip.add(new Key("\u2699", GEAR, .6f));
    }
    List<Key> keys(String s) { List<Key> l = new ArrayList<>(); for (int cp : s.codePoints().toArray()) { String c = new String(Character.toChars(cp)); l.add(new Key(c, cp, 1f)); } return l; }

    @Override protected void onMeasure(int wm, int hm) {
        int w = MeasureSpec.getSize(wm);
        keyH = 52 * dp * heightPct / 100f;
        int h = (int) (34 * dp + 26 * dp + keyH * 4 + 8 * dp);
        setMeasuredDimension(w, h);
    }

    void layout() {
        float W = getWidth(), pad = 3 * dp, top = 60 * dp;
        float x = 4 * dp, sw = (W - 8 * dp) / 5.6f;
        for (Key k : strip) { k.r.set(x + 2 * dp, 30 * dp, x + k.w * sw - 2 * dp, 56 * dp); x += k.w * sw; }
        for (int ri = 0; ri < rows.size(); ri++) {
            List<Key> row = rows.get(ri); float units = 0; for (Key k : row) units += k.w;
            float unit = W / Math.max(10f, units), rowW = unit * units; x = (W - rowW) / 2;
            float y = top + ri * keyH;
            for (Key k : row) { k.r.set(x + pad, y + pad, x + k.w * unit - pad, y + keyH - pad); x += k.w * unit; }
        }
    }

    @Override protected void onDraw(Canvas c) {
        layout();
        int bg = dark ? 0xff101218 : 0xffe9ebf0, key = dark ? 0xff262a36 : 0xffffffff, key2 = dark ? 0xff1b1e28 : 0xffd5d9e2, fg = dark ? 0xffe9ecf5 : 0xff1c1f27, dim = dark ? 0x99e9ecf5 : 0x991c1f27;
        c.drawColor(bg);
        // note strip
        float W = getWidth(), sy = 4 * dp, sh = 22 * dp;
        if (quiet) { txtP.setColor(dim); txtP.setTextSize(12 * dp); c.drawText("Quiet in password fields", W / 2, sy + 15 * dp, txtP); }
        else if (recentN == 0) { txtP.setColor(dim); txtP.setTextSize(12 * dp); c.drawText(muted ? "Notes are muted" : "Every key plays a note", W / 2, sy + 15 * dp, txtP); }
        else {
            int lo = 127, hi = 0; for (int i = 0; i < recentN; i++) { lo = Math.min(lo, recentM[i]); hi = Math.max(hi, recentM[i]); }
            lo -= 2; hi += 2; float bw = W / 40f;
            for (int i = 0; i < recentN; i++) {
                float px = W - (recentN - i) * bw, py = sy + sh - (recentM[i] - lo) / (float) (hi - lo) * sh;
                noteP.setColor(colour(recentK[i], i == recentN - 1 && System.currentTimeMillis() - flashAt < 300));
                c.drawRoundRect(px + 1 * dp, py - 2.5f * dp, px + bw - 1 * dp, py + 2.5f * dp, 2.5f * dp, 2.5f * dp, noteP);
            }
        }
        for (Key k : strip) {
            boolean on = down.indexOfValue(k) >= 0 || (k.code == MUTE && muted);
            stripP.setColor(on ? (dark ? 0xff3a3f55 : 0xffc6ccda) : key2); c.drawRoundRect(k.r, 13 * dp, 13 * dp, stripP);
            String l = k.code == STYLE ? styleName : k.code == MUTE ? (muted ? "muted" : "sound") : k.label;
            txtP.setColor(k.code == PLAY || k.code == SEND ? 0xffffb35c : fg); txtP.setTextSize(12.5f * dp);
            c.drawText(l, k.r.centerX(), k.r.centerY() + 4.5f * dp, txtP);
        }
        for (List<Key> row : rows) for (Key k : row) {
            boolean special = k.code < 0 && k.code != SPACE;
            keyP.setColor(down.indexOfValue(k) >= 0 ? (dark ? 0xff3d4357 : 0xffc6ccda) : special ? key2 : key);
            if (k.code == SHIFT && shift > 0) keyP.setColor(shift == 2 ? 0xffffb35c : (dark ? 0xff4a5068 : 0xffb9c0d0));
            c.drawRoundRect(k.r, 7 * dp, 7 * dp, keyP);
            String l = k.label; if (page == 0 && k.code > 0 && shift > 0) l = l.toUpperCase();
            if (k.code == SPACE) l = styleName.isEmpty() ? "Keysong" : "Keysong \u00b7 " + styleName;
            txtP.setColor(k.code == SPACE ? dim : (k.code == SHIFT && shift == 2 ? 0xff101218 : fg));
            txtP.setTextSize((k.code > 0 && k.label.length() == 1 ? 21 : 14) * dp * Math.min(1f, Math.max(.8f, heightPct / 100f)));
            c.drawText(l, k.r.centerX(), k.r.centerY() + txtP.getTextSize() * .35f, txtP);
        }
        if (System.currentTimeMillis() - flashAt < 320) postInvalidateDelayed(40);
    }
    int colour(char kind, boolean flash) {
        int hue; switch (kind) { case 'v': hue = 300; break; case 'c': hue = 190; break; case 'e': hue = 50; break; case 'b': hue = 20; break; case 'a': hue = 120; break; case 'n': hue = 260; break; default: hue = 0; }
        float[] hsv = {hue, kind == 'x' ? 0 : .65f, flash ? 1f : .9f}; int a = flash ? 255 : 210;
        return android.graphics.Color.HSVToColor(a, hsv);
    }

    Key at(float x, float y) {
        Key best = null; float bd = Float.MAX_VALUE;
        if (y < 58 * dp) { for (Key k : strip) if (k.r.contains(x, y)) return k; return null; }
        for (List<Key> row : rows) for (Key k : row) { float dx = Math.max(0, Math.max(k.r.left - x, x - k.r.right)), dy = Math.max(0, Math.max(k.r.top - y, y - k.r.bottom)), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k; } }
        return bd < (12 * dp) * (12 * dp) ? best : null;
    }

    final Runnable repeat = new Runnable() { public void run() { if (down.indexOfValue(delKey()) >= 0) { ls.onDelete(); h.postDelayed(this, 55); } } };
    Key delKey() { for (List<Key> row : rows) for (Key k : row) if (k.code == DEL) return k; return null; }

    @Override public boolean onTouchEvent(MotionEvent e) {
        int a = e.getActionMasked(), idx = e.getActionIndex(), id = e.getPointerId(idx);
        if (a == MotionEvent.ACTION_DOWN || a == MotionEvent.ACTION_POINTER_DOWN) {
            Key k = at(e.getX(idx), e.getY(idx)); if (k == null) return true;
            down.put(id, k); if (haptics) performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            if (k.code == DEL) { ls.onDelete(); h.removeCallbacks(repeat); h.postDelayed(repeat, 420); }
            else if (k.code > 0 || k.code == SPACE) press(k); // characters act on touch down, for speed
            invalidate();
        } else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_POINTER_UP) {
            Key k = down.get(id); down.remove(id);
            if (k != null && k.code < 0 && k.code != DEL && k.code != SPACE) press(k);
            if (down.size() == 0) h.removeCallbacks(repeat);
            invalidate();
        } else if (a == MotionEvent.ACTION_CANCEL) { down.clear(); h.removeCallbacks(repeat); invalidate(); }
        return true;
    }

    void press(Key k) {
        switch (k.code) {
            case SHIFT: { long now = System.currentTimeMillis(); setShift(shift == 0 ? 1 : (shift == 1 && now - lastShift < 350) ? 2 : 0); lastShift = now; break; }
            case SYM: setPage(1); break; case ABC: setPage(0); break; case MORE: setPage(2); break;
            case ENTER: ls.onEnter(); break; case GLOBE: ls.onSwitch(); break; case SPACE: ls.onText(" "); break;
            case PLAY: ls.onPlayMessage(); break; case SEND: ls.onSendSong(); break; case STYLE: ls.onCycleStyle(); break; case MUTE: ls.onToggleMute(); break; case GEAR: ls.onSettings(); break;
            default: {
                String s = new String(Character.toChars(k.code));
                if (page == 0 && shift > 0) s = s.toUpperCase();
                ls.onText(s);
                if (shift == 1) setShift(0);
            }
        }
    }
}
