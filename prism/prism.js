/* Prism: the camera picture, read as music. Colour picks the note and the instrument, movement drives the rhythm. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('cv'), g = cv.getContext('2d'), vid = $('vid');
  const proc = document.createElement('canvas'), pg = proc.getContext('2d', { willReadFrequently: true });
  const KEY = 'prism';

  // ---------- music data ----------
  const SCALES = {
    'Major pentatonic': [0, 2, 4, 7, 9], 'Minor pentatonic': [0, 3, 5, 7, 10], Major: [0, 2, 4, 5, 7, 9, 11], Minor: [0, 2, 3, 5, 7, 8, 10],
    Dorian: [0, 2, 3, 5, 7, 9, 10], Lydian: [0, 2, 4, 6, 7, 9, 11], 'Harmonic minor': [0, 2, 3, 5, 7, 8, 11], Blues: [0, 3, 5, 6, 7, 10],
    'Japanese in': [0, 1, 5, 7, 8], Hijaz: [0, 1, 4, 5, 7, 8, 10], 'Whole tone': [0, 2, 4, 6, 8, 10], Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  };
  const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const INSTS = ['bell', 'pluck', 'marimba', 'glass', 'pad', 'lead', 'harp', 'organ', 'bass'];
  const INAME = { bell: 'Bell', pluck: 'Pluck', marimba: 'Marimba', glass: 'Glass', pad: 'Pad', lead: 'Lead', harp: 'Harp', organ: 'Organ', bass: 'Bass' };
  const MOODS = {
    Dreamy: { scale: 'Lydian', tempo: 84, warm: 'glass', green: 'harp', cool: 'bell', reverb: .55, echo: .35, drums: false, low: 3, range: 3, density: 2 },
    'Lo-fi': { scale: 'Minor pentatonic', tempo: 78, warm: 'pluck', green: 'marimba', cool: 'organ', reverb: .3, echo: .2, drums: true, kit: 'soft', low: 3, range: 2, density: 2, swing: .22 },
    Bright: { scale: 'Major pentatonic', tempo: 112, warm: 'marimba', green: 'pluck', cool: 'bell', reverb: .25, echo: .15, drums: true, kit: 'tight', low: 4, range: 2, density: 3 },
    Dark: { scale: 'Harmonic minor', tempo: 92, warm: 'lead', green: 'pad', cool: 'glass', reverb: .45, echo: .3, drums: true, kit: 'deep', low: 2, range: 3, density: 2 },
    Space: { scale: 'Whole tone', tempo: 70, warm: 'glass', green: 'bell', cool: 'pad', reverb: .75, echo: .55, drums: false, low: 3, range: 4, density: 1 },
    Desert: { scale: 'Hijaz', tempo: 100, warm: 'pluck', green: 'harp', cool: 'organ', reverb: .35, echo: .25, drums: true, kit: 'hand', low: 3, range: 2, density: 2 },
    Arcade: { scale: 'Major', tempo: 132, warm: 'lead', green: 'lead', cool: 'bass', reverb: .1, echo: .25, drums: true, kit: 'chip', low: 3, range: 2, density: 3 },
  };
  const DEF = Object.assign({ mood: 'Dreamy', key: 0, rate: 16, cols: 16, sens: .5, colourMin: .22, style: 'pixels', mirror: true, roomKey: false, volume: .8, swing: 0, kit: 'soft', hueSplit: true, snap: true, showGrid: true, legato: false }, MOODS.Dreamy);
  let S = Object.assign({}, DEF);
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

  // ---------- state ----------
  const P = { mode: 'scan', running: false, src: null, facing: 'user', stream: null, frozen: false, img: null, demo: null, cols: 16, rows: 12,
    cells: [], prevLum: null, motion: 0, bright: 0, domHue: 0, domSat: 0, step: 0, nextT: 0, keyRoot: 0, chord: 0, follow: null, followPos: null,
    flashes: [], playhead: [], rec: null, recChunks: [], recStart: 0, paused: false };
  let W = 0, H = 0, DPR = 1;

  // ---------- audio ----------
  let ac = null, master, comp, verb, verbIn, dly, dlyIn, dlyFb, recDest, noiseBuf, theremin = null;
  function audio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return ac; }
    ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .2;
    master = ac.createGain(); master.gain.value = S.volume;
    master.connect(comp); comp.connect(ac.destination);
    try { recDest = ac.createMediaStreamDestination(); comp.connect(recDest); } catch (e) {}
    // reverb: a generated hall
    verb = ac.createConvolver(); const len = ac.sampleRate * 3.2, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    verb.buffer = ir; verbIn = ac.createGain(); verbIn.connect(verb); verb.connect(master);
    // echo synced to the tempo
    dly = ac.createDelay(2); dlyIn = ac.createGain(); dlyFb = ac.createGain(); const dlyLp = ac.createBiquadFilter(); dlyLp.type = 'lowpass'; dlyLp.frequency.value = 3200;
    dlyIn.connect(dly); dly.connect(dlyLp); dlyLp.connect(dlyFb); dlyFb.connect(dly); dlyLp.connect(master); dlyLp.connect(verbIn);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    applyFx();
    return ac;
  }
  function applyFx() {
    if (!ac) return;
    const t = ac.currentTime;
    master.gain.setTargetAtTime(S.volume, t, .05);
    verbIn.gain.setTargetAtTime(S.reverb * .9, t, .05);
    dlyIn.gain.setTargetAtTime(S.echo * .6, t, .05); dlyFb.gain.setTargetAtTime(.25 + S.echo * .45, t, .05);
    dly.delayTime.setTargetAtTime(Math.min(1.9, 60 / S.tempo * .75), t, .05);
  }
  function out(node, dry = 1) { const d = ac.createGain(); d.gain.value = dry; node.connect(d); d.connect(master); node.connect(verbIn); node.connect(dlyIn); }
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function note(inst, midi, t, vel = .7, dur = .5, pan = 0) {
    const f = mtof(midi); const o = ac.createGain(); let p = o;
    if (ac.createStereoPanner) { p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); o.connect(p); }
    out(p, 1); const v = vel * .32; const env = o.gain;
    const osc = (type, fr, dt = 0) => { const x = ac.createOscillator(); x.type = type; x.frequency.value = fr; x.detune.value = dt; return x; };
    const end = (nodes, stop) => nodes.forEach(n => { n.start(t); n.stop(stop); });
    switch (inst) {
      case 'bell': { const c = osc('sine', f), m = osc('sine', f * 3.5), mg = ac.createGain(); mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(f * .05, t + 1.2); m.connect(mg); mg.connect(c.frequency); c.connect(o);
        env.setValueAtTime(0, t); env.linearRampToValueAtTime(v, t + .005); env.exponentialRampToValueAtTime(.0005, t + 2.2); end([c, m], t + 2.3); break; }
      case 'pluck': { const a = osc('sawtooth', f), b = osc('triangle', f * 2, 4), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(f * 9, t); lp.frequency.exponentialRampToValueAtTime(f * 1.2, t + .35);
        a.connect(lp); b.connect(lp); lp.connect(o); env.setValueAtTime(0, t); env.linearRampToValueAtTime(v * .8, t + .003); env.exponentialRampToValueAtTime(.0005, t + .9); end([a, b], t + 1); break; }
      case 'marimba': { const a = osc('sine', f), b = osc('sine', f * 4), bg = ac.createGain(); bg.gain.setValueAtTime(.5, t); bg.gain.exponentialRampToValueAtTime(.001, t + .08); b.connect(bg); bg.connect(o); a.connect(o);
        env.setValueAtTime(0, t); env.linearRampToValueAtTime(v * 1.2, t + .002); env.exponentialRampToValueAtTime(.0005, t + .7); end([a, b], t + .75); break; }
      case 'glass': { const a = osc('sine', f), b = osc('sine', f * 2.01), c = osc('sine', f * 3), bg = ac.createGain(); bg.gain.value = .25; b.connect(bg); c.connect(bg); bg.connect(o); a.connect(o);
        env.setValueAtTime(0, t); env.linearRampToValueAtTime(v * .7, t + .02); env.exponentialRampToValueAtTime(.0005, t + 3); end([a, b, c], t + 3.1); break; }
      case 'pad': { const a = osc('sawtooth', f, -9), b = osc('sawtooth', f, 9), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(6000, f * 4); lp.Q.value = .7; a.connect(lp); b.connect(lp); lp.connect(o);
        const d = Math.max(dur, .8); env.setValueAtTime(0, t); env.linearRampToValueAtTime(v * .45, t + .35); env.setValueAtTime(v * .45, t + d); env.exponentialRampToValueAtTime(.0005, t + d + 1.2); end([a, b], t + d + 1.3); break; }
      case 'lead': { const a = osc('square', f), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6; lp.frequency.setValueAtTime(f * 6, t); lp.frequency.exponentialRampToValueAtTime(f * 2, t + .25); a.connect(lp); lp.connect(o);
        env.setValueAtTime(0, t); env.linearRampToValueAtTime(v * .45, t + .005); env.setValueAtTime(v * .45, t + dur * .8); env.exponentialRampToValueAtTime(.0005, t + dur + .15); end([a], t + dur + .2); break; }
      case 'harp': { const a = osc('triangle', f), b = osc('sine', f * 2), bg = ac.createGain(); bg.gain.value = .3; b.connect(bg); bg.connect(o); a.connect(o);
        env.setValueAtTime(0, t); env.linearRampToValueAtTime(v, t + .004); env.exponentialRampToValueAtTime(.0005, t + 1.6); end([a, b], t + 1.7); break; }
      case 'organ': { const parts = [[1, .6], [2, .3], [3, .15], [4, .1]].map(([h, a]) => { const x = osc('sine', f * h); const gg = ac.createGain(); gg.gain.value = a; x.connect(gg); gg.connect(o); return x; });
        env.setValueAtTime(0, t); env.linearRampToValueAtTime(v * .55, t + .02); env.setValueAtTime(v * .55, t + dur); env.exponentialRampToValueAtTime(.0005, t + dur + .25); end(parts, t + dur + .3); break; }
      case 'bass': { const a = osc('sine', f / 2), b = osc('triangle', f / 2), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; a.connect(o); b.connect(lp); lp.connect(o);
        env.setValueAtTime(0, t); env.linearRampToValueAtTime(v * 1.1, t + .01); env.exponentialRampToValueAtTime(.0005, t + Math.max(.4, dur) + .3); end([a, b], t + Math.max(.4, dur) + .35); break; }
    }
  }
  function drum(type, t, vel = .8) {
    const kit = S.kit; const o = ac.createGain(); o.connect(master); const tone = kit === 'deep' ? .8 : kit === 'tight' ? 1.2 : kit === 'chip' ? 1.5 : 1;
    const noise = (hp, lp, dur, a) => { const n = ac.createBufferSource(); n.buffer = noiseBuf; const f1 = ac.createBiquadFilter(); f1.type = 'highpass'; f1.frequency.value = hp; const f2 = ac.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; const gg = ac.createGain(); gg.gain.setValueAtTime(a * vel, t); gg.gain.exponentialRampToValueAtTime(.0005, t + dur); n.connect(f1); f1.connect(f2); f2.connect(gg); gg.connect(o); n.start(t, Math.random() * .5); n.stop(t + dur + .02); };
    if (type === 'kick') {
      if (kit === 'hand') { const x = ac.createOscillator(); x.frequency.setValueAtTime(180, t); x.frequency.exponentialRampToValueAtTime(90, t + .12); const gg = ac.createGain(); gg.gain.setValueAtTime(.7 * vel, t); gg.gain.exponentialRampToValueAtTime(.001, t + .25); x.connect(gg); gg.connect(o); x.start(t); x.stop(t + .3); return; }
      const x = ac.createOscillator(); x.type = kit === 'chip' ? 'square' : 'sine'; x.frequency.setValueAtTime(140 * tone, t); x.frequency.exponentialRampToValueAtTime(42, t + .12);
      const gg = ac.createGain(); gg.gain.setValueAtTime((kit === 'chip' ? .35 : .9) * vel, t); gg.gain.exponentialRampToValueAtTime(.001, t + (kit === 'deep' ? .55 : .32)); x.connect(gg); gg.connect(o); x.start(t); x.stop(t + .6);
    } else if (type === 'snare') {
      if (kit === 'hand') { noise(600, 5000, .12, .5); const x = ac.createOscillator(); x.frequency.value = 330; const gg = ac.createGain(); gg.gain.setValueAtTime(.4 * vel, t); gg.gain.exponentialRampToValueAtTime(.001, t + .09); x.connect(gg); gg.connect(o); x.start(t); x.stop(t + .1); return; }
      noise(kit === 'soft' ? 900 : 1500, kit === 'soft' ? 5000 : 9000, kit === 'tight' ? .12 : .2, kit === 'soft' ? .35 : .5);
      const x = ac.createOscillator(); x.type = 'triangle'; x.frequency.setValueAtTime(220 * tone, t); x.frequency.exponentialRampToValueAtTime(140, t + .06); const gg = ac.createGain(); gg.gain.setValueAtTime(.35 * vel, t); gg.gain.exponentialRampToValueAtTime(.001, t + .1); x.connect(gg); gg.connect(o); x.start(t); x.stop(t + .12);
    } else if (type === 'hat') noise(kit === 'soft' ? 5000 : 7500, 14000, kit === 'chip' ? .03 : .05, kit === 'soft' ? .14 : .22);
    else if (type === 'shaker') noise(4000, 11000, .07, .1);
  }

  // ---------- pitch from position ----------
  function scale() { return SCALES[S.scale] || SCALES['Major pentatonic']; }
  function rowToMidi(row, rows) {
    const sc = scale(); const steps = sc.length * S.range;
    const k = Math.round((1 - row / Math.max(1, rows - 1)) * (steps - 1));
    return 12 * (S.low + 1) + P.keyRoot + sc[k % sc.length] + 12 * Math.floor(k / sc.length);
  }
  function hueInst(h, s) {
    if (!S.hueSplit) return S.warm;
    if (s < .12) return S.cool;
    if (h < 50 || h >= 320) return S.warm; if (h < 170) return S.green; return S.cool;
  }
  function chordTones(deg) { const sc = scale(); const n = sc.length; const root = 12 * (S.low + 1) + P.keyRoot; return [0, 2, 4].map(k => { const i = deg + k; return root + sc[i % n] + 12 * Math.floor(i / n); }); }

  // ---------- vision ----------
  function sourceSize() {
    if (P.src === 'cam') return [vid.videoWidth, vid.videoHeight];
    if (P.src === 'photo') return [P.img.naturalWidth, P.img.naturalHeight];
    if (P.src === 'demo') return [P.demo.width, P.demo.height];
    return [0, 0];
  }
  function sourceEl() { return P.src === 'cam' ? vid : P.src === 'photo' ? P.img : P.demo; }
  function coverRect(sw, sh, dw, dh) { const r = Math.max(dw / sw, dh / sh); const w = dw / r, h = dh / r; return [(sw - w) / 2, (sh - h) / 2, w, h]; }
  function analyse() {
    const [sw, sh] = sourceSize(); if (!sw || !sh) return;
    const C = S.cols, R = Math.max(4, Math.round(C * H / W)); P.cols = C; P.rows = R;
    if (proc.width !== C || proc.height !== R) { proc.width = C; proc.height = R; P.prevLum = null; }
    const [sx, sy, cw, ch] = coverRect(sw, sh, W, H);
    pg.save(); if (S.mirror && P.src === 'cam' && P.facing === 'user') { pg.translate(C, 0); pg.scale(-1, 1); }
    pg.drawImage(sourceEl(), sx, sy, cw, ch, 0, 0, C, R); pg.restore();
    const d = pg.getImageData(0, 0, C, R).data;
    const cells = new Array(C * R); const lum = new Float32Array(C * R);
    let mot = 0, br = 0; const hx = new Float32Array(12);
    for (let i = 0; i < C * R; i++) {
      const r = d[i * 4] / 255, gg = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255;
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), dl = mx - mn;
      let h = 0; if (dl > 1e-4) { h = mx === r ? ((gg - b) / dl) % 6 : mx === gg ? (b - r) / dl + 2 : (r - gg) / dl + 4; h *= 60; if (h < 0) h += 360; }
      const s = mx ? dl / mx : 0, v = mx; const L = .299 * r + .587 * gg + .114 * b; lum[i] = L;
      const m = P.prevLum ? Math.abs(L - P.prevLum[i]) : 0;
      cells[i] = { r: d[i * 4], g: d[i * 4 + 1], b: d[i * 4 + 2], h, s, v, L, m: P.frozen ? 0 : m };
      mot += cells[i].m; br += L; hx[Math.floor(h / 30) % 12] += s * v * s;
    }
    if (!P.frozen) P.prevLum = lum;
    P.cells = cells;
    P.motion = P.motion * .8 + (mot / (C * R)) * 6 * .2 * (0.5 + S.sens);
    P.bright = br / (C * R);
    let bi = 0; for (let i = 1; i < 12; i++) if (hx[i] > hx[bi]) bi = i; P.domHue = bi * 30 + 15; P.domSat = hx[bi] / (C * R) * 12;
  }
  const cellAt = (c, r) => P.cells[r * P.cols + c];
  const salience = x => x.s * (.35 + x.v) + x.m * 4 * (.3 + S.sens);

  // ---------- demo scene: drifting colour blobs ----------
  function makeDemo() {
    const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d');
    const blobs = Array.from({ length: 7 }, (_, i) => ({ h: i * 52, x: Math.random(), y: Math.random(), vx: (Math.random() - .5) * .07, vy: (Math.random() - .5) * .07, r: .12 + Math.random() * .12 }));
    c.tick = dt => {
      x.fillStyle = '#07080d'; x.fillRect(0, 0, 320, 240);
      for (const b of blobs) {
        b.x += b.vx * dt; b.y += b.vy * dt; if (b.x < 0 || b.x > 1) b.vx *= -1; if (b.y < 0 || b.y > 1) b.vy *= -1; b.h = (b.h + dt * 8) % 360;
        const gr = x.createRadialGradient(b.x * 320, b.y * 240, 0, b.x * 320, b.y * 240, b.r * 320);
        gr.addColorStop(0, `hsla(${b.h},90%,60%,1)`); gr.addColorStop(1, `hsla(${b.h},90%,50%,0)`); x.fillStyle = gr; x.fillRect(0, 0, 320, 240);
      }
    };
    c.tick(0); return c;
  }

  // ---------- the clock ----------
  const stepDur = () => 60 / S.tempo / (S.rate / 4);
  let timer = 0;
  function startClock() { audio(); P.nextT = ac.currentTime + .08; clearInterval(timer); timer = setInterval(schedule, 25); }
  function schedule() {
    if (!ac || P.paused) return;
    while (P.nextT < ac.currentTime + .12) {
      const sw = (P.step % 2 === 1) ? S.swing * stepDur() * .66 : 0;
      playStep(P.step, P.nextT + sw);
      P.nextT += stepDur(); P.step++;
    }
  }
  function playStep(step, t) {
    if (!P.cells.length) return;
    const C = P.cols, R = P.rows, perBar = S.rate;
    const inBar = step % perBar, beat = S.rate / 4;
    if (S.roomKey && step % (perBar * 4) === 0 && P.domSat > .02) { P.keyRoot = Math.round(P.domHue / 30) % 12; showKey(); }
    // drums follow the amount of movement
    if (S.drums) {
      const e = Math.min(1, P.motion * 3);
      if (inBar % (beat * 2) === 0) drum('kick', t, .9);
      else if (e > .25 && inBar % beat === 0 && Math.random() < e) drum('kick', t, .5);
      if (inBar % (beat * 4) === beat * 2) drum('snare', t, .8);
      else if (e > .5 && inBar % beat === beat / 2 && Math.random() < e * .5) drum('snare', t, .3);
      if (beat >= 2 && inBar % (beat / 2) === 0 && e > .08) drum('hat', t, .4 + .4 * e);
      if (e > .6 && Math.random() < e * .6) drum('shaker', t, .5);
    }
    if (P.mode === 'scan') {
      const col = step % C; P.playhead.push({ t, col });
      const list = []; for (let r = 0; r < R; r++) { const x = cellAt(col, r); const sal = salience(x); if (x.s > S.colourMin && x.v > .18 || x.m > .08 * (1.2 - S.sens)) list.push({ r, x, sal }); }
      list.sort((a, b) => b.sal - a.sal);
      const used = new Set(); let n = 0;
      for (const it of list) {
        if (n >= S.density) break; const m = rowToMidi(it.r, R); if (used.has(m)) continue; used.add(m); n++;
        note(hueInst(it.x.h, it.x.s), m, t, .35 + .65 * Math.min(1, it.x.v * (.6 + it.x.s)), stepDur() * 2, (col / (C - 1)) * 1.6 - .8);
        P.flashes.push({ t, c: col, r: it.r, h: it.x.h });
      }
    } else if (P.mode === 'chords') {
      if (inBar === 0) {
        const n = scale().length; P.chord = Math.floor(P.domHue / 360 * n) % n;
        if (P.domSat < .02) P.chord = 0;
        const tones = chordTones(P.chord); const bar = stepDur() * perBar;
        tones.forEach((m, i) => note(S.cool === 'pad' || S.green === 'pad' ? 'pad' : 'organ', m + 12 * (P.bright > .55 ? 1 : 0), t, .45, bar * .95, (i - 1) * .4));
        note('bass', tones[0], t, .8, bar * .45);
        if (perBar >= 8) note('bass', tones[0], t + bar / 2, .6, bar * .4);
        P.flashes.push({ t, chord: true, h: P.domHue });
      }
      const busy = P.motion > .12 ? 1 : P.motion > .04 ? 2 : 4; // more movement, faster arpeggio
      if (inBar % busy === 0) {
        const tones = chordTones(P.chord); const k = (step / busy) % 4; const m = tones[[0, 1, 2, 1][k]] + 12 * (1 + (k === 2 ? 1 : 0));
        const col = Math.floor((inBar / perBar) * C), x = P.cells[Math.floor(R / 2) * C + col] || P.cells[0];
        note(hueInst(x.h, x.s), m, t, .4 + .4 * x.v, stepDur() * busy * 1.4, (inBar / perBar) * 1.4 - .7);
      }
    } else if (P.mode === 'wave') {
      const hot = []; for (let i = 0; i < C * R; i++) if (P.cells[i].m > .05 * (1.3 - S.sens)) hot.push(i);
      hot.sort((a, b) => P.cells[b].m - P.cells[a].m);
      const used = new Set(); let n = 0;
      for (const i of hot) {
        if (n >= S.density + 1) break; const c = i % C, r = Math.floor(i / C); const m = rowToMidi(r, R); if (used.has(m)) continue; used.add(m); n++;
        const x = P.cells[i]; note(hueInst(x.h, x.s), m, t, Math.min(1, .3 + x.m * 4), stepDur() * 2, (c / (C - 1)) * 1.6 - .8);
        P.flashes.push({ t, c, r, h: x.h });
      }
    }
  }

  // ---------- Follow: a theremin that chases one colour ----------
  function followUpdate() {
    if (P.mode !== 'follow' || !P.cells.length || !ac) { thereminOff(); return; }
    const C = P.cols, R = P.rows; let sx = 0, sy = 0, sw = 0;
    const tgt = P.follow;
    for (let i = 0; i < C * R; i++) {
      const x = P.cells[i]; let w;
      if (tgt) { let dh = Math.abs(x.h - tgt.h); dh = Math.min(dh, 360 - dh); w = (dh < 28 && x.s > tgt.s * .55 && x.v > .2) ? (1 - dh / 28) * x.s : 0; }
      else w = Math.pow(Math.max(0, x.L - .55), 2);
      if (w > 0) { sx += (i % C + .5) * w; sy += (Math.floor(i / C) + .5) * w; sw += w; }
    }
    if (sw < (tgt ? .15 : .02)) { P.followPos = null; thereminGlide(null); return; }
    const fx = sx / sw / C, fy = sy / sw / R;
    P.followPos = P.followPos ? { x: P.followPos.x * .6 + fx * .4, y: P.followPos.y * .6 + fy * .4 } : { x: fx, y: fy };
    thereminGlide(P.followPos);
  }
  function thereminOn() {
    if (theremin) return; audio();
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), lp = ac.createBiquadFilter(), gg = ac.createGain();
    o1.type = 'sine'; o2.type = 'triangle'; o2.detune.value = 7; lfo.frequency.value = 5.5; lg.gain.value = 6;
    lfo.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
    lp.type = 'lowpass'; lp.frequency.value = 1800; o1.connect(lp); o2.connect(lp); lp.connect(gg); gg.gain.value = 0; out(gg, 1);
    [o1, o2, lfo].forEach(x => x.start());
    theremin = { o1, o2, lfo, lp, gg };
  }
  function thereminOff() { if (!theremin) return; const t = ac.currentTime; theremin.gg.gain.setTargetAtTime(0, t, .05); const th = theremin; theremin = null; setTimeout(() => [th.o1, th.o2, th.lfo].forEach(x => { try { x.stop(); } catch (e) {} }), 400); }
  function thereminGlide(pos) {
    thereminOn(); const t = ac.currentTime;
    if (!pos || P.paused) { theremin.gg.gain.setTargetAtTime(0, t, .08); return; }
    const sc = scale(), steps = sc.length * S.range; let midi;
    const k = pos.x * (steps - 1);
    if (S.snap) { const ki = Math.round(k); midi = 12 * (S.low + 1) + P.keyRoot + sc[ki % sc.length] + 12 * Math.floor(ki / sc.length); }
    else midi = 12 * (S.low + 1) + P.keyRoot + k / sc.length * 12;
    const f = mtof(midi + 12);
    theremin.o1.frequency.setTargetAtTime(f, t, S.snap ? .03 : .08); theremin.o2.frequency.setTargetAtTime(f, t, S.snap ? .03 : .08);
    theremin.gg.gain.setTargetAtTime(.05 + .2 * (1 - pos.y), t, .06);
    theremin.lp.frequency.setTargetAtTime(400 + 4000 * (1 - pos.y), t, .06);
  }

  // ---------- drawing ----------
  function resize() { DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; g.setTransform(DPR, 0, 0, DPR, 0, 0); }
  function draw(now) {
    g.fillStyle = '#05060a'; g.fillRect(0, 0, W, H);
    if (!P.cells.length) return;
    const C = P.cols, R = P.rows, cw = W / C, ch = H / R; const at = ac ? ac.currentTime : 0;
    // live video under the grid for some looks
    if ((S.style === 'video' || S.style === 'neon') && P.src) {
      const [sw, sh] = sourceSize(); const [sx, sy, w, h] = coverRect(sw, sh, W, H);
      g.save(); if (S.mirror && P.src === 'cam' && P.facing === 'user') { g.translate(W, 0); g.scale(-1, 1); }
      g.globalAlpha = S.style === 'neon' ? .28 : .85; g.filter = S.style === 'neon' ? 'grayscale(1) contrast(1.4)' : 'saturate(1.25)';
      try { g.drawImage(sourceEl(), sx, sy, w, h, 0, 0, W, H); } catch (e) {}
      g.restore(); g.filter = 'none';
    }
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const x = cellAt(c, r); const px = c * cw, py = r * ch;
      if (S.style === 'pixels') { g.fillStyle = `rgb(${x.r},${x.g},${x.b})`; roundRect(px + 1.5, py + 1.5, cw - 3, ch - 3, Math.min(cw, ch) * .18); g.fill(); }
      else if (S.style === 'dots') { g.fillStyle = `hsl(${x.h},${Math.round(40 + x.s * 60)}%,${Math.round(20 + x.v * 55)}%)`; g.beginPath(); g.arc(px + cw / 2, py + ch / 2, Math.max(1, Math.min(cw, ch) * .48 * (.25 + .75 * x.v)), 0, 7); g.fill(); }
      else if (S.style === 'thermal') { g.fillStyle = thermal(x.L + x.m * 3); g.fillRect(px, py, cw + .5, ch + .5); }
      else if (S.style === 'neon') { if (x.s > S.colourMin && x.v > .2) { g.strokeStyle = `hsla(${x.h},100%,62%,${.35 + x.s * .6})`; g.lineWidth = 2; g.shadowColor = g.strokeStyle; g.shadowBlur = 10; roundRect(px + 3, py + 3, cw - 6, ch - 6, 6); g.stroke(); g.shadowBlur = 0; } }
      if (x.m > .06 && P.mode !== 'chords') { g.fillStyle = `rgba(255,255,255,${Math.min(.35, x.m * 2)})`; g.fillRect(px, py, cw, ch); }
    }
    if (S.showGrid && S.style !== 'pixels') { g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; g.beginPath(); for (let c = 1; c < C; c++) { g.moveTo(c * cw, 0); g.lineTo(c * cw, H); } for (let r = 1; r < R; r++) { g.moveTo(0, r * ch); g.lineTo(W, r * ch); } g.stroke(); }
    // playhead
    while (P.playhead.length > 1 && P.playhead[1].t <= at) P.playhead.shift();
    if (P.mode === 'scan' && P.playhead.length && P.playhead[0].t <= at) {
      const c = P.playhead[0].col; const gr = g.createLinearGradient(c * cw, 0, (c + 1) * cw, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(c * cw - cw * .5, 0, cw * 2, H);
    }
    // flashes where notes sounded
    P.flashes = P.flashes.filter(f => at - f.t < 1.1);
    for (const f of P.flashes) {
      const age = at - f.t; if (age < 0) continue; const a = 1 - age / 1.1;
      if (f.chord) { g.fillStyle = `hsla(${f.h},90%,60%,${a * .18})`; g.fillRect(0, 0, W, H); continue; }
      const cx = (f.c + .5) * cw, cy = (f.r + .5) * ch, rad = Math.min(cw, ch) * (.5 + age * 1.6);
      g.strokeStyle = `hsla(${f.h},100%,75%,${a})`; g.lineWidth = 3 * a + 1; g.beginPath(); g.arc(cx, cy, rad, 0, 7); g.stroke();
      g.fillStyle = `hsla(${f.h},100%,85%,${a * .55})`; g.beginPath(); g.arc(cx, cy, Math.min(cw, ch) * .32 * a, 0, 7); g.fill();
    }
    // follow marker
    if (P.mode === 'follow') {
      if (P.followPos) {
        const x = P.followPos.x * W, y = P.followPos.y * H, pulse = 1 + .15 * Math.sin(now / 90);
        g.strokeStyle = P.follow ? `hsl(${P.follow.h},100%,70%)` : '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 26 * pulse, 0, 7); g.stroke();
        g.setLineDash([4, 6]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.setLineDash([]);
      }
      caption(P.follow ? 'Following the colour you tapped. Left is low, right is high, up is louder.' : 'Tap any colour to follow it. Until then it follows the brightest spot.', H - 150);
    }
    if (P.mode === 'chords' && P.cells.length) {
      g.fillStyle = `hsla(${P.domHue},90%,68%,.95)`; g.font = '900 64px system-ui'; g.textAlign = 'center'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 14;
      g.fillText(chordName(P.chord), W / 2, H * .42); g.shadowBlur = 0;
      caption('The main colour picks the chord. Move to speed up the arpeggio.', H * .42 + 34);
    }
    if (P.frozen) { g.fillStyle = 'rgba(160,220,255,.95)'; g.font = '700 13px system-ui'; g.textAlign = 'left'; g.fillText('❄ frozen', 12, 78); }
  }
  function caption(text, y) {
    g.font = '600 13px system-ui'; g.textAlign = 'center'; const max = Math.min(W - 40, 420); const lines = []; let line = '';
    for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t; }
    lines.push(line);
    lines.forEach((l, i) => { const y2 = y + i * 18; const tw = g.measureText(l).width; g.fillStyle = 'rgba(5,6,10,.55)'; g.fillRect(W / 2 - tw / 2 - 8, y2 - 13, tw + 16, 18); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(l, W / 2, y2); });
  }
  function chordName(deg) {
    const t = chordTones(deg); const a = t[1] - t[0], b = t[2] - t[0]; const root = KEYS[((t[0] % 12) + 12) % 12];
    return root + (a === 4 && b === 7 ? '' : a === 3 && b === 7 ? 'm' : a === 3 && b === 6 ? '°' : a === 4 && b === 8 ? '+' : a === 2 ? 'sus2' : a === 5 ? 'sus4' : '');
  }
  function roundRect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function thermal(v) { v = Math.max(0, Math.min(1, v)); const h = 260 - v * 260; return `hsl(${h},95%,${20 + v * 45}%)`; }

  let lastT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - lastT) / 1000 || .016); lastT = now;
    if (!P.running) return;
    if (P.src === 'demo') P.demo.tick(dt);
    if (!P.frozen || !P.cells.length) analyse();
    followUpdate();
    draw(now);
  }

  // ---------- sources ----------
  async function useCamera(facing) {
    stopStream();
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing || P.facing, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      P.stream = st; vid.srcObject = st; await vid.play(); P.src = 'cam';
      const tr = st.getVideoTracks()[0]; const fm = tr.getSettings && tr.getSettings().facingMode; if (fm) P.facing = fm;
      begin(); return true;
    } catch (e) {
      $('startNote').textContent = e && e.name === 'NotAllowedError' ? 'The camera was blocked. You can allow it in your browser settings, or try the demo.' : 'No camera was found here. Try a photo or the demo.';
      return false;
    }
  }
  function stopStream() { if (P.stream) { P.stream.getTracks().forEach(t => t.stop()); P.stream = null; } }
  function usePhoto(file) { const img = new Image(); img.onload = () => { P.img = img; P.src = 'photo'; P.frozen = false; begin(); toast('Prism reads your photo like sheet music. Tap anywhere to hear a spot.'); }; img.src = URL.createObjectURL(file); }
  function useDemo() { P.demo = makeDemo(); P.src = 'demo'; begin(); }
  function begin() {
    $('start').hidden = true; $('dock').hidden = false; $('btnRec').hidden = !(window.MediaRecorder && cv.captureStream);
    $('btnFlip').hidden = P.src !== 'cam';
    P.running = true; P.paused = false; P.prevLum = null; startClock(); showKey(); updateButtons();
  }
  function showKey() { const k = $('keyPill'); k.hidden = false; k.textContent = `${KEYS[P.keyRoot]} ${S.scale.toLowerCase()} · ${S.tempo} bpm`; }
  function updateButtons() {
    $('btnPlay').textContent = P.paused ? '▶' : '❚❚'; $('btnPlay').setAttribute('aria-label', P.paused ? 'Play' : 'Pause');
    $('btnFreeze').classList.toggle('on', P.frozen); $('moodName').textContent = S.mood || 'Custom';
    document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === P.mode));
  }
  let toastT = 0; function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2600); }

  // ---------- recording a clip ----------
  function pickMime() { for (const m of ['video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m; return ''; }
  function toggleRec() {
    if (P.rec) { P.rec.stop(); return; }
    audio(); const vs = cv.captureStream(30); const tracks = [...vs.getVideoTracks()]; if (recDest) tracks.push(...recDest.stream.getAudioTracks());
    const mime = pickMime(); let rec; try { rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 4e6 } : undefined); } catch (e) { toast('This browser cannot record a clip.'); return; }
    P.recChunks = []; rec.ondataavailable = e => e.data.size && P.recChunks.push(e.data);
    rec.onstop = () => {
      const type = rec.mimeType || mime || 'video/webm'; const blob = new Blob(P.recChunks, { type }); const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `prism-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`; document.body.append(a); a.click(); a.remove();
      P.rec = null; $('btnRec').classList.remove('on'); $('btnRec').querySelector('span').textContent = 'Rec'; toast('Clip saved to your downloads.');
    };
    rec.start(500); P.rec = rec; P.recStart = performance.now(); $('btnRec').classList.add('on');
    const tick = () => { if (!P.rec) return; const s = Math.floor((performance.now() - P.recStart) / 1000); $('btnRec').querySelector('span').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (s >= 120) P.rec.stop(); else setTimeout(tick, 500); };
    tick(); toast('Recording. Tap again to stop and save.');
  }

  // ---------- settings ----------
  function setMood(name) { S.mood = name; Object.assign(S, { swing: 0, kit: 'soft', drums: false }, MOODS[name]); save(); applyFx(); showKey(); updateButtons(); }
  function buildPanel() {
    const b = $('panelBody'); b.textContent = '';
    const grp = t => { const h = document.createElement('div'); h.className = 'grp'; h.textContent = t; b.append(h); };
    const custom = () => { if (S.mood && MOODS[S.mood]) { S.mood = ''; updateButtons(); } };
    const slider = (key, label, min, max, st, fmt, help, after, keepMood) => {
      const d = document.createElement('div'); d.className = 'set';
      d.innerHTML = `<div class="lab"><span>${label}</span><span></span></div><input type="range" min="${min}" max="${max}" step="${st}">${help ? `<div class="help">${help}</div>` : ''}`;
      const inp = d.querySelector('input'), o = d.querySelector('.lab span:last-child'); inp.value = S[key]; o.textContent = fmt(S[key]);
      inp.oninput = () => { S[key] = +inp.value; o.textContent = fmt(S[key]); if (!keepMood) custom(); save(); applyFx(); after && after(); };
      b.append(d);
    };
    const choice = (key, label, opts, after, keepMood) => {
      const d = document.createElement('div'); d.className = 'set'; d.innerHTML = `<div class="lab"><span>${label}</span></div><div class="opts"></div>`;
      for (const [v, t] of opts) { const btn = document.createElement('button'); btn.textContent = t; if (String(S[key]) === String(v)) btn.classList.add('on');
        btn.onclick = () => { S[key] = v; if (!keepMood) custom(); save(); applyFx(); d.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === btn)); after && after(); }; d.querySelector('.opts').append(btn); }
      b.append(d);
    };
    const toggle = (key, label, help, after, keepMood) => {
      const d = document.createElement('label'); d.className = 'set toggle'; d.innerHTML = `<span><span>${label}</span>${help ? `<div class="help">${help}</div>` : ''}</span><input type="checkbox">`;
      const inp = d.querySelector('input'); inp.checked = !!S[key]; inp.onchange = () => { S[key] = inp.checked; if (!keepMood) custom(); save(); after && after(); }; b.append(d);
    };
    grp('Mood');
    choice('mood', 'Start from a mood', Object.keys(MOODS).map(k => [k, k]), () => { setMood(S.mood); buildPanel(); }, true);
    grp('Music');
    choice('key', 'Key', KEYS.map((k, i) => [i, k]), () => { P.keyRoot = S.key; showKey(); });
    choice('scale', 'Scale', Object.keys(SCALES).map(k => [k, k]), showKey);
    toggle('roomKey', 'Let the room pick the key', 'Every four bars the main colour in view sets the key. Red is C, then round the colour wheel.', showKey, true);
    slider('tempo', 'Tempo', 50, 180, 1, v => v + ' bpm', '', showKey);
    choice('rate', 'Notes per beat', [[8, 'Two'], [16, 'Four'], [12, 'Three']], null);
    slider('swing', 'Swing', 0, .6, .02, v => Math.round(v * 100) + '%');
    slider('low', 'Lowest octave', 1, 5, 1, v => 'octave ' + v);
    slider('range', 'Octaves top to bottom', 1, 4, 1, v => v);
    slider('density', 'Notes at once', 1, 6, 1, v => v, 'How many cells in a column can sound together.');
    toggle('snap', 'Follow mode snaps to the scale', 'Off gives a smooth slide between notes.');
    grp('Sound');
    toggle('hueSplit', 'Colour picks the instrument', 'Warm colours, greens and cool colours each get their own instrument.');
    const leg = document.createElement('div'); leg.className = 'legend'; leg.innerHTML = '<span style="border-color:#ff7a59">reds and yellows</span><span style="border-color:#50e3a4">greens</span><span style="border-color:#4aa8ff">blues, purples, greys</span>'; b.append(leg);
    choice('warm', 'Reds and yellows play', INSTS.map(k => [k, INAME[k]]));
    choice('green', 'Greens play', INSTS.map(k => [k, INAME[k]]));
    choice('cool', 'Blues, purples and greys play', INSTS.map(k => [k, INAME[k]]));
    toggle('drums', 'Drums', 'Movement in front of the camera makes them busier.');
    choice('kit', 'Drum kit', [['soft', 'Soft'], ['tight', 'Tight'], ['deep', 'Deep'], ['hand', 'Hand drums'], ['chip', 'Arcade']]);
    slider('reverb', 'Space', 0, 1, .05, v => Math.round(v * 100) + '%');
    slider('echo', 'Echo', 0, 1, .05, v => Math.round(v * 100) + '%');
    slider('volume', 'Volume', 0, 1, .05, v => Math.round(v * 100) + '%', '', null, true);
    grp('Eyes');
    choice('style', 'Look', [['pixels', 'Pixels'], ['dots', 'Dots'], ['video', 'Camera'], ['neon', 'Neon'], ['thermal', 'Heat']], null, true);
    slider('cols', 'Grid width', 6, 32, 1, v => v + ' columns', 'Fewer columns play slower, wider phrases.', () => { P.prevLum = null; }, true);
    slider('colourMin', 'Colour needed to play', .05, .6, .01, v => Math.round(v * 100) + '%', 'Raise it in a colourful room so only the strongest colours sing.', null, true);
    slider('sens', 'Movement sensitivity', 0, 1, .05, v => Math.round(v * 100) + '%', '', null, true);
    toggle('mirror', 'Mirror the front camera', '', null, true);
    toggle('showGrid', 'Show grid lines', '', null, true);
  }

  // ---------- input ----------
  $('btnCam').onclick = async () => { audio(); $('btnCam').disabled = true; const ok = await useCamera(); $('btnCam').disabled = false; if (!ok) $('btnCam').textContent = 'Try the camera again'; };
  $('btnDemo').onclick = () => { audio(); useDemo(); };
  $('photo').onchange = e => { audio(); const f = e.target.files[0]; if (f) usePhoto(f); e.target.value = ''; };
  $('modes').onclick = e => { const m = e.target.dataset && e.target.dataset.m; if (!m) return; P.mode = m; P.flashes = []; if (m !== 'follow') thereminOff(); updateButtons();
    toast({ scan: 'Scan: a line sweeps across and plays the colours it crosses.', chords: 'Chords: the main colour in view picks the harmony.', wave: 'Wave: move something in front of the camera to play.', follow: 'Follow: tap a colour, then move it around.' }[m]); };
  $('btnPlay').onclick = () => { P.paused = !P.paused; if (!P.paused && ac) P.nextT = ac.currentTime + .05; if (P.paused) thereminGlide(null); updateButtons(); };
  $('btnFreeze').onclick = () => { P.frozen = !P.frozen; updateButtons(); toast(P.frozen ? 'Frozen. The picture loops as a score until you unfreeze it.' : 'Live again.'); };
  $('btnFlip').onclick = () => { P.facing = P.facing === 'user' ? 'environment' : 'user'; useCamera(P.facing); };
  $('btnMood').onclick = () => { const k = Object.keys(MOODS); const i = (k.indexOf(S.mood) + 1) % k.length; setMood(k[i]); toast(`${k[i]}: ${S.scale.toLowerCase()}, ${INAME[S.warm].toLowerCase()}, ${INAME[S.green].toLowerCase()} and ${INAME[S.cool].toLowerCase()}${S.drums ? ', with drums' : ''}.`); };
  $('btnRec').onclick = toggleRec;
  $('btnSet').onclick = () => { buildPanel(); $('panel').hidden = false; };
  $('btnClose').onclick = () => { $('panel').hidden = true; };
  cv.addEventListener('pointerdown', e => {
    if (!P.running || !P.cells.length) return; audio();
    const c = Math.max(0, Math.min(P.cols - 1, Math.floor(e.clientX / W * P.cols))), r = Math.max(0, Math.min(P.rows - 1, Math.floor(e.clientY / H * P.rows)));
    const x = cellAt(c, r);
    if (P.mode === 'follow') { P.follow = x.s > .15 ? { h: x.h, s: x.s } : null; toast(P.follow ? 'Following that colour.' : 'That spot has hardly any colour. Following the brightest spot instead.'); return; }
    note(hueInst(x.h, x.s), rowToMidi(r, P.rows), ac.currentTime + .01, .8, .6, (c / (P.cols - 1)) * 1.6 - .8);
    P.flashes.push({ t: ac.currentTime, c, r, h: x.h });
  });
  addEventListener('keydown', e => {
    if (!P.running) return;
    if (e.code === 'Space') { e.preventDefault(); $('btnPlay').click(); }
    else if (e.key >= '1' && e.key <= '4') { P.mode = ['scan', 'chords', 'wave', 'follow'][+e.key - 1]; updateButtons(); }
    else if (e.key === 'm') $('btnMood').click(); else if (e.key === 'f') $('btnFreeze').click(); else if (e.key === 'r' && !$('btnRec').hidden) toggleRec();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && ac) ac.suspend(); else if (ac && P.running) { ac.resume(); P.nextT = ac.currentTime + .05; } });
  addEventListener('resize', resize);
  P.keyRoot = S.key; resize(); requestAnimationFrame(frame);
  window.__prism = { S, P, analyse, playStep, setMood, useDemo, useCamera, toggleRec, rowToMidi, chordTones, get ac() { return ac; } };
})();
