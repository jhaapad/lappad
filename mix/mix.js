/* Mix: Hindi-English code-mixing measured word by word. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('mix.v1', { text: '', fix: {} }), S = store.set;
  let view = 'words', turns = [];
  const SAMPLE = `I: aap roz kaise jaate ho office?
R: main metro se jaata hoon, but kabhi kabhi auto lena padta hai because last mile bahut problem hai.
I: aur kharcha kitna hota hai?
R: around 120 rupees daily. Month end tak salary khatam ho jaati hai yaar.
I: kya aapko lagta hai ki yeh fair hai?
R: Honestly, nahi. Company ko transport allowance dena chahiye.
I: आपके घर वाले क्या सोचते हैं?
R: मम्मी कहती हैं कि job छोड़ दो, लेकिन EMI भी तो भरनी है।`;

  // ---------- word lists ----------
  const CON = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ड़': 'd', 'ढ़': 'dh', 'ज़': 'z', 'फ़': 'f', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g' };
  const IV = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au' }, MS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n' };
  function roman(w) { const cs = [...w.normalize('NFC')]; let o = ''; for (let i = 0; i < cs.length; i++) { let c = cs[i]; if (cs[i + 1] === '\u093C') { c = (c + '\u093C').normalize('NFC'); i++; } if (CON[c] != null) { o += CON[c]; const nx = cs[i + 1]; if (!(nx && ((MS[nx] && !'ंँ'.includes(nx)) || nx === '्')) && i < cs.length - 1) o += 'a'; } else if (IV[c]) o += IV[c]; else if (MS[c]) o += MS[c]; } return o; }
  const key = s => s.toLowerCase().replace(/([aeiou])n$/, '$1').replace(/([bcdfgjklmnpqrstvxyz])h/g, '$1').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/f/g, 'p').replace(/ee|ii|y$/g, 'i').replace(/oo|uu/g, 'u').replace(/(.)\1+/g, '$1').replace(/a/g, '').replace(/[^a-z]/g, '');
  // very common Roman Hindi words, so they never count as English
  const HI_COMMON = new Set('hai hain ho hoon hun tha thi the main mein me mai hum tum aap ye yeh wo woh vo kya kyu kyun kyon nahi nahin na to toh bhi par pe ek aur jo ki ka ke ko se ne tak bas abhi kab kaise kaisa kaisi haan han ji sab kuch kuchh bahut bohot accha acha achha theek thik raha rahi rahe hota hoti hote karta karti karte kar ki liye lekin magar phir fir yaar yar wala wali wale apna apni apne mera meri mere tera teri tere uska uski uske unka unki unke iska iski iske jaata jaati jaate jata jati jate gaya gayi gaye lagta lagti lag dena lena padta padti chahiye kitna kitni kitne kaha kahan yahan wahan idhar udhar aaj kal roz din raat ghar paise paisa log logon kaam baat bolo bolta bola kabhi sirf jaise waise matlab samajh sakta sakti sakte hua hui hue diya liya kiya'.split(' '));
  // short words that are common in both: decided by their neighbours
  const HI_LEAN = new Set(['to', 'me', 'the', 'hi', 'par', 'pe', 'main', 'ban', 'jab', 'tab']), EN_LEAN = new Set(['is', 'us', 'a', 'he', 'are', 'more', 'bus', 'mile', 'so', 'or', 'and', 'in', 'on', 'it']);
  // English words that are everyday in Hindi speech, which the lists might read as Hindi
  const LOAN = new Set('auto metro office job salary phone mobile ticket school college doctor hospital police station train market shop company factory rent room problem tension loan bank account online offline fair daily sorry thanks thank please okay ok time use family number area colony sector flat plan bike car road traffic light bill card fees form exam result party meeting boss manager staff driver late class tuition hostel mall movie video photo message call net data recharge battery charger laptop computer'.split(' '));
  let EN = null, HIKEY = null;
  async function load() {
    if (EN) return;
    const [en, hi] = await Promise.all([fetch('../antakshari/en.txt').then(r => r.text()), fetch('../sahaj/hi.tsv').then(r => r.text())]);
    EN = new Map(en.split('\n').filter(Boolean).map((w, i) => [w.trim().toLowerCase(), i]));
    HIKEY = new Map(); hi.split('\n').slice(0, 12000).forEach((l, i) => { const w = l.split('\t')[0]; if (!/^[\u0900-\u097F]+$/.test(w)) return; const k = key(roman(w)); if (k && !HIKEY.has(k)) HIKEY.set(k, i); });
  }
  function tag(w) {
    const low = w.toLowerCase();
    if (S.fix[low]) return S.fix[low];
    if (/[\u0900-\u097F]/.test(w)) return 'hi';
    if (!/[a-z]/i.test(w) || /^\d/.test(w)) return 'ot';
    if (/^[A-Z]{2,}s?$/.test(w)) return 'en';
    if (LOAN.has(low)) return 'en';
    if (HI_LEAN.has(low)) return '?h'; if (EN_LEAN.has(low)) return '?e';
    if (HI_COMMON.has(low)) return 'hi';
    const er = EN.get(low), hr = HIKEY.get(key(low));
    if (er != null && hr == null) return 'en';
    if (hr != null && er == null) return w.length > 2 ? 'hi' : 'en';
    if (er == null && hr == null) return /^[A-Z]{2,}$/.test(w) ? 'en' : /(aa|ee|oo|kh|gh|chh|bh|jh|dh)/.test(low) || /[aiu]$/.test(low) ? 'hi' : 'en';
    return er < 3000 && hr > 600 ? 'en' : hr < 400 && er > 1500 ? 'hi' : er <= hr * 2 ? 'en' : 'hi';
  }
  function analyse(text) {
    return text.split('\n').filter(l => l.trim()).map(line => {
      let sp = '', body = line; const m = line.match(/^\s*([^:]{1,24}):\s*(.*)$/); if (m && !/\s{2,}/.test(m[1]) && m[1].split(/\s+/).length <= 3) { sp = m[1].trim(); body = m[2]; }
      const words = (body.match(/[\p{L}\p{M}]+(?:['’][\p{L}]+)?|\d+[\d,.]*/gu) || []).map(w => ({ w, t: tag(w) }));
      // ambiguous words take the language of their neighbours, Hindi when the turn is mostly Hindi
      const hiN = words.filter(y => y.t === 'hi').length, enN = words.filter(y => y.t === 'en').length;
      words.forEach((x, i) => { if (x.t[0] !== '?') return; const nb = [words[i - 1], words[i + 1]].filter(y => y && (y.t === 'hi' || y.t === 'en')).map(y => y.t);
        const lean = x.t === '?h' ? 'hi' : 'en', other = lean === 'hi' ? 'en' : 'hi';
        // a word that leans one way only changes when everything around it is the other language
        x.t = nb.length && nb.every(t => t === other) && (nb.length === 2 || (other === 'hi' ? hiN > enN : enN > hiN)) ? other : lean; });
      return { sp, words, ...measure(words) };
    });
  }
  /** CMI (Das and Gambäck 2014), switch points, I-index (Guzmán et al. 2017), M-index (Barnett et al. 2000). */
  function measure(words) {
    const n = words.length, langs = words.filter(x => x.t === 'hi' || x.t === 'en'), u = n - langs.length;
    const hi = langs.filter(x => x.t === 'hi').length, en = langs.length - hi;
    const cmi = n === u ? 0 : 100 * (1 - Math.max(hi, en) / (n - u));
    let sw = 0; for (let i = 1; i < langs.length; i++) if (langs[i].t !== langs[i - 1].t) sw++;
    const L = langs.length, iIdx = L > 1 ? sw / (L - 1) : 0, p = L ? [hi / L, en / L] : [0, 0], sq = p[0] ** 2 + p[1] ** 2, mIdx = L && sq ? (1 - sq) / sq : 0;
    return { n, hi, en, other: u, cmi, sw, iIdx, mIdx, matrix: hi === en ? 'even' : hi > en ? 'Hindi' : 'English' };
  }
  const pct = x => Math.round(x) + '%';
  function render() {
    if (!turns.length) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste some text to measure.</p>'; return; }
    const all = measure(turns.flatMap(t => t.words)), mixed = turns.filter(t => t.cmi > 0).length;
    let h = `<p class="key"><span class="w hi">Hindi</span><span class="w en">English</span><span class="w ot">other</span> a bar marks a switch</p><p><span class="big">${Math.round(all.cmi)}</span> CMI overall · ${pct(all.hi / Math.max(1, all.hi + all.en) * 100)} Hindi · ${all.sw} switches · ${mixed} of ${turns.length} turns mixed · average turn CMI ${Math.round(turns.reduce((a, t) => a + t.cmi, 0) / turns.length)}</p>`;
    if (view === 'words') h += turns.map((t, ti) => { let last = null; return `<div class="turn">${t.sp ? `<span class="sp">${esc(t.sp)}</span>` : ''}${t.words.map((x, wi) => { const sw = (x.t === 'hi' || x.t === 'en') && last && last !== x.t; if (x.t === 'hi' || x.t === 'en') last = x.t; return `<span class="w ${x.t}${sw ? ' sw' : ''}" data-w="${esc(x.w.toLowerCase())}" data-t="${x.t}">${esc(x.w)}</span>`; }).join(' ')} <small style="color:var(--dim)">CMI ${Math.round(t.cmi)}</small></div>`; }).join('');
    if (view === 'turns') h += `<svg class="bars" viewBox="0 0 1000 220">${turns.map((t, i) => { const w = 960 / turns.length, x = 20 + i * w, hh = t.cmi / 50 * 180; return `<rect x="${x + 1}" y="${200 - hh}" width="${Math.max(1, w - 2)}" height="${hh}" fill="${t.matrix === 'Hindi' ? '#ffb35c' : '#6fb8ff'}"/>`; }).join('')}<text x="20" y="16" style="font:12px system-ui;fill:#999">CMI of each turn (0 to 50), coloured by the main language</text></svg>
      <table class="t"><tr><th>#</th><th>Speaker</th><th>Words</th><th>Hindi</th><th>English</th><th>CMI</th><th>Switches</th><th>Main language</th></tr>${turns.map((t, i) => `<tr><td>${i + 1}</td><td>${esc(t.sp)}</td><td>${t.n}</td><td>${t.hi}</td><td>${t.en}</td><td>${Math.round(t.cmi)}</td><td>${t.sw}</td><td>${t.matrix}</td></tr>`).join('')}</table>`;
    if (view === 'people') { const sps = [...new Set(turns.map(t => t.sp))]; h += `<table class="t"><tr><th>Speaker</th><th>Turns</th><th>Words</th><th>Hindi</th><th>CMI (all words)</th><th>Mean turn CMI</th><th>I-index</th><th>M-index</th></tr>${sps.map(s => { const ts = turns.filter(t => t.sp === s), m = measure(ts.flatMap(t => t.words)); return `<tr><td>${esc(s || '(no name)')}</td><td>${ts.length}</td><td>${m.n}</td><td>${pct(m.hi / Math.max(1, m.hi + m.en) * 100)}</td><td>${Math.round(m.cmi)}</td><td>${Math.round(ts.reduce((a, t) => a + t.cmi, 0) / ts.length)}</td><td>${m.iIdx.toFixed(2)}</td><td>${m.mIdx.toFixed(2)}</td></tr>`; }).join('')}</table><p style="color:var(--dim);font-size:13px">CMI: 0 when a turn is in one language, up to 50 when evenly mixed. I-index: the share of word boundaries that are switches. M-index: 0 for one language, 1 for an even mix.</p>`; }
    if (view === 'ins') { const c = new Map(); turns.filter(t => t.matrix === 'Hindi').forEach(t => t.words.forEach((x, i) => { if (x.t === 'en') c.set(x.w.toLowerCase(), (c.get(x.w.toLowerCase()) || 0) + 1); })); const top = [...c].sort((a, b) => b[1] - a[1]); h += top.length ? `<p>English words used inside mostly Hindi turns, most frequent first:</p><p>${top.map(([w, n]) => `<span class="w en">${esc(w)}</span><small> ${n}</small>`).join(' ')}</p>` : '<p>No English words inside Hindi turns.</p>'; }
    $('#out').innerHTML = h;
  }
  async function run() { S.text = $('#src').value; store.save(); await load(); turns = analyse(S.text); render(); }
  $('#out').addEventListener('click', e => { const w = e.target.closest('[data-w]'); if (!w) return; const next = { hi: 'en', en: 'ot', ot: 'hi' }[w.dataset.t]; S.fix[w.dataset.w] = next; store.save(); turns = analyse(S.text); render(); toast(`“${w.dataset.w}” is now ${({ hi: 'Hindi', en: 'English', ot: 'other' })[next]} everywhere.`); });
  document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { view = b.dataset.v; document.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b)); render(); });
  $('#btnRun').onclick = run; let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 600); });
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.docx,.odt,.md'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); run(); } catch (err) { toast(err.message); } };
  $('#btnCsv').onclick = () => {
    if (!turns.length) return toast('Measure first.');
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const words = [['turn', 'speaker', 'position', 'word', 'language']].concat(turns.flatMap((t, i) => t.words.map((x, j) => [i + 1, t.sp, j + 1, x.w, ({ hi: 'Hindi', en: 'English', ot: 'other' })[x.t]])));
    const ts = [['turn', 'speaker', 'words', 'hindi', 'english', 'other', 'cmi', 'switches', 'i_index', 'm_index', 'main_language']].concat(turns.map((t, i) => [i + 1, t.sp, t.n, t.hi, t.en, t.other, t.cmi.toFixed(1), t.sw, t.iIdx.toFixed(3), t.mIdx.toFixed(3), t.matrix]));
    Kit.download(new Blob(['\ufeff' + words.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }), 'mix-words.csv');
    setTimeout(() => Kit.download(new Blob(['\ufeff' + ts.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }), 'mix-turns.csv'), 600);
  };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; run(); };
  if (store.data.seen) $('#start').hidden = true; if (S.text) { $('#src').value = S.text; run(); }
  window.__mix = { run: async t => { await load(); return analyse(t).map(x => x.words.map(w => w.w + '/' + w.t).join(' ') + ' | CMI ' + x.cmi.toFixed(1)); } };
})();
