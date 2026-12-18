/* Drift: instruction decks and junction dice for walking without a destination, with a GPS trace and a way back. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { deck: 'classic', maxKm: 1.5, maxMin: 45, autoMin: 0, units: 'metric' };
  const store = Kit.store('drift.v1', D), S = store.set, persist = () => store.save();
  store.data.past = store.data.past || [];
  const P = Kit.panel(S, persist);

  const DECKS = {
    classic: ['The classic drift', [
      'Take the second turning on your left.', 'Walk towards the loudest sound you can hear.', 'Follow the street until something makes you smile, then turn right.',
      'Go the way most people are going.', 'Go the way fewest people are going, as long as it feels safe.', 'Find the oldest-looking building in sight and walk around it.',
      'Turn towards the sun. If there is no sun, towards the brightest sky.', 'Walk until you smell food. Go towards it.', 'Take the narrowest street you can see.',
      'Walk two blocks, then turn whichever way the wind is blowing.', 'Find something written by hand: a sign, a note, graffiti. Read it, then turn left.',
      'Walk uphill. If it is all flat, walk towards the tallest thing you can see.', 'Cross the street at the next safe crossing and keep going.',
      'Find a tree and stand under it for a minute. Then go the way its biggest branch points.', 'Follow a straight line for five minutes. Turn only when you must.',
      'Go somewhere you have walked past many times but never into: a lane, a park, a gate.', 'Stop and count ten different colours. Walk towards the rarest one.',
      'Take the first right, then the first left, then the first right.', 'Look for a bird. Walk the way it flies.', 'Find a place to sit for two minutes. Leave by a different way than you came.'
    ]],
    senses: ['Follow your senses', [
      'Close your eyes for ten seconds, somewhere safe. Walk towards the most interesting sound.', 'Walk until the ground under your feet changes.', 'Follow the shade.', 'Follow the sunniest side of the street.',
      'Walk towards a smell you can\'t name.', 'Find the quietest spot within five minutes. Stay there one minute.', 'Touch three different textures: bark, metal, stone. Turn after the third.',
      'Walk towards running water, a fountain, or the sound of one.', 'Follow a breeze: keep it on your face.', 'Find music: from a shop, a window, a street player. Go towards it.',
      'Walk until you can hear no traffic.', 'Look only up for one block (carefully). Turn where you see something odd.', 'Walk towards the warmest-looking light.'
    ]],
    colour: ['Hunt a colour', null],
    photo: ['Photo walk', [
      'Photograph a texture that looks like a map.', 'Find a door that is a different colour from its walls.', 'Photograph your shadow with something else\'s shadow.', 'Find a number between 1 and 10 written somewhere. Turn that many times.',
      'Photograph something that is broken but still working.', 'Find a reflection of the sky on the ground.', 'Photograph the same shape three times.', 'Find the smallest window you can.',
      'Photograph something someone left behind.', 'Find two signs that disagree.', 'Photograph a pattern made by repetition: railings, tiles, bricks.', 'Find a tiny garden: a pot, a crack with a plant, a balcony.'
    ]],
    dice: ['Pure dice', []]
  };
  const COLOURS = [['red', '#e23b3b'], ['yellow', '#f2c230'], ['blue', '#2f6fe0'], ['green', '#2fb04f'], ['white', '#f4f4f4'], ['orange', '#ff8a2a'], ['pink', '#ff6fb1'], ['purple', '#8e5ad9']];
  const st = { on: false, trace: [], dist: 0, t0: 0, cards: 0, start: null, last: null, head: null, used: [], timer: null, sim: null, warned: {} };

  /* ---------- map ---------- */
  const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([28.6139, 77.209], 15);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
  const line = L.polyline([], { color: '#ff9f43', weight: 5, opacity: .95 }).addTo(map);
  const me = L.circleMarker([0, 0], { radius: 8, color: '#fff', weight: 3, fillColor: '#ff9f43', fillOpacity: 1 });
  const home = L.circleMarker([0, 0], { radius: 7, color: '#ffd36b', weight: 3, fillColor: '#100d08', fillOpacity: 1 });
  const turns = L.layerGroup().addTo(map);

  /* ---------- geometry ---------- */
  const R = Math.PI / 180;
  const hav = (a, b) => { const dLa = (b[0] - a[0]) * R, dLo = (b[1] - a[1]) * R, x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin(dLo / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(x)); };
  const bearing = (a, b) => { const y = Math.sin((b[1] - a[1]) * R) * Math.cos(b[0] * R), x = Math.cos(a[0] * R) * Math.sin(b[0] * R) - Math.sin(a[0] * R) * Math.cos(b[0] * R) * Math.cos((b[1] - a[1]) * R); return (Math.atan2(y, x) / R + 360) % 360; };
  const dir8 = a => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(a / 45) % 8];
  const fmtD = m => S.units === 'imperial' ? (m < 400 ? Math.round(m * 3.281) + ' ft' : (m / 1609.34).toFixed(2) + ' mi') : (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2) + ' km');

  /* ---------- cards ---------- */
  function deal(kind, text, extra) {
    $('#card').hidden = false; $('#cKind').textContent = kind; $('#cText').textContent = text; $('#cTimer').textContent = extra || '';
    const c = $('#card'); c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
    if (navigator.vibrate) navigator.vibrate([30, 30, 30]);
    if (st.last) L.circleMarker([st.last[0], st.last[1]], { radius: 5, color: '#ffd36b', weight: 2, fillColor: '#ffd36b', fillOpacity: .9 }).bindTooltip(text).addTo(turns);
    st.cards++; $('#sCards').textContent = st.cards; st.lastCard = { kind, text };
  }
  function next() {
    if (S.deck === 'dice') return dice();
    if (S.deck === 'colour') {
      if (!st.colour || Math.random() < .25) { st.colour = COLOURS[Math.floor(Math.random() * COLOURS.length)]; $('#card').style.borderLeft = `10px solid ${st.colour[1]}`; return deal('Your colour: ' + st.colour[0], `Walk towards the nearest ${st.colour[0]} thing you can see. When you reach it, look for the next ${st.colour[0]} thing and go to that.`); }
      return deal('Colour hunt', `Keep hunting ${st.colour[0]}. If you can't see any, turn right and look again.`);
    }
    $('#card').style.borderLeft = '';
    const deck = DECKS[S.deck][1]; if (st.used.length >= deck.length) st.used = [];
    let i; do i = Math.floor(Math.random() * deck.length); while (st.used.includes(i));
    st.used.push(i); deal(DECKS[S.deck][0], deck[i]);
  }
  function dice() {
    const n = 1 + Math.floor(Math.random() * 6), faces = '⚀⚁⚂⚃⚄⚅';
    const what = n <= 2 ? 'Turn left.' : n <= 4 ? 'Go straight on.' : n === 5 ? 'Turn right.' : 'Your choice. Pick the way you would never pick.';
    deal(`At the junction you rolled ${faces[n - 1]} ${n}`, what);
  }

  /* ---------- the walk ---------- */
  function onPos(p) {
    const ll = [p.coords.latitude, p.coords.longitude], acc = p.coords.accuracy || 20, t = p.timestamp || Date.now();
    if (acc > 60 && st.trace.length) return;
    if (!st.start) { st.start = ll; home.setLatLng(ll).addTo(map); me.addTo(map); map.setView(ll, 17); }
    if (st.last) { const d = hav(st.last, ll); if (d < Math.max(4, acc * .35)) return; if (d / Math.max(1, (t - st.lastT) / 1000) > 12) return; st.dist += d; }
    st.last = ll; st.lastT = t; st.trace.push([+ll[0].toFixed(6), +ll[1].toFixed(6), t]);
    line.addLatLng(ll); me.setLatLng(ll); if (!map.getBounds().pad(-.2).contains(ll)) map.panTo(ll);
    stats();
  }
  function stats() {
    $('#sDist').textContent = fmtD(st.dist);
    if (!st.start || !st.last) return;
    const back = hav(st.last, st.start), b = bearing(st.last, st.start);
    $('#sBack').textContent = fmtD(back);
    $('#homeTxt').textContent = back < 25 ? 'You are back where you started' : `Start is ${fmtD(back)} ${dir8(b)}`;
    $('#arrow').style.transform = `rotate(${(b - (st.head == null ? 0 : st.head)) - 90}deg)`;
    if (back > S.maxKm * 1000 && !st.warned.far) { st.warned.far = 1; deal('Far enough', `You are ${fmtD(back)} from the start, past your ${fmtD(S.maxKm * 1000)} limit. The next instructions are up to you, but the arrow points home.`); $('#home').hidden = false; }
  }
  function tick() {
    if (!st.on) return;
    const s = (Date.now() - st.t0) / 1000; $('#sTime').textContent = Kit.clock(s);
    if (s > S.maxMin * 60 && !st.warned.time) { st.warned.time = 1; deal('Time to turn', `${S.maxMin} minutes of drifting. Start heading back; the arrow shows the way.`); $('#home').hidden = false; }
    if (S.autoMin && st.lastDeal && Date.now() - st.lastDeal > S.autoMin * 60000) { st.lastDeal = Date.now(); next(); }
    if (S.autoMin && st.lastDeal) { const left = S.autoMin * 60 - (Date.now() - st.lastDeal) / 1000; $('#cTimer').textContent = `Next one in ${Kit.clock(left)}`; }
  }
  function orient(e) { let h = null; if (e.webkitCompassHeading != null) h = e.webkitCompassHeading; else if (e.absolute && e.alpha != null) h = (360 - e.alpha) % 360; if (h != null) { st.head = h; stats(); } }
  async function go() {
    if (st.on) return end();
    if (!navigator.geolocation) return toast('This browser can\'t share its location.');
    try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission().catch(() => {}); } catch (e) {}
    window.addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', orient);
    reset(); st.on = true; st.t0 = Date.now();
    st.watch = navigator.geolocation.watchPosition(onPos, e => toast(e.code === 1 ? 'Drift needs your location to draw the walk. Allow it in your browser settings.' : 'Waiting for a GPS fix. Step outside if you can.', 5000), { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
    began();
  }
  function began() {
    st.timer = setInterval(tick, 1000); Kit.wake(true);
    $('#btnGo').textContent = 'End drift'; $('#btnGo').classList.add('on'); ['btnNext', 'btnDice', 'btnBack'].forEach(i => $('#' + i).disabled = false);
    st.lastDeal = Date.now(); next();
  }
  function reset() { st.trace = []; st.dist = 0; st.cards = 0; st.start = null; st.last = null; st.used = []; st.colour = null; st.warned = {}; line.setLatLngs([]); turns.clearLayers(); home.remove(); me.remove(); $('#home').hidden = true; }
  function end() {
    st.on = false; clearInterval(st.timer); clearInterval(st.sim); if (st.watch != null) navigator.geolocation.clearWatch(st.watch); st.watch = null; Kit.wake(false);
    $('#btnGo').textContent = 'Start drifting'; $('#btnGo').classList.remove('on'); ['btnNext', 'btnDice', 'btnBack'].forEach(i => $('#' + i).disabled = true);
    if (st.trace.length > 3 && st.dist > 30) {
      store.data.past.unshift({ t: st.t0, dist: Math.round(st.dist), secs: Math.round((Date.now() - st.t0) / 1000), cards: st.cards, deck: S.deck, trace: thin(st.trace, 400), demo: !!st.simOn });
      store.data.past = store.data.past.slice(0, 30);
      if (!persist()) toast('Couldn\'t save: the phone\'s storage for this page is full.');
      toast(`Saved: ${fmtD(st.dist)} in ${Kit.clock((Date.now() - st.t0) / 1000)}, ${st.cards} turns.`, 4500);
    }
    st.simOn = false; $('#card').hidden = true;
  }
  const thin = (tr, n) => { if (tr.length <= n) return tr; const k = tr.length / n, out = []; for (let i = 0; i < n; i++) out.push(tr[Math.floor(i * k)]); out.push(tr[tr.length - 1]); return out; };

  /* ---------- a walk without walking ---------- */
  function demo() {
    if (st.on) end(); reset(); st.on = true; st.simOn = true; st.t0 = Date.now();
    const c = map.getCenter(); let lat = c.lat, lon = c.lng, hd = Math.random() * 360, n = 0;
    began(); toast('A pretend walk, so you can see how Drift works without going out.', 4500);
    st.sim = setInterval(() => {
      n++; if (n % 14 === 0) { hd += [-90, 0, 90][Math.floor(Math.random() * 3)]; dice(); }
      const step = 9; lat += step * Math.cos(hd * R) / 111320; lon += step * Math.sin(hd * R) / (111320 * Math.cos(lat * R));
      onPos({ coords: { latitude: lat, longitude: lon, accuracy: 8 }, timestamp: Date.now() });
      if (n > 160) end();
    }, 220);
  }

  /* ---------- past drifts, export, settings ---------- */
  function gpx(w) {
    const pts = w.trace.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}"><time>${new Date(p[2]).toISOString()}</time></trkpt>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Drift on lappad" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>Drift ${new Date(w.t).toISOString().slice(0, 10)}</name><type>walking</type><trkseg>\n${pts}\n</trkseg></trk>\n</gpx>\n`;
  }
  function thumb(c, tr) {
    const g = c.getContext('2d'), d = 2; c.width = c.height = 64 * d; if (tr.length < 2) return;
    let a = 90, b = -90, e = 180, f = -180; tr.forEach(p => { a = Math.min(a, p[0]); b = Math.max(b, p[0]); e = Math.min(e, p[1]); f = Math.max(f, p[1]); });
    const k = Math.cos((a + b) / 2 * R), sp = Math.max(b - a, (f - e) * k, 1e-5), s = 52 * d / sp;
    g.strokeStyle = '#ff9f43'; g.lineWidth = 2.5 * d; g.lineJoin = 'round'; g.beginPath();
    tr.forEach((p, i) => { const x = 32 * d + ((p[1] - (e + f) / 2) * k) * s, y = 32 * d - (p[0] - (a + b) / 2) * s; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    g.fillStyle = '#ffd36b'; const p0 = tr[0]; g.beginPath(); g.arc(32 * d + ((p0[1] - (e + f) / 2) * k) * s, 32 * d - (p0[0] - (a + b) / 2) * s, 3.5 * d, 0, 7); g.fill();
  }
  function past() {
    P.open('Past drifts', b => {
      const list = store.data.past; if (!list.length) return P.note(b, 'Every drift you end is kept here with its squiggle.');
      const ul = el('ul', 'list thumbs');
      list.forEach((w, i) => {
        const li = el('li'), c = el('canvas'); thumb(c, w.trace); li.appendChild(c);
        li.appendChild(el('div', '', `<b>${fmtD(w.dist)}</b> · ${Kit.clock(w.secs)} · ${w.cards} turns<small>${Kit.when(w.t)} · ${esc(DECKS[w.deck] ? DECKS[w.deck][0] : w.deck)}${w.demo ? ' · pretend walk' : ''}</small>`));
        const sh = el('button', 'chip', 'Show'); sh.onclick = () => { P.close(); if (st.on) end(); reset(); line.setLatLngs(w.trace.map(p => [p[0], p[1]])); map.fitBounds(line.getBounds().pad(.2)); };
        const gx = el('button', 'chip', 'GPX'); gx.onclick = () => Kit.share(new Blob([gpx(w)], { type: 'application/gpx+xml' }), `drift-${new Date(w.t).toISOString().slice(0, 10)}.gpx`, 'Drift');
        const x = el('button', 'chip', '✕'); x.setAttribute('aria-label', 'Remove'); x.onclick = () => { list.splice(i, 1); persist(); past(); };
        li.append(sh, gx, x); ul.appendChild(li);
      });
      b.appendChild(ul);
    });
  }
  $('#btnPast').onclick = past;
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'Deck', 'deck', Object.entries(DECKS).map(([k, v]) => [k, v[0]]), 'Classic is the Situationist drift: let the city pull you. Dice is the purest: only junction rolls.', () => { st.used = []; st.colour = null; });
    P.range(b, 'Nudge me back after', 'maxMin', 10, 180, 5, v => v + ' min');
    P.range(b, 'Or when I am this far away', 'maxKm', .3, 10, .1, v => fmtD(v * 1000));
    P.opts(b, 'Deal a new instruction by itself', 'autoMin', [[0, 'Only when I ask'], [3, 'Every 3 min'], [5, 'Every 5 min'], [10, 'Every 10 min']]);
    P.opts(b, 'Units', 'units', [['metric', 'Metres'], ['imperial', 'Feet and miles']], null, stats);
    P.grp(b, 'Try it'); P.button(b, 'Pretend walk on the map', () => { P.close(); demo(); });
    P.grp(b, 'About'); P.note(b, 'The dérive, or drift, comes from 1950s Paris: walking with no goal, letting streets, sounds and moods pull you. Drift deals the pull. Skip any instruction that would take you somewhere unsafe, private or unwelcoming.');
  });
  $('#btnGo').onclick = go; $('#btnNext').onclick = () => { st.lastDeal = Date.now(); next(); }; $('#btnDice').onclick = () => { st.lastDeal = Date.now(); dice(); };
  $('#btnBack').onclick = () => { $('#home').hidden = !$('#home').hidden; if (st.start && st.last) map.fitBounds(L.latLngBounds([st.start, st.last]).pad(.3)); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); if (navigator.geolocation) navigator.geolocation.getCurrentPosition(p => map.setView([p.coords.latitude, p.coords.longitude], 16), () => {}, { timeout: 10000, maximumAge: 6e5 }); };
  if (store.data.seen) $('#start').hidden = true;
  window.__drift = { st, S, onPos, demo, end, next, dice, gpx, past };
})();
