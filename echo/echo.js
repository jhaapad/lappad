/* Echo: phone sonar. Play a chirp, record, find the direct sound and the echo after it with a matched filter,
   and turn the delay into a distance. Shows how sure it is and says when it can't tell. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = {
    sound: 'chirp', vol: .7, lo: 2000, hi: 10000, len: 10,
    pings: 5, pick: 'nearest', minD: .3, maxD: 4, temp: 22, units: 'm', every: 1,
    offset: 0, base: null
  };
  const store = Kit.store('echo.v1', D), S = store.set;
  if (!store.data.hist) store.data.hist = [];
  const persist = () => store.save();
  const P = Kit.panel(S, persist);
  const SOUNDS = {
    chirp: ['Chirp', 2000, 10000, 10, 'A short sweep you can hear. Works on most phones.'],
    soft: ['Soft', 3000, 7000, 20, 'Lower and gentler, a little less precise.'],
    high: ['Very high', 15500, 20000, 15, 'Hard for most adults to hear. Some phones can\'t play or pick it up, so try Chirp first.'],
    custom: ['My own', null, null, null, 'Set the range and length yourself below.']
  };

  const st = { ac: null, stream: null, node: null, busy: false, scan: false, last: null, prof: null, demo: false, sr: 48000 };
  const speed = () => 331.3 + .606 * S.temp; // metres per second at this air temperature

  /* ---------- audio ---------- */
  const WORKLET = `class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.port.onmessage=e=>{this.on=e.data}}process(i){const c=i[0]&&i[0][0];if(this.on&&c)this.port.postMessage(c.slice(0));return true}}registerProcessor('echo-rec',R);`;
  let sink = null;
  async function openAudio() {
    if (st.ac) return true;
    try {
      st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    } catch (e) {
      toast(e && e.name === 'NotAllowedError' ? 'Echo needs the microphone to hear the echo. Allow it in your browser settings.' : 'No microphone found on this device.', 5000);
      return false;
    }
    const ac = st.ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    if (ac.state === 'suspended') try { await ac.resume(); } catch (e) {}
    st.sr = ac.sampleRate;
    const src = ac.createMediaStreamSource(st.stream);
    const mute = ac.createGain(); mute.gain.value = 0; mute.connect(ac.destination);
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ac.audioWorklet.addModule(url);
      st.node = new AudioWorkletNode(ac, 'echo-rec');
      st.node.port.onmessage = e => sink && sink(e.data);
      st.on = v => st.node.port.postMessage(v);
      src.connect(st.node); st.node.connect(mute);
    } catch (e) {
      const sp = ac.createScriptProcessor(2048, 1, 1); let on = false;
      sp.onaudioprocess = ev => { if (on && sink) sink(ev.inputBuffer.getChannelData(0).slice(0)); };
      st.on = v => { on = v; }; src.connect(sp); sp.connect(mute); st.node = sp;
    }
    const tr = st.stream.getAudioTracks()[0], set = tr && tr.getSettings ? tr.getSettings() : {};
    st.cleanup = set.echoCancellation || set.noiseSuppression;
    return true;
  }
  function sweep(lo, hi, ms, sr) {
    const n = Math.max(16, Math.round(ms / 1000 * sr)), I = new Float32Array(n), Q = new Float32Array(n), T = n / sr, k = (hi - lo) / T;
    for (let i = 0; i < n; i++) {
      const t = i / sr, ph = 2 * Math.PI * (lo * t + k * t * t / 2), w = .5 - .5 * Math.cos(2 * Math.PI * i / (n - 1));
      I[i] = Math.sin(ph) * w; Q[i] = Math.cos(ph) * w;
    }
    return { I, Q, bw: Math.abs(hi - lo) };
  }
  function shape() {
    const s = SOUNDS[S.sound];
    return S.sound === 'custom' || !s[1] ? [S.lo, S.hi, S.len] : [s[1], Math.min(s[2], st.sr / 2 - 500), s[3]];
  }
  // play one chirp and record around it
  function pingOnce() {
    const ac = st.ac, sr = st.sr, [lo, hi, ms] = shape(), ch = sweep(lo, hi, ms, sr);
    const need = Math.round((0.7 + ms / 1000 + 2 * S.maxD / speed()) * sr);
    return new Promise(res => {
      const parts = []; let got = 0;
      sink = d => { parts.push(d); got += d.length; if (got >= need) done(); };
      let ended = false;
      const done = () => { if (ended) return; ended = true; st.on(false); sink = null; const r = new Float32Array(got); let o = 0; parts.forEach(p => { r.set(p, o); o += p.length; }); res({ rec: r, ch }); };
      st.on(true);
      const b = ac.createBuffer(1, ch.I.length, sr); b.copyToChannel ? b.copyToChannel(ch.I, 0) : b.getChannelData(0).set(ch.I);
      const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = S.vol; s.buffer = b; s.connect(g).connect(ac.destination);
      s.start(ac.currentTime + .06);
      setTimeout(done, need / sr * 1000 + 600);
    });
  }

  /* ---------- the maths ---------- */
  // matched filter: how strongly the chirp shows up at every moment of the recording
  function envelope(rec, ch) {
    const L = ch.I.length, N = rec.length - L; if (N <= 0) return new Float32Array(0);
    const env = new Float32Array(N), I = ch.I, Q = ch.Q;
    for (let n = 0; n < N; n++) { let a = 0, b = 0; for (let k = 0; k < L; k++) { const x = rec[n + k]; a += I[k] * x; b += Q[k] * x; } env[n] = Math.sqrt(a * a + b * b); }
    return env;
  }
  function median(a) { const b = Array.from(a).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; }
  // one ping: find the direct sound (loudest), then keep what comes after it, scaled so the direct sound is 1
  function onePing(rec, ch, sr, maxD) {
    const env = envelope(rec, ch); if (!env.length) return { heard: false };
    let t0 = 0; for (let i = 1; i < env.length; i++) if (env[i] > env[t0]) t0 = i;
    const nMax = Math.round(2 * maxD / speed() * sr) + 40, seg = new Float32Array(nMax);
    const peak = env[t0] || 1e-9, bg = median(env.subarray(0, Math.max(10, t0 - 200)));
    for (let i = 0; i < nMax; i++) seg[i] = (env[t0 + i] || 0) / peak;
    // a real chirp gives a very sharp peak; a hum or someone else's beep gives a broad one
    let w = 1; for (let i = t0 + 1; i < env.length && env[i] > peak / 2; i++) w++; for (let i = t0 - 1; i >= 0 && env[i] > peak / 2; i--) w++;
    const sharp = w <= Math.max(8, 4 * sr / (ch.bw || 4000));
    return { heard: peak > bg * 8 && peak > 1e-4 && sharp, seg, t0, peak, bg, w };
  }
  // combine several pings into one reading
  function measure(pings, sr) {
    const heard = pings.filter(p => p.heard);
    if (!heard.length) return { ok: false, why: 'I couldn\'t hear my own chirp. Turn the volume up, unplug headphones, and keep the bottom of the phone uncovered.', conf: 0 };
    const nMax = heard[0].seg.length, avg = new Float32Array(nMax);
    heard.forEach(p => { for (let i = 0; i < nMax; i++) avg[i] += p.seg[i] / heard.length; });
    if (S.base && S.base.sr === sr && S.base.p.length) { const b = S.base.p; for (let i = 0; i < nMax; i++) avg[i] = Math.max(0, avg[i] - (b[i] || 0) * .9); }
    const c = speed(), toN = d => Math.round(2 * d / c * sr), toD = n => n / sr * c / 2 + S.offset;
    const a = Math.max(2, toN(S.minD)), z = Math.min(nMax - 2, toN(S.maxD));
    const floor = Math.max(1e-6, median(avg.subarray(a, z)));
    const peaks = [];
    for (let i = a; i < z; i++) if (avg[i] > avg[i - 1] && avg[i] >= avg[i + 1] && avg[i] > floor * 2.5) peaks.push(i);
    // drop peaks that are just the shoulder of a bigger one close by
    const kept = peaks.filter(i => !peaks.some(j => j !== i && Math.abs(j - i) < sr * .0006 && avg[j] > avg[i]));
    const prof = { avg, floor, a, z, sr, c };
    if (!kept.length) return { ok: false, prof, conf: 0, why: 'No clear echo stood out. Try closer to a big flat wall, in a quieter room, or with more pings per reading.' };
    let best;
    if (S.pick === 'strongest') best = kept.reduce((x, y) => avg[y] > avg[x] ? y : x);
    else { const top = Math.max(...kept.map(i => avg[i])); best = kept.find(i => avg[i] >= top * .5); }
    const snr = avg[best] / floor;
    // how much the pings agree with each other about this echo
    const win = Math.max(6, Math.round(best * .12)), ds = [];
    heard.forEach(p => { let m = -1; for (let i = Math.max(a, best - win); i <= Math.min(z, best + win); i++) if (m < 0 || p.seg[i] > p.seg[m]) m = i; if (m >= 0) ds.push(toD(m)); });
    const mean = ds.reduce((x, y) => x + y, 0) / ds.length, sd = Math.sqrt(ds.reduce((x, y) => x + (y - mean) ** 2, 0) / ds.length);
    const fromSnr = Math.max(0, Math.min(1, (snr - 2.5) / 6));
    const fromAgree = heard.length < 2 ? .5 : Math.max(0, Math.min(1, 1 - sd / Math.max(.05, mean * .08)));
    const fromMany = Math.min(1, heard.length / 3);
    const conf = Math.max(0, Math.min(1, fromSnr * .55 + fromAgree * .35 + fromMany * .1));
    const d = toD(best), others = kept.filter(i => i !== best).sort((x, y) => avg[y] - avg[x]).slice(0, 3).map(toD);
    let why = '';
    if (conf < .3) why = 'The echo was faint or the pings disagreed, so treat this as a guess.';
    else if (others.length && avg[kept.find(i => i !== best) || best] > avg[best] * .8) why = 'There were other echoes almost as strong, maybe from a table, a ceiling or a side wall.';
    return { ok: conf >= .2, d, conf, snr, sd, n: heard.length, others, prof, why };
  }
  const label = c => c >= .7 ? 'Sure' : c >= .45 ? 'Fairly sure' : c >= .2 ? 'Unsure' : 'Can\'t tell';

  /* ---------- reading flow ---------- */
  async function reading(quiet) {
    if (st.busy) return null;
    if (!(await openAudio())) return null;
    st.busy = true; $('#btnPing').disabled = true;
    const pings = [];
    for (let i = 0; i < S.pings; i++) {
      if (!quiet) conf(null, `Pinging ${i + 1} of ${S.pings}…`);
      const { rec, ch } = await pingOnce();
      pings.push(onePing(rec, ch, st.sr, S.maxD));
      await new Promise(r => setTimeout(r, 120));
    }
    st.busy = false; $('#btnPing').disabled = false;
    return { pings, sr: st.sr };
  }
  async function ping() {
    $('#start').hidden = true;
    const r = await reading(); if (!r) return;
    const m = measure(r.pings, r.sr); show(m);
    if (m.ok) keep(m);
  }
  function keep(m) {
    const h = store.data.hist; h.unshift({ at: Date.now(), d: +m.d.toFixed(3), c: +m.conf.toFixed(2) }); while (h.length > 40) h.pop(); persist();
  }
  async function scanLoop() {
    while (st.scan) {
      const r = await reading(true); if (!r) { setScan(false); return; }
      const m = measure(r.pings, r.sr);
      if (m.ok && st.last && st.last.ok && Math.abs(m.d - st.last.d) < .25) m.d = st.last.d * .4 + m.d * .6;
      show(m);
      await new Promise(res => setTimeout(res, S.every * 1000));
    }
  }
  function setScan(on) {
    st.scan = on; $('#btnScan').setAttribute('aria-pressed', String(on)); $('#btnScan').textContent = on ? 'Stop' : 'Keep pinging';
    Kit.wake(on); if (on) { $('#start').hidden = true; scanLoop(); }
  }
  $('#btnPing').onclick = ping;
  $('#btnScan').onclick = () => setScan(!st.scan);
  $('#btnBegin').onclick = async () => { if (await openAudio()) { $('#start').hidden = true; if (st.cleanup) toast('This phone kept its call clean-up switched on, which can hide echoes. Readings may be weaker.', 6000); else toast('Ready. Point the phone at a wall and press Ping.'); } };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; demo(); };

  /* ---------- showing it ---------- */
  const fmtD = d => S.units === 'ft' ? (d * 3.2808).toFixed(1) + ' ft' : (d < 1 ? Math.round(d * 100) + ' cm' : d.toFixed(2) + ' m');
  function conf(c, text) {
    const bar = $('#rBar'); bar.style.width = c == null ? '0' : Math.round(c * 100) + '%';
    bar.style.background = c == null ? '' : c >= .7 ? 'var(--hot)' : c >= .45 ? '#c9ff3d' : c >= .2 ? '#ffb23d' : '#ff5a5a';
    $('#rConf').textContent = text;
  }
  function show(m) {
    st.last = m; st.prof = m.prof || null;
    const dEl = $('#rDist');
    if (m.ok) { dEl.textContent = fmtD(m.d); dEl.classList.toggle('unsure', m.conf < .45); conf(m.conf, `${label(m.conf)} · ${Math.round(m.conf * 100)}% · ${m.n} ping${m.n === 1 ? '' : 's'}`); }
    else { dEl.textContent = 'Can\'t tell'; dEl.classList.add('unsure'); conf(m.conf || 0, 'Not sure enough to give a number'); }
    $('#rWhy').textContent = m.why || (m.others && m.others.length ? 'Other echoes: ' + m.others.map(fmtD).join(', ') : '');
    draw();
  }

  /* ---------- the sonar picture ---------- */
  const cv = $('#scope'), cx = cv.getContext('2d');
  let sweepA = 0;
  function draw() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const w = cv.width, h = cv.height; cx.clearRect(0, 0, w, h);
    const ox = w / 2, oy = h * .96, R = Math.min(w * .48, h * .7), maxD = S.maxD;
    const hot = getComputedStyle(document.documentElement).getPropertyValue('--hot').trim() || '#40ffb0';
    // range rings
    cx.lineWidth = 1 * dpr; cx.font = `${11 * dpr}px system-ui, sans-serif`; cx.fillStyle = 'rgba(160,220,200,.5)'; cx.textAlign = 'center';
    const stepM = maxD > 6 ? 2 : maxD > 3 ? 1 : .5;
    for (let d = stepM; d <= maxD + 1e-6; d += stepM) {
      const rr = d / maxD * R; cx.strokeStyle = 'rgba(64,255,176,.13)';
      cx.beginPath(); cx.arc(ox, oy, rr, Math.PI * 1.15, Math.PI * 1.85); cx.stroke();
      cx.fillText(S.units === 'ft' ? (d * 3.28).toFixed(0) + ' ft' : d + ' m', ox, oy - rr - 4 * dpr);
    }
    // echo strength as glowing rings
    const p = st.prof;
    if (p) {
      const { avg, floor, sr, c } = p, n = avg.length, top = Math.max(floor * 6, ...Array.from(avg.subarray(p.a, p.z)));
      for (let i = p.a; i < Math.min(n, p.z); i += 2) {
        const v = Math.max(0, Math.min(1, (avg[i] - floor) / (top - floor))); if (v < .04) continue;
        const d = i / sr * c / 2 + S.offset, rr = d / maxD * R; if (rr > R || rr < 0) continue;
        cx.strokeStyle = `rgba(64,255,176,${(v * .9).toFixed(3)})`; cx.lineWidth = (1 + v * 3) * dpr;
        cx.beginPath(); cx.arc(ox, oy, rr, Math.PI * 1.2, Math.PI * 1.8); cx.stroke();
      }
      // the trace underneath, like an oscilloscope
      cx.strokeStyle = 'rgba(61,200,255,.7)'; cx.lineWidth = 1.5 * dpr; cx.beginPath();
      const gx0 = w * .08, gw = w * .84, gy = h * .98, gh = h * .14;
      for (let i = 0; i < n; i += 3) { const d = i / sr * c / 2, x = gx0 + d / maxD * gw; if (x > gx0 + gw) break; const y = gy - Math.min(1, avg[i] / top) * gh; i ? cx.lineTo(x, y) : cx.moveTo(x, y); }
      cx.stroke();
    }
    if (st.last && st.last.ok) {
      const rr = st.last.d / maxD * R;
      cx.strokeStyle = hot; cx.lineWidth = 4 * dpr; cx.shadowColor = hot; cx.shadowBlur = 16 * dpr;
      cx.beginPath(); cx.arc(ox, oy, rr, Math.PI * 1.25, Math.PI * 1.75); cx.stroke(); cx.shadowBlur = 0;
    }
    // the phone
    cx.fillStyle = '#d8fff0'; cx.beginPath(); cx.arc(ox, oy, 6 * dpr, 0, 7); cx.fill();
  }
  function idle() {
    if (!st.busy && !st.scan && !document.hidden) {
      sweepA = (sweepA + .02) % 1;
      draw();
      const r = cv.width, h = cv.height, R = Math.min(r * .48, h * .7), ox = r / 2, oy = h * .96, a = Math.PI * (1.15 + .7 * (.5 + .5 * Math.sin(sweepA * Math.PI * 2)));
      const g = cx.createLinearGradient(ox, oy, ox + Math.cos(a) * R, oy + Math.sin(a) * R); g.addColorStop(0, 'rgba(64,255,176,.35)'); g.addColorStop(1, 'rgba(64,255,176,0)');
      cx.strokeStyle = g; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(ox, oy); cx.lineTo(ox + Math.cos(a) * R, oy + Math.sin(a) * R); cx.stroke();
    }
    setTimeout(() => requestAnimationFrame(idle), 60);
  }
  window.addEventListener('resize', draw);
  idle();

  /* ---------- demo: a made-up recording with a wall 1.6 m away ---------- */
  function fake(dist, opts) {
    opts = opts || {};
    const sr = 48000, [lo, hi, ms] = shape().map((v, i) => i < 2 ? Math.min(v, 22000) : v), ch = sweep(lo, hi, ms, sr);
    const N = Math.round(.5 * sr), rec = new Float32Array(N), at = 2400 + Math.round(Math.random() * 400), delay = Math.round(2 * (dist - S.offset) / speed() * sr);
    for (let i = 0; i < N; i++) rec[i] = (Math.random() - .5) * (opts.noise || .02);
    const put = (pos, amp) => { for (let k = 0; k < ch.I.length; k++) if (pos + k < N) rec[pos + k] += ch.I[k] * amp; };
    put(at, 1); for (let k = 1; k < 30; k++) put(at + k * 3, .5 * Math.exp(-k / 4)); // the phone's own ringing
    if (opts.wall !== false) { put(at + delay, opts.amp || .12); put(at + Math.round(delay * 1.9), (opts.amp || .12) * .4); }
    return { rec, ch, sr };
  }
  function demo() {
    const pings = []; let sr = 48000;
    for (let i = 0; i < S.pings; i++) { const f = fake(1.6 + (Math.random() - .5) * .02); sr = f.sr; pings.push(onePing(f.rec, f.ch, f.sr, S.maxD)); }
    const m = measure(pings, sr); show(m);
    toast('Demo: a made-up recording with a wall 1.6 m away, plus a fainter bounce behind it.', 5000);
  }

  /* ---------- calibration ---------- */
  function calibrate() {
    P.open('Calibrate', b => {
      P.note(b, 'Both steps are optional, and each takes a few seconds. They help Echo ignore sounds from the phone itself and correct for where its speaker and microphone sit.');
      const s1 = el('div', 'step', '<b>1. Learn the phone\'s own sound</b><p>Hold the phone up high in the middle of a room, or point it at open sky, with nothing close in front of it. Then press Learn.</p>');
      const r1 = el('div', 'rowbtns'); s1.appendChild(r1);
      P.button(r1, S.base ? 'Learn again' : 'Learn', async () => {
        const r = await reading(); if (!r) return;
        const heard = r.pings.filter(p => p.heard); if (!heard.length) return toast('Echo couldn\'t hear its own chirp. Turn the volume up and try again.', 5000);
        const n = heard[0].seg.length, base = new Array(n).fill(0); heard.forEach(p => { for (let i = 0; i < n; i++) base[i] += p.seg[i] / heard.length; });
        S.base = { sr: r.sr, p: base.map(v => +v.toFixed(4)) }; persist(); toast('Learned. Echo will now ignore that sound.'); calibrate();
      });
      if (S.base) P.button(r1, 'Forget it', () => { S.base = null; persist(); calibrate(); });
      b.appendChild(s1);
      const s2 = el('div', 'step', '<b>2. Measure a known distance</b><p>Stand the phone exactly 1 metre from a big wall, bottom edge towards it, using a tape measure. Then press Measure.</p>');
      const r2 = el('div', 'rowbtns'); s2.appendChild(r2);
      P.button(r2, 'Measure at 1 m', async () => {
        const old = S.offset; S.offset = 0;
        const r = await reading(); if (!r) { S.offset = old; return; }
        const m = measure(r.pings, r.sr);
        if (!m.ok || m.conf < .45 || m.d < .5 || m.d > 1.6) { S.offset = old; show(m); return toast('Echo wasn\'t sure enough to calibrate. Try a bigger, flatter wall or a quieter room.', 5000); }
        S.offset = +(1 - m.d).toFixed(3); persist(); toast(`Calibrated. Echo heard ${m.d.toFixed(2)} m, so it will add ${S.offset >= 0 ? '+' : ''}${Math.round(S.offset * 100)} cm from now on.`, 5000); calibrate();
      });
      if (S.offset) P.button(r2, 'Reset', () => { S.offset = 0; persist(); calibrate(); });
      b.appendChild(s2);
      P.note(b, `Now: ${S.base ? 'phone sound learned' : 'phone sound not learned'} · distance correction ${S.offset >= 0 ? '+' : ''}${Math.round(S.offset * 100)} cm.`);
    });
  }
  $('#btnCal').onclick = calibrate;

  /* ---------- readings ---------- */
  function hist() {
    P.open('Readings', b => {
      const h = store.data.hist;
      if (!h.length) { P.note(b, 'Readings you take are listed here, on this phone only.'); return; }
      const ul = el('ul', 'list'); b.appendChild(ul);
      h.forEach(x => ul.appendChild(el('li', '', `<div><b>${esc(fmtD(x.d))}</b><small>${esc(Kit.when(x.at))} · ${esc(label(x.c))} (${Math.round(x.c * 100)}%)</small></div>`)));
      const r = el('div', 'rowbtns');
      P.button(r, 'Copy all', () => { const t = h.map(x => `${new Date(x.at).toISOString()}\t${x.d} m\t${Math.round(x.c * 100)}%`).join('\n'); navigator.clipboard && navigator.clipboard.writeText(t).then(() => toast('Copied.'), () => toast('Couldn\'t copy here.')); });
      P.button(r, 'Clear', () => { store.data.hist = []; persist(); hist(); });
      b.appendChild(r);
    });
  }
  $('#btnHist').onclick = hist;

  /* ---------- settings ---------- */
  function settings() {
    P.open('Settings', b => {
      P.grp(b, 'Sound');
      P.opts(b, 'Ping sound', 'sound', Object.entries(SOUNDS).map(([k, v]) => [k, v[0]]), SOUNDS[S.sound][4], settings);
      if (S.sound === 'custom') {
        P.range(b, 'Lowest pitch', 'lo', 500, 18000, 100, v => (v / 1000).toFixed(1) + ' kHz');
        P.range(b, 'Highest pitch', 'hi', 1500, 22000, 100, v => (v / 1000).toFixed(1) + ' kHz', 'A wider range gives sharper timing.');
        P.range(b, 'Length', 'len', 2, 40, 1, v => v + ' ms', 'Longer is easier to hear in noise, but echoes closer than about half its length in metres blur into the chirp itself.');
      }
      P.range(b, 'Volume', 'vol', .1, 1, .05, v => Math.round(v * 100) + '%');
      P.grp(b, 'Measuring');
      P.range(b, 'Pings per reading', 'pings', 1, 10, 1, v => String(v), 'More pings average out noise and show whether they agree, which makes Echo surer.');
      P.opts(b, 'Which echo', 'pick', [['nearest', 'Nearest clear one'], ['strongest', 'Strongest']], 'Nearest finds the wall in front of you. Strongest can jump to a bigger surface further away.');
      P.range(b, 'Ignore anything closer than', 'minD', .15, 1.2, .05, v => v.toFixed(2) + ' m', 'Very close echoes get lost in the chirp and the phone\'s own sound.');
      P.range(b, 'Farthest to look', 'maxD', 1, 10, .5, v => v + ' m');
      P.range(b, 'Air temperature', 'temp', -10, 45, 1, v => v + ' °C', `Sound travels a little faster in warm air: ${speed().toFixed(0)} m/s now.`);
      P.opts(b, 'Keep pinging every', 'every', [[.5, '0.5 s'], [1, '1 s'], [2, '2 s'], [4, '4 s']]);
      P.opts(b, 'Units', 'units', [['m', 'Metres'], ['ft', 'Feet']], null, () => { if (st.last) show(st.last); });
      P.grp(b, 'How it works');
      P.note(b, 'Echo plays a sweep of pitches, then looks through the recording for the same sweep. The loudest copy is the sound going straight from the speaker to the microphone. A fainter copy a few thousandths of a second later is the echo, and sound takes about 6 milliseconds to reach a wall 1 metre away and come back.');
      P.note(b, 'Why it can go wrong: phones tidy up sound for calls, which can erase echoes; soft rooms swallow them; and tables, ceilings and side walls add echoes of their own. Echo shows how sure it is so you can tell a guess from a reading. Nothing is recorded or sent anywhere.');
    });
  }
  $('#btnSet').onclick = settings;

  window.__echo = { st, S, sweep, envelope, onePing, measure, fake, demo, show, speed };
})();
