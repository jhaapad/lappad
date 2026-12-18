/* Facing: an azimuthal equidistant world centred on you, turned so the way you face is straight up. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const R = Math.PI / 180, EARTH = 6371.0088, LOOP = 2 * Math.PI * EARTH;
  const D = { mode: 'ahead', near: 150, units: 'km', headOff: 0 };
  const store = Kit.store('facing.v1', D), S = store.set, data = store.data, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const MODES = { ahead: 'Straight on', point: 'Point to a city' };
  const cv = $('#cv'), cx = cv.getContext('2d');
  const st = { lat: null, lon: null, place: '', head: 0, compass: false, cities: [], shapes: [], map: null, dpr: 1, target: null, route: null, ahead: [], last: -999, drag: null };

  /* ---------- sphere maths ---------- */
  function dist(la1, lo1, la2, lo2) { const a = Math.sin((la2 - la1) * R / 2) ** 2 + Math.cos(la1 * R) * Math.cos(la2 * R) * Math.sin((lo2 - lo1) * R / 2) ** 2; return 2 * Math.asin(Math.min(1, Math.sqrt(a))); }
  function bearing(la1, lo1, la2, lo2) { const y = Math.sin((lo2 - lo1) * R) * Math.cos(la2 * R), x = Math.cos(la1 * R) * Math.sin(la2 * R) - Math.sin(la1 * R) * Math.cos(la2 * R) * Math.cos((lo2 - lo1) * R); return (Math.atan2(y, x) / R + 360) % 360; }
  function dest(la, lo, brg, ang) {
    const p1 = la * R, l1 = lo * R, b = brg * R, p2 = Math.asin(Math.sin(p1) * Math.cos(ang) + Math.cos(p1) * Math.sin(ang) * Math.cos(b));
    const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(ang) * Math.cos(p1), Math.cos(ang) - Math.sin(p1) * Math.sin(p2));
    return [p2 / R, ((l2 / R + 540) % 360) - 180];
  }
  // how far along the great circle ahead a place lies (0 to a full loop) and how far off it
  function along(la, lo, head) {
    const d13 = dist(st.lat, st.lon, la, lo), dth = (bearing(st.lat, st.lon, la, lo) - head) * R;
    const xt = Math.asin(Math.sin(d13) * Math.sin(dth)), at = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.cos(xt))));
    return { along: Math.cos(dth) >= 0 ? at : 2 * Math.PI - at, off: Math.abs(xt) };
  }
  const km = a => a * EARTH;
  function fmt(k) { if (S.units === 'mi') k /= 1.609344; return (k < 10 ? k.toFixed(1) : Math.round(k).toLocaleString()) + ' ' + S.units; }
  const compassWord = a => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(a / 45) % 8];

  /* ---------- countries ---------- */
  function inRing(x, y, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function countryAt(la, lo) {
    for (const s of st.shapes) {
      for (const x of [lo, lo + 360, lo - 360]) {
        if (x < s.box[0] || x > s.box[2] || la < s.box[1] || la > s.box[3]) continue;
        for (const poly of s.polys) if (inRing(x, la, poly[0]) && !poly.slice(1).some(h => inRing(x, la, h))) return s.name;
      }
    }
    return null;
  }
  // countries and seas in order along the whole loop
  function route(head) {
    const out = []; let cur;
    for (let i = 0; i <= 1440; i++) {
      const a = i / 1440 * 2 * Math.PI, [la, lo] = dest(st.lat, st.lon, head, a), n = countryAt(la, lo) || '';
      if (!cur || cur.name !== n) { if (cur) cur.to = km(a); cur = { name: n, from: km(a) }; out.push(cur); }
    }
    cur.to = LOOP;
    const keep = []; for (const r of out.filter(r => r.to - r.from > (r.name ? 1 : 40))) { const p = keep[keep.length - 1]; if (p && p.name === r.name) p.to = r.to; else keep.push(r); }
    return keep;
  }

  /* ---------- the map, drawn north up, then turned on screen ---------- */
  function size() {
    const d = st.dpr = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(), w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; build(); }
  }
  function rad() { return Math.min(cv.width, cv.height) / 2 - 18 * st.dpr; }
  function proj(la, lo, Rd) { const c = dist(st.lat, st.lon, la, lo), az = bearing(st.lat, st.lon, la, lo) * R, r = c / Math.PI * Rd; return [Math.sin(az) * r, -Math.cos(az) * r, c]; }
  function build() {
    if (st.lat == null || !cv.width) return;
    const Rd = rad(), s = Math.ceil(Rd * 2 + 4), m = st.map = st.map && st.map.width === s ? st.map : el('canvas'); m.width = m.height = s;
    const g = m.getContext('2d'), o = s / 2; g.clearRect(0, 0, s, s);
    const sea = g.createRadialGradient(o, o, 0, o, o, Rd); sea.addColorStop(0, '#0d2a45'); sea.addColorStop(1, '#081a2c'); g.fillStyle = sea; g.beginPath(); g.arc(o, o, Rd, 0, 7); g.fill();
    g.lineJoin = 'round';
    for (const sh of st.shapes) for (const poly of sh.polys) {
      const ring = poly[0], pts = ring.map(p => proj(p[1], p[0], Rd)); let jump = false;
      for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) > Rd * 0.25 || pts[i][2] > Math.PI * 0.985) { jump = true; break; }
      g.beginPath(); let pen = false;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[i - 1];
        if (!pen || (q && Math.hypot(p[0] - q[0], p[1] - q[1]) > Rd * 0.25)) { g.moveTo(o + p[0], o + p[1]); pen = true; } else g.lineTo(o + p[0], o + p[1]);
      }
      if (!jump) { g.fillStyle = sh.name === st.home ? '#2e6b5f' : '#1f4a40'; g.fill(); }
      g.strokeStyle = 'rgba(160,230,210,.45)'; g.lineWidth = 0.8 * st.dpr; g.stroke();
    }
    // distance rings every 5,000 km
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1; g.setLineDash([4 * st.dpr, 6 * st.dpr]);
    for (let k = 5000; k < LOOP / 2; k += 5000) { g.beginPath(); g.arc(o, o, k / (LOOP / 2) * Rd, 0, 7); g.stroke(); }
    g.setLineDash([]); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5 * st.dpr; g.beginPath(); g.arc(o, o, Rd, 0, 7); g.stroke();
    // big cities as dots
    g.fillStyle = 'rgba(255,255,255,.55)'; for (const c of st.cities.slice(0, 220)) { const p = proj(c[2], c[3], Rd); g.beginPath(); g.arc(o + p[0], o + p[1], 1.4 * st.dpr, 0, 7); g.fill(); }
    st.last = -999; draw();
  }
  function screen(la, lo) { const Rd = rad(), p = proj(la, lo, Rd), a = -st.head * R, x = p[0] * Math.cos(a) - p[1] * Math.sin(a), y = p[0] * Math.sin(a) + p[1] * Math.cos(a); return [cv.width / 2 + x, cv.height / 2 + y]; }
  function draw() {
    size(); const w = cv.width, h = cv.height, d = st.dpr, Rd = rad(), o = [w / 2, h / 2];
    cx.fillStyle = '#06121f'; cx.fillRect(0, 0, w, h);
    if (!st.map) { cx.fillStyle = 'rgba(255,255,255,.5)'; cx.font = `${15 * d}px system-ui`; cx.textAlign = 'center'; cx.fillText('Loading the world…', o[0], o[1]); return; }
    cx.save(); cx.translate(o[0], o[1]); cx.rotate(-st.head * R); cx.drawImage(st.map, -st.map.width / 2, -st.map.height / 2); cx.restore();
    // north marker on the rim
    const nx = o[0] + Math.sin(-st.head * R) * (Rd + 9 * d), ny = o[1] - Math.cos(-st.head * R) * (Rd + 9 * d);
    cx.fillStyle = '#ff5d5d'; cx.font = `700 ${12 * d}px system-ui`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('N', nx, ny);
    // the line ahead (up) and behind (down)
    const target = S.mode === 'point' && st.target;
    cx.lineWidth = 3 * d; cx.lineCap = 'round';
    cx.strokeStyle = '#ffb703'; cx.beginPath(); cx.moveTo(o[0], o[1]); cx.lineTo(o[0], o[1] - Rd); cx.stroke();
    cx.strokeStyle = 'rgba(255,183,3,.35)'; cx.setLineDash([6 * d, 6 * d]); cx.beginPath(); cx.moveTo(o[0], o[1]); cx.lineTo(o[0], o[1] + Rd); cx.stroke(); cx.setLineDash([]);
    if (target) {
      const p = screen(target[2], target[3]); cx.strokeStyle = '#46d6c2'; cx.beginPath(); cx.moveTo(o[0], o[1]); cx.lineTo(p[0], p[1]); cx.stroke();
      ring(p, '#46d6c2'); label(p, target[0], '#46d6c2', true);
    }
    // cities along the line
    cx.textBaseline = 'middle';
    const placed = [];
    for (const c of st.ahead) {
      if (placed.length > 7) break; const p = screen(c.c[2], c.c[3]); cx.fillStyle = c.along < Math.PI ? '#ffd166' : 'rgba(255,209,102,.55)'; cx.beginPath(); cx.arc(p[0], p[1], 3 * d, 0, 7); cx.fill();
      if (Math.hypot(p[0] - o[0], p[1] - o[1]) < 14 * d || placed.some(q => Math.abs(q[1] - p[1]) < 15 * d && Math.abs(q[0] - p[0]) < 90 * d)) continue;
      label(p, c.c[0], c.along < Math.PI ? '#fff' : 'rgba(255,255,255,.6)'); placed.push(p);
    }
    // you, and the far side of the planet
    cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(o[0], o[1], 5 * d, 0, 7); cx.fill(); cx.strokeStyle = '#ffb703'; cx.lineWidth = 2 * d; cx.stroke();
    cx.fillStyle = 'rgba(255,255,255,.5)'; cx.font = `${11 * d}px system-ui`; cx.textAlign = 'center'; cx.fillText('far side of the Earth', o[0], o[1] - Rd + 14 * d);
    if (Math.abs(st.head - st.last) > 0.7) recompute();
  }
  function ring(p, c) { cx.strokeStyle = c; cx.lineWidth = 2 * st.dpr; cx.beginPath(); cx.arc(p[0], p[1], 7 * st.dpr, 0, 7); cx.stroke(); }
  function label(p, t, c, bold) { const d = st.dpr; cx.font = `${bold ? 700 : 500} ${12 * d}px system-ui`; cx.textAlign = 'left'; cx.lineWidth = 3 * d; cx.strokeStyle = 'rgba(6,18,31,.85)'; cx.strokeText(t, p[0] + 7 * d, p[1]); cx.fillStyle = c; cx.fillText(t, p[0] + 7 * d, p[1]); }

  /* ---------- what lies ahead ---------- */
  function recompute() {
    if (st.lat == null) return; st.last = st.head;
    const lim = S.near / EARTH, home = st.home;
    st.ahead = st.cities.map(c => Object.assign({ c }, along(c[2], c[3], st.head))).filter(x => x.off < lim && km(x.along) > 40).sort((a, b) => a.along - b.along);
    clearTimeout(st.rt); st.rt = setTimeout(() => { st.route = route(st.head); readout(); }, 120);
    readout();
  }
  function readout() {
    const h = Math.round((st.head + 360) % 360);
    $('#sHead').textContent = `${h}° ${compassWord(h).replace('north', 'N').replace('south', 'S').replace('east', 'E').replace('west', 'W').replace('-', '')}`;
    const first = st.ahead[0]; $('#sNext').textContent = first ? first.c[0] : 'none near';
    const [al, ao] = [-st.lat, ((st.lon + 360) % 360) - 180], near = nearest(al, ao), land = countryAt(al, ao);
    $('#sAnti').textContent = land || (near ? 'sea' : '–');
    $('#sAnti').title = near ? `${land ? 'In ' + land : 'Open sea'}, ${fmt(km(near.d))} from ${near.c[0]}` : '';
    const countries = st.route ? [...new Set(st.route.filter(r => r.name && r.name !== st.home).map(r => r.name))] : [];
    $('#sCountries').textContent = st.route ? countries.length : '…';
    if (S.mode === 'ahead') {
      const list = st.ahead.filter(x => x.along < Math.PI).slice(0, 5);
      $('#ahead').innerHTML = list.length ? 'Straight on: ' + list.map(x => `<b>${esc(x.c[0])}</b> ${fmt(km(x.along))}`).join(' · ') : 'No big city within ' + fmt(S.near) + ' of this line on this side of the world.';
      $('#cue').textContent = st.place ? `From ${st.place}` + (st.compass ? '' : ' · drag to turn') : '';
    } else pointReadout();
  }
  function nearest(la, lo) { let best = null; for (const c of st.cities) { const d = dist(la, lo, c[2], c[3]); if (!best || d < best.d) best = { c, d }; } return best; }
  function pointReadout() {
    const t = st.target, turn = $('#turn');
    if (!t) { turn.hidden = true; $('#ahead').textContent = 'Pick a city to point to.'; return; }
    const b = bearing(st.lat, st.lon, t[2], t[3]), diff = ((b - st.head + 540) % 360) - 180, dk = km(dist(st.lat, st.lon, t[2], t[3]));
    turn.hidden = false; turn.classList.toggle('ok', Math.abs(diff) < 4);
    turn.textContent = Math.abs(diff) < 4 ? `You're facing ${t[0]}` : `Turn ${Math.round(Math.abs(diff))}° ${diff > 0 ? 'right' : 'left'}`;
    if (Math.abs(diff) < 4 && !st.buzzed) { st.buzzed = 1; if (navigator.vibrate) navigator.vibrate(60); } else if (Math.abs(diff) > 8) st.buzzed = 0;
    $('#ahead').innerHTML = `<b>${esc(t[0])}</b>, ${esc(t[1])}: ${fmt(dk)} away, ${Math.round(b)}° (${compassWord(b)}) at the start of the shortest path.`;
    $('#cue').textContent = st.place ? `From ${st.place}` : '';
  }

  /* ---------- compass ---------- */
  let offIOS = null;
  function orient(e) {
    let a = e.alpha, b = e.beta, g = e.gamma; if (a == null || b == null) return;
    if (e.webkitCompassHeading != null) { if (offIOS == null || Math.abs(b) < 35) offIOS = (360 - e.webkitCompassHeading - a + 720) % 360; a = (a + offIOS) % 360; }
    else if (!e.absolute && e.type !== 'deviceorientationabsolute') return;
    const ca = Math.cos(a * R), sa = Math.sin(a * R), cb = Math.cos(b * R), sb = Math.sin(b * R), cg = Math.cos(g * R), sg = Math.sin(g * R);
    const vx = -(ca * sg + sa * sb * cg), vy = -(sa * sg - ca * sb * cg), vz = -(cb * cg);
    const pitch = Math.asin(Math.max(-1, Math.min(1, vz))) / R;
    // flat in the hand the top edge points the way; held up, the camera does
    const raw = (pitch < -50 ? Math.atan2(-sa * cb, ca * cb) : Math.atan2(vx, vy)) / R + S.headOff;
    st.got = true; setHead(st.head + ((((raw - st.head) + 540) % 360) - 180) * 0.2);
  }
  async function compass() {
    if (st.compass) { stopCompass(); return; }
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) { let r = 'denied'; try { r = await DeviceOrientationEvent.requestPermission(); } catch (e) {} if (r !== 'granted' && ios) return toast('Compass access was refused. You can allow motion access in Safari settings.', 5000); }
    st.got = false; st.compass = true; $('#btnGo').textContent = 'Stop the compass'; $('#btnGo').classList.add('on');
    window.addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', orient);
    setTimeout(() => { if (st.compass && !st.got) { toast('No compass here. Drag the map to turn it instead.', 4500); stopCompass(); } }, 2500);
  }
  function stopCompass() { st.compass = false; window.removeEventListener('deviceorientationabsolute', orient); window.removeEventListener('deviceorientation', orient); $('#btnGo').textContent = 'Use the compass'; $('#btnGo').classList.remove('on'); readout(); }
  function setHead(h) { st.head = (h + 360) % 360; if (!st.raf) st.raf = requestAnimationFrame(() => { st.raf = 0; draw(); }); }

  /* ---------- where you are ---------- */
  function setPlace(la, lo, name, save) {
    st.lat = la; st.lon = lo; st.place = name; st.home = countryAt(la, lo);
    st.cities = data.cities.filter(c => dist(la, lo, c[2], c[3]) * EARTH > 25);
    if (save) { data.here = [la, lo, name]; persist(); }
    st.route = null; build(); recompute();
  }
  function locate() {
    if (!navigator.geolocation) return toast('No location on this device. Pick a place instead.');
    $('#cue').textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(p => { const n = nearest(p.coords.latitude, p.coords.longitude); setPlace(p.coords.latitude, p.coords.longitude, n && km(n.d) < 60 ? 'near ' + n.c[0] : 'your spot', true); toast('Centred on where you are.'); },
      () => { toast('Location was refused or unavailable. Pick a place instead.', 4000); readout(); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 });
  }
  function picker(title, pick) {
    P.open(title, b => {
      const q = el('input', 'search'); q.type = 'search'; q.placeholder = 'Type a city or country'; b.appendChild(q);
      const ul = el('ul', 'hits'); b.appendChild(ul);
      const fill = () => {
        const s = q.value.trim().toLowerCase(), hits = (s ? data.cities.filter(c => c[0].toLowerCase().startsWith(s) || c[1].toLowerCase().startsWith(s) || c[0].toLowerCase().includes(' ' + s)) : data.cities).slice(0, 30);
        ul.innerHTML = ''; hits.forEach(c => { const li = el('li', '', `<span>${esc(c[0])}</span><small>${esc(c[1])}</small>`); li.onclick = () => { P.close(); pick(c); }; ul.appendChild(li); });
      };
      q.oninput = fill; fill(); setTimeout(() => q.focus(), 50);
    });
  }
  function listPanel() {
    P.open('Straight on, all the way round', b => {
      P.note(b, `Walking ${Math.round(st.head)}° from ${esc(st.place || 'here')} without turning, you come back to where you started after ${fmt(LOOP)}.`);
      if (!st.route) st.route = route(st.head);
      P.grp(b, 'Countries and seas');
      const ul = el('ul', 'route'); st.route.forEach(r => ul.appendChild(el('li', r.name ? '' : 'sea', `<span>${r.name ? esc(r.name) : 'Sea'}</span><small>${fmt(r.from)} to ${fmt(r.to)}</small>`))); b.appendChild(ul);
      P.grp(b, `Cities within ${fmt(S.near)} of the line`);
      if (!st.ahead.length) P.note(b, 'None.');
      else { const l2 = el('ul', 'route'); st.ahead.forEach(x => l2.appendChild(el('li', '', `<span>${esc(x.c[0])} <small>${esc(x.c[1])}</small></span><small>${fmt(km(x.along))} · ${fmt(km(x.off))} off</small>`))); b.appendChild(l2); }
      const [al, ao] = [-st.lat, ((st.lon + 360) % 360) - 180], n = nearest(al, ao);
      P.grp(b, 'The far side'); P.note(b, `The point exactly opposite you is at ${al.toFixed(1)}°, ${ao.toFixed(1)}°, ${countryAt(al, ao) ? 'in ' + esc(countryAt(al, ao)) : 'in open sea'}, ${n ? fmt(km(n.d)) + ' from ' + esc(n.c[0]) : ''}.`);
    });
  }

  /* ---------- controls ---------- */
  function modes() {
    const box = $('#modes'); box.innerHTML = '';
    Object.entries(MODES).forEach(([k, n]) => { const b = el('button', 'chip', esc(n)); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { S.mode = k; persist(); modes(); if (k === 'point' && !st.target) picker('Point to a city', c => { st.target = c; draw(); readout(); }); else if (k === 'ahead') $('#turn').hidden = true; draw(); readout(); }; box.appendChild(b); });
    const ch = el('button', 'chip', 'Change city'); ch.hidden = S.mode !== 'point'; ch.onclick = () => picker('Point to a city', c => { st.target = c; draw(); readout(); }); box.appendChild(ch);
  }
  cv.addEventListener('pointerdown', e => { if (st.compass) return; st.drag = { x: e.clientX, y: e.clientY, h: st.head }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!st.drag) return; const r = cv.getBoundingClientRect(), c = [r.left + r.width / 2, r.top + r.height / 2];
    const a0 = Math.atan2(st.drag.y - c[1], st.drag.x - c[0]), a1 = Math.atan2(e.clientY - c[1], e.clientX - c[0]);
    setHead(st.drag.h - (a1 - a0) / R);
  });
  cv.addEventListener('pointerup', () => { st.drag = null; readout(); });
  window.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') setHead(st.head - 5); if (e.key === 'ArrowRight') setHead(st.head + 5); });
  $('#btnGo').onclick = compass;
  $('#btnHere').onclick = locate;
  $('#btnPlace').onclick = () => picker('Stand somewhere else', c => setPlace(c[2], c[3], c[0], true));
  $('#btnList').onclick = listPanel;
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'Show cities within', 'near', [[50, '50 km'], [150, '150 km'], [300, '300 km'], [600, '600 km']], 'How close to the line a city must be to count as on the way.', () => { st.last = -999; draw(); });
    P.opts(b, 'Distances in', 'units', [['km', 'kilometres'], ['mi', 'miles']], null, readout);
    P.range(b, 'Compass correction', 'headOff', -45, 45, 1, v => (v > 0 ? '+' : '') + v + '°', 'Phone compasses drift near metal and wiring. Wave the phone in a figure of eight to steady it.');
    P.note(b, 'Cities come from a list of about 700 of the world\'s biggest, so small towns are missing. Country shapes are simplified and borders are approximate.');
  });
  window.addEventListener('resize', () => { st.map = null; size(); build(); });

  /* ---------- start ---------- */
  async function load() {
    try {
      const [topo, cities] = await Promise.all([fetch('../lib/world/countries-110m.json').then(r => r.json()), fetch('../lib/world/cities.json').then(r => r.json())]);
      st.shapes = topojson.feature(topo, topo.objects.countries).features.map(f => {
        const g = f.geometry; if (!g) return null; let box = [999, 90, -999, -90];
        // rings that cross the date line are unwrapped so the inside test works
        const unwrap = ring => { let off = 0; return ring.map((p, i) => { if (i) { const dl = p[0] - ring[i - 1][0]; if (dl > 180) off -= 360; else if (dl < -180) off += 360; } return [p[0] + off, p[1]]; }); };
        const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map(p => p.map(unwrap));
        polys.forEach(p => p[0].forEach(([x, y]) => { box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)]; }));
        return { name: f.properties.name, polys, box };
      }).filter(Boolean);
      data.cities = cities.sort((a, b) => b[4] - a[4]);
      Object.defineProperty(data, 'cities', { enumerable: false, value: data.cities });
    } catch (e) { toast('Couldn\'t load the world map. Check the connection and reload.', 5000); return; }
    const h = data.here;
    if (h) setPlace(h[0], h[1], h[2], false);
    else { const pool = data.cities.slice(0, 25), c = pool[Math.floor(Math.random() * pool.length)]; setPlace(c[2], c[3], c[0], false); toast(`Pretending you're in ${c[0]}. Press My location for the real thing.`, 4500); }
  }
  $('#btnStart').onclick = () => { $('#start').hidden = true; data.seen = 1; persist(); };
  if (data.seen) $('#start').hidden = true;
  modes(); size(); draw(); load();
  window.__facing = { st, S, data, dist, bearing, dest, along, route, countryAt, setPlace, setHead, recompute, nearest };
})();
