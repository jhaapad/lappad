/* Roomprint: sine sweep in, room answer out, deconvolved into an impulse response; Schroeder decay per octave band gives RT60, EDT and C50. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { vol: .8, len: 3, L: 4, W: 3.5, Hh: 2.8, use: 'calls' };
  const store = Kit.store('room.v1', D), S = store.set, persist = () => store.save();
  store.data.rooms = store.data.rooms || [];
  const P = Kit.panel(S, persist);
  const BANDS = [125, 250, 500, 1000, 2000, 4000];
  const st = { ac: null, res: null, busy: false };

  /* ---------- audio in and out ---------- */
  const WORKLET = `class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.port.onmessage=e=>{this.on=e.data}}process(i){const c=i[0]&&i[0][0];if(this.on&&c)this.port.postMessage(c.slice(0));return true}}registerProcessor('room-rec',R);`;
  let sink = null;
  async function openAudio() {
    if (st.ac) { if (st.ac.state === 'suspended') await st.ac.resume().catch(() => {}); return true; }
    try { st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }); }
    catch (e) { toast(e && e.name === 'NotAllowedError' ? 'Roomprint needs the microphone to hear the room. Allow it in your browser settings.' : 'No microphone found on this device.', 5000); return false; }
    const ac = st.ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') await ac.resume().catch(() => {});
    st.sr = ac.sampleRate;
    const src = ac.createMediaStreamSource(st.stream), mute = ac.createGain(); mute.gain.value = 0; mute.connect(ac.destination);
    try {
      await ac.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' })));
      const n = new AudioWorkletNode(ac, 'room-rec'); n.port.onmessage = e => sink && sink(e.data); st.on = v => n.port.postMessage(v); src.connect(n); n.connect(mute);
    } catch (e) {
      const sp = ac.createScriptProcessor(4096, 1, 1); let on = false; sp.onaudioprocess = ev => { if (on && sink) sink(ev.inputBuffer.getChannelData(0).slice(0)); };
      st.on = v => { on = v; }; src.connect(sp); sp.connect(mute);
    }
    const t = st.stream.getAudioTracks()[0], set = t && t.getSettings ? t.getSettings() : {};
    st.cleanup = !!(set.echoCancellation || set.noiseSuppression);
    return true;
  }
  function record(secs, play) {
    return new Promise(res => {
      const parts = []; let got = 0; const need = Math.round(secs * st.sr);
      const done = () => { st.on(false); sink = null; const r = new Float32Array(got); let o = 0; parts.forEach(p => { r.set(p, o); o += p.length; }); res(r); };
      sink = d => { parts.push(d); got += d.length; if (got >= need && sink) { sink = null; done(); } };
      st.on(true); if (play) play();
      setTimeout(() => { if (sink) { sink = null; done(); } }, secs * 1000 + 1500);
    });
  }
  // exponential sweep: equal time per octave, so the low end gets enough energy
  function sweep(sr, T, f1, f2) {
    const n = Math.round(T * sr), s = new Float32Array(n), L = T / Math.log(f2 / f1), fade = Math.round(.05 * sr);
    for (let i = 0; i < n; i++) { const t = i / sr; let w = 1; if (i < fade) w = .5 - .5 * Math.cos(Math.PI * i / fade); if (i > n - fade) w = .5 - .5 * Math.cos(Math.PI * (n - i) / fade); s[i] = Math.sin(2 * Math.PI * f1 * L * (Math.exp(t / L) - 1)) * w; }
    return s;
  }

  /* ---------- maths ---------- */
  function fft(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  // recording divided by the sweep in the frequency domain, kept to the band the sweep covered
  function deconvolve(rec, sw, sr, f1, f2) {
    let N = 1; while (N < rec.length + sw.length) N <<= 1;
    const xr = new Float64Array(N), xi = new Float64Array(N), sr2 = new Float64Array(N), si = new Float64Array(N);
    xr.set(rec); sr2.set(sw); fft(xr, xi); fft(sr2, si);
    let mx = 0; for (let k = 0; k < N; k++) mx = Math.max(mx, sr2[k] * sr2[k] + si[k] * si[k]);
    const eps = mx * 1e-4;
    for (let k = 0; k < N; k++) {
      const f = Math.min(k, N - k) * sr / N; let w = 1;
      if (f < f1) w = Math.max(0, f / f1) ** 4; else if (f > f2) w = Math.max(0, 1 - (f - f2) / (f2 * .15));
      const d = sr2[k] * sr2[k] + si[k] * si[k] + eps, a = xr[k], b = xi[k];
      xr[k] = (a * sr2[k] + b * si[k]) / d * w; xi[k] = (b * sr2[k] - a * si[k]) / d * w;
    }
    fft(xr, xi, true);
    return Float32Array.from(xr.subarray(0, rec.length));
  }
  function biquadBP(x, f0, sr) {
    const w = 2 * Math.PI * f0 / sr, Q = 1.414, al = Math.sin(w) / (2 * Q), a0 = 1 + al;
    const b0 = al / a0, b2 = -al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0, y = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
    return y;
  }
  // energy decay of one band: Schroeder backwards integration up to where the decay meets the noise
  function decay(h, sr) {
    const e = new Float64Array(h.length); for (let i = 0; i < h.length; i++) e[i] = h[i] * h[i];
    const tail = Math.floor(e.length * .82); let noise = 0; for (let i = tail; i < e.length; i++) noise += e[i]; noise /= (e.length - tail);
    const win = Math.round(.01 * sr), sm = []; for (let i = 0; i + win <= e.length; i += win) { let s = 0; for (let j = 0; j < win; j++) s += e[i + j]; sm.push(s / win); }
    let pk = 0; for (let i = 0; i < sm.length; i++) if (sm[i] > sm[pk]) pk = i;
    let cut = sm.length; for (let i = pk; i < sm.length; i++) if (sm[i] < noise * 2) { cut = i; break; }
    const end = Math.min(e.length, cut * win), sch = new Float64Array(end); let acc = 0;
    for (let i = end - 1; i >= 0; i--) { acc += Math.max(0, e[i] - noise); sch[i] = acc; }
    const db = new Float32Array(end), top = sch[0] || 1e-30; for (let i = 0; i < end; i++) db[i] = 10 * Math.log10(Math.max(sch[i], top * 1e-9) / top);
    const range = 10 * Math.log10((sm[pk] || 1e-30) / (noise || 1e-30));
    const fit = (a, b) => { let i0 = -1, i1 = -1; for (let i = 0; i < end; i++) { if (i0 < 0 && db[i] <= a) i0 = i; if (db[i] <= b) { i1 = i; break; } } if (i0 < 0 || i1 < 0 || i1 - i0 < 10) return null; let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0; for (let i = i0; i <= i1; i += 4) { const t = i / sr; sx += t; sy += db[i]; sxx += t * t; sxy += t * db[i]; n++; } const sl = (n * sxy - sx * sy) / (n * sxx - sx * sx); return sl < 0 ? -60 / sl : null; };
    const t20 = fit(-5, -25), t10 = fit(-5, -15), edt = fit(0, -10);
    return { db, rt: t20 || t10, rough: !t20, edt, range };
  }
  function analyse(ir, sr) {
    let p = 0; for (let i = 0; i < ir.length; i++) if (Math.abs(ir[i]) > Math.abs(ir[p])) p = i;
    const a = Math.max(0, p - Math.round(.002 * sr)), h = ir.subarray(a, Math.min(ir.length, a + Math.round(2.6 * sr)));
    const bands = BANDS.map(f => { if (f * 1.5 > sr / 2) return null; const y = biquadBP(biquadBP(h, f, sr), f, sr); return Object.assign({ f }, decay(y, sr)); });
    const broad = decay(h, sr);
    // speech clarity from the 500 Hz to 2 kHz part
    const sp = biquadBP(biquadBP(h, 1000, sr), 1000, sr); let e1 = 0, e2 = 0; const n50 = Math.round(.05 * sr), nEnd = Math.min(sp.length, Math.round(1.5 * sr));
    for (let i = 0; i < nEnd; i++) { const v = sp[i] * sp[i]; if (i < n50) e1 += v; else e2 += v; }
    const c50 = 10 * Math.log10(e1 / (e2 || 1e-30));
    const mids = bands.filter(b => b && (b.f === 500 || b.f === 1000) && b.rt).map(b => b.rt);
    const rt = mids.length ? mids.reduce((x, y) => x + y) / mids.length : broad.rt;
    const eds = bands.filter(b => b && (b.f === 500 || b.f === 1000) && b.edt).map(b => b.edt);
    return { rt, c50, edt: eds.length ? eds.reduce((x, y) => x + y) / eds.length : broad.edt, range: broad.range, bands, broad, rough: bands.some(b => b && b.rough && (b.f === 500 || b.f === 1000)) };
  }
  function word(rt) {
    if (rt == null) return ['Couldn\'t tell', 'The room\'s answer was too quiet against the background. Try louder, or with less noise around.'];
    if (rt < .3) return ['Very dead', 'Like a wardrobe or a recording booth. Voices sound close and dry.'];
    if (rt < .5) return ['Dry', 'Good for calls, voice recording and online classes.'];
    if (rt < .8) return ['Comfortable', 'A furnished living room. Fine for talking and music at home.'];
    if (rt < 1.2) return ['Lively', 'Echoey for talking: calls will sound hollow, a crowd will get loud.'];
    if (rt < 2) return ['Hall-like', 'Big and ringing, like an empty hall or a tiled stairwell. Speech blurs.'];
    return ['Cathedral', 'Every sound hangs in the air for seconds.'];
  }

  /* ---------- runs ---------- */
  async function measure() {
    if (st.busy) return; if (!(await openAudio())) return;
    st.busy = true; const sr = st.sr, f1 = 60, f2 = Math.min(16000, sr / 2 - 1000), sw = sweep(sr, S.len, f1, f2);
    $('#bigRT').textContent = '…'; $('#bigWord').textContent = 'Listening. Stay quiet and keep still.'; Kit.wake(true);
    const rec = await record(S.len + 2.6, () => { const b = st.ac.createBuffer(1, sw.length, sr); b.getChannelData(0).set(sw); const s = st.ac.createBufferSource(), g = st.ac.createGain(); g.gain.value = S.vol; s.buffer = b; s.connect(g).connect(st.ac.destination); s.start(st.ac.currentTime + .1); });
    Kit.wake(false);
    let pk = 0; for (const v of rec) pk = Math.max(pk, Math.abs(v));
    if (pk < .003) { st.busy = false; $('#bigRT').textContent = '–'; $('#bigWord').textContent = 'The microphone heard almost nothing. Turn the volume up and try again.'; return; }
    const ir = deconvolve(rec, sw, sr, f1, f2); show(analyse(ir, sr), 'sweep'); st.busy = false;
    if (pk > .98) toast('The sound clipped. Turn the volume down a little for a cleaner reading.', 4500);
    if (st.cleanup) toast('This browser cleaned the microphone sound, which can shorten the echo. Treat the numbers as rough.', 5000);
  }
  async function clap() {
    if (st.busy) return; if (!(await openAudio())) return;
    st.busy = true; $('#bigRT').textContent = '3'; $('#bigWord').textContent = 'Get ready to clap once, sharply.';
    for (const n of ['2', '1']) { await new Promise(r => setTimeout(r, 700)); $('#bigRT').textContent = n; }
    await new Promise(r => setTimeout(r, 700)); $('#bigRT').textContent = 'Clap!'; $('#bigWord').textContent = 'Clap now, then stay quiet.';
    const rec = await record(4, null);
    let p = 0; for (let i = 0; i < rec.length; i++) if (Math.abs(rec[i]) > Math.abs(rec[p])) p = i;
    st.busy = false;
    if (Math.abs(rec[p]) < .05) { $('#bigRT').textContent = '–'; $('#bigWord').textContent = 'No clap heard. Clap louder, closer to the phone.'; return; }
    show(analyse(rec.subarray(Math.max(0, p - 100)), st.sr), 'clap');
  }
  // a made-up room: decaying noise with less echo at the top end, played through the same sweep maths
  function fakeIR(sr, rt, o = {}) {
    const n = Math.round(2.6 * sr), h = new Float32Array(n), lp = 1 - Math.exp(-2 * Math.PI * 3500 / sr); let y = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; const r = Math.random() * 2 - 1; y += lp * (r - y); const v = (r * .5 + y * .5) * Math.exp(-6.91 * t / rt) * (t > .004 ? 1 : 0); h[i] = v * .25; }
    h[0] = 1; [.006, .011, .017].forEach((d, k) => h[Math.round(d * sr)] += .5 / (k + 1));
    for (let i = 0; i < n; i++) h[i] += (Math.random() - .5) * (o.noise || 1e-4);
    return h;
  }
  function convolve(a, b) { let N = 1; while (N < a.length + b.length) N <<= 1; const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N); ar.set(a); br.set(b); fft(ar, ai); fft(br, bi); for (let k = 0; k < N; k++) { const r = ar[k] * br[k] - ai[k] * bi[k]; ai[k] = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; } fft(ar, ai, true); return Float32Array.from(ar.subarray(0, a.length + b.length - 1)); }
  function fakeRun(rt = .9, o = {}) {
    const sr = 48000, f1 = 60, f2 = 16000, sw = sweep(sr, 3, f1, f2), ir = fakeIR(sr, rt, o), lat = Math.round(.08 * sr);
    const wet = convolve(sw, ir), rec = new Float32Array(lat + wet.length + sr); rec.set(wet, lat);
    for (let i = 0; i < rec.length; i++) rec[i] = rec[i] * .1 + (Math.random() - .5) * (o.mic || 2e-4);
    return analyse(deconvolve(rec, sw, sr, f1, f2), sr);
  }

  /* ---------- show ---------- */
  function show(r, how) {
    st.res = Object.assign(r, { how, t: Date.now() });
    const [w, line] = word(r.rt);
    $('#bigRT').textContent = r.rt ? r.rt.toFixed(2) + ' s' : '?';
    $('#bigWord').textContent = `${w}. ${line}`;
    $('#sRT').textContent = r.rt ? r.rt.toFixed(2) + ' s' : '–';
    $('#sC50').textContent = isFinite(r.c50) ? (r.c50 >= 0 ? '+' : '') + r.c50.toFixed(1) + ' dB' : '–';
    $('#sC50').title = r.c50 > 3 ? 'Clear' : r.c50 > -2 ? 'Fair' : 'Muddy';
    $('#sEDT').textContent = r.edt ? r.edt.toFixed(2) + ' s' : '–';
    $('#sRange').textContent = r.range > 45 ? 'good' : r.range > 30 ? 'fair' : 'rough';
    $('#btnSave').disabled = !r.rt; draw();
  }
  const cv = $('#plot'), cx = cv.getContext('2d');
  const COL = ['#7a6cff', '#b48cff', '#ff7ad9', '#ffc26b', '#66e0ff', '#7dffb0'];
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    const w = cv.width, h = cv.height; cx.clearRect(0, 0, w, h); const R = st.res; if (!R) return;
    const top = 110 * d, gh = (h - top) * .58, bx = 44 * d, bw = w - bx - 16 * d, by = top;
    cx.strokeStyle = 'rgba(255,255,255,.1)'; cx.fillStyle = '#9aa3b8'; cx.font = `${11 * d}px system-ui`; cx.lineWidth = d;
    for (let db = 0; db >= -60; db -= 20) { const y = by + (-db / 60) * gh; cx.beginPath(); cx.moveTo(bx, y); cx.lineTo(bx + bw, y); cx.stroke(); cx.fillText(db + ' dB', 4 * d, y + 4 * d); }
    const tmax = Math.max(.5, Math.min(2.5, (R.rt || 1) * 1.3));
    for (let s = 0; s <= tmax + 1e-9; s += tmax > 1.5 ? .5 : .25) { const x = bx + s / tmax * bw; cx.fillText(s.toFixed(2).replace(/0$/, '') + ' s', x - 8 * d, by + gh + 14 * d); }
    R.bands.forEach((b, i) => { if (!b) return; cx.strokeStyle = COL[i]; cx.lineWidth = 2 * d; cx.beginPath(); const sr = st.sr || 48000; for (let k = 0; k < b.db.length; k += 64) { const t = k / sr; if (t > tmax) break; const x = bx + t / tmax * bw, y = by + Math.min(60, -b.db[k]) / 60 * gh; k ? cx.lineTo(x, y) : cx.moveTo(x, y); } cx.stroke(); });
    // bars
    const y0 = by + gh + 34 * d, bh = h - y0 - 26 * d, n = BANDS.length, cw = bw / n, mx = Math.max(1, ...R.bands.map(b => b && b.rt || 0));
    R.bands.forEach((b, i) => {
      const x = bx + i * cw + cw * .18, ww = cw * .64; cx.fillStyle = '#9aa3b8'; cx.textAlign = 'center';
      cx.fillText(BANDS[i] >= 1000 ? BANDS[i] / 1000 + 'k' : BANDS[i], x + ww / 2, y0 + bh + 16 * d);
      if (!b || !b.rt) { cx.fillText('–', x + ww / 2, y0 + bh - 4 * d); return; }
      const hh = b.rt / mx * (bh - 16 * d); cx.fillStyle = COL[i]; cx.globalAlpha = b.rough ? .5 : 1; cx.fillRect(x, y0 + bh - hh, ww, hh); cx.globalAlpha = 1;
      cx.fillStyle = '#f2f5ff'; cx.fillText(b.rt.toFixed(2), x + ww / 2, y0 + bh - hh - 5 * d);
    });
    cx.textAlign = 'left'; cx.fillStyle = '#9aa3b8'; cx.fillText('Echo time by pitch, deep to bright (Hz). Faded bars are rough.', bx, y0 - 6 * d);
  }
  window.addEventListener('resize', draw);

  /* ---------- rooms and fixing ---------- */
  $('#btnSave').onclick = () => {
    const R = st.res; if (!R || !R.rt) return;
    const name = prompt('Name this room', 'Room ' + (store.data.rooms.length + 1)); if (name == null) return;
    store.data.rooms.unshift({ name: name.slice(0, 40), t: R.t, rt: R.rt, c50: R.c50, bands: R.bands.map(b => b && b.rt ? +b.rt.toFixed(2) : null), how: R.how });
    persist(); toast('Saved.'); rooms();
  };
  function rooms() {
    P.open('Rooms', b => {
      const list = store.data.rooms; if (!list.length) return P.note(b, 'Measure a room and press Save to compare rooms later: the bedroom against the study, before and after a new rug.');
      const ul = el('ul', 'list');
      list.forEach((r, i) => { const li = el('li', '', `<div><b>${esc(r.name)}</b> · ${r.rt.toFixed(2)} s · ${word(r.rt)[0]}<small>${Kit.when(r.t)} · clarity ${r.c50 >= 0 ? '+' : ''}${r.c50.toFixed(1)} dB · by ${r.how}</small></div>`); const x = el('button', 'chip', 'Remove'); x.onclick = () => { list.splice(i, 1); persist(); rooms(); }; li.appendChild(x); ul.appendChild(li); });
      b.appendChild(ul);
    });
  }
  $('#btnRooms').onclick = rooms;
  const USES = { calls: ['Calls and recording', .35], living: ['Living room', .5], music: ['Music practice', .7], class: ['Classroom or meeting room', .6] };
  function fix() {
    P.open('Fix it', b => {
      const R = st.res;
      P.note(b, 'Tell Roomprint the room\'s size and what it is for. It works out how much soft material would bring the echo where you want it (the Sabine formula).');
      const g = el('div', 'dims');
      [['L', 'Length m'], ['W', 'Width m'], ['Hh', 'Height m']].forEach(([k, lab]) => { const l = el('label', '', esc(lab)); const i = el('input'); i.type = 'number'; i.step = '0.1'; i.min = '1'; i.value = S[k]; i.oninput = () => { S[k] = Math.max(1, +i.value || 1); persist(); out(); }; l.appendChild(i); g.appendChild(l); });
      b.appendChild(g);
      P.opts(b, 'What is the room for?', 'use', Object.entries(USES).map(([k, v]) => [k, v[0]]), null, () => out());
      const o = el('div', 'fix'); b.appendChild(o);
      function out() {
        const V = S.L * S.W * S.Hh, goal = USES[S.use][1];
        if (!R || !R.rt) return (o.innerHTML = `Measure the room first. For a ${V.toFixed(0)} m³ room, ${esc(USES[S.use][0].toLowerCase())} wants an echo time of about <b>${goal} s</b>.`);
        const now = .161 * V / R.rt, want = .161 * V / goal, extra = want - now;
        if (extra <= 0) return (o.innerHTML = `At <b>${R.rt.toFixed(2)} s</b> the room is already as dry as ${esc(USES[S.use][0].toLowerCase())} needs (about ${goal} s). ${R.rt < goal * .6 ? 'If anything it is a little dead; a bare wall or hard floor would liven it.' : ''}`);
        const m2 = extra / .5;
        o.innerHTML = `Now: <b>${R.rt.toFixed(2)} s</b>. Goal: <b>${goal} s</b>.<br>That takes about <b>${m2.toFixed(1)} m²</b> of soft material: heavy curtains, a thick rug, a sofa, a full bookshelf, acoustic panels. A double bed counts for about 2 m², a rug of 2×3 m for 2 to 3 m². Spread it around rather than on one wall, and cover hard parallel walls first.`;
      }
      out();
    });
  }
  $('#btnFix').onclick = fix;
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.range(b, 'Sweep volume', 'vol', .2, 1, .05, v => Math.round(v * 100) + '%', 'Louder gives a cleaner reading in a noisy place. Turn it down if the sound clips.');
    P.opts(b, 'Sweep length', 'len', [[2, '2 s'], [3, '3 s'], [5, '5 s']], 'Longer sweeps beat background noise better.');
    P.grp(b, 'How it works');
    P.note(b, 'Roomprint plays a sweep from deep to high, records the room at the same time and divides one by the other. What is left is how the room answers a single click, its impulse response. Backwards integration of that answer (the Schroeder method) shows how fast sound dies away. The echo time is how long it would take to fall by 60 dB, worked out from the fall between −5 and −25 dB.');
    P.note(b, 'Phone speakers barely play below 150 Hz, so the deepest band is often rough. Readings shift a little with where the phone stands; the middle of the room, away from walls, is best.');
  });
  $('#btnMeasure').onclick = measure; $('#btnClap').onclick = clap;
  $('#btnDemo').onclick = () => { const rt = +(0.4 + Math.random() * 1.2).toFixed(2); $('#bigRT').textContent = '…'; setTimeout(() => { show(fakeRun(rt), 'fake room'); toast(`A made-up room built to ring for ${rt} s. See how close the measurement comes.`, 5000); }, 30); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  window.__room = { fakeRun, fakeIR, analyse, deconvolve, sweep, show, st, S };
})();
