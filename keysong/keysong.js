/* Keysong: text to music. Letters walk through a scale, vowels land on chord tones, punctuation shapes phrases.
   The mapping is deterministic, so a shared link reproduces the same song. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { style: 'box', key: 0, scale: 'major', bpm: 108, drums: true, bass: true, pad: true, vol: 0.8 };
  const store = Kit.store('keysong.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const STYLES = { box: 'Music box', piano: 'Piano', marimba: 'Marimba', pop: 'Synth pop', lofi: 'Lo-fi', chip: 'Chiptune', bell: 'Bell', organ: 'Organ', pluck: 'Plucked string', strings: 'Strings', kalimba: 'Kalimba', glass: 'Glass' };
  const SCALES = { major: ['Happy', [0, 2, 4, 5, 7, 9, 11]], minor: ['Moody', [0, 2, 3, 5, 7, 8, 10]], penta: ['Floaty', [0, 2, 4, 7, 9]], dorian: ['Jazzy', [0, 2, 3, 5, 7, 9, 10]], insen: ['Eastern', [0, 1, 5, 7, 10]], blues: ['Bluesy', [0, 3, 5, 6, 7, 10]] };
  const KEYS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const SAMPLE = 'Hello! This sentence is a song.\nEvery letter is a note, every word a phrase.\nDoes a question end up in the air?';

  /* ---------- text to notes ---------- */
  function compose(text, set) {
    set = set || S;
    const sc = SCALES[set.scale][1], n = sc.length, prog = n >= 7 ? [0, 4, 5, 3] : [0, 2, 3, 1];
    const midi = d => 48 + set.key + sc[((d % n) + n) % n] + 12 * Math.floor(d / n);
    const chordAt = step => prog[Math.floor(step / 16) % prog.length];
    const tones = root => n >= 7 ? [root, root + 2, root + 4] : [root, root + 2, root + 3];
    const ev = [], at = []; let t = 0, prev = n + 2;
    const lo = n - 1, hi = 2 * n + 3;
    const fold = d => { while (d < lo || d > hi) d = d < lo ? 2 * lo - d : 2 * hi - d; return d; };
    const snap = (d, step) => { const r = chordAt(step); let best = d, bd = 99; for (let o = -2; o <= 3; o++) tones(r).forEach(x => { const c = x + o * n; if (Math.abs(c - d) < bd && c >= lo && c <= hi) { bd = Math.abs(c - d); best = c; } }); return best; };
    const homeNear = d => { const k = Math.round((d - 0) / n); return Math.max(lo, Math.min(hi, k * n)); };
    const chars = [...text];
    chars.forEach((ch, i) => {
      at[i] = t;
      const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), low = base.toLowerCase();
      if (/[a-z]/.test(low)) {
        const idx = low.charCodeAt(0) - 97, upper = base !== low, vowel = 'aeiouy'.includes(low);
        if (vowel) {
          const d = snap(fold(prev + [-2, -1, 0, 1, 2][idx % 5]), t);
          ev.push({ t, dur: 2, d, m: midi(d), v: upper ? 1 : .85, i, kind: 'v' }); prev = d; t += 2;
        } else {
          const d = fold(prev + [-1, 2, -2, 1, -3, 1, 3, -1][(idx * 7) % 8]);
          ev.push({ t, dur: 1, d, m: midi(d), v: upper ? .95 : .62, i, kind: 'c' }); prev = d; t += 1;
        }
      } else if (/[0-9]/.test(ch)) { const d = fold(n + +ch); ev.push({ t, dur: 1, d, m: midi(d), v: .7, i, kind: 'n' }); prev = d; t += 1; }
      else if (ch === ' ') { t += 1; }
      else if (',;:'.includes(ch)) { t += 2; }
      else if (ch === '.') { const d = homeNear(prev); ev.push({ t, dur: 4, d, m: midi(d), v: .9, i, kind: 'end' }); prev = d; t += 6; }
      else if (ch === '!') { const d = homeNear(prev) + (n >= 7 ? 4 : 3); const dd = fold(d); ev.push({ t, dur: 3, d: dd, m: midi(dd), v: 1, i, kind: 'bang', stab: true }); prev = dd; t += 5; }
      else if (ch === '?') { const d = fold(homeNear(prev) + 1); ev.push({ t, dur: 4, d, m: midi(d), v: .85, i, kind: 'ask' }); prev = d; t += 6; }
      else if (ch === '\n') { t = Math.ceil((t + 1) / 16) * 16; }
      else if (/[\-–—]/.test(ch)) { t += 1; }
      else if (ch.trim()) { ev.push({ t, dur: 1, d: prev, m: midi(prev) + 12, v: .4, i, kind: 'x' }); t += 1; }
    });
    at[chars.length] = t;
    const bars = Math.max(1, Math.ceil((t + 4) / 16));
    const chords = []; for (let b = 0; b < bars; b++) { const r = chordAt(b * 16); chords.push({ b, root: r, notes: tones(r).map(midi), name: chordName(midi(r) % 12, tones(r).map(midi)) }); }
    return { ev, at, steps: bars * 16, bars, chords, chars };
  }
  function chordName(pc, notes) { const third = (notes[1] - notes[0] + 12) % 12, fifth = (notes[2] - notes[0] + 12) % 12; return KEYS[pc] + (third === 3 ? 'm' : third === 4 ? '' : 'sus') + (fifth === 6 ? '°' : ''); }

  /* ---------- sound ---------- */
  let ac = null, master = null, noiseBuf = null;
  function ensure() {
    if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = S.vol; master.connect(ac.destination); }
    if (ac.state === 'suspended') ac.resume(); return ac;
  }
  function noise(ctx) { if (ctx._nb) return ctx._nb; const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; ctx._nb = b; return b; }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function env(ctx, g, t, a, peak, dec, sustain, len, rel) {
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
    if (sustain == null) g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
    else { g.gain.setTargetAtTime(peak * sustain, t + a, dec / 3); g.gain.setTargetAtTime(0.0001, t + len, rel / 3); }
  }
  function osc(ctx, type, f, t, end, dest) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dest); o.start(t); o.stop(end); return o; }
  function voice(ctx, out, style, m, t, len, v) {
    const f = hz(m), g = ctx.createGain(); g.connect(out);
    if (style === 'box') { env(ctx, g, t, .002, .28 * v, 1.6); osc(ctx, 'sine', f * 2, t, t + 1.7, g); const g2 = ctx.createGain(); g2.gain.value = .25; g2.connect(g); osc(ctx, 'sine', f * 6.01, t, t + .5, g2); }
    else if (style === 'piano') { env(ctx, g, t, .004, .3 * v, Math.max(.6, len * 3)); const lp = ctx.createBiquadFilter(); lp.frequency.value = 2600; lp.connect(g); osc(ctx, 'triangle', f, t, t + 2, lp); const g2 = ctx.createGain(); g2.gain.value = .3; g2.connect(lp); osc(ctx, 'sine', f * 2, t, t + 2, g2); }
    else if (style === 'marimba') { env(ctx, g, t, .002, .38 * v, .45); const o = osc(ctx, 'sine', f, t, t + .6, g); o.frequency.setValueAtTime(f * 1.02, t); o.frequency.exponentialRampToValueAtTime(f, t + .03); const g2 = ctx.createGain(); env(ctx, g2, t, .001, .12 * v, .06); g2.connect(out); osc(ctx, 'sine', f * 3.99, t, t + .1, g2); }
    else if (style === 'pop') { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + .25); lp.connect(g); env(ctx, g, t, .005, .16 * v, .2, .6, len, .15); osc(ctx, 'sawtooth', f, t, t + len + .3, lp); osc(ctx, 'sawtooth', f * 1.006, t, t + len + .3, lp); }
    else if (style === 'lofi') { const lp = ctx.createBiquadFilter(); lp.frequency.value = 1500; lp.connect(g); env(ctx, g, t, .01, .3 * v, Math.max(.8, len * 3)); const car = osc(ctx, 'sine', f, t, t + 2, lp), mod = ctx.createOscillator(), mg = ctx.createGain(); mod.frequency.value = f; mg.gain.setValueAtTime(f * 1.4, t); mg.gain.exponentialRampToValueAtTime(f * .05, t + .6); mod.connect(mg); mg.connect(car.frequency); mod.start(t); mod.stop(t + 2); }
    else if (style === 'bell') { env(ctx, g, t, .002, .26 * v, 2.4); const car = osc(ctx, 'sine', f, t, t + 2.6, g), mod = ctx.createOscillator(), mg = ctx.createGain(); mod.frequency.value = f * 3.5; mg.gain.setValueAtTime(f * 3, t); mg.gain.exponentialRampToValueAtTime(f * .05, t + 1.2); mod.connect(mg); mg.connect(car.frequency); mod.start(t); mod.stop(t + 2.6); }
    else if (style === 'organ') { env(ctx, g, t, .02, .12 * v, .1, .9, len, .2); [[1, 1], [2, .5], [3, .3], [4, .15]].forEach(([h, a]) => { const gh = ctx.createGain(); gh.gain.value = a; gh.connect(g); osc(ctx, 'sine', f * h, t, t + len + .3, gh); }); }
    else if (style === 'pluck') { const n = Math.max(2, Math.round(ctx.sampleRate / f)), len2 = Math.round(1.4 * ctx.sampleRate), b = ctx.createBuffer(1, len2, ctx.sampleRate), d = b.getChannelData(0), ks = new Float32Array(n); for (let i = 0; i < n; i++) ks[i] = Math.random() * 2 - 1; let lp = 0; for (let i = 0; i < len2; i++) { const j = i % n, k = (i + 1) % n, o = ks[j]; ks[j] = .4985 * (ks[j] + ks[k]); lp += (o - lp) * .6; d[i] = .32 * v * lp * Math.min(1, i / (.002 * ctx.sampleRate)); } const src = ctx.createBufferSource(); src.buffer = b; g.gain.value = 1; src.connect(g); src.start(t); }
    else if (style === 'strings') { const lp = ctx.createBiquadFilter(); lp.frequency.value = 1800; lp.connect(g); env(ctx, g, t, .18, .2 * v, .3, .85, len, .6); [1, 1.004, .996].forEach(d => osc(ctx, 'sawtooth', f * d, t, t + len + 1, lp)); }
    else if (style === 'kalimba') { env(ctx, g, t, .002, .34 * v, .9); osc(ctx, 'sine', f, t, t + 1.1, g); const g2 = ctx.createGain(); env(ctx, g2, t, .001, .1 * v, .08); g2.connect(out); osc(ctx, 'sine', f * 5.4, t, t + .2, g2); }
    else if (style === 'glass') { env(ctx, g, t, .004, .2 * v, 2); osc(ctx, 'sine', f, t, t + 2.2, g); const g2 = ctx.createGain(); env(ctx, g2, t, .004, .08 * v, .9); g2.connect(out); osc(ctx, 'sine', f * 2.76, t, t + 1.2, g2); const g3 = ctx.createGain(); env(ctx, g3, t, .002, .04 * v, .3); g3.connect(out); osc(ctx, 'sine', f * 5.4, t, t + .5, g3); }
    else { env(ctx, g, t, .001, .09 * v, .05, .8, len, .03); osc(ctx, 'square', f, t, t + len + .1, g); }
  }
  function drum(ctx, out, kind, t, v) {
    const g = ctx.createGain(); g.connect(out);
    if (kind === 'k') { env(ctx, g, t, .001, .7 * v, .28); const o = osc(ctx, 'sine', 150, t, t + .3, g); o.frequency.exponentialRampToValueAtTime(42, t + .2); return; }
    const src = ctx.createBufferSource(); src.buffer = noise(ctx); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; src.connect(hp); hp.connect(g);
    if (kind === 's') { hp.frequency.value = 1400; env(ctx, g, t, .001, .32 * v, .16); const g2 = ctx.createGain(); env(ctx, g2, t, .001, .2 * v, .08); g2.connect(out); osc(ctx, 'triangle', 190, t, t + .1, g2); src.start(t); src.stop(t + .2); }
    else { hp.frequency.value = 7500; env(ctx, g, t, .001, .1 * v, .04); src.start(t); src.stop(t + .06); }
  }
  // schedule a whole song onto any context; returns its length in seconds
  function schedule(ctx, out, song, t0, from) {
    const step = 60 / S.bpm / 4, swing = S.style === 'lofi' ? .22 : 0, T = s => t0 + (s - from) * step + (s % 2 === 1 ? swing * step : 0);
    const mel = ctx.createGain(); mel.gain.value = .9; mel.connect(out);
    song.ev.forEach(e => {
      if (e.t < from) return;
      voice(ctx, mel, S.style, e.m + 12, T(e.t), e.dur * step, e.v);
      if (e.stab) song.chords[Math.floor(e.t / 16)].notes.forEach(m => voice(ctx, mel, S.style, m + 12, T(e.t), e.dur * step, .45));
    });
    song.chords.forEach(c => {
      const s0 = c.b * 16; if (s0 + 16 <= from) return;
      if (S.pad) c.notes.forEach(m => { const g = ctx.createGain(), st0 = Math.max(T(s0), t0), len = Math.max(.1, T(s0 + 16) - st0); env(ctx, g, st0, .3, .035, .3, 1, len - .1, .4); const lp = ctx.createBiquadFilter(); lp.frequency.value = 900; lp.connect(g); g.connect(out); osc(ctx, 'sawtooth', hz(m), st0, st0 + len + .5, lp); osc(ctx, 'sawtooth', hz(m) * 1.005, st0, st0 + len + .5, lp); });
      if (S.bass) [0, 8].forEach(o => { if (s0 + o < from) return; const g = ctx.createGain(); env(ctx, g, T(s0 + o), .005, .32, .2, .7, 6 * step, .08); g.connect(out); osc(ctx, S.style === 'chip' ? 'square' : 'triangle', hz(c.notes[0] - 12), T(s0 + o), T(s0 + o) + 7 * step, g).frequency; });
      if (S.drums) for (let s = 0; s < 16; s++) { const ss = s0 + s; if (ss < from) continue; if (s === 0 || s === 8 || (S.style === 'pop' && s === 10)) drum(ctx, out, 'k', T(ss), 1); if (s === 4 || s === 12) drum(ctx, out, 's', T(ss), S.style === 'box' ? .5 : .9); if (s % 2 === 0) drum(ctx, out, 'h', T(ss), s % 4 === 0 ? .9 : .6); }
    });
    if (S.style === 'lofi') { const src = ctx.createBufferSource(); src.buffer = noise(ctx); src.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; const g = ctx.createGain(); g.gain.value = .015; src.connect(bp); bp.connect(g); g.connect(out); src.start(t0); src.stop(t0 + (song.steps - from) * step + .5); }
    return (song.steps - from) * step;
  }

  /* ---------- screen ---------- */
  const roll = $('#roll'), rg = roll.getContext('2d'), words = $('#words'), txt = $('#txt');
  const st = { song: null, playing: false, t0: 0, from: 0, raf: 0, live: false, out: null };
  function rebuild() {
    st.song = compose(txt.value || '');
    words.innerHTML = st.song.chars.map((c, i) => `<span data-i="${i}">${esc(c)}</span>`).join('');
    draw(0);
  }
  function draw(pos) {
    const d = Math.min(2, devicePixelRatio || 1), r = roll.getBoundingClientRect();
    if (roll.width !== Math.round(r.width * d) || roll.height !== Math.round(r.height * d)) { roll.width = Math.round(r.width * d); roll.height = Math.round(r.height * d); }
    const W = roll.width, H = roll.height, g = rg, song = st.song; g.clearRect(0, 0, W, H);
    if (!song || !song.ev.length) { g.fillStyle = 'rgba(255,255,255,.4)'; g.font = `${14 * d}px system-ui`; g.textAlign = 'center'; g.fillText('Type something below', W / 2, H / 2); return; }
    const px = Math.max(9 * d, Math.min(16 * d, W / Math.max(32, song.steps))), off = Math.max(0, pos * px - W * .3);
    const ms = song.ev.map(e => e.m), lo = Math.min(...ms) - 2, hi = Math.max(...ms) + 2, y = m => H - 10 * d - (m - lo) / (hi - lo) * (H - 30 * d);
    song.chords.forEach(c => { const x = c.b * 16 * px - off; if (x > W || x + 16 * px < 0) return; g.fillStyle = c.b % 2 ? 'rgba(255,255,255,.025)' : 'rgba(255,255,255,.05)'; g.fillRect(x, 0, 16 * px, H); g.fillStyle = 'rgba(255,255,255,.35)'; g.font = `${11 * d}px system-ui`; g.textAlign = 'left'; g.fillText(c.name, x + 4 * d, 14 * d); });
    song.ev.forEach(e => {
      const x = e.t * px - off; if (x > W || x + e.dur * px < 0) return;
      const done = e.t < pos, hue = { v: 300, c: 190, end: 50, bang: 20, ask: 120, n: 260, x: 0 }[e.kind];
      g.fillStyle = `hsla(${hue},90%,${done ? 70 : 62}%,${done ? 1 : .55})`;
      const hh = Math.max(4 * d, (H - 30 * d) / (hi - lo) * .8);
      g.beginPath(); g.roundRect ? g.roundRect(x, y(e.m) - hh / 2, Math.max(3 * d, e.dur * px - 2 * d), hh, hh / 2) : g.rect(x, y(e.m) - hh / 2, e.dur * px, hh); g.fill();
    });
    if (st.playing) { const x = pos * px - off; g.fillStyle = '#fff'; g.fillRect(x, 0, 1.5 * d, H); }
  }
  function play() {
    if (st.playing) return stop();
    if (!txt.value.trim()) { txt.value = SAMPLE; }
    rebuild(); ensure();
    st.out = ac.createGain(); st.out.connect(master);
    st.t0 = ac.currentTime + .08; st.playing = true; const len = schedule(ac, st.out, st.song, st.t0, 0);
    $('#btnPlay').textContent = 'Stop'; $('#btnPlay').classList.add('on');
    const step = 60 / S.bpm / 4;
    const f = () => {
      if (!st.playing) return;
      const pos = (ac.currentTime - st.t0) / step;
      draw(pos);
      let cur = -1; st.song.at.forEach((a, i) => { if (a <= pos && i < st.song.chars.length) cur = i; });
      if (cur !== st.cur) { st.cur = cur; [...words.children].forEach((s, i) => { s.className = i === cur ? 'on' : i < cur ? 'past' : ''; }); const on = words.children[cur]; if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' }); }
      if (ac.currentTime > st.t0 + len + .3) return stop();
      st.raf = requestAnimationFrame(f);
    };
    st.raf = requestAnimationFrame(f);
  }
  function stop() {
    st.playing = false; cancelAnimationFrame(st.raf);
    if (st.out) { const o = st.out; o.gain.setTargetAtTime(0, ac.currentTime, .05); setTimeout(() => o.disconnect(), 400); st.out = null; }
    $('#btnPlay').textContent = 'Play the song'; $('#btnPlay').classList.remove('on'); st.cur = -1;
    [...words.children].forEach(s => s.className = ''); draw(0);
  }
  $('#btnPlay').onclick = play;
  txt.addEventListener('input', e => {
    S.text = txt.value; persist(); if (st.playing) stop(); rebuild();
    if (st.live && e.inputType && e.inputType.startsWith('insert')) {
      ensure(); const upto = compose(txt.value.slice(0, txt.selectionStart)), last = upto.ev[upto.ev.length - 1];
      if (last && last.i === [...txt.value.slice(0, txt.selectionStart)].length - 1) voice(ac, master, S.style, last.m + 12, ac.currentTime + .01, last.dur * 60 / S.bpm / 4, last.v);
    }
  });
  $('#btnLive').onclick = () => { st.live = !st.live; $('#btnLive').setAttribute('aria-pressed', st.live); if (st.live) { ensure(); txt.focus(); toast('Every key you type plays its note.'); } };
  async function wav() {
    if (!txt.value.trim()) return toast('Type something first.');
    rebuild(); toast('Making the WAV…');
    const step = 60 / S.bpm / 4, len = st.song.steps * step + 2, sr = 44100;
    const oc = new OfflineAudioContext(2, Math.ceil(len * sr), sr), g = oc.createGain(); g.gain.value = S.vol; g.connect(oc.destination);
    schedule(oc, g, st.song, .05, 0);
    const buf = await oc.startRendering();
    Kit.share(toWav(buf), 'keysong.wav', 'Keysong'); return buf;
  }
  function toWav(buf) {
    const ch = buf.numberOfChannels, n = buf.length, ab = new ArrayBuffer(44 + n * ch * 2), v = new DataView(ab);
    const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * ch * 2, true);
    const data = [...Array(ch)].map((_, c) => buf.getChannelData(c)); let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, data[c][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    return new Blob([ab], { type: 'audio/wav' });
  }
  $('#btnWav').onclick = wav;

  /* ---------- sharing ---------- */
  const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
  function link() { return location.origin + location.pathname + '#k=' + b64(JSON.stringify({ t: txt.value, s: S.style, k: S.key, m: S.scale, b: S.bpm, d: S.drums ? 1 : 0, a: S.bass ? 1 : 0, p: S.pad ? 1 : 0 })); }
  $('#btnShare').onclick = async () => {
    if (!txt.value.trim()) return toast('Type a message first.');
    const u = link();
    try { if (navigator.share) { await navigator.share({ title: 'A song made of words', text: 'I turned a message into a song. Press play:', url: u }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); toast('Link copied. Whoever opens it hears your message as a song.'); } catch (e) { prompt('Copy this link', u); }
  };
  function fromHash() {
    const m = location.hash.match(/k=([\w-]+)/); if (!m) return false;
    try {
      const j = JSON.parse(unb64(m[1]));
      txt.value = j.t || ''; if (STYLES[j.s]) S.style = j.s; if (j.k >= 0 && j.k < 12) S.key = j.k; if (SCALES[j.m]) S.scale = j.m; if (j.b >= 50 && j.b <= 200) S.bpm = j.b; S.drums = !!j.d; S.bass = j.a !== 0; S.pad = j.p !== 0;
      return true;
    } catch (e) { return false; }
  }

  /* ---------- styles and settings ---------- */
  function styles() {
    const b = $('#styles'); b.innerHTML = '';
    Object.entries(STYLES).forEach(([k, t]) => { const x = el('button', 'chip', esc(t)); x.setAttribute('aria-pressed', S.style === k); x.onclick = () => { S.style = k; persist(); styles(); if (st.playing) { stop(); play(); } }; b.appendChild(x); });
  }
  $('#btnSet').onclick = () => P.open('Keysong', b => {
    P.opts(b, 'Mood', 'scale', Object.entries(SCALES).map(([k, v]) => [k, v[0]]), 'The scale the letters walk through.', rebuild);
    P.opts(b, 'Key', 'key', KEYS.map((k, i) => [i, k]), '', rebuild);
    P.range(b, 'Speed', 'bpm', 60, 180, 2, v => v + ' beats a minute');
    P.toggle(b, 'Drums', 'drums'); P.toggle(b, 'Bass', 'bass'); P.toggle(b, 'Chord pad', 'pad');
    P.range(b, 'Volume', 'vol', 0.1, 1, 0.05, v => Math.round(v * 100) + '%', '', v => { if (master) master.gain.value = v; });
    P.grp(b, 'How letters become notes');
    P.note(b, 'Each consonant takes a small step up or down from the note before, so tunes move smoothly. Vowels last twice as long and always land on a note of the chord playing at that moment. Capitals are louder. A comma takes a breath, a full stop comes home to the key\'s first note, an exclamation mark hits a chord, and a question mark stops one step above home, unresolved. A new line starts a new bar.');
  });
  P.onclose = () => { styles(); if (st.playing) { stop(); play(); } };
  addEventListener('resize', () => draw(0));
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); if (!txt.value) { txt.value = SAMPLE; rebuild(); } };
  $('#btnGift').onclick = () => { $('#gift').hidden = true; play(); };
  if (fromHash()) { $('#start').hidden = true; $('#gift').hidden = false; }
  else { txt.value = S.text || ''; if (store.data.seen) $('#start').hidden = true; }
  addEventListener('hashchange', () => { if (fromHash()) { stop(); styles(); rebuild(); $('#start').hidden = true; $('#gift').hidden = false; } });
  styles(); rebuild();
  window.__keysong = { S, st, compose, rebuild, play, stop, wav, link, fromHash, schedule };
})();
