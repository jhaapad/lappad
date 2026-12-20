/* Scatter: reproducible random sampling points inside a drawn area, with spares and field status. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { n: 20, spares: 5, minDist: 50, method: 'random', seed: '' };
  const store = Kit.store('scatter.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const map = L.map('map', { zoomControl: false }).setView([28.6139, 77.209], 14);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
  const st = { poly: store.data.poly || [], pts: store.data.pts || [], drawing: false, layer: L.layerGroup().addTo(map), ptLayer: L.layerGroup().addTo(map), me: null, info: store.data.info || null };
  const save = () => { store.data.poly = st.poly; store.data.pts = st.pts; store.data.info = st.info; persist(); };

  /* ---------- geometry (local flat projection, fine for areas up to a few tens of km) ---------- */
  const R = 6371008.8;
  function proj(c0) { const k = Math.cos(c0[0] * Math.PI / 180); return { f: p => [(p[1] - c0[1]) * Math.PI / 180 * R * k, (p[0] - c0[0]) * Math.PI / 180 * R], b: q => [c0[0] + q[1] / R * 180 / Math.PI, c0[1] + q[0] / (R * k) * 180 / Math.PI] }; }
  const centre = poly => [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
  function area(xy) { let a = 0; for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) a += (xy[j][0] + xy[i][0]) * (xy[j][1] - xy[i][1]); return Math.abs(a / 2); }
  function inside(q, xy) { let c = false; for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) { const [xi, yi] = xy[i], [xj, yj] = xy[j]; if ((yi > q[1]) !== (yj > q[1]) && q[0] < (xj - xi) * (q[1] - yi) / (yj - yi) + xi) c = !c; } return c; }
  const fmtArea = m2 => m2 >= 1e6 ? (m2 / 1e6).toFixed(m2 >= 1e7 ? 1 : 2) + ' km²' : m2 >= 1e4 ? (m2 / 1e4).toFixed(1) + ' ha' : Math.round(m2) + ' m²';
  function hav(a, b) { const t = Math.PI / 180, dl = (b[0] - a[0]) * t, dn = (b[1] - a[1]) * t, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }

  /* ---------- seeded random ---------- */
  function rng(seed) { let h = 1779033703 ^ seed.length; for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } let a = h >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const WORDS = 'amber basil cedar delta ember fable gale harbor indigo juniper kestrel lotus maple nectar onyx pepper quartz raven saffron tamarind umber violet willow yarrow zephyr'.split(' ');
  const newSeed = () => WORDS[Math.floor(Math.random() * WORDS.length)] + '-' + (100 + Math.floor(Math.random() * 900));

  function scatter() {
    if (st.poly.length < 3) return toast('Draw the area first: tap Draw area, then tap its corners.');
    if (st.pts.some(p => p.status !== 'todo') && !confirm('Scatter new points? The marks on your current points will be lost.')) return;
    const seed = S.seed || newSeed(), rand = rng(seed), c0 = centre(st.poly), pj = proj(c0), xy = st.poly.map(pj.f);
    const xs = xy.map(p => p[0]), ys = xy.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), A = area(xy);
    const total = S.n + S.spares, out = [], md = S.minDist;
    const ok = q => inside(q, xy) && out.every(o => Math.hypot(o[0] - q[0], o[1] - q[1]) >= md);
    if (S.method === 'grid') {
      // a regular grid with a random start, sized to give about the number asked for, then a random spare set
      let cell = Math.sqrt(A / S.n), grid = [];
      for (let tries = 0; tries < 30; tries++) { grid = []; const ox = rand() * cell, oy = rand() * cell; for (let x = x0 + ox; x <= x1; x += cell) for (let y = y0 + oy; y <= y1; y += cell) if (inside([x, y], xy)) grid.push([x, y]); if (grid.length >= S.n) break; cell *= .95; }
      for (let i = grid.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [grid[i], grid[j]] = [grid[j], grid[i]]; }
      grid.slice(0, S.n).forEach(q => out.push(q));
    } else if (S.method === 'spread') {
      // best of many candidates: each new point is the candidate farthest from those already placed (evenly spread, still random)
      for (let k = 0; k < S.n; k++) { let best = null, bd = -1; for (let c = 0; c < 30; c++) { let q; let g = 0; do { q = [x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0)]; } while (!inside(q, xy) && ++g < 500); const d = out.length ? Math.min(...out.map(o => Math.hypot(o[0] - q[0], o[1] - q[1]))) : 1e9; if (d > bd) { bd = d; best = q; } } if (best) out.push(best); }
    }
    let guard = 0;
    while (out.length < total && guard++ < 200000) { const q = [x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0)]; if (ok(q)) out.push(q); }
    if (out.length < total) toast(`Only ${out.length} points fit with ${md} m between them. Lower the spacing for more.`);
    st.pts = out.map((q, i) => { const ll = pj.b(q); return { id: i < S.n ? String(i + 1) : 'S' + (i - S.n + 1), lat: +ll[0].toFixed(6), lng: +ll[1].toFixed(6), spare: i >= S.n, status: 'todo', note: '', replaces: '' }; });
    st.info = { seed, method: S.method, n: S.n, spares: S.spares, minDist: md, area: A, when: new Date().toISOString().slice(0, 10) };
    save(); draw(); fit(); toast(`${Math.min(S.n, out.length)} points and ${Math.max(0, out.length - S.n)} spares. Seed ${seed}.`);
  }

  /* ---------- drawing ---------- */
  function draw() {
    st.layer.clearLayers(); st.ptLayer.clearLayers();
    if (st.poly.length) {
      if (st.poly.length >= 3) L.polygon(st.poly, { color: '#50e3a4', weight: 2, fillOpacity: .1 }).addTo(st.layer); else L.polyline(st.poly, { color: '#50e3a4', weight: 2, dashArray: '4 6' }).addTo(st.layer);
      if (st.drawing) st.poly.forEach((p, i) => L.marker(p, { icon: L.divIcon({ className: '', html: '<div class="vx"></div>', iconSize: [14, 14] }), draggable: true }).on('drag', e => { const l = e.target.getLatLng(); st.poly[i] = [l.lat, l.lng]; redrawPoly(); }).on('dragend', () => { save(); stats(); }).addTo(st.layer));
    }
    st.pts.forEach(p => {
      const cls = p.spare && !p.replaces ? 'spare' : p.status;
      L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: `<div class="pt ${cls}">${esc(p.id)}</div>`, iconSize: [22, 22] }) }).on('click', () => pointCard(p)).addTo(st.ptLayer);
    });
    stats();
  }
  function redrawPoly() { const keep = st.drawing; draw(); st.drawing = keep; }
  function stats() {
    const xy = st.poly.length >= 3 ? st.poly.map(proj(centre(st.poly)).f) : null;
    $('#sArea').textContent = xy ? fmtArea(area(xy)) : '–';
    const main = st.pts.filter(p => !p.spare || p.replaces);
    $('#sPts').textContent = main.length; $('#sDone').textContent = main.filter(p => p.status === 'done').length;
    $('#sSeed').textContent = st.info ? st.info.seed : '–';
    $('#hint').textContent = st.drawing ? (st.poly.length < 3 ? 'Tap the map to add corners of your area.' : 'Keep tapping to add corners, drag a corner to move it, then tap Done.') : '';
    $('#btnDraw').textContent = st.drawing ? 'Done' : st.poly.length ? 'Redraw area' : 'Draw area';
  }
  function fit() { const all = st.poly.concat(st.pts.map(p => [p.lat, p.lng])); if (all.length) map.fitBounds(L.latLngBounds(all).pad(.15)); }
  map.on('click', e => { if (!st.drawing) return; st.poly.push([+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]); redrawPoly(); });
  $('#btnDraw').onclick = () => {
    if (st.drawing) { st.drawing = false; if (st.poly.length < 3) { st.poly = []; toast('An area needs at least three corners.'); } save(); draw(); return; }
    if (st.poly.length && !confirm('Start a new area? The current one and its points will be cleared.')) return;
    st.poly = []; st.pts = []; st.info = null; st.drawing = true; draw();
  };
  $('#btnGen').onclick = () => { if (st.drawing) { st.drawing = false; save(); } scatter(); };

  /* ---------- in the field ---------- */
  const STAT = [['todo', 'To visit'], ['done', 'Done'], ['refused', 'Refused'], ['unreachable', 'Can\'t reach']];
  function setStatus(p, s) {
    const was = p.status; p.status = s;
    if ((s === 'refused' || s === 'unreachable') && was !== s && !st.pts.some(x => x.replaces === p.id)) {
      const sp = st.pts.find(x => x.spare && !x.replaces); if (sp) { sp.replaces = p.id; toast(`Spare ${sp.id} takes the place of point ${p.id}.`); } else toast('No spares left.');
    }
    save(); draw();
  }
  function pointCard(p) {
    const dist = st.me ? ` · ${Math.round(hav(st.me, [p.lat, p.lng]))} m from you` : '';
    P.open('Point ' + p.id, b => {
      P.note(b, `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}${dist}${p.spare ? (p.replaces ? ` · spare, replacing point ${esc(p.replaces)}` : ' · spare, not in use yet') : ''}`);
      const row = el('div', 'rowbtns'); STAT.forEach(([k, t]) => { const bt = el('button', 'chip', t); bt.setAttribute('aria-pressed', p.status === k); bt.onclick = () => { setStatus(p, k); pointCard(p); }; row.appendChild(bt); }); b.appendChild(row);
      const n = el('textarea'); n.rows = 3; n.placeholder = 'Note, like "gate locked, came back at 5"'; n.value = p.note; n.style.cssText = 'width:100%;padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--chip)'; n.onchange = () => { p.note = n.value; save(); }; b.appendChild(n);
      const go = el('a', 'go small', 'Directions'); go.href = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`; go.target = '_blank'; go.rel = 'noopener'; go.style.cssText = 'display:inline-block;margin-top:10px;text-decoration:none';
      b.appendChild(go);
      P.button(b, 'Copy coordinates', async () => { try { await navigator.clipboard.writeText(p.lat + ', ' + p.lng); toast('Copied.'); } catch (e) { } });
    });
  }
  $('#btnList').onclick = () => P.open('Points', b => {
    if (!st.pts.length) return P.note(b, 'No points yet. Draw an area, then tap Scatter points.');
    const order = st.pts.filter(p => !p.spare || p.replaces);
    if (st.me) order.sort((a, c) => hav(st.me, [a.lat, a.lng]) - hav(st.me, [c.lat, c.lng]));
    P.note(b, st.me ? 'Nearest first, from where you are.' : 'Tap Where am I to sort these by distance.');
    const ul = el('ul', 'list plist');
    order.forEach(p => { const li = el('li'); li.innerHTML = `<span class="tag">${esc(p.id)}</span><div>${STAT.find(s => s[0] === p.status)[1]}${p.replaces ? ` · replaces ${esc(p.replaces)}` : ''}${st.me ? ' · ' + Math.round(hav(st.me, [p.lat, p.lng])) + ' m' : ''}<small>${esc(p.note || '')}</small></div><button class="chip">Open</button>`; li.querySelector('button').onclick = () => { map.setView([p.lat, p.lng], 18); pointCard(p); }; ul.appendChild(li); });
    b.appendChild(ul);
    const sp = st.pts.filter(p => p.spare && !p.replaces).length; P.note(b, sp + ' spares not used yet.');
  });
  $('#btnMe').onclick = () => {
    if (!navigator.geolocation) return toast('This browser can\'t tell where you are.');
    navigator.geolocation.getCurrentPosition(pos => { st.me = [pos.coords.latitude, pos.coords.longitude]; if (st.meM) st.meM.remove(); st.meM = L.marker(st.me, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16] }) }).addTo(map); map.setView(st.me, Math.max(map.getZoom(), 16)); }, () => toast('Location is off or blocked.'), { enableHighAccuracy: true, timeout: 15000 });
  };

  /* ---------- export ---------- */
  function methods() {
    if (!st.info) return '';
    const m = { random: 'simple random sampling', spread: 'spatially balanced random sampling (best of 30 candidates per point)', grid: 'systematic grid sampling with a random start' }[st.info.method];
    return `We drew ${st.info.n} sampling points and ${st.info.spares} replacement points by ${m} within a study area of ${fmtArea(st.info.area)}, with a minimum distance of ${st.info.minDist} m between points (seed "${st.info.seed}", Scatter, lappad, ${st.info.when}). When a point was refused or could not be reached, the next replacement point in order was used.`;
  }
  $('#btnExport').onclick = () => P.open('Export', b => {
    if (!st.pts.length) return P.note(b, 'Scatter some points first.');
    const rows = [['id', 'lat', 'lon', 'spare', 'replaces', 'status', 'note']].concat(st.pts.map(p => [p.id, p.lat, p.lng, p.spare ? 1 : 0, p.replaces, p.status, p.note]));
    P.button(b, 'CSV', () => Kit.download(new Blob([Files.csv(rows)], { type: 'text/csv' }), 'scatter-points.csv'));
    P.button(b, 'GPX', () => Kit.download(new Blob([`<?xml version="1.0"?>\n<gpx version="1.1" creator="Scatter (lappad)" xmlns="http://www.topografix.com/GPX/1/1">\n${st.pts.map(p => `<wpt lat="${p.lat}" lon="${p.lng}"><name>${esc(p.id)}</name><desc>${esc(p.status + (p.note ? ': ' + p.note : ''))}</desc></wpt>`).join('\n')}\n</gpx>`], { type: 'application/gpx+xml' }), 'scatter-points.gpx'));
    P.button(b, 'KML', () => Kit.download(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Scatter</name>\n<Placemark><name>Study area</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${st.poly.concat([st.poly[0]]).map(p => p[1] + ',' + p[0]).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>\n${st.pts.map(p => `<Placemark><name>${esc(p.id)}</name><description>${esc(p.status)}</description><Point><coordinates>${p.lng},${p.lat}</coordinates></Point></Placemark>`).join('\n')}\n</Document></kml>`], { type: 'application/vnd.google-earth.kml+xml' }), 'scatter.kml'));
    P.grp(b, 'For your methods section'); const m = el('div', 'method', esc(methods())); b.appendChild(m);
    P.button(b, 'Copy', async () => { try { await navigator.clipboard.writeText(methods()); toast('Copied.'); } catch (e) { } });
  });
  $('#btnSet').onclick = () => P.open('Scatter', b => {
    P.range(b, 'Points', 'n', 3, 200, 1, v => v);
    P.range(b, 'Spares', 'spares', 0, 60, 1, v => v, 'Used in order when a point is refused or can\'t be reached.');
    P.range(b, 'Minimum distance', 'minDist', 0, 500, 10, v => v + ' m');
    P.opts(b, 'How to place them', 'method', [['random', 'Random'], ['spread', 'Evenly spread'], ['grid', 'Grid']], 'Random is simplest to defend. Evenly spread avoids clumps. Grid gives equal coverage.');
    const w = el('label', 'set'); w.innerHTML = '<div class="lab"><span>Seed</span></div><div class="help">Leave empty for a new one each time. Type an old seed with the same area and settings to get the same points again.</div>'; const i = el('input'); i.type = 'text'; i.value = S.seed; i.placeholder = 'like maple-314'; i.onchange = () => { S.seed = i.value.trim(); persist(); }; w.appendChild(i); b.appendChild(w);
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); if (!st.poly.length) { st.drawing = true; draw(); } };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; store.data.seen = 1; st.poly = [[28.6205, 77.2008], [28.6245, 77.2125], [28.6151, 77.2178], [28.6098, 77.2051]]; st.pts = []; st.info = null; S.seed = 'maple-314'; scatter(); S.seed = ''; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  draw(); if (st.poly.length) fit();
  window.__scatter = { st, S, scatter, setStatus, methods, draw, area, proj, centre };
})();
