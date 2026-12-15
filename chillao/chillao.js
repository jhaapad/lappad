/* Chillao: blow up a balloon creature by holding a button or by shouting at the mic.
   Let go and it rockets round the room blowing a raspberry. Hold on too long and it pops.
   Every creature pops at its own secret size, so each one is a small bet. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('stage'), g = cv.getContext('2d');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const lerp = (a, b, t) => a + (b - a) * t;

  const KINDS = [
    { name: 'Gubbu', kind: 'plain', col: [255, 95, 162] },
    { name: 'Phuggi', kind: 'spikes', col: [255, 196, 64] },
    { name: 'Tondu', kind: 'ears', col: [122, 200, 255] },
    { name: 'Bubloo', kind: 'octo', col: [178, 120, 255] },
    { name: 'Fulki', kind: 'long', col: [110, 230, 170] },
    { name: 'Laddoo', kind: 'ears', col: [255, 140, 90] },
    { name: 'Tinku', kind: 'spikes', col: [255, 110, 120] },
    { name: 'Jhumri', kind: 'octo', col: [90, 210, 230] },
  ];

  const store = (() => { try { return localStorage; } catch (_) { return null; } })();
  const saved = (() => { try { return JSON.parse(store.getItem('chillao') || '{}'); } catch (_) { return {}; } })();
  const S = {
    phase: 'ready', points: 0, best: saved.best || 0, pops: saved.pops || 0, freed: saved.freed || 0,
    mic: false, level: 0, holding: false, sound: true, t: 0, shake: 0, flash: 0,
  };
  const save = () => { try { store.setItem('chillao', JSON.stringify({ best: S.best, pops: S.pops, freed: S.freed })); } catch (_) {} };

  let W = 0, H = 0, DPR = 1, R0 = 40;
  const home = { x: 0, y: 0 };
  function resize() {
    DPR = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    R0 = Math.min(W * 0.5, H - 230) * 0.2;
    home.x = W / 2; home.y = clamp(H * 0.5, 160 + R0 * 2.2, H - 130 - R0 * 1.4);
  }

  let C = null; // the creature
  const shreds = [], bubbles = [], texts = [];
  let last = 0;
  function newCreature() {
    const k = pick(KINDS.filter(k => !C || k.name !== C.name));
    C = {
      ...k, size: 1, peak: 1, popAt: rnd(1.9, 3.3), x: home.x, y: home.y, vx: 0, vy: 0, rot: 0, vr: 0,
      seed: Math.random() * 100, look: 0, blink: 0, squeakAt: 1.06, landed: false, onFloor: 0,
    };
    C.worryAt = C.popAt * rnd(0.7, 0.88);
    S.phase = 'ready';
    $('result').hidden = true;
    setBtn();
  }

  /* ---------- sound ---------- */
  let ac = null, out = null, noiseBuf = null, air = null, rasp = null;
  function audio() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return ac; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ac = new AC();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 5;
    out = ac.createGain(); out.gain.value = S.sound ? 0.85 : 0; out.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // the rush of air going in
    { const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
      const gn = ac.createGain(); gn.gain.value = 0; src.connect(f).connect(gn).connect(out); src.start(); air = { gn, f }; }
    // the raspberry when it flies: a buzzy tone, chopped by a flutter
    { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 140;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; f.Q.value = 4;
      const chop = ac.createGain(); chop.gain.value = 0.5;
      const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 32;
      const lg = ac.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(chop.gain);
      const gn = ac.createGain(); gn.gain.value = 0;
      o.connect(f).connect(chop).connect(gn).connect(out); o.start(); lfo.start(); rasp = { o, f, lfo, gn }; }
    return ac;
  }
  function squeak(size) {
    if (!ac || !S.sound) return;
    const t = ac.currentTime, o = ac.createOscillator(), gn = ac.createGain();
    o.type = 'triangle';
    const f0 = 260 + size * 160 + rnd(-30, 30);
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * rnd(1.08, 1.3), t + 0.07);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.09, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(gn).connect(out); o.start(t); o.stop(t + 0.1);
  }
  function popSound() {
    if (!ac || !S.sound) return;
    const t = ac.currentTime;
    const n = ac.createBufferSource(); n.buffer = noiseBuf;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
    const ng = ac.createGain(); ng.gain.setValueAtTime(1.4, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(hp).connect(ng).connect(out); n.start(t, rnd(0, 1)); n.stop(t + 0.2);
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    const og = ac.createGain(); og.gain.setValueAtTime(1.1, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.32);
    // bits of rubber pattering down
    for (let i = 0; i < 10; i++) {
      const tt = t + 0.25 + i * rnd(0.04, 0.09), c = ac.createBufferSource(); c.buffer = noiseBuf;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rnd(1800, 4000); bp.Q.value = 3;
      const cg = ac.createGain(); cg.gain.setValueAtTime(0.18, tt); cg.gain.exponentialRampToValueAtTime(0.001, tt + 0.03);
      c.connect(bp).connect(cg).connect(out); c.start(tt, rnd(0, 1.5)); c.stop(tt + 0.04);
    }
  }
  function thud(v) {
    if (!ac || !S.sound) return;
    const t = ac.currentTime, o = ac.createOscillator(), gn = ac.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.1);
    gn.gain.setValueAtTime(0.25 * v, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(gn).connect(out); o.start(t); o.stop(t + 0.15);
  }
  function setLoops(blow, flying) {
    if (!ac) return;
    const t = ac.currentTime;
    air.gn.gain.setTargetAtTime(S.sound ? blow * 0.35 : 0, t, 0.04);
    air.f.frequency.setTargetAtTime(700 + blow * 600 + (C ? C.size * 120 : 0), t, 0.05);
    const a = flying ? clamp(C.size - 0.95, 0, 1.6) : 0;
    rasp.gn.gain.setTargetAtTime(S.sound && flying ? 0.12 + a * 0.12 : 0, t, 0.03);
    if (flying) {
      rasp.o.frequency.setTargetAtTime(110 + a * 90 + Math.sin(S.t * 13) * 25, t, 0.03);
      rasp.lfo.frequency.setTargetAtTime(22 + Math.sin(S.t * 5) * 9 + a * 6, t, 0.05);
      rasp.f.frequency.setTargetAtTime(700 + a * 900, t, 0.05);
    }
  }

  /* ---------- the mic ---------- */
  let analyser = null, buf = null, stream = null;
  async function micOn() {
    audio();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const src = ac.createMediaStreamSource(stream);
      analyser = ac.createAnalyser(); analyser.fftSize = 1024; buf = new Float32Array(analyser.fftSize);
      src.connect(analyser);
      S.mic = true; toast('Shout at it! Louder blows harder'); setBtn();
    } catch (_) {
      S.mic = false; toast('The mic is off, so hold the button instead'); setBtn();
    }
    $('btnMic').setAttribute('aria-pressed', S.mic);
  }
  function micOff() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null; analyser = null; S.mic = false; $('btnMic').setAttribute('aria-pressed', 'false'); setBtn();
  }
  function micLevel() {
    if (!analyser) return 0;
    analyser.getFloatTimeDomainData(buf);
    let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    const rms = Math.sqrt(s / buf.length);
    return clamp((rms - 0.035) / 0.22, 0, 1);
  }

  /* ---------- the game ---------- */
  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2200);
  }
  function setBtn() {
    const b = $('btnBlow');
    if (S.phase === 'fly' || S.phase === 'pop' || S.phase === 'done') { b.textContent = 'Wait for it…'; b.disabled = true; return; }
    b.disabled = false;
    b.textContent = S.mic ? (C && C.size > 1.08 ? 'Let it go!' : 'Shout at it') : (S.holding ? 'Let go to set it free' : 'Hold to blow');
  }
  function score() {
    $('score').innerHTML = `<b>${S.points}</b> pts · best ${S.best}%`;
  }
  function letGo() {
    if (!C || (S.phase !== 'blow' && S.phase !== 'ready') || C.size < 1.08) return;
    S.phase = 'fly';
    const a = -Math.PI / 2 + rnd(-0.6, 0.6);
    C.vx = Math.cos(a) * 200; C.vy = Math.sin(a) * 200; C.vr = rnd(-3, 3);
    setBtn();
  }
  function pop() {
    S.phase = 'pop'; S.shake = 1; S.flash = 1; C.popped = true;
    const r = R0 * C.size;
    for (let i = 0; i < 26; i++) {
      const a = rnd(0, Math.PI * 2), sp = rnd(300, 1100);
      shreds.push({ x: C.x + Math.cos(a) * r * 0.8, y: C.y + Math.sin(a) * r * 0.8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 200,
        r: rnd(6, 16) * (R0 / 40), rot: rnd(0, 6), vr: rnd(-12, 12), col: C.col, kind: 'shred', life: 1 });
    }
    for (const s of [-1, 1]) shreds.push({ x: C.x + s * r * 0.3, y: C.y - r * 0.1, vx: s * rnd(200, 500), vy: rnd(-700, -400), r: R0 * 0.2, rot: 0, vr: rnd(-6, 6), kind: 'eye', life: 1 });
    texts.push({ x: C.x, y: C.y - r * 0.3, t: 0, text: pick(['फट!', 'धड़ाम!', 'पटाक!']) });
    popSound();
    S.pops++; save();
    setTimeout(() => result(false), 1300);
    setBtn();
  }
  function result(ok) {
    S.phase = 'done';
    const pct = Math.round((C.peak - 1) * 100);
    if (ok) {
      S.points += pct; S.freed++;
      const isBest = pct > S.best; if (isBest) S.best = pct;
      save(); score();
      const near = C.peak / C.popAt;
      $('resTitle').textContent = near > 0.93 ? 'That was so close' : near > 0.8 ? 'Brave' : pct > 120 ? 'Nice and big' : 'Free as a bird';
      $('resText').textContent = `${C.name} got ${pct}% bigger and flew round the room. It would have popped at ${Math.round((C.popAt - 1) * 100)}%.${isBest ? ' New best!' : ''}`;
    } else {
      $('resTitle').textContent = `${C.name} popped`;
      $('resText').textContent = `It went at ${pct}% bigger. No points for this one, but your ${S.points} points are safe.`;
    }
    $('result').hidden = false;
    setBtn();
  }

  function step(dt) {
    S.t += dt;
    const blowing = S.phase === 'ready' || S.phase === 'blow';
    let blow = 0;
    if (blowing) {
      if (S.mic) { S.level = lerp(S.level, micLevel(), 0.4); blow = S.level; }
      else blow = S.holding ? 0.75 : 0;
      if (blow > 0.02) {
        if (S.phase === 'ready') { S.phase = 'blow'; $('hint').classList.add('gone'); }
        // harder to push air in as it gets bigger
        C.size += dt * blow * 0.62 / Math.pow(C.size, 0.35);
        C.peak = Math.max(C.peak, C.size);
        for (let i = 0; i < 2; i++) if (Math.random() < blow) bubbles.push({ x: home.x + rnd(-6, 6), y: H - 70, vy: rnd(-500, -300), life: 1, r: rnd(2, 5) });
        if (C.size > C.squeakAt) { squeak(C.size); C.squeakAt = C.size + rnd(0.04, 0.12); }
      } else if (S.phase === 'blow') C.size = Math.max(1, C.size - dt * 0.015);
      if (C.size >= C.popAt) pop();
      $('meterFill').style.width = `${Math.round(blow * 100)}%`;
      // spring back to home spot with a little sway
      C.x += (home.x + Math.sin(S.t * 1.3) * 4 - C.x) * Math.min(1, dt * 6);
      C.y += (home.y - (C.size - 1) * R0 * 0.35 - C.y) * Math.min(1, dt * 6);
      C.rot = Math.sin(S.t * 1.7) * 0.05;
    } else $('meterFill').style.width = '0%';

    if (S.phase === 'fly' || (S.phase === 'done' && C && !C.landed && !C.popped && C.peak > 1)) {
      const r = R0 * C.size;
      if (C.size > 1) {
        // the air leaks out of the knot at the bottom and pushes the other way
        const thrust = 1500 + C.size * 500;
        const nx = Math.sin(C.rot), ny = -Math.cos(C.rot);
        C.vx += nx * thrust * dt; C.vy += ny * thrust * dt;
        C.vr += rnd(-30, 30) * dt;
        C.size = Math.max(1, C.size - dt * (0.32 + C.size * 0.1));
        if (C.size <= 1.001) { C.size = 1; }
      } else C.vy += 900 * dt;
      C.vx *= Math.pow(0.35, dt); C.vy *= Math.pow(0.35, dt); C.vr *= Math.pow(0.4, dt);
      C.vr = clamp(C.vr, -9, 9);
      C.x += C.vx * dt; C.y += C.vy * dt; C.rot += C.vr * dt;
      const floor = H - 110;
      if (C.x < r) { C.x = r; C.vx = Math.abs(C.vx) * 0.7; thud(0.5); }
      if (C.x > W - r) { C.x = W - r; C.vx = -Math.abs(C.vx) * 0.7; thud(0.5); }
      if (C.y < r + 50) { C.y = r + 50; C.vy = Math.abs(C.vy) * 0.7; thud(0.5); }
      if (C.y > floor - r) {
        C.y = floor - r; if (C.vy > 80) thud(Math.min(1, C.vy / 600)); C.vy = -Math.abs(C.vy) * 0.45;
        if (C.size <= 1) { C.vx *= 0.8; C.vr *= 0.7; C.rot *= 0.9; C.onFloor += dt; }
      }
      if (S.phase === 'fly' && C.size <= 1 && C.onFloor > 0.6) { C.landed = true; result(true); }
    }
    setLoops(blowing ? blow : 0, S.phase === 'fly' && C.size > 1);

    for (const b of bubbles) { b.y += b.vy * dt; b.life -= dt * 2.4; }
    for (let i = bubbles.length - 1; i >= 0; i--) if (bubbles[i].life <= 0 || bubbles[i].y < C.y + R0 * C.size * 0.6) bubbles.splice(i, 1);
    for (const s of shreds) {
      s.vy += 1300 * dt; s.vx *= Math.pow(0.5, dt); s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
      if (s.y > H - 110) { s.y = H - 110; s.vy *= -0.3; s.vx *= 0.6; s.vr *= 0.5; }
      if (S.phase !== 'pop' && S.phase !== 'done') s.life -= dt * 2;
    }
    for (let i = shreds.length - 1; i >= 0; i--) if (shreds[i].life <= 0) shreds.splice(i, 1);
    for (const tx of texts) tx.t += dt;
    for (let i = texts.length - 1; i >= 0; i--) if (texts[i].t > 1.2) texts.splice(i, 1);
    S.shake = Math.max(0, S.shake - dt * 3); S.flash = Math.max(0, S.flash - dt * 4);
    C.blink -= dt; if (C.blink < -rnd(2, 5)) C.blink = 0.12;
  }

  /* ---------- drawing ---------- */
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const mix = (c, d, t) => [lerp(c[0], d[0], t), lerp(c[1], d[1], t), lerp(c[2], d[2], t)].map(Math.round);
  function bodyPath(r, ax, stress) {
    g.beginPath();
    const N = 64;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      let k = 1 + 0.025 * Math.sin(a * 3 + S.t * 2 + C.seed) + 0.015 * Math.sin(a * 5 - S.t * 3);
      k += stress * 0.03 * Math.sin(a * 11 + S.t * 40);
      if (C.kind === 'spikes') k += 0.09 * Math.max(0, Math.sin(a * 12)) * (1.5 - Math.min(1.2, C.size * 0.4));
      const x = Math.cos(a) * r * k * ax, y = Math.sin(a) * r * k / ax;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
  }
  function drawCreature() {
    const r = R0 * C.size, sz = C.size;
    const stress = S.phase === 'blow' ? clamp((sz - C.worryAt) / (C.popAt - C.worryAt), 0, 1) : 0;
    const jit = stress * stress * (3 + Math.random() * 4) * (R0 / 40);
    const ax = C.kind === 'long' ? 0.8 : 1;
    const thin = clamp((sz - 1) / 2.4, 0, 1);
    g.save();
    g.translate(C.x + rnd(-jit, jit), C.y + rnd(-jit, jit)); g.rotate(C.rot);
    // shadow on the floor is drawn by caller
    // knot and the bits that hang
    const col = mix(C.col, [255, 255, 255], thin * 0.35);
    g.fillStyle = rgba(mix(C.col, [0, 0, 0], 0.2), 1);
    g.beginPath(); g.moveTo(-R0 * 0.12, r / ax * 0.98); g.lineTo(R0 * 0.12, r / ax * 0.98); g.lineTo(0, r / ax * 0.98 + R0 * 0.22); g.closePath(); g.fill();
    if (C.kind === 'octo') {
      g.strokeStyle = rgba(mix(C.col, [0, 0, 0], 0.1), 1); g.lineCap = 'round'; g.lineWidth = R0 * 0.16;
      for (let i = 0; i < 4; i++) {
        const bx = (i - 1.5) * r * 0.3, by = r * 0.7, sw = Math.sin(S.t * 3 + i) * R0 * 0.25;
        g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + sw, by + R0 * 0.5, bx - sw * 0.5, by + R0 * 0.9); g.stroke();
      }
    }
    if (C.kind === 'ears') {
      g.fillStyle = rgba(col, 1);
      for (const s of [-1, 1]) {
        g.save(); g.translate(s * r * 0.45, -r * 0.78); g.rotate(s * (0.35 + Math.sin(S.t * 2) * 0.05));
        g.beginPath(); g.ellipse(0, -R0 * 0.35, R0 * 0.22 * Math.sqrt(sz), R0 * 0.5 * Math.sqrt(sz), 0, 0, 7); g.fill(); g.restore();
      }
    }
    // body
    const gr = g.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.05, 0, 0, r * 1.1);
    gr.addColorStop(0, rgba(mix(col, [255, 255, 255], 0.6), 1));
    gr.addColorStop(0.55, rgba(col, 0.97 - thin * 0.12));
    gr.addColorStop(1, rgba(mix(C.col, [0, 0, 0], 0.35), 1));
    g.fillStyle = gr; bodyPath(r, ax, stress); g.fill();
    // a shine that gets sharper as the skin gets thin
    g.fillStyle = `rgba(255,255,255,${0.25 + thin * 0.4})`;
    g.beginPath(); g.ellipse(-r * 0.4 * ax, -r * 0.5 / ax, r * 0.16, r * 0.08, -0.7, 0, 7); g.fill();
    // stretch marks when it's close
    if (stress > 0.3) {
      g.strokeStyle = `rgba(255,255,255,${(stress - 0.3) * 0.5})`; g.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) { const a = C.seed + i * 1.3; g.beginPath(); g.arc(0, 0, r * 0.85, a, a + 0.25); g.stroke(); }
    }
    // face: the eyes drift apart as it grows, which is the funny part
    const eyeR = R0 * 0.2 * Math.pow(sz, 0.45) * (1 + stress * 0.35);
    const sep = r * 0.32, ey = -r * 0.12 / ax;
    const flying = S.phase === 'fly' && sz > 1;
    for (const s of [-1, 1]) {
      const ex = s * sep;
      if (C.blink > 0 && !flying) { g.strokeStyle = '#2a1238'; g.lineWidth = 3; g.beginPath(); g.moveTo(ex - eyeR, ey); g.lineTo(ex + eyeR, ey); g.stroke(); continue; }
      if (flying) {
        // spinning eyes
        g.strokeStyle = '#2a1238'; g.lineWidth = 2.5; g.fillStyle = '#fff';
        g.beginPath(); g.arc(ex, ey, eyeR, 0, 7); g.fill();
        g.beginPath(); for (let k = 0; k < 20; k++) { const a = k * 0.6 + S.t * 12 * s, rr = eyeR * k / 22; g.lineTo(ex + Math.cos(a) * rr, ey + Math.sin(a) * rr); } g.stroke();
        continue;
      }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, eyeR, 0, 7); g.fill();
      const pr = eyeR * (0.5 - stress * 0.25);
      const lx = Math.sin(S.t * 0.7 + C.seed) * eyeR * 0.3 + rnd(-1, 1) * stress * eyeR * 0.2;
      g.fillStyle = '#2a1238'; g.beginPath(); g.arc(ex + lx, ey + eyeR * 0.1, pr, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + lx - pr * 0.3, ey - pr * 0.3, pr * 0.3, 0, 7); g.fill();
    }
    // mouth
    const my = r * 0.28 / ax;
    g.strokeStyle = '#2a1238'; g.lineWidth = Math.max(2.5, R0 * 0.07); g.lineCap = 'round';
    if (flying) {
      g.fillStyle = '#5a1430'; g.beginPath(); g.ellipse(0, my, R0 * 0.18, R0 * 0.24 * (1 + Math.sin(S.t * 30) * 0.2), 0, 0, 7); g.fill();
    } else if (S.phase === 'blow' && stress > 0.45) {
      // gritted teeth
      const mw = R0 * 0.5;
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-mw / 2, my - R0 * 0.09, mw, R0 * 0.18, 4); g.fill(); g.stroke();
      g.beginPath(); for (let i = 1; i < 4; i++) { g.moveTo(-mw / 2 + mw * i / 4, my - R0 * 0.09); g.lineTo(-mw / 2 + mw * i / 4, my + R0 * 0.09); } g.stroke();
    } else if (S.phase === 'blow') {
      g.fillStyle = '#5a1430'; g.beginPath(); g.ellipse(0, my, R0 * 0.09 * Math.sqrt(sz), R0 * 0.12 * Math.sqrt(sz), 0, 0, 7); g.fill();
    } else {
      g.beginPath(); g.arc(0, my - R0 * 0.1, R0 * 0.2, 0.3, Math.PI - 0.3); g.stroke();
    }
    // sweat
    if (stress > 0.2) {
      g.fillStyle = 'rgba(160, 220, 255, .9)';
      const sx = r * 0.62 * ax, sy = -r * 0.45 + ((S.t * 60) % (r * 0.6));
      g.beginPath(); g.moveTo(sx, sy - 8); g.quadraticCurveTo(sx + 6, sy + 4, sx, sy + 6); g.quadraticCurveTo(sx - 6, sy + 4, sx, sy - 8); g.fill();
    }
    g.restore();
  }
  function draw() {
    const sh = S.shake * S.shake * 18;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    // the room
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2a1650'); bg.addColorStop(0.7, '#1b1033'); bg.addColorStop(1, '#120a22');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.save(); g.translate(rnd(-sh, sh), rnd(-sh, sh));
    // wallpaper dots
    g.fillStyle = 'rgba(255,255,255,.04)';
    for (let y = 30; y < H - 110; y += 46) for (let x = (y / 46 % 2) * 23; x < W; x += 46) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    // floor
    g.fillStyle = '#140b28'; g.fillRect(0, H - 110, W, 110);
    g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, H - 110, W, 2);
    if (C) {
      const r = R0 * C.size;
      const fy = H - 110, hgt = clamp((fy - (C.y + r)) / 400, 0, 1);
      g.fillStyle = `rgba(0,0,0,${0.35 - hgt * 0.25})`;
      g.beginPath(); g.ellipse(C.x, fy + 4, r * (0.8 - hgt * 0.3), r * 0.12, 0, 0, 7); g.fill();
    }
    // the tube that blows air in
    if (S.phase === 'ready' || S.phase === 'blow') {
      g.strokeStyle = '#3d2b66'; g.lineWidth = 10; g.lineCap = 'round';
      g.beginPath(); g.moveTo(home.x, H - 60); g.quadraticCurveTo(home.x - 30, (H - 60 + C.y + R0 * C.size) / 2, C.x, C.y + R0 * C.size * (C.kind === 'long' ? 1.25 : 1) + R0 * 0.2); g.stroke();
      for (const b of bubbles) { g.fillStyle = `rgba(255,255,255,${b.life * 0.6})`; g.beginPath(); g.arc(b.x + Math.sin(b.y * 0.05) * 6, b.y, b.r, 0, 7); g.fill(); }
    }
    if (C && S.phase !== 'pop' && !(S.phase === 'done' && C.popped)) drawCreature();
    for (const s of shreds) {
      g.save(); g.translate(s.x, s.y); g.rotate(s.rot); g.globalAlpha = clamp(s.life, 0, 1);
      if (s.kind === 'eye') {
        g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, s.r, 0, 7); g.fill();
        g.fillStyle = '#2a1238'; g.beginPath(); g.arc(s.r * 0.3, 0, s.r * 0.45, 0, 7); g.fill();
      } else {
        g.fillStyle = rgba(s.col, 1);
        g.beginPath(); g.moveTo(-s.r, -s.r * 0.3); g.lineTo(s.r * 0.2, -s.r * 0.6); g.lineTo(s.r, s.r * 0.1); g.lineTo(-s.r * 0.3, s.r * 0.5); g.closePath(); g.fill();
      }
      g.restore();
    }
    for (const tx of texts) {
      const k = tx.t / 1.2;
      g.save(); g.translate(tx.x, tx.y - k * 40); g.scale(1 + k * 0.6, 1 + k * 0.6); g.globalAlpha = 1 - k;
      g.font = `900 ${Math.round(R0 * 0.9)}px system-ui, "Noto Sans Devanagari", sans-serif`; g.textAlign = 'center';
      g.lineWidth = 6; g.strokeStyle = '#2a1040'; g.strokeText(tx.text, 0, 0); g.fillStyle = '#ffd24a'; g.fillText(tx.text, 0, 0);
      g.restore();
    }
    g.restore();
    if (S.flash > 0) { g.fillStyle = `rgba(255,255,255,${S.flash * 0.6})`; g.fillRect(0, 0, W, H); }
  }

  function frame(ms) {
    const now = ms / 1000, dt = Math.min(0.05, now - (last || now)); last = now;
    step(dt); draw();
    requestAnimationFrame(frame);
  }

  /* ---------- input ---------- */
  function startHold(e) {
    if (e) e.preventDefault();
    audio();
    if (S.phase === 'done') return;
    if (S.mic) { if (C.size > 1.08) letGo(); return; }
    if (S.phase !== 'ready' && S.phase !== 'blow') return;
    S.holding = true; $('btnBlow').classList.add('on'); setBtn();
  }
  function endHold() {
    if (!S.holding) return;
    S.holding = false; $('btnBlow').classList.remove('on');
    letGo(); setBtn();
  }
  $('btnBlow').addEventListener('pointerdown', e => { $('btnBlow').setPointerCapture(e.pointerId); startHold(e); });
  $('btnBlow').addEventListener('pointerup', endHold);
  $('btnBlow').addEventListener('pointercancel', endHold);
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); startHold(e); });
  cv.addEventListener('pointerup', endHold);
  cv.addEventListener('pointercancel', endHold);
  addEventListener('keydown', e => {
    if (e.code === 'Space' && !e.repeat) { e.preventDefault(); if (S.phase === 'done') newCreature(); else startHold(); }
    if (e.code === 'Enter' && S.phase === 'done') newCreature();
  });
  addEventListener('keyup', e => { if (e.code === 'Space') endHold(); });
  $('btnMic').addEventListener('click', () => { S.mic ? micOff() : micOn(); });
  $('btnNext').addEventListener('click', () => { audio(); newCreature(); });
  $('btnSound').addEventListener('click', () => {
    S.sound = !S.sound; audio();
    if (out) out.gain.value = S.sound ? 0.85 : 0;
    $('btnSound').textContent = S.sound ? '🔊' : '🔇'; $('btnSound').setAttribute('aria-label', S.sound ? 'Sound on' : 'Sound off');
  });
  addEventListener('resize', () => { resize(); if (C && (S.phase === 'ready' || S.phase === 'blow')) { C.x = home.x; C.y = home.y; } });
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) $('btnMic').hidden = true;

  resize(); newCreature(); score();
  requestAnimationFrame(frame);
  window.__chillao = { S, get C() { return C; }, step, letGo, pop, newCreature, startHold, endHold };
})();
