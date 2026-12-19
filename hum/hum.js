/* Hum: pitch tracking (NSDF), note segmentation, tuning and key detection (Krumhansl), tempo and grid quantising,
   chord choice per bar, staff drawing, synth playback and MIDI export. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { snap: 'key', tempo: 0, chords: true, click: false, inst: 'piano', shift: 0, view: 'notes' };
  const store = Kit.store('hum.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const SCALE = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10] };

  /* ---------- pitch ---------- */
  function detect(x, sr, lo, hi) {
    const n = x.length, minL = Math.max(2, Math.floor(sr / hi)), maxL = Math.min(n >> 1, Math.ceil(sr / lo)), nsdf = new Float32Array(maxL + 2);
    for (let L = minL - 1; L <= maxL + 1; L++) { let r = 0, m = 0; const N = n - L; for (let i = 0; i < N; i++) { const a = x[i], b = x[i + L]; r += a * b; m += a * a + b * b; } nsdf[L] = m > 0 ? 2 * r / m : 0; }
    let best = 0; for (let L = minL; L <= maxL; L++) if (nsdf[L] > best) best = nsdf[L];
    if (best < 0.6) return 0;
    for (let L = minL; L <= maxL; L++) if (nsdf[L] >= 0.9 * best && nsdf[L] >= nsdf[L - 1] && nsdf[L] >= nsdf[L + 1]) { const a = nsdf[L - 1], b = nsdf[L], c = nsdf[L + 1], den = a - 2 * b + c; return sr / (L + (den ? 0.5 * (a - c) / den : 0)); }
    return 0;
  }
  const HB = new Float32Array(1024);
  function half(b) { for (let i = 0; i < 1024; i++) HB[i] = (b[2 * i] + b[2 * i + 1]) / 2; return HB; }

  /* ---------- recording ---------- */
  const st = { ac: null, an: null, buf: new Float32Array(2048), stream: null, src: null, frames: [], rec: false, t0: 0, tm: 0, mr: null, chunks: [], blob: null, demo: null, notes: [], res: null, play: null };
  async function ctx() { if (!st.ac) { st.ac = new (window.AudioContext || window.webkitAudioContext)(); st.an = st.ac.createAnalyser(); st.an.fftSize = 2048; st.an.smoothingTimeConstant = 0; } if (st.ac.state === 'suspended') await st.ac.resume().catch(() => {}); return st.ac; }
  async function start(demo) {
    if (st.rec) return finish();
    stopPlay(); await ctx(); st.frames = []; st.blob = null;
    if (demo) { st.demo = demoHum(); }
    else {
      try { st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); }
      catch (e) { toast(e && e.name === 'NotAllowedError' ? 'Hum needs the microphone. Allow it in the browser settings, or hear the demo.' : 'No microphone found. Try the demo.', 4500); return; }
      st.src = st.ac.createMediaStreamSource(st.stream); st.src.connect(st.an);
      try { st.chunks = []; st.mr = new MediaRecorder(st.stream); st.mr.ondataavailable = e => st.chunks.push(e.data); st.mr.onstop = () => { st.blob = new Blob(st.chunks, { type: st.mr.mimeType }); $('#btnMine').disabled = false; }; st.mr.start(); } catch (e) { st.mr = null; }
    }
    st.rec = true; st.t0 = st.ac.currentTime; $('#btnRec').textContent = 'Done'; $('#btnRec').classList.add('on'); $('#cue').textContent = demo ? 'Listening to a hummed demo…' : 'Hum now. Press Done at the end.';
    clearInterval(st.tm); st.tm = setInterval(grab, 20);
    Kit.wake(true);
  }
  function grab() {
    st.an.getFloatTimeDomainData(st.buf);
    let e = 0; for (let i = 0; i < st.buf.length; i++) e += st.buf[i] * st.buf[i];
    const rms = Math.sqrt(e / st.buf.length), hz = rms > 0.006 ? detect(half(st.buf), st.ac.sampleRate / 2, 70, 1600) : 0;
    st.frames.push({ t: st.ac.currentTime - st.t0, m: hz ? 69 + 12 * Math.log2(hz / 440) : null, rms });
    if (st.frames.length % 10 === 0) { analyse(); draw(true); }
    if (st.ac.currentTime - st.t0 > 90) finish();
  }
  function finish() {
    clearInterval(st.tm); st.rec = false; Kit.wake(false);
    if (st.src) { st.src.disconnect(); st.src = null; } if (st.demo) { st.demo.stop(); st.demo = null; }
    if (st.mr && st.mr.state !== 'inactive') st.mr.stop();
    if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
    $('#btnRec').textContent = 'Hum again'; $('#btnRec').classList.remove('on');
    analyse(); draw(); score.scrollLeft = 0;
    const ok = st.notes.length > 1;
    $('#cue').textContent = ok ? '' : 'I could not hear clear notes. Try humming louder, one note at a time.';
    $('#btnPlay').disabled = $('#btnMidi').disabled = !ok;
    if (ok) store.data.last = { notes: st.notes.map(n => [n.t, n.d, +n.m.toFixed(2)]), frames: [] }, persist();
  }
  // a hummed demo: an original eight-bar tune, a little flat, with vibrato and glides
  const DEMO = [[64, 1], [67, .5], [69, .5], [67, 1], [64, 1], [62, .5], [64, .5], [67, 2], [0, .5], [69, 1], [72, 1], [71, .5], [69, .5], [67, 1], [64, 1], [62, 1], [60, 2]];
  function demoHum() {
    const ac = st.ac, o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter(), vib = ac.createOscillator(), vg = ac.createGain();
    o.type = 'sawtooth'; lp.type = 'lowpass'; lp.frequency.value = 900; vib.frequency.value = 5.2; vg.gain.value = 0; vib.connect(vg); vg.connect(o.detune);
    o.connect(lp); lp.connect(g); g.connect(st.an); g.gain.value = 0;
    const beat = 60 / 96; let t = ac.currentTime + .3;
    DEMO.forEach(([m, b]) => {
      const len = b * beat;
      if (m) {
        const f = 440 * Math.pow(2, (m - 69 - 0.3) / 12);
        o.frequency.setTargetAtTime(f, t, .02); g.gain.setTargetAtTime(.5, t, .015); g.gain.setTargetAtTime(0, t + len - .07, .015);
        vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(18, t + Math.min(.4, len * .6));
      }
      t += len;
    });
    o.start(); vib.start(); const end = t + .3; o.stop(end); vib.stop(end);
    const h = { stop: () => { try { o.stop(); vib.stop(); } catch (e) {} g.disconnect(); } };
    setTimeout(() => { if (st.demo === h) finish(); }, (end - ac.currentTime) * 1000 + 200);
    return h;
  }

  /* ---------- from pitch to notes ---------- */
  const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  function segment(frames) {
    const fr = frames.map((f, i) => { const w = frames.slice(Math.max(0, i - 2), i + 3).map(x => x.m).filter(v => v != null); return { t: f.t, m: f.m != null && w.length >= 3 ? median(w) : null }; });
    const notes = []; let cur = null, gap = 0, odd = 0;
    const close = () => { if (cur && cur.ms.length >= 4) { const t1 = cur.end; if (t1 - cur.t >= 0.09) notes.push({ t: cur.t, d: t1 - cur.t, raw: median(cur.ms) }); } cur = null; };
    fr.forEach(f => {
      if (f.m == null) { if (cur && ++gap >= 3) close(); return; }
      gap = 0;
      if (!cur) { cur = { t: f.t, ms: [f.m], end: f.t + .02 }; odd = 0; return; }
      const mm = median(cur.ms.slice(-12));
      if (Math.abs(f.m - mm) > 0.75) { if (++odd >= 3) { const back = cur.ms.splice(-2); cur.end = f.t - .04; close(); cur = { t: f.t - .04, ms: back.concat([f.m]), end: f.t + .02 }; odd = 0; } return; }
      odd = 0; cur.ms.push(f.m); cur.end = f.t + .02;
    });
    close(); return notes;
  }
  function analyse() {
    const raw = segment(st.frames);
    if (raw.length < 1) { st.notes = []; return; }
    // tuning: most people hum a little sharp or flat; find the common offset
    let sx = 0, sy = 0; raw.forEach(n => { const a = (n.raw - Math.round(n.raw)) * 2 * Math.PI; sx += Math.cos(a) * n.d; sy += Math.sin(a) * n.d; });
    const off = Math.atan2(sy, sx) / (2 * Math.PI);
    let spread = 0; raw.forEach(n => { const v = n.raw - off; spread += Math.abs(v - Math.round(v)) * n.d; }); spread /= raw.reduce((a, n) => a + n.d, 0);
    // key
    const h = new Array(12).fill(0); raw.forEach(n => { h[((Math.round(n.raw - off) % 12) + 12) % 12] += n.d; });
    let key = { r: 0, mode: 'maj', s: -2 };
    for (let r = 0; r < 12; r++) for (const [mode, prof] of [['maj', MAJ], ['min', MIN]]) { const s = corr(h, prof.map((_, i) => prof[(i - r + 12) % 12])); if (s > key.s) key = { r, mode, s }; }
    const scale = SCALE[key.mode].map(x => (x + key.r) % 12);
    const notes = raw.map(n => {
      const v = n.raw - off; let m = Math.round(v);
      if (S.snap === 'key' && !scale.includes(((m % 12) + 12) % 12)) { const up = Math.ceil(v), dn = Math.floor(v); const cands = [m - 1, m + 1].filter(c => scale.includes(((c % 12) + 12) % 12)); m = cands.sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0] ?? m; void up; void dn; }
      return { t: n.t, d: n.d, m: m + S.shift, raw: n.raw };
    });
    // tempo from the onsets
    const on = notes.map(n => n.t - notes[0].t);
    let beat = S.tempo ? 60 / S.tempo : bestBeat(on, notes);
    const step = beat / 4;
    notes.forEach((n, i) => { n.q = Math.round(on[i] / step); });
    for (let i = 0; i < notes.length; i++) { if (i && notes[i].q <= notes[i - 1].q) notes[i].q = notes[i - 1].q + 1; }
    notes.forEach((n, i) => { const nx = i + 1 < notes.length ? notes[i + 1].q : Infinity; n.len = Math.max(1, Math.min(nx - n.q, Math.round(n.d / step))); n.len = tidy(n.len); if (n.q + n.len > nx) n.len = nx - n.q; });
    const bars = Math.max(1, Math.ceil((notes[notes.length - 1].q + notes[notes.length - 1].len) / 16));
    st.notes = notes; st.res = { key, scale, off, spread, beat, bpm: Math.round(60 / beat), bars, chords: chordsFor(notes, key, bars) };
    $('#sKey').textContent = NAMES[key.r] + (key.mode === 'min' ? ' minor' : ' major');
    $('#sBpm').textContent = st.res.bpm; $('#sNotes').textContent = notes.length;
    $('#sTune').textContent = Math.max(0, Math.round(100 - spread * 200)) + '%';
  }
  const tidy = l => [1, 2, 3, 4, 6, 8, 12, 16].reduce((a, b) => Math.abs(b - l) < Math.abs(a - l) ? b : a);
  function corr(a, b) { const ma = a.reduce((x, y) => x + y) / 12, mb = b.reduce((x, y) => x + y) / 12; let n = 0, da = 0, db = 0; for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return da && db ? n / Math.sqrt(da * db) : 0; }
  function bestBeat(on, notes) {
    if (on.length < 3) return 0.6;
    let best = 0.6, bs = -1e9;
    for (let b = 0.33; b <= 1.1; b += 0.004) {
      const g = b / 2; let s = 0;
      on.forEach((o, i) => { s += Math.cos(2 * Math.PI * o / g) * (0.5 + Math.min(1, notes[i].d / g)); });
      s = s / on.length - 0.35 * Math.abs(Math.log2(b / 0.62));
      if (s > bs) { bs = s; best = b; }
    }
    return best;
  }
  function chordsFor(notes, key, bars) {
    const sc = SCALE[key.mode], tri = [0, 1, 2, 3, 4, 5, 6].map(d => [sc[d], sc[(d + 2) % 7], sc[(d + 4) % 7]].map(x => (x + key.r) % 12));
    const prior = key.mode === 'maj' ? [0.35, 0, 0.05, 0.25, 0.3, 0.15, -0.5] : [0.35, -0.5, 0.1, 0.25, 0.25, 0.2, 0.15];
    const out = [];
    for (let b = 0; b < bars; b++) {
      const w = new Array(12).fill(0);
      notes.forEach(n => { const a = Math.max(n.q, b * 16), e = Math.min(n.q + n.len, b * 16 + 16); if (e > a) w[((n.m % 12) + 12) % 12] += (e - a) * (n.q >= b * 16 && n.q % 4 === 0 ? 1.4 : 1); });
      const tot = w.reduce((x, y) => x + y, 0) || 1;
      let best = 0, bs = -1e9;
      tri.forEach((c, d) => { let s = c.reduce((x, pc, k) => x + w[pc] * (k === 0 ? 1.25 : 1), 0) / tot + prior[d]; if ((b === 0 || b === bars - 1) && d === 0) s += 0.3; if (out.length && out[out.length - 1].d === d) s -= 0.08; if (s > bs) { bs = s; best = d; } });
      const c = tri[best], third = (c[1] - c[0] + 12) % 12;
      out.push({ d: best, pcs: c, name: NAMES[c[0]] + (third === 3 ? 'm' : '') + ((c[2] - c[0] + 12) % 12 === 6 ? '°' : '') });
    }
    return out;
  }

  /* ---------- drawing ---------- */
  const cv = $('#cv'), cx = cv.getContext('2d'), score = $('#score');
  const LET = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6], SH = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  function spell(m, flats) { const pc = ((m % 12) + 12) % 12, oct = Math.floor(m / 12) - 1; if (!SH[pc]) return { step: LET[pc] + 7 * oct, acc: '' }; return flats ? { step: LET[(pc + 1) % 12] + 7 * (oct + (pc === 11 ? 1 : 0)), acc: '♭' } : { step: LET[pc] + 7 * oct, acc: '♯' }; }
  function draw(live) {
    const d = Math.min(2, devicePixelRatio || 1), H = score.clientHeight, notes = st.notes, res = st.res;
    const px = 14, W = Math.max(score.clientWidth, res && notes.length ? 70 + (res.bars * 16) * px + 40 : 0);
    cv.style.width = W + 'px'; cv.width = W * d; cv.height = H * d; const g = cx; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    if (S.view === 'pitch') return drawPitch(g, W, H);
    const gap = Math.min(14, H / 16), mid = H * .5, bottom = mid + 2 * gap;
    const low = notes.length && median(notes.map(n => n.m)) < 57;
    const base = low ? 4 + 7 * 2 : 2 + 7 * 4; // bottom line: G2 for bass clef, E4 for treble
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(10, bottom - i * gap); g.lineTo(W - 10, bottom - i * gap); g.stroke(); }
    g.fillStyle = '#fff'; g.font = `${gap * 4.2}px serif`; g.textBaseline = 'alphabetic'; g.fillText(low ? '𝄢' : '𝄞', 14, low ? bottom - gap * 1.1 : bottom + gap * .6);
    if (!notes.length || !res) { g.font = '15px system-ui'; g.fillStyle = 'rgba(255,255,255,.5)'; g.textAlign = 'center'; g.fillText(st.rec ? 'Listening…' : 'Press Hum a tune, then hum', W / 2, mid - gap * 4); g.textAlign = 'left'; return; }
    const flats = [5, 10, 3, 8, 1].includes(res.key.r) || (res.key.mode === 'min' && [2, 7, 0, 5].includes(res.key.r));
    const x0 = 70;
    for (let b = 0; b <= res.bars; b++) { const x = x0 + b * 16 * px - 6; g.strokeStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(x, bottom); g.lineTo(x, bottom - 4 * gap); g.stroke(); if (b < res.bars && S.chords) { g.fillStyle = '#ffb86b'; g.font = 'bold 14px system-ui'; g.fillText(res.chords[b].name, x + 6, bottom - 4 * gap - gap * 1.8); } }
    const playing = st.play ? st.play.pos() : -1;
    notes.forEach((n, i) => {
      const sp = spell(n.m, flats), y = bottom - (sp.step - base) * gap / 2, x = x0 + n.q * px, on = playing >= n.q && playing < n.q + n.len;
      g.strokeStyle = 'rgba(255,255,255,.45)';
      for (let s = base - 2; s >= sp.step; s -= 2) { const yy = bottom - (s - base) * gap / 2; g.beginPath(); g.moveTo(x - gap * .9, yy); g.lineTo(x + gap * .9, yy); g.stroke(); }
      for (let s = base + 10; s <= sp.step; s += 2) { const yy = bottom - (s - base) * gap / 2; g.beginPath(); g.moveTo(x - gap * .9, yy); g.lineTo(x + gap * .9, yy); g.stroke(); }
      const col = on ? '#ffb86b' : '#80ffdb'; g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 1.6;
      g.beginPath(); g.ellipse(x, y, gap * .62, gap * .44, -0.35, 0, 7); n.len >= 8 ? g.stroke() : g.fill();
      if (sp.acc) { g.font = `${gap * 1.5}px serif`; g.fillText(sp.acc, x - gap * 1.9, y + gap * .5); }
      if ([3, 6, 12].includes(n.len)) { g.beginPath(); g.arc(x + gap, y - (sp.step % 2 === base % 2 ? gap * .3 : 0), 2, 0, 7); g.fill(); }
      if (n.len < 16) {
        const upStem = sp.step < base + 4, sx = upStem ? x + gap * .58 : x - gap * .58, ey = upStem ? y - gap * 3.4 : y + gap * 3.4;
        g.beginPath(); g.moveTo(sx, y); g.lineTo(sx, ey); g.stroke();
        const flags = n.len === 1 ? 2 : n.len <= 3 ? 1 : 0;
        for (let k = 0; k < flags; k++) { const fy = ey + (upStem ? 1 : -1) * k * gap * .7; g.beginPath(); g.moveTo(sx, fy); g.quadraticCurveTo(sx + gap * 1.1, fy + (upStem ? 1 : -1) * gap * .9, sx + gap * .7, fy + (upStem ? 1 : -1) * gap * 2); g.stroke(); }
      }
      if (i === 0 || notes[i - 1].q + notes[i - 1].len < n.q) { /* rests are left as space */ }
    });
    if (st.play) { const x = x0 + playing * px; g.fillStyle = 'rgba(255,184,107,.25)'; g.fillRect(x - 2, bottom - 7 * gap, 4, 10 * gap); if (x - score.scrollLeft > score.clientWidth * .7) score.scrollLeft = x - score.clientWidth * .3; }
    if (live) score.scrollLeft = cv.clientWidth;
  }
  function drawPitch(g, W, H) {
    const fr = st.frames.filter(f => f.m != null), notes = st.notes, res = st.res;
    if (!fr.length) { g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '15px system-ui'; g.textAlign = 'center'; g.fillText('Your pitch shows here as you hum', W / 2, H / 2); g.textAlign = 'left'; return; }
    const ms = fr.map(f => f.m), lo = Math.floor(Math.min(...ms)) - 2, hi = Math.ceil(Math.max(...ms)) + 2, T = st.frames[st.frames.length - 1].t || 1;
    const x = t => 40 + t / T * (W - 60), y = m => H - 20 - (m - lo) / (hi - lo) * (H - 40);
    for (let m = lo; m <= hi; m++) { g.strokeStyle = SH[((m % 12) + 12) % 12] ? 'rgba(255,255,255,.04)' : 'rgba(255,255,255,.1)'; g.beginPath(); g.moveTo(40, y(m)); g.lineTo(W - 20, y(m)); g.stroke(); if (m % 12 === 0 || hi - lo < 16) { g.fillStyle = 'rgba(255,255,255,.4)'; g.font = '10px system-ui'; g.fillText(NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1), 4, y(m) + 3); } }
    notes.forEach(n => { g.fillStyle = 'rgba(128,255,219,.35)'; g.fillRect(x(n.t), y(n.m - S.shift + (res ? res.off : 0)) - 4, Math.max(3, x(n.t + n.d) - x(n.t)), 8); });
    g.strokeStyle = '#ffb86b'; g.lineWidth = 1.5; g.beginPath(); let pen = false;
    st.frames.forEach(f => { if (f.m == null) { pen = false; return; } pen ? g.lineTo(x(f.t), y(f.m)) : g.moveTo(x(f.t), y(f.m)); pen = true; }); g.stroke();
  }
  $('#btnView').onclick = () => { S.view = S.view === 'notes' ? 'pitch' : 'notes'; persist(); $('#btnView').textContent = S.view === 'notes' ? 'Pitch' : 'Notes'; draw(); };
  addEventListener('resize', () => draw());

  /* ---------- playback ---------- */
  function voice(ac, out, m, t, len, v) {
    const f = 440 * Math.pow(2, (m - 69) / 12), g = ac.createGain(); g.connect(out);
    const o = ac.createOscillator();
    if (S.inst === 'flute') { o.type = 'sine'; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25 * v, t + .06); g.gain.setValueAtTime(.22 * v, t + len - .05); g.gain.linearRampToValueAtTime(0, t + len); }
    else if (S.inst === 'strings') { o.type = 'sawtooth'; const lp = ac.createBiquadFilter(); lp.frequency.value = 1800; o.disconnect(); o.connect(lp); lp.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12 * v, t + .12); g.gain.setValueAtTime(.12 * v, t + len); g.gain.linearRampToValueAtTime(0, t + len + .2); o.frequency.value = f; o.start(t); o.stop(t + len + .3); return; }
    else { o.type = 'triangle'; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.32 * v, t + .005); g.gain.exponentialRampToValueAtTime(.001, t + Math.max(.5, len * 2.5)); }
    o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + Math.max(.6, len * 2.5) + .1);
  }
  async function playBack() {
    if (st.play) return stopPlay();
    if (!st.notes.length) return;
    await ctx(); const ac = st.ac, out = ac.createGain(); out.gain.value = .9; out.connect(ac.destination);
    const step = st.res.beat / 4, t0 = ac.currentTime + .1;
    st.notes.forEach(n => voice(ac, out, n.m + (n.m < 52 ? 12 : 0), t0 + n.q * step, n.len * step * .95, 1));
    if (S.chords) st.res.chords.forEach((c, b) => c.pcs.forEach(pc => { const m = 48 + pc; const g = ac.createGain(), o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12); const t = t0 + b * 16 * step; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.06, t + .05); g.gain.setTargetAtTime(0, t + 16 * step - .1, .08); o.connect(g); g.connect(out); o.start(t); o.stop(t + 16 * step + .4); }));
    if (S.click) for (let b = 0; b < st.res.bars * 4; b++) { const t = t0 + b * 4 * step, o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = b % 4 ? 1000 : 1500; g.gain.setValueAtTime(.15, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); o.connect(g); g.connect(out); o.start(t); o.stop(t + .06); }
    const end = t0 + st.res.bars * 16 * step + .3;
    st.play = { out, pos: () => (ac.currentTime - t0) / step }; score.scrollLeft = 0;
    $('#btnPlay').textContent = 'Stop'; $('#btnPlay').setAttribute('aria-pressed', 'true');
    const f = () => { if (!st.play) return; draw(); if (ac.currentTime > end) return stopPlay(); st.play.raf = requestAnimationFrame(f); }; f();
  }
  function stopPlay() { if (!st.play) return; cancelAnimationFrame(st.play.raf); st.play.out.disconnect(); st.play = null; $('#btnPlay').textContent = 'Play'; $('#btnPlay').setAttribute('aria-pressed', 'false'); draw(); }
  $('#btnPlay').onclick = playBack;
  $('#btnMine').onclick = () => { if (!st.blob) return; const a = new Audio(URL.createObjectURL(st.blob)); a.play(); };

  /* ---------- MIDI and text ---------- */
  function vlq(n) { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; }
  function track(events) { // events: [tick, bytes]
    events.sort((a, b) => a[0] - b[0] || (a[1][0] & 0xf0) - (b[1][0] & 0xf0)); let last = 0; const d = [];
    events.forEach(([t, by]) => { d.push(...vlq(t - last), ...by); last = t; }); d.push(0, 0xff, 0x2f, 0);
    return [0x4d, 0x54, 0x72, 0x6b, (d.length >>> 24) & 255, (d.length >>> 16) & 255, (d.length >>> 8) & 255, d.length & 255, ...d];
  }
  function midi() {
    const tpq = 480, s = tpq / 4, us = Math.round(st.res.beat * 1e6);
    const t0 = [[0, [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255]], [0, [0xff, 0x58, 4, 4, 2, 24, 8]], [0, [0xff, 0x59, 2, (st.res.key.mode === 'min' ? 0 : 0), st.res.key.mode === 'min' ? 1 : 0]]];
    const mel = [[0, [0xff, 0x03, 6, ...[...'Melody'].map(c => c.charCodeAt(0))]], [0, [0xc0, S.inst === 'flute' ? 73 : S.inst === 'strings' ? 48 : 0]]];
    st.notes.forEach(n => { mel.push([n.q * s, [0x90, n.m, 96]]); mel.push([(n.q + n.len) * s - 10, [0x80, n.m, 0]]); });
    const ch = [[0, [0xff, 0x03, 6, ...[...'Chords'].map(c => c.charCodeAt(0))]], [0, [0xc1, 0]]];
    if (S.chords) st.res.chords.forEach((c, b) => c.pcs.forEach(pc => { ch.push([b * 16 * s, [0x91, 48 + pc, 60]]); ch.push([(b + 1) * 16 * s - 10, [0x81, 48 + pc, 0]]); }));
    const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 3, tpq >> 8, tpq & 255];
    return new Blob([new Uint8Array([...head, ...track(t0), ...track(mel), ...track(ch)])], { type: 'audio/midi' });
  }
  $('#btnMidi').onclick = () => {
    if (!st.notes.length) return;
    P.open('Take the tune with you', b => {
      P.note(b, `${st.notes.length} notes in ${esc($('#sKey').textContent)}, ${st.res.bpm} beats a minute, ${st.res.bars} bars.`);
      const rb = el('div', 'rowbtns'); b.appendChild(rb);
      P.button(rb, 'Save MIDI file', () => Kit.share(midi(), 'hum-' + Kit.stamp() + '.mid', 'My tune'));
      P.button(rb, 'Copy as note names', () => { const txt = st.notes.map(n => NAMES[((n.m % 12) + 12) % 12] + (Math.floor(n.m / 12) - 1) + ' ' + ({ 1: '16th', 2: '8th', 3: 'dotted 8th', 4: 'quarter', 6: 'dotted quarter', 8: 'half', 12: 'dotted half', 16: 'whole' }[n.len] || n.len + '/16')).join(', '); navigator.clipboard && navigator.clipboard.writeText(txt).then(() => toast('Copied.')); });
      P.button(rb, 'Copy as ABC notation', () => { navigator.clipboard && navigator.clipboard.writeText(abc()).then(() => toast('ABC copied. Paste it into any ABC viewer for printable sheet music.')); });
      P.note(b, 'MIDI opens in GarageBand, BandLab, FL Studio, MuseScore and most music apps. Track 1 is the tune, track 2 the chords.');
    });
  };
  function abc() {
    const k = NAMES[st.res.key.r].replace('♯', '#').replace('♭', 'b') + (st.res.key.mode === 'min' ? 'm' : '');
    const nm = m => { const pc = ((m % 12) + 12) % 12, o = Math.floor(m / 12) - 1, L = ['C', '^C', 'D', '_E', 'E', 'F', '^F', 'G', '_A', 'A', '_B', 'B'][pc]; const acc = L.length > 1 ? L[0] : '', l = L.slice(-1); return acc + (o >= 5 ? l.toLowerCase() + "'".repeat(o - 5) : l + ','.repeat(Math.max(0, 4 - o))); };
    let out = `X:1\nT:Hummed tune\nM:4/4\nL:1/16\nQ:1/4=${st.res.bpm}\nK:${k}\n`, pos = 0;
    st.notes.forEach(n => { if (n.q > pos) out += 'z' + (n.q - pos); out += nm(n.m) + (n.len > 1 ? n.len : ''); pos = n.q + n.len; if (Math.floor(pos / 16) > Math.floor(n.q / 16)) out += ' |'; else out += ' '; });
    return out + '|]\n';
  }

  /* ---------- settings ---------- */
  $('#btnSet').onclick = () => P.open('Hum', b => {
    P.opts(b, 'Fix the pitch to', 'snap', [['key', 'the key'], ['chromatic', 'nearest note']], 'Fixing to the key cleans up wobbly notes; nearest note keeps deliberate sharps and flats.', () => { analyse(); draw(); });
    P.range(b, 'Speed', 'tempo', 0, 180, 2, v => v ? v + ' beats a minute' : 'worked out from your hum', 'Set it yourself if the timing comes out double or half speed.', () => { analyse(); draw(); });
    P.range(b, 'Move it up or down', 'shift', -12, 12, 1, v => v ? (v > 0 ? '+' : '') + v + ' semitones' : 'as hummed', '', () => { analyse(); draw(); });
    P.toggle(b, 'Chords', 'chords', '', () => draw()); P.toggle(b, 'Click on every beat', 'click');
    P.opts(b, 'Plays back as', 'inst', [['piano', 'Piano'], ['flute', 'Flute'], ['strings', 'Strings']]);
    P.note(b, 'How it works: the microphone\'s pitch is tracked fifty times a second, broken into notes where it jumps or stops, nudged to the key that fits best, and lined up to a beat worked out from when the notes start.');
  });
  $('#btnRec').onclick = () => start(false);
  $('#btnDemo').onclick = () => { if (st.rec) finish(); start(true); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.last && store.data.last.notes) { /* keep the screen empty until a new hum; the last tune stays saved */ }
  $('#btnView').textContent = S.view === 'notes' ? 'Pitch' : 'Notes';
  draw();
  window.__hum = { S, st, detect, segment, analyse, draw, midi, abc, start, finish, playBack, DEMO };
})();
