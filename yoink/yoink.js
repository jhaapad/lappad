// Yoink: hold to pull every scrap of junk onto you, let go to fling it at the monsters.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('stage'), g = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, DPR = 1, U = 1;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---------------------------------------------------------------- state
  const store = (() => { try { return JSON.parse(localStorage.getItem('yoink') || '{}'); } catch (_) { return {}; } })();
  const S = {
    phase: 'title', t: 0, score: 0, best: store.best || 0, wave: 0, hearts: 3,
    combo: 0, comboT: 0, bestCombo: 0, frenzy: 0, shake: 0, slow: 0, flash: 0, hurtFlash: 0,
    toSpawn: [], spawnT: 0, clearT: 0, kills: 0, banner: null, sound: store.sound !== false, junkTarget: 260,
  };
  const P = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, r: 16, pulling: false, charge: 0, rot: 0, hurtT: 0, look: 0, stuck: 0 };
  const J = [];   // junk
  const E = [];   // enemies
  const F = [];   // sparks
  const T = [];   // floating words
  const R = [];   // shock rings
  const B = [];   // spit globs

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    U = Math.max(0.9, Math.min(W, H) / 560);
    P.r = 15 * U;
    S.junkTarget = Math.round(clamp(W * H / (2300 * U * U), 150, 300));
    if (!P.x) { P.x = P.tx = W / 2; P.y = P.ty = H / 2; }
    P.x = clamp(P.x, 0, W); P.y = clamp(P.y, 0, H);
  }
  addEventListener('resize', resize);

  // ---------------------------------------------------------------- junk
  const JUNK_COL = ['#c9d3e6', '#9aa8c2', '#e3b071', '#8fd0e0', '#d68f8f', '#b7c99a'];
  function makeJunk(x, y, opts = {}) {
    const gold = opts.gold ?? Math.random() < 0.035;
    const j = {
      x, y, vx: opts.vx || 0, vy: opts.vy || 0, px: x, py: y,
      kind: gold ? 3 : (Math.random() * 3) | 0, r: (gold ? 4.2 : rnd(2.6, 4.2)) * U,
      ang: rnd(0, TAU), spin: rnd(-6, 6), state: opts.state || 'free', sa: 0, sf: 0,
      col: gold ? '#ffd24a' : JUNK_COL[(Math.random() * JUNK_COL.length) | 0], born: S.t, hitCool: 0,
    };
    J.push(j);
    if (J.length > 720) { const k = J.findIndex(q => q.state === 'free'); if (k >= 0) J.splice(k, 1); }
    return j;
  }
  function seedJunk(n) {
    for (let i = 0; i < n; i++) {
      let x, y, tries = 0;
      do { x = rnd(20, W - 20); y = rnd(70, H - 20); tries++; } while (Math.hypot(x - P.x, y - P.y) < 90 * U && tries < 8);
      makeJunk(x, y);
    }
  }
  const ARMOUR = 14; // fewer bits than this on you is too thin to stop a bite
  const shellR = n => P.r + 3 * U + Math.sqrt(n) * 2.5 * U;

  // ---------------------------------------------------------------- enemies
  const KIND = {
    drone:    { r: 14, hp: 1, sp: 72,  col: '#ff5f8a', pts: 10,  junk: 3 },
    dasher:   { r: 15, hp: 2, sp: 45,  col: '#ffa24a', pts: 20,  junk: 4 },
    splitter: { r: 17, hp: 2, sp: 62,  col: '#b56bff', pts: 15,  junk: 3 },
    spitter:  { r: 15, hp: 2, sp: 55,  col: '#7dff6b', pts: 25,  junk: 4 },
    mini:     { r: 10, hp: 1, sp: 105, col: '#d99bff', pts: 5,   junk: 1 },
    tank:     { r: 29, hp: 7, sp: 34,  col: '#4ad991', pts: 60,  junk: 12 },
    boss:     { r: 54, hp: 30, sp: 26, col: '#ff3b3b', pts: 500, junk: 45 },
  };
  function spawnEnemy(type, x, y) {
    const k = KIND[type];
    if (x === undefined) {
      const side = (Math.random() * 4) | 0, m = (k.r + 20) * U;
      if (side === 0) { x = rnd(0, W); y = -m; } else if (side === 1) { x = W + m; y = rnd(60, H); }
      else if (side === 2) { x = rnd(0, W); y = H + m; } else { x = -m; y = rnd(60, H); }
    }
    const hp = type === 'boss' ? k.hp + S.wave * 4 : type === 'tank' ? k.hp + Math.floor(S.wave / 3) : type === 'mini' ? 1 : k.hp + Math.floor(S.wave / 5);
    const e = { type, x, y, vx: 0, vy: 0, r: k.r * U, hp, max: hp, col: k.col, t: rnd(0, 2), mode: 'walk', modeT: rnd(1.5, 2.6), flash: 0, wob: rnd(0, TAU), dx: 0, dy: 0, spit: 3 };
    E.push(e);
    return e;
  }
  function makeWave(n) {
    const list = [];
    const count = 5 + Math.floor(n * 2.8);
    if (n % 5 === 0) list.push('boss');
    for (let i = 0; i < (n % 5 === 0 ? Math.floor(count / 2) : count); i++) {
      const roll = Math.random();
      let t = 'drone';
      if (n >= 4 && roll < 0.09 + n * 0.006) t = 'tank';
      else if (n >= 3 && roll < 0.24) t = 'spitter';
      else if (n >= 3 && roll < 0.38) t = 'splitter';
      else if (n >= 2 && roll < 0.5) t = 'dasher';
      list.push(t);
    }
    return list;
  }
  function nextWave() {
    S.wave++;
    S.toSpawn = makeWave(S.wave);
    S.spawnT = 0.6;
    S.banner = { text: S.wave % 5 === 0 ? `Wave ${S.wave}: something big` : `Wave ${S.wave}`, t: 1.8 };
    hud();
  }

  // ---------------------------------------------------------------- sound
  let A = null, master = null, hum = null, noiseBuf = null, lastClink = 0, beatT = 0, beatN = 0;
  function audio() {
    if (A) { if (A.state === 'suspended') A.resume(); return; }
    try {
      A = new (window.AudioContext || window.webkitAudioContext)();
      master = A.createGain(); master.gain.value = S.sound ? 0.8 : 0; master.connect(A.destination);
      noiseBuf = A.createBuffer(1, A.sampleRate * 0.6, A.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // the pull hum: two buzzy saws through a filter that opens as the charge builds
      const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200; f.Q.value = 6;
      const gn = A.createGain(); gn.gain.value = 0;
      const o1 = A.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
      const o2 = A.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55.7;
      o1.connect(f); o2.connect(f); f.connect(gn); gn.connect(master); o1.start(); o2.start();
      hum = { f, gn, o1, o2 };
    } catch (_) { A = null; }
  }
  function env(node, t, a, peak, dec) { node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  function noise(t, dur, type, freq, peak, sweepTo) {
    const s = A.createBufferSource(); s.buffer = noiseBuf;
    const f = A.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const gn = A.createGain(); env(gn, t, 0.004, peak, dur);
    s.connect(f); f.connect(gn); gn.connect(master); s.start(t); s.stop(t + dur + 0.05);
  }
  function tone(t, type, f0, f1, dur, peak) {
    const o = A.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const gn = A.createGain(); env(gn, t, 0.005, peak, dur);
    o.connect(gn); gn.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  const SCALE = [0, 3, 5, 7, 10];
  const sfx = {
    blast(c) { if (!A) return; const t = A.currentTime; noise(t, 0.45 + c * 0.3, 'lowpass', 2600 + c * 3000, 0.35 + c * 0.45, 140); tone(t, 'sine', 160, 38, 0.4 + c * 0.2, 0.5 + c * 0.3); },
    clink() { if (!A) return; const t = A.currentTime; if (t - lastClink < 0.045) return; lastClink = t; tone(t, 'triangle', rnd(1800, 3400), 0, 0.05, 0.035); },
    pop(i) { if (!A) return; const t = A.currentTime; const st = SCALE[i % 5] + 12 * Math.floor(i / 5); const f = 220 * Math.pow(2, Math.min(st, 36) / 12);
      tone(t, 'square', f, f * 0.98, 0.14, 0.07); tone(t, 'triangle', f * 2, 0, 0.1, 0.05); noise(t, 0.08, 'bandpass', 1800, 0.12); },
    hit() { if (!A) return; const t = A.currentTime; noise(t, 0.05, 'highpass', 2500, 0.06); },
    clank() { if (!A) return; const t = A.currentTime; tone(t, 'square', 320, 180, 0.12, 0.08); noise(t, 0.1, 'bandpass', 900, 0.15); },
    hurt() { if (!A) return; const t = A.currentTime; tone(t, 'sawtooth', 140, 40, 0.5, 0.25); noise(t, 0.3, 'lowpass', 900, 0.3, 100); },
    clear() { if (!A) return; const t = A.currentTime; [0, 4, 7, 12, 16].forEach((s, i) => tone(t + i * 0.08, 'square', 330 * Math.pow(2, s / 12), 0, 0.2, 0.06)); },
    frenzy() { if (!A) return; const t = A.currentTime; [0, 7, 12, 19, 24].forEach((s, i) => tone(t + i * 0.05, 'sawtooth', 220 * Math.pow(2, s / 12), 0, 0.25, 0.06)); },
    over() { if (!A) return; const t = A.currentTime; [12, 7, 3, 0].forEach((s, i) => tone(t + i * 0.16, 'triangle', 220 * Math.pow(2, s / 12), 0, 0.3, 0.1)); },
  };
  function beat(dt) {
    if (!A || S.phase !== 'play') return;
    const bpm = 108 + Math.min(S.wave, 14) * 3 + (S.frenzy > 0 ? 24 : 0);
    beatT -= dt;
    if (beatT > 0) return;
    beatT += 60 / bpm / 2; beatN++;
    const t = A.currentTime;
    if (beatN % 2 === 0) tone(t, 'sine', 115, 42, 0.16, 0.22);
    else noise(t, 0.035, 'highpass', 7000, S.frenzy > 0 ? 0.06 : 0.035);
    if (S.frenzy > 0 && beatN % 4 === 3) tone(t, 'square', 110 * Math.pow(2, SCALE[(beatN >> 2) % 5] / 12), 0, 0.12, 0.04);
  }
  function setSound(on) {
    S.sound = on; store.sound = on; save();
    $('btnSound').textContent = on ? '🔊' : '🔈'; $('btnSound').setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
    if (master) master.gain.value = on ? 0.8 : 0;
  }
  function save() { try { localStorage.setItem('yoink', JSON.stringify(store)); } catch (_) {} }

  // ---------------------------------------------------------------- effects
  function sparks(x, y, n, col, sp = 260) {
    if (reduce) n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(0.3, 1) * sp * U; F.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.3, 0.7), max: 0.7, col, s: rnd(1.5, 3.5) * U }); }
  }
  function word(x, y, text, col = '#fff', size = 16) { T.push({ x, y, text, col, size: size * Math.min(1.3, U), life: 1, vy: -40 * U }); }
  function shake(v) { if (!reduce) S.shake = Math.min(26, S.shake + v); }

  // ---------------------------------------------------------------- actions
  function startPull() {
    if (S.phase !== 'play') return;
    P.pulling = true; P.charge = 0;
  }
  function blast() {
    if (S.phase !== 'play' || !P.pulling) return;
    P.pulling = false;
    const c = P.charge, power = (380 + 1150 * c) * U * (S.frenzy > 0 ? 1.3 : 1);
    let n = 0;
    for (const j of J) {
      if (j.state === 'stuck') {
        let dx = j.x - P.x, dy = j.y - P.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
        const a = rnd(-0.12, 0.12), ca = Math.cos(a), sa = Math.sin(a);
        const vx = dx * ca - dy * sa, vy = dx * sa + dy * ca, v = power * rnd(0.8, 1.15);
        j.vx = vx * v + P.vx * 0.5; j.vy = vy * v + P.vy * 0.5; j.state = 'fly'; j.spin = rnd(-20, 20); n++;
      } else if (j.state === 'free') {
        const dx = j.x - P.x, dy = j.y - P.y, d = Math.hypot(dx, dy);
        if (d < 140 * U && d > 0) { const k = (1 - d / (140 * U)) * 400 * U * (0.4 + c); j.vx += dx / d * k; j.vy += dy / d * k; }
      }
    }
    // the shock wave shoves monsters back even with no junk on you
    const rr = (70 + 130 * c) * U;
    for (const e of E) {
      const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy);
      if (d < rr + e.r && d > 0) {
        const k = (1 - d / (rr + e.r)) * (300 + 600 * c) * U * (13 * U / e.r);
        e.vx += dx / d * k; e.vy += dy / d * k;
        if (c > 0.55) damage(e, 1, dx / d, dy / d);
      }
    }
    R.push({ x: P.x, y: P.y, r: P.r, max: rr + n * 0.6 * U, life: 1, col: S.frenzy > 0 ? '#ffd24a' : '#66f0ff' });
    shake(4 + c * 10 + Math.min(10, n / 25));
    sfx.blast(c);
    P.stuck = 0; P.charge = 0;
    if (n > 120 && c > 0.9) word(P.x, P.y - 40 * U, 'YOINK!', '#ffd24a', 26);
  }

  function damage(e, d, nx, ny) {
    if (e.dead) return;
    e.hp -= d; e.flash = 0.12;
    if (e.hp <= 0) kill(e, nx, ny);
    else sfx.hit();
  }
  function kill(e, nx = 0, ny = 0) {
    e.dead = true;
    const k = KIND[e.type];
    S.combo++; S.comboT = 1.9; S.kills++;
    if (S.combo > S.bestCombo) S.bestCombo = S.combo;
    const mult = 1 + Math.min(9, Math.floor(S.combo / 4));
    const pts = k.pts * mult * (S.frenzy > 0 ? 2 : 1);
    S.score += pts;
    word(e.x, e.y - e.r, `+${pts}`, mult > 1 ? '#ffd24a' : '#fff', e.type === 'boss' ? 30 : 15 + Math.min(10, mult));
    sparks(e.x, e.y, e.type === 'boss' ? 80 : 18 + e.r / U / 2, e.col, e.type === 'boss' ? 600 : 300);
    sfx.pop(S.combo - 1);
    if (e.type === 'boss' || e.type === 'tank') { shake(e.type === 'boss' ? 24 : 9); S.flash = e.type === 'boss' ? 0.5 : 0.15; }
    else shake(1.5);
    // wrecked monsters burst into flying junk, which can wreck the next one
    for (let i = 0; i < k.junk; i++) {
      const a = rnd(0, TAU) + Math.atan2(ny, nx) * (nx || ny ? 0.3 : 0), v = rnd(260, 560) * U;
      makeJunk(e.x, e.y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, state: 'fly', gold: e.type === 'boss' ? Math.random() < 0.3 : undefined });
    }
    // and the bang shoves everything nearby
    const br = (e.r + 70 * U);
    for (const j of J) {
      if (j.state === 'stuck') continue;
      const dx = j.x - e.x, dy = j.y - e.y, d = Math.hypot(dx, dy);
      if (d < br && d > 0) { const kk = (1 - d / br) * 380 * U; j.vx += dx / d * kk; j.vy += dy / d * kk; if (j.state === 'free') j.state = 'fly'; }
    }
    R.push({ x: e.x, y: e.y, r: e.r, max: br, life: 1, col: e.col });
    if (e.type === 'splitter') for (let i = 0; i < 2; i++) { const m = spawnEnemy('mini', e.x + rnd(-8, 8) * U, e.y + rnd(-8, 8) * U); const a = rnd(0, TAU); m.vx = Math.cos(a) * 260 * U; m.vy = Math.sin(a) * 260 * U; }
    if (!reduce && S.combo % 10 === 0) { S.slow = 0.35; word(W / 2, H * 0.36, `${S.combo} CHAIN`, '#66f0ff', 34); }
    if (S.combo >= 20 && S.frenzy <= 0 && !S.frenzyUsed) { S.frenzy = 7; S.frenzyUsed = true; sfx.frenzy(); word(W / 2, H * 0.44, 'FRENZY', '#ffd24a', 44); S.flash = 0.25; }
    hud();
  }
  function hurt(e) {
    if (P.hurtT > 0) return;
    S.hearts--; P.hurtT = 1.6; S.hurtFlash = 0.5; shake(20); sfx.hurt();
    const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1;
    P.vx += dx / d * 600 * U; P.vy += dy / d * 600 * U;
    for (const o of E) { const ox = o.x - P.x, oy = o.y - P.y, od = Math.hypot(ox, oy) || 1; if (od < 160 * U) { o.vx += ox / od * 500 * U; o.vy += oy / od * 500 * U; } }
    hud();
    if (S.hearts <= 0) gameOver();
  }

  // ---------------------------------------------------------------- game flow
  function start() {
    audio();
    E.length = 0; F.length = 0; T.length = 0; R.length = 0; B.length = 0;
    for (const j of J) { if (j.state !== 'free') { j.state = 'free'; j.vx *= 0.2; j.vy *= 0.2; } }
    if (J.length < S.junkTarget) seedJunk(S.junkTarget - J.length);
    Object.assign(S, { phase: 'play', score: 0, wave: 0, hearts: 3, combo: 0, comboT: 0, bestCombo: 0, frenzy: 0, frenzyUsed: false, kills: 0, clearT: 0, newBest: false });
    P.pulling = false; P.charge = 0; P.hurtT = 1; P.stuck = 0;
    $('title').hidden = true; $('over').hidden = true;
    nextWave();
  }
  function gameOver() {
    S.phase = 'over'; P.pulling = false;
    for (const j of J) if (j.state === 'stuck') { j.state = 'fly'; const a = rnd(0, TAU), v = rnd(200, 500) * U; j.vx = Math.cos(a) * v; j.vy = Math.sin(a) * v; }
    P.stuck = 0;
    const nb = S.score > S.best;
    if (nb) { S.best = S.score; store.best = S.best; save(); }
    sfx.over();
    setTimeout(() => {
      if (S.phase !== 'over') return;
      $('overHead').textContent = nb ? 'New best!' : `Eaten on wave ${S.wave}`;
      $('overScore').textContent = S.score.toLocaleString('en-IN');
      $('overLine').textContent = `${S.kills} wrecked · longest chain ${S.bestCombo} · best ${S.best.toLocaleString('en-IN')}`;
      $('over').hidden = false;
    }, 900);
    hud();
  }
  function hud() {
    $('score').textContent = S.score.toLocaleString('en-IN');
    $('wave').textContent = `Wave ${Math.max(1, S.wave)}`;
    $('hearts').textContent = '♥'.repeat(Math.max(0, S.hearts)) + '♡'.repeat(Math.max(0, 3 - S.hearts));
    const c = $('combo');
    c.classList.toggle('on', S.combo >= 3 && S.phase === 'play');
    c.classList.toggle('frenzy', S.frenzy > 0);
    $('comboN').textContent = S.combo;
    $('comboX').textContent = `x${1 + Math.min(9, Math.floor(S.combo / 4))}${S.frenzy > 0 ? ' ×2' : ''}`;
  }

  // ---------------------------------------------------------------- step
  function step(rdt) {
    let dt = Math.min(rdt, 1 / 30);
    if (S.slow > 0) { S.slow -= rdt; dt *= 0.3; }
    S.t += dt;
    const play = S.phase === 'play';

    // player
    if (play) {
      const mass = 1 + P.stuck / 140;
      const k = 70 / mass, damp = Math.exp(-dt * 9);
      P.vx = (P.vx + (P.tx - P.x) * k * dt) * damp; P.vy = (P.vy + (P.ty - P.y) * k * dt) * damp;
      const sp = Math.hypot(P.vx, P.vy), max = 1500 * U / mass;
      if (sp > max) { P.vx *= max / sp; P.vy *= max / sp; }
    } else { P.vx *= Math.exp(-dt * 3); P.vy *= Math.exp(-dt * 3); if (S.phase === 'title') { P.tx = W / 2 + Math.cos(S.t * 0.5) * W * 0.2; P.ty = H / 2 + Math.sin(S.t * 0.8) * H * 0.15; P.vx += (P.tx - P.x) * dt * 2; P.vy += (P.ty - P.y) * dt * 2; } }
    P.x = clamp(P.x + P.vx * dt, P.r, W - P.r); P.y = clamp(P.y + P.vy * dt, P.r, H - P.r);
    if (Math.hypot(P.vx, P.vy) > 30 * U) P.look = Math.atan2(P.vy, P.vx);
    if (P.pulling) P.charge = Math.min(1, P.charge + dt / 1.1);
    P.rot += dt * (P.pulling ? 1.4 + P.charge * 3 : 0.4);
    if (P.hurtT > 0) P.hurtT -= dt;

    // junk
    const pullR = (230 + 150 * P.charge) * U * (S.frenzy > 0 ? 1.35 : 1);
    let stuck = 0;
    const sh = shellR(P.stuck);
    for (const j of J) {
      j.px = j.x; j.py = j.y;
      if (j.state === 'stuck') {
        stuck++;
        const d = P.r + 3 * U + j.sf * (sh - P.r - 3 * U);
        const tx = P.x + Math.cos(j.sa + P.rot) * d, ty = P.y + Math.sin(j.sa + P.rot) * d;
        j.x += (tx - j.x) * Math.min(1, dt * 22); j.y += (ty - j.y) * Math.min(1, dt * 22);
        j.ang += dt * 2;
        continue;
      }
      if (j.state === 'free' && P.pulling && play) {
        const dx = P.x - j.x, dy = P.y - j.y, d = Math.hypot(dx, dy);
        if (d < pullR) {
          const f = (900 + 2600 * (1 - d / pullR)) * U * (0.5 + P.charge);
          j.vx += (dx / d * f + -dy / d * f * 0.35) * dt; j.vy += (dy / d * f + dx / d * f * 0.35) * dt;
          if (d < sh + 6 * U) { j.state = 'stuck'; j.sa = Math.atan2(-dy, -dx) - P.rot; j.sf = Math.random() * Math.random(); stuck++; if (Math.random() < 0.25) sfx.clink(); continue; }
        }
      }
      const fr = j.state === 'fly' ? 1.3 : 2.4;
      j.vx *= Math.exp(-dt * fr); j.vy *= Math.exp(-dt * fr);
      j.x += j.vx * dt; j.y += j.vy * dt; j.ang += j.spin * dt;
      if (j.x < j.r) { j.x = j.r; j.vx = Math.abs(j.vx) * 0.7; } else if (j.x > W - j.r) { j.x = W - j.r; j.vx = -Math.abs(j.vx) * 0.7; }
      if (j.y < j.r) { j.y = j.r; j.vy = Math.abs(j.vy) * 0.7; } else if (j.y > H - j.r) { j.y = H - j.r; j.vy = -Math.abs(j.vy) * 0.7; }
      if (j.state === 'fly' && j.vx * j.vx + j.vy * j.vy < (130 * U) ** 2) j.state = 'free';
      if (j.hitCool > 0) j.hitCool -= dt;
    }
    P.stuck = stuck;

    // monsters
    if (play) {
      if (S.toSpawn.length) {
        S.spawnT -= dt;
        if (S.spawnT <= 0) { for (let i = Math.min(S.toSpawn.length, 1 + Math.floor(S.wave / 3)); i > 0; i--) spawnEnemy(S.toSpawn.shift()); S.spawnT = Math.max(0.25, 1.15 - S.wave * 0.08) * rnd(0.6, 1.3); }
      } else if (!E.length && S.clearT <= 0) {
        S.clearT = 2.2; S.hearts = Math.min(3, S.hearts + 1);
        const bonus = 100 * S.wave; S.score += bonus;
        S.banner = { text: `Wave ${S.wave} cleared  +${bonus}`, t: 1.8 }; sfx.clear(); hud();
      }
      if (S.clearT > 0) { S.clearT -= dt; if (S.clearT <= 0) nextWave(); }
    }
    for (const e of E) {
      const k = KIND[e.type];
      e.t += dt; e.flash -= dt;
      const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1;
      let ax = 0, ay = 0, sp = k.sp * U * (1 + Math.min(S.wave, 20) * 0.05);
      if (e.type === 'dasher') {
        e.modeT -= dt;
        if (e.mode === 'walk' && e.modeT <= 0) { e.mode = 'aim'; e.modeT = 0.55; }
        else if (e.mode === 'aim') { sp = 0; e.dx = dx / d; e.dy = dy / d; if (e.modeT <= 0) { e.mode = 'dash'; e.modeT = 0.32; e.vx = e.dx * 720 * U; e.vy = e.dy * 720 * U; } }
        else if (e.mode === 'dash') { sp = 0; if (e.modeT <= 0) { e.mode = 'walk'; e.modeT = rnd(1.4, 2.4); } }
      }
      if (e.type === 'splitter' || e.type === 'mini') { e.wob += dt * 5; ax += Math.cos(e.wob) * -dy / d * 140 * U; ay += Math.sin(e.wob) * dx / d * 140 * U; }
      if (e.type === 'boss') { e.spit -= dt; if (e.spit <= 0 && play) { e.spit = Math.max(1.4, 3.2 - S.wave * 0.08); const m = spawnEnemy('drone', e.x, e.y); const a = rnd(0, TAU); m.vx = Math.cos(a) * 300 * U; m.vy = Math.sin(a) * 300 * U; } }
      if (e.type === 'spitter' && play) {
        const want = 210 * U; if (d < want) sp = -sp * 0.8;
        ax += -dy / d * 60 * U; ay += dx / d * 60 * U;
        e.spit -= dt;
        if (e.spit <= 0 && d < 520 * U) { e.spit = Math.max(1.3, 2.6 - S.wave * 0.06) * rnd(0.8, 1.2); const v = 250 * U * (1 + Math.min(S.wave, 20) * 0.03); B.push({ x: e.x, y: e.y, vx: dx / d * v, vy: dy / d * v, r: 7 * U, life: 4 }); e.flash = 0.06; }
      }
      if (play && e.mode !== 'dash') { ax += dx / d * sp * 4; ay += dy / d * sp * 4; }
      else if (!play) { ax -= dx / d * 200 * U; ay -= dy / d * 200 * U; }
      e.vx = (e.vx + ax * dt) * Math.exp(-dt * (e.mode === 'dash' ? 0.6 : 4)); e.vy = (e.vy + ay * dt) * Math.exp(-dt * (e.mode === 'dash' ? 0.6 : 4));
      e.x += e.vx * dt; e.y += e.vy * dt;
      // the player: a coat of junk is armour, bare skin is a lost heart
      if (play && !e.dead) {
        const rr = (P.stuck ? sh : P.r) + e.r * 0.85;
        if (d < rr) {
          if (P.stuck >= ARMOUR) {
            let off = Math.min(P.stuck, 12 + Math.round(e.r / U / 2)), knocked = 0;
            for (const j of J) { if (knocked >= off) break; if (j.state !== 'stuck') continue; const jx = j.x - e.x, jy = j.y - e.y; if (Math.hypot(jx, jy) > e.r + 26 * U && knocked > 1) continue; j.state = 'fly'; const a = Math.atan2(j.y - P.y, j.x - P.x) + rnd(-0.6, 0.6), v = rnd(200, 400) * U; j.vx = Math.cos(a) * v; j.vy = Math.sin(a) * v; knocked++; }
            const push = 520 * U * (13 * U / e.r);
            e.vx = -dx / d * push; e.vy = -dy / d * push; if (e.mode === 'dash') { e.mode = 'walk'; e.modeT = 1.2; }
            P.vx += dx / d * 90 * U; P.vy += dy / d * 90 * U;
            shake(3); sfx.clank(); sparks((e.x + P.x) / 2, (e.y + P.y) / 2, 6, '#fff', 200);
            damage(e, 1, -dx / d, -dy / d);
          } else hurt(e);
        }
      }
    }
    // flying junk wrecks monsters
    for (const j of J) {
      if (j.state !== 'fly' || j.hitCool > 0) continue;
      const v2 = j.vx * j.vx + j.vy * j.vy;
      if (v2 < (210 * U) ** 2) continue;
      for (const e of E) {
        if (e.dead) continue;
        const dx = j.x - e.x, dy = j.y - e.y, rr = e.r + j.r;
        if (dx * dx + dy * dy < rr * rr) {
          const d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
          const kb = Math.sqrt(v2) * 0.07 * (13 * U / e.r);
          e.vx -= nx * kb; e.vy -= ny * kb;
          const dot = j.vx * nx + j.vy * ny;
          j.vx = (j.vx - 2 * dot * nx) * 0.55; j.vy = (j.vy - 2 * dot * ny) * 0.55;
          j.x = e.x + nx * (rr + 1); j.y = e.y + ny * (rr + 1); j.hitCool = 0.08;
          sparks(j.x, j.y, 3, '#fff', 160);
          damage(e, j.kind === 3 ? 3 : 1, -nx, -ny);
          break;
        }
      }
    }
    // spit globs: they strip armour, or cost a heart if you are bare
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i]; b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt;
      let gone = b.life <= 0 || b.x < -40 || b.y < -40 || b.x > W + 40 || b.y > H + 40 || !play;
      if (!gone) {
        const dx = b.x - P.x, dy = b.y - P.y, d = Math.hypot(dx, dy);
        if (d < (P.stuck ? sh : P.r) + b.r) {
          gone = true; sparks(b.x, b.y, 10, '#7dff6b', 220);
          if (P.stuck >= ARMOUR) {
            let k = 0; for (const j of J) { if (k >= 18) break; if (j.state !== 'stuck') continue; j.state = 'fly'; const a = Math.atan2(j.y - P.y, j.x - P.x), v = rnd(150, 350) * U; j.vx = Math.cos(a) * v; j.vy = Math.sin(a) * v; k++; }
            shake(4); sfx.clank();
          } else hurt(b);
        } else for (const j of J) { if (j.state !== 'fly') continue; const jx = j.x - b.x, jy = j.y - b.y; if (jx * jx + jy * jy < (b.r + j.r + 2 * U) ** 2) { gone = true; sparks(b.x, b.y, 6, '#7dff6b', 160); sfx.hit(); break; } }
      }
      if (gone) B.splice(i, 1);
    }
    // monsters keep apart a little
    for (let a = 0; a < E.length; a++) for (let b = a + 1; b < E.length; b++) {
      const p = E[a], q = E[b], dx = q.x - p.x, dy = q.y - p.y, rr = p.r + q.r, d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.01) { const d = Math.sqrt(d2), o = (rr - d) / 2, nx = dx / d, ny = dy / d; p.x -= nx * o; p.y -= ny * o; q.x += nx * o; q.y += ny * o; }
    }
    for (let i = E.length - 1; i >= 0; i--) if (E[i].dead) E.splice(i, 1);

    // keep the room stocked with junk
    if (S.phase !== 'over' && J.length < S.junkTarget * (1 - Math.min(0.45, S.wave * 0.035)) && Math.random() < dt * 12) {
      let x, y, tries = 0;
      do { x = rnd(20, W - 20); y = rnd(70, H - 20); tries++; } while (Math.hypot(x - P.x, y - P.y) < 160 * U && tries < 6);
      makeJunk(x, y);
    }

    // too much junk lying about makes it easy: the oldest loose bits fade away
    if (J.length > S.junkTarget * 1.5) for (let i = 0; i < J.length && J.length > S.junkTarget * 1.5; i++) {
      const j = J[i]; if (j.state === 'free' && Math.hypot(j.x - P.x, j.y - P.y) > 200 * U) { sparks(j.x, j.y, 1, '#567', 60); J.splice(i, 1); i--; }
    }
    // combo, frenzy, effects
    if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) { if (S.combo >= 6) { const b = S.combo * 15; S.score += b; S.banner = { text: `${S.combo} chain  +${b}`, t: 1.3 }; } S.combo = 0; S.frenzyUsed = false; hud(); } }
    if (S.frenzy > 0) { S.frenzy -= dt; if (S.frenzy <= 0) hud(); }
    if (S.banner) { S.banner.t -= dt; if (S.banner.t <= 0) S.banner = null; }
    S.shake *= Math.exp(-dt * 9); S.flash = Math.max(0, S.flash - dt); S.hurtFlash = Math.max(0, S.hurtFlash - dt);
    for (let i = F.length - 1; i >= 0; i--) { const f = F[i]; f.life -= dt; if (f.life <= 0) { F.splice(i, 1); continue; } f.vx *= Math.exp(-dt * 3); f.vy *= Math.exp(-dt * 3); f.x += f.vx * dt; f.y += f.vy * dt; }
    for (let i = T.length - 1; i >= 0; i--) { const w = T[i]; w.life -= dt * 0.9; w.y += w.vy * dt; if (w.life <= 0) T.splice(i, 1); }
    for (let i = R.length - 1; i >= 0; i--) { const r = R[i]; r.life -= dt * 2.2; r.r += (r.max - r.r) * Math.min(1, dt * 10); if (r.life <= 0) R.splice(i, 1); }

    // the hum follows the charge
    if (hum) {
      const t = A.currentTime, on = P.pulling && play;
      hum.gn.gain.setTargetAtTime(on ? 0.045 + P.charge * 0.06 : 0, t, 0.04);
      hum.f.frequency.setTargetAtTime(200 + P.charge * 2400 + P.stuck * 3, t, 0.05);
      hum.o1.frequency.setTargetAtTime(55 + P.charge * 55, t, 0.05); hum.o2.frequency.setTargetAtTime(55.7 + P.charge * 56, t, 0.05);
    }
    beat(dt);
  }

  // ---------------------------------------------------------------- draw
  function poly(x, y, r, n, a) { g.beginPath(); for (let i = 0; i < n; i++) { const t = a + i * TAU / n; g.lineTo(x + Math.cos(t) * r, y + Math.sin(t) * r); } g.closePath(); }
  function drawJunk(j, frenzyCol) {
    g.fillStyle = frenzyCol || j.col;
    if (j.kind === 0) { // bolt
      g.save(); g.translate(j.x, j.y); g.rotate(j.ang); g.fillRect(-j.r * 1.3, -j.r * 0.45, j.r * 2.6, j.r * 0.9); g.fillRect(-j.r * 1.5, -j.r * 0.8, j.r * 0.7, j.r * 1.6); g.restore();
    } else if (j.kind === 1) { // nut
      poly(j.x, j.y, j.r, 6, j.ang); g.fill(); g.fillStyle = '#06070c'; g.beginPath(); g.arc(j.x, j.y, j.r * 0.38, 0, TAU); g.fill();
    } else if (j.kind === 2) { // cog
      poly(j.x, j.y, j.r * 1.05, 8, j.ang); g.fill(); poly(j.x, j.y, j.r * 1.05, 8, j.ang + TAU / 16); g.fill();
    } else { // gold
      g.shadowColor = '#ffd24a'; g.shadowBlur = 8 * U; poly(j.x, j.y, j.r * 1.2, 4, j.ang); g.fill(); g.shadowBlur = 0;
    }
  }
  function drawEnemy(e) {
    const k = KIND[e.type], wob = Math.sin(e.t * 6) * 0.06;
    g.save(); g.translate(e.x, e.y);
    const aim = e.type === 'dasher' && e.mode === 'aim';
    if (aim) { g.strokeStyle = 'rgba(255,162,74,.45)'; g.lineWidth = 2 * U; g.setLineDash([6 * U, 6 * U]); g.beginPath(); g.moveTo(0, 0); g.lineTo(e.dx * 260 * U, e.dy * 260 * U); g.stroke(); g.setLineDash([]); }
    const r = e.r * (1 + wob) * (aim ? 1 + Math.sin(e.t * 40) * 0.05 : 1);
    // spikes
    const spikes = e.type === 'tank' ? 14 : e.type === 'boss' ? 22 : e.type === 'mini' ? 6 : 9;
    g.fillStyle = e.flash > 0 ? '#fff' : k.col;
    g.beginPath();
    for (let i = 0; i < spikes * 2; i++) { const a = i * Math.PI / spikes + e.t * (e.type === 'boss' ? 0.4 : 1.2), rr = i % 2 ? r : r * (e.type === 'tank' ? 1.18 : 1.32); g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath(); g.fill();
    g.fillStyle = e.flash > 0 ? '#fff' : shade(k.col); g.beginPath(); g.arc(0, 0, r * 0.82, 0, TAU); g.fill();
    // angry eyes looking at you
    const la = Math.atan2(P.y - e.y, P.x - e.x), ex = Math.cos(la) * r * 0.18, ey = Math.sin(la) * r * 0.18;
    const er = r * (e.type === 'boss' ? 0.2 : 0.26);
    for (const s of [-1, 1]) {
      const cx = s * r * 0.34 + ex, cy = -r * 0.08 + ey;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, er, 0, TAU); g.fill();
      g.fillStyle = '#0b0b12'; g.beginPath(); g.arc(cx + Math.cos(la) * er * 0.35, cy + Math.sin(la) * er * 0.35, er * 0.55, 0, TAU); g.fill();
      g.strokeStyle = '#0b0b12'; g.lineWidth = Math.max(1.5, r * 0.09); g.beginPath(); g.moveTo(cx - s * er * 1.1, cy - er * 1.5); g.lineTo(cx + s * er * 0.9, cy - er * 0.8); g.stroke();
    }
    g.fillStyle = '#0b0b12'; g.beginPath(); g.ellipse(ex * 0.6, r * 0.38 + ey * 0.6, r * 0.32, r * (e.type === 'boss' ? 0.2 : 0.12), 0, 0, TAU); g.fill();
    if (e.max > 2) {
      const w = r * 1.6; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(-w / 2, -r - 12 * U, w, 4 * U);
      g.fillStyle = k.col; g.fillRect(-w / 2, -r - 12 * U, w * Math.max(0, e.hp / e.max), 4 * U);
    }
    g.restore();
  }
  const shadeCache = {};
  function shade(hex) {
    if (shadeCache[hex]) return shadeCache[hex];
    const n = parseInt(hex.slice(1), 16), r = n >> 16, gg = (n >> 8) & 255, b = n & 255;
    return (shadeCache[hex] = `rgb(${r * 0.78 | 0},${gg * 0.78 | 0},${b * 0.78 | 0})`);
  }
  function drawPlayer() {
    const blink = P.hurtT > 0 && Math.floor(P.hurtT * 12) % 2 === 0;
    if (P.pulling) {
      const pr = (230 + 150 * P.charge) * U * (S.frenzy > 0 ? 1.35 : 1);
      g.strokeStyle = `rgba(102,240,255,${0.07 + P.charge * 0.12})`; g.lineWidth = 2 * U;
      for (let i = 0; i < 3; i++) { const rr = pr * (1 - ((S.t * 0.9 + i / 3) % 1)); g.beginPath(); g.arc(P.x, P.y, rr, 0, TAU); g.stroke(); }
      g.strokeStyle = `rgba(255,210,74,${0.5 + P.charge * 0.5})`; g.lineWidth = 3 * U;
      g.beginPath(); g.arc(P.x, P.y, shellR(P.stuck) + 7 * U, -Math.PI / 2, -Math.PI / 2 + TAU * P.charge); g.stroke();
    }
    if (blink) return;
    const grd = g.createRadialGradient(P.x - P.r * 0.3, P.y - P.r * 0.4, P.r * 0.1, P.x, P.y, P.r * 1.3);
    grd.addColorStop(0, '#e9fdff'); grd.addColorStop(0.5, S.frenzy > 0 ? '#ffd24a' : '#66f0ff'); grd.addColorStop(1, S.frenzy > 0 ? '#ff7a3d' : '#2a7fd6');
    g.fillStyle = grd; g.beginPath(); g.arc(P.x, P.y, P.r, 0, TAU); g.fill();
    const ex = Math.cos(P.look) * P.r * 0.22, ey = Math.sin(P.look) * P.r * 0.22, squint = P.pulling ? 0.35 : 1;
    for (const s of [-1, 1]) {
      g.fillStyle = '#0b1020';
      g.beginPath(); g.ellipse(P.x + s * P.r * 0.32 + ex, P.y - P.r * 0.1 + ey, P.r * 0.13, P.r * 0.2 * squint, 0, 0, TAU); g.fill();
    }
    g.strokeStyle = '#0b1020'; g.lineWidth = Math.max(1.5, P.r * 0.1); g.beginPath();
    if (P.pulling) { g.ellipse(P.x + ex, P.y + P.r * 0.36 + ey, P.r * 0.2, P.r * 0.13, 0, 0, TAU); g.fillStyle = '#0b1020'; g.fill(); }
    else { g.arc(P.x + ex, P.y + P.r * 0.18 + ey, P.r * 0.28, 0.2, Math.PI - 0.2); g.stroke(); }
  }
  function draw() {
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.fillStyle = '#06070c'; g.fillRect(0, 0, W, H);
    g.save();
    if (S.shake > 0.3) g.translate(rnd(-1, 1) * S.shake, rnd(-1, 1) * S.shake);
    // the floor: a grid of dots that bends toward you while you pull
    const sp = 34 * U, pull = P.pulling ? (0.4 + P.charge) * 2600 * U : 0;
    g.fillStyle = S.frenzy > 0 ? `hsla(${(S.t * 120) % 360},80%,60%,.22)` : 'rgba(120,150,210,.16)';
    for (let y = sp / 2; y < H; y += sp) for (let x = sp / 2; x < W; x += sp) {
      let px = x, py = y;
      if (pull) { const dx = P.x - x, dy = P.y - y, d = Math.hypot(dx, dy) + 40 * U, m = Math.min(0.55, pull / (d * d) * 8); px += dx * m; py += dy * m; }
      g.fillRect(px - U, py - U, 2 * U, 2 * U);
    }
    for (const r of R) { g.strokeStyle = r.col; g.globalAlpha = Math.max(0, r.life) * 0.6; g.lineWidth = 3 * U * r.life; g.beginPath(); g.arc(r.x, r.y, r.r, 0, TAU); g.stroke(); }
    g.globalAlpha = 1;
    const fz = S.frenzy > 0;
    for (const j of J) if (j.state === 'free') drawJunk(j, fz ? `hsl(${(j.born * 200 + S.t * 200) % 360},90%,65%)` : null);
    for (const e of E) drawEnemy(e);
    for (const b of B) { g.fillStyle = 'rgba(125,255,107,.25)'; g.beginPath(); g.arc(b.x, b.y, b.r * 1.9, 0, TAU); g.fill(); g.fillStyle = '#b8ff9e'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill(); }
    // flying junk gets a streak
    g.lineCap = 'round';
    for (const j of J) if (j.state === 'fly') {
      g.strokeStyle = fz ? 'rgba(255,210,74,.5)' : 'rgba(180,230,255,.35)'; g.lineWidth = j.r * 1.2;
      g.beginPath(); g.moveTo(j.px - j.vx * 0.02, j.py - j.vy * 0.02); g.lineTo(j.x, j.y); g.stroke();
      drawJunk(j, fz ? '#ffe9a0' : null);
    }
    for (const j of J) if (j.state === 'stuck') drawJunk(j, fz ? `hsl(${(j.sa * 60 + S.t * 300) % 360},90%,65%)` : null);
    if (S.phase !== 'over') drawPlayer();
    g.globalCompositeOperation = 'lighter';
    for (const f of F) { g.globalAlpha = Math.max(0, f.life / f.max); g.fillStyle = f.col; g.fillRect(f.x - f.s / 2, f.y - f.s / 2, f.s, f.s); }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const w of T) { g.globalAlpha = Math.min(1, w.life * 2); g.font = `900 ${w.size}px ui-rounded, system-ui, sans-serif`; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText(w.text, w.x + 2, w.y + 2); g.fillStyle = w.col; g.fillText(w.text, w.x, w.y); }
    g.globalAlpha = 1;
    g.restore();
    if (S.banner && S.phase === 'play') {
      const a = Math.min(1, S.banner.t * 3, (1.8 - S.banner.t) * 6);
      g.globalAlpha = Math.max(0, a); g.font = `900 ${Math.round(26 * Math.min(1.3, U))}px ui-rounded, system-ui, sans-serif`;
      g.textAlign = 'center'; g.fillStyle = '#f3f7ff'; g.fillText(S.banner.text, W / 2, H * 0.24); g.globalAlpha = 1;
    }
    if (S.flash > 0) { g.fillStyle = `rgba(255,255,255,${S.flash * 0.6})`; g.fillRect(0, 0, W, H); }
    if (S.hurtFlash > 0) { g.fillStyle = `rgba(255,40,80,${S.hurtFlash * 0.45})`; g.fillRect(0, 0, W, H); }
  }

  // ---------------------------------------------------------------- input
  let touchOffset = 0;
  function aim(e) {
    touchOffset = e.pointerType === 'touch' ? 60 * U : 0; // keep the blob above your finger
    P.tx = clamp(e.clientX, 0, W); P.ty = clamp(e.clientY - touchOffset, 0, H);
  }
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); audio();
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    if (S.phase !== 'play') return;
    aim(e); startPull();
  });
  cv.addEventListener('pointermove', e => { if (S.phase === 'play' && (e.pointerType === 'mouse' || P.pulling)) aim(e); });
  const up = () => { if (P.pulling) blast(); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  let spaceDown = false;
  addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat) return;
    e.preventDefault(); audio();
    if (S.phase === 'title' || (S.phase === 'over' && !$('over').hidden)) { start(); return; }
    spaceDown = true; startPull();
  });
  addEventListener('keyup', e => { if (e.code === 'Space' && spaceDown) { spaceDown = false; up(); } });
  $('btnPlay').addEventListener('click', start);
  $('btnAgain').addEventListener('click', start);
  $('btnSound').addEventListener('click', () => { audio(); setSound(!S.sound); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { P.pulling = false; } });

  // ---------------------------------------------------------------- loop
  resize(); setSound(S.sound);
  seedJunk(S.junkTarget);
  if (S.best) $('bestLine').textContent = `Your best: ${S.best.toLocaleString('en-IN')}`;
  hud();
  let last = performance.now();
  function frame(now) {
    step(Math.max(0, (now - last) / 1000)); last = now;
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.__yoink = { S, P, J, E, step, start, startPull, blast, spawnEnemy, kill, nextWave };
})();
