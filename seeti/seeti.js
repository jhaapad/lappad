/* Seeti: a pressure cooker you count whistles on.
   Pressure builds with the flame, the whistle weight lifts and screams, the neighbours' cookers
   join in, and now and then the whistle sticks and you have to knock it before the lid goes. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('stage'), g = cv.getContext('2d');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const DISHES = [
    { name: 'Rajma', need: 6, col: '#7a2418', bits: '#a8402c' },
    { name: 'Chole', need: 5, col: '#a8742e', bits: '#d4a050' },
    { name: 'Arhar dal', need: 3, col: '#e2b623', bits: '#f4d35e' },
    { name: 'Moong dal', need: 2, col: '#e8cf5a', bits: '#f6e48e' },
    { name: 'Rice', need: 2, col: '#f4efe4', bits: '#ffffff' },
    { name: 'Kaala chana', need: 7, col: '#4a2a1c', bits: '#6e4030' },
    { name: 'Aloo for sabzi', need: 3, col: '#d9b46a', bits: '#ecd29a' },
    { name: 'Khichdi', need: 4, col: '#d8b04a', bits: '#efd28a' },
    { name: 'Sambar dal', need: 4, col: '#e0902a', bits: '#f2b860' },
    { name: 'Mystery dish', need: 0, col: '#8a4a8a', bits: '#b070b0', mystery: true },
  ];
  const HEATS = [0, 0.38, 0.68, 1];

  const store = (() => { try { return localStorage; } catch (_) { return null; } })();
  const saved = (() => { try { return JSON.parse(store.getItem('seeti') || '{}'); } catch (_) { return {}; } })();
  const S = {
    heat: 0, p: 0, whistles: 0, whistling: 0, jam: false, jamAt: 0, rattle: 0, lift: 0,
    dish: null, need: 0, hard: !!saved.hard, sound: true, over: false, boom: null, burnt: 0,
    cooked: saved.cooked || 0, perfect: saved.perfect || 0, booms: saved.booms || 0, t: 0,
  };
  const save = () => { try { store.setItem('seeti', JSON.stringify({ hard: S.hard, cooked: S.cooked, perfect: S.perfect, booms: S.booms })); } catch (_) {} };

  let W = 0, H = 0, DPR = 1, U = 1;
  const pot = { x: 0, y: 0, w: 0, h: 0 };
  function resize() {
    DPR = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    U = Math.min(W / 360, (H - 260) / 500, 1.6);
    pot.w = 230 * U; pot.h = 150 * U;
    pot.x = W / 2; pot.y = Math.max(190 + 170 * U, H - 150 - 95 * U);
  }

  /* ---------- sound ---------- */
  let ac = null, out = null, noiseBuf = null, hiss = null;
  function audio() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return ac; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ac = new AC();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4;
    out = ac.createGain(); out.gain.value = 0.8; out.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a steady hiss whose level follows the pressure
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 4200; f.Q.value = 1.2;
    const gn = ac.createGain(); gn.gain.value = 0;
    src.connect(f).connect(gn).connect(out); src.start();
    hiss = { gain: gn, f };
    return ac;
  }
  function panTo(node, pan) {
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; node.connect(p); p.connect(out); }
    else node.connect(out);
  }
  function noise(t, dur, type, freq, q, peak, a, dec, pan = 0, f1) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(peak, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
    s.connect(f).connect(e); panTo(e, pan); s.start(t, Math.random()); s.stop(t + a + dec + 0.05);
  }
  // the whistle: a screaming jet of steam, wobbling as the weight dances
  function whistleSound(len, far, pan = 0) {
    if (!S.sound || !audio()) return;
    const t = ac.currentTime + 0.01;
    const lvl = far ? 0.12 : 0.5;
    const f0 = far ? rnd(1500, 2100) : rnd(2150, 2450);
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0 * 0.82, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.25);
    o.frequency.setValueAtTime(f0, t + len * 0.7); o.frequency.exponentialRampToValueAtTime(f0 * 0.9, t + len);
    const o2 = ac.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f0 * 1.5;
    o.frequency.connect && 0;
    const wob = ac.createOscillator(), wg = ac.createGain(); wob.frequency.value = rnd(14, 22); wg.gain.value = 0.45;
    const tremolo = ac.createGain(); tremolo.gain.value = 0.55;
    wob.connect(wg).connect(tremolo.gain);
    const e = ac.createGain();
    e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(lvl, t + 0.18);
    e.gain.setValueAtTime(lvl, t + len * 0.75); e.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const g2 = ac.createGain(); g2.gain.value = 0.18;
    o.connect(tremolo); o2.connect(g2).connect(tremolo); tremolo.connect(e);
    let tail = e;
    if (far) { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; e.connect(lp); tail = lp; }
    panTo(tail, pan);
    for (const x of [o, o2, wob]) { x.start(t); x.stop(t + len + 0.05); }
    // the steam itself
    noise(t, len, 'bandpass', f0 * 1.2, 4, far ? 0.05 : 0.32, 0.15, len - 0.15, pan, f0 * 1.5);
    noise(t, len, 'highpass', 5000, 0.7, far ? 0.03 : 0.16, 0.1, len - 0.1, pan);
  }
  function rattleSound() {
    if (!S.sound || !ac || ac.state !== 'running') return;
    const t = ac.currentTime;
    noise(t, 0.04, 'bandpass', rnd(2500, 4000), 6, 0.18, 0.002, 0.03);
    const o = ac.createOscillator(); o.frequency.value = rnd(3200, 4200); const e = ac.createGain();
    e.gain.setValueAtTime(0.06, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(e); panTo(e, 0); o.start(t); o.stop(t + 0.06);
  }
  function clang(t, k) {
    // a lid hitting the floor: a few inharmonic partials that ring and die
    for (const [m, gn] of [[1, 0.3], [2.76, 0.18], [5.4, 0.12], [8.9, 0.06]]) {
      const o = ac.createOscillator(); o.frequency.value = 410 * m * rnd(0.98, 1.02);
      const e = ac.createGain(); e.gain.setValueAtTime(gn * k, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.9 * k + 0.1);
      o.connect(e); panTo(e, rnd(-0.4, 0.4)); o.start(t); o.stop(t + 1.1);
    }
    noise(t, 0.05, 'highpass', 3000, 0.6, 0.25 * k, 0.002, 0.04);
  }
  function boomSound() {
    if (!S.sound || !audio()) return;
    const t = ac.currentTime + 0.01;
    const o = ac.createOscillator(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.7);
    const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(1, t + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(e); panTo(e, 0); o.start(t); o.stop(t + 1.2);
    noise(t, 1.2, 'lowpass', 1800, 0.7, 0.9, 0.005, 1.1, 0, 200);
    noise(t, 0.3, 'highpass', 2500, 0.6, 0.5, 0.003, 0.25);
    [0.9, 1.25, 1.45, 1.57].forEach((d, i) => clang(t + d, 1 - i * 0.22));
  }
  function clickSound() {
    if (!S.sound || !audio()) return;
    const t = ac.currentTime; noise(t, 0.03, 'bandpass', 1800, 3, 0.25, 0.001, 0.02);
    if (S.heat > 0) noise(t + 0.02, 0.4, 'lowpass', 600, 0.7, 0.15, 0.05, 0.3); // the gas catching
  }
  function dingSound(good) {
    if (!S.sound || !audio()) return;
    const t = ac.currentTime + 0.02;
    (good ? [0, 4, 7, 12] : [0, -3]).forEach((n, i) => {
      const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = 523 * Math.pow(2, n / 12);
      const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t + i * 0.09); e.gain.exponentialRampToValueAtTime(0.18, t + i * 0.09 + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.5);
      o.connect(e); panTo(e, 0); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.6);
    });
  }

  /* ---------- the round ---------- */
  function newDish() {
    let d; do { d = pick(DISHES); } while (S.dish && d.name === S.dish.name);
    S.dish = d; S.need = d.mystery ? 2 + Math.floor(Math.random() * 6) : d.need;
    Object.assign(S, { p: 0, whistles: 0, whistling: 0, jam: false, rattle: 0, lift: 0, over: false, boom: null, burnt: 0, lidOpen: 0 });
    splats.length = 0; steam.length = 0;
    setHeat(0, true);
    $('dish').textContent = d.name;
    $('need').textContent = d.mystery ? 'between 2 and 7, nobody remembers' : `${S.need} whistles`;
    $('result').hidden = true;
    tally();
  }
  function tally() {
    $('got').textContent = S.whistles;
    $('of').textContent = S.dish.mystery ? ' / ?' : ` / ${S.need}`;
    $('tally').classList.toggle('hidden', S.hard && !S.over);
  }
  function setHeat(h, quiet) {
    S.heat = h;
    document.querySelectorAll('.flame button').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.heat === h)));
    if (!quiet) { clickSound(); $('hint').classList.add('gone'); }
  }
  function whistle() {
    S.whistles++; S.whistling = rnd(1.3, 1.8); S.lift = 1;
    whistleSound(S.whistling, false);
    puff(18, 1);
    tally();
    // in a real kitchen, sometimes a bit of dal gets stuck in the vent
    const jamChance = S.hard ? 0.16 : 0.09;
    if (S.whistles >= 1 && Math.random() < jamChance) { S.jamNext = true; }
    if (S.whistles > S.need + 4 && S.heat > 0) burn();
  }
  function release() {
    // tapping the weight with a spoon, like everyone does
    if (S.over) return;
    S.jam = false; S.jamNext = false; S.whistling = Math.max(S.whistling, 0.9); S.lift = 1;
    whistleSound(0.9, false); puff(14, 0.8);
    S.p = Math.min(S.p, 0.7);
    toast('Steam out. That one does not count.');
  }
  function burn() {
    S.over = true; S.burnt = 1; setHeat(0, true);
    finish('Something is burning', `That was ${S.whistles} whistles for a ${S.dish.name.toLowerCase()} that needed ${S.need}. The bottom of the cooker is black now.`, 0, false);
  }
  function explode() {
    S.over = true; S.booms++; save();
    S.boom = { t: S.t, lid: { x: pot.x, y: pot.y - pot.h * 0.5, vx: rnd(-200, 200) * U, vy: -1500 * U, r: 0, vr: rnd(-12, 12), out: false, back: 0 } };
    boomSound();
    if (navigator.vibrate) try { navigator.vibrate([60, 40, 120]); } catch (_) {}
    for (let i = 0; i < 70; i++) {
      const a = -Math.PI / 2 + rnd(-1.1, 1.1), v = rnd(900, 2100) * U;
      splats.push({ x: pot.x + rnd(-30, 30) * U, y: pot.y - pot.h * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(5, 18) * U, stuck: false, drip: 0, stickY: rnd(70, H * 0.62), col: Math.random() < 0.5 ? S.dish.col : S.dish.bits });
    }
    puff(60, 2.2);
    setHeat(0, true);
    shake = 30;
    setTimeout(() => finish('The lid is on the ceiling', `So is the ${S.dish.name.toLowerCase()}. The whistle was stuck and the pressure had nowhere to go. Wipe the screen with your finger if you like.`, 0, false), 2600);
  }
  function openLid() {
    if (S.over) return;
    audio();
    if (S.p > 0.72) { S.jam = true; S.p = 1.4; explode(); return; }
    if (S.p > 0.3) {
      // steam blast in your face
      puff(50, 1.8); whistleSound(1.2, false); flashSteam = 1;
      toast('Too soon. Wait for the pressure to drop.');
      S.p *= 0.4;
      if (S.whistles < S.need) return; // not cooked yet, carry on
    }
    S.over = true; setHeat(0, true); S.lidOpen = 1;
    const diff = S.whistles - S.need;
    S.cooked++;
    let stars, title, text;
    if (diff === 0) { stars = 3; S.perfect++; title = pick(['Perfect', 'Exactly right', 'Chef’s kiss']); text = pick([`${S.need} whistles, ${S.need} counted. The whole building can smell it.`, `The ${S.dish.name.toLowerCase()} is soft right through and still holds its shape.`]); }
    else if (diff === -1) { stars = 2; title = 'A little hard'; text = `${S.whistles} of ${S.need}. One more whistle would have done it.`; }
    else if (diff < -1) { stars = 1; title = 'Still crunchy'; text = `${S.whistles} of ${S.need}. The ${S.dish.name.toLowerCase()} is not ready to talk to you yet.`; }
    else if (diff === 1) { stars = 2; title = 'A little soft'; text = `${S.whistles} for ${S.need}. Still good. Nobody will complain out loud.`; }
    else { stars = 1; title = 'Mushy'; text = `${S.whistles} for ${S.need}. It is halfway to soup now.`; }
    if (S.hard) text += ` You heard ${S.whistles} of your own among the neighbours'.`;
    save();
    finish(title, text, stars, stars === 3);
  }
  function finish(title, text, stars, good) {
    S.over = true; tally();
    $('stars').textContent = stars ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '';
    $('resTitle').textContent = title; $('resText').textContent = text;
    $('result').hidden = false;
    dingSound(good);
  }

  /* ---------- the neighbours ---------- */
  const wins = []; // windows across the street that puff steam
  let nextNeighbour = 6;
  function neighbour() {
    const w = pick(wins); if (!w) return;
    w.puff = 1.6; w.n++;
    const n = Math.random() < 0.25 ? 2 : 1;
    for (let i = 0; i < n; i++) setTimeout(() => whistleSound(rnd(1, 1.5), true, (w.x / W) * 1.6 - 0.8), i * 1700);
  }

  /* ---------- effects ---------- */
  const steam = [], splats = [];
  let shake = 0, flashSteam = 0, toastTimer = 0;
  function puff(n, k) {
    for (let i = 0; i < n; i++) {
      steam.push({ x: pot.x + rnd(-6, 6) * U, y: pot.y - pot.h * 0.72 - 40 * U * S.lift, vx: rnd(-50, 50) * U * k, vy: -rnd(120, 320) * U * k,
        r: rnd(8, 20) * U, life: rnd(1.2, 2.4), t: S.t });
    }
    if (steam.length > 260) steam.splice(0, steam.length - 260);
  }
  function toast(m, ms = 2200) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }

  /* ---------- input ---------- */
  document.querySelectorAll('.flame button').forEach(b => b.addEventListener('click', () => { audio(); if (S.over) return; setHeat(+b.dataset.heat); }));
  $('btnOpen').addEventListener('click', openLid);
  $('btnNext').addEventListener('click', () => { audio(); newDish(); });
  $('btnHard').addEventListener('click', () => {
    S.hard = !S.hard; save(); $('hint').classList.add('gone'); $('btnHard').setAttribute('aria-pressed', String(S.hard)); tally();
    toast(S.hard ? 'No counter now, and the neighbours are cooking too. Count with your ears.' : 'Counter is back.', 3000);
  });
  $('btnSound').addEventListener('click', () => { S.sound = !S.sound; $('btnSound').textContent = S.sound ? '🔊' : '🔇'; if (hiss) hiss.gain.gain.value = 0; });
  let wiping = null;
  cv.addEventListener('pointerdown', e => {
    audio();
    const wx = pot.x, wy = pot.y - pot.h * 0.62 - 26 * U;
    if (!S.over && Math.hypot(e.clientX - wx, e.clientY - wy) < 48 * U) { if (S.jam || S.p > 0.85) release(); else { S.lift = 0.4; rattleSound(); } return; }
    wiping = { x: e.clientX, y: e.clientY };
  });
  cv.addEventListener('pointermove', e => {
    if (!wiping) return;
    for (const s of splats) if (s.stuck && Math.hypot(s.x - e.clientX, s.y - e.clientY) < 46) { s.x += (e.clientX - wiping.x) * 0.8; s.y += (e.clientY - wiping.y) * 0.8; s.r *= 0.9; s.smear = (s.smear || 0) + 1; }
    for (let i = splats.length - 1; i >= 0; i--) if (splats[i].r < 2) splats.splice(i, 1);
    wiping.x = e.clientX; wiping.y = e.clientY;
  });
  const endWipe = () => { wiping = null; };
  cv.addEventListener('pointerup', endWipe); cv.addEventListener('pointercancel', endWipe);
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key >= '0' && e.key <= '3' && !S.over) setHeat(+e.key);
    if (e.key === ' ' && !S.over) { e.preventDefault(); if (S.jam || S.p > 0.85) release(); }
    if (e.key === 'Enter') { if (S.over) newDish(); else openLid(); }
  });

  /* ---------- simulation ---------- */
  function step(dt) {
    S.t += dt;
    if (!S.over) {
      const heat = HEATS[S.heat];
      if (S.whistling > 0) {
        S.whistling -= dt;
        S.p += (0.52 - S.p) * dt * 1.6;
        if (S.whistling <= 0 && S.jamNext) { S.jam = true; S.jamNext = false; S.jamAt = S.t; }
      } else {
        S.p += (heat * 0.15 - 0.02 * S.p - (heat === 0 ? 0.035 : 0)) * dt;
        S.p = Math.max(0, S.p);
        if (S.p >= 1 && !S.jam) whistle();
      }
      if (S.jam) {
        if (S.p > 1.08 && Math.floor(S.t * 2) !== Math.floor((S.t - dt) * 2)) toast('The whistle is stuck! Tap it, or turn the flame off.', 1800);
        if (S.p >= 1.38) explode();
        if (S.p < 0.6) S.jam = false; // it cooled down by itself
      }
      // the weight rattles as pressure nears the top
      if (S.p > 0.86 && S.whistling <= 0) {
        S.rattle += dt * (S.jam ? 0 : 3 + (S.p - 0.86) * 40);
        if (S.rattle > 1) { S.rattle = 0; rattleSound(); S.lift = Math.max(S.lift, 0.18); }
      }
      if (S.hard) { nextNeighbour -= dt; if (nextNeighbour < 0) { neighbour(); nextNeighbour = rnd(5, 13); } }
    }
    S.lift = Math.max(S.whistling > 0 ? 0.75 + 0.25 * Math.sin(S.t * 60) : 0, S.lift - dt * 5);
    if (hiss && S.sound) hiss.gain.gain.setTargetAtTime(S.over ? 0 : clamp((S.p - 0.3) * 0.08, 0, 0.06) + (S.jam ? 0.03 : 0), ac.currentTime, 0.1);
    if (S.whistling > 0 && Math.random() < dt * 30) puff(1, 1);
    for (const w of wins) { if (w.puff > 0) w.puff -= dt; }
    // steam
    for (let i = steam.length - 1; i >= 0; i--) {
      const p = steam[i]; const age = S.t - p.t;
      if (age > p.life) { steam.splice(i, 1); continue; }
      p.vx *= Math.pow(0.4, dt); p.vy *= Math.pow(0.5, dt); p.vy -= 30 * U * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += 26 * U * dt;
    }
    // the lid and the food
    if (S.boom) {
      const L = S.boom.lid;
      L.vy += 2600 * U * dt; L.x += L.vx * dt; L.y += L.vy * dt; L.r += L.vr * dt;
      if (L.y < -200) { L.out = true; }
      const floor = H - 40;
      if (L.y > floor && L.vy > 0) { L.y = floor; L.vy *= -0.45; L.vx *= 0.7; L.vr *= 0.6; }
    }
    for (const s of splats) {
      if (s.stuck) { s.drip += dt; if (s.drip < 6 && s.r > 6) s.y += dt * (s.r * 0.15); continue; }
      s.vy += 1800 * U * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      // food hits the glass (the screen) on the way out
      if (s.y < s.stickY || (s.vy > -120 && s.vy < 0)) { s.stuck = true; s.r *= rnd(1.3, 2.2); s.blobs = Array.from({ length: 5 }, () => [rnd(-1, 1), rnd(-1, 1), rnd(0.3, 0.7)]); }
      if (s.y > H + 40) s.dead = true;
    }
    for (let i = splats.length - 1; i >= 0; i--) if (splats[i].dead) splats.splice(i, 1);
    shake *= Math.pow(0.02, dt); flashSteam *= Math.pow(0.2, dt);
  }

  /* ---------- drawing ---------- */
  function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function buildWindows() {
    wins.length = 0;
    const n = W > 700 ? 8 : 5;
    for (let i = 0; i < n; i++) wins.push({ x: (i + 0.5) * W / n + rnd(-10, 10), y: rnd(60, 130) * Math.max(0.8, U) + 70, puff: 0, n: 0, lit: Math.random() < 0.8 });
  }
  function drawRoom(t) {
    // the wall: a tiled kitchen in the evening
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#2a2018'); gr.addColorStop(0.55, '#3a2c20'); gr.addColorStop(1, '#1a130d');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // a window looking across the street at the neighbours
    const wx = 0, wy = 50, ww = W, wh = 150 * Math.max(0.8, U) + 30;
    g.fillStyle = '#0d1424'; g.fillRect(wx, wy, ww, wh);
    g.fillStyle = '#16203a'; g.fillRect(wx, wy + wh * 0.35, ww, wh * 0.65);
    for (const w of wins) {
      g.fillStyle = '#1e2945'; g.fillRect(w.x - 36, w.y - 26, 72, 90);
      g.fillStyle = w.lit ? 'rgba(255, 196, 110, .75)' : 'rgba(60, 70, 100, .6)'; g.fillRect(w.x - 14, w.y - 10, 28, 26);
      if (w.puff > 0) {
        for (let k = 0; k < 5; k++) {
          const a = 1.6 - w.puff, r = 6 + a * 18 + k * 3;
          g.fillStyle = `rgba(235, 235, 245, ${0.35 * (w.puff / 1.6)})`;
          g.beginPath(); g.arc(w.x + Math.sin(k * 2 + t) * 6, w.y - 14 - a * 30 - k * 6, r, 0, Math.PI * 2); g.fill();
        }
      }
    }
    g.strokeStyle = '#5a4430'; g.lineWidth = 10; g.strokeRect(wx + 5, wy, ww - 10, wh);
    g.fillStyle = '#5a4430'; g.fillRect(W / 2 - 4, wy, 8, wh);
    // tiles
    const ty = wy + wh + 6, ts = 38 * Math.max(0.8, U);
    g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1;
    for (let y = ty; y < H; y += ts) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let x = (W / 2) % ts; x < W; x += ts) { g.beginPath(); g.moveTo(x, ty); g.lineTo(x, H); g.stroke(); }
    // the counter and the stove
    const sy = pot.y + pot.h * 0.52 + 22 * U;
    g.fillStyle = '#2b2520'; g.fillRect(0, sy, W, H - sy);
    g.fillStyle = '#3c342c'; g.fillRect(0, sy, W, 6);
    g.fillStyle = '#121212'; rr(pot.x - pot.w * 0.75, sy - 14 * U, pot.w * 1.5, 26 * U, 8 * U); g.fill();
    // flame
    const heat = HEATS[S.heat];
    if (heat > 0 && !S.boom) {
      for (let i = 0; i < 18; i++) {
        const x = pot.x + (i / 17 - 0.5) * pot.w * 0.7;
        const h = (8 + heat * 22) * U * (0.8 + 0.4 * Math.sin(t * 20 + i * 2.3));
        const fg = g.createLinearGradient(0, sy - 12 * U - h, 0, sy - 12 * U);
        fg.addColorStop(0, 'rgba(120, 180, 255, 0)'); fg.addColorStop(0.5, `rgba(80, 140, 255, ${0.5 + heat * 0.4})`); fg.addColorStop(1, 'rgba(30, 60, 255, .9)');
        g.fillStyle = fg;
        g.beginPath(); g.moveTo(x - 5 * U, sy - 12 * U); g.quadraticCurveTo(x, sy - 12 * U - h * 1.2, x + 5 * U, sy - 12 * U); g.fill();
      }
      const glow = g.createRadialGradient(pot.x, sy, 0, pot.x, sy, pot.w);
      glow.addColorStop(0, `rgba(90, 140, 255, ${0.15 * heat})`); glow.addColorStop(1, 'rgba(90,140,255,0)');
      g.fillStyle = glow; g.fillRect(pot.x - pot.w, sy - pot.w, pot.w * 2, pot.w * 2);
    }
    if (S.burnt) { // smoke
      g.fillStyle = 'rgba(20, 20, 20, .35)';
      for (let k = 0; k < 8; k++) { g.beginPath(); g.arc(pot.x + Math.sin(t + k) * 40 * U, pot.y - pot.h * 0.6 - ((t * 60 + k * 50) % 300) * U, (20 + k * 6) * U, 0, Math.PI * 2); g.fill(); }
    }
  }
  function drawCooker(t) {
    const { x, y, w, h } = pot;
    const p = S.p;
    const jig = S.jam && p > 1.05 ? (p - 1.05) * 12 * U : 0;
    g.save();
    g.translate(x + (Math.random() - 0.5) * jig, y + (Math.random() - 0.5) * jig);
    // the long handle
    g.fillStyle = '#151515'; rr(w * 0.42, -h * 0.42, w * 0.62, 18 * U, 9 * U); g.fill();
    g.fillStyle = '#2a2a2a'; rr(w * 0.42, -h * 0.42, w * 0.62, 6 * U, 3 * U); g.fill();
    // body
    const bg = g.createLinearGradient(-w / 2, 0, w / 2, 0);
    bg.addColorStop(0, '#6e737b'); bg.addColorStop(0.18, '#d9dde3'); bg.addColorStop(0.35, '#f4f6f8'); bg.addColorStop(0.6, '#a9aeb6'); bg.addColorStop(1, '#5d6168');
    g.fillStyle = bg; rr(-w / 2, -h * 0.35, w, h * 0.87, 26 * U); g.fill();
    // a glow when the pressure is far too high
    if (p > 1.05 && !S.boom) { g.fillStyle = `rgba(255, 60, 30, ${clamp((p - 1.05) * 1.6, 0, 0.5) * (0.6 + 0.4 * Math.sin(t * 18))})`; rr(-w / 2, -h * 0.35, w, h * 0.87, 26 * U); g.fill(); }
    // the rim and the lid
    if (!S.boom && !S.lidOpen) {
      g.fillStyle = '#c3c8cf'; rr(-w * 0.53, -h * 0.42, w * 1.06, 16 * U, 8 * U); g.fill();
      const lg = g.createLinearGradient(0, -h * 0.75, 0, -h * 0.4);
      lg.addColorStop(0, '#f6f8fa'); lg.addColorStop(1, '#b2b7be');
      g.fillStyle = lg; g.beginPath(); g.ellipse(0, -h * 0.42, w * 0.48, h * 0.3, 0, Math.PI, 0); g.fill();
      g.fillStyle = '#151515'; rr(-w * 0.62, -h * 0.5, w * 0.3, 14 * U, 7 * U); g.fill(); // lid handle stub
      drawWeight(t);
    } else if (S.lidOpen) {
      g.fillStyle = '#c3c8cf'; rr(-w * 0.53, -h * 0.42, w * 1.06, 16 * U, 8 * U); g.fill();
      g.fillStyle = S.dish.col; g.beginPath(); g.ellipse(0, -h * 0.38, w * 0.46, h * 0.09, 0, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 14; i++) { g.fillStyle = S.dish.bits; g.beginPath(); g.ellipse(Math.sin(i * 7.3) * w * 0.35, -h * 0.38 + Math.cos(i * 3.1) * h * 0.05, 6 * U, 4 * U, i, 0, Math.PI * 2); g.fill(); }
    } else { // the open, empty mouth after the boom
      g.fillStyle = '#2a2a2a'; g.beginPath(); g.ellipse(0, -h * 0.38, w * 0.48, h * 0.1, 0, 0, Math.PI * 2); g.fill();
    }
    // a gauge on the side, so you can see it coming
    const gx = -w * 0.24, gy = h * 0.12, gr = 24 * U;
    g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(gx, gy, gr + 4 * U, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(gx, gy, gr, 0, Math.PI * 2); g.fill();
    g.lineWidth = 5 * U; g.strokeStyle = '#d33'; g.beginPath(); g.arc(gx, gy, gr - 6 * U, Math.PI * 0.75 + Math.PI * 1.5 * (1.05 / 1.4), Math.PI * 2.25); g.stroke();
    const ang = Math.PI * 0.75 + Math.PI * 1.5 * clamp(p / 1.4, 0, 1);
    g.strokeStyle = '#111'; g.lineWidth = 2.5 * U; g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + Math.cos(ang) * gr * 0.8, gy + Math.sin(ang) * gr * 0.8); g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.arc(gx, gy, 3 * U, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  function drawWeight(t) {
    const h = pot.h;
    const lift = S.lift * 16 * U;
    const tilt = S.whistling > 0 ? Math.sin(t * 47) * 0.25 : S.lift > 0.1 ? Math.sin(t * 60) * 0.1 : 0;
    g.save(); g.translate(0, -h * 0.72 - lift); g.rotate(tilt);
    g.fillStyle = '#444'; rr(-5 * U, 0, 10 * U, lift + 8 * U, 3 * U); g.fill();
    const wg = g.createLinearGradient(-16 * U, 0, 16 * U, 0);
    wg.addColorStop(0, '#2b2b2b'); wg.addColorStop(0.4, '#6a6a6a'); wg.addColorStop(1, '#1e1e1e');
    g.fillStyle = wg; rr(-15 * U, -30 * U, 30 * U, 32 * U, 6 * U); g.fill();
    g.fillStyle = '#555'; rr(-9 * U, -40 * U, 18 * U, 12 * U, 5 * U); g.fill();
    if (S.jam) {
      g.fillStyle = S.dish.col; g.beginPath(); g.arc(8 * U, 4 * U, 6 * U, 0, Math.PI * 2); g.fill(); // the culprit
      const pulse = 0.5 + 0.5 * Math.sin(t * 10);
      g.strokeStyle = `rgba(255, 90, 60, ${0.5 + 0.5 * pulse})`; g.lineWidth = 3 * U;
      g.beginPath(); g.arc(0, -12 * U, (34 + pulse * 8) * U, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#fff'; g.font = `800 ${Math.round(13 * U)}px system-ui`; g.textAlign = 'center';
      g.fillText('tap!', 0, -56 * U - pulse * 4 * U);
    }
    g.restore();
  }
  function drawSteam() {
    for (const p of steam) {
      const a = 1 - (S.t - p.t) / p.life;
      g.fillStyle = `rgba(240, 240, 245, ${0.22 * a})`;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
    }
  }
  function drawBoom() {
    if (!S.boom) return;
    const L = S.boom.lid;
    g.save(); g.translate(L.x, L.y); g.rotate(L.r);
    g.fillStyle = '#dfe3e8'; g.beginPath(); g.ellipse(0, 0, pot.w * 0.5, pot.h * 0.16, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#151515'; rr(-pot.w * 0.65, -6 * U, pot.w * 0.3, 12 * U, 6 * U); g.fill();
    g.restore();
    // a dent in the ceiling where it hit
    if (L.out) { g.fillStyle = S.dish.col; g.globalAlpha = 0.6; g.beginPath(); g.ellipse(L.x, 0, 60 * U, 18 * U, 0, 0, Math.PI); g.fill(); g.globalAlpha = 1; }
    const age = S.t - S.boom.t;
    if (age < 0.25) { g.fillStyle = `rgba(255, 250, 230, ${0.8 * (1 - age / 0.25)})`; g.fillRect(0, 0, W, H); }
  }
  function drawSplats() {
    for (const s of splats) {
      g.fillStyle = s.col;
      if (!s.stuck) { g.beginPath(); g.arc(s.x, s.y, s.r * 0.6, 0, Math.PI * 2); g.fill(); continue; }
      g.globalAlpha = s.smear ? Math.max(0.3, 0.9 - s.smear * 0.04) : 0.92;
      g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill();
      for (const [bx, by, br] of s.blobs) { g.beginPath(); g.arc(s.x + bx * s.r, s.y + by * s.r, s.r * br, 0, Math.PI * 2); g.fill(); }
      if (s.r > 10) { g.beginPath(); g.ellipse(s.x + s.r * 0.2, s.y + s.r * 0.6 + s.drip * 4, s.r * 0.18, s.r * 0.5 + s.drip * 4, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(s.x - s.r * 0.35, s.y - s.r * 0.35, s.r * 0.22, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
  }

  let last = performance.now() / 1000, acc = 0;
  function frame() {
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - last); last = now;
    acc += dt;
    while (acc > 1 / 120) { step(1 / 120); acc -= 1 / 120; }
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (shake > 0.5 && !reduceMotion) g.translate(rnd(-1, 1) * shake, rnd(-1, 1) * shake);
    drawRoom(S.t);
    drawCooker(S.t);
    drawSteam();
    drawBoom();
    drawSplats();
    if (flashSteam > 0.02) { g.fillStyle = `rgba(245, 245, 250, ${flashSteam * 0.7})`; g.fillRect(0, 0, W, H); }
    requestAnimationFrame(frame);
  }

  addEventListener('resize', () => { resize(); buildWindows(); });
  resize(); buildWindows();
  $('btnHard').setAttribute('aria-pressed', String(S.hard));
  newDish();
  requestAnimationFrame(frame);
  window.__seeti = { S, splats, setHeat, openLid, release, newDish, explode, step, neighbour };
})();
