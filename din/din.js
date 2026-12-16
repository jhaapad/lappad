/* Din: a walk painted by how loud each stretch was. Only loudness numbers are kept, never sound. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = {
    map: 'dark', lineW: 7, palette: 'heat', smooth: 1, follow: true, showMarks: true, span: 'fixed',
    filter: 'flat', speed: 'fast', floor: -80, ceil: -15, cal: null,
    step: 10, acc: 40, wake: true, buzz: false, loudAt: 80, units: 'km'
  };
  const store = Kit.store('din.v1', D), S = store.set;
  if (!store.data.walks) store.data.walks = [];
  const persist = () => store.save();
  const P = Kit.panel(S, persist);

  /* ---------- colour ---------- */
  const PALS = {
    heat: ['Heat', ['#2f6bff', '#22c7a9', '#b8e04a', '#ffc23d', '#ff6a3d', '#ff2d55']],
    neon: ['Neon', ['#3b2a8f', '#6a3dff', '#c23dff', '#ff3dbb', '#ff8ad8', '#ffffff']],
    ocean: ['Sea to fire', ['#0d4f8b', '#1aa3c9', '#9ee6e0', '#ffe6a6', '#ff9a52', '#d7263d']],
    safe: ['Colour-blind safe', ['#440154', '#3b528b', '#21918c', '#5ec962', '#c7e020', '#fde725']],
    mono: ['Grey', ['#3a3a44', '#62626e', '#8d8d99', '#b7b7c2', '#dedee6', '#ffffff']]
  };
  function hex(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
  function colAt(t) {
    const st = PALS[S.palette][1], x = Math.max(0, Math.min(1, t)) * (st.length - 1), i = Math.min(st.length - 2, Math.floor(x)), f = x - i;
    const a = hex(st[i]), b = hex(st[i + 1]);
    return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',')})`;
  }
  /* ---------- levels ---------- */
  // v is always the microphone level in dB relative to full scale (dBFS); everything shown is worked out from it,
  // so recalibrating later recolours old walks too.
  const calibrated = () => typeof S.cal === 'number';
  const BANDS = [['Quiet', 0], ['Calm', .2], ['Busy', .4], ['Loud', .6], ['Very loud', .8]];
  const CAL_BANDS = [45, 55, 65, 75];
  let spanLo = null, spanHi = null; // set when colours span one walk
  function pos(v) {
    if (S.span === 'walk' && spanLo != null && spanHi - spanLo > 3) return (v - spanLo) / (spanHi - spanLo);
    if (calibrated()) return (v + S.cal - 35) / 55; // 35 dB to 90 dB across the scale
    return (v - S.floor) / (S.ceil - S.floor);
  }
  function show(v) {
    if (v == null || !isFinite(v)) return { num: '–', unit: calibrated() ? 'dB' : 'level', band: '', t: 0 };
    const t = pos(v);
    if (calibrated()) {
      const db = v + S.cal; let bi = 0; while (bi < 4 && db >= CAL_BANDS[bi]) bi++;
      return { num: String(Math.round(db)), unit: 'dB, calibrated', band: BANDS[bi][0], t, db };
    }
    const score = Math.round(Math.max(0, Math.min(100, ((v - S.floor) / (S.ceil - S.floor)) * 100)));
    let bi = 0; while (bi < 4 && score / 100 >= BANDS[bi + 1][1]) bi++;
    return { num: String(score), unit: 'level, 0 to 100', band: BANDS[bi][0], t };
  }
  const fmtV = v => { const s = show(v); return s.num === '–' ? '–' : s.num + (calibrated() ? ' dB' : ''); };
  const eAvg = arr => { const xs = arr.filter(x => isFinite(x)); if (!xs.length) return null; return 10 * Math.log10(xs.reduce((a, x) => a + Math.pow(10, x / 10), 0) / xs.length); };

  /* ---------- map ---------- */
  const FALLBACK = [41.3917, 2.1649];
  const map = L.map('map', { zoomControl: false, attributionControl: true }).setView(FALLBACK, 15);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  const lineLayer = L.layerGroup().addTo(map), markLayer = L.layerGroup().addTo(map);
  let meDot = null;
  function applyLook() { document.body.classList.toggle('dark', S.map === 'dark'); document.body.classList.toggle('muted', S.map === 'muted'); }
  applyLook();

  /* ---------- state ---------- */
  const st = {
    mode: 'idle', // idle | listen | walk | demo | view
    pts: [], marks: [], t0: 0, dist: 0, seg: { e: 0, n: 0, pk: -200 }, live: null, liveSlow: null,
    hist: [], watch: null, lastFix: null, loudOn: false, viewing: null, demoT: null, pausedAt: 0
  };
  const units = () => S.units === 'mi';
  const fmtDist = m => units() ? (m < 1609 ? Math.round(m * 3.281) + ' ft' : (m / 1609.34).toFixed(2) + ' mi') : (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2) + ' km');
  function hav(a, b) { const R = 6371e3, r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }

  /* ---------- microphone ---------- */
  let ac = null, stream = null, an = null, buf = null, chain = [], src = null, meterTimer = null;
  async function openMic() {
    if (ac) return true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      toast(e && e.name === 'NotAllowedError' ? 'Din needs the microphone to hear how loud it is. Allow it in your browser settings.' : 'No microphone found on this device.', 5000);
      return false;
    }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') try { await ac.resume(); } catch (e) {}
    src = ac.createMediaStreamSource(stream);
    an = ac.createAnalyser(); an.fftSize = 2048; buf = new Float32Array(an.fftSize);
    { const mute = ac.createGain(); mute.gain.value = 0; an.connect(mute); mute.connect(ac.destination); } // some browsers only run nodes that lead to the speaker
    buildChain();
    meterTimer = setInterval(meter, 100);
    return true;
  }
  function buildChain() {
    if (!ac) return;
    try { src.disconnect(); chain.forEach(n => n.disconnect()); } catch (e) {}
    const f = (type, freq, q) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.Q.value = q || .707; return n; };
    chain = ({ ear: [f('highpass', 200), f('highpass', 200), f('lowpass', 12000)], voice: [f('highpass', 300), f('lowpass', 3400)], rumble: [f('lowpass', 500), f('highpass', 30)] })[S.filter] || [];
    let prev = src; chain.forEach(n => { prev.connect(n); prev = n; }); prev.connect(an);
  }
  function closeMic() {
    clearInterval(meterTimer); meterTimer = null;
    try { stream && stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    try { ac && ac.close(); } catch (e) {}
    ac = stream = an = src = null; chain = [];
  }
  function readDb() {
    an.getFloatTimeDomainData(buf);
    let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    return Math.max(-110, 10 * Math.log10(s / buf.length + 1e-12));
  }
  function meter() { if (st.mode === 'demo') return; if (an) feed(readDb()); }
  // one loudness reading, every tenth of a second
  function feed(v) {
    const e = Math.pow(10, v / 10), k = S.speed === 'slow' ? .1 : .55;
    st.liveE = st.liveE == null ? e : st.liveE + (e - st.liveE) * k;
    st.live = 10 * Math.log10(st.liveE);
    st.hist.push(st.live); if (st.hist.length > 600) st.hist.shift();
    if (st.mode === 'walk' || st.mode === 'demo') { st.seg.e += e; st.seg.n++; st.seg.pk = Math.max(st.seg.pk, v); }
    loudCheck();
    drawMeter();
  }
  function loudCheck() {
    if (!S.buzz || !(st.mode === 'walk' || st.mode === 'demo')) return;
    const s = show(st.live), hot = calibrated() ? s.db >= S.loudAt : (+s.num >= S.loudAt);
    if (hot && !st.loudOn) { st.loudOn = true; try { navigator.vibrate && navigator.vibrate([80, 60, 80]); } catch (e) {} }
    if (!hot) st.loudOn = false;
  }

  /* ---------- live meter ---------- */
  const spark = $('#spark'), sx = spark.getContext('2d');
  let lastDraw = 0;
  function drawMeter() {
    const now = performance.now(); if (now - lastDraw < 90) return; lastDraw = now;
    const s = show(st.live);
    $('#mNum').textContent = s.num; $('#mNum').style.color = s.num === '–' ? '' : colAt(s.t);
    $('#mUnit').textContent = s.unit;
    $('#mBand').textContent = st.mode === 'idle' ? 'Not listening' : s.band + (st.mode === 'listen' ? ' · listening only' : '') + (st.mode === 'demo' ? ' · demo' : '');
    const r = spark.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (spark.width !== Math.round(r.width * dpr)) { spark.width = Math.round(r.width * dpr); spark.height = Math.round(r.height * dpr); }
    const w = spark.width, h = spark.height; sx.clearRect(0, 0, w, h);
    const n = st.hist.length; if (!n) return;
    const bw = w / 600;
    for (let i = 0; i < n; i++) {
      const t = Math.max(0, Math.min(1, pos(st.hist[i])));
      sx.fillStyle = colAt(t); const bh = Math.max(1, t * h);
      sx.fillRect(w - (n - i) * bw, h - bh, Math.ceil(bw), bh);
    }
  }
  function legend() {
    const L2 = $('#legend'); L2.innerHTML = '';
    const names = calibrated() ? ['<45 dB', '45–55', '55–65', '65–75', '75+ dB'] : BANDS.map(b => b[0]);
    names.forEach((t, i) => { const s = el('span', '', esc(t)); s.style.background = colAt((i + .5) / 5); L2.appendChild(s); });
  }

  /* ---------- the walk ---------- */
  function resetWalk() {
    st.pts = []; st.marks = []; st.dist = 0; st.seg = { e: 0, n: 0, pk: -200 }; st.t0 = Date.now(); st.viewing = null; spanLo = spanHi = null;
    lineLayer.clearLayers(); markLayer.clearLayers(); stats();
  }
  function addPoint(la, ln, t, opts) {
    opts = opts || {};
    const prev = st.pts[st.pts.length - 1];
    let v = null, pk = null;
    if (st.seg.n) { v = 10 * Math.log10(st.seg.e / st.seg.n); pk = st.seg.pk; }
    st.seg = { e: 0, n: 0, pk: -200 };
    const p = { la, ln, t, v, pk, gap: !!opts.gap || (prev && t - prev.t > 45000) || v == null };
    if (prev) st.dist += hav([prev.la, prev.ln], [la, ln]);
    st.pts.push(p);
    if (prev) drawSeg(prev, p, st.pts.length - 1);
    stats();
  }
  function segVal(i) {
    const pts = st.pts, k = S.smooth, xs = [];
    for (let j = Math.max(1, i - k); j <= Math.min(pts.length - 1, i + k); j++) if (!pts[j].gap && pts[j].v != null) xs.push(pts[j].v);
    return pts[i].v == null ? null : eAvg(xs);
  }
  function drawSeg(a, b, i) {
    const v = b.gap ? null : segVal(i);
    const line = L.polyline([[a.la, a.ln], [b.la, b.ln]], v == null
      ? { color: '#888', weight: Math.max(2, S.lineW * .45), dashArray: '4 8', opacity: .8 }
      : { color: colAt(pos(v)), weight: S.lineW, opacity: .95, lineCap: 'round' });
    line.on('click', () => popSeg(b, i, line));
    line.addTo(lineLayer);
  }
  function popSeg(b, i, line) {
    const v = segVal(i), s = show(v);
    const html = v == null ? '<div class="dinpop"><b>No reading here</b><br>The microphone or location paused, perhaps while the screen was off.</div>'
      : `<div class="dinpop"><b>${esc(s.num)}${calibrated() ? ' dB' : ''}</b> · ${esc(s.band)}<br>Loudest moment ${esc(fmtV(b.pk))}<br>${esc(new Date(b.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</div>`;
    line.bindPopup(html).openPopup([b.la, b.ln]);
  }
  function redraw() {
    lineLayer.clearLayers();
    for (let i = 1; i < st.pts.length; i++) drawSeg(st.pts[i - 1], st.pts[i], i);
    markLayer.clearLayers(); if (S.showMarks) st.marks.forEach(drawMark);
  }
  function drawMark(m) {
    const c = L.circleMarker([m.la, m.ln], { radius: 8, color: '#fff', weight: 2, fillColor: m.v == null ? '#888' : colAt(pos(m.v)), fillOpacity: 1 });
    c.bindTooltip(esc(m.tag) + (m.v != null ? ' · ' + esc(fmtV(m.v)) : ''), { direction: 'top', offset: [0, -8] });
    c.addTo(markLayer);
  }
  function stats() {
    const pts = st.pts.filter(p => !p.gap && p.v != null);
    $('#sDist').textContent = fmtDist(st.dist);
    const secs = st.mode === 'view' && st.viewing ? st.viewing.secs : (st.mode === 'walk' || st.mode === 'demo') ? ((st.mode === 'demo' ? st.demoNow : Date.now()) - st.t0) / 1000 : (st.lastSecs || 0);
    $('#sTime').textContent = Kit.clock(secs);
    $('#sAvg').textContent = pts.length ? fmtV(eAvg(pts.map(p => p.v))) : '–';
    $('#sMax').textContent = pts.length ? fmtV(Math.max(...pts.map(p => p.v))) : '–';
    $('#btnSum').disabled = st.pts.length < 2;
  }
  setInterval(() => { if (st.mode === 'walk') stats(); }, 1000);

  /* ---------- location ---------- */
  function startGps() {
    if (!navigator.geolocation) { toast('This browser has no location, so Din can only listen.', 5000); return false; }
    st.watch = navigator.geolocation.watchPosition(onFix, err => {
      if (err.code === 1) { status('<b>Location is off.</b> Din is listening, but can\'t draw your route.'); toast('Allow location for this site to draw the walk on the map.', 5000); }
      else status('<b>Looking for GPS…</b> Step outside for a better signal.');
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    return true;
  }
  function stopGps() { if (st.watch != null) navigator.geolocation.clearWatch(st.watch); st.watch = null; }
  function onFix(pos2) {
    const c = pos2.coords, here = [c.latitude, c.longitude], t = pos2.timestamp || Date.now();
    showMe(here, c.accuracy);
    if (st.mode !== 'walk') return;
    if (c.accuracy > S.acc) { status(`<b>Weak GPS</b> (±${Math.round(c.accuracy)} m). Waiting for a better fix.`); return; }
    status('');
    const prev = st.pts[st.pts.length - 1];
    if (!prev) { addPoint(here[0], here[1], t); map.setView(here, Math.max(map.getZoom(), 17)); return; }
    const d = hav([prev.la, prev.ln], here);
    if (d >= S.step || (t - prev.t > 20000 && d >= 3)) addPoint(here[0], here[1], t);
    if (S.follow) map.panTo(here, { animate: true });
  }
  function showMe(ll, acc) {
    if (!meDot) meDot = L.circleMarker(ll, { radius: 7, color: '#fff', weight: 3, fillColor: '#3d8bff', fillOpacity: 1, interactive: false }).addTo(map);
    else meDot.setLatLng(ll);
  }
  function status(h) { $('#status').innerHTML = h; }
  $('#btnLocate').onclick = () => {
    if (!navigator.geolocation) return toast('This browser has no location.');
    navigator.geolocation.getCurrentPosition(p => { const ll = [p.coords.latitude, p.coords.longitude]; showMe(ll); map.setView(ll, 17); }, () => toast('Location is off for this site.'), { enableHighAccuracy: true, timeout: 15000 });
  };

  /* ---------- start and stop ---------- */
  async function startWalk() {
    $('#start').hidden = true;
    if (st.mode === 'demo') stopDemo(true);
    if (!(await openMic())) return;
    resetWalk(); st.mode = 'walk'; startGps();
    if (S.wake) Kit.wake(true);
    status('<b>Looking for GPS…</b>');
    ui();
  }
  async function listenOnly() {
    $('#start').hidden = true;
    if (!(await openMic())) return;
    if (st.mode === 'idle' || st.mode === 'view') st.mode = 'listen';
    ui();
  }
  function stopWalk() {
    const was = st.mode;
    if (was === 'demo') { stopDemo(); return; }
    st.lastSecs = (Date.now() - st.t0) / 1000;
    stopGps(); Kit.wake(false);
    if (st.seg.n && st.pts.length) { const p = st.pts[st.pts.length - 1]; addPoint(p.la, p.ln, Date.now()); }
    st.mode = 'listen'; status('');
    if (st.pts.length >= 2) { saveWalk(); summary(); }
    else toast('That walk was too short to draw. Walk at least a few dozen metres.', 4500);
    ui();
  }
  function ui() {
    const going = st.mode === 'walk' || st.mode === 'demo';
    $('#btnGo').textContent = going ? 'Stop' : 'Start a walk';
    $('#btnGo').classList.toggle('on', going);
    $('#btnMark').disabled = !going;
    stats(); drawMeter();
  }
  $('#btnGo').onclick = () => (st.mode === 'walk' || st.mode === 'demo') ? stopWalk() : startWalk();
  $('#btnStartWalk').onclick = startWalk;
  $('#btnListen').onclick = listenOnly;
  $('#btnDemo').onclick = startDemo;
  document.addEventListener('visibilitychange', () => {
    if (st.mode !== 'walk') return;
    if (document.hidden) st.pausedAt = Date.now();
    else if (st.pausedAt && Date.now() - st.pausedAt > 5000) { toast('Din paused while the screen was off. That part shows as a grey dashed line.', 5000); st.pausedAt = 0; if (ac && ac.state === 'suspended') ac.resume(); }
  });

  /* ---------- marks ---------- */
  const TAGS = ['Traffic', 'Horns', 'Building work', 'Music', 'People', 'Birds', 'Water', 'Quiet spot', 'Other'];
  $('#btnMark').onclick = () => {
    const t = $('#tags'); t.innerHTML = '';
    TAGS.forEach(x => { const b = el('button', 'chip', esc(x)); b.onclick = () => addMark(x); t.appendChild(b); });
    const c = el('button', 'chip', 'Cancel'); c.onclick = () => $('#tagbar').hidden = true; t.appendChild(c);
    $('#tagbar').hidden = false;
  };
  function addMark(tag) {
    $('#tagbar').hidden = true;
    const p = st.pts[st.pts.length - 1] || (meDot && { la: meDot.getLatLng().lat, ln: meDot.getLatLng().lng });
    if (!p) return toast('Din needs a GPS fix before it can mark a spot.');
    const m = { la: p.la, ln: p.ln, t: st.mode === 'demo' ? st.demoNow : Date.now(), v: st.live, tag };
    st.marks.push(m); if (S.showMarks) drawMark(m);
    toast(`Marked ${tag.toLowerCase()} at ${fmtV(st.live)}.`);
  }

  /* ---------- demo walk ---------- */
  // A made-up loop around wherever the map is: a busy road on one side, a park on the other, and a few horns.
  function startDemo() {
    $('#start').hidden = true;
    if (st.mode === 'walk') stopWalk();
    resetWalk(); st.mode = 'demo';
    const c = map.getCenter(), mLat = 1 / 111320, mLng = 1 / (111320 * Math.cos(c.lat * Math.PI / 180));
    const corners = [[-250, -180], [250, -180], [250, 180], [-250, 180], [-250, -180]];
    const path = []; for (let i = 1; i < corners.length; i++) { const a = corners[i - 1], b = corners[i], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12); for (let k = 0; k < n; k++) path.push([a[0] + (b[0] - a[0]) * k / n + Math.sin(k) * 2, a[1] + (b[1] - a[1]) * k / n]); }
    st.demo = { path, i: 0, mLat, mLng, c: [c.lat, c.lng], horn: 0 };
    st.t0 = st.demoNow = Date.now();
    map.setView([c.lat - 180 * mLat * .1, c.lng], 16);
    st.demoT = setInterval(demoTick, 60);
    ui(); toast('Demo walk: a busy road along the bottom, a quiet park along the top, with a few horns.', 5000);
  }
  function demoTick() {
    const d = st.demo, p = d.path[d.i];
    // each tick is a second of make-believe walking at about 1.4 m/s, sampled 10 times
    for (let k = 0; k < 10; k++) {
      let base = p[1] < -150 ? -32 : p[1] > 150 ? -73 : p[0] > 220 ? -44 : -58;
      if (Math.random() < .004) d.horn = 12;
      const v = base + (Math.random() - .5) * 6 + (d.horn > 0 ? 18 : 0); d.horn = Math.max(0, d.horn - 1);
      feed(v);
    }
    st.demoNow += 1000 * 12 / 1.4; // the path points are 12 m apart, walked at 1.4 m/s
    { addPoint(d.c[0] + p[1] * d.mLat, d.c[1] + p[0] * d.mLng, st.demoNow); if (S.follow) map.panTo([d.c[0] + p[1] * d.mLat, d.c[1] + p[0] * d.mLng], { animate: false }); }
    d.i++;
    if (d.i >= d.path.length) stopDemo();
    stats();
  }
  function stopDemo(silent) {
    clearInterval(st.demoT); st.demoT = null;
    st.lastSecs = (st.demoNow - st.t0) / 1000;
    st.mode = ac ? 'listen' : 'idle';
    if (!silent && st.pts.length >= 2) summary(true);
    ui();
  }

  /* ---------- saved walks ---------- */
  function pack() {
    const t0 = st.pts[0].t;
    return {
      id: Date.now().toString(36), at: t0, secs: Math.round(((st.pts[st.pts.length - 1].t) - t0) / 1000), dist: Math.round(st.dist), cal: S.cal,
      p: st.pts.map(p => [Math.round(p.la * 1e5), Math.round(p.ln * 1e5), Math.round((p.t - t0) / 1000), p.v == null ? null : Math.round(p.v * 10), p.pk == null ? null : Math.round(p.pk * 10), p.gap ? 1 : 0]),
      m: st.marks.map(m => [Math.round(m.la * 1e5), Math.round(m.ln * 1e5), Math.round((m.t - t0) / 1000), m.v == null ? null : Math.round(m.v * 10), m.tag])
    };
  }
  function unpack(w) {
    st.pts = w.p.map(a => ({ la: a[0] / 1e5, ln: a[1] / 1e5, t: w.at + a[2] * 1000, v: a[3] == null ? null : a[3] / 10, pk: a[4] == null ? null : a[4] / 10, gap: !!a[5] }));
    st.marks = (w.m || []).map(a => ({ la: a[0] / 1e5, ln: a[1] / 1e5, t: w.at + a[2] * 1000, v: a[3] == null ? null : a[3] / 10, tag: a[4] }));
    st.dist = w.dist; st.viewing = w;
  }
  function saveWalk() {
    const w = pack(), list = store.data.walks;
    list.unshift(w); while (list.length > 30) list.pop();
    if (!persist()) { list.pop(); while (list.length > 5 && !persist()) list.pop(); toast('Your phone is short of storage, so Din kept fewer old walks.'); }
  }
  function openWalk(w) {
    if (st.mode === 'walk' || st.mode === 'demo') return toast('Stop the current walk first.');
    unpack(w); st.mode = ac ? 'listen' : 'view'; st.lastSecs = w.secs;
    fitSpan(); redraw(); stats();
    const b = L.latLngBounds(st.pts.map(p => [p.la, p.ln])); if (b.isValid()) map.fitBounds(b, { padding: [40, 40] });
    P.close();
  }
  function fitSpan() {
    const vs = st.pts.filter(p => !p.gap && p.v != null).map(p => p.v);
    if (vs.length) { vs.sort((a, b) => a - b); spanLo = vs[Math.floor(vs.length * .05)]; spanHi = vs[Math.floor(vs.length * .95)]; }
  }
  function walks() {
    P.open('Your walks', b => {
      const list = store.data.walks;
      if (!list.length) { P.note(b, 'No walks yet. Finished walks are kept here, on this phone only.'); return; }
      const ul = el('ul', 'list'); b.appendChild(ul);
      list.forEach((w, i) => {
        const vs = w.p.filter(a => !a[5] && a[3] != null).map(a => a[3] / 10);
        const li = el('li', '', `<div><b>${esc(Kit.when(w.at))}</b><small>${esc(fmtDist(w.dist))} · ${esc(Kit.clock(w.secs))} · average ${esc(fmtV(eAvg(vs)))}</small></div>`);
        const o = el('button', 'chip', 'Open'); o.onclick = () => openWalk(w);
        const x = el('button', 'chip', 'Delete'); x.onclick = () => { if (!confirm('Delete this walk from this phone?')) return; list.splice(i, 1); persist(); walks(); };
        li.append(o, x); ul.appendChild(li);
      });
    });
  }
  $('#btnWalks').onclick = walks;

  /* ---------- summary and export ---------- */
  function bandShares() {
    const segs = []; let tot = 0;
    for (let i = 1; i < st.pts.length; i++) { const p = st.pts[i]; if (p.gap || p.v == null) continue; const dt = Math.max(1, (p.t - st.pts[i - 1].t) / 1000); segs.push([p.v, dt]); tot += dt; }
    const out = [0, 0, 0, 0, 0];
    segs.forEach(([v, dt]) => { const s = show(v); const bi = BANDS.findIndex(b => b[0] === s.band); out[Math.max(0, bi)] += dt; });
    return { out, tot };
  }
  function summary(demo) {
    const good = st.pts.filter(p => !p.gap && p.v != null);
    P.open(demo ? 'Demo walk' : 'Your walk', b => {
      if (!good.length) { P.note(b, 'No loudness readings were saved on this walk.'); return; }
      const avg = eAvg(good.map(p => p.v)), hi = good.reduce((a, p) => p.v > a.v ? p : a), lo = good.reduce((a, p) => p.v < a.v ? p : a);
      const peak = Math.max(...good.map(p => p.pk == null ? -200 : p.pk));
      b.appendChild(el('div', 'big', `<div><b>${esc(fmtDist(st.dist))}</b><small>walked</small></div><div><b>${esc(Kit.clock(((st.pts[st.pts.length - 1].t) - st.pts[0].t) / 1000))}</b><small>time</small></div>
        <div><b style="color:${colAt(pos(avg))}">${esc(fmtV(avg))}</b><small>average</small></div><div><b style="color:${colAt(pos(peak))}">${esc(fmtV(peak))}</b><small>loudest moment</small></div>`));
      const { out, tot } = bandShares();
      const bars = el('div', 'bars'); out.forEach((s, i) => { if (!s) return; const sp = el('span'); sp.style.flex = String(s); sp.style.background = colAt((i + .5) / 5); bars.appendChild(sp); });
      b.appendChild(bars);
      const rows = el('div', 'bandrows'); const names = calibrated() ? ['Under 45 dB', '45 to 55 dB', '55 to 65 dB', '65 to 75 dB', 'Over 75 dB'] : BANDS.map(x => x[0]);
      out.forEach((s, i) => rows.appendChild(el('div', '', `<span><i style="background:${colAt((i + .5) / 5)}"></i>${esc(names[i])}</span><span>${Math.round(s / (tot || 1) * 100)}% · ${esc(Kit.clock(s))}</span>`)));
      b.appendChild(rows);
      const go = (p, z) => () => { P.close(); map.setView([p.la, p.ln], z || 18); };
      const r = el('div', 'rowbtns');
      P.button(r, 'Show the loudest stretch', go(hi)); P.button(r, 'Show the quietest stretch', go(lo)); b.appendChild(r);
      if (!calibrated()) P.note(b, 'These are relative levels from your phone\'s microphone, so compare walks made on the same phone. Calibrate in Settings to see decibels.');
      if (st.marks.length) { P.grp(b, 'Spots you marked'); const ul = el('ul', 'list'); st.marks.forEach(m => { const li = el('li', '', `<div>${esc(m.tag)}<small>${esc(fmtV(m.v))} · ${esc(new Date(m.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</small></div>`); const s = el('button', 'chip', 'Show'); s.onclick = go(m); li.appendChild(s); ul.appendChild(li); }); b.appendChild(ul); }
      P.grp(b, 'Save or share');
      const e = el('div', 'rowbtns');
      P.button(e, 'Picture', () => poster().then(bl => Kit.share(bl, `din-${Kit.stamp(new Date(st.pts[0].t))}.png`, 'My Din walk')));
      P.button(e, 'GPX', () => Kit.download(new Blob([gpx()], { type: 'application/gpx+xml' }), `din-${Kit.stamp(new Date(st.pts[0].t))}.gpx`));
      P.button(e, 'GeoJSON', () => Kit.download(new Blob([geojson()], { type: 'application/geo+json' }), `din-${Kit.stamp(new Date(st.pts[0].t))}.geojson`));
      P.button(e, 'CSV', () => Kit.download(new Blob([csv()], { type: 'text/csv' }), `din-${Kit.stamp(new Date(st.pts[0].t))}.csv`));
      b.appendChild(e);
      P.note(b, 'GPX opens in Strava, Komoot and most map apps; the loudness rides along as an extra on each point. GeoJSON keeps a colour and level on every stretch for mapping tools like uMap or QGIS. CSV opens in a spreadsheet.');
    });
  }
  $('#btnSum').onclick = () => summary(false);
  const xmlEsc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  function gpx() {
    const pts = st.pts.map(p => `<trkpt lat="${p.la.toFixed(6)}" lon="${p.ln.toFixed(6)}"><time>${new Date(p.t).toISOString()}</time>${p.v == null ? '' : `<extensions><din:level>${show(p.v).num}</din:level><din:dbfs>${p.v.toFixed(1)}</din:dbfs></extensions>`}</trkpt>`).join('\n');
    const wpts = st.marks.map(m => `<wpt lat="${m.la.toFixed(6)}" lon="${m.ln.toFixed(6)}"><time>${new Date(m.t).toISOString()}</time><name>${xmlEsc(m.tag)} ${xmlEsc(fmtV(m.v))}</name></wpt>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="lappad Din" xmlns="http://www.topografix.com/GPX/1/1" xmlns:din="https://jhaapad.github.io/lappad/din/">\n<metadata><name>Din walk</name><time>${new Date(st.pts[0].t).toISOString()}</time></metadata>\n${wpts}\n<trk><name>Din walk</name><type>walking</type><trkseg>\n${pts}\n</trkseg></trk>\n</gpx>\n`;
  }
  function geojson() {
    const f = [];
    for (let i = 1; i < st.pts.length; i++) {
      const a = st.pts[i - 1], p = st.pts[i], v = p.gap ? null : segVal(i), s = show(v);
      f.push({ type: 'Feature', properties: { level: v == null ? null : +s.num, unit: calibrated() ? 'dB (calibrated)' : 'relative 0-100', band: v == null ? 'no reading' : s.band, dbfs: v == null ? null : +v.toFixed(1), stroke: v == null ? '#888888' : colAt(pos(v)), 'stroke-width': 5, time: new Date(p.t).toISOString() }, geometry: { type: 'LineString', coordinates: [[+a.ln.toFixed(6), +a.la.toFixed(6)], [+p.ln.toFixed(6), +p.la.toFixed(6)]] } });
    }
    st.marks.forEach(m => f.push({ type: 'Feature', properties: { mark: m.tag, level: m.v == null ? null : +show(m.v).num, time: new Date(m.t).toISOString() }, geometry: { type: 'Point', coordinates: [+m.ln.toFixed(6), +m.la.toFixed(6)] } }));
    return JSON.stringify({ type: 'FeatureCollection', features: f });
  }
  function csv() {
    const rows = ['time,latitude,longitude,level,unit,band,loudest,dbfs,no_reading'];
    st.pts.forEach(p => { const s = show(p.v); rows.push([new Date(p.t).toISOString(), p.la.toFixed(6), p.ln.toFixed(6), p.v == null ? '' : s.num, calibrated() ? 'dB' : 'relative', p.v == null ? '' : s.band, p.pk == null ? '' : show(p.pk).num, p.v == null ? '' : p.v.toFixed(1), p.gap ? 1 : 0].join(',')); });
    return rows.join('\n');
  }
  function poster() {
    const W = 1080, H = 1350, c = el('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#17131f'); g.addColorStop(1, '#09080c'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    const pts = st.pts, la0 = pts.reduce((a, p) => a + p.la, 0) / pts.length, k = Math.cos(la0 * Math.PI / 180);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; pts.forEach(p => { const X = p.ln * k, Y = -p.la; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); });
    const box = [90, 220, W - 180, 860], sc = Math.min(box[2] / Math.max(1e-9, x1 - x0), box[3] / Math.max(1e-9, y1 - y0));
    const ox = box[0] + (box[2] - (x1 - x0) * sc) / 2, oy = box[1] + (box[3] - (y1 - y0) * sc) / 2;
    const XY = p => [ox + (p.ln * k - x0) * sc, oy + (-p.la - y0) * sc];
    x.lineCap = x.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < pts.length; i++) {
      const a = XY(pts[i - 1]), b = XY(pts[i]), v = pts[i].gap ? null : segVal(i);
      x.strokeStyle = v == null ? 'rgba(140,140,150,.6)' : colAt(pos(v)); x.lineWidth = pass ? 12 : 26; x.globalAlpha = pass ? 1 : .25;
      x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
    }
    x.globalAlpha = 1;
    st.marks.forEach(m => { const [X, Y] = XY(m); x.fillStyle = '#fff'; x.beginPath(); x.arc(X, Y, 11, 0, 7); x.fill(); x.fillStyle = '#ddd'; x.font = '600 26px system-ui, sans-serif'; x.fillText(m.tag, X + 16, Y + 9); });
    x.fillStyle = '#fff'; x.font = '900 84px system-ui, sans-serif'; x.fillText('Din', 90, 150);
    x.fillStyle = '#aaa'; x.font = '500 34px system-ui, sans-serif'; x.fillText(new Date(pts[0].t).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }), 90, 196);
    const good = pts.filter(p => !p.gap && p.v != null), avg = eAvg(good.map(p => p.v)), peak = Math.max(...good.map(p => p.pk == null ? -200 : p.pk));
    const cols = [[fmtDist(st.dist), 'walked'], [Kit.clock((pts[pts.length - 1].t - pts[0].t) / 1000), 'time'], [fmtV(avg), 'average'], [fmtV(peak), 'loudest']];
    cols.forEach(([v, l], i) => { const X = 90 + i * 235; x.fillStyle = '#fff'; x.font = '800 46px system-ui, sans-serif'; x.fillText(v, X, 1160); x.fillStyle = '#999'; x.font = '500 26px system-ui, sans-serif'; x.fillText(l, X, 1198); });
    const names = calibrated() ? ['<45 dB', '45–55', '55–65', '65–75', '75+'] : BANDS.map(b => b[0]);
    names.forEach((n, i) => { const X = 90 + i * 180; x.fillStyle = colAt((i + .5) / 5); x.fillRect(X, 1240, 168, 16); x.fillStyle = '#bbb'; x.font = '500 24px system-ui, sans-serif'; x.fillText(n, X, 1290); });
    x.fillStyle = '#666'; x.font = '500 22px system-ui, sans-serif'; x.fillText(calibrated() ? 'Calibrated decibels' : 'Relative loudness from a phone microphone', 90, 1326);
    x.textAlign = 'right'; x.fillText('jhaapad.github.io/lappad/din', W - 60, 1326);
    return new Promise(r => c.toBlob(r, 'image/png'));
  }

  /* ---------- settings ---------- */
  function settings() {
    P.open('Settings', b => {
      P.grp(b, 'Map');
      P.opts(b, 'Map look', 'map', [['standard', 'Standard'], ['dark', 'Dark'], ['muted', 'Grey']], null, applyLook);
      P.opts(b, 'Colours', 'palette', Object.entries(PALS).map(([k, v]) => [k, v[0]]), null, () => { legend(); redraw(); drawMeter(); });
      P.range(b, 'Line width', 'lineW', 3, 14, 1, v => v + ' px', null, redraw);
      P.opts(b, 'Smoothing', 'smooth', [[0, 'Off'], [1, 'Light'], [3, 'Strong']], 'Blends each stretch with its neighbours, so one honk doesn\'t paint a whole block.', redraw);
      P.opts(b, 'Colours span', 'span', [['fixed', 'Fixed scale'], ['walk', 'This walk only']], 'Fixed lets you compare walks. This walk only stretches the colours across its own quietest and loudest parts.', () => { fitSpan(); redraw(); });
      P.toggle(b, 'Follow me', 'follow', 'Keeps the map on you while you walk.');
      P.toggle(b, 'Show marked spots', 'showMarks', null, redraw);
      P.grp(b, 'Listening');
      P.opts(b, 'What to listen for', 'filter', [['flat', 'Everything'], ['ear', 'Like your ears'], ['voice', 'Voices'], ['rumble', 'Traffic rumble']], 'Like your ears turns down low rumble the way hearing does. Voices and Traffic rumble only count those sounds.', buildChain);
      P.opts(b, 'Meter speed', 'speed', [['fast', 'Fast'], ['slow', 'Slow and steady']]);
      if (!calibrated()) {
        P.range(b, 'Quietest on the scale', 'floor', -100, -50, 1, v => v + ' dBFS', 'Readings at or below this count as level 0.', () => { legend(); redraw(); });
        P.range(b, 'Loudest on the scale', 'ceil', -40, 0, 1, v => v + ' dBFS', 'Readings at or above this count as level 100.', () => { legend(); redraw(); });
      }
      P.grp(b, 'Calibrate to real decibels');
      const box = el('div', 'set');
      box.innerHTML = `<div class="help">Phones hear differently, so Din shows a relative level until you calibrate. Put this phone next to a sound level meter (or a meter app you trust), wait for a steady sound, and type what the meter says. Din then shows about-right decibels from then on.</div>
        <div class="calnow" id="calNow">–</div><div class="help" id="calHelp">Your microphone reading right now${ac ? '' : ' (press Listen first)'}.</div>
        <input type="number" id="calIn" placeholder="Meter reads, in dB" inputmode="decimal">`;
      b.appendChild(box);
      const r = el('div', 'rowbtns');
      if (!ac) P.button(r, 'Listen', async () => { await listenOnly(); settings(); });
      P.button(r, 'Match the meter', () => {
        const n = parseFloat($('#calIn').value); if (!isFinite(n) || n < 20 || n > 130) return toast('Type the meter reading in decibels, between 20 and 130.');
        if (st.live == null) return toast('Din needs to be listening first.');
        S.cal = Math.round((n - st.live) * 10) / 10; persist(); legend(); redraw(); drawMeter(); toast(`Calibrated. Din now shows about ${n} dB here.`); settings();
      });
      if (calibrated()) P.button(r, 'Remove calibration', () => { S.cal = null; persist(); legend(); redraw(); drawMeter(); settings(); });
      b.appendChild(r);
      if (calibrated()) P.note(b, `Calibrated: Din adds ${S.cal} dB to the microphone reading. It's only as good as the meter you matched, and only for this phone.`);
      P.grp(b, 'While you walk');
      P.opts(b, 'New point every', 'step', [[5, '5 m'], [10, '10 m'], [20, '20 m'], [40, '40 m']], 'Shorter makes a finer map but a bigger file.');
      P.opts(b, 'Skip GPS fixes worse than', 'acc', [[20, '20 m'], [40, '40 m'], [80, '80 m']]);
      P.toggle(b, 'Keep the screen on', 'wake', 'Phones pause the microphone and location when the screen locks.');
      P.toggle(b, 'Buzz when it gets loud', 'buzz', 'Vibrates once each time the level crosses the line below (Android).');
      P.range(b, calibrated() ? 'Loud line' : 'Loud line (level)', 'loudAt', calibrated() ? 60 : 40, calibrated() ? 100 : 100, 1, v => calibrated() ? v + ' dB' : String(v));
      P.opts(b, 'Units', 'units', [['km', 'Kilometres'], ['mi', 'Miles']], null, stats);
      P.grp(b, 'Your data');
      P.note(b, 'Din never records or sends sound. Walks are saved only in this browser on this phone. The map comes from OpenStreetMap.');
      const d = el('div', 'rowbtns'); P.button(d, 'Delete all walks', () => { if (!confirm('Delete every saved walk on this phone?')) return; store.data.walks = []; persist(); toast('All walks deleted.'); }); b.appendChild(d);
    });
    clearInterval(st.calT); st.calT = setInterval(() => { const n = $('#calNow'); if (!n || $('#panel').hidden) return clearInterval(st.calT); n.textContent = st.live == null ? '–' : fmtV(st.live) + (calibrated() ? '' : ` (${st.live.toFixed(1)} dBFS)`); }, 250);
  }
  $('#btnSet').onclick = settings;

  legend(); stats(); drawMeter();
  window.__din = { st, S, feed, addPoint, gpx, geojson, csv, poster, show, summary, startDemo, stopDemo, openWalk, store, pos };
})();
