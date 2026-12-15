/* Jhappad: a face you slap.
   A ring of springy points around a wobbling centre, faces that react and turn,
   handprints that fade, six ways to play, and every sound synthesised in Web Audio. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('stage');
  let g = cv.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = a => a[Math.floor(Math.random() * a.length)];

  /* ---------- faces ---------- */
  const SKINS = ['#f3d0b2', '#e2b089', '#c98d62', '#a96c45', '#7d4b2d', '#55321f'];
  const FACES = [
    { id: 'round', name: 'Jelly', group: 'jelly', jelly: 'round' },
    { id: 'sleepy', name: 'Sleepy', group: 'jelly', jelly: 'sleepy' },
    { id: 'cat', name: 'Cat', group: 'jelly', jelly: 'cat' },
    { id: 'grumpy', name: 'Grumpy', group: 'jelly', jelly: 'grumpy' },
    { id: 'uncle', name: 'Uncle ji', group: 'human', hair: 'bald', hairC: '#d8d2c8', brow: 'bushy', nose: 'round', fh: 'mustache', fhC: '#5b5650', glasses: true, shape: [0.95, 1.03] },
    { id: 'boss', name: 'The boss', group: 'human', hair: 'side', hairC: '#1c1512', brow: 'angry', nose: 'long', smug: true, shape: [0.9, 1.06] },
    { id: 'aunty', name: 'Aunty ji', group: 'human', hair: 'bun', hairC: '#1f1512', brow: 'arch', nose: 'small', bindi: true, earrings: true, lips: true, shape: [0.92, 1.04] },
    { id: 'curly', name: 'Curly', group: 'human', hair: 'curly', hairC: '#24160d', brow: 'plain', nose: 'round', fh: 'beard', fhC: '#24160d', shape: [0.95, 1.04] },
    { id: 'cap', name: 'Cap', group: 'human', hair: 'cap', hairC: '#2a5bd7', brow: 'plain', nose: 'small', fh: 'stubble', fhC: '#2b1d14', shape: [0.93, 1.05] },
    { id: 'long', name: 'Long hair', group: 'human', hair: 'long', hairC: '#3a2416', brow: 'arch', nose: 'small', lips: true, shape: [0.9, 1.05] },
    { id: 'punk', name: 'Punk', group: 'human', hair: 'mohawk', hairC: '#ff3fa4', brow: 'plain', nose: 'small', earrings: true, shape: [0.92, 1.05] },
    { id: 'robot', name: 'Robot', group: 'other', other: 'robot', shape: [1.02, 0.96] },
    { id: 'alien', name: 'Alien', group: 'other', other: 'alien', shape: [0.94, 1.1] },
    { id: 'monster', name: 'Monster', group: 'other', other: 'monster', shape: [1.06, 0.97] },
    { id: 'potato', name: 'Potato', group: 'other', other: 'potato', shape: [1.12, 0.86] },
  ];
  const FACE = Object.fromEntries(FACES.map(f => [f.id, f]));
  const VIEWS = { front: 0, left: -0.5, right: 0.5 };

  /* ---------- modes and sounds ---------- */
  const MODES = [
    { id: 'jelly', name: 'Classic', blurb: 'Swipe to slap. Faster swipe, bigger slap.' },
    { id: 'slowmo', name: 'Slow-mo', blurb: 'Every slap plays out in slow motion, like the end of a film.' },
    { id: 'dodge', name: 'Dodge', blurb: 'The face will not stand still. Catch it if you can.' },
    { id: 'blitz', name: '30 seconds', blurb: 'As many slaps as you can in thirty seconds.' },
    { id: 'tabla', name: 'Tabla', blurb: 'Tap the middle for dha, the ring for tin, the edge for na.' },
    { id: 'pat', name: 'Gentle', blurb: 'Pats, not slaps. Soft sounds, happy face.' },
  ];
  const MODE = Object.fromEntries(MODES.map(m => [m.id, m]));
  const SOUNDS = [
    { id: 'real', name: 'Real' }, { id: 'cartoon', name: 'Cartoon' }, { id: 'wet', name: 'Wet fish' }, { id: 'thunder', name: 'Thunder' },
  ];

  /* ---------- state ---------- */
  const store = (() => { try { return window.localStorage; } catch (_) { return null; } })();
  const saved = (() => { try { return JSON.parse(store.getItem('jhappad') || '{}'); } catch (_) { return {}; } })();
  const oldFace = typeof saved.face === 'number' ? ['round', 'sleepy', 'cat', 'grumpy'][saved.face] : null;
  const state = {
    mode: MODE[saved.mode] ? saved.mode : 'jelly', air: false, sound: true,
    soundStyle: SOUNDS.some(s => s.id === saved.soundStyle) ? saved.soundStyle : 'real',
    count: saved.count || 0, best: saved.best || 0, blitzBest: saved.blitzBest || 0,
    combo: 0, lastSlap: -9, hue: saved.hue ?? 340,
    faceId: FACE[saved.faceId] ? saved.faceId : (oldFace || 'round'),
    skin: Number.isInteger(saved.skin) ? clamp(saved.skin, 0, SKINS.length - 1) : 2,
    view: VIEWS[saved.view] !== undefined ? saved.view : 'front',
    name: (() => { try { return sessionStorage.getItem('jhappad-name') || ''; } catch (_) { return ''; } })(),
    breath: null,
    blitz: { phase: 'ready', t0: 0, hits: 0, end: -9 },
    dodge: { hits: 0, misses: 0, next: 0 },
  };
  function save() {
    try {
      store.setItem('jhappad', JSON.stringify({ count: state.count, best: state.best, blitzBest: state.blitzBest, hue: state.hue,
        faceId: state.faceId, skin: state.skin, view: state.view, soundStyle: state.soundStyle, mode: state.mode }));
    } catch (_) {}
  }
  const curFace = () => state.mode === 'tabla' ? { id: 'tabla', group: 'tabla', shape: [1, 1] } : FACE[state.faceId];

  let breathK = 1;
  let W = 0, H = 0, DPR = 1, R = 100;
  const home = { x: 0, y: 0 };
  let simT = 0, timeScale = 1, slowUntil = -9;   // a game clock, so slow motion slows everything

  /* ---------- the body ---------- */
  const N = 44;
  const pts = [];
  const body = { ox: 0, oy: 0, vx: 0, vy: 0, rot: 0, vr: 0, tx: 0, ty: 0 };
  for (let i = 0; i < N; i++) pts.push({ x: 0, y: 0, vx: 0, vy: 0, a: (i / N) * Math.PI * 2 });
  function restLocal(i) {
    const F = curFace(), sh = F.shape || [1, 1], a = pts[i].a;
    // jelly is a little pear-shaped; heads are narrower at the chin
    const k = F.group === 'human' ? 1 + 0.03 * Math.cos(2 * a) - 0.08 * Math.max(0, Math.sin(a)) ** 2
      : F.id === 'potato' ? 1 + 0.07 * Math.sin(3 * a + 1) + 0.04 * Math.cos(5 * a)
      : 1 + 0.06 * Math.cos(2 * a) - 0.04 * Math.sin(a);
    return { x: Math.cos(a) * R * k * 1.04 * sh[0] * breathK, y: Math.sin(a) * R * k * 0.98 * sh[1] * breathK };
  }
  function rest(i) {
    const l = restLocal(i), c = Math.cos(body.rot), s = Math.sin(body.rot);
    return { x: l.x * c - l.y * s, y: l.x * s + l.y * c };
  }
  const centre = () => ({ x: home.x + body.ox, y: home.y + body.oy });
  function resetBlob() {
    const c = centre();
    for (let i = 0; i < N; i++) { const r = rest(i); pts[i].x = c.x + r.x; pts[i].y = c.y + r.y; pts[i].vx = pts[i].vy = 0; }
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const top = 110, bottom = 90;
    home.x = W / 2; home.y = top + (H - top - bottom) / 2;
    R = Math.max(70, Math.min(W * 0.34, (H - top - bottom) * 0.34, 240));
    resetBlob();
  }

  /* ---------- face state ---------- */
  const face = { look: { x: 0, y: 0 }, squint: 0, dizzy: 0, shock: 0, blushL: 0, blushR: 0, blink: 0, nextBlink: 2, grin: 0, yaw: 0, yawV: 0, taunt: 0, love: 0 };

  /* ---------- effects ---------- */
  const prints = [], parts = [], words = [], ripples = [];
  let shake = 0, flash = 0;

  /* ---------- sound ---------- */
  let ac = null, out = null, rev = null, noiseBuf = null;
  function audio() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return ac; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.12;
    out = ac.createGain(); out.gain.value = 0.9;
    out.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a small room, so a slap sounds like it happened somewhere
    rev = ac.createConvolver();
    const len = Math.round(ac.sampleRate * 1.6), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const x = ir.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) {
        const tt = i / ac.sampleRate;
        lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.35 * Math.min(1, tt / 1.2)); // darker as it fades
        x[i] = lp * Math.exp(-tt / 0.32) * (i < ac.sampleRate * 0.008 ? 0 : 1);
      }
    }
    rev.buffer = ir;
    const rg = ac.createGain(); rg.gain.value = 0.9;
    rev.connect(rg).connect(out);
    return ac;
  }
  let wet = 0.1; // how much of each sound goes to the room
  function dest(node, pan) {
    let n = node;
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); n.connect(p); n = p; }
    n.connect(out);
    if (wet > 0) { const w = ac.createGain(); w.gain.value = wet; n.connect(w).connect(rev); }
  }
  function env(gainNode, t, a, peak, dec) {
    gainNode.gain.setValueAtTime(0.0001, t);
    gainNode.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  function noise(t, dur, type, freq, q, peak, dec, pan, rate = 1, f1) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = rate * (0.9 + Math.random() * 0.2);
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (f1) { f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); }
    const e = ac.createGain(); env(e, t, 0.0008, peak, dec);
    s.connect(f).connect(e); dest(e, pan);
    s.start(t, Math.random() * 0.5); s.stop(t + Math.max(dur, dec + 0.02));
  }
  function tone(t, type, f0, f1, glide, peak, a, dec, pan, vib) {
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + glide);
    const e = ac.createGain(); env(e, t, a, peak, dec);
    if (vib) {
      const l = ac.createOscillator(), lg = ac.createGain();
      l.frequency.value = vib; lg.gain.value = f0 * 0.06;
      l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + a + dec + 0.05);
    }
    o.connect(e); dest(e, pan);
    o.start(t); o.stop(t + a + dec + 0.05);
  }
  function voice(t, s, pan) {
    // a cartoon "oof": a buzzy source through two vowel formants, pitch falling
    const o = ac.createOscillator(); o.type = 'sawtooth';
    const f0 = 210 + Math.random() * 60;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + 0.32);
    const e = ac.createGain(); env(e, t, 0.02, 0.22 * s, 0.34);
    for (const [fr, q, gn] of [[650, 6, 1], [1100, 8, 0.6]]) {
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = q;
      const fg = ac.createGain(); fg.gain.value = gn;
      o.connect(f).connect(fg).connect(e);
    }
    dest(e, pan);
    o.start(t); o.stop(t + 0.42);
  }
  // a real slap is a hand clap on skin: a few fingers land a hair apart, then the palm,
  // a bright crack, a fleshy body around 1 kHz, a little low thud, and the room
  function realSlap(t, s, pan, p = 1) {
    const v = 0.35 + 0.65 * s;
    const fingers = 2 + Math.floor(Math.random() * 3);
    let tt = t;
    for (let i = 0; i < fingers; i++) {
      noise(tt, 0.03, 'bandpass', (2400 + Math.random() * 1600) * p, 1.1, 0.35 * v, 0.006 + Math.random() * 0.004, pan, p);
      tt += 0.0025 + Math.random() * 0.0045;
    }
    noise(tt, 0.06, 'highpass', 1500 * p, 0.6, 0.95 * v, 0.014 + 0.008 * s, pan, p);           // the crack
    noise(tt, 0.12, 'bandpass', (850 + 500 * s) * p, 0.9, 0.85 * v, 0.03 + 0.035 * s, pan, p);   // flesh
    noise(tt, 0.12, 'lowpass', 380 * p, 0.8, 0.45 * v, 0.05 + 0.03 * s, pan, p);                 // the hand's weight
    tone(tt, 'sine', 150 * p, 75 * p, 0.06, 0.22 * s, 0.001, 0.07 + 0.05 * s, pan);              // the thud in the cheek
    if (s > 0.6) noise(tt + 0.012, 0.05, 'bandpass', 5200 * p, 2, 0.12 * s, 0.02, pan, p);       // the sting
  }
  function slapSound(s, pan) {
    if (!state.sound || !audio()) return;
    const t = ac.currentTime + 0.005;
    const slow = state.mode === 'slowmo';
    const st = slow ? 'thunder' : state.soundStyle;
    if (st === 'real') {
      wet = 0.12 + 0.1 * s; realSlap(t, s, pan);
    } else if (st === 'cartoon') {
      wet = 0.05;
      noise(t, 0.25, 'bandpass', 1500 + 1800 * s, 0.7, 0.5 + 0.6 * s, 0.05 + 0.09 * s, pan);
      noise(t, 0.05, 'highpass', 4200, 0.5, 0.25 + 0.4 * s, 0.018, pan);
      tone(t, 'sine', 170 + 40 * s, 55, 0.09, 0.35 + 0.5 * s, 0.002, 0.12, pan);
      const b = 180 + Math.random() * 120;
      tone(t + 0.02, 'triangle', b, b * (Math.random() < 0.5 ? 0.6 : 1.5), 0.35 + 0.3 * s, 0.07 + 0.08 * s, 0.01, 0.4 + 0.5 * s, pan, 9 + 6 * s);
      if (s > 0.55) voice(t + 0.04, s, pan * 0.5);
    } else if (st === 'wet') {
      wet = 0.1;
      realSlap(t, s * 0.8, pan, 0.6);
      noise(t + 0.004, 0.18, 'bandpass', 1400, 3, 0.5 + 0.4 * s, 0.09, pan, 0.8, 300);              // the squelch
      noise(t + 0.01, 0.1, 'lowpass', 260, 1, 0.5 * s, 0.07, pan);
      for (let i = 0; i < 3 + s * 5; i++) {                                                           // drops landing
        const d = t + 0.08 + Math.random() * 0.3;
        tone(d, 'sine', 1400 + Math.random() * 1400, 500, 0.03, 0.05, 0.001, 0.03, (Math.random() - 0.5));
      }
    } else { // thunder: a slap the size of a building
      wet = slow ? 0.6 : 0.45;
      realSlap(t, Math.max(0.6, s), pan, slow ? 0.55 : 0.75);
      tone(t, 'sine', 90, 32, 0.6, 0.7 * (0.5 + s / 2), 0.003, 0.9, pan * 0.5);
      noise(t + 0.02, 1.4, 'lowpass', 220, 0.8, 0.35 * (0.4 + s), 1.1, 0, 0.7);
    }
    wet = 0.1;
  }
  function tablaSound(zone, s, pan) {
    if (!state.sound || !audio()) return;
    const t = ac.currentTime + 0.005; wet = 0.12;
    if (zone === 'dha') {
      tone(t, 'sine', 120 + 30 * s, 72, 0.25, 0.7 * (0.5 + s / 2), 0.004, 0.55, pan);
      tone(t, 'sine', 240, 150, 0.2, 0.15 * s, 0.004, 0.3, pan);
      noise(t, 0.05, 'lowpass', 900, 0.7, 0.2 + 0.2 * s, 0.03, pan);
    } else if (zone === 'na') {
      const f = 520 + Math.random() * 8;
      for (const [m, gn, d] of [[1, 0.4, 0.5], [2.01, 0.16, 0.32], [2.98, 0.1, 0.22], [4.1, 0.05, 0.14]]) tone(t, 'sine', f * m, f * m * 0.995, 0.4, gn * (0.4 + 0.6 * s), 0.002, d, pan);
      noise(t, 0.03, 'highpass', 3000, 0.6, 0.2, 0.015, pan);
    } else {
      tone(t, 'sine', 700, 700, 0.1, 0.22 * (0.4 + 0.6 * s), 0.002, 0.14, pan);
      noise(t, 0.06, 'bandpass', 2200, 1.4, 0.3 + 0.3 * s, 0.04, pan);
    }
    wet = 0.1;
  }
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
  function patSound(s, pan) {
    if (!state.sound || !audio()) return;
    const t = ac.currentTime + 0.005; wet = 0.3;
    noise(t, 0.08, 'lowpass', 420, 0.7, 0.3 + 0.2 * s, 0.05, pan);
    const f = 523.25 * Math.pow(2, pick(PENTA) / 12);
    tone(t + 0.01, 'sine', f, f, 0.1, 0.12, 0.004, 0.9, pan);
    tone(t + 0.01, 'sine', f * 2.01, f * 2.01, 0.1, 0.03, 0.004, 0.5, pan);
    wet = 0.1;
  }
  function missSound() {
    if (!state.sound || !ac || ac.state !== 'running') return;
    const t = ac.currentTime; wet = 0.05;
    noise(t, 0.25, 'bandpass', 500, 2, 0.18, 0.2, 0, 1, 1800); // a swish through the air
    wet = 0.1;
  }
  function squishSound(amt) {
    if (!state.sound || !ac || ac.state !== 'running' || Math.random() > 0.25) return;
    tone(ac.currentTime, 'sine', 90 + Math.random() * 60, 60, 0.1, 0.03 * amt, 0.01, 0.08, 0);
  }

  /* ---------- slapping ---------- */
  const WORDS = [
    [0.00, 'थप', 'thap'],
    [0.30, 'थप्पड़!', 'thappad!'],
    [0.55, 'झापड़!!', 'jhaapad!!'],
    [0.78, 'चटाक!!!', 'chataak!!!'],
    [0.95, 'महा झापड़', 'maha jhaapad'],
  ];
  const PATS = [['आह', 'aah'], ['प्यार', 'pyaar'], ['शाबाश', 'shabaash'], ['♥', 'aww']];
  const BOLS = { dha: ['धा', 'dha'], tin: ['तिन', 'tin'], na: ['ना', 'na'] };

  function slap(hx, hy, dx, dy, s, _now, source) {
    const now = simT;
    s = clamp(s, 0.05, 1);
    if (state.breath && source !== 'test') state.breath = null;
    const mode = state.mode;
    const B = state.blitz;
    if (mode === 'blitz') {
      if (B.phase === 'done' && now - B.end < 1.5) return;
      if (B.phase !== 'run') { B.phase = 'run'; B.t0 = now; B.hits = 0; }
      B.hits++;
    }
    const c = centre();
    const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    const pan = clamp((hx - c.x) / R, -1, 1) * 0.8;
    const zoneR = Math.hypot(hx - c.x, hy - c.y) / R;
    const tabla = mode === 'tabla', pat = mode === 'pat';
    const kick = tabla ? 0.45 : pat ? 0.3 : 1;

    for (const p of pts) {
      const d = Math.hypot(p.x - hx, p.y - hy) / R;
      const f = Math.exp(-d * d * 2.2);
      p.vx += dx * s * R * 11 * f * kick;
      p.vy += dy * s * R * 11 * f * kick;
      const ox = p.x - c.x, oy = p.y - c.y, ol = Math.hypot(ox, oy) || 1;
      p.vx += (ox / ol) * s * R * 3 * f * kick;
      p.vy += (oy / ol) * s * R * 3 * f * kick;
    }
    body.vx += dx * s * R * 3.6 * kick;
    body.vy += dy * s * R * 3.6 * kick;
    const cross = ((hx - c.x) * dy - (hy - c.y) * dx) / R;
    body.vr += cross * s * 7 * kick;

    // the head turns away from the hand
    face.yawV += dx * s * (pat ? 3 : 16);
    face.look.x = -dx; face.look.y = -dy;
    if (pat) {
      face.grin = Math.min(1, face.grin + 0.35); face.love = Math.min(1.5, face.love + 0.5);
      face.blushL = Math.min(1, face.blushL + 0.25); face.blushR = Math.min(1, face.blushR + 0.25);
    } else {
      face.squint = 1;
      face.shock = Math.max(face.shock, 0.4 + s * 0.6);
      face.love = 0; face.taunt = 0;
      if (s > 0.7 && !tabla) face.dizzy = 1.6 + s;
      if (hx < c.x) face.blushL = clamp(face.blushL + s * 0.7, 0, 1.4); else face.blushR = clamp(face.blushR + s * 0.7, 0, 1.4);
    }

    if (!pat) {
      const lx = hx - c.x, ly = hy - c.y;
      const ca = Math.cos(-body.rot), sa = Math.sin(-body.rot);
      prints.push({ x: lx * ca - ly * sa, y: lx * sa + ly * ca, ang: Math.atan2(dy, dx) - body.rot, s: 0.75 + s * 0.45, t: now, life: tabla ? 2.5 : 7, a: tabla ? 0.25 : 0.5 + s * 0.35 });
      if (prints.length > 24) prints.shift();
    }

    const n = Math.round((pat ? 3 : 4) + s * (pat ? 6 : 18));
    for (let i = 0; i < n; i++) {
      const a = pat ? -Math.PI / 2 + (Math.random() - 0.5) * 1.6 : Math.atan2(dy, dx) + (Math.random() - 0.5) * 2.4;
      const v = (pat ? 120 + Math.random() * 160 : (200 + Math.random() * 600) * (0.4 + s));
      parts.push({ x: hx, y: hy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (pat ? 60 : 120), t: now, life: pat ? 1.2 + Math.random() : 0.5 + Math.random() * 0.6,
        kind: tabla ? 'note' : pat ? 'heart' : (Math.random() < 0.6 ? 'star' : 'drop'), r: 4 + Math.random() * 6 * (0.5 + s), spin: (Math.random() - 0.5) * (pat ? 2 : 10), g: pat ? -80 : 900 });
    }
    if (parts.length > 300) parts.splice(0, parts.length - 300);

    if (tabla) {
      const zone = zoneR < 0.42 ? 'dha' : zoneR < 0.78 ? 'tin' : 'na';
      const [hi, en] = BOLS[zone];
      words.push({ x: hx, y: hy - R * 0.25, hi, en, s: 0.55 + s * 0.4, t: now, rot: (Math.random() - 0.5) * 0.3, hue: zone === 'dha' ? 30 : zone === 'na' ? 190 : 120, plain: true });
      ripples.push({ x: hx, y: hy, t: now, s });
      tablaSound(zone, s, pan);
    } else if (pat) {
      if (Math.random() < 0.45) { const [hi, en] = pick(PATS); words.push({ x: hx, y: hy - R * 0.3, hi, en, s: 0.55, t: now, rot: (Math.random() - 0.5) * 0.3, hue: 330, plain: true }); }
      patSound(s, pan);
    } else {
      let w = WORDS[0];
      for (const x of WORDS) if (s >= x[0]) w = x;
      words.push({ x: clamp(hx, W * 0.3, W * 0.7), y: hy - R * 0.35, hi: w[1], en: w[2], s: 0.6 + s * 0.5, t: now, rot: (Math.random() - 0.5) * 0.5, hue: 50 - s * 50 });
      slapSound(s, pan);
    }
    if (words.length > 8) words.shift();

    if (mode === 'slowmo') { slowUntil = performance.now() / 1000 + 1.7; flash = 0.25; }
    if (!reduceMotion && !pat) { shake = Math.max(shake, (tabla ? 4 : 18) * s); flash = Math.max(flash, tabla ? 0 : s * 0.12); }
    if (navigator.vibrate && s > 0.3 && !tabla && !pat) { try { navigator.vibrate(Math.round(10 + s * 40)); } catch (_) {} }
    if (mode === 'dodge') { state.dodge.hits++; state.dodge.next = now + 0.25; }

    const power = Math.round(s * 100);
    state.count++;
    state.combo = now - state.lastSlap < 0.8 ? state.combo + 1 : 1;
    state.lastSlap = now;
    if (power > state.best && !tabla && !pat) {
      if (state.best > 0 && power >= 60) toast(`New best slap: ${power}`);
      state.best = power;
    }
    if (!pat && mode !== 'blitz') {
      if (state.combo === 10) toast('Ten in a row. The face would like a word.');
      if (state.combo === 25) toast('Twenty-five! Someone get this face an ice pack.');
    }
    meter(power);
    hud();
    save();
    $('hint').classList.add('gone');
  }

  let meterTimer = 0;
  function meter(power) {
    $('meterFill').style.width = power + '%';
    $('meterVal').textContent = power;
    $('meterBest').style.left = `calc(${state.best}% - 1px)`;
    clearTimeout(meterTimer);
    meterTimer = setTimeout(() => { $('meterFill').style.width = '0%'; }, 1400);
  }
  function hud() {
    $('count').textContent = state.count.toLocaleString('en-IN');
    $('best').textContent = state.best;
    $('meterBest').style.left = `calc(${state.best}% - 1px)`;
  }
  let toastTimer = 0;
  function toast(msg, ms = 2600) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  /* ---------- input ---------- */
  const pointers = new Map();
  function inBlob(x, y, pad = 1.08) { const c = centre(); return Math.hypot(x - c.x, y - c.y) < R * pad; }
  function hop(awayX, awayY) {
    // dodge: jump somewhere else, away from the finger if we know where it is
    const c = centre();
    const mx = Math.max(0, W / 2 - R * 1.1), my = Math.max(0, (H - 200) / 2 - R * 0.9);
    let tx = (Math.random() * 2 - 1) * mx, ty = (Math.random() * 2 - 1) * my;
    if (awayX !== undefined) { tx = clamp(body.ox + Math.sign(c.x - awayX || 1) * mx * (0.8 + Math.random() * 0.6), -mx, mx); }
    body.tx = tx; body.ty = ty;
    state.dodge.next = simT + Math.max(0.35, 1.2 - state.dodge.hits * 0.03) + Math.random() * 0.7;
  }
  cv.addEventListener('pointerdown', e => {
    audio();
    cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
    const t = performance.now() / 1000;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, hist: [{ x: e.clientX, y: e.clientY, t }], lastHit: -9, lastMiss: -9 });
    const c = centre();
    if (state.mode === 'tabla' && inBlob(e.clientX, e.clientY, 1.0)) {
      const pr = e.pressure && e.pressure !== 0.5 ? e.pressure : 0.6;
      slap(e.clientX, e.clientY, e.clientX - c.x || 0.01, e.clientY - c.y || 0.01, 0.35 + pr * 0.5, t, 'tap');
      pointers.get(e.pointerId).lastHit = t;
    } else if (state.mode === 'pat' && inBlob(e.clientX, e.clientY, 1.0)) {
      slap(e.clientX, e.clientY, 0.01, 1, 0.35, t, 'tap');
      pointers.get(e.pointerId).lastHit = t;
    } else if (state.mode === 'dodge' && Math.hypot(e.clientX - c.x, e.clientY - c.y) < R * 1.8 && Math.random() < 0.4) {
      hop(e.clientX, e.clientY); face.taunt = 0.9;
    }
  });
  cv.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p) { cv.style.cursor = inBlob(e.clientX, e.clientY) ? 'grab' : 'default'; return; }
    const t = performance.now() / 1000;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    const list = evs.length ? evs : [e];
    for (const ev of list) {
      const x = ev.clientX, y = ev.clientY;
      p.hist.push({ x, y, t });
      while (p.hist.length > 2 && t - p.hist[0].t > 0.06) p.hist.shift();
      const h0 = p.hist[0];
      const dt = Math.max(0.008, t - h0.t);
      const vx = (x - h0.x) / dt, vy = (y - h0.y) / dt;
      const speed = Math.hypot(vx, vy) / R;
      const nowIn = inBlob(x, y);
      const c = centre();
      if (nowIn && speed > 3.2 && t - p.lastHit > 0.22) {
        const s = clamp((speed - 3.2) / 22, 0, 1) ** 0.8;
        slap(x, y, vx, vy, state.mode === 'pat' ? Math.min(s, 0.5) : s, t, 'swipe');
        p.lastHit = t;
      } else if (nowIn) {
        squish(x, y, x - p.x, y - p.y);
      } else if (state.mode === 'dodge' && speed > 5 && t - p.lastMiss > 0.7 && t - p.lastHit > 0.5 && Math.hypot(x - c.x, y - c.y) < R * 2) {
        p.lastMiss = t; state.dodge.misses++; face.taunt = 1;
        words.push({ x: clamp(x, W * 0.25, W * 0.75), y: y - 30, hi: 'छूटा!', en: 'missed', s: 0.5, t: simT, rot: (Math.random() - 0.5) * 0.3, hue: 190, plain: true });
        missSound();
      }
      p.x = x; p.y = y;
    }
  });
  const up = e => pointers.delete(e.pointerId);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);

  function squish(x, y, mx, my) {
    const rr = R * 0.32;
    let moved = 0;
    for (const p of pts) {
      const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
      if (d < rr) {
        const f = (rr - d) / rr;
        p.x += mx * 0.6 * f; p.y += my * 0.6 * f;
        p.vx += mx * 6 * f; p.vy += my * 6 * f;
        moved += f;
      }
    }
    body.vx += mx * 0.6; body.vy += my * 0.6;
    face.look.x = clamp((x - centre().x) / R, -1, 1); face.look.y = clamp((y - centre().y) / R, -1, 1);
    if (moved > 0.5) { face.grin = Math.min(1, face.grin + 0.04); squishSound(Math.min(1, Math.hypot(mx, my) / 10)); }
  }

  /* ---------- air slap ---------- */
  let airLast = 0, airArmed = true;
  function onMotion(e) {
    if (!state.air) return;
    const a = e.acceleration && e.acceleration.x != null ? e.acceleration : null;
    let ax, mag;
    if (a) { ax = a.x || 0; mag = Math.hypot(ax, a.y || 0, a.z || 0); }
    else {
      const ag = e.accelerationIncludingGravity; if (!ag) return;
      ax = ag.x || 0; mag = Math.abs(Math.hypot(ax, ag.y || 0, ag.z || 0) - 9.81);
    }
    const t = performance.now() / 1000;
    if (mag > 14 && airArmed && t - airLast > 0.35) {
      airArmed = false; airLast = t;
      const s = clamp((mag - 14) / 26, 0.1, 1);
      const c = centre();
      const side = ax > 0 ? -1 : 1;
      slap(c.x + side * R * 0.75, c.y + R * 0.1, -side, (Math.random() - 0.5) * 0.4, s, t, 'air');
    }
    if (mag < 6) airArmed = true;
  }
  async function setAir(on) {
    if (on && typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      try { if ((await DeviceMotionEvent.requestPermission()) !== 'granted') { toast('Air slap needs motion access'); on = false; } }
      catch (_) { on = false; }
    }
    if (on && !('DeviceMotionEvent' in window)) { toast('This device does not report motion. Try it on a phone.'); on = false; }
    state.air = on;
    $('btnAir').setAttribute('aria-pressed', String(on));
    if (on) { window.addEventListener('devicemotion', onMotion); toast('Hold the phone tight and swing it like a slap'); }
    else window.removeEventListener('devicemotion', onMotion);
  }

  /* ---------- sheets: modes and faces ---------- */
  function openSheet(el) { el.hidden = false; document.body.classList.add('sheet-open'); }
  function closeSheet(el) { el.hidden = true; document.body.classList.remove('sheet-open'); }
  for (const el of [$('modeSheet'), $('faceSheet')]) {
    el.addEventListener('pointerdown', e => { if (e.target === el) closeSheet(el); });
    el.querySelector('.x').addEventListener('click', () => closeSheet(el));
  }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') for (const el of [$('modeSheet'), $('faceSheet')]) if (!el.hidden) closeSheet(el);
  });

  function setMode(id, quiet) {
    state.mode = id;
    $('btnMode').textContent = MODE[id].name;
    body.tx = body.ty = 0;
    state.blitz.phase = 'ready';
    state.dodge.hits = state.dodge.misses = 0; state.dodge.next = simT + 0.8;
    face.love = 0;
    save();
    if (!quiet) toast(MODE[id].blurb, 3200);
    renderModeList();
  }
  function renderModeList() {
    const list = $('modeList'); list.innerHTML = '';
    for (const m of MODES) {
      const b = document.createElement('button');
      b.className = 'opt' + (m.id === state.mode ? ' on' : '');
      b.innerHTML = `<b></b><span></span>`;
      b.querySelector('b').textContent = m.name; b.querySelector('span').textContent = m.blurb;
      b.addEventListener('click', () => { setMode(m.id); closeSheet($('modeSheet')); body.vy -= R * 2; });
      list.appendChild(b);
    }
    const sl = $('soundList'); sl.innerHTML = '';
    for (const s of SOUNDS) {
      const b = document.createElement('button');
      b.className = 'pill' + (s.id === state.soundStyle ? ' on' : '');
      b.textContent = s.name;
      b.addEventListener('click', () => {
        state.soundStyle = s.id; save(); renderModeList();
        audio(); const was = state.mode; if (was === 'slowmo' || was === 'tabla' || was === 'pat') state.mode = 'jelly';
        slapSound(0.7, 0); state.mode = was;
      });
      sl.appendChild(b);
    }
    $('slowNote').hidden = state.mode !== 'slowmo';
  }
  $('btnMode').addEventListener('click', () => { renderModeList(); openSheet($('modeSheet')); });

  function renderFaces() {
    for (const grp of ['jelly', 'human', 'other']) {
      const box = $('faces-' + grp); box.innerHTML = '';
      for (const f of FACES.filter(x => x.group === grp)) {
        const b = document.createElement('button');
        b.className = 'face-opt' + (f.id === state.faceId ? ' on' : '');
        const c = document.createElement('canvas'); c.width = 132; c.height = 132;
        const s = document.createElement('span'); s.textContent = f.name;
        b.append(c, s);
        b.addEventListener('click', () => {
          state.faceId = f.id; save();
          closeSheet($('faceSheet'));
          if (state.mode === 'tabla') setMode('jelly', true);
          face.blushL = face.blushR = 0; prints.length = 0; body.vy -= R * 3; body.vr += (Math.random() - 0.5) * 3;
        });
        box.appendChild(b);
        renderPreview(c.getContext('2d'), f.id);
      }
    }
    const sk = $('skinList'); sk.innerHTML = '';
    SKINS.forEach((col, i) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (i === state.skin ? ' on' : ''); b.style.background = col;
      b.setAttribute('aria-label', `Skin tone ${i + 1}`);
      b.addEventListener('click', () => { state.skin = i; save(); renderFaces(); });
      sk.appendChild(b);
    });
    const vl = $('viewList'); vl.innerHTML = '';
    for (const [id, label] of [['left', 'Turned left'], ['front', 'Front'], ['right', 'Turned right']]) {
      const b = document.createElement('button');
      b.className = 'pill' + (id === state.view ? ' on' : ''); b.textContent = label;
      b.addEventListener('click', () => { state.view = id; save(); renderFaces(); });
      vl.appendChild(b);
    }
  }
  $('btnFace').addEventListener('click', () => { renderFaces(); openSheet($('faceSheet')); });
  $('btnSurprise').addEventListener('click', () => {
    const others = FACES.filter(f => f.id !== state.faceId);
    state.faceId = pick(others).id;
    state.hue = (state.hue + 50 + Math.random() * 200) % 360;
    state.skin = Math.floor(Math.random() * SKINS.length);
    state.view = pick(['front', 'front', 'left', 'right']);
    save(); closeSheet($('faceSheet'));
    if (state.mode === 'tabla') setMode('jelly', true);
    prints.length = 0; body.vy -= R * 3;
  });

  $('btnAir').addEventListener('click', () => setAir(!state.air));
  $('btnSound').addEventListener('click', () => {
    state.sound = !state.sound;
    $('btnSound').textContent = state.sound ? '🔊' : '🔇';
    $('btnSound').setAttribute('aria-label', state.sound ? 'Sound on' : 'Sound off');
  });
  window.addEventListener('keydown', e => {
    if (e.target && /^(INPUT|TEXTAREA|BUTTON|A)$/.test(e.target.tagName)) return;
    if (document.body.classList.contains('sheet-open')) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault(); audio();
      const c = centre(), side = Math.random() < 0.5 ? -1 : 1;
      slap(c.x + side * R * 0.7, c.y, -side, 0, 0.4 + Math.random() * 0.5, 0, 'key');
    }
  });

  /* ---------- physics ---------- */
  const STEP = 1 / 240;
  function physics(dt) {
    const kRest = 210, kNb = 260, damp = 5.5;
    const kBody = state.mode === 'dodge' ? 90 : 60, dBody = state.mode === 'dodge' ? 11 : 5.2, kRot = 40, dRot = 4.5;
    body.vx += (-kBody * (body.ox - body.tx) - dBody * body.vx) * dt;
    body.vy += (-kBody * (body.oy - body.ty) - dBody * body.vy) * dt;
    body.vr += (-kRot * body.rot - dRot * body.vr) * dt;
    body.ox += body.vx * dt; body.oy += body.vy * dt; body.rot += body.vr * dt;
    const mx = state.mode === 'dodge' ? Math.max(R * 0.3, W / 2 - R * 0.95) : Math.max(R * 0.3, Math.min(W * 0.5 - R * 0.7, R * 0.8));
    const my = state.mode === 'dodge' ? Math.max(R * 0.3, (H - 200) / 2 - R * 0.8) : R * 0.6;
    if (Math.abs(body.ox) > mx) { body.ox = Math.sign(body.ox) * mx; body.vx *= -0.4; }
    if (Math.abs(body.oy) > my) { body.oy = Math.sign(body.oy) * my; body.vy *= -0.4; }
    // the head turns, and turns back
    const base = VIEWS[state.view] || 0;
    face.yawV += (-34 * (face.yaw - base) - 6.5 * face.yawV) * dt;
    face.yaw = clamp(face.yaw + face.yawV * dt, -1.15, 1.15);
    const c = centre();
    const segRest = 2 * Math.PI * R / N;
    for (let i = 0; i < N; i++) {
      const p = pts[i], r = rest(i);
      let fx = kRest * (c.x + r.x - p.x) - damp * (p.vx - body.vx);
      let fy = kRest * (c.y + r.y - p.y) - damp * (p.vy - body.vy);
      for (const j of [(i + 1) % N, (i + N - 1) % N]) {
        const q = pts[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
        const f = kNb * (d - segRest) / d;
        fx += f * dx; fy += f * dy;
      }
      p.vx += fx * dt; p.vy += fy * dt;
    }
    for (const p of pts) { p.x += p.vx * dt; p.y += p.vy * dt; }
  }

  /* ---------- drawing helpers ---------- */
  function shade(hex, k) { // k > 0 lighter, k < 0 darker
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, gg = (n >> 8) & 255, b = n & 255;
    const to = k > 0 ? 255 : 0, a = Math.abs(k);
    r = Math.round(r + (to - r) * a); gg = Math.round(gg + (to - gg) * a); b = Math.round(b + (to - b) * a);
    return `rgb(${r},${gg},${b})`;
  }
  function blobPath() {
    g.beginPath();
    for (let i = 0; i < N; i++) {
      const p = pts[i], q = pts[(i + 1) % N];
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      if (i === 0) { const z = pts[N - 1]; g.moveTo((z.x + p.x) / 2, (z.y + p.y) / 2); }
      g.quadraticCurveTo(p.x, p.y, mx, my);
    }
    g.closePath();
  }
  function stretch() {
    const c = centre(), cr = Math.cos(-body.rot), sr = Math.sin(-body.rot);
    let sx = 0, sy = 0, rx = 0, ry = 0;
    for (let i = 0; i < N; i++) {
      const p = pts[i], dx = p.x - c.x, dy = p.y - c.y;
      sx += Math.abs(dx * cr - dy * sr); sy += Math.abs(dx * sr + dy * cr);
      const r = restLocal(i); rx += Math.abs(r.x); ry += Math.abs(r.y);
    }
    return { x: clamp(sx / rx, 0.7, 1.4), y: clamp(sy / ry, 0.7, 1.4) };
  }
  function drawHand(x, y, ang, s, a, col) {
    g.save();
    g.translate(x, y); g.rotate(ang + Math.PI / 2); g.scale(s * R / 120, s * R / 120);
    g.fillStyle = col.replace('A', a.toFixed(3));
    g.beginPath(); g.ellipse(0, 18, 30, 34, 0, 0, Math.PI * 2); g.fill();
    const fingers = [[-26, -22, -0.28, 9, 26], [-10, -34, -0.08, 9.5, 32], [6, -36, 0.06, 9.5, 33], [21, -28, 0.2, 9, 28]];
    for (const [fx, fy, r, w, l] of fingers) { g.save(); g.translate(fx, fy); g.rotate(r); g.beginPath(); g.ellipse(0, 0, w, l, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    g.save(); g.translate(36, 22); g.rotate(0.9); g.beginPath(); g.ellipse(0, 0, 9, 22, 0, 0, Math.PI * 2); g.fill(); g.restore();
    g.restore();
  }
  const INK = '#2a0f18';
  // yaw helpers: how far a feature at a given depth slides when the head turns
  const yawX = depth => Math.sin(face.yaw) * R * depth;
  function eyeScale(side) { return 1 - 0.38 * Math.max(0, side * Math.sin(face.yaw)); }

  function drawEye(x, y, side, t, kind, er) {
    const sc = eyeScale(side);
    g.save(); g.translate(x, y); g.scale(sc, 1);
    if (face.dizzy > 0) {
      g.strokeStyle = kind === 'robot' ? '#7ff6ff' : INK; g.lineWidth = Math.max(2, R * 0.022);
      g.beginPath();
      for (let k = 0; k < 40; k++) {
        const a = k * 0.45 + t * 9 * side, r = (k / 40) * er;
        g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      g.stroke(); g.restore(); return;
    }
    const closed = Math.max(face.squint, face.blink, face.love > 0.3 ? 0.6 : 0);
    if (closed > 0.55) {
      g.strokeStyle = kind === 'robot' ? '#7ff6ff' : INK; g.lineWidth = Math.max(2.5, R * 0.03); g.lineCap = 'round';
      g.beginPath();
      if (face.love > 0.3 && face.squint < 0.5) { g.arc(0, er * 0.3, er * 0.8, Math.PI * 1.15, Math.PI * 1.85); } // happy closed eyes ^ ^
      else { const m = -side; g.moveTo(-er * m, -er * 0.5); g.lineTo(er * 0.6 * m, 0); g.lineTo(-er * m, er * 0.5); }
      g.stroke(); g.restore(); return;
    }
    const open = 1 - closed;
    const lx = face.look.x * er * 0.4, ly = face.look.y * er * 0.4;
    if (kind === 'robot') {
      g.fillStyle = '#0c1820'; g.fillRect(-er * 1.1, -er * 0.75, er * 2.2, er * 1.5);
      g.shadowColor = '#4ff0ff'; g.shadowBlur = R * 0.12; g.fillStyle = face.shock > 0.4 ? '#ff6b6b' : '#7ff6ff';
      g.fillRect(-er * 0.8 + lx * 0.5, -er * 0.45 * open, er * 1.6, er * 0.9 * open);
      g.restore(); return;
    }
    if (kind === 'alien') {
      g.rotate(side * 0.45); g.fillStyle = '#0a0a0f';
      g.beginPath(); g.ellipse(0, 0, er * 1.35, er * 0.85 * (0.2 + 0.8 * open), 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(-er * 0.5 + lx * 0.3, -er * 0.25, er * 0.28, er * 0.16, -0.4, 0, Math.PI * 2); g.fill();
      g.restore(); return;
    }
    if (kind === 'human') {
      // almond eye with an iris, a lid line and a lash
      g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(0, 0, er * 1.15, er * 0.72 * (0.25 + 0.75 * open) * (1 + face.shock * 0.35), 0, 0, Math.PI * 2); g.fill();
      g.save(); g.clip();
      g.fillStyle = '#4a2a17'; g.beginPath(); g.arc(lx, ly, er * 0.58, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#120a06'; g.beginPath(); g.arc(lx, ly, er * (0.28 - face.shock * 0.08), 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(lx - er * 0.2, ly - er * 0.22, er * 0.13, 0, Math.PI * 2); g.fill();
      g.restore();
      g.strokeStyle = INK; g.lineWidth = Math.max(1.8, R * 0.02); g.lineCap = 'round';
      g.beginPath(); g.ellipse(0, 0, er * 1.15, er * 0.72 * (0.25 + 0.75 * open) * (1 + face.shock * 0.35), 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      g.restore(); return;
    }
    // jelly, monster, potato
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(0, 0, er, er * (kind === 'sleepy' ? 0.55 : 1) * (0.2 + 0.8 * open), 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = INK;
    if (kind === 'cat' || kind === 'monster') { g.beginPath(); g.ellipse(lx, ly, er * 0.22, er * 0.62 * open, 0, 0, Math.PI * 2); g.fill(); }
    else { g.beginPath(); g.arc(lx, ly, er * (0.45 + face.shock * 0.12) * Math.min(1, open + 0.3), 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.beginPath(); g.arc(lx - er * 0.15, ly - er * 0.2, er * 0.12, 0, Math.PI * 2); g.fill();
    if (kind === 'grumpy') {
      g.strokeStyle = INK; g.lineWidth = Math.max(3, R * 0.035); g.lineCap = 'round';
      g.beginPath(); g.moveTo(-er * 1.1, -er * (1.1 - side * 0.35)); g.lineTo(er * 1.1, -er * (1.1 + side * 0.35)); g.stroke();
    }
    if (kind === 'sleepy') {
      g.fillStyle = `hsl(${state.hue}, 70%, 62%)`;
      g.beginPath(); g.ellipse(0, -er * 0.25, er * 1.05, er * 0.55, 0, Math.PI, 0); g.fill();
    }
    g.restore();
  }
  function drawTag(x, y, t, scale) {
    const name = state.name;
    const fs = Math.max(13, R * 0.15) * scale;
    g.save();
    g.translate(x + body.vx * 0.004, y);
    g.rotate(-0.08 + Math.sin(t * 1.3) * 0.02 - body.vr * 0.03);
    g.font = `800 ${fs}px "Noto Sans Devanagari", ui-rounded, system-ui, sans-serif`;
    let w = g.measureText(name).width;
    const maxW = R * 1.15 * scale;
    let k = 1;
    if (w > maxW) { k = maxW / w; w = maxW; }
    const pw = w + fs * 1.1, ph = fs * 1.55;
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(-pw / 2 + 3, -ph / 2 + 4, pw, ph);
    g.fillStyle = '#fffaf0';
    g.beginPath();
    g.moveTo(-pw / 2, -ph / 2); g.lineTo(pw / 2, -ph / 2);
    for (let i = 0; i <= 6; i++) g.lineTo(pw / 2 + (i % 2 ? -4 : 2), -ph / 2 + (ph * i) / 6);
    g.lineTo(-pw / 2, ph / 2);
    for (let i = 6; i >= 0; i--) g.lineTo(-pw / 2 + (i % 2 ? 4 : -2), -ph / 2 + (ph * i) / 6);
    g.closePath(); g.fill();
    g.fillStyle = '#c0283f'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.scale(k, 1); g.fillText(name, 0, fs * 0.06); g.restore();
    g.restore();
  }

  // the head's own frame: centre, spin and squash, with features positioned in it
  function headFrame(fn) {
    const c = centre(), st = stretch();
    g.save();
    g.translate(c.x, c.y); g.rotate(body.rot); g.scale(st.x, st.y);
    g.translate(-body.vx * 0.012, -body.vy * 0.012);
    fn();
    g.restore();
  }
  function headSize() { const F = curFace(), sh = F.shape || [1, 1]; return { hw: R * 1.04 * sh[0] * breathK, hh: R * 0.98 * sh[1] * breathK }; }

  // hair, ears and anything else that sits behind the head
  function drawBehind(F) {
    const { hw, hh } = headSize();
    if (F.group === 'human') {
      const skin = SKINS[state.skin];
      // ears: the near one shows more when the head turns
      for (const side of [-1, 1]) {
        const vis = clamp(1 - side * Math.sin(face.yaw) * 1.1, 0.15, 1.6);
        const ex = side * (hw * 0.97) - yawX(0.12), ey = hh * 0.02;
        g.fillStyle = shade(skin, -0.08);
        g.beginPath(); g.ellipse(ex, ey, R * 0.13 * vis, R * 0.2, side * 0.15, 0, Math.PI * 2); g.fill();
        g.fillStyle = shade(skin, -0.25);
        g.beginPath(); g.ellipse(ex + side * R * 0.02, ey, R * 0.06 * vis, R * 0.11, side * 0.15, 0, Math.PI * 2); g.fill();
      }
      if (F.hair === 'long') {
        g.fillStyle = F.hairC;
        g.beginPath();
        g.moveTo(-hw * 1.12, -hh * 0.2);
        g.bezierCurveTo(-hw * 1.25, hh * 0.8, -hw * 0.9, hh * 1.25, -hw * 0.4, hh * 1.2);
        g.lineTo(hw * 0.4, hh * 1.2);
        g.bezierCurveTo(hw * 0.9, hh * 1.25, hw * 1.25, hh * 0.8, hw * 1.12, -hh * 0.2);
        g.ellipse(0, -hh * 0.2, hw * 1.12, hh * 0.98, 0, 0, Math.PI, true);
        g.fill();
      }
      if (F.hair === 'bun') { g.fillStyle = F.hairC; g.beginPath(); g.arc(-yawX(0.1), -hh * 1.08, R * 0.3, 0, Math.PI * 2); g.fill(); }
    } else if (F.other === 'robot') {
      for (const side of [-1, 1]) { // ear bolts
        g.fillStyle = '#7c8794'; g.fillRect(side * hw * 0.98 - R * 0.09, -R * 0.15, R * 0.18, R * 0.3);
        g.fillStyle = '#c3ccd6'; g.beginPath(); g.arc(side * hw * 1.03, 0, R * 0.06, 0, Math.PI * 2); g.fill();
      }
    } else if (F.other === 'monster') {
      g.fillStyle = '#f2ead8';
      for (const side of [-1, 1]) {
        g.beginPath(); g.moveTo(side * hw * 0.35, -hh * 0.8); g.quadraticCurveTo(side * hw * 0.7, -hh * 1.5, side * hw * 0.95, -hh * 1.35);
        g.quadraticCurveTo(side * hw * 0.75, -hh * 1.05, side * hw * 0.65, -hh * 0.65); g.closePath(); g.fill();
      }
    }
  }
  function hairCap(F, t) {
    const { hw, hh } = headSize();
    const sway = -body.vx * 0.004;
    const top = (a0, a1, grow = 1.05) => { g.beginPath(); g.ellipse(0, 0, hw * grow, hh * grow, 0, a0, a1); };
    g.fillStyle = F.hairC;
    const fx = yawX(0.15);
    switch (F.hair) {
      case 'side': {
        top(Math.PI * 1.02, Math.PI * 1.98);
        g.quadraticCurveTo(hw * 0.75 + fx, -hh * 0.35, hw * 0.3 + fx, -hh * 0.5);
        g.quadraticCurveTo(-hw * 0.2 + fx, -hh * 0.62 + sway * R, -hw * 0.98, -hh * 0.2);
        g.closePath(); g.fill(); break;
      }
      case 'bald': {
        for (const side of [-1, 1]) {
          g.beginPath(); g.ellipse(side * hw * 0.9 - yawX(0.1), -hh * 0.3, hw * 0.1, hh * 0.17, side * 0.35, 0, Math.PI * 2); g.fill();
        }
        // a shine on the scalp
        g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(-hw * 0.25, -hh * 0.72, hw * 0.22, hh * 0.08, -0.3, 0, Math.PI * 2); g.fill();
        break;
      }
      case 'bun': case 'long': {
        top(Math.PI * 1.0, Math.PI * 2.0);
        // a middle parting, hair falling to both sides of the face
        g.lineTo(hw * 0.95, F.hair === 'long' ? hh * 0.25 : -hh * 0.05);
        g.quadraticCurveTo(hw * 0.7 + fx, -hh * 0.55, fx, -hh * 0.62);
        g.quadraticCurveTo(-hw * 0.7 + fx, -hh * 0.55, -hw * 0.95, F.hair === 'long' ? hh * 0.25 : -hh * 0.05);
        g.closePath(); g.fill();
        g.strokeStyle = shade(F.hairC, 0.25); g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(fx, -hh * 0.62); g.lineTo(fx * 0.6, -hh * 1.0); g.stroke();
        break;
      }
      case 'curly': {
        top(Math.PI * 1.0, Math.PI * 2.0, 1.02);
        g.quadraticCurveTo(fx, -hh * 0.95, -hw * 1.02, 0); g.closePath(); g.fill();
        for (let i = 0; i <= 14; i++) {
          const a = Math.PI * (1.0 + i / 14);
          const r = R * (0.15 + 0.03 * Math.sin(i * 2.7));
          g.beginPath(); g.arc(Math.cos(a) * hw * 1.03, Math.sin(a) * hh * 1.03, r, 0, Math.PI * 2); g.fill();
        }
        for (let i = 0; i < 6; i++) { // curls over the forehead
          const x = -hw * 0.55 + i * hw * 0.22 + fx;
          g.beginPath(); g.arc(x, -hh * 0.58 + Math.sin(i * 1.7) * R * 0.03, R * 0.12, 0, Math.PI * 2); g.fill();
        }
        break;
      }
      case 'mohawk': {
        g.fillStyle = shade(SKINS[state.skin], -0.18); // shaved sides
        top(Math.PI * 1.05, Math.PI * 1.95, 1.0); g.lineTo(-hw * 0.95, -hh * 0.3); g.closePath(); g.globalAlpha = 0.5; g.fill(); g.globalAlpha = 1;
        g.fillStyle = F.hairC;
        g.beginPath(); g.moveTo(-R * 0.16 + fx, -hh * 0.55);
        for (let i = 0; i <= 5; i++) {
          const x = -R * 0.16 + (i / 5) * R * 0.32 + fx;
          g.lineTo(x + sway * R * 2 - R * 0.03, -hh * (1.25 + 0.35 * Math.sin(i * 1.3 + 0.6)) - R * 0.05);
          g.lineTo(x + R * 0.032, -hh * 0.9);
        }
        g.lineTo(R * 0.16 + fx, -hh * 0.55); g.closePath(); g.fill();
        break;
      }
      case 'cap': {
        g.fillStyle = F.hairC;
        top(Math.PI * 1.0, Math.PI * 2.0, 1.06);
        g.quadraticCurveTo(fx, -hh * 0.62, -hw * 1.06, 0); g.closePath(); g.fill();
        g.fillStyle = shade(F.hairC, -0.3); // the brim, pointing where the face points
        g.beginPath(); g.ellipse(yawX(0.45), -hh * 0.36, hw * 0.78, hh * 0.13, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = shade(F.hairC, 0.3); g.beginPath(); g.arc(yawX(0.1), -hh * 1.04, R * 0.05, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = `900 ${Math.round(R * 0.16)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('J', yawX(0.3), -hh * 0.72);
        break;
      }
    }
  }
  function drawBrows(F) {
    const col = F.hair === 'bald' ? '#7a736a' : F.hair === 'cap' || F.hair === 'mohawk' ? '#2b1d14' : F.hairC;
    g.strokeStyle = col; g.lineCap = 'round';
    const up = face.shock * R * 0.07 - face.squint * R * 0.03;
    for (const side of [-1, 1]) {
      const x = side * R * 0.32 * Math.cos(face.yaw) + yawX(0.3), y = -R * 0.34 - up;
      const sc = eyeScale(side);
      g.save(); g.translate(x, y); g.scale(sc, 1);
      if (F.brow === 'bushy') { g.lineWidth = R * 0.07; g.beginPath(); g.moveTo(-R * 0.13, 0); g.quadraticCurveTo(0, -R * 0.05, R * 0.13, 0); g.stroke(); }
      else if (F.brow === 'angry') { g.lineWidth = R * 0.045; g.beginPath(); g.moveTo(-side * R * 0.14, -R * 0.06); g.lineTo(side * R * 0.12, R * 0.03); g.stroke(); }
      else if (F.brow === 'arch') { g.lineWidth = R * 0.025; g.beginPath(); g.moveTo(-R * 0.13, R * 0.02); g.quadraticCurveTo(0, -R * 0.08, R * 0.14, R * 0.0); g.stroke(); }
      else { g.lineWidth = R * 0.04; g.beginPath(); g.moveTo(-R * 0.12, 0); g.quadraticCurveTo(0, -R * 0.04, R * 0.12, 0); g.stroke(); }
      g.restore();
    }
  }
  function drawNose(F) {
    const skin = SKINS[state.skin];
    const x = yawX(0.5), y = R * 0.06;
    g.strokeStyle = shade(skin, -0.35); g.lineWidth = Math.max(2, R * 0.025); g.lineCap = 'round';
    g.beginPath();
    if (F.nose === 'long') { g.moveTo(x - yawX(0.1), -R * 0.12); g.lineTo(x + R * 0.03, y + R * 0.03); g.quadraticCurveTo(x, y + R * 0.08, x - R * 0.06, y + R * 0.05); }
    else if (F.nose === 'round') {
      g.fillStyle = shade(skin, -0.12); g.ellipse(x, y, R * 0.09, R * 0.07, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x - R * 0.06, y + R * 0.03, R * 0.025, 0, Math.PI * 2); g.arc(x + R * 0.06, y + R * 0.03, R * 0.025, 0, Math.PI * 2);
      g.fillStyle = shade(skin, -0.45); g.fill(); return;
    } else { g.moveTo(x - R * 0.05, y + R * 0.02); g.quadraticCurveTo(x, y + R * 0.07, x + R * 0.05, y + R * 0.02); }
    g.stroke();
  }
  function drawMouth(F, t, kind) {
    const x = yawX(0.35), my = (F.group === 'human' ? R * 0.33 : R * 0.3);
    const lipC = F.lips ? '#b8324a' : INK;
    g.strokeStyle = kind === 'robot' ? '#7ff6ff' : INK; g.lineWidth = Math.max(2.5, R * 0.03); g.lineCap = 'round';
    if (face.shock > 0.15) {
      const o = face.shock;
      g.fillStyle = '#4a0f1c';
      g.beginPath(); g.ellipse(x + Math.sin(t * 30) * R * 0.01 * o, my, R * (0.07 + 0.08 * o), R * (0.06 + 0.14 * o), 0, 0, Math.PI * 2); g.fill();
      if (F.lips) { g.strokeStyle = lipC; g.stroke(); }
      if (kind === 'monster') { g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + s * R * 0.08, my - R * 0.1); g.lineTo(x + s * R * 0.04, my - R * 0.02); g.lineTo(x + s * R * 0.12, my - R * 0.06); g.fill(); } }
      g.fillStyle = '#ff7a95'; g.beginPath(); g.ellipse(x, my + R * 0.06 * o, R * 0.06 * o, R * 0.04 * o, 0, 0, Math.PI * 2); g.fill();
      return;
    }
    if (face.dizzy > 0) {
      g.beginPath();
      for (let k = 0; k <= 20; k++) { const xx = x + (k / 20 - 0.5) * R * 0.4; g[k ? 'lineTo' : 'moveTo'](xx, my + Math.sin(k * 1.2 + t * 12) * R * 0.03); }
      g.stroke(); return;
    }
    if (face.taunt > 0.05) { // tongue out
      g.beginPath(); g.moveTo(x - R * 0.13, my); g.quadraticCurveTo(x, my + R * 0.06, x + R * 0.13, my); g.stroke();
      g.fillStyle = '#ff6f8f'; g.beginPath(); g.ellipse(x + R * 0.02, my + R * 0.08, R * 0.07, R * 0.09 * Math.min(1, face.taunt * 2), 0.2, 0, Math.PI); g.fill();
      return;
    }
    if (kind === 'robot') {
      g.lineWidth = Math.max(1.5, R * 0.018);
      for (let i = 0; i < 5; i++) { const xx = x - R * 0.16 + i * R * 0.08; g.beginPath(); g.moveTo(xx, my - R * 0.04); g.lineTo(xx, my + R * 0.04 + face.grin * R * 0.02); g.stroke(); }
      return;
    }
    if (kind === 'monster') {
      g.beginPath(); g.moveTo(x - R * 0.22, my); g.quadraticCurveTo(x, my + R * 0.14, x + R * 0.22, my); g.stroke();
      g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + s * R * 0.13, my + R * 0.04); g.lineTo(x + s * R * 0.09, my + R * 0.15); g.lineTo(x + s * R * 0.05, my + R * 0.06); g.fill(); }
      return;
    }
    const smile = (kind === 'grumpy' ? -0.6 : F.smug ? 0.25 : 0.6) + face.grin * 0.6;
    if (kind === 'cat') {
      g.beginPath(); g.arc(x - R * 0.06, my - R * 0.02, R * 0.06, 0.1 * Math.PI, 0.9 * Math.PI); g.arc(x + R * 0.06, my - R * 0.02, R * 0.06, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); return;
    }
    if (F.smug) { g.beginPath(); g.moveTo(x - R * 0.14, my + R * 0.01); g.quadraticCurveTo(x + R * 0.02, my + R * 0.05, x + R * 0.16, my - R * 0.04); g.stroke(); return; }
    if (F.lips) {
      g.fillStyle = lipC; g.beginPath(); g.moveTo(x - R * 0.15, my); g.quadraticCurveTo(x, my - R * 0.05, x + R * 0.15, my);
      g.quadraticCurveTo(x, my + R * 0.12 * Math.max(0.4, smile), x - R * 0.15, my); g.fill(); return;
    }
    const w = kind === 'alien' || kind === 'potato' ? 0.09 : 0.16;
    g.beginPath(); g.moveTo(x - R * w, my); g.quadraticCurveTo(x, my + R * 0.16 * smile, x + R * w, my); g.stroke();
  }
  function drawFacialHair(F, inClip) {
    const { hw, hh } = headSize();
    const fx = yawX(0.35);
    if (inClip && (F.fh === 'beard' || F.fh === 'stubble')) {
      g.save();
      g.fillStyle = F.fh === 'beard' ? F.fhC : 'rgba(43, 29, 20, .22)';
      // the top edge of the beard: high at the sideburns, dipping under the cheeks, then round the mouth
      const top = F.fh === 'beard' ? -0.15 : 0.02;
      g.beginPath();
      g.moveTo(-hw * 1.3, hh * 1.5);
      for (let i = 0; i <= 24; i++) {
        const u = i / 24 * 2 - 1, x = u * hw * 1.3;
        const aa = Math.min(1, Math.abs(u) * 1.3 / 1.0);
        const y = hh * (aa < 0.55 ? 0.18 + 0.24 * (aa / 0.55) ** 2 : 0.42 + (top - 0.42) * ((aa - 0.55) / 0.45) ** 1.5);
        g.lineTo(x + fx * (1 - Math.abs(u)), y);
      }
      g.lineTo(hw * 1.3, hh * 1.5); g.closePath();
      g.ellipse(fx, R * 0.36, R * 0.2, R * 0.11, 0, 0, Math.PI * 2, true); // leave the mouth clear
      g.fill('evenodd');
      g.restore();
    }
    if (!inClip && F.fh === 'mustache') {
      g.fillStyle = F.fhC;
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(fx, R * 0.18);
        g.quadraticCurveTo(fx + s * R * 0.12, R * 0.12, fx + s * R * 0.24, R * 0.24);
        g.quadraticCurveTo(fx + s * R * 0.12, R * 0.22, fx, R * 0.25); g.fill();
      }
    }
  }
  function drawGlasses() {
    g.strokeStyle = '#1a1412'; g.lineWidth = Math.max(2, R * 0.025);
    const xs = [-1, 1].map(s => s * R * 0.32 * Math.cos(face.yaw) + yawX(0.32));
    xs.forEach((x, i) => {
      const s = i ? 1 : -1, sc = eyeScale(s);
      g.save(); g.translate(x, -R * 0.14); g.scale(sc, 1);
      g.fillStyle = 'rgba(200, 230, 255, .18)';
      g.beginPath(); g.roundRect ? g.roundRect(-R * 0.17, -R * 0.12, R * 0.34, R * 0.24, R * 0.07) : g.rect(-R * 0.17, -R * 0.12, R * 0.34, R * 0.24);
      g.fill(); g.stroke();
      g.restore();
    });
    g.beginPath(); g.moveTo(xs[0] + R * 0.15 * eyeScale(-1), -R * 0.16); g.quadraticCurveTo((xs[0] + xs[1]) / 2, -R * 0.2, xs[1] - R * 0.15 * eyeScale(1), -R * 0.16); g.stroke();
  }

  function drawFace(t, preview) {
    const F = curFace();
    headFrame(() => {
      const { hw, hh } = headSize();
      // cheeks
      if (F.other !== 'robot') {
        for (const [side, b] of [[-1, face.blushL], [1, face.blushR]]) {
          const a = (F.group === 'human' ? 0.05 : 0.18) + Math.min(1, b) * 0.55;
          const cx = side * R * 0.5 * Math.cos(face.yaw) + yawX(0.25);
          const gr = g.createRadialGradient(cx, R * 0.14, 0, cx, R * 0.14, R * (0.2 + 0.12 * Math.min(1, b)));
          gr.addColorStop(0, `rgba(255, 50, 80, ${a})`); gr.addColorStop(1, 'rgba(255, 50, 80, 0)');
          g.fillStyle = gr; g.beginPath(); g.arc(cx, R * 0.14, R * 0.34, 0, Math.PI * 2); g.fill();
        }
      }
      if (F.group === 'human') hairCap(F, t);
      if (state.name && !preview) drawTag(yawX(0.12), F.group === 'human' ? -hh * 0.82 : -R * 0.58, t, F.group === 'human' ? 0.8 : 1);
      const kind = F.group === 'jelly' ? F.jelly : F.group === 'human' ? 'human' : F.other;
      const eyeY = F.other === 'alien' ? -R * 0.08 : -R * 0.14;
      if (F.group === 'human') drawBrows(F);
      if (F.other === 'monster') {
        drawEye(yawX(0.3), -R * 0.18, 0, t, 'monster', R * 0.24);
      } else {
        const er = F.group === 'human' ? R * 0.1 : F.other === 'alien' ? R * 0.17 : R * 0.13;
        const sp = F.other === 'alien' ? 0.34 : 0.32;
        for (const side of [-1, 1]) drawEye(side * R * sp * Math.cos(face.yaw) + yawX(0.3), eyeY, side, t, kind, er);
      }
      if (F.group === 'human') { drawNose(F); drawFacialHair(F, false); }
      if (F.bindi) { g.fillStyle = '#c4122f'; g.beginPath(); g.arc(yawX(0.34), -R * 0.3, R * 0.035, 0, Math.PI * 2); g.fill(); }
      drawMouth(F, t, kind);
      if (F.glasses) drawGlasses();
      if (F.earrings) {
        for (const side of [-1, 1]) {
          const vis = 1 - side * Math.sin(face.yaw) * 1.1;
          if (vis < 0.2) continue;
          g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(side * hw * 0.98 - yawX(0.12), hh * 0.26 + Math.sin(t * 4 + side) * R * 0.01, R * 0.045, 0, Math.PI * 2); g.fill();
        }
      }
      if (F.other === 'robot') { // antenna with a light that blinks
        g.strokeStyle = '#9aa6b2'; g.lineWidth = Math.max(2, R * 0.025);
        g.beginPath(); g.moveTo(0, -hh * 0.95); g.lineTo(-body.vx * 0.02, -hh * 1.3); g.stroke();
        g.fillStyle = Math.sin(t * 5) > 0 ? '#ff5c7a' : '#ffd36b';
        g.beginPath(); g.arc(-body.vx * 0.02, -hh * 1.33, R * 0.06, 0, Math.PI * 2); g.fill();
      }
      if (F.other === 'alien') {
        g.strokeStyle = '#7fd36b'; g.lineWidth = Math.max(2, R * 0.025);
        for (const s of [-1, 1]) {
          const tx = s * R * 0.45 - body.vx * 0.02, ty = -hh * 1.32;
          g.beginPath(); g.moveTo(s * R * 0.2, -hh * 0.9); g.quadraticCurveTo(s * R * 0.25, -hh * 1.2, tx, ty); g.stroke();
          g.fillStyle = '#c8ff9e'; g.beginPath(); g.arc(tx, ty, R * 0.06, 0, Math.PI * 2); g.fill();
        }
      }
      if (F.other === 'potato') { // a sprout
        g.fillStyle = '#6fbf4a';
        g.beginPath(); g.ellipse(R * 0.08, -hh * 1.0, R * 0.05, R * 0.12, 0.6, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(-R * 0.02, -hh * 1.02, R * 0.04, R * 0.1, -0.5, 0, Math.PI * 2); g.fill();
      }
    });
  }

  function bodyFill(F, c) {
    const gr = g.createRadialGradient(c.x - R * 0.35, c.y - R * 0.45, R * 0.1, c.x, c.y, R * 1.15);
    const stops = col => { gr.addColorStop(0, shade(col, 0.35)); gr.addColorStop(0.55, col); gr.addColorStop(1, shade(col, -0.35)); };
    if (F.group === 'tabla') { gr.addColorStop(0, '#f3dcb4'); gr.addColorStop(0.7, '#d9b483'); gr.addColorStop(1, '#8a5a2c'); }
    else if (F.group === 'human') stops(SKINS[state.skin]);
    else if (F.other === 'robot') { gr.addColorStop(0, '#eef2f6'); gr.addColorStop(0.5, '#a9b4c0'); gr.addColorStop(1, '#55606c'); }
    else if (F.other === 'alien') stops('#79c95a');
    else if (F.other === 'monster') stops('#8f5bd6');
    else if (F.other === 'potato') stops('#c79a5e');
    else { gr.addColorStop(0, `hsl(${state.hue}, 95%, 86%)`); gr.addColorStop(0.55, `hsl(${state.hue}, 82%, 68%)`); gr.addColorStop(1, `hsl(${state.hue}, 70%, 42%)`); }
    return gr;
  }
  const PRINT = { jelly: 'rgba(225, 20, 60, A)', human: 'rgba(205, 30, 45, A)', robot: 'rgba(30, 34, 44, A)', alien: 'rgba(110, 0, 150, A)', monster: 'rgba(255, 220, 60, A)', potato: 'rgba(90, 45, 15, A)', tabla: 'rgba(255,255,255,A)' };

  function drawBlob(t, preview) {
    const c = centre();
    const F = curFace();
    const tabla = F.group === 'tabla';
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath(); g.ellipse(c.x, home.y + R * 1.12, R * (0.85 - body.oy / R * 0.1), R * 0.14, 0, 0, Math.PI * 2); g.fill();
    if (!tabla) headFrame(() => drawBehind(F));
    blobPath();
    g.fillStyle = bodyFill(F, c); g.fill();
    g.save();
    blobPath(); g.clip();
    if (tabla) {
      g.fillStyle = '#1b1414'; g.beginPath(); g.arc(c.x + body.vx * 0.003, c.y + body.vy * 0.003, R * 0.4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(90, 50, 20, .55)'; g.lineWidth = R * 0.05;
      g.beginPath(); g.arc(c.x, c.y, R * 0.8, 0, Math.PI * 2); g.stroke();
      g.lineWidth = R * 0.015; g.beginPath(); g.arc(c.x, c.y, R * 0.92, 0, Math.PI * 2); g.stroke();
    }
    if (F.group === 'human') headFrame(() => drawFacialHair(F, true));
    if (F.other === 'potato') headFrame(() => {
      g.fillStyle = 'rgba(90, 55, 20, .35)';
      for (const [x, y, r] of [[-0.5, -0.4, 0.05], [0.55, -0.2, 0.04], [0.3, 0.55, 0.05], [-0.6, 0.35, 0.035], [0.1, -0.7, 0.03]]) { g.beginPath(); g.arc(x * R, y * R, r * R, 0, Math.PI * 2); g.fill(); }
    });
    if (F.other === 'robot') headFrame(() => {
      const { hw } = headSize();
      g.strokeStyle = 'rgba(40, 50, 60, .35)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-hw, -R * 0.55); g.lineTo(hw, -R * 0.55); g.moveTo(-hw, R * 0.62); g.lineTo(hw, R * 0.62); g.stroke();
      g.fillStyle = 'rgba(40, 50, 60, .45)';
      for (const [x, y] of [[-0.7, -0.68], [0.7, -0.68], [-0.7, 0.72], [0.7, 0.72]]) { g.beginPath(); g.arc(x * R, y * R, R * 0.03, 0, Math.PI * 2); g.fill(); }
    });
    if (!preview) {
      const ca = Math.cos(body.rot), sa = Math.sin(body.rot);
      const col = PRINT[F.group === 'jelly' ? 'jelly' : F.group === 'human' ? 'human' : F.group === 'tabla' ? 'tabla' : F.other];
      for (let i = prints.length - 1; i >= 0; i--) {
        const p = prints[i], age = simT - p.t;
        if (age > p.life) { prints.splice(i, 1); continue; }
        const a = p.a * (1 - age / p.life) * Math.min(1, age * 20 + 0.05) * (F.group === 'human' ? 0.75 : 1);
        drawHand(c.x + p.x * ca - p.y * sa, c.y + p.x * sa + p.y * ca, p.ang + body.rot, p.s, a, col);
      }
    }
    const hl = g.createRadialGradient(c.x - R * 0.4, c.y - R * 0.55, 0, c.x - R * 0.4, c.y - R * 0.55, R * 0.5);
    hl.addColorStop(0, `rgba(255,255,255,${F.group === 'human' ? 0.18 : 0.45})`); hl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hl; g.fillRect(c.x - R * 1.5, c.y - R * 1.5, R * 3, R * 3);
    g.restore();
    blobPath();
    g.strokeStyle = tabla ? 'rgba(60, 30, 10, .6)' : F.group === 'human' ? shade(SKINS[state.skin], -0.4) : F.other === 'robot' ? '#3e4852' : `hsla(${state.hue}, 60%, 30%, .5)`;
    g.lineWidth = 2; g.stroke();
    if (tabla) drawTablaFace(t); else drawFace(t, preview);
  }
  function drawTablaFace(t) {
    const c = centre();
    if (state.name) { g.save(); g.translate(c.x, c.y); g.rotate(body.rot); drawTag(0, R * 0.62, t, 0.8); g.restore(); }
    g.save(); g.translate(c.x, c.y - R * 0.62); g.rotate(body.rot);
    const er = R * 0.06;
    for (const s of [-1, 1]) {
      g.fillStyle = '#fff'; g.beginPath(); g.arc(s * R * 0.12, 0, er, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1b1414'; g.beginPath(); g.arc(s * R * 0.12 + face.look.x * er * 0.4, face.look.y * er * 0.4, er * 0.5, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  // draw a face into a small canvas for the picker, borrowing the main renderer
  function renderPreview(ctx, id) {
    const keep = { g, R, hx: home.x, hy: home.y, faceId: state.faceId, mode: state.mode, breathK,
      pts: pts.map(p => ({ ...p })), body: { ...body }, face: JSON.parse(JSON.stringify(face)) };
    const w = ctx.canvas.width, h = ctx.canvas.height;
    g = ctx; R = h * 0.32; home.x = w / 2; home.y = h * 0.55; breathK = 1;
    Object.assign(body, { ox: 0, oy: 0, vx: 0, vy: 0, rot: 0, vr: 0 });
    Object.assign(face, { squint: 0, dizzy: 0, shock: 0, blink: 0, blushL: 0.15, blushR: 0.15, grin: 0.1, taunt: 0, love: 0, yaw: VIEWS[state.view] || 0, look: { x: 0, y: 0 } });
    state.faceId = id; state.mode = 'jelly';
    resetBlob();
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    try { drawBlob(0, true); } catch (err) { console.error(err); }
    g = keep.g; R = keep.R; home.x = keep.hx; home.y = keep.hy; breathK = keep.breathK;
    state.faceId = keep.faceId; state.mode = keep.mode;
    keep.pts.forEach((p, i) => Object.assign(pts[i], p)); Object.assign(body, keep.body); Object.assign(face, keep.face);
  }

  function drawEffects(dt) {
    const t = simT;
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i], age = t - r.t;
      if (age > 0.7) { ripples.splice(i, 1); continue; }
      g.strokeStyle = `rgba(255, 220, 160, ${(1 - age / 0.7) * 0.6})`; g.lineWidth = 2;
      g.beginPath(); g.arc(r.x, r.y, 10 + age * R * (1.2 + r.s), 0, Math.PI * 2); g.stroke();
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], age = t - p.t;
      if (age > p.life) { parts.splice(i, 1); continue; }
      p.vy += p.g * dt; p.vx *= Math.pow(0.55, dt); p.x += p.vx * dt; p.y += p.vy * dt;
      const a = 1 - age / p.life;
      g.save(); g.translate(p.x, p.y); g.rotate(age * p.spin);
      if (p.kind === 'star') {
        g.fillStyle = `rgba(255, 230, 120, ${a})`;
        g.beginPath();
        for (let k = 0; k < 10; k++) { const rr = k % 2 ? p.r * 0.45 : p.r; const an = k * Math.PI / 5; g[k ? 'lineTo' : 'moveTo'](Math.cos(an) * rr, Math.sin(an) * rr); }
        g.closePath(); g.fill();
      } else if (p.kind === 'drop') {
        g.fillStyle = `rgba(160, 220, 255, ${a})`;
        g.beginPath(); g.ellipse(0, 0, p.r * 0.5, p.r * 0.8, 0, 0, Math.PI * 2); g.fill();
      } else if (p.kind === 'heart') {
        g.fillStyle = `rgba(255, 110, 150, ${a})`; const r = p.r * 0.9;
        g.beginPath(); g.moveTo(0, r * 0.9); g.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.6, -r * 1.3, 0, -r * 0.4); g.bezierCurveTo(r * 0.6, -r * 1.3, r * 1.6, -r * 0.2, 0, r * 0.9); g.fill();
      } else {
        g.fillStyle = `rgba(255, 240, 210, ${a})`; g.font = `${Math.round(p.r * 3)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('♪', 0, 0);
      }
      g.restore();
    }
    for (let i = words.length - 1; i >= 0; i--) {
      const w = words[i], age = t - w.t, life = w.plain ? 0.7 : 1.1;
      if (age > life) { words.splice(i, 1); continue; }
      const pop = age < 0.12 ? age / 0.12 : 1;
      const sc = w.s * (0.6 + 0.5 * pop + (age < 0.12 ? 0.25 * Math.sin(pop * Math.PI) : 0));
      const a = age > life * 0.6 ? 1 - (age - life * 0.6) / (life * 0.4) : 1;
      g.save(); g.translate(w.x, w.y - age * 40); g.rotate(w.rot); g.scale(sc, sc); g.globalAlpha = a;
      const fs = Math.max(22, Math.min(R * 0.36, W * 0.085));
      if (!w.plain) {
        g.fillStyle = `hsl(${w.hue}, 100%, 60%)`;
        g.beginPath();
        for (let k = 0; k < 22; k++) { const rr = (k % 2 ? 0.62 : 1) * fs * 2.1; const an = k * Math.PI / 11; g[k ? 'lineTo' : 'moveTo'](Math.cos(an) * rr * 1.3, Math.sin(an) * rr * 0.8); }
        g.closePath(); g.fill();
        g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `900 ${fs}px "Noto Sans Devanagari", system-ui, sans-serif`;
      g.lineWidth = fs * 0.14; g.strokeStyle = INK; g.lineJoin = 'round';
      g.strokeText(w.hi, 0, -fs * 0.18); g.fillStyle = w.plain ? `hsl(${w.hue}, 90%, 75%)` : '#fff'; g.fillText(w.hi, 0, -fs * 0.18);
      g.font = `800 ${fs * 0.38}px system-ui, sans-serif`;
      g.lineWidth = fs * 0.08; g.strokeText(w.en.toUpperCase(), 0, fs * 0.55); g.fillStyle = '#ffe7a8'; g.fillText(w.en.toUpperCase(), 0, fs * 0.55);
      g.restore();
    }
    const c = centre();
    if (state.breath && state.breath.label) {
      g.save(); g.textAlign = 'center';
      g.font = `700 ${Math.max(20, R * 0.17)}px system-ui, sans-serif`; g.fillStyle = 'rgba(255, 243, 246, .92)';
      g.fillText(`${state.breath.label} · ${state.breath.n}`, c.x, home.y + R * 1.42);
      g.font = `500 ${Math.max(12, R * 0.08)}px system-ui, sans-serif`; g.fillStyle = 'rgba(201, 166, 178, .9)';
      g.fillText(`breath ${state.breath.round} of 4 · slap to stop`, c.x, home.y + R * 1.42 + Math.max(22, R * 0.15));
      g.restore();
    }
    const since = t - state.lastSlap;
    if (state.combo >= 3 && since < 0.8 && state.mode !== 'blitz' && state.mode !== 'pat') {
      g.save(); g.globalAlpha = 1 - since / 0.8;
      g.font = `900 ${Math.max(20, R * 0.2)}px system-ui`; g.textAlign = 'center';
      g.fillStyle = '#ffd36b'; g.fillText(`${state.combo}× combo`, c.x, home.y + R * 1.42);
      g.restore();
    }
  }
  function drawModeHud() {
    const mode = state.mode;
    const y = home.y + R * 1.45;
    g.save(); g.textAlign = 'center'; g.fillStyle = 'rgba(255, 243, 246, .92)';
    if (mode === 'blitz') {
      const B = state.blitz;
      let line1, line2;
      if (B.phase === 'ready') { line1 = 'Slap to start'; line2 = state.blitzBest ? `your best: ${state.blitzBest} slaps` : 'thirty seconds on the clock'; }
      else if (B.phase === 'run') { line1 = `${Math.max(0, 30 - (simT - B.t0)).toFixed(1)}`; line2 = `${B.hits} slaps`; }
      else { line1 = `${B.hits} slaps`; line2 = simT - B.end < 1.5 ? 'time!' : 'slap to go again'; }
      g.font = `900 ${Math.max(28, R * 0.26)}px system-ui, sans-serif`; g.fillText(line1, W / 2, y + R * 0.05);
      g.font = `600 ${Math.max(13, R * 0.09)}px system-ui, sans-serif`; g.fillStyle = 'rgba(201, 166, 178, .95)';
      g.fillText(line2, W / 2, y + R * 0.05 + Math.max(22, R * 0.17));
    } else if (mode === 'dodge') {
      g.font = `700 ${Math.max(15, R * 0.11)}px system-ui, sans-serif`;
      g.fillText(`caught ${state.dodge.hits} · missed ${state.dodge.misses}`, W / 2, H - 100);
    }
    g.restore();
  }
  const BG = { jelly: '#2b1420', tabla: '#2a1a10', slowmo: '#141a2b', dodge: '#132419', blitz: '#2b1a0f', pat: '#2b1628' };
  function drawBackground(t) {
    const gr = g.createRadialGradient(home.x, home.y, 0, home.x, home.y, Math.max(W, H) * 0.8);
    gr.addColorStop(0, BG[state.mode] || BG.jelly);
    gr.addColorStop(1, '#120a0e');
    g.fillStyle = gr; g.fillRect(-40, -40, W + 80, H + 80);
    g.save(); g.translate(home.x, home.y); g.rotate(t * 0.03);
    g.fillStyle = 'rgba(255,255,255,.025)';
    for (let k = 0; k < 12; k++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.max(W, H), -60); g.lineTo(Math.max(W, H), 60); g.closePath(); g.fill(); }
    g.restore();
  }

  /* ---------- loop ---------- */
  let last = performance.now() / 1000, acc = 0;
  function frame() {
    const t = performance.now() / 1000;
    const rdt = Math.min(0.05, t - last); last = t;
    if (document.body.classList.contains('sheet-open')) { requestAnimationFrame(frame); return; }
    // slow motion: time crawls, then catches up
    const sl = slowUntil - t;
    timeScale = sl > 0.6 ? 0.16 : sl > 0 ? 0.16 + 0.84 * (1 - sl / 0.6) : 1;
    const dt = rdt * timeScale;
    simT += dt;
    acc += dt;
    breathK = 1;
    if (state.breath) {
      const bt = t - state.breath.t0, cyc = 10, rounds = 4;
      if (bt > cyc * rounds) { state.breath = null; toast('That was four breaths. The face feels better too.'); }
      else {
        const ph = bt % cyc;
        const e = x => 0.5 - 0.5 * Math.cos(Math.PI * x);
        breathK = 1 + 0.16 * (ph < 4 ? e(ph / 4) : 1 - e((ph - 4) / 6));
        state.breath.label = ph < 4 ? 'breathe in' : 'breathe out';
        state.breath.n = ph < 4 ? Math.ceil(4 - ph) : Math.ceil(10 - ph);
        state.breath.round = Math.floor(bt / cyc) + 1;
        face.squint = 0; face.grin = Math.max(face.grin, 0.5);
        if (ph < 4) face.blink = Math.max(face.blink, 0.6);
      }
    }
    // modes that run on their own
    if (state.mode === 'dodge' && simT > state.dodge.next) hop();
    if (state.mode === 'blitz' && state.blitz.phase === 'run' && simT - state.blitz.t0 >= 30) {
      const B = state.blitz; B.phase = 'done'; B.end = simT;
      if (B.hits > state.blitzBest) { toast(B.hits > 0 && state.blitzBest ? `New record: ${B.hits} slaps in 30 seconds` : `${B.hits} slaps in 30 seconds`); state.blitzBest = B.hits; save(); }
      else toast(`${B.hits} slaps in 30 seconds. Your best is ${state.blitzBest}.`);
    }
    while (acc >= STEP) { physics(STEP); acc -= STEP; }
    face.squint = Math.max(0, face.squint - dt * 4);
    face.shock = Math.max(0, face.shock - dt * 1.6);
    face.dizzy = Math.max(0, face.dizzy - dt);
    face.grin = Math.max(0, face.grin - dt * (state.mode === 'pat' ? 0.15 : 0.4));
    face.taunt = Math.max(0, face.taunt - dt * 1.2);
    face.love = Math.max(0, face.love - dt * 0.3);
    face.blushL = Math.max(0, face.blushL - dt * 0.05);
    face.blushR = Math.max(0, face.blushR - dt * 0.05);
    face.look.x *= Math.pow(0.3, dt); face.look.y *= Math.pow(0.3, dt);
    face.nextBlink -= dt;
    if (face.nextBlink < 0) { face.blink = 1; face.nextBlink = 2 + Math.random() * 4; }
    face.blink = Math.max(0, face.blink - dt * 7);
    shake *= Math.pow(0.001, dt); flash *= Math.pow(0.002, rdt);

    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (shake > 0.3) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawBackground(t);
    drawBlob(simT);
    drawEffects(dt);
    drawModeHud();
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (timeScale < 0.99) { // film bars and a cool tint while time is slow
      const k = timeScale < 0.2 ? 1 : 1 - (timeScale - 0.16) / 0.84;
      g.fillStyle = `rgba(40, 80, 160, ${0.12 * k})`; g.fillRect(0, 0, W, H);
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H * 0.09 * k); g.fillRect(0, H - H * 0.09 * k, W, H * 0.09 * k);
    }
    if (flash > 0.005) { g.fillStyle = `rgba(255, 240, 240, ${flash})`; g.fillRect(0, 0, W, H); }
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  resize();
  hud();
  setMode(state.mode, true);
  requestAnimationFrame(frame);

  function setName(n) {
    state.name = (n || '').trim().slice(0, 40);
    try { state.name ? sessionStorage.setItem('jhappad-name', state.name) : sessionStorage.removeItem('jhappad-name'); } catch (_) {}
    body.vy -= R * 2;
  }
  function breathe() { state.breath = { t0: performance.now() / 1000 }; $('hint').classList.add('gone'); }
  window.__jhappad = {
    state, setName, breathe, toast, setMode, audio: () => audio(), get out() { return out; }, home,
    mood: () => { face.grin = 1; face.shock = 0; face.dizzy = 0; },
    slap: (s, side = 1) => { const c = centre(); slap(c.x + side * R * 0.7, c.y, -side, 0, s, 0, 'test'); },
    setFace: id => { state.faceId = id; }, face, body, pts, get R() { return R; }, centre,
  };
})();
