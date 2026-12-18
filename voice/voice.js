/* Voicebrush: pitch → height, loudness → thickness, tone brightness → colour. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'score', range: 'mid', brush: 'ribbon', bg: 'night', max: 26, gate: 0.02, sym: 6, speed: 60 };
  const RANGES = { low: [65, 420, 'Low voice'], mid: [90, 750, 'Most voices'], high: [140, 1100, 'High voice'], whistle: [450, 3200, 'Whistling'] };
  const MODES = { score: 'Score', spiral: 'Spiral', kaleido: 'Kaleidoscope' };
  const store = Kit.store('voice.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const cv = $('#cv'), cx = cv.getContext('2d');
  const st = { on: false, frames: [], t: 0, last: 0, ac: null, an: null, src: null, demo: null, play: null, dpr: 1, scroll: 0 };
  const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];

  /* ---------- pitch: normalised square difference with a parabola on the peak ---------- */
  function detect(x, sr, lo, hi) {
    const n = x.length, minL = Math.max(2, Math.floor(sr / hi)), maxL = Math.min(n >> 1, Math.ceil(sr / lo));
    const nsdf = new Float32Array(maxL + 2);
    for (let L = minL - 1; L <= maxL + 1; L++) {
      let r = 0, m = 0; const N = n - L;
      for (let i = 0; i < N; i++) { const a = x[i], b = x[i + L]; r += a * b; m += a * a + b * b; }
      nsdf[L] = m > 0 ? 2 * r / m : 0;
    }
    let best = 0; for (let L = minL; L <= maxL; L++) if (nsdf[L] > best) best = nsdf[L];
    if (best < 0.55) return { hz: 0, clarity: best };
    // the first peak that reaches 90% of the best avoids octave errors
    for (let L = minL; L <= maxL; L++) {
      if (nsdf[L] >= 0.9 * best && nsdf[L] >= nsdf[L - 1] && nsdf[L] >= nsdf[L + 1]) {
        const a = nsdf[L - 1], b = nsdf[L], c = nsdf[L + 1], den = a - 2 * b + c, sh = den ? 0.5 * (a - c) / den : 0;
        return { hz: sr / (L + sh), clarity: b };
      }
    }
    return { hz: 0, clarity: best };
  }
  function centroid(spec, sr) {
    const bin = sr / 2 / spec.length; let s = 0, w = 0;
    for (let i = Math.floor(100 / bin); i < Math.min(spec.length, 8000 / bin); i++) { const m = Math.pow(10, spec[i] / 20); s += m * i * bin; w += m; }
    return w ? s / w : 0;
  }
  // halve the sample rate so 2048 samples reach low voices at the cost of a 1024-sample search
  const H = new Float32Array(1024);
  function half(b) { for (let i = 0; i < 1024; i++) H[i] = (b[2 * i] + b[2 * i + 1]) / 2; return H; }
  function note(hz) { if (!hz) return '–'; const m = Math.round(69 + 12 * Math.log2(hz / 440)); return NOTES[(m % 12 + 12) % 12] + (Math.floor(m / 12) - 1); }

  /* ---------- audio ---------- */
  async function ctx() {
    if (!st.ac) st.ac = new (window.AudioContext || window.webkitAudioContext)();
    if (st.ac.state === 'suspended') await st.ac.resume().catch(() => {});
    if (!st.an) { st.an = st.ac.createAnalyser(); st.an.fftSize = 2048; st.an.smoothingTimeConstant = 0; st.buf = new Float32Array(2048); st.spec = new Float32Array(1024); }
    return st.ac;
  }
  async function startMic() {
    await ctx();
    if (!st.stream) {
      try { st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
      catch (e) { toast(e && e.name === 'NotAllowedError' ? 'Voicebrush needs the microphone. Allow it in your browser settings, or try the demo.' : 'No microphone found. Try the demo.', 5000); return false; }
    }
    if (st.src) st.src.disconnect();
    st.src = st.ac.createMediaStreamSource(st.stream); st.src.connect(st.an); return true;
  }
  function stopInput() {
    if (st.src) { try { st.src.disconnect(); } catch (e) {} st.src = null; }
    if (st.demo) { st.demo.stop(); st.demo = null; }
    if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
  }
  // a sung tune through a vowel filter, fed into the same analyser as the microphone
  async function demoVoice() {
    const ac = await ctx(), o = ac.createOscillator(), vib = ac.createOscillator(), vg = ac.createGain(), f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), g = ac.createGain(), out = ac.createGain();
    o.type = 'sawtooth'; vib.frequency.value = 5.5; vg.gain.value = 4; vib.connect(vg); vg.connect(o.frequency);
    f1.type = 'bandpass'; f1.Q.value = 4; f2.type = 'bandpass'; f2.Q.value = 6;
    const mix = ac.createGain(); o.connect(f1); o.connect(f2); f1.connect(mix); f2.connect(mix); mix.connect(g);
    g.gain.value = 0; g.connect(st.an); g.connect(out); out.gain.value = 0.35; out.connect(ac.destination);
    // [semitones from A3, beats, vowel 0=oo 1=ah 2=ee]
    const tune = [[0, 1, 0], [2, 1, 1], [4, 1, 1], [7, 2, 2], [5, 1, 1], [4, 1, 0], [2, 1, 1], [0, 2, 0], [-5, 1, 1], [0, 1, 2], [4, 1, 2], [12, 3, 1], [11, 1, 2], [7, 1, 1], [4, 1, 0], [0, 3, 0]];
    const V = [[300, 870], [730, 1090], [280, 2250]], beat = 0.42, t0 = ac.currentTime + 0.1; let t = t0;
    for (const [s, b, v] of tune) {
      const hz = 220 * Math.pow(2, s / 12), d = b * beat;
      o.frequency.setTargetAtTime(hz, t, 0.03); f1.frequency.setTargetAtTime(V[v][0], t, 0.05); f2.frequency.setTargetAtTime(V[v][1], t, 0.05);
      g.gain.setTargetAtTime(0.9, t, 0.03); g.gain.setTargetAtTime(0.0, t + d - 0.06, 0.02); t += d;
    }
    o.start(t0); vib.start(t0); o.stop(t + 0.3); vib.stop(t + 0.3);
    const h = { stop() { try { o.stop(); vib.stop(); } catch (e) {} g.disconnect(); out.disconnect(); }, end: t + 0.3 };
    o.onended = () => { if (st.demo === h) { st.demo = null; stop(); toast('That was the demo. Now try your own voice.'); } };
    return h;
  }

  /* ---------- painting ---------- */
  function size() {
    const d = st.dpr = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect();
    const w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; redraw(); }
  }
  const bgCol = () => S.bg === 'paper' ? '#f3ecdf' : '#0b0716';
  function colour(f, a) {
    const u = f.c ? Math.min(1, Math.max(0, Math.log(f.c / 250) / Math.log(10))) : 0.3;
    const hue = (240 - 290 * u + 360) % 360, light = S.bg === 'paper' ? 42 : 60;
    return `hsla(${hue.toFixed(0)},90%,${light}%,${a == null ? 1 : a})`;
  }
  function yOf(hz) { const [lo, hi] = RANGES[S.range]; return Math.min(1, Math.max(0, Math.log(hz / lo) / Math.log(hi / lo))); }
  // where a frame sits on the canvas, in device pixels
  function pos(f, w, h) {
    const d = st.dpr, y = yOf(f.hz || f.lastHz || 200);
    if (S.mode === 'score') return [24 * d + f.t * S.speed * d - st.scroll, h - (0.08 + 0.84 * y) * h];
    const cxm = w / 2, cym = h / 2, R = Math.min(w, h) / 2;
    if (S.mode === 'spiral') { const a = f.t * 1.1, r = Math.min(R * .96, 14 * d + f.t * 3.2 * d + (y - 0.5) * 46 * d); return [cxm + Math.cos(a) * r, cym + Math.sin(a) * r]; }
    const a = f.t * 0.55, r = (0.08 + 0.88 * y) * R; return [cxm + Math.cos(a) * r, cym + Math.sin(a) * r];
  }
  function stroke(g, a, b, w, h) {
    if (!b.v || !a.v) return;
    const d = st.dpr, pa = pos(a, w, h), pb = pos(b, w, h), lw = (1 + b.v * S.max) * d * (S.mode === 'kaleido' ? 0.5 : 1);
    const seg = (x1, y1, x2, y2) => {
      if (!b.hz) { // breath and hiss: a spray of sparks instead of a line
        for (let k = 0; k < 3; k++) { g.fillStyle = colour(b, 0.6); g.beginPath(); g.arc(x2 + (Math.random() - .5) * lw * 2, y2 + (Math.random() - .5) * lw * 2, Math.max(1, lw * .12), 0, 7); g.fill(); }
        return;
      }
      if (S.brush === 'dots') { g.fillStyle = colour(b, 0.85); g.beginPath(); g.arc(x2, y2, lw / 2, 0, 7); g.fill(); return; }
      g.strokeStyle = colour(b); g.lineWidth = lw; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    };
    const neon = S.brush === 'neon';
    if (neon) { g.save(); g.globalCompositeOperation = S.bg === 'paper' ? 'multiply' : 'screen'; g.globalAlpha = 0.45; g.shadowBlur = 12 * d; g.shadowColor = colour(b); }
    if (S.mode === 'kaleido') {
      const cxm = w / 2, cym = h / 2, n = S.sym;
      for (let k = 0; k < n; k++) for (const m of [1, -1]) {
        const rot = k * 2 * Math.PI / n, tr = ([x, y]) => { const dx = x - cxm, dy = (y - cym) * m; return [cxm + dx * Math.cos(rot) - dy * Math.sin(rot), cym + dx * Math.sin(rot) + dy * Math.cos(rot)]; };
        const A = tr(pa), B = tr(pb); seg(A[0], A[1], B[0], B[1]);
      }
    } else seg(pa[0], pa[1], pb[0], pb[1]);
    if (neon) g.restore();
  }
  function redraw() {
    const w = cv.width, h = cv.height; cx.fillStyle = bgCol(); cx.fillRect(0, 0, w, h); guides(w, h);
    const F = st.frames; if (S.mode === 'score') { const end = F.length ? F[F.length - 1].t * S.speed * st.dpr : 0; st.scroll = Math.max(0, end - w * 0.85); }
    for (let i = 1; i < F.length; i++) stroke(cx, F[i - 1], F[i], w, h);
    if (!F.length) hint();
  }
  function guides(w, h) {
    if (S.mode !== 'score') return;
    cx.strokeStyle = S.bg === 'paper' ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.06)'; cx.lineWidth = 1;
    const [lo, hi] = RANGES[S.range];
    for (let m = Math.ceil(12 * Math.log2(lo / 440)); m <= 12 * Math.log2(hi / 440); m++) if (((m % 12) + 12) % 12 === 0) { const y = h - (0.08 + 0.84 * yOf(440 * Math.pow(2, m / 12))) * h; cx.beginPath(); cx.moveTo(0, y); cx.lineTo(w, y); cx.stroke(); }
  }
  function hint() { cx.fillStyle = S.bg === 'paper' ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.3)'; cx.font = `${15 * st.dpr}px system-ui`; cx.textAlign = 'center'; cx.fillText(st.on ? 'Make a sound…' : 'Press Start singing, or hear the demo', cv.width / 2, cv.height / 2); }

  /* ---------- the loop ---------- */
  function tick(now) {
    if (!st.on) return;
    st.raf = requestAnimationFrame(tick);
    if (now - st.last < 30) return;
    const dt = st.last ? Math.min(0.1, (now - st.last) / 1000) : 0.03; st.last = now;
    st.an.getFloatTimeDomainData ? st.an.getFloatTimeDomainData(st.buf) : (() => { const b = new Uint8Array(2048); st.an.getByteTimeDomainData(b); for (let i = 0; i < 2048; i++) st.buf[i] = (b[i] - 128) / 128; })();
    st.an.getFloatFrequencyData(st.spec);
    let rms = 0; for (let i = 0; i < st.buf.length; i++) rms += st.buf[i] * st.buf[i]; rms = Math.sqrt(rms / st.buf.length);
    const [lo, hi] = RANGES[S.range], p = rms > S.gate ? detect(half(st.buf), st.ac.sampleRate / 2, lo, hi) : { hz: 0 };
    const v = rms > S.gate ? Math.min(1, (rms - S.gate) / 0.18) : 0, prev = st.frames[st.frames.length - 1];
    const sounding = v > 0 && (p.hz || st.frames.length);
    if (!sounding && !st.frames.length) { st.t += 0; return show(p.hz, v); }
    st.t += dt;
    const f = { t: st.t, hz: p.hz && p.hz >= lo && p.hz <= hi ? p.hz : 0, v, c: centroid(st.spec, st.ac.sampleRate) };
    f.lastHz = f.hz || (prev && (prev.hz || prev.lastHz)) || 0;
    st.frames.push(f);
    const w = cv.width, h = cv.height;
    if (S.mode === 'score') {
      const x = 24 * st.dpr + f.t * S.speed * st.dpr - st.scroll;
      if (x > w * 0.85) { const dx = Math.ceil(x - w * 0.85); st.scroll += dx; cx.drawImage(cv, -dx, 0); cx.fillStyle = bgCol(); cx.fillRect(w - dx - 2, 0, dx + 2, h); }
    }
    if (st.frames.length === 1) redraw(); else if (prev) stroke(cx, prev, f, w, h);
    show(f.hz, v);
  }
  function show(hz, v) {
    $('#sNote').textContent = note(hz); $('#sHz').textContent = hz ? Math.round(hz) + ' Hz' : '–';
    $('#sLoud').textContent = v ? Math.round(v * 100) + '%' : '–'; $('#sLen').textContent = Kit.clock(st.t);
  }
  async function go(demo) {
    if (st.on) return stop();
    stopPlay();
    const ok = demo ? !!(await ctx()) : await startMic(); if (!ok) return;
    if (demo) { st.demo = await demoVoice(); }
    st.on = true; st.last = 0; $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on'); $('#cue').textContent = demo ? 'A sung demo' : '';
    if (!st.frames.length) redraw(); Kit.wake(true); st.raf = requestAnimationFrame(tick);
  }
  function stop() {
    st.on = false; cancelAnimationFrame(st.raf); stopInput(); Kit.wake(false);
    $('#btnGo').textContent = st.frames.length ? 'Keep singing' : 'Start singing'; $('#btnGo').classList.remove('on'); $('#cue').textContent = '';
  }

  /* ---------- play it back as a synth ---------- */
  async function replay() {
    if (st.play) return stopPlay();
    const F = st.frames.filter(f => f.v); if (F.length < 5) return toast('Paint something first.');
    if (st.on) stop();
    const ac = await ctx(), o = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain(), sub = ac.createOscillator(), sg = ac.createGain();
    o.type = 'triangle'; sub.type = 'sine'; lp.type = 'lowpass'; lp.Q.value = 3; g.gain.value = 0; sg.gain.value = 0.4;
    o.connect(lp); sub.connect(sg); sg.connect(lp); lp.connect(g); g.connect(ac.destination);
    const t0 = ac.currentTime + 0.08, base = st.frames[0].t;
    for (const f of st.frames) {
      const t = t0 + f.t - base, hz = f.hz || f.lastHz || 220;
      o.frequency.setTargetAtTime(hz, t, 0.015); sub.frequency.setTargetAtTime(hz / 2, t, 0.015);
      lp.frequency.setTargetAtTime(Math.max(300, Math.min(9000, (f.c || 1200) * 1.5)), t, 0.03);
      g.gain.setTargetAtTime(f.hz ? f.v * 0.5 : 0, t, 0.02);
    }
    const dur = st.frames[st.frames.length - 1].t - base + 0.2; o.start(t0); sub.start(t0); o.stop(t0 + dur); sub.stop(t0 + dur);
    st.play = { o, sub, t0, base, dur }; $('#btnPlay').textContent = 'Stop playing'; $('#btnPlay').setAttribute('aria-pressed', true);
    const snap = cx.getImageData(0, 0, cv.width, cv.height);
    const head = () => {
      if (!st.play) { cx.putImageData(snap, 0, 0); return; }
      const t = ac.currentTime - st.play.t0 + base; if (t > st.play.base + st.play.dur) { stopPlay(); cx.putImageData(snap, 0, 0); return; }
      cx.putImageData(snap, 0, 0); const f = st.frames.find(x => x.t >= t) || st.frames[st.frames.length - 1];
      const [x, y] = pos(f, cv.width, cv.height); cx.fillStyle = S.bg === 'paper' ? '#000' : '#fff'; cx.beginPath(); cx.arc(x, y, 6 * st.dpr, 0, 7); cx.fill();
      requestAnimationFrame(head);
    };
    o.onended = () => stopPlay(); requestAnimationFrame(head);
  }
  function stopPlay() { if (!st.play) return; try { st.play.o.stop(); st.play.sub.stop(); } catch (e) {} st.play = null; $('#btnPlay').textContent = 'Play it back'; $('#btnPlay').setAttribute('aria-pressed', false); }

  /* ---------- saving ---------- */
  function save() {
    if (!st.frames.length) return toast('Nothing painted yet.');
    let c = cv;
    if (S.mode === 'score') { // the whole score, not just what is on screen
      const end = st.frames[st.frames.length - 1].t * S.speed * st.dpr + 40 * st.dpr, w = Math.min(12000, Math.max(cv.width, end)), keep = st.scroll;
      c = el('canvas'); c.width = w; c.height = cv.height; const g = c.getContext('2d'); g.fillStyle = bgCol(); g.fillRect(0, 0, w, c.height);
      st.scroll = Math.max(0, end - w); for (let i = 1; i < st.frames.length; i++) stroke(g, st.frames[i - 1], st.frames[i], w, c.height); st.scroll = keep;
    }
    c.toBlob(b => Kit.share(b, 'voicebrush-' + Kit.stamp() + '.png', 'Voicebrush'), 'image/png');
  }

  /* ---------- controls ---------- */
  function modes() {
    const box = $('#modes'); box.innerHTML = '';
    Object.entries(MODES).forEach(([k, n]) => { const b = el('button', 'chip', esc(n)); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { S.mode = k; persist(); modes(); redraw(); }; box.appendChild(b); });
  }
  $('#btnGo').onclick = () => go(false);
  $('#btnDemo').onclick = () => { if (st.on) stop(); st.frames = []; st.t = 0; redraw(); go(true); };
  $('#btnPlay').onclick = replay;
  $('#btnClear').onclick = () => { stopPlay(); st.frames = []; st.t = 0; st.scroll = 0; redraw(); show(0, 0); if (!st.on) $('#btnGo').textContent = 'Start singing'; };
  $('#btnSave').onclick = save;
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'Your voice', 'range', Object.entries(RANGES).map(([k, r]) => [k, r[2]]), 'Sets which pitches reach the top and bottom.', redraw);
    P.opts(b, 'Brush', 'brush', [['ribbon', 'Ribbon'], ['neon', 'Neon'], ['dots', 'Dots']], null, redraw);
    P.opts(b, 'Canvas', 'bg', [['night', 'Night'], ['paper', 'Paper']], null, redraw);
    P.range(b, 'Thickest line', 'max', 6, 60, 2, v => v + ' px', 'How thick a shout gets.', redraw);
    P.range(b, 'Ignore sounds quieter than', 'gate', 0.005, 0.08, 0.005, v => Math.round(v * 1000) / 10 + '%', 'Raise it in a noisy room so the brush lifts between notes.');
    P.opts(b, 'Kaleidoscope mirrors', 'sym', [[4, '4'], [6, '6'], [8, '8'], [12, '12']], null, redraw);
    P.range(b, 'Score speed', 'speed', 20, 140, 10, v => v + ' px/s', null, redraw);
  });
  window.addEventListener('resize', size);
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  modes(); size(); redraw(); show(0, 0);
  window.__voice = { detect, half, centroid, note, st, S, go, stop, replay, redraw, save };
})();
