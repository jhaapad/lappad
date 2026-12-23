/* Ranger: distance between two phones by sound (two-way acoustic ranging, after BeepBeep). */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('ranger.v1', { cal: 0, temp: 20, log: [] }), S = store.set;

  // ---------- signal pieces ----------
  const CHIRP = .04, F0 = 2000, F1 = 6000, DIGIT_AT = .9, DIGIT_STEP = .09, DIGIT_LEN = .06, NDIG = 6;
  const toneHz = d => 1000 + d * 400;
  function chirp(sr, up) {
    const n = Math.round(CHIRP * sr), out = new Float32Array(n);
    const a = up ? F0 : F1, b = up ? F1 : F0, k = (b - a) / CHIRP;
    for (let i = 0; i < n; i++) { const t = i / sr, w = .5 - .5 * Math.cos(2 * Math.PI * i / (n - 1)); out[i] = w * Math.sin(2 * Math.PI * (a * t + .5 * k * t * t)); }
    return out;
  }
  function tone(sr, hz) {
    const n = Math.round(DIGIT_LEN * sr), f = Math.round(.005 * sr), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const e = Math.min(1, i / f, (n - 1 - i) / f); out[i] = e * Math.sin(2 * Math.PI * hz * i / sr); }
    return out;
  }
  // radix-2 FFT, in place
  function fft(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
        for (let j = 0; j < len / 2; j++) { const a = i + j, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  /** Matched filter: correlation of sig with tmpl, as an envelope (magnitude of the analytic signal). */
  function xcorr(sig, tmpl) {
    let n = 1; while (n < sig.length + tmpl.length) n <<= 1;
    const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
    ar.set(sig); for (let i = 0; i < tmpl.length; i++) br[i] = tmpl[i];
    fft(ar, ai); fft(br, bi);
    // multiply by conj(B), keep positive frequencies only (doubled) to get the analytic correlation
    for (let k = 0; k < n; k++) { const r = ar[k] * br[k] + ai[k] * bi[k], i = ai[k] * br[k] - ar[k] * bi[k]; const g = k === 0 || k === n / 2 ? 1 : k < n / 2 ? 2 : 0; ar[k] = r * g; ai[k] = i * g; }
    fft(ar, ai, true);
    const env = new Float32Array(sig.length); for (let i = 0; i < sig.length; i++) env[i] = Math.hypot(ar[i], ai[i]);
    return env;
  }
  /** The first strong arrival of a chirp, with sub-sample precision, and how clear it was. */
  function arrival(sig, tmpl, from, to) {
    from = Math.max(0, from | 0); to = Math.min(sig.length - tmpl.length, to == null ? sig.length : to | 0);
    if (to - from < tmpl.length) return null;
    const seg = sig.subarray(from, to + tmpl.length), env = xcorr(seg, tmpl);
    let mx = 0, mi = 0; for (let i = 0; i < to - from; i++) if (env[i] > mx) { mx = env[i]; mi = i; }
    let e2 = 0; for (let i = 0; i < seg.length; i++) e2 += seg[i] * seg[i];
    let t2 = 0; for (let i = 0; i < tmpl.length; i++) t2 += tmpl[i] * tmpl[i];
    const noise = Math.sqrt(e2 / seg.length * t2) || 1e-9, clarity = mx / noise;
    // the direct path is the earliest peak that is close to the strongest: echoes come later
    let pi = mi; for (let i = Math.max(1, mi - Math.round(.004 * 48000)); i < mi; i++) if (env[i] > mx * .6 && env[i] >= env[i - 1] && env[i] >= env[i + 1]) { pi = i; break; }
    const y0 = env[pi - 1] || 0, y1 = env[pi], y2 = env[pi + 1] || 0, den = y0 - 2 * y1 + y2, frac = den ? .5 * (y0 - y2) / den : 0;
    return { at: from + pi + Math.max(-.5, Math.min(.5, frac)), clarity, env, from };
  }
  function goertzel(sig, start, len, hz, sr) { const k = 2 * Math.cos(2 * Math.PI * hz / sr); let s1 = 0, s2 = 0; for (let i = 0; i < len; i++) { const x = (sig[start + i] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / (len - 1))); const s = x + k * s1 - s2; s2 = s1; s1 = s; } return s1 * s1 + s2 * s2 - k * s1 * s2; }
  function encode(value) { const v = Math.max(0, Math.min(99999, Math.round(value))); const ds = String(v).padStart(5, '0').split('').map(Number); ds.push(ds.reduce((a, b) => a + b, 0) % 10); return ds; }
  /** Reads the six reply tones that follow the other phone's chirp. */
  function decode(sig, chirpAt, sr) {
    const ds = [];
    for (let k = 0; k < NDIG; k++) {
      const start = Math.round(chirpAt + (DIGIT_AT + k * DIGIT_STEP + .01) * sr), len = Math.round(.04 * sr);
      if (start + len > sig.length) return null;
      let best = 0, bi = 0, tot = 0; for (let d = 0; d < 10; d++) { const p = goertzel(sig, start, len, toneHz(d), sr); tot += p; if (p > best) { best = p; bi = d; } }
      if (best < tot * .35) return null; ds.push(bi);
    }
    if (ds.slice(0, 5).reduce((a, b) => a + b, 0) % 10 !== ds[5]) return null;
    return +ds.slice(0, 5).join('');
  }
  const speed = () => 331.3 + .606 * S.temp;

  // ---------- audio ----------
  let ctx = null, stream = null, proc = null, role = null, rec = [], recN = 0, SR = 48000, tmplA, tmplB, busy = false;
  const MAXREC = 8;
  async function audio() {
    if (ctx) return;
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); SR = ctx.sampleRate;
    tmplA = chirp(SR, true); tmplB = chirp(SR, false);
    const src = ctx.createMediaStreamSource(stream); proc = ctx.createScriptProcessor(4096, 1, 1);
    proc.onaudioprocess = e => { const d = new Float32Array(e.inputBuffer.getChannelData(0)); rec.push(d); recN += d.length; while (recN - rec[0].length > MAXREC * SR) recN -= rec.shift().length; onChunk(); };
    const mute = ctx.createGain(); mute.gain.value = 0; src.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
  }
  function buffer() { const out = new Float32Array(recN); let o = 0; for (const c of rec) { out.set(c, o); o += c.length; } return out; }
  function play(samples, when, gain) { const b = ctx.createBuffer(1, samples.length, SR); b.copyToChannel(samples, 0); const s = ctx.createBufferSource(); s.buffer = b; const g = ctx.createGain(); g.gain.value = gain || .9; s.connect(g); g.connect(ctx.destination); s.start(when); }
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ---------- answering phone ----------
  let lastCheck = 0, cool = 0;
  function onChunk() {
    if (role !== 'B' || busy) return;
    const now = performance.now(); if (now - lastCheck < 180 || now < cool) return; lastCheck = now;
    const win = Math.round(.7 * SR); if (recN < win) return;
    const sig = buffer(), seg = sig.subarray(sig.length - win), a = arrival(seg, tmplA, 0);
    level(seg);
    if (a && a.clarity > 12) { const b = arrival(seg, tmplB, 0); if (!b || a.clarity > 2 * b.clarity) answer(); }
  }
  async function answer() {
    busy = true; cool = performance.now() + 2600;
    const T0 = ctx.currentTime + .35; play(tmplB, T0);
    sub('Heard the other phone, replying…');
    await sleep(600);
    const sig = buffer(), mine = arrival(sig, tmplB, sig.length - Math.round(1.6 * SR));
    const theirs = mine && arrival(sig, tmplA, mine.at - Math.round(1.4 * SR), mine.at - Math.round(.05 * SR));
    if (!mine || !theirs) { sub('Missed a chirp. Waiting for the next one.'); busy = false; return; }
    const dB = (mine.at - theirs.at) / SR;
    const ds = encode(dB * 1e5);
    ds.forEach((d, k) => play(tone(SR, toneHz(d)), T0 + DIGIT_AT + k * DIGIT_STEP, .8));
    $('#dist').innerHTML = (dB * 1000).toFixed(3) + '<small>ms</small>';
    sub('Sent my timing back. If the other phone misses it, type this number there.');
    drawScope(sig, theirs, mine);
    await sleep(1400); busy = false;
  }

  // ---------- measuring phone ----------
  async function measure() {
    const rounds = +$('#rounds').value, got = [];
    $('#btnGo').disabled = true;
    for (let r = 0; r < rounds; r++) {
      sub(`Round ${r + 1} of ${rounds}: chirping…`);
      const startN = recN; play(tmplA, ctx.currentTime + .1);
      await sleep(3300);
      const sig = buffer(), from = Math.max(0, sig.length - (recN - startN) - Math.round(.2 * SR));
      const mine = arrival(sig, tmplA, from, from + Math.round(.8 * SR));
      if (!mine || mine.clarity < 8) { sub('This phone did not hear its own chirp. Raise the volume.'); continue; }
      const theirs = arrival(sig, tmplB, mine.at + Math.round(.1 * SR), mine.at + Math.round(2.2 * SR));
      drawScope(sig, mine, theirs);
      if (!theirs || theirs.clarity < 8) { sub('No reply heard. Is the other phone on Answer, with its volume up?'); continue; }
      const dA = (theirs.at - mine.at) / SR, v = decode(sig, theirs.at, SR);
      if (v == null) { lastDA = dA; sub('Heard the reply chirp but not its number. Type the other phone’s number below.'); $('details.more').open = true; continue; }
      const d = speed() / 2 * (dA - v / 1e5) + S.cal; got.push(d); lastDA = dA;
      show(got);
      await sleep(400);
    }
    if (got.length) { const m = median(got); S.log.push({ at: Date.now(), m: +m.toFixed(3), n: got.length, spread: +spread(got).toFixed(3) }); store.save(); }
    $('#btnGo').disabled = false;
  }
  let lastDA = null;
  const median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const spread = a => a.length < 2 ? 0 : Math.max(...a) - Math.min(...a);
  function show(got) {
    const m = median(got);
    $('#dist').innerHTML = (m < 1 ? (m * 100).toFixed(1) + '<small>cm</small>' : m.toFixed(2) + '<small>m</small>');
    sub(got.length > 1 ? `${got.length} rounds, spread ${(spread(got) * 100).toFixed(1)} cm` : 'One round');
    $('#out').innerHTML = `<table class="t"><tr><th>Round</th><th>Distance</th></tr>${got.map((g, i) => `<tr><td>${i + 1}</td><td>${(g * 100).toFixed(1)} cm</td></tr>`).join('')}</table>`;
  }
  function sub(s) { $('#sub').textContent = s; }

  // ---------- drawing ----------
  const cv = $('#scope'), g = cv.getContext('2d');
  function level(seg) { if (!cv.width) return; let p = 0; for (let i = 0; i < seg.length; i += 8) p = Math.max(p, Math.abs(seg[i])); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#4fd1ff'; g.fillRect(0, cv.height - 6, cv.width * Math.min(1, p * 3), 6); }
  function drawScope(sig, a, b) {
    cv.width = cv.clientWidth * devicePixelRatio; cv.height = 120 * devicePixelRatio; const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H); if (!a) return;
    const s0 = Math.max(0, Math.floor(a.at - .15 * SR)), s1 = Math.min(sig.length, Math.floor((b ? b.at : a.at) + .3 * SR)), n = s1 - s0;
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath();
    for (let x = 0; x < W; x++) { const i = s0 + Math.floor(x / W * n); let m = 0; for (let k = 0; k < n / W; k++) m = Math.max(m, Math.abs(sig[i + k] || 0)); g.moveTo(x, H / 2 - m * H * 1.4); g.lineTo(x, H / 2 + m * H * 1.4); }
    g.stroke();
    [[a, '#4fd1ff'], [b, '#ffb35c']].forEach(([p, c]) => { if (!p) return; const x = (p.at - s0) / n * W; g.strokeStyle = c; g.lineWidth = 2 * devicePixelRatio; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); });
  }

  // ---------- controls ----------
  async function pick(r) {
    try { await audio(); } catch (e) { toast('The microphone is needed: ' + e.message); return; }
    if (ctx.state === 'suspended') await ctx.resume();
    role = r; $('#roleA').classList.toggle('on', r === 'A'); $('#roleB').classList.toggle('on', r === 'B');
    $('#btnGo').disabled = r !== 'A'; $('#dist').textContent = '–';
    sub(r === 'A' ? 'Put the other phone on Answer, then tap Measure.' : 'Listening. Start the measurement on the other phone.');
  }
  $('#roleA').onclick = () => pick('A'); $('#roleB').onclick = () => pick('B');
  $('#btnGo').onclick = () => measure();
  $('#btnManual').onclick = () => { const v = parseFloat($('#manual').value); if (!(v > 0) || lastDA == null) return toast(lastDA == null ? 'Measure once first.' : 'Type the number shown on the other phone.'); show([speed() / 2 * (lastDA - v / 1000) + S.cal]); };
  $('#btnCal').onclick = () => {
    const raw = $('#dist').textContent; const cur = parseFloat(raw); if (!(cur > 0) || role !== 'A') return toast('Measure once with the phones at a known gap first.');
    const known = parseFloat(prompt('How far apart are the phones really, in centimetres?', '50')); if (!(known > 0)) return;
    const curM = raw.includes('cm') ? cur / 100 : cur; S.cal += known / 100 - curM; store.save(); toast(`Calibrated: ${(S.cal * 100).toFixed(1)} cm added to every measurement.`);
  };
  $('#btnTemp').onclick = () => { const t = parseFloat(prompt('Air temperature in °C (sound travels faster when warm)', S.temp)); if (isFinite(t)) { S.temp = t; store.save(); $('#btnTemp').textContent = t + ' °C'; } };
  $('#btnLog').onclick = () => { if (!S.log.length) return toast('No measurements yet.'); Kit.download(new Blob(['time,metres,rounds,spread_m\n' + S.log.map(l => [new Date(l.at).toISOString(), l.m, l.n, l.spread].join(',')).join('\n')], { type: 'text/csv' }), 'ranger.csv'); };
  $('#btnTemp').textContent = S.temp + ' °C';
  if ($('#btnSet')) $('#btnSet').onclick = () => toast('Tips: turn both phones to full media volume, face the speakers toward each other, keep the room quiet, and calibrate once at a known gap.', 6000);
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  if (store.data.seen) $('#start').hidden = true;
  window.__ranger = { chirp, tone, arrival, encode, decode, toneHz, DIGIT_AT, DIGIT_STEP };
})();
