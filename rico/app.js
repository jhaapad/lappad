/* Ricochet: the screen, the gestures and the glue between physics and sound. */
(() => {
  'use strict';
  const R = window.Ricochet;
  const world = new R.World();
  const sound = new window.RicochetSound();
  const cv = document.getElementById('stage');
  const g = cv.getContext('2d');
  const $ = id => document.getElementById(id);

  const LOOK = 0.035;             // how far the physics runs ahead of the speakers (s)
  const INST_COLORS = ['#ffb347', '#8fd3ff', '#63e6be', '#ff6b9a', '#ffd86b', '#4fd1ff', '#f5c2ff', '#b39dff', '#ff8a3d', '#c8a27a', '#ffffff',
    '#f1f1e6', '#e0a96d', '#9ad1ff', '#c6f6ff', '#b8f2c8', '#ffcf99', '#ff9e9e', '#ffb86b', '#ff5ec4', '#d9a066', '#bfbfbf', '#ffe9b0', '#ff7ad0'];
  // per instrument: core width, cap, extra decoration
  const INST_STYLE = [
    [5.5, 'round', ''], [3.2, 'round', 'ring'], [2.2, 'round', 'double'], [4, 'square', ''],
    [3.6, 'round', 'tine'], [4.6, 'round', 'ring'], [2, 'round', 'dots'], [7, 'round', 'soft'],
    [6.5, 'butt', ''], [4.2, 'butt', 'notch'], [3, 'round', 'soft'],
    [4.4, 'butt', ''], [2.4, 'round', 'double'], [4.8, 'round', 'ring'], [2.4, 'round', 'soft'], [3, 'round', 'soft'], [5.5, 'square', ''],
    [2.6, 'round', 'tine'], [2.2, 'round', 'double'], [7.5, 'butt', ''], [6, 'round', 'notch'], [5, 'butt', 'notch'], [2.6, 'round', 'dots'],
    [4.4, 'round', 'ring'],
  ];
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const INTERVAL_LABEL = { 0.5: '½', 1: '1', 1.5: '1½', 2: '2', 3: '3', 4: '4' };

  const state = { tool: 'draw', inst: 0, every: 1, paused: false, started: false, labels: true, mirror: false, minimal: false, look: 'classic', awake: true };
  let hueShift = 0, shake = 0, flashA = 0, glowHue = 200, glowA = 0;
  let W = 0, H = 0, DPR = 1, scale = 1, cx = 0, cy = 0;
  let off = 0;                    // audio time = world time + off
  let lastPerf = performance.now();
  let bg = null;
  const fx = [];
  const undoStack = [];
  const gestures = new Map();

  /* ---------- helpers ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const toWorld = (px, py) => [(px - cx) / scale, (py - cy) / scale];
  const sx = x => cx + x * scale;
  const sy = y => cy + y * scale;
  function hueOf(midi) {
    const pc = ((midi % 12) + 12) % 12;
    return ((((pc * 7) % 12) * 30 + 20 + hueShift) % 360 + 360) % 360;
  }
  function colorOf(midi, a = 1, boost = 0) {
    if (state.minimal) return `rgba(255,255,255,${a})`;
    const oct = Math.floor(midi / 12) - 1;
    return `hsla(${hueOf(midi)}, 90%, ${clamp(52 + (oct - 3) * 6 + boost, 35, 92)}%, ${a})`;
  }
  function distToSeg(px, py, l) {
    const ex = l.x2 - l.x1, ey = l.y2 - l.y1, L2 = ex * ex + ey * ey;
    let u = L2 ? ((px - l.x1) * ex + (py - l.y1) * ey) / L2 : 0;
    u = clamp(u, 0, 1);
    return Math.hypot(px - (l.x1 + ex * u), py - (l.y1 + ey * u));
  }
  function lagNow() {
    if (!sound.running) return 0;
    const c = sound.ctx;
    return clamp(LOOK + (c.outputLatency || c.baseLatency || 0.01), 0, 0.28);
  }

  /* ---------- toast ---------- */
  let toastTimer = 0;
  function toast(msg, ms = 3200) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  /* ---------- layout ---------- */
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const dock = document.querySelector('.dock').getBoundingClientRect();
    const top = 64, bottom = Math.max(70, H - dock.top + 6);
    const availH = Math.max(200, H - top - bottom);
    scale = Math.min(W / 1000, availH / 1000) * 0.96;
    cx = W / 2; cy = top + availH / 2;
    const [x0, y0] = toWorld(0, 0), [x1, y1] = toWorld(W, H);
    world.bounds = { minX: x0, maxX: x1, minY: y0, maxY: y1 };
    buildBackground();
  }

  function buildBackground() {
    bg = document.createElement('canvas');
    bg.width = cv.width; bg.height = cv.height;
    const b = bg.getContext('2d');
    b.scale(DPR, DPR);
    if (state.minimal) { b.fillStyle = '#000'; b.fillRect(0, 0, W, H); return; }
    const grad = b.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.75);
    const LOOKBG = { lofi: ['#2a2018', '#0d0a07'], space: ['#0b0d24', '#000004'], water: ['#0a2a3a', '#020a12'], rain: ['#151d26', '#06090d'], gold: ['#2a200c', '#0a0703'], dusk: ['#2a1426', '#08040a'], arcade: ['#120a24', '#04020a'] }[state.look] || ['#11131f', '#05060a'];
    grad.addColorStop(0, LOOKBG[0]);
    grad.addColorStop(1, LOOKBG[1]);
    b.fillStyle = grad;
    b.fillRect(0, 0, W, H);
    if (state.look === 'space') { let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 260; i++) { b.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.7})`; const z = r() * 1.6 + 0.3; b.fillRect(r() * W, r() * H, z, z); } return; }
    if (state.look === 'lofi') { let sd = 3; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 1800; i++) { b.fillStyle = `rgba(255,220,170,${r() * 0.05})`; b.fillRect(r() * W, r() * H, 1, 1); } }
    const step = 50 * scale;
    if (step > 6) {
      b.fillStyle = 'rgba(255,255,255,0.055)';
      const [x0, y0] = toWorld(0, 0);
      for (let x = Math.ceil(x0 / 50) * 50; sx(x) < W; x += 50) {
        for (let y = Math.ceil(y0 / 50) * 50; sy(y) < H; y += 50) {
          b.fillRect(sx(x) - 0.75, sy(y) - 0.75, 1.5, 1.5);
        }
      }
    }
  }

  /* ---------- world events ---------- */
  const notes = []; // recent notes for the MIDI file: [audio time, midi, inst, vel]
  function snapDelay(time) {
    const sn = world.settings.snap | 0; if (!sn) return 0;
    const div = sn === 1 ? 2 : 4, bps = world.settings.bpm / 60, pos = world.beat - (world.time - time) * bps;
    const q = Math.ceil(pos * div - 0.05) / div, d = (q - pos) / bps;
    return d > 0.004 ? d : 0;
  }
  world.onHit = e => {
    const when = e.time + off + snapDelay(e.time);
    if (sound.running) sound.play(e.midi, e.inst, e.amp, clamp(e.x / 550, -1, 1), when);
    notes.push([when, e.midi, e.inst, e.amp]); if (notes.length > 4000) notes.splice(0, 1000);
    if (fx.length > 220) fx.shift();
    fx.push({ t: e.time, x: e.x, y: e.y, midi: e.midi, amp: e.amp });
    e.ball.nextTint = e.midi; e.ball.nextTintT = e.time;
    if (state.look === 'berserk' && !reduceMotion && !state.minimal) {
      shake = Math.min(14, shake + e.amp * 6);
      if (e.amp > 0.6) flashA = Math.min(0.07, flashA + 0.03);
    }
    if (state.look === 'calm') { glowHue = hueOf(e.midi); glowA = Math.min(0.16, glowA + e.amp * 0.08); }
  };
  world.onBallHit = e => {
    if (sound.running) sound.click(e.amp, clamp(e.x / 550, -1, 1), e.time + off);
    if (fx.length > 220) fx.shift();
    fx.push({ t: e.time, x: e.x, y: e.y, midi: 96, amp: e.amp * 0.4, poof: true });
  };

  /* ---------- scene persistence ---------- */
  function encodeScene() {
    const json = JSON.stringify(world.toJSON());
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const c of bytes) bin += String.fromCharCode(c);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeScene(str) {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  let hashTimer = 0;
  function saveHash() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      try { history.replaceState(null, '', '#m=' + encodeScene()); } catch (_) { /* file:// or sandbox */ }
    }, 300);
  }
  function applyScene(obj, keepBalls) {
    const balls = world.balls;
    world.load(obj);
    if (keepBalls) world.balls = balls;
    syncSettingsUI();
    sound.setTempo(world.settings.bpm);
    applyLook();
    saveHash();
  }
  function applyLook() {
    const m = R.MODES[world.settings.mode] || R.MODES.Classic;
    state.look = m.look;
    const was = document.body.dataset.look;
    document.body.dataset.look = m.look;
    sound.setFx(m.fx);
    if (was !== m.look) buildBackground();
    if (m.look !== 'glitch') hueShift = 0;
  }
  function setMode(name) {
    pushUndo();
    world.applyMode(name);
    sound.setTempo(world.settings.bpm);
    applyLook();
    syncSettingsUI();
    saveHash();
    buildModes();
    toast(`${name}: ${R.MODES[name].blurb}`, 3000);
  }
  function setMinimal(on) {
    state.minimal = on;
    document.body.classList.toggle('minimal', on);
    buildBackground();
    buildModes();
    if (on) { toast('Minimal look. Tap an empty spot to bring the controls back.', 2600); wakeUI(); }
    else document.body.classList.remove('idle');
  }
  let idleTimer = 0;
  function wakeUI() {
    document.body.classList.remove('idle');
    clearTimeout(idleTimer);
    if (state.minimal) idleTimer = setTimeout(() => { if (!document.querySelector('.sheet:not([hidden])')) document.body.classList.add('idle'); }, 2800);
  }
  function pushUndo() {
    undoStack.push(JSON.stringify(world.toJSON()));
    if (undoStack.length > 80) undoStack.shift();
  }
  function undo() {
    const s = undoStack.pop();
    if (!s) { toast('Nothing to undo'); return; }
    applyScene(JSON.parse(s), true);
  }
  function loadPreset(name) {
    pushUndo();
    const tmp = new R.World();
    R.PRESETS[name](tmp);
    applyScene(tmp.toJSON(), false);
  }

  /* ---------- gestures ---------- */
  function hitEndpoint(p) {
    const tol = 24 / scale;
    let best = null, bd = tol;
    for (const l of world.lines) {
      const d1 = Math.hypot(p[0] - l.x1, p[1] - l.y1), d2 = Math.hypot(p[0] - l.x2, p[1] - l.y2);
      if (d1 < bd) { bd = d1; best = [l, 1]; }
      if (d2 < bd) { bd = d2; best = [l, 2]; }
    }
    return best;
  }
  function hitLine(p, px = 16) {
    const tol = px / scale;
    let best = null, bd = tol;
    for (const l of world.lines) {
      const d = distToSeg(p[0], p[1], l);
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  }
  function hitDrip(p) {
    const tol = 30 / scale;
    let best = null, bd = tol;
    for (const d of world.drips) {
      const dd = Math.hypot(p[0] - d.x, p[1] - d.y);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }
  function eraseAt(gs, p) {
    const r = 20 / scale;
    const hitL = world.lines.filter(l => distToSeg(p[0], p[1], l) < r);
    const hitD = world.drips.filter(d => Math.hypot(p[0] - d.x, p[1] - d.y) < r + 8 / scale);
    if (!hitL.length && !hitD.length) return;
    if (!gs.changed) { pushUndo(); gs.changed = true; }
    for (const l of hitL) { world.removeLine(l); fx.push({ t: world.time - lagNow(), x: (l.x1 + l.x2) / 2, y: (l.y1 + l.y2) / 2, midi: world.midiOf(l), amp: 0.6, poof: true }); }
    for (const d of hitD) world.removeDrip(d);
  }
  function lineMidi(len, inst) { return R.midiFor(len, world.settings); }
  function previewTick(gs, len) {
    if (len < 14) return;
    const m = lineMidi(len);
    if (m !== gs.lastMidi) { gs.lastMidi = m; sound.tick(m, gs.inst != null ? gs.inst : state.inst); }
  }

  cv.addEventListener('pointerdown', e => {
    if (!state.started) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    const p = toWorld(e.clientX, e.clientY);
    const gs = { id: e.pointerId, start: p, cur: p, sx: e.clientX, sy: e.clientY, moved: false, changed: false };
    if (state.tool === 'draw') {
      const ep = hitEndpoint(p);
      const ln = ep ? null : hitLine(p);
      if (ep) { gs.mode = 'endpoint'; gs.line = ep[0]; gs.end = ep[1]; gs.inst = ep[0].inst; }
      else if (ln) { gs.mode = 'move'; gs.line = ln; gs.orig = [ln.x1, ln.y1, ln.x2, ln.y2]; gs.inst = ln.inst; }
      else { gs.mode = 'line'; gs.inst = state.inst; }
    } else if (state.tool === 'drip') {
      const d = hitDrip(p);
      if (d) { gs.mode = 'drip-move'; gs.drip = d; gs.orig = [d.x, d.y]; }
      else gs.mode = 'drip-new';
    } else {
      gs.mode = 'erase';
      eraseAt(gs, p);
    }
    gestures.set(e.pointerId, gs);
  });

  cv.addEventListener('pointermove', e => {
    const gs = gestures.get(e.pointerId);
    if (!gs) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const last = evs[evs.length - 1] || e;
    const p = toWorld(last.clientX, last.clientY);
    if (!gs.moved && Math.hypot(last.clientX - gs.sx, last.clientY - gs.sy) > 6) gs.moved = true;
    const prev = gs.cur;
    gs.cur = p;
    if (!gs.moved) return;
    const dx = p[0] - gs.start[0], dy = p[1] - gs.start[1];
    if (gs.mode === 'line') {
      previewTick(gs, Math.hypot(dx, dy));
    } else if (gs.mode === 'endpoint') {
      if (!gs.changed) { pushUndo(); gs.changed = true; }
      const l = gs.line;
      if (gs.end === 1) { l.x1 = p[0]; l.y1 = p[1]; } else { l.x2 = p[0]; l.y2 = p[1]; }
      previewTick(gs, R.lineLength(l));
    } else if (gs.mode === 'move') {
      if (!gs.changed) { pushUndo(); gs.changed = true; }
      const [a, b, c, d] = gs.orig, l = gs.line;
      l.x1 = a + dx; l.y1 = b + dy; l.x2 = c + dx; l.y2 = d + dy;
    } else if (gs.mode === 'drip-move') {
      if (!gs.changed) { pushUndo(); gs.changed = true; }
      gs.drip.x = gs.orig[0] + dx; gs.drip.y = gs.orig[1] + dy;
    } else if (gs.mode === 'erase') {
      const steps = Math.ceil(Math.hypot(p[0] - prev[0], p[1] - prev[1]) / (8 / scale));
      for (let i = 1; i <= steps; i++) eraseAt(gs, [prev[0] + (p[0] - prev[0]) * i / steps, prev[1] + (p[1] - prev[1]) * i / steps]);
    }
  });

  function endGesture(e, cancelled) {
    const gs = gestures.get(e.pointerId);
    if (!gs) return;
    gestures.delete(e.pointerId);
    if (cancelled) return;
    const [x0, y0] = gs.start, [x1, y1] = gs.cur;
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (gs.mode === 'line') {
      if (gs.moved && len * scale >= 12 && len >= 14) {
        pushUndo();
        const l = world.addLine(x0, y0, x1, y1, gs.inst);
        l.hitT = world.time - lagNow(); l.hitAmp = 0.5; l.hitU = 0.5;
        if (state.mirror && Math.abs(x0 + x1) > 20 / scale) {
          const m = world.addLine(-x0, y0, -x1, y1, gs.inst);
          m.hitT = l.hitT; m.hitAmp = 0.5;
        }
        if (sound.running) sound.play(world.midiOf(l), l.inst, 0.45, clamp(x0 / 550, -1, 1), 0);
        firstSteps();
      }
    } else if ((gs.mode === 'endpoint' || gs.mode === 'move') && !gs.moved) {
      const l = gs.line;
      l.hitT = world.time - lagNow(); l.hitAmp = 0.7; l.hitU = 0.5;
      if (sound.running) sound.play(world.midiOf(l), l.inst, 0.6, clamp((l.x1 + l.x2) / 1100, -1, 1), 0);
    } else if (gs.mode === 'drip-move' && !gs.moved) {
      pushUndo();
      const d = gs.drip, list = R.INTERVALS;
      d.every = list[(list.indexOf(d.every) + 1) % list.length];
      d.next = world.nextGridBeat(d.every);
      toast(`This drip now drips every ${INTERVAL_LABEL[d.every]} beat${d.every === 1 || d.every === 0.5 ? '' : 's'}`, 1800);
    } else if (gs.mode === 'drip-new') {
      pushUndo();
      let vx = 0, vy = 0;
      if (gs.moved && len * scale > 14) {
        const sp = Math.min(1700, len * 3.2);
        vx = (x1 - x0) / len * sp; vy = (y1 - y0) / len * sp;
      }
      world.addDrip(x0, y0, vx, vy, state.every);
      firstSteps();
    }
    if (gs.changed || gs.mode === 'line' || gs.mode === 'drip-new' || gs.mode === 'drip-move') saveHash();
  }
  cv.addEventListener('pointerup', e => endGesture(e, false));
  cv.addEventListener('pointercancel', e => endGesture(e, true));
  cv.addEventListener('contextmenu', e => e.preventDefault());

  let stepHints = 0;
  function firstSteps() {
    if (stepHints === 0 && world.lines.length && !world.drips.length) {
      stepHints = 1;
      setTool('drip');
      toast('Now tap above your string to place a drip');
    } else if (stepHints <= 1 && world.drips.length && world.lines.length) {
      stepHints = 2;
    }
  }

  /* ---------- rendering ---------- */
  function drawLine(l, vt, preview) {
    const midi = world.midiOf(l);
    const ex = l.x2 - l.x1, ey = l.y2 - l.y1, L = Math.hypot(ex, ey) || 1;
    const nx = -ey / L, ny = ex / L;
    const age = vt - l.hitT;
    let wob = 0, flash = 0;
    if (age >= 0 && age < 1.8) {
      const env = Math.exp(-age * 3.4);
      flash = Math.exp(-age * 6) * l.hitAmp;
      const fr = (7 + (midi % 24) * 0.45) * (state.look === 'calm' ? 0.45 : state.look === 'berserk' ? 1.4 : 1);
      wob = l.hitAmp * (state.look === 'berserk' ? 26 : 16) * env * Math.sin(2 * Math.PI * fr * age);
    }
    const u = l.hitU;
    const kx = l.x1 + ex * u + nx * wob * 2, ky = l.y1 + ey * u + ny * wob * 2;
    const path = () => {
      g.beginPath();
      g.moveTo(sx(l.x1), sy(l.y1));
      g.quadraticCurveTo(sx(kx), sy(ky), sx(l.x2), sy(l.y2));
    };
    const [w, cap, deco] = INST_STYLE[l.inst] || INST_STYLE[0];
    if (state.minimal) {
      path();
      g.lineCap = 'round';
      g.strokeStyle = `rgba(255,255,255,${0.7 + flash * 0.3})`;
      g.lineWidth = 1.6 + flash * 1.5;
      g.stroke();
      return;
    }
    g.lineCap = cap;
    // glow
    path();
    g.strokeStyle = colorOf(midi, (deco === 'soft' ? 0.24 : 0.16) + flash * 0.4);
    g.lineWidth = w + (deco === 'soft' ? 18 : 10) + flash * 14;
    g.stroke();
    // core
    path();
    g.strokeStyle = colorOf(midi, preview ? 0.7 : 0.95, flash * 30);
    g.lineWidth = w;
    g.stroke();
    if (deco === 'double') { // harp: a second hairline string
      g.save();
      g.translate(nx * 4, ny * 4);
      path();
      g.strokeStyle = colorOf(midi, 0.55, 10);
      g.lineWidth = 1;
      g.stroke();
      g.restore();
    } else if (deco === 'dots' || deco === 'notch') { // music box teeth, woodblock grain
      const n = Math.max(2, Math.floor(L * scale / (deco === 'dots' ? 9 : 14)));
      g.fillStyle = deco === 'dots' ? colorOf(midi, 0.9, 25) : 'rgba(0,0,0,0.45)';
      for (let i = 1; i < n; i++) {
        const k = i / n, x = sx(l.x1 + ex * k), y = sy(l.y1 + ey * k);
        if (deco === 'dots') { g.beginPath(); g.arc(x + nx * 4, y + ny * 4, 1.2, 0, Math.PI * 2); g.fill(); }
        else g.fillRect(x - 1, y - 1, 2, 2);
      }
    } else if (deco === 'tine') {
      g.beginPath(); g.arc(sx(l.x1), sy(l.y1), 5, 0, Math.PI * 2);
      g.fillStyle = colorOf(midi, 0.9, 20); g.fill();
    }
    if (deco === 'ring' || state.tool === 'draw') {
      for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) {
        g.beginPath();
        g.arc(sx(x), sy(y), deco === 'ring' ? 4.5 : 2.6, 0, Math.PI * 2);
        if (deco === 'ring') { g.strokeStyle = colorOf(midi, 0.9, 15); g.lineWidth = 1.6; g.stroke(); }
        else { g.fillStyle = 'rgba(255,255,255,0.55)'; g.fill(); }
      }
    }
    if ((state.labels && !state.minimal) || preview) {
      const mx = sx(l.x1 + ex / 2), my = sy(l.y1 + ey / 2);
      let ox = nx, oy = ny;
      if (oy > 0) { ox = -ox; oy = -oy; } // label above the string
      g.font = `${preview ? 13 : 11}px ui-sans-serif, system-ui, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = `rgba(230,235,255,${preview ? 0.95 : 0.32 + flash * 0.6})`;
      g.fillText(R.noteName(midi), mx + ox * 16, my + oy * 16);
    }
  }

  function drawDrip(d, vt) {
    const x = sx(d.x), y = sy(d.y);
    if (state.minimal) {
      const ph = clamp(1 - (d.next - world.beat) / d.every, 0, 1);
      g.beginPath(); g.arc(x, y, 7, -Math.PI / 2, -Math.PI / 2 + ph * Math.PI * 2);
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.4; g.stroke();
      g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
      return;
    }
    const r = 13;
    const phase = clamp(1 - (d.next - world.beat) / d.every, 0, 1);
    const pulse = vt - d.pulseT;
    if (pulse >= 0 && pulse < 0.5) {
      g.beginPath();
      g.arc(x, y, r + pulse * 50, 0, Math.PI * 2);
      g.strokeStyle = `rgba(255,255,255,${0.35 * (1 - pulse / 0.5)})`;
      g.lineWidth = 2;
      g.stroke();
    }
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(12,14,22,0.9)';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 2;
    g.stroke();
    g.beginPath();
    g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + phase * Math.PI * 2);
    g.strokeStyle = '#ffb347';
    g.lineWidth = 2.6;
    g.stroke();
    g.beginPath();
    g.arc(x, y, 3.2 + (1 - phase) * 0.8, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.font = '10px ui-sans-serif, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillStyle = 'rgba(255,200,130,0.8)';
    g.fillText(INTERVAL_LABEL[d.every], x, y + r + 4);
    if (d.vx || d.vy) arrow(x, y, x + d.vx * 0.09 * scale, y + d.vy * 0.09 * scale, 'rgba(255,179,71,0.6)');
  }

  function arrow(x0, y0, x1, y1, color) {
    const a = Math.atan2(y1 - y0, x1 - x0);
    g.strokeStyle = color; g.lineWidth = 2; g.setLineDash([4, 5]);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x1 - Math.cos(a - 0.45) * 10, y1 - Math.sin(a - 0.45) * 10);
    g.moveTo(x1, y1);
    g.lineTo(x1 - Math.cos(a + 0.45) * 10, y1 - Math.sin(a + 0.45) * 10);
    g.stroke();
  }

  function drawBalls(vt, lag) {
    const r = Math.max(3.2, R.BALL_R * scale);
    for (const b of world.balls) {
      if (b.nextTintT != null && vt >= b.nextTintT) { b.tint = b.nextTint; b.nextTintT = null; }
      const p = world.ballAt(b, lag);
      if (!p) continue;
      const alpha = b.dying ? clamp(1 - b.dying / 0.5, 0, 1) : 1;
      const col = b.tint >= 0 ? (a) => colorOf(b.tint, a, 20) : (a) => `rgba(240,244,255,${a})`;
      // trail from position history
      g.lineCap = 'round';
      let px = sx(p[0]), py = sy(p[1]);
      const trail = state.minimal ? 3 : state.look === 'calm' ? 14 : 7;
      for (let k = 1; k <= trail; k++) {
        const q = world.ballAt(b, lag + k * (state.look === 'calm' ? 0.02 : 0.014));
        if (!q) break;
        const qx = sx(q[0]), qy = sy(q[1]);
        g.beginPath(); g.moveTo(px, py); g.lineTo(qx, qy);
        g.strokeStyle = col(alpha * 0.32 * (1 - k / (trail + 1)));
        g.lineWidth = (state.minimal ? r * 0.6 : r * 2) * (1 - k / (trail + 2));
        g.stroke();
        px = qx; py = qy;
      }
      const x = sx(p[0]), y = sy(p[1]);
      if (state.minimal) { g.beginPath(); g.arc(x, y, r * 0.7, 0, Math.PI * 2); g.fillStyle = `rgba(255,255,255,${alpha})`; g.fill(); continue; }
      g.beginPath(); g.arc(x, y, r * 2.2, 0, Math.PI * 2);
      g.fillStyle = col(alpha * 0.12); g.fill();
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = col(alpha); g.fill();
      g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.38, 0, Math.PI * 2);
      g.fillStyle = `rgba(255,255,255,${alpha * 0.8})`; g.fill();
    }
  }

  function drawFx(vt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = vt - f.t;
      if (age < 0) continue;
      const life = f.poof ? 0.45 : 0.7;
      if (age > life) { fx.splice(i, 1); continue; }
      const k = age / life;
      const x = sx(f.x), y = sy(f.y);
      const rad = 6 + k * (30 + 70 * f.amp) * Math.max(0.6, scale) * (state.look === 'calm' ? 1.6 : 1);
      g.beginPath();
      if (state.look === 'glitch' && !state.minimal) {
        const rot = f.t * 7;
        for (let q = 0; q <= 6; q++) { const an = rot + q * Math.PI / 3; g[q ? 'lineTo' : 'moveTo'](x + Math.cos(an) * rad, y + Math.sin(an) * rad); }
      } else g.arc(x, y, rad, 0, Math.PI * 2);
      g.strokeStyle = colorOf(f.midi, (1 - k) * (f.poof ? 0.5 : 0.75), 20);
      g.lineWidth = 2.5 * (1 - k) + 0.5;
      g.stroke();
      if (!f.poof && age < 0.12) {
        g.beginPath(); g.arc(x, y, 9 * (1 - age / 0.12) + 2, 0, Math.PI * 2);
        g.fillStyle = colorOf(f.midi, 0.9, 30); g.fill();
      }
    }
  }

  function drawGestures() {
    for (const gs of gestures.values()) {
      if (gs.mode === 'line' && gs.moved) {
        const [x0, y0] = gs.start, [x1, y1] = gs.cur;
        if (Math.hypot(x1 - x0, y1 - y0) < 6) continue;
        drawLine({ x1: x0, y1: y0, x2: x1, y2: y1, inst: gs.inst, hitT: -99, hitAmp: 0, hitU: 0.5 }, 0, true);
        if (state.mirror) drawLine({ x1: -x0, y1: y0, x2: -x1, y2: y1, inst: gs.inst, hitT: -99, hitAmp: 0, hitU: 0.5 }, 0, true);
      } else if (gs.mode === 'drip-new') {
        const x = sx(gs.start[0]), y = sy(gs.start[1]);
        g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(255,179,71,0.8)'; g.lineWidth = 2; g.stroke();
        if (gs.moved) arrow(x, y, sx(gs.cur[0]), sy(gs.cur[1]), 'rgba(255,179,71,0.9)');
      } else if (gs.mode === 'erase') {
        g.beginPath(); g.arc(sx(gs.cur[0]), sy(gs.cur[1]), 20, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(255,107,154,0.7)'; g.lineWidth = 1.5; g.stroke();
      }
    }
  }

  function drawCoach(t) {
    if (!state.started) return;
    let msg = '';
    if (!world.lines.length) msg = state.tool === 'draw' ? 'Draw a line anywhere. That is a string.' : 'Pick Draw, then drag to make a string';
    else if (!world.drips.length) msg = state.tool === 'drip' ? 'Tap above a string to place a drip' : 'Pick Drip, then tap above a string';
    if (!msg) return;
    g.font = '600 17px ui-sans-serif, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = `rgba(230,235,255,${0.45 + 0.25 * Math.sin(t * 2.2)})`;
    g.fillText(msg, cx, cy - 40);
  }

  let lastT = 0;
  function render(t) {
    const lag = lagNow();
    const vt = world.time - lag;
    const dt = Math.min(0.1, t - lastT); lastT = t;
    if (state.look === 'glitch' && !state.paused) hueShift = (hueShift + dt * 40) % 360;
    shake *= Math.pow(0.002, dt); flashA *= Math.pow(0.0005, dt); glowA *= Math.pow(0.3, dt);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.globalCompositeOperation = 'source-over';
    if (bg) g.drawImage(bg, 0, 0, W, H);
    if (state.look === 'calm' && !state.minimal) {
      const br = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI / 8); // an 8-second breath
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * (0.35 + 0.15 * br));
      gr.addColorStop(0, `hsla(${glowHue}, 70%, 55%, ${0.05 + 0.04 * br + glowA})`);
      gr.addColorStop(1, 'hsla(0,0%,0%,0)');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    if (shake > 0.3) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    if (state.mirror && state.tool === 'draw' && !state.minimal) {
      g.setLineDash([3, 9]); g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H); g.stroke(); g.setLineDash([]);
    }
    for (const l of world.lines) drawLine(l, vt, false);
    g.globalCompositeOperation = 'lighter';
    drawFx(vt);
    drawBalls(vt, lag);
    g.globalCompositeOperation = 'source-over';
    for (const d of world.drips) drawDrip(d, vt);
    drawGestures();
    drawCoach(t);
    if (flashA > 0.004) { g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = `rgba(255,240,220,${flashA})`; g.fillRect(0, 0, W, H); }
  }

  /* ---------- backing band ---------- */
  // chords for the bar: built on scale degrees, so they always fit the strings
  function chordFor(bar) {
    const sc = R.SCALES[world.settings.scale] || R.SCALES['Major pentatonic'], n = sc.length;
    const prog = n >= 7 ? [0, 5, 3, 4] : n === 6 ? [0, 3, 2, 4] : [0, 3, 1, 4];
    const d0 = prog[bar % 4], at = d => 48 + world.settings.key + 12 * Math.floor(d / n) + sc[d % n];
    return [at(d0), at(d0 + 2), at(d0 + (n >= 7 ? 4 : 3))];
  }
  function backing(b0, b1) {
    const bk = world.settings.backing | 0;
    sound.setDrone(bk === 1 ? 36 + world.settings.key : null);
    if (!bk || bk === 1 || !sound.running) return;
    const spb = 60 / world.settings.bpm;
    for (let h = Math.floor(b0 * 2) + 1; h <= Math.floor(b1 * 2); h++) {
      const beat = h / 2, when = off + world.time - (b1 - beat) * spb, inBar = beat % 4;
      if ((bk === 3 || bk === 4)) {
        if (inBar === 0 || inBar === 2) sound.drum('kick', when, 0.9);
        if (inBar === 2.5 && world.settings.mode === 'Groove') sound.drum('kick', when, 0.6);
        if (inBar === 1 || inBar === 3) sound.drum('snare', when, 0.7);
        sound.drum('hat', when, Number.isInteger(beat) ? 0.7 : 0.45);
      }
      if ((bk === 2 || bk === 4) && inBar === 0) chordFor(Math.floor(beat / 4)).forEach(m => sound.play(m, 7, 0.32, 0, when));
      if ((bk === 2 || bk === 4) && inBar === 0) sound.play(chordFor(Math.floor(beat / 4))[0] - 12, 8, 0.5, 0, when);
    }
  }

  /* ---------- MIDI file of what just played ---------- */
  const GM = [12, 14, 46, 81, 108, 114, 10, 89, 33, 115, 52, 0, 25, 11, 92, 73, 16, 107, 104, 38, 116, -1, 8, 53];
  function midiFile(seconds) {
    const end = sound.now, from = end - seconds, list = notes.filter(n => n[0] >= from && n[0] <= end + 1);
    if (!list.length) return null;
    const tpq = 480, bpm = world.settings.bpm, tick = t => Math.max(0, Math.round((t - list[0][0]) * bpm / 60 * tpq));
    const vlq = n => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
    const trk = ev => { ev.sort((a, b) => a[0] - b[0] || (a[1][0] & 0xf0) - (b[1][0] & 0xf0)); let last = 0; const d = []; ev.forEach(([t, by]) => { d.push(...vlq(t - last), ...by); last = t; }); d.push(0, 0xff, 0x2f, 0); return [0x4d, 0x54, 0x72, 0x6b, (d.length >>> 24) & 255, (d.length >>> 16) & 255, (d.length >>> 8) & 255, d.length & 255, ...d]; };
    const us = Math.round(60e6 / bpm), tracks = [trk([[0, [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255]]])];
    const insts = [...new Set(list.map(n => n[2]))].slice(0, 15);
    insts.forEach((inst, k) => {
      const drum = GM[inst] < 0, ch = drum ? 9 : (k >= 9 ? k + 1 : k), ev = [], name = [...R.INSTRUMENTS[inst]].map(c => c.charCodeAt(0));
      ev.push([0, [0xff, 0x03, name.length, ...name]]);
      if (!drum) ev.push([0, [0xc0 | ch, GM[inst]]]);
      list.filter(n => n[2] === inst).forEach(([t, m, , v]) => {
        let note = m + (inst === 6 || inst === 22 || inst === 14 ? 12 : inst === 8 ? -12 : 0);
        if (drum) { const r = m - 36; note = r < 10 ? 36 : r < 20 ? 38 : r < 30 ? 45 : 42; }
        const vel = Math.max(20, Math.min(127, Math.round(30 + v * 97)));
        ev.push([tick(t), [0x90 | ch, note & 127, vel]]); ev.push([tick(t) + Math.round(tpq / 2), [0x80 | ch, note & 127, 0]]);
      });
      tracks.push(trk(ev));
    });
    const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, tpq >> 8, tpq & 255];
    return new Blob([new Uint8Array([].concat(head, ...tracks))], { type: 'audio/midi' });
  }

  /* ---------- main loop ---------- */
  function frame(now) {
    if (!state.paused) {
      if (sound.running) {
        let dt = sound.now + LOOK - off - world.time;
        if (dt > 0.25) { off += dt - 1 / 60; dt = 1 / 60; } // came back from a hidden tab
        const b0 = world.beat;
        if (dt > 0) world.advance(dt);
        backing(b0, world.beat);
        evolveTick(b0, world.beat);
      } else {
        world.advance(Math.min(0.05, (now - lastPerf) / 1000));
      }
    }
    lastPerf = now;
    render(now / 1000);
    requestAnimationFrame(frame);
  }

  /* ---------- UI wiring ---------- */
  function setTool(t) {
    state.tool = t;
    document.querySelectorAll('.tool').forEach(b => {
      b.classList.toggle('on', b.dataset.tool === t);
      b.setAttribute('aria-checked', b.dataset.tool === t);
    });
    document.body.classList.toggle('tool-erase', t === 'erase');
    buildPalette();
  }
  function buildPalette() {
    const p = $('palette');
    p.innerHTML = '';
    if (state.tool === 'draw') {
      const SIMPLE = [0, 1, 2, 11, 4, 21];
      R.INSTRUMENTS.forEach((name, i) => {
        if (state.simple && !SIMPLE.includes(i) && state.inst !== i) return;
        const b = document.createElement('button');
        b.className = 'swatch' + (state.inst === i ? ' on' : '');
        b.innerHTML = `<i style="background:${INST_COLORS[i]}"></i><span>${name}</span>`;
        b.setAttribute('aria-label', `Instrument: ${name}`);
        b.onclick = () => { if (i === 23 && !sound.userBuf) { openSheet('sheetStudio'); studioOpen(); return toast('Record your sound first, then draw with it.'); } state.inst = i; buildPalette(); if (sound.running) sound.tick(62 + world.settings.key, i); };
        p.appendChild(b);
      });
      const mb = document.createElement('button');
      mb.className = 'swatch mirror' + (state.mirror ? ' on' : '');
      mb.innerHTML = '<span>Mirror</span>';
      mb.setAttribute('aria-label', 'Mirror drawing');
      mb.onclick = () => setMirror(!state.mirror);
      p.appendChild(mb);
      const all = document.createElement('button');
      all.className = 'swatch all'; all.innerHTML = '<span>All instruments</span>';
      all.setAttribute('aria-label', 'See all instruments'); all.onclick = openInstruments;
      p.insertBefore(all, p.firstChild);
      const on = p.querySelector('.swatch.on');
      if (on) { const r = on.offsetLeft - p.offsetLeft, w = on.offsetWidth; if (r < p.scrollLeft || r + w > p.scrollLeft + p.clientWidth) p.scrollLeft = r - p.clientWidth / 2 + w / 2; }
    } else if (state.tool === 'drip') {
      const lab = document.createElement('span');
      lab.className = 'swatch'; lab.style.pointerEvents = 'none'; lab.textContent = 'Every';
      p.appendChild(lab);
      R.INTERVALS.forEach(v => {
        const b = document.createElement('button');
        b.className = 'swatch' + (state.every === v ? ' on' : '');
        b.textContent = INTERVAL_LABEL[v];
        b.setAttribute('aria-label', `New drips drip every ${INTERVAL_LABEL[v]} beats`);
        b.onclick = () => { state.every = v; buildPalette(); };
        p.appendChild(b);
      });
    } else {
      const lab = document.createElement('span');
      lab.className = 'swatch'; lab.textContent = 'Swipe over strings and drips';
      p.appendChild(lab);
    }
  }
  document.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

  // the instrument strip scrolls sideways: wheel, trackpad, mouse drag and arrow buttons all move it
  const pal = $('palette'), palL = $('palL'), palR = $('palR');
  function palArrows() {
    const max = pal.scrollWidth - pal.clientWidth;
    palL.hidden = !(max > 4 && pal.scrollLeft > 4);
    palR.hidden = !(max > 4 && pal.scrollLeft < max - 4);
  }
  pal.addEventListener('scroll', palArrows, { passive: true });
  addEventListener('resize', palArrows);
  pal.addEventListener('wheel', e => {
    if (pal.scrollWidth <= pal.clientWidth) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    pal.scrollLeft += d * (e.deltaMode === 1 ? 32 : 1); e.preventDefault();
  }, { passive: false });
  const palBy = dir => pal.scrollBy({ left: dir * Math.max(160, pal.clientWidth * .7), behavior: 'smooth' });
  palL.onclick = () => palBy(-1); palR.onclick = () => palBy(1);
  let pdrag = null;
  pal.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) pdrag = { x: e.clientX, s: pal.scrollLeft, moved: false }; });
  addEventListener('pointermove', e => { if (!pdrag) return; const dx = e.clientX - pdrag.x; if (Math.abs(dx) > 5) pdrag.moved = true; if (pdrag.moved) pal.scrollLeft = pdrag.s - dx; });
  let pdragEnd = 0;
  addEventListener('pointerup', () => { if (pdrag && pdrag.moved) pdragEnd = performance.now(); pdrag = null; });
  pal.addEventListener('click', ev => { if (performance.now() - pdragEnd < 80) { ev.stopPropagation(); ev.preventDefault(); } }, { capture: true });
  new MutationObserver(() => requestAnimationFrame(palArrows)).observe(pal, { childList: true });
  setTimeout(palArrows, 300);

  const INST_GROUPS = [['Melodic', ['Marimba', 'Bell', 'Harp', 'Kalimba', 'Steel pan', 'Music box', 'Piano', 'Guitar', 'Vibes', 'Glass', 'Celesta', 'Koto', 'Sitar']], ['Long notes', ['Synth', 'Pad', 'Choir', 'Flute', 'Organ', 'Bass']], ['Drums', ['Woodblock', '808', 'Hand drum', 'Drum kit']], ['Yours', ['Your sound']]];
  function openInstruments() {
    const g = $('instGrid'); g.innerHTML = ''; const used = new Set();
    const add = i => { const b = document.createElement('button'); b.className = state.inst === i ? 'on' : ''; b.innerHTML = `<i style="background:${INST_COLORS[i]}"></i><span>${R.INSTRUMENTS[i]}</span>`; b.onclick = () => { state.inst = i; if (state.tool !== 'draw') setTool('draw'); else buildPalette(); closeSheets(); if (sound.running) sound.tick(62 + world.settings.key, i); }; g.appendChild(b); used.add(i); };
    INST_GROUPS.forEach(([name, list]) => { const h = document.createElement('h3'); h.textContent = name; g.appendChild(h); list.forEach(n => { const i = R.INSTRUMENTS.indexOf(n); if (i >= 0) add(i); }); });
    const rest = R.INSTRUMENTS.map((_, i) => i).filter(i => !used.has(i)); if (rest.length) { const h = document.createElement('h3'); h.textContent = 'More'; g.appendChild(h); rest.forEach(add); }
    openSheet('sheetInst');
  }

  function setPaused(p) {
    state.paused = p;
    document.body.classList.toggle('paused', p);
    $('btnPlay').setAttribute('aria-label', p ? 'Play' : 'Pause');
    if (!p && sound.running) off = sound.now + LOOK - world.time;
  }
  $('btnPlay').onclick = () => setPaused(!state.paused);
  $('btnUndo').onclick = undo;
  $('btnClear').onclick = () => {
    if (!world.lines.length && !world.drips.length) return;
    pushUndo();
    world.clear();
    stepHints = 0;
    setTool('draw');
    saveHash();
    toast('Cleared. Undo brings it back.');
  };

  // sheets
  function openSheet(id) {
    document.querySelectorAll('.sheet').forEach(s => { s.hidden = s.id !== id; });
  }
  function closeSheets() { document.querySelectorAll('.sheet').forEach(s => { s.hidden = true; }); }
  document.querySelectorAll('.sheet').forEach(s => {
    s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-close]')) closeSheets(); });
  });
  $('btnSettings').onclick = () => openSheet('sheetSettings');
  $('btnHelp').onclick = () => openSheet('sheetHelp');
  $('btnMachines').onclick = () => { buildModes(); buildMachines(); openSheet('sheetMachines'); };

  // settings
  const selScale = $('selScale'), selKey = $('selKey');
  Object.keys(R.SCALES).forEach(n => selScale.add(new Option(n, n)));
  R.KEYS.forEach((k, i) => selKey.add(new Option(k, i)));
  function syncSettingsUI() {
    const s = world.settings;
    selScale.value = s.scale; selKey.value = s.key;
    $('rngBpm').value = s.bpm; $('valBpm').textContent = s.bpm + ' bpm';
    $('rngGrav').value = s.gravity; $('valGrav').textContent = s.gravity === 0 ? 'off (space!)' : Math.round(s.gravity / 11) + '%';
    $('rngBounce').value = Math.round(s.bounce * 100); $('valBounce').textContent = Math.round(s.bounce * 100) + '%';
    $('chipScale').innerHTML = `${s.mode}<span class="ks"> · ${R.KEYS[s.key]} ${s.scale}</span>`;
    $('chkCollide').checked = !!s.collide;
    $('rngJitter').value = Math.round(s.jitter * 100); $('valJitter').textContent = s.jitter ? Math.round(s.jitter * 100) + '%' : 'off';
    $('rngBurst').value = s.burst; $('valBurst').textContent = s.burst;
    $('chkMirror').checked = state.mirror;
    $('chkMinimal').checked = state.minimal;
    $('selBacking').value = s.backing | 0; $('selSnap').value = s.snap | 0;
  }
  let settingsUndoArmed = true;
  function settingsChanged() {
    if (settingsUndoArmed) { pushUndo(); settingsUndoArmed = false; setTimeout(() => { settingsUndoArmed = true; }, 1200); }
    syncSettingsUI();
    saveHash();
  }
  selScale.onchange = () => { world.settings.scale = selScale.value; settingsChanged(); };
  selKey.onchange = () => { world.settings.key = +selKey.value; settingsChanged(); };
  $('rngBpm').oninput = e => { world.settings.bpm = +e.target.value; sound.setTempo(world.settings.bpm); settingsChanged(); };
  $('rngGrav').oninput = e => { world.settings.gravity = +e.target.value; settingsChanged(); };
  $('rngBounce').oninput = e => { world.settings.bounce = +e.target.value / 100; settingsChanged(); };
  $('rngVol').value = 80; $('valVol').textContent = '80%';
  $('rngVol').oninput = e => {
    const v = +e.target.value; $('valVol').textContent = v + '%';
    if (sound.out) sound.out.gain.setTargetAtTime(Math.pow(v / 100, 1.5) * 1.12, sound.now, 0.05);
  };
  $('chkLabels').onchange = e => { state.labels = e.target.checked; };
  $('chkCollide').onchange = e => { world.settings.collide = e.target.checked; settingsChanged(); };
  $('rngJitter').oninput = e => { world.settings.jitter = +e.target.value / 100; settingsChanged(); };
  $('rngBurst').oninput = e => { world.settings.burst = +e.target.value; settingsChanged(); };
  $('selBacking').onchange = e => { world.settings.backing = +e.target.value; settingsChanged(); };
  $('selSnap').onchange = e => { world.settings.snap = +e.target.value; settingsChanged(); };
  $('btnMidi').onclick = () => {
    const b = midiFile(60);
    if (!b) { toast('Nothing has played yet. Let it run for a bit first.'); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'rico-' + Date.now() + '.mid'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
    toast('Saved the last minute as a MIDI file, one track per instrument.', 3200);
  };
  $('chkMirror').onchange = e => setMirror(e.target.checked);
  $('chkMinimal').onchange = e => setMinimal(e.target.checked);
  $('btnMinimal').onclick = () => setMinimal(!state.minimal);
  function setMirror(on) {
    state.mirror = on;
    $('chkMirror').checked = on;
    if (state.tool === 'draw') buildPalette();
    toast(on ? 'Mirror on: every string gets a twin on the other side.' : 'Mirror off', 1800);
  }
  // keep the screen awake while it plays
  let wakeLock = null;
  async function keepAwake() {
    if (!state.awake || !state.started || !('wakeLock' in navigator) || document.hidden) return;
    try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch (_) {}
  }
  $('chkAwake').onchange = e => {
    state.awake = e.target.checked;
    if (state.awake) keepAwake(); else if (wakeLock) { wakeLock.release(); wakeLock = null; }
  };
  $('btnFull').onclick = () => {
    const d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else if (el.requestFullscreen || el.webkitRequestFullscreen) (el.requestFullscreen || el.webkitRequestFullscreen).call(el).catch?.(() => {});
    else toast('This browser cannot go full screen. Adding it to the home screen works too.');
    closeSheets();
  };

  // machines gallery
  const MACHINE_INFO = {
    'Bouncing choir': 'Five drips, five trampolines. Each ball bounces faster and faster.',
    'Harp well': 'Balls thrown down a well of strings play a falling glissando.',
    'Polyrhythm funnels': 'Three funnels at three tempos lock into one pattern.',
    'Staircase': 'Two balls tumble down the same stairs at different speeds: a canon.',
    'Zen garden': 'Meditation mode. Slow, wide and soft, with long echoes.',
    'Pachinko': 'Chaos mode. Balls spray through rows of pegs and knock into each other.',
    'Meltdown': 'Berserk mode. Three balls a beat into a bowl. Hold on to something.',
    'Lo-fi beat': 'Lo-fi mode. Dusty piano and vibes over an 808, with a beat playing along.',
    'Drum circle': 'Drum kit strings: long ones kick, middling ones snap, short ones tick.',
    'Raga evening': 'Raga mode. Sitar and koto over a drone, in the evening raga Yaman.',
    'Gamelan court': 'Gamelan mode. Rows of bronze bells and vibes over a deep drum.',
    'Wind chimes': 'Space mode. Glass and celesta chimes in near-zero gravity.',
    'Rain on tin roofs': 'Rain mode. A shower on staggered sloping roofs.',
    'Arpeggiator': 'A rising stair of piano strings, snapped to the beat, with chords.',
    'Underwater cave': 'Underwater mode. An arch of choir and glass, heard through water.',
    'Pinball': 'Arcade mode. Bumpers, flippers and crunchy 8-bit sound.',
    'Pop machine': 'Groove mode. Piano, guitar and bass over a beat and chords.',
    'Random machine': 'I invent 30 machines, listen to each one silently, and keep the best.',
    'Empty canvas': 'Just you and gravity.',
  };
  function thumb(canvas, name) {
    const c = canvas.getContext('2d'), S = 160;
    canvas.width = S * 2; canvas.height = S * 2;
    c.scale(2, 2);
    c.fillStyle = '#0b0d15'; c.fillRect(0, 0, S, S);
    const tx = x => S / 2 + x * S / 1080, ty = y => S / 2 + y * S / 1080;
    if (name === 'Empty canvas') {
      c.setLineDash([4, 6]); c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2;
      c.strokeRect(28, 28, S - 56, S - 56);
      c.font = '40px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillText('+', S / 2, S / 2);
      return;
    }
    if (name === 'Random machine') {
      c.font = '64px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffb347'; c.fillText('?', S / 2, S / 2);
      return;
    }
    const w = new R.World();
    R.PRESETS[name](w);
    c.lineCap = 'round';
    for (const l of w.lines) {
      c.strokeStyle = colorOf(w.midiOf(l));
      c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(tx(l.x1), ty(l.y1)); c.lineTo(tx(l.x2), ty(l.y2)); c.stroke();
    }
    for (const d of w.drips) {
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(tx(d.x), ty(d.y), 3, 0, Math.PI * 2); c.fill();
    }
  }
  const MODE_ICON = { Classic: '◐', Meditation: '◯', Chaos: '✳', Berserk: '⚡', 'Lo-fi': '☕', Space: '✦', Underwater: '≈', Rain: '☂', Gamelan: '◎', Raga: '❋', Arcade: '▣', Groove: '♫' };
  function buildModes() {
    const list = $('modeList');
    if (!list) return;
    list.innerHTML = '';
    for (const name of Object.keys(R.MODES)) {
      const b = document.createElement('button');
      b.className = 'mode' + (world.settings.mode === name ? ' on' : '');
      b.dataset.look = R.MODES[name].look;
      b.innerHTML = `<i>${MODE_ICON[name] || '•'}</i><b>${name}</b><small>${R.MODES[name].blurb}</small>`;
      b.onclick = () => { setMode(name); closeSheets(); };
      list.appendChild(b);
    }
    const mb = document.createElement('button');
    mb.className = 'mode' + (state.minimal ? ' on' : '');
    mb.dataset.look = 'minimal';
    mb.innerHTML = `<i>—</i><b>Minimal</b><small>White lines on black, no labels. The controls fade away until you tap.</small>`;
    mb.onclick = () => { setMinimal(!state.minimal); closeSheets(); };
    list.appendChild(mb);
  }
  let machinesBuilt = false;
  function buildMachines() {
    if (machinesBuilt) return;
    machinesBuilt = true;
    const list = $('machineList');
    for (const name of Object.keys(R.PRESETS)) {
      const b = document.createElement('button');
      b.className = 'machine';
      const c = document.createElement('canvas');
      thumb(c, name);
      const d = document.createElement('div');
      d.innerHTML = `<b>${name}</b><small>${MACHINE_INFO[name] || ''}</small>`;
      b.append(c, d);
      b.onclick = () => {
        loadPreset(name);
        closeSheets();
        if (name === 'Empty canvas') { stepHints = 0; setTool('draw'); }
        toast(name === 'Random machine' ? `A new machine in ${R.KEYS[world.settings.key]} ${world.settings.scale}` : name, 2200);
      };
      list.appendChild(b);
    }
  }

  // share
  $('btnShare').onclick = async () => {
    clearTimeout(hashTimer);
    try { history.replaceState(null, '', '#m=' + encodeScene()); } catch (_) {}
    const url = location.href;
    if (navigator.share) {
      try { await navigator.share({ title: 'Ricochet', text: 'I built a music machine. Have a listen:', url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('Link copied. It holds your whole machine.'); }
    catch (_) { window.prompt('Copy this link', url); }
  };

  // record
  let stopRec = null, recStart = 0, recTimer = 0;
  $('btnRecord').onclick = async () => {
    const btn = $('btnRecord');
    if (!stopRec) {
      if (!sound.running) { toast('Start the sound first'); return; }
      stopRec = sound.record();
      if (!stopRec) { toast('This browser cannot record audio'); return; }
      recStart = performance.now();
      btn.classList.add('on');
      const tick = () => {
        const s = Math.floor((performance.now() - recStart) / 1000);
        $('recTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      };
      tick(); recTimer = setInterval(tick, 500);
      toast('Recording. Tap the red button again to save.', 2400);
    } else {
      const stop = stopRec; stopRec = null;
      clearInterval(recTimer);
      btn.classList.remove('on');
      const blob = await stop();
      const ext = /mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
      const a = document.createElement('a');
      const d = new Date();
      a.href = URL.createObjectURL(blob);
      a.download = `ricochet-${d.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      toast('Saved your recording');
    }
  };

  // keyboard
  window.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('select,input')) return;
    if (!state.started) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(false); } return; }
    if (e.key === 'Escape') closeSheets();
    if ((e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (e.key === 'd' || e.key === 'D') setTool('draw');
    else if (e.key === 'r' || e.key === 'R') setTool('drip');
    else if (e.key === 'e' || e.key === 'E') setTool('erase');
    else if (e.key === ' ') { e.preventDefault(); setPaused(!state.paused); }
    else if (e.key === 'm' || e.key === 'M') { const ks = Object.keys(R.MODES); setMode(ks[(ks.indexOf(world.settings.mode) + 1) % ks.length]); }
    else if (e.key === 'n' || e.key === 'N') setMinimal(!state.minimal);
    else if (e.key === 'f' || e.key === 'F') setMirror(!state.mirror);
    else if (/^[1-9]$/.test(e.key)) { state.inst = +e.key - 1; setTool('draw'); }
  });

  /* ---------- start ---------- */
  function start(blank) {
    if (state.started) return;
    state.started = true;
    sound.start();
    sound.setTempo(world.settings.bpm);
    $('rngVol').dispatchEvent(new Event('input'));
    off = sound.now + LOOK - world.time;
    applyLook();
    keepAwake();
    if (blank) { world.clear(); world.settings = R.defaultSettings(); syncSettingsUI(); saveHash(); }
    $('splash').classList.add('gone');
    setTimeout(() => { $('splash').hidden = true; }, 700);
    if (!blank) setTimeout(() => toast('Every bounce is a note. Draw your own strings: shorter ones sing higher.', 4200), 900);
  }
  $('btnStart').onclick = () => start(false);
  $('btnBlank').onclick = () => start(true);

  const title = $('title');
  'RICOCHET'.split('').forEach((ch, i) => {
    const s = document.createElement('span');
    s.textContent = ch;
    s.style.animationDelay = `${i * 0.09}s`;
    s.style.color = `hsl(${30 + i * 28}, 95%, 66%)`;
    title.appendChild(s);
  });

  // initial scene: shared link, or the demo
  let loaded = false;
  const m = location.hash.match(/^#m=([A-Za-z0-9_-]+)/);
  if (m) {
    try { loaded = world.load(decodeScene(m[1])); } catch (_) { loaded = false; }
    if (loaded) $('btnStart').textContent = 'Tap to hear this machine';
  }
  if (!loaded) R.PRESETS['Bouncing choir'](world);

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && sound.ctx && sound.ctx.state !== 'running') sound.ctx.resume();
    if (!document.hidden && !wakeLock) keepAwake();
  });
  setTool('draw');
  syncSettingsUI();
  resize();
  requestAnimationFrame(frame);

  // for tests
  ['pointermove', 'pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, e => {
    if (!state.minimal) return;
    if (ev === 'pointermove' && e.pointerType !== 'mouse') return;
    if (ev === 'pointerdown' && document.body.classList.contains('idle') && e.target === cv) {
      e.stopPropagation(); e.preventDefault(); // the first tap only brings the controls back
    }
    wakeUI();
  }, true));
  document.body.dataset.look = state.look;
  /* ---------- studio: evolve, photo into a machine, your own sound, tilt, mixer ---------- */
  state.simple = localStorage.getItem('rico.simple') === '1';
  document.body.classList.toggle('simple', state.simple);
  $('chkSimple').checked = state.simple;
  $('chkSimple').onchange = () => { state.simple = $('chkSimple').checked; localStorage.setItem('rico.simple', state.simple ? '1' : '0'); document.body.classList.toggle('simple', state.simple); buildPalette(); };
  $('btnStudio').onclick = () => { openSheet('sheetStudio'); studioOpen(); };
  function studioOpen() { buildMixer(); $('yoursInfo').textContent = sound.userBuf ? `Recorded: ${sound.userBuf.duration.toFixed(1)} s, heard as ${R.noteName ? R.noteName(sound.userRoot || 60) : ''}. It is the last instrument in the list.` : ''; }
  // evolve: every few bars, change one thing
  state.evolve = false; state.evolveBars = 2;
  $('chkEvolve').onchange = () => { state.evolve = $('chkEvolve').checked; if (state.evolve && !world.lines.length) loadPreset(Object.keys(R.PRESETS)[0]); toast(state.evolve ? 'The machine will change a little every ' + (state.evolveBars === 1 ? 'bar' : state.evolveBars + ' bars') + '.' : 'Evolving stopped.'); };
  $('selEvolve').onchange = () => { state.evolveBars = +$('selEvolve').value; };
  function evolveTick(b0, b1) {
    if (!state.evolve || !world.lines.length) return; const span = 4 * state.evolveBars;
    if (Math.floor(b1 / span) > Math.floor(b0 / span)) mutate();
  }
  function mutate() {
    const r = world.rand(), L = world.lines, l = L[Math.floor(world.rand() * L.length)];
    if (r < .4 && l) { // tilt a string about its middle, keeping its length and so its note
      const cx0 = (l.x1 + l.x2) / 2, cy0 = (l.y1 + l.y2) / 2, a = (world.rand() - .5) * .5, c = Math.cos(a), sn = Math.sin(a);
      const rot = (x, y) => [cx0 + (x - cx0) * c - (y - cy0) * sn, cy0 + (x - cx0) * sn + (y - cy0) * c];
      [l.x1, l.y1] = rot(l.x1, l.y1); [l.x2, l.y2] = rot(l.x2, l.y2); l.hitT = world.time; l.hitAmp = .6;
    } else if (r < .6 && l) { // a new instrument for one string, from those already in the machine or a neighbour
      const used = [...new Set(L.map(x => x.inst))], pool = used.length > 1 && world.rand() < .6 ? used : [0, 1, 2, 4, 5, 6, 11, 12, 13, 14, 17, 22];
      l.inst = pool[Math.floor(world.rand() * pool.length)]; l.hitT = world.time; l.hitAmp = 1;
    } else if (r < .8 && world.drips.length) { // slide a drip sideways
      const d = world.drips[Math.floor(world.rand() * world.drips.length)], B = world.bounds; d.x = Math.max(B.minX + 30, Math.min(B.maxX - 30, d.x + (world.rand() - .5) * 120)); d.pulseT = world.time;
    } else if (l) { // stretch or shrink a string by a step of the scale
      const k = world.rand() < .5 ? .89 : 1.12, cx0 = (l.x1 + l.x2) / 2, cy0 = (l.y1 + l.y2) / 2;
      l.x1 = cx0 + (l.x1 - cx0) * k; l.y1 = cy0 + (l.y1 - cy0) * k; l.x2 = cx0 + (l.x2 - cx0) * k; l.y2 = cy0 + (l.y2 - cy0) * k; l.hitT = world.time; l.hitAmp = .8;
    }
  }
  // photo into a machine: strong straight edges become strings
  $('btnPhoto').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { if (i.files[0]) photoMachine(i.files[0]); }; i.click(); };
  async function photoMachine(file) {
    let img; try { img = await createImageBitmap(file); } catch (e) { return toast('Could not open that picture.'); }
    const segs = edgesToSegments(img); if (!segs.length) return toast('No clear edges found. Try a photo with strong lines.');
    pushUndo(); world.clear(); const B = world.bounds, W = B.maxX - B.minX, H = B.maxY - B.minY, k = Math.min(W * .86 / segs.w, H * .78 / segs.h);
    const ox = (B.minX + B.maxX) / 2 - segs.w * k / 2, oy = (B.minY + B.maxY) / 2 - segs.h * k / 2 + H * .05;
    const insts = [state.inst, 0, 1, 2, 11, 4, 13]; segs.list.forEach((sg, n) => world.addLine(ox + sg[0] * k, oy + sg[1] * k, ox + sg[2] * k, oy + sg[3] * k, insts[n % 3 === 0 ? 0 : (n % insts.length)]));
    const tops = world.lines.slice().sort((a, b) => Math.min(a.y1, a.y2) - Math.min(b.y1, b.y2));
    const used = []; tops.forEach(l => { const x = (l.x1 + l.x2) / 2; if (used.length < 4 && used.every(u => Math.abs(u - x) > W * .12)) { used.push(x); world.addDrip(x, B.minY + H * .06, 0, 0, [1, 2, 1.5, 3][used.length - 1]); } });
    closeSheets(); start(); saveHash(); toast(`${segs.list.length} strings from your photo.`);
  }
  function edgesToSegments(img) {
    const S = 140, sc = S / Math.max(img.width, img.height), w = Math.round(img.width * sc), h = Math.round(img.height * sc);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
    const px = x.getImageData(0, 0, w, h).data, gray = new Float32Array(w * h); for (let i = 0; i < w * h; i++) gray[i] = .3 * px[i * 4] + .59 * px[i * 4 + 1] + .11 * px[i * 4 + 2];
    const mag = new Float32Array(w * h); for (let yy = 1; yy < h - 1; yy++) for (let xx = 1; xx < w - 1; xx++) { const i = yy * w + xx, gx = gray[i + 1 - w] + 2 * gray[i + 1] + gray[i + 1 + w] - gray[i - 1 - w] - 2 * gray[i - 1] - gray[i - 1 + w], gy = gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1]; mag[i] = Math.hypot(gx, gy); }
    const sorted = Array.from(mag).sort((a, b) => b - a), thr = Math.max(40, sorted[Math.floor(sorted.length * .1)]);
    const pts = []; for (let i = 0; i < w * h; i++) if (mag[i] >= thr) pts.push([i % w, Math.floor(i / w)]);
    const NT = 60, diag = Math.hypot(w, h), NR = Math.ceil(diag) * 2, acc = new Int32Array(NT * NR);
    const cs = [], sn = []; for (let t = 0; t < NT; t++) { const a = t * Math.PI / NT; cs.push(Math.cos(a)); sn.push(Math.sin(a)); }
    pts.forEach(([a, b]) => { for (let t = 0; t < NT; t++) acc[t * NR + Math.round(a * cs[t] + b * sn[t] + diag)]++; });
    const edge = new Uint8Array(w * h); pts.forEach(([a, b]) => edge[b * w + a] = 1);
    const list = [], idx = [...acc.keys()].filter(i => acc[i] > 12).sort((a, b) => acc[b] - acc[a]);
    for (const i of idx) {
      if (list.length >= 16) break;
      const t = Math.floor(i / NR), r = i % NR - diag, ang = t * Math.PI / NT; // normal angle
      const lineAng = ang + Math.PI / 2; if (Math.abs(Math.cos(lineAng)) < .35) continue; // skip steep lines: balls slide off them
      // walk along the line and keep the longest run of edge pixels
      const dx = -sn[t], dy = cs[t], x0 = r * cs[t], y0 = r * sn[t]; let best = null, run = null, gap = 0;
      for (let s = -diag; s <= diag; s += .5) { const xx = Math.round(x0 + dx * s), yy = Math.round(y0 + dy * s); const on = xx >= 0 && yy >= 0 && xx < w && yy < h && (edge[yy * w + xx] || (xx + 1 < w && edge[yy * w + xx + 1]) || (yy + 1 < h && edge[(yy + 1) * w + xx])); if (on) { if (!run) run = [s, s]; run[1] = s; gap = 0; } else if (run && ++gap > 6) { if (!best || run[1] - run[0] > best[1] - best[0]) best = run; run = null; gap = 0; } }
      if (run && (!best || run[1] - run[0] > best[1] - best[0])) best = run;
      if (!best || best[1] - best[0] < S * .12) continue;
      const sg = [x0 + dx * best[0], y0 + dy * best[0], x0 + dx * best[1], y0 + dy * best[1]];
      const mx = (sg[0] + sg[2]) / 2, my = (sg[1] + sg[3]) / 2;
      const segD = (o, px, py) => { const ex = o[2] - o[0], ey = o[3] - o[1], L2 = ex * ex + ey * ey || 1, u = Math.max(0, Math.min(1, ((px - o[0]) * ex + (py - o[1]) * ey) / L2)); return Math.hypot(o[0] + ex * u - px, o[1] + ey * u - py); };
      const angOf = o => Math.atan2(o[3] - o[1], o[2] - o[0]), a1 = angOf(sg);
      if (list.some(o => { let da = Math.abs(angOf(o) - a1) % Math.PI; da = Math.min(da, Math.PI - da); return da < .3 && (segD(o, mx, my) < S * .06 || segD(o, sg[0], sg[1]) < S * .05 || segD(o, sg[2], sg[3]) < S * .05); })) continue;
      list.push(sg.map(v => Math.round(v * 10) / 10));
      // use up the edge pixels this string came from, so the next ones come from elsewhere
      for (let q = best[0]; q <= best[1]; q += .5) { const xx = Math.round(x0 + dx * q), yy = Math.round(y0 + dy * q); for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) { const X2 = xx + ox, Y2 = yy + oy; if (X2 >= 0 && Y2 >= 0 && X2 < w && Y2 < h) edge[Y2 * w + X2] = 0; } }
    }
    return { list, w, h };
  }
  // your own sound: a second from the microphone, trimmed and tuned
  $('btnYours').onclick = recordYours;
  async function recordYours() {
    if (!sound.running) start();
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); } catch (e) { return toast('The microphone is blocked, so a sound can\'t be recorded.'); }
    const ctx = sound.ctx, src = ctx.createMediaStreamSource(stream), sp = ctx.createScriptProcessor(2048, 1, 1), mute = ctx.createGain(); mute.gain.value = 0; const chunks = [];
    sp.onaudioprocess = e => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); src.connect(sp); sp.connect(mute); mute.connect(ctx.destination);
    $('btnYours').textContent = 'Listening… make your sound'; await new Promise(r => setTimeout(r, 2000));
    src.disconnect(); sp.disconnect(); stream.getTracks().forEach(t => t.stop()); $('btnYours').textContent = 'Record it again';
    const n = chunks.reduce((a, c) => a + c.length, 0), x = new Float32Array(n); let o = 0; chunks.forEach(c => { x.set(c, o); o += c.length; });
    const res = useSample(x, ctx.sampleRate); if (!res) return toast('That was too quiet. Try again, closer to the phone.');
    toast('Your sound is ready. Draw strings with it.'); state.inst = 23; buildPalette(); studioOpen(); sound.tick(62 + world.settings.key, 23);
  }
  function useSample(x, sr) {
    let peak = 0, pi = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > peak) { peak = Math.abs(x[i]); pi = i; }
    if (peak < .02) return false;
    let a = pi; while (a > 0 && Math.abs(x[a]) > peak * .05) a -= 64; a = Math.max(0, a - 256);
    let b = Math.min(x.length, a + Math.round(sr * 1.2)); const len = b - a, buf = sound.ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) { const fade = Math.min(1, i / 64, (len - i) / (sr * .15)); d[i] = x[a + i] / peak * .9 * fade; }
    // the pitch it was recorded at, by autocorrelation; unclear sounds count as middle C
    const N = Math.min(4096, len - 1), lo = Math.floor(sr / 1000), hi = Math.floor(sr / 70); let best = 0, bl = 0;
    for (let lag = lo; lag < hi && lag < N / 2; lag++) { let s = 0, e1 = 0, e2 = 0; for (let i = 0; i < N - lag; i++) { s += d[i] * d[i + lag]; e1 += d[i] * d[i]; e2 += d[i + lag] * d[i + lag]; } const c = s / Math.sqrt(e1 * e2 || 1); if (c > best) { best = c; bl = lag; } }
    sound.userBuf = buf; sound.userRoot = best > .6 && bl ? Math.round(69 + 12 * Math.log2(sr / bl / 440)) : 60;
    return true;
  }
  // tilt steers gravity
  function onTilt(e) { if (e.beta == null) return; const gx = Math.sin((e.gamma || 0) * Math.PI / 180), gy = Math.sin((e.beta || 0) * Math.PI / 180), m = Math.hypot(gx, gy); if (m < .12) { world.tilt = [world.tilt[0] * .98, world.tilt[1] * .98]; return; } const k = Math.min(1, m * 1.6); world.tilt = [gx / m * k, gy / m * k]; }
  $('chkTilt').onchange = async () => {
    if ($('chkTilt').checked) {
      if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') { $('chkTilt').checked = false; return toast('Motion access is needed to steer with tilt.'); } } catch (e) { $('chkTilt').checked = false; return; } }
      addEventListener('deviceorientation', onTilt); toast('Tilt the phone to steer the balls.');
    } else { removeEventListener('deviceorientation', onTilt); world.tilt = [0, 1]; }
  };
  // mixer
  sound.instGain = sound.instGain || {};
  function buildMixer() {
    const m = $('mixer'); m.innerHTML = ''; const used = [...new Set(world.lines.map(l => l.inst))].sort((a, b) => a - b);
    if (!used.length) { m.innerHTML = '<p class="fine">Draw some strings first.</p>'; return; }
    used.forEach(i => {
      const row = document.createElement('div'), g0 = sound.instGain[i] == null ? 1 : sound.instGain[i]; row.className = 'mixrow' + (g0 === 0 ? ' off' : '');
      row.innerHTML = `<button><i style="background:${INST_COLORS[i]}"></i>${R.INSTRUMENTS[i]}</button><input type="range" min="0" max="150" value="${Math.round((g0 || row.dataset.k || 1) * 100)}" aria-label="${R.INSTRUMENTS[i]} level"><span>${Math.round(g0 * 100)}%</span>`;
      const rng = row.querySelector('input'), lab = row.querySelector('span');
      rng.oninput = () => { sound.instGain[i] = rng.value / 100; lab.textContent = rng.value + '%'; row.classList.toggle('off', rng.value == 0); };
      row.querySelector('button').onclick = () => { if (sound.instGain[i] === 0) { sound.instGain[i] = (+rng.value || 100) / 100; row.classList.remove('off'); lab.textContent = Math.round(sound.instGain[i] * 100) + '%'; } else { sound.instGain[i] = 0; row.classList.add('off'); lab.textContent = 'muted'; } };
      m.appendChild(row);
    });
  }

  window.__ricochet = { mutate, edgesToSegments, useSample, buildMixer, world, sound, state, start, loadPreset, setMode, setMinimal, setMirror, midiFile, notes, chordFor, applyScene };
})();
