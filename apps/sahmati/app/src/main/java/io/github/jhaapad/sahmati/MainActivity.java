package io.github.jhaapad.sahmati;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.pdf.PdfDocument;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FileWriter;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Sahmati: take informed consent on a phone. The sheet is shown in large type and read aloud in Hindi or English;
 *  the person answers each statement, then signs with a finger or gives consent aloud with a witness. Each consent is saved as a PDF. */
public final class MainActivity extends Activity {
    static final int BG = 0xff10110e, PANEL = 0xff1c1e19, HOT = 0xffc6e37a;
    static final String INFO_EN = "My name is [your name]. I am a researcher at [institution]. I am doing a study on [topic].\n\nIf you agree, I will ask you some questions. It will take about [number] minutes. With your permission, I will record our conversation.\n\nTaking part is your choice. You can skip any question, and you can stop at any time without giving a reason. This will not affect you in any way.\n\nYour name will not appear in anything I write. What you say will be kept private and seen only by the research team.\n\nIf you have questions later, you can contact me on [phone].";
    static final String INFO_HI = "मेरा नाम [आपका नाम] है। मैं [संस्थान] में शोधकर्ता हूँ। मैं [विषय] पर एक अध्ययन कर रहा/रही हूँ।\n\nअगर आप राज़ी हैं, तो मैं आपसे कुछ सवाल पूछूँगा/पूछूँगी। इसमें लगभग [संख्या] मिनट लगेंगे। आपकी अनुमति से मैं हमारी बातचीत रिकॉर्ड करूँगा/करूँगी।\n\nभाग लेना आपकी मर्ज़ी है। आप किसी भी सवाल का जवाब छोड़ सकते हैं, और बिना कारण बताए कभी भी रुक सकते हैं। इससे आप पर कोई असर नहीं पड़ेगा।\n\nआपका नाम कहीं नहीं लिखा जाएगा। आपकी बातें निजी रखी जाएँगी और सिर्फ़ शोध दल देखेगा।\n\nबाद में कोई सवाल हो तो [फ़ोन] पर संपर्क करें।";
    static final String ST_EN = "I have understood what the study is about.\nI know I can stop at any time.\nI agree to the conversation being recorded.\nI agree that my words may be quoted without my name.\nI agree to take part.";
    static final String ST_HI = "मुझे समझ आ गया कि अध्ययन किस बारे में है।\nमैं जानता/जानती हूँ कि मैं कभी भी रुक सकता/सकती हूँ।\nमैं बातचीत की रिकॉर्डिंग के लिए राज़ी हूँ।\nमैं राज़ी हूँ कि मेरी बातें बिना नाम के लिखी जा सकती हैं।\nमैं भाग लेने के लिए राज़ी हूँ।";
    Ui u; SharedPreferences sp; TextToSpeech tts; boolean ttsReady; String mode = "home";
    // one consent being taken
    String pid, lang; List<String> stmts; Boolean[] ans; Pad pad; EditText witness; File voice; MediaRecorder mr; boolean oral; TextView recBtn;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); u = new Ui(this, BG, PANEL, HOT); sp = getSharedPreferences("sahmati", MODE_PRIVATE);
        tts = new TextToSpeech(this, s -> ttsReady = s == TextToSpeech.SUCCESS);
        home();
    }
    @Override protected void onDestroy() { super.onDestroy(); if (tts != null) tts.shutdown(); stopRec(); }
    @Override public void onBackPressed() { if (!mode.equals("home")) { tts.stop(); stopRec(); home(); } else super.onBackPressed(); }

    LinearLayout page(String title, String sub) {
        ScrollView sv = new ScrollView(this); sv.setBackgroundColor(BG); sv.setFitsSystemWindows(true);
        LinearLayout c = u.col(); c.setPadding(u.px(20), u.px(22), u.px(20), u.px(30)); sv.addView(c);
        c.addView(u.bold(title, 30, u.ink)); if (sub != null) u.add(c, u.text(sub, 15, u.dim), 6); setContentView(sv); return c;
    }
    String get(String k, String d) { return sp.getString(k, d); }

    void home() {
        mode = "home";
        LinearLayout c = page("Sahmati", "Take informed consent on this phone. The information sheet is shown in large type and read aloud in Hindi or English. The person answers each statement, then signs with a finger, or gives consent aloud in front of a witness. Each consent is saved as a PDF, with the spoken consent as a sound file.");
        u.add(c, u.bold(get("title", "Your study"), 18, HOT), 14);
        int n = sp.getInt("n", 0);
        TextView a = u.button("Take consent from participant P" + (n + 1), HOT, 0xff151a05); a.setOnClickListener(v -> start("P" + (n + 1))); u.add(c, a, 12);
        TextView s = u.button("Set up the study", 0xff2b2e27, u.ink); s.setOnClickListener(v -> setup()); u.add(c, s, 10);
        TextView r = u.button("Consents taken: " + n, 0xff2b2e27, u.ink); r.setOnClickListener(v -> register()); u.add(c, r, 10);
        u.add(c, u.text("Nothing leaves the phone. PDFs and sound files go into Download/Sahmati.", 13, u.dim), 18);
    }

    void setup() {
        mode = "setup";
        LinearLayout c = page("Set up the study", "Fill in the square brackets. The Hindi sheet is optional: leave it empty to use English only.");
        EditText title = big("Study title", get("title", ""), 1); u.add(c, label("Study title"), 14); u.add(c, title, 4);
        EditText who = big("Researcher name and contact", get("who", ""), 1); u.add(c, label("Researcher, with phone or email"), 12); u.add(c, who, 4);
        EditText en = big("Information sheet in English", get("en", INFO_EN), 8); u.add(c, label("Information sheet, English"), 12); u.add(c, en, 4);
        EditText hi = big("Information sheet in Hindi", get("hi", INFO_HI), 8); u.add(c, label("Information sheet, Hindi"), 12); u.add(c, hi, 4);
        EditText sen = big("One statement a line", get("sen", ST_EN), 5); u.add(c, label("Statements to answer, English, one a line"), 12); u.add(c, sen, 4);
        EditText shi = big("The same statements in Hindi", get("shi", ST_HI), 5); u.add(c, label("The same statements in Hindi, in the same order"), 12); u.add(c, shi, 4);
        TextView save = u.button("Save", HOT, 0xff151a05); save.setOnClickListener(v -> { sp.edit().putString("title", title.getText().toString().trim()).putString("who", who.getText().toString().trim()).putString("en", en.getText().toString()).putString("hi", hi.getText().toString()).putString("sen", sen.getText().toString()).putString("shi", shi.getText().toString()).apply(); toast("Saved"); home(); }); u.add(c, save, 18);
    }
    TextView label(String s) { return u.bold(s, 14, u.dim); }
    EditText big(String hint, String val, int lines) { EditText e = u.field(hint, false); e.setText(val); e.setMinLines(lines); e.setGravity(android.view.Gravity.TOP); return e; }

    // ---------- taking consent ----------
    void start(String id) {
        pid = id; oral = false; voice = null;
        boolean hasHi = !get("hi", INFO_HI).trim().isEmpty();
        if (!hasHi) { lang = "en"; read(); return; }
        LinearLayout c = page(id, "Which language?");
        TextView h = u.button("हिंदी", HOT, 0xff151a05); h.setOnClickListener(v -> { lang = "hi"; read(); }); u.add(c, h, 16);
        TextView e = u.button("English", 0xff2b2e27, u.ink); e.setOnClickListener(v -> { lang = "en"; read(); }); u.add(c, e, 10);
    }
    boolean hi() { return "hi".equals(lang); }
    void read() {
        mode = "take";
        String info = hi() ? get("hi", INFO_HI) : get("en", INFO_EN);
        LinearLayout c = page(get("title", hi() ? "अध्ययन" : "Study"), null);
        TextView say = u.button(hi() ? "सुनें" : "Read aloud", HOT, 0xff151a05); say.setOnClickListener(v -> speak(info)); u.add(c, say, 12);
        TextView body = u.text(info, 21, u.ink); u.add(c, body, 14);
        String[] raw = (hi() ? get("shi", ST_HI) : get("sen", ST_EN)).split("\n"); stmts = new ArrayList<>(); for (String s : raw) if (!s.trim().isEmpty()) stmts.add(s.trim());
        ans = new Boolean[stmts.size()];
        u.add(c, u.bold(hi() ? "हर बात पर हाँ या नहीं" : "Yes or no to each", 18, HOT), 24);
        for (int i = 0; i < stmts.size(); i++) {
            final int k = i; LinearLayout card = u.card(); u.add(c, card, 10);
            TextView st = u.text(stmts.get(i), 19, u.ink); card.addView(st);
            LinearLayout r = u.row(); u.add(card, r, 10);
            TextView y = u.chip(hi() ? "हाँ" : "Yes"), n = u.chip(hi() ? "नहीं" : "No");
            y.setOnClickListener(v -> { ans[k] = true; u.on(y, true); u.on(n, false); }); n.setOnClickListener(v -> { ans[k] = false; u.on(n, true); u.on(y, false); });
            r.addView(y); r.addView(n, u.gap(10)); TextView sp2 = u.chip("🔊"); sp2.setOnClickListener(v -> speak(stmts.get(k))); r.addView(sp2, u.gap(10));
        }
        u.add(c, u.bold(hi() ? "हस्ताक्षर" : "Signature", 18, HOT), 24);
        pad = new Pad(this); c.addView(pad, u.lp(-1, u.px(170), 0, 8));
        LinearLayout pr = u.row(); u.add(c, pr, 8);
        TextView clr = u.chip(hi() ? "मिटाएँ" : "Clear"); clr.setOnClickListener(v -> pad.clear()); pr.addView(clr);
        u.add(c, u.text(hi() ? "जो लिख नहीं सकते, वे बोलकर सहमति दे सकते हैं। एक गवाह मौजूद रहे।" : "If the person can't sign, they can give consent aloud, with an impartial witness present.", 15, u.dim), 14);
        recBtn = u.chip(hi() ? "बोलकर सहमति रिकॉर्ड करें" : "Record consent given aloud"); recBtn.setOnClickListener(v -> { if (mr != null) stopRec(); else startRec(); }); u.add(c, recBtn, 8);
        witness = u.field(hi() ? "गवाह का नाम" : "Witness's name, if there is one", false); u.add(c, witness, 10);
        TextView done = u.button(hi() ? "सहेजें" : "Save consent", HOT, 0xff151a05); done.setOnClickListener(v -> save()); u.add(c, done, 22);
        TextView no = u.button(hi() ? "भाग नहीं लेना चाहते" : "They decided not to take part", 0xff2b2e27, u.ink); no.setOnClickListener(v -> { tts.stop(); stopRec(); toast(hi() ? "ठीक है। कुछ सहेजा नहीं गया।" : "Nothing was saved."); home(); }); u.add(c, no, 10);
    }
    void speak(String s) {
        if (!ttsReady) { toast("This phone's speech voice is not ready. Install a voice in Settings, Text-to-speech."); return; }
        Locale l = hi() ? new Locale("hi", "IN") : new Locale("en", "IN");
        int r = tts.setLanguage(l); if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) toast(hi() ? "इस फ़ोन में हिंदी आवाज़ नहीं है। सेटिंग में Text-to-speech से जोड़ें।" : "No voice for this language. Add one in Settings, Text-to-speech.");
        tts.setSpeechRate(0.9f);
        tts.speak(s.replaceAll("\\[[^\\]]*\\]", ""), TextToSpeech.QUEUE_FLUSH, null, "s");
    }
    void startRec() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 4); return; }
        try {
            voice = new File(getExternalFilesDir(null), "consent-" + pid + ".m4a");
            mr = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(this) : new MediaRecorder();
            mr.setAudioSource(MediaRecorder.AudioSource.MIC); mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4); mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC); mr.setAudioSamplingRate(32000); mr.setAudioEncodingBitRate(64000);
            mr.setOutputFile(voice.getAbsolutePath()); mr.prepare(); mr.start(); oral = true;
            recBtn.setText(hi() ? "रिकॉर्डिंग चल रही है · रोकें" : "Recording · tap to stop");
        } catch (Exception e) { mr = null; toast("Could not record: " + e.getMessage()); }
    }
    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { if (c == 4 && r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) startRec(); }
    void stopRec() { if (mr == null) return; try { mr.stop(); } catch (Exception ignored) { } mr.release(); mr = null; if (recBtn != null) recBtn.setText(hi() ? "बोलकर दी सहमति रिकॉर्ड हो गई" : "Spoken consent recorded"); }

    void save() {
        tts.stop(); stopRec();
        for (Boolean a : ans) if (a == null) { toast(hi() ? "हर बात पर हाँ या नहीं चुनें" : "Answer yes or no to every statement"); return; }
        if (!pad.used && !oral) { toast(hi() ? "हस्ताक्षर करें, या बोलकर सहमति रिकॉर्ड करें" : "Ask them to sign, or record consent given aloud"); return; }
        String when = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT).format(new Date());
        String base = "Consent " + pid + " " + when.replace(":", "");
        try {
            File pdf = new File(getExternalFilesDir(null), base + ".pdf"); makePdf(pdf, when);
            Uri pu = publish(pdf, "application/pdf");
            if (voice != null && voice.exists()) { File named = new File(getExternalFilesDir(null), base + " spoken.m4a"); voice.renameTo(named); publish(named, "audio/mp4"); }
            StringBuilder row = new StringBuilder(); row.append(pid).append(',').append(when).append(',').append(lang).append(',').append(pad.used ? "signed" : "spoken").append(',').append(witness.getText().toString().replace(",", " "));
            for (Boolean a : ans) row.append(',').append(a ? "yes" : "no");
            try (FileWriter w = new FileWriter(new File(getExternalFilesDir(null), "register.csv"), true)) { w.write(row.append('\n').toString()); }
            sp.edit().putInt("n", Math.max(sp.getInt("n", 0), num(pid.substring(1)))).apply();
            boolean all = true; for (Boolean a : ans) all &= a;
            LinearLayout c = page(hi() ? "धन्यवाद" : "Saved", null); mode = "saved";
            u.add(c, u.text((hi() ? "सहमति सहेज ली गई: " : "Consent saved: ") + base + ".pdf, in Download/Sahmati.", 16, u.ink), 10);
            if (!all) u.add(c, u.text(hi() ? "ध्यान दें: एक या ज़्यादा बातों पर जवाब 'नहीं' है। उसी के हिसाब से आगे बढ़ें।" : "Note: they said no to one or more statements. Go ahead only with what they agreed to.", 15, 0xffffb35c), 10);
            if (pu != null) { TextView sh = u.chip("Share the PDF"); sh.setOnClickListener(v -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, pu).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Share"))); u.add(c, sh, 14); }
            TextView back = u.button("Done", HOT, 0xff151a05); back.setOnClickListener(v -> home()); u.add(c, back, 14);
        } catch (Exception e) { toast("Could not save: " + e.getMessage()); }
    }
    void makePdf(File out, String when) throws Exception {
        PdfDocument doc = new PdfDocument(); int W = 595, H = 842, M = 48; float y = M;
        PdfDocument.Page page = doc.startPage(new PdfDocument.PageInfo.Builder(W, H, 1).create()); Canvas c = page.getCanvas();
        TextPaint big = new TextPaint(Paint.ANTI_ALIAS_FLAG); big.setTextSize(17); big.setFakeBoldText(true);
        TextPaint tp = new TextPaint(Paint.ANTI_ALIAS_FLAG); tp.setTextSize(10.5f);
        Object[] st = {doc, page, c}; float[] yy = {y};
        y = draw(st, yy, get("title", "Study") + "  ·  " + (hi() ? "सहमति पत्र" : "Consent"), big, W, H, M);
        y = draw(st, yy, "Participant " + pid + "  ·  " + when + "  ·  " + (hi() ? "Hindi" : "English") + "  ·  " + Build.MANUFACTURER + " " + Build.MODEL, tp, W, H, M);
        String who = get("who", ""); if (!who.isEmpty()) draw(st, yy, "Researcher: " + who, tp, W, H, M);
        yy[0] += 8; draw(st, yy, hi() ? get("hi", INFO_HI) : get("en", INFO_EN), tp, W, H, M); yy[0] += 8;
        for (int i = 0; i < stmts.size(); i++) draw(st, yy, (ans[i] ? "[YES]  " : "[NO]  ") + stmts.get(i), tp, W, H, M);
        yy[0] += 10;
        if (pad.used) { Bitmap b = pad.image(); float w = 220, hh = w * b.getHeight() / Math.max(1, b.getWidth()); ensure(st, yy, hh + 30, W, H, M); ((Canvas) st[2]).drawText("Signature:", M, yy[0] + 10, tp); ((Canvas) st[2]).drawBitmap(Bitmap.createScaledBitmap(b, (int) w, (int) hh, true), M, yy[0] + 16, null); yy[0] += hh + 26; }
        if (oral) draw(st, yy, "Consent was given aloud and recorded on this phone (file: Consent " + pid + " ... spoken.m4a).", tp, W, H, M);
        String wn = witness.getText().toString().trim(); if (!wn.isEmpty()) draw(st, yy, "Witness: " + wn, tp, W, H, M);
        draw(st, yy, "Made with Sahmati on " + when + ".", tp, W, H, M);
        doc.finishPage((PdfDocument.Page) st[1]);
        try (FileOutputStream o = new FileOutputStream(out)) { doc.writeTo(o); } doc.close();
    }
    float draw(Object[] st, float[] yy, String text, TextPaint p, int W, int H, int M) {
        StaticLayout l = StaticLayout.Builder.obtain(text, 0, text.length(), p, W - 2 * M).setAlignment(Layout.Alignment.ALIGN_NORMAL).setLineSpacing(2, 1.1f).build();
        // split across pages line by line
        int line = 0;
        while (line < l.getLineCount()) {
            if (yy[0] + (l.getLineBottom(line) - l.getLineTop(line)) > H - M) newPage(st, yy, W, H, M);
            Canvas c = (Canvas) st[2]; int a = l.getLineStart(line), b = l.getLineEnd(line);
            c.drawText(text, a, b, M, yy[0] + l.getLineBaseline(line) - l.getLineTop(line), p);
            yy[0] += l.getLineBottom(line) - l.getLineTop(line); line++;
        }
        yy[0] += 6; return yy[0];
    }
    void ensure(Object[] st, float[] yy, float need, int W, int H, int M) { if (yy[0] + need > H - M) newPage(st, yy, W, H, M); }
    void newPage(Object[] st, float[] yy, int W, int H, int M) {
        PdfDocument d = (PdfDocument) st[0]; PdfDocument.Page old = (PdfDocument.Page) st[1]; int n = old.getInfo().getPageNumber() + 1; d.finishPage(old);
        PdfDocument.Page p = d.startPage(new PdfDocument.PageInfo.Builder(W, H, n).create()); st[1] = p; st[2] = p.getCanvas(); yy[0] = M;
    }
    Uri publish(File f, String mime) {
        if (Build.VERSION.SDK_INT < 29) return null;
        try {
            ContentValues cv = new ContentValues(); cv.put(MediaStore.MediaColumns.DISPLAY_NAME, f.getName()); cv.put(MediaStore.MediaColumns.MIME_TYPE, mime); cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Sahmati");
            Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            try (OutputStream o = getContentResolver().openOutputStream(uri); InputStream in = new FileInputStream(f)) { byte[] b = new byte[1 << 15]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); }
            return uri;
        } catch (Exception e) { return null; }
    }

    void register() {
        mode = "register";
        LinearLayout c = page("Consents taken", null);
        File f = new File(getExternalFilesDir(null), "register.csv"); String all = "";
        try (InputStream in = new FileInputStream(f)) { byte[] b = new byte[(int) f.length()]; int n = in.read(b); all = new String(b, 0, Math.max(0, n), "UTF-8"); } catch (Exception ignored) { }
        if (all.trim().isEmpty()) { u.add(c, u.text("None yet.", 15, u.dim), 10); return; }
        for (String line : all.split("\n")) { String[] p = line.split(","); if (p.length < 4) continue; u.add(c, u.text(p[0] + " · " + p[1] + " · " + p[3] + (line.contains(",no") ? " · said no to something" : ""), 15, u.ink), 6); }
        TextView ex = u.button("Save the list as a spreadsheet", HOT, 0xff151a05);
        final String text = all;
        ex.setOnClickListener(v -> {
            File tmp = new File(getExternalFilesDir(null), "Sahmati register " + new SimpleDateFormat("yyyy-MM-dd HHmm", Locale.ROOT).format(new Date()) + ".csv");
            try (FileOutputStream o = new FileOutputStream(tmp)) { o.write("participant,when,language,how,witness,answers in order...\n".getBytes("UTF-8")); o.write(text.getBytes("UTF-8")); } catch (Exception ignored) { }
            toast(publish(tmp, "text/csv") != null ? "Saved in Download/Sahmati" : "Saved in this app's folder");
        });
        u.add(c, ex, 18);
    }
    static int num(String s) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; } }
    void toast(String s) { android.widget.Toast.makeText(this, s, android.widget.Toast.LENGTH_LONG).show(); }
}
