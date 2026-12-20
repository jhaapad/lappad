/* Ricochet audio: four small synthesised instruments, a hall reverb and a tempo-synced echo.
   Everything is made in Web Audio at runtime: no samples, no downloads. */
(function (root) {
  'use strict';

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  class Sound {
    constructor() {
      this.ctx = null;
      this.voices = 0;
      this.muted = false;
      this.harpCache = new Map();
    }

    start() {
      if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = this.ctx = new AC({ latencyHint: 'interactive' });

      this.out = ctx.createGain();
      this.out.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5;
      comp.attack.value = 0.004; comp.release.value = 0.2;
      this.lpf = ctx.createBiquadFilter(); this.lpf.type = 'lowpass'; this.lpf.frequency.value = 20000; this.lpf.Q.value = 0.5;
      this.out.connect(this.lpf);
      this.lpf.connect(comp);
      comp.connect(ctx.destination);
      this.comp = comp;
      this.tap = comp; // for recording

      this.bus = ctx.createGain();
      this.bus.gain.value = 0.55;
      this.clean = ctx.createGain();
      this.bus.connect(this.clean);
      this.clean.connect(this.out);
      this.shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 6) * 0.6; }
      this.shaper.curve = curve;
      this.shaper.oversample = '2x';
      this.driveGain = ctx.createGain();
      this.driveGain.gain.value = 0;
      this.bus.connect(this.shaper);
      this.shaper.connect(this.driveGain);
      this.driveGain.connect(this.out);

      // 8-bit crusher: a stepped transfer curve on a parallel path
      this.crusher = ctx.createWaveShaper();
      const cc = new Float32Array(2048);
      for (let i = 0; i < 2048; i++) { const x = i / 1023.5 - 1; cc[i] = Math.round(x * 7) / 7; }
      this.crusher.curve = cc;
      this.crushGain = ctx.createGain(); this.crushGain.gain.value = 0;
      this.bus.connect(this.crusher); this.crusher.connect(this.crushGain); this.crushGain.connect(this.out);
      // vinyl crackle: soft hiss with sparse pops, looped
      const clen = ctx.sampleRate * 4, cb = ctx.createBuffer(1, clen, ctx.sampleRate), cd = cb.getChannelData(0);
      let lp2 = 0;
      for (let i = 0; i < clen; i++) { lp2 += (Math.random() * 2 - 1 - lp2) * 0.08; cd[i] = lp2 * 0.25 + (Math.random() < 0.0004 ? (Math.random() * 2 - 1) * 0.9 : 0); }
      this.crackleSrc = ctx.createBufferSource(); this.crackleSrc.buffer = cb; this.crackleSrc.loop = true;
      const chp = ctx.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 900;
      this.crackleGain = ctx.createGain(); this.crackleGain.gain.value = 0;
      this.crackleSrc.connect(chp); chp.connect(this.crackleGain); this.crackleGain.connect(comp); this.crackleSrc.start();

      // reverb
      this.verb = ctx.createConvolver();
      this.verb.buffer = this.impulse(3.2, 2.4);
      this.verbSend = ctx.createGain();
      this.verbSend.gain.value = 0.32;
      this.bus.connect(this.verbSend);
      this.verbSend.connect(this.verb);
      this.verb.connect(this.out);

      // ping-pong echo
      this.echoSend = ctx.createGain();
      this.echoSend.gain.value = 0.16;
      const dl = this.dl = ctx.createDelay(2), dr = this.dr = ctx.createDelay(2);
      const fb = this.fb = ctx.createGain(); fb.gain.value = 0.38;
      const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 3200;
      const merger = ctx.createChannelMerger(2);
      this.bus.connect(this.echoSend);
      this.echoSend.connect(tone);
      tone.connect(dl);
      dl.connect(dr);
      dr.connect(fb);
      fb.connect(dl);
      dl.connect(merger, 0, 0);
      dr.connect(merger, 0, 1);
      merger.connect(this.out);
      this.setTempo(96);
    }

    get now() { return this.ctx ? this.ctx.currentTime : 0; }
    get running() { return !!this.ctx && this.ctx.state === 'running'; }

    /* fx: { verb, echo, fb, drive } from the current mode */
    setFx(fx) {
      if (!this.ctx || !fx) return;
      const t = this.ctx.currentTime, k = 0.4;
      this.verbSend.gain.setTargetAtTime(fx.verb, t, k);
      this.echoSend.gain.setTargetAtTime(fx.echo, t, k);
      this.fb.gain.setTargetAtTime(fx.fb, t, k);
      this.driveGain.gain.setTargetAtTime(fx.drive, t, k);
      this.clean.gain.setTargetAtTime((1 - fx.drive * 0.55) * (1 - (fx.crush || 0) * 0.6), t, k);
      this.lpf.frequency.setTargetAtTime(fx.lp || 20000, t, k);
      this.crushGain.gain.setTargetAtTime((fx.crush || 0) * 0.8, t, k);
      this.crackleGain.gain.setTargetAtTime((fx.crackle || 0) * 0.12, t, k);
    }

    /* backing parts: drums on the beat, a sustained drone */
    drum(kind, when, vel) {
      if (!this.running || this.muted || this.voices > 46) return;
      const ctx = this.ctx, t = Math.max(when || 0, ctx.currentTime), v = ctx.createGain(); v.connect(this.bus);
      const stops = [];
      if (kind === 'kick') {
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        v.gain.setValueAtTime(0.9 * vel, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.connect(v); stops.push([o, 0.4]);
      } else if (kind === 'snare' || kind === 'hat') {
        const src = ctx.createBufferSource(); src.buffer = this.noise(); const f = ctx.createBiquadFilter(); f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800; f.Q.value = kind === 'hat' ? 0.7 : 0.8;
        src.connect(f); f.connect(v); const len = kind === 'hat' ? 0.05 : 0.18;
        v.gain.setValueAtTime((kind === 'hat' ? 0.18 : 0.45) * vel, t); v.gain.exponentialRampToValueAtTime(0.001, t + len); stops.push([src, len + 0.02]);
        if (kind === 'snare') { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 185; const og = ctx.createGain(); og.gain.setValueAtTime(0.3 * vel, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.09); o.connect(og); og.connect(v); stops.push([o, 0.1]); }
      }
      stops.forEach(([n, d]) => { n.start(t); n.stop(t + d); });
      this.voices++; stops[0][0].onended = () => { this.voices--; v.disconnect(); };
    }
    setDrone(midi) {
      if (!this.ctx) return;
      const ctx = this.ctx, t = ctx.currentTime;
      if (this.drone && (midi == null || this.drone.midi !== midi)) { const d = this.drone; d.g.gain.setTargetAtTime(0, t, 0.6); setTimeout(() => d.nodes.forEach(n => { try { n.stop(); } catch (_) {} }), 3000); this.drone = null; }
      if (midi == null || this.drone) return;
      const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.05, t, 1.2);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 3;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.18; lg.gain.value = 500; lfo.connect(lg); lg.connect(lp.frequency);
      const nodes = [lfo];
      [[0, 1], [0, 1.003], [7, 1], [12, 0.998]].forEach(([iv, r]) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(midi + iv) * r; o.connect(lp); nodes.push(o); });
      lp.connect(g); g.connect(this.bus); nodes.forEach(n => n.start());
      this.drone = { midi, g, nodes };
    }

    setTempo(bpm) {
      if (!this.ctx) return;
      const t = 60 / bpm * 0.75; // dotted eighth
      this.dl.delayTime.setTargetAtTime(t, this.ctx.currentTime, 0.05);
      this.dr.delayTime.setTargetAtTime(t, this.ctx.currentTime, 0.05);
    }

    impulse(seconds, decay) {
      const ctx = this.ctx, len = Math.floor(ctx.sampleRate * seconds);
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.4 * t); // darker tail
          d[i] = lp * Math.pow(1 - t, decay) * (i < 90 ? i / 90 : 1);
        }
      }
      return buf;
    }

    noise() {
      if (this._noise) return this._noise;
      const len = Math.floor(this.ctx.sampleRate * 0.2);
      const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return (this._noise = b);
    }

    /* two balls colliding: a small glassy click */
    click(vel, pan, when) {
      if (!this.running || this.muted || this.voices > 40) return;
      const ctx = this.ctx, t = Math.max(when || 0, ctx.currentTime);
      const src = ctx.createBufferSource(); src.buffer = this.noise();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3800 + 2000 * vel; bp.Q.value = 6;
      const v = ctx.createGain();
      v.gain.setValueAtTime(0.05 + 0.25 * vel, t);
      v.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
      let node = v;
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; v.connect(p); node = p; }
      src.connect(bp); bp.connect(v); node.connect(this.bus);
      src.start(t); src.stop(t + 0.06);
      this.voices++;
      src.onended = () => { this.voices--; v.disconnect(); };
    }

    harpBuffer(midi, kind) {
      // Karplus-Strong plucked string, computed once per note and cached; kind tunes brightness and length
      const key = midi + ':' + (kind || 'harp');
      if (this.harpCache.has(key)) return this.harpCache.get(key);
      const K = { harp: [0.6, 0, 1], guitar: [0.35, -0.0006, 0.8], koto: [0.85, -0.0009, 0.6], sitar: [0.95, 0.0002, 1.1] }[kind || 'harp'];
      const ctx = this.ctx, sr = ctx.sampleRate, f = mtof(midi);
      const dur = Math.max(1.2, 3.2 - (midi - 48) * 0.04) * K[2];
      const len = Math.floor(sr * dur), period = sr / f;
      // ring length L gives pitch sr / (L + 0.5); playbackRate corrects the rest exactly
      const L = Math.max(2, Math.round(period - 0.5));
      const buf = ctx.createBuffer(1, len, sr), out = buf.getChannelData(0);
      const ring = new Float32Array(L);
      let lp = 0;
      for (let i = 0; i < L; i++) { lp += (Math.random() * 2 - 1 - lp) * K[0]; ring[i] = lp; }
      const damp = 0.4985 + Math.min(0.0012, 0.00002 * (84 - midi)) + K[1];
      let p = 0;
      for (let i = 0; i < len; i++) {
        const v = ring[p];
        out[i] = v;
        ring[p] = (v + ring[(p + 1) % L]) * damp;
        p = (p + 1) % L;
      }
      buf.rate = (L + 0.5) / period;
      let peak = 0;
      for (let i = 0; i < Math.min(len, 4000); i++) peak = Math.max(peak, Math.abs(out[i]));
      if (peak > 0) for (let i = 0; i < len; i++) out[i] /= peak;
      this.harpCache.set(key, buf);
      return buf;
    }

    /* inst: 0 Marimba, 1 Bell, 2 Harp, 3 Synth.  vel 0..1, pan -1..1, when = audio time */
    play(midi, inst, vel, pan, when) {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      if (this.voices > 46) return;
      const ctx = this.ctx;
      const t = Math.max(when || 0, ctx.currentTime);
      const ig = this.instGain ? this.instGain[inst] : undefined;
      if (ig === 0) return;
      if (inst === 23) { // your own recorded sound, pitched from where it was recorded
        if (this.userBuf) {
          const src = ctx.createBufferSource(), vg = ctx.createGain(), tt = Math.max(when || 0, ctx.currentTime);
          src.buffer = this.userBuf; src.playbackRate.value = Math.pow(2, (midi - (this.userRoot || 60)) / 12);
          vg.gain.setValueAtTime((0.15 + 0.7 * Math.pow(vel, 0.8)) * (ig == null ? 1 : ig), tt);
          vg.gain.setTargetAtTime(0, tt + Math.min(1.2, this.userBuf.duration / src.playbackRate.value), 0.08);
          let nd = vg; if (ctx.createStereoPanner) { const pp = ctx.createStereoPanner(); pp.pan.value = Math.max(-0.9, Math.min(0.9, pan)); vg.connect(pp); nd = pp; }
          src.connect(vg); nd.connect(this.bus); src.start(tt); src.stop(tt + 2.5);
          this.voices++; src.onended = () => { this.voices--; };
          return;
        }
        inst = 0;
      }
      const f = mtof(midi);
      const amp = (0.06 + 0.5 * Math.pow(vel, 0.8)) * (ig == null ? 1 : ig);
      const v = ctx.createGain();
      let node = v;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
        v.connect(p); node = p;
      }
      node.connect(this.bus);
      const g = v.gain;
      let dur = 1;
      const osc = (type, freq) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; return o; };
      const stopAll = [];

      const env = (peak, attack, decay) => {
        g.setValueAtTime(0, t);
        g.linearRampToValueAtTime(peak, t + attack);
        g.exponentialRampToValueAtTime(0.0008, t + attack + decay);
        return attack + decay;
      };
      const partial = (type, freq, level, decay) => {
        const o = osc(type, freq), pg = ctx.createGain();
        pg.gain.setValueAtTime(level, t);
        pg.gain.exponentialRampToValueAtTime(0.0008, t + decay);
        o.connect(pg); pg.connect(v); stopAll.push(o);
        return o;
      };

      if (inst === 0) { // marimba: wooden bar with a quick upper mode
        const o1 = osc('sine', f); o1.connect(v); stopAll.push(o1);
        partial('sine', f * 3.93, 0.35, 0.12);
        dur = env(amp, 0.003, 0.5 + Math.max(0, (72 - midi)) * 0.025);
      } else if (inst === 1) { // bell: FM with an inharmonic ratio
        const c = osc('sine', f), m = osc('sine', f * 3.5), mg = ctx.createGain();
        mg.gain.setValueAtTime(f * 2.2 * (0.4 + vel), t);
        mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 1.4);
        m.connect(mg); mg.connect(c.frequency); c.connect(v);
        stopAll.push(c, m);
        partial('sine', f * 2.76, 0.12, 0.8);
        dur = env(amp * 0.55, 0.002, 2.6);
      } else if (inst === 2) { // harp: Karplus-Strong buffer
        const src = ctx.createBufferSource();
        src.buffer = this.harpBuffer(midi);
        src.playbackRate.value = src.buffer.rate || 1;
        dur = src.buffer.duration / (src.buffer.rate || 1);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
        lp.frequency.value = 1800 + 5000 * vel;
        src.connect(lp); lp.connect(v);
        g.setValueAtTime(amp * 0.8, t);
        g.setTargetAtTime(0, t + dur - 0.3, 0.08);
        stopAll.push(src);
      } else if (inst === 3) { // synth: detuned saws through a plucked filter
        const o1 = osc('sawtooth', f), o2 = osc('sawtooth', f * 1.006), o3 = osc('square', f / 2);
        const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 6;
        fl.frequency.setValueAtTime(400 + 6000 * vel, t);
        fl.frequency.exponentialRampToValueAtTime(Math.max(120, f * 1.5), t + 0.35);
        const sub = ctx.createGain(); sub.gain.value = 0.4;
        o1.connect(fl); o2.connect(fl); o3.connect(sub); sub.connect(fl); fl.connect(v);
        stopAll.push(o1, o2, o3);
        dur = env(amp * 0.32, 0.005, 0.9);
      } else if (inst === 4) { // kalimba: a metal tine with a bright, quick overtone
        const o = osc('sine', f);
        o.frequency.setValueAtTime(f * 1.012, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
        o.connect(v); stopAll.push(o);
        partial('sine', f * 6.27, 0.28, 0.05);
        partial('triangle', f * 2, 0.12, 0.3);
        dur = env(amp * 0.9, 0.002, 1.3);
      } else if (inst === 5) { // steel pan: a ringing drum with tuned partials
        const c = osc('sine', f), m = osc('sine', f * 2), mg = ctx.createGain();
        mg.gain.setValueAtTime(f * 0.9, t);
        mg.gain.exponentialRampToValueAtTime(f * 0.02, t + 0.4);
        m.connect(mg); mg.connect(c.frequency); c.connect(v);
        stopAll.push(c, m);
        partial('sine', f * 2.01, 0.3, 0.7);
        partial('sine', f * 3.02, 0.12, 0.35);
        dur = env(amp * 0.7, 0.004, 1.5);
      } else if (inst === 6) { // music box: tiny steel comb, an octave up
        const o = osc('sine', f * 2); o.connect(v); stopAll.push(o);
        partial('sine', f * 2 * 5.4, 0.18, 0.04);
        partial('sine', f * 4, 0.1, 0.5);
        dur = env(amp * 0.55, 0.001, 1.9);
      } else if (inst === 7) { // pad: slow, soft, detuned
        const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 700 + 900 * vel; fl.Q.value = 0.7;
        for (const [type, r] of [['sawtooth', 0.996], ['sawtooth', 1.004], ['triangle', 0.5]]) {
          const o = osc(type, f * r); o.connect(fl); stopAll.push(o);
        }
        fl.connect(v);
        g.setValueAtTime(0, t);
        g.linearRampToValueAtTime(amp * 0.22, t + 0.35);
        g.exponentialRampToValueAtTime(0.0008, t + 3.2);
        dur = 3.2;
      } else if (inst === 8) { // bass: an octave down, round and short
        const o = osc('triangle', f / 2), sub = osc('sine', f / 4);
        const fl = ctx.createBiquadFilter(); fl.type = 'lowpass';
        fl.frequency.setValueAtTime(300 + 1500 * vel, t);
        fl.frequency.exponentialRampToValueAtTime(160, t + 0.4);
        const sg = ctx.createGain(); sg.gain.value = 0.6;
        o.connect(fl); sub.connect(sg); sg.connect(fl); fl.connect(v);
        stopAll.push(o, sub);
        dur = env(amp * 1.1, 0.004, 0.8);
      } else if (inst === 9) { // woodblock: a pitched knock
        const src = ctx.createBufferSource();
        src.buffer = this.noise();
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 12;
        src.connect(bp); bp.connect(v);
        stopAll.push(src);
        partial('sine', f * 2, 0.9, 0.07);
        dur = env(amp * 1.4, 0.001, 0.12);
      } else if (inst === 10) { // choir: a sung "ah" from formant filters, with a little vibrato
        const o = osc('sawtooth', f), lfo = osc('sine', 5.2), lg = ctx.createGain();
        lg.gain.setValueAtTime(0, t);
        lg.gain.linearRampToValueAtTime(f * 0.012, t + 0.4);
        lfo.connect(lg); lg.connect(o.frequency);
        for (const [fq, q, lvl] of [[800, 8, 1], [1150, 9, 0.6], [2900, 12, 0.25]]) {
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q;
          const fg = ctx.createGain(); fg.gain.value = lvl;
          o.connect(bp); bp.connect(fg); fg.connect(v);
        }
        stopAll.push(o, lfo);
        g.setValueAtTime(0, t);
        g.linearRampToValueAtTime(amp * 0.9, t + 0.09);
        g.exponentialRampToValueAtTime(0.0008, t + 1.8);
        dur = 1.8;
      } else if (inst === 11) { // piano: hammered strings, two slightly detuned, with a felt thump
        const o1 = osc('triangle', f), o2 = osc('triangle', f * 1.0015), lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1200 + 5000 * vel, t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 2), t + 1.2);
        o1.connect(lp); o2.connect(lp); lp.connect(v); stopAll.push(o1, o2);
        partial('sine', f * 2, 0.25, 0.6); partial('sine', f * 3, 0.08, 0.3);
        dur = env(amp * 0.7, 0.002, Math.max(0.9, 3.4 - (midi - 48) * 0.05));
      } else if (inst === 12 || inst === 17 || inst === 18) { // guitar, koto, sitar: plucked strings
        const kind = inst === 12 ? 'guitar' : inst === 17 ? 'koto' : 'sitar';
        const src = ctx.createBufferSource(); src.buffer = this.harpBuffer(midi, kind);
        const rate = src.buffer.rate || 1; src.playbackRate.setValueAtTime(inst === 17 ? rate * 1.025 : rate, t); if (inst === 17) src.playbackRate.exponentialRampToValueAtTime(rate, t + 0.06);
        dur = src.buffer.duration / rate;
        let node = src;
        if (inst === 12) { const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 220; body.gain.value = 6; const lp = ctx.createBiquadFilter(); lp.frequency.value = 2600 + 2000 * vel; src.connect(body); body.connect(lp); node = lp; }
        if (inst === 18) { const sh = ctx.createWaveShaper(), cu = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; cu[i] = Math.tanh(x * 3 + 0.4) - Math.tanh(0.4); } sh.curve = cu; const bp = ctx.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 2800; bp.gain.value = 9; bp.Q.value = 2; src.connect(sh); sh.connect(bp); node = bp; }
        node.connect(v);
        g.setValueAtTime(amp * (inst === 18 ? 0.5 : 0.8), t); g.setTargetAtTime(0, t + dur - 0.3, 0.08);
        stopAll.push(src);
      } else if (inst === 13) { // vibes: soft metal bars with a slow tremolo
        const o = osc('sine', f), trem = osc('sine', 5.5), tg = ctx.createGain(), am = ctx.createGain();
        tg.gain.value = 0.35; am.gain.value = 0.65; trem.connect(tg); tg.connect(am.gain); o.connect(am); am.connect(v); stopAll.push(o, trem);
        partial('sine', f * 4, 0.12, 0.25);
        dur = env(amp * 0.8, 0.003, 2.4);
      } else if (inst === 14) { // glass: a rubbed wine glass, pure and slow to speak
        const o = osc('sine', f * 2); o.connect(v); stopAll.push(o);
        partial('sine', f * 6.01, 0.05, 1.5);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(amp * 0.45, t + 0.12); g.exponentialRampToValueAtTime(0.0008, t + 2.8); dur = 2.8;
      } else if (inst === 15) { // flute: breathy sine with a little vibrato
        const o = osc('sine', f), vib = osc('sine', 5), vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.01, t + 0.3);
        vib.connect(vg); vg.connect(o.frequency); o.connect(v);
        const br = ctx.createBufferSource(); br.buffer = this.noise(); br.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 3; const bg = ctx.createGain(); bg.gain.value = 0.18; br.connect(bp); bp.connect(bg); bg.connect(v);
        stopAll.push(o, vib, br);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(amp * 0.55, t + 0.07); g.setValueAtTime(amp * 0.5, t + 0.5); g.exponentialRampToValueAtTime(0.0008, t + 1.1); dur = 1.1;
      } else if (inst === 16) { // organ: drawbars, held briefly then released
        [[0.5, 0.5], [1, 1], [2, 0.6], [3, 0.35], [4, 0.25]].forEach(([r, l]) => { const o = osc('sine', f * r), og = ctx.createGain(); og.gain.value = l; o.connect(og); og.connect(v); stopAll.push(o); });
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(amp * 0.22, t + 0.01); g.setValueAtTime(amp * 0.22, t + 0.45); g.exponentialRampToValueAtTime(0.0008, t + 0.75); dur = 0.75;
      } else if (inst === 19) { // 808: a booming sine that drops into its note
        const o = osc('sine', f / 2); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f / 2, t + 0.06); o.connect(v); stopAll.push(o);
        dur = env(amp * 1.3, 0.002, 1.3);
      } else if (inst === 20) { // hand drum: a skin with a quick pitch drop and a slap
        const o = osc('sine', f / 2); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f / 2, t + 0.04); o.connect(v);
        const src = ctx.createBufferSource(); src.buffer = this.noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1; const ng = ctx.createGain(); ng.gain.setValueAtTime(0.5, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.04); src.connect(bp); bp.connect(ng); ng.connect(v);
        stopAll.push(o, src);
        dur = env(amp * 1.1, 0.001, 0.45);
      } else if (inst === 21) { // drum kit: long strings are kicks, then snares, toms and hats
        const rel = midi - 36;
        if (rel < 10) { const o = osc('sine', 130); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); o.connect(v); stopAll.push(o); dur = env(amp * 1.6, 0.001, 0.32); }
        else if (rel < 20) { const src = ctx.createBufferSource(); src.buffer = this.noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; src.connect(bp); bp.connect(v); stopAll.push(src); partial('triangle', 190, 0.5, 0.08); dur = env(amp * 1.1, 0.001, 0.18); }
        else if (rel < 30) { const o = osc('sine', f); o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); o.connect(v); stopAll.push(o); dur = env(amp, 0.001, 0.35); }
        else { const src = ctx.createBufferSource(); src.buffer = this.noise(); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000; src.connect(hp); hp.connect(v); stopAll.push(src); dur = env(amp * 0.5, 0.001, 0.05); }
      } else if (inst === 22) { // celesta: hammered steel plates, warm and bell-like
        const o = osc('sine', f * 2); o.connect(v); stopAll.push(o);
        partial('sine', f * 8, 0.08, 0.1); partial('sine', f * 4, 0.15, 0.6);
        dur = env(amp * 0.55, 0.002, 1.6);
      } else { // anything unknown falls back to the marimba
        const o1 = osc('sine', f); o1.connect(v); stopAll.push(o1);
        dur = env(amp, 0.003, 0.5);
      }
      for (const s of stopAll) { s.start(t); s.stop(t + dur + 0.05); }
      this.voices++;
      stopAll[0].onended = () => { this.voices--; v.disconnect(); };
    }

    /* tiny UI tick while drawing, so you can hear the pitch you are about to make */
    tick(midi, inst) {
      if (!this.running) return;
      this.play(midi, inst, 0.18, 0, this.ctx.currentTime + 0.005);
    }

    /* recording through MediaRecorder; returns a stop function that resolves to a Blob */
    record() {
      if (!this.ctx || !window.MediaRecorder) return null;
      const dest = this.ctx.createMediaStreamDestination();
      this.tap.connect(dest);
      const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const type = types.find(x => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(x)) || '';
      const rec = new MediaRecorder(dest.stream, type ? { mimeType: type } : undefined);
      const chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.start(250);
      return () => new Promise(resolve => {
        rec.onstop = () => {
          this.tap.disconnect(dest);
          resolve(new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }));
        };
        rec.stop();
      });
    }
  }

  root.RicochetSound = Sound;
})(window);
