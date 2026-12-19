/* Skysound: Open-Meteo hourly forecast turned into music (one bar per hour), plus an ambient "right now" mode and a rain alert. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'forecast', hours: 48, units: 'c', vol: 0.8, lat: null, lon: null, place: '' };
  const store = Kit.store('sky.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const WMO = c => c === 0 ? 'clear' : c <= 2 ? 'partly cloudy' : c === 3 ? 'overcast' : c <= 48 ? 'fog' : c <= 57 ? 'drizzle' : c <= 67 ? 'rain' : c <= 77 ? 'snow' : c <= 82 ? 'showers' : c <= 86 ? 'snow showers' : 'thunderstorm';
  const st = { data: null, idx: 0, playing: false, ac: null, out: null, next: 0, bar: 0, raf: 0, amb: null, rain: false, rainT: 0, demo: false };
  let cities = null;

  /* ---------- data ---------- */
  async function fetchWx() {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${S.lat.toFixed(3)}&longitude=${S.lon.toFixed(3)}&hourly=temperature_2m,precipitation,cloud_cover,wind_speed_10m,weather_code,is_day&minutely_15=precipitation&forecast_days=3&timezone=auto`;
    try {
      const r = await fetch(u); if (!r.ok) throw new Error(r.status);
      const j = await r.json(), h = j.hourly, now = Date.now(), off = (j.utc_offset_seconds || 0) * 1000;
      const rows = h.time.map((t, i) => ({ t: Date.parse(t + 'Z') - off, temp: h.temperature_2m[i], rain: h.precipitation[i] || 0, cloud: h.cloud_cover[i] ?? 50, wind: h.wind_speed_10m[i] || 0, code: h.weather_code[i] || 0, day: h.is_day[i] }));
      const start = Math.max(0, rows.findIndex(x => x.t > now - 3600e3));
      const soon = j.minutely_15 ? j.minutely_15.time.map((t, i) => ({ t: Date.parse(t + 'Z') - off, rain: j.minutely_15.precipitation[i] || 0 })).filter(x => x.t > now - 9e5 && x.t < now + 75 * 6e4) : [];
      useData(rows.slice(start, start + 72), soon, off); st.demo = false; return true;
    } catch (e) { toast('The forecast could not be fetched, so this plays a made-up day instead.', 4500); useData(fake(), [], 0); st.demo = true; return false; }
  }
  function fake() {
    const out = [], t0 = Math.floor(Date.now() / 3600e3) * 3600e3;
    for (let i = 0; i < 72; i++) { const t = t0 + i * 3600e3, h = new Date(t).getHours(), day = h >= 6 && h < 18 ? 1 : 0, temp = 18 + 8 * Math.sin((h - 9) / 24 * 2 * Math.PI) + i * 0.03, storm = i > 20 && i < 28; out.push({ t, temp, rain: storm ? (i === 23 ? 6 : 1.5) : i > 40 && i < 43 ? 0.4 : 0, cloud: storm ? 95 : 30 + 40 * Math.sin(i / 7) ** 2, wind: storm ? 35 : 8 + 6 * Math.sin(i / 5), code: storm ? (i === 23 ? 95 : 63) : i > 40 && i < 43 ? 51 : 1, day }); }
    return out;
  }
  function useData(rows, soon, off) { st.data = { rows, soon, off }; st.idx = 0; draw(); readout(0); }

  /* ---------- music ---------- */
  const PENTA = [0, 2, 4, 7, 9], MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function ctx() { if (!st.ac) { st.ac = new (window.AudioContext || window.webkitAudioContext)(); } if (st.ac.state === 'suspended') st.ac.resume(); return st.ac; }
  function noiseBuf(ac) { if (ac._nb) return ac._nb; const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return (ac._nb = b); }
  function ping(ac, out, m, t, v, dec, type) { const g = ac.createGain(), o = ac.createOscillator(); o.type = type || 'sine'; o.frequency.value = hz(m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.exponentialRampToValueAtTime(.0005, t + dec); o.connect(g); g.connect(out); o.start(t); o.stop(t + dec + .05); }
  function pad(ac, out, notes, t, len, cut, v) {
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + len * .3); g.gain.setValueAtTime(v, t + len * .75); g.gain.linearRampToValueAtTime(0, t + len * 1.05);
    lp.connect(g); g.connect(out);
    notes.forEach(m => [0, 7].forEach(dt => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = dt - 3.5; o.connect(lp); o.start(t); o.stop(t + len * 1.1); }));
  }
  function noise(ac, out, t, len, freq, q, v, sweep) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf(ac); s.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    if (sweep) { f.frequency.setValueAtTime(freq * .6, t); f.frequency.linearRampToValueAtTime(freq * 1.6, t + len * .5); f.frequency.linearRampToValueAtTime(freq * .7, t + len); }
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + len * .25); g.gain.linearRampToValueAtTime(v * .8, t + len * .8); g.gain.linearRampToValueAtTime(0, t + len * 1.05);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + len * 1.1);
  }
  function thunder(ac, out, t) { const s = ac.createBufferSource(); s.buffer = noiseBuf(ac); const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.9, t + .08); g.gain.exponentialRampToValueAtTime(.001, t + 3); s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + 3.1); }
  // one hour of weather as one bar
  function bar(ac, out, row, prev, t, i) {
    const temps = st.data.rows.map(r => r.temp), tmin = Math.min(...temps), tmax = Math.max(...temps);
    const warm = tmax > tmin ? (row.temp - tmin) / (tmax - tmin) : .5, rainy = row.rain > 0.1, storm = row.code >= 95;
    const len = Math.max(1.3, 2.6 - row.wind * .025), key = 50 + Math.round(((tmin + tmax) / 2 + 10) / 50 * 7) % 12;
    const sc = row.day ? (rainy ? PENTA : MAJ) : MIN, deg = row.day ? [0, 5, 3, 4] : [0, 5, 3, 6];
    const d0 = deg[i % 4], chord = [0, 2, 4].map(k => key + sc[(d0 + k) % sc.length] + 12 * Math.floor((d0 + k) / sc.length));
    pad(ac, out, chord.map(m => m - 12), t, len, 280 + (100 - row.cloud) * 26, row.day ? .045 : .035);
    ping(ac, out, chord[0] - 24, t, .25, len * .9, 'triangle');
    // melody: register follows warmth; clear skies sparkle with more notes
    const n = Math.round(2 + (100 - row.cloud) / 100 * 5 + (row.day ? 1 : -1)), top = key + 12 + Math.round(warm * 12);
    for (let k = 0; k < n; k++) {
      const tt = t + k * len / n, pick = chord[(k * 2 + i) % 3] + 12;
      let m = pick; while (m < top - 7) m += 12; while (m > top + 5) m -= 12;
      ping(ac, out, m, tt, row.day ? .12 : .07, row.day ? .9 : 1.6, row.day ? 'sine' : 'triangle');
      if (row.day && !rainy) ping(ac, out, m + 12, tt + .01, .02, .5);
    }
    if (rainy) { const drops = Math.min(28, Math.round(row.rain * 7 + 3)); for (let k = 0; k < drops; k++) ping(ac, out, key + 24 + PENTA[Math.floor(Math.random() * 5)] + 12 * Math.floor(Math.random() * 2), t + Math.random() * len, .05 + Math.random() * .05, .18); noise(ac, out, t, len, 4500, .6, Math.min(.12, .02 + row.rain * .02)); }
    if (row.wind > 12) noise(ac, out, t, len, 500 + row.wind * 10, 2.5, Math.min(.22, (row.wind - 10) / 140), true);
    if (storm && Math.random() < .7) thunder(ac, out, t + Math.random() * len * .6);
    if (row.code >= 71 && row.code <= 77 || row.code === 85 || row.code === 86) for (let k = 0; k < 6; k++) ping(ac, out, key + 31 + PENTA[k % 5], t + Math.random() * len, .03, 1.2);
    void prev;
    return len;
  }
  function play() {
    if (st.playing) return stop();
    if (!st.data) return toast('Choose a place first.');
    const ac = ctx(); st.out = ac.createGain(); st.out.gain.value = S.vol; st.out.connect(ac.destination);
    st.playing = true; st.bar = 0; st.next = ac.currentTime + .1; st.marks = [];
    $('#btnPlay').textContent = 'Stop'; $('#btnPlay').classList.add('on'); Kit.wake(true);
    const rows = st.data.rows, total = S.mode === 'now' ? Infinity : Math.min(S.hours, rows.length);
    const tick = () => {
      if (!st.playing) return;
      while (st.next < ac.currentTime + .4 && st.bar < total) {
        const i = S.mode === 'now' ? 0 : st.bar, row = rows[i];
        const len = bar(ac, st.out, S.mode === 'now' ? jitter(row) : row, rows[i - 1], st.next, st.bar);
        st.marks.push([st.next, i, len]); st.next += S.mode === 'now' ? len * 1.6 : len; st.bar++;
      }
      const m = [...st.marks].reverse().find(x => x[0] <= ac.currentTime);
      if (m) { const frac = Math.min(1, (ac.currentTime - m[0]) / m[2]); st.idx = m[1] + (S.mode === 'now' ? 0 : frac); draw(); readout(m[1]); }
      if (st.bar >= total && ac.currentTime > st.next + .5) return stop();
      st.raf = requestAnimationFrame(tick);
    };
    tick();
  }
  const jitter = r => Object.assign({}, r, { cloud: Math.max(0, Math.min(100, r.cloud + (Math.random() - .5) * 20)) });
  function stop() { st.playing = false; cancelAnimationFrame(st.raf); Kit.wake(false); if (st.out) { const o = st.out; o.gain.setTargetAtTime(0, st.ac.currentTime, .3); setTimeout(() => o.disconnect(), 1500); } st.out = null; $('#btnPlay').textContent = S.mode === 'now' ? 'Play the sky now' : 'Play the forecast'; $('#btnPlay').classList.remove('on'); st.idx = 0; draw(); readout(0); }
  $('#btnPlay').onclick = play;

  /* ---------- screen ---------- */
  const cv = $('#cv'), g = cv.getContext('2d');
  const T = c => S.units === 'f' ? c * 9 / 5 + 32 : c;
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    if (!st.data) { g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `${15 * d}px system-ui`; g.textAlign = 'center'; g.fillText('Pick a place to hear its weather', W / 2, H / 2); return; }
    const rows = st.data.rows.slice(0, S.mode === 'now' ? 1 : S.hours); if (!rows.length) return;
    if (S.mode === 'now') return drawNow(W, H, d, rows[0]);
    const L = 14 * d, R = W - 14 * d, top = 40 * d, bot = H - 150 * d, x = i => L + (R - L) * i / Math.max(1, rows.length - 1);
    rows.forEach((row, i) => { if (!row.day) { g.fillStyle = 'rgba(0,0,30,.45)'; g.fillRect(x(i) - (R - L) / rows.length / 2, 0, (R - L) / rows.length + 1, H); } });
    rows.forEach((row, i) => { g.fillStyle = `rgba(200,215,235,${row.cloud / 100 * .28})`; g.fillRect(x(i) - (R - L) / rows.length / 2, top - 30 * d, (R - L) / rows.length + 1, 22 * d); });
    const ts = rows.map(r => r.temp), lo = Math.min(...ts) - 1, hi = Math.max(...ts) + 1, y = t => bot - (t - lo) / (hi - lo) * (bot - top);
    const gr = g.createLinearGradient(0, top, 0, bot); gr.addColorStop(0, '#ff9e5e'); gr.addColorStop(1, '#5ec8ff');
    g.strokeStyle = gr; g.lineWidth = 3 * d; g.beginPath(); rows.forEach((row, i) => i ? g.lineTo(x(i), y(row.temp)) : g.moveTo(x(i), y(row.temp))); g.stroke();
    rows.forEach((row, i) => { if (row.rain > 0.05) { g.fillStyle = row.code >= 95 ? '#c58cff' : '#4aa8ff'; const h = Math.min(50 * d, row.rain * 12 * d + 3 * d); g.fillRect(x(i) - 2 * d, bot + 10 * d, 4 * d, h); } });
    g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `${11 * d}px system-ui`; g.textAlign = 'center';
    rows.forEach((row, i) => { const h = new Date(row.t).getHours(); if (h % 6 === 0) { g.fillText(h === 0 ? new Date(row.t).toLocaleDateString(undefined, { weekday: 'short' }) : (h % 12 || 12) + (h < 12 ? 'am' : 'pm'), x(i), bot + 76 * d); } });
    [hi - 1, lo + 1].forEach(t => { g.textAlign = 'left'; g.fillText(Math.round(T(t)) + '°', L, y(t) - 5 * d); });
    const px = x(Math.min(rows.length - 1, st.idx)); g.fillStyle = '#fff'; g.fillRect(px - d, 0, 2 * d, H);
    const cr = rows[Math.min(rows.length - 1, Math.floor(st.idx))]; g.beginPath(); g.arc(px, y(cr.temp + (rows[Math.min(rows.length - 1, Math.floor(st.idx) + 1)].temp - cr.temp) * (st.idx % 1)), 6 * d, 0, 7); g.fill();
  }
  function drawNow(W, H, d, row) {
    const t = performance.now() / 1000, cx0 = W / 2, cy0 = H * .42;
    const sky = g.createRadialGradient(cx0, cy0, 10, cx0, cy0, Math.max(W, H) * .7);
    sky.addColorStop(0, row.day ? '#3a7bd5' : '#1a2350'); sky.addColorStop(1, row.day ? '#0a1a33' : '#05070f'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = row.day ? 'rgba(255,210,102,.9)' : 'rgba(230,235,255,.85)'; g.beginPath(); g.arc(cx0, cy0, Math.min(W, H) * .12, 0, 7); g.fill();
    for (let k = 0; k < row.cloud / 12; k++) { const xx = (k * 173 + t * (8 + row.wind) * d) % (W + 300 * d) - 150 * d, yy = H * (.2 + (k * 37 % 40) / 100); g.fillStyle = 'rgba(220,230,245,.18)'; g.beginPath(); g.ellipse(xx, yy, 90 * d, 26 * d, 0, 0, 7); g.fill(); }
    if (row.rain > .1) { g.strokeStyle = 'rgba(140,190,255,.5)'; g.lineWidth = d; for (let k = 0; k < Math.min(160, row.rain * 40 + 30); k++) { const xx = (k * 97.3) % W, yy = ((k * 53 + t * 600 * d) % H); g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx - row.wind * .3 * d, yy + 12 * d); g.stroke(); } }
    if (st.playing) requestAnimationFrame(() => S.mode === 'now' && draw());
  }
  function readout(i) {
    const now = $('#now'); if (!st.data || !st.data.rows[i]) { now.innerHTML = ''; return; }
    const r = st.data.rows[i], when = S.mode === 'now' ? 'Right now' : new Date(r.t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric' });
    now.innerHTML = `<b>${esc(when)} · ${Math.round(T(r.temp))}°${S.units.toUpperCase()}</b><span>${esc(WMO(r.code))}${r.rain > .05 ? ` · ${r.rain.toFixed(1)} mm` : ''} · wind ${Math.round(r.wind)} km/h · ${esc(S.place || '')}${st.demo ? ' · made-up demo' : ''}</span>`;
  }
  addEventListener('resize', draw);

  /* ---------- rain alert ---------- */
  async function rainCheck() {
    if (!st.rain) return;
    await fetchWx();
    const soon = st.data.soon.filter(x => x.t > Date.now() - 6e5 && x.rain >= 0.1), nextH = st.data.rows.slice(0, 2).some(r => r.rain >= 0.2 && r.t < Date.now() + 75 * 6e4);
    if ((soon.length || nextH) && Date.now() - (store.data.lastAlert || 0) > 90 * 6e4) {
      const when = soon.length ? new Date(soon[0].t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'within the hour';
      const ac = ctx(), o = ac.createGain(); o.connect(ac.destination); [79, 76, 72, 79].forEach((m, k) => ping(ac, o, m, ac.currentTime + k * .18, .25, 1.4));
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      if ('Notification' in window && Notification.permission === 'granted') try { new Notification('Rain is coming', { body: `Around ${when} at ${S.place || 'your place'}.` }); } catch (e) {}
      toast(`Rain expected around ${when}.`, 8000); store.data.lastAlert = Date.now(); persist();
    }
    st.rainT = setTimeout(rainCheck, 15 * 6e4);
  }
  $('#btnRain').onclick = async () => {
    st.rain = !st.rain; $('#btnRain').setAttribute('aria-pressed', st.rain); clearTimeout(st.rainT);
    if (!st.rain) return toast('Rain alert off.');
    if (S.lat == null) { st.rain = false; $('#btnRain').setAttribute('aria-pressed', false); return toast('Choose a place first.'); }
    if ('Notification' in window && Notification.permission === 'default') try { await Notification.requestPermission(); } catch (e) {}
    Kit.wake(true); toast('I will chime when rain is near. Keep this page open; it checks every 15 minutes.', 5000); rainCheck();
  };

  /* ---------- place ---------- */
  async function loadCities() { if (!cities) cities = await fetch('../lib/world/cities.json').then(r => r.json()); return cities; }
  function setPlace(lat, lon, name) { S.lat = lat; S.lon = lon; S.place = name; persist(); fetchWx(); }
  function locate() {
    if (!navigator.geolocation) return pick();
    navigator.geolocation.getCurrentPosition(async p => {
      const c = await loadCities(), { latitude: la, longitude: lo } = p.coords; let b = null, bd = 9;
      c.forEach(x => { const d = Math.hypot(x[2] - la, (x[3] - lo) * Math.cos(la * Math.PI / 180)); if (d < bd) { bd = d; b = x; } });
      setPlace(la, lo, b && bd < .6 ? 'near ' + b[0] : 'your spot');
    }, () => { toast('Location was refused or unavailable. Pick a city instead.'); pick(); }, { timeout: 12000, maximumAge: 9e5 });
  }
  async function pick() {
    const c = await loadCities();
    P.open('Pick a place', b => {
      const s = el('div', 'set picker'), i = el('input'); i.type = 'search'; i.placeholder = 'Type a city'; s.appendChild(i); b.appendChild(s);
      const ul = el('ul', 'list'); b.appendChild(ul);
      const show = () => { const q = i.value.trim().toLowerCase(); ul.innerHTML = ''; c.filter(x => !q || x[0].toLowerCase().startsWith(q)).slice(0, 30).forEach(x => { const li = el('li'); li.style.cursor = 'pointer'; li.innerHTML = `<div>${esc(x[0])} <small>${esc(x[1])}</small></div>`; li.onclick = () => { setPlace(x[2], x[3], x[0]); P.close(); }; ul.appendChild(li); }); };
      i.oninput = show; show(); setTimeout(() => i.focus(), 50);
      P.button(b, 'Use my location instead', () => { P.close(); locate(); });
    });
  }
  $('#btnPlace').onclick = pick; $('#btnPick0').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); pick(); };

  /* ---------- modes and settings ---------- */
  function modes() {
    const m = $('#modes'); m.innerHTML = '';
    [['forecast', 'Next 2 days'], ['now', 'Right now']].forEach(([k, t]) => { const b = el('button', 'chip', t); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { const was = st.playing; if (was) stop(); S.mode = k; persist(); modes(); $('#btnPlay').textContent = k === 'now' ? 'Play the sky now' : 'Play the forecast'; draw(); readout(0); if (was) play(); }; m.appendChild(b); });
  }
  $('#btnSet').onclick = () => P.open('Skysound', b => {
    P.opts(b, 'Length', 'hours', [[12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days']], 'One bar of music per hour, roughly two seconds each.', draw);
    P.opts(b, 'Temperature', 'units', [['c', '°C'], ['f', '°F']], '', () => { draw(); readout(0); });
    P.range(b, 'Volume', 'vol', .1, 1, .05, v => Math.round(v * 100) + '%', '', v => { if (st.out) st.out.gain.value = v; });
    P.grp(b, 'What you hear');
    P.note(b, 'Warmer hours sit higher. Clear skies add bright, quick notes; clouds slow them and muffle the chords. Rain falls as high plinks, more as it gets heavier. Wind blows through as a rushing sound, and speeds the bars up. At night the key turns minor and softer. Thunderstorms rumble.');
    P.note(b, 'Weather data: Open-Meteo (open-meteo.com), free and without an account. Only your place is sent to it.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); locate(); };
  if (store.data.seen) $('#start').hidden = true;
  modes();
  if (S.lat != null) fetchWx(); else draw();
  window.__sky = { S, st, useData, fake, bar, play, stop, draw, readout, fetchWx, setPlace };
})();
