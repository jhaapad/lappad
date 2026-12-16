/* Scrawl: type a word, get a route whose GPS trace writes it.
   Map tiles: OpenStreetMap. Search: Nominatim. Routing: OSRM servers run by FOSSGIS
   (routing.openstreetmap.de). All free, no keys, used gently. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const KEY = 'scrawl.v1';
  const D = {
    map: 'std', guide: true, color: '#3dffa8', lineW: 6,
    spacing: 1.4, slant: 0, stretch: 1, join: 'base', detail: 'normal', loop: false,
    trim: true, trimLen: 40, tries: 6, align: true,
    units: 'km', walk: 5, run: 6, cycle: 18,
    wake: true, voice: false, buzz: true, offRoute: 40,
    gStops: 8, gpxType: 'trk'
  };
  const COLORS = [['#3dffa8', 'Mint'], ['#ff4fd8', 'Pink'], ['#ff9f1c', 'Orange'], ['#3d8bff', 'Blue'], ['#ffe03d', 'Yellow'], ['#ff3d5a', 'Red']];
  const MODES = { walk: { label: 'walking', osrm: 'foot', g: 'walking', icon: '🚶' }, run: { label: 'running', osrm: 'foot', g: 'walking', icon: '🏃' }, cycle: { label: 'cycling', osrm: 'bike', g: 'bicycling', icon: '🚲' } };
  const FALLBACK = [41.3917, 2.1649]; // Barcelona's Eixample: a famously regular street grid

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  const S = {
    set: Object.assign({}, D, saved.set || {}),
    word: saved.word != null ? saved.word : 'HI',
    mode: saved.mode || 'walk',
    size: saved.size || 300,
    rot: saved.rot || 0,
    center: saved.center || null,
    custom: null,          // drawn shape: array of [lat,lng]
    route: null,
    routes: saved.routes || [],
    view: 'plan'
  };
  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ set: S.set, word: S.word, mode: S.mode, size: S.size, rot: S.rot, center: S.center, routes: S.routes }));
    } catch (e) { toast('Your browser storage is full, so this was not saved.'); }
  }

  /* ---------- helpers ---------- */
  const R2D = 180 / Math.PI, D2R = Math.PI / 180;
  function hav(a, b) {
    const dLat = (b[0] - a[0]) * D2R, dLng = (b[1] - a[1]) * D2R;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * D2R) * Math.cos(b[0] * D2R) * Math.sin(dLng / 2) ** 2;
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  function pathLen(ll) { let d = 0; for (let i = 1; i < ll.length; i++) d += hav(ll[i - 1], ll[i]); return d; }
  function cumul(ll) { const c = [0]; for (let i = 1; i < ll.length; i++) c.push(c[i - 1] + hav(ll[i - 1], ll[i])); return c; }
  function proj(c0) {
    const kx = 111320 * Math.cos(c0[0] * D2R), ky = 110540;
    return {
      xy: p => [(p[1] - c0[1]) * kx, (p[0] - c0[0]) * ky],
      ll: q => [c0[0] + q[1] / ky, c0[1] + q[0] / kx]
    };
  }
  function segDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function nearestOnLine(p, line, from, to) {
    let best = Infinity, bi = from || 0;
    const end = Math.min(to == null ? line.length - 1 : to, line.length - 1);
    for (let i = (from || 0); i < end; i++) { const d = segDist(p, line[i], line[i + 1]); if (d < best) { best = d; bi = i; } }
    if (line.length === 1) best = Math.hypot(p[0] - line[0][0], p[1] - line[0][1]);
    return { d: best, i: bi };
  }
  function densify(xy, step) {
    const o = [];
    for (let i = 0; i < xy.length - 1; i++) {
      const a = xy[i], b = xy[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step));
      for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    if (xy.length) o.push(xy[xy.length - 1]);
    return o;
  }
  function rdp(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) { const d = segDist(pts[i], pts[a], pts[b]); if (d > md) { md = d; mi = i; } }
      if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  function rdpLL(ll, epsM) {
    if (ll.length < 3) return ll.slice();
    const P = proj(ll[0]), xy = ll.map(P.xy), idx = xy.map((p, i) => [p[0], p[1], i]);
    return rdp(idx, epsM).map(q => ll[q[2]]);
  }
  function fmtDist(m) {
    if (S.set.units === 'mi') { const mi = m / 1609.34; return mi < 0.1 ? Math.round(m * 3.28084 / 10) * 10 + ' ft' : mi.toFixed(mi < 10 ? 1 : 0) + ' mi'; }
    return m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';
  }
  function fmtTime(s) {
    s = Math.round(s / 60); if (s < 60) return s + ' min';
    return Math.floor(s / 60) + ' h' + (s % 60 ? ' ' + (s % 60) + ' min' : '');
  }
  function clock(s) { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }
  function secsFor(m, mode) {
    mode = mode || S.mode;
    if (mode === 'run') return m / 1000 * S.set.run * 60;
    const kmh = mode === 'cycle' ? S.set.cycle : S.set.walk;
    return m / 1000 / kmh * 3600;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let toastT;
  function toast(t, ms) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), ms || 3200); }
  function busy(t) { $('#busy').hidden = !t; if (t) $('#busyTxt').textContent = t; }
  function download(name, text, type) {
    const blob = text instanceof Blob ? text : new Blob([text], { type: type || 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  function slug() { return (S.custom ? 'drawing' : (S.word || 'scrawl')).replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'scrawl'; }

  /* ---------- map ---------- */
  const map = L.map('map', { zoomControl: false, attributionControl: true, worldCopyJump: true, tap: true });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · routes by <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">FOSSGIS OSRM</a> · search by Nominatim'
  }).addTo(map);
  if (matchMedia('(min-width: 900px)').matches) L.control.zoom({ position: 'bottomright' }).addTo(map);
  const start0 = S.center || FALLBACK;
  map.setView(start0, 16);

  const layers = {
    guide: L.polyline([], { color: '#ff4fd8', weight: 3, dashArray: '6 8', opacity: .9, interactive: false }).addTo(map),
    glow: L.polyline([], { color: '#000', weight: 12, opacity: .25, interactive: false }).addTo(map),
    route: L.polyline([], { color: S.set.color, weight: S.set.lineW, opacity: .95, lineJoin: 'round', interactive: false }).addTo(map),
    done: L.polyline([], { color: '#ffffff', weight: 3, opacity: .9, interactive: false }).addTo(map),
    trace: L.polyline([], { color: '#3d8bff', weight: 4, opacity: .9, interactive: false }).addTo(map),
    draw: L.polyline([], { color: '#ff4fd8', weight: 4, opacity: .9, interactive: false }).addTo(map)
  };
  const handle = L.marker(start0, { draggable: true, icon: L.divIcon({ className: '', html: '<div class="handle" title="Drag to move">✥</div>', iconSize: [34, 34], iconAnchor: [17, 17] }) }).addTo(map);
  let startPin = null, endPin = null, meDot = null;

  function applyMapStyle() {
    document.body.classList.toggle('dark', S.set.map === 'dark');
    document.body.classList.toggle('muted', S.set.map === 'muted');
    layers.route.setStyle({ color: S.set.color, weight: S.set.lineW });
    layers.glow.setStyle({ weight: S.set.lineW + 6 });
    layers.guide.setStyle({ opacity: S.set.guide ? .9 : 0 });
  }

  /* ---------- the guide (the word laid on the map) ---------- */
  function guideLL() {
    if (S.custom) return S.custom.slice();
    const c = S.center || [map.getCenter().lat, map.getCenter().lng];
    const L0 = ScrawlFont.layout(S.word || '', { spacing: S.set.spacing, slant: S.set.slant, join: S.set.join });
    if (!L0.path.length) return [];
    const P = proj(c), H = S.size, th = S.rot * D2R, cs = Math.cos(th), sn = Math.sin(th);
    let ll = L0.path.map(([u, v]) => {
      const x = u * H * S.set.stretch, y = v * H;
      return P.ll([x * cs + y * sn, -x * sn + y * cs]);
    });
    if (S.set.loop && ll.length > 1) ll.push(ll[0]);
    return ll;
  }
  function guideHeight(ll) {
    if (!S.custom) return S.size;
    const P = proj(ll[0]), xy = ll.map(P.xy);
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const p of xy) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); }
    return Math.max(60, Math.min(b - a, d - c) || 100);
  }
  function drawGuide() {
    const ll = guideLL();
    layers.guide.setLatLngs(ll);
    const c = S.center || [map.getCenter().lat, map.getCenter().lng];
    handle.setLatLng(S.custom && ll.length ? ll[0] : c);
    handle.setOpacity(S.custom ? 0 : 1);
    if (S.view === 'plan') {
      const len = ll.length > 1 ? pathLen(ll) : 0, guess = len * 1.35;
      $('#est').textContent = ll.length > 1
        ? `About ${fmtDist(guess)} and ${fmtTime(secsFor(guess))} ${MODES[S.mode].label}, before matching to streets. Drag ✥ or tap the map to move it.`
        : (S.custom ? 'Draw on the map with your finger or mouse.' : 'Type a word, a number or a shape.');
    }
    $('#sizeTxt').textContent = fmtDist(S.size);
    $('#rotTxt').textContent = S.rot + '°';
    $('#btnRoute').disabled = ll.length < 2;
  }
  handle.on('drag', e => { const p = e.target.getLatLng(); S.center = [p.lat, p.lng]; drawGuide(); });
  handle.on('dragend', () => { clearRoute(); persist(); });
  map.on('click', e => {
    if (S.view !== 'plan' || drawing || S.custom) return;
    S.center = [e.latlng.lat, e.latlng.lng]; clearRoute(); drawGuide(); persist();
  });

  /* ---------- routing ---------- */
  function waypoints(ll, H) {
    const step = { corners: Infinity, normal: H * 0.5, fine: H * 0.22 }[S.set.detail] || H * 0.5;
    const P = proj(ll[0]), xy = ll.map(P.xy), o = [];
    for (let i = 0; i < xy.length; i++) {
      o.push(xy[i]);
      if (i < xy.length - 1 && isFinite(step)) {
        const a = xy[i], b = xy[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / step);
        for (let k = 1; k < n + (L % step > step * .4 ? 1 : 0) && k * step < L - step * .3; k++) o.push([a[0] + (b[0] - a[0]) * k * step / L, a[1] + (b[1] - a[1]) * k * step / L]);
      }
    }
    const minSep = Math.max(8, H * 0.035), f = [];
    for (const p of o) { const l = f[f.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > minSep) f.push(p); }
    return f.map(P.ll);
  }
  let lastReq = 0;
  async function osrm(profile, pts) {
    const wait = 1100 - (Date.now() - lastReq); if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    const coords = pts.map(p => p[1].toFixed(6) + ',' + p[0].toFixed(6)).join(';');
    const url = `https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true&continue_straight=false`;
    let r;
    try { r = await fetch(url); } catch (e) { throw new Error('The route server could not be reached. Check your connection and try again.'); }
    if (r.status === 429) throw new Error('The free route server asked us to slow down. Wait a minute and try again.');
    const j = await r.json().catch(() => null);
    if (!j || j.code !== 'Ok') throw new Error(j && j.code === 'NoRoute' ? 'No path joins these points. Try moving the word onto streets.' : 'The route server could not make a route here (' + ((j && (j.message || j.code)) || r.status) + ').');
    return j.routes[0];
  }
  async function routeThrough(pts, mode, onProg) {
    const prof = MODES[mode].osrm, CH = 25, legs = [];
    let ll = [];
    const n = Math.max(1, Math.ceil((pts.length - 1) / (CH - 1)));
    for (let c = 0; c < n; c++) {
      const part = pts.slice(c * (CH - 1), c * (CH - 1) + CH);
      if (part.length < 2) break;
      onProg && onProg(c + 1, n);
      const rt = await osrm(prof, part);
      const g = rt.geometry.coordinates.map(q => [q[1], q[0]]);
      ll = ll.length ? ll.concat(g.slice(1)) : g;
      for (const lg of rt.legs) legs.push(lg);
    }
    return { ll, legs };
  }
  // Remove short out-and-back spurs the router adds to reach points that sit between streets.
  function trimSpurs(ll, maxLen) {
    if (ll.length < 3) return ll;
    let pts = ll.slice(), changed = true, guard = 0;
    while (changed && guard++ < 20) {
      changed = false;
      const P = proj(pts[0]), xy = pts.map(P.xy), cum = [0];
      for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
      const kill = new Uint8Array(xy.length);
      for (let i = 1; i < xy.length - 1; i++) {
        if (kill[i]) continue;
        let k = 0;
        while (i - k - 1 >= 0 && i + k + 1 < xy.length && Math.hypot(xy[i - k - 1][0] - xy[i + k + 1][0], xy[i - k - 1][1] - xy[i + k + 1][1]) < 4) k++;
        if (k < 1) continue;
        const len = cum[i] - cum[i - k];
        if (len > 1 && len <= maxLen) { for (let j = i - k + 1; j <= i + k; j++) kill[j] = 1; changed = true; i += k; }
      }
      if (changed) pts = pts.filter((_, i) => !kill[i]);
    }
    return pts;
  }
  const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  function stepText(s) {
    const m = s.maneuver, nm = s.name ? s.name : (MODES[S.mode].osrm === 'bike' ? 'the path' : 'the path');
    const mod = (m.modifier || '').replace('slight ', 'slightly ').replace('sharp ', 'sharply ');
    switch (m.type) {
      case 'depart': return `Head ${COMPASS[Math.round((m.bearing_after || 0) / 45) % 8]} on ${nm}`;
      case 'arrive': return 'You have finished the word';
      case 'roundabout': case 'rotary': case 'roundabout turn': return `At the roundabout, take exit ${m.exit || 1} onto ${nm}`;
      case 'continue': case 'new name': return m.modifier === 'uturn' ? `Turn back along ${nm}` : (m.modifier && m.modifier !== 'straight' ? `Bear ${mod} onto ${nm}` : `Keep going on ${nm}`);
      case 'fork': return `Keep ${mod || 'straight'} at the fork onto ${nm}`;
      case 'end of road': case 'turn': case 'on ramp': case 'off ramp': case 'merge':
      default:
        if (m.modifier === 'uturn') return `Turn back along ${nm}`;
        if (m.modifier === 'straight') return `Go straight onto ${nm}`;
        return `Turn ${mod || 'ahead'} onto ${nm}`;
    }
  }
  function buildSteps(legs, ll) {
    const P = proj(ll[0]), xy = ll.map(P.xy), out = [];
    let idx = 0;
    legs.forEach((lg, li) => lg.steps.forEach((s, si) => {
      const t = s.maneuver.type;
      if (t === 'depart' && li > 0) return;
      if (t === 'arrive' && li < legs.length - 1) return;
      if (t === 'arrive' && si < lg.steps.length - 1) return;
      const loc = [s.maneuver.location[1], s.maneuver.location[0]];
      const n = nearestOnLine(P.xy(loc), xy, idx, Math.min(xy.length - 1, idx + 4000));
      if (n.d > 15 && t !== 'depart' && t !== 'arrive') return; // on a trimmed spur
      idx = t === 'arrive' ? xy.length - 1 : n.i;
      const prev = out[out.length - 1], text = stepText(s);
      if (prev && (t === 'continue' || t === 'new name') && prev.name === s.name && (!s.maneuver.modifier || s.maneuver.modifier === 'straight')) return;
      if (prev && prev.idx === idx && t !== 'arrive') { prev.text = text; prev.name = s.name; return; }
      out.push({ text, name: s.name, idx, ll: loc });
    }));
    const cum = cumul(ll);
    out.forEach((s, i) => { const nx = out[i + 1]; s.dist = nx ? cum[nx.idx] - cum[s.idx] : 0; });
    return out;
  }
  function fitScore(guide, ll, H) {
    if (guide.length < 2 || ll.length < 2) return { score: 0, mean: 0 };
    const P = proj(guide[0]), g = guide.map(P.xy), r = ll.map(P.xy);
    const step = H / 30, gs = densify(g, step), rs = densify(r, step);
    const sub = (a, n) => a.length <= n ? a : a.filter((_, i) => i % Math.ceil(a.length / n) === 0);
    const A = sub(gs, 500), B = sub(rs, 500);
    let s1 = 0, s2 = 0;
    for (const p of A) s1 += nearestOnLine(p, r).d;
    for (const p of B) s2 += nearestOnLine(p, g).d;
    const mean = (s1 / A.length + s2 / B.length) / 2;
    return { score: Math.round(100 * Math.exp(-mean / (0.15 * H))), mean };
  }
  // The main direction of the streets a route used, from 0 to 90 degrees.
  function streetAngle(ll) {
    const P = proj(ll[0]), xy = ll.map(P.xy), bins = new Float64Array(45);
    for (let i = 1; i < xy.length; i++) {
      const dx = xy[i][0] - xy[i - 1][0], dy = xy[i][1] - xy[i - 1][1], L = Math.hypot(dx, dy);
      if (L < 5) continue;
      const a = ((Math.atan2(dy, dx) * R2D) % 90 + 90) % 90; bins[Math.floor(a / 2) % 45] += L;
    }
    let best = 0, bi = 0;
    for (let i = 0; i < 45; i++) { const v = bins[(i + 44) % 45] * .5 + bins[i] + bins[(i + 1) % 45] * .5; if (v > best) { best = v; bi = i; } }
    return bi * 2 + 1;
  }
  function alignedRot(ll) { let r = ((-streetAngle(ll)) % 90 + 90) % 90; if (r >= 45) r -= 90; return Math.round(r); }
  async function makeRoute(variant, quiet) {
    const v = variant || {};
    const keep = { center: S.center, size: S.size, rot: S.rot };
    if (v.dx || v.dy) { const P = proj(S.center); S.center = P.ll([v.dx || 0, v.dy || 0]); }
    if (v.scale) S.size = Math.round(S.size * v.scale);
    if (v.drot) S.rot += v.drot;
    if (v.rot != null) S.rot = v.rot;
    const guide = guideLL(), H = guideHeight(guide);
    const wps = waypoints(guide, H);
    if (wps.length < 2) { Object.assign(S, keep); throw new Error('Type a word first.'); }
    try {
      const res = await routeThrough(wps, S.mode, (a, b) => !quiet && busy(b > 1 ? `Finding streets (${a} of ${b})…` : 'Finding streets…'));
      let ll = res.ll;
      if (S.set.trim) ll = trimSpurs(ll, S.set.trimLen);
      const steps = buildSteps(res.legs, ll), dist = pathLen(ll), fit = fitScore(guide, ll, H);
      return { ll, steps, dist, fit: fit.score, mean: fit.mean, guide, word: S.custom ? '' : S.word, drawn: !!S.custom, mode: S.mode, H, detour: dist / Math.max(1, pathLen(guide)), center: S.center, size: S.size, rot: S.rot, at: Date.now() };
    } finally {
      if (variant) Object.assign(S, keep);
    }
  }
  async function findRoute() {
    if (!S.center && !S.custom) S.center = [map.getCenter().lat, map.getCenter().lng];
    busy('Finding streets…');
    try {
      let r = await makeRoute();
      if (S.set.align && !r.drawn && r.ll.length > 4) {
        const ar = alignedRot(r.ll);
        if (Math.abs(ar - S.rot) > 6) {
          busy('Turning the word to match the streets…');
          try {
            const r2 = await makeRoute({ rot: ar }, true);
            if (r2.fit > r.fit + 2) { r = r2; S.center = r2.center; S.rot = r2.rot; $('#rot').value = S.rot; persist(); setTimeout(() => toast(`Turned ${S.rot}° to match the streets here.`), 300); }
          } catch (e) {}
        }
      }
      showRoute(r, true);
    } catch (e) { toast(e.message, 5000); }
    busy(false);
  }
  async function betterFit() {
    if (!S.route || S.route.drawn) return toast(S.route && S.route.drawn ? 'Better fit works on typed words. Redraw to change a drawing.' : 'Find a route first.');
    const H = S.size, n = S.set.tries, ar = alignedRot(S.route.ll), base = Math.abs(ar - S.rot) > 3 ? ar : S.rot;
    const all = (base !== S.rot ? [{ rot: base }] : []).concat([{ rot: base + 4 }, { rot: base - 4 }, { rot: base, dx: H * .12 }, { rot: base, dy: H * .12 }, { rot: base, dx: -H * .12 }, { rot: base, dy: -H * .12 }, { rot: base, scale: 1.12 }, { rot: base, scale: .9 }, { rot: base + 8 }, { rot: base - 8 }, { rot: base, dx: H * .08, dy: H * .08 }, { rot: base, dx: -H * .08, dy: -H * .08 }]);
    let best = S.route, bestV = null;
    for (let i = 0; i < n && i < all.length; i++) {
      busy(`Trying position ${i + 1} of ${n} (best so far ${best.fit}%)…`);
      try {
        const r = await makeRoute(all[i], true);
        const score = r.fit - Math.max(0, r.detour - 2) * 5;
        const bs = best.fit - Math.max(0, best.detour - 2) * 5;
        if (score > bs + 0.5) { best = r; bestV = all[i]; }
      } catch (e) { if (/slow down|reached/.test(e.message)) { toast(e.message, 5000); break; } }
    }
    busy(false);
    if (bestV) {
      S.center = best.center; S.size = best.size; S.rot = best.rot;
      $('#size').value = S.size; $('#rot').value = S.rot;
      persist(); showRoute(best, true);
      toast(`Found a better spot: ${best.fit}% match.`);
    } else toast('This is already the best spot nearby. Try another area or a bigger size.', 4500);
  }
  function clearRoute() {
    S.route = null; if (F.watch == null) layers.trace.setLatLngs([]); layers.route.setLatLngs([]); layers.glow.setLatLngs([]); layers.done.setLatLngs([]);
    if (startPin) { startPin.remove(); startPin = null; } if (endPin) { endPin.remove(); endPin = null; }
    if (S.view === 'result') setView('plan');
  }
  function showRoute(r, fit) {
    S.route = r;
    layers.route.setLatLngs(r.ll); layers.glow.setLatLngs(r.ll); layers.done.setLatLngs([]);
    layers.guide.setLatLngs(r.guide);
    if (startPin) startPin.remove(); if (endPin) endPin.remove();
    startPin = L.marker(r.ll[0], { interactive: false, icon: L.divIcon({ className: '', html: '<div class="pin">GO</div>', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(map);
    endPin = L.marker(r.ll[r.ll.length - 1], { interactive: false, icon: L.divIcon({ className: '', html: '<div class="pin end">■</div>', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(map);
    setView('result');
    $('#fDist').textContent = fmtDist(r.dist);
    $('#fTime').textContent = fmtTime(secsFor(r.dist, r.mode));
    $('#fTimeLab').textContent = MODES[r.mode].label;
    $('#fFit').textContent = r.fit + '%';
    $('#fitNote').textContent = r.fit >= 75 ? 'That reads well. Export it, or press Start to follow it now.'
      : r.fit >= 55 ? 'Readable, with some wobbles. Try a better fit, a bigger size, or turn it to line up with the streets.'
        : 'The streets here fight the shape. Try a better fit, a bigger size, fewer letters, or a place with a grid of streets.';
    if (fit) fitTo(r.ll);
  }
  function fitGuide(force) {
    const g = guideLL(); if (g.length < 2) return;
    const b = L.latLngBounds(g);
    if (force || !map.getBounds().contains(b)) fitTo(g);
  }
  let fitT;
  function fitSoon() { clearTimeout(fitT); fitT = setTimeout(() => fitGuide(false), 700); }
  function fitTo(ll) {
    if (!ll.length) return;
    const sh = $('#sheet').getBoundingClientRect(), wide = innerWidth >= 900;
    map.fitBounds(L.latLngBounds(ll), { paddingTopLeft: [wide ? sh.width + 40 : 24, 70], paddingBottomRight: [24, wide ? 30 : sh.height + 20], maxZoom: 18 });
  }

  /* ---------- views ---------- */
  function setView(v) {
    S.view = v;
    $('#plan').hidden = v !== 'plan'; $('#result').hidden = v !== 'result'; $('#follow').hidden = v !== 'follow';
    handle.setOpacity(v === 'plan' && !S.custom ? 1 : 0);
    if (handle.dragging) v === 'plan' ? handle.dragging.enable() : handle.dragging.disable();
    if (v === 'plan') { layers.guide.setLatLngs(guideLL()); drawGuide(); }
    sheetSize();
  }
  function sheetSize() {
    const h = $('#sheet').getBoundingClientRect().height;
    document.documentElement.style.setProperty('--sheetH', (innerWidth >= 900 ? 0 : h) + 'px');
  }
  new ResizeObserver(sheetSize).observe($('#sheet'));
  addEventListener('resize', sheetSize);

  /* ---------- search & location ---------- */
  let lastSearch = 0;
  async function search(q) {
    const res = $('#results');
    if (!q.trim()) return;
    const wait = 1100 - (Date.now() - lastSearch); if (wait > 0) await sleep(wait);
    lastSearch = Date.now();
    res.innerHTML = '<div class="none">Searching…</div>';
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=' + encodeURIComponent(q), { headers: { 'Accept-Language': navigator.language || 'en' } });
      const j = await r.json();
      if (!j.length) { res.innerHTML = '<div class="none">Nothing found. Try another name or add the city.</div>'; return; }
      res.innerHTML = '';
      j.forEach(p => {
        const b = document.createElement('button');
        const parts = String(p.display_name).split(', ');
        b.innerHTML = esc(parts[0]) + '<small>' + esc(parts.slice(1, 4).join(', ')) + '</small>';
        b.onclick = () => {
          const c = [+p.lat, +p.lon];
          S.center = c; S.custom = null; clearRoute();
          map.setView(c, 16); $('#searchBar').hidden = true; $('#start').hidden = true;
          setView('plan'); persist(); fitGuide(true);
        };
        res.appendChild(b);
      });
    } catch (e) { res.innerHTML = '<div class="none">Search is not reachable right now.</div>'; }
  }
  function locate(thenPlace) {
    if (!navigator.geolocation) { toast('This browser cannot share your location. Search for a place instead.'); return; }
    toast('Finding you…', 8000);
    navigator.geolocation.getCurrentPosition(p => {
      const c = [p.coords.latitude, p.coords.longitude];
      showMe(c);
      if (thenPlace) { S.center = c; S.custom = null; clearRoute(); persist(); }
      map.setView(c, 16); $('#start').hidden = true; setView(S.view === 'follow' ? 'follow' : (S.route && !thenPlace ? 'result' : 'plan'));
      if (thenPlace) fitGuide(true);
      toast(thenPlace ? 'Here you are. Type a word, then press Find the route.' : 'Here you are.');
    }, err => {
      toast(err.code === 1 ? 'Location is switched off for this page. Search for a place instead.' : 'Could not find your location. Search for a place instead.', 5000);
      $('#searchBar').hidden = false; $('#searchIn').focus();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
  function showMe(c) {
    if (!meDot) meDot = L.marker(c, { interactive: false, zIndexOffset: 1000, icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(map);
    else meDot.setLatLng(c);
  }

  /* ---------- draw your own ---------- */
  let drawing = false, stroke = null;
  function setDrawing(on) {
    drawing = on;
    $('#btnDraw').setAttribute('aria-pressed', on);
    $('#btnDraw').textContent = on ? '✓ Done drawing' : (S.custom ? '✕ Back to typing' : '✎ Draw your own');
    if (on) { map.dragging.disable(); map.touchZoom.disable(); map.doubleClickZoom.disable(); toast('Draw on the map with one finger. You can add several strokes.', 4000); }
    else { map.dragging.enable(); map.touchZoom.enable(); map.doubleClickZoom.enable(); }
    $('#map').style.cursor = on ? 'crosshair' : '';
    drawGuide();
  }
  const mapEl = $('#map');
  function evLL(e) { const r = mapEl.getBoundingClientRect(); const ll = map.containerPointToLatLng(L.point(e.clientX - r.left, e.clientY - r.top)); return [ll.lat, ll.lng]; }
  mapEl.addEventListener('pointerdown', e => {
    if (!drawing) return; e.preventDefault(); e.stopPropagation();
    stroke = [evLL(e)]; mapEl.setPointerCapture(e.pointerId);
  }, true);
  mapEl.addEventListener('pointermove', e => {
    if (!drawing || !stroke) return; e.preventDefault(); e.stopPropagation();
    stroke.push(evLL(e)); layers.draw.setLatLngs((S.custom || []).concat(stroke));
  }, true);
  const endStroke = e => {
    if (!drawing || !stroke) return;
    e && e.stopPropagation();
    const z = map.getZoom(), mpp = 156543 * Math.cos(stroke[0][0] * D2R) / 2 ** z;
    const simp = rdpLL(stroke, Math.max(2, mpp * 6));
    if (simp.length > 1 || (S.custom && simp.length)) {
      S.custom = (S.custom || []).concat(simp);
      clearRoute();
    }
    stroke = null; layers.draw.setLatLngs([]); drawGuide();
  };
  mapEl.addEventListener('pointerup', endStroke, true);
  mapEl.addEventListener('pointercancel', endStroke, true);

  /* ---------- follow mode ---------- */
  const F = { watch: null, trace: [], m: 0, t0: 0, timer: null, lock: null, spoken: -1, off: false, cum: null, xy: null, P: null, follow: true };
  function startFollow() {
    if (!S.route) return;
    if (!navigator.geolocation) return toast('This browser cannot share your location, so it cannot follow you.');
    const r = S.route;
    F.P = proj(r.ll[0]); F.xy = r.ll.map(F.P.xy); F.cum = cumul(r.ll);
    F.trace = []; F.m = 0; F.t0 = Date.now(); F.spoken = -1; F.off = false; F.follow = true;
    try { const old = JSON.parse(localStorage.getItem(KEY + '.trace') || 'null'); if (old && old.pts && old.pts.length > 5 && Date.now() - old.t < 6 * 3600e3 && confirm('Carry on with the trace you started earlier?')) { F.trace = old.pts; F.t0 = old.t0; F.m = old.m || 0; } } catch (e) {}
    setView('follow');
    $('#gNext').textContent = 'Waiting for your location… Keep this page open: a locked screen can pause location.';
    F.watch = navigator.geolocation.watchPosition(onPos, err => {
      $('#gNext').textContent = err.code === 1 ? 'Location is switched off for this page, so I cannot follow you.' : 'Still looking for a GPS signal…';
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
    F.timer = setInterval(tickFollow, 1000);
    lockScreen();
    map.setView(r.ll[0], 18);
  }
  async function lockScreen() {
    if (!S.set.wake || !('wakeLock' in navigator)) return;
    try { F.lock = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && F.watch != null) lockScreen(); });
  function onPos(p) {
    const c = [p.coords.latitude, p.coords.longitude], acc = p.coords.accuracy || 0;
    showMe(c);
    if (F.follow) map.panTo(c, { animate: true });
    if (acc > 60) { $('#gNext').textContent = `GPS is rough here (about ${Math.round(acc)} m). Waiting for a better fix…`; return; }
    const last = F.trace[F.trace.length - 1];
    if (!last || hav(last, c) > 3) {
      F.trace.push([c[0], c[1], Date.now(), p.coords.altitude == null ? null : +p.coords.altitude.toFixed(1)]);
      layers.trace.setLatLngs(F.trace.map(q => [q[0], q[1]]));
      try { localStorage.setItem(KEY + '.trace', JSON.stringify({ pts: F.trace, t0: F.t0, m: F.m, t: Date.now() })); } catch (e) {}
    }
    const q = F.P.xy(c), ahead = F.m + 1;
    let hi = ahead; while (hi < F.xy.length - 1 && F.cum[hi] - F.cum[F.m] < 350) hi++;
    const n = nearestOnLine(q, F.xy, F.m, hi);
    if (n.d < S.set.offRoute) { if (n.i + 1 > F.m) F.m = Math.min(F.xy.length - 1, n.i + 1); F.off = false; }
    else {
      const any = nearestOnLine(q, F.xy);
      if (!F.off && S.set.buzz && navigator.vibrate) navigator.vibrate([200, 100, 200]);
      F.off = true;
      $('#gNext').textContent = `You are about ${fmtDist(any.d)} off the route. Head back to the bright line.`;
    }
    layers.done.setLatLngs(S.route.ll.slice(0, F.m + 1));
    if (!F.off) nextCue();
    tickFollow();
  }
  function nextCue() {
    const steps = S.route.steps, i = steps.findIndex(s => s.idx > F.m);
    if (F.m >= F.xy.length - 2 || i < 0) { $('#gNext').textContent = 'You wrote it! Save your trace to upload it to Strava or another app.'; if (F.spoken !== 999) { say('You wrote it. Well done.'); F.spoken = 999; } return; }
    const s = steps[i], d = F.cum[s.idx] - F.cum[F.m];
    $('#gNext').textContent = `In ${fmtDist(d)}: ${s.text}`;
    if (d < 35 && F.spoken !== i) { F.spoken = i; say(s.text); if (S.set.buzz && navigator.vibrate) navigator.vibrate(120); }
  }
  function say(t) {
    if (!S.set.voice || !('speechSynthesis' in window)) return;
    try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(t)); } catch (e) {}
  }
  function tickFollow() {
    const tot = F.cum ? F.cum[F.cum.length - 1] : 1;
    $('#gDone').textContent = Math.min(100, Math.round(F.cum ? F.cum[F.m] / tot * 100 : 0)) + '%';
    $('#gDist').textContent = fmtDist(pathLen(F.trace));
    $('#gTime').textContent = clock((Date.now() - F.t0) / 1000);
  }
  function stopFollow(keepTrace) {
    if (F.watch != null) navigator.geolocation.clearWatch(F.watch);
    F.watch = null; clearInterval(F.timer);
    if (F.lock) { F.lock.release().catch(() => {}); F.lock = null; }
    if (!keepTrace) { try { localStorage.removeItem(KEY + '.trace'); } catch (e) {} }
    setView('result');
  }

  /* ---------- exports ---------- */
  function xmlEsc(s) { return esc(s); }
  function routeName(r) { r = r || S.route; return 'Scrawl: ' + (r.drawn ? 'my drawing' : r.word) + ' (' + MODES[r.mode].label + ')'; }
  function gpx(r, type) {
    r = r || S.route; type = type || S.set.gpxType;
    const pts = rdpLL(r.ll, 1.5), nm = xmlEsc(routeName(r));
    const pt = (tag, p) => `<${tag} lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}"/>`;
    let body = '';
    if (type === 'rte' || type === 'both') body += `<rte><name>${nm}</name>\n${pts.map(p => pt('rtept', p)).join('\n')}\n</rte>\n`;
    if (type === 'trk' || type === 'both') body += `<trk><name>${nm}</name><type>${r.mode === 'cycle' ? 'cycling' : r.mode === 'run' ? 'running' : 'walking'}</type><trkseg>\n${pts.map(p => pt('trkpt', p)).join('\n')}\n</trkseg></trk>\n`;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Scrawl on lappad" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${nm}</name><desc>${xmlEsc(fmtDist(r.dist))} route made with Scrawl. Map data © OpenStreetMap contributors.</desc></metadata>\n${body}</gpx>\n`;
  }
  function traceGpx() {
    const nm = xmlEsc((S.route ? routeName() : 'Scrawl') + ' – my trace');
    const pts = F.trace.map(q => `<trkpt lat="${q[0].toFixed(6)}" lon="${q[1].toFixed(6)}">${q[3] != null ? `<ele>${q[3]}</ele>` : ''}<time>${new Date(q[2]).toISOString()}</time></trkpt>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Scrawl on lappad" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${nm}</name><time>${new Date(F.trace[0] ? F.trace[0][2] : Date.now()).toISOString()}</time></metadata>\n<trk><name>${nm}</name><type>${S.mode === 'cycle' ? 'cycling' : S.mode === 'run' ? 'running' : 'walking'}</type><trkseg>\n${pts}\n</trkseg></trk>\n</gpx>\n`;
  }
  function kml(r) {
    r = r || S.route;
    const pts = rdpLL(r.ll, 1.5).map(p => p[1].toFixed(6) + ',' + p[0].toFixed(6)).join(' ');
    const col = S.set.color.replace('#', ''), kcol = 'ff' + col.slice(4, 6) + col.slice(2, 4) + col.slice(0, 2);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xmlEsc(routeName(r))}</name>\n<Style id="s"><LineStyle><color>${kcol}</color><width>5</width></LineStyle></Style>\n<Placemark><name>${xmlEsc(routeName(r))}</name><styleUrl>#s</styleUrl><LineString><tessellate>1</tessellate><coordinates>${pts}</coordinates></LineString></Placemark>\n<Placemark><name>Start</name><Point><coordinates>${r.ll[0][1].toFixed(6)},${r.ll[0][0].toFixed(6)}</coordinates></Point></Placemark>\n</Document></kml>\n`;
  }
  function geojson(r) {
    r = r || S.route;
    return JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: routeName(r), mode: r.mode, distance_m: Math.round(r.dist), match_percent: r.fit, source: 'Scrawl on lappad; map data © OpenStreetMap contributors' }, geometry: { type: 'LineString', coordinates: rdpLL(r.ll, 1.5).map(p => [+p[1].toFixed(6), +p[0].toFixed(6)]) } }] });
  }
  function gmapsUrl(r, n) {
    r = r || S.route; n = Math.max(0, Math.min(9, n == null ? S.set.gStops : n));
    const ll = r.ll, cum = cumul(ll), tot = cum[cum.length - 1], f = p => p[0].toFixed(6) + ',' + p[1].toFixed(6);
    const w = [];
    for (let k = 1; k <= n; k++) {
      const target = tot * k / (n + 1); let i = 0; while (i < cum.length - 1 && cum[i] < target) i++;
      w.push(f(ll[i]));
    }
    let u = 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(f(ll[0])) + '&destination=' + encodeURIComponent(f(ll[ll.length - 1]));
    if (w.length) u += '&waypoints=' + encodeURIComponent(w.join('|'));
    return u + '&travelmode=' + MODES[r.mode].g;
  }
  function shareLink() {
    const u = new URL(location.href); u.hash = '';
    const c = S.center || [map.getCenter().lat, map.getCenter().lng];
    const h = new URLSearchParams({ w: S.word, c: c[0].toFixed(5) + ',' + c[1].toFixed(5), s: S.size, r: S.rot, m: S.mode });
    return u.toString() + '#' + h.toString();
  }
  function poster(r) {
    r = r || S.route;
    const W = 1080, Hh = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
    const g = cv.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, '#0b0f0d'); bg.addColorStop(1, '#101a16');
    g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
    g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1;
    for (let x = 0; x < W; x += 54) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, Hh); g.stroke(); }
    for (let y = 0; y < Hh; y += 54) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    const P = proj(r.ll[0]), xy = r.ll.map(P.xy);
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const p of xy) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); }
    const box = { x: 90, y: 200, w: W - 180, h: Hh - 500 }, k = Math.min(box.w / Math.max(1, b - a), box.h / Math.max(1, d - c));
    const ox = box.x + (box.w - (b - a) * k) / 2, oy = box.y + (box.h - (d - c) * k) / 2;
    const T = p => [ox + (p[0] - a) * k, oy + (d - p[1]) * k];
    g.lineJoin = g.lineCap = 'round';
    const line = (w, col, blur) => { g.save(); g.shadowColor = col; g.shadowBlur = blur; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); xy.forEach((p, i) => { const q = T(p); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); g.restore(); };
    line(18, S.set.color + '55', 40); line(8, S.set.color, 18); line(2.5, '#ffffff', 0);
    const s0 = T(xy[0]); g.fillStyle = '#fff'; g.beginPath(); g.arc(s0[0], s0[1], 12, 0, 7); g.fill();
    g.fillStyle = S.set.color; g.font = '900 92px system-ui, sans-serif'; g.textAlign = 'left';
    g.fillText(r.drawn ? 'My drawing' : r.word, 90, 140);
    g.fillStyle = '#eefaf3'; g.font = '700 44px system-ui, sans-serif';
    g.fillText(`${fmtDist(r.dist)} · ${MODES[r.mode].icon} ${MODES[r.mode].label} · ${fmtTime(secsFor(r.dist, r.mode))}`, 90, Hh - 190);
    g.fillStyle = '#9db3a8'; g.font = '500 32px system-ui, sans-serif';
    g.fillText(`${r.fit}% match · written with my feet on Scrawl`, 90, Hh - 135);
    g.fillText('jhaapad.github.io/lappad · map data © OpenStreetMap', 90, Hh - 85);
    return cv;
  }
  async function sharePoster() {
    const cv = poster();
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const file = new File([blob], 'scrawl-' + slug() + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Scrawl' }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    download(file.name, blob);
  }
  async function copy(t, msg) {
    try { await navigator.clipboard.writeText(t); toast(msg || 'Copied.'); }
    catch (e) { prompt('Copy this:', t); }
  }

  /* ---------- panels ---------- */
  function openPanel(title, build) {
    $('#panelTitle').textContent = title; const b = $('#panelBody'); b.innerHTML = ''; build(b); $('#panel').hidden = false;
  }
  function closePanel() { $('#panel').hidden = true; }
  $('#btnClose').onclick = closePanel;
  $('#panel').addEventListener('click', e => { if (e.target.id === 'panel') closePanel(); });
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function grp(b, t) { b.appendChild(el('div', 'grp', esc(t))); }
  function opts(b, label, key, choices, help, after) {
    const s = el('div', 'set'); s.appendChild(el('div', 'lab', `<span>${esc(label)}</span>`));
    const o = el('div', 'opts');
    choices.forEach(([v, t]) => {
      const bt = el('button', S.set[key] === v ? 'on' : '', esc(t));
      bt.onclick = () => { S.set[key] = v; [...o.children].forEach(x => x.classList.remove('on')); bt.classList.add('on'); persist(); after && after(); };
      o.appendChild(bt);
    });
    s.appendChild(o); if (help) s.appendChild(el('div', 'help', esc(help))); b.appendChild(s);
  }
  function range(b, label, key, min, max, step, fmt, help, after) {
    const s = el('div', 'set'), lab = el('div', 'lab', `<span>${esc(label)}</span><span>${esc(fmt(S.set[key]))}</span>`);
    const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = S.set[key]; i.setAttribute('aria-label', label);
    i.oninput = () => { S.set[key] = +i.value; lab.lastChild.textContent = fmt(+i.value); after && after(); };
    i.onchange = () => persist();
    s.append(lab, i); if (help) s.appendChild(el('div', 'help', esc(help))); b.appendChild(s);
  }
  function toggle(b, label, key, help, after) {
    const s = el('label', 'set toggle'), t = el('div', '', `<div>${esc(label)}</div>` + (help ? `<div class="help">${esc(help)}</div>` : ''));
    const i = el('input'); i.type = 'checkbox'; i.checked = !!S.set[key];
    i.onchange = () => { S.set[key] = i.checked; persist(); after && after(); };
    s.append(t, i); b.appendChild(s);
  }
  const reGuide = () => { if (S.view === 'plan') drawGuide(); else if (S.view === 'result') { clearRoute(); } };
  function settings() {
    openPanel('Settings', b => {
      grp(b, 'Map');
      opts(b, 'Map look', 'map', [['std', 'Standard'], ['dark', 'Dark'], ['muted', 'Grey']], null, applyMapStyle);
      opts(b, 'Route colour', 'color', COLORS.map(c => [c[0], c[1]]), null, applyMapStyle);
      range(b, 'Line width', 'lineW', 3, 12, 1, v => v + ' px', null, applyMapStyle);
      toggle(b, 'Show the guide', 'guide', 'The pink dashed shape of your word.', applyMapStyle);
      grp(b, 'Lettering');
      range(b, 'Letter spacing', 'spacing', .5, 4, .1, v => v.toFixed(1), 'Wider gaps give the streets more room between letters.', reGuide);
      range(b, 'Width', 'stretch', .5, 2, .05, v => Math.round(v * 100) + '%', 'Stretch letters wide or squeeze them narrow.', reGuide);
      range(b, 'Slant', 'slant', -.4, .4, .02, v => (v > 0 ? 'right ' : v < 0 ? 'left ' : '') + Math.round(Math.abs(v) * 100) + '%', 'Lean the letters, handy when streets run at an angle.', reGuide);
      opts(b, 'Joining letters', 'join', [['base', 'Along the bottom'], ['direct', 'Straight across']], 'Along the bottom keeps the joins out of the letters.', reGuide);
      opts(b, 'Detail', 'detail', [['corners', 'Corners only'], ['normal', 'Normal'], ['fine', 'Fine']], 'More points hug the shape closer but add little detours.', reGuide);
      toggle(b, 'End where you started', 'loop', 'Adds a way back to the start.', reGuide);
      grp(b, 'Routing');
      toggle(b, 'Trim dead ends', 'trim', 'Cuts short out-and-back bits the router adds to reach points between streets.');
      range(b, 'Longest dead end to trim', 'trimLen', 10, 150, 5, v => fmtDist(v), 'Keep this below your smallest letter strokes.');
      toggle(b, 'Turn the word to match the streets', 'align', 'After the first route, Scrawl checks which way the streets run and tries the word turned to match.');
      range(b, 'Better-fit tries', 'tries', 2, 12, 1, v => v + ' positions', 'Each try asks the free route server once or twice, so fewer is kinder.');
      grp(b, 'Speed and units');
      opts(b, 'Units', 'units', [['km', 'Kilometres'], ['mi', 'Miles']], null, () => { drawGuide(); if (S.route) showRoute(S.route); });
      range(b, 'Walking speed', 'walk', 3, 7, .1, v => v.toFixed(1) + ' km/h');
      range(b, 'Running pace', 'run', 3, 9, .1, v => Math.floor(v) + ':' + String(Math.round(v % 1 * 60)).padStart(2, '0') + ' min/km');
      range(b, 'Cycling speed', 'cycle', 8, 35, 1, v => v + ' km/h');
      grp(b, 'While you go');
      toggle(b, 'Keep the screen on', 'wake', 'Stops the phone sleeping, which can pause location.');
      toggle(b, 'Speak the turns', 'voice', 'Reads the next turn aloud.');
      toggle(b, 'Buzz at turns', 'buzz', 'Vibrates at turns and when you leave the route (Android).');
      range(b, 'Off-route warning', 'offRoute', 20, 100, 5, v => fmtDist(v));
      grp(b, 'Export');
      range(b, 'Google Maps stops', 'gStops', 0, 9, 1, v => v + ' stops', 'Google takes at most 9 stops (fewer on some phones) and picks its own streets between them.');
      opts(b, 'GPX file holds', 'gpxType', [['trk', 'Track'], ['rte', 'Route'], ['both', 'Both']], 'Track suits Strava, Komoot and most apps. Route suits some Garmin units.');
      grp(b, 'About');
      b.appendChild(el('p', 'help', 'Map © OpenStreetMap contributors. Routes from the free OSRM servers run by FOSSGIS. Place search by Nominatim. These are free community services, so Scrawl asks them one thing at a time and never in the background. Your location never leaves your device except as map points sent to the route server.'));
    });
  }
  function exportPanel() {
    if (!S.route) return;
    const r = S.route;
    openPanel('Export', b => {
      const x = el('div', 'exp');
      const item = (t, d, fn) => { const bt = el('button', '', `<b>${esc(t)}</b><small>${esc(d)}</small>`); bt.onclick = fn; x.appendChild(bt); };
      item('GPX file (Strava, Komoot, Garmin, OsmAnd)', 'The exact line. In Strava on the web, open Routes and import it. Most route apps have an Import GPX button.', () => download('scrawl-' + slug() + '.gpx', gpx(), 'application/gpx+xml'));
      item('Open in Google Maps', `Turn-by-turn in Google Maps with ${S.set.gStops} stops along the word. Google picks its own streets between stops, so the word comes out rougher.`, () => window.open(gmapsUrl(), '_blank', 'noopener'));
      item('Copy the Google Maps link', 'Same as above, to paste into a message.', () => copy(gmapsUrl(), 'Google Maps link copied.'));
      item('KML file (Google My Maps, Google Earth)', 'The exact line. In Google My Maps, make a map, press Import and pick this file. It then shows in the Google Maps app under Saved, Maps.', () => download('scrawl-' + slug() + '.kml', kml(), 'application/vnd.google-earth.kml+xml'));
      item('Share picture', 'A poster of your word with its distance, for stories and chats.', sharePoster);
      item('Copy a link to this word', 'Opens Scrawl with the same word, place, size and mode. It includes the spot on the map.', () => copy(shareLink(), 'Link copied.'));
      item('Copy directions as text', 'Every turn as a list.', () => copy(r.steps.map((s, i) => `${i + 1}. ${s.text}${s.dist ? ' (' + fmtDist(s.dist) + ')' : ''}`).join('\n'), 'Directions copied.'));
      item('GeoJSON file', 'For maps and code (geojson.io, QGIS).', () => download('scrawl-' + slug() + '.geojson', geojson(), 'application/geo+json'));
      item('Save in this browser', 'Keeps it in My routes on this device.', saveRoute);
      b.appendChild(x);
      b.appendChild(el('p', 'help', 'After you finish, press Save my trace while following to get a GPX of where you really went, with times. Upload that to Strava as an activity to show the word on your profile.'));
    });
  }
  function dirsPanel() {
    if (!S.route) return;
    openPanel('Directions', b => {
      const ol = el('ol', 'dirs');
      S.route.steps.forEach(s => { const li = el('li', '', esc(s.text) + (s.dist ? ` <small>· ${esc(fmtDist(s.dist))}</small>` : '')); li.onclick = () => { map.setView(s.ll, 18); closePanel(); }; ol.appendChild(li); });
      b.appendChild(el('p', 'help', `${S.route.steps.length} steps over ${fmtDist(S.route.dist)}. Tap a step to see it on the map.`));
      b.appendChild(ol);
    });
  }
  function saveRoute() {
    const r = S.route; if (!r) return;
    const keep = Object.assign({}, r, { ll: rdpLL(r.ll, 1.5), guide: r.guide });
    S.routes.unshift(keep); if (S.routes.length > 20) S.routes.length = 20;
    persist(); toast('Saved in My routes on this device.');
  }
  function shapesPanel() {
    openPanel('Words and shapes', b => {
      const sh = el('div', 'shapes');
      ['♥', '★', '→', '!', '?', '+', '#', '@'].forEach(c => { const bt = el('button', '', c); bt.onclick = () => { setWord((S.word + c).slice(0, 14)); closePanel(); }; sh.appendChild(bt); });
      b.appendChild(el('p', 'help', 'Add a shape to your word, or use one alone.'));
      b.appendChild(sh);
      grp(b, 'Ideas');
      const o = el('div', 'set'), op = el('div', 'opts');
      ['HI', 'LOVE', 'RUN', 'GM', '5K', 'YES', 'MOM ♥', 'CAKE', '2027', 'HELLO'].forEach(w => { const bt = el('button', '', esc(w)); bt.onclick = () => { setWord(w); closePanel(); }; op.appendChild(bt); });
      o.appendChild(op); b.appendChild(o);
      b.appendChild(el('p', 'help', 'Short words in capitals work best. Letters with straight lines (E, H, L, T) suit grid streets. Round letters become boxes.'));
      grp(b, 'My routes');
      if (!S.routes.length) b.appendChild(el('p', 'help', 'Nothing saved yet. Use Export, then Save in this browser.'));
      S.routes.forEach((r, i) => {
        const row = el('div', 'set toggle');
        row.appendChild(el('div', '', `<div>${esc(r.drawn ? 'My drawing' : r.word)} · ${MODES[r.mode].icon} ${esc(fmtDist(r.dist))}</div><div class="help">${new Date(r.at).toLocaleDateString()} · ${r.fit}% match</div>`));
        const go = el('button', 'chip', 'Open'); go.onclick = () => { closePanel(); S.word = r.word || S.word; S.mode = r.mode; S.center = r.center; S.size = r.size; S.rot = r.rot; S.custom = r.drawn ? r.guide : null; syncInputs(); showRoute(Object.assign({}, r), true); };
        const del = el('button', 'chip', '✕'); del.setAttribute('aria-label', 'Delete'); del.onclick = () => { S.routes.splice(i, 1); persist(); shapesPanel(); };
        const w = el('div', 'btns'); w.style.margin = 0; w.append(go, del); row.appendChild(w); b.appendChild(row);
      });
    });
  }

  /* ---------- wiring ---------- */
  function setWord(w) { S.word = w; $('#word').value = w; if (S.custom) { S.custom = null; setDrawing(false); } clearRoute(); drawGuide(); persist(); }
  function syncInputs() {
    $('#word').value = S.word; $('#size').value = S.size; $('#rot').value = S.rot;
    document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode));
    drawGuide();
  }
  $('#word').addEventListener('input', e => { S.word = e.target.value.toUpperCase(); S.custom = null; clearRoute(); drawGuide(); persist(); fitSoon(); });
  $('#word').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); findRoute(); } });
  $('#size').addEventListener('input', e => { S.size = +e.target.value; clearRoute(); drawGuide(); });
  $('#size').addEventListener('change', () => { persist(); fitGuide(false); });
  $('#rot').addEventListener('input', e => { S.rot = +e.target.value; clearRoute(); drawGuide(); });
  $('#rot').addEventListener('change', persist);
  $('#modes').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const had = S.route && MODES[S.route.mode].osrm !== MODES[b.dataset.m].osrm;
    S.mode = b.dataset.m; persist(); syncInputs();
    if (S.route && !had) { S.route.mode = S.mode; showRoute(S.route); }
    else if (had) { clearRoute(); toast('Cycling uses different paths, so press Find the route again.'); }
  });
  $('#btnRoute').onclick = findRoute;
  $('#btnDraw').onclick = () => {
    if (drawing) { setDrawing(false); if (S.custom) toast('Press Find the route to put your drawing on the streets.'); return; }
    if (S.custom) { S.custom = null; clearRoute(); setDrawing(false); return; }
    setDrawing(true);
  };
  $('#btnBetter').onclick = betterFit;
  $('#btnExport').onclick = exportPanel;
  $('#btnDirs').onclick = dirsPanel;
  $('#btnEdit').onclick = () => { setView('plan'); };
  $('#btnGo').onclick = startFollow;
  $('#btnStop').onclick = () => { if (F.trace.length > 5 && !confirm('Stop following? Your trace stays saved until you start again.')) return; stopFollow(F.trace.length > 5); };
  $('#btnRecenter').onclick = () => { F.follow = !F.follow; $('#btnRecenter').classList.toggle('on', F.follow); if (F.follow && meDot) map.panTo(meDot.getLatLng()); };
  map.on('dragstart', () => { if (S.view === 'follow' && F.follow) { F.follow = false; $('#btnRecenter').classList.remove('on'); } });
  $('#btnSaveTrace').onclick = () => {
    if (F.trace.length < 2) return toast('Nothing recorded yet. Your trace starts once GPS finds you.');
    download('scrawl-' + slug() + '-trace.gpx', traceGpx(), 'application/gpx+xml');
    toast('Saved. Upload it to Strava as an activity to show your word.', 4500);
  };
  $('#btnSet').onclick = settings;
  $('#btnShapes').onclick = shapesPanel;
  $('#btnLocate').onclick = () => locate(S.view === 'plan' && !S.custom);
  $('#btnSearch').onclick = () => { const sb = $('#searchBar'); sb.hidden = !sb.hidden; if (!sb.hidden) $('#searchIn').focus(); };
  $('#searchForm').onsubmit = e => { e.preventDefault(); search($('#searchIn').value); };
  $('#btnHere').onclick = () => { $('#start').hidden = true; locate(true); };
  $('#btnElsewhere').onclick = () => { $('#start').hidden = true; $('#searchBar').hidden = false; $('#searchIn').focus(); };
  $('#grab').onclick = () => $('#sheet').classList.toggle('small');
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closePanel(); $('#searchBar').hidden = true; } });

  // shared link
  function fromHash() {
    if (!location.hash) return;
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.get('c')) return;
    const c = h.get('c').split(',').map(Number);
    if (c.length !== 2 || !c.every(isFinite)) return;
    S.word = (h.get('w') || S.word).toUpperCase().slice(0, 14); S.center = c;
    S.size = Math.max(80, Math.min(3000, +h.get('s') || S.size)); S.rot = Math.max(-90, Math.min(90, +h.get('r') || 0));
    if (MODES[h.get('m')]) S.mode = h.get('m');
    map.setView(c, 16); $('#start').hidden = true;
    history.replaceState(null, '', location.pathname);
    setTimeout(() => fitGuide(true), 60);
    if (S.view !== 'plan') clearRoute();
    S.custom = null; if (typeof syncInputs === 'function' && $('#word')) syncInputs();
    setTimeout(() => toast('Someone shared this word with you. Press Find the route.'), 400);
  }
  fromHash();
  if (S.center && location.hash === '') setTimeout(() => fitGuide(false), 50);
  addEventListener('hashchange', () => { fromHash(); setView('plan'); });
  if (S.center) $('#start').hidden = true;
  applyMapStyle(); syncInputs(); setView('plan');
  if (!S.center) { $('#startNote').textContent = 'Your location stays on your phone. Until you pick a place, the map shows Barcelona, whose grid of streets spells well.'; }

  window.__scrawl = { S, F, map, guideLL, waypoints, trimSpurs, fitScore, makeRoute, findRoute, betterFit, showRoute, gpx, kml, geojson, gmapsUrl, shareLink, poster, traceGpx, startFollow, stopFollow, onPos, buildSteps, layers, setDrawing, settings, exportPanel, dirsPanel, shapesPanel };
})();
