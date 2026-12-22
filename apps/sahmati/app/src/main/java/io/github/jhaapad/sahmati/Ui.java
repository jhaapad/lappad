package io.github.jhaapad.sahmati;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Small helpers for building screens in code, in the lappad look. */
final class Ui {
    final Activity a; final float dp; final int bg, panel, ink, dim, hot;
    Ui(Activity a, int bg, int panel, int hot) { this.a = a; dp = a.getResources().getDisplayMetrics().density; this.bg = bg; this.panel = panel; this.hot = hot; ink = 0xffffffff; dim = 0xffa8a29c; }
    int px(float v) { return (int) (v * dp); }
    TextView text(String s, float size, int color) { TextView t = new TextView(a); t.setText(s); t.setTextSize(size); t.setTextColor(color); t.setLineSpacing(0, 1.15f); return t; }
    TextView bold(String s, float size, int color) { TextView t = text(s, size, color); t.setTypeface(Typeface.DEFAULT_BOLD); return t; }
    GradientDrawable round(int color, float r) { GradientDrawable g = new GradientDrawable(); g.setColor(color); g.setCornerRadius(r * dp); return g; }
    TextView button(String s, int fill, int color) { TextView b = bold(s, 16, color); b.setGravity(Gravity.CENTER); b.setBackground(round(fill, 26)); b.setPadding(px(16), px(12), px(16), px(12)); b.setClickable(true); b.setFocusable(true); return b; }
    TextView chip(String s) { TextView b = text(s, 15, ink); b.setGravity(Gravity.CENTER); GradientDrawable g = round(panel, 22); g.setStroke(px(1), 0x33ffffff); b.setBackground(g); b.setPadding(px(14), px(9), px(14), px(9)); b.setClickable(true); b.setFocusable(true); return b; }
    void on(TextView chip, boolean on) { GradientDrawable g = round(panel, 22); g.setStroke(px(on ? 2 : 1), on ? hot : 0x33ffffff); chip.setBackground(g); chip.setTextColor(on ? hot : ink); }
    LinearLayout col() { LinearLayout l = new LinearLayout(a); l.setOrientation(LinearLayout.VERTICAL); return l; }
    LinearLayout row() { LinearLayout l = new LinearLayout(a); l.setOrientation(LinearLayout.HORIZONTAL); l.setGravity(Gravity.CENTER_VERTICAL); return l; }
    LinearLayout card() { LinearLayout l = col(); l.setBackground(round(panel, 18)); l.setPadding(px(16), px(14), px(16), px(14)); return l; }
    LinearLayout.LayoutParams lp(int w, int h, float weight, int top) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w, h, weight); p.topMargin = px(top); return p; }
    LinearLayout.LayoutParams gap(int left) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2, -2); p.leftMargin = px(left); return p; }
    EditText field(String hint, boolean number) { EditText e = new EditText(a); e.setHint(hint); e.setTextColor(ink); e.setHintTextColor(0xff77716b); e.setTextSize(16); e.setBackground(round(panel, 14)); e.setPadding(px(12), px(10), px(12), px(10)); if (number) e.setInputType(InputType.TYPE_CLASS_NUMBER); return e; }
    void add(LinearLayout parent, View v, int top) { parent.addView(v, lp(-1, -2, 0, top)); }
    static int mix(int a, int b, float t) { int ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255; return Color.rgb((int) (ar + (br - ar) * t), (int) (ag + (bg - ag) * t), (int) (ab + (bb - ab) * t)); }
}
