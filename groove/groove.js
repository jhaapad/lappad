/* Groove: a scheduled beat on the audio clock; taps (or claps via onset detection) are mapped to audio time and
   compared with the nearest target. Mean offset = rush or drag, spread = tightness, silent half = tempo drift. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'steady', bpm: 100, sound: 'click', lat: 0, bars: 8 };
  const store = Kit.store('groove.v1', D), S = store.set, persist = () => store.save();
  if (!store.data.runs) store.data.runs = [];
  const P = Kit.panel(S, persist);
  const MODES = { steady: ['Steady', 'Tap on every beat for 16 bars.'], fade: ['Inner clock', 'Tap with the beat; halfway it goes silent. Keep tapping at the same speed.'], off: ['Off-beat', 'Tap exactly halfway between the beats.'], swing: ['Swing', 'Tap on the beat and on the swung note just before the next one.'] };
  const st = { ac: null, on: false, t0: 0, beat: 0, beats: [], targets: [], taps: [], end: 0, raf: 0, silentFrom: Infinity, clap: false, sp: null, src: null, stream: null, res: null };

  async function ctx() { if (!st.ac) st.ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); if (st.ac.state === 'suspended') await st.ac.resume().catch(() => {}); return st.ac; }
  function click(t, accent) {
    const ac = st.ac, o = ac.createOscillator(), g = ac.createGain();
    if (S.sound === 'drum') { if (accent) { o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + .15); g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.001, t + .25); } else { o.type = 'square'; o.frequency.value = 1800; g.gain.setValueAtTime(.06, t); g.gain.exponentialRampToValueAtTime(.001, t + .04); } }
    else if (S.sound === 'wood') { o.type = 'sine'; o.frequency.value = accent ? 1100 : 800; g.gain.setValueAtTime(.5, t); g.gain.exponentialRampToValueAtTime(.001, t + .06); }
    else { o.type = 'square'; o.frequency.value = accent ? 1600 : 1100; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .03); }
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + .3);
  }
  // audio time of a DOM event, using the output timestamp pairing where available
  function audioTimeOf(evTime) {
    const ac = st.ac;
    if (ac.getOutputTimestamp) { const ts = ac.getOutputTimestamp(); if (ts.contextTime && ts.performanceTime) return ts.contextTime + (evTime - ts.performanceTime) / 1000; }
    return ac.currentTime - (performance.now() - evTime) / 1000 - (ac.outputLatency || ac.baseLatency || 0);
  }
  async function start() {
    if (st.on) return finish(true);
    await ctx();
    if (st.clap && !(await micOn())) return;
    const spb = 60 / S.bpm, lead = 4, total = 16 * 4; st.on = true; st.taps = []; st.res = null;
    st.t0 = st.ac.currentTime + .3; st.targets = []; st.beats = [];
    for (let i = 0; i < lead + total; i++) { const t = st.t0 + i * spb, silent = S.mode === 'fade' && i >= lead + total / 2; st.beats.push(t); if (!silent) click(t, i % 4 === 0); }
    st.silentFrom = S.mode === 'fade' ? st.t0 + (lead + total / 2) * spb : Infinity;
    for (let i = lead; i < lead + total; i++) {
      const b = st.t0 + i * spb;
      if (S.mode === 'off') st.targets.push(b + spb / 2); else st.targets.push(b);
      if (S.mode === 'swing') st.targets.push(b + spb * 2 / 3);
    }
    st.end = st.t0 + (lead + total) * spb + .4;
    $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on'); $('#padBig').textContent = 'Get ready…'; $('#padSmall').textContent = `four count-in beats, then ${MODES[S.mode][1].toLowerCase()}`;
    loop();
  }
  function tap(evTime) {
    if (!st.on) return;
    const t = audioTimeOf(evTime) - S.lat / 1000; st.taps.push(t);
    const pad = $('#pad'); pad.classList.add('hit'); setTimeout(() => pad.classList.remove('hit'), 80);
  }
  function loop() {
    if (!st.on) return;
    const now = st.ac.currentTime, spb = 60 / S.bpm, i = Math.floor((now - st.t0) / spb);
    const pad = $('#pad'); pad.classList.toggle('beat', now < st.silentFrom && ((now - st.t0) / spb) % 1 < .15 && i >= 0);
    if (i < 4 && i >= 0) $('#padBig').textContent = 4 - i + '…'; else if (i >= 4) { $('#padBig').textContent = now >= st.silentFrom ? 'Keep going!' : 'Tap!'; $('#padSmall').textContent = `bar ${Math.min(16, Math.floor((i - 4) / 4) + 1)} of 16`; }
    draw(); if (now > st.end) return finish();
    st.raf = requestAnimationFrame(loop);
  }
  function finish(cancel) {
    st.on = false; cancelAnimationFrame(st.raf); micOff();
    $('#btnGo').textContent = 'Go again'; $('#btnGo').classList.remove('on'); $('#pad').classList.remove('beat');
    if (cancel) { $('#padBig').textContent = 'Tap here'; $('#padSmall').textContent = 'or press any key'; draw(); return; }
    st.res = analyse(); show(); draw();
  }
  function analyse() {
    const spb = 60 / S.bpm, tol = spb * (S.mode === 'swing' ? .3 : .45), hits = [], used = new Set();
    st.taps.forEach(t => { let bi = -1, bd = Infinity; st.targets.forEach((x, i) => { const d = Math.abs(t - x); if (d < bd && !used.has(i)) { bd = d; bi = i; } }); if (bi >= 0 && bd < tol) { used.add(bi); hits.push({ i: bi, t, x: st.targets[bi], off: (t - st.targets[bi]) * 1000, silent: st.targets[bi] >= st.silentFrom }); } });
    const heard = hits.filter(h => !h.silent), sil = hits.filter(h => h.silent);
    const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1), sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
    const offs = heard.map(h => h.off), m = mean(offs), s = sd(offs);
    let drift = null;
    if (sil.length > 4) { const iv = []; const ts = st.taps.filter(t => t >= st.silentFrom - spb * .5).sort((a, b) => a - b); for (let k = 1; k < ts.length; k++) { const d = ts[k] - ts[k - 1]; if (d > spb * .6 && d < spb * 1.5) iv.push(d); } if (iv.length > 3) drift = (60 / mean(iv)) - S.bpm; }
    const miss = st.targets.filter(x => x < st.silentFrom).length - heard.length;
    const score = Math.max(0, Math.round(100 - s * 1.2 - Math.abs(m) * .4 - Math.max(0, miss) * 3 - (drift == null ? 0 : Math.abs(drift) * 2)));
    return { hits, mean: m, sd: s, drift, miss: Math.max(0, miss), n: heard.length, score };
  }
  function show() {
    const r = st.res; if (!r || r.n < 4) { $('#padBig').textContent = 'Not enough taps'; $('#padSmall').textContent = 'Tap on each beat, then try again.'; return; }
    $('#sOff').textContent = (r.mean > 0 ? '+' : '') + Math.round(r.mean) + ' ms'; $('#sTight').textContent = '±' + Math.round(r.sd) + ' ms';
    $('#sDrift').textContent = r.drift == null ? '–' : (r.drift > 0 ? '+' : '') + r.drift.toFixed(1) + ' BPM'; $('#sScore').textContent = r.score;
    const feel = Math.abs(r.mean) < 8 ? 'right on the beat' : r.mean < 0 ? `ahead of the beat (you rush by ${Math.round(-r.mean)} ms)` : `behind the beat (you drag by ${Math.round(r.mean)} ms)`;
    const tight = r.sd < 12 ? 'studio-drummer tight' : r.sd < 20 ? 'tight' : r.sd < 35 ? 'loose but musical' : 'all over the place';
    $('#padBig').textContent = `${r.score} / 100`; $('#padSmall').textContent = `You sit ${feel}, and your taps are ${tight}.${r.drift != null ? (Math.abs(r.drift) < 1.5 ? ' Your inner clock held steady.' : r.drift > 0 ? ' Without the beat you sped up.' : ' Without the beat you slowed down.') : ''}`;
    store.data.runs.push({ t: Date.now(), mode: S.mode, bpm: S.bpm, mean: +r.mean.toFixed(1), sd: +r.sd.toFixed(1), drift: r.drift == null ? null : +r.drift.toFixed(2), score: r.score, clap: st.clap }); store.data.runs = store.data.runs.slice(-200); persist();
  }

  /* ---------- picture ---------- */
  const cv = $('#cv'), g = cv.getContext('2d');
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); if (cv.width !== Math.round(r.width * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
    const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    const range = 120, x = ms => W / 2 + ms / range * (W * .42), spb = 60 / S.bpm;
    // the target: a vertical line, with bands for ±10, ±25 and ±50 ms
    [[50, .05], [25, .08], [10, .14]].forEach(([ms, a]) => { g.fillStyle = `rgba(112,214,255,${a})`; g.fillRect(x(-ms), 0, x(ms) - x(-ms), H); });
    g.fillStyle = '#70d6ff'; g.fillRect(W / 2 - d, 0, 2 * d, H);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `${11 * d}px system-ui`; g.textAlign = 'center'; g.fillText('early', x(-90), 14 * d); g.fillText('late', x(90), 14 * d); g.fillText('±10 ms', W / 2, H - 6 * d);
    const hits = st.res ? st.res.hits : liveHits(), n = st.targets.length || 64;
    hits.forEach(h => { const y = 24 * d + h.i / n * (H - 44 * d); g.fillStyle = h.silent ? '#ffd166' : '#ff70a6'; g.beginPath(); g.arc(x(Math.max(-range, Math.min(range, h.off))), y, 4.5 * d, 0, 7); g.fill(); });
    if (st.on) { const now = st.ac.currentTime, p = Math.max(0, (now - st.t0 - 4 * spb)) / (16 * 4 * spb); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, 24 * d + p * (H - 44 * d), W, d); }
    if (!hits.length && !st.on) { g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `${14 * d}px system-ui`; g.fillText('Your taps land here, early to the left, late to the right', W / 2, H / 2); }
  }
  function liveHits() {
    const spb = 60 / S.bpm, out = [];
    st.taps.forEach(t => { let bi = -1, bd = Infinity; st.targets.forEach((x, i) => { const dd = Math.abs(t - x); if (dd < bd) { bd = dd; bi = i; } }); if (bi >= 0 && bd < spb * .45) out.push({ i: bi, off: (t - st.targets[bi]) * 1000, silent: st.targets[bi] >= st.silentFrom }); });
    return out;
  }
  addEventListener('resize', draw);

  /* ---------- input ---------- */
  $('#pad').addEventListener('pointerdown', e => { e.preventDefault(); if (!st.on) return start(); tap(e.timeStamp); });
  addEventListener('keydown', e => { if (e.repeat || e.metaKey || e.ctrlKey || !$('#panel').hidden) return; if (e.target.tagName === 'INPUT') return; if (!st.on) { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); start(); } return; } e.preventDefault(); tap(e.timeStamp); });
  async function micOn() {
    try { st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { toast('Clap mode needs the microphone.'); return false; }
    const ac = st.ac; st.src = ac.createMediaStreamSource(st.stream); st.sp = ac.createScriptProcessor(1024, 1, 1); const mute = ac.createGain(); mute.gain.value = 0;
    let noise = 1e-5, last = 0, prev = 0, py = 0;
    st.sp.onaudioprocess = e => { const x = e.inputBuffer.getChannelData(0), t0 = e.playbackTime - 1024 / ac.sampleRate; for (let b = 0; b < x.length; b += 64) { let en = 0; for (let i = b; i < b + 64; i++) { const y = .95 * (py + x[i] - prev); prev = x[i]; py = y; en += y * y; } en /= 64; const t = t0 + b / ac.sampleRate; if (st.on && en > Math.max(noise * 40, 4e-4) && t - last > .12) { last = t; st.taps.push(t - S.lat / 1000); const pad = $('#pad'); pad.classList.add('hit'); setTimeout(() => pad.classList.remove('hit'), 80); } noise = noise * .995 + Math.min(en, noise * 4) * .005; } };
    st.src.connect(st.sp); st.sp.connect(mute); mute.connect(ac.destination); return true;
  }
  function micOff() { if (st.sp) { st.sp.disconnect(); st.sp = null; } if (st.src) { st.src.disconnect(); st.src = null; } if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; } }
  $('#btnClap').onclick = () => { st.clap = !st.clap; $('#btnClap').setAttribute('aria-pressed', st.clap); if (st.clap) toast('Clap along. Use headphones if the clicks set it off.'); };

  /* ---------- modes, tempo, history ---------- */
  function modes() { const m = $('#modes'); m.innerHTML = ''; Object.entries(MODES).forEach(([k, [t]]) => { const b = el('button', 'chip', t); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { if (st.on) finish(true); S.mode = k; persist(); modes(); }; m.appendChild(b); }); }
  $('#btnBpm').onclick = () => P.open('Tempo', b => { P.range(b, 'Beats a minute', 'bpm', 50, 200, 2, v => v + ' BPM', 'Slow tempos are harder than they sound.', () => { $('#btnBpm').textContent = S.bpm + ' BPM'; }); });
  $('#btnHist').onclick = () => P.open('Progress', b => {
    const L = store.data.runs.slice().reverse(); if (!L.length) { P.note(b, 'No runs yet.'); return; }
    const best = L.reduce((a, r) => r.score > a.score ? r : a);
    P.note(b, `${L.length} runs. Best: ${best.score} (${MODES[best.mode][0]}, ${best.bpm} BPM, spread ±${best.sd} ms).`);
    const ul = el('ul', 'list'); b.appendChild(ul);
    L.slice(0, 40).forEach(r => { const li = el('li'); li.innerHTML = `<b>${r.score}</b><div>${MODES[r.mode][0]} at ${r.bpm} BPM${r.clap ? ', clapping' : ''}<small>${r.mean > 0 ? '+' : ''}${r.mean} ms, spread ±${r.sd} ms${r.drift != null ? `, drift ${r.drift > 0 ? '+' : ''}${r.drift} BPM` : ''} · ${Kit.when(r.t)}</small></div>`; ul.appendChild(li); });
  });
  $('#btnSet').onclick = () => P.open('Groove', b => {
    P.opts(b, 'Beat sound', 'sound', [['click', 'Click'], ['wood', 'Woodblock'], ['drum', 'Kick and hat']]);
    P.range(b, 'Delay correction', 'lat', -150, 250, 5, v => v + ' ms', 'If you always read late by the same amount, your speaker or Bluetooth adds a delay. Put that number here.');
    P.note(b, 'How it is scored: early or late is your average distance from the beat; spread is how much your taps scatter (lower is tighter). Professional drummers usually spread under 10 to 15 ms. The groove score combines both with misses and, in Inner clock, how far your tempo drifted.');
  });
  $('#btnGo').onclick = start;
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  $('#btnBpm').textContent = S.bpm + ' BPM'; modes(); draw();
  window.__groove = { S, st, start, tap, finish, analyse, audioTimeOf };
})();
