/* Wander: Wikipedia geosearch around you, a loop through the most interesting places that fits the time you have
   (nearest-neighbour then 2-opt), live arrival with the story read aloud, GPX and a Google Maps walking link. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mins: 60, lang: 'en', speak: true, mystery: false, pace: 4.5 };
  const store = Kit.store('wander.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { me: null, start: null, places: [], tour: [], at: 0, walking: false, watch: null, demo: false, spoken: new Set() };
  const R = 6371000, rad = x => x * Math.PI / 180;
  const dist = (a, b) => { const dl = rad(b.lat - a.lat), dn = rad(b.lon - a.lon), h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const km = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';

  /* ---------- map ---------- */
  const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([28.6139, 77.209], 15);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · stories © Wikipedia' }).addTo(map);
  const layer = L.layerGroup().addTo(map); let meMk = null, line = null;

  /* ---------- places ---------- */
  async function wiki(lat, lon) {
    const base = `https://${S.lang}.wikipedia.org/w/api.php?format=json&origin=*`;
    const radius = Math.min(10000, Math.round(S.mins / 60 * S.pace * 1000 * 0.55));
    const g = await fetch(`${base}&action=query&list=geosearch&gscoord=${lat.toFixed(5)}|${lon.toFixed(5)}&gsradius=${Math.max(800, radius)}&gslimit=80`).then(r => r.json());
    const list = (g.query && g.query.geosearch) || [];
    if (!list.length) return [];
    const ids = list.map(x => x.pageid);
    const info = {};
    for (let i = 0; i < ids.length; i += 20) {
      const j = await fetch(`${base}&action=query&prop=extracts|pageimages|info&exintro=1&explaintext=1&exsentences=4&piprop=thumbnail&pithumbsize=240&inprop=url&pageids=${ids.slice(i, i + 20).join('|')}`).then(r => r.json());
      Object.assign(info, (j.query && j.query.pages) || {});
    }
    return list.map(x => { const p = info[x.pageid] || {}; return { id: x.pageid, name: x.title, lat: x.lat, lon: x.lon, text: (p.extract || '').trim(), img: p.thumbnail && p.thumbnail.source, url: p.fullurl || `https://${S.lang}.wikipedia.org/?curid=${x.pageid}` }; })
      .filter(p => p.text.length > 60 && !/^(List of|Lists of)/.test(p.name));
  }
  function demoPlaces(c) {
    const names = ['The old stepwell', 'Clock tower', 'Lantern market', 'Tomb of a forgotten poet', 'The first cinema', 'Banyan crossing', 'Printing press museum', 'Water tower', 'Courtyard mosque', 'Railway workshop'];
    let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return names.map((n, i) => ({ id: i + 1, name: n, lat: c.lat + (r() - .5) * .014, lon: c.lon + (r() - .5) * .016, text: `${n} is a made-up stop for this demo. On a real tour, this is where the first few lines of its Wikipedia article appear and are read aloud when you arrive.`, img: null, url: 'https://www.wikipedia.org/' }));
  }
  // weigh each place by how much there is to say about it
  const score = p => Math.min(1, p.text.length / 600) + (p.img ? .4 : 0);
  function plan(places, home) {
    const budget = S.mins / 60 * S.pace * 1000, stopCost = 4 * 60 / 3600 * S.pace * 1000; // each stop costs about 4 minutes of walking
    const cand = places.filter(p => dist(home, p) < budget * .48).sort((a, b) => score(b) - score(a)).slice(0, 30);
    let route = [];
    const len = rt => { let d = 0, prev = home; rt.forEach(p => { d += dist(prev, p) * 1.3; prev = p; }); return d + dist(prev, home) * 1.3 + rt.length * stopCost; };
    // cheapest-insertion with a value for money rule: keep adding the place that brings the most story per extra metre
    let left = cand.slice();
    while (left.length) {
      let pick = null, pv = -1, pr = null;
      left.forEach(p => {
        let best = null, bl = Infinity;
        for (let i = 0; i <= route.length; i++) { const t = route.slice(0, i).concat([p], route.slice(i)), l = len(t); if (l < bl) { bl = l; best = t; } }
        if (bl > budget) return;
        const v = (score(p) + 0.3) / (bl - len(route) + 150);
        if (v > pv) { pv = v; pick = p; pr = best; }
      });
      if (!pick) break;
      route = pr; left = left.filter(p => p !== pick);
    }
    // 2-opt to untangle crossings
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < route.length - 1; i++) for (let j = i + 1; j < route.length; j++) { const t = route.slice(0, i).concat(route.slice(i, j + 1).reverse(), route.slice(j + 1)); if (len(t) < len(route) - 1) { route = t; improved = true; } }
    }
    return { route, len: len(route) - route.length * stopCost, total: len(route) };
  }

  /* ---------- making a tour ---------- */
  async function make(demo) {
    st.demo = !!demo;
    const here = st.me || (demo ? { lat: 28.6562, lon: 77.2410 } : null);
    if (!here) return locate(true);
    $('#cue').textContent = demo ? 'Making a demo tour…' : 'Looking for places nearby…';
    try { st.places = demo ? demoPlaces(here) : await wiki(here.lat, here.lon); }
    catch (e) { $('#cue').textContent = ''; return toast('Could not reach Wikipedia. Check the connection and try again.'); }
    if (st.places.length < 2) { $('#cue').textContent = ''; return toast('Not enough documented places around here. Try a longer walk in Settings.', 4500); }
    st.start = here; const p = plan(st.places, here); st.tour = p.route; st.at = 0; st.spoken.clear();
    if (!st.tour.length) { $('#cue').textContent = ''; return toast('Nothing fits in that time. Allow a longer walk in Settings.'); }
    $('#sStops').textContent = st.tour.length; $('#sDist').textContent = km(p.len); $('#sTime').textContent = Math.round(p.total / (S.pace * 1000) * 60) + ' min';
    $('#btnWalk').disabled = $('#btnOut').disabled = false; $('#btnGo').textContent = 'New tour';
    $('#cue').textContent = demo ? 'Demo: made-up stops around Old Delhi' : `${st.places.length} places found; ${st.tour.length} fit your ${S.mins} minutes`;
    store.data.last = { start: here, tour: st.tour, t: Date.now() }; persist();
    drawTour(true); nextInfo();
  }
  function drawTour(fit) {
    layer.clearLayers();
    const pts = [[st.start.lat, st.start.lon], ...st.tour.map(p => [p.lat, p.lon]), [st.start.lat, st.start.lon]];
    line = L.polyline(pts, { color: '#b8f28a', weight: 4, opacity: .85, dashArray: '8 8' }).addTo(layer);
    L.circleMarker([st.start.lat, st.start.lon], { radius: 7, color: '#fff', fillColor: '#ffb347', fillOpacity: 1 }).bindTooltip('Start and finish').addTo(layer);
    st.tour.forEach((p, i) => {
      const done = i < st.at, next = i === st.at && st.walking;
      const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="pin${done ? ' done' : ''}${next ? ' next' : ''}">${i + 1}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }) }).addTo(layer);
      m.on('click', () => story(i));
    });
    if (fit) map.fitBounds(line.getBounds(), { padding: [30, 30] });
  }
  const shown = (p, i) => S.mystery && i >= st.at ? `Stop ${i + 1}: a mystery` : p.name;
  function story(i) {
    const p = st.tour[i];
    P.open(`Stop ${i + 1} of ${st.tour.length}`, b => {
      const hide = S.mystery && i >= st.at && !st.spoken.has(i);
      const d = el('div', 'story');
      d.innerHTML = hide ? `<h3>A mystery</h3><p>Walk to the marker to find out what this is. ${st.me ? km(dist(st.me, p)) + ' away.' : ''}</p>` : `${p.img ? `<img src="${esc(p.img)}" alt="">` : ''}<h3>${esc(p.name)}</h3><p>${esc(p.text)}</p>`;
      b.appendChild(d);
      const rb = el('div', 'rowbtns'); b.appendChild(rb);
      if (!hide) { P.button(rb, 'Read it aloud', () => say(p)); const a = el('a', 'chip', st.demo ? 'About Wikipedia' : 'Full article'); a.href = p.url; a.target = '_blank'; a.rel = 'noopener'; a.style.textDecoration = 'none'; rb.appendChild(a); }
      P.button(rb, 'Skip this stop', () => { st.tour.splice(i, 1); if (st.at > i) st.at--; drawTour(); nextInfo(); P.close(); $('#sStops').textContent = st.tour.length; });
    });
  }
  function list() {
    if (!st.tour.length) return toast('Make a tour first.');
    P.open('Your stops', b => {
      const ul = el('ul', 'list'); b.appendChild(ul);
      st.tour.forEach((p, i) => { const li = el('li'); li.style.cursor = 'pointer'; li.innerHTML = `<span class="pin${i < st.at ? ' done' : ''}">${i + 1}</span><div>${esc(shown(p, i))}<small>${st.me ? km(dist(st.me, p)) + ' from you' : ''}</small></div>`; li.onclick = () => story(i); ul.appendChild(li); });
      const rb = el('div', 'rowbtns'); b.appendChild(rb);
      P.button(rb, 'Save GPX', () => Kit.share(new Blob([gpx()], { type: 'application/gpx+xml' }), `wander-${Kit.stamp()}.gpx`, 'Wander'));
    });
  }
  $('#btnList').onclick = list;
  function gpx() {
    const wpt = st.tour.map((p, i) => `<wpt lat="${p.lat}" lon="${p.lon}"><name>${i + 1}. ${esc(p.name)}</name></wpt>`).join('\n');
    const trk = [st.start, ...st.tour, st.start].map(p => `<trkpt lat="${p.lat}" lon="${p.lon}"></trkpt>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Wander on lappad" xmlns="http://www.topografix.com/GPX/1/1">\n${wpt}\n<trk><name>Wander tour</name><type>walking</type><trkseg>${trk}</trkseg></trk>\n</gpx>\n`;
  }
  $('#btnOut').onclick = () => {
    const f = p => p.lat.toFixed(6) + ',' + p.lon.toFixed(6), rest = st.tour.slice(st.at, st.at + 9);
    const u = `https://www.google.com/maps/dir/?api=1&origin=${f(st.me || st.start)}&destination=${f(st.start)}&waypoints=${rest.map(f).join('%7C')}&travelmode=walking`;
    window.open(u, '_blank', 'noopener');
    if (st.tour.length - st.at > 9) toast('Google Maps takes 9 stops at a time; the rest stay here.');
  };

  /* ---------- walking ---------- */
  function say(p) {
    if (!('speechSynthesis' in window)) return toast('This browser cannot read aloud.');
    speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(`${p.name}. ${p.text}`); u.lang = S.lang; u.rate = 1; speechSynthesis.speak(u);
  }
  function onPos(lat, lon, acc) {
    st.me = { lat, lon, acc };
    if (!meMk) meMk = L.marker([lat, lon], { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), zIndexOffset: 1000 }).addTo(map);
    else meMk.setLatLng([lat, lon]);
    if (!st.walking || !st.tour.length) return nextInfo();
    const p = st.tour[st.at];
    if (p && dist(st.me, p) < Math.max(45, Math.min(90, (acc || 30) * 1.2))) arrive();
    nextInfo();
    if (st.follow) map.panTo([lat, lon], { animate: true });
  }
  function arrive() {
    const i = st.at, p = st.tour[i]; if (!p || st.spoken.has(i)) return;
    st.spoken.add(i); st.at++;
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    if (S.speak) say(p);
    toast(`You reached ${p.name}.`, 3500); drawTour(); story(i);
    if (st.at >= st.tour.length) { $('#cue').textContent = 'Last stop done. Head back to the start.'; }
  }
  function nextInfo() {
    const p = st.tour[st.at];
    if (!p) { $('#sNext').textContent = st.tour.length ? (st.me && st.start ? km(dist(st.me, st.start)) : '–') : '–'; $('#sNextL').textContent = st.tour.length ? 'back to start' : 'to the next'; return; }
    $('#sNext').textContent = st.me ? km(dist(st.me, p)) : '–'; $('#sNextL').textContent = `to stop ${st.at + 1}`;
    if (st.walking) $('#cue').textContent = `Next: ${shown(p, st.at)}`;
  }
  function locate(thenMake) {
    if (!navigator.geolocation) return toast('This device has no location. Try the demo.');
    $('#cue').textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(p => { onPos(p.coords.latitude, p.coords.longitude, p.coords.accuracy); map.setView([p.coords.latitude, p.coords.longitude], 15); if (thenMake) make(false); },
      () => { $('#cue').textContent = ''; toast('Location was refused or unavailable. Try the demo to see how it works.', 4500); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  function walk() {
    if (st.walking) { st.walking = false; if (st.watch != null) navigator.geolocation.clearWatch(st.watch); st.watch = null; Kit.wake(false); $('#btnWalk').textContent = 'Start walking'; $('#btnWalk').setAttribute('aria-pressed', false); drawTour(); return; }
    st.walking = true; st.follow = true; Kit.wake(true); $('#btnWalk').textContent = 'Pause'; $('#btnWalk').setAttribute('aria-pressed', true);
    if (S.speak && 'speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(''); speechSynthesis.speak(u); }
    if (!st.demo && navigator.geolocation) st.watch = navigator.geolocation.watchPosition(p => onPos(p.coords.latitude, p.coords.longitude, p.coords.accuracy), () => toast('Lost the location signal.'), { enableHighAccuracy: true, maximumAge: 5000 });
    drawTour(); nextInfo();
  }
  map.on('dragstart', () => { st.follow = false; });
  $('#btnWalk').onclick = walk;
  $('#btnGo').onclick = () => st.me || st.demo ? make(st.demo && !st.me) : locate(true);

  /* ---------- settings ---------- */
  $('#btnSet').onclick = () => P.open('Wander', b => {
    P.opts(b, 'Time you have', 'mins', [[30, '30 min'], [60, '1 hour'], [90, '1½ hours'], [120, '2 hours']], 'Includes about 4 minutes at each stop.');
    P.opts(b, 'Walking pace', 'pace', [[3.5, 'Strolling'], [4.5, 'Normal'], [5.5, 'Brisk']]);
    P.opts(b, 'Stories in', 'lang', [['en', 'English'], ['hi', 'हिन्दी'], ['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español'], ['ja', '日本語']], 'Which Wikipedia to use. Places with no article in that language are skipped.');
    P.toggle(b, 'Read each story aloud when I arrive', 'speak');
    P.toggle(b, 'Mystery mode', 'mystery', 'Stop names stay hidden until you reach them.', () => { if (st.tour.length) drawTour(); });
    P.note(b, 'Stops are chosen for how much there is to tell about them, then put in an order that makes a loop without doubling back. The straight dashed lines are only a guide: Open in Maps gives walking directions along real streets.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); locate(true); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); st.demo = true; make(true); };
  if (store.data.seen) $('#start').hidden = true;
  window.__wander = { S, st, plan, make, onPos, arrive, gpx, dist, demoPlaces, walk, story, list, map };
})();
