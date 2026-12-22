/* Chhand: matra counting for Hindi verse. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('chhand.v1', { form: 'doha' }), S = store.set;
  const FORMS = {
    doha: ['Doha', 'Two lines, each 13 + 11 matras, split at a pause (often marked with a comma or ।).', [13, 11]],
    sortha: ['Sortha', 'A doha turned round: each line 11 + 13.', [11, 13]],
    chaupai: ['Chaupai', 'Each part (charan) has 16 matras. Write one charan to a line, or two to a line split by a comma.', [16]],
    rola: ['Rola', 'Each line 24 matras, often 11 + 13.', [11, 13]],
    free: ['Just count', 'Counts every line, with no form to check.', null],
  };
  const SAMPLE = { doha: 'बड़ा हुआ तो क्या हुआ, जैसे पेड़ खजूर।\nपंथी को छाया नहीं, फल लागे अति दूर॥', chaupai: 'जय हनुमान ज्ञान गुन सागर।\nजय कपीस तिहुँ लोक उजागर॥', sortha: 'जो सुमिरत सिधि होइ, गन नायक करिबर बदन।\nकरउ अनुग्रह सोइ, बुद्धि रासि सुभ गुन सदन॥', rola: 'नीलांबर परिधान, हरित पट पर सुंदर है।', free: '' };
  const V = '\u093E-\u094C\u0962\u0963', CONS = c => (c >= '\u0915' && c <= '\u0939') || (c >= '\u0958' && c <= '\u095F');
  const LONG_M = new Set(['ा', 'ी', 'ू', 'े', 'ै', 'ो', 'ौ', 'ॉ']), SHORT_M = new Set(['ि', 'ु', 'ृ']);
  const LONG_V = new Set(['आ', 'ई', 'ऊ', 'ए', 'ऐ', 'ओ', 'औ', 'ऑ']), SHORT_V = new Set(['अ', 'इ', 'उ', 'ऋ']);
  /** Split a word into syllables and give each a weight: 1 (laghu) or 2 (guru). */
  function syllables(word) {
    const cs = [...word.normalize('NFC')], out = [];
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (CONS(c) || SHORT_V.has(c) || LONG_V.has(c)) {
        let s = c, w = LONG_V.has(c) ? 2 : 1, j = i + 1;
        if (CONS(c)) {
          // conjuncts: C + halant + C ... belong to the next syllable's onset, handled by the look-ahead below
          while (cs[j] === '\u094D' && CONS(cs[j + 1] || '')) { s += cs[j] + cs[j + 1]; j += 2; }
          if (cs[j] === '\u093C') { s += cs[j]; j++; }
          if (LONG_M.has(cs[j])) { s += cs[j]; w = 2; j++; } else if (SHORT_M.has(cs[j])) { s += cs[j]; j++; }
        }
        if (cs[j] === 'ं' || cs[j] === 'ः') { s += cs[j]; w = 2; j++; } else if (cs[j] === 'ँ') { s += cs[j]; j++; }
        if (cs[j] === '\u094D') { s += cs[j]; j++; } // a dead consonant at the end of the word
        out.push({ s, w }); i = j - 1;
      } else if (out.length) out[out.length - 1].s += c;
    }
    // a short syllable before a joined consonant (क्ष, त्र, स्त…) becomes guru
    for (let k = 0; k < out.length - 1; k++) { const nx = out[k + 1].s; if (out[k].w === 1 && /^[\u0915-\u0939\u0958-\u095F]\u094D/.test(nx) && !/^[\u0915-\u0939]\u094D[हर]/.test(nx)) out[k].w = 2; }
    // a halant-ended syllable adds to the one before
    return out.filter((x, k) => { if (/\u094D$/.test(x.s) && k > 0) { out[k - 1].s += x.s; if (out[k - 1].w === 1) out[k - 1].w = 2; return false; } return true; });
  }
  function count(text) { return text.split(/\s+/).filter(Boolean).map(w => syllables(w.replace(/[^\u0900-\u097F]/g, ''))); }
  function run() {
    S.form = S.form || 'doha'; store.data.text = $('#src').value; store.save();
    const F = FORMS[S.form], lines = $('#src').value.split('\n').filter(l => l.trim());
    if (!lines.length) { $('#out').innerHTML = `<p style="color:var(--dim)">${esc(F[1])}</p>`; return; }
    $('#out').innerHTML = `<div class="cnt">${esc(F[0])}: ${esc(F[1])}</div>` + lines.map(l => {
      const parts = F && F[2] && F[2].length === 2 ? l.split(/[,،;।]\s*(?=\S)/) : S.form === 'chaupai' ? l.split(/[,]\s*(?=\S)/) : [l];
      const segs = parts.map(p => { const ws = count(p); return { p, ws, n: ws.flat().reduce((a, s) => a + s.w, 0) }; });
      const want = F[2]; const checks = segs.map((sg, i) => { if (!want) return `<b>${sg.n}</b>`; const t = want.length === 2 ? want[i] : want[0]; if (t == null) return `<b>${sg.n}</b>`; const ok = sg.n === t; return `<b class="${ok ? 'ok' : 'bad'}">${sg.n}</b>${ok ? '' : ` (wants ${t})`}`; });
      const total = segs.reduce((a, s) => a + s.n, 0);
      return `<div class="ln"><div class="syls">${segs.map(sg => sg.ws.map(w => w.map(s => `<span class="sy ${s.w === 2 ? 'g' : ''}">${esc(s.s)}<small>${s.w === 2 ? 'ऽ' : '।'}</small></span>`).join('')).join('<span class="sp"></span>')).join('<span class="sp"></span><span class="sp"></span>')}</div><div class="cnt">${checks.join(' + ')} = ${total} matras${F[2] && F[2].length === 2 && segs.length !== 2 ? ' · put a comma at the pause' : ''}</div></div>`;
    }).join('');
  }
  $('#btnForm').onclick = () => { const k = Object.keys(FORMS); S.form = k[(k.indexOf(S.form) + 1) % k.length]; store.save(); $('#btnForm').textContent = FORMS[S.form][0]; run(); };
  $('#btnRun').onclick = run; $('#src').addEventListener('input', run);
  $('#btnSample').onclick = () => { $('#src').value = SAMPLE[S.form] || SAMPLE.doha; run(); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; S.form = 'doha'; $('#btnForm').textContent = 'Doha'; $('#src').value = SAMPLE.doha; run(); };
  $('#btnSet').onclick = () => toast('। is laghu (1 matra), ऽ is guru (2). The samples are classic verses by Kabir, Tulsidas and others, given here for counting.', 6000);
  $('#btnForm').textContent = FORMS[S.form] ? FORMS[S.form][0] : 'Doha';
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  run();
  window.__chhand = { syllables, count };
})();
