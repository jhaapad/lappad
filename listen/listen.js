/* Listen for: mel-band spectral fingerprints. Taught sounds are matched by cosine similarity of the spectral shape
   over a half-second window; ready-made detectors catch beeping (a narrow peak switching on and off) and loud bangs. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { vib: true, chime: true, notify: true, cool: 12, loudDb: 22 };
  const store = Kit.store('listen.v1', D), S = store.set, persist = () => store.save();
  if (!store.data.sounds) store.data.sounds = [{ id: 'beep', name: 'Any beeping', kind: 'beep', on: true, col: '#ffd166' }, { id: 'loud', name: 'A loud bang', kind: 'loud', on: false, col: '#ff6b6b' }];
  if (!store.data.log) store.data.log = [];
  const P = Kit.panel(S, persist);
  const COLS = ['#06d6a0', '#4cc9f0', '#f72585', '#b5179e', '#ff9f1c', '#90be6d', '#f9c74f'];
  const st = { ac: null, an: null, src: null, stream: null, on: false, tm: 0, frames: [], noise: -80, last: {}, demo: null, teach: null, peaks: [], sim: {} };
  const NB = 40;

  /* ---------- features ---------- */
  let mel = null;
  function makeMel(sr, n) {
    const m = f => 2595 * Math.log10(1 + f / 700), im = x => 700 * (10 ** (x / 2595) - 1), lo = m(120), hi = m(Math.min(9000, sr / 2 - 100)), pts = [];
    for (let i = 0; i < NB + 2; i++) pts.push(Math.round(im(lo + (hi - lo) * i / (NB + 1)) / (sr / 2) * n));
    return [...Array(NB)].map((_, b) => [pts[b], pts[b + 1], pts[b + 2]]);
  }
  const spec = new Float32Array(1024);
  function frame() {
    st.an.getFloatFrequencyData(spec);
    if (!mel) mel = makeMel(st.ac.sampleRate, spec.length);
    const bands = new Float32Array(NB); let tot = 0;
    for (let b = 0; b < NB; b++) { const [a, c, e] = mel[b]; let s = 0, w = 0; for (let i = a; i <= e; i++) { const k = i <= c ? (i - a + 1) / (c - a + 1) : (e - i + 1) / (e - c + 1); s += k * 10 ** (spec[i] / 10); w += k; } const p = s / (w || 1); tot += p; bands[b] = 10 * Math.log10(p + 1e-12); }
    // the strongest narrow peak, for beep detection
    let pk = 0, pv = -200; for (let i = 20; i < spec.length - 2; i++) if (spec[i] > pv) { pv = spec[i]; pk = i; }
    let med = 0; const sm = []; for (let i = Math.max(5, pk - 40); i < Math.min(spec.length, pk + 40); i++) sm.push(spec[i]); sm.sort((a, b) => a - b); med = sm[sm.length >> 1];
    return { t: performance.now(), bands, loud: 10 * Math.log10(tot + 1e-12), peak: pk, prom: pv - med };
  }
  // spectral shape of the loud frames in a window: mean band level, minus its own average, unit length
  function shape(frames, floor) {
    const loud = frames.filter(f => f.loud > floor);
    if (loud.length < 3) return null;
    const v = new Float32Array(NB); loud.forEach(f => f.bands.forEach((x, i) => v[i] += x / loud.length));
    const m = v.reduce((a, x) => a + x, 0) / NB; let n = 0; for (let i = 0; i < NB; i++) { v[i] -= m; n += v[i] * v[i]; } n = Math.sqrt(n) || 1;
    for (let i = 0; i < NB; i++) v[i] /= n; return { v, n: loud.length, loud: loud.reduce((a, f) => a + f.loud, 0) / loud.length };
  }
  const cos = (a, b) => { let s = 0; for (let i = 0; i < NB; i++) s += a[i] * b[i]; return s; };

  /* ---------- listening ---------- */
  async function ctx() { if (!st.ac) { st.ac = new (window.AudioContext || window.webkitAudioContext)(); st.an = st.ac.createAnalyser(); st.an.fftSize = 2048; st.an.smoothingTimeConstant = 0.2; } if (st.ac.state === 'suspended') await st.ac.resume().catch(() => {}); return st.ac; }
  async function mic() {
    if (st.src || st.demo) return true;
    try { st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { toast('Listen for needs the microphone. Allow it, or try the demo.', 4500); return false; }
    st.src = st.ac.createMediaStreamSource(st.stream); st.src.connect(st.an); return true;
  }
  async function start() {
    if (st.on) return stop();
    await ctx(); if (!(await mic())) return;
    st.on = true; st.frames = []; clearInterval(st.tm); st.tm = setInterval(step, 40); Kit.wake(true);
    if (S.notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    $('#btnGo').textContent = 'Stop listening'; $('#btnGo').classList.add('on'); draw();
  }
  function stop() {
    st.on = false; clearInterval(st.tm); Kit.wake(false);
    if (st.src) { st.src.disconnect(); st.src = null; } if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
    if (st.demo) { st.demo.stop(); st.demo = null; }
    $('#btnGo').textContent = 'Start listening'; $('#btnGo').classList.remove('on'); render();
  }
  function step() {
    const f = frame(); st.frames.push(f); if (st.frames.length > 150) st.frames.shift();
    // noise floor follows the quieter moments
    st.noise = f.loud < st.noise ? st.noise * .7 + f.loud * .3 : st.noise * .995 + f.loud * .005;
    if (st.teach) st.teach.frames.push(f);
    const now = f.t, win = st.frames.slice(-12), floor = st.noise + 8;
    store.data.sounds.forEach(s => {
      if (!s.on || st.teach) return;
      let hit = false, val = 0;
      if (s.kind === 'loud') { val = Math.max(0, (f.loud - st.noise) / S.loudDb); hit = win.slice(-2).every(x => x.loud > st.noise + S.loudDb); }
      else if (s.kind === 'beep') {
        // a strong narrow peak that switches on and off at least three times at the same pitch
        // with hysteresis, count separate short bursts at the same pitch; a ring that fades counts as one long burst
        // with hysteresis, count separate short bursts at one pitch, each followed by real quiet; a fading ring is one long burst
        const W = st.frames.slice(-75); let on = false, bin = -1, run = 0, rl = -200, quiet = true; const runs = [];
        W.forEach(x => {
          const same = bin < 0 || Math.abs(x.peak - bin) <= 3, up = same && x.prom > 24 && x.loud > floor, down = !same || x.prom < 16 || x.loud < floor - 3;
          if (!on && up) { if (!quiet && runs.length) run = runs.pop() + 1; else run = 1; on = true; quiet = false; rl = x.loud; if (bin < 0) bin = x.peak; }
          else if (on && down) { on = false; runs.push(run); }
          else if (on) { run++; rl = Math.max(rl, x.loud); }
          if (!on && x.loud < st.noise + 10) quiet = true;
        });
        const good = runs.filter(r => r >= 2 && r <= 16).length, bad = runs.some(r => r > 16) || (on && run > 16);
        val = bad ? 0 : Math.min(1, good / 3); hit = !bad && good >= 3;
      } else if (s.v) {
        // a short and a long window, so both quick dings and longer sounds can match
        let n = 0; [12, 36].forEach(len => { const sh = shape(st.frames.slice(-len), Math.max(floor, s.loud - 18)); if (sh) { const c = cos(sh.v, s.v); if (c > val) { val = c; n = sh.n; } } });
        hit = n >= 4 && val >= s.thr;
      }
      st.sim[s.id] = val;
      if (hit && now - (st.last[s.id] || 0) > S.cool * 1000) { st.last[s.id] = now; alert(s, val); }
    });
    if (st.frames.length % 3 === 0) { draw(); meters(); }
  }

  /* ---------- alerts ---------- */
  let ac2 = null;
  function alert(s, val) {
    store.data.log.unshift({ t: Date.now(), id: s.id, name: s.name, sim: +val.toFixed(2), demo: !!st.demo }); store.data.log = store.data.log.slice(0, 200); persist();
    const a = $('#alert'); a.style.background = s.col; $('#alertName').textContent = s.name; $('#alertWhen').textContent = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); a.hidden = false;
    if (S.vib && navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
    if (S.chime) try { ac2 = ac2 || new AudioContext(); const t = ac2.currentTime; [880, 1320, 1760].forEach((f, i) => { const o = ac2.createOscillator(), g = ac2.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t + i * .15); g.gain.linearRampToValueAtTime(.2, t + i * .15 + .01); g.gain.exponentialRampToValueAtTime(.001, t + i * .15 + .5); o.connect(g); g.connect(ac2.destination); o.start(t + i * .15); o.stop(t + i * .15 + .6); }); } catch (e) {}
    if (S.notify && 'Notification' in window && Notification.permission === 'granted' && document.hidden) try { new Notification(s.name, { body: 'Heard just now.' }); } catch (e) {}
    clearTimeout(st.alertT); st.alertT = setTimeout(() => { a.hidden = true; }, 15000);
  }
  $('#alert').onclick = () => { $('#alert').hidden = true; };

  /* ---------- teaching ---------- */
  function teach(name, col) {
    const ex = [];
    P.open('Teach a sound', b => {
      b.classList.add('teach');
      const s = el('div', 'set'); s.innerHTML = '<div class="lab"><span>What is it called?</span></div>'; const i = el('input'); i.type = 'text'; i.maxLength = 30; i.placeholder = 'Doorbell'; i.value = name || ''; s.appendChild(i); b.appendChild(s);
      P.note(b, 'Press Record, then make the sound happen (ring the bell, start the kettle). Each recording lasts four seconds. Do it three times.');
      const steps = [0, 1, 2].map(k => { const d = el('div', 'step', `<span>Example ${k + 1}</span><span>not yet</span>`); b.appendChild(d); return d; });
      const go = P.button(b, 'Record example 1', async () => {
        await ctx(); if (!(await mic())) return; if (!st.on) { clearInterval(st.tm); st.tm = setInterval(step, 40); }
        go.disabled = true; go.textContent = 'Listening… make the sound now'; st.teach = { frames: [] };
        if (st.demo && st.demo.ring) st.demo.ring(.6);
        setTimeout(() => {
          const fr = st.teach.frames; st.teach = null; if (!st.on) clearInterval(st.tm);
          const top = Math.max(...fr.map(f => f.loud)), sh = shape(fr, Math.max(st.noise + 10, top - 15));
          if (!sh) { toast('That was too quiet. Bring the phone closer and try again.'); go.disabled = false; go.textContent = `Record example ${ex.length + 1}`; return; }
          ex.push(sh); steps[ex.length - 1].classList.add('ok'); steps[ex.length - 1].lastChild.textContent = 'got it';
          go.disabled = false; go.textContent = ex.length < 3 ? `Record example ${ex.length + 1}` : 'Record another (optional)';
          save.disabled = ex.length < 2;
        }, 4000);
      }, 'go small');
      const save = P.button(b, 'Save this sound', () => {
        const v = new Float32Array(NB); ex.forEach(e => e.v.forEach((x, k) => v[k] += x / ex.length)); let n = 0; v.forEach(x => n += x * x); n = Math.sqrt(n); for (let k = 0; k < NB; k++) v[k] /= n;
        const self = Math.min(...ex.map(e => cos(e.v, v)));
        const snd = { id: 's' + Date.now(), name: i.value.trim() || 'My sound', kind: 'taught', on: true, col: col || COLS[store.data.sounds.length % COLS.length], v: [...v].map(x => +x.toFixed(4)), thr: +Math.max(.72, Math.min(.88, self - .06)).toFixed(3), loud: ex.reduce((a, e) => a + e.loud, 0) / ex.length };
        store.data.sounds.push(snd); persist(); render(); P.close(); toast(`${snd.name} saved. Press Start listening.`);
        return snd;
      });
      save.disabled = true;
    });
  }
  $('#btnTeach').onclick = () => teach();

  /* ---------- screen ---------- */
  const cv = $('#cv'), g = cv.getContext('2d');
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); if (cv.width !== Math.round(r.width * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
    const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    const fr = st.frames.slice(-120); if (!fr.length) { g.fillStyle = 'rgba(255,255,255,.45)'; g.font = `${14 * d}px system-ui`; g.textAlign = 'center'; g.fillText(st.on ? 'Listening…' : 'Press Start listening', W / 2, H / 2); return; }
    const cw = W / 120, bh = H / NB;
    fr.forEach((f, x) => f.bands.forEach((v, b) => { const k = Math.max(0, Math.min(1, (v - st.noise + 25) / 55)); if (k < .05) return; g.fillStyle = `hsla(${200 - k * 160},90%,${20 + k * 45}%,${.3 + k * .7})`; g.fillRect((120 - fr.length + x) * cw, H - (b + 1) * bh, cw + .5, bh + .5); }));
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `${10 * d}px system-ui`; g.textAlign = 'left'; g.fillText('low', 4 * d, H - 4 * d); g.fillText('high', 4 * d, 12 * d);
  }
  function meters() { store.data.sounds.forEach(s => { const m = document.querySelector(`[data-m="${s.id}"]`); if (m) m.style.width = Math.round(Math.min(1, (st.sim[s.id] || 0) / (s.thr || 1)) * 100) + '%'; }); }
  function render() {
    const b = $('#sounds'); b.innerHTML = '';
    store.data.sounds.forEach(s => {
      const d = el('div', 'snd'); const last = store.data.log.find(x => x.id === s.id);
      d.innerHTML = `<span class="dot" style="background:${s.col}"></span><div>${esc(s.name)}<small>${s.kind === 'taught' ? 'taught' : 'ready-made'}${last ? ' · last heard ' + Kit.when(last.t) : ''}</small><div class="meter"><i data-m="${s.id}"></i></div></div>`;
      const c = el('input'); c.type = 'checkbox'; c.checked = s.on; c.setAttribute('aria-label', 'Listen for ' + s.name); c.onchange = () => { s.on = c.checked; persist(); };
      d.appendChild(c);
      if (s.kind === 'taught') { const x = el('button', 'chip', '⋯'); x.onclick = () => edit(s); d.appendChild(x); }
      b.appendChild(d);
    });
  }
  function edit(s) {
    P.open(s.name, b => {
      const k = Object.assign({}, S, { thr: s.thr }); const Pp = Kit.panel(k, () => { s.thr = k.thr; persist(); });
      Pp.range(b, 'Strictness', 'thr', .6, .98, .01, v => v < .75 ? 'loose' : v > .9 ? 'very strict' : 'normal', 'Looser catches it from further away but may confuse similar sounds.');
      P.button(b, 'Delete this sound', () => { store.data.sounds = store.data.sounds.filter(x => x !== s); persist(); render(); P.close(); });
    });
  }
  $('#btnLog').onclick = () => P.open('Heard', b => {
    if (!store.data.log.length) { P.note(b, 'Nothing heard yet.'); return; }
    const ul = el('ul', 'list'); b.appendChild(ul);
    store.data.log.slice(0, 80).forEach(x => { const s = store.data.sounds.find(y => y.id === x.id); const li = el('li'); li.innerHTML = `<span class="dot" style="width:12px;height:12px;border-radius:50%;background:${s ? s.col : '#888'}"></span><div>${esc(x.name)}<small>${Kit.when(x.t)}${x.demo ? ' · demo' : ''}</small></div>`; ul.appendChild(li); });
    P.button(b, 'Clear', () => { store.data.log = []; persist(); P.close(); render(); });
  });

  /* ---------- demo: a pretend doorbell and some household noise ---------- */
  async function demo() {
    if (st.on) stop(); await ctx();
    const ac = st.ac, out = ac.createGain(); out.gain.value = .5; out.connect(st.an); out.connect(ac.destination);
    const tone = (f, t, len, v, type) => { const o = ac.createOscillator(), gg = ac.createGain(); o.type = type || 'sine'; o.frequency.value = f; gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(v, t + .01); gg.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(gg); gg.connect(out); o.start(t); o.stop(t + len + .05); };
    const ring = d => { const t = ac.currentTime + (d || 0); tone(659, t, 1.2, .5); tone(1318, t, .8, .12); tone(523, t + .6, 1.6, .5); tone(1046, t + .6, 1, .12); };
    const beeps = d => { const t = ac.currentTime + d; for (let k = 0; k < 4; k++) tone(2000, t + k * .5, .25, .3, 'square'); };
    const chatter = (d, len) => { const s = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), x = b.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (0.5 + 0.5 * Math.sin(i / ac.sampleRate * 2 * Math.PI * 4)); s.buffer = b; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 600; f.Q.value = .8; const gg = ac.createGain(); gg.gain.value = .6; s.connect(f); f.connect(gg); gg.connect(out); s.start(ac.currentTime + d); };
    st.demo = { ring, stop: () => { try { out.disconnect(); } catch (e) {} } };
    // teach the demo doorbell from three rings without the form
    if (!store.data.sounds.some(s => s.demoBell)) {
      toast('Teaching it a pretend doorbell…', 3000);
      st.on = true; st.frames = []; clearInterval(st.tm); st.tm = setInterval(step, 40); await new Promise(r => setTimeout(r, 1200));
      const ex = [];
      for (let k = 0; k < 3; k++) { st.teach = { frames: [] }; ring(.05); await new Promise(r => setTimeout(r, 2600)); const fr = st.teach.frames; st.teach = null; const top = Math.max(...fr.map(f => f.loud)); const sh = shape(fr, Math.max(st.noise + 10, top - 15)); if (sh) ex.push(sh); }
      if (ex.length >= 2) {
        const v = new Float32Array(NB); ex.forEach(e => e.v.forEach((x, k) => v[k] += x / ex.length)); let n = 0; v.forEach(x => n += x * x); n = Math.sqrt(n); for (let k = 0; k < NB; k++) v[k] /= n;
        const self = Math.min(...ex.map(e => cos(e.v, v)));
        store.data.sounds.push({ id: 'demo-bell', demoBell: true, name: 'Doorbell (demo)', kind: 'taught', on: true, col: '#06d6a0', v: [...v].map(x => +x.toFixed(4)), thr: +Math.max(.72, Math.min(.88, self - .06)).toFixed(3), loud: ex.reduce((a, e) => a + e.loud, 0) / ex.length });
        persist(); render();
      }
      clearInterval(st.tm); st.on = false;
    }
    await start();
    toast('Now some chatter, a beeping oven and the doorbell. Watch what it catches.', 4500);
    // scheduled on the wall clock, each sound starting just ahead of the audio clock
    [[1000, () => chatter(.05, 3)], [5000, () => beeps(.05)], [9000, () => ring(.05)], [13000, () => chatter(.05, 2)], [22000, () => ring(.05)]].forEach(([ms, f]) => setTimeout(() => { if (st.demo) f(); }, ms));
    st.demoEnd = setTimeout(() => { if (st.demo) stop(); }, 26000);
  }
  $('#btnGo').onclick = start; $('#btnDemo').onclick = demo;
  $('#btnSet').onclick = () => P.open('Listen for', b => {
    P.toggle(b, 'Vibrate', 'vib'); P.toggle(b, 'Chime in my headphones', 'chime', 'Plays through whatever you are listening on.'); P.toggle(b, 'Notification when the page is hidden', 'notify');
    P.opts(b, 'Quiet time after an alert', 'cool', [[5, '5 s'], [12, '12 s'], [30, '30 s'], [60, '1 min']]);
    P.range(b, 'A loud bang is', 'loudDb', 12, 36, 2, v => v + ' dB over the room', 'For the ready-made loud sound detector.');
    P.note(b, 'How it works: each sound has a shape across low to high pitches, like a fingerprint. A taught sound matches when the last half second has the same shape. Beeping is a single sharp pitch turning on and off. It works best with the phone in the same room as the sound, and while this page stays open.');
  });
  addEventListener('resize', draw);
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  render(); draw();
  window.__listen = { S, st, store, demo, start, stop, shape, frame, render };
})();
