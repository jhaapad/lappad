/* Postcard: a few seconds of sound painted as a landscape. Bands become ridges, transients birds or stars, noise rain. */
(function () {
  'use strict';
  const { $, toast } = Kit;
  const D = { seed: 1 };
  const store = Kit.store('postcard.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const cv = $('#cv'); let ac = null, rec = null, samples = null, rate = 44100, feat = null;
  const W = 1200, H = 1500; cv.width = W; cv.height = H;
  // keep the card 4 by 5 whatever the screen
  function fit() { const w = $('.cardwrap'); const bw = w.clientWidth, bh = w.clientHeight; const s = Math.min(bw / 4, bh / 5); cv.style.width = Math.floor(s * 4) + 'px'; cv.style.height = Math.floor(s * 5) + 'px'; }
  addEventListener('resize', fit); setTimeout(fit, 0);

  // ---------- listening ----------
  function features(x, sr) {
    const n = 2048, hop = 1024, fr = DSP.stft(x, n, hop), bin = sr / n;
    const bands = [[40, 250], [250, 1000], [1000, 4000], [4000, 12000]].map(([a, b]) => [Math.max(1, Math.round(a / bin)), Math.min(n / 2 - 1, Math.round(b / bin))]);
    const env = bands.map(() => []), loud = [], cent = [], flat = [];
    for (const m of fr) {
      bands.forEach(([a, b], k) => { let s = 0; for (let i = a; i <= b; i++) s += m[i] * m[i]; env[k].push(Math.sqrt(s / (b - a + 1))); });
      let t = 0, c = 0, lg = 0, ar = 0, N = 0;
      for (let i = 2; i < n / 2; i++) { const v = m[i] + 1e-9; t += v; c += v * i * bin; lg += Math.log(v); ar += v; N++; }
      cent.push(c / t); flat.push(Math.exp(lg / N) / (ar / N)); loud.push(t / N);
    }
    // onsets: a jump in loudness well above the recent level
    const on = []; let avg = loud[0] || 0;
    loud.forEach((v, i) => { if (i > 2 && v > avg * 2.2 && v > loud[i - 1] * 1.4 && (!on.length || i - on[on.length - 1].i > 3)) on.push({ i, v, c: cent[i] }); avg = avg * .9 + v * .1; });
    const mean = a => a.reduce((p, q) => p + q, 0) / Math.max(1, a.length);
    const peakI = loud.indexOf(Math.max(...loud));
    const rms = Math.sqrt(mean(Array.from(x, v => v * v)));
    return { env, loud, cent, flat, on, frames: fr.length, sec: x.length / sr, centroid: mean(cent), flatness: mean(flat), rms, peak: peakI / Math.max(1, fr.length - 1),
      db: 20 * Math.log10(rms + 1e-9), hash: Array.from(x.subarray(0, 4096)).reduce((h, v) => (h * 31 + Math.round(v * 1e4)) | 0, 7) };
  }

  // ---------- painting ----------
  function rnd(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function smooth(a, k) { const o = []; for (let i = 0; i < a.length; i++) { let s = 0, n = 0; for (let j = -k; j <= k; j++) { const v = a[i + j]; if (v != null) { s += v; n++; } } o.push(s / n); } return o; }
  function mix(a, b, t) { return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }
  const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  function palette(f) {
    // brightness of the sound picks the time of day, from night to noon
    const b = Math.max(0, Math.min(1, (f.centroid - 600) / 2600));
    const night = { top: [8, 10, 30], bot: [40, 32, 80], ridge: [[22, 24, 48], [32, 30, 64], [44, 38, 80], [16, 16, 32]], sun: [240, 236, 220] };
    const dusk = { top: [40, 30, 90], bot: [250, 140, 100], ridge: [[110, 70, 120], [80, 50, 100], [55, 36, 80], [30, 22, 50]], sun: [255, 200, 120] };
    const day = { top: [70, 150, 230], bot: [200, 230, 250], ridge: [[150, 180, 210], [100, 150, 170], [70, 130, 110], [40, 90, 70]], sun: [255, 244, 200] };
    const lerpP = (p, q, t) => ({ top: mix(p.top, q.top, t), bot: mix(p.bot, q.bot, t), ridge: p.ridge.map((r, i) => mix(r, q.ridge[i], t)), sun: mix(p.sun, q.sun, t) });
    return { p: b < .5 ? lerpP(night, dusk, b * 2) : lerpP(dusk, day, (b - .5) * 2), night: b < .3, b };
  }
  function paint() {
    const g = cv.getContext('2d');
    if (!feat) { g.fillStyle = '#151824'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.4)'; g.font = '600 44px system-ui'; g.textAlign = 'center'; g.fillText('Listen, and the sound', W / 2, H / 2 - 20); g.fillText('becomes a landscape', W / 2, H / 2 + 40); return; }
    const f = feat, R = rnd(f.hash + S.seed * 7919), pal = palette(f), p = pal.p, horizon = H * .62;
    // sky
    const sky = g.createLinearGradient(0, 0, 0, horizon); sky.addColorStop(0, rgb(p.top)); sky.addColorStop(1, rgb(p.bot)); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // stars or birds for each sudden sound
    const loudMax = Math.max(...f.loud, 1e-9);
    if (pal.night) { for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,255,255,${.15 + R() * .4})`; g.fillRect(R() * W, R() * horizon * .8, 2, 2); } }
    // the sun or moon sits at the loudest moment, sized by how loud the place was
    const sunR = 50 + 110 * Math.max(0, Math.min(1, (f.db + 60) / 45)), sx = W * (.12 + .76 * f.peak), sy = horizon * (.25 + .45 * (1 - pal.b));
    const glow = g.createRadialGradient(sx, sy, sunR * .3, sx, sy, sunR * 3); glow.addColorStop(0, `rgba(${p.sun},.45)`.replace('rgba(', 'rgba(')); glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, horizon * 1.2); g.fillStyle = rgb(p.sun); g.beginPath(); g.arc(sx, sy, sunR, 0, 7); g.fill();
    f.on.slice(0, 40).forEach(o => {
      const x = W * (o.i / Math.max(1, f.frames - 1)), y = horizon * (.15 + .55 * (1 - Math.min(1, o.c / 5000))) + (R() - .5) * 60, s = 10 + 30 * Math.min(1, o.v / loudMax);
      if (pal.night) { g.fillStyle = 'rgba(255,250,220,.95)'; star(g, x, y, s * .6); }
      else { g.strokeStyle = `rgba(30,30,40,${.55 + R() * .3})`; g.lineWidth = 4; g.beginPath(); g.moveTo(x - s, y - s * .3); g.quadraticCurveTo(x - s * .4, y - s * .7, x, y); g.quadraticCurveTo(x + s * .4, y - s * .7, x + s, y - s * .3); g.stroke(); }
    });
    // ridges: high sounds far away, low sounds near
    const order = [3, 2, 1, 0];
    order.forEach((band, li) => {
      const e = smooth(f.env[band], 3 + li * 2), m = Math.max(...e, 1e-9), base = horizon + li * H * .085, amp = H * (.09 + li * .035);
      g.fillStyle = rgb(p.ridge[li]); g.beginPath(); g.moveTo(0, H);
      const steps = 160;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, v = e[Math.min(e.length - 1, Math.floor(t * (e.length - 1)))] / m;
        const jag = (Math.sin(t * (20 + li * 13) + li) + Math.sin(t * (47 + li * 7)) * .5) * .06 + (R() - .5) * .03 * (3 - li);
        g.lineTo(t * W, base - amp * (v * .9 + jag + .1));
      }
      g.lineTo(W, H); g.closePath(); g.fill();
      // light mist between ridges
      const mist = g.createLinearGradient(0, base - amp, 0, base + 30); mist.addColorStop(0, 'rgba(255,255,255,0)'); mist.addColorStop(1, `rgba(${p.bot.join(',')},.18)`); g.fillStyle = mist; g.fillRect(0, base - amp, W, amp + 30);
    });
    // a lake when a steady low hum runs through it
    const low = f.env[0], lowSteady = low.length ? 1 - (Math.max(...low) - Math.min(...low)) / (Math.max(...low) + 1e-9) : 0;
    if (lowSteady > .35) { const ly = H * .9; const lk = g.createLinearGradient(0, ly, 0, H); lk.addColorStop(0, `rgba(${p.top.join(',')},.85)`); lk.addColorStop(1, `rgba(${p.bot.join(',')},.6)`); g.fillStyle = lk; g.fillRect(0, ly, W, H - ly); g.strokeStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 24; i++) { const y = ly + 10 + R() * (H - ly - 20), x = R() * W; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40 + R() * 80, y); g.stroke(); } }
    // rain or mist when the sound is mostly hiss
    if (f.flatness > .28) { g.strokeStyle = 'rgba(220,230,255,.22)'; g.lineWidth = 2; const n = Math.round(200 * Math.min(1, (f.flatness - .28) * 4)); for (let i = 0; i < n; i++) { const x = R() * W, y = R() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 10, y + 40); g.stroke(); } }
    // the sound itself, as a thin line along the bottom, and the caption
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, H - 120, W, 120);
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.beginPath();
    f.loud.forEach((v, i) => { const x = 40 + (W - 80) * i / Math.max(1, f.loud.length - 1), y = H - 98 - 30 * v / loudMax; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    const place = $('#place').value.trim(), when = new Date().toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
    g.fillStyle = '#fff'; g.font = '700 40px Georgia, serif'; g.textAlign = 'left'; g.fillText(place ? `The sound of ${place}` : 'The sound of here', 40, H - 40);
    g.font = '24px system-ui'; g.fillStyle = 'rgba(255,255,255,.75)'; g.textAlign = 'right'; g.fillText(`${when} · ${f.sec.toFixed(1)} s`, W - 40, H - 42);
    g.textAlign = 'left';
  }
  function star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); }
  function show(x, sr) {
    samples = x; rate = sr; feat = features(x, sr);
    $('#sLen').textContent = feat.sec.toFixed(1); $('#sLoud').textContent = Math.round(feat.db + 90) + ' dB'; $('#sBright').textContent = Math.round(feat.centroid) + ' Hz'; $('#sEvents').textContent = feat.on.length;
    paint();
  }

  // ---------- buttons ----------
  async function listen() {
    if (rec) { rec.stop(); return; }
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); await ac.resume();
      const stream = await DSP.mic(); rec = DSP.record(ac, stream, 8);
      $('#btnRec').classList.add('rec'); let t0 = Date.now();
      const tick = setInterval(() => { $('#btnRec').textContent = `Listening ${Math.max(0, 8 - (Date.now() - t0) / 1000).toFixed(0)} s · stop`; if (Date.now() - t0 > 8000) rec && rec.stop(); }, 200);
      const x = await rec.done; clearInterval(tick); stream.getTracks().forEach(t => t.stop()); rec = null;
      $('#btnRec').classList.remove('rec'); $('#btnRec').textContent = 'Listen 8 s';
      if (x.length < ac.sampleRate * .5) return toast('That was too short. Try again.');
      show(x, ac.sampleRate);
    } catch (e) { rec = null; $('#btnRec').classList.remove('rec'); $('#btnRec').textContent = 'Listen 8 s'; toast('The microphone is not available here: ' + (e.message || e.name)); }
  }
  $('#btnRec').onclick = listen;
  $('#btnFile').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'audio/*'; i.onchange = async () => { const f = i.files[0]; if (!f) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const buf = await ac.decodeAudioData(await f.arrayBuffer()); const x = buf.getChannelData(0); const max = Math.min(x.length, buf.sampleRate * 30); show(x.slice(0, max), buf.sampleRate); if (x.length > max) toast('Used the first 30 seconds.'); } catch (e) { toast('Could not read that audio file.'); } }; i.click(); };
  $('#btnShuffle').onclick = () => { if (!feat) return toast('Listen first.'); S.seed++; persist(); paint(); };
  $('#btnSave').onclick = () => { if (!feat) return toast('Listen first.'); paint(); cv.toBlob(b => Kit.download(b, 'postcard-' + Kit.stamp() + '.png'), 'image/png'); };
  $('#btnPlay').onclick = () => { if (!samples) return toast('Nothing recorded yet.'); ac = ac || new AudioContext(); const b = ac.createBuffer(1, samples.length, rate); b.copyToChannel(samples, 0); const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(); };
  $('#place').addEventListener('input', () => { store.data.place = $('#place').value; persist(); if (feat) paint(); });
  $('#btnSet').onclick = () => P.open('Postcard', b => {
    P.note(b, 'How the sound is read: it is split into four bands, from the deep rumble under 250 Hz to the hiss above 4,000 Hz. Each band draws one ridge, with the deepest nearest you. The average pitch sets the time of day, sudden jumps in loudness become birds or stars, and a sound that is mostly hiss brings rain.');
    P.note(b, 'Repaint keeps the shape of the sound and changes the small details.');
  });
  // a sample: birds over a distant road, so the page works without a microphone
  function sample() {
    const sr = 44100, n = sr * 8, x = new Float32Array(n); let lp = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; lp += (w - lp) * .02; x[i] = lp * .5 * (1 + .5 * Math.sin(i / sr * .8)); }
    for (let k = 0; k < 14; k++) { const s = Math.floor((0.3 + k * .55 + Math.random() * .2) * sr), f0 = 2500 + Math.random() * 2000; for (let j = 0; j < sr * .12; j++) { const t = j / sr; x[s + j] += .35 * Math.sin(2 * Math.PI * (f0 + 1800 * t / .12) * t) * Math.sin(Math.PI * t / .12); } }
    return x;
  }
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; show(sample(), 44100); };
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.place) $('#place').value = store.data.place;
  paint();
  window.__postcard = { show, features, paint, sample, get feat() { return feat; } };
})();
