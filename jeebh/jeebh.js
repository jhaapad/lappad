/* Jeebh: tongue twisters said out loud, checked by speech recognition. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const store = Kit.store('jeebh.v1', { lang: 'hi', times: 3, best: {}, own: '' }), S = store.set;
  const TW = {
    hi: [
      'कच्चा पापड़ पक्का पापड़',
      'पके पेड़ पर पका पपीता, पका पेड़ या पका पपीता',
      'चंदू के चाचा ने चंदू की चाची को चांदनी चौक में चांदी के चम्मच से चटनी चटाई',
      'खड़क सिंह के खड़कने से खड़कती हैं खिड़कियाँ, खिड़कियों के खड़कने से खड़कता है खड़क सिंह',
      'ऊँट ऊँचा, ऊँट की पीठ ऊँची, ऊँची पूँछ ऊँट की',
      'समझ समझ के समझ को समझो, समझ समझना भी एक समझ है',
      'कच्चे कटहल को कच्ची कैंची से काटा',
      'पीतल के पतीले में पपीता पीला पीला',
      'तोता टूटी टहनी पर टिका',
      'लाल पीली लालू की लाली',
      'दूध की धार से धुली धोती',
      'राजा गोप गोपाल गोपी गोप गोपाल'
    ],
    en: [
      'Red lorry, yellow lorry',
      'Unique New York',
      'She sells seashells by the seashore',
      'Six slippery snails slid slowly seaward',
      'Peter Piper picked a peck of pickled peppers',
      'Which witch is which',
      'Fred fed Ted bread and Ted fed Fred bread',
      'Truly rural',
      'Irish wristwatch',
      'A proper copper coffee pot'
    ]
  };
  let idx = 0, words = [], rec = null, t0 = 0, timer = 0, heard = '', running = false, party = null;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const norm = s => s.normalize('NFC').toLowerCase().replace(/[ँ]/g, 'ं').replace(/़/g, '').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const text = () => S.lang === 'own' ? ($('#own').value.trim() || 'Type your own twister below') : TW[S.lang][idx % TW[S.lang].length];
  const lang = () => S.lang === 'hi' || (S.lang === 'own' && /[\u0900-\u097F]/.test(text())) ? 'hi-IN' : 'en-IN';

  function show(marks) {
    const t = text(); words = t.split(/\s+/);
    $('#tw').innerHTML = words.map((w, i) => `<span class="w ${marks ? (marks[i] ? 'ok' : 'miss') : ''}">${esc(w)}</span>`).join(' ') + `<small>say it ${S.times === 1 ? 'once' : S.times + ' times'}${best() ? ' · your best ' + best().toFixed(1) + 's' : ''}</small>`;
  }
  const best = () => S.best[S.lang + '|' + text() + '|' + S.times];
  // score: how many target words (repeated N times) appear in order in what was heard
  function score(said) {
    const tgt = []; for (let k = 0; k < S.times; k++) tgt.push(...norm(text()));
    const h = norm(said), n = tgt.length, m = h.length;
    const L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
    const eq = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b.slice(0, -1)) || b.startsWith(a.slice(0, -1))));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = eq(tgt[i], h[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const hit = new Array(n).fill(false); let i = 0, j = 0;
    while (i < n && j < m) { if (eq(tgt[i], h[j])) { hit[i] = true; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
    // a word counts as said cleanly if it was caught in every repetition
    const per = norm(text()).length, marks = [];
    for (let w = 0; w < per; w++) { let ok = true; for (let k = 0; k < S.times; k++) ok = ok && hit[k * per + w]; marks.push(ok); }
    // map marks back to display words (display words and normalised words line up except for punctuation)
    const disp = text().split(/\s+/), dm = []; let p = 0; disp.forEach(d => { const nn = norm(d).length; dm.push(nn ? marks.slice(p, p + nn).every(Boolean) : true); p += nn; });
    return { acc: n ? hit.filter(Boolean).length / n : 0, marks: dm };
  }

  function start() {
    if (running) return; running = true; heard = ''; $('#btnMic').classList.add('rec'); $('#btnMic').textContent = 'Listening… let go when done'; $('#out').innerHTML = ''; show();
    t0 = performance.now(); clearInterval(timer); timer = setInterval(() => { $('#clock').textContent = ((performance.now() - t0) / 1000).toFixed(1) + 's'; }, 100);
    if (!SR) return;
    rec = new SR(); rec.lang = lang(); rec.continuous = true; rec.interimResults = true;
    rec.onresult = e => { let s = ''; for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript + ' '; heard = s; };
    rec.onerror = e => { if (e.error === 'not-allowed') toast('The microphone is blocked for this page.'); };
    rec.onend = () => { if (running) try { rec.start(); } catch (err) { } };
    try { rec.start(); } catch (err) { }
  }
  function stop() {
    if (!running) return; running = false; clearInterval(timer);
    const secs = (performance.now() - t0) / 1000; $('#clock').textContent = secs.toFixed(1) + 's';
    $('#btnMic').classList.remove('rec'); $('#btnMic').textContent = 'Hold to say it';
    const finish = () => {
      if (!SR) { $('#out').innerHTML = `<p>${secs.toFixed(1)} seconds. Did every word come out right? <button class="chip" id="selfOk">Yes</button> <button class="chip" id="selfNo">No</button></p>`; $('#selfOk').onclick = () => result(secs, 1, null); $('#selfNo').onclick = () => result(secs, 0, null); return; }
      const r = score(heard); result(secs, r.acc, r.marks);
    };
    if (rec) { rec.onend = null; try { rec.stop(); } catch (err) { } setTimeout(finish, 700); } else finish();
  }
  function result(secs, acc, marks) {
    show(marks); const clean = acc >= .9, key = S.lang + '|' + text() + '|' + S.times;
    let msg = SR ? `<p><span class="big ${clean ? 'ok' : 'bad'}">${Math.round(acc * 100)}%</span> of words caught in <b>${secs.toFixed(1)}s</b>. ${clean ? (best() && secs >= best() ? 'Clean, but slower than your best.' : 'Clean. That counts.') : 'Tongue tied. Words in red slipped.'}</p>` : `<p>${clean ? 'Counted' : 'Not counted'}: <b>${secs.toFixed(1)}s</b></p>`;
    if (clean && (!S.best[key] || secs < S.best[key])) { S.best[key] = secs; msg += '<p class="ok">New best.</p>'; store.save(); show(marks); }
    if (SR && heard.trim()) msg += `<div class="heard">Heard: ${esc(heard.trim())}</div>`;
    $('#out').innerHTML = msg;
    if (party) { party.res.push({ who: party.names[party.turn], secs, acc, clean }); party.turn++; board(); }
  }
  function board() {
    if (!party) { $('#board').innerHTML = ''; return; }
    const done = party.turn >= party.names.length;
    const rank = party.res.slice().sort((a, b) => (b.clean - a.clean) || (a.clean ? a.secs - b.secs : b.acc - a.acc));
    $('#board').innerHTML = (done ? '<h4 style="margin:8px 0">Result</h4>' : `<p class="big" style="font-size:20px">${esc(party.names[party.turn])}, your turn</p>`) +
      (rank.length ? `<table class="t"><tr><th></th><th>Player</th><th>Time</th><th>Words</th></tr>${rank.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.who)}</td><td>${r.secs.toFixed(1)}s</td><td class="${r.clean ? 'ok' : 'bad'}">${Math.round(r.acc * 100)}%</td></tr>`).join('')}</table>` : '') +
      (done ? '<button class="chip" id="again">Same twister, again</button>' : '');
    if (done) $('#again').onclick = () => { party.turn = 0; party.res = []; board(); };
  }

  const mic = $('#btnMic');
  mic.addEventListener('pointerdown', e => { e.preventDefault(); mic.setPointerCapture(e.pointerId); start(); });
  mic.addEventListener('pointerup', stop); mic.addEventListener('pointercancel', stop);
  mic.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } });
  mic.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') stop(); });
  mic.addEventListener('contextmenu', e => e.preventDefault());
  $('#lang').onchange = () => { S.lang = $('#lang').value; idx = 0; $('#own').hidden = S.lang !== 'own'; store.save(); $('#out').innerHTML = ''; show(); };
  $('#times').onchange = () => { S.times = +$('#times').value; store.save(); show(); };
  $('#own').oninput = () => { S.own = $('#own').value; store.save(); show(); };
  $('#btnNext').onclick = () => { if (S.lang === 'own') return; idx = (idx + 1 + Math.floor(Math.random() * (TW[S.lang].length - 1))) % TW[S.lang].length; $('#out').innerHTML = ''; show(); if (party) { party.turn = 0; party.res = []; board(); } };
  $('#btnHear').onclick = () => { const u = new SpeechSynthesisUtterance(text()); u.lang = lang(); u.rate = .9; speechSynthesis.cancel(); speechSynthesis.speak(u); };
  $('#btnBest').onclick = () => { const e = Object.entries(S.best); toast(e.length ? e.slice(-6).map(([k, v]) => k.split('|')[1].slice(0, 24) + '… ' + v.toFixed(1) + 's').join('\n') : 'No clean runs yet.', 6000); };
  $('#btnParty').onclick = () => { const names = $('#players').value.split(/[,\n]/).map(s => s.trim()).filter(Boolean); if (names.length < 2) return toast('Type two or more names, with commas.'); party = { names, turn: 0, res: [] }; board(); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  if (store.data.seen) $('#start').hidden = true;
  $('#lang').value = S.lang; $('#times').value = S.times; $('#own').value = S.own; $('#own').hidden = S.lang !== 'own';
  if (!SR) $('#out').innerHTML = '<p class="warn">This browser has no speech recognition, so Jeebh will time you and you judge whether it was clean.</p>';
  show();
  window.__jeebh = { score: s => score(s), set: (l, t) => { S.lang = l; S.times = t; idx = 0; show(); } };
})();
