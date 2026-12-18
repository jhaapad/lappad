/* Tally: background subtraction on a small grey copy of the camera, blobs, a nearest-neighbour tracker and a line you drag. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { size: 'medium', sens: 26, cats: 'Car,Bike,Person', line: [.5, .15, .5, .85], showMask: false, flip: false };
  const store = Kit.store('tally.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const W = 160; let H = 120;
  const st = { src: null, on: false, bg: null, tracks: [], next: 1, ab: 0, ba: 0, cats: {}, mins: [], t0: null, last: 0, mask: null, demo: null };
  const MIN_AREA = { small: .0015, medium: .006, large: .025 };

  /* ---------- counting ---------- */
  const work = el('canvas'); work.width = W; work.height = H; const wx = work.getContext('2d', { willReadFrequently: true });
  function grey(src, sw, sh) {
    H = Math.max(60, Math.round(W * sh / sw)); if (work.height !== H) { work.height = H; st.bg = null; }
    wx.drawImage(src, 0, 0, W, H); const d = wx.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
    for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
    return g;
  }
  function step(g, now) {
    if (!st.bg || st.bg.length !== g.length) { st.bg = Float32Array.from(g); st.warm = 8; return []; }
    // a sudden change of the whole picture (the camera adjusting its exposure) resets the background
    let md = 0; for (let i = 0; i < g.length; i += 7) md += g[i] - st.bg[i]; md /= g.length / 7;
    if (Math.abs(md) > 22) { st.bg = Float32Array.from(g); st.warm = 4; return []; }
    const m = new Uint8Array(g.length), thr = S.sens;
    for (let i = 0; i < g.length; i++) { const dd = Math.abs(g[i] - st.bg[i] - md); m[i] = dd > thr ? 1 : 0; st.bg[i] += (g[i] - st.bg[i]) * (m[i] ? .004 : .05); }
    if (st.warm > 0) { st.warm--; return []; }
    // grow the mask a little so a person's legs and body join into one shape
    const m2 = new Uint8Array(g.length);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (m[i] || m[i - 1] || m[i + 1] || m[i - W] || m[i + W] || m[i - W - 1] || m[i + W + 1]) m2[i] = 1; }
    st.mask = m2;
    const lab = new Int32Array(g.length), blobs = [], minA = MIN_AREA[S.size] * W * H, stack = [];
    for (let i = 0; i < g.length; i++) {
      if (!m2[i] || lab[i]) continue;
      let n = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; stack.push(i); lab[i] = 1;
      while (stack.length) { const j = stack.pop(), x = j % W, y = (j / W) | 0; n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && m2[j - 1] && !lab[j - 1]) { lab[j - 1] = 1; stack.push(j - 1); } if (x < W - 1 && m2[j + 1] && !lab[j + 1]) { lab[j + 1] = 1; stack.push(j + 1); }
        if (y > 0 && m2[j - W] && !lab[j - W]) { lab[j - W] = 1; stack.push(j - W); } if (y < H - 1 && m2[j + W] && !lab[j + W]) { lab[j + W] = 1; stack.push(j + W); } }
      if (n >= minA && n < W * H * .6) blobs.push({ x: sx / n / W, y: sy / n / H, n, box: [x0 / W, y0 / H, (x1 + 1) / W, (y1 + 1) / H] });
    }
    track(blobs, now);
    return blobs;
  }
  const side = (p) => { const [ax, ay, bx, by] = S.line; return Math.sign((bx - ax) * (p.y - ay) - (by - ay) * (p.x - ax)); };
  function track(blobs, now) {
    // match tracks and shapes closest first, using where each track was heading
    const pairs = [], maxD = .09;
    st.tracks.forEach((t, ti) => { const px = t.x + t.vx, py = t.y + t.vy; blobs.forEach((b, bi) => { const d = Math.hypot(b.x - px, b.y - py); if (d < maxD) pairs.push([d, ti, bi]); }); });
    pairs.sort((p, q) => p[0] - q[0]);
    const tUsed = new Set(), bUsed = new Set();
    for (const [, ti, bi] of pairs) {
      if (tUsed.has(ti) || bUsed.has(bi)) continue; tUsed.add(ti); bUsed.add(bi);
      const t = st.tracks[ti], b = blobs[bi];
      t.vx = (b.x - t.x) * .6 + t.vx * .4; t.vy = (b.y - t.y) * .6 + t.vy * .4; t.x = b.x; t.y = b.y; t.box = b.box; t.miss = 0; t.age++; cross(t, now);
    }
    st.tracks.forEach((t, ti) => { if (tUsed.has(ti)) return; t.miss++; if (t.age >= 2 && t.miss <= 4) { t.x += t.vx; t.y += t.vy; cross(t, now); } }); // hidden behind another shape: carry on along its path
    st.tracks = st.tracks.filter(t => t.miss < 6);
    blobs.forEach((b, i) => { if (!bUsed.has(i)) st.tracks.push({ id: st.next++, x: b.x, y: b.y, vx: 0, vy: 0, box: b.box, miss: 0, age: 0, side: side(b), done: {} }); });
  }
  function cross(t, now) {
    const s = side(t); if (!s) return;
    if (t.side && s !== t.side && t.age >= 1) {
      const [ax, ay, bx, by] = S.line, L2 = (bx - ax) ** 2 + (by - ay) ** 2, u = ((t.x - ax) * (bx - ax) + (t.y - ay) * (by - ay)) / (L2 || 1);
      const dir = s < 0 ? 'ab' : 'ba'; // A is the positive side
      if (u > -.08 && u < 1.08 && !(now - (t.done[dir] || -1e9) < 2500)) { t.done[dir] = now; count(dir, now); t.flash = 8; }
    }
    t.side = s;
  }
  function count(dir, now) {
    st[dir]++; const m = minute(now); m[dir]++; if (navigator.vibrate) navigator.vibrate(25); stats();
  }
  function minute(now) {
    if (!st.t0) st.t0 = now;
    const k = Math.floor((now - st.t0) / 60000); while (st.mins.length <= k) st.mins.push({ ab: 0, ba: 0, cats: {} });
    return st.mins[k];
  }
  function stats() {
    $('#sAB').textContent = st.ab; $('#sBA').textContent = st.ba; $('#sTot').textContent = st.ab + st.ba;
    const span = st.t0 ? (performance.now() - st.t0) / 3.6e6 : 0;
    $('#sRate').textContent = span > 1 / 60 ? Math.round((st.ab + st.ba) / span) : '–';
    bars(); catsUI();
  }

  /* ---------- the picture ---------- */
  const cv = $('#view'), cx = cv.getContext('2d');
  function fit() { const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); if (cv.width !== Math.round(r.width * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); } const w = cv.width, h = cv.height, ar = W / H; let dw = w, dh = w / ar; if (dh > h) { dh = h; dw = h * ar; } return { d, x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh }; }
  function draw(src) {
    const f = fit(); cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height);
    if (src) cx.drawImage(src, f.x, f.y, f.w, f.h);
    if (S.showMask && st.mask) { const im = wx.createImageData(W, H); for (let i = 0; i < st.mask.length; i++) if (st.mask[i]) { im.data[i * 4] = 66; im.data[i * 4 + 1] = 245; im.data[i * 4 + 2] = 158; im.data[i * 4 + 3] = 140; } wx.putImageData(im, 0, 0); cx.drawImage(work, f.x, f.y, f.w, f.h); }
    for (const t of st.tracks) {
      if (t.miss || t.age < 1) continue; const [x0, y0, x1, y1] = t.box;
      cx.strokeStyle = t.flash > 0 ? '#ffe14d' : 'rgba(66,245,158,.9)'; cx.lineWidth = (t.flash > 0 ? 4 : 2) * f.d; if (t.flash > 0) t.flash--;
      cx.strokeRect(f.x + x0 * f.w, f.y + y0 * f.h, (x1 - x0) * f.w, (y1 - y0) * f.h);
    }
    const [ax, ay, bx, by] = S.line.map((v, i) => i % 2 ? f.y + v * f.h : f.x + v * f.w);
    cx.strokeStyle = '#ffe14d'; cx.lineWidth = 3 * f.d; cx.setLineDash([10 * f.d, 7 * f.d]); cx.beginPath(); cx.moveTo(ax, ay); cx.lineTo(bx, by); cx.stroke(); cx.setLineDash([]);
    cx.fillStyle = '#ffe14d'; for (const [x, y] of [[ax, ay], [bx, by]]) { cx.beginPath(); cx.arc(x, y, 11 * f.d, 0, 7); cx.fill(); }
    // which side is which
    const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = -(by - ay), ny = bx - ax, nl = Math.hypot(nx, ny) || 1;
    cx.font = `800 ${13 * f.d}px system-ui`; cx.textAlign = 'center'; cx.fillStyle = 'rgba(0,0,0,.6)';
    const lbl = (s, t) => { const x = mx + s * nx / nl * 40 * f.d, y = my + s * ny / nl * 40 * f.d; cx.fillStyle = 'rgba(0,0,0,.55)'; cx.beginPath(); cx.arc(x, y, 16 * f.d, 0, 7); cx.fill(); cx.fillStyle = '#ffe14d'; cx.fillText(t, x, y + 5 * f.d); };
    lbl(1, 'A'); lbl(-1, 'B');
  }
  // dragging the line's ends
  let drag = -1;
  const toImg = e => { const f = fit(), r = cv.getBoundingClientRect(), d = f.d; return [((e.clientX - r.left) * d - f.x) / f.w, ((e.clientY - r.top) * d - f.y) / f.h]; };
  cv.addEventListener('pointerdown', e => { const [x, y] = toImg(e); const L = S.line, d0 = Math.hypot(x - L[0], y - L[1]), d1 = Math.hypot(x - L[2], y - L[3]); drag = Math.min(d0, d1) < .12 ? (d0 < d1 ? 0 : 2) : -1; if (drag >= 0) cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (drag < 0) return; const [x, y] = toImg(e); S.line[drag] = Math.max(0, Math.min(1, x)); S.line[drag + 1] = Math.max(0, Math.min(1, y)); labels(); if (!st.on) draw(st.lastSrc); });
  cv.addEventListener('pointerup', () => { if (drag >= 0) { drag = -1; persist(); st.tracks.forEach(t => t.side = side(t)); } });
  function labels() {
    const [ax, ay, bx, by] = S.line, vert = Math.abs(by - ay) > Math.abs(bx - ax);
    $('#lAB').textContent = 'A to B'; $('#lBA').textContent = 'B to A';
    if (vert) { const aLeft = (by - ay) > 0; $('#lAB').textContent = aLeft ? 'left to right' : 'right to left'; $('#lBA').textContent = aLeft ? 'right to left' : 'left to right'; }
    else { const aTop = (bx - ax) < 0; $('#lAB').textContent = aTop ? 'down' : 'up'; $('#lBA').textContent = aTop ? 'up' : 'down'; }
  }

  /* ---------- per minute bars ---------- */
  const bc = $('#bars'), bx2 = bc.getContext('2d');
  function bars() {
    const d = Math.min(2, devicePixelRatio || 1), r = bc.getBoundingClientRect(); bc.width = Math.round(r.width * d); bc.height = Math.round(r.height * d);
    const w = bc.width, h = bc.height, list = st.mins.slice(-60); bx2.clearRect(0, 0, w, h); if (!list.length) return;
    const mx = Math.max(1, ...list.map(m => m.ab + m.ba)), bw = w / 60;
    list.forEach((m, i) => { const x = i * bw, ha = m.ab / mx * (h - 12 * d), hb = m.ba / mx * (h - 12 * d); bx2.fillStyle = '#42f59e'; bx2.fillRect(x + 1, h - ha, bw - 2, ha); bx2.fillStyle = '#ffe14d'; bx2.fillRect(x + 1, h - ha - hb, bw - 2, hb); });
    bx2.fillStyle = '#9aa3b8'; bx2.font = `${10 * d}px system-ui`; bx2.fillText(`per minute, last ${list.length} min · busiest ${mx}`, 2, 10 * d);
  }

  /* ---------- hand counts ---------- */
  const catList = () => S.cats.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6);
  function catsUI() {
    const box = $('#cats'); box.innerHTML = '';
    catList().forEach(c => { const b = el('button', '', `${esc(c)}<b>${st.cats[c] || 0}</b>`); b.onclick = () => { st.cats[c] = (st.cats[c] || 0) + 1; const m = minute(performance.now()); m.cats[c] = (m.cats[c] || 0) + 1; if (navigator.vibrate) navigator.vibrate(15); catsUI(); }; b.oncontextmenu = e => { e.preventDefault(); if (st.cats[c]) { st.cats[c]--; catsUI(); } }; box.appendChild(b); });
  }

  /* ---------- sources ---------- */
  function loop() {
    if (!st.on) return;
    const now = performance.now(), src = st.src;
    if (now - st.last > 66 && src && (src.videoWidth || src.width)) {
      st.last = now; const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
      if (st.demo) st.demo.tick(now);
      step(grey(src, sw, sh), now); draw(src); st.lastSrc = src;
      if (st.demo) $('#hint').textContent = `Demo street: ${st.demo.truth.ab + st.demo.truth.ba} really crossed (${st.demo.truth.ab} one way, ${st.demo.truth.ba} the other)`;
      if (!st.minT || now - st.minT > 5000) { st.minT = now; stats(); }
    }
    requestAnimationFrame(loop);
  }
  async function startCam() {
    if (st.on) return stop();
    try { st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 } }, audio: false }); }
    catch (e) { return toast('Tally needs the camera. Allow it in your browser settings.', 4500); }
    const v = $('#cam'); v.srcObject = st.stream; await v.play().catch(() => {});
    st.src = v; st.demo = null; begin(); toast('Keep the phone still. Tally learns the empty scene for a moment first.', 4000);
  }
  function begin() { st.on = true; st.bg = null; if (!st.t0) st.t0 = performance.now(); $('#btnCam').textContent = 'Stop'; $('#btnCam').classList.add('on'); $('#hint').textContent = 'Drag the yellow dots to move the counting line.'; Kit.wake(true); loop(); }
  function stop() { st.on = false; if (st.stream) st.stream.getTracks().forEach(t => t.stop()); st.stream = null; st.demo = null; $('#btnCam').textContent = 'Start counting'; $('#btnCam').classList.remove('on'); Kit.wake(false); stats(); }
  // a made-up street: grey road, shapes of different sizes and speeds, slow changes of light
  function demoStreet() {
    stop(); const c = el('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d');
    const things = [], truth = { ab: 0, ba: 0 }; let lastSpawn = 0, light = 0;
    const dm = { truth, tick(now) {
      if (now - lastSpawn > 500 + Math.random() * 1300) { lastSpawn = now; const right = Math.random() < .55, kind = Math.random(); things.push({ x: right ? -40 : 360, y: 70 + Math.random() * 120, v: (right ? 1 : -1) * (kind < .3 ? 6 + Math.random() * 3 : 2 + Math.random() * 2), w: kind < .3 ? 46 : kind < .7 ? 16 : 22, h: kind < .3 ? 24 : kind < .7 ? 38 : 20, c: `hsl(${Math.random() * 360},55%,${kind < .3 ? 68 : 18}%)`, crossed: false }); }
      light += (Math.random() - .5) * .6; light = Math.max(-8, Math.min(8, light));
      g.fillStyle = `rgb(${120 + light},${124 + light},${118 + light})`; g.fillRect(0, 0, 320, 240);
      g.fillStyle = `rgb(${90 + light},${92 + light},${96 + light})`; g.fillRect(0, 60, 320, 140);
      g.fillStyle = '#ddd'; for (let x = 0; x < 320; x += 40) g.fillRect(x + 8, 128, 22, 4);
      for (const t of things) { const was = t.x + t.w / 2; t.x += t.v; const now2 = t.x + t.w / 2; if (!t.crossed && (was - 160) * (now2 - 160) <= 0) { t.crossed = true; truth[t.v > 0 ? 'ab' : 'ba']++; } g.fillStyle = t.c; g.fillRect(t.x, t.y - t.h / 2, t.w, t.h); }
      for (let i = things.length - 1; i >= 0; i--) if (things[i].x < -80 || things[i].x > 400) things.splice(i, 1);
    } };
    S.line = [.5, .15, .5, .85]; labels(); st.src = c; st.demo = dm; dm.tick(0); begin();
    toast('A made-up street. The line counts what crosses it; the note below shows the true number.', 5000);
  }

  /* ---------- export, log, settings ---------- */
  function csv() {
    if (!st.mins.length) return toast('Nothing counted yet.');
    const cats = catList(), start = Date.now() - (performance.now() - st.t0);
    const rows = [['minute_start', $('#lAB').textContent, $('#lBA').textContent, 'total', ...cats]];
    st.mins.forEach((m, i) => { const t = new Date(start + i * 60000); rows.push([t.toISOString(), m.ab, m.ba, m.ab + m.ba, ...cats.map(c => m.cats[c] || 0)]); });
    Kit.share(new Blob([rows.map(r => r.map(x => /[,"\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : x).join(',')).join('\n')], { type: 'text/csv' }), `tally-${Kit.stamp()}.csv`, 'Tally counts');
  }
  function log() {
    P.open('Log', b => {
      if (!st.mins.length) return P.note(b, 'Counts per minute show here once Tally is running.');
      const cats = catList(), start = Date.now() - (performance.now() - st.t0), ul = el('ul', 'list');
      st.mins.slice().reverse().slice(0, 120).forEach((m, j) => { const i = st.mins.length - 1 - j; const t = new Date(start + i * 60000); const extra = cats.filter(c => m.cats[c]).map(c => `${esc(c)} ${m.cats[c]}`).join(', '); ul.appendChild(el('li', '', `<div><b>${t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b> · ${m.ab} ${esc($('#lAB').textContent)}, ${m.ba} ${esc($('#lBA').textContent)}${extra ? `<small>${extra}</small>` : ''}</div>`)); });
      b.appendChild(ul); P.button(b, 'Export spreadsheet', csv, 'go small');
    });
  }
  $('#btnLog').onclick = log; $('#btnCSV').onclick = csv;
  $('#btnReset').onclick = () => { if ((st.ab + st.ba) && !confirm('Clear all counts?')) return; Object.assign(st, { ab: 0, ba: 0, cats: {}, mins: [], t0: st.on ? performance.now() : null }); if (st.demo) Object.assign(st.demo.truth, { ab: 0, ba: 0 }); stats(); };
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'What are you counting?', 'size', [['small', 'Small or far'], ['medium', 'People, bikes'], ['large', 'Cars, close up']], 'Shapes smaller than this are ignored, so leaves and shadows don\'t count.');
    P.range(b, 'Sensitivity', 'sens', 12, 50, 1, v => v < 20 ? 'high' : v < 34 ? 'normal' : 'low', 'Lower it in rain or flickering light; raise it at dusk.');
    P.toggle(b, 'Show what moves', 'showMask', 'Colours the parts of the picture Tally sees as moving.');
    const s = el('div', 'set'); s.appendChild(el('div', 'lab', '<span>Tap buttons</span>')); const i = el('input'); i.type = 'text'; i.value = S.cats; i.oninput = () => { S.cats = i.value; persist(); catsUI(); }; s.appendChild(i); s.appendChild(el('div', 'help', 'Up to six, separated by commas. Tap to add one, long press to take one off.')); b.appendChild(s);
    P.grp(b, 'Tips');
    P.note(b, 'Prop the phone so it can\'t move: against a window, on a ledge, in a glass. Draw the line across the path things take, away from trees that sway. Two people walking together may count as one. Tally works best from above and to the side.');
  });
  $('#btnCam').onclick = startCam; $('#btnDemo').onclick = demoStreet;
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  labels(); catsUI(); draw(null); window.addEventListener('resize', () => { draw(st.lastSrc); bars(); });
  window.__tally = { st, S, step, side, demoStreet, grey, stop };
})();
