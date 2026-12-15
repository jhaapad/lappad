/* Jhappad: the name tag and the write-it-out letter.
   Nothing typed here is stored or sent. The letter lives only in the textarea,
   is cleared the moment you burn, fly or tear it, and the name stays in this tab. */
(() => {
  'use strict';
  const J = window.__jhappad;
  const $ = id => document.getElementById(id);
  const fx = $('fx'), g = fx.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, DPR = 1;
  function size() {
    DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    fx.width = Math.round(W * DPR); fx.height = Math.round(H * DPR);
  }
  addEventListener('resize', size); size();

  /* ---------- sheets ---------- */
  function open(el, focus) {
    el.hidden = false; document.body.classList.add('sheet-open');
    if (focus) setTimeout(() => focus.focus(), 60);
  }
  function close(el) { el.hidden = true; document.body.classList.remove('sheet-open'); }
  for (const el of [$('nameSheet'), $('ventSheet')]) {
    el.addEventListener('pointerdown', e => { if (e.target === el) close(el); });
  }
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!$('nameSheet').hidden) close($('nameSheet')); if (!$('ventSheet').hidden) close($('ventSheet')); }
  });

  // name tag
  $('btnName').addEventListener('click', () => { $('nameInput').value = J.state.name; open($('nameSheet'), $('nameInput')); });
  $('nameForm').addEventListener('submit', e => {
    e.preventDefault();
    J.setName($('nameInput').value);
    close($('nameSheet'));
    nameChip();
    if (J.state.name) J.toast(`${J.state.name} is on the face now`);
  });
  $('nameClear').addEventListener('click', () => { J.setName(''); $('nameInput').value = ''; close($('nameSheet')); nameChip(); });
  function nameChip() {
    $('btnName').classList.toggle('on', !!J.state.name);
    $('btnName').textContent = J.state.name ? 'Name tag ✓' : 'Name tag';
  }
  nameChip();

  // the letter
  const ta = $('ventText');
  const endBtns = [...document.querySelectorAll('[data-end]')];
  function syncBtns() { const empty = !ta.value.trim(); endBtns.forEach(b => b.disabled = empty); }
  ta.addEventListener('input', syncBtns);
  $('btnVent').addEventListener('click', () => {
    $('after').hidden = true;
    $('paperTo').textContent = J.state.name ? `Dear ${J.state.name},` : '';
    syncBtns();
    open($('ventSheet'), ta);
  });
  $('ventClose').addEventListener('click', () => close($('ventSheet')));
  endBtns.forEach(b => b.addEventListener('click', () => release(b.dataset.end)));

  $('afterBreathe').addEventListener('click', () => { $('after').hidden = true; J.breathe(); });
  $('afterBack').addEventListener('click', () => { $('after').hidden = true; });

  /* ---------- the paper as a picture ---------- */
  function paperImage() {
    const box = $('paper').getBoundingClientRect();
    const w = Math.round(box.width), h = Math.round(box.height);
    const c = document.createElement('canvas');
    c.width = Math.round(w * DPR); c.height = Math.round(h * DPR);
    const p = c.getContext('2d'); p.scale(DPR, DPR);
    p.fillStyle = '#fbf6ea'; p.fillRect(0, 0, w, h);
    p.fillStyle = '#b9cde4';
    for (let y = 27; y < h; y += 28) p.fillRect(0, y, w, 1);
    p.fillStyle = 'rgba(220, 70, 80, .45)'; p.fillRect(30, 0, 2, h);
    let y = 14;
    const lh = 28, x0 = 40, maxW = w - x0 - 16;
    p.textBaseline = 'top';
    const to = $('paperTo').textContent;
    if (to) { p.font = 'italic 600 15px Georgia, serif'; p.fillStyle = '#7a3a2a'; p.fillText(to, x0, y + 6); y += lh; }
    p.font = '17px "Segoe Print", "Bradley Hand", "Comic Sans MS", "Noto Sans Devanagari", cursive';
    p.fillStyle = '#1f2a5a';
    outer: for (const para of ta.value.split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const tryLine = line + word;
        if (p.measureText(tryLine).width > maxW && line.trim()) {
          p.fillText(line, x0, y + 5); y += lh; line = word.trimStart();
          if (y > h - lh) break outer;
        } else line = tryLine;
      }
      p.fillText(line, x0, y + 5); y += lh;
      if (y > h - lh) break;
    }
    return { img: c, x: box.left, y: box.top, w, h };
  }

  /* ---------- sound ---------- */
  function ctx() { if (!J.state.sound) return null; const ac = J.audio(); return ac && J.out ? ac : null; }
  let nbuf = null;
  function noiseBuf(ac) {
    if (nbuf) return nbuf;
    nbuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return nbuf;
  }
  function noise(ac, t, dur, type, f0, f1, q, peak, attack, release) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf(ac); s.loop = true;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const e = ac.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(peak, t + attack);
    e.gain.setValueAtTime(peak, t + Math.max(attack, dur - release));
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(e).connect(J.out);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function burnSound(dur) {
    const ac = ctx(); if (!ac) return;
    const t = ac.currentTime + 0.02;
    noise(ac, t, 0.5, 'bandpass', 300, 1800, 0.8, 0.35, 0.05, 0.3);          // the match catching
    noise(ac, t + 0.2, dur, 'lowpass', 500, 900, 0.5, 0.22, 0.6, 1.2);         // the roar
    for (let i = 0; i < dur * 14; i++) {                                         // crackles
      const tt = t + 0.3 + Math.random() * dur;
      noise(ac, tt, 0.03, 'highpass', 2500 + Math.random() * 3000, 3000, 0.7, 0.12 + Math.random() * 0.25, 0.002, 0.02);
    }
  }
  function flySound() {
    const ac = ctx(); if (!ac) return;
    const t = ac.currentTime + 0.02;
    noise(ac, t, 0.35, 'bandpass', 1200, 500, 1.5, 0.2, 0.01, 0.2);            // the fold
    noise(ac, t + 0.9, 1.8, 'bandpass', 250, 2400, 2.5, 0.28, 0.5, 0.9);      // the whoosh away
  }
  function tearSound() {
    const ac = ctx(); if (!ac) return;
    const t = ac.currentTime + 0.02;
    for (const at of [0, 0.32]) {
      for (let i = 0; i < 18; i++) {
        const tt = t + at + i * 0.014 + Math.random() * 0.01;
        noise(ac, tt, 0.025, 'bandpass', 1800 + Math.random() * 2600, 2200, 1.2, 0.18 + Math.random() * 0.2, 0.002, 0.015);
      }
      noise(ac, t + at, 0.28, 'highpass', 1500, 4000, 0.6, 0.12, 0.02, 0.1);
    }
  }

  /* ---------- the endings ---------- */
  let anim = null;
  function release(kind) {
    if (anim || !ta.value.trim()) return;
    const P = paperImage();
    ta.value = ''; syncBtns();          // gone from the page before the show even starts
    close($('ventSheet'));
    document.body.classList.add('busy');
    const t0 = performance.now() / 1000;
    const done = () => {
      anim = null; document.body.classList.remove('busy');
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, fx.width, fx.height);
      J.mood();
      $('afterText').textContent = {
        burn: 'Burnt to ash. It was never saved anywhere.',
        fly: 'Gone with the wind. It was never saved anywhere.',
        tear: 'Torn up and gone. It was never saved anywhere.',
      }[kind];
      $('after').hidden = false; $('hint').classList.add('gone');
    };
    if (reduceMotion) { anim = fade(P, t0, done); }
    else if (kind === 'burn') { anim = burn(P, t0, done); burnSound(anim.dur); }
    else if (kind === 'fly') { anim = fly(P, t0, done); flySound(); }
    else { anim = tear(P, t0, done); tearSound(); }
    requestAnimationFrame(loop);
  }
  function loop() {
    if (!anim) return;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, W, H);
    anim.draw(performance.now() / 1000);
    if (anim) requestAnimationFrame(loop);
  }

  function fade(P, t0, done) {
    return { dur: 0.6, draw(t) { const k = (t - t0) / 0.6; if (k >= 1) return done(); g.globalAlpha = 1 - k; g.drawImage(P.img, P.x, P.y, P.w, P.h); g.globalAlpha = 1; } };
  }

  // fire spreads from a point near the bottom, with a ragged edge from noise
  function burn(P, t0, done) {
    const cs = 4, cols = Math.ceil(P.w / cs), rows = Math.ceil(P.h / cs);
    const ix = P.w * (0.25 + Math.random() * 0.5), iy = P.h * 0.96;
    // smooth value noise, two octaves, so the burnt edge is ragged but not patterned
    const octave = (cell) => {
      const gw = Math.ceil(P.w / cell) + 2, gh = Math.ceil(P.h / cell) + 2;
      const v = new Float32Array(gw * gh).map(() => Math.random() * 2 - 1);
      const sm = x => x * x * (3 - 2 * x);
      return (x, y) => {
        const gx = x / cell, gy = y / cell, i = Math.floor(gx), j = Math.floor(gy);
        const fx = sm(gx - i), fy = sm(gy - j);
        const a = v[j * gw + i], b = v[j * gw + i + 1], c = v[(j + 1) * gw + i], d = v[(j + 1) * gw + i + 1];
        return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
      };
    };
    const n1 = octave(70), n2 = octave(24), n3 = octave(9);
    const B = new Float32Array(cols * rows);
    const far = Math.hypot(Math.max(ix, P.w - ix), iy);
    const spread = 3.4, ragged = 0.9;
    let maxB = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = i * cs, y = j * cs;
      const d = Math.hypot((x - ix) * 1.15, (y - iy) * 0.85) / far; // fire climbs faster than it spreads sideways
      const n = n1(x, y) + 0.45 * n2(x, y) + 0.15 * n3(x, y);
      const b = 0.35 + d * spread + n * ragged * 0.55;
      B[j * cols + i] = b; if (b > maxB) maxB = b;
    }
    const cut = document.createElement('canvas'); cut.width = cols; cut.height = rows;
    const char = document.createElement('canvas'); char.width = cols; char.height = rows;
    const glow = document.createElement('canvas'); glow.width = cols; glow.height = rows;
    const cutD = cut.getContext('2d').createImageData(cols, rows);
    const charD = char.getContext('2d').createImageData(cols, rows);
    const glowD = glow.getContext('2d').createImageData(cols, rows);
    const T = document.createElement('canvas'); T.width = P.img.width; T.height = P.img.height;
    const tg = T.getContext('2d');
    const embers = [], ash = [];
    const dur = maxB + 0.6;
    return { dur, draw(t) {
      const k = t - t0;
      if (k > dur + 1.6) return done();
      const edge = [];
      for (let i = 0; i < B.length; i++) {
        const b = B[i], o = i * 4;
        cutD.data[o + 3] = Math.round(Math.max(0, Math.min(1, (k - b - 0.1) / 0.1)) * 255);
        // char: browning then black just ahead of the flame
        const ca = k < b - 0.45 ? 0 : k < b ? (k - b + 0.45) / 0.45 : 1;
        charD.data[o] = 30 + 60 * (1 - ca); charD.data[o + 1] = 14 + 30 * (1 - ca); charD.data[o + 2] = 6;
        charD.data[o + 3] = Math.round(ca * ca * 235);
        // glow: the burning lip
        const ga = k >= b - 0.05 && k <= b + 0.22 ? Math.sin(Math.PI * (k - b + 0.05) / 0.27) : 0;
        glowD.data[o] = 255; glowD.data[o + 1] = 70 + 110 * ga * ga; glowD.data[o + 2] = 20;
        glowD.data[o + 3] = Math.round(ga * 210);
        if (ga > 0.6 && Math.random() < 0.004) edge.push(i);
      }
      cut.getContext('2d').putImageData(cutD, 0, 0);
      char.getContext('2d').putImageData(charD, 0, 0);
      glow.getContext('2d').putImageData(glowD, 0, 0);
      tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, T.width, T.height);
      tg.drawImage(P.img, 0, 0);
      tg.imageSmoothingEnabled = true;
      tg.globalCompositeOperation = 'source-atop'; tg.drawImage(char, 0, 0, T.width, T.height);
      tg.globalCompositeOperation = 'destination-out'; tg.drawImage(cut, 0, 0, T.width, T.height);
      // the paper lifts a little in the heat
      const lift = Math.max(0, k - dur * 0.6) * 14;
      g.drawImage(T, P.x, P.y - lift, P.w, P.h);
      g.globalCompositeOperation = 'lighter';
      // a cheap bloom: the glow again, a touch larger and fainter
      g.globalAlpha = 0.45;
      g.drawImage(glow, P.x - P.w * 0.015, P.y - lift - P.h * 0.015, P.w * 1.03, P.h * 1.03);
      g.globalAlpha = 1;
      g.drawImage(glow, P.x, P.y - lift, P.w, P.h);
      // flames licking up from the lip
      for (const i of edge) {
        const x = P.x + (i % cols) * cs, y = P.y - lift + Math.floor(i / cols) * cs;
        embers.push({ x, y, vx: (Math.random() - 0.5) * 30, vy: -40 - Math.random() * 90, t, life: 0.8 + Math.random() * 1.4, r: 1 + Math.random() * 2.2 });
        if (Math.random() < 0.5) ash.push({ x, y, vx: (Math.random() - 0.5) * 20, vy: -15 - Math.random() * 35, t, life: 2 + Math.random() * 2, r: 2 + Math.random() * 4, sp: Math.random() * 6 });
      }
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i], a = 1 - (t - e.t) / e.life;
        if (a <= 0) { embers.splice(i, 1); continue; }
        e.x += (e.vx + Math.sin(t * 7 + i) * 18) / 60; e.y += e.vy / 60;
        g.fillStyle = `rgba(255, ${150 + 80 * a | 0}, 60, ${a})`;
        g.beginPath(); g.arc(e.x, e.y, e.r * (0.5 + a / 2), 0, Math.PI * 2); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
      for (let i = ash.length - 1; i >= 0; i--) {
        const e = ash[i], a = 1 - (t - e.t) / e.life;
        if (a <= 0) { ash.splice(i, 1); continue; }
        e.x += (e.vx + Math.sin(t * 2 + i) * 14) / 60; e.y += e.vy / 60;
        g.save(); g.translate(e.x, e.y); g.rotate(t * e.sp);
        g.fillStyle = `rgba(40, 34, 32, ${a * 0.8})`; g.fillRect(-e.r / 2, -e.r / 3, e.r, e.r * 0.66);
        g.restore();
      }
      if (embers.length > 400) embers.splice(0, embers.length - 400);
      if (ash.length > 300) ash.splice(0, ash.length - 300);
    } };
  }

  // folds up into a paper plane and sails off
  function fly(P, t0, done) {
    const cx = P.x + P.w / 2, cy = P.y + P.h / 2;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const end = { x: W / 2 + dir * (W * 0.7 + 200), y: -160 };
    const c1 = { x: cx - dir * W * 0.25, y: cy + H * 0.25 };
    const c2 = { x: cx + dir * W * 0.35, y: cy + H * 0.15 };
    const bez = (u, a, b, c, d) => (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u * u * c + u ** 3 * d;
    const trail = [];
    const ease = x => x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
    return { dur: 3, draw(t) {
      const k = t - t0;
      if (k > 3.1) return done();
      if (k < 0.9) {
        // the fold: in half one way, then the other, then a dart
        const f = ease(Math.min(1, k / 0.9));
        const sx = 1 - 0.78 * Math.min(1, f * 1.6), sy = Math.max(0.1, 1 - 0.85 * Math.max(0, f * 1.6 - 0.6));
        g.save(); g.translate(cx, cy); g.rotate(-dir * 0.4 * f);
        g.scale(sx, sy);
        g.drawImage(P.img, -P.w / 2, -P.h / 2, P.w, P.h);
        g.fillStyle = `rgba(0,0,0,${0.15 * f})`; g.fillRect(-1, -P.h / 2, 2, P.h);
        g.restore();
        return;
      }
      const u = ease(Math.min(1, (k - 0.9) / 2.1));
      const x = bez(u, cx, c1.x, c2.x, end.x), y = bez(u, cy, c1.y, c2.y, end.y);
      const x2 = bez(Math.min(1, u + 0.01), cx, c1.x, c2.x, end.x), y2 = bez(Math.min(1, u + 0.01), cy, c1.y, c2.y, end.y);
      const ang = Math.atan2(y2 - y, x2 - x);
      trail.push({ x, y, t });
      g.strokeStyle = 'rgba(255, 243, 246, .35)'; g.lineWidth = 2; g.setLineDash([4, 8]);
      g.beginPath(); trail.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y)); g.stroke(); g.setLineDash([]);
      const s = 1.3 - u * 0.8;
      g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s);
      // a paper plane, seen a little from above
      g.fillStyle = '#fbf6ea';
      g.beginPath(); g.moveTo(34, 0); g.lineTo(-26, -22); g.lineTo(-14, 0); g.closePath(); g.fill();
      g.fillStyle = '#e6dcc7';
      g.beginPath(); g.moveTo(34, 0); g.lineTo(-26, 18); g.lineTo(-14, 0); g.closePath(); g.fill();
      g.fillStyle = '#c9bca2';
      g.beginPath(); g.moveTo(34, 0); g.lineTo(-20, 6); g.lineTo(-14, 0); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(31, 42, 90, .5)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-8, -10); g.lineTo(10, -6); g.moveTo(-12, -5); g.lineTo(8, -3); g.stroke(); // the writing, folded in
      g.restore();
    } };
  }

  // rips into ragged pieces that tumble away
  function tear(P, t0, done) {
    const cols = 3, rows = 4;
    const V = [];
    for (let j = 0; j <= rows; j++) {
      V.push([]);
      for (let i = 0; i <= cols; i++) {
        const edgeX = i === 0 || i === cols, edgeY = j === 0 || j === rows;
        V[j].push({
          x: (i / cols) * P.w + (edgeX ? 0 : (Math.random() - 0.5) * P.w * 0.18),
          y: (j / rows) * P.h + (edgeY ? 0 : (Math.random() - 0.5) * P.h * 0.12),
        });
      }
    }
    // ragged edge between two points
    const zig = (a, b) => {
      const out = [], n = 6;
      for (let k = 1; k < n; k++) out.push({ x: a.x + (b.x - a.x) * k / n + (Math.random() - 0.5) * 7, y: a.y + (b.y - a.y) * k / n + (Math.random() - 0.5) * 7 });
      return out;
    };
    const E = new Map();
    const edgePts = (a, b, ka, kb) => {
      const key = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      if (!E.has(key)) E.set(key, { from: ka, pts: zig(a, b) });
      const e = E.get(key);
      return e.from === ka ? e.pts : [...e.pts].reverse();
    };
    const shards = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const corners = [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]];
      const poly = [];
      for (let c = 0; c < 4; c++) {
        const [ja, ia] = corners[c], [jb, ib] = corners[(c + 1) % 4];
        const a = V[ja][ia], b = V[jb][ib];
        poly.push(a);
        const outer = (ja === jb && (ja === 0 || ja === rows)) || (ia === ib && (ia === 0 || ia === cols));
        if (!outer) poly.push(...edgePts(a, b, `${ja},${ia}`, `${jb},${ib}`));
      }
      let mx = 0, my = 0; poly.forEach(p => { mx += p.x; my += p.y; }); mx /= poly.length; my /= poly.length;
      const ox = mx - P.w / 2, oy = my - P.h / 2;
      shards.push({ poly, mx, my, x: 0, y: 0, vx: ox * 2.2 + (Math.random() - 0.5) * 120, vy: oy * 1.2 - 220 - Math.random() * 160, r: 0, vr: (Math.random() - 0.5) * 7, delay: 0.32 + Math.random() * 0.15 });
    }
    let last = t0;
    return { dur: 2.6, draw(t) {
      const k = t - t0, dt = Math.min(0.05, t - last); last = t;
      if (k > 2.6) return done();
      for (const s of shards) {
        let shake = 0;
        if (k < s.delay) shake = Math.sin(k * 90) * 2 * (k / s.delay); // the paper strains
        else { s.vy += 1400 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.r += s.vr * dt; s.vx *= 0.99; }
        g.save();
        g.translate(P.x + s.mx + s.x + shake, P.y + s.my + s.y);
        g.rotate(s.r);
        g.translate(-s.mx, -s.my);
        g.beginPath(); s.poly.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y)); g.closePath();
        g.save(); g.clip(); g.drawImage(P.img, 0, 0, P.w, P.h); g.restore();
        g.strokeStyle = 'rgba(255, 255, 255, .7)'; g.lineWidth = 1.2; g.stroke();
        g.restore();
      }
    } };
  }
})();
