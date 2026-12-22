/* Lipi: Hindi in Roman letters to Devanagari, by word list first and rules second. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const store = Kit.store('lipi.v1', { keepEn: true, keepTags: true }), S = store.set;
  let HI = null, ROM = null, EN = null, RANK = null, choice = {};
  const SAMPLE = `I: aap kahan se aaye ho?\nR: main Siwan se hoon, pichhle saal Delhi aaya tha kaam ke liye.\nI: yahan kya kaam karte ho?\nR: ek factory mein helper hoon. Salary time pe nahi milti, problem hai.\nI: ghar walon se baat hoti hai?\nR: haan, roz phone pe baat karta hoon, maa ki tabiyat theek nahi rehti.`;
  // ---------- Devanagari to a Roman key, for matching ----------
  const CON = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f' };
  const IV = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri' };
  const MS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
  function roman(w) { const cs = [...w.normalize('NFC')]; let out = ''; for (let i = 0; i < cs.length; i++) { let c = cs[i]; if (cs[i + 1] === '\u093C') { c = (c + '\u093C').normalize('NFC'); i++; } if (CON[c] != null) { out += CON[c]; const nx = cs[i + 1]; if (!(nx && ((MS[nx] && !'ंँः'.includes(nx)) || nx === '्')) && i < cs.length - 1) out += 'a'; } else if (IV[c]) out += IV[c]; else if (MS[c]) out += MS[c]; } return out; }
  const key = s => s.toLowerCase().replace(/eh(?=[^aeiou]|$)/g, 'ah').replace(/ei|ey(?=[^aeiou]|$)/g, 'e').replace(/([aeiou])n$/, '$1').replace(/([bcdfgjklmnpqrstvxyz])h/g, '$1').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/f/g, 'p').replace(/ee|ii|y$/g, 'i').replace(/oo|uu/g, 'u').replace(/(.)\1+/g, '$1').replace(/a/g, '').replace(/[^a-z]/g, '');
  const vkey = s => s.toLowerCase().replace(/([bcdfgjklmnpqrstvxyz])h/g, '$1').replace(/w/g, 'v').replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/(.)\1+/g, '$1').replace(/[^a-z]/g, '');
  async function load() {
    if (HI) return;
    const t = await (await fetch('../sahaj/hi.tsv')).text(); HI = t.split('\n').map(l => l.split('\t')[0]).filter(w => /^[\u0900-\u097F]+$/.test(w));
    ROM = new Map(); RANK = new Map(); HI.forEach((w, r) => { RANK.set(w, r); const k = key(roman(w)); if (!ROM.has(k)) ROM.set(k, []); ROM.get(k).push(w); });
    EN = new Map((await (await fetch('../antakshari/en.txt')).text()).split('\n').filter(Boolean).map((w, i) => [w, i]));
  }
  // ---------- rule spelling, for words in no list ----------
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
  function options(w) {
    const k = key(w), vk = vkey(w), list = (ROM.get(k) || []).slice(0, 40);
    // prefer candidates whose vowels also match what was typed
    list.sort((a, b) => (vkey(roman(a)) === vk ? 0 : 1) - (vkey(roman(b)) === vk ? 0 : 1) || RANK.get(a) - RANK.get(b));
    return list;
  }
  // everyday spoken words where the dictionary's first pick is a common misspelling
  const FIX = { nahi: 'नहीं', nahin: 'नहीं', nai: 'नहीं', maa: 'माँ', ma: 'माँ', main: 'मैं', mai: 'मैं', mein: 'में', me: 'में', hai: 'है', hain: 'हैं', hoon: 'हूँ', hu: 'हूँ', liye: 'लिए', lie: 'लिए', pichhle: 'पिछले', pichle: 'पिछले', kyun: 'क्यों', kyon: 'क्यों', kyu: 'क्यों', bahut: 'बहुत', bohot: 'बहुत', abhi: 'अभी', sab: 'सब', yahan: 'यहाँ', wahan: 'वहाँ', kahan: 'कहाँ', haan: 'हाँ', ji: 'जी', aur: 'और', bhi: 'भी', kuch: 'कुछ', kuchh: 'कुछ', paisa: 'पैसा', paise: 'पैसे', gaon: 'गाँव', ghar: 'घर', delhi: 'दिल्ली', dilli: 'दिल्ली', mumbai: 'मुंबई', bihar: 'बिहार', patna: 'पटना', siwan: 'सीवान', saran: 'सारण', gopalganj: 'गोपालगंज', chhapra: 'छपरा', haryana: 'हरियाणा', lucknow: 'लखनऊ' };
  function convertWord(w, name) {
    const low = w.toLowerCase();
    if (FIX[low]) return { out: FIX[low], opts: [FIX[low]].concat(options(low).slice(0, 6), [rule(low), w]) };
    // a capitalised word in mid-sentence is probably a name: spell it by sound, not by the nearest dictionary word
    if (name) { const r = rule(low); return { out: r, guess: true, opts: [r].concat(options(low).slice(0, 6), [w]) }; }
    const opts = options(low), enRank = EN.get(low);
    const best = opts[0], hiRank = best != null ? RANK.get(best) : Infinity;
    if (S.keepEn && enRank != null && (enRank < 3000 ? hiRank > 400 : hiRank > enRank * 2 + 800) && !(best && vkey(roman(best)) === vkey(low) && hiRank < 2000)) return { out: w, en: true, opts: [w].concat(opts.slice(0, 6)) };
    if (best) return { out: best, opts: opts.slice(0, 8).concat([rule(low), w]) };
    return { out: rule(low), guess: true, opts: [rule(low), w] };
  }
  let tokens = [];
  async function run() {
    await load(); S.keepEn = $('#keepEn').checked; S.keepTags = $('#keepTags').checked; store.data.text = $('#src').value; store.save();
    const t = $('#src').value; tokens = [];
    const re = /([A-Za-z]+)|([^A-Za-z]+)/g; let m, line0 = true, i = 0;
    while ((m = re.exec(t))) {
      if (m[2]) { tokens.push({ raw: m[2] }); line0 = /\n\s*$/.test(m[2]); continue; }
      const next = t.slice(re.lastIndex, re.lastIndex + 2);
      if (S.keepTags && (line0 || tokens.length === 0) && /^\s*:/.test(next) && m[1].length <= 12) { tokens.push({ raw: m[1] }); line0 = false; continue; }
      const isName = /^[A-Z][a-z]/.test(m[1]) && !line0 && !/[.?!]\s*$/.test(t.slice(Math.max(0, m.index - 3), m.index)) && !EN.has(m[1].toLowerCase()); line0 = false; const c = convertWord(m[1], isName); tokens.push({ w: m[1], ...c, out: choice[m[1].toLowerCase()] || c.out });
    }
    $('#out').innerHTML = tokens.map((k, i) => k.raw != null ? esc(k.raw) : `<span class="wd ${k.guess ? 'guess' : ''} ${k.en && k.out === k.w ? 'en' : ''}" data-i="${i}">${esc(k.out)}</span>`).join('');
  }
  const plain = () => tokens.map(k => k.raw != null ? k.raw : k.out).join('');
  $('#out').addEventListener('click', e => {
    const s = e.target.closest('.wd'); document.querySelectorAll('.pick').forEach(p => p.remove()); if (!s) return;
    const k = tokens[+s.dataset.i], p = el('div', 'pick'); const r = s.getBoundingClientRect(); p.style.left = Math.min(r.left, innerWidth - 300) + 'px'; p.style.top = (r.bottom + 4) + 'px';
    [...new Set(k.opts)].forEach(o => { const b = el('button', 'chip', esc(o)); b.onclick = () => { choice[k.w.toLowerCase()] = o; p.remove(); run(); }; p.appendChild(b); });
    document.body.appendChild(p);
  });
  ['keepEn', 'keepTags'].forEach(id => $('#' + id).onchange = run);
  let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 400); });
  $('#btnCopy').onclick = async () => { try { await navigator.clipboard.writeText(plain()); toast('Copied.'); } catch (e) { toast('Could not copy here.'); } };
  $('#btnSave').onclick = () => Kit.download(new Blob([plain()], { type: 'text/plain;charset=utf-8' }), 'lipi-' + Kit.stamp() + '.txt');
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); run(); } catch (e) { toast(e.message); } };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; run(); };
  $('#btnSet').onclick = () => toast('Grey words were kept in English. Dotted ones were spelled by rule and are worth a check. Tap a word to change it; the change applies to that word everywhere.', 7000);
  $('#keepEn').checked = S.keepEn; $('#keepTags').checked = S.keepTags;
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  run();
  window.__lipi = { convertWord, rule, run, plain, load };
})();
