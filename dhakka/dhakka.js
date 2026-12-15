/* Dhakka: one metro door at rush hour, seen from above.
   Everyone is a soft circle that wants to be somewhere else. People getting off push out,
   people getting on push in, the ones by the door don't move at all, and the doors close
   when they close. You get in, then at the next station you get out. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('stage'), g = cv.getContext('2d');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];

  const STATIONS = ['Rajiv Chowk', 'Kashmere Gate', 'Chandni Chowk', 'Hauz Khas', 'Karol Bagh', 'Botanical Garden', 'Mandi House', 'Central Secretariat', 'Huda City Centre', 'Dwarka Sec 21', 'Laxmi Nagar', 'Yamuna Bank', 'Noida City Centre', 'Saket'];
  const SHIRTS = ['#e0566b', '#6bc0e0', '#7bd389', '#b58cf0', '#f09a5a', '#e8e8e8', '#5a6fd6', '#d65a9c', '#3fa7a0', '#c9b26a', '#8a8f9c', '#ff7f50'];
  const HAIR = ['#1b1410', '#2b1d14', '#3a2a1c', '#111', '#5a3d2b', '#888'];
  const LINES_IN = ['Andar chalo, andar!', 'Aage badho bhaiya', 'Thoda adjust karo', 'Jagah hai, jagah hai'];
  const LINES_OUT = ['Utarne do pehle!', 'Side do, side!', 'Excuse me, excuse me', 'Bhaiya utarna hai!'];
  const LINES_HIT = ['Dhakka mat do!', 'Arre arre!', 'Aaram se!', 'Oye!', 'Dekh ke!'];

  const store = (() => { try { return localStorage; } catch (_) { return null; } })();
  const saved = (() => { try { return JSON.parse(store.getItem('dhakka') || '{}'); } catch (_) { return {}; } })();
  const S = {
    phase: 'intro', t: 0, pt: 0, level: 1, streak: 0, best: saved.best || 0, task: 'in', station: pick(STATIONS),
    door: 1, openFor: 8, sound: true, shoveCool: 0, slide: 0, started: false, input: null,
  };
  const save = () => { try { store.setItem('dhakka', JSON.stringify({ best: S.best })); } catch (_) {} };

  let W = 0, H = 0, DPR = 1, U = 1, R = 13;
  const L = { coachTop: 0, doorY: 0, cx: 0, D: 0, poles: [] };
  function resize() {
    DPR = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    U = Math.min(W / 390, H / 800, 1.4);
    R = 13 * U;
    L.coachTop = 70 + 10 * U;
    L.doorY = Math.round(L.coachTop + Math.min(300 * U, (H - L.coachTop - 140) * 0.55));
    L.cx = W / 2; L.D = 112 * U;
    L.poles = [{ x: L.cx - L.D * 0.75, y: L.doorY - 70 * U }, { x: L.cx + L.D * 0.75, y: L.doorY - 70 * U }];
  }

  /* ---------- people ---------- */
  const P = [];
  let me = null;
  function person(x, y, role) {
    return { x, y, vx: 0, vy: 0, px: x, py: y, role, home: { x, y }, stage: 0, m: role === 'stay' ? 1.5 : role === 'out' ? 1.25 : 1.05,
      speed: (role === 'stay' ? 30 : rnd(55, 85)) * U, shirt: pick(SHIRTS), hair: pick(HAIR), bag: Math.random() < 0.3, ang: rnd(0, 6),
      say: null, sayT: 0, gone: false, r: R * rnd(0.92, 1.1) };
  }
  function inside(y) { return y < L.doorY; }
  function setup() {
    P.length = 0;
    const f = clamp(0.25 + S.level * 0.1, 0, 1.05);
    const nStay = Math.round(14 + 26 * f), nOut = Math.round(5 + 7 * f), nIn = Math.round(7 + 16 * f);
    const top = L.coachTop + 34 * U, bot = L.doorY - R - 2;
    for (let i = 0; i < nStay; i++) {
      // people standing inside crowd round the door, the way they do
      const nearDoor = Math.random() < 0.45;
      const x = nearDoor ? L.cx + rnd(-L.D * 1.3, L.D * 1.3) : rnd(R, W - R), y = nearDoor ? rnd(bot - 90 * U, bot) : rnd(top, bot);
      P.push(person(x, y, 'stay'));
    }
    for (let i = 0; i < nOut; i++) P.push(person(L.cx + rnd(-W * 0.35, W * 0.35), rnd(top + 20 * U, bot), 'out'));
    for (let i = 0; i < nIn; i++) {
      const a = rnd(-1.2, 1.2), d = rnd(30, 160) * U;
      P.push(person(clamp(L.cx + Math.sin(a) * d * 1.4, R, W - R), L.doorY + R + 6 + Math.cos(a) * d * 0.7, 'in'));
    }
    if (S.task === 'in') me = person(L.cx + rnd(-40, 40) * U, Math.min(H - 150, L.doorY + 190 * U), 'me');
    else me = person(clamp(L.cx + (Math.random() < 0.5 ? -1 : 1) * rnd(W * 0.25, W * 0.4), R, W - R), top + 10 * U, 'me');
    me.m = 2.4; me.speed = 120 * U; me.shirt = '#ffd23f'; me.hair = '#1b1410';
    P.push(me);
    for (let k = 0; k < 30; k++) resolve(1 / 60, true);
  }

  /* ---------- sound ---------- */
  let ac = null, out = null, noiseBuf = null, crowd = null;
  function audio() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return ac; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ac = new AC();
    out = ac.createGain(); out.gain.value = S.sound ? 0.8 : 0; out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // the murmur of a crowd: noise shaped into a vowel-ish band that drifts
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 2;
    const gn = ac.createGain(); gn.gain.value = 0; src.connect(f).connect(gn).connect(out); src.start();
    crowd = { f, gn };
    return ac;
  }
  function tone(freq, at, len, gain, type = 'sine') {
    if (!ac || !S.sound) return;
    const t = ac.currentTime + at, o = ac.createOscillator(), gn = ac.createGain();
    o.type = type; o.frequency.value = freq;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(gain, t + 0.02); gn.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(gn).connect(out); o.start(t); o.stop(t + len + 0.02);
  }
  const chime = () => { tone(784, 0, 0.6, 0.18); tone(988, 0.22, 0.6, 0.18); tone(1175, 0.44, 0.9, 0.18); };
  const beeps = () => { for (let i = 0; i < 6; i++) tone(2000, i * 0.25, 0.12, 0.12, 'square'); };
  function whoosh(len = 1.6) {
    if (!ac || !S.sound) return;
    const t = ac.currentTime, n = ac.createBufferSource(); n.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(1400, t + len * 0.5); f.frequency.linearRampToValueAtTime(200, t + len);
    const gn = ac.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.5, t + len * 0.4); gn.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(f).connect(gn).connect(out); n.start(t); n.stop(t + len);
  }
  function doorSound() {
    if (!ac || !S.sound) return;
    const t = ac.currentTime, n = ac.createBufferSource(); n.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1;
    const gn = ac.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.25, t + 0.1); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    n.connect(f).connect(gn).connect(out); n.start(t); n.stop(t + 1);
    tone(90, 0.8, 0.25, 0.3);
  }
  function oof() {
    if (!ac || !S.sound) return;
    // a short grunt: a low buzz through a vowel filter
    const t = ac.currentTime, o = ac.createOscillator(), f = ac.createBiquadFilter(), gn = ac.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(rnd(140, 220), t); o.frequency.exponentialRampToValueAtTime(rnd(90, 130), t + 0.18);
    f.type = 'bandpass'; f.frequency.value = rnd(500, 800); f.Q.value = 5;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.25, t + 0.02); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(f).connect(gn).connect(out); o.start(t); o.stop(t + 0.22);
  }

  /* ---------- the game ---------- */
  function toast(msg, ms = 1800) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), ms);
  }
  function hud() {
    $('streak').textContent = `🚇 ${S.streak}`; $('best').textContent = `best ${S.best}`;
    $('task').textContent = S.task === 'in' ? 'Get in' : 'Get off at';
    $('station').textContent = S.station;
  }
  function phase(p) { S.phase = p; S.pt = 0; }
  function newTrain() {
    S.openFor = Math.max(5.5, 9 - S.level * 0.35);
    S.door = 1; S.slide = 1; setup(); hud(); phase('arrive'); whoosh(1.8);
    $('result').hidden = true;
  }
  function say(p, list) { p.say = pick(list); p.sayT = 1.6; }
  function shove() {
    if (!S.started || S.shoveCool > 0 || !me || (S.phase !== 'open' && S.phase !== 'closing')) return;
    audio(); S.shoveCool = 1.3; oof();
    let n = 0;
    for (const p of P) {
      if (p === me) continue;
      const dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy);
      if (d < R * 4.2 && d > 0.1) { const k = (1 - d / (R * 4.2)) * 520 * U; p.vx += dx / d * k; p.vy += dy / d * k; if (n++ === 0 && Math.random() < 0.8) say(p, LINES_HIT); }
    }
    S.shake = 0.4;
  }
  function finish() {
    const ok = S.task === 'in' ? inside(me.y) : !inside(me.y);
    if (ok) {
      S.streak++; S.best = Math.max(S.best, S.streak); save(); S.level++;
      toast(S.task === 'in' ? pick(['Andar! You made it', 'In. Just about.', 'You are on the train']) : pick(['Out! Your stop', 'Off at last', 'Free air']), 1800);
      S.task = S.task === 'in' ? 'out' : 'in';
      S.station = pick(STATIONS.filter(s => s !== S.station));
      setTimeout(newTrain, 1700);
      hud();
    } else {
      $('resTitle').textContent = S.task === 'in' ? 'छूट गई!' : 'Agla station…';
      $('resText').textContent = S.task === 'in'
        ? `The doors shut in front of you at ${S.station}. You made ${S.streak} station${S.streak === 1 ? '' : 's'} in a row.`
        : `You couldn't get out at ${S.station}, so you're going one more stop. You made ${S.streak} station${S.streak === 1 ? '' : 's'} in a row.`;
      S.streak = 0; S.level = 1; S.task = 'in'; hud();
      setTimeout(() => { $('result').hidden = false; }, 900);
    }
  }

  /* ---------- physics ---------- */
  function wallSpans() {
    // the coach wall at doorY, minus the part of the doorway that is open
    const half = L.D / 2, c = S.door;
    return [[-1e4, L.cx - half + c * half], [L.cx + half - c * half, 1e4]];
  }
  function resolve(dt, settle) {
    const n = P.length;
    for (let it = 0; it < 4; it++) {
      for (let i = 0; i < n; i++) {
        const a = P[i]; if (a.gone) continue;
        for (let j = i + 1; j < n; j++) {
          const b = P[j]; if (b.gone) continue;
          const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
          if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
          const d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || 0.01, o = (rr - d), nx = dx / d, ny = dy / d;
          const wa = b.m / (a.m + b.m), wb = a.m / (a.m + b.m);
          a.x -= nx * o * wa; a.y -= ny * o * wa; b.x += nx * o * wb; b.y += ny * o * wb;
          if (!settle && (a === me || b === me) && o > R * 0.5 && Math.random() < dt * 0.6) { const other = a === me ? b : a; if (!other.say) say(other, LINES_HIT); }
        }
      }
      for (const p of P) { if (!p.gone) walls(p); }
    }
  }
  function walls(p) {
    const r = p.r;
    p.x = clamp(p.x, r, W - r);
    if (p.y < L.coachTop + 30 * U + r) p.y = L.coachTop + 30 * U + r;
    for (const q of L.poles) {
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy), m = r + 5 * U;
      if (d < m && d > 0) { p.x = q.x + dx / d * m; p.y = q.y + dy / d * m; }
    }
    // the coach wall: stay on the side you were on, unless you are in the open doorway
    const wasIn = p.py < L.doorY, th = 4 * U;
    for (const [x0, x1] of wallSpans()) {
      if (p.x + r * 0.3 < x0 || p.x - r * 0.3 > x1) {
        // near an end of the wall: treat the end as a round post
        const ex = p.x < x0 ? x0 : x1, dx = p.x - ex, dy = p.y - L.doorY, d = Math.hypot(dx, dy);
        if (ex > -1e3 && ex < 1e3 && d < r + th && d > 0) { p.x = ex + dx / d * (r + th); p.y = L.doorY + dy / d * (r + th); }
        continue;
      }
      if (wasIn && p.y > L.doorY - r - th) p.y = L.doorY - r - th;
      else if (!wasIn && p.y < L.doorY + r + th) p.y = L.doorY + r + th;
    }
  }
  function steer(p, dt) {
    if (p.gone) return;
    let tx = p.home.x, ty = p.home.y, sp = p.speed;
    const doorOpen = S.phase === 'open' || S.phase === 'closing' || S.phase === 'opening';
    if (p === me) {
      if (S.input) { tx = S.input.x; ty = S.input.y; } else { tx = p.x; ty = p.y; }
    } else if (p.role === 'out' && doorOpen) {
      if (inside(p.y)) { tx = L.cx + clamp(p.x - L.cx, -L.D * 0.3, L.D * 0.3); ty = L.doorY + 40 * U; }
      else { tx = p.home.x * 0.2 + L.cx * 0.8 + (p.x > L.cx ? 60 : -60) * U; ty = H + 60; sp *= 1.2; if (Math.random() < dt * 0.05 && !p.say) say(p, LINES_OUT); }
      if (p.y > H + 20) p.gone = true;
    } else if (p.role === 'in' && doorOpen) {
      if (!inside(p.y)) { tx = L.cx + clamp(p.x - L.cx, -L.D * 0.35, L.D * 0.35); ty = L.doorY - 40 * U; }
      else { if (!p.target) p.target = { x: clamp(L.cx + rnd(-W * 0.4, W * 0.4), R, W - R), y: rnd(L.coachTop + 50 * U, L.doorY - 40 * U) }; tx = p.target.x; ty = p.target.y; sp *= 0.7; }
      if (Math.random() < dt * 0.04 && !p.say) say(p, LINES_IN);
    } else if (p.role === 'out' || p.role === 'in') {
      tx = p.home.x; ty = p.home.y; sp *= 0.4;
    }
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    if (d > 2) {
      const want = Math.min(sp, d * 4);
      p.vx += (dx / d * want - p.vx) * Math.min(1, dt * (p === me ? 10 : 5));
      p.vy += (dy / d * want - p.vy) * Math.min(1, dt * (p === me ? 10 : 5));
      if (p !== me || S.input) p.ang = Math.atan2(dy, dx);
    } else { p.vx *= 0.8; p.vy *= 0.8; }
  }
  function step(dt) {
    S.t += dt; S.pt += dt;
    S.shoveCool = Math.max(0, S.shoveCool - dt); S.shake = Math.max(0, (S.shake || 0) - dt);
    $('btnShove').disabled = S.shoveCool > 0; $('cool').style.width = `${(S.shoveCool / 1.3) * 100}%`;
    if (S.phase === 'arrive') { S.slide = Math.max(0, 1 - S.pt / 1.6); S.slide = S.slide * S.slide; if (S.pt > 1.6) { S.slide = 0; phase('opening'); chime(); doorSound(); toast(S.task === 'in' ? 'Doors opening. Get in!' : `${S.station}. Your stop. Get out!`, 1800); } }
    else if (S.phase === 'opening') { S.door = Math.max(0, 1 - S.pt / 0.8); if (S.pt > 0.8) phase('open'); }
    else if (S.phase === 'open') { if (S.pt > S.openFor) { phase('closing'); beeps(); toast('Doors are closing!', 1400); } }
    else if (S.phase === 'closing') { const k = clamp((S.pt - 1.4) / 1.1, 0, 1); S.door = k; if (S.pt > 1.4 && S.pt - dt <= 1.4) doorSound(); if (k >= 1) { phase('shut'); finish(); } }
    else if (S.phase === 'shut') { if (S.pt > 0.6) { phase('leave'); whoosh(2); } }
    else if (S.phase === 'leave') { S.slide = -Math.pow(S.pt / 2, 2); }

    const live = S.phase === 'open' || S.phase === 'closing' || S.phase === 'opening' || S.phase === 'shut';
    if (live) {
      for (const p of P) { p.px = p.x; p.py = p.y; steer(p, dt); }
      for (const p of P) { if (p.gone) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.5, dt * 3); p.vy *= Math.pow(0.5, dt * 3); }
      resolve(dt, false);
      for (let i = P.length - 1; i >= 0; i--) if (P[i].gone && P[i] !== me) P.splice(i, 1);
    }
    for (const p of P) if (p.sayT > 0) { p.sayT -= dt; if (p.sayT <= 0) p.say = null; }
    if (crowd) {
      const busy = live ? 0.06 + Math.min(0.08, P.length * 0.0012) : 0.03;
      crowd.gn.gain.setTargetAtTime(S.sound && S.started ? busy : 0, ac.currentTime, 0.3);
      crowd.f.frequency.setTargetAtTime(400 + Math.sin(S.t * 1.3) * 120 + Math.sin(S.t * 3.1) * 60, ac.currentTime, 0.1);
    }
    if (S.phase === 'open' || S.phase === 'closing') {
      const left = S.phase === 'open' ? 1 - S.pt / S.openFor : 0;
      $('timer').style.transform = `scaleX(${left})`;
    } else $('timer').style.transform = `scaleX(${S.phase === 'arrive' || S.phase === 'opening' ? 1 : 0})`;
  }

  /* ---------- drawing ---------- */
  function drawPerson(p, ox) {
    const x = p.x + ox, y = p.y, r = p.r;
    g.save(); g.translate(x, y); g.rotate(p.ang + Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(2, 3, r * 1.05, r * 0.7, 0, 0, 7); g.fill();
    if (p.bag) { g.fillStyle = '#2c3340'; g.beginPath(); g.roundRect(-r * 0.6, r * 0.25, r * 1.2, r * 0.7, 3); g.fill(); }
    g.fillStyle = p.shirt; g.beginPath(); g.ellipse(0, 0, r * 1.05, r * 0.56, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(0, r * 0.12, r * 0.9, r * 0.3, 0, 0, Math.PI); g.fill();
    g.fillStyle = p.hair; g.beginPath(); g.arc(0, 0, r * 0.38, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(-r * 0.1, -r * 0.12, r * 0.14, 0, 7); g.fill();
    g.restore();
    if (p === me) {
      g.strokeStyle = 'rgba(255, 210, 63, .9)'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r + 5 + Math.sin(S.t * 6) * 1.5, 0, 7); g.stroke();
    }
  }
  function draw() {
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const sh = (S.shake || 0) * 10;
    g.save(); g.translate(rnd(-sh, sh), rnd(-sh, sh));
    // platform
    g.fillStyle = '#4a4f5a'; g.fillRect(0, L.doorY, W, H - L.doorY);
    g.fillStyle = 'rgba(255,255,255,.04)';
    for (let y = L.doorY + 30; y < H; y += 40) for (let x = (y / 40 % 2) * 30; x < W; x += 60) g.fillRect(x, y, 30, 20);
    g.fillStyle = '#e8c22a'; g.fillRect(0, L.doorY + 34 * U, W, 9 * U);
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let x = 0; x < W; x += 10) g.fillRect(x, L.doorY + 36 * U, 4, 5 * U);
    g.font = `800 ${Math.round(12 * U)}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.35)';
    g.fillText('MIND THE GAP', L.cx, L.doorY + 62 * U);
    // the coach slides in and out
    const ox = S.slide * W * 1.3;
    g.save(); g.translate(ox, 0);
    g.fillStyle = '#9aa3b2'; g.fillRect(-W * 2, L.coachTop - 10, W * 5, L.doorY - L.coachTop + 14);
    g.fillStyle = '#c7ced8'; g.fillRect(-W * 2, L.coachTop, W * 5, L.doorY - L.coachTop);
    // seats along the far wall
    for (let x = -W * 2; x < W * 3; x += 34 * U) { g.fillStyle = (Math.floor(x / (34 * U)) % 2) ? '#3d66b8' : '#3559a3'; g.fillRect(x + 2, L.coachTop + 2, 30 * U, 26 * U); }
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(-W * 2, L.coachTop + 28 * U, W * 5, 3);
    // the coach wall and the doors
    const half = L.D / 2, c = S.door;
    g.fillStyle = '#e4e8ee'; g.fillRect(-W * 2, L.doorY - 4 * U, W * 2 + L.cx - half, 8 * U); g.fillRect(L.cx + half, L.doorY - 4 * U, W * 3, 8 * U);
    g.fillStyle = '#c33a3a'; g.fillRect(-W * 2, L.doorY + 4 * U, W * 5, 3 * U);
    g.fillStyle = '#d0d6de';
    g.fillRect(L.cx - half - (1 - c) * half, L.doorY - 5 * U, half, 10 * U);
    g.fillRect(L.cx + (1 - c) * half, L.doorY - 5 * U, half, 10 * U);
    g.fillStyle = '#8fb7d6';
    g.fillRect(L.cx - half - (1 - c) * half + 8, L.doorY - 2 * U, half - 16, 4 * U);
    g.fillRect(L.cx + (1 - c) * half + 8, L.doorY - 2 * U, half - 16, 4 * U);
    // the warning lights over the door
    const blink = S.phase === 'closing' && Math.floor(S.t * 6) % 2;
    g.fillStyle = blink ? '#ff4040' : S.phase === 'open' ? '#40ff70' : '#555';
    g.beginPath(); g.arc(L.cx, L.doorY - 12 * U, 4 * U, 0, 7); g.fill();
    for (const q of L.poles) { g.fillStyle = '#eef1f5'; g.beginPath(); g.arc(q.x, q.y, 5 * U, 0, 7); g.fill(); g.strokeStyle = '#8a93a2'; g.lineWidth = 1; g.stroke(); }
    g.restore();
    // people: the ones inside travel with the coach
    for (const p of P) { if (!p.gone) drawPerson(p, inside(p.y) ? ox : 0); }
    // what people say
    g.font = `700 ${Math.round(12 * U)}px system-ui, sans-serif`; g.textAlign = 'center';
    for (const p of P) {
      if (!p.say || p.gone) continue;
      const x = p.x + (inside(p.y) ? ox : 0), y = p.y - p.r - 14;
      const w = g.measureText(p.say).width + 14;
      g.globalAlpha = Math.min(1, p.sayT * 3);
      g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.roundRect(clamp(x - w / 2, 4, W - w - 4), y - 15, w, 20, 8); g.fill();
      g.fillStyle = '#1a1d24'; g.fillText(p.say, clamp(x, w / 2 + 4, W - w / 2 - 4), y);
      g.globalAlpha = 1;
    }
    // an arrow to the door for you
    if (me && (S.phase === 'open' || S.phase === 'closing' || S.phase === 'opening')) {
      const ok = S.task === 'in' ? inside(me.y) : !inside(me.y);
      if (!ok) {
        const tx = L.cx, ty = L.doorY, a = Math.atan2(ty - me.y, tx - me.x), d = me.r + 18;
        g.save(); g.translate(me.x + Math.cos(a) * d, me.y + Math.sin(a) * d); g.rotate(a);
        g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(8, 0); g.lineTo(-5, -6); g.lineTo(-5, 6); g.closePath(); g.fill(); g.restore();
      }
    }
    if (S.input && S.phase !== 'intro') { g.strokeStyle = 'rgba(255,210,63,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(S.input.x, S.input.y, 16, 0, 7); g.stroke(); }
    g.restore();
  }

  let last = 0;
  function frame(ms) {
    const now = ms / 1000, dt = Math.min(0.04, now - (last || now)); last = now;
    step(dt); draw();
    requestAnimationFrame(frame);
  }

  /* ---------- input ---------- */
  cv.addEventListener('pointerdown', e => { e.preventDefault(); audio(); cv.setPointerCapture(e.pointerId); S.input = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener('pointermove', e => { if (S.input) S.input = { x: e.clientX, y: e.clientY }; });
  const up = () => { S.input = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const keys = new Set();
  function keyInput() {
    if (!me) return;
    let dx = 0, dy = 0;
    if (keys.has('ArrowLeft')) dx--; if (keys.has('ArrowRight')) dx++; if (keys.has('ArrowUp')) dy--; if (keys.has('ArrowDown')) dy++;
    S.input = dx || dy ? { x: me.x + dx * 80, y: me.y + dy * 80 } : null;
  }
  addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); shove(); return; }
    if (e.key.startsWith('Arrow')) { e.preventDefault(); keys.add(e.key); keyInput(); }
  });
  addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) { keys.delete(e.key); keyInput(); } });
  setInterval(() => { if (keys.size) keyInput(); }, 50);
  $('btnShove').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); shove(); });
  $('btnStart').addEventListener('click', () => { audio(); S.started = true; $('hint').classList.add('gone'); newTrain(); });
  $('btnNext').addEventListener('click', () => { audio(); newTrain(); });
  $('btnSound').addEventListener('click', () => {
    S.sound = !S.sound; audio(); if (out) out.gain.value = S.sound ? 0.8 : 0;
    $('btnSound').textContent = S.sound ? '🔊' : '🔇'; $('btnSound').setAttribute('aria-label', S.sound ? 'Sound on' : 'Sound off');
  });
  addEventListener('resize', () => { resize(); });

  resize(); setup(); S.slide = 0; S.door = 1; hud();
  requestAnimationFrame(frame);
  window.__dhakka = { S, P, get me() { return me; }, step, shove, newTrain, L };
})();
