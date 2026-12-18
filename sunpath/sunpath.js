/* Sunpath: where the sun is at any hour of any day, on a sky map or over the camera, and how much direct sun a window gets. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { lat: null, lon: null, place: '', tz: '', winAz: null, winHalf: 60, winAlt: 10, fov: 62, headOff: 0, clock: '' };
  const store = Kit.store('sunpath.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const R = Math.PI / 180;
  const st = { t: new Date(), live: true, view: 'sky', head: null, pitch: 0, roll: 0, rawHead: null };
  const tz = () => S.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;

  /* ---------- the sun ---------- */
  function sun(date, lat, lon) {
    const n = date.getTime() / 864e5 + 2440587.5 - 2451545.0;
    const L = (280.460 + 0.9856474 * n) % 360, g = (357.528 + 0.9856003 * n) * R;
    const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * R, eps = (23.439 - 4e-7 * n) * R;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
    const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
    const H = ((gmst * 15 + lon) * R - ra), phi = lat * R;
    let alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / R;
    const az = (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / R + 180 + 360) % 360;
    if (alt > -1) alt += 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * R) / 60; // the air bends light near the horizon
    return { alt, az };
  }
  // the moment local midnight falls in a time zone
  function offset(t, zone) {
    const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(t)).forEach(x => p[x.type] = +x.value);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(t / 1000) * 1000;
  }
  function midnight(t) {
    const z = tz(), p = {}; new Intl.DateTimeFormat('en-US', { timeZone: z, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(t)).forEach(x => p[x.type] = +x.value);
    const guess = Date.UTC(p.year, p.month - 1, p.day); return guess - offset(guess, z);
  }
  const fmtT = d => new Date(d).toLocaleTimeString(undefined, { timeZone: tz(), hour: 'numeric', minute: '2-digit', hour12: S.clock ? S.clock === '12' : undefined });
  const fmtD = d => new Date(d).toLocaleDateString(undefined, { timeZone: tz(), day: 'numeric', month: 'short' });
  const hm = m => `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min`;
  const inWin = s => S.winAz != null && s.alt > Math.max(0, S.winAlt) && Math.abs(((s.az - S.winAz + 540) % 360) - 180) <= S.winHalf;
  // walk a day minute by minute
  function day(t0) {
    const out = { rise: null, set: null, light: 0, win: 0, winFrom: null, winTo: null, noon: null, golden: [], max: -90 };
    let prev = null, wasIn = false;
    for (let m = 0; m <= 1440; m += 2) {
      const t = t0 + m * 6e4, s = sun(new Date(t), S.lat, S.lon);
      if (prev) {
        if (prev.alt < -.833 && s.alt >= -.833 && out.rise == null) out.rise = t;
        if (prev.alt >= -.833 && s.alt < -.833) out.set = t;
      }
      if (s.alt > -.833 && m < 1440) out.light += 2;
      if (s.alt > out.max) { out.max = s.alt; out.noon = t; }
      const w = inWin(s); if (w) { out.win += 2; if (out.winFrom == null) out.winFrom = t; out.winTo = t; }
      wasIn = w; prev = s;
    }
    return out;
  }

  /* ---------- drawing ---------- */
  const cv = $('#sky'), cx = cv.getContext('2d');
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); } return d; }
  function path(t0) { const a = []; for (let m = 0; m <= 1440; m += 10) a.push(sun(new Date(t0 + m * 6e4), S.lat, S.lon)); return a; }
  function solstice(month) { const y = new Date(st.t).getUTCFullYear(); return midnight(Date.UTC(y, month, 21, 12)); }
  function draw() {
    const d = size(), w = cv.width, h = cv.height; cx.clearRect(0, 0, w, h);
    if (S.lat == null) return;
    if (st.view === 'cam') return drawCam(d, w, h);
    const r = Math.min(w, h) * .43, ox = w / 2, oy = h * .52;
    const rot = st.head != null && S.followCompass ? -st.head : 0;
    const P2 = s => { const rr = (90 - Math.max(-2, s.alt)) / 90 * r, a = (s.az + rot) * R; return [ox + Math.sin(a) * rr, oy - Math.cos(a) * rr]; };
    // ground and sky
    const g = cx.createRadialGradient(ox, oy, 0, ox, oy, r); g.addColorStop(0, '#24456b'); g.addColorStop(1, '#0d1a2b');
    cx.fillStyle = g; cx.beginPath(); cx.arc(ox, oy, r, 0, 7); cx.fill();
    // window: the part of the sky the window can't see is shaded
    if (S.winAz != null) {
      cx.save(); cx.beginPath(); cx.arc(ox, oy, r, 0, 7); cx.clip(); cx.fillStyle = 'rgba(0,0,0,.55)'; cx.fillRect(0, 0, w, h);
      cx.globalCompositeOperation = 'destination-out'; cx.beginPath();
      const a0 = (S.winAz - S.winHalf + rot - 90) * R, a1 = (S.winAz + S.winHalf + rot - 90) * R, rr = (90 - Math.max(0, S.winAlt)) / 90 * r;
      cx.moveTo(ox, oy); cx.arc(ox, oy, rr, a0, a1); cx.closePath(); cx.fill(); cx.restore();
      cx.strokeStyle = 'rgba(255,194,61,.5)'; cx.setLineDash([5 * d, 5 * d]); cx.lineWidth = 1.5 * d; cx.beginPath(); cx.moveTo(ox, oy); cx.arc(ox, oy, rr, a0, a1); cx.closePath(); cx.stroke(); cx.setLineDash([]);
    }
    // rings and directions
    cx.strokeStyle = 'rgba(255,255,255,.12)'; cx.lineWidth = d;
    for (const a of [30, 60]) { cx.beginPath(); cx.arc(ox, oy, (90 - a) / 90 * r, 0, 7); cx.stroke(); }
    cx.fillStyle = '#cfd6e6'; cx.font = `700 ${13 * d}px system-ui`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([l, a]) => { const q = P2({ alt: -9, az: a }); cx.fillText(l, q[0], q[1]); });
    // the paths
    const line = (pts, col, wd, dash) => { cx.strokeStyle = col; cx.lineWidth = wd * d; cx.setLineDash(dash || []); cx.beginPath(); let on = false; for (const s of pts) { if (s.alt < 0) { on = false; continue; } const q = P2(s); on ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]); on = true; } cx.stroke(); cx.setLineDash([]); };
    line(path(solstice(5)), 'rgba(255,122,61,.55)', 1.5, [6 * d, 5 * d]);
    line(path(solstice(11)), 'rgba(110,170,255,.6)', 1.5, [6 * d, 5 * d]);
    const t0 = midnight(st.t), today = path(t0); line(today, '#ffc23d', 3);
    cx.font = `${11 * d}px system-ui`;
    for (let hr = 0; hr < 24; hr++) { const s = sun(new Date(t0 + hr * 36e5), S.lat, S.lon); if (s.alt < 0) continue; const q = P2(s); cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(q[0], q[1], 2.5 * d, 0, 7); cx.fill(); cx.fillStyle = 'rgba(255,255,255,.75)'; cx.fillText(fmtT(t0 + hr * 36e5).replace(':00', ''), q[0], q[1] - 11 * d); }
    const now = sun(st.t, S.lat, S.lon);
    if (now.alt > -2) { const q = P2(now); const gg = cx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 22 * d); gg.addColorStop(0, '#fff6cc'); gg.addColorStop(.35, '#ffc23d'); gg.addColorStop(1, 'rgba(255,194,61,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(q[0], q[1], 22 * d, 0, 7); cx.fill(); }
    cx.fillStyle = 'rgba(255,255,255,.6)'; cx.textAlign = 'left'; cx.font = `${11 * d}px system-ui`;
    cx.fillText('— today   - - 21 June   - - 21 Dec', 10 * d, h - 12 * d);
  }
  function drawCam(d, w, h) {
    if (st.head == null) { cx.fillStyle = 'rgba(0,0,0,.5)'; cx.fillRect(0, h / 2 - 30 * d, w, 60 * d); cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.font = `${14 * d}px system-ui`; cx.fillText('Waiting for the compass… move the phone in a figure of eight.', w / 2, h / 2); return; }
    const fovH = S.fov * (w > h ? 1 : w / h * 1.333), fovV = fovH * h / w, head = (st.head + S.headOff + 360) % 360;
    const P2 = s => { const dx = ((s.az - head + 540) % 360) - 180, dy = s.alt - st.pitch; return [w / 2 + dx / fovH * w, h / 2 - dy / fovV * h, Math.abs(dx) < fovH]; };
    cx.save(); cx.translate(w / 2, h / 2); cx.rotate(-st.roll * R); cx.translate(-w / 2, -h / 2);
    // horizon and compass ticks
    const hz = h / 2 + st.pitch / fovV * h; cx.strokeStyle = 'rgba(255,255,255,.5)'; cx.lineWidth = d; cx.beginPath(); cx.moveTo(-w, hz); cx.lineTo(2 * w, hz); cx.stroke();
    cx.fillStyle = '#fff'; cx.font = `700 ${12 * d}px system-ui`; cx.textAlign = 'center';
    for (let a = 0; a < 360; a += 15) { const q = P2({ az: a, alt: 0 }); if (!q[2]) continue; const big = a % 45 === 0; cx.fillRect(q[0] - d / 2, hz - (big ? 10 : 5) * d, d, (big ? 20 : 10) * d); if (big) cx.fillText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][a / 45], q[0], hz + 24 * d); }
    const line = (t0, col, wd) => { cx.strokeStyle = col; cx.lineWidth = wd * d; cx.beginPath(); let on = false, last = null; for (let m = 0; m <= 1440; m += 5) { const s = sun(new Date(t0 + m * 6e4), S.lat, S.lon); if (s.alt < -1) { on = false; continue; } const q = P2(s); if (last && Math.abs(q[0] - last[0]) > w) on = false; on ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]); on = true; last = q; } cx.stroke(); };
    line(solstice(5), 'rgba(255,122,61,.8)', 2); line(solstice(11), 'rgba(110,170,255,.85)', 2);
    const t0 = midnight(st.t); line(t0, '#ffc23d', 4);
    cx.font = `700 ${12 * d}px system-ui`;
    for (let hr = 0; hr < 24; hr++) { const s = sun(new Date(t0 + hr * 36e5), S.lat, S.lon); if (s.alt < -1) continue; const q = P2(s); if (!q[2]) continue; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(q[0], q[1], 4 * d, 0, 7); cx.fill(); cx.fillText(fmtT(t0 + hr * 36e5).replace(':00', ''), q[0], q[1] - 12 * d); }
    const now = sun(st.t, S.lat, S.lon), q = P2(now);
    if (q[2]) { const gg = cx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 30 * d); gg.addColorStop(0, '#fff'); gg.addColorStop(.4, '#ffc23d'); gg.addColorStop(1, 'rgba(255,194,61,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(q[0], q[1], 30 * d, 0, 7); cx.fill(); }
    else { cx.fillStyle = '#ffc23d'; cx.font = `800 ${15 * d}px system-ui`; const dx = ((now.az - head + 540) % 360) - 180; cx.fillText(dx > 0 ? 'Sun this way →' : '← Sun this way', w / 2, h * .8); }
    cx.restore();
  }

  /* ---------- numbers ---------- */
  function update() {
    if (S.lat == null) return;
    const t0 = midnight(st.t), dd = day(t0), s = sun(st.t, S.lat, S.lon);
    $('#hTime').textContent = `${fmtD(st.t)}, ${fmtT(st.t)}`;
    const shadow = s.alt > 0.5 ? (1 / Math.tan(s.alt * R)) : null;
    $('#hSun').textContent = s.alt < -.833 ? `Sun is down (${Math.round(-s.alt)}° below the horizon)` : `Sun ${Math.round(s.alt)}° up, towards ${compass(s.az)} (${Math.round(s.az)}°)` + (shadow != null && shadow < 50 ? ` · a 1 m stick casts ${shadow.toFixed(1)} m of shadow` : '');
    $('#hPlace').textContent = S.place + (S.tz && S.tz !== Intl.DateTimeFormat().resolvedOptions().timeZone ? ' · local time there' : '');
    $('#sRise').textContent = dd.rise ? fmtT(dd.rise) : (dd.max > 0 ? 'no night' : 'none');
    $('#sSet').textContent = dd.set ? fmtT(dd.set) : (dd.max > 0 ? 'no night' : 'none');
    $('#sLen').textContent = hm(dd.light);
    $('#sWin').textContent = S.winAz == null ? 'set it' : (dd.win ? hm(dd.win) : 'none');
    $('#sWin').title = dd.win ? `${fmtT(dd.winFrom)} to ${fmtT(dd.winTo)}` : '';
    const doy = Math.floor((midnight(st.t) - midnight(Date.UTC(new Date(st.t).getUTCFullYear(), 0, 1, 12))) / 864e5);
    $('#rDay').value = Math.max(0, Math.min(364, doy)); $('#lDay').textContent = fmtD(st.t);
    $('#rMin').value = Math.round((st.t - t0) / 6e4); $('#lMin').textContent = st.live ? 'now' : fmtT(st.t);
    st.dd = dd; draw();
  }
  const compass = a => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(a / 45) % 8];
  $('#rDay').oninput = e => { st.live = false; const y = new Date(st.t).getUTCFullYear(), t0 = midnight(st.t), mins = (st.t - t0) / 6e4; const nd = midnight(Date.UTC(y, 0, 1, 12) + (+e.target.value) * 864e5); st.t = new Date(nd + mins * 6e4); update(); };
  $('#rMin').oninput = e => { st.live = false; st.t = new Date(midnight(st.t) + (+e.target.value) * 6e4); update(); };
  $('#btnNow').onclick = () => { st.live = true; st.t = new Date(); update(); };
  setInterval(() => { if (st.live) { st.t = new Date(); update(); } }, 30000);

  /* ---------- place ---------- */
  function setPlace(lat, lon, name, zone) { S.lat = lat; S.lon = lon; S.place = name; S.tz = zone || ''; persist(); $('#start').hidden = true; update(); }
  function here() {
    if (!navigator.geolocation) return toast('This browser can\'t share its location. Pick a city instead.');
    toast('Finding you…');
    navigator.geolocation.getCurrentPosition(p => setPlace(+p.coords.latitude.toFixed(4), +p.coords.longitude.toFixed(4), 'Your location', ''), () => { toast('Couldn\'t get your location. Pick a city instead.', 4000); pick(); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 6e5 });
  }
  let CITIES = null;
  async function pick() {
    if (!CITIES) try { CITIES = await (await fetch('../lib/world/cities.json')).json(); } catch (e) { CITIES = []; }
    P.open('Place', b => {
      P.button(b, 'Use my location', () => { P.close(); here(); }, 'go small');
      const i = el('input'); i.type = 'text'; i.placeholder = 'Search a city'; i.setAttribute('aria-label', 'Search a city'); const s = el('div', 'set'); s.appendChild(i); b.appendChild(s);
      const list = el('div', 'cities'); b.appendChild(list);
      const show = q => { list.innerHTML = ''; q = q.trim().toLowerCase(); CITIES.filter(c => !q || c[0].toLowerCase().includes(q) || c[1].toLowerCase().includes(q)).slice(0, 40).forEach(c => { const bt = el('button', '', `${esc(c[0])} <small>${esc(c[1])}</small>`); bt.onclick = () => { P.close(); setPlace(c[2], c[3], `${c[0]}, ${c[1]}`, c[5]); }; list.appendChild(bt); }); };
      i.oninput = () => show(i.value); show('');
      P.note(b, 'Times show in the local time of the city you pick. With "Use my location", they show in your phone\'s time.');
    });
  }
  $('#btnHere').onclick = here; $('#btnPick').onclick = pick; $('#btnPlace').onclick = pick;

  /* ---------- sensors ---------- */
  let offIOS = null;
  function orient(e) {
    let a = e.alpha, b = e.beta, g = e.gamma; if (a == null || b == null) return;
    if (e.webkitCompassHeading != null) { if (Math.abs(b) < 35) offIOS = (360 - e.webkitCompassHeading - a + 720) % 360; if (offIOS == null) offIOS = (360 - e.webkitCompassHeading - a + 720) % 360; a = (a + offIOS) % 360; }
    else if (!e.absolute && e.type !== 'deviceorientationabsolute') return;
    // where the back camera points: minus the screen's z axis, turned into north/east/up
    const ca = Math.cos(a * R), sa = Math.sin(a * R), cb = Math.cos(b * R), sb = Math.sin(b * R), cg = Math.cos(g * R), sg = Math.sin(g * R);
    const vx = -(ca * sg + sa * sb * cg), vy = -(sa * sg - ca * sb * cg), vz = -(cb * cg);
    const head = (Math.atan2(vx, vy) / R + 360) % 360, pitch = Math.asin(Math.max(-1, Math.min(1, vz))) / R;
    // flat on a table the camera points at the floor; use the top edge for the sky map then
    const topHead = (Math.atan2(-sa * cb, ca * cb) / R + 360) % 360;
    st.rawHead = pitch < -60 ? topHead : head;
    st.head = st.head == null ? st.rawHead : st.head + ((((st.rawHead - st.head) + 540) % 360) - 180) * .25;
    st.head = (st.head + 360) % 360; st.pitch = st.pitch * .75 + pitch * .25;
    st.roll = 0;
  }
  let sensing = false;
  async function sensors() {
    if (sensing) return true;
    try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted' && /iP(hone|ad|od)/.test(navigator.userAgent)) { toast('Sunpath needs motion access for the camera view.'); return false; } } } catch (e) {}
    if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', orient); else window.addEventListener('deviceorientation', orient);
    sensing = true; return true;
  }
  async function camView(on) {
    if (on) {
      if (!(await sensors())) return;
      try { st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); } catch (e) { return toast('The camera view needs the camera. Allow it in your browser settings.', 4500); }
      const v = $('#cam'); v.srcObject = st.stream; v.hidden = false; await v.play().catch(() => {});
      st.view = 'cam'; $('#aim').hidden = false; $('#btnView').textContent = 'Sky map'; Kit.wake(true);
      toast('Point the phone around. Yellow is today, orange is 21 June, blue is 21 December.', 5000);
      loop();
    } else {
      if (st.stream) st.stream.getTracks().forEach(t => t.stop()); st.stream = null; $('#cam').hidden = true;
      st.view = 'sky'; $('#aim').hidden = true; $('#btnView').textContent = 'Camera view'; Kit.wake(false); draw();
    }
  }
  function loop() { if (st.view !== 'cam') return; draw(); requestAnimationFrame(loop); }
  $('#btnView').onclick = () => camView(st.view !== 'cam');
  window.addEventListener('resize', draw);

  /* ---------- window ---------- */
  function year() {
    const y = new Date(st.t).getUTCFullYear(), months = [];
    for (let m = 0; m < 12; m++) { let tot = 0; for (const dday of [8, 22]) tot += day(midnight(Date.UTC(y, m, dday, 12))).win; months.push(tot / 2); }
    return months;
  }
  function winPanel() {
    P.open('Window', b => {
      P.note(b, 'Tell Sunpath which way a window or balcony faces and what blocks the view. It then counts the hours of direct sun.');
      const r = el('div', 'rowbtns'); b.appendChild(r);
      P.button(r, 'Set from where the phone points', async () => { if (!(await sensors())) return; setTimeout(() => { if (st.head == null) return toast('No compass reading yet. Move the phone in a figure of eight and try again, or set it by hand.', 5000); S.winAz = Math.round((st.head + S.headOff + 360) % 360); persist(); update(); winPanel(); toast(`Window faces ${compass(S.winAz)} (${S.winAz}°).`); }, 600); }, 'go small');
      P.note(b, 'Stand at the window and point the back of the phone straight out of it.');
      if (S.winAz == null) S.winAz = 180;
      P.range(b, 'Window faces', 'winAz', 0, 359, 1, v => `${compass(v)} · ${v}°`, null, update);
      P.range(b, 'How wide it sees', 'winHalf', 10, 90, 5, v => `${v * 2}°`, 'A plain window sees about 120°, a deep or narrow one less, a corner balcony up to 180°.', update);
      P.range(b, 'Blocked up to', 'winAlt', 0, 60, 1, v => `${v}° above the horizon`, 'Buildings or trees across the street. Point the phone at the top of the building opposite and press below.', update);
      P.button(b, 'Set from the phone\'s tilt', async () => { if (!(await sensors())) return; setTimeout(() => { S.winAlt = Math.max(0, Math.round(st.pitch)); persist(); update(); winPanel(); toast(`Blocked up to ${S.winAlt}°.`); }, 600); });
      const ys = year(), mx = Math.max(60, ...ys);
      P.grp(b, 'Direct sun, average day each month');
      const bars = el('div', 'months'); ys.forEach(v => { const d = el('div', '', `<span>${v >= 60 ? (v / 60).toFixed(1) : Math.round(v) ? Math.round(v) + 'm' : ''}</span>`); d.style.height = Math.max(1, v / mx * 100) + '%'; bars.appendChild(d); }); b.appendChild(bars);
      b.appendChild(el('div', 'mlab', 'JFMAMJJASOND'.split('').map(x => `<span>${x}</span>`).join('')));
      const best = ys.indexOf(Math.max(...ys)), worst = ys.indexOf(Math.min(...ys)), M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      P.note(b, `<b>${hm(st.dd ? st.dd.win : 0)}</b> of direct sun on ${fmtD(st.t)}${st.dd && st.dd.win ? `, from ${fmtT(st.dd.winFrom)} to ${fmtT(st.dd.winTo)}` : ''}. Most in ${M[best]} (${hm(ys[best])}), least in ${M[worst]} (${hm(ys[worst])}). Hours in the bars.`);
      P.button(b, 'Forget this window', () => { S.winAz = null; persist(); update(); P.close(); });
    });
  }
  $('#btnWin').onclick = () => { if (S.lat == null) return pick(); winPanel(); };
  $('#btnYear').onclick = () => {
    if (S.lat == null) return pick();
    const y = new Date(st.t).getUTCFullYear(), rows = [];
    for (let m = 0; m < 12; m++) { const t0 = midnight(Date.UTC(y, m, 15, 12)), dd = day(t0), noon = sun(new Date(dd.noon), S.lat, S.lon); rows.push([fmtD(t0), dd.rise ? fmtT(dd.rise) : '–', dd.set ? fmtT(dd.set) : '–', hm(dd.light), Math.round(noon.alt) + '°']); }
    P.open('Through the year', b => {
      P.note(b, `The 15th of each month at ${esc(S.place)}.`);
      const t = el('table', 'yt'); t.innerHTML = '<tr><th></th><th>Rise</th><th>Set</th><th>Daylight</th><th>Noon</th></tr>' + rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join(''); b.appendChild(t);
      const dd = st.dd; if (dd && dd.rise && dd.set) { const g1 = [], g2 = []; for (let m = 0; m <= 1440; m += 2) { const tt = midnight(st.t) + m * 6e4, s = sun(new Date(tt), S.lat, S.lon); if (s.alt > -4 && s.alt < 6) (tt < dd.noon ? g1 : g2).push(tt); } P.note(b, `Golden hour on ${fmtD(st.t)}: ${g1.length ? fmtT(g1[0]) + ' to ' + fmtT(g1[g1.length - 1]) : '–'} and ${g2.length ? fmtT(g2[0]) + ' to ' + fmtT(g2[g2.length - 1]) : '–'}.`); }
    });
  };

  /* ---------- settings ---------- */
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.grp(b, 'Camera view');
    P.range(b, 'Camera field of view', 'fov', 40, 90, 1, v => v + '°', 'If the drawn horizon and hours slide around as you turn, nudge this until they stay put.', draw);
    P.range(b, 'Compass correction', 'headOff', -45, 45, 1, v => (v > 0 ? '+' : '') + v + '°', 'Phone compasses drift near metal and wiring.', draw);
    P.button(b, 'The sun is in the middle circle now', () => { if (st.head == null) return toast('Open the camera view and point at the sun first.'); const s = sun(new Date(), S.lat, S.lon); S.headOff = Math.round(((s.az - st.head + 540) % 360) - 180); persist(); toast(`Compass corrected by ${S.headOff}°.`); P.close(); });
    P.toggle(b, 'Turn the sky map with the compass', 'followCompass', 'Point the top of the phone at a direction and the map turns to match.', async on => { if (on) await sensors(); draw(); });
    P.grp(b, 'Clock');
    P.opts(b, 'Show times as', 'clock', [['', 'Phone default'], ['12', '12-hour'], ['24', '24-hour']], null, update);
    P.grp(b, 'How it works');
    P.note(b, 'Sunpath works out the sun\'s position from the date, the time and your place, to within about a degree, including the bending of light near the horizon. It ignores hills and mountains unless you set them as the blocked height of a window.');
  });

  if (S.lat != null) { $('#start').hidden = true; update(); }
  window.__sun = { st, S, sun, day, midnight, update, setPlace, year, orient, camView };
})();
