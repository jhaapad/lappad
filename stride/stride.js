/* Stride: your steps play the notes, your pace sets the tempo. Web Audio only, no samples. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const KEY = 'stride.v1';
  const D = {
    style: 'lofi', key: 0, scale: 'major', prog: 'pop', chordEvery: 16, notes: 'updown', pan: true,
    reverb: .35, swing: .15, vol: .8,
    vSteps: .9, vPad: .5, vDrums: .8, vBass: .7, vSpark: .4,
    onSteps: true, onPad: true, onDrums: true, onBass: true, onSpark: true,
    build: true, calm: 95, full: 140,
    beat: 'auto', smooth: 'medium',
    sens: .55, gap: 280, strideCm: 72,
    coach: false, target: 120, click: false, lock: false, cues: true,
    wake: true, auto: 110, buzz: false
  };
  const STYLES = {
    lofi: { name: 'Lo-fi', K: 'x.........x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.', B: 'x.....x...x.....', hue: 35 },
    techno: { name: 'Techno', K: 'x...x...x...x...', S: '....x.......x...', H: '..x...x...x...x.', B: '..x...x...x...x.', hue: 190 },
    synth: { name: 'Synthwave', K: 'x.......x.x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.', B: 'x.x.x.x.x.x.x.x.', hue: 300 },
    ambient: { name: 'Ambient', K: 'x...............', S: '................', H: '....x.......x...', B: 'x...............', hue: 160 },
    chip: { name: 'Chiptune', K: 'x...x...x...x...', S: '....x.......x...', H: 'x.xxx.xxx.xxx.xx', B: 'x...x.x.x...x.x.', hue: 100 },
    marimba: { name: 'Marimba', K: 'x.....x...x.....', S: '....x.......x...', H: '..x...x...x...x.', B: 'x.....x.....x...', hue: 20 }
  };
  const SCALES = {
    major: ['Major', [0, 2, 4, 5, 7, 9, 11]], minor: ['Minor', [0, 2, 3, 5, 7, 8, 10]], dorian: ['Dorian', [0, 2, 3, 5, 7, 9, 10]],
    lydian: ['Lydian', [0, 2, 4, 6, 7, 9, 11]], mixo: ['Mixolydian', [0, 2, 4, 5, 7, 9, 10]],
    pmaj: ['Pentatonic', [0, 2, 4, 7, 9]], pmin: ['Minor pentatonic', [0, 3, 5, 7, 10]], insen: ['Japanese', [0, 1, 5, 7, 8]]
  };
  const PROGS = { pop: ['Pop', [0, 4, 5, 3]], dreamy: ['Dreamy', [0, 5, 3, 4]], drive: ['Drive', [5, 3, 0, 4]], sway: ['Sway', [0, 3]], climb: ['Climb', [0, 1, 2, 3]], drone: ['One chord', [0]] };
  const KEYS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  const S = Object.assign({}, D, saved.set || {});
  const H = { list: saved.hist || [] };
  function persist() { try { localStorage.setItem(KEY, JSON.stringify({ set: S, hist: H.list })); } catch (e) {} }

  const st = {
    running: false, source: null, steps: 0, times: [], cad: 0, bpm: 100, lastStep: 0, t0: 0, elapsed: 0,
    foot: 0, chordIdx: 0, noteIdx: 0, dir: 1, mel: 0, sensor: false, motionSeen: 0, peakMax: 0, cadMax: 0, cadSum: 0, cadN: 0,
    rings: [], beatT: 0, level: 0, coachMsg: '', lastCue: 0, rec: null, chunks: [], hidden: false
  };

  /* ---------- audio ---------- */
  let ac, master, comp, rev, revSend, recDest, noise, crackle, bus = {};
  function audio() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return ac; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master = ac.createGain(); master.gain.value = S.vol;
    master.connect(comp); comp.connect(ac.destination);
    rev = ac.createConvolver(); rev.buffer = impulse(2.6); revSend = ac.createGain(); revSend.gain.value = S.reverb;
    revSend.connect(rev); rev.connect(master);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const k of ['Steps', 'Pad', 'Drums', 'Bass', 'Spark', 'Click']) {
      const g = ac.createGain(); g.gain.value = k === 'Click' ? .6 : S['v' + k]; g.connect(master);
      const s = ac.createGain(); s.gain.value = k === 'Drums' || k === 'Bass' || k === 'Click' ? .12 : .6; g.connect(s); s.connect(revSend);
      bus[k] = g;
    }
    return ac;
  }
  function impulse(sec) {
    const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
    return b;
  }
  function applyMix() {
    if (!ac) return;
    master.gain.setTargetAtTime(S.vol, ac.currentTime, .05);
    revSend.gain.setTargetAtTime(S.reverb, ac.currentTime, .05);
    for (const k of ['Steps', 'Pad', 'Drums', 'Bass', 'Spark']) bus[k].gain.setTargetAtTime(S['v' + k], ac.currentTime, .05);
    setCrackle();
  }
  function setCrackle() {
    if (!ac) return;
    const want = S.style === 'lofi' && st.running;
    if (want && !crackle) {
      const n = ac.sampleRate * 3, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() < .0006 ? (Math.random() * 2 - 1) * .8 : 0) + (Math.random() * 2 - 1) * .012;
      crackle = ac.createBufferSource(); crackle.buffer = b; crackle.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500; f.Q.value = .6;
      const g = ac.createGain(); g.gain.value = .35;
      crackle.connect(f); f.connect(g); g.connect(master); crackle.start();
    } else if (!want && crackle) { try { crackle.stop(); } catch (e) {} crackle = null; }
  }
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
  }
  function panner(p, dest) { if (ac.createStereoPanner) { const s = ac.createStereoPanner(); s.pan.value = p; s.connect(dest); return s; } return dest; }
  function osc(type, f, t, end, dest, detune) {
    const o = ac.createOscillator(); o.type = type; o.frequency.value = f; if (detune) o.detune.value = detune;
    o.connect(dest); o.start(t); o.stop(end + .05); return o;
  }
  // the note each step plays
  function tone(f, t, v, pan) {
    const out = panner(pan || 0, bus.Steps), g = ac.createGain(); g.connect(out);
    const s = S.style;
    if (s === 'lofi') {
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700; lp.connect(g);
      osc('triangle', f, t, t + .9, lp); osc('sine', f * 2, t, t + .5, lp, 4);
      env(g, t, .01, .32 * v, .8);
    } else if (s === 'techno') {
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 8; lp.connect(g);
      lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(380, t + .22);
      osc('sawtooth', f, t, t + .35, lp); env(g, t, .004, .26 * v, .3);
    } else if (s === 'synth') {
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.connect(g);
      osc('sawtooth', f, t, t + .7, lp, -9); osc('sawtooth', f, t, t + .7, lp, 9);
      env(g, t, .006, .2 * v, .6);
    } else if (s === 'ambient') {
      const m = ac.createOscillator(), mg = ac.createGain(); m.frequency.value = f * 3.5;
      mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(1, t + 1.6);
      const c = ac.createOscillator(); c.frequency.value = f; m.connect(mg); mg.connect(c.frequency); c.connect(g);
      m.start(t); c.start(t); m.stop(t + 3); c.stop(t + 3); env(g, t, .01, .22 * v, 2.6);
    } else if (s === 'chip') {
      osc('square', f, t, t + .2, g); env(g, t, .002, .13 * v, .16);
    } else {
      osc('sine', f, t, t + .8, g); const h = ac.createGain(); h.connect(g); h.gain.value = .25; osc('sine', f * 4, t, t + .15, h);
      env(g, t, .002, .42 * v, .7);
    }
  }
  function pad(notes, t, dur, v) {
    const g = ac.createGain(); g.connect(bus.Pad);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = { lofi: 900, techno: 700, synth: 2200, ambient: 1400, chip: 1800, marimba: 1000 }[S.style]; lp.connect(g);
    const type = { lofi: 'triangle', techno: 'sawtooth', synth: 'sawtooth', ambient: 'sine', chip: 'square', marimba: 'sine' }[S.style];
    const lvl = (type === 'sawtooth' || type === 'square' ? .035 : .07) * v;
    notes.forEach((m, i) => { osc(type, mtof(m), t, t + dur, lp, (i % 2 ? 7 : -7)); });
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(lvl, t + Math.min(1.2, dur * .3));
    g.gain.setValueAtTime(lvl, t + dur * .75); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  }
  function kick(t, v) {
    const g = ac.createGain(); g.connect(bus.Drums);
    const o = ac.createOscillator(); o.type = S.style === 'chip' ? 'square' : 'sine';
    o.frequency.setValueAtTime(S.style === 'techno' ? 170 : 140, t); o.frequency.exponentialRampToValueAtTime(42, t + .14);
    o.connect(g); o.start(t); o.stop(t + .45);
    env(g, t, .002, (S.style === 'ambient' ? .35 : S.style === 'lofi' ? .6 : .85) * v * (S.style === 'chip' ? .3 : 1), S.style === 'techno' ? .4 : .3);
  }
  function noiseHit(t, v, type, freq, dur, q, dest) {
    const s = ac.createBufferSource(); s.buffer = noise;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || .8;
    const g = ac.createGain(); s.connect(f); f.connect(g); g.connect(dest || bus.Drums);
    s.start(t, Math.random() * .5); s.stop(t + dur + .05); env(g, t, .001, v, dur);
  }
  function snare(t, v) {
    if (S.style === 'marimba') { noiseHit(t, .35 * v, 'bandpass', 3200, .05, 3); return; }
    noiseHit(t, (S.style === 'lofi' ? .3 : .45) * v, 'bandpass', S.style === 'techno' ? 1500 : 1900, S.style === 'synth' ? .32 : .16, .7);
    const g = ac.createGain(); g.connect(bus.Drums); osc('triangle', 190, t, t + .12, g); env(g, t, .001, .25 * v, .1);
  }
  function hat(t, v) { noiseHit(t, (S.style === 'lofi' ? .09 : .14) * v, 'highpass', S.style === 'marimba' || S.style === 'ambient' ? 5000 : 7500, S.style === 'techno' ? .09 : .04, .5); }
  function bassNote(m, t, dur, v) {
    const g = ac.createGain(); g.connect(bus.Bass);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.connect(g);
    const type = { lofi: 'triangle', techno: 'sawtooth', synth: 'square', ambient: 'sine', chip: 'triangle', marimba: 'sine' }[S.style];
    lp.frequency.setValueAtTime(S.style === 'techno' ? 900 : 600, t); lp.frequency.exponentialRampToValueAtTime(180, t + dur);
    osc(type, mtof(m), t, t + dur, lp); env(g, t, .006, (type === 'sine' ? .5 : .32) * v, dur);
  }
  function click(t, hi) { const g = ac.createGain(); g.connect(bus.Click); osc('square', hi ? 1760 : 1320, t, t + .04, g); env(g, t, .001, .18, .03); }

  /* ---------- harmony ---------- */
  function scale() { return SCALES[S.scale][1]; }
  function degMidi(deg, base) { const sc = scale(), n = sc.length, o = Math.floor(deg / n), i = ((deg % n) + n) % n; return base + S.key + sc[i] + 12 * o; }
  function chordRoot() { const p = PROGS[S.prog][1]; return p[st.chordIdx % p.length]; }
  function chordDegs() { const r = chordRoot(), n = scale().length, step = n === 5 ? 2 : 2; return [r, r + step, r + step * 2]; }
  function stepMidi() {
    const cd = chordDegs(), n = scale().length, tones = [cd[0], cd[1], cd[2], cd[0] + n, cd[1] + n, cd[2] + n];
    let deg;
    if (S.notes === 'up') { deg = tones[st.noteIdx % tones.length]; st.noteIdx++; }
    else if (S.notes === 'updown') {
      deg = tones[st.noteIdx]; st.noteIdx += st.dir;
      if (st.noteIdx >= tones.length - 1 || st.noteIdx <= 0) st.dir *= -1;
      st.noteIdx = Math.max(0, Math.min(tones.length - 1, st.noteIdx));
    }
    else if (S.notes === 'random') deg = tones[Math.floor(Math.random() * tones.length)];
    else if (S.notes === 'feet') deg = st.foot ? tones[3 + (st.noteIdx++ % 3)] : tones[st.noteIdx % 3];
    else { // melody: a gentle random walk that leans on chord tones
      let m = st.mel + [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)];
      if (Math.random() < .45) m = tones.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a);
      st.mel = Math.max(-2, Math.min(n * 2, m)); deg = st.mel;
    }
    return degMidi(deg, 60);
  }

  /* ---------- steps ---------- */
  function onStep(strength, when) {
    const now = performance.now();
    if (!st.running) return;
    if (now - st.lastStep < S.gap * .8 && st.source !== 'auto') return;
    st.lastStep = now; st.steps++; st.foot ^= 1;
    st.times.push(now); if (st.times.length > 12) st.times.shift();
    updateCadence();
    if (st.steps % S.chordEvery === 0) st.chordIdx++;
    const v = Math.max(.45, Math.min(1, strength || .8));
    if (ac && S.onSteps) tone(mtof(stepMidi()), (when || ac.currentTime) + .005, v, S.pan ? (st.foot ? .45 : -.45) : 0);
    st.rings.push({ t: now, side: st.foot, v });
    if (st.rings.length > 16) st.rings.shift();
    if (navigator.vibrate && S.buzz) navigator.vibrate(10);
  }
  function updateCadence() {
    const t = st.times; if (t.length < 3) return;
    const iv = []; for (let i = 1; i < t.length; i++) iv.push(t[i] - t[i - 1]);
    const recent = iv.slice(-8).sort((a, b) => a - b), med = recent[Math.floor(recent.length / 2)];
    const c = 60000 / med;
    if (c < 30 || c > 240) return;
    st.cad = st.cad ? st.cad + (c - st.cad) * .35 : c;
    st.cadMax = Math.max(st.cadMax, st.cad); st.cadSum += st.cad; st.cadN++;
  }
  // accelerometer step detector: remove gravity, smooth, then find peaks with a gap between them
  const M = { avg: 9.81, lp: 0, armed: true, peak: 0 };
  function onMotion(e) {
    const a = e.accelerationIncludingGravity || e.acceleration;
    if (!a || a.x == null) return;
    st.motionSeen++;
    if (!st.sensor) st.sensor = true;
    if (st.running && st.source === 'tap') { st.source = 'sensor'; status(); }
    const m = Math.hypot(a.x, a.y, a.z);
    M.avg += (m - M.avg) * .02;
    const hp = m - M.avg; M.lp += (hp - M.lp) * .3;
    const th = .5 + (1 - S.sens) * 2.6;
    if (M.armed && M.lp > th) { M.armed = false; M.peak = M.lp; onStep(Math.min(1, M.lp / (th * 3))); }
    else if (!M.armed) { M.peak = Math.max(M.peak, M.lp); if (M.lp < th * .25) M.armed = true; }
  }

  /* ---------- clock ---------- */
  let nextT = 0, six = 0, timer = null, autoNext = 0, clickNext = 0;
  function targetBpm() {
    if (S.coach && S.lock) return mapBeat(S.target);
    const idle = performance.now() - st.lastStep;
    if (!st.cad || idle > 3000) return st.bpm;
    return mapBeat(st.cad);
  }
  function mapBeat(c) { const half = S.beat === 'two' || (S.beat === 'auto' && c > 140); return Math.max(50, Math.min(200, half ? c / 2 : c)); }
  function level() {
    const idle = performance.now() - st.lastStep;
    if (!st.steps || idle > 3500) return -1;
    if (!S.build) return 4;
    return Math.max(0, Math.min(4, (st.cad - S.calm) / Math.max(5, S.full - S.calm) * 4));
  }
  function tick() {
    if (!ac) return;
    const k = { fast: .25, medium: .1, slow: .04 }[S.smooth];
    st.bpm += (targetBpm() - st.bpm) * k;
    const sty = STYLES[S.style];
    while (nextT < ac.currentTime + .12) {
      const d16 = 60 / st.bpm / 4, i = six % 16, sw = i % 2 ? S.swing * d16 * .6 : 0, t = nextT + sw;
      const L = level(); st.level = L;
      if (i === 0) st.beatT = t;
      if (i % 4 === 0) st.beatT = t;
      if (L >= 0) {
        if (i === 0 && S.onPad) { const r = chordDegs(); pad(r.map(d => degMidi(d, 48)), t, d16 * 16 * 1.02, 1); }
        if (S.onDrums && L >= 1 && sty.K[i] === 'x') kick(t, 1);
        if (S.onDrums && L >= 2 && sty.H[i] === 'x') hat(t, i % 4 === 0 ? 1 : .7);
        if (S.onBass && L >= 2 && sty.B[i] === 'x') bassNote(degMidi(chordRoot(), 36) + (S.style === 'synth' && i % 4 === 2 ? 12 : 0), t, d16 * (S.style === 'ambient' ? 12 : 1.8), 1);
        if (S.onDrums && L >= 3 && sty.S[i] === 'x') snare(t, 1);
        if (S.onSpark && L >= 3.5 && Math.random() < .18) { const cd = chordDegs(); toneSpark(degMidi(cd[Math.floor(Math.random() * 3)] + scale().length, 72), t); }
      }
      nextT += d16; six++;
    }
    // guide click for the coach
    if (S.coach && S.click) {
      if (clickNext < ac.currentTime) clickNext = ac.currentTime + .05;
      while (clickNext < ac.currentTime + .12) { click(clickNext, false); clickNext += 60 / S.target; }
    }
    // auto-walk
    if (st.source === 'auto') {
      const now = performance.now();
      if (!autoNext) autoNext = now;
      if (now >= autoNext) { onStep(.7 + Math.random() * .3); autoNext = now + 60000 / S.auto * (1 + (Math.random() - .5) * .05); }
    }
  }
  function toneSpark(m, t) {
    const g = ac.createGain(); g.connect(bus.Spark); const p = panner(Math.random() * 1.2 - .6, g);
    osc('sine', mtof(m), t, t + 1.2, p); env(g, t, .003, .09, 1);
  }

  /* ---------- run / stop ---------- */
  let lock = null;
  async function wake() { if (!S.wake || !('wakeLock' in navigator)) return; try { lock = await navigator.wakeLock.request('screen'); } catch (e) {} }
  function begin(source) {
    audio();
    st.running = true; st.source = source;
    st.steps = 0; st.times = []; st.cad = 0; st.lastStep = 0; st.t0 = performance.now(); st.cadMax = 0; st.cadSum = 0; st.cadN = 0;
    st.chordIdx = 0; st.noteIdx = 0; st.dir = 1; st.mel = 0; st.bpm = mapBeat(S.coach ? S.target : 100);
    nextT = ac.currentTime + .1; six = 0; autoNext = 0;
    clearInterval(timer); timer = setInterval(tick, 25);
    $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on');
    $('#start').hidden = true; wake(); setCrackle(); status();
  }
  function stop() {
    if (!st.running) return;
    st.running = false; clearInterval(timer);
    if (lock) { lock.release().catch(() => {}); lock = null; }
    setCrackle();
    if (st.rec) stopRec();
    const secs = (performance.now() - st.t0) / 1000;
    if (st.steps >= 10) {
      H.list.unshift({ at: Date.now(), steps: st.steps, secs: Math.round(secs), avg: Math.round(st.cadN ? st.cadSum / st.cadN : 0), max: Math.round(st.cadMax), m: Math.round(st.steps * S.strideCm / 100), style: S.style, src: st.source });
      H.list.length = Math.min(H.list.length, 30); persist();
      toast(`${st.steps} steps in ${clock(secs)}. Saved in History.`);
    }
    $('#btnGo').textContent = 'Start'; $('#btnGo').classList.remove('on');
    if (st.source === 'auto') setAuto(false);
    status();
  }
  async function startSteps() {
    audio(); // must happen inside the tap
    window.addEventListener('devicemotion', onMotion);
    begin('sensor');
    let perm = 'granted';
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      try { perm = await DeviceMotionEvent.requestPermission(); } catch (e) { perm = 'error'; }
    }
    setTimeout(() => {
      if (!st.running || st.motionSeen || st.source !== 'sensor') return;
      st.source = 'tap'; status();
      toast(perm === 'denied'
        ? 'Motion access was not allowed. To fix it on iPhone, close this tab, open Stride again and tap Allow. Until then, tap the screen to walk.'
        : 'No motion sensor found here. Tap the screen, press Space, or switch on Auto-walk.', 6500);
    }, 2000);
  }
  function setAuto(on) {
    $('#btnAuto').setAttribute('aria-pressed', on); $('#autobar').hidden = !on;
    if (on) { if (!st.running) begin('auto'); else st.source = 'auto'; autoNext = 0; }
    else if (st.running && st.source === 'auto') st.source = st.sensor ? 'sensor' : 'tap';
    status();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') st.hidden = true;
    else if (st.hidden) { st.hidden = false; if (st.running) { wake(); if (ac) ac.resume(); toast('Welcome back. Steps pause while the screen is off or Stride is hidden.', 4500); } }
  });

  /* ---------- recording ---------- */
  function startRec() {
    audio();
    if (!window.MediaRecorder) return toast('This browser cannot record audio.');
    if (!recDest) { recDest = ac.createMediaStreamDestination(); comp.connect(recDest); }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    try { st.rec = new MediaRecorder(recDest.stream, type ? { mimeType: type } : {}); } catch (e) { return toast('Recording is not available here.'); }
    st.chunks = [];
    st.rec.ondataavailable = e => e.data.size && st.chunks.push(e.data);
    st.rec.onstop = () => {
      const blob = new Blob(st.chunks, { type: st.rec.mimeType || 'audio/webm' });
      const ext = /mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'stride-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.' + ext;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      st.rec = null; $('#btnRec').setAttribute('aria-pressed', false);
      toast('Your walk is saved as a sound file.');
    };
    st.rec.start(1000); $('#btnRec').setAttribute('aria-pressed', true);
    toast('Recording your walk. Press Rec again to save it.');
    if (!st.running) toast('Recording. Press Start, then walk.');
  }
  function stopRec() { if (st.rec && st.rec.state !== 'inactive') st.rec.stop(); }

  /* ---------- coach ---------- */
  function coach() {
    if (!S.coach || !st.running) { st.coachMsg = ''; return; }
    const idle = performance.now() - st.lastStep;
    if (!st.cad || idle > 3000) { st.coachMsg = `Aim for ${S.target} steps a minute`; return; }
    const d = st.cad - S.target;
    st.coachMsg = Math.abs(d) <= 4 ? 'Right on the target' : d < 0 ? `A little faster (${Math.round(-d)} under)` : `Ease off a little (${Math.round(d)} over)`;
    if (S.cues && Math.abs(d) > 6 && performance.now() - st.lastCue > 20000 && 'speechSynthesis' in window) {
      st.lastCue = performance.now();
      try { speechSynthesis.speak(new SpeechSynthesisUtterance(d < 0 ? 'A little faster' : 'Ease off a little')); } catch (e) {}
    }
  }

  /* ---------- drawing ---------- */
  const cv = $('#viz'), g = cv.getContext('2d');
  let bgCache = null;
  function size() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1, Math.sqrt(6e5 / Math.max(1, r.width * r.height)));
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0); bgCache = null;
  }
  function background(W, Hh, cx, cy, hue) {
    const key = W + 'x' + Hh + ':' + hue;
    if (!bgCache || bgCache.key !== key) {
      const c = document.createElement('canvas'), k = .5; c.width = Math.max(1, W * k); c.height = Math.max(1, Hh * k);
      const x = c.getContext('2d'), gr = x.createRadialGradient(cx * k, cy * k, 0, cx * k, cy * k, Math.max(W, Hh) * .7 * k);
      gr.addColorStop(0, `hsla(${hue},80%,18%,1)`); gr.addColorStop(1, 'rgba(13,10,20,1)');
      x.fillStyle = gr; x.fillRect(0, 0, c.width, c.height); bgCache = { key, c };
    }
    g.drawImage(bgCache.c, 0, 0, W, Hh);
  }
  addEventListener('resize', size); size();
  function clock(s) { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }
  function fmtDist(m) { return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2) + ' km'; }
  let lastDraw = 0;
  function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    if (!st.running && !st.rings.length && now - lastDraw < 400) return; // rest the GPU when nothing moves
    if (document.hidden) return;
    lastDraw = now;
    const r = cv.getBoundingClientRect(), W = r.width, Hh = r.height;
    const hue = STYLES[S.style].hue;
    g.clearRect(0, 0, W, Hh);
    const cx = W / 2, cy = Hh / 2 + 6, R = Math.max(40, Math.min(W, Hh) * .34);
    // beat pulse
    const since = ac ? ac.currentTime - st.beatT : 9, pulse = st.running && st.level >= 0 ? Math.exp(-Math.max(0, since) * 6) : 0;
    background(W, Hh, cx, cy, hue);
    // rings for steps
    st.rings = st.rings.filter(o => now - o.t < 2200);
    for (const o of st.rings) {
      const a = (now - o.t) / 2200, rr = R * .35 + a * Math.max(W, Hh) * .55;
      g.strokeStyle = o.side ? `hsla(${hue + 40},95%,65%,${(1 - a) * .8})` : `hsla(${hue - 60},90%,70%,${(1 - a) * .8})`;
      g.lineWidth = 2 + (1 - a) * 8 * o.v;
      g.beginPath(); g.arc(cx + (o.side ? 1 : -1) * a * 30, cy, rr, 0, Math.PI * 2); g.stroke();
    }
    // cadence dial
    const A0 = Math.PI * .75, A1 = Math.PI * 2.25, toA = c => A0 + (A1 - A0) * Math.max(0, Math.min(1, (c - 40) / 160));
    g.lineCap = 'round'; g.lineWidth = 10;
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.arc(cx, cy, R, A0, A1); g.stroke();
    if (S.coach) { g.strokeStyle = 'rgba(120,255,170,.35)'; g.beginPath(); g.arc(cx, cy, R, toA(S.target - 4), toA(S.target + 4)); g.stroke(); }
    if (S.build && !S.coach) { g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R + 12, toA(S.calm), toA(S.full)); g.stroke(); g.lineWidth = 10; }
    if (st.cad) {
      const grd = g.createLinearGradient(cx - R, cy, cx + R, cy); grd.addColorStop(0, '#ffb547'); grd.addColorStop(1, '#b07cff');
      g.strokeStyle = grd; g.beginPath(); g.arc(cx, cy, R, A0, toA(st.cad)); g.stroke();
    }
    // centre
    g.fillStyle = `hsla(${hue},70%,${55 + pulse * 20}%,${.15 + pulse * .25})`;
    g.beginPath(); g.arc(cx, cy, R * (.55 + pulse * .06), 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4efff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${Math.round(R * .5)}px system-ui, sans-serif`;
    g.fillText(st.cad && now - st.lastStep < 4000 ? Math.round(st.cad) : (st.running ? '…' : '♪'), cx, cy - R * .06);
    g.font = `600 ${Math.max(11, Math.round(R * .11))}px system-ui, sans-serif`; g.fillStyle = '#a79cbf';
    g.fillText(st.running ? (st.cad ? 'steps a minute' : (st.source === 'sensor' ? 'start walking' : 'tap to step')) : 'press Start', cx, cy + R * .3);
    // layer dots
    const names = ['Pad', 'Kick', 'Bass', 'Snare', 'Sparkle'], lvl = st.level;
    names.forEach((n, i) => {
      const on = st.running && lvl >= (i === 0 ? 0 : i === 1 ? 1 : i === 2 ? 2 : i === 3 ? 3 : 3.5);
      const x = cx + (i - 2) * Math.min(64, W / 6), y = cy + R + 34;
      g.fillStyle = on ? `hsla(${hue + i * 25},90%,65%,1)` : 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
      g.fillStyle = on ? '#f4efff' : '#6f6585'; g.font = '600 11px system-ui, sans-serif'; g.fillText(n, x, y + 16);
    });
    // stats
    coach();
    const secs = st.running ? (now - st.t0) / 1000 : 0;
    if (st.running) {
      $('#sSteps').textContent = st.steps;
      $('#sCad').textContent = st.cad ? Math.round(st.cad) : '–';
      $('#sBpm').textContent = Math.round(st.bpm);
      $('#sDist').textContent = fmtDist(st.steps * S.strideCm / 100);
      $('#sTime').textContent = clock(secs);
      if (S.coach) $('#status').innerHTML = '<b>' + st.coachMsg + '</b>';
    }
  }
  function status() {
    const s = $('#status');
    if (!st.running) s.textContent = 'Press Start. Keep this page open while you walk.';
    else if (st.source === 'sensor') s.innerHTML = '<b>Listening to your steps.</b> Phone in your pocket, screen on.';
    else if (st.source === 'auto') s.innerHTML = '<b>Auto-walk.</b> Slide to change the pace.';
    else s.innerHTML = '<b>Tap anywhere here or press Space</b> for each step.';
  }

  /* ---------- panels ---------- */
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function openPanel(title, build) { $('#panelTitle').textContent = title; const b = $('#panelBody'); b.innerHTML = ''; build(b); $('#panel').hidden = false; }
  function closePanel() { $('#panel').hidden = true; }
  $('#btnClose').onclick = closePanel;
  $('#panel').addEventListener('click', e => { if (e.target.id === 'panel') closePanel(); });
  const grp = (b, t) => b.appendChild(el('div', 'grp', esc(t)));
  function opts(b, label, key, choices, help, after) {
    const s = el('div', 'set'); s.appendChild(el('div', 'lab', `<span>${esc(label)}</span>`));
    const o = el('div', 'opts');
    choices.forEach(([v, t]) => {
      const bt = el('button', S[key] === v ? 'on' : '', esc(t));
      bt.onclick = () => { S[key] = v; [...o.children].forEach(x => x.classList.remove('on')); bt.classList.add('on'); persist(); after && after(); };
      o.appendChild(bt);
    });
    s.appendChild(o); if (help) s.appendChild(el('div', 'help', esc(help))); b.appendChild(s);
  }
  function range(b, label, key, min, max, step, fmt, help, after) {
    const s = el('div', 'set'), lab = el('div', 'lab', `<span>${esc(label)}</span><span>${esc(fmt(S[key]))}</span>`);
    const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = S[key]; i.setAttribute('aria-label', label);
    i.oninput = () => { S[key] = +i.value; lab.lastChild.textContent = fmt(+i.value); after && after(); };
    i.onchange = persist;
    s.append(lab, i); if (help) s.appendChild(el('div', 'help', esc(help))); b.appendChild(s);
  }
  function toggle(b, label, key, help, after) {
    const s = el('label', 'set toggle'), t = el('div', '', `<div>${esc(label)}</div>` + (help ? `<div class="help">${esc(help)}</div>` : ''));
    const i = el('input'); i.type = 'checkbox'; i.checked = !!S[key];
    i.onchange = () => { S[key] = i.checked; persist(); after && after(); };
    s.append(t, i); b.appendChild(s);
  }
  const pct = v => Math.round(v * 100) + '%';
  function settings() {
    openPanel('Settings', b => {
      grp(b, 'Sound');
      opts(b, 'Style', 'style', Object.entries(STYLES).map(([k, v]) => [k, v.name]), null, () => { syncStyle(); applyMix(); });
      opts(b, 'Key', 'key', KEYS.map((k, i) => [i, k]));
      opts(b, 'Scale', 'scale', Object.entries(SCALES).map(([k, v]) => [k, v[0]]));
      opts(b, 'Chords', 'prog', Object.entries(PROGS).map(([k, v]) => [k, v[0]]));
      opts(b, 'Change chord every', 'chordEvery', [[8, '8 steps'], [16, '16 steps'], [32, '32 steps'], [64, '64 steps']]);
      opts(b, 'Step notes', 'notes', [['updown', 'Up and down'], ['up', 'Climbing'], ['melody', 'Wandering tune'], ['random', 'Random'], ['feet', 'Left low, right high']], 'How each step picks its note from the chord.');
      toggle(b, 'Left and right feet in each ear', 'pan', 'Best with headphones.');
      range(b, 'Echo', 'reverb', 0, 1, .01, pct, null, applyMix);
      range(b, 'Swing', 'swing', 0, .6, .01, pct);
      range(b, 'Volume', 'vol', 0, 1, .01, pct, null, applyMix);
      grp(b, 'Band');
      for (const [k, n] of [['Steps', 'Step notes'], ['Pad', 'Chords'], ['Drums', 'Drums'], ['Bass', 'Bass'], ['Spark', 'Sparkles']]) {
        toggle(b, n, 'on' + k); range(b, n + ' volume', 'v' + k, 0, 1, .01, pct, null, applyMix);
      }
      toggle(b, 'Band joins as you speed up', 'build', 'Kick first, then bass and hats, then snare and sparkles.');
      range(b, 'Calm below', 'calm', 50, 160, 1, v => v + ' steps/min', 'Only chords and your notes below this pace.');
      range(b, 'Full band above', 'full', 80, 200, 1, v => v + ' steps/min');
      grp(b, 'Beat');
      opts(b, 'One beat is', 'beat', [['auto', 'Automatic'], ['step', 'Every step'], ['two', 'Every other step']], 'Automatic halves the beat when you run, so the music does not race.');
      opts(b, 'Tempo follows you', 'smooth', [['fast', 'Quickly'], ['medium', 'Smoothly'], ['slow', 'Lazily']]);
      grp(b, 'Steps');
      range(b, 'Sensitivity', 'sens', 0, 1, .01, pct, 'Raise it if steps are missed, lower it if the phone counts extra steps.');
      range(b, 'Shortest time between steps', 'gap', 200, 600, 10, v => v + ' ms', 'Ignores jiggles closer together than this.');
      range(b, 'Stride length', 'strideCm', 40, 160, 1, v => v + ' cm', 'Used for the distance. Measure ten steps and divide by ten.');
      toggle(b, 'Buzz on each step', 'buzz', 'A tiny vibration per step (Android).');
      range(b, 'Auto-walk pace', 'auto', 60, 190, 1, v => v + ' steps/min', null, syncAuto);
      grp(b, 'Coach');
      toggle(b, 'Coach me to a pace', 'coach', 'Shows a target zone and tells you to speed up or ease off.', syncCoach);
      range(b, 'Target', 'target', 60, 200, 1, v => v + ' steps/min', 'Brisk walking is about 110 to 125. Many runners aim for 165 to 180.');
      toggle(b, 'Play a guide click at the target', 'click');
      toggle(b, 'Hold the music at the target', 'lock', 'The beat stays at your target, so you can step along with it.');
      toggle(b, 'Speak the cues', 'cues', 'At most every 20 seconds.');
      grp(b, 'Screen');
      toggle(b, 'Keep the screen on', 'wake', 'Phones stop sending steps when the screen locks.');
    });
  }
  function history() {
    openPanel('History', b => {
      if (!H.list.length) { b.appendChild(el('p', 'help', 'Nothing yet. Walks of ten steps or more are saved here, on this device only.')); return; }
      const tot = H.list.reduce((a, h) => a + h.steps, 0);
      b.appendChild(el('p', 'help', `${H.list.length} walks, ${tot.toLocaleString()} steps.`));
      const ul = el('ul', 'hist');
      H.list.forEach(h => ul.appendChild(el('li', '', `${new Date(h.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · <b>${h.steps.toLocaleString()} steps</b><small>${clock(h.secs)} · average ${h.avg} steps/min · top ${h.max} · about ${fmtDist(h.m)} · ${esc((STYLES[h.style] || {}).name || '')}${h.src === 'auto' ? ' · auto-walk' : h.src === 'tap' ? ' · tapped' : ''}</small>`)));
      b.appendChild(ul);
      const c = el('button', 'chip', 'Clear history'); c.onclick = () => { if (confirm('Clear all saved walks?')) { H.list = []; persist(); history(); } };
      const w = el('div', 'btns'); w.appendChild(c); b.appendChild(w);
    });
  }

  /* ---------- wiring ---------- */
  function syncStyle() { $('#btnStyle').textContent = STYLES[S.style].name; }
  function syncCoach() { $('#btnCoach').setAttribute('aria-pressed', S.coach); if (!S.coach) status(); }
  function syncAuto() { $('#autoPace').value = S.auto; $('#autoTxt').textContent = S.auto; }
  $('#btnStyle').onclick = () => { const k = Object.keys(STYLES), i = (k.indexOf(S.style) + 1) % k.length; S.style = k[i]; syncStyle(); applyMix(); persist(); toast(STYLES[S.style].name); };
  $('#btnCoach').onclick = () => { S.coach = !S.coach; syncCoach(); persist(); toast(S.coach ? `Coach on: aim for ${S.target} steps a minute. Change it in Settings.` : 'Coach off.'); };
  $('#btnGo').onclick = () => { if (st.running) stop(); else startSteps(); };
  $('#btnAuto').onclick = () => { audio(); setAuto($('#btnAuto').getAttribute('aria-pressed') !== 'true'); };
  $('#autoPace').oninput = e => { S.auto = +e.target.value; $('#autoTxt').textContent = S.auto; };
  $('#autoPace').onchange = persist;
  $('#btnRec').onclick = () => { if (st.rec) stopRec(); else startRec(); };
  $('#btnSet').onclick = settings;
  $('#btnHist').onclick = history;
  $('#btnStartSteps').onclick = startSteps;
  $('#btnStartTap').onclick = () => { audio(); begin('tap'); toast('Tap the screen or press Space for each step. Auto-walk plays by itself.', 4500); };
  cv.addEventListener('pointerdown', () => { if (!st.running) { audio(); begin('tap'); } if (st.source !== 'auto') onStep(.85); });
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); if (!st.running) { audio(); begin('tap'); } onStep(.85); }
    if (e.key === 'Escape') closePanel();
  });
  let toastT;
  function toast(t, ms) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms || 3000); }
  syncStyle(); syncCoach(); syncAuto(); status(); requestAnimationFrame(frame);

  window.__stride = { S, st, M, onMotion, onStep, begin, stop, startSteps, setAuto, settings, history, stepMidi, chordDegs, level, get ac() { return ac; }, startRec, stopRec };
})();
