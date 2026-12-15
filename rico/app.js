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
  const INST_COLORS = ['#ffb347', '#8fd3ff', '#63e6be', '#ff6b9a', '#ffd86b', '#4fd1ff', '#f5c2ff', '#b39dff', '#ff8a3d', '#c8a27a', '#ffffff'];
  // per instrument: core width, cap, extra decoration
  const INST_STYLE = [
    [5.5, 'round', ''], [3.2, 'round', 'ring'], [2.2, 'round', 'double'], [4, 'square', ''],
    [3.6, 'round', 'tine'], [4.6, 'round', 'ring'], [2, 'round', 'dots'], [7, 'round', 'soft'],
    [6.5, 'butt', ''], [4.2, 'butt', 'notch'], [3, 'round', 'soft'],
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
    grad.addColorStop(0, '#11131f');
    grad.addColorStop(1, '#05060a');
    b.fillStyle = grad;
    b.fillRect(0, 0, W, H);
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
  world.onHit = e => {
    if (sound.running) sound.play(e.midi, e.inst, e.amp, clamp(e.x / 550, -1, 1), e.time + off);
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
    document.body.dataset.look = m.look;
    sound.setFx(m.fx);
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

  /* ---------- main loop ---------- */
  function frame(now) {
    if (!state.paused) {
      if (sound.running) {
        let dt = sound.now + LOOK - off - world.time;
        if (dt > 0.25) { off += dt - 1 / 60; dt = 1 / 60; } // came back from a hidden tab
        if (dt > 0) world.advance(dt);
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
      R.INSTRUMENTS.forEach((name, i) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (state.inst === i ? ' on' : '');
        b.innerHTML = `<i style="background:${INST_COLORS[i]}"></i><span>${name}</span>`;
        b.setAttribute('aria-label', `Instrument: ${name}`);
        b.onclick = () => { state.inst = i; buildPalette(); if (sound.running) sound.tick(62 + world.settings.key, i); };
        p.appendChild(b);
      });
      const mb = document.createElement('button');
      mb.className = 'swatch mirror' + (state.mirror ? ' on' : '');
      mb.innerHTML = '<span>Mirror</span>';
      mb.setAttribute('aria-label', 'Mirror drawing');
      mb.onclick = () => setMirror(!state.mirror);
      p.appendChild(mb);
      const on = p.querySelector('.swatch.on');
      if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
  const MODE_ICON = { Classic: '◐', Meditation: '◯', Chaos: '✳', Berserk: '⚡' };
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
  window.__ricochet = { world, sound, state, start, loadPreset, setMode, setMinimal, setMirror };
})();
