/* Kaafiya: Hindi rhyme finder over a list of common words. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('kaafiya.v1', { q: '', radif: false, mat: '' }), S = store.set;
  const CONS = c => /[\u0915-\u0939\u0958-\u095F]/.test(c);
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
  const CON = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 'T', 'ठ': 'Th', 'ड': 'D', 'ढ': 'Dh', 'ण': 'N', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'R', 'ढ़': 'Rh', 'फ़': 'f' };
  const IV = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri' };
  const MS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
  function roman(w) { const cs = [...w.normalize('NFC')]; let out = ''; for (let i = 0; i < cs.length; i++) { let c = cs[i]; if (cs[i + 1] === '\u093C') { c = (c + '\u093C').normalize('NFC'); i++; } if (CON[c] != null) { out += CON[c]; const nx = cs[i + 1]; if (!(nx && ((MS[nx] && !'ंँः'.includes(nx)) || nx === '्')) && i < cs.length - 1) out += 'a'; } else if (IV[c]) out += IV[c]; else if (MS[c]) out += MS[c]; } return out; }
  const RC = [['chh', 'छ'], ['kh', 'ख'], ['gh', 'घ'], ['ch', 'च'], ['jh', 'झ'], ['th', 'थ'], ['dh', 'ध'], ['ph', 'फ'], ['bh', 'भ'], ['sh', 'श'], ['k', 'क'], ['g', 'ग'], ['c', 'क'], ['j', 'ज'], ['t', 'त'], ['d', 'द'], ['n', 'न'], ['p', 'प'], ['f', 'फ़'], ['b', 'ब'], ['m', 'म'], ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'], ['w', 'व'], ['s', 'स'], ['h', 'ह'], ['z', 'ज़'], ['q', 'क़'], ['x', 'क्स']];
  const RV = [['aa', 'आ', 'ा'], ['ai', 'ऐ', 'ै'], ['au', 'औ', 'ौ'], ['ee', 'ई', 'ी'], ['ii', 'ई', 'ी'], ['oo', 'ऊ', 'ू'], ['uu', 'ऊ', 'ू'], ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'], ['e', 'ए', 'े'], ['o', 'ओ', 'ो']];
  function rule(w) {
    w = w.toLowerCase(); let out = '', prevCons = false;
    for (let i = 0; i < w.length;) {
      const v = RV.find(([r]) => w.startsWith(r, i)); if (v) { if (v[0] === 'i' && i === w.length - 1 && prevCons) { out += 'ी'; i++; prevCons = false; continue; } out += prevCons ? v[2] : v[1]; i += v[0].length; prevCons = false; continue; }
      const c = RC.find(([r]) => w.startsWith(r, i)); if (c) { if (prevCons) out += '्'; if (c[0] === 'n' && /^[kgcjtdpb]/.test(w.slice(i + 1)) && !prevCons && out) { out += 'ं'; i++; continue; } out += c[1]; i += c[0].length; prevCons = true; continue; }
      out += w[i]; i++; prevCons = false;
    }
    return out;
  }
  const mat = w => syllables(w).reduce((a, x) => a + x.w, 0);
  let HI = null, KEYS = null;
  async function load() {
    if (HI) return;
    const t = await (await fetch('../sahaj/hi.tsv')).text();
    HI = t.split('\n').map(l => l.split('\t')[0]).filter(w => !/\u094D$/.test(w) && /^[\u0900-\u097F]{2,}$/.test(w) && /[\u0915-\u0939]/.test(w));
    KEYS = HI.map(w => roman(w));
  }
  function keys(r) {
    const g = [...r.matchAll(/[aeiou]+/g)];
    if (!g.length) return { full: r, close: r };
    const full = g.length >= 2 ? r.slice(g[g.length - 2].index) : r.slice(g[0].index);
    const last = g[g.length - 1].index, prevEnd = g.length >= 2 ? g[g.length - 2].index + g[g.length - 2][0].length : 0;
    return { full, close: r.slice(prevEnd), tail: r.slice(last) };
  }
  // a candidate rhymes when it ends with the key and the key starts right after a consonant (or at the start)
  const ends = (r, k) => r.endsWith(k) && (r.length === k.length || !/[aeiou]/.test(r[r.length - k.length - 1]) || !/^[aeiou]/.test(k));
  function find(word) {
    const r = roman(word), k = keys(r), full = [], close = [];
    HI.forEach((w, i) => {
      if (w === word) return; const cr = KEYS[i];
      if (cr === r) return; // a spelling variant of the same word
      if (ends(cr, k.full)) full.push(w); else if (k.close && k.close !== k.full && ends(cr, k.close) && cr.length > k.close.length) close.push(w);
    });
    return { r, k, full, close };
  }
  async function run() {
    await load(); S.q = $('#q').value.trim(); S.radif = $('#radif').checked; S.mat = $('#mat').value; store.save();
    if (!S.q) { $('#out').innerHTML = ''; return; }
    let parts = S.q.split(/\s+/).map(p => /[a-z]/i.test(p) ? rule(p.replace(/[^a-z]/gi, '').replace(/([^aeiou])a$/i, '$1aa')) : p.replace(/[^\u0900-\u097F]/g, '')).filter(Boolean);
    let radif = '';
    if (S.radif && parts.length >= 2) { radif = parts[parts.length - 1]; parts = parts.slice(0, -1); }
    const word = parts[parts.length - 1]; if (!word) return;
    const res = find(word), m = S.mat ? +S.mat : null;
    const pick = list => list.filter(w => !m || mat(w) === m).slice(0, 90);
    const chip = w => `<span class="wd" data-w="${esc(w)}">${esc(w)}${radif ? ` <span class="rd">${esc(radif)}</span>` : ''}<sup>${mat(w)}</sup></span>`;
    const f = pick(res.full), c = pick(res.close);
    $('#out').innerHTML = `<p>Rhymes for <b style="font-size:20px">${esc(word)}</b>${radif ? ` with the radif <b>${esc(radif)}</b>` : ''} <span style="color:var(--dim)">· ${mat(word)} matras</span></p>` +
      `<h4>Full rhymes · ${res.full.length}</h4>${f.length ? `<div class="words">${f.map(chip).join('')}</div>` : '<p style="color:var(--dim)">None in the word list' + (m ? ' with that many matras' : '') + '.</p>'}` +
      (res.k.close !== res.k.full && res.close.length ? `<h4>Close rhymes · ${res.close.length}</h4>${c.length ? `<div class="words">${c.map(chip).join('')}</div>` : '<p style="color:var(--dim)">None.</p>'}` : '') +
      `<p style="color:var(--dim);font-size:13px">Tap a word to copy it. Most common words first.</p>`;
    window.__last = { f: res.full, c: res.close };
  }
  $('#out').addEventListener('click', e => { const s = e.target.closest('.wd'); if (!s) return; navigator.clipboard && navigator.clipboard.writeText(s.dataset.w).then(() => toast('Copied ' + s.dataset.w)); });
  $('#btnFind').onclick = run; $('#q').addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
  $('#radif').onchange = run; $('#mat').onchange = run;
  $('#btnCopy').onclick = () => { const l = window.__last; if (!l) return toast('Find a word first.'); navigator.clipboard.writeText(l.f.concat(l.c).join(', ')).then(() => toast('Copied ' + (l.f.length + l.c.length) + ' words')); };
  $('#btnRand').onclick = async () => { await load(); const w = HI[20 + Math.floor(Math.random() * 1500)]; $('#q').value = w; run(); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); $('#q').focus(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#q').value = 'दिल'; run(); };
  if (store.data.seen) $('#start').hidden = true;
  $('#q').value = S.q; $('#radif').checked = S.radif; $('#mat').value = S.mat; if (S.q) run();
  window.__kaafiya = { find: async w => { await load(); const r = find(w); return { k: r.k, full: r.full.slice(0, 15), close: r.close.slice(0, 15) }; }, rule };
})();
