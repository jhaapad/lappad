/* Machhar: one mosquito, a dark room and no sleep.
   Each mosquito has its own buzz, panned left and right and louder when it's near your ear.
   Clap where you think it is, or switch to the electric racket. The light helps, but only
   until someone in the house tells you to switch it off. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('stage'), g = cv.getContext('2d');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const lerp = (a, b, t) => a + (b - a) * t;

  const NIGHTS = [
    { at: 1, need: 4 }, { at: 2, need: 6 }, { at: 2, need: 8 }, { at: 3, need: 10 }, { at: 3, need: 12 },
  ];
  const MAX_BITES = 7, LIGHT_FOR = 6, LIGHT_REST = 4;
  const SHOUTS = ['Light band karo, sona hai!', 'Kal school hai! Light band!', 'Kya kar rahe ho? Light!', 'Bijli ka bill kaun dega?'];

  const store = (() => { try { return localStorage; } catch (_) { return null; } })();
  const saved = (() => { try { return JSON.parse(store.getItem('machhar') || '{}'); } catch (_) { return {}; } })();
  const S = {
    night: 1, kills: 0, bites: 0, light: false, lightT: 0, rest: 0, weapon: 'clap', sound: true, t: 0,
    started: false, over: false, flash: 0, best: saved.best || 1, total: saved.total || 0,
  };
  const save = () => { try { store.setItem('machhar', JSON.stringify({ best: S.best, total: S.total })); } catch (_) {} };

  let W = 0, H = 0, DPR = 1, U = 1;
  const room = { wallTop: 0, wallBot: 0, win: null, arm: null };
  function resize() {
    DPR = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    U = Math.min(W / 390, H / 760, 1.5);
    room.wallTop = 0; room.wallBot = H - 150 * U;
    room.win = { x: W * 0.62, y: H * 0.16, w: Math.min(W * 0.28, 220), h: Math.min(H * 0.2, 180) };
    room.arm = { y: H - 95 * U };
    makeWallpaper();
  }

  /* the wallpaper: a busy pattern, so a mosquito sitting on it is hard to spot */
  let paper = null;
  function makeWallpaper() {
    paper = document.createElement('canvas');
    const s = Math.round(64 * U * DPR); paper.width = paper.height = s;
    const p = paper.getContext('2d');
    p.fillStyle = '#d8cbb0'; p.fillRect(0, 0, s, s);
    p.fillStyle = 'rgba(120, 90, 60, .35)';
    for (const [x, y, r] of [[.25, .25, .09], [.75, .75, .09], [.75, .25, .04], [.25, .75, .04]]) {
      for (let k = 0; k < 5; k++) { const a = k * 1.256; p.beginPath(); p.ellipse(s * x + Math.cos(a) * s * r, s * y + Math.sin(a) * s * r, s * r * .55, s * r * .3, a, 0, 7); p.fill(); }
    }
    p.fillStyle = 'rgba(60, 40, 30, .45)';
    for (let i = 0; i < 14; i++) { p.beginPath(); p.arc(Math.random() * s, Math.random() * s, s * .012, 0, 7); p.fill(); }
  }

  /* ---------- mosquitoes ---------- */
  const M = [];
  let spawned = 0;
  function spawn() {
    const side = Math.random() < 0.5 ? -1 : 1;
    M.push({
      x: side < 0 ? -20 : W + 20, y: rnd(H * 0.2, H * 0.6), z: rnd(0.5, 0.9), vx: 0, vy: 0, vz: 0,
      tx: rnd(40, W - 40), ty: rnd(80, room.wallBot - 40), tz: rnd(0.3, 1),
      mode: 'fly', modeT: rnd(4, 8), sitT: 0, voice: null, pitch: rnd(520, 640), wob: rnd(0, 9), dead: 0,
    });
    spawned++;
  }
  function liveCount() { return M.filter(m => !m.dead).length; }
  function nightCfg() { return NIGHTS[Math.min(NIGHTS.length - 1, S.night - 1)]; }
  function newTarget(m, dive) {
    if (dive) { m.mode = 'dive'; m.tx = rnd(W * 0.15, W * 0.85); m.ty = room.arm.y + rnd(-6, 10) * U; m.tz = 0.08; return; }
    m.mode = 'fly'; m.tx = rnd(30, W - 30); m.ty = rnd(70, room.wallBot - 30); m.tz = rnd(0.15, 1); m.modeT = rnd(5, 10);
  }
  function landOnWall(m) {
    m.mode = 'toWall'; m.tx = clamp(m.x + rnd(-120, 120), 30, W - 30); m.ty = clamp(m.y + rnd(-100, 60), 70, room.wallBot - 30); m.tz = 1;
  }

  /* ---------- sound ---------- */
  let ac = null, out = null, noiseBuf = null;
  function audio() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return ac; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ac = new AC();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    out = ac.createGain(); out.gain.value = S.sound ? 0.9 : 0; out.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ac;
  }
  function voice(m) {
    // two detuned saws through a nasal filter, with the wingbeat wobble on top
    const o1 = ac.createOscillator(), o2 = ac.createOscillator();
    o1.type = o2.type = 'sawtooth'; o1.frequency.value = m.pitch; o2.frequency.value = m.pitch * 1.006;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 1.4;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 350;
    const gn = ac.createGain(); gn.gain.value = 0;
    const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    o1.connect(bp); o2.connect(bp); bp.connect(hp).connect(gn);
    if (pan) gn.connect(pan).connect(out); else gn.connect(out);
    o1.start(); o2.start();
    return { o1, o2, bp, gn, pan };
  }
  function buzz(m, dt) {
    if (!ac) return;
    if (!m.voice && !m.dead) m.voice = voice(m);
    const v = m.voice; if (!v) return;
    const t = ac.currentTime;
    const flying = !m.dead && (m.mode === 'fly' || m.mode === 'dive' || m.mode === 'toWall' || m.mode === 'flee');
    const near = 1 / (0.12 + m.z);
    const lvl = flying && S.sound ? clamp(0.012 * near * near, 0, 0.5) : 0;
    v.gn.gain.setTargetAtTime(lvl, t, 0.05);
    const f = m.pitch * (1 + Math.sin(S.t * 7 + m.wob) * 0.02 + Math.sin(S.t * 23 + m.wob) * 0.008) * (1 - clamp(m.vz, -1, 1) * 0.04);
    v.o1.frequency.setTargetAtTime(f, t, 0.03); v.o2.frequency.setTargetAtTime(f * 1.006, t, 0.03);
    v.bp.frequency.setTargetAtTime(1300 + 1800 * clamp(1 - m.z, 0, 1), t, 0.05);
    if (v.pan) v.pan.pan.setTargetAtTime(clamp((m.x / W) * 2 - 1, -1, 1) * (0.5 + (1 - m.z) * 0.5), t, 0.04);
    if (m.dead && m.voice) { v.gn.gain.setTargetAtTime(0, t, 0.02); const vv = m.voice; m.voice = null; setTimeout(() => { try { vv.o1.stop(); vv.o2.stop(); } catch (_) {} }, 300); }
  }
  function noise(len, f, q, gain, type = 'bandpass', at = 0) {
    if (!ac || !S.sound) return;
    const t = ac.currentTime + at, n = ac.createBufferSource(); n.buffer = noiseBuf;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const gn = ac.createGain(); gn.gain.setValueAtTime(gain, t); gn.gain.exponentialRampToValueAtTime(0.001, t + len);
    n.connect(fl).connect(gn).connect(out); n.start(t, rnd(0, 1.5)); n.stop(t + len + 0.02);
  }
  const clapSound = () => { noise(0.09, 1400, 0.9, 1.1); noise(0.05, 3200, 1.5, 0.5); noise(0.18, 600, 0.6, 0.25, 'bandpass', 0.01); };
  const squish = () => { noise(0.06, 900, 3, 0.4, 'bandpass', 0.04); };
  function zap() {
    if (!ac || !S.sound) return;
    for (let i = 0; i < 7; i++) noise(0.025, rnd(2500, 6000), 2, rnd(0.4, 0.9), 'bandpass', i * rnd(0.015, 0.035));
    const t = ac.currentTime, o = ac.createOscillator(), gn = ac.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(2200, t); o.frequency.exponentialRampToValueAtTime(400, t + 0.2);
    gn.gain.setValueAtTime(0.08, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(gn).connect(out); o.start(t); o.stop(t + 0.24);
  }
  function hum(on) {
    // the racket's mains hum while you swing it
    if (!ac) return;
    if (!hum.o) {
      hum.o = ac.createOscillator(); hum.o.type = 'square'; hum.o.frequency.value = 100;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
      hum.g = ac.createGain(); hum.g.gain.value = 0; hum.o.connect(f).connect(hum.g).connect(out); hum.o.start();
    }
    hum.g.gain.setTargetAtTime(on && S.sound ? 0.025 : 0, ac.currentTime, 0.05);
  }
  function click() { noise(0.02, 2500, 2, 0.6); noise(0.04, 800, 2, 0.3, 'bandpass', 0.01); }
  function itch() { for (let i = 0; i < 5; i++) noise(0.05, 3500, 1, 0.12, 'highpass', i * 0.09); }

  /* ---------- the game ---------- */
  function toast(msg, ms = 2000) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), ms);
  }
  function hud() {
    $('night').textContent = `Night ${S.night}`;
    $('kills').textContent = `🦟 ${S.kills}/${nightCfg().need}`;
    $('bites').textContent = `🩸 ${S.bites}/${MAX_BITES}`;
  }
  const claps = [], splats = [], bumps = [], sparks = [];
  const bat = { x: 0, y: 0, px: 0, py: 0, on: false, speed: 0 };

  function hitRadius(m) { return (S.weapon === 'bat' ? 46 : 30) * U * (1.3 / (0.35 + m.z)) * (S.weapon === 'bat' ? 1 : 0.75); }
  function kill(m, how) {
    splats.push({ x: m.x, y: m.y, r: 6 * U / (0.4 + m.z) * 0.6, a: rnd(0, 6) });
    m.dead = 1; m.mode = 'dead'; S.kills++; S.total++;
    if (how === 'bat') { zap(); for (let i = 0; i < 14; i++) sparks.push({ x: m.x, y: m.y, vx: rnd(-300, 300), vy: rnd(-300, 300), life: 1 }); }
    else squish();
    toast(pick(['मारा!', 'Got it!', 'Ek kam!', 'Shanti…']), 1200);
    hud(); save();
    if (S.kills >= nightCfg().need) endNight(true);
  }
  function scare(m) {
    // a near miss sends it off in a hurry
    m.mode = 'flee'; m.modeT = rnd(1, 2);
    const a = rnd(0, Math.PI * 2); m.vx = Math.cos(a) * 500; m.vy = Math.sin(a) * 500;
    m.tx = clamp(m.x + Math.cos(a) * 300, 30, W - 30); m.ty = clamp(m.y + Math.sin(a) * 300, 70, room.wallBot - 30); m.tz = rnd(0.3, 0.9);
  }
  function clap(x, y) {
    if (!S.started || S.over) return;
    audio();
    claps.push({ x, y, t: 0 });
    clapSound();
    S.flash = S.light ? 0 : 0.12;
    let hit = false;
    for (const m of M) {
      if (m.dead) continue;
      const d = Math.hypot(m.x - x, m.y - y), r = hitRadius(m);
      // a mosquito that is flying is harder to catch than one that sits still
      const chance = (m.mode === 'sit' || m.mode === 'wall') ? 1 : 0.8;
      if (d < r && Math.random() < chance) { kill(m, 'clap'); hit = true; break; }
      if (d < r * 3.5 && (m.mode === 'wall' || m.mode === 'sit' || Math.random() < 0.5)) scare(m);
    }
    // clapping on your own arm hurts a bit
    if (!hit && y > room.arm.y - 30 * U) toast(pick(['Ouch, apna hi haath', 'Missed. Your arm stings.']), 1200);
  }
  function swing(x, y, dt) {
    bat.px = bat.x; bat.py = bat.y; bat.x = x; bat.y = y;
    const sp = Math.hypot(bat.x - bat.px, bat.y - bat.py) / Math.max(dt, 0.001);
    bat.speed = lerp(bat.speed, sp, 0.4);
  }
  function setLight(on) {
    if (on && S.rest > 0) { toast('Wait, they just told you off', 1200); return; }
    S.light = on; S.lightT = 0; click();
    $('btnLight').setAttribute('aria-pressed', on);
    if (on) { for (const m of M) if (!m.dead && m.mode !== 'sit') landOnWall(m); }
    else { for (const m of M) if (!m.dead && m.mode === 'wall') { m.mode = 'rest'; m.modeT = rnd(1, 2.5); } }
  }
  function bite(m) {
    S.bites++; itch();
    bumps.push({ x: m.x, y: room.arm.y + rnd(-4, 8) * U, r: rnd(7, 11) * U, t: 0 });
    toast(pick(['Kaat liya!', 'Bitten. It itches.', 'Khujli…']), 1300);
    hud();
    newTarget(m, false);
    if (S.bites >= MAX_BITES) endNight(false);
  }
  function endNight(won) {
    S.over = true; hum(false);
    for (const m of M) { m.dead = m.dead || 1; buzz(m, 0); }
    if (won) { S.best = Math.max(S.best, S.night + 1); save(); }
    $('resTitle').textContent = won ? pick(['Sweet silence', 'Peaceful sleep', 'Shanti']) : 'You gave up';
    $('resText').textContent = won
      ? `Night ${S.night} done with ${S.bites} bite${S.bites === 1 ? '' : 's'}. Tomorrow more of them come in through the window.`
      : `${MAX_BITES} bites and you moved to the sofa. You got ${S.kills} of ${nightCfg().need}. Try the light when it goes quiet.`;
    $('btnNext').textContent = won ? 'Next night' : 'Try again';
    $('btnNext').dataset.won = won ? '1' : '';
    $('result').hidden = false;
  }
  function startNight(n) {
    for (const m of M) if (m.voice) { try { m.voice.o1.stop(); m.voice.o2.stop(); } catch (_) {} }
    M.length = 0; splats.length = 0; bumps.length = 0; spawned = 0;
    S.night = n; S.kills = 0; S.bites = 0; S.over = false; S.light = false; S.rest = 0;
    $('btnLight').setAttribute('aria-pressed', 'false'); $('btnLight').classList.remove('cool');
    $('result').hidden = true; hud();
    spawn();
  }

  function step(dt) {
    S.t += dt;
    if (!S.started || S.over) { for (const m of M) buzz(m, dt); return; }
    const cfg = nightCfg();
    if (liveCount() < cfg.at && S.kills + liveCount() < cfg.need && Math.random() < dt * 0.5) spawn();
    // the light: someone in the house always notices
    if (S.light) { S.lightT += dt; if (S.lightT > LIGHT_FOR) { setLight(false); S.rest = LIGHT_REST; toast(pick(SHOUTS), 2200); $('btnLight').classList.add('cool'); } }
    if (S.rest > 0) { S.rest -= dt; if (S.rest <= 0) $('btnLight').classList.remove('cool'); }

    for (const m of M) {
      if (m.dead) { buzz(m, dt); continue; }
      m.modeT -= dt;
      if (m.mode === 'fly' && !S.light && m.modeT < 0) newTarget(m, Math.random() < 0.65);
      if (m.mode === 'fly' && m.modeT < 0) newTarget(m, false);
      if (m.mode === 'flee' && m.modeT < 0) { S.light ? landOnWall(m) : newTarget(m, false); }
      if (m.mode === 'rest' && m.modeT < 0) newTarget(m, false);
      if (m.mode === 'wall' && !S.light && Math.random() < dt * 0.4) newTarget(m, false);
      if (m.mode === 'sit') {
        m.sitT += dt;
        if (m.sitT > 1.6) bite(m);
        continue;
      }
      if (m.mode === 'wall' || m.mode === 'rest') { m.vx = m.vy = m.vz = 0; continue; }
      // steer to the target with a nervous, jerky wander
      const fast = m.mode === 'flee' ? 2.2 : m.mode === 'toWall' ? 1.6 : 1;
      const dx = m.tx - m.x, dy = m.ty - m.y, dz = m.tz - m.z;
      m.vx += (dx * 2.2 + rnd(-900, 900)) * dt * fast; m.vy += (dy * 2.2 + rnd(-900, 900)) * dt * fast;
      m.vz += (dz * 2 + rnd(-2, 2)) * dt;
      const sp = Math.hypot(m.vx, m.vy), max = 260 * U * fast;
      if (sp > max) { m.vx *= max / sp; m.vy *= max / sp; }
      m.vx *= Math.pow(0.4, dt); m.vy *= Math.pow(0.4, dt); m.vz *= Math.pow(0.3, dt);
      m.x += m.vx * dt; m.y += m.vy * dt; m.z = clamp(m.z + m.vz * dt, 0.05, 1);
      m.x = clamp(m.x, -40, W + 40); m.y = clamp(m.y, 50, H - 40);
      const close = Math.hypot(dx, dy) < 18 * U && Math.abs(dz) < 0.15;
      if (close && m.mode === 'dive') { if (S.light) landOnWall(m); else { m.mode = 'sit'; m.sitT = 0; m.x = m.tx; m.y = m.ty; } }
      else if (close && m.mode === 'toWall') { m.mode = 'wall'; m.z = 1; }
      else if (close && m.mode === 'fly') m.modeT = Math.min(m.modeT, 0.5), m.tx = rnd(30, W - 30), m.ty = rnd(70, room.wallBot - 30), m.tz = rnd(0.15, 1);
      if (S.weapon === 'bat' && bat.on && bat.speed > 120) {
        if (Math.hypot(m.x - bat.x, m.y - bat.y) < hitRadius(m)) kill(m, 'bat');
      }
      buzz(m, dt);
    }
    hum(S.weapon === 'bat' && bat.on);
    for (const c of claps) c.t += dt;
    for (let i = claps.length - 1; i >= 0; i--) if (claps[i].t > 0.4) claps.splice(i, 1);
    for (const b of bumps) b.t += dt;
    for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 400 * dt; s.life -= dt * 2.5; }
    for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].life <= 0) sparks.splice(i, 1);
    S.flash = Math.max(0, S.flash - dt * 2);
  }

  /* ---------- drawing ---------- */
  function drawRoom() {
    g.fillStyle = g.createPattern(paper, 'repeat');
    g.save(); g.scale(1 / DPR, 1 / DPR); g.fillRect(0, 0, W * DPR, room.wallBot * DPR); g.restore();
    // skirting and bed
    g.fillStyle = '#7a5a3a'; g.fillRect(0, room.wallBot - 8 * U, W, 8 * U);
    g.fillStyle = '#3c5a8a'; g.fillRect(0, room.wallBot, W, H - room.wallBot);
    g.fillStyle = 'rgba(255,255,255,.08)';
    for (let x = -40; x < W; x += 34 * U) { g.beginPath(); g.moveTo(x, room.wallBot); g.lineTo(x + 40 * U, H); g.lineTo(x + 50 * U, H); g.lineTo(x + 10 * U, room.wallBot); g.fill(); }
    // window with the moon
    const w = room.win;
    g.fillStyle = '#0e1a33'; g.fillRect(w.x, w.y, w.w, w.h);
    g.fillStyle = '#f2ecd0'; g.beginPath(); g.arc(w.x + w.w * 0.7, w.y + w.h * 0.3, Math.min(w.w, w.h) * 0.13, 0, 7); g.fill();
    g.strokeStyle = '#5a4630'; g.lineWidth = 6 * U; g.strokeRect(w.x, w.y, w.w, w.h);
    g.lineWidth = 2 * U; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(w.x + w.w * i / 6, w.y); g.lineTo(w.x + w.w * i / 6, w.y + w.h); g.stroke(); }
    // the ceiling fan, turning slowly
    const fx = W * 0.3, fy = 0;
    g.strokeStyle = '#555'; g.lineWidth = 4; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, 40 * U); g.stroke();
    g.save(); g.translate(fx, 44 * U); g.scale(1, 0.18);
    for (let i = 0; i < 3; i++) { const a = S.t * 3 + i * 2.094; g.fillStyle = '#6b6b6b'; g.save(); g.rotate(a); g.beginPath(); g.ellipse(70 * U, 0, 68 * U, 14 * U, 0, 0, 7); g.fill(); g.restore(); }
    g.fillStyle = '#444'; g.beginPath(); g.arc(0, 0, 16 * U, 0, 7); g.fill(); g.restore();
    // the light bulb
    g.fillStyle = S.light ? '#fff6c8' : '#6a6a58';
    g.fillRect(W * 0.08, H * 0.12, 70 * U, 10 * U);
    // your arm, lying on the sheet
    const ay = room.arm.y;
    g.fillStyle = '#c98e6a';
    g.beginPath(); g.moveTo(-10, ay - 16 * U); g.quadraticCurveTo(W * 0.5, ay - 28 * U, W * 0.92, ay - 6 * U); g.quadraticCurveTo(W + 10, ay + 4 * U, W * 0.92, ay + 22 * U);
    g.quadraticCurveTo(W * 0.5, ay + 18 * U, -10, ay + 24 * U); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.ellipse(W * 0.5, ay + 16 * U, W * 0.45, 6 * U, 0, 0, 7); g.fill();
    for (const b of bumps) {
      const p = 1 + Math.sin(b.t * 4) * 0.08;
      g.fillStyle = 'rgba(220, 70, 70, .55)'; g.beginPath(); g.arc(b.x, b.y, b.r * p, 0, 7); g.fill();
      g.fillStyle = 'rgba(255, 140, 140, .8)'; g.beginPath(); g.arc(b.x - b.r * .2, b.y - b.r * .2, b.r * .35, 0, 7); g.fill();
    }
    for (const s of splats) {
      g.fillStyle = 'rgba(30,20,20,.8)'; g.beginPath(); g.arc(s.x, s.y, s.r * 0.5, 0, 7); g.fill();
      g.strokeStyle = 'rgba(30,20,20,.7)'; g.lineWidth = 1;
      for (let i = 0; i < 4; i++) { const a = s.a + i * 1.6; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x + Math.cos(a) * s.r * 1.4, s.y + Math.sin(a) * s.r * 1.4); g.stroke(); }
      g.fillStyle = 'rgba(170, 20, 30, .7)'; g.beginPath(); g.arc(s.x + s.r * 0.6, s.y - s.r * 0.2, s.r * 0.45, 0, 7); g.fill();
    }
  }
  function drawMosquito(m, vis) {
    if (m.dead) return;
    const s = 1.1 * U / (0.35 + m.z);
    g.save(); g.translate(m.x, m.y); g.globalAlpha = vis;
    const ang = (m.mode === 'wall' || m.mode === 'sit' || m.mode === 'rest') ? 0.6 : Math.atan2(m.vy, m.vx) * 0.3;
    g.rotate(ang);
    const flap = (m.mode === 'wall' || m.mode === 'sit' || m.mode === 'rest') ? 0 : Math.sin(S.t * 90) * 0.5;
    g.fillStyle = 'rgba(200, 210, 230, .55)';
    for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(sd * 3 * s, -2 * s, 4.5 * s, 1.6 * s, sd * (0.4 + flap), 0, 7); g.fill(); }
    g.fillStyle = '#2a2420';
    g.beginPath(); g.ellipse(0, 1.5 * s, 1.1 * s, 4 * s, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(0, -3.5 * s, 1.1 * s, 0, 7); g.fill();
    g.strokeStyle = '#2a2420'; g.lineWidth = Math.max(0.6, 0.35 * s);
    g.beginPath(); g.moveTo(0, -4 * s); g.lineTo(0, -8 * s); g.stroke();
    for (let i = 0; i < 3; i++) for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(0, (i - 0.5) * 1.4 * s); g.lineTo(sd * 5 * s, (i - 1) * 2.4 * s + 3 * s); g.stroke(); }
    g.restore();
  }
  function draw() {
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawRoom();
    // the dark: the room fades to near black when the light is off, with a cool patch of moonlight
    if (!S.light) {
      g.fillStyle = 'rgba(2, 4, 12, .9)'; g.fillRect(0, 0, W, H);
      const w = room.win;
      g.save(); g.globalCompositeOperation = 'lighter';
      const beam = g.createLinearGradient(w.x, w.y, w.x - w.w, H);
      beam.addColorStop(0, 'rgba(90, 120, 190, .16)'); beam.addColorStop(1, 'rgba(90, 120, 190, 0)');
      g.fillStyle = beam; g.beginPath(); g.moveTo(w.x, w.y); g.lineTo(w.x + w.w, w.y + w.h); g.lineTo(w.x - w.w * 0.4, H); g.lineTo(w.x - w.w * 1.6, H); g.closePath(); g.fill();
      g.fillStyle = 'rgba(120, 150, 220, .22)'; g.fillRect(w.x, w.y, w.w, w.h);
      g.restore();
    }
    for (const m of M) {
      let vis = 1;
      if (!S.light) {
        // in the dark you only catch it against the window or very close to your face
        const w = room.win;
        const inWin = m.x > w.x && m.x < w.x + w.w && m.y > w.y && m.y < w.y + w.h;
        vis = inWin ? 0.8 : clamp(0.08 + (0.3 - m.z) * 0.6, 0.05, 0.3);
      }
      drawMosquito(m, vis);
    }
    for (const c of claps) {
      const k = c.t / 0.4, gap = Math.max(0, 1 - c.t / 0.08) * 60 * U;
      g.save(); g.globalAlpha = 1 - k; g.fillStyle = S.light ? '#c98e6a' : '#4a3a40';
      for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(c.x + sd * (gap + 14 * U), c.y, 14 * U, 26 * U, sd * 0.2, 0, 7); g.fill(); }
      if (c.t > 0.06) {
        g.strokeStyle = `rgba(255, 240, 200, ${1 - k})`; g.lineWidth = 2;
        for (let i = 0; i < 8; i++) { const a = i * 0.785, r1 = 30 * U, r2 = 30 * U + k * 30 * U; g.beginPath(); g.moveTo(c.x + Math.cos(a) * r1, c.y + Math.sin(a) * r1); g.lineTo(c.x + Math.cos(a) * r2, c.y + Math.sin(a) * r2); g.stroke(); }
      }
      g.restore();
    }
    if (S.weapon === 'bat' && bat.on) {
      g.save(); g.translate(bat.x, bat.y); g.rotate(-0.4);
      g.strokeStyle = '#ffcc33'; g.lineWidth = 5 * U; g.beginPath(); g.ellipse(0, 0, 40 * U, 52 * U, 0, 0, 7); g.stroke();
      g.strokeStyle = 'rgba(200, 200, 210, .5)'; g.lineWidth = 1;
      for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * 11 * U, -50 * U); g.lineTo(i * 11 * U, 50 * U); g.stroke(); g.beginPath(); g.moveTo(-40 * U, i * 14 * U); g.lineTo(40 * U, i * 14 * U); g.stroke(); }
      g.fillStyle = '#d33'; g.fillRect(-7 * U, 52 * U, 14 * U, 70 * U);
      g.restore();
    }
    for (const s of sparks) { g.fillStyle = `rgba(160, 220, 255, ${s.life})`; g.fillRect(s.x, s.y, 3, 3); }
    if (S.flash > 0) { g.fillStyle = `rgba(255,255,255,${S.flash})`; g.fillRect(0, 0, W, H); }
    // the light-on timer
    if (S.light) {
      const k = 1 - S.lightT / LIGHT_FOR;
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(W / 2 - 60, H - 112 * U - 70, 120, 6);
      g.fillStyle = k < 0.35 ? '#ff6b6b' : '#ffd166'; g.fillRect(W / 2 - 60, H - 112 * U - 70, 120 * k, 6);
    }
  }

  let last = 0;
  function frame(ms) {
    const now = ms / 1000, dt = Math.min(0.05, now - (last || now)); last = now;
    step(dt); draw();
    requestAnimationFrame(frame);
  }

  /* ---------- input ---------- */
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); audio();
    if (S.weapon === 'clap') clap(e.clientX, e.clientY);
    else { cv.setPointerCapture(e.pointerId); bat.on = true; bat.x = bat.px = e.clientX; bat.y = bat.py = e.clientY; bat.speed = 0; }
  });
  let lastMove = 0;
  cv.addEventListener('pointermove', e => {
    if (S.weapon !== 'bat') return;
    const now = performance.now() / 1000, dt = now - (lastMove || now); lastMove = now;
    if (e.pointerType === 'mouse' && !bat.on) { bat.x = e.clientX; bat.y = e.clientY; return; }
    if (bat.on) swing(e.clientX, e.clientY, dt);
  });
  const up = () => { bat.on = false; hum(false); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  $('btnLight').addEventListener('click', () => { audio(); if (S.started && !S.over) setLight(!S.light); });
  document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => {
    S.weapon = b.dataset.w;
    document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-checked', x === b));
    toast(S.weapon === 'bat' ? 'Hold and swing the racket through it' : 'Tap to clap', 1400);
  }));
  $('btnStart').addEventListener('click', () => { audio(); S.started = true; $('hint').classList.add('gone'); startNight(S.night); });
  $('btnNext').addEventListener('click', () => { audio(); startNight($('btnNext').dataset.won ? S.night + 1 : S.night); });
  $('btnSound').addEventListener('click', () => {
    S.sound = !S.sound; audio(); if (out) out.gain.value = S.sound ? 0.9 : 0;
    $('btnSound').textContent = S.sound ? '🔊' : '🔇'; $('btnSound').setAttribute('aria-label', S.sound ? 'Sound on' : 'Sound off');
  });
  addEventListener('keydown', e => { if (e.code === 'KeyL' && S.started && !S.over) setLight(!S.light); });
  addEventListener('resize', resize);

  resize(); hud();
  requestAnimationFrame(frame);
  window.__machhar = { S, M, clap, setLight, step, spawn, startNight, bat, swing, kill };
})();
