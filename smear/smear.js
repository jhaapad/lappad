/* Smear: slit-scan photography. Photo finish (one column per frame, time axis), sweep (a freezing line), time warp (each row from a different moment). */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'finish', speed: 2, slit: .5, dir: 'rtl', sweep: 6, depth: 45, facing: 'environment' };
  const store = Kit.store('smear.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const MODES = {
    finish: ['Photo finish', 'Put the phone side-on at a finish line. Only the middle line of the picture is recorded, over and over, so anything that crosses it appears in order, with the time underneath.'],
    sweep: ['Sweep', 'A line slides down the picture and freezes everything it passes. Move, turn or pull a face while it passes you.'],
    warp: ['Time warp', 'Each row of the picture comes from a slightly different moment: the top is now, the bottom is in the past. Wave a hand or turn your head slowly.'],
  };
  const out = $('#out'), og = out.getContext('2d'), live = $('#live'), lg = live.getContext('2d');
  const st = { src: null, stream: null, on: false, rec: false, col: 0, t0: 0, line: 0, buf: [], bi: 0, raf: 0, demo: null, ticks: [] };

  function srcSize() { const s = st.src; return s ? [s.videoWidth || s.width, s.videoHeight || s.height] : [0, 0]; }
  function setup() {
    const [sw, sh] = srcSize(); if (!sw) return false;
    st.W = 480; st.H = Math.round(480 * sh / sw);
    if (S.mode === 'finish') { out.width = 1600; out.height = st.H + 34; og.fillStyle = '#000'; og.fillRect(0, 0, out.width, out.height); st.col = 0; }
    else { out.width = st.W; out.height = st.H; og.drawImage(st.src, 0, 0, st.W, st.H); }
    st.line = 0; st.buf = []; st.bi = 0; st.ticks = []; st.times = []; return true;
  }
  function tick(now) {
    if (!st.on) return;
    if (st.demo) st.demo.tick(now);
    const [sw, sh] = srcSize();
    if (sw) {
      live.width = 160; live.height = Math.round(160 * sh / sw); lg.save(); if (S.facing === 'user' && !st.demo) { lg.translate(160, 0); lg.scale(-1, 1); } lg.drawImage(st.src, 0, 0, live.width, live.height); lg.restore();
      if (S.mode === 'finish') { lg.strokeStyle = '#ff6ec7'; lg.lineWidth = 2; lg.beginPath(); lg.moveTo(S.slit * 160, 0); lg.lineTo(S.slit * 160, live.height); lg.stroke(); }
      if (S.mode === 'sweep' && st.rec) { lg.strokeStyle = '#78f0ff'; lg.lineWidth = 2; const y = st.line / st.H * live.height; lg.beginPath(); lg.moveTo(0, y); lg.lineTo(160, y); lg.stroke(); }
      if (st.rec) step(now); else if (S.mode !== 'finish') { og.save(); if (S.facing === 'user' && !st.demo) { og.translate(out.width, 0); og.scale(-1, 1); } og.drawImage(st.src, 0, 0, out.width, out.height); og.restore(); }
    }
    st.raf = requestAnimationFrame(tick);
  }
  function step(now) {
    const [sw, sh] = srcSize(), t = (now - st.t0) / 1000;
    if (S.mode === 'finish') {
      const w = S.speed, x = S.dir === 'rtl' ? out.width - st.col - w : st.col;
      og.drawImage(st.src, Math.floor(S.slit * sw), 0, Math.max(1, Math.round(sw / 480)), sh, x, 0, w, st.H);
      const sec = Math.floor(t * 10);
      if (sec !== st.lastTenth) {
        st.lastTenth = sec; og.fillStyle = '#000'; og.fillRect(x, st.H, w, 34); og.fillStyle = sec % 10 === 0 ? '#fff' : 'rgba(255,255,255,.4)';
        og.fillRect(x, st.H, 1, sec % 10 === 0 ? 12 : 5);
        if (sec % 10 === 0) { og.font = '12px system-ui'; og.textAlign = S.dir === 'rtl' ? 'right' : 'left'; og.fillText((sec / 10) + ' s', x + (S.dir === 'rtl' ? -2 : 3), st.H + 26); }
      } else { og.fillStyle = '#000'; og.fillRect(x, st.H + 13, w, 21); }
      st.col += w; st.times.push(t);
      $('#hint').textContent = `Recording · ${t.toFixed(1)} s`;
      if (st.col >= out.width) stopRec('The strip is full.');
    } else if (S.mode === 'sweep') {
      const y = Math.min(st.H, Math.round(t / S.sweep * st.H));
      og.save(); if (S.facing === 'user' && !st.demo) { og.translate(out.width, 0); og.scale(-1, 1); }
      og.drawImage(st.src, 0, y / st.H * sh, sw, sh - y / st.H * sh, 0, y, st.W, st.H - y); og.restore();
      og.fillStyle = '#78f0ff'; og.fillRect(0, y, st.W, 2); st.line = y;
      if (y >= st.H) stopRec('Swept. Save it, or go again.');
    } else {
      // keep a ring of recent frames and give each band of rows a different age
      let c = st.buf[st.bi]; if (!c) { c = el('canvas'); c.width = st.W; c.height = st.H; st.buf[st.bi] = c; }
      const g = c.getContext('2d'); g.save(); if (S.facing === 'user' && !st.demo) { g.translate(st.W, 0); g.scale(-1, 1); } g.drawImage(st.src, 0, 0, st.W, st.H); g.restore();
      const N = st.buf.length, depth = Math.min(S.depth, N), band = 3;
      for (let y = 0; y < st.H; y += band) { const age = Math.floor(y / st.H * (depth - 1)), idx = (st.bi - age + 1000 * S.depth) % N, f = st.buf[idx]; if (f) og.drawImage(f, 0, y, st.W, band, 0, y, st.W, band); }
      st.bi = (st.bi + 1) % S.depth;
    }
  }
  function startRec() {
    if (!st.on) return toast('Start the camera or the demo first.');
    if (st.rec) return stopRec();
    if (!setup()) return; st.rec = true; st.t0 = performance.now(); st.lastTenth = -1;
    $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on'); $('#btnSave').disabled = true;
    $('#hint').textContent = S.mode === 'sweep' ? 'Hold still at the top… then move as the line passes.' : '';
  }
  function stopRec(msg) {
    st.rec = false; $('#btnGo').textContent = S.mode === 'warp' ? 'Start the warp' : 'Go again'; $('#btnGo').classList.remove('on'); $('#btnSave').disabled = false;
    if (S.mode === 'finish' && st.col < out.width) { const w = st.col, c = el('canvas'); c.width = Math.max(1, w); c.height = out.height; c.getContext('2d').drawImage(out, S.dir === 'rtl' ? out.width - w : 0, 0, w, out.height, 0, 0, w, out.height); out.width = c.width; og.drawImage(c, 0, 0); }
    $('#hint').textContent = msg || (S.mode === 'finish' ? 'Tap the strip to read the time at any point.' : '');
  }
  out.addEventListener('click', e => {
    if (S.mode !== 'finish' || st.rec || !out.width) return;
    const r = out.getBoundingClientRect(), k = Math.min(r.width / out.width, r.height / out.height), ox = (r.width - out.width * k) / 2, x = (e.clientX - r.left - ox) / k;
    if (x < 0 || x > out.width) return;
    const col = S.dir === 'rtl' ? out.width - x : x, i = Math.min(st.times.length - 1, Math.floor(col / S.speed)), secs = st.times[i];
    if (secs != null) toast(`${secs.toFixed(2)} s after the start, give or take one frame (${(1000 * (st.times[1] - st.times[0] || 0.033)).toFixed(0)} ms).`, 4200);
  });
  async function openCam() {
    if (st.stream) st.stream.getTracks().forEach(t => t.stop());
    try { st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: S.facing, width: { ideal: 1280 }, frameRate: { ideal: 60 } }, audio: false }); }
    catch (e) { toast('The camera could not start. Try the demo.'); return false; }
    const v = $('#cam'); v.srcObject = st.stream; await v.play(); st.src = v; st.demo = null; return true;
  }
  async function on() { if (!st.on) { if (!st.demo && !(await openCam())) return; st.on = true; st.raf = requestAnimationFrame(tick); } }
  function demo() {
    if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
    const c = el('canvas'); c.width = 640; c.height = 400; const g = c.getContext('2d'); let t0 = null;
    st.demo = { tick(now) {
      if (t0 == null) t0 = now; const t = (now - t0) / 1000;
      const gr = g.createLinearGradient(0, 0, 0, 400); gr.addColorStop(0, '#2b1055'); gr.addColorStop(1, '#d53369'); g.fillStyle = gr; g.fillRect(0, 0, 640, 400);
      g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(319, 0, 2, 400);
      g.save(); g.translate(150, 150); g.rotate(t * 1.6); g.fillStyle = '#ffd166'; for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.fillRect(0, -10, 90, 20); } g.restore();
      [['#06d6a0', 1.0, 290], ['#118ab2', 1.35, 330]].forEach(([col, sp, y], i) => { const x = ((t * sp * 220 + i * 160) % 900) - 130; g.fillStyle = col; g.beginPath(); g.arc(x, y - 70, 18, 0, 7); g.fill(); g.fillRect(x - 12, y - 52, 24, 44); const sw = Math.sin(t * 10 + i) * 14; g.fillRect(x - 8 + sw, y - 10, 8, 40); g.fillRect(x - sw, y - 10, 8, 40); });
    } };
    st.src = c; st.demo.tick(0); $('#start').hidden = true; store.data.seen = 1; persist(); on(); toast('Two drawn runners and a spinning sign.');
  }
  function modes() {
    const m = $('#modes'); m.innerHTML = '';
    Object.entries(MODES).forEach(([k, [t]]) => { const b = el('button', 'chip', esc(t)); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { if (st.rec) stopRec(); S.mode = k; persist(); modes(); }; m.appendChild(b); });
    $('#how').textContent = MODES[S.mode][1]; $('#btnGo').textContent = S.mode === 'warp' ? 'Start the warp' : 'Start';
  }
  $('#btnGo').onclick = async () => { if (!st.on) await on(); startRec(); };
  $('#btnDemo').onclick = demo;
  $('#btnFlip').onclick = async () => { S.facing = S.facing === 'user' ? 'environment' : 'user'; persist(); if (st.on && !st.demo) await openCam(); };
  $('#btnSave').onclick = () => out.toBlob(b => Kit.share(b, `smear-${S.mode}-${Kit.stamp()}.png`, 'Smear'));
  $('#btnSet').onclick = () => P.open('Smear', b => {
    P.grp(b, 'Photo finish');
    P.range(b, 'Stretch', 'speed', 1, 6, 1, v => v + ' px a frame', 'Wider stretches fast runners; narrower fits more time.');
    P.range(b, 'Finish line position', 'slit', .1, .9, .01, v => Math.round(v * 100) + '% across');
    P.opts(b, 'Time runs', 'dir', [['rtl', 'right to left'], ['ltr', 'left to right']], 'Right to left puts the first to cross on the right, as on race photos.');
    P.grp(b, 'Sweep and warp');
    P.range(b, 'Sweep time', 'sweep', 2, 20, 1, v => v + ' s');
    P.range(b, 'Warp depth', 'depth', 10, 90, 5, v => v + ' frames', 'How far into the past the bottom row reaches.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); on(); };
  if (store.data.seen) $('#start').hidden = true;
  modes();
  window.__smear = { S, st, startRec, stopRec, demo, modes };
})();
