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
import java.util.List;

/** The keyboard, drawn by hand: a slim toolbar with the tune on it, then a standard layout of keys. */
public final class KeyboardView extends View {
    public interface Listener {
        void onText(String s); void onDelete(); void onEnter(); void onSwitch(); void onSettings();
        void onPlayMessage(); void onSendSong(); void onCycleStyle(); void onToggleMute();
    }
    static final int SHIFT = -1, DEL = -2, ENTER = -3, SYM = -4, ABC = -5, GLOBE = -6, SPACE = -7, MORE = -8;
    static final int PLAY = -20, SEND = -21, STYLE = -22, MUTE = -23, GEAR = -24;

    static final class Key { final String label; final int code; final float w; final RectF r = new RectF(); int glow; long glowAt; Key(String l, int c, float w) { label = l; code = c; this.w = w; } }

    final Listener ls; final float dp; final Handler h = new Handler(Looper.getMainLooper());
    final Paint keyP = new Paint(Paint.ANTI_ALIAS_FLAG), txtP = new Paint(Paint.ANTI_ALIAS_FLAG), noteP = new Paint(Paint.ANTI_ALIAS_FLAG), icoP = new Paint(Paint.ANTI_ALIAS_FLAG);
    List<List<Key>> rows = new ArrayList<>(); final List<Key> bar = new ArrayList<>();
    int page = 0; // 0 letters, 1 symbols, 2 more symbols
    int shift = 0; // 0 off, 1 once, 2 locked
    long lastShift; boolean showGlobe = true, quiet = false, muted = false, playing = false; String styleName = "", hint = null;
    float keyH, barH, insetB, insetL, insetR; final SparseArray<Key> down = new SparseArray<>();
    final int[] recentM = new int[48]; final char[] recentK = new char[48]; int recentN = 0; long flashAt = 0;
    public boolean haptics = true; public int heightPct = 100; public boolean dark = true;
    String enterLabel = null;

    public KeyboardView(Context c, Listener l) {
        super(c); ls = l; dp = c.getResources().getDisplayMetrics().density;
        txtP.setTextAlign(Paint.Align.CENTER); txtP.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        icoP.setStyle(Paint.Style.STROKE); icoP.setStrokeCap(Paint.Cap.ROUND); icoP.setStrokeJoin(Paint.Join.ROUND);
        build();
    }

    // ---- keep clear of the phone's navigation bar ----
    @Override public WindowInsets onApplyWindowInsets(WindowInsets in) {
        float b, l, r;
        if (Build.VERSION.SDK_INT >= 30) {
            android.graphics.Insets n = in.getInsets(WindowInsets.Type.navigationBars() | WindowInsets.Type.tappableElement());
            b = n.bottom; l = n.left; r = n.right;
        } else { b = in.getSystemWindowInsetBottom(); l = in.getSystemWindowInsetLeft(); r = in.getSystemWindowInsetRight(); }
        if (b != insetB || l != insetL || r != insetR) { insetB = b; insetL = l; insetR = r; requestLayout(); invalidate(); }
        return in;
    }
    @Override protected void onAttachedToWindow() { super.onAttachedToWindow(); requestApplyInsets(); }

    public void setPage(int p) { page = p; build(); requestLayout(); invalidate(); }
    public void setShift(int s) { shift = s; build(); invalidate(); }
    public void setQuiet(boolean q) { quiet = q; invalidate(); }
    public void setMuted(boolean m) { muted = m; invalidate(); }
    public void setPlaying(boolean p) { if (p != playing) { playing = p; invalidate(); } }
    public void setHint(String s) { if (s == null ? hint != null : !s.equals(hint)) { hint = s; invalidate(); } }
    public void setStyleName(String s) { styleName = s; invalidate(); }
    public void setEnterLabel(String s) { enterLabel = s; invalidate(); }
    public void setShowGlobe(boolean g) { if (g != showGlobe) { showGlobe = g; build(); invalidate(); } }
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
            rows.add(keys("qwertyuiop")); rows.add(keys("asdfghjkl"));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("", SHIFT, 1.5f)); r3.addAll(keys("zxcvbnm")); r3.add(new Key("", DEL, 1.5f)); rows.add(r3);
        } else if (page == 1) {
            rows.add(keys("1234567890")); rows.add(keys("@#\u20b9_&-+()/"));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("=\\<", MORE, 1.5f)); r3.addAll(keys("*\"':;!?")); r3.add(new Key("", DEL, 1.5f)); rows.add(r3);
        } else {
            rows.add(keys("~`|\u2022\u221a\u03c0\u00f7\u00d7\u00b6\u0394")); rows.add(keys("$\u20ac\u00a3\u00a5^\u00b0={}%"));
            List<Key> r3 = new ArrayList<>(); r3.add(new Key("?123", SYM, 1.5f)); r3.addAll(keys("\\[]<>\u2026\u00a9")); r3.add(new Key("", DEL, 1.5f)); rows.add(r3);
        }
        List<Key> r4 = new ArrayList<>();
        r4.add(new Key(page == 0 ? "?123" : "ABC", page == 0 ? SYM : ABC, 1.5f));
        r4.add(new Key(",", ',', 1f));
        if (showGlobe) r4.add(new Key("", GLOBE, 1f));
        r4.add(new Key("", SPACE, showGlobe ? 4f : 5f)); r4.add(new Key(".", '.', 1f)); r4.add(new Key("", ENTER, 1.5f));
        rows.add(r4);
        bar.clear();
        bar.add(new Key("", PLAY, 1f)); bar.add(new Key("Send as song", SEND, 2.6f)); bar.add(new Key("", STYLE, 2.6f)); bar.add(new Key("", MUTE, 1f)); bar.add(new Key("", GEAR, 1f));
    }
    List<Key> keys(String s) { List<Key> l = new ArrayList<>(); for (int cp : s.codePoints().toArray()) { String c = new String(Character.toChars(cp)); l.add(new Key(c, cp, 1f)); } return l; }

    @Override protected void onMeasure(int wm, int hm) {
        int w = MeasureSpec.getSize(wm);
        keyH = 54 * dp * heightPct / 100f; barH = 44 * dp;
        int hh = (int) (barH + keyH * 4 + 6 * dp + insetB);
        setMeasuredDimension(w, hh);
    }

    void layout() {
        float W = getWidth() - insetL - insetR, x0 = insetL, gx = 3 * dp, gy = 4.5f * dp, top = barH;
        // toolbar: play, send, gap with the tune, style, mute, gear
        float bh = 32 * dp, by = (barH - bh) / 2, iw = 40 * dp;
        bar.get(0).r.set(x0 + 6 * dp, by, x0 + 6 * dp + iw, by + bh);
        float sendW = Math.min(118 * dp, W * .3f);
        bar.get(1).r.set(bar.get(0).r.right + 4 * dp, by, bar.get(0).r.right + 4 * dp + sendW, by + bh);
        float right = x0 + W - 6 * dp;
        bar.get(4).r.set(right - iw, by, right, by + bh);
        bar.get(3).r.set(right - 2 * iw - 2 * dp, by, right - iw - 2 * dp, by + bh);
        float styleW = Math.min(104 * dp, W * .26f);
        bar.get(2).r.set(bar.get(3).r.left - 4 * dp - styleW, by, bar.get(3).r.left - 4 * dp, by + bh);
        for (int ri = 0; ri < rows.size(); ri++) {
            List<Key> row = rows.get(ri); float units = 0; for (Key k : row) units += k.w;
            float unit = (W - 4 * dp) / Math.max(10f, units), rowW = unit * units, x = x0 + (W - rowW) / 2;
            float y = top + ri * keyH;
            for (Key k : row) { k.r.set(x + gx, y + gy, x + k.w * unit - gx, y + keyH - gy); x += k.w * unit; }
        }
    }

    @Override protected void onDraw(Canvas c) {
        layout();
        long now = System.currentTimeMillis();
        int bg = dark ? 0xff16171b : 0xffe6e8ec, key = dark ? 0xff2d2f36 : 0xffffffff, key2 = dark ? 0xff22242a : 0xffcfd3da, fg = dark ? 0xffeceef3 : 0xff1c1f27, dim = dark ? 0x80eceef3 : 0x801c1f27, accent = 0xffffb35c, shadow = dark ? 0xff0c0d10 : 0xffb9bec7;
        c.drawColor(bg);
        Key pl = bar.get(0), se = bar.get(1), st = bar.get(2), mu = bar.get(3), ge = bar.get(4);
        // the tune, between Send and the style chip
        float tl = se.r.right + 8 * dp, tr = st.r.left - 8 * dp, ty = 9 * dp, th = barH - 18 * dp;
        if (hint != null) { txtP.setColor(accent); txtP.setTextSize(11.5f * dp); drawFit(c, hint, (tl + tr) / 2, barH / 2 + 4 * dp, tr - tl); }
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
        // toolbar buttons
        for (Key k : bar) {
            boolean on = down.indexOfValue(k) >= 0;
            if (k.code == SEND || k.code == STYLE || on) { keyP.setColor(on ? (dark ? 0xff3a3d47 : 0xffc3c8d1) : key2); c.drawRoundRect(k.r, 16 * dp, 16 * dp, keyP); }
        }
        icoP.setStrokeWidth(1.8f * dp);
        // play or stop
        { float cx = pl.r.centerX(), cy = pl.r.centerY(), s = 7 * dp; noteP.setColor(accent); c.drawCircle(cx, cy, 14 * dp, noteP); noteP.setColor(0xff16171b);
          if (playing) c.drawRect(cx - s * .62f, cy - s * .62f, cx + s * .62f, cy + s * .62f, noteP);
          else { Path p = new Path(); p.moveTo(cx - s * .5f, cy - s * .75f); p.lineTo(cx + s * .85f, cy); p.lineTo(cx - s * .5f, cy + s * .75f); p.close(); c.drawPath(p, noteP); } }
        txtP.setColor(accent); txtP.setTextSize(12.5f * dp); c.drawText(se.label, se.r.centerX(), se.r.centerY() + 4.3f * dp, txtP);
        txtP.setColor(fg); drawFit(c, styleName, st.r.centerX(), st.r.centerY() + 4.3f * dp, st.r.width() - 12 * dp);
        speaker(c, mu.r.centerX(), mu.r.centerY(), muted ? dim : fg, muted);
        gear(c, ge.r.centerX(), ge.r.centerY(), fg, bg);
        // keys
        for (List<Key> row : rows) for (Key k : row) {
            boolean special = k.code < 0 && k.code != SPACE, pressed = down.indexOfValue(k) >= 0;
            int col = special ? key2 : key;
            if (k.code == ENTER) col = accent;
            if (k.code == SHIFT && shift > 0) col = shift == 2 ? accent : (dark ? 0xff474b58 : 0xffb5bccb);
            if (pressed) col = k.code == ENTER ? 0xffe89a45 : (dark ? 0xff42454f : 0xffc3c8d1);
            float age = (now - k.glowAt) / 260f;
            if (age < 1 && k.glow != 0) col = blend(k.glow, col, Math.max(0, age));
            keyP.setColor(shadow); c.drawRoundRect(k.r.left, k.r.top + 1.2f * dp, k.r.right, k.r.bottom + 1.2f * dp, 6 * dp, 6 * dp, keyP);
            keyP.setColor(col); c.drawRoundRect(k.r, 6 * dp, 6 * dp, keyP);
            int ink = (k.code == ENTER || (k.code == SHIFT && shift == 2)) ? 0xff16171b : fg;
            float cx = k.r.centerX(), cy = k.r.centerY();
            switch (k.code) {
                case SHIFT: arrowUp(c, cx, cy, ink, shift > 0); break;
                case DEL: backspace(c, cx, cy, ink); break;
                case ENTER: if (enterLabel != null) { txtP.setColor(ink); txtP.setTextSize(14 * dp); drawFit(c, enterLabel, cx, cy + 5 * dp, k.r.width() - 8 * dp); } else enter(c, cx, cy, ink); break;
                case GLOBE: globe(c, cx, cy, fg); break;
                case SPACE: txtP.setColor(dim); txtP.setTextSize(12.5f * dp); c.drawText("Keysong", cx, cy + 4.5f * dp, txtP); break;
                default: {
                    String l = k.label; if (page == 0 && k.code > 0 && shift > 0) l = l.toUpperCase();
                    txtP.setColor(ink);
                    txtP.setTextSize((k.code > 0 && k.label.length() == 1 ? 22 : 14.5f) * dp * Math.min(1f, Math.max(.85f, heightPct / 100f)));
                    c.drawText(l, cx, cy + txtP.getTextSize() * .36f, txtP);
                }
            }
        }
        boolean anim = now - flashAt < 320;
        if (anim) postInvalidateDelayed(30);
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

    // ---- small line icons, so the keys look the same on every phone ----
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
        if (y < barH) { for (Key k : bar) if (k.r.contains(x, y) || (k.r.left - 4 * dp < x && x < k.r.right + 4 * dp && y < barH)) return k; return null; }
        Key best = null; float bd = Float.MAX_VALUE;
        for (List<Key> row : rows) for (Key k : row) { float dx = Math.max(0, Math.max(k.r.left - x, x - k.r.right)), dy = Math.max(0, Math.max(k.r.top - y, y - k.r.bottom)), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k; } }
        return bd < (14 * dp) * (14 * dp) ? best : null;
    }

    final Runnable repeat = new Runnable() { public void run() { if (down.indexOfValue(delKey()) >= 0) { ls.onDelete(); h.postDelayed(this, 55); } } };
    Key delKey() { for (List<Key> row : rows) for (Key k : row) if (k.code == DEL) return k; return null; }

    @Override public boolean onTouchEvent(MotionEvent e) {
        int a = e.getActionMasked(), idx = e.getActionIndex(), id = e.getPointerId(idx);
        if (a == MotionEvent.ACTION_DOWN || a == MotionEvent.ACTION_POINTER_DOWN) {
            Key k = at(e.getX(idx), e.getY(idx)); if (k == null) return true;
            down.put(id, k); if (haptics) performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            // characters, space, delete and enter act the moment the finger lands, so the note is instant
            if (k.code == DEL) { ls.onDelete(); h.removeCallbacks(repeat); h.postDelayed(repeat, 420); }
            else if (k.code > 0 || k.code == SPACE || k.code == ENTER) press(k);
            invalidate();
        } else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_POINTER_UP) {
            Key k = down.get(id); down.remove(id);
            if (k != null && k.code < 0 && k.code != DEL && k.code != SPACE && k.code != ENTER) press(k);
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
