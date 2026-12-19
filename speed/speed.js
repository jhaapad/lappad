/* Speedtrap: two virtual lines on the camera image, a background model, motion in a thin strip at each line,
   and the time between a vehicle reaching line A and line B over a measured gap gives its speed. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { gap: 10, limit: 50, units: 'kmh', lineA: .3, lineB: .7, top: .35, bot: .75, sens: 0.22, beep: true, minSpeed: 8, maxSpeed: 160 };
  const store = Kit.store('speed.v1', D), S = store.set, persist = () => store.save();
  if (!store.data.log) store.data.log = [];
  const P = Kit.panel(S, persist);
  const view = $('#view'), vg = view.getContext('2d'), work = el('canvas'), wg = work.getContext('2d', { willReadFrequently: true });
  const st = { src: null, on: false, bg: null, W: 160, H: 90, lines: [{ on: false, t: [] }, { on: false, t: [] }], e: [0, 0], demo: null, last: null, stream: null };
  const conv = kmh => S.units === 'mph' ? kmh / 1.609 : kmh, U = () => S.units === 'mph' ? 'mph' : 'km/h';

  /* ---------- image processing ---------- */
  function frame(now) {
    const src = st.src, sw = src.videoWidth || src.width, sh = src.videoHeight || src.height; if (!sw) return;
    st.W = 200; st.H = Math.round(200 * sh / sw); work.width = st.W; work.height = st.H;
    wg.drawImage(src, 0, 0, st.W, st.H);
    const px = wg.getImageData(0, 0, st.W, st.H).data, n = st.W * st.H, g = new Float32Array(n);
    for (let i = 0; i < n; i++) g[i] = px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11;
    if (!st.bg || st.bg.length !== n) { st.bg = Float32Array.from(g); st.warm = 20; return; }
    const y0 = Math.floor(S.top * st.H), y1 = Math.ceil(S.bot * st.H), thr = 28;
    [S.lineA, S.lineB].forEach((lx, k) => {
      const cx = Math.round(lx * st.W); let hit = 0, tot = 0;
      for (let y = y0; y < y1; y++) for (let x = cx - 2; x <= cx + 2; x++) { if (x < 0 || x >= st.W) continue; tot++; if (Math.abs(g[y * st.W + x] - st.bg[y * st.W + x]) > thr) hit++; }
      const f = tot ? hit / tot : 0; st.e[k] = f;
      const L = st.lines[k];
      if (!L.on && f > S.sens && !st.warm) { L.on = true; L.t.push(now); cross(k, now); }
      else if (L.on && f < S.sens * .4) L.on = false;
    });
    // learn the empty road slowly, and not where something is moving
    for (let i = 0; i < n; i++) { const d = Math.abs(g[i] - st.bg[i]); st.bg[i] += (g[i] - st.bg[i]) * (d < thr ? 0.05 : 0.004); }
    if (st.warm) st.warm--;
    st.lastGrey = g;
  }
  function cross(k, t) {
    const o = 1 - k, other = st.lines[o], maxT = S.gap / (S.minSpeed / 3.6) * 1000, minT = S.gap / (S.maxSpeed / 3.6) * 1000;
    const i = other.t.findIndex(x => t - x > minT && t - x < maxT);
    st.lines.forEach(L => { L.t = L.t.filter(x => t - x < maxT); });
    if (i < 0) return;
    const t0 = other.t.splice(i, 1)[0]; st.lines[k].t.pop();
    const kmh = S.gap / ((t - t0) / 1000) * 3.6, dir = k === 1 ? (S.lineA < S.lineB ? 'right' : 'left') : (S.lineA < S.lineB ? 'left' : 'right');
    record(kmh, dir);
  }
  function record(kmh, dir) {
    const shot = snapshot(), e = { t: Date.now(), kmh: +kmh.toFixed(1), dir, img: shot, demo: !!st.demo };
    store.data.log.push(e); if (store.data.log.length > 500) store.data.log.shift();
    store.data.log.filter(x => x.img).slice(0, -120).forEach(x => { x.img = null; });
    persist(); st.last = { e, at: performance.now() };
    if (kmh > S.limit && S.beep) beep();
    stats();
  }
  function snapshot() { try { const c = el('canvas'); c.width = 160; c.height = 90; c.getContext('2d').drawImage(st.src, 0, 0, 160, 90); return c.toDataURL('image/jpeg', .6); } catch (e) { return null; } }
  let ac = null;
  function beep() { try { ac = ac || new AudioContext(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.2, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .25); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + .3); } catch (e) {} }

  /* ---------- numbers ---------- */
  function pct(a, p) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); }
  function stats() {
    const L = store.data.log.filter(x => !!x.demo === !!st.demo || !st.on), sp = L.map(x => x.kmh);
    $('#sCount').textContent = sp.length;
    const p85 = pct(sp, .85); $('#s85').textContent = p85 == null ? '–' : Math.round(conv(p85));
    $('#sOver').textContent = sp.length ? Math.round(sp.filter(x => x > S.limit).length / sp.length * 100) + '%' : '–';
    $('#sOverL').textContent = `over ${Math.round(conv(S.limit))} ${U()}`;
    const last = store.data.log[store.data.log.length - 1];
    $('#sLast').textContent = last ? Math.round(conv(last.kmh)) : '–'; $('#sLastL').textContent = last ? `last car, ${U()}` : 'last car';
    $('#btnDist').textContent = `Gap: ${S.gap} m`;
  }

  /* ---------- drawing and dragging ---------- */
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), r = view.getBoundingClientRect();
    if (view.width !== Math.round(r.width * d) || view.height !== Math.round(r.height * d)) { view.width = Math.round(r.width * d); view.height = Math.round(r.height * d); }
    const W = view.width, H = view.height; vg.fillStyle = '#000'; vg.fillRect(0, 0, W, H);
    const src = st.src; let box = { x: 0, y: 0, w: W, h: H };
    if (src && (src.videoWidth || src.width)) { const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, k = Math.min(W / sw, H / sh); box = { x: (W - sw * k) / 2, y: (H - sh * k) / 2, w: sw * k, h: sh * k }; vg.drawImage(src, box.x, box.y, box.w, box.h); }
    st.box = box;
    vg.fillStyle = 'rgba(0,0,0,.35)'; vg.fillRect(box.x, box.y, box.w, S.top * box.h); vg.fillRect(box.x, box.y + S.bot * box.h, box.w, (1 - S.bot) * box.h);
    vg.strokeStyle = 'rgba(255,255,255,.5)'; vg.setLineDash([6 * d, 6 * d]); [S.top, S.bot].forEach(y => { vg.beginPath(); vg.moveTo(box.x, box.y + y * box.h); vg.lineTo(box.x + box.w, box.y + y * box.h); vg.stroke(); }); vg.setLineDash([]);
    [[S.lineA, 'A'], [S.lineB, 'B']].forEach(([x, l], k) => {
      const X = box.x + x * box.w, on = st.lines[k].on;
      vg.strokeStyle = on ? '#ff4757' : '#ffa502'; vg.lineWidth = 3 * d; vg.beginPath(); vg.moveTo(X, box.y + S.top * box.h - 14 * d); vg.lineTo(X, box.y + S.bot * box.h + 14 * d); vg.stroke();
      vg.fillStyle = on ? '#ff4757' : '#ffa502'; vg.beginPath(); vg.arc(X, box.y + S.top * box.h - 22 * d, 12 * d, 0, 7); vg.fill(); vg.fillStyle = '#000'; vg.font = `bold ${13 * d}px system-ui`; vg.textAlign = 'center'; vg.textBaseline = 'middle'; vg.fillText(l, X, box.y + S.top * box.h - 22 * d);
      vg.fillStyle = 'rgba(255,255,255,.8)'; vg.fillRect(X - 3 * d, box.y + S.bot * box.h + 18 * d, 6 * d, -Math.min(1, st.e[k] / S.sens) * 30 * d);
    });
    const ax = box.x + Math.min(S.lineA, S.lineB) * box.w, bx = box.x + Math.max(S.lineA, S.lineB) * box.w, my = box.y + S.bot * box.h + 30 * d;
    vg.strokeStyle = '#fff'; vg.lineWidth = d; vg.beginPath(); vg.moveTo(ax, my); vg.lineTo(bx, my); vg.stroke(); vg.fillStyle = '#fff'; vg.font = `${12 * d}px system-ui`; vg.fillText(`${S.gap} m`, (ax + bx) / 2, my + 10 * d);
    if (st.last && performance.now() - st.last.at < 2500) {
      const v = conv(st.last.e.kmh), over = st.last.e.kmh > S.limit;
      vg.fillStyle = over ? 'rgba(255,71,87,.9)' : 'rgba(20,20,20,.85)'; vg.beginPath(); vg.roundRect ? vg.roundRect(W / 2 - 90 * d, 14 * d, 180 * d, 64 * d, 16 * d) : vg.rect(W / 2 - 90 * d, 14 * d, 180 * d, 64 * d); vg.fill();
      vg.fillStyle = '#fff'; vg.font = `900 ${36 * d}px system-ui`; vg.fillText(`${Math.round(v)} ${U()}`, W / 2, 40 * d); vg.font = `${12 * d}px system-ui`; vg.fillText(st.last.e.dir === 'right' ? 'going right →' : '← going left', W / 2, 66 * d);
    }
  }
  let drag = null;
  view.addEventListener('pointerdown', e => {
    const d = Math.min(2, devicePixelRatio || 1), r = view.getBoundingClientRect(), x = (e.clientX - r.left) * d, y = (e.clientY - r.top) * d, b = st.box; if (!b) return;
    const fx = (x - b.x) / b.w, fy = (y - b.y) / b.h, tol = 24 * d / b.w, toly = 24 * d / b.h;
    if (Math.abs(fx - S.lineA) < tol) drag = 'lineA'; else if (Math.abs(fx - S.lineB) < tol) drag = 'lineB'; else if (Math.abs(fy - S.top) < toly) drag = 'top'; else if (Math.abs(fy - S.bot) < toly) drag = 'bot'; else drag = null;
    if (drag) view.setPointerCapture(e.pointerId);
  });
  view.addEventListener('pointermove', e => {
    if (!drag) return; const d = Math.min(2, devicePixelRatio || 1), r = view.getBoundingClientRect(), b = st.box;
    const fx = Math.max(.02, Math.min(.98, ((e.clientX - r.left) * d - b.x) / b.w)), fy = Math.max(.02, Math.min(.98, ((e.clientY - r.top) * d - b.y) / b.h));
    if (drag === 'top') S.top = Math.min(fy, S.bot - .08); else if (drag === 'bot') S.bot = Math.max(fy, S.top + .08); else S[drag] = fx;
    st.bg = null; if (!st.on) draw();
  });
  view.addEventListener('pointerup', () => { if (drag) { persist(); drag = null; } });

  /* ---------- camera and demo ---------- */
  function loop() {
    if (!st.on) return;
    const v = st.src;
    const run = (now, meta) => { if (!st.on) return; const t = meta && meta.mediaTime != null ? meta.mediaTime * 1000 : now; if (st.demo) st.demo.tick(now); frame(t); draw(); next(); };
    const next = () => { if (v.requestVideoFrameCallback && !st.demo) v.requestVideoFrameCallback(run); else requestAnimationFrame(t => run(t)); };
    next();
  }
  async function startCam() {
    if (st.on) return stop();
    try { st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, frameRate: { ideal: 60 } }, audio: false }); }
    catch (e) { toast('The camera could not start. Try the demo street.'); return; }
    const v = $('#cam'); v.srcObject = st.stream; await v.play(); st.src = v; st.demo = null; begin();
    toast('Keep the phone still. The first second teaches it what the empty road looks like.', 4000);
  }
  function begin() { st.on = true; st.bg = null; st.lines.forEach(L => { L.t = []; L.on = false; }); $('#btnCam').textContent = 'Stop'; $('#btnCam').classList.add('on'); Kit.wake(true); $('#hint').textContent = st.demo ? '' : 'Timing. Cars show their speed as they pass line B.'; loop(); stats(); }
  function stop() { st.on = false; if (st.stream) st.stream.getTracks().forEach(t => t.stop()); st.stream = null; st.demo = null; $('#btnCam').textContent = 'Start timing'; $('#btnCam').classList.remove('on'); Kit.wake(false); $('#hint').textContent = ''; stats(); draw(); }
  function demoStreet() {
    if (st.on) stop();
    const c = el('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'), ppm = 20; // 20 px a metre, lines 10 m apart
    S.lineA = .3; S.lineB = .6125; S.gap = 10; S.top = .42; S.bot = .78;
    let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const cars = [], truth = [], cols = ['#e63946', '#f1faee', '#457b9d', '#ffb703', '#2a9d8f', '#8d99ae'];
    let t0 = null, nextAt = 0;
    const dm = {
      truth,
      tick(now) {
        if (t0 == null) t0 = now; const t = (now - t0) / 1000;
        if (t > nextAt) { const dir = r() < .5 ? 1 : -1, kmh = 25 + r() * 50; cars.push({ dir, kmh, x: dir > 0 ? -100 : 740, lane: dir > 0 ? 220 : 175, col: cols[Math.floor(r() * cols.length)], len: (4 + r() * 1.2) * ppm, born: t }); truth.push(Math.round(kmh)); nextAt = t + 2.2 + r() * 2.5; }
        g.fillStyle = '#5c8a4a'; g.fillRect(0, 0, 640, 360); g.fillStyle = '#3b3b3b'; g.fillRect(0, 150, 640, 120); g.fillStyle = '#ddd'; for (let x = 0; x < 640; x += 40) g.fillRect(x, 208, 22, 3);
        g.fillStyle = '#7a6a55'; g.fillRect(0, 270, 640, 20);
        for (const car of cars) { car.x = (car.dir > 0 ? -100 : 740) + car.dir * (car.kmh / 3.6) * ppm * (t - car.born); g.fillStyle = car.col; const x = car.dir > 0 ? car.x : car.x - car.len; g.fillRect(x, car.lane, car.len, 34); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x + car.len * .25, car.lane + 4, car.len * .5, 10); }
        for (let i = cars.length - 1; i >= 0; i--) if (cars[i].x < -200 || cars[i].x > 860) cars.splice(i, 1);
      },
    };
    st.src = c; st.demo = dm; dm.tick(0); begin(); toast('A drawn street: lines 10 m apart, cars at random speeds.');
  }
  $('#btnCam').onclick = startCam; $('#btnDemo').onclick = demoStreet;
  $('#btnDist').onclick = () => {
    P.open('Distance between the lines', b => {
      P.range(b, 'Gap', 'gap', 3, 60, .5, v => v + ' m', 'Measure it on the road: pace it out (one long stride is about 1 m), count pavement slabs, or use two lamp posts.', () => { stats(); draw(); });
      P.note(b, 'The lines must sit on the same side of the road as the cars, and the phone should look straight across. A car is roughly 4 to 4.8 m long, which helps you check the gap by eye.');
    });
  };

  /* ---------- log ---------- */
  $('#btnLog').onclick = () => P.open('Timed cars', b => {
    const L = store.data.log.slice().reverse(), sp = L.map(x => x.kmh);
    if (!L.length) { P.note(b, 'No cars timed yet.'); return; }
    const avg = sp.reduce((a, x) => a + x, 0) / sp.length, p85 = pct(sp, .85), mx = Math.max(...sp);
    P.note(b, `${L.length} cars. Average ${Math.round(conv(avg))} ${U()}, 85% under ${Math.round(conv(p85))}, fastest ${Math.round(conv(mx))}. ${Math.round(sp.filter(x => x > S.limit).length / sp.length * 100)}% were over ${Math.round(conv(S.limit))} ${U()}.`);
    const bins = new Array(10).fill(0), top = Math.max(80, Math.ceil(mx / 10) * 10), w = top / 10; sp.forEach(x => bins[Math.min(9, Math.floor(x / w))]++);
    const h = el('div', 'hist'); const bm = Math.max(...bins); bins.forEach((c, i) => { const d = el('div', (i + 1) * w > S.limit ? 'o' : ''); d.style.height = (c / bm * 100) + '%'; d.innerHTML = `<small>${Math.round(conv(i * w))}</small>`; h.appendChild(d); }); b.appendChild(h);
    b.appendChild(el('div', '', '<br>'));
    const ul = el('ul', 'list'); b.appendChild(ul);
    L.slice(0, 80).forEach(x => { const li = el('li'); li.innerHTML = `${x.img ? `<img class="thumb" src="${x.img}" alt="">` : '<span class="thumb"></span>'}<div><span class="${x.kmh > S.limit ? 'over' : ''}">${Math.round(conv(x.kmh))} ${U()}</span> going ${x.dir}<small>${Kit.when(x.t)}${x.demo ? ' · demo' : ''}</small></div>`; ul.appendChild(li); });
    const rb = el('div', 'rowbtns'); b.appendChild(rb);
    P.button(rb, 'Save CSV', () => { const rows = ['time,speed_kmh,speed_mph,direction,gap_m,limit_kmh,demo', ...store.data.log.map(x => `${new Date(x.t).toISOString()},${x.kmh},${(x.kmh / 1.609).toFixed(1)},${x.dir},${S.gap},${S.limit},${x.demo ? 1 : 0}`)]; Kit.download(new Blob([rows.join('\n')], { type: 'text/csv' }), `speedtrap-${Kit.stamp()}.csv`); });
    P.button(rb, 'Clear the log', () => { if (!confirm('Delete every timed car?')) return; store.data.log = []; persist(); stats(); P.close(); });
  });
  $('#btnSet').onclick = () => P.open('Speedtrap', b => {
    P.opts(b, 'Units', 'units', [['kmh', 'km/h'], ['mph', 'mph']], '', stats);
    P.range(b, 'Speed limit', 'limit', 10, 130, 5, v => `${Math.round(conv(v))} ${U()}`, 'Cars over this beep and count as speeding.', stats);
    P.toggle(b, 'Beep for speeders', 'beep');
    P.range(b, 'Sensitivity', 'sens', .08, .5, .01, v => v < .16 ? 'catches small things' : v > .3 ? 'only big vehicles' : 'normal', 'How much of the strip at a line must change to count as a vehicle.');
    P.note(b, 'Accuracy: one camera frame is about 1/30 of a second, so with a 10 m gap a car at 50 km/h reads within about ±3 km/h. Double the gap to halve the error. People and bikes can be timed too, but shadows and headlights at night can cause false readings.');
  });
  addEventListener('resize', draw);
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  stats(); draw();
  window.__speed = { S, st, demoStreet, stop, record, pct, stats };
})();
