/* Knock: the mic hears taps on a table, sorts them into kick, snare, hat or perc, and loops them. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = 'knock';
  const PADS = ['Kick', 'Snare', 'Hat', 'Perc'];
  const PCOL = ['#ff5d5d', '#ffb547', '#5fd3ff', '#b78cff'];
  const LCOL = ['#ff8a3d', '#5ef0a0', '#5fd3ff', '#ff7ab6', '#ffd84a', '#b78cff', '#7cf2ff', '#ff5d5d'];
  const KITS = { acoustic: 'Acoustic', e808: '808', lofi: 'Lo-fi', electro: 'Electro', kitchen: 'Kitchen', beatbox: 'Beatbox', chip: 'Arcade', mine: 'My knocks' };
  const QUANT = { off: 0, '8': .5, '16': .25, '16t': 1 / 6, '32': .125 };
  const DEF = { bpm: 96, bars: 2, quant: '16', strength: 1, swing: 0, human: 0, kit: 'acoustic', countIn: true, metro: 'count', monitor: true, sens: .55,
    latency: null, headphones: false, passes: 'one', classify: 'auto', bassKey: 9, bassMood: 'minor', bassOn: false, stab: false, vol: .9 };
  let S = Object.assign({}, DEF), learned = null, beats = [];
  try { const st = JSON.parse(localStorage.getItem(KEY)) || {}; Object.assign(S, st.S || {}); learned = st.learned || null; beats = st.beats || []; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ S, learned, beats })); } catch (e) {} };

  // ---------- state ----------
  const L = { layers: [], playing: false, loopStart: 0, schedUntil: 0, rec: null, armT: 0, countEnd: 0, own: [], hits: [], lvl: 0, lvlHist: new Float32Array(240), lh: 0,
    teach: null, lat: null, mic: false, nextId: 1, editLayer: null, tapTimes: [] };
  const spb = () => 60 / S.bpm, beatsPerLoop = () => S.bars * 4, loopDur = () => beatsPerLoop() * spb();

  // ---------- audio ----------
  let ac = null, master, comp, noiseBuf = new WeakMap(), myKit = [null, null, null, null], micNode = null, micStream = null, worklet = null;
  function audio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return ac; }
    ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    master = ac.createGain(); master.gain.value = S.vol; comp = ac.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 3.5;
    master.connect(comp); comp.connect(ac.destination);
    loadMyKit();
    return ac;
  }
  function noise(ctx) { let b = noiseBuf.get(ctx); if (!b) { b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noiseBuf.set(ctx, b); } return b; }

  // every voice takes its own context so the WAV export can render offline
  function voice(ctx, dest, kit, pad, t, vel) {
    const o = ctx.createGain(); o.gain.value = .9 * vel; let bus = o;
    if (kit === 'lofi') { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; const sh = ctx.createWaveShaper(); const c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; c[i] = Math.round(x * 6) / 6; } sh.curve = c; o.connect(sh); sh.connect(lp); lp.connect(dest); }
    else o.connect(dest);
    const osc = (type, f) => { const x = ctx.createOscillator(); x.type = type; x.frequency.value = f; return x; };
    const env = (node, a, d, peak = 1) => { const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(peak, t + a); gg.gain.exponentialRampToValueAtTime(.0008, t + a + d); node.connect(gg); gg.connect(bus); return gg; };
    const nz = (type, f, q, a, d, peak) => { const n = ctx.createBufferSource(); n.buffer = noise(ctx); const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; n.connect(fl); env(fl, a, d, peak); n.start(t, Math.random() * .4); n.stop(t + a + d + .05); return fl; };
    const tone = (type, f0, f1, sweep, a, d, peak) => { const x = osc(type, f0); if (f1) x.frequency.exponentialRampToValueAtTime(f1, t + sweep); env(x, a, d, peak); x.start(t); x.stop(t + a + d + .05); return x; };
    const k = kit === 'lofi' ? 'acoustic' : kit;
    if (k === 'mine' && myKit[pad]) { const s = ctx.createBufferSource(); s.buffer = myKit[pad]; if (myKit[pad].sampleRate !== ctx.sampleRate) {} s.connect(bus); s.start(t); return; }
    const K = k === 'mine' ? 'acoustic' : k;
    if (pad === 0) {
      if (K === 'acoustic') { tone('sine', 120, 48, .12, .002, .38, 1); nz('lowpass', 1500, .7, .001, .02, .4); }
      else if (K === 'e808') { const x = tone('sine', 64, 44, .5, .002, .95, 1.1); tone('sine', 160, 60, .03, .001, .05, .6); }
      else if (K === 'electro') { tone('square', 150, 40, .07, .001, .18, .55); tone('sine', 90, 45, .1, .001, .25, .8); }
      else if (K === 'kitchen') { tone('sine', 170, 120, .2, .001, .35, .9); nz('bandpass', 420, 6, .001, .4, .5); }
      else if (K === 'beatbox') { nz('lowpass', 260, 1, .004, .12, 1.4); tone('sine', 95, 55, .1, .003, .16, .9); }
      else if (K === 'chip') { tone('square', 160, 40, .09, .001, .16, .45); }
    } else if (pad === 1) {
      if (K === 'acoustic') { nz('bandpass', 1900, .8, .001, .2, .9); tone('triangle', 200, 150, .06, .001, .12, .6); }
      else if (K === 'e808') { nz('highpass', 1400, .5, .001, .22, .7); tone('sine', 240, 190, .05, .001, .14, .7); }
      else if (K === 'electro') { nz('highpass', 2500, .5, .001, .14, .85); tone('triangle', 260, 180, .03, .001, .07, .5); }
      else if (K === 'kitchen') { [520, 790, 1130, 1660].forEach((f, i) => tone('sine', f, 0, 0, .001, .45 - i * .07, .35)); nz('highpass', 3000, .5, .001, .06, .3); }
      else if (K === 'beatbox') { nz('bandpass', 1300, .6, .006, .16, 1.2); }
      else if (K === 'chip') { nz('highpass', 900, .5, .001, .12, .5); tone('square', 220, 110, .05, .001, .06, .25); }
    } else if (pad === 2) {
      if (K === 'acoustic') nz('highpass', 7800, .7, .001, .06, .55);
      else if (K === 'e808') { [205.3, 304.4, 369.6, 522.7, 540, 800].forEach(f => { const x = osc('square', f * 1.6); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000; x.connect(hp); env(hp, .001, .06, .14); x.start(t); x.stop(t + .1); }); }
      else if (K === 'electro') nz('highpass', 10000, .5, .001, .035, .6);
      else if (K === 'kitchen') { [3200, 4700, 6100].forEach(f => tone('sine', f, 0, 0, .001, .09, .18)); }
      else if (K === 'beatbox') nz('highpass', 5500, .8, .01, .08, 1);
      else if (K === 'chip') nz('highpass', 6000, .5, .001, .03, .45);
    } else {
      if (K === 'acoustic') { tone('sine', 1700, 0, 0, .001, .05, .6); tone('triangle', 420, 0, 0, .001, .04, .4); }
      else if (K === 'e808') { [0, .012, .024].forEach(dt => { const n = ctx.createBufferSource(); n.buffer = noise(ctx); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.2; const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t + dt); gg.gain.linearRampToValueAtTime(.8, t + dt + .001); gg.gain.exponentialRampToValueAtTime(.001, t + dt + (dt === .024 ? .16 : .02)); n.connect(f); f.connect(gg); gg.connect(bus); n.start(t + dt); n.stop(t + dt + .2); }); }
      else if (K === 'electro') tone('sine', 1300, 180, .08, .001, .1, .6);
      else if (K === 'kitchen') { tone('sine', 2050, 0, 0, .001, .7, .3); tone('sine', 3110, 0, 0, .001, .5, .18); }
      else if (K === 'beatbox') tone('sine', 900, 600, .02, .001, .03, .8);
      else if (K === 'chip') tone('triangle', 880, 1760, .03, .001, .06, .4);
    }
  }
  function click(ctx, dest, t, accent) { const x = ctx.createOscillator(); x.type = 'square'; x.frequency.value = accent ? 1760 : 1100; const gg = ctx.createGain(); gg.gain.setValueAtTime(.18, t); gg.gain.exponentialRampToValueAtTime(.001, t + .04); x.connect(gg); gg.connect(dest); x.start(t); x.stop(t + .05); }
  function bassNote(ctx, dest, midi, t, dur, vel) {
    const f = 440 * Math.pow(2, (midi - 69) / 12); const a = ctx.createOscillator(), b = ctx.createOscillator(); a.type = 'sawtooth'; b.type = 'sine'; a.frequency.value = f; b.frequency.value = f;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4; lp.frequency.setValueAtTime(f * 8, t); lp.frequency.exponentialRampToValueAtTime(f * 2, t + .15);
    const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(.45 * vel, t + .008); gg.gain.setValueAtTime(.45 * vel, t + Math.max(.05, dur - .04)); gg.gain.exponentialRampToValueAtTime(.001, t + dur + .06);
    a.connect(lp); b.connect(gg); lp.connect(gg); gg.connect(dest); [a, b].forEach(x => { x.start(t); x.stop(t + dur + .1); });
  }
  function stabChord(ctx, dest, notes, t, vel) {
    notes.forEach(m => { const f = 440 * Math.pow(2, (m - 69) / 12); const a = ctx.createOscillator(); a.type = 'sawtooth'; a.frequency.value = f; a.detune.value = (Math.random() - .5) * 12;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(.09 * vel, t + .01); gg.gain.exponentialRampToValueAtTime(.001, t + .35);
      a.connect(lp); lp.connect(gg); gg.connect(dest); a.start(t); a.stop(t + .4); });
  }

  // ---------- song helper: bass on the kicks, chords on the snares ----------
  const PROG = { minor: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], major: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], dreamy: [[0, 4, 7, 11], [5, 9, 12, 16], [2, 5, 9, 12], [7, 11, 14, 17]] };
  function songEvents() {
    if (!S.bassOn && !S.stab) return [];
    const kicks = [], snares = []; for (const ly of audible()) for (const h of ly.hits) { if (h.pad === 0) kicks.push(h.pos); if (h.pad === 1) snares.push(h.pos); }
    const ev = []; const prog = PROG[S.bassMood] || PROG.minor; const root = 36 + S.bassKey;
    const chordAt = pos => prog[Math.floor(pos / 4) % prog.length] || prog[0];
    if (S.bassOn) {
      const ks = [...new Set(kicks.map(k => Math.round(k * 48) / 48))].sort((a, b) => a - b);
      if (!ks.length) for (let b = 0; b < beatsPerLoop(); b += 2) ks.push(b);
      ks.forEach((p, i) => { const next = ks[i + 1] ?? (ks[0] + beatsPerLoop()); const c = chordAt(p); const oct = i % 4 === 3 ? 12 : 0; ev.push({ kind: 'bass', pos: p, midi: root + c[0] + oct, dur: Math.min(next - p, 2) * .92 }); });
    }
    if (S.stab) [...new Set(snares.map(k => Math.round(k * 48) / 48))].forEach(p => { const c = chordAt(p); ev.push({ kind: 'stab', pos: p, notes: c.map(x => root + 24 + x) }); });
    return ev;
  }

  // ---------- the loop ----------
  function audible() { const solo = L.layers.some(l => l.solo); return L.layers.filter(l => solo ? l.solo : !l.mute); }
  function swingOffset(pos) {
    if (!S.swing) return 0; const q = QUANT[S.quant] || .25;
    if (q >= .5) { const f = pos % 1; return Math.abs(f - .5) < .02 ? S.swing * spb() * .33 : 0; }
    const f = pos % .5; return Math.abs(f - .25) < .02 ? S.swing * spb() * .17 : 0;
  }
  let schedTimer = 0;
  function startLoop(at) { audio(); L.playing = true; L.loopStart = at; L.schedUntil = at; clearInterval(schedTimer); schedTimer = setInterval(schedule, 25); schedule(); $('btnPlay').textContent = '❚❚'; $('btnPlay').setAttribute('aria-label', 'Stop'); }
  function stopLoop() { L.playing = false; clearInterval(schedTimer); $('btnPlay').textContent = '▶'; $('btnPlay').setAttribute('aria-label', 'Play'); if (L.rec) endRecord(); }
  function schedule() {
    if (!L.playing) return;
    const to = ac.currentTime + .14; const from = Math.max(L.schedUntil, ac.currentTime - .01);
    const b0 = (from - L.loopStart) / spb(), b1 = (to - L.loopStart) / spb(), N = beatsPerLoop();
    const occ = (pos, fn) => { for (let k = Math.ceil((b0 - pos) / N); pos + k * N < b1; k++) fn(L.loopStart + (pos + k * N) * spb()); };
    for (const ly of audible()) for (const h of ly.hits) occ(h.pos, t => { const tt = t + swingOffset(h.pos) + (S.human ? (Math.random() - .5) * S.human * .03 : 0); if (tt >= from - .005) { voice(ac, master, S.kit, h.pad, Math.max(ac.currentTime, tt), h.vel * (S.human ? 1 - Math.random() * S.human * .3 : 1)); L.own.push(tt); flashAt(tt, h.pad, h.vel); } });
    for (const e of songEvents()) occ(e.pos, t => { if (t < from - .005) return; if (e.kind === 'bass') bassNote(ac, master, e.midi, Math.max(ac.currentTime, t), e.dur * spb(), .9); else stabChord(ac, master, e.notes, Math.max(ac.currentTime, t), .8); });
    if (S.metro === 'always' || (S.metro === 'rec' && L.rec)) for (let b = Math.ceil(b0); b < b1; b++) { const t = L.loopStart + b * spb(); click(ac, master, t, ((b % N) + N) % N % 4 === 0); L.own.push(t); }
    L.schedUntil = to;
    if (L.own.length > 400) L.own.splice(0, L.own.length - 200);
    if (L.rec && L.rec.stopAt && ac.currentTime >= L.rec.stopAt) endRecord();
  }
  const flashes = [];
  function flashAt(t, pad, vel) { flashes.push({ t, pad, vel }); if (flashes.length > 80) flashes.shift(); }
  function posAt(t) { const N = beatsPerLoop(); return (((t - L.loopStart) / spb()) % N + N) % N; }
  function quantise(pos) {
    const q = QUANT[S.quant]; if (!q) return pos;
    const snapped = Math.round(pos / q) * q; return pos + (snapped - pos) * S.strength;
  }

  // ---------- recording ----------
  function armRecord() {
    audio();
    if (L.rec) { endRecord(); return; }
    const layer = { id: L.nextId++, hits: [], mute: false, solo: false, color: LCOL[L.layers.length % LCOL.length], name: 'Layer ' + (L.layers.length + 1) };
    L.layers.push(layer); renderLayers();
    const now = ac.currentTime + .1;
    if (!L.playing) {
      const ci = S.countIn ? 4 * spb() : 0;
      if (S.countIn) for (let b = 0; b < 4; b++) { const t = now + b * spb(); click(ac, master, t, b === 0); L.own.push(t); countFlash(t, 4 - b); }
      startLoop(now + ci);
      L.rec = { layer, from: now + ci, stopAt: S.passes === 'one' ? now + ci + loopDur() : 0 };
      setRecUI('wait'); setTimeout(() => L.rec && setRecUI('on'), ci * 1000);
    } else {
      // join at the next bar line
      const b = (ac.currentTime - L.loopStart) / spb(); const next = Math.ceil((b + .05) / 4) * 4; const at = L.loopStart + next * spb();
      for (let k = 0; k < 4 && S.countIn; k++) { const t = at - (4 - k) * spb(); if (t > ac.currentTime) countFlash(t, 4 - k); }
      L.rec = { layer, from: at, stopAt: S.passes === 'one' ? at + loopDur() : 0 };
      setRecUI('wait'); setTimeout(() => L.rec && setRecUI('on'), Math.max(0, (at - ac.currentTime) * 1000));
    }
  }
  function endRecord() {
    const r = L.rec; if (!r) return; L.rec = null; setRecUI('');
    if (!r.layer.hits.length) { L.layers = L.layers.filter(l => l !== r.layer); toast('Nothing was heard, so no layer was added. Try knocking a little harder, or raise the sensitivity.'); }
    else toast(`${r.layer.name}: ${r.layer.hits.length} hits. Record again to layer on top.`);
    renderLayers(); persistLast();
  }
  function setRecUI(st) { const b = $('btnRec'); b.classList.toggle('on', st === 'on'); b.classList.toggle('wait', st === 'wait'); b.querySelector('span').textContent = st === 'on' ? 'Stop' : st === 'wait' ? 'Get ready' : 'Record'; }
  function countFlash(t, n) { const d = Math.max(0, (t - ac.currentTime) * 1000); setTimeout(() => { const e = $('big'); e.className = 'big count'; e.textContent = n; e.style.color = ''; setTimeout(() => { if (e.textContent == n) e.textContent = ''; }, spb() * 900); }, d); }

  // a hit arrives, from the mic or a pad
  function onHit(pad, vel, t, fromMic) {
    audio();
    if (L.teach) return teachHit(fromMic, t);
    if (L.lat) return latHit(t);
    if (S.monitor || !fromMic) voice(ac, master, S.kit, pad, ac.currentTime + .002, vel);
    showHit(pad, vel);
    if (L.tapTimes && $('panel').dataset.tap === '1') tapTempo();
    if (L.rec && L.playing) {
      if (t < L.rec.from - spb() * .3) return;
      let pos = t < L.rec.from ? 0 : posAt(t);
      pos = quantise(pos); if (pos >= beatsPerLoop() - 1e-6) pos = 0;
      const hs = L.rec.layer.hits; if (hs.some(h => h.pad === pad && Math.abs(h.pos - pos) < .04)) return;
      hs.push({ pad, pos, vel }); renderLayers();
    }
  }
  function showHit(pad, vel) {
    const e = $('big'); e.className = 'big'; e.textContent = PADS[pad].toUpperCase(); e.style.color = PCOL[pad]; e.style.opacity = .5 + vel * .5;
    clearTimeout(showHit.t); showHit.t = setTimeout(() => { if (e.textContent === PADS[pad].toUpperCase()) e.textContent = ''; }, 260);
    const p = document.querySelector(`.pad[data-p="${pad}"]`); p.classList.add('hit'); setTimeout(() => p.classList.remove('hit'), 90);
    L.hits.push({ t: performance.now(), pad, vel });
  }

  // ---------- the mic and the hit detector ----------
  const WORKLET = `
  class Knock extends AudioWorkletProcessor {
    constructor() { super(); this.env = 0; this.slow = .002; this.hold = 0; this.cap = null; this.n = 0; this.floor = .02; this.ratio = 6; this.refr = .07; this.rawLen = 0; this.lv = 0;
      this.port.onmessage = e => Object.assign(this, e.data); }
    feats(c) {
      let e = 0, zc = 0, lp = 0, el = 0, eh = 0, prev = 0, e1 = 0, e2 = 0; const n = 1024, half = n / 2, a = Math.exp(-2 * Math.PI * 180 / sampleRate);
      for (let i = 0; i < n; i++) { const x = c[i]; e += x * x; if ((x >= 0) !== (prev >= 0)) zc++; lp = a * lp + (1 - a) * x; el += lp * lp; const d = x - prev; eh += d * d; prev = x; if (i < half) e1 += x * x; else e2 += x * x; }
      e = e || 1e-9; return [zc / n, el / e, Math.min(4, eh / e), e2 / (e1 || 1e-9), Math.sqrt(e / n)];
    }
    process(ins) {
      const x = ins[0] && ins[0][0]; if (!x) return true;
      for (let i = 0; i < x.length; i++) {
        const s = x[i], a = s < 0 ? -s : s;
        this.env = a > this.env ? a : this.env * .9993; this.slow = this.slow * .9997 + a * .0003;
        if (this.hold > 0) this.hold--;
        if (this.cap) {
          if (this.ci < this.cap.length) { this.cap[this.ci++] = s; if (a > this.peak) this.peak = a; }
          if (this.ci === 1024 && !this.sent) { this.sent = 1; this.port.postMessage({ type: 'hit', t: this.t0, f: this.feats(this.cap), peak: this.peak }); }
          if (this.ci >= this.cap.length) { if (this.cap.length > 1024) this.port.postMessage({ type: 'raw', t: this.t0, raw: this.cap, sr: sampleRate }); this.cap = null; }
        } else if (this.hold === 0 && a > this.floor && a > this.slow * this.ratio) {
          this.cap = new Float32Array(Math.max(1024, this.rawLen)); this.ci = 0; this.sent = 0; this.peak = a; this.t0 = currentTime + i / sampleRate; this.hold = Math.floor(sampleRate * this.refr);
          // keep the few samples before the trigger so the attack is not cut
          this.cap[this.ci++] = s;
        }
      }
      if (++this.lv % 6 === 0) this.port.postMessage({ type: 'lvl', v: this.env });
      return true;
    }
  }
  registerProcessor('knock-detector', Knock);`;
  function detectorParams() { return { floor: .004 + (1 - S.sens) * .07, ratio: 3 + (1 - S.sens) * 8, refr: L.teach ? .3 : .075, rawLen: L.teach ? Math.round((ac ? ac.sampleRate : 48000) * .4) : 0 }; }
  async function startMic() {
    audio();
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: !S.headphones, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    } catch (e) { $('startNote').textContent = e && e.name === 'NotAllowedError' ? 'The mic was blocked. You can allow it in your browser settings, or use the pads.' : 'No mic was found. You can still use the pads.'; return false; }
    if (!worklet) { const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' })); await ac.audioWorklet.addModule(url); }
    if (micNode) micNode.disconnect();
    micNode = ac.createMediaStreamSource(micStream);
    worklet = worklet || new AudioWorkletNode(ac, 'knock-detector', { numberOfInputs: 1, numberOfOutputs: 0 });
    micNode.connect(worklet);
    worklet.port.onmessage = e => { const m = e.data; if (m.type === 'lvl') L.lvl = m.v; else if (m.type === 'hit') micHit(m); else if (m.type === 'raw') rawHit(m); };
    worklet.port.postMessage(detectorParams());
    L.mic = true; $('micState').textContent = 'Listening'; $('micState').classList.add('on');
    return true;
  }
  function stopMic() { if (micStream) micStream.getTracks().forEach(t => t.stop()); micStream = null; L.mic = false; $('micState').textContent = 'Mic off'; $('micState').classList.remove('on'); }
  function latencyComp() { return S.latency != null ? S.latency : ((ac && ac.outputLatency) || 0) + ((ac && ac.baseLatency) || 0) + .018; }
  function micHit(m) {
    // ignore our own sounds coming back through the speaker
    const t = m.t - latencyComp();
    if (!S.headphones) for (const o of L.own) if (Math.abs((m.t - ((ac.outputLatency || 0) + (ac.baseLatency || 0) + .01)) - o) < .03 && m.peak < .5) return;
    const pad = classify(m.f); const vel = Math.max(.3, Math.min(1, (Math.log10(m.peak) + 2.3) / 2));
    L.lastFeat = m.f; L.lastT = m.t; onHit(pad, vel, t, true);
  }
  function featVec(f) { return [Math.log(f[0] + .002), f[1], Math.log(f[2] + .01), Math.log(f[3] + .05) * .5]; }
  function classify(f) {
    if (S.classify === 'learned' && learned && learned.c.some(Boolean)) {
      const v = featVec(f); let best = 0, bd = 1e9;
      learned.c.forEach((c, i) => { if (!c) return; let d = 0; for (let k = 0; k < v.length; k++) d += Math.pow((v[k] - c[k]) / (learned.sd[k] || 1), 2); if (d < bd) { bd = d; best = i; } });
      return best;
    }
    const [zcr, low, hi] = f;
    if (low > .45 && zcr < .06) return 0;
    if (zcr > .22 || hi > 1.1) return 2;
    if (low > .25 && zcr < .1) return 3;
    return 1;
  }

  // ---------- teaching: four knocks for each sound ----------
  function startTeach() {
    if (!L.mic) { toast('Teaching needs the mic. Turn it on first.'); return; }
    if (L.playing) stopLoop();
    L.teach = { pad: 0, samples: [[], [], [], []], raws: [[], [], [], []], times: [[], [], [], []] };
    worklet.port.postMessage(detectorParams()); $('teach').hidden = false; teachRender();
  }
  const TEACH_TIPS = ['a low thump, like the heel of your hand on the table', 'a sharper knock, like your knuckles', 'something light and clicky, like a fingernail or a pen', 'anything else: a clap, a tongue click, a cup'];
  function teachRender() {
    const T = L.teach; const p = T.pad;
    $('teachHead').textContent = `Teach ${PADS[p].toLowerCase()}`;
    $('teachText').textContent = `Knock 4 times for ${PADS[p].toLowerCase()}: ${TEACH_TIPS[p]}.`;
    $('teachDots').innerHTML = [0, 1, 2, 3].map(i => `<i class="${i < T.samples[p].length ? 'on' : ''}"></i>`).join('');
    document.querySelectorAll('.pad').forEach(e => e.classList.toggle('target', +e.dataset.p === p));
  }
  function teachHit(fromMic) {
    const T = L.teach; if (!fromMic || !L.lastFeat || T.samples[T.pad].length >= 4) return;
    T.samples[T.pad].push(featVec(L.lastFeat)); T.times[T.pad].push(L.lastT); showHit(T.pad, .9); teachRender();
    if (T.samples[T.pad].length === 4) { const p = T.pad; setTimeout(() => { if (L.teach === T && T.pad === p) teachNext(); }, 500); }
  }
  function rawHit(m) {
    const T = L.teach || L.lastTeach; if (!T) return; const p = T.times.findIndex(ts => ts.includes(m.t)); if (p < 0) return;
    T.raws[p].push({ raw: m.raw, sr: m.sr, peak: m.raw.reduce((a, b) => Math.max(a, Math.abs(b)), 0) });
  }
  function teachNext() {
    const T = L.teach; if (!T) return;
    if (T.pad < 3) { T.pad++; teachRender(); return; }
    L.lastTeach = T; L.teach = null; $('teachText').textContent = 'Learning your sounds…'; setTimeout(() => finishTeach(T), 500);
  }
  function finishTeach(T) {
    L.lastTeach = null; $('teach').hidden = true; document.querySelectorAll('.pad').forEach(e => e.classList.remove('target'));
    worklet.port.postMessage(detectorParams());
    const all = T.samples.flat(); if (all.length < 4) { toast('Not enough knocks to learn from. Try again in a quieter spot.'); return; }
    const dims = all[0].length; const mean = Array(dims).fill(0); all.forEach(v => v.forEach((x, k) => mean[k] += x / all.length));
    const sd = mean.map((m, k) => Math.sqrt(all.reduce((a, v) => a + (v[k] - m) ** 2, 0) / all.length) || 1);
    const c = T.samples.map(ss => ss.length ? mean.map((_, k) => ss.reduce((a, v) => a + v[k], 0) / ss.length) : null);
    // keep the loudest knock of each as your own drum sample
    const kit = T.raws.map(rs => { if (!rs.length) return null; const r = rs.reduce((a, b) => b.peak > a.peak ? b : a); return trimRaw(r.raw, r.peak); });
    learned = { c, sd, kit: kit.map(k => k && Array.from(k.data.filter((_, i) => i % 2 === 0)).map(x => Math.round(x * 3000) / 3000)), sr: T.raws.find(r => r.length) ? T.raws.find(r => r.length)[0].sr / 2 : 24000 };
    S.classify = 'learned'; save(); loadMyKit();
    toast('Learned. Knock now tells your sounds apart. Try the kit called My knocks.');
  }
  function trimRaw(raw, peak) {
    let end = raw.length; const thr = peak * .03; while (end > 400 && Math.abs(raw[end - 1]) < thr) end--;
    const out = new Float32Array(end); const g = .9 / (peak || 1);
    for (let i = 0; i < end; i++) { const fade = i > end - 300 ? (end - i) / 300 : 1; out[i] = raw[i] * g * fade; }
    return { data: out };
  }
  function loadMyKit() {
    if (!ac || !learned || !learned.kit) return;
    myKit = learned.kit.map(arr => { if (!arr || !arr.length) return null; const b = ac.createBuffer(1, arr.length, learned.sr); b.getChannelData(0).set(arr); return b; });
  }

  // ---------- timing check ----------
  function startLatency() {
    if (!L.mic) { toast('The timing check needs the mic.'); return; }
    if (L.playing) stopLoop(); $('latency').hidden = false; $('latText').textContent = 'Knock taps out eight clicks. Knock on the table in time with them.'; $('latDots').innerHTML = '<i></i>'.repeat(8);
  }
  function runLatency() {
    audio(); const t0 = ac.currentTime + .4, step = 60 / 100; L.lat = { clicks: [], got: [] };
    for (let i = 0; i < 8; i++) { const t = t0 + i * step; click(ac, master, t, i % 4 === 0); L.lat.clicks.push(t); }
    setTimeout(() => { const d = L.lat; L.lat = null; if (!d) return; if (d.got.length < 4) { $('latText').textContent = 'Not enough knocks came through. Try again a bit louder.'; return; }
      d.got.sort((a, b) => a - b); const med = d.got[Math.floor(d.got.length / 2)]; S.latency = Math.max(0, Math.min(.4, med)); save();
      $('latText').textContent = `Done. Knock will move your hits ${Math.round(S.latency * 1000)} ms earlier so they land on the beat.`; }, (8 * step + 1.2) * 1000);
  }
  function latHit(t) {
    // t already has the old correction taken off, so add it back
    const raw = t + latencyComp(); const d = L.lat; let best = null;
    for (const c of d.clicks) { const off = raw - c; if (off > -.15 && off < .45 && (best === null || Math.abs(off) < Math.abs(best))) best = off; }
    if (best !== null) { d.got.push(best); $('latDots').innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="${i < d.got.length ? 'on' : ''}"></i>`).join(''); }
  }

  // ---------- drawing ----------
  const scope = $('scope'), sg = scope.getContext('2d'), roll = $('roll'), rg = roll.getContext('2d');
  let DPR = 1;
  function fit(c, ctx) { const r = c.getBoundingClientRect(); DPR = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(r.width * DPR) || c.height !== Math.round(r.height * DPR)) { c.width = Math.round(r.width * DPR); c.height = Math.round(r.height * DPR); } ctx.setTransform(DPR, 0, 0, DPR, 0, 0); return [r.width, r.height]; }
  function rows() { const n = (S.bassOn || S.stab) ? 5 : 4; return n; }
  function draw() {
    requestAnimationFrame(draw);
    // input level and recent hits
    const [w, h] = fit(scope, sg); sg.clearRect(0, 0, w, h);
    L.lvlHist[L.lh++ % 240] = L.lvl; L.lvl *= .9;
    sg.beginPath(); for (let i = 0; i < 240; i++) { const v = L.lvlHist[(L.lh + i) % 240]; const x = i / 239 * w, y = h / 2 - Math.min(1, Math.sqrt(v) * 1.6) * h * .45; i ? sg.lineTo(x, y) : sg.moveTo(x, y); }
    for (let i = 239; i >= 0; i--) { const v = L.lvlHist[(L.lh + i) % 240]; sg.lineTo(i / 239 * w, h / 2 + Math.min(1, Math.sqrt(v) * 1.6) * h * .45); }
    sg.fillStyle = 'rgba(255,138,61,.25)'; sg.fill();
    const now = performance.now(); L.hits = L.hits.filter(x => now - x.t < 1200);
    for (const x of L.hits) { const a = 1 - (now - x.t) / 1200; sg.strokeStyle = PCOL[x.pad] + Math.round(a * 255).toString(16).padStart(2, '0'); sg.lineWidth = 3; sg.beginPath(); sg.arc(w * (.15 + x.pad * .233), h / 2, 10 + (1 - a) * h * .7 * x.vel, 0, 7); sg.stroke(); }
    if (S.sens && L.mic) { const fl = .004 + (1 - S.sens) * .07; const y = h / 2 - Math.min(1, Math.sqrt(fl) * 1.6) * h * .45; sg.strokeStyle = 'rgba(255,255,255,.18)'; sg.setLineDash([3, 5]); sg.beginPath(); sg.moveTo(0, y); sg.lineTo(w, y); sg.stroke(); sg.setLineDash([]); }
    // the loop
    const [W, H] = fit(roll, rg); rg.clearRect(0, 0, W, H);
    const N = beatsPerLoop(), R = rows(), lab = 46, gx = lab, gw = W - lab - 8, top = 8, rh = (H - top - 8) / R;
    const names = [...PADS, S.bassOn ? 'Bass' : 'Chords'];
    for (let r = 0; r < R; r++) { rg.fillStyle = r % 2 ? 'rgba(255,255,255,.02)' : 'rgba(255,255,255,.035)'; rg.fillRect(gx, top + r * rh, gw, rh); rg.fillStyle = r < 4 ? PCOL[r] : '#5ef0a0'; rg.font = '700 11px system-ui'; rg.textAlign = 'left'; rg.textBaseline = 'middle'; rg.fillText(names[r], 8, top + r * rh + rh / 2); }
    const steps = N * 4;
    for (let s = 0; s <= steps; s++) { const x = gx + s / steps * gw; rg.strokeStyle = s % 16 === 0 ? 'rgba(255,255,255,.35)' : s % 4 === 0 ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.05)'; rg.lineWidth = s % 16 === 0 ? 1.5 : 1; rg.beginPath(); rg.moveTo(x, top); rg.lineTo(x, top + R * rh); rg.stroke(); }
    const cw = Math.max(4, gw / steps * .82);
    L.layers.forEach(ly => {
      const dim = audible().includes(ly) ? 1 : .25;
      for (const hh of ly.hits) { const x = gx + hh.pos / N * gw, y = top + hh.pad * rh; rg.globalAlpha = dim * (.45 + .55 * hh.vel); rg.fillStyle = PCOL[hh.pad]; rr(rg, x + 1, y + rh * .16, cw, rh * .68, 4); rg.fill(); rg.globalAlpha = dim; rg.fillStyle = ly.color; rg.fillRect(x + 1, y + rh * .84 - 3, cw, 3); }
    });
    rg.globalAlpha = 1;
    if (R === 5) for (const e of songEvents()) { const x = gx + e.pos / N * gw, y = top + 4 * rh; rg.fillStyle = '#5ef0a0'; rg.globalAlpha = .75; rr(rg, x + 1, y + rh * .2, e.kind === 'bass' ? Math.max(cw, e.dur / N * gw - 2) : cw, rh * .6, 4); rg.fill(); rg.globalAlpha = 1; }
    if (L.playing && ac) { const p = posAt(ac.currentTime - ((ac.outputLatency || 0))); if (ac.currentTime >= L.loopStart) { const x = gx + p / N * gw; rg.fillStyle = L.rec ? '#ff3b3b' : '#fff'; rg.fillRect(x - 1, top, 2, R * rh); } }
    if (!L.layers.length) { rg.fillStyle = 'rgba(255,255,255,.45)'; rg.font = '600 13px system-ui'; rg.textAlign = 'center'; rg.fillText(L.mic ? 'Press Record, wait for four clicks, then knock out a beat.' : 'Press Record and tap the pads, or tap squares here.', gx + gw / 2, top + R * rh / 2); }
  }
  function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  // tap the grid to add or remove a hit
  roll.addEventListener('pointerdown', e => {
    audio(); const r = roll.getBoundingClientRect(); const W = r.width, H = r.height; const N = beatsPerLoop(), R = rows(), gx = 46, gw = W - 46 - 8, top = 8, rh = (H - 16) / R;
    const x = e.clientX - r.left - gx, y = e.clientY - r.top - top; if (x < 0 || x > gw) return; const pad = Math.floor(y / rh); if (pad < 0 || pad > 3) return;
    const q = QUANT[S.quant] || .25; const raw = x / gw * N; const pos = Math.min(N - q, Math.floor(raw / q) * q);
    for (const ly of L.layers) { const i = ly.hits.findIndex(h => h.pad === pad && h.pos >= pos - 1e-6 && h.pos < pos + q - 1e-6); if (i >= 0) { ly.hits.splice(i, 1); if (!ly.hits.length) L.layers = L.layers.filter(l => l !== ly); renderLayers(); persistLast(); return; } }
    let ly = L.layers.find(l => l.id === L.editLayer); if (!ly) { ly = { id: L.nextId++, hits: [], mute: false, solo: false, color: LCOL[L.layers.length % LCOL.length], name: 'Taps' }; L.layers.push(ly); L.editLayer = ly.id; }
    ly.hits.push({ pad, pos, vel: .85 }); voice(ac, master, S.kit, pad, ac.currentTime + .005, .85); renderLayers(); persistLast();
  });

  // ---------- layers list ----------
  function renderLayers() {
    const box = $('layers'); box.textContent = '';
    if (!L.layers.length) { box.innerHTML = '<span class="empty">No layers yet</span>'; return; }
    L.layers.forEach(ly => {
      const d = document.createElement('div'); d.className = 'layer' + (ly.mute ? ' muted' : '') + (ly.solo ? ' solo' : '');
      d.innerHTML = `<i style="background:${ly.color}"></i><span>${ly.name} · ${ly.hits.length}</span><button data-a="m" class="${ly.mute ? 'on' : ''}">M</button><button data-a="s" class="${ly.solo ? 'on' : ''}">S</button><button data-a="x" aria-label="Delete layer">×</button>`;
      d.onclick = e => { const a = e.target.dataset.a; if (a === 'm') ly.mute = !ly.mute; else if (a === 's') ly.solo = !ly.solo; else if (a === 'x') L.layers = L.layers.filter(l => l !== ly); else return; renderLayers(); persistLast(); };
      box.append(d);
    });
  }

  // ---------- extras ----------
  function addGroove() {
    const N = beatsPerLoop(); const v = Math.floor(Math.random() * 4); const hits = [];
    const busy = L.layers.reduce((a, l) => a + l.hits.length, 0) > N * 2;
    for (let b = 0; b < N; b += busy || v === 2 ? .25 : .5) { const off = b % 1 !== 0; hits.push({ pad: 2, pos: b, vel: off ? .45 : .7 }); }
    if (v === 1 || v === 3) for (let b = 0; b < N; b += 4) { hits.push({ pad: 1, pos: b + 1.75, vel: .3 }); hits.push({ pad: 1, pos: b + 3.25, vel: .25 }); }
    if (v === 3 || v === 0) for (let b = 0; b < N; b += 4) hits.push({ pad: 3, pos: b + (v ? 2.5 : 3.5), vel: .6 });
    if (!L.layers.some(l => l.hits.some(h => h.pad === 0))) for (let b = 0; b < N; b += 4) { hits.push({ pad: 0, pos: b, vel: .95 }); hits.push({ pad: 0, pos: b + 2.5, vel: .8 }); hits.push({ pad: 1, pos: b + 1, vel: .85 }); hits.push({ pad: 1, pos: b + 3, vel: .85 }); }
    L.layers.push({ id: L.nextId++, hits, mute: false, solo: false, color: LCOL[L.layers.length % LCOL.length], name: ['Hats', 'Ghost notes', 'Fast hats', 'Shuffle'][v] });
    renderLayers(); persistLast(); if (!L.playing) { audio(); startLoop(ac.currentTime + .05); }
    toast('Added a groove layer. Press it again for a different one, or tap M to mute it.');
  }
  async function exportWav() {
    if (!L.layers.length) { toast('Record something first.'); return; }
    const loops = Math.max(1, Math.round(16 / beatsPerLoop())) * 2, sr = 44100, dur = loops * loopDur() + 1.5;
    const oc = new OfflineAudioContext(2, Math.ceil(sr * dur), sr); const m = oc.createGain(); m.gain.value = S.vol; const c = oc.createDynamicsCompressor(); c.threshold.value = -10; c.ratio.value = 3.5; m.connect(c); c.connect(oc.destination);
    if (S.kit === 'mine' && learned && learned.kit) myKitFor(oc);
    const N = beatsPerLoop();
    for (let k = 0; k < loops; k++) {
      for (const ly of audible()) for (const h of ly.hits) voice(oc, m, S.kit, h.pad, .05 + (h.pos + k * N) * spb() + swingOffset(h.pos), h.vel, oc);
      for (const e of songEvents()) { const t = .05 + (e.pos + k * N) * spb(); if (e.kind === 'bass') bassNote(oc, m, e.midi, t, e.dur * spb(), .9); else stabChord(oc, m, e.notes, t, .8); }
    }
    toast('Rendering…');
    const buf = await oc.startRendering(); const blob = wav(buf);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `knock-${S.bpm}bpm-${new Date().toISOString().slice(0, 10)}.wav`; document.body.append(a); a.click(); a.remove();
    toast(`Saved ${loops} loops as a WAV file.`); return blob;
  }
  function myKitFor(ctx) { const saved = myKit; myKit = learned.kit.map(arr => { if (!arr || !arr.length) return null; const b = ctx.createBuffer(1, arr.length, learned.sr); b.getChannelData(0).set(arr); return b; }); setTimeout(() => { myKit = saved; }, 0); }
  function wav(buf) {
    const ch = buf.numberOfChannels, n = buf.length, out = new DataView(new ArrayBuffer(44 + n * ch * 2)); const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * ch * 2, true);
    const data = [...Array(ch)].map((_, i) => buf.getChannelData(i)); let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, data[c][i])); out.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    return new Blob([out], { type: 'audio/wav' });
  }
  function encode() {
    const o = { b: S.bpm, n: S.bars, k: S.kit, s: Math.round(S.swing * 100), q: S.quant, ba: S.bassOn ? 1 : 0, st: S.stab ? 1 : 0, bk: S.bassKey, bm: S.bassMood, l: L.layers.map(l => [l.name, l.hits.map(h => [h.pad, Math.round(h.pos * 48), Math.round(h.vel * 9)])]) };
    return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decode(str) {
    const o = JSON.parse(decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/')))));
    S.bpm = o.b; S.bars = o.n; S.kit = KITS[o.k] ? o.k : 'acoustic'; S.swing = (o.s || 0) / 100; S.quant = o.q || '16'; S.bassOn = !!o.ba; S.stab = !!o.st; if (o.bk != null) S.bassKey = o.bk; if (o.bm) S.bassMood = o.bm;
    L.layers = o.l.map(([name, hs], i) => ({ id: L.nextId++, name, mute: false, solo: false, color: LCOL[i % LCOL.length], hits: hs.map(([pad, p, v]) => ({ pad, pos: p / 48, vel: v / 9 })) }));
  }
  async function share() {
    const url = location.origin + location.pathname + '#b=' + encode();
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'My Knock beat', url }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(url); toast('Link copied. Anyone who opens it hears this beat.'); } catch (e) { prompt('Copy this link', url); }
  }
  function persistLast() { try { const st = JSON.parse(localStorage.getItem(KEY)) || {}; st.last = encode(); st.S = S; st.learned = learned; st.beats = beats; localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  function tapTempo() { const now = performance.now(); L.tapTimes = L.tapTimes.filter(t => now - t < 2500); L.tapTimes.push(now); if (L.tapTimes.length >= 3) { const d = (L.tapTimes[L.tapTimes.length - 1] - L.tapTimes[0]) / (L.tapTimes.length - 1); setBpm(Math.round(60000 / d)); } }
  function setBpm(v) {
    v = Math.max(50, Math.min(220, v)); if (L.playing && ac) { const p = (ac.currentTime - L.loopStart) / spb(); S.bpm = v; L.loopStart = ac.currentTime - p * spb(); L.schedUntil = ac.currentTime; } else S.bpm = v;
    $('bpmTxt').textContent = S.bpm; save(); const o = document.querySelector('[data-k=bpm] .lab span:last-child'); if (o) o.textContent = S.bpm + ' bpm'; const i = document.querySelector('[data-k=bpm] input'); if (i) i.value = S.bpm;
  }

  // ---------- settings panel ----------
  function buildPanel() {
    const b = $('panelBody'); b.textContent = '';
    const grp = t => { const h = document.createElement('div'); h.className = 'grp'; h.textContent = t; b.append(h); };
    const slider = (key, label, min, max, st, fmt, help, after) => { const d = document.createElement('div'); d.className = 'set'; d.dataset.k = key;
      d.innerHTML = `<div class="lab"><span>${label}</span><span></span></div><input type="range" min="${min}" max="${max}" step="${st}">${help ? `<div class="help">${help}</div>` : ''}`;
      const inp = d.querySelector('input'), o = d.querySelector('.lab span:last-child'); inp.value = S[key]; o.textContent = fmt(S[key]);
      inp.oninput = () => { if (key === 'bpm') { setBpm(+inp.value); return; } S[key] = +inp.value; o.textContent = fmt(S[key]); save(); after && after(); }; b.append(d); };
    const choice = (key, label, opts, help, after) => { const d = document.createElement('div'); d.className = 'set'; d.innerHTML = `<div class="lab"><span>${label}</span></div><div class="opts"></div>${help ? `<div class="help">${help}</div>` : ''}`;
      for (const [v, t] of opts) { const btn = document.createElement('button'); btn.textContent = t; if (String(S[key]) === String(v)) btn.classList.add('on'); btn.onclick = () => { S[key] = v; save(); d.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === btn)); after && after(); }; d.querySelector('.opts').append(btn); }
      b.append(d); };
    const toggle = (key, label, help, after) => { const d = document.createElement('label'); d.className = 'set toggle'; d.innerHTML = `<span><span>${label}</span>${help ? `<div class="help">${help}</div>` : ''}</span><input type="checkbox">`;
      const inp = d.querySelector('input'); inp.checked = !!S[key]; inp.onchange = () => { S[key] = inp.checked; save(); after && after(); }; b.append(d); };
    const button = (label, help, fn) => { const d = document.createElement('div'); d.className = 'set'; d.innerHTML = `<div class="opts"><button>${label}</button></div>${help ? `<div class="help">${help}</div>` : ''}`; d.querySelector('button').onclick = fn; b.append(d); return d; };
    grp('Time');
    slider('bpm', 'Tempo', 50, 220, 1, v => v + ' bpm');
    const tap = button('Tap tempo', 'Tap this button, or knock, four times in time.', () => { $('panel').dataset.tap = '1'; tapTempo(); clearTimeout(tap.t); tap.t = setTimeout(() => { $('panel').dataset.tap = ''; }, 4000); });
    choice('bars', 'Loop length', [[1, '1 bar'], [2, '2 bars'], [4, '4 bars']], 'Changing it keeps hits that still fit.', () => { L.layers.forEach(l => l.hits = l.hits.filter(h => h.pos < beatsPerLoop())); renderLayers(); });
    choice('quant', 'Snap hits to', [['off', 'Off'], ['8', 'Eighths'], ['16', 'Sixteenths'], ['16t', 'Triplets'], ['32', '32nds']]);
    slider('strength', 'Snap strength', .25, 1, .05, v => Math.round(v * 100) + '%', 'Lower keeps some of your own feel.');
    slider('swing', 'Swing', 0, .7, .02, v => Math.round(v * 100) + '%');
    slider('human', 'Loosen up', 0, 1, .05, v => Math.round(v * 100) + '%', 'Tiny random shifts in timing and loudness, so it sounds played.');
    toggle('countIn', 'Count in before recording');
    choice('metro', 'Click', [['count', 'Count in only'], ['rec', 'While recording'], ['always', 'Always']]);
    choice('passes', 'Recording stops', [['one', 'After one loop'], ['free', 'When I press Stop']]);
    grp('Sound');
    choice('kit', 'Drum kit', Object.entries(KITS), learned && learned.kit ? '' : 'My knocks uses your own sounds once you teach Knock.', () => { $('kitName').textContent = KITS[S.kit]; });
    slider('vol', 'Volume', 0, 1, .05, v => Math.round(v * 100) + '%', '', () => master && master.gain.setTargetAtTime(S.vol, ac.currentTime, .05));
    grp('Make it a song');
    toggle('bassOn', 'Bass line on the kicks', 'A bass note follows every kick through four chords.', syncSong);
    toggle('stab', 'Chords on the snares', '', syncSong);
    choice('bassKey', 'Key', ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].map((k, i) => [i, k]));
    choice('bassMood', 'Feel', [['minor', 'Moody'], ['major', 'Sunny'], ['dreamy', 'Dreamy']]);
    grp('Listening');
    slider('sens', 'Sensitivity', 0, 1, .05, v => Math.round(v * 100) + '%', 'Raise it for soft taps, lower it in a noisy room. The dotted line on the meter shows the level a knock must pass.', () => worklet && worklet.port.postMessage(detectorParams()));
    toggle('monitor', 'Play the drum as I knock', 'You hear it a little after you knock, because of the mic delay.');
    toggle('headphones', 'I am wearing headphones', 'Turns off the filter that keeps the speaker from triggering hits.', () => { if (L.mic) { stopMic(); startMic(); } });
    choice('classify', 'Telling knocks apart', [['auto', 'By sound'], ['learned', 'What I taught it']], learned ? '' : 'Teach my sounds first to use what you taught it.');
    button('Teach my sounds', 'Knock four times for each drum.', () => { $('panel').hidden = true; startTeach(); });
    button('Check my timing', `Hits are moved ${Math.round(latencyComp() * 1000)} ms earlier to make up for the mic delay.`, () => { $('panel').hidden = true; startLatency(); });
    grp('Saved beats');
    const sv = button('Save this beat', '', () => { if (!L.layers.length) return; beats.unshift({ name: `Beat ${beats.length + 1} · ${S.bpm} bpm · ${KITS[S.kit]}`, code: encode(), at: Date.now() }); beats = beats.slice(0, 20); save(); buildPanel(); toast('Saved.'); });
    const list = document.createElement('div'); list.className = 'beats';
    beats.forEach((bt, i) => { const d = document.createElement('div'); d.innerHTML = '<span></span><button data-a="o">Open</button><button data-a="x">×</button>'; d.querySelector('span').textContent = bt.name;
      d.onclick = e => { if (e.target.dataset.a === 'o') { stopLoop(); decode(bt.code); refreshAll(); $('panel').hidden = true; } else if (e.target.dataset.a === 'x') { beats.splice(i, 1); save(); buildPanel(); } }; list.append(d); });
    sv.append(list);
  }
  function syncSong() { $('btnBass').classList.toggle('on', S.bassOn); }
  function refreshAll() { $('bpmTxt').textContent = S.bpm; $('kitName').textContent = KITS[S.kit]; syncSong(); renderLayers(); save(); }

  let toastT = 0; function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3000); }

  // ---------- wiring ----------
  $('btnMic').onclick = async () => { audio(); $('btnMic').disabled = true; const ok = await startMic(); $('btnMic').disabled = false; if (ok) { $('start').hidden = true; toast('Listening. Knock on the table to try it.'); } };
  $('btnNoMic').onclick = () => { audio(); $('start').hidden = true; $('micState').textContent = 'Pads only'; };
  $('micState').onclick = () => { if (!L.mic) startMic(); };
  $('btnRec').onclick = armRecord;
  $('btnPlay').onclick = () => { audio(); if (L.playing) stopLoop(); else startLoop(ac.currentTime + .06); };
  $('btnUndo').onclick = () => { if (L.rec) endRecord(); L.layers.pop(); renderLayers(); persistLast(); };
  $('btnClear').onclick = () => { if (!L.layers.length) return; if (!confirm('Clear every layer?')) return; stopLoop(); L.layers = []; renderLayers(); persistLast(); };
  $('btnTeach').onclick = startTeach; $('btnTeachSkip').onclick = teachNext; $('btnTeachCancel').onclick = () => { L.teach = null; $('teach').hidden = true; document.querySelectorAll('.pad').forEach(e => e.classList.remove('target')); worklet && worklet.port.postMessage(detectorParams()); };
  $('btnLatGo').onclick = runLatency; $('btnLatCancel').onclick = () => { L.lat = null; $('latency').hidden = true; };
  $('btnFill').onclick = addGroove;
  $('btnBass').onclick = () => { S.bassOn = !S.bassOn; save(); syncSong(); toast(S.bassOn ? 'Bass follows your kicks. Change the key and feel in settings.' : 'Bass off.'); if (S.bassOn && !L.playing && L.layers.length) { audio(); startLoop(ac.currentTime + .05); } };
  $('btnKit').onclick = () => { const ks = Object.keys(KITS).filter(k => k !== 'mine' || (learned && learned.kit)); S.kit = ks[(ks.indexOf(S.kit) + 1) % ks.length]; save(); $('kitName').textContent = KITS[S.kit]; audio(); voice(ac, master, S.kit, 0, ac.currentTime + .01, .9); voice(ac, master, S.kit, 1, ac.currentTime + .25, .9); };
  $('btnWav').onclick = exportWav; $('btnShare').onclick = share;
  $('btnTempo').onclick = () => { buildPanel(); $('panel').hidden = false; };
  $('btnSet').onclick = () => { buildPanel(); $('panel').hidden = false; };
  $('btnClose').onclick = () => { $('panel').hidden = true; };
  document.querySelectorAll('.pad').forEach(p => p.addEventListener('pointerdown', e => { e.preventDefault(); audio(); onHit(+p.dataset.p, .9, ac.currentTime - .01, false); }));
  addEventListener('keydown', e => {
    if (e.repeat || e.target.tagName === 'INPUT') return; const k = e.key.toLowerCase(); const map = { a: 0, s: 1, d: 2, f: 3, j: 0, k: 1, l: 2, ';': 3 };
    if (k in map) { audio(); onHit(map[k], .9, ac.currentTime - .01, false); }
    else if (e.code === 'Space') { e.preventDefault(); $('btnPlay').click(); }
    else if (k === 'r') armRecord(); else if (k === 'z') $('btnUndo').click();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && L.playing) stopLoop(); });

  // open a shared beat, or the last one
  try {
    const h = new URLSearchParams(location.hash.slice(1)).get('b');
    if (h) { decode(h); toast('Someone shared this beat with you. Press play.'); }
    else { const st = JSON.parse(localStorage.getItem(KEY)) || {}; if (st.last) decode(st.last); }
  } catch (e) {}
  refreshAll(); requestAnimationFrame(draw);
  window.__knock = { S, L, onHit, armRecord, endRecord, startLoop, stopLoop, addGroove, exportWav, encode, decode, classify, startMic, startTeach, songEvents, get ac() { return ac; }, get worklet() { return worklet; } };
})();
