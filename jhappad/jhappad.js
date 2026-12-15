/* Jhappad: a jelly face you slap.
   A ring of springy points around a wobbling centre, a face that reacts,
   handprints that fade, and every slap synthesised in Web Audio. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('stage'), g = cv.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- state ---------- */
  const store = (() => { try { return window.localStorage; } catch (_) { return null; } })();
  const saved = (() => { try { return JSON.parse(store.getItem('jhappad') || '{}'); } catch (_) { return {}; } })();
  const state = {
    mode: 'jelly', air: false, sound: true,
    count: saved.count || 0, best: saved.best || 0,
    combo: 0, lastSlap: -9, hue: saved.hue ?? 340, face: saved.face || 0,
    name: (() => { try { return sessionStorage.getItem('jhappad-name') || ''; } catch (_) { return ''; } })(),
    breath: null, // {t0} while the jelly is breathing with you
  };
  let breathK = 1;
  function save() { try { store.setItem('jhappad', JSON.stringify({ count: state.count, best: state.best, hue: state.hue, face: state.face })); } catch (_) {} }

  let W = 0, H = 0, DPR = 1, R = 100;
  const home = { x: 0, y: 0 };

  /* ---------- the jelly ---------- */
  const N = 44;
  const pts = [];          // boundary points
  const body = { ox: 0, oy: 0, vx: 0, vy: 0, rot: 0, vr: 0, sx: 0, sy: 0 }; // centre offset, spin, squash
  for (let i = 0; i < N; i++) pts.push({ x: 0, y: 0, vx: 0, vy: 0, a: (i / N) * Math.PI * 2 });
  const rest = i => {
    const a = pts[i].a + body.rot;
    // a slightly pear-shaped blob: wider cheeks, softer chin
    const k = 1 + 0.06 * Math.cos(2 * pts[i].a) - 0.04 * Math.sin(pts[i].a);
    return { x: Math.cos(a) * R * k * 1.04 * breathK, y: Math.sin(a) * R * k * 0.98 * breathK };
  };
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
    R = Math.max(70, Math.min(W * 0.36, (H - top - bottom) * 0.38, 260));
    resetBlob();
  }

  /* ---------- face ---------- */
  const face = { look: { x: 0, y: 0 }, squint: 0, dizzy: 0, shock: 0, blushL: 0, blushR: 0, blink: 0, nextBlink: 2, grin: 0 };
  const FACES = ['round', 'sleepy', 'cat', 'grumpy'];

  /* ---------- effects ---------- */
  const prints = [];   // handprints, in blob-local coordinates
  const parts = [];    // stars, drops
  const words = [];    // comic words
  const ripples = [];  // tabla rings
  let shake = 0, flash = 0;

  /* ---------- sound ---------- */
  let ac = null, out = null, noiseBuf = null;
  function audio() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return ac; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    out = ac.createGain(); out.gain.value = 0.9;
    out.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ac;
  }
  function env(gainNode, t, a, peak, dec) {
    gainNode.gain.setValueAtTime(0.0001, t);
    gainNode.gain.exponentialRampToValueAtTime(peak, t + a);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  function noise(t, dur, type, freq, q, peak, dec, pan) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const e = ac.createGain(); env(e, t, 0.001, peak, dec);
    const p = ac.createStereoPanner ? ac.createStereoPanner() : null;
    s.connect(f).connect(e);
    if (p) { p.pan.value = pan; e.connect(p).connect(out); } else e.connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur);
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
    let node = o.connect(e);
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; node = e.connect(p); node.connect(out); } else e.connect(out);
    o.start(t); o.stop(t + a + dec + 0.05);
  }
  function voice(t, s, pan) {
    // a cartoon "oof": a buzzy source through two vowel formants, pitch falling
    const o = ac.createOscillator(); o.type = 'sawtooth';
    const f0 = 210 + Math.random() * 60;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + 0.32);
    const e = ac.createGain(); env(e, t, 0.02, 0.22 * s, 0.34);
    const p = ac.createStereoPanner ? ac.createStereoPanner() : null;
    for (const [fr, q, gn] of [[650, 6, 1], [1100, 8, 0.6]]) {
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = q;
      const fg = ac.createGain(); fg.gain.value = gn;
      o.connect(f).connect(fg).connect(e);
    }
    if (p) { p.pan.value = pan; e.connect(p).connect(out); } else e.connect(out);
    o.start(t); o.stop(t + 0.42);
  }
  function slapSound(s, pan) {
    if (!state.sound || !audio()) return;
    const t = ac.currentTime + 0.005;
    noise(t, 0.25, 'bandpass', 1500 + 1800 * s, 0.7, 0.5 + 0.6 * s, 0.05 + 0.09 * s, pan);   // the smack
    noise(t, 0.05, 'highpass', 4200, 0.5, 0.25 + 0.4 * s, 0.018, pan);                         // the crack
    tone(t, 'sine', 170 + 40 * s, 55, 0.09, 0.35 + 0.5 * s, 0.002, 0.12, pan);               // the thump
    // the jelly's wobble: a boing that gets sillier with power
    const b = 180 + Math.random() * 120;
    tone(t + 0.02, 'triangle', b, b * (Math.random() < 0.5 ? 0.6 : 1.5), 0.35 + 0.3 * s, 0.07 + 0.08 * s, 0.01, 0.4 + 0.5 * s, pan, 9 + 6 * s);
    if (s > 0.55) voice(t + 0.04, s, pan * 0.5);
  }
  function tablaSound(zone, s, pan) {
    if (!state.sound || !audio()) return;
    const t = ac.currentTime + 0.005;
    if (zone === 'dha') {          // centre: deep bayan-like boom that bends
      tone(t, 'sine', 120 + 30 * s, 72, 0.25, 0.7 * (0.5 + s / 2), 0.004, 0.55, pan);
      tone(t, 'sine', 240, 150, 0.2, 0.15 * s, 0.004, 0.3, pan);
      noise(t, 0.05, 'lowpass', 900, 0.7, 0.2 + 0.2 * s, 0.03, pan);
    } else if (zone === 'na') {    // rim: a bright ringing note
      const f = 520 + Math.random() * 8;
      for (const [m, gn, d] of [[1, 0.4, 0.5], [2.01, 0.16, 0.32], [2.98, 0.1, 0.22], [4.1, 0.05, 0.14]]) tone(t, 'sine', f * m, f * m * 0.995, 0.4, gn * (0.4 + 0.6 * s), 0.002, d, pan);
      noise(t, 0.03, 'highpass', 3000, 0.6, 0.2, 0.015, pan);
    } else {                        // middle: a dry "tin" with a short ring
      const f = 700;
      tone(t, 'sine', f, f, 0.1, 0.22 * (0.4 + 0.6 * s), 0.002, 0.14, pan);
      noise(t, 0.06, 'bandpass', 2200, 1.4, 0.3 + 0.3 * s, 0.04, pan);
    }
  }
  function squishSound(amt) {
    if (!state.sound || !ac || ac.state !== 'running' || Math.random() > 0.25) return;
    const t = ac.currentTime;
    tone(t, 'sine', 90 + Math.random() * 60, 60, 0.1, 0.03 * amt, 0.01, 0.08, 0);
  }

  /* ---------- slapping ---------- */
  const WORDS = [
    [0.00, 'थप', 'thap'],
    [0.30, 'थप्पड़!', 'thappad!'],
    [0.55, 'झापड़!!', 'jhaapad!!'],
    [0.78, 'चटाक!!!', 'chataak!!!'],
    [0.95, 'महा झापड़', 'maha jhaapad'],
  ];
  const BOLS = { dha: ['धा', 'dha'], tin: ['तिन', 'tin'], na: ['ना', 'na'] };

  function slap(hx, hy, dx, dy, s, now, source) {
    s = clamp(s, 0.05, 1);
    if (state.breath && source !== 'test') { state.breath = null; }
    const c = centre();
    const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    const pan = clamp((hx - c.x) / R, -1, 1) * 0.8;
    const zoneR = Math.hypot(hx - c.x, hy - c.y) / R;
    const tabla = state.mode === 'tabla';
    const kick = tabla ? 0.45 : 1;

    // push the points near the hit, along the swipe
    for (const p of pts) {
      const d = Math.hypot(p.x - hx, p.y - hy) / R;
      const f = Math.exp(-d * d * 2.2);
      p.vx += dx * s * R * 11 * f * kick;
      p.vy += dy * s * R * 11 * f * kick;
      // a little outward pop too, so it bulges
      const ox = p.x - c.x, oy = p.y - c.y, ol = Math.hypot(ox, oy) || 1;
      p.vx += (ox / ol) * s * R * 3 * f * kick;
      p.vy += (oy / ol) * s * R * 3 * f * kick;
    }
    body.vx += dx * s * R * 3.6 * kick;
    body.vy += dy * s * R * 3.6 * kick;
    const cross = ((hx - c.x) * dy - (hy - c.y) * dx) / R;
    body.vr += cross * s * 7 * kick;

    // face
    face.look.x = -dx; face.look.y = -dy;
    face.squint = 1;
    face.shock = Math.max(face.shock, 0.4 + s * 0.6);
    if (s > 0.7 && !tabla) face.dizzy = 1.6 + s;
    if (hx < c.x) face.blushL = clamp(face.blushL + s * 0.7, 0, 1.4); else face.blushR = clamp(face.blushR + s * 0.7, 0, 1.4);

    // handprint, stored relative to the blob so it travels with it
    const lx = hx - c.x, ly = hy - c.y;
    const ca = Math.cos(-body.rot), sa = Math.sin(-body.rot);
    prints.push({ x: lx * ca - ly * sa, y: lx * sa + ly * ca, ang: Math.atan2(dy, dx) - body.rot, s: 0.75 + s * 0.45, t: now, life: tabla ? 2.5 : 7, a: tabla ? 0.25 : 0.5 + s * 0.35 });
    if (prints.length > 24) prints.shift();

    // particles
    const n = Math.round(4 + s * 18);
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 2.4;
      const v = (200 + Math.random() * 600) * (0.4 + s);
      parts.push({ x: hx, y: hy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, t: now, life: 0.5 + Math.random() * 0.6,
        kind: tabla ? 'note' : (Math.random() < 0.6 ? 'star' : 'drop'), r: 4 + Math.random() * 6 * (0.5 + s), spin: (Math.random() - 0.5) * 10 });
    }
    if (parts.length > 300) parts.splice(0, parts.length - 300);

    // the word
    let zone = null;
    if (tabla) {
      zone = zoneR < 0.42 ? 'dha' : zoneR < 0.78 ? 'tin' : 'na';
      const [hi, en] = BOLS[zone];
      words.push({ x: hx, y: hy - R * 0.25, hi, en, s: 0.55 + s * 0.4, t: now, rot: (Math.random() - 0.5) * 0.3, hue: zone === 'dha' ? 30 : zone === 'na' ? 190 : 120, tabla: true });
      ripples.push({ x: hx, y: hy, t: now, s });
      tablaSound(zone, s, pan);
    } else {
      let w = WORDS[0];
      for (const x of WORDS) if (s >= x[0]) w = x;
      words.push({ x: clamp(hx, W * 0.3, W * 0.7), y: hy - R * 0.35, hi: w[1], en: w[2], s: 0.6 + s * 0.5, t: now, rot: (Math.random() - 0.5) * 0.5, hue: 50 - s * 50 });
      slapSound(s, pan);
    }
    if (words.length > 8) words.shift();

    if (!reduceMotion) { shake = Math.max(shake, (tabla ? 4 : 18) * s); flash = Math.max(flash, tabla ? 0 : s * 0.12); }
    if (navigator.vibrate && s > 0.3 && !tabla) { try { navigator.vibrate(Math.round(10 + s * 40)); } catch (_) {} }

    // score
    const power = Math.round(s * 100);
    state.count++;
    state.combo = now - state.lastSlap < 0.8 ? state.combo + 1 : 1;
    state.lastSlap = now;
    if (power > state.best && !tabla) {
      if (state.best > 0 && power >= 60) toast(`New best slap: ${power}`);
      state.best = power;
    }
    if (state.combo === 10) toast('Ten in a row. The jelly would like a word.');
    if (state.combo === 25) toast('Twenty-five! Someone get this jelly an ice pack.');
    meter(power, source);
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

  /* ---------- input: swipes slap, slow drags squish ---------- */
  const pointers = new Map();
  function inBlob(x, y, pad = 1.08) { const c = centre(); return Math.hypot(x - c.x, y - c.y) < R * pad; }
  cv.addEventListener('pointerdown', e => {
    audio();
    cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
    const t = performance.now() / 1000;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, hist: [{ x: e.clientX, y: e.clientY, t }], lastHit: -9, inside: inBlob(e.clientX, e.clientY), down: t });
    if (state.mode === 'tabla' && inBlob(e.clientX, e.clientY, 1.0)) {
      // in tabla mode a tap is a stroke: strength from how quickly the finger lands is unknown, so use pressure if there is any
      const pr = e.pressure && e.pressure !== 0.5 ? e.pressure : 0.6;
      const c = centre();
      slap(e.clientX, e.clientY, e.clientX - c.x || 0.01, e.clientY - c.y || 0.01, 0.35 + pr * 0.5, t, 'tap');
      pointers.get(e.pointerId).lastHit = t;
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
      const speed = Math.hypot(vx, vy) / R; // in blob radii per second
      const nowIn = inBlob(x, y);
      // a fast stroke that is over the face, or just crossed into it, is a slap
      if (nowIn && speed > 3.2 && t - p.lastHit > 0.22) {
        const s = clamp((speed - 3.2) / 22, 0, 1) ** 0.8;
        slap(x, y, vx, vy, s, t, 'swipe');
        p.lastHit = t;
      } else if (nowIn) {
        // a slow drag: dent the jelly where the finger is
        squish(x, y, x - p.x, y - p.y);
      }
      p.inside = nowIn; p.x = x; p.y = y;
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

  /* ---------- air slap: swing the phone ---------- */
  let airLast = 0, airPeak = 0, airArmed = true;
  function onMotion(e) {
    if (!state.air) return;
    const a = e.acceleration && e.acceleration.x != null ? e.acceleration : null;
    let ax, ay, mag;
    if (a) { ax = a.x || 0; ay = a.y || 0; mag = Math.hypot(ax, ay, a.z || 0); }
    else {
      const ag = e.accelerationIncludingGravity; if (!ag) return;
      ax = ag.x || 0; ay = ag.y || 0; mag = Math.abs(Math.hypot(ax, ay, ag.z || 0) - 9.81);
    }
    const t = performance.now() / 1000;
    if (mag > 14 && airArmed && t - airLast > 0.35) {
      airArmed = false; airLast = t; airPeak = mag;
      const s = clamp((mag - 14) / 26, 0.1, 1);
      const c = centre();
      const side = ax > 0 ? -1 : 1; // swing right, slap lands from the left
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

  /* ---------- controls ---------- */
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
    state.mode = b.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b));
    toast(state.mode === 'tabla' ? 'Tabla: tap the middle for dha, the ring for tin, the edge for na' : 'Jelly: swipe to slap');
    audio();
  }));
  $('btnAir').addEventListener('click', () => setAir(!state.air));
  $('btnFace').addEventListener('click', () => {
    state.hue = (state.hue + 50 + Math.random() * 120) % 360;
    state.face = (state.face + 1) % FACES.length;
    face.blushL = face.blushR = 0; prints.length = 0;
    body.vy -= R * 3; body.vr += (Math.random() - 0.5) * 4;
    save();
  });
  $('btnSound').addEventListener('click', () => {
    state.sound = !state.sound;
    $('btnSound').textContent = state.sound ? '🔊' : '🔇';
    $('btnSound').setAttribute('aria-label', state.sound ? 'Sound on' : 'Sound off');
  });
  window.addEventListener('keydown', e => {
    if (e.target && /^(INPUT|TEXTAREA|BUTTON|A)$/.test(e.target.tagName)) return;
    if (document.body.classList.contains('sheet-open')) return;
    if (e.key === ' ' || e.key === 'Enter') { // a keyboard slap, for anyone without a pointer
      e.preventDefault(); audio();
      const c = centre(), side = Math.random() < 0.5 ? -1 : 1;
      slap(c.x + side * R * 0.7, c.y, -side, 0, 0.4 + Math.random() * 0.5, performance.now() / 1000, 'key');
    }
  });

  /* ---------- physics ---------- */
  const STEP = 1 / 240;
  function physics(dt) {
    const kRest = 210, kNb = 260, damp = 5.5;
    const kBody = 60, dBody = 5.2, kRot = 40, dRot = 4.5;
    // body: offset springs home, spin springs upright
    body.vx += (-kBody * body.ox - dBody * body.vx) * dt;
    body.vy += (-kBody * body.oy - dBody * body.vy) * dt;
    body.vr += (-kRot * body.rot - dRot * body.vr) * dt;
    body.ox += body.vx * dt; body.oy += body.vy * dt; body.rot += body.vr * dt;
    // keep it on screen
    const mx = Math.max(R * 0.3, Math.min(W * 0.5 - R * 0.7, R * 0.8));
    if (Math.abs(body.ox) > mx) { body.ox = Math.sign(body.ox) * mx; body.vx *= -0.4; }
    if (Math.abs(body.oy) > R * 0.6) { body.oy = Math.sign(body.oy) * R * 0.6; body.vy *= -0.4; }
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

  /* ---------- drawing ---------- */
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
    // how squashed the blob is now, measured from its points
    const c = centre();
    let sx = 0, sy = 0;
    for (const p of pts) { sx += Math.abs(p.x - c.x); sy += Math.abs(p.y - c.y); }
    return { x: sx / N / (R * 0.64), y: sy / N / (R * 0.64) };
  }
  function drawHand(x, y, ang, s, a, col) {
    g.save();
    g.translate(x, y); g.rotate(ang + Math.PI / 2); g.scale(s * R / 120, s * R / 120);
    g.fillStyle = col.replace('A', a.toFixed(3));
    g.beginPath(); g.ellipse(0, 18, 30, 34, 0, 0, Math.PI * 2); g.fill();          // palm
    const fingers = [[-26, -22, -0.28, 9, 26], [-10, -34, -0.08, 9.5, 32], [6, -36, 0.06, 9.5, 33], [21, -28, 0.2, 9, 28]];
    for (const [fx, fy, r, w, l] of fingers) { g.save(); g.translate(fx, fy); g.rotate(r); g.beginPath(); g.ellipse(0, 0, w, l, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    g.save(); g.translate(36, 22); g.rotate(0.9); g.beginPath(); g.ellipse(0, 0, 9, 22, 0, 0, Math.PI * 2); g.fill(); g.restore(); // thumb
    g.restore();
  }
  function drawEye(x, y, side, t) {
    const er = R * 0.13;
    const kind = FACES[state.face];
    g.save(); g.translate(x, y);
    if (face.dizzy > 0) {
      // spiral eyes
      g.strokeStyle = '#2a0f18'; g.lineWidth = Math.max(2, R * 0.022);
      g.beginPath();
      for (let k = 0; k < 40; k++) {
        const a = k * 0.45 + t * 9 * side, r = (k / 40) * er;
        g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      g.stroke(); g.restore(); return;
    }
    const closed = Math.max(face.squint, face.blink);
    if (closed > 0.55) {
      g.strokeStyle = '#2a0f18'; g.lineWidth = Math.max(2.5, R * 0.03); g.lineCap = 'round';
      const m = -side; // > on the left eye, < on the right: squeezed shut toward the nose
      g.beginPath(); g.moveTo(-er * m, -er * 0.5); g.lineTo(er * 0.6 * m, 0); g.lineTo(-er * m, er * 0.5);
      g.stroke(); g.restore(); return;
    }
    const open = 1 - closed;
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(0, 0, er, er * (kind === 'sleepy' ? 0.55 : 1) * (0.2 + 0.8 * open), 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a0f18';
    const px = face.look.x * er * 0.4, py = face.look.y * er * 0.4;
    if (kind === 'cat') { g.beginPath(); g.ellipse(px, py, er * 0.22, er * 0.62 * open, 0, 0, Math.PI * 2); g.fill(); }
    else { g.beginPath(); g.arc(px, py, er * (0.45 + face.shock * 0.12) * Math.min(1, open + 0.3), 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.beginPath(); g.arc(px - er * 0.15, py - er * 0.2, er * 0.12, 0, Math.PI * 2); g.fill();
    if (kind === 'grumpy') { // heavy brow
      g.strokeStyle = '#2a0f18'; g.lineWidth = Math.max(3, R * 0.035); g.lineCap = 'round';
      g.beginPath(); g.moveTo(-er * 1.1, -er * (1.1 - side * 0.35)); g.lineTo(er * 1.1, -er * (1.1 + side * 0.35)); g.stroke();
    }
    if (kind === 'sleepy') { // a heavy lid
      g.fillStyle = `hsl(${state.hue}, 70%, 62%)`;
      g.beginPath(); g.ellipse(0, -er * 0.25, er * 1.05, er * 0.55, 0, Math.PI, 0); g.fill();
    }
    g.restore();
  }
  function drawTag(x, y, t, scale) {
    // a strip of white tape with the name written on it in marker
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
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.fillRect(-pw / 2 + 3, -ph / 2 + 4, pw, ph);
    g.fillStyle = '#fffaf0';
    g.beginPath();
    // torn ends
    g.moveTo(-pw / 2, -ph / 2);
    g.lineTo(pw / 2, -ph / 2);
    for (let i = 0; i <= 6; i++) g.lineTo(pw / 2 + (i % 2 ? -4 : 2), -ph / 2 + (ph * i) / 6);
    g.lineTo(-pw / 2, ph / 2);
    for (let i = 6; i >= 0; i--) g.lineTo(-pw / 2 + (i % 2 ? 4 : -2), -ph / 2 + (ph * i) / 6);
    g.closePath(); g.fill();
    g.fillStyle = '#c0283f';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.scale(k, 1); g.fillText(name, 0, fs * 0.06); g.restore();
    g.restore();
  }
  function drawFace(t) {
    const c = centre();
    const st = stretch();
    g.save();
    g.translate(c.x, c.y); g.rotate(body.rot); g.scale(clamp(st.x, 0.7, 1.4), clamp(st.y, 0.7, 1.4));
    // the face lags a little behind the body, which reads as weight
    g.translate(-body.vx * 0.012, -body.vy * 0.012);
    // cheeks
    for (const [side, b] of [[-1, face.blushL], [1, face.blushR]]) {
      const a = 0.18 + Math.min(1, b) * 0.55;
      const gr = g.createRadialGradient(side * R * 0.52, R * 0.14, 0, side * R * 0.52, R * 0.14, R * (0.2 + 0.12 * Math.min(1, b)));
      gr.addColorStop(0, `rgba(255, 60, 90, ${a})`); gr.addColorStop(1, 'rgba(255, 60, 90, 0)');
      g.fillStyle = gr; g.beginPath(); g.arc(side * R * 0.52, R * 0.14, R * 0.34, 0, Math.PI * 2); g.fill();
    }
    if (state.name) drawTag(0, -R * 0.58, t, 1);
    drawEye(-R * 0.32, -R * 0.14, -1, t);
    drawEye(R * 0.32, -R * 0.14, 1, t);
    // mouth
    g.strokeStyle = '#2a0f18'; g.fillStyle = '#5a1222'; g.lineWidth = Math.max(2.5, R * 0.03); g.lineCap = 'round';
    const my = R * 0.3;
    if (face.shock > 0.15) {
      const o = face.shock;
      g.beginPath(); g.ellipse(Math.sin(t * 30) * R * 0.01 * o, my, R * (0.07 + 0.08 * o), R * (0.06 + 0.14 * o), 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff7a95'; g.beginPath(); g.ellipse(0, my + R * 0.06 * o, R * 0.06 * o, R * 0.04 * o, 0, 0, Math.PI * 2); g.fill();
    } else if (face.dizzy > 0) {
      g.beginPath();
      for (let k = 0; k <= 20; k++) { const x = (k / 20 - 0.5) * R * 0.4; g[k ? 'lineTo' : 'moveTo'](x, my + Math.sin(k * 1.2 + t * 12) * R * 0.03); }
      g.stroke();
    } else {
      const kind = FACES[state.face];
      const smile = kind === 'grumpy' ? -0.6 + face.grin : 0.6 + face.grin * 0.6;
      if (kind === 'cat') {
        g.beginPath(); g.arc(-R * 0.06, my - R * 0.02, R * 0.06, 0.1 * Math.PI, 0.9 * Math.PI); g.arc(R * 0.06, my - R * 0.02, R * 0.06, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
      } else {
        g.beginPath(); g.moveTo(-R * 0.16, my); g.quadraticCurveTo(0, my + R * 0.16 * smile, R * 0.16, my); g.stroke();
      }
    }
    g.restore();
  }
  function drawBlob(t) {
    const c = centre();
    const tabla = state.mode === 'tabla';
    // shadow
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath(); g.ellipse(home.x, home.y + R * 1.12, R * (0.85 - body.oy / R * 0.1), R * 0.14, 0, 0, Math.PI * 2); g.fill();
    // body
    blobPath();
    const hue = tabla ? 28 : state.hue;
    const gr = g.createRadialGradient(c.x - R * 0.35, c.y - R * 0.45, R * 0.1, c.x, c.y, R * 1.15);
    if (tabla) { gr.addColorStop(0, '#f3dcb4'); gr.addColorStop(0.7, '#d9b483'); gr.addColorStop(1, '#8a5a2c'); }
    else { gr.addColorStop(0, `hsl(${hue}, 95%, 86%)`); gr.addColorStop(0.55, `hsl(${hue}, 82%, 68%)`); gr.addColorStop(1, `hsl(${hue}, 70%, 42%)`); }
    g.fillStyle = gr; g.fill();
    g.save();
    blobPath(); g.clip();
    if (tabla) {
      // the black syahi in the middle and the rim rings
      g.fillStyle = '#1b1414'; g.beginPath(); g.arc(c.x + body.vx * 0.003, c.y + body.vy * 0.003, R * 0.4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(90, 50, 20, .55)'; g.lineWidth = R * 0.05;
      g.beginPath(); g.arc(c.x, c.y, R * 0.8, 0, Math.PI * 2); g.stroke();
      g.lineWidth = R * 0.015; g.beginPath(); g.arc(c.x, c.y, R * 0.92, 0, Math.PI * 2); g.stroke();
    }
    // handprints, carried with the blob
    const ca = Math.cos(body.rot), sa = Math.sin(body.rot);
    for (let i = prints.length - 1; i >= 0; i--) {
      const p = prints[i], age = t - p.t;
      if (age > p.life) { prints.splice(i, 1); continue; }
      const a = p.a * (1 - age / p.life) * Math.min(1, age * 20);
      drawHand(c.x + p.x * ca - p.y * sa, c.y + p.x * sa + p.y * ca, p.ang + body.rot, p.s, a, tabla ? 'rgba(255,255,255,A)' : 'rgba(225, 20, 60, A)');
    }
    // a soft highlight
    const hl = g.createRadialGradient(c.x - R * 0.4, c.y - R * 0.55, 0, c.x - R * 0.4, c.y - R * 0.55, R * 0.5);
    hl.addColorStop(0, 'rgba(255,255,255,.45)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hl; g.fillRect(c.x - R * 1.5, c.y - R * 1.5, R * 3, R * 3);
    g.restore();
    blobPath(); g.strokeStyle = tabla ? 'rgba(60, 30, 10, .6)' : `hsla(${hue}, 60%, 30%, .5)`; g.lineWidth = 2; g.stroke();
    if (!tabla) drawFace(t);
    else drawTablaFace(t);
  }
  function drawTablaFace(t) {
    // in tabla mode the face is small and on the rim, watching nervously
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
  function drawEffects(t, dt) {
    // tabla ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i], age = t - r.t;
      if (age > 0.7) { ripples.splice(i, 1); continue; }
      g.strokeStyle = `rgba(255, 220, 160, ${(1 - age / 0.7) * 0.6})`; g.lineWidth = 2;
      g.beginPath(); g.arc(r.x, r.y, 10 + age * R * (1.2 + r.s), 0, Math.PI * 2); g.stroke();
    }
    // particles
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], age = t - p.t;
      if (age > p.life) { parts.splice(i, 1); continue; }
      p.vy += 900 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt;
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
      } else {
        g.fillStyle = `rgba(255, 240, 210, ${a})`; g.font = `${Math.round(p.r * 3)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('♪', 0, 0);
      }
      g.restore();
    }
    // comic words
    for (let i = words.length - 1; i >= 0; i--) {
      const w = words[i], age = t - w.t, life = w.tabla ? 0.6 : 1.1;
      if (age > life) { words.splice(i, 1); continue; }
      const pop = age < 0.12 ? age / 0.12 : 1;
      const sc = w.s * (0.6 + 0.5 * pop + (age < 0.12 ? 0.25 * Math.sin(pop * Math.PI) : 0));
      const a = age > life * 0.6 ? 1 - (age - life * 0.6) / (life * 0.4) : 1;
      g.save(); g.translate(w.x, w.y - age * 40); g.rotate(w.rot); g.scale(sc, sc); g.globalAlpha = a;
      const fs = Math.max(22, Math.min(R * 0.36, W * 0.085));
      if (!w.tabla) {
        // a spiky burst behind the word
        g.fillStyle = `hsl(${w.hue}, 100%, 60%)`;
        g.beginPath();
        for (let k = 0; k < 22; k++) { const rr = (k % 2 ? 0.62 : 1) * fs * 2.1; const an = k * Math.PI / 11; g[k ? 'lineTo' : 'moveTo'](Math.cos(an) * rr * 1.3, Math.sin(an) * rr * 0.8); }
        g.closePath(); g.fill();
        g.strokeStyle = '#2a0f18'; g.lineWidth = 3; g.stroke();
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `900 ${fs}px "Noto Sans Devanagari", system-ui, sans-serif`;
      g.lineWidth = fs * 0.14; g.strokeStyle = '#2a0f18'; g.lineJoin = 'round';
      g.strokeText(w.hi, 0, -fs * 0.18); g.fillStyle = w.tabla ? `hsl(${w.hue}, 90%, 75%)` : '#fff'; g.fillText(w.hi, 0, -fs * 0.18);
      g.font = `800 ${fs * 0.38}px system-ui, sans-serif`;
      g.lineWidth = fs * 0.08; g.strokeText(w.en.toUpperCase(), 0, fs * 0.55); g.fillStyle = '#ffe7a8'; g.fillText(w.en.toUpperCase(), 0, fs * 0.55);
      g.restore();
    }
    if (state.breath && state.breath.label) {
      const c = centre();
      g.save(); g.textAlign = 'center';
      g.font = `700 ${Math.max(20, R * 0.17)}px system-ui, sans-serif`; g.fillStyle = 'rgba(255, 243, 246, .92)';
      g.fillText(`${state.breath.label} · ${state.breath.n}`, c.x, home.y + R * 1.42);
      g.font = `500 ${Math.max(12, R * 0.08)}px system-ui, sans-serif`; g.fillStyle = 'rgba(201, 166, 178, .9)';
      g.fillText(`breath ${state.breath.round} of 4 · slap to stop`, c.x, home.y + R * 1.42 + Math.max(22, R * 0.15));
      g.restore();
    }
    // combo
    const sinceSlap = t - state.lastSlap;
    if (state.combo >= 3 && sinceSlap < 0.8) {
      g.save(); g.globalAlpha = 1 - sinceSlap / 0.8;
      g.font = `900 ${Math.max(20, R * 0.2)}px system-ui`; g.textAlign = 'center';
      g.fillStyle = '#ffd36b'; g.fillText(`${state.combo}× combo`, centre().x, centre().y + R * 1.42);
      g.restore();
    }
  }
  function drawBackground(t) {
    const gr = g.createRadialGradient(home.x, home.y, 0, home.x, home.y, Math.max(W, H) * 0.8);
    gr.addColorStop(0, state.mode === 'tabla' ? '#2a1a10' : '#2b1420');
    gr.addColorStop(1, '#120a0e');
    g.fillStyle = gr; g.fillRect(-40, -40, W + 80, H + 80);
    // soft rays that turn slowly
    g.save(); g.translate(home.x, home.y); g.rotate(t * 0.03);
    g.fillStyle = 'rgba(255,255,255,.025)';
    for (let k = 0; k < 12; k++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.max(W, H), -60); g.lineTo(Math.max(W, H), 60); g.closePath(); g.fill(); }
    g.restore();
  }

  /* ---------- loop ---------- */
  let last = performance.now() / 1000, acc = 0;
  function frame() {
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, t - last); last = t;
    if (document.body.classList.contains('sheet-open')) { requestAnimationFrame(frame); return; } // nothing to see under the sheet
    acc += dt;
    breathK = 1;
    if (state.breath) {
      const bt = t - state.breath.t0, cyc = 10, rounds = 4;
      if (bt > cyc * rounds) { state.breath = null; toast('That was four breaths. The jelly feels better too.'); }
      else {
        const ph = bt % cyc;
        const e = x => 0.5 - 0.5 * Math.cos(Math.PI * x);
        breathK = 1 + 0.16 * (ph < 4 ? e(ph / 4) : 1 - e((ph - 4) / 6));
        state.breath.label = ph < 4 ? 'breathe in' : 'breathe out';
        state.breath.n = ph < 4 ? Math.ceil(4 - ph) : Math.ceil(10 - ph);
        state.breath.round = Math.floor(bt / cyc) + 1;
        face.squint = 0; face.grin = Math.max(face.grin, 0.5);
        if (ph < 4) face.blink = Math.max(face.blink, 0.6); // eyes soft while breathing in
      }
    }
    while (acc >= STEP) { physics(STEP); acc -= STEP; }
    // face timers
    face.squint = Math.max(0, face.squint - dt * 4);
    face.shock = Math.max(0, face.shock - dt * 1.6);
    face.dizzy = Math.max(0, face.dizzy - dt);
    face.grin = Math.max(0, face.grin - dt * 0.4);
    face.blushL = Math.max(0, face.blushL - dt * 0.05);
    face.blushR = Math.max(0, face.blushR - dt * 0.05);
    face.look.x *= Math.pow(0.3, dt); face.look.y *= Math.pow(0.3, dt);
    face.nextBlink -= dt;
    if (face.nextBlink < 0) { face.blink = 1; face.nextBlink = 2 + Math.random() * 4; }
    face.blink = Math.max(0, face.blink - dt * 7);
    shake *= Math.pow(0.001, dt); flash *= Math.pow(0.002, dt);

    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (shake > 0.3) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawBackground(t);
    drawBlob(t);
    drawEffects(t, dt);
    if (flash > 0.005) { g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = `rgba(255, 240, 240, ${flash})`; g.fillRect(0, 0, W, H); }
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  resize();
  hud();
  requestAnimationFrame(frame);

  // for tests
  function setName(n) {
    state.name = (n || '').trim().slice(0, 40);
    try { state.name ? sessionStorage.setItem('jhappad-name', state.name) : sessionStorage.removeItem('jhappad-name'); } catch (_) {}
    body.vy -= R * 2; // a little jump when the tag goes on
  }
  function breathe() { state.breath = { t0: performance.now() / 1000 }; $('hint').classList.add('gone'); }
  window.__jhappad = { state, setName, breathe, toast, audio: () => audio(), get out() { return out; }, home, mood: () => { face.grin = 1; face.shock = 0; face.dizzy = 0; }, slap: (s, side = 1) => { const c = centre(); slap(c.x + side * R * 0.7, c.y, -side, 0, s, performance.now() / 1000, 'test'); }, body, pts, get R() { return R; }, centre };
})();
