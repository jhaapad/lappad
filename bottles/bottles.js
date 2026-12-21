/* Bottles: tune glass bottles with water by ear, through the microphone, then play songs on them. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'tap', scale: 'sargam', n: 8, names: 'sargam' };
  const store = Kit.store('bottles.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const SC = {
    sargam: { name: 'Sargam (Bilawal)', semi: [0, 2, 4, 5, 7, 9, 11, 12], codes: ['S', 'R', 'G', 'M', 'P', 'D', 'N', "S'"] },
    bhupali: { name: 'Bhupali', semi: [0, 2, 4, 7, 9, 12], codes: ['S', 'R', 'G', 'P', 'D', "S'"] },
    yaman: { name: 'Yaman', semi: [0, 2, 4, 6, 7, 9, 11, 12], codes: ['S', 'R', 'G', 'm', 'P', 'D', 'N', "S'"] },
    penta: { name: 'Pentatonic', semi: [0, 2, 4, 7, 9, 12], codes: ['S', 'R', 'G', 'P', 'D', "S'"] },
  };
  const SARGAM = { S: 'Sa', R: 'Re', G: 'Ga', M: 'Ma', m: "Ma'", P: 'Pa', D: 'Dha', N: 'Ni', "S'": "Sa'" };
  const SOLFA = { S: 'do', R: 're', G: 'mi', M: 'fa', m: 'fi', P: 'sol', D: 'la', N: 'ti', "S'": "do'" };
  const LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const SONGS = [
    ['Up and down the scale', "S R G M P D N S' S' N D P M G R S"],
    ['Twinkle, twinkle', 'S S P P D D P M M G G R R S P P M M G G R P P M M G G R S S P P D D P M M G G R R S'],
    ['Ode to joy', 'G G M P P M G R S S R G G R R G G M P P M G R S S R G R S S'],
    ['Jingle bells', 'G G G G G G G P S R G M M M M M G G G G R R G R P'],
    ['Mary had a little lamb', 'G R S R G G G R R R G P P G R S R G G G G R R G R S'],
    ['A Bhupali phrase', "S R G P D S' S' D P G R S G R S R G P D P G R S"],
  ];
  const st = { ac: null, an: null, buf: new Float32Array(2048), stream: null, on: false, sel: 0, base: store.data.base || null, tuned: store.data.tuned || [], hist: [], heard: null, heardT: 0, stableT: 0, song: null, demo: false, lv: [], simT: 0, lastHit: 0 };
  const scale = () => { const s = SC[S.scale]; const k = Math.min(S.n, s.semi.length); return { semi: s.semi.slice(0, k), codes: s.codes.slice(0, k) }; };
  const nameOf = code => S.names === 'solfa' ? SOLFA[code] : SARGAM[code];
  const target = i => st.base ? st.base * Math.pow(2, scale().semi[i] / 12) : null;
  const letter = f => { const m = Math.round(12 * Math.log2(f / 440)) + 57; return LETTERS[((m % 12) + 12) % 12] + Math.floor(m / 12); };
  function levels() { const n = scale().semi.length; st.lv = Array.from({ length: n }, (_, i) => store.data.lv && store.data.lv[i] != null ? store.data.lv[i] : S.mode === 'tap' ? 0.78 - i * 0.07 : 0.22 + i * 0.07); }
  levels();

  // ---------- pitch ----------
  function detect(x, sr, lo, hi) {
    const n = x.length, minL = Math.max(2, Math.floor(sr / hi)), maxL = Math.min(n >> 1, Math.ceil(sr / lo)), nsdf = new Float32Array(maxL + 2);
    for (let L = minL - 1; L <= maxL + 1; L++) { let r = 0, m = 0; const N = n - L; for (let i = 0; i < N; i++) { const a = x[i], b = x[i + L]; r += a * b; m += a * a + b * b; } nsdf[L] = m > 0 ? 2 * r / m : 0; }
    let best = 0; for (let L = minL; L <= maxL; L++) if (nsdf[L] > best) best = nsdf[L];
    if (best < 0.7) return 0;
    for (let L = minL; L <= maxL; L++) if (nsdf[L] >= 0.9 * best && nsdf[L] >= nsdf[L - 1] && nsdf[L] >= nsdf[L + 1]) { const a = nsdf[L - 1], b = nsdf[L], c = nsdf[L + 1], den = a - 2 * b + c; return sr / (L + (den ? 0.5 * (a - c) / den : 0)); }
    return 0;
  }
  async function ctx() { if (!st.ac) { st.ac = new (window.AudioContext || window.webkitAudioContext)(); st.an = st.ac.createAnalyser(); st.an.fftSize = 2048; st.an.smoothingTimeConstant = 0; } if (st.ac.state === 'suspended') await st.ac.resume().catch(() => {}); return st.ac; }
  async function listen() {
    await ctx();
    try { st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { toast('Bottles needs the microphone to hear your bottles. You can still try it without bottles.', 4500); return false; }
    st.ac.createMediaStreamSource(st.stream).connect(st.an); st.on = true; return true;
  }
  function stopListen() { if (st.stream) st.stream.getTracks().forEach(t => t.stop()); st.stream = null; st.on = false; }
  function grab() {
    if (st.demo) return;
    if (!st.on) return;
    st.an.getFloatTimeDomainData(st.buf);
    let e = 0; for (let i = 0; i < st.buf.length; i++) e += st.buf[i] * st.buf[i];
    if (Math.sqrt(e / st.buf.length) < 0.012) return;
    const f = detect(st.buf, st.ac.sampleRate, 80, 4000);
    if (f) heard(f);
  }
  function heard(f) {
    const now = performance.now();
    st.hist.push([now, f]); while (st.hist.length && now - st.hist[0][0] > 400) st.hist.shift();
    const fs = st.hist.map(h => h[1]).sort((a, b) => a - b), med = fs[fs.length >> 1];
    if (fs.length < 3 || Math.abs(1200 * Math.log2(fs[0] / fs[fs.length - 1])) > 40) return;
    st.heard = med; st.heardT = now;
    if (st.song) return songHeard(med);
    if (!st.base && st.sel === 0) { if (!st.stableT) st.stableT = now; if (now - st.stableT > 700) setBase(med); }
    else st.stableT = 0;
    const t = target(st.sel); if (!t) return;
    const c = cents(med, t);
    if (Math.abs(c) < 15) { if (!st.goodT) st.goodT = now; if (now - st.goodT > 900 && !st.tuned[st.sel]) { st.tuned[st.sel] = true; save(); say(`Bottle ${st.sel + 1} is ${nameOf(scale().codes[st.sel])}. ` + (st.sel < scale().semi.length - 1 ? 'On to the next one.' : 'All tuned. Pick a song.')); if (st.sel < scale().semi.length - 1) setTimeout(() => { select(st.sel + 1); }, 1200); } }
    else st.goodT = 0;
  }
  function cents(f, t) { let c = 1200 * Math.log2(f / t); while (c > 700) c -= 1200; while (c < -700) c += 1200; return c; }
  function setBase(f) { st.base = f; st.tuned = [true]; save(); say(`Bottle 1 is Sa now, about ${letter(f)}. Tap bottle 2.`); setTimeout(() => select(1), 1400); }
  function save() { store.data.base = st.base; store.data.tuned = st.tuned; store.data.lv = st.lv; persist(); }
  function say(t) { $('#msg').textContent = t; }

  // ---------- sound ----------
  function ring(f) {
    if (!st.ac || !f) return; const t = st.ac.currentTime, out = st.ac.createGain(); out.gain.value = 0.25; out.connect(st.ac.destination);
    [[1, 1, S.mode === 'tap' ? 1.6 : 1.2], [2.76, 0.18, 0.5], [5.4, 0.06, 0.25]].forEach(([m, a, d]) => { const o = st.ac.createOscillator(), g = st.ac.createGain(); o.frequency.value = f * (S.mode === 'tap' ? m : m === 1 ? 1 : m * 0.73); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + (S.mode === 'tap' ? 0.003 : 0.12)); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05); });
  }

  // ---------- demo: bottles you fill with buttons ----------
  const simF = i => (S.mode === 'tap' ? 2600 * Math.pow(2, -st.lv[i] * 1.5) : 110 * Math.pow(2, st.lv[i] * 1.6));
  function simHit(i) { st.lastHit = performance.now(); const f = simF(i) * (1 + (Math.random() - 0.5) * 0.004); ring(f); const t0 = performance.now(); const tick = () => { if (performance.now() - t0 > 600) return; heard(f * (1 + (Math.random() - 0.5) * 0.002)); setTimeout(tick, 30); }; tick(); }
  $('#btnAdd').onclick = () => { st.lv[st.sel] = Math.min(0.95, st.lv[st.sel] + 0.015); save(); simHit(st.sel); };
  $('#btnPour').onclick = () => { st.lv[st.sel] = Math.max(0.03, st.lv[st.sel] - 0.015); save(); simHit(st.sel); };
  $('#btnHit').onclick = () => simHit(st.sel);

  // ---------- songs ----------
  function startSong(k) {
    const codes = scale().codes, notes = SONGS[k][1].split(' ');
    const miss = notes.find(c => !codes.includes(c));
    if (miss) return toast(`This song needs ${nameOf(miss)}, which is not on your bottles. Switch the scale or add bottles in Settings.`, 4500);
    if (!st.base) return toast('Tune your bottles first, starting with bottle 1.');
    st.song = { k, notes, i: 0, hits: 0, misses: 0, t0: performance.now() }; P.close(); say(`${SONGS[k][0]}: strike the glowing bottle.`);
  }
  function songHeard(f) {
    const s = st.song, now = performance.now(); if (now - (s.lastT || 0) < 250) return;
    const want = scale().codes.indexOf(s.notes[s.i]); let bestI = -1, bc = 1e9;
    scale().semi.forEach((_, i) => { const c = Math.abs(1200 * Math.log2(f / target(i))); if (c < bc) { bc = c; bestI = i; } });
    if (bc > 70) return;
    s.lastT = now; strike(bestI, want);
  }
  function strike(i, want) {
    const s = st.song; if (!s) return;
    if (want == null) want = scale().codes.indexOf(s.notes[s.i]);
    if (i === want) { s.hits++; s.i++; st.flash = [i, 'ok', performance.now()]; if (s.i >= s.notes.length) { const pct = Math.round(100 * s.hits / (s.hits + s.misses)); say(`Done! ${s.hits} of ${s.hits + s.misses} strikes were right (${pct}%).`); st.song = null; } }
    else { s.misses++; st.flash = [i, 'no', performance.now()]; }
  }
  $('#btnSongs').onclick = () => P.open('Songs', b => {
    P.note(b, 'Strike the glowing bottle. Bottles listens and moves on when it hears the right note. You can also tap the bottles on the screen.');
    const codes = scale().codes;
    SONGS.forEach(([name, notes], k) => { const ok = notes.split(' ').every(c => codes.includes(c)); P.button(b, name + (ok ? '' : ' (needs other notes)'), () => startSong(k), ok ? 'chip' : 'chip dim'); });
    if (st.song) P.button(b, 'Stop the song', () => { st.song = null; P.close(); say('Song stopped.'); });
  });

  // ---------- controls ----------
  function select(i) { const n = scale().semi.length; st.sel = (i + n) % n; st.goodT = 0; st.stableT = 0; st.hist = []; if (!st.song) say(st.sel === 0 && !st.base ? (S.mode === 'tap' ? 'Tap bottle 1. Whatever note it rings becomes Sa.' : 'Blow across bottle 1. Whatever note it sounds becomes Sa.') : `Bottle ${st.sel + 1}: aim for ${nameOf(scale().codes[st.sel])}.`); }
  $('#btnPrev').onclick = () => select(st.sel - 1);
  $('#btnNext').onclick = () => select(st.sel + 1);
  $('#btnGo').onclick = async () => {
    if (st.demo) return;
    if (st.on) { stopListen(); $('#btnGo').textContent = 'Start listening'; say('Stopped listening.'); return; }
    if (await listen()) { $('#btnGo').textContent = 'Stop listening'; select(st.sel); }
  };
  $('#btnMode').onclick = () => { S.mode = S.mode === 'tap' ? 'blow' : 'tap'; $('#btnMode').textContent = S.mode === 'tap' ? 'Tap' : 'Blow'; delete store.data.lv; levels(); persist(); toast(S.mode === 'tap' ? 'Tapping: strike each bottle with a spoon. More water makes a lower note.' : 'Blowing: blow gently across the mouth. More water makes a higher note.', 4000); select(st.sel); };
  $('#btnMode').textContent = S.mode === 'tap' ? 'Tap' : 'Blow';
  function resetKey() { st.base = null; st.tuned = []; st.song = null; save(); select(0); }
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'Scale', 'scale', Object.entries(SC).map(([k, v]) => [k, v.name]), 'Bhupali and the pentatonic scale need 6 bottles, the others up to 8.', () => { levels(); resetKey(); });
    P.opts(b, 'Bottles', 'n', [[5, '5'], [6, '6'], [7, '7'], [8, '8']], null, () => { levels(); select(0); });
    P.opts(b, 'Note names', 'names', [['sargam', 'Sa Re Ga'], ['solfa', 'do re mi']]);
    P.button(b, 'Start the tuning again', () => { resetKey(); P.close(); });
    P.note(b, 'Tips: the same kind of bottle for every note works best. When tapping, start bottle 1 about three-quarters full so the others can go higher by pouring out. When blowing, start it about a quarter full. Small changes matter: add water a spoonful at a time.');
  });
  $('#btnStart').onclick = async () => { $('#start').hidden = true; store.data.seen = 1; persist(); if (await listen()) { $('#btnGo').textContent = 'Stop listening'; } select(0); };
  $('#btnDemo').onclick = async () => { $('#start').hidden = true; await ctx(); st.demo = true; $('#sim').hidden = false; $('#btnGo').textContent = 'Practice bottles'; select(0); say('Practice: use Add water and Pour out, then Tap it to hear bottle ' + (st.sel + 1) + '.'); };
  if (store.data.seen) $('#start').hidden = true;

  // ---------- drawing ----------
  const cv = $('#cv'), x = cv.getContext('2d'); let boxes = [];
  cv.addEventListener('pointerdown', async e => {
    const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * devicePixelRatio, py = (e.clientY - r.top) * devicePixelRatio;
    const i = boxes.findIndex(b => px >= b[0] && px <= b[0] + b[2] && py >= b[1] && py <= b[1] + b[3]); if (i < 0) return;
    await ctx();
    if (st.song) { ring(target(i)); strike(i); return; }
    if (st.demo) { select(i); simHit(i); return; }
    select(i); if (target(i)) ring(target(i));
  });
  function draw() {
    requestAnimationFrame(draw); grab();
    const w = cv.width = cv.clientWidth * devicePixelRatio, h = cv.height = cv.clientHeight * devicePixelRatio, dpr = devicePixelRatio;
    x.clearRect(0, 0, w, h);
    const sc = scale(), n = sc.semi.length, now = performance.now();
    // tuner
    const gh = h * 0.46, cx = w / 2, cy = gh * 0.92, R = Math.min(w * 0.42, gh * 0.8);
    x.lineWidth = 14 * dpr; x.lineCap = 'round';
    x.strokeStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.arc(cx, cy, R, Math.PI * 1.15, Math.PI * 1.85); x.stroke();
    x.strokeStyle = 'rgba(104,225,160,.5)'; x.beginPath(); x.arc(cx, cy, R, Math.PI * 1.5 - 0.05, Math.PI * 1.5 + 0.05); x.stroke();
    const t = st.song ? target(sc.codes.indexOf(st.song.notes[st.song.i])) : target(st.sel), fresh = now - st.heardT < 1800 && st.heard;
    x.textAlign = 'center'; x.fillStyle = '#fff';
    const code = st.song ? st.song.notes[st.song.i] : sc.codes[st.sel];
    x.font = `800 ${Math.round(R * 0.32)}px system-ui`; x.fillText(st.base || st.song ? nameOf(code) : '?', cx, cy - R * 0.28);
    x.font = `${Math.round(R * 0.09)}px system-ui`; x.fillStyle = 'rgba(255,255,255,.6)';
    x.fillText(st.song ? `${SONGS[st.song.k][0]} · note ${st.song.i + 1} of ${st.song.notes.length}` : `bottle ${st.sel + 1} of ${n}` + (t ? ` · ${letter(t)}` : ''), cx, cy - R * 0.12);
    if (fresh) {
      let c = t ? cents(st.heard, t) : 0; const cc = Math.max(-50, Math.min(50, c)), a = Math.PI * 1.5 + cc / 50 * Math.PI * 0.35;
      const ok = t && Math.abs(c) < 15, col = !t ? '#88d8ff' : ok ? '#68e1a0' : Math.abs(c) < 40 ? '#ffd27a' : '#ff7a6a';
      x.strokeStyle = col; x.lineWidth = 5 * dpr; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * R * 1.02, cy + Math.sin(a) * R * 1.02); x.stroke();
      x.fillStyle = col; x.beginPath(); x.arc(cx, cy, 8 * dpr, 0, 7); x.fill();
      if (!st.song) {
        x.font = `700 ${Math.round(R * 0.11)}px system-ui`;
        let tip = `heard ${letter(st.heard)}`;
        if (t) { const high = c > 0, water = S.mode === 'tap' ? high : !high; tip = ok ? 'Spot on' : `${high ? 'Too high' : 'Too low'}: ${water ? (Math.abs(c) > 60 ? 'add water' : 'add a few drops') : (Math.abs(c) > 60 ? 'pour some out' : 'pour out a little')}`; }
        x.fillText(tip, cx, cy + R * 0.02 + 26 * dpr);
      }
    } else { x.font = `${Math.round(R * 0.1)}px system-ui`; x.fillStyle = 'rgba(255,255,255,.45)'; x.fillText(st.on || st.demo ? (S.mode === 'tap' ? 'tap the bottle…' : 'blow across it…') : 'not listening', cx, cy + 26 * dpr); }
    // bottles
    boxes = []; const top = gh + 16 * dpr, bh = h - top - 8 * dpr, gap = 8 * dpr, bw = Math.min((w - gap * (n + 1)) / n, bh * 0.42);
    const x0 = (w - (bw * n + gap * (n - 1))) / 2, want = st.song ? sc.codes.indexOf(st.song.notes[st.song.i]) : -1;
    for (let i = 0; i < n; i++) {
      const bx = x0 + i * (bw + gap), by = top + bh * 0.12, bH = bh * 0.74, neck = bw * 0.34;
      boxes.push([bx, top, bw, bh]);
      const sel = st.song ? i === want : i === st.sel, fl = st.flash && st.flash[0] === i && now - st.flash[2] < 400 ? st.flash[1] : null;
      x.save();
      x.beginPath(); x.moveTo(bx + bw / 2 - neck / 2, by); x.lineTo(bx + bw / 2 + neck / 2, by); x.lineTo(bx + bw / 2 + neck / 2, by + bH * 0.2); x.quadraticCurveTo(bx + bw, by + bH * 0.26, bx + bw, by + bH * 0.36); x.lineTo(bx + bw, by + bH); x.lineTo(bx, by + bH); x.lineTo(bx, by + bH * 0.36); x.quadraticCurveTo(bx, by + bH * 0.26, bx + bw / 2 - neck / 2, by + bH * 0.2); x.closePath();
      x.fillStyle = 'rgba(136,216,255,.07)'; x.fill();
      x.clip(); const lv = st.lv[i] || 0; x.fillStyle = st.tuned[i] ? 'rgba(104,200,255,.75)' : 'rgba(136,216,255,.35)'; x.fillRect(bx, by + bH * (1 - lv), bw, bH * lv);
      x.restore();
      x.strokeStyle = fl === 'ok' ? '#68e1a0' : fl === 'no' ? '#ff7a6a' : sel ? '#ffd27a' : 'rgba(255,255,255,.35)'; x.lineWidth = (sel || fl ? 3 : 1.5) * dpr;
      if (sel && st.song) { x.shadowColor = '#ffd27a'; x.shadowBlur = 18 * dpr * (0.6 + 0.4 * Math.sin(now / 150)); }
      x.beginPath(); x.moveTo(bx + bw / 2 - neck / 2, by); x.lineTo(bx + bw / 2 - neck / 2, by + bH * 0.2); x.quadraticCurveTo(bx, by + bH * 0.26, bx, by + bH * 0.36); x.lineTo(bx, by + bH); x.lineTo(bx + bw, by + bH); x.lineTo(bx + bw, by + bH * 0.36); x.quadraticCurveTo(bx + bw, by + bH * 0.26, bx + bw / 2 + neck / 2, by + bH * 0.2); x.lineTo(bx + bw / 2 + neck / 2, by); x.stroke(); x.shadowBlur = 0;
      x.fillStyle = sel ? '#ffd27a' : '#fff'; x.font = `700 ${Math.round(Math.min(bw * 0.34, 16 * dpr))}px system-ui`; x.textAlign = 'center';
      x.fillText(nameOf(sc.codes[i]), bx + bw / 2, by + bH + 18 * dpr);
      if (st.tuned[i]) { x.fillStyle = '#68e1a0'; x.fillText('✓', bx + bw / 2, by - 6 * dpr); }
    }
  }
  draw();
  window.__bottles = { st, S, heard, select, startSong, strike, simHit, target, cents, scale };
})();
