package io.github.jhaapad.keysong;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** Clipboard history kept in the app's own storage on the phone: sorted into kinds, searchable, with pinned items kept for good. */
final class Clips {
    static final String[] CATS = {"All", "Pinned", "Links", "Numbers", "Email", "Address", "Indic", "Text"};
    static final class Item { String text, cat; long at; boolean pinned; int uses; }
    final List<Item> items = new ArrayList<>(); final File file;
    static final Pattern URL = Pattern.compile("(?i)^(https?://|www\\.)\\S+$|^\\S+\\.(com|in|org|net|io|gov\\.in|nic\\.in|co|edu|ac\\.in)(/\\S*)?$");
    static final Pattern EMAIL = Pattern.compile("^[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+$");
    static final Pattern NUM = Pattern.compile("^[+\\d][\\d\\s().,/-]{2,}$");
    static final Pattern CODE = Pattern.compile("^\\d{4,8}$");
    static final Pattern ADDR = Pattern.compile("(?i)(\\b\\d{6}\\b|\\b(road|rd|street|st|lane|nagar|colony|sector|marg|block|flat|house|floor|near|village|district|tehsil|po|ps|mohalla|vihar|enclave)\\b|\u092e\u093e\u0930\u094d\u0917|\u0917\u093e\u0901\u0935|\u091c\u093f\u0932\u093e|\u0928\u0917\u0930)");

    Clips(Context c) { file = new File(c.getFilesDir(), "clips.json"); load(); }

    static String kind(String t) {
        String s = t.trim();
        if (URL.matcher(s).find() && !s.contains(" ")) return "Links";
        if (EMAIL.matcher(s).matches()) return "Email";
        if (NUM.matcher(s).matches() && s.replaceAll("\\D", "").length() >= 3) return "Numbers";
        if (s.matches("(?s).*[\u0900-\u097F].*")) return ADDR.matcher(s).find() && s.length() < 200 ? "Address" : "Indic";
        if (Brahmi.has(s)) return "Indic";
        if (ADDR.matcher(s).find() && s.length() < 200 && s.matches("(?s).*\\d.*")) return "Address";
        return "Text";
    }
    static boolean looksLikeCode(String t) { return CODE.matcher(t.trim()).matches(); }

    /** Adds a copied text, or moves it to the top if it is already there. */
    boolean add(String t) {
        if (t == null) return false; t = Brahmi.cut(t, 4000); if (t.trim().isEmpty()) return false;
        for (int i = 0; i < items.size(); i++) if (items.get(i).text.equals(t)) { Item it = items.remove(i); it.at = System.currentTimeMillis(); items.add(0, it); save(); return true; }
        Item it = new Item(); it.text = t; it.cat = kind(t); it.at = System.currentTimeMillis(); items.add(0, it);
        int unpinned = 0; for (int i = 0; i < items.size(); i++) if (!items.get(i).pinned && ++unpinned > 300) { items.remove(i); i--; }
        save(); return true;
    }
    void forgetOlderThan(int days) {
        if (days <= 0) return; long cut = System.currentTimeMillis() - days * 86400000L; boolean ch = false;
        for (int i = 0; i < items.size(); i++) if (!items.get(i).pinned && items.get(i).at < cut) { items.remove(i--); ch = true; }
        if (ch) save();
    }
    /** Items of one kind that contain every word of the query; pinned first when showing all. */
    List<Item> find(String cat, String q) {
        String[] ws = q == null ? new String[0] : q.toLowerCase(Locale.ROOT).trim().split("\\s+");
        List<Item> out = new ArrayList<>();
        for (Item it : items) {
            if (cat.equals("Pinned") ? !it.pinned : !cat.equals("All") && !cat.equals(it.cat)) continue;
            String low = it.text.toLowerCase(Locale.ROOT); boolean ok = true;
            for (String w : ws) if (!w.isEmpty() && !low.contains(w)) { ok = false; break; }
            if (ok) out.add(it);
        }
        if (cat.equals("All")) { List<Item> p = new ArrayList<>(), r = new ArrayList<>(); for (Item it : out) (it.pinned ? p : r).add(it); p.addAll(r); return p; }
        return out;
    }
    void pin(Item it) { it.pinned = !it.pinned; save(); }
    void remove(Item it) { items.remove(it); save(); }
    void clearUnpinned() { for (int i = 0; i < items.size(); i++) if (!items.get(i).pinned) items.remove(i--); save(); }
    void clearAll() { items.clear(); save(); }
    void used(Item it) { it.uses++; save(); }

    void load() {
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] b = new byte[(int) file.length()]; int n = 0; while (n < b.length) { int r = in.read(b, n, b.length - n); if (r < 0) break; n += r; }
            JSONArray a = new JSONArray(new String(b, StandardCharsets.UTF_8));
            for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i); Item it = new Item(); it.text = o.getString("t"); it.at = o.optLong("a"); it.pinned = o.optBoolean("p"); it.uses = o.optInt("u"); it.cat = kind(it.text); items.add(it); }
        } catch (Exception ignored) { }
    }
    void save() {
        try { JSONArray a = new JSONArray(); for (Item it : items) { JSONObject o = new JSONObject(); o.put("t", it.text); o.put("a", it.at); o.put("p", it.pinned); o.put("u", it.uses); a.put(o); }
            try (FileOutputStream out = new FileOutputStream(file)) { out.write(a.toString().getBytes(StandardCharsets.UTF_8)); }
        } catch (Exception ignored) { }
    }
}
