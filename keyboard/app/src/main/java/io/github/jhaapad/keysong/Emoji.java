package io.github.jhaapad.keysong;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Paint;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Emoji by group, searchable by word ("cat", "party", "heart"), with the ones you used last first. Only emoji the phone can draw are shown. */
final class Emoji {
    static final String[] ICONS = {"\ud83d\udd58", "\ud83d\ude00", "\ud83d\udc4b", "\ud83d\udc36", "\ud83c\udf4e", "\u2708\ufe0f", "\u26bd", "\ud83d\udca1", "\u2764\ufe0f", "\ud83c\udff3\ufe0f"};
    static final class E { String ch; int group; String[] words; }
    final List<E> all = new ArrayList<>();
    final List<List<String>> groups = new ArrayList<>();
    final SharedPreferences sp;

    Emoji(Context c, SharedPreferences sp) {
        this.sp = sp;
        for (int i = 0; i < 9; i++) groups.add(new ArrayList<String>());
        Paint p = new Paint();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getAssets().open("emoji.tsv"), StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) {
                String[] f = line.split("\t"); if (f.length < 4) continue;
                if (!p.hasGlyph(f[0])) continue; // too new for this phone
                E e = new E(); e.ch = f[0]; e.group = Integer.parseInt(f[1]); e.words = f[3].split(" ");
                all.add(e); groups.get(e.group).add(e.ch);
            }
        } catch (Exception ignored) { }
    }
    /** 0 is the ones used last; 1 to 9 are the groups. */
    List<String> list(int cat) {
        if (cat <= 0) { String s = sp.getString(Prefs.EMOJI_RECENT, ""); List<String> l = new ArrayList<>(); for (String x : s.split("\n")) if (!x.isEmpty()) l.add(x); return l; }
        return cat - 1 < groups.size() ? groups.get(cat - 1) : Collections.<String>emptyList();
    }
    void used(String e) {
        List<String> l = list(0); l.remove(e); l.add(0, e); while (l.size() > 32) l.remove(l.size() - 1);
        StringBuilder b = new StringBuilder(); for (String x : l) b.append(x).append('\n');
        sp.edit().putString(Prefs.EMOJI_RECENT, b.toString()).apply();
    }
    /** Emoji whose words match every word of the query: whole words first, then words that start with it. */
    List<String> search(String q, int max) {
        String[] qs = q.trim().toLowerCase(java.util.Locale.ROOT).split("\\s+");
        List<String> exact = new ArrayList<>(), part = new ArrayList<>();
        if (qs.length == 0 || qs[0].isEmpty()) return exact;
        for (E e : all) {
            boolean allHit = true, allExact = true;
            for (String w : qs) {
                boolean hit = false, ex = false;
                for (String k : e.words) { if (k.equals(w)) { hit = true; ex = true; break; } if (k.startsWith(w)) hit = true; }
                if (!hit) { allHit = false; break; } if (!ex) allExact = false;
            }
            if (allHit) (allExact ? exact : part).add(e.ch);
            if (exact.size() >= max) break;
        }
        exact.addAll(part); return exact.size() > max ? exact.subList(0, max) : exact;
    }
}
