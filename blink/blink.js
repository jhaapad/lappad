/* Blink: a short text sent as screen or torch flashes (Manchester code), read back from camera brightness. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { speed: 110, contrast: 'gentle', boxPct: 34, via: 'screen' };
  const store = Kit.store('blink.v1', D), S = store.set, persist = () => store.save();
  store.data.inbox = store.data.inbox || [];
  const P = Kit.panel(S, persist);
  const SPEEDS = [200, 110, 70], PRE = 10, SYNC = 0xD3, MAXLEN = 120;
  const st = { mode: 'idle', samples: [], got: new Set(), tx: null };

  /* ---------- code ---------- */
  function crc8(bytes) { let c = 0; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255; } return c; }
  const bitsOf = b => [7, 6, 5, 4, 3, 2, 1, 0].map(i => (b >> i) & 1);
  function encode(text) {
    let bytes = [...new TextEncoder().encode(text)].slice(0, MAXLEN);
    const body = [bytes.length, ...bytes], bits = [];
    for (let i = 0; i < PRE; i++) bits.push(1);
    [SYNC, ...body, crc8(body)].forEach(b => bits.push(...bitsOf(b)));
    bits.push(0); // a closing bit, so the pause can't swallow the last half of the checksum
    const halves = []; bits.forEach(b => halves.push(b, 1 - b));
    for (let i = 0; i < 8; i++) halves.push(0); // a dark pause between repeats
    return halves;
  }
  // samples: [[t ms, brightness]] -> { msgs: [text], part: {got, of} | null, contrast }
  function decode(samples, H) {
    if (samples.length < 20) return { msgs: [], part: null, contrast: 0 };
    // threshold that follows slow changes: middle of the 1 s blocks around each sample
    const t0 = samples[0][0], blocks = [];
    for (const [t, v] of samples) { const k = Math.floor((t - t0) / 1000); const b = blocks[k] || (blocks[k] = [1e9, -1e9]); if (v < b[0]) b[0] = v; if (v > b[1]) b[1] = v; }
    let contrast = 0, prev = 0;
    const lev = samples.map(([t, v]) => {
      const k = Math.floor((t - t0) / 1000); let lo = 1e9, hi = -1e9;
      for (let j = k - 1; j <= k + 1; j++) if (blocks[j]) { lo = Math.min(lo, blocks[j][0]); hi = Math.max(hi, blocks[j][1]); }
      contrast = Math.max(contrast, hi - lo);
      if (hi - lo < 6) return (prev = -1);
      const mid = (lo + hi) / 2, hy = (hi - lo) * .1; // a little hysteresis against flicker at the middle
      return (prev = v > mid + hy ? 1 : v < mid - hy ? 0 : prev < 0 ? (v > mid ? 1 : 0) : prev);
    });
    // runs between level changes, measured from the midpoints between samples
    const runs = []; let cur = lev[0], start = samples[0][0];
    for (let i = 1; i < lev.length; i++) if (lev[i] !== cur) { const tt = (samples[i - 1][0] + samples[i][0]) / 2; runs.push([cur, tt - start]); cur = lev[i]; start = tt; }
    runs.push([cur, samples[samples.length - 1][0] - start]);
    // in units of H; very short runs are noise and get folded into the neighbours
    const halves = [];
    for (const [l, d] of runs) {
      const n = Math.round(d / H);
      if (l < 0 || n > 3) { halves.push(9); continue; }
      if (n === 0) continue;
      for (let i = 0; i < Math.min(n, 2); i++) halves.push(l);
      if (n === 3) halves.push(9);
    }
    // merge adjacent equal halves that came from a dropped run
    const msgs = []; let part = null;
    for (const ph of [0, 1]) {
      const bits = [];
      for (let i = ph; i + 1 < halves.length; i += 2) { const a = halves[i], b = halves[i + 1]; bits.push(a === 1 && b === 0 ? 1 : a === 0 && b === 1 ? 0 : 9); }
      for (let i = 4; i + 16 <= bits.length; i++) {
        let ok = true; for (let j = 1; j <= 4; j++) if (bits[i - j] !== 1) { ok = false; break; }
        if (!ok) continue;
        const rd = k => { let v = 0; for (let j = 0; j < 8; j++) { const x = bits[k + j]; if (x === 9 || x === undefined) return -1; v = v << 1 | x; } return v; };
        if (rd(i) !== SYNC) continue;
        const len = rd(i + 8); if (len < 0 || len > MAXLEN) continue;
        const body = [len]; let k = i + 16, broken = false;
        for (let j = 0; j < len + 1; j++, k += 8) { const v = rd(k); if (v < 0) { broken = true; break; } body.push(v); }
        if (broken || body.length < len + 2) { const got = body.length - 1; if (!part || got > part.got) part = { got: Math.min(got, len), of: len }; continue; }
        const crc = body.pop();
        if (crc8(body) === crc) { try { msgs.push(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(body.slice(1)))); } catch (e) {} }
      }
    }
    return { msgs, part, contrast };
  }
  const passSecs = (text, H) => encode(text).length * H / 1000;

  /* ---------- sending ---------- */
  const flash = $('#flash');
  const shade = on => S.contrast === 'gentle' ? (on ? '#9a9a9a' : '#3a3a3a') : (on ? '#ffffff' : '#000000');
  async function send() {
    const text = $('#msg').value.trim(); if (!text) { $('#msg').focus(); return toast('Type a message first.'); }
    stopAll(); const halves = encode(text), H = S.via === 'torch' ? Math.max(S.speed, 200) : S.speed;
    let torch = null;
    if (S.via === 'torch') {
      try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); const tr = s.getVideoTracks()[0]; const caps = tr.getCapabilities ? tr.getCapabilities() : {}; if (!caps.torch) { s.getTracks().forEach(t => t.stop()); return toast('This phone\'s browser can\'t switch the torch. Use the screen instead.', 4500); } torch = { s, tr }; } catch (e) { return toast('The torch needs camera access.', 4000); }
    }
    st.mode = 'send'; st.tx = { halves, H, i: 0, pass: 0, torch, text, last: -1 };
    flash.hidden = false; flash.style.background = shade(0); Kit.wake(true);
    $('#fTxt').textContent = torch ? 'Blinking the torch' : 'Sending'; $('#fSub').textContent = `${Math.round(passSecs(text, H))} s a pass, repeats until you stop`;
    if (torch) flash.style.background = '#111';
    const t0 = performance.now();
    const tick = () => {
      if (st.mode !== 'send' || !st.tx) return;
      const tx = st.tx, k = Math.floor((performance.now() - t0) / H), pass = Math.floor(k / halves.length), i = k % halves.length, v = halves[i];
      if (k !== tx.last) {
        tx.last = k;
        if (torch) torch.tr.applyConstraints({ advanced: [{ torch: !!v }] }).catch(() => {});
        else flash.style.background = shade(v);
        if (pass !== tx.pass) { tx.pass = pass; $('#fSub').textContent = `Pass ${pass + 1}, repeats until you stop`; }
        $('#sProg').textContent = Math.round(i / halves.length * 100) + '%';
      }
      st.raf = requestAnimationFrame(tick);
    };
    $('#sMode').textContent = 'sending'; $('#sTime').textContent = Math.round(passSecs(text, H)) + ' s';
    tick();
  }
  function stopAll() {
    cancelAnimationFrame(st.raf);
    if (st.tx && st.tx.torch) { st.tx.torch.tr.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {}); st.tx.torch.s.getTracks().forEach(t => t.stop()); }
    st.tx = null; flash.hidden = true;
    if (st.stream) st.stream.getTracks().forEach(t => t.stop()); st.stream = null;
    clearInterval(st.dec); clearInterval(st.demoT); if (st.demo) { st.demo.remove(); st.demo = null; }
    $('#cam').hidden = true; $('#box').hidden = true; $('#trace').hidden = true; $('#idle').hidden = false;
    st.mode = 'idle'; $('#sMode').textContent = 'idle'; $('#btnRecv').textContent = 'Receive'; $('#btnRecv').classList.remove('on'); Kit.wake(false);
  }
  $('#btnStop').onclick = stopAll; flash.addEventListener('click', e => { if (e.target === flash) toast('Press Stop to end sending.'); });

  /* ---------- receiving ---------- */
  const tiny = el('canvas'); tiny.width = 48; tiny.height = 48; const tcx = tiny.getContext('2d', { willReadFrequently: true });
  function lumaOf(src, sx, sy, sw, sh) { tcx.drawImage(src, sx, sy, sw, sh, 0, 0, 48, 48); const d = tcx.getImageData(0, 0, 48, 48).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; return s / (d.length / 4); }
  function push(t, v) { st.samples.push([t, v]); const cut = t - 130000; while (st.samples.length && st.samples[0][0] < cut) st.samples.shift(); }
  function startDecoding() {
    st.samples = []; clearInterval(st.dec);
    st.dec = setInterval(() => {
      let best = null, contrast = 0;
      for (const H of SPEEDS) {
        const r = decode(st.samples, H); contrast = Math.max(contrast, r.contrast);
        r.msgs.forEach(m => received(m, H));
        if (r.part && (!best || r.part.got / r.part.of > best.got / best.of)) best = r.part;
      }
      $('#sSig').textContent = contrast < 6 ? 'none' : contrast < 20 ? 'weak' : contrast < 50 ? 'ok' : 'strong';
      $('#box').classList.toggle('lock', contrast >= 20);
      $('#sProg').textContent = best ? `${best.got} of ${best.of}` : (contrast >= 6 ? 'listening' : '–');
    }, 700);
  }
  function received(text, H) {
    if (st.got.has(text)) return; st.got.add(text);
    store.data.inbox.unshift({ t: Date.now(), text, H }); store.data.inbox = store.data.inbox.slice(0, 50); persist();
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    $('#sProg').textContent = 'got it';
    toast('Received: ' + (text.length > 60 ? text.slice(0, 60) + '…' : text), 6000);
    showInbox();
  }
  async function receive() {
    if (st.mode === 'recv') return stopAll();
    stopAll();
    try { st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', frameRate: { ideal: 60 }, width: { ideal: 640 } }, audio: false }); }
    catch (e) { return toast('Receiving needs the camera. Allow it in your browser settings.', 4500); }
    const v = $('#cam'); v.srcObject = st.stream; v.hidden = false; await v.play().catch(() => {});
    // lock exposure where the phone allows, so the camera doesn't fight the flashes
    try { const tr = st.stream.getVideoTracks()[0], c = tr.getCapabilities ? tr.getCapabilities() : {}; if (c.exposureMode && c.exposureMode.includes('manual')) setTimeout(() => tr.applyConstraints({ advanced: [{ exposureMode: 'manual' }] }).catch(() => {}), 1500); } catch (e) {}
    st.mode = 'recv'; $('#idle').hidden = true; $('#box').hidden = false; $('#trace').hidden = false; $('#box').style.width = S.boxPct + '%';
    $('#sMode').textContent = 'receiving'; $('#btnRecv').textContent = 'Stop'; $('#btnRecv').classList.add('on'); Kit.wake(true);
    startDecoding();
    const frame = (now, meta) => {
      if (st.mode !== 'recv') return;
      if (v.videoWidth) {
        // the box is a share of the shorter side of what is on screen, centred where the box is drawn
        const vw = v.videoWidth, vh = v.videoHeight, r = v.getBoundingClientRect(), sc = Math.max(r.width / vw, r.height / vh);
        const bw = r.width * S.boxPct / 100 / sc, cxv = vw / 2, cyv = (r.height * .45 - (r.height - vh * sc) / 2) / sc;
        const t = meta && meta.expectedDisplayTime ? meta.expectedDisplayTime : performance.now();
        push(t, lumaOf(v, cxv - bw / 2, cyv - bw / 2, bw, bw)); drawTrace();
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(frame); else requestAnimationFrame(t => frame(t));
    };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(frame); else requestAnimationFrame(t => frame(t));
  }
  const tr = $('#trace'), trx = tr.getContext('2d');
  function drawTrace() {
    const d = Math.min(2, devicePixelRatio || 1), r = tr.getBoundingClientRect(); if (tr.width !== Math.round(r.width * d)) { tr.width = Math.round(r.width * d); tr.height = Math.round(r.height * d); }
    const w = tr.width, h = tr.height, now = st.samples.length ? st.samples[st.samples.length - 1][0] : 0, span = 6000;
    const vis = st.samples.filter(s => s[0] > now - span); trx.clearRect(0, 0, w, h); if (vis.length < 2) return;
    let lo = Math.min(...vis.map(s => s[1])), hi = Math.max(...vis.map(s => s[1])); if (hi - lo < 10) { const m = (hi + lo) / 2; lo = m - 5; hi = m + 5; }
    trx.strokeStyle = 'rgba(255,255,255,.25)'; trx.setLineDash([4 * d, 4 * d]); trx.beginPath(); trx.moveTo(0, h / 2); trx.lineTo(w, h / 2); trx.stroke(); trx.setLineDash([]);
    trx.strokeStyle = '#33e1c4'; trx.lineWidth = 2 * d; trx.beginPath();
    vis.forEach(([t, v], i) => { const x = w - (now - t) / span * w, y = h - 6 * d - (v - lo) / (hi - lo) * (h - 12 * d); i ? trx.lineTo(x, y) : trx.moveTo(x, y); }); trx.stroke();
  }

  /* ---------- one-phone demo: a small sender square read back through the same decoder ---------- */
  function demo() {
    stopAll();
    const text = $('#msg').value.trim() || 'Hello from the other side';
    const halves = encode(text), H = S.speed, c = el('canvas', 'demo'); c.width = c.height = 48; $('#stage').appendChild(c); st.demo = c;
    const g = c.getContext('2d', { willReadFrequently: true }); st.mode = 'recv'; $('#idle').hidden = true; $('#trace').hidden = false;
    $('#sMode').textContent = 'demo'; $('#sTime').textContent = Math.round(passSecs(text, H)) + ' s'; $('#btnRecv').textContent = 'Stop'; $('#btnRecv').classList.add('on');
    startDecoding(); const t0 = performance.now(); let drift = 0;
    // sample like a 30 fps camera with a little timing wobble, sensor noise and a slowly changing room light
    const step = () => {
      if (st.mode !== 'recv' || !st.demo) return;
      const now = performance.now(), k = Math.floor((now - t0) / H), v = halves[k % halves.length];
      drift += (Math.random() - .5) * 2; drift = Math.max(-25, Math.min(25, drift));
      g.fillStyle = shade(v); g.fillRect(0, 0, 48, 48);
      push(now, (v ? 150 : 70) + drift + (Math.random() - .5) * 12); drawTrace();
      st.demoT = setTimeout(step, 33 + (Math.random() - .5) * 10);
    };
    step();
    toast(`The square in the corner is sending "${text.slice(0, 30)}". Watch the trace; it should arrive in about ${Math.round(passSecs(text, H) * 1.3)} s.`, 6000);
  }

  /* ---------- inbox and settings ---------- */
  function showInbox() {
    P.open('Inbox', b => {
      const inbox = store.data.inbox;
      if (!inbox.length) return P.note(b, 'Messages you receive show up here, newest first.');
      const ul = el('ul', 'list inbox');
      inbox.forEach((m, i) => { const li = el('li', '', `<div><b>${esc(m.text)}</b><small>${Kit.when(m.t)}</small></div>`); const cp = el('button', 'chip', 'Copy'); cp.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(m.text).then(() => toast('Copied.'), () => toast('Couldn\'t copy.')); }; li.appendChild(cp); ul.appendChild(li); });
      b.appendChild(ul);
      P.button(b, 'Clear inbox', () => { store.data.inbox = []; st.got.clear(); persist(); showInbox(); });
    });
  }
  $('#btnInbox').onclick = showInbox;
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'Speed', 'speed', [[200, "Slow"], [110, "Normal"], [70, "Fast"]], 'Both phones find the speed by themselves. Slow is the most reliable, fast needs a steady hand and a bright screen.', updTime);
    P.opts(b, 'Send with', 'via', [['screen', 'Screen'], ['torch', 'Torch']], 'The torch reaches much further, across a street or a courtyard at night. It works in Chrome on many Android phones, not on iPhone, and always uses the slow speed.', updTime);
    P.opts(b, 'Screen contrast', 'contrast', [['gentle', 'Gentle'], ['strong', 'Strong']], 'Gentle flashes between two greys. Strong is black and white and reads from further away, but it is harsher on the eyes.');
    P.range(b, 'Size of the target box', 'boxPct', 15, 70, 1, v => v + '% of the screen', 'Smaller boxes ignore room light better; bigger ones are easier to aim.', v => { $('#box').style.width = v + '%'; });
    P.grp(b, 'How it works');
    P.note(b, 'Each bit is a bright half and a dark half, or the other way round (Manchester code), so the receiver can tell bits apart without a shared clock. A message starts with a run of ones and a sync byte, carries its length, and ends with a checksum. The sender repeats it until you stop, so the receiver can pick up any pass. A camera sees about 30 frames a second, which is why it is slow: about 4 or 5 bits a second at normal speed.');
  });
  function updTime() { const t = $('#msg').value.trim() || 'hello'; $('#sTime').textContent = Math.round(passSecs(t, S.via === 'torch' ? 200 : S.speed)) + ' s'; }
  $('#msg').oninput = updTime;
  $('#btnSend').onclick = send; $('#btnRecv').onclick = () => st.mode === 'recv' ? stopAll() : receive(); $('#btnDemo').onclick = demo;
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  updTime();

  // a test: a simulated 30 fps camera with jitter, noise and drifting room light
  function simulate(text, H, o = {}) {
    const halves = encode(text), fps = o.fps || 30, out = [], dur = halves.length * H * (o.passes || 2.1), start = o.offset || 777;
    let drift = 0;
    for (let t = 0; t < dur; t += 1000 / fps + (Math.random() - .5) * (o.jitter || 8)) {
      const k = Math.floor((t + start) / H) % halves.length; drift += (Math.random() - .5) * (o.drift || 2); drift = Math.max(-30, Math.min(30, drift));
      out.push([t, (halves[k] ? (o.hi || 150) : (o.lo || 70)) + drift + (Math.random() - .5) * (o.noise || 12)]);
    }
    return out;
  }
  window.__blink = { encode, decode, simulate, crc8, st, S, received };
})();
