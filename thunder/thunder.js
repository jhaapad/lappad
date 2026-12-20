/* Thunder: flash-to-bang distances, a straight-line trend through recent strikes, and a 30/30 countdown. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { temp: 25, unit: 'km' };
  const store = Kit.store('thunder.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { strikes: (store.data.strikes || []).filter(s => Date.now() - s.t < 6 * 3600e3), flashAt: 0, demo: null };
  const c = () => 331.3 + 0.606 * S.temp;
  const fmt = km => S.unit === 'mi' ? (km * .621).toFixed(1) + ' mi' : km.toFixed(1) + ' km';
  const save = () => { store.data.strikes = st.strikes; persist(); };
  function flash(t) { st.flashAt = t || Date.now(); $('#btnBoom').classList.add('armed'); document.body.classList.remove('flashed'); void document.body.offsetWidth; document.body.classList.add('flashed'); if (navigator.vibrate) navigator.vibrate(20); }
  function boom(t) {
    t = t || Date.now(); if (!st.flashAt) return toast('Tap Flash first, when you see the lightning.');
    const dt = (t - st.flashAt) / 1000; st.flashAt = 0; $('#btnBoom').classList.remove('armed');
    if (dt > 90) return toast('Over 90 seconds apart: probably not the same strike.');
    const km = dt * c() / 1000; st.strikes.push({ t, dt, km }); save(); show();
    if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
  }
  // least-squares line through the last 20 minutes of strikes: km against minutes
  function trend() {
    const now = Date.now(), r = st.strikes.filter(s => now - s.t < 20 * 60e3); if (r.length < 3) return null;
    const xs = r.map(s => (s.t - now) / 60e3), ys = r.map(s => s.km), n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
    let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; }); const slope = sxx ? sxy / sxx : 0;
    return { slope, now: my - slope * mx, n };
  }
  function show() {
    const now = Date.now(), S0 = st.strikes, last = S0[S0.length - 1];
    $('#sLast').textContent = last ? fmt(last.km) : '–'; $('#sClose').textContent = S0.length ? fmt(Math.min(...S0.map(s => s.km))) : '–';
    const tr = trend(); let verdict = '', warn = false;
    if (tr) { const kmh = -tr.slope * 60; $('#sTrend').textContent = Math.abs(kmh) < 3 ? 'steady' : kmh > 0 ? 'coming' : 'leaving';
      if (kmh > 3 && tr.now > 1) verdict = `Coming closer at about ${Math.round(kmh)} km/h. Overhead in roughly ${Math.max(1, Math.round(tr.now / kmh * 60))} minutes.`;
      else if (kmh < -3) verdict = `Moving away at about ${Math.round(-kmh)} km/h.`; else verdict = 'Staying about the same distance away.'; }
    else $('#sTrend').textContent = S0.length ? 'need 3' : '–';
    const close = S0.filter(s => s.km < 10), lc = close[close.length - 1];
    if (lc && now - lc.t < 30 * 60e3) { const left = 30 * 60 - (now - lc.t) / 1000; $('#sSafe').textContent = Kit.clock(left); warn = true; verdict = 'Lightning within 10 km. Stay indoors until the countdown ends. ' + verdict; }
    else $('#sSafe').textContent = lc ? 'now' : '–';
    $('#verdict').textContent = verdict || (S0.length ? '' : 'Waiting for the first flash.'); $('#verdict').classList.toggle('warn', warn);
    draw();
  }
  const cv = $('#cv'), g = cv.getContext('2d');
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), R = cv.getBoundingClientRect(); cv.width = R.width * d; cv.height = R.height * d; const W = cv.width, H = cv.height, pad = 34 * d;
    g.clearRect(0, 0, W, H); const now = Date.now(), span = 30, maxKm = Math.max(12, ...st.strikes.map(s => s.km)) * 1.1;
    const X = t => pad + (1 - (now - t) / (span * 60e3)) * (W - pad * 1.4), Y = km => H - pad - km / maxKm * (H - pad * 1.8);
    g.fillStyle = 'rgba(255,100,90,.1)'; g.fillRect(pad, Y(10), W - pad * 1.4, Y(0) - Y(10));
    g.fillStyle = 'rgba(255,255,255,.45)'; g.font = `${11 * d}px system-ui`; for (let k = 0; k <= maxKm; k += maxKm > 30 ? 10 : 5) { g.fillText(k + '', 6 * d, Y(k) + 4 * d); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(pad, Y(k), W - pad * 1.4, 1); g.fillStyle = 'rgba(255,255,255,.45)'; }
    g.fillText('km away', 6 * d, pad - 12 * d); g.textAlign = 'right'; g.fillText('now', W - pad * .4, H - pad + 16 * d); g.fillText(span + ' min ago', pad + 60 * d, H - pad + 16 * d); g.textAlign = 'left';
    const tr = trend(); if (tr) { g.strokeStyle = 'rgba(122,162,255,.8)'; g.setLineDash([5 * d, 5 * d]); g.lineWidth = 2 * d; g.beginPath(); g.moveTo(X(now - 20 * 60e3), Y(tr.now - tr.slope * 20)); g.lineTo(X(now), Y(tr.now)); g.stroke(); g.setLineDash([]); }
    st.strikes.filter(s => now - s.t < span * 60e3).forEach(s => { g.fillStyle = s.km < 10 ? '#ff8a7a' : '#ffe066'; g.beginPath(); g.moveTo(X(s.t), Y(s.km) - 9 * d); g.lineTo(X(s.t) - 5 * d, Y(s.km) + 1 * d); g.lineTo(X(s.t) + 1 * d, Y(s.km) + 1 * d); g.lineTo(X(s.t) - 2 * d, Y(s.km) + 9 * d); g.lineTo(X(s.t) + 6 * d, Y(s.km) - 2 * d); g.lineTo(X(s.t), Y(s.km) - 2 * d); g.closePath(); g.fill(); });
  }
  $('#btnFlash').addEventListener('pointerdown', e => { e.preventDefault(); flash(); });
  $('#btnBoom').addEventListener('pointerdown', e => { e.preventDefault(); boom(); });
  addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') flash(); if (e.key === 'b' || e.key === ' ') boom(); });
  setInterval(show, 1000);
  $('#btnLog').onclick = () => P.open('Strikes', b => {
    if (!st.strikes.length) return P.note(b, 'No strikes yet.');
    const ul = el('ul', 'list'); st.strikes.slice().reverse().forEach(s => { const li = el('li'); li.innerHTML = `<div>${fmt(s.km)}<small>${new Date(s.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })} · ${s.dt.toFixed(1)} s gap</small></div>`; ul.appendChild(li); }); b.appendChild(ul);
    P.button(b, 'Save CSV', () => Kit.download(new Blob([Files.csv([['time', 'seconds', 'km']].concat(st.strikes.map(s => [new Date(s.t).toISOString(), s.dt.toFixed(2), s.km.toFixed(2)])))], { type: 'text/csv' }), 'thunder.csv'));
    P.button(b, 'Clear', () => { st.strikes = []; save(); P.close(); show(); });
  });
  $('#btnSet').onclick = () => P.open('Thunder', b => {
    P.range(b, 'Air temperature', 'temp', -10, 45, 1, v => v + ' °C', 'Sound travels about 343 m a second at 20 °C, a little faster when warm.');
    P.opts(b, 'Units', 'unit', [['km', 'km'], ['mi', 'miles']], '', show);
    P.grp(b, 'Tips'); P.note(b, 'Tap Boom at the first sound of thunder, not the loudest part. The rumble you hear first comes from the nearest part of the lightning channel. Keyboard: F for flash, B or space for boom.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); show(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; const now = Date.now(); st.strikes = []; for (let i = 0; i < 12; i++) { const t = now - (22 - i * 1.8) * 60e3, km = Math.max(1.5, 16 - i * 1.15 + (Math.sin(i * 7) * 1.2)); st.strikes.push({ t, dt: km * 1000 / c(), km }); } save(); show(); };
  if (store.data.seen) $('#start').hidden = true;
  show();
  window.__thunder = { st, flash, boom, trend, show };
})();
