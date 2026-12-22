/* Antakshari with words: each word starts with the last letter of the one before. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const store = Kit.store('antakshari.v1', { lang: 'hi', mode: 'phone', best: 0 }), S = store.set;
  let HI = null, EN = null, ROM = null;
  const st = { chain: [], used: new Set(), need: null, turn: 0, scores: [0, 0], names: ['You', 'Phone'], left: 15, timer: 0, over: true };
  // ---------- letters ----------
  const NUK = { 'क़': 'क', 'ख़': 'ख', 'ग़': 'ग', 'ज़': 'ज', 'ड़': 'ड', 'ढ़': 'ढ', 'फ़': 'फ', 'य़': 'य' };
  const VOW = { 'आ': 'अ', 'ई': 'इ', 'ऊ': 'उ', 'ऐ': 'ए', 'औ': 'ओ', 'ॠ': 'ऋ' };
  const isCons = c => (c >= '\u0915' && c <= '\u0939') || (c >= '\u0958' && c <= '\u095F');
  const isVowL = c => c >= '\u0904' && c <= '\u0914';
  const normL = c => VOW[c] || NUK[c] || c;
  function lastLetter(w) {
    w = w.normalize('NFC');
    if (S.lang === 'en') { const m = w.toLowerCase().match(/[a-z](?=[^a-z]*$)/); return m ? m[0] : null; }
    const cs = [...w.replace(/\u093C/g, '')];
    for (let i = cs.length - 1; i >= 0; i--) { const c = cs[i]; if (isCons(c) || isVowL(c)) return normL(c); }
    return null;
  }
  function firstLetter(w) { w = w.normalize('NFC'); if (S.lang === 'en') return (w.toLowerCase().match(/[a-z]/) || [null])[0]; const c = [...w.replace(/\u093C/g, '')].find(c => isCons(c) || isVowL(c)); return c ? normL(c) : null; }
  const DEAD = new Set(['ङ', 'ञ', 'ण', 'ॠ', 'ळ', 'x']);
  // ---------- words ----------
  async function load() {
    if (S.lang === 'hi' && !HI) { const t = await (await fetch('../sahaj/hi.tsv')).text(); HI = t.split('\n').map(l => l.split('\t')[0]).filter(w => /^[\u0900-\u097F]{2,}$/.test(w)); ROM = new Map(); HI.forEach((w, r) => { const k = key(roman(w)); if (!ROM.has(k)) ROM.set(k, []); ROM.get(k).push(w); }); }
    if (S.lang === 'en' && !EN) { const t = await (await fetch('en.txt')).text(); EN = t.split('\n').filter(Boolean); }
  }
  const dict = () => S.lang === 'hi' ? HI : EN;
  const CON = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f' };
  const IV = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri' };
  const MS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
  function roman(w) {
    const cs = [...w.normalize('NFC')]; let out = '';
    for (let i = 0; i < cs.length; i++) {
      let c = cs[i]; if (cs[i + 1] === '\u093C') { c = c + '\u093C'; i++; c = c.normalize('NFC'); }
      if (CON[c] != null) { out += CON[c]; const nx = cs[i + 1]; if (!(nx && (MS[nx] && nx !== 'ं' && nx !== 'ँ' && nx !== 'ः' || nx === '्')) && i < cs.length - 1) out += 'a'; }
      else if (IV[c]) out += IV[c]; else if (MS[c]) out += MS[c];
    }
    return out;
  }
  const key = s => s.toLowerCase().replace(/([bcdfgjklmnpqrstvxyz])h/g, '$1').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/f/g, 'p').replace(/ee|ii|y(?=$)/g, 'i').replace(/oo|uu/g, 'u').replace(/(.)\1+/g, '$1').replace(/a/g, '').replace(/[^a-z]/g, '');
  // ---------- game ----------
  async function newGame() {
    await load();
    clearInterval(st.timer); st.chain = []; st.used = new Set(); st.turn = 0; st.over = false;
    if (S.mode === 'phone') { st.names = ['You', 'Phone']; st.scores = [0, 0]; }
    else { const n = +(prompt('How many players? (2 to 6)', String(st.names.length > 2 ? st.names.length : 2)) || 2); st.names = Array.from({ length: Math.max(2, Math.min(6, n)) }, (_, i) => 'Player ' + (i + 1)); st.scores = st.names.map(() => 0); }
    const pool = dict().slice(0, 3000), first = pool[Math.floor(Math.random() * 400) + 20];
    st.chain.push({ w: first, who: -1 }); st.used.add(first); st.need = lastLetter(first);
    labels(); turnStart(); paint();
  }
  function labels() { $('#lYou').textContent = st.names[0]; $('#lThem').textContent = S.mode === 'phone' ? 'Phone' : st.names.slice(1).join(' · '); }
  function turnStart() {
    clearInterval(st.timer); st.left = 15; $('#sTime').textContent = st.left;
    st.timer = setInterval(() => { st.left--; $('#sTime').textContent = st.left; if (st.left <= 0) { clearInterval(st.timer); miss(); } }, 1000);
    if (S.mode === 'phone' && st.turn === 1) setTimeout(phoneMove, 900 + Math.random() * 1500);
    $('#inp').value = ''; $('#sugg').innerHTML = ''; if (!(S.mode === 'phone' && st.turn === 1)) $('#inp').focus();
  }
  function fits(w) { const f = firstLetter(w); return st.need == null || DEAD.has(st.need) || f === st.need; }
  function play(w, forced) {
    if (st.over) return;
    w = w.trim(); if (S.lang === 'en') w = w.toLowerCase(); if (!w) return;
    if (!fits(w)) return toast(`It must start with ${st.need}.`);
    if (st.used.has(w)) return toast('Already used in this game.');
    if (!forced && !dict().includes(w)) { allowAsk(w); return; }
    st.used.add(w); st.chain.push({ w, who: st.turn });
    const g = S.lang === 'hi' ? [...w].filter(c => isCons(c) || isVowL(c)).length : w.length;
    st.scores[st.turn] += 1 + (g >= (S.lang === 'hi' ? 4 : 7) ? 1 : 0);
    st.need = lastLetter(w); next();
  }
  function allowAsk(w) { $('#sugg').innerHTML = ''; const b = el('button', 'chip', `"${esc(w)}" is not on the word list. Allow it`); b.onclick = () => play(w, true); $('#sugg').appendChild(b); }
  function phoneMove() {
    if (st.over || st.turn !== 1) return;
    const pool = dict().slice(0, S.lang === 'hi' ? 9000 : 12000).filter(w => !st.used.has(w) && fits(w));
    if (!pool.length) { toast('The phone could not think of one. Your point!'); st.scores[0] += 2; st.over = true; end('The phone is stuck.'); return; }
    const w = pool[Math.floor(Math.pow(Math.random(), 2) * Math.min(pool.length, 300))]; play(w, true);
  }
  function next() { st.turn = (st.turn + 1) % st.names.length; paint(); turnStart(); }
  function miss() {
    if (st.over) return;
    if (S.mode === 'phone') { end(st.turn === 0 ? 'Time is up for you.' : 'The phone ran out of time.'); return; }
    toast(`${st.names[st.turn]} ran out of time.`); next();
  }
  function end(why) { st.over = true; clearInterval(st.timer); const len = st.chain.length - 1; if (len > S.best) { S.best = len; store.save(); } $('#need').innerHTML = `<b>${esc(why)}</b>${len} words in the chain. Longest so far: ${S.best}. ${S.mode === 'phone' ? `You ${st.scores[0]}, phone ${st.scores[1]}.` : ''}`; }
  $('#btnPass').onclick = () => { if (st.over) return; if (S.mode === 'phone') end('You gave up this one.'); else { toast(`${st.names[st.turn]} passes.`); next(); } };
  function paint() {
    $('#chain').innerHTML = st.chain.map(c => { const w = c.w; let i = -1; for (let k = w.length - 1; k >= 0; k--) { const ch = w[k]; if (isCons(ch) || isVowL(ch) || /[a-z]/i.test(ch)) { i = k; break; } } let j = i + 1; while (j < w.length && /[\u0900-\u0903\u093A-\u094F\u0955-\u0957]/.test(w[j])) j++; return `<span class="${c.who === 0 && S.mode === 'phone' ? 'me' : c.who >= 1 ? 'ph' : ''}">${i >= 0 ? esc(w.slice(0, i)) + '<b>' + esc(w.slice(i, j)) + '</b>' + esc(w.slice(j)) : esc(w)}</span>`; }).join('');
    $('#chain').scrollTop = 1e9;
    if (!st.over) $('#need').innerHTML = `<b>${DEAD.has(st.need) ? '?' : esc(st.need || '')}</b>${S.mode === 'phone' ? (st.turn === 0 ? 'Your turn' : 'The phone is thinking…') : st.names[st.turn] + "'s turn"}${DEAD.has(st.need) ? ': no words start with that, so any letter' : ''}`;
    $('#sYou').textContent = st.scores[0]; $('#sThem').textContent = S.mode === 'phone' ? st.scores[1] : st.scores.slice(1).join(' · '); $('#sLen').textContent = st.chain.length - 1;
  }
  $('#inp').addEventListener('input', () => {
    const v = $('#inp').value.trim(); $('#sugg').innerHTML = '';
    if (S.lang !== 'hi' || !v || /[\u0900-\u097F]/.test(v) || !ROM) return;
    const k = key(v); const hits = (ROM.get(k) || []).concat([...ROM.entries()].filter(([kk]) => kk.startsWith(k) && kk !== k).slice(0, 30).flatMap(e => e[1])).filter(w => fits(w)).slice(0, 6);
    hits.forEach(w => { const b = el('button', 'chip', esc(w)); b.onclick = () => play(w); $('#sugg').appendChild(b); });
  });
  $('#inp').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnSay').click(); });
  $('#btnSay').onclick = () => { if (S.mode === 'phone' && st.turn === 1) return; const v = $('#inp').value.trim(); if (S.lang === 'hi' && v && !/[\u0900-\u097F]/.test(v)) { const b = $('#sugg').querySelector('button'); if (b) return b.click(); return toast('Pick one of the Hindi words, or type in Hindi.'); } play(v); };
  $('#btnNew').onclick = newGame;
  $('#btnMode').onclick = () => { S.mode = S.mode === 'phone' ? 'friends' : 'phone'; store.save(); $('#btnMode').textContent = S.mode === 'phone' ? 'Play with friends' : 'Play against the phone'; newGame(); };
  $('#btnLang').onclick = () => { S.lang = S.lang === 'hi' ? 'en' : 'hi'; store.save(); $('#btnLang').textContent = S.lang === 'hi' ? 'English' : 'हिंदी'; newGame(); };
  $('#btnSet').onclick = () => toast('Hindi words follow the last consonant: पानी ends in न. Words are checked against 20,000 common words from film subtitles (FrequencyWords, CC BY-SA 4.0).', 7000);
  $('#btnStart').onclick = () => { $('#start').hidden = true; newGame(); };
  $('#btnLang').textContent = S.lang === 'hi' ? 'English' : 'हिंदी'; $('#btnMode').textContent = S.mode === 'phone' ? 'Play with friends' : 'Play against the phone';
  window.__ant = { lastLetter, firstLetter, roman, key, play, st, newGame, load, phoneMove };
})();
