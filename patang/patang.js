/* Patang: a rooftop kite fight.
   Every kite hangs on a string from a roof. Strings that cross rub (a "pench"),
   and whoever pulls harder cuts the other. Cut kites drift off and can be caught. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('stage'), g = cv.getContext('2d');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const lerp = (a, b, k) => a + (b - a) * k;

  const PALETTES = [
    ['#e8344e', '#ffd23f'], ['#2a6fdb', '#ffffff'], ['#1aa36b', '#ffe066'], ['#8e3fd6', '#ff8fc7'], ['#111111', '#ff5a36'],
    ['#ff7a1a', '#2a2a6e'], ['#00a8c6', '#ffef9a'], ['#d62d8a', '#79e0ff'], ['#ffffff', '#e8344e'], ['#3d3d3d', '#9bf26b'],
  ];
  const NAMES = ['Sharma ji', 'the Bansals', 'Pinky', 'Babloo', 'Chhotu', 'Guddu', 'roof number 7', 'the tall building', 'Mishra uncle', 'Rinku', 'the twins', 'Bittu'];

  const store = (() => { try { return localStorage; } catch (_) { return null; } })();
  const saved = (() => { try { return JSON.parse(store.getItem('patang') || '{}'); } catch (_) { return {}; } })();
  const S = { cuts: 0, loots: 0, lost: 0, best: saved.best || 0, streak: 0, sound: true, t: 0, wind: 0 };
  const save = () => { try { store.setItem('patang', JSON.stringify({ best: S.best })); } catch (_) {} };

  let W = 0, H = 0, DPR = 1, U = 1, roofY = 0;
  const roofs = [];
  function resize() {
    DPR = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    U = clamp(Math.min(W, H) / 520, 0.7, 1.3);
    roofY = H - Math.max(90, H * 0.16);
    roofs.length = 0;
    let x = -20;
    while (x < W + 20) {
      const w = rnd(70, 150) * U;
      roofs.push({ x, w, y: roofY + rnd(-40, 30) * U, tank: Math.random() < 0.4, col: pick(['#7a3b2e', '#6b3330', '#83452f', '#5e2f2c', '#8a503a']) });
      x += w + rnd(-4, 8);
    }
    // our roof is the one in the middle
    const mid = roofs.reduce((b, r) => Math.abs(r.x + r.w / 2 - W / 2) < Math.abs(b.x + b.w / 2 - W / 2) ? r : b, roofs[0]);
    mid.ours = true; mid.y = roofY - 10 * U; mid.tank = false;
    me.ax = W / 2; me.ay = mid.y - 22 * U;
    if (!me.x) { me.x = W / 2; me.y = H * 0.45; me.tx = me.x; me.ty = me.y; }
  }

  /* ---------- kites ---------- */
  const me = { ax: 0, ay: 0, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, rot: 0, pal: ['#e8344e', '#ffd23f'], mine: true, alive: true, speed: 0, size: 1.15 };
  const foes = [], falling = [];
  function spawnFoe() {
    const taken = new Set(foes.filter(f => f.alive).map(f => f.roof));
    const rs = roofs.filter(r => !r.ours && r.x > 0 && r.x + r.w < W && !taken.has(r));
    const r = pick(rs.length ? rs : roofs);
    const used = new Set(foes.map(f => f.pal));
    let pal; do { pal = pick(PALETTES); } while (used.has(pal) && used.size < PALETTES.length - 1);
    foes.push({
      ax: r.x + r.w / 2, ay: r.y - 18 * U, x: r.x + r.w / 2, y: r.y - 30 * U, vx: 0, vy: -200 * U, tx: 0, ty: 0, rot: 0,
      roof: r, pal, name: pick(NAMES), str: rnd(0.65, 1.25), phase: rnd(0, 10), zx: rnd(0.15, 0.85), zy: rnd(0.18, 0.5),
      mode: 'wander', modeT: rnd(3, 7), alive: true, speed: 0, size: rnd(0.85, 1.05), born: S.t,
    });
  }
  // the string: a sagging curve from the roof to the kite, sampled as points
  function stringPts(k, n = 18) {
    const pts = [];
    const dx = k.x - k.ax, dy = k.y - k.ay, len = Math.hypot(dx, dy);
    const sag = clamp(len * 0.18, 10, 140) * (1 - clamp(k.speed / 1200, 0, 0.6));
    const cx = (k.x + k.ax) / 2 + S.wind * 30, cy = (k.y + k.ay) / 2 + sag;
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push({ x: u * u * k.ax + 2 * u * t * cx + t * t * k.x, y: u * u * k.ay + 2 * u * t * cy + t * t * k.y });
    }
    return pts;
  }
  function segX(a, b, c, d) {
    const r = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    if (Math.abs(r) < 1e-9) return null;
    const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / r;
    const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / r;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) } : null;
  }
  function crossing(p, q) {
    for (let i = 1; i < p.length - 1; i++) for (let j = 1; j < q.length - 1; j++) { const x = segX(p[i], p[i + 1], q[j], q[j + 1]); if (x) return x; }
    return null;
  }

  /* ---------- sound ---------- */
  let ac = null, out = null, noiseBuf = null, windG = null, rub = null;
  function audio() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return ac; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ac = new AC();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4;
    out = ac.createGain(); out.gain.value = 0.85; out.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const mk = (type, f, q) => { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = ac.createGain(); gn.gain.value = 0; s.connect(fl).connect(gn).connect(out); s.start(); return { gn, fl }; };
    windG = mk('lowpass', 500, 0.5);
    rub = mk('bandpass', 3200, 2.5); // glass-coated string rubbing: a gritty hiss
    return ac;
  }
  function env(t, a, peak, dec) { const e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(peak, t + a); e.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); return e; }
  function noise(t, type, f, q, peak, a, dec, pan = 0) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const e = env(t, a, peak, dec); s.connect(fl).connect(e); toOut(e, pan); s.start(t, Math.random()); s.stop(t + a + dec + 0.05);
  }
  function tone(t, type, f0, f1, peak, a, dec, pan = 0) {
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + dec);
    const e = env(t, a, peak, dec); o.connect(e); toOut(e, pan); o.start(t); o.stop(t + a + dec + 0.05);
  }
  function toOut(n, pan) { if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); n.connect(p); p.connect(out); } else n.connect(out); }
  const live = () => S.sound && ac && ac.state === 'running';
  function snapSound(pan) { if (!live()) return; const t = ac.currentTime; noise(t, 'highpass', 2500, 0.7, 0.6, 0.001, 0.03, pan); tone(t, 'triangle', 1400, 300, 0.15, 0.001, 0.12, pan); }
  function cheer() {
    if (!live()) return; const t = ac.currentTime + 0.05;
    // a crowd on the rooftops: lots of voices as filtered noise swelling, then the shout
    noise(t, 'bandpass', 900, 0.8, 0.35, 0.25, 1.4, -0.3); noise(t + 0.05, 'bandpass', 1500, 1.2, 0.22, 0.3, 1.2, 0.3);
    for (let i = 0; i < 6; i++) {
      const f = rnd(220, 420), s = t + rnd(0, 0.3);
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, s); o.frequency.linearRampToValueAtTime(f * 1.5, s + 0.25); o.frequency.exponentialRampToValueAtTime(f * 0.8, s + 0.9);
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 800; bp.Q.value = 3;
      const e = env(s, 0.08, 0.05, 0.8); o.connect(bp).connect(e); toOut(e, rnd(-0.7, 0.7)); o.start(s); o.stop(s + 1);
    }
    // and a dhol: dha dhin dhin dha
    [[0, 1], [0.18, 0.5], [0.3, 0.5], [0.48, 1], [0.66, 0.6], [0.78, 0.6], [0.96, 1]].forEach(([d, k]) => {
      tone(t + 0.4 + d, 'sine', k > 0.8 ? 95 : 140, 60, 0.5 * k, 0.003, 0.28);
      noise(t + 0.4 + d, 'bandpass', k > 0.8 ? 300 : 1800, 1.5, 0.25 * k, 0.002, 0.08);
    });
  }
  function sadSound() { if (!live()) return; const t = ac.currentTime + 0.02; tone(t, 'triangle', 440, 220, 0.15, 0.02, 0.7); tone(t + 0.25, 'triangle', 330, 160, 0.12, 0.02, 0.8); }
  function lootSound() { if (!live()) return; const t = ac.currentTime + 0.01; [0, 4, 7, 12].forEach((n, i) => tone(t + i * 0.07, 'sine', 660 * Math.pow(2, n / 12), 660 * Math.pow(2, n / 12), 0.15, 0.005, 0.3)); }

  /* ---------- effects ---------- */
  const sparks = [], words = [], birds = [];
  let toastTimer = 0, flash = 0;
  function toast(m, ms = 2200) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }
  function say(hi, en, x, y, col) { words.push({ hi, en, x: clamp(x, 110, W - 110), y: clamp(y, 140, H - 160), t: S.t, col }); if (words.length > 5) words.shift(); }
  function hud() { $('cuts').textContent = S.cuts; $('loots').textContent = S.loots; $('lost').textContent = S.lost; }

  // a cut kite becomes a falling kite with a loose string that trails behind it
  function cutLoose(k, at) {
    k.alive = false;
    const chain = [];
    const n = 14, dx = (at.x - k.x) / n, dy = (at.y - k.y) / n;
    for (let i = 0; i <= n; i++) chain.push({ x: k.x + dx * i, y: k.y + dy * i, px: k.x + dx * i, py: k.y + dy * i });
    falling.push({ x: k.x, y: k.y, vx: k.vx * 0.3 + 30, vy: -20, rot: k.rot, vr: rnd(-1, 1), pal: k.pal, size: k.size, chain, seg: Math.hypot(at.x - k.x, at.y - k.y) / n, t: S.t, mine: k.mine, name: k.name });
    for (let i = 0; i < 20; i++) sparks.push({ x: at.x, y: at.y, vx: rnd(-260, 260), vy: rnd(-260, 120), t: S.t, life: rnd(0.3, 0.8) });
  }

  /* ---------- pench: strings crossing ---------- */
  const fights = new Map(); // foe -> { me: progress, foe: progress, x, y }
  function fightStep(dt) {
    let rubbing = 0;
    if (!me.alive) { fights.clear(); return 0; }
    const mine = stringPts(me);
    for (const f of foes) {
      if (!f.alive) continue;
      const x = crossing(mine, stringPts(f));
      let F = fights.get(f);
      if (!x) { if (F) { F.me = Math.max(0, F.me - dt * 0.4); F.foe = Math.max(0, F.foe - dt * 0.4); if (F.me + F.foe === 0) fights.delete(f); } continue; }
      if (!F) { F = { me: 0, foe: 0 }; fights.set(f, F); if (S.t - (F.said || 0) > 2) say('पेंच!', 'pench!', x.x, x.y - 40, '#fff0a8'); }
      F.x = x.x; F.y = x.y;
      // you win the pench by pulling: the faster your kite moves while the strings touch, the faster you cut
      const myPull = 0.25 + 1.9 * clamp(me.speed / (700 * U), 0, 1.3);
      const foePull = f.str * (0.3 + 1.1 * clamp(f.speed / (700 * U), 0, 1.2));
      F.me += myPull * dt * 0.55; F.foe += foePull * dt * 0.55;
      rubbing = Math.max(rubbing, clamp((me.speed + f.speed) / (900 * U), 0.2, 1));
      if (Math.random() < dt * 40) sparks.push({ x: x.x, y: x.y, vx: rnd(-120, 120), vy: rnd(-140, 60), t: S.t, life: rnd(0.2, 0.5) });
      if (F.me >= 1 || F.foe >= 1) {
        fights.delete(f);
        snapSound((x.x / W) * 2 - 1);
        if (F.me >= F.foe) {
          cutLoose(f, x); S.cuts++; S.streak++;
          if (S.streak > S.best) { S.best = S.streak; save(); }
          say('काई पो छे!', 'kai po che!', x.x, x.y - 60, '#ffef5a');
          cheer(); flash = 0.35;
          toast(pick([`You cut ${f.name}'s kite`, `${f.name} is not happy`, `That was ${f.name}'s best kite`]) + (S.streak > 1 ? ` · ${S.streak} in a row` : ''));
          if (navigator.vibrate) try { navigator.vibrate([20, 30, 40]); } catch (_) {}
        } else {
          cutLoose(me, x); S.lost++; S.streak = 0;
          say('कट गई!', 'cut!', x.x, x.y - 60, '#ffffff');
          sadSound(); toast(`${f.name} cut you. A new kite is going up.`);
          setTimeout(() => { me.alive = true; me.x = me.ax; me.y = me.ay - 20; me.vx = 0; me.vy = -300 * U; }, 1800);
        }
        hud();
        return 0;
      }
    }
    return rubbing;
  }

  /* ---------- input ---------- */
  let dragging = false;
  cv.addEventListener('pointerdown', e => {
    audio(); dragging = true; $('hint').classList.add('gone');
    me.tx = e.clientX; me.ty = e.clientY;
    cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => { if (!dragging) return; me.tx = e.clientX; me.ty = e.clientY; });
  const up = () => { dragging = false; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const keys = {};
  addEventListener('keydown', e => { keys[e.key] = true; audio(); if (e.key.startsWith('Arrow')) { e.preventDefault(); $('hint').classList.add('gone'); } });
  addEventListener('keyup', e => { keys[e.key] = false; });
  $('btnSound').addEventListener('click', () => { S.sound = !S.sound; $('btnSound').textContent = S.sound ? '🔊' : '🔇'; if (windG) { windG.gn.gain.value = 0; rub.gn.gain.value = 0; } });

  /* ---------- simulation ---------- */
  function flyKite(k, dt, tx, ty, k1, d1) {
    const top = 70, low = roofY - 90 * U;
    tx = clamp(tx, 30, W - 30); ty = clamp(ty, top, low);
    // the string can only be so long, and the wind always pulls a little
    k.vx += ((tx - k.x) * k1 - k.vx * d1 + S.wind * 40) * dt;
    k.vy += ((ty - k.y) * k1 - k.vy * d1) * dt;
    k.x += k.vx * dt; k.y += k.vy * dt;
    k.x = clamp(k.x, 20, W - 20); k.y = clamp(k.y, 50, low + 40);
    k.speed = lerp(k.speed, Math.hypot(k.vx, k.vy), clamp(dt * 10, 0, 1));
    const want = clamp(k.vx * 0.0015, -0.6, 0.6) + Math.sin(S.t * 2.3 + (k.phase || 0)) * 0.06;
    k.rot = lerp(k.rot, want, clamp(dt * 6, 0, 1));
  }
  function step(dt) {
    S.t += dt;
    S.wind = Math.sin(S.t * 0.13) * 0.6 + Math.sin(S.t * 0.41 + 1) * 0.3;
    // more kites go up as the afternoon goes on
    const want = Math.min(6, 2 + Math.floor((S.cuts + S.t / 40) / 2));
    if (foes.filter(f => f.alive).length < want && Math.random() < dt * 0.6) spawnFoe();
    for (let i = foes.length - 1; i >= 0; i--) if (!foes[i].alive) foes.splice(i, 1);

    if (me.alive) {
      if (keys.ArrowLeft) me.tx -= 500 * dt; if (keys.ArrowRight) me.tx += 500 * dt;
      if (keys.ArrowUp) me.ty -= 500 * dt; if (keys.ArrowDown) me.ty += 500 * dt;
      if (!dragging && !Object.values(keys).some(Boolean)) { me.tx += Math.sin(S.t * 0.7) * 20 * dt; }
      me.tx = clamp(me.tx, 30, W - 30); me.ty = clamp(me.ty, 70, roofY - 90 * U);
      flyKite(me, dt, me.tx, me.ty, 26, 7);
    }
    for (const f of foes) {
      f.modeT -= dt;
      if (f.modeT < 0) {
        // some kites come looking for a fight; the strong ones more often
        f.mode = me.alive && Math.random() < 0.35 + f.str * 0.25 ? 'attack' : 'wander';
        f.modeT = f.mode === 'attack' ? rnd(2.5, 5) : rnd(3, 7);
        f.side = Math.random() < 0.5 ? -1 : 1;
      }
      let tx, ty;
      if (f.mode === 'attack' && me.alive) {
        // swing across your string, back and forth
        tx = me.x + f.side * 140 * U * Math.sin(S.t * 2.2 + f.phase); ty = me.y + 60 * U + Math.cos(S.t * 1.7 + f.phase) * 60 * U;
      } else {
        tx = W * (f.zx + 0.12 * Math.sin(S.t * 0.5 + f.phase)); ty = H * (f.zy + 0.08 * Math.sin(S.t * 0.8 + f.phase * 2));
      }
      flyKite(f, dt, tx, ty, f.mode === 'attack' ? 14 : 6, 4);
    }
    const rubbing = fightStep(dt);
    if (windG && S.sound) {
      windG.gn.gain.setTargetAtTime(0.05 + Math.abs(S.wind) * 0.05, ac.currentTime, 0.3);
      rub.gn.gain.setTargetAtTime(rubbing * 0.22, ac.currentTime, 0.03);
      rub.fl.frequency.setTargetAtTime(2400 + rubbing * 2400, ac.currentTime, 0.05);
    }
    // falling kites drift away, rocking, and can be caught
    for (let i = falling.length - 1; i >= 0; i--) {
      const k = falling[i];
      k.vx += (S.wind * 60 + 20 - k.vx) * dt * 0.8; k.vy += (55 - k.vy) * dt * 0.8;
      k.x += k.vx * dt + Math.sin((S.t - k.t) * 2.4) * 40 * dt; k.y += k.vy * dt;
      k.rot = Math.sin((S.t - k.t) * 2.4) * 0.6;
      // the loose string: a little chain hanging from the kite
      const c = k.chain; c[0].x = k.x; c[0].y = k.y;
      for (let j = 1; j < c.length; j++) { const p = c[j]; const vx = (p.x - p.px) * 0.97, vy = (p.y - p.py) * 0.97; p.px = p.x; p.py = p.y; p.x += vx + S.wind * 0.2; p.y += vy + 60 * dt * dt * 60; }
      for (let it = 0; it < 4; it++) for (let j = 1; j < c.length; j++) {
        const a = c[j - 1], b = c[j]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, diff = (d - k.seg) / d;
        if (j === 1) { b.x -= dx * diff; b.y -= dy * diff; } else { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; }
      }
      if (me.alive && !k.mine && Math.hypot(k.x - me.x, k.y - me.y) < 40 * U && S.t - k.t > 0.6) {
        falling.splice(i, 1); S.loots++; hud(); lootSound();
        say('लूट!', 'looted!', k.x, k.y - 40, '#9bf26b'); toast(`You caught ${k.name}'s kite`);
        continue;
      }
      if (k.y > H + 60 || k.x > W + 120 || k.x < -120) falling.splice(i, 1);
    }
    // pigeons now and then
    if (Math.random() < dt * 0.04 && birds.length === 0) {
      const dir = Math.random() < 0.5 ? 1 : -1, y = rnd(H * 0.15, H * 0.45);
      for (let i = 0; i < 7; i++) birds.push({ x: dir > 0 ? -40 - i * 26 : W + 40 + i * 26, y: y + rnd(-30, 30), v: dir * rnd(130, 170), ph: rnd(0, 6) });
    }
    for (let i = birds.length - 1; i >= 0; i--) { const b = birds[i]; b.x += b.v * dt; b.y += Math.sin(S.t * 2 + b.ph) * 10 * dt; if (b.x < -300 || b.x > W + 300) birds.splice(i, 1); }
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; if (S.t - s.t > s.life) { sparks.splice(i, 1); continue; } s.vy += 500 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
    flash *= Math.pow(0.05, dt);
  }

  /* ---------- drawing ---------- */
  function drawSky() {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#5aa7e0'); gr.addColorStop(0.45, '#a9d3ea'); gr.addColorStop(0.75, '#ffd3a0'); gr.addColorStop(1, '#f6a55a');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // sun low in the west
    const sx = W * 0.82, sy = roofY - 40 * U;
    const sg = g.createRadialGradient(sx, sy, 0, sx, sy, 160 * U);
    sg.addColorStop(0, 'rgba(255, 250, 220, 1)'); sg.addColorStop(0.2, 'rgba(255, 230, 160, .9)'); sg.addColorStop(1, 'rgba(255, 200, 120, 0)');
    g.fillStyle = sg; g.fillRect(sx - 170 * U, sy - 170 * U, 340 * U, 340 * U);
    // clouds
    g.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 5; i++) {
      const x = ((i * 0.27 * W + S.t * (8 + i * 3)) % (W + 300)) - 150, y = H * (0.12 + i * 0.07);
      for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x + k * 30 * U, y + Math.sin(k * 2) * 6, (30 + k * 6) * U, 14 * U, 0, 0, Math.PI * 2); g.fill(); }
    }
  }
  function drawRoofs() {
    // a far row of buildings, hazy
    g.fillStyle = 'rgba(170, 90, 80, .35)';
    for (let i = 0; i < 14; i++) { const w = W / 12, x = i * w - 20, h = 40 + ((i * 37) % 60); g.fillRect(x, roofY - h * U - 20, w - 4, H); }
    for (const r of roofs) {
      g.fillStyle = r.col; g.fillRect(r.x, r.y, r.w, H - r.y);
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(r.x, r.y, r.w, 6 * U); // parapet
      g.fillStyle = 'rgba(255, 220, 150, .5)';
      for (let y = r.y + 26 * U; y < H; y += 34 * U) for (let x = r.x + 12 * U; x < r.x + r.w - 18 * U; x += 28 * U) if (((x * 7 + y * 3) | 0) % 5) g.fillRect(x, y, 10 * U, 14 * U);
      if (r.tank) { g.fillStyle = '#222'; g.fillRect(r.x + r.w * 0.6, r.y - 26 * U, 26 * U, 26 * U); g.fillStyle = '#333'; g.fillRect(r.x + r.w * 0.6 - 2, r.y - 30 * U, 30 * U, 6 * U); }
    }
    // the people flying the kites
    for (const k of [me, ...foes]) {
      g.fillStyle = '#2b1a18';
      g.beginPath(); g.arc(k.ax, k.ay - 14 * U, 5 * U, 0, Math.PI * 2); g.fill();
      g.fillRect(k.ax - 4 * U, k.ay - 9 * U, 8 * U, 18 * U);
      g.strokeStyle = '#2b1a18'; g.lineWidth = 2 * U; g.beginPath(); g.moveTo(k.ax, k.ay - 6 * U); g.lineTo(k.ax + (k.x > k.ax ? 7 : -7) * U, k.ay - 12 * U); g.stroke();
    }
    // a spool (charkhi) next to you
    g.fillStyle = '#c58a3a'; g.beginPath(); g.ellipse(me.ax - 16 * U, me.ay + 4 * U, 7 * U, 9 * U, 0, 0, Math.PI * 2); g.fill();
  }
  function drawString(pts, col, w) {
    g.strokeStyle = col; g.lineWidth = w; g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke();
  }
  function drawKite(x, y, rot, pal, size, mine) {
    const s = 26 * U * size;
    g.save(); g.translate(x, y); g.rotate(rot);
    // tail
    g.fillStyle = pal[1];
    g.beginPath(); g.moveTo(0, s * 1.05); g.lineTo(-s * 0.3, s * 1.45); g.lineTo(s * 0.3, s * 1.45); g.closePath(); g.fill();
    // body: two colours split down the middle, with a moon
    g.fillStyle = pal[0]; g.beginPath(); g.moveTo(0, -s * 1.1); g.lineTo(s, 0); g.lineTo(0, s * 1.1); g.lineTo(-s, 0); g.closePath(); g.fill();
    g.fillStyle = pal[1]; g.beginPath(); g.moveTo(0, -s * 1.1); g.lineTo(s, 0); g.lineTo(0, 0); g.closePath(); g.fill();
    g.beginPath(); g.arc(0, s * 0.45, s * 0.22, 0, Math.PI * 2); g.fill();
    // spine and bow
    g.strokeStyle = 'rgba(60, 30, 10, .7)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -s * 1.1); g.lineTo(0, s * 1.1); g.stroke();
    g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * 0.5, s, 0); g.stroke();
    if (mine) { g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -s * 1.1); g.lineTo(s, 0); g.lineTo(0, s * 1.1); g.lineTo(-s, 0); g.closePath(); g.stroke(); }
    g.restore();
  }
  function drawFights() {
    for (const [f, F] of fights) {
      if (F.x === undefined) continue;
      // two little bars at the crossing: yours and theirs
      const w = 70 * U, x = clamp(F.x - w / 2, 8, W - w - 8), y = F.y + 16;
      g.fillStyle = 'rgba(40, 20, 10, .6)'; g.fillRect(x - 2, y - 2, w + 4, 16);
      g.fillStyle = '#ffffff'; g.fillRect(x, y, w * clamp(F.me, 0, 1), 5);
      g.fillStyle = f.pal[0] === '#ffffff' ? f.pal[1] : f.pal[0]; g.fillRect(x, y + 7, w * clamp(F.foe, 0, 1), 5);
      const pulse = 0.5 + 0.5 * Math.sin(S.t * 30);
      g.fillStyle = `rgba(255, 250, 200, ${0.4 + 0.4 * pulse})`; g.beginPath(); g.arc(F.x, F.y, 6 + pulse * 4, 0, Math.PI * 2); g.fill();
    }
  }
  function drawWords() {
    for (let i = words.length - 1; i >= 0; i--) {
      const w = words[i], age = S.t - w.t;
      if (age > 1.4) { words.splice(i, 1); continue; }
      const pop = Math.min(1, age / 0.12), a = age > 1 ? 1 - (age - 1) / 0.4 : 1;
      const fs = Math.max(24, Math.min(46, W * 0.09)) * (0.7 + 0.3 * pop);
      g.save(); g.globalAlpha = a; g.translate(w.x, w.y - age * 30); g.rotate(-0.06);
      g.textAlign = 'center'; g.lineJoin = 'round';
      g.font = `900 ${fs}px "Noto Sans Devanagari", system-ui, sans-serif`; g.lineWidth = fs * 0.16; g.strokeStyle = '#4a1a0e';
      g.strokeText(w.hi, 0, 0); g.fillStyle = w.col; g.fillText(w.hi, 0, 0);
      g.font = `800 ${fs * 0.4}px system-ui, sans-serif`; g.lineWidth = fs * 0.08;
      g.strokeText(w.en.toUpperCase(), 0, fs * 0.55); g.fillStyle = '#fff'; g.fillText(w.en.toUpperCase(), 0, fs * 0.55);
      g.restore();
    }
  }
  function drawBirds() {
    g.strokeStyle = '#3b3340'; g.lineWidth = 2;
    for (const b of birds) { const f = Math.sin(S.t * 14 + b.ph) * 6; g.beginPath(); g.moveTo(b.x - 9, b.y - f); g.quadraticCurveTo(b.x - 3, b.y - 4, b.x, b.y); g.quadraticCurveTo(b.x + 3, b.y - 4, b.x + 9, b.y - f); g.stroke(); }
  }

  let last = performance.now() / 1000, acc = 0;
  function frame() {
    const now = performance.now() / 1000; const dt = Math.min(0.05, now - last); last = now;
    acc += dt; while (acc > 1 / 120) { step(1 / 120); acc -= 1 / 120; }
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawSky(); drawBirds(); drawRoofs();
    for (const f of foes) drawString(stringPts(f), 'rgba(60, 30, 30, .55)', 1.2);
    if (me.alive) drawString(stringPts(me), 'rgba(255, 255, 255, .95)', 1.8);
    for (const k of falling) { drawString(k.chain, 'rgba(60, 30, 30, .5)', 1.1); drawKite(k.x, k.y, k.rot, k.pal, k.size, false); }
    for (const f of foes) drawKite(f.x, f.y, f.rot, f.pal, f.size, false);
    if (me.alive) drawKite(me.x, me.y, me.rot, me.pal, me.size, true);
    drawFights();
    g.fillStyle = '#fff6b0';
    for (const s of sparks) { const a = 1 - (S.t - s.t) / s.life; g.globalAlpha = a; g.fillRect(s.x - 1.5, s.y - 1.5, 3, 3); }
    g.globalAlpha = 1;
    drawWords();
    if (flash > 0.01) { g.fillStyle = `rgba(255, 245, 200, ${flash})`; g.fillRect(0, 0, W, H); }
    requestAnimationFrame(frame);
  }

  addEventListener('resize', resize);
  resize(); hud();
  spawnFoe(); spawnFoe();
  requestAnimationFrame(frame);
  window.__patang = { S, me, foes, falling, fights, step, spawnFoe, stringPts };
})();
