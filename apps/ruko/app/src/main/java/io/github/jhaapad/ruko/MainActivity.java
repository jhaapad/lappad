package io.github.jhaapad.ruko;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.Editable;
import android.text.Spannable;
import android.text.SpannableString;
import android.text.TextWatcher;
import android.text.style.BackgroundColorSpan;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.Locale;

/** Ruko: share a message to it, or paste one, and it points out the signs of a scam or a misleading forward. */
public final class MainActivity extends Activity {
    SharedPreferences sp; float dp; boolean hi; LinearLayout box, out; EditText input; TextView langBtn;
    final android.os.Handler h = new android.os.Handler(android.os.Looper.getMainLooper());

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        sp = getSharedPreferences("ruko", MODE_PRIVATE); dp = getResources().getDisplayMetrics().density;
        hi = sp.getBoolean("hi", Locale.getDefault().getLanguage().equals("hi"));
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(0xff14110f); sv.setFitsSystemWindows(true);
        box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); int p = (int) (18 * dp); box.setPadding(p, p, p, p * 2);
        sv.addView(box); setContentView(sv);

        LinearLayout top = new LinearLayout(this); top.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = text("Ruko", 34, Color.WHITE); title.setTypeface(Typeface.DEFAULT_BOLD); top.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        langBtn = pill(""); langBtn.setOnClickListener(v -> { hi = !hi; sp.edit().putBoolean("hi", hi).apply(); refresh(); }); top.addView(langBtn);
        box.addView(top);
        box.addView(tagline = text("", 16, 0xffc9c2bb));

        input = new EditText(this); input.setTextColor(Color.WHITE); input.setHintTextColor(0xff7d756e); input.setTextSize(17); input.setMinLines(4); input.setGravity(Gravity.TOP);
        GradientDrawable g = new GradientDrawable(); g.setColor(0xff221d19); g.setCornerRadius(16 * dp); input.setBackground(g); int ip = (int) (12 * dp); input.setPadding(ip, ip, ip, ip);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2); lp.topMargin = (int) (12 * dp); box.addView(input, lp);
        input.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int a, int c, int d) { } public void onTextChanged(CharSequence s, int a, int c, int d) { }
            public void afterTextChanged(Editable e) { h.removeCallbacks(run); h.postDelayed(run, 350); }
        });
        LinearLayout row = new LinearLayout(this); row.setPadding(0, (int) (10 * dp), 0, 0);
        pasteBtn = button("", 0xffff5a4f, Color.WHITE); pasteBtn.setOnClickListener(v -> paste()); row.addView(pasteBtn, new LinearLayout.LayoutParams(0, (int) (50 * dp), 1));
        clearBtn = button("", 0xff2c2622, Color.WHITE); clearBtn.setOnClickListener(v -> { input.setText(""); hideKeys(); }); LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(-2, (int) (50 * dp)); cl.leftMargin = (int) (8 * dp); row.addView(clearBtn, cl);
        box.addView(row);
        out = new LinearLayout(this); out.setOrientation(LinearLayout.VERTICAL); box.addView(out);
        take(getIntent());
        refresh();
    }
    TextView tagline; Button pasteBtn, clearBtn;
    final Runnable run = this::show;

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); take(i); show(); }
    void take(Intent i) {
        if (i == null) return; CharSequence t = null;
        if (Intent.ACTION_SEND.equals(i.getAction())) { t = i.getCharSequenceExtra(Intent.EXTRA_TEXT); if (t == null) t = i.getStringExtra(Intent.EXTRA_SUBJECT); }
        else if (Intent.ACTION_PROCESS_TEXT.equals(i.getAction())) t = i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
        if (t != null) input.setText(t);
    }
    void paste() {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData c = cm == null ? null : cm.getPrimaryClip();
        if (c == null || c.getItemCount() == 0) { toast(hi ? "कॉपी किया हुआ कोई मैसेज नहीं मिला" : "Nothing copied yet"); return; }
        CharSequence t = c.getItemAt(0).coerceToText(this); input.setText(t); hideKeys();
    }
    void hideKeys() { InputMethodManager im = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE); if (im != null) im.hideSoftInputFromWindow(input.getWindowToken(), 0); }
    void refresh() {
        langBtn.setText(hi ? "English" : "हिंदी");
        tagline.setText(hi ? "किसी मैसेज को आगे भेजने, उस पर क्लिक करने या पैसे देने से पहले रुकें। मैसेज यहाँ शेयर करें या पेस्ट करें, और Ruko ठगी या भ्रामक फ़ॉरवर्ड के निशान दिखाएगा। कुछ भी फ़ोन से बाहर नहीं जाता।"
            : "Stop before you forward, click or pay. Share or paste a message here and Ruko shows the signs of a scam or a misleading forward. Nothing leaves your phone.");
        input.setHint(hi ? "मैसेज यहाँ पेस्ट करें, या किसी ऐप से Share करके Ruko चुनें" : "Paste a message here, or use Share in any app and pick Ruko");
        pasteBtn.setText(hi ? "कॉपी किया मैसेज जाँचें" : "Check what I copied"); clearBtn.setText(hi ? "मिटाएँ" : "Clear");
        show();
    }

    void show() {
        out.removeAllViews();
        String t = input.getText().toString(); if (t.trim().isEmpty()) { howTo(); return; }
        Checker.Result r = Checker.check(t);
        int col; String head, sub;
        switch (r.verdict) {
            case 2: col = 0xffff5a4f; head = hi ? "यह ठगी लगती है" : "This looks like a scam"; sub = hi ? "जवाब न दें, कॉल न करें, पैसे न भेजें, लिंक न खोलें और कोई कोड न बताएँ।" : "Do not reply, call, pay, open the link or share any code."; break;
            case 3: col = 0xffffa23a; head = hi ? "यह भ्रामक फ़ॉरवर्ड लगता है" : "This looks like a misleading forward"; sub = hi ? "जाँचे बिना आगे न भेजें।" : "Please do not forward it until it is checked."; break;
            case 1: col = 0xffffd166; head = hi ? "सावधान रहें" : "Be careful"; sub = hi ? "कुछ निशान ठगी या ग़लत ख़बर जैसे हैं। भरोसा करने से पहले किसी से पूछ लें।" : "Some signs look like a scam or a false story. Ask someone before you trust it."; break;
            default: col = 0xff68e1a0; head = hi ? "आम चेतावनी के निशान नहीं मिले" : "No common warning signs"; sub = hi ? "इसका मतलब यह नहीं कि यह सच या सुरक्षित है। Ruko सिर्फ़ शब्द पढ़ता है।" : "That does not prove it is true or safe. Ruko only reads the words.";
        }
        LinearLayout card = card(col); TextView ht = text(head, 24, 0xff14110f); ht.setTypeface(Typeface.DEFAULT_BOLD); card.addView(ht); card.addView(text(sub, 16, 0xff14110f)); out.addView(card);

        if (!r.flags.isEmpty()) {
            out.addView(heading(hi ? "क्या दिखा" : "What it noticed"));
            for (Checker.Flag f : r.flags) {
                LinearLayout c = card(0xff221d19);
                if (!f.text.isEmpty()) { TextView q = text("\u201c" + f.text.trim() + "\u201d", 15, f.rule.kind == Checker.SCAM ? 0xffff8a80 : 0xffffc078); q.setTypeface(Typeface.DEFAULT_BOLD); c.addView(q); }
                c.addView(text(hi ? f.rule.hi : f.rule.en, 16, 0xffeae4de)); out.addView(c);
            }
        }
        if (!r.links.isEmpty()) {
            out.addView(heading(hi ? "लिंक" : "Links"));
            for (Checker.LinkInfo li : r.links) {
                LinearLayout c = card(0xff221d19); TextView u = text(li.host, 16, Color.WHITE); u.setTypeface(Typeface.MONOSPACE); c.addView(u);
                if (li.en.isEmpty()) c.addView(text(hi ? "इस पते में कोई आम ख़तरे का निशान नहीं दिखा। फिर भी सिर्फ़ उन्हीं लिंक को खोलें जिनकी आपको उम्मीद थी।" : "No common warning signs in this address. Still, only open links you were expecting.", 15, 0xffc9c2bb));
                for (String s : hi ? li.hi : li.en) c.addView(text("\u2022 " + s, 15, 0xffeae4de));
                out.addView(c);
            }
        }
        // the message with what it noticed marked
        if (!r.flags.isEmpty()) {
            out.addView(heading(hi ? "मैसेज" : "The message"));
            SpannableString ss = new SpannableString(t);
            for (Checker.Flag f : r.flags) if (f.end > f.start && f.end <= t.length()) ss.setSpan(new BackgroundColorSpan(f.rule.kind == Checker.SCAM ? 0x66ff5a4f : 0x66ffa23a), f.start, f.end, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
            TextView m = new TextView(this); m.setText(ss); m.setTextSize(16); m.setTextColor(0xffeae4de); m.setLineSpacing(0, 1.2f); LinearLayout c = card(0xff1c1815); c.addView(m); out.addView(c);
        }
        out.addView(heading(hi ? "अब क्या करें" : "What to do"));
        LinearLayout todo = card(0xff221d19);
        if (r.verdict == 2 || r.verdict == 1) todo.addView(text(hi ? "• किसी को ओटीपी, पिन या पासवर्ड न बताएँ।\n• बैंक या कंपनी से बात करनी हो तो उनके कार्ड या आधिकारिक वेबसाइट पर दिए नंबर पर ख़ुद फ़ोन करें, मैसेज वाले नंबर पर नहीं।\n• अगर पैसे चले गए हैं या कोड बता दिया है, तो तुरंत 1930 (साइबर अपराध हेल्पलाइन) पर कॉल करें या cybercrime.gov.in पर शिकायत करें, और अपने बैंक को बताएँ।"
            : "• Never share an OTP, PIN or password.\n• To reach your bank or a company, call the number on your card or their official website yourself, not the number in the message.\n• If money has gone or you shared a code, call 1930 (the national cyber crime helpline) or report at cybercrime.gov.in straight away, and tell your bank.", 15, 0xffeae4de));
        if (r.verdict == 3 || r.forward > 0) todo.addView(text(hi ? "• भेजने वाले से पूछें कि यह कहाँ से आया।\n• दावे को किसी फ़ैक्ट-चेक साइट या भरोसेमंद अख़बार में खोजें।\n• शक हो तो आगे न भेजें। ग़लत ख़बर रोकना भी मदद है।"
            : "• Ask the sender where it came from.\n• Search the claim on a fact-check site or a trusted newspaper.\n• When in doubt, do not forward. Stopping a false story helps too.", 15, 0xffeae4de));
        if (r.verdict == 0) todo.addView(text(hi ? "• फिर भी, अनजान लोगों के लिंक और पैसे माँगने वाले मैसेज से सावधान रहें।" : "• Still be careful with links and money requests from people you do not know.", 15, 0xffeae4de));
        out.addView(todo);
        // send a kind reply to whoever forwarded it
        Button share = button(hi ? "भेजने वाले को बताएँ" : "Tell the person who sent it", 0xff2c2622, Color.WHITE);
        final int v = r.verdict;
        share.setOnClickListener(x -> {
            String msg = v == 2 ? (hi ? "मैंने यह मैसेज जाँचा। इसमें ठगी के निशान हैं, कृपया इस पर कोई क़दम न उठाएँ और किसी को कोड न बताएँ।" : "I checked this message. It has the signs of a scam, so please don't act on it or share any code.")
                : v == 3 ? (hi ? "मैंने यह मैसेज जाँचा। इसमें भ्रामक फ़ॉरवर्ड के निशान हैं, इसलिए आगे भेजने से पहले जाँच लेना अच्छा होगा।" : "I checked this message. It has the signs of a misleading forward, so it may be worth checking before sharing it on.")
                : (hi ? "मैंने यह मैसेज जाँचा। इसमें कुछ बातें सावधानी वाली हैं।" : "I checked this message. A few things in it call for care.");
            Intent s = new Intent(Intent.ACTION_SEND); s.setType("text/plain"); s.putExtra(Intent.EXTRA_TEXT, msg); startActivity(Intent.createChooser(s, hi ? "किसे भेजें" : "Send to"));
        });
        if (v != 0) { LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(-1, (int) (50 * dp)); sl.topMargin = (int) (12 * dp); out.addView(share, sl); }
        out.addView(text(hi ? "Ruko शब्दों के आम नियमों से जाँचता है, ख़बर की सच्चाई नहीं। इसमें इंटरनेट की अनुमति नहीं है।" : "Ruko checks words against common patterns, not whether a story is true. It has no internet permission.", 12, 0xff7d756e));
    }
    void howTo() {
        out.addView(heading(hi ? "कैसे इस्तेमाल करें" : "How to use it"));
        LinearLayout c = card(0xff221d19);
        c.addView(text(hi ? "1. WhatsApp या SMS में मैसेज को देर तक दबाएँ।\n2. Share या ⋮ में जाकर Ruko चुनें।\nया मैसेज कॉपी करके यहाँ \"कॉपी किया मैसेज जाँचें\" दबाएँ।\nकिसी भी ऐप में शब्द चुनकर मेन्यू से \"Check with Ruko\" भी चुन सकते हैं।"
            : "1. Long-press the message in WhatsApp or Messages.\n2. Tap Share, or ⋮, and pick Ruko.\nOr copy it and tap \"Check what I copied\" here.\nYou can also select words in any app and pick \"Check with Ruko\" from the menu.", 16, 0xffeae4de));
        out.addView(c);
    }

    // ---------- small view helpers ----------
    TextView text(String s, int size, int col) { TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setTextColor(col); t.setLineSpacing(0, 1.18f); t.setPadding(0, (int) (4 * dp), 0, (int) (4 * dp)); return t; }
    TextView heading(String s) { TextView t = text(s.toUpperCase(Locale.ROOT), 13, 0xffff8a5c); t.setTypeface(Typeface.DEFAULT_BOLD); t.setLetterSpacing(.1f); t.setPadding(0, (int) (22 * dp), 0, (int) (4 * dp)); return t; }
    LinearLayout card(int col) { LinearLayout c = new LinearLayout(this); c.setOrientation(LinearLayout.VERTICAL); GradientDrawable g = new GradientDrawable(); g.setColor(col); g.setCornerRadius(18 * dp); c.setBackground(g); int p = (int) (14 * dp); c.setPadding(p, p, p, p); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2); lp.topMargin = (int) (10 * dp); c.setLayoutParams(lp); return c; }
    TextView pill(String s) { TextView t = text(s, 15, Color.WHITE); GradientDrawable g = new GradientDrawable(); g.setColor(0xff2c2622); g.setCornerRadius(20 * dp); t.setBackground(g); int p = (int) (14 * dp); t.setPadding(p, (int) (8 * dp), p, (int) (8 * dp)); return t; }
    Button button(String s, int bg, int fg) { Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setTextColor(fg); b.setTextSize(16); GradientDrawable g = new GradientDrawable(); g.setColor(bg); g.setCornerRadius(25 * dp); b.setBackground(g); return b; }
    void toast(String s) { android.widget.Toast.makeText(this, s, android.widget.Toast.LENGTH_SHORT).show(); }
}
