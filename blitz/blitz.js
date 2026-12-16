/* Blitz, a speed reader. One word (or a few) at a time, pinned to a fixed point so the eyes never move. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = 'blitz';

  // ---------- settings ----------
  const DEF = {
    wpm: 350, chunk: 1, ramp: true, rampWords: 60,
    pSentence: 2.2, pComma: 1.5, pPara: 3, longWords: true, numbers: true,
    theme: 'night', font: 'serif', size: 56, orp: true, orpColor: '', guides: true, ctx: true, pivot: 38,
    bionic: false, hold: false, sprintSecs: 60, autoSpeed: false, mode: 'word', quiz: true,
  };
  const FONTS = {
    serif: 'Georgia, "Iowan Old Style", "Palatino Linotype", serif',
    sans: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif',
    mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
    slab: 'Rockwell, "Roboto Slab", "Courier New", serif',
    hyper: 'Verdana, Tahoma, "Atkinson Hyperlegible", sans-serif',
  };
  const THEMES = { night: '#0b0c10', paper: '#f6f1e7', sepia: '#e9dcc0', contrast: '#000000', dusk: '#14102a', forest: '#0e1a14' };
  let store = { settings: {}, docs: [], stats: { days: {}, words: 0, ms: 0, best: 0, base: 0 } };
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) store = Object.assign(store, s); } catch (e) {}
  const S = Object.assign({}, DEF, store.settings);
  const save = () => { store.settings = S; try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { store.docs = store.docs.slice(0, 2); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e2) {} } };

  // ---------- samples ----------
  const SAMPLES = [
    { title: 'How this works', text: `Most of the time you spend reading is not spent reading. Your eyes jump along a line in small hops, stop for a fraction of a second, and jump again. Every jump costs time, and every few lines your eyes slide back to check something they already saw.

Blitz takes the jumping away. Each word appears in the same spot, with one letter marked in red. That letter sits close to where your eye naturally lands on a word, so you take the word in without moving at all.

Start a little above your normal pace. Most people read somewhere around two hundred and fifty words a minute. Try three hundred and fifty, and after a few minutes push to four or five hundred. It will feel too fast for the first minute and then, oddly, it won't.

Two things help. First, stop saying the words in your head. You can't speak at five hundred words a minute, but you can see at that speed. Second, don't fight the pauses. Blitz waits a little longer at the end of a sentence and longer still at the end of a paragraph, so your mind has a beat to catch up.

When you finish, check what stuck. A few quick questions will tell you whether you went too fast. If you got them right, go faster next time.` },
    { title: 'A short story', text: `The lighthouse keeper had not spoken to anyone in eleven days when the parcel arrived. It came on the supply boat, wrapped in brown paper and tied with blue string, and it had his name written on it in handwriting he did not know.

He carried it up the hundred and twelve steps and set it on the table beside the lamp. For a long time he simply looked at it. Nobody sent him things. The boat brought flour and oil and newspapers a week old, and once a year a letter from the company reminding him that the light must never go out.

Inside was a small wooden box, and inside the box was a key. There was no note. The key was old and heavy and had a tiny anchor stamped into its bow.

He tried it in every lock he could find. The door at the bottom of the tower. The cupboard where he kept the logbooks. The rusted chest in the store room that had been there longer than he had. Nothing.

That night, when the beam swung out across the water, he saw something he had never noticed before. Far to the north, where the rocks rose out of the sea like broken teeth, a second light was blinking back at him. Three short. Three long. Three short.

He went down to the boat at first light, the key heavy in his pocket.` },
    { title: 'Alice, chapter one', text: `Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, "and what is the use of a book," thought Alice "without pictures or conversations?"

So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.

There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, "Oh dear! Oh dear! I shall be late!" (when she thought it over afterwards, it occurred to her that she ought to have wondered at this, but at the time it all seemed quite natural); but when the Rabbit actually took a watch out of its waistcoat-pocket, and looked at it, and then hurried on, Alice started to her feet, for it flashed across her mind that she had never before seen a rabbit with either a waistcoat-pocket, or a watch to take out of it, and burning with curiosity, she ran across the field after it, and fortunately was just in time to see it pop down a large rabbit-hole under the hedge.

In another moment down went Alice after it, never once considering how in the world she was to get out again.` },
  ];
  const TEST_TEXT = `The city woke slowly that morning. A thin fog lay over the river, and the first trams moved through it with their lights still on, as if they were not quite sure where the street was. On the bridge a man was selling tea from a dented steel urn. He had been there every morning for nine years, and he knew most of his customers by the way they walked rather than by their faces.

A woman in a green coat stopped, as she always did, and asked for her tea without sugar. She was a teacher at the school across the river and she liked to arrive early, before the building filled with noise. Today she seemed distracted. She held the cup with both hands and looked down at the water for a long time.

"They are closing the old library," she said at last. "The one on the corner, with the clock that never works."

The tea seller nodded. He had heard the same thing from the postman. The building was too expensive to repair, people said, and nobody went there anymore. He thought about the afternoons he had spent there as a boy, reading about ships and deserts and men who climbed mountains for no reason at all.

"Somebody should do something," he said.

The woman finished her tea and handed back the cup. "Somebody is," she said, and smiled for the first time, and walked away into the fog.`;
  const DECOYS = 'harbour violin tractor pepper canyon glacier helmet spinach orchestra satellite blanket lantern pyramid walrus carpet saddle cactus envelope compass trumpet pillow anchor volcano magnet ladder dolphin pumpkin rocket mirror kettle feather marble turnip anvil hammock lobster parrot meadow tunnel crystal bucket thunder garlic penguin cricket scissors balloon chimney diamond engine falcon giraffe island jacket kitten lemon monkey needle orange pencil quilt rabbit sugar tiger umbrella velvet window yogurt zebra'.split(' ');
  const STOP = new Set('the a an and or but of to in on at for with from by as is was were are be been being it its this that these those he she they them his her their there then than so not no yes do did does have has had i you we our your my me us what when where which who whom why how all any some each very just only also into out up down over under again once more most such own same too can will would could should may might must shall about after before because while said says said'.split(' '));

  // ---------- text to tokens ----------
  let tokens = [], sentStarts = [], paraOf = [], doc = null;
  function tokenize(text) {
    const out = [], ss = [0], po = [];
    let paras = text.replace(/\r/g, '').split(/\n\s*\n/);
    if (paras.length < 3 && (text.match(/\n/g) || []).length > 4) paras = text.split(/\n+/);
    let p = 0;
    for (const para of paras) {
      const words = para.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
      if (!words.length) continue;
      words.forEach((w, i) => {
        // break very long words (links, compounds) so they fit
        const parts = w.length > 16 ? (w.includes('-') ? w.split(/(?<=-)/) : w.match(/.{1,10}/g).map((x, k, a) => k < a.length - 1 ? x + '-' : x)) : [w];
        parts.forEach((x, k) => {
          const last = k === parts.length - 1;
          out.push({ w: x, end: last && /[.!?…]["'”’)\]]*$/.test(x) && !/^(mr|mrs|ms|dr|st|vs|etc|e\.g|i\.e)\.$/i.test(x) ? 1 : 0,
            comma: last && /[,;:—–]["'”’)\]]*$/.test(x) ? 1 : 0, para: last && i === words.length - 1 ? 1 : 0, num: /\d/.test(x) ? 1 : 0 });
          po.push(p);
          if (out[out.length - 1].end || out[out.length - 1].para) ss.push(out.length);
        });
      });
      p++;
    }
    if (ss[ss.length - 1] >= out.length) ss.pop();
    return { tokens: out, sentStarts: ss, paraOf: po, paras: p };
  }
  const countWords = t => (t.match(/\S+/g) || []).length;

  // ---------- reader state ----------
  const R = { i: 0, playing: false, timer: 0, readSince: 0, startedAt: 0, sessionWords: 0, sessionMs: 0, sprint: 0, sprintEnd: 0, rampN: 0, lastTick: 0, holdDown: false };
  const word = $('word'), wPre = $('wPre'), wOrp = $('wOrp'), wPost = $('wPost'), stage = $('stage');
  const meas = document.createElement('canvas').getContext('2d');

  function orpIndex(s) {
    const core = s.replace(/^[^\p{L}\p{N}]+/u, ''); const lead = s.length - core.length;
    const n = core.replace(/[^\p{L}\p{N}]+$/u, '').length;
    const k = n <= 1 ? 0 : n <= 5 ? 1 : n <= 9 ? 2 : n <= 13 ? 3 : 4;
    return Math.min(s.length - 1, lead + k);
  }
  function chunkAt(i) { const n = Math.max(1, S.chunk); const a = []; for (let k = i; k < Math.min(tokens.length, i + n); k++) { a.push(tokens[k]); if (tokens[k].end || tokens[k].para || (n > 1 && tokens[k].comma)) break; } return a; }
  function show(i) {
    const ch = chunkAt(i); if (!ch.length) return;
    const s = ch.map(t => t.w).join(' ');
    let k = S.chunk > 1 ? Math.min(s.length - 1, Math.max(0, Math.floor(s.length * .35))) : orpIndex(s);
    if (S.chunk > 1) { while (k > 0 && s[k] === ' ') k--; }
    wPre.textContent = s.slice(0, k); wOrp.textContent = s.slice(k, k + 1); wPost.textContent = s.slice(k + 1);
    wOrp.className = S.orp ? 'orp' : '';
    const cs = getComputedStyle(word); meas.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const wp = meas.measureText(s.slice(0, k)).width, wo = meas.measureText(s.slice(k, k + 1)).width, wall = meas.measureText(s).width;
    const W = stage.clientWidth; let pivot = W * S.pivot / 100; let left = pivot - wp - wo / 2;
    if (left + wall > W - 10) left = Math.max(10, W - 10 - wall);
    if (left < 10) left = 10;
    word.style.left = left + 'px';
    showCtx(i, ch.length); updateFlow(i, ch.length);
    updateProgress();
    return ch;
  }
  function delayFor(ch) {
    const base = 60000 / effWpm();
    let m = 0;
    for (const t of ch) {
      let d = 1;
      const len = t.w.replace(/[^\p{L}\p{N}]/gu, '').length;
      if (S.longWords && len > 7) d += (len - 7) * .07;
      if (S.longWords && len <= 2) d -= .15;
      if (S.numbers && t.num) d += .35;
      m += d;
    }
    const last = ch[ch.length - 1];
    if (last.para) m *= S.pPara; else if (last.end) m *= S.pSentence; else if (last.comma) m *= S.pComma;
    return base * m;
  }
  function effWpm() {
    if (!S.ramp || R.rampN >= S.rampWords) return S.wpm;
    return S.wpm * (.6 + .4 * R.rampN / S.rampWords);
  }
  function step() {
    if (!R.playing) return;
    if (R.i >= tokens.length) return finish();
    if (R.sprint && performance.now() >= R.sprintEnd) return finish(true);
    const ch = show(R.i);
    const d = delayFor(ch);
    R.i += ch.length; R.rampN += ch.length; R.sessionWords += ch.length;
    if (S.autoSpeed && R.rampN % 150 < ch.length && R.rampN > 100) { S.wpm = Math.min(1200, S.wpm + 10); $('wpmNow').textContent = S.wpm; }
    R.timer = setTimeout(step, d);
  }
  function play() {
    if (!tokens.length || R.playing) return;
    if (R.i >= tokens.length) R.i = 0;
    R.playing = true; R.startedAt = performance.now(); R.rampN = 0;
    document.body.classList.add('playing'); $('btnPlay').textContent = '❚❚'; $('btnPlay').setAttribute('aria-label', 'Pause');
    step();
  }
  function pause() {
    if (!R.playing) return;
    R.playing = false; clearTimeout(R.timer);
    R.sessionMs += performance.now() - R.startedAt;
    document.body.classList.remove('playing'); $('btnPlay').textContent = '▶'; $('btnPlay').setAttribute('aria-label', 'Play');
    // step back to the word on screen so a resume repeats it
    R.i = Math.max(0, R.i - chunkAt(Math.max(0, R.i - 1)).length);
    savePos(); logStats();
  }
  function sentenceIndex(i) { let lo = 0, hi = sentStarts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (sentStarts[m] <= i) lo = m; else hi = m - 1; } return lo; }
  function jumpSentence(dir) {
    const was = R.playing; if (was) pause();
    const si = sentenceIndex(R.i);
    const target = dir < 0 ? (R.i - sentStarts[si] > 2 ? sentStarts[si] : sentStarts[Math.max(0, si - 1)]) : sentStarts[Math.min(sentStarts.length - 1, si + 1)];
    R.i = target; show(R.i); savePos();
    if (was) play();
  }
  function seek(frac) { const was = R.playing; if (was) pause(); R.i = Math.max(0, Math.min(tokens.length - 1, Math.round(frac * tokens.length))); R.i = sentStarts[sentenceIndex(R.i)]; show(R.i); savePos(); if (was) play(); }

  // context line: the current sentence with the word underlined
  function showCtx(i, n) {
    if (!S.ctx || S.mode === 'flow') { $('ctx').textContent = ''; return; }
    const si = sentenceIndex(i); const a = sentStarts[si], b = sentStarts[si + 1] ?? tokens.length;
    const lo = Math.max(a, i - 14), hi = Math.min(b, i + n + 14);
    const ctx = $('ctx'); ctx.textContent = '';
    if (lo > a) ctx.append('… ');
    for (let k = lo; k < hi; k++) {
      if (k === i) { const m = document.createElement('mark'); m.textContent = tokens.slice(i, i + n).map(t => t.w).join(' '); ctx.append(m, ' '); k += n - 1; }
      else ctx.append(tokens[k].w + ' ');
    }
    if (hi < b) ctx.append('…');
  }

  // flow view: whole text with a moving highlight
  let flowSpans = [], flowBuilt = false, lastNow = [];
  function buildFlow() {
    const f = $('flow'); f.textContent = ''; flowSpans = [];
    f.classList.toggle('bionic', S.bionic);
    let p = document.createElement('p');
    tokens.forEach((t, k) => {
      const s = document.createElement('span');
      if (S.bionic) { const n = Math.ceil(t.w.length * .45); const b = document.createElement('b'); b.textContent = t.w.slice(0, n); s.append(b, t.w.slice(n)); } else s.textContent = t.w;
      s.dataset.i = k; p.append(s, ' '); flowSpans.push(s);
      if (t.para) { f.append(p); p = document.createElement('p'); }
    });
    if (p.childNodes.length) f.append(p);
    flowBuilt = true;
  }
  function updateFlow(i, n) {
    if (S.mode !== 'flow') return;
    if (!flowBuilt) buildFlow();
    for (const s of lastNow) s.classList.remove('now');
    lastNow = [];
    for (let k = i; k < i + n && k < flowSpans.length; k++) { flowSpans[k].classList.add('now'); lastNow.push(flowSpans[k]); }
    // mark read words cheaply: only near the cursor
    for (let k = Math.max(0, i - 40); k < i; k++) flowSpans[k].classList.add('read');
    for (let k = i; k < Math.min(flowSpans.length, i + 40); k++) flowSpans[k].classList.remove('read');
    const el = flowSpans[i]; if (el) { const f = $('flow'); const y = el.offsetTop - f.clientHeight * .33; if (Math.abs(f.scrollTop - y) > 40) f.scrollTo({ top: y, behavior: R.playing ? 'smooth' : 'auto' }); }
  }
  function setMode(m) {
    S.mode = m; save();
    $('modeWord').classList.toggle('on', m === 'word'); $('modeFlow').classList.toggle('on', m === 'flow');
    $('flow').hidden = m !== 'flow'; word.hidden = m === 'flow';
    stage.querySelectorAll('.tick').forEach(t => t.hidden = m === 'flow');
    if (m === 'flow') { flowBuilt = false; buildFlow(); }
    if (tokens.length) show(Math.min(R.i, tokens.length - 1));
  }

  function updateProgress() {
    const f = tokens.length ? R.i / tokens.length : 0;
    $('scrub').value = Math.round(f * 1000); $('scrub').max = 1000;
    $('posTxt').textContent = `${Math.round(f * 100)}% · word ${Math.min(R.i + 1, tokens.length).toLocaleString()} of ${tokens.length.toLocaleString()}`;
    const left = (tokens.length - R.i) / S.wpm * 1.12; // pauses add about a tenth
    $('leftTxt').textContent = left < 1 ? `${Math.max(1, Math.round(left * 60))} s left` : `${Math.round(left)} min left`;
    if (R.sprint) { const s = Math.max(0, Math.ceil((R.sprintEnd - performance.now()) / 1000)); $('sprintClock').textContent = R.playing ? s + 's' : $('sprintClock').textContent; }
  }

  // ---------- docs and stats ----------
  function savePos() { if (!doc) return; doc.pos = R.i; doc.updated = Date.now(); store.docs = [doc, ...store.docs.filter(d => d.id !== doc.id)].slice(0, 6); save(); }
  function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  function logStats() {
    if (!R.sessionWords) return;
    const st = store.stats; const k = today();
    st.days[k] = (st.days[k] || 0) + R.sessionWords; st.words += R.sessionWords; st.ms += R.sessionMs;
    if (R.sessionMs > 20000) st.best = Math.max(st.best || 0, Math.round(R.sessionWords / (R.sessionMs / 60000)));
    R.lastSession = { words: R.sessionWords, ms: R.sessionMs };
    R.sessionWords = 0; R.sessionMs = 0; save(); renderStats();
  }
  function streak() { let n = 0; const d = new Date(); for (;;) { const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (store.stats.days[k]) { n++; d.setDate(d.getDate() - 1); } else if (n === 0 && k === today()) { d.setDate(d.getDate() - 1); } else break; } return n; }
  function renderStats() {
    const st = store.stats, el = $('stats'); el.textContent = '';
    if (!st.words && !st.base) return;
    const add = (v, l) => { const d = document.createElement('div'); d.className = 'stat'; d.innerHTML = `<b>${v}</b>${l}`; el.append(d); };
    add((st.days[today()] || 0).toLocaleString(), 'words today');
    add(st.words.toLocaleString(), 'words in all');
    if (st.base) add(st.base, 'your normal speed');
    if (st.best) add(st.best, 'best average speed');
    const s = streak(); if (s > 1) add(s + ' days', 'reading streak');
  }
  function renderRecent() {
    const ul = $('recent'); ul.textContent = '';
    const docs = store.docs.filter(d => d.text);
    $('recentBox').hidden = !docs.length;
    for (const d of docs) {
      const li = document.createElement('li');
      const pct = Math.round(100 * (d.pos || 0) / Math.max(1, d.len));
      li.innerHTML = `<span class="t"></span><span class="bar"><i style="width:${pct}%"></i></span><span class="p">${pct}%</span><button class="x" aria-label="Remove">×</button>`;
      li.querySelector('.t').textContent = d.title;
      li.onclick = e => { if (e.target.classList.contains('x')) { store.docs = store.docs.filter(x => x.id !== d.id); save(); renderRecent(); return; } openDoc(d); };
      ul.append(li);
    }
  }

  // ---------- views ----------
  function view(name) {
    for (const v of ['setup', 'reader', 'test']) $(v).hidden = v !== name;
    $('btnLib').hidden = name === 'setup';
    $('done').hidden = true;
    if (name !== 'reader') { pause(); document.body.classList.remove('playing'); }
    if (name === 'setup') { renderStats(); renderRecent(); }
  }
  function titleOf(text) { const first = text.trim().split(/\n/)[0].replace(/\s+/g, ' '); return first.length > 60 ? first.slice(0, 57) + '…' : first || 'Untitled'; }
  function openText(text, opts = {}) {
    const t = tokenize(text); if (!t.tokens.length) return;
    tokens = t.tokens; sentStarts = t.sentStarts; paraOf = t.paraOf;
    doc = opts.doc || { id: Date.now().toString(36), title: opts.title || titleOf(text), text: text.length < 400000 ? text : '', pos: 0, len: tokens.length, updated: Date.now() };
    doc.len = tokens.length;
    R.i = Math.min(doc.pos || 0, tokens.length - 1); R.sprint = 0; R.sprintEnd = 0; $('sprintClock').hidden = true;
    if (!opts.sprint) savePos();
    view('reader'); flowBuilt = false; setMode(S.mode); $('wpmNow').textContent = S.wpm;
    requestAnimationFrame(() => show(R.i));
  }
  function openDoc(d) { openText(d.text, { doc: d }); }

  // ---------- finish and quiz ----------
  function finish(sprint) {
    const wasSprint = R.sprint; pause(); logStats();
    const ls = R.lastSession || { words: 0, ms: 1 };
    const wpm = Math.round(ls.words / Math.max(1e-6, ls.ms / 60000));
    $('doneHead').textContent = wasSprint ? 'Time' : 'Finished';
    const f = $('doneFacts'); f.textContent = '';
    const add = (v, l) => { const d = document.createElement('div'); d.className = 'stat'; d.innerHTML = `<b>${v}</b>${l}`; f.append(d); };
    add(ls.words.toLocaleString(), 'words read');
    add(ls.ms > 2000 ? wpm : '–', 'words a minute');
    if (store.stats.base && ls.ms > 2000) add((wpm / store.stats.base).toFixed(1) + '×', 'your normal speed');
    add((store.stats.days[today()] || 0).toLocaleString(), 'words today');
    $('quiz').textContent = ''; $('btnQuiz').hidden = !S.quiz || tokens.length < 40;
    R.quizRange = [Math.max(0, R.i - (wasSprint ? ls.words : tokens.length)), R.i];
    $('done').hidden = false;
    if (!wasSprint && doc) { doc.pos = 0; savePos(); }
  }
  function makeQuiz(lo, hi) {
    const seen = new Set(), pool = [];
    for (let k = lo; k < hi; k++) { const w = tokens[k].w.toLowerCase().replace(/[^\p{L}]/gu, ''); if (w.length >= 5 && !STOP.has(w) && !seen.has(w)) { seen.add(w); pool.push(w); } }
    const all = new Set(tokens.map(t => t.w.toLowerCase().replace(/[^\p{L}]/gu, '')));
    const decoys = DECOYS.filter(d => !all.has(d));
    const pick = a => a.splice(Math.floor(Math.random() * a.length), 1)[0];
    const qs = [];
    for (let n = 0; n < 4 && pool.length && decoys.length >= 3; n++) {
      const real = pick(pool); const opts = [real, pick(decoys), pick(decoys), pick(decoys)].sort(() => Math.random() - .5);
      qs.push({ real, opts });
    }
    // one "not there" question: three real, one decoy
    if (pool.length >= 3 && decoys.length) { const d = pick(decoys); qs.push({ real: d, opts: [pick(pool), pick(pool), pick(pool), d].sort(() => Math.random() - .5), odd: true }); }
    return qs;
  }
  function runQuiz() {
    const [lo, hi] = R.quizRange || [0, tokens.length];
    const qs = makeQuiz(lo, hi); const box = $('quiz'); box.textContent = '';
    let answered = 0, right = 0;
    const score = document.createElement('p'); score.className = 'score';
    qs.forEach((q, n) => {
      const d = document.createElement('div'); d.className = 'q';
      d.innerHTML = `<p>${n + 1}. ${q.odd ? 'Which word was <b>not</b> in the text?' : 'Which word was in the text?'}</p><div class="opts"></div>`;
      for (const o of q.opts) {
        const b = document.createElement('button'); b.textContent = o;
        b.onclick = () => {
          if (d.dataset.done) return; d.dataset.done = 1; answered++;
          const ok = o === q.real; if (ok) right++;
          b.classList.add(ok ? 'right' : 'wrong');
          if (!ok) [...d.querySelectorAll('button')].find(x => x.textContent === q.real).classList.add('right');
          if (answered === qs.length) {
            const pct = right / qs.length;
            score.textContent = `${right} of ${qs.length}. ` + (pct === 1 ? 'Try 50 words a minute faster next time.' : pct >= .6 ? 'That speed works for you.' : 'Slow down by about 50 words a minute.');
            if (pct === 1) { S.wpm = Math.min(1200, S.wpm + 50); save(); syncQuick(); }
            if (pct < .6) { S.wpm = Math.max(150, S.wpm - 50); save(); syncQuick(); }
          }
        };
        d.querySelector('.opts').append(b);
      }
      box.append(d);
    });
    box.append(score); $('btnQuiz').hidden = true;
  }

  // ---------- speed test ----------
  let testStart = 0;
  function startTest() {
    view('test');
    const t = $('testText'); t.textContent = '';
    TEST_TEXT.split(/\n\s*\n/).forEach(p => { const e = document.createElement('p'); e.textContent = p; t.append(e); });
    $('testIntro').textContent = 'Read this the way you normally would, then press Done. No skimming.';
    scrollTo(0, 0); testStart = performance.now();
  }
  function endTest() {
    const mins = (performance.now() - testStart) / 60000; const n = countWords(TEST_TEXT);
    if (mins < .2) { $('testIntro').textContent = 'That was under 12 seconds, which is faster than anyone really reads. Take it at your normal pace and press Done at the end.'; scrollTo(0, 0); testStart = performance.now(); return; }
    const wpm = Math.round(n / Math.max(mins, .05));
    store.stats.base = Math.max(80, Math.min(1500, wpm));
    S.wpm = Math.max(200, Math.min(900, Math.round(store.stats.base * 1.5 / 25) * 25)); save(); syncQuick();
    // reuse the quiz on the test passage
    const t = tokenize(TEST_TEXT); tokens = t.tokens; sentStarts = t.sentStarts; doc = null; R.quizRange = [0, tokens.length];
    $('doneHead').textContent = 'Your normal speed';
    const f = $('doneFacts'); f.textContent = '';
    f.innerHTML = `<div class="stat"><b>${store.stats.base}</b>words a minute</div><div class="stat"><b>${S.wpm}</b>where Blitz will start you</div>`;
    $('quiz').textContent = ''; $('btnQuiz').hidden = false; $('done').hidden = false;
  }

  // ---------- settings panel ----------
  function buildPanel() {
    const b = $('panelBody'); b.textContent = '';
    const grp = t => { const h = document.createElement('div'); h.className = 'grp'; h.textContent = t; b.append(h); };
    const slider = (key, label, min, max, st, fmt, help, after) => {
      const d = document.createElement('div'); d.className = 'set';
      d.innerHTML = `<div class="lab"><span>${label}</span><span></span></div><input type="range" min="${min}" max="${max}" step="${st}">${help ? `<div class="help">${help}</div>` : ''}`;
      const inp = d.querySelector('input'), out = d.querySelector('.lab span:last-child');
      inp.value = S[key]; out.textContent = fmt(S[key]);
      inp.oninput = () => { S[key] = +inp.value; out.textContent = fmt(S[key]); save(); after && after(); };
      b.append(d);
    };
    const toggle = (key, label, help, after) => {
      const d = document.createElement('label'); d.className = 'set toggle';
      d.innerHTML = `<span><span>${label}</span>${help ? `<div class="help">${help}</div>` : ''}</span><input type="checkbox">`;
      const inp = d.querySelector('input'); inp.checked = !!S[key];
      inp.onchange = () => { S[key] = inp.checked; save(); after && after(); };
      b.append(d);
    };
    const choice = (key, label, opts, after) => {
      const d = document.createElement('div'); d.className = 'set';
      d.innerHTML = `<div class="lab"><span>${label}</span></div><div class="opts"></div>`;
      for (const [v, t, sw] of opts) {
        const btn = document.createElement('button'); btn.textContent = sw ? '' : t; if (sw) { btn.className = 'swatch'; btn.style.background = sw; btn.title = t; btn.setAttribute('aria-label', t); }
        if (String(S[key]) === String(v)) btn.classList.add('on');
        btn.onclick = () => { S[key] = v; save(); d.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === btn)); after && after(); };
        d.querySelector('.opts').append(btn);
      }
      b.append(d);
    };
    grp('Speed');
    slider('wpm', 'Words a minute', 100, 1200, 25, v => v, '', () => { $('wpmNow').textContent = S.wpm; syncQuick(); });
    choice('chunk', 'Words per flash', [[1, 'One'], [2, 'Two'], [3, 'Three'], [4, 'Four']], () => tokens.length && show(R.i));
    toggle('ramp', 'Warm up', 'Starts each run at 60% speed and climbs to full speed.');
    slider('rampWords', 'Warm up length', 20, 200, 10, v => v + ' words');
    toggle('autoSpeed', 'Creep faster', 'Adds 10 words a minute every 150 words while you read.');
    grp('Pauses');
    slider('pSentence', 'End of a sentence', 1, 4, .1, v => '×' + (+v).toFixed(1));
    slider('pComma', 'Comma or colon', 1, 3, .1, v => '×' + (+v).toFixed(1));
    slider('pPara', 'End of a paragraph', 1, 6, .25, v => '×' + (+v).toFixed(2));
    toggle('longWords', 'Longer words stay longer', 'Short words flash quicker, long ones get extra time.');
    toggle('numbers', 'Numbers stay longer');
    grp('Look');
    choice('theme', 'Theme', Object.entries(THEMES).map(([k, c]) => [k, k, c]), applyLook);
    choice('font', 'Font', [['serif', 'Serif'], ['sans', 'Sans'], ['rounded', 'Rounded'], ['mono', 'Mono'], ['slab', 'Slab'], ['hyper', 'Wide']], applyLook);
    slider('size', 'Text size', 28, 110, 2, v => v + ' px', '', applyLook);
    slider('pivot', 'Focus point', 25, 55, 1, v => v + '% from the left', 'Where the red letter sits on screen.', applyLook);
    choice('orpColor', 'Focus letter colour', [['', 'Theme'], ['#ff4d5e', 'Red', '#ff4d5e'], ['#ffb020', 'Amber', '#ffb020'], ['#35d07f', 'Green', '#35d07f'], ['#4aa8ff', 'Blue', '#4aa8ff'], ['#c06bff', 'Violet', '#c06bff']], applyLook);
    toggle('orp', 'Mark the focus letter', '', () => tokens.length && show(R.i));
    toggle('guides', 'Guide marks', 'Two small ticks above and below the focus letter.', applyLook);
    toggle('ctx', 'Show the sentence underneath', 'Faint context, so you never lose your place.', applyLook);
    toggle('bionic', 'Bold word starts in Flow view', 'Bolds the first half of each word so the eye skims along.', () => { flowBuilt = false; if (S.mode === 'flow') { buildFlow(); show(R.i); } });
    grp('Ways to read');
    toggle('hold', 'Hold to read', 'Words only move while you press and hold the screen or the space bar.');
    slider('sprintSecs', 'Sprint length', 30, 300, 15, v => v + ' s');
    toggle('quiz', 'Quiz at the end', 'A few quick questions to check what stuck.');
    grp('Your data');
    const clr = document.createElement('div'); clr.className = 'set';
    clr.innerHTML = '<div class="opts"><button id="clrStats">Reset stats</button><button id="clrDocs">Forget saved texts</button></div><div class="help">Everything stays in this browser. Nothing is uploaded.</div>';
    b.append(clr);
    $('clrStats').onclick = () => { store.stats = { days: {}, words: 0, ms: 0, best: 0, base: 0 }; save(); renderStats(); };
    $('clrDocs').onclick = () => { store.docs = []; save(); renderRecent(); };
  }
  function applyLook() {
    document.body.className = document.body.className.replace(/theme-\w+/, '') + ' theme-' + S.theme;
    document.body.classList.toggle('noguides', !S.guides); document.body.classList.toggle('noctx', !S.ctx);
    if (R.playing) document.body.classList.add('playing');
    const r = document.documentElement.style;
    r.setProperty('--font', FONTS[S.font] || FONTS.serif); r.setProperty('--size', S.size + 'px'); r.setProperty('--pivot', S.pivot + '%');
    if (S.orpColor) r.setProperty('--orp', S.orpColor); else r.removeProperty('--orp');
    document.querySelector('meta[name=theme-color]').content = THEMES[S.theme];
    if (tokens.length && !$('reader').hidden) show(Math.min(R.i, tokens.length - 1));
  }
  function syncQuick() { $('wpmQuick').value = S.wpm; $('wpmQuickOut').textContent = S.wpm + ' wpm'; $('wpmNow').textContent = S.wpm; updateMeta(); }
  function updateMeta() {
    const n = countWords($('txt').value);
    $('btnGo').disabled = !n; $('btnSprint').disabled = !n;
    $('txtMeta').textContent = n ? `${n.toLocaleString()} words · about ${Math.max(1, Math.round(n / S.wpm * 1.12))} min at ${S.wpm} · ${Math.max(1, Math.round(n / 240))} min at a normal pace` : '';
  }

  // ---------- file input ----------
  async function readFile(f) {
    let t = await f.text();
    if (/\.html?$/i.test(f.name) || /<html|<body|<p[\s>]/i.test(t.slice(0, 2000))) {
      const d = new DOMParser().parseFromString(t, 'text/html'); d.querySelectorAll('script,style,nav,header,footer,noscript').forEach(e => e.remove());
      t = [...d.body.querySelectorAll('h1,h2,h3,p,li,blockquote')].map(e => e.textContent.trim()).filter(Boolean).join('\n\n') || d.body.textContent;
    } else if (/\.(srt|vtt)$/i.test(f.name)) {
      t = t.split(/\n/).filter(l => l.trim() && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^WEBVTT/.test(l)).join(' ');
    }
    $('txt').value = t.trim(); updateMeta();
  }

  // ---------- wiring ----------
  SAMPLES.forEach(s => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = 'Try: ' + s.title; b.onclick = () => { $('txt').value = s.text; updateMeta(); }; $('samples').append(b); });
  $('txt').addEventListener('input', updateMeta);
  $('btnPaste').onclick = async () => { try { const t = await navigator.clipboard.readText(); if (t) { $('txt').value = t; updateMeta(); } } catch (e) { $('txt').focus(); $('txtMeta').textContent = 'Your browser blocked pasting from here. Long press in the box and choose Paste.'; } };
  $('btnClear').onclick = () => { $('txt').value = ''; updateMeta(); };
  $('file').onchange = e => { const f = e.target.files[0]; if (f) readFile(f); e.target.value = ''; };
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) readFile(f); else { const t = e.dataTransfer.getData('text'); if (t) { $('txt').value = t; updateMeta(); } } });
  $('wpmQuick').oninput = () => { S.wpm = +$('wpmQuick').value; save(); syncQuick(); };
  $('btnGo').onclick = () => { const t = $('txt').value; const same = store.docs.find(d => d.text === t); same ? openDoc(same) : openText(t); };
  $('btnSprint').onclick = () => { const t = $('txt').value; openText(t, { sprint: true, title: titleOf(t) }); R.sprint = S.sprintSecs; $('sprintClock').hidden = false; $('sprintClock').textContent = S.sprintSecs + 's'; };
  $('btnTest').onclick = startTest; $('btnTestDone').onclick = endTest;
  $('btnLib').onclick = () => { view('setup'); };
  $('btnBack').onclick = () => jumpSentence(-1); $('btnFwd').onclick = () => jumpSentence(1);
  const nudge = d => { S.wpm = Math.max(100, Math.min(1200, S.wpm + d)); save(); syncQuick(); };
  $('btnSlow').onclick = () => nudge(-25); $('btnFast').onclick = () => nudge(25);
  $('scrub').oninput = () => seek($('scrub').value / 1000);
  $('modeWord').onclick = () => setMode('word'); $('modeFlow').onclick = () => setMode('flow');
  $('btnSet').onclick = () => { buildPanel(); $('panel').hidden = false; };
  $('btnClose').onclick = () => { $('panel').hidden = true; };
  $('btnQuiz').onclick = runQuiz;
  $('btnAgain').onclick = () => { $('done').hidden = true; view('setup'); };
  // a sprint's clock starts on the first play
  function startPlay() { if (R.sprint && !R.sprintEnd) R.sprintEnd = performance.now() + R.sprint * 1000; play(); }
  $('btnPlay').onclick = () => R.playing ? pause() : startPlay();
  setInterval(() => { if (R.sprint && R.playing) { const s = Math.max(0, Math.ceil((R.sprintEnd - performance.now()) / 1000)); $('sprintClock').textContent = s + 's'; } }, 250);

  // stage: tap zones, or hold to read
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.flow') && S.mode === 'flow' && !S.hold) { const sp = e.target.closest('span[data-i]'); if (sp) { const was = R.playing; pause(); R.i = +sp.dataset.i; show(R.i); savePos(); if (was) startPlay(); } return; }
    if (S.hold) { R.holdDown = true; startPlay(); return; }
    const x = e.clientX / stage.clientWidth;
    if (x < .25) jumpSentence(-1); else if (x > .75) jumpSentence(1); else (R.playing ? pause() : startPlay());
  });
  const release = () => { if (S.hold && R.holdDown) { R.holdDown = false; pause(); } };
  stage.addEventListener('pointerup', release); stage.addEventListener('pointercancel', release); stage.addEventListener('pointerleave', release);
  document.addEventListener('keydown', e => {
    if ($('reader').hidden || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    if (e.code === 'Space') { e.preventDefault(); if (S.hold) { if (!e.repeat) startPlay(); } else (R.playing ? pause() : startPlay()); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); jumpSentence(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); jumpSentence(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); nudge(25); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); nudge(-25); }
    else if (e.key === 'f') setMode(S.mode === 'flow' ? 'word' : 'flow');
    else if (e.key === 'Escape') view('setup');
  });
  document.addEventListener('keyup', e => { if (e.code === 'Space' && S.hold) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('resize', () => { if (tokens.length && !$('reader').hidden) show(Math.min(R.i, tokens.length - 1)); });

  // a shared link can carry text: #t=...
  try { const h = new URLSearchParams(location.hash.slice(1)); if (h.get('t')) $('txt').value = h.get('t'); } catch (e) {}
  applyLook(); syncQuick(); renderStats(); renderRecent();
  window.__blitz = { S, R, get tokens() { return tokens; }, openText, play: startPlay, pause, seek, jumpSentence, setMode, finish, runQuiz, startTest, endTest, tokenize, orpIndex };
})();
