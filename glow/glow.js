/* Glow: light painting. Every bright pixel the camera sees is kept, so moving lights leave trails. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = {
    blend: 'max', fade: 0, thr: 180, soft: 30, color: 'true', hue: 200, rainbow: 1, gain: 1.2, bloom: .5,
    bg: 'black', dim: .25, sym: 1, res: 720, mirror: true, facing: 'environment',
    expo: 0, delay: 0, beep: true, autosave: true, fmt: 'jpeg'
  };
  const store = Kit.store('glow.v1', D), S = store.set;
  const persist = () => { store.save(); info(); };
  const P = Kit.panel(S, persist);

  const out = $('#out'), ox = out.getContext('2d');
  const vid = $('#vid');
  const wc = el('canvas'), wx = wc.getContext('2d', { willReadFrequently: true }); // camera frame at work size
  const accC = el('canvas'), accX = accC.getContext('2d');                         // the painting
  const bgC = el('canvas'), bgX = bgC.getContext('2d');                            // room picture from the start
  const st = { src: null, stream: null, W: 0, H: 0, acc: null, img: null, painting: false, t0: 0, elapsed: 0, frames: 0, last: 0, rec: null, chunks: [], demo: null, counting: false, hasBg: false, lit: 0 };

  /* ---------- sources ---------- */
  async function startCam() {
    $('#start').hidden = true;
    stopDemo();
    try {
      if (st.stream) st.stream.getTracks().forEach(t => t.stop());
      const long = S.res;
      st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: S.facing, width: { ideal: long }, height: { ideal: Math.round(long * 9 / 16) } }, audio: false });
    } catch (e) {
      toast(e && e.name === 'NotAllowedError' ? 'Glow needs the camera. Allow it in your browser settings, or try the demo.' : 'No camera found here. Try the demo instead.', 5000);
      $('#start').hidden = false; return;
    }
    vid.srcObject = st.stream; try { await vid.play(); } catch (e) {}
    await new Promise(r => { if (vid.videoWidth) return r(); vid.onloadedmetadata = () => r(); setTimeout(r, 2500); });
    st.src = vid; sizeWork(vid.videoWidth || 640, vid.videoHeight || 360);
    ready();
    status('Camera on. Dim the lights, then press <b>Paint</b>.');
  }
  function startDemo() {
    $('#start').hidden = true;
    if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
    const c = el('canvas'); c.width = 640; c.height = 400;
    st.demo = { c, x: c.getContext('2d'), t: 0 };
    st.src = c; sizeWork(640, 400); ready();
    status('<b>Demo:</b> a pretend room with two moving lights. Press <b>Paint</b>.');
  }
  function stopDemo() { st.demo = null; }
  function drawDemo(dt) {
    const d = st.demo, x = d.x, w = d.c.width, h = d.c.height; d.t += dt;
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0d0c14'); g.addColorStop(1, '#1b1712'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#211d18'; x.fillRect(60, 250, 200, 90); x.fillRect(420, 120, 120, 220); x.fillStyle = '#16141c'; x.fillRect(0, 330, w, 70);
    const t = d.t, a = [w / 2 + Math.sin(t * 1.3) * 210 * Math.cos(t * .37), h / 2 + Math.sin(t * 2.1) * 130];
    const b = [w / 2 + Math.cos(t * .9) * 150, h / 2 + Math.sin(t * 1.8 + 1) * 110 * Math.sin(t * .5)];
    const dot = (p, col, r) => { const rg = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], r); rg.addColorStop(0, '#fff'); rg.addColorStop(.35, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = rg; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.fill(); };
    dot(a, `hsl(${(t * 40) % 360},100%,60%)`, 16); dot(b, '#ffb347', 12);
  }
  function sizeWork(vw, vh) {
    const sc = Math.min(1, S.res / Math.max(vw, vh));
    st.W = Math.max(64, Math.round(vw * sc)); st.H = Math.max(64, Math.round(vh * sc));
    [wc, accC, bgC].forEach(c => { c.width = st.W; c.height = st.H; });
    st.acc = new Float32Array(st.W * st.H * 3); st.img = accX.createImageData(st.W, st.H);
    for (let i = 3; i < st.img.data.length; i += 4) st.img.data[i] = 255;
    st.hasBg = false; st.lit = 0;
  }
  function ready() { ['#btnGo', '#btnSave', '#btnRec'].forEach(s => $(s).disabled = false); $('#btnFlip').disabled = !st.stream; }

  /* ---------- the painting ---------- */
  const mirrored = () => st.src === vid && S.facing === 'user' && S.mirror;
  function grab() {
    wx.save(); if (mirrored()) { wx.translate(st.W, 0); wx.scale(-1, 1); }
    wx.drawImage(st.src, 0, 0, st.W, st.H); wx.restore();
    return wx.getImageData(0, 0, st.W, st.H).data;
  }
  function hsv(h, v) { // hue in degrees, value 0..255, full saturation
    const f = (n) => { const k = (n + h / 60) % 6; return v - v * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5), f(3), f(1)];
  }
  function paintFrame(d, time) {
    const A = st.acc, n = st.W * st.H, thr = S.thr, soft = Math.max(1, S.soft), gain = S.gain, fade = S.fade, add = S.blend === 'add';
    const mode = S.color; let tint = null;
    if (mode === 'rainbow') tint = hsv((time * 60 * S.rainbow) % 360, 1);
    else if (mode === 'one') tint = hsv(S.hue, 1);
    let lit = 0;
    for (let i = 0, j = 0, q = 0; i < n; i++, j += 4, q += 3) {
      if (fade) { A[q] *= fade; A[q + 1] *= fade; A[q + 2] *= fade; }
      const r = d[j], g = d[j + 1], b = d[j + 2], m = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (m < thr) continue;
      const w = Math.min(1, (m - thr) / soft); lit++;
      let R = r, G = g, B = b;
      if (tint) { R = tint[0] * m; G = tint[1] * m; B = tint[2] * m; }
      else if (mode === 'vivid') { const y = (r + g + b) / 3; R = y + (r - y) * 2.2; G = y + (g - y) * 2.2; B = y + (b - y) * 2.2; }
      R *= gain * w; G *= gain * w; B *= gain * w;
      if (add) { A[q] = Math.min(255, A[q] + R * .18); A[q + 1] = Math.min(255, A[q + 1] + G * .18); A[q + 2] = Math.min(255, A[q + 2] + B * .18); }
      else { if (R > A[q]) A[q] = R; if (G > A[q + 1]) A[q + 1] = G; if (B > A[q + 2]) A[q + 2] = B; }
    }
    st.lit = lit / n;
    const o = st.img.data;
    for (let i = 0, j = 0, q = 0; i < n; i++, j += 4, q += 3) { o[j] = A[q]; o[j + 1] = A[q + 1]; o[j + 2] = A[q + 2]; }
    accX.putImageData(st.img, 0, 0);
  }
  // draws background, painting, mirror copies and glow into ctx at w x h
  function compose(ctx, w, h, live) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    if (live) { ctx.globalAlpha = .55; ctx.drawImage(wc, 0, 0, w, h); }
    else if (S.bg === 'dim') { ctx.globalAlpha = S.dim; ctx.drawImage(wc, 0, 0, w, h); }
    else if (S.bg === 'scene' && st.hasBg) { ctx.globalAlpha = S.dim; ctx.drawImage(bgC, 0, 0, w, h); }
    ctx.globalAlpha = 1;
    const layer = () => {
      const k = S.sym; ctx.globalCompositeOperation = 'lighten';
      if (k === 1) { ctx.drawImage(accC, 0, 0, w, h); return; }
      if (k === 2) { ctx.drawImage(accC, 0, 0, w, h); ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1); ctx.drawImage(accC, 0, 0, w, h); ctx.restore(); return; }
      for (let i = 0; i < k; i++) { ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(i * Math.PI * 2 / k); ctx.translate(-w / 2, -h / 2); ctx.drawImage(accC, 0, 0, w, h); ctx.restore(); }
    };
    layer();
    if (S.bloom > 0 && 'filter' in ctx) {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = S.bloom * .9;
      ctx.filter = `blur(${Math.max(2, Math.round(Math.min(w, h) / 90))}px)`; ctx.drawImage(accC, 0, 0, w, h);
      if (S.sym === 2) { ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1); ctx.drawImage(accC, 0, 0, w, h); ctx.restore(); }
      ctx.filter = 'none';
    }
    ctx.restore();
  }
  let lastT = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
    if (document.hidden || !st.src) return;
    if (now - st.last < 30) return; st.last = now;
    if (st.demo) drawDemo(dt);
    if (st.src === vid && (!vid.videoWidth || vid.readyState < 2)) return;
    const d = grab();
    if (st.painting) {
      paintFrame(d, (now - st.t0) / 1000); st.frames++;
      st.elapsed = (now - st.t0) / 1000;
      if (S.expo && st.elapsed >= S.expo) finish(true);
      $('#iTime').textContent = Kit.clock(st.elapsed) + (S.expo ? ' / ' + Kit.clock(S.expo) : '');
    }
    fitOut();
    // fit the work frame inside the screen
    const sc = Math.min(out.width / st.W, out.height / st.H), w = st.W * sc, h = st.H * sc;
    ox.fillStyle = '#000'; ox.fillRect(0, 0, out.width, out.height);
    ox.save(); ox.translate((out.width - w) / 2, (out.height - h) / 2);
    compose(ox, w, h, !st.painting && !st.counting && !hasPaint());
    ox.restore();
  }
  requestAnimationFrame(frame);
  function fitOut() {
    const r = out.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (out.width !== W || out.height !== H) { out.width = W; out.height = H; }
  }
  let painted = false;
  const hasPaint = () => painted;

  /* ---------- paint, stop, clear ---------- */
  let ac = null;
  function beep(f, len) {
    if (!S.beep) return;
    try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.15, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + (len || .12)); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + (len || .12)); } catch (e) {}
  }
  async function paint() {
    if (st.painting || st.counting) return finish(false);
    if (S.delay) {
      st.counting = true; $('#btnGo').textContent = 'Cancel'; $('#btnGo').classList.add('on');
      for (let i = S.delay; i > 0; i--) {
        if (!st.counting) { $('#count').hidden = true; resetGo(); return; }
        $('#count').textContent = i; $('#count').hidden = false; beep(660); await new Promise(r => setTimeout(r, 1000));
      }
      $('#count').hidden = true; if (!st.counting) { resetGo(); return; }
      st.counting = false;
    }
    if (S.bg === 'scene' || !st.hasBg) { bgX.drawImage(wc, 0, 0); st.hasBg = true; }
    beep(990, .2);
    st.painting = true; painted = true; st.t0 = performance.now() - st.elapsed * 1000; st.frames = 0;
    $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on');
    status(S.expo ? `<b>Painting</b> for ${S.expo} seconds. Move your light!` : '<b>Painting.</b> Move your light, then press Stop.');
    Kit.wake(true);
  }
  function resetGo() { $('#btnGo').textContent = painted ? 'Keep painting' : 'Paint'; $('#btnGo').classList.remove('on'); }
  function finish(timed) {
    if (st.counting) { st.counting = false; $('#count').hidden = true; resetGo(); return; }
    if (!st.painting) return;
    st.painting = false; beep(520, .25); Kit.wake(false); resetGo();
    status('Done. <b>Save</b> it, press <b>Keep painting</b> to add more, or <b>Clear</b> to start over.');
    if (timed && S.autosave) save(false);
    if (st.lit === 0 && st.frames > 20 && isDark()) toast('Glow saw no light bright enough. Lower the light threshold in Settings, or use a brighter light.', 5000);
  }
  function isDark() { const A = st.acc; for (let i = 0; i < A.length; i += 97) if (A[i] > 30) return false; return true; }
  function clear() {
    if (st.acc) st.acc.fill(0);
    if (st.img) { const o = st.img.data; for (let i = 0; i < o.length; i += 4) { o[i] = o[i + 1] = o[i + 2] = 0; } accX.putImageData(st.img, 0, 0); }
    st.elapsed = 0; painted = false; st.hasBg = false; $('#iTime').textContent = '0:00';
    if (!st.painting) resetGo();
  }
  $('#btnGo').onclick = paint;
  $('#btnClear').onclick = () => { clear(); toast('Cleared.'); };
  $('#btnCam').onclick = startCam;
  $('#btnDemo').onclick = startDemo;
  $('#btnFlip').onclick = async () => { S.facing = S.facing === 'user' ? 'environment' : 'user'; persist(); clear(); await startCam(); toast(S.facing === 'user' ? 'Front camera: paint yourself.' : 'Back camera.'); };

  /* ---------- saving ---------- */
  function render() {
    const c = el('canvas'); c.width = st.W * 2 > 2200 ? st.W : st.W * 2; c.height = Math.round(c.width * st.H / st.W);
    compose(c.getContext('2d'), c.width, c.height, false);
    return new Promise(r => c.toBlob(r, S.fmt === 'png' ? 'image/png' : 'image/jpeg', .92));
  }
  async function save(shareIt) {
    if (!st.src) return;
    const blob = await render(); if (!blob) return toast('Couldn\'t make the picture.');
    const name = `glow-${Kit.stamp()}.${S.fmt === 'png' ? 'png' : 'jpg'}`;
    const kept = await DB.put({ id: Date.now(), at: Date.now(), blob, name });
    if (shareIt) await Kit.share(blob, name, 'My Glow light painting');
    else toast(kept ? 'Saved to your Glow gallery.' : 'Your browser won\'t keep pictures here, so it was downloaded instead.');
    if (!kept && !shareIt) Kit.download(blob, name);
  }
  $('#btnSave').onclick = () => save(true);

  /* ---------- video ---------- */
  $('#btnRec').onclick = () => {
    if (st.rec) { st.rec.stop(); return; }
    if (!out.captureStream || !window.MediaRecorder) return toast('This browser can\'t record video. Save pictures instead.');
    const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const mime = types.find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    try { st.rec = new MediaRecorder(out.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 6e6 } : undefined); } catch (e) { return toast('Recording didn\'t start on this browser.'); }
    st.chunks = [];
    st.rec.ondataavailable = e => e.data && e.data.size && st.chunks.push(e.data);
    st.rec.onstop = () => {
      const type = (st.rec.mimeType || mime || 'video/webm').split(';')[0], blob = new Blob(st.chunks, { type });
      st.rec = null; $('#btnRec').setAttribute('aria-pressed', 'false'); $('#btnRec').textContent = '● Rec';
      Kit.share(blob, `glow-${Kit.stamp()}.${type.includes('mp4') ? 'mp4' : 'webm'}`, 'My Glow light painting');
    };
    st.rec.start(500); $('#btnRec').setAttribute('aria-pressed', 'true'); $('#btnRec').textContent = '■ Stop rec';
    toast('Recording the screen. Press again to stop and save the clip.');
  };

  /* ---------- gallery (kept in this browser) ---------- */
  const DB = (function () {
    let dbp = null;
    function db() {
      if (dbp) return dbp;
      dbp = new Promise((res, rej) => { if (!window.indexedDB) return rej(); const r = indexedDB.open('glow', 1); r.onupgradeneeded = () => r.result.createObjectStore('pics', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      return dbp;
    }
    const tx = (mode, fn) => db().then(d => new Promise((res, rej) => { const t = d.transaction('pics', mode), s = t.objectStore('pics'); const out2 = fn(s); t.oncomplete = () => res(out2 && out2.result !== undefined ? out2.result : true); t.onerror = () => rej(t.error); }));
    return {
      async put(x) { try { await tx('readwrite', s => s.put(x)); const all = await this.all(); for (const o of all.slice(40)) await this.del(o.id); return true; } catch (e) { return false; } },
      async all() { try { const r = await tx('readonly', s => s.getAll()); return (r || []).sort((a, b) => b.at - a.at); } catch (e) { return []; } },
      async del(id) { try { await tx('readwrite', s => s.delete(id)); } catch (e) {} }
    };
  })();
  let urls = [];
  async function gallery() {
    urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
    const list = await DB.all();
    P.open('Gallery', b => {
      if (!list.length) { P.note(b, 'No pictures yet. Paint something and press Save. Pictures stay in this browser on this device until you save or share them.'); return; }
      P.note(b, `${list.length} picture${list.length === 1 ? '' : 's'}, newest first. Tap one to save, share or delete it.`);
      const g = el('div', 'gal'); b.appendChild(g);
      list.forEach(p => { const u = URL.createObjectURL(p.blob); urls.push(u); const bt = el('button', '', `<img alt="Light painting from ${esc(Kit.when(p.at))}" src="${u}">`); bt.onclick = () => one(p, u); g.appendChild(bt); });
    });
  }
  function one(p, u) {
    P.open(Kit.when(p.at), b => {
      b.appendChild(el('img', 'big')).src = u;
      const r = el('div', 'rowbtns');
      P.button(r, 'Save or share', () => Kit.share(p.blob, p.name, 'My Glow light painting'), 'go small');
      P.button(r, 'Delete', async () => { if (!confirm('Delete this picture?')) return; await DB.del(p.id); gallery(); });
      P.button(r, 'Back', gallery);
      b.appendChild(r);
    });
  }
  $('#btnGal').onclick = gallery;

  /* ---------- torch: this screen becomes the light ---------- */
  const COLS = [['White', '#ffffff'], ['Red', '#ff2a2a'], ['Orange', '#ff8a00'], ['Yellow', '#ffe600'], ['Green', '#2bff5a'], ['Cyan', '#00e5ff'], ['Blue', '#2a5bff'], ['Purple', '#b03dff'], ['Pink', '#ff3dbb']];
  const TMODES = ['Solid', 'Rainbow', 'Strobe', 'Pulse'];
  const tor = { on: false, c: 0, m: 0, t: 0, raf: 0 };
  async function torch() {
    $('#start').hidden = true; tor.on = true; $('#torch').hidden = false; tor.t = performance.now();
    try { await document.documentElement.requestFullscreen(); } catch (e) {}
    Kit.wake(true); torchPaint(); tor.raf = requestAnimationFrame(torchLoop);
  }
  function torchOff() { tor.on = false; $('#torch').hidden = true; cancelAnimationFrame(tor.raf); Kit.wake(st.painting); try { document.fullscreenElement && document.exitFullscreen(); } catch (e) {} }
  function torchPaint() { $('#tName').textContent = TMODES[tor.m] === 'Rainbow' ? 'Rainbow' : COLS[tor.c][0]; $('#tMode').textContent = TMODES[tor.m]; }
  function torchLoop(now) {
    if (!tor.on) return; tor.raf = requestAnimationFrame(torchLoop);
    const t = (now - tor.t) / 1000, m = TMODES[tor.m], T = $('#torch'); let col = COLS[tor.c][1], dark = false;
    if (m === 'Rainbow') col = `hsl(${(t * 90) % 360},100%,55%)`;
    if (m === 'Strobe' && Math.floor(t * 10) % 2) { col = '#000'; dark = true; }
    if (m === 'Pulse') { const k = .5 + .5 * Math.sin(t * 5); T.style.opacity = String(.15 + .85 * k); } else T.style.opacity = '1';
    T.style.background = col; T.classList.toggle('dark', dark);
  }
  $('#torch').addEventListener('click', e => { if (e.target.closest('.tbar')) return; tor.c = (tor.c + 1) % COLS.length; if (TMODES[tor.m] === 'Rainbow') tor.m = 0; torchPaint(); $('#tHint').hidden = true; });
  $('#tExit').onclick = torchOff;
  $('#tMode').onclick = () => { tor.m = (tor.m + 1) % TMODES.length; torchPaint(); };
  $('#btnTorch').onclick = torch; $('#btnBeTorch').onclick = torch;

  /* ---------- settings ---------- */
  const BLENDS = { max: 'Brightest wins', add: 'Builds up' };
  function info() { $('#iMode').textContent = BLENDS[S.blend] + (S.fade ? ', fading' : ''); $('#iThr').textContent = 'Light above ' + S.thr; }
  function settings() {
    P.open('Settings', b => {
      P.grp(b, 'Light');
      P.opts(b, 'How light adds up', 'blend', [['max', 'Brightest wins'], ['add', 'Builds up']], 'Brightest wins is the classic long-exposure look. Builds up makes slow, repeated strokes glow brighter.');
      P.opts(b, 'Trails', 'fade', [[0, 'Stay'], [.993, 'Fade slowly'], [.96, 'Fade quickly'], [.85, 'Comet']], 'Fading trails let you draw for as long as you like, like a sparkler.');
      P.range(b, 'Light threshold', 'thr', 40, 250, 1, v => String(v), 'Only spots brighter than this are painted. Raise it if the room creeps in, lower it for dim lights.');
      P.range(b, 'Soft edges', 'soft', 1, 80, 1, v => String(v));
      P.opts(b, 'Colour', 'color', [['true', 'True colours'], ['vivid', 'Extra vivid'], ['rainbow', 'Rainbow over time'], ['one', 'One colour']], 'Rainbow turns any white light into a changing rainbow as you paint.');
      P.range(b, 'Rainbow speed', 'rainbow', .2, 4, .1, v => v.toFixed(1) + '×');
      const s = el('div', 'set'); s.appendChild(el('div', 'lab', '<span>One colour</span>')); const sw = el('div', 'swatches');
      [0, 30, 55, 120, 185, 210, 270, 300, 330].forEach(h => { const bt = el('button', S.hue === h ? 'on' : ''); bt.style.background = `hsl(${h},100%,55%)`; bt.setAttribute('aria-label', 'Hue ' + h); bt.onclick = () => { S.hue = h; S.color = 'one'; persist(); settings(); }; sw.appendChild(bt); });
      s.appendChild(sw); b.appendChild(s);
      P.range(b, 'Brightness boost', 'gain', .5, 3, .1, v => v.toFixed(1) + '×');
      P.range(b, 'Glow', 'bloom', 0, 1, .05, v => Math.round(v * 100) + '%', 'A soft halo around every trail.');
      P.grp(b, 'Picture');
      P.opts(b, 'Background', 'bg', [['black', 'Black'], ['dim', 'Dim room, live'], ['scene', 'Room from the start']], 'Room from the start keeps one still picture of the room behind your trails, so people walking through don\'t smear it.');
      P.range(b, 'Room brightness', 'dim', .05, .8, .05, v => Math.round(v * 100) + '%');
      P.opts(b, 'Mirror shapes', 'sym', [[1, 'Off'], [2, 'Mirror'], [4, '4 ways'], [6, '6 ways'], [8, '8 ways']], 'Copies your trails around the middle, like a kaleidoscope.');
      P.opts(b, 'Quality', 'res', [[480, 'Fast'], [720, 'Sharp'], [1080, 'Sharpest']], 'Sharper pictures need a quicker phone. Changing this clears the painting.', () => { if (st.src === vid) startCam(); else if (st.demo) sizeWork(640, 400); });
      P.toggle(b, 'Mirror the front camera', 'mirror', 'So moving left looks left when you paint yourself.');
      P.grp(b, 'Timing');
      P.opts(b, 'Exposure', 'expo', [[0, 'Until I stop'], [5, '5 s'], [10, '10 s'], [20, '20 s'], [30, '30 s'], [60, '1 min']]);
      P.opts(b, 'Countdown', 'delay', [[0, 'None'], [3, '3 s'], [5, '5 s'], [10, '10 s']], 'Time to get into the picture before painting starts.');
      P.toggle(b, 'Beep', 'beep', 'Counts down out loud, and beeps when painting starts and stops.');
      P.toggle(b, 'Save timed pictures by themselves', 'autosave', 'When a timed exposure ends, the picture goes to your gallery.');
      P.opts(b, 'Picture format', 'fmt', [['jpeg', 'JPEG (smaller)'], ['png', 'PNG (sharper)']]);
      P.grp(b, 'About');
      P.note(b, 'Glow works on this device only. The camera picture never leaves it. Tips: a phone torch is very bright, so cover it with your finger or a coloured sweet wrapper for a softer line. Point lights at the camera, not away from it.');
    });
  }
  $('#btnSet').onclick = settings;
  function status(h) { $('#status').innerHTML = h; }
  info();
  if (location.hash === '#torch') torch();
  window.__glow = { st, S, startDemo, paint, finish, clear, render, save, DB, compose, sum() { let s = 0; for (let i = 0; i < st.acc.length; i += 7) s += st.acc[i]; return s; }, torch, torchOff };
})();
