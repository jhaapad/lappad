/* Dial: a printable sundial for one place. Hour lines include the longitude correction, so the dial reads standard
   clock time; the equation of time is printed as a table. Horizontal (table) and vertical (sun-facing wall) dials. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { kind: 'table', paper: 'a4', quarters: true, roman: false, motto: 'I count only the sunny hours', lat: null, lon: null, place: '', zone: null };
  const store = Kit.store('dial.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const R2D = 180 / Math.PI, D2R = Math.PI / 180;
  let cities = null;
  const st = { now: true, anim: 0, raf: 0 };

  /* ---------- sun ---------- */
  function eot(date) { // minutes the sundial runs ahead of mean time
    const y0 = Date.UTC(date.getUTCFullYear(), 0, 0), d = (date - y0) / 864e5;
    const B = 2 * Math.PI * (d - 81) / 364;
    return 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  }
  function decl(date) { const y0 = Date.UTC(date.getUTCFullYear(), 0, 0), d = (date - y0) / 864e5; return 23.44 * Math.sin(2 * Math.PI * (d - 81) / 365); }
  // shadow angle of the style from the noon line, degrees, positive = toward the afternoon side
  function lineAngle(H) {
    const phi = Math.abs(S.lat) * D2R, h = H * D2R;
    const k = S.kind === 'table' ? Math.sin(phi) : Math.cos(phi);
    return Math.atan2(k * Math.sin(h), Math.cos(h)) * R2D;
  }
  const zoneH = () => S.zone != null ? S.zone : -new Date(2026, 0, 15).getTimezoneOffset() / 60;
  const hourAngleClock = T => 15 * (T - 12) + (S.lon - 15 * zoneH()); // degrees, for a clock time in standard time
  function maxH() { const v = -Math.tan(Math.abs(S.lat) * D2R) * Math.tan(23.44 * D2R); return v <= -1 ? 180 : v >= 1 ? 0 : Math.acos(v) * R2D; }
  function solarNoon(date) { return 12 - (S.lon - 15 * zoneH()) / 15 - eot(date) / 60; }
  const fmtT = t => { t = (t + 24) % 24; let h = Math.floor(t), m = Math.round((t - h) * 60); if (m === 60) { h++; m = 0; } return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
  const zoneTxt = () => { const z = zoneH(), s = z < 0 ? '−' : '+', a = Math.abs(z), h = Math.floor(a), m = Math.round((a - h) * 60); return `UTC${s}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`; };
  const ll = () => `${Math.abs(S.lat).toFixed(2)}°${S.lat >= 0 ? 'N' : 'S'} ${Math.abs(S.lon).toFixed(2)}°${S.lon >= 0 ? 'E' : 'W'}`;
  const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

  /* ---------- drawing (millimetres) ---------- */
  function dialSvg(live) {
    const W = S.paper === 'a4' ? 190 : 196, Hh = S.paper === 'a4' ? 277 : 259;
    const wall = S.kind === 'wall', south = S.lat < 0, mir = south ? -1 : 1;
    const R = 84, Ox = W / 2, Oy = wall ? 34 : 128, dirY = wall ? 1 : -1, r0 = 10, DROP = 44;
    const pt = (ang, r) => [Ox + mir * Math.sin(ang * D2R) * r, Oy + dirY * Math.cos(ang * D2R) * r];
    // lines that fall below the horizontal are cut short so the dial leaves room for the table
    const reach = (ang, r) => { const c = Math.cos(ang * D2R); return c < 0 ? Math.min(r, DROP / -c) : r; };
    const Hm = maxH() + 4;
    let amin = 0, amax = 0;
    for (let q = 12; q <= 84; q++) { const H = hourAngleClock(q / 4); if (Math.abs(H) > Hm || (wall && Math.abs(H) > 90)) continue; const a = lineAngle(H); amin = Math.min(amin, a); amax = Math.max(amax, a); }
    amin -= 3; amax += 3;
    const arc = r => { let d = ''; for (let a = amin; a <= amax + 0.01; a += 1.5) { const rr = reach(a, r), [x, y] = pt(a, rr); d += (d ? ' L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2); } return d; };
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" width="${W}mm" height="${Hh}mm" font-family="Georgia, 'Times New Roman', serif">`;
    s += `<rect width="${W}" height="${Hh}" fill="#fbf7ec"/>`;
    // title
    const ty = wall ? 150 : 14;
    s += `<text x="${W / 2}" y="${ty}" text-anchor="middle" font-size="7" font-weight="bold" fill="#2b2218">${esc(S.place || 'My sundial')}</text>`;
    s += `<text x="${W / 2}" y="${ty + 6}" text-anchor="middle" font-size="3.6" fill="#5b4c3a">${ll()} · reads ${zoneTxt()} standard time · ${wall ? (south ? 'north' : 'south') + '-facing wall' : 'level table'}</text>`;
    // dial face
    s += `<path d="${arc(R + 4)}" fill="none" stroke="#2b2218" stroke-width="0.8"/><path d="${arc(R - 12)}" fill="none" stroke="#2b2218" stroke-width="0.3"/>`;
    for (let q = 3 * 4; q <= 21 * 4; q++) {
      const T = q / 4, H = hourAngleClock(T);
      if (Math.abs(H) > Hm) continue;
      if (wall && Math.abs(H) > 90) continue; // a sun-facing wall only sees the sun between 6 and 6, sun time
      const a = lineAngle(H), full = q % 4 === 0, half = q % 2 === 0;
      if (!full && !S.quarters && !half) continue;
      const re = reach(a, R + 4), [x1, y1] = pt(a, full ? r0 : Math.min(re - 4, half ? R - 12 : R - 6)), [x2, y2] = pt(a, full ? re : Math.min(re - 4, R));
      s += `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#2b2218" stroke-width="${full ? 0.7 : half ? 0.4 : 0.25}"/>`;
      if (full) {
        const [lx, ly] = pt(a, reach(a, R + 4) - 10), hh = Math.round(T) % 24;
        const lab = S.roman ? ROMAN[hh % 12] : String(hh);
        s += `<text x="${lx.toFixed(2)}" y="${(ly + 1.6).toFixed(2)}" text-anchor="middle" font-size="${S.roman ? 4.2 : 5}" fill="#2b2218">${lab}</text>`;
      }
    }
    // gnomon footprint
    const L = gnomonLen();
    const [gx, gy] = pt(0, L);
    s += `<line x1="${Ox}" y1="${Oy}" x2="${gx}" y2="${gy}" stroke="#c0392b" stroke-width="0.9"/>`;
    const [fx, fy] = pt(0, L * 0.55);
    s += `<text x="${fx + 3}" y="${fy}" font-size="2.6" fill="#c0392b" transform="rotate(${wall ? 90 : -90} ${fx + 3} ${fy})" text-anchor="middle">gnomon edge here · ${wall ? 'points down' : 'points ' + (south ? 'south' : 'north')}</text>`;
    s += `<circle cx="${Ox}" cy="${Oy}" r="1.2" fill="#c0392b"/>`;
    if (S.motto) s += `<text x="${W / 2}" y="${wall ? Oy + 104 : Oy + 14}" text-anchor="middle" font-size="4" font-style="italic" fill="#5b4c3a">${esc(S.motto)}</text>`;
    const [nx, ny] = pt(0, R + 9);
    s += `<text x="${nx}" y="${ny + (wall ? 3 : 0)}" text-anchor="middle" font-size="4" font-weight="bold" fill="#c0392b">${wall ? '↓' : (south ? 'S ↑' : 'N ↑')}</text>`;
    // live shadow
    if (live && live.H != null) {
      const a = lineAngle(live.H), [x2, y2] = pt(a, R + 2);
      s += `<line x1="${Ox}" y1="${Oy}" x2="${x2}" y2="${y2}" stroke="rgba(60,40,20,.55)" stroke-width="3.2" stroke-linecap="round"/>`;
    }
    // correction table
    const tY = wall ? 172 : 190;
    s += `<text x="10" y="${tY}" font-size="4" font-weight="bold" fill="#2b2218">Add to the dial reading to get clock time</text>`;
    const mons = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], yr = new Date().getFullYear();
    mons.forEach((m, i) => {
      const x = 10 + (i % 4) * 45, y = tY + 7 + Math.floor(i / 4) * 12;
      const c1 = -eot(new Date(Date.UTC(yr, i, 1, 12))), c2 = -eot(new Date(Date.UTC(yr, i, 15, 12)));
      const f = c => `${c >= 0 ? '+' : '−'}${Math.abs(Math.round(c))}`;
      s += `<text x="${x}" y="${y}" font-size="3.6" fill="#2b2218"><tspan font-weight="bold">${m}</tspan></text><text x="${x}" y="${y + 5}" font-size="3.2" fill="#5b4c3a">1st ${f(c1)} · 15th ${f(c2)} min</text>`;
    });
    const iy = tY + 45;
    const lines = [
      `Print at 100% (no "fit to page"). This line should be exactly 100 mm:`,
      wall ? `Fix it on a wall that faces ${south ? 'north' : 'south'}, with the arrow pointing straight down.` : `Set it on a level surface with the red line pointing true ${south ? 'south' : 'north'}, not compass north.`,
      `To line it up: today at ${fmtT(solarNoon(new Date()))}, the shadow of any upright stick points true ${S.lat < 0 ? 'south' : 'north'}${wall ? ' (for a wall, check the wall faces that way)' : ''}.`,
      `When summer time is on, add one hour as well.`,
    ];
    lines.forEach((t, i) => { s += `<text x="10" y="${iy + i * 6}" font-size="3.3" fill="#2b2218">${esc(t)}</text>`; });
    s += `<line x1="10" y1="${iy + 1.8}" x2="110" y2="${iy + 1.8}" stroke="#2b2218" stroke-width="0.4" transform="translate(0 0)"/>`.replace(`y1="${iy + 1.8}"`, `y1="${iy + 26}"`).replace(`y2="${iy + 1.8}"`, `y2="${iy + 26}"`);
    s += `<line x1="10" y1="${iy + 24.5}" x2="10" y2="${iy + 27.5}" stroke="#2b2218" stroke-width="0.4"/><line x1="110" y1="${iy + 24.5}" x2="110" y2="${iy + 27.5}" stroke="#2b2218" stroke-width="0.4"/><text x="60" y="${iy + 31}" font-size="3" text-anchor="middle" fill="#5b4c3a">100 mm</text>`;
    s += `</svg>`;
    return s;
  }
  function gnomonLen() {
    const ang = S.kind === 'table' ? Math.abs(S.lat) : 90 - Math.abs(S.lat), t = Math.tan(Math.max(5, ang) * D2R);
    return Math.max(30, Math.min(70, 150 / Math.max(1, t)));
  }
  function gnomonSvg() {
    const W = S.paper === 'a4' ? 190 : 196, Hh = S.paper === 'a4' ? 277 : 259;
    const ang = S.kind === 'table' ? Math.abs(S.lat) : 90 - Math.abs(S.lat), L = gnomonLen(), h = L * Math.tan(ang * D2R), x0 = 20, y0 = 40 + h, tab = 10;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" width="${W}mm" height="${Hh}mm" font-family="Georgia, serif"><rect width="${W}" height="${Hh}" fill="#fff"/>`;
    s += `<text x="${W / 2}" y="14" text-anchor="middle" font-size="6" font-weight="bold">Gnomon for ${esc(S.place || 'your sundial')}</text>`;
    s += `<text x="${W / 2}" y="21" text-anchor="middle" font-size="3.5">Cut along the solid line, fold the tab on the dashed line, and glue the tab on the red line of the dial.</text>`;
    s += `<path d="M${x0} ${y0} L${x0 + L} ${y0} L${x0 + L} ${y0 - h} Z" fill="#f4ead5" stroke="#000" stroke-width="0.5"/>`;
    s += `<path d="M${x0} ${y0} L${x0 + L} ${y0} L${x0 + L - 3} ${y0 + tab} L${x0 + 3} ${y0 + tab} Z" fill="#fff" stroke="#000" stroke-width="0.5"/>`;
    s += `<line x1="${x0}" y1="${y0}" x2="${x0 + L}" y2="${y0}" stroke="#000" stroke-width="0.4" stroke-dasharray="2 1.5"/>`;
    s += `<text x="${x0 + 8}" y="${y0 - 2}" font-size="3.4">${ang.toFixed(1)}°</text>`;
    s += `<path d="M${x0 + 14} ${y0} A14 14 0 0 0 ${x0 + 14 * Math.cos(ang * D2R)} ${y0 - 14 * Math.sin(ang * D2R)}" fill="none" stroke="#000" stroke-width="0.3"/>`;
    s += `<text x="${x0 + L / 2}" y="${y0 + 6.5}" font-size="3" text-anchor="middle">glue tab · this corner goes on the red dot</text>`;
    s += `<text x="${x0 + L + 3}" y="${y0 - h / 2}" font-size="3">${wall() ? 'bottom end' : (S.lat < 0 ? 'south end' : 'north end')}</text>`;
    s += `<text x="20" y="${y0 + 26}" font-size="3.4">The sloping edge must make ${ang.toFixed(1)}° with the dial${S.kind === 'table' ? ', your latitude' : ', 90° minus your latitude'}. Thin card or 3 mm plastic works.</text>`;
    s += `<text x="20" y="${y0 + 32}" font-size="3.4">For a sturdier dial, trace both pieces onto wood, slate or metal.</text></svg>`;
    return s;
  }
  const wall = () => S.kind === 'wall';

  /* ---------- screen ---------- */
  function liveH(t) { const d = t || new Date(), utcH = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600; return 15 * (utcH + S.lon / 15 - 12) + eot(d) / 4; }
  function sunUp(d, H) { const dec = decl(d) * D2R, phi = S.lat * D2R; return Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H * D2R) > 0; }
  function render(t) {
    if (S.lat == null) return;
    const d = t || new Date(), H = liveH(d), up = sunUp(d, H) && !(wall() && Math.abs(H) > 90);
    $('#wrap').innerHTML = dialSvg({ H: up ? H : null });
    const noon = fmtT(solarNoon(d));
    $('#where').innerHTML = `<b>${esc(S.place || 'Your spot')}</b> · ${ll()} · ${zoneTxt()}<br>${st.anim ? `Running through ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}: ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : `Sun noon today at ${noon}`}${up ? '' : ' · sun is down now'}`;
  }
  let tick = 0;
  function loop() {
    cancelAnimationFrame(st.raf);
    const f = () => {
      if (st.anim) { st.anim += 6 * 60000; const d = new Date(st.anim); render(d); if (d.getHours() >= 21) { st.anim = 0; $('#btnNow').textContent = 'Now'; render(); return; } }
      else if (++tick % 120 === 0) render();
      st.raf = requestAnimationFrame(f);
    };
    st.raf = requestAnimationFrame(f);
  }
  $('#btnNow').onclick = () => { if (st.anim) { st.anim = 0; $('#btnNow').textContent = 'Now'; render(); return; } const d = new Date(); d.setHours(5, 0, 0, 0); st.anim = +d; $('#btnNow').textContent = 'Stop'; loop(); };

  function setPlace(lat, lon, name, zone) {
    S.lat = lat; S.lon = lon; S.place = name || ''; S.zone = zone != null ? zone : S.zone; persist(); render();
  }
  function zoneOf(tz) {
    try {
      const off = d => { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(d).find(x => x.type === 'timeZoneName').value; const m = p.match(/GMT([+-])(\d+)(?::(\d+))?/); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] + (+m[3] || 0) / 60) : 0; };
      return Math.min(off(new Date(2026, 0, 15)), off(new Date(2026, 6, 15)));
    } catch (e) { return null; }
  }
  async function loadCities() { if (!cities) cities = await fetch('../lib/world/cities.json').then(r => r.json()); return cities; }
  async function nearest(lat, lon) {
    const c = await loadCities(); let b = null, bd = 1e9;
    c.forEach(x => { const d = Math.hypot(x[2] - lat, (x[3] - lon) * Math.cos(lat * D2R)); if (d < bd) { bd = d; b = x; } });
    return bd < 0.6 ? b : null;
  }
  function locate() {
    if (!navigator.geolocation) return pick();
    $('#where').textContent = 'Finding your place…';
    navigator.geolocation.getCurrentPosition(async p => {
      const { latitude: la, longitude: lo } = p.coords, n = await nearest(la, lo).catch(() => null);
      setPlace(+la.toFixed(4), +lo.toFixed(4), n ? `Near ${n[0]}` : 'My spot', null); toast('Drawn for where you are now.');
    }, () => { toast('Location was refused or unavailable. Pick a city instead.', 3800); if (S.lat == null) defaultPlace(); pick(); }, { timeout: 12000, maximumAge: 600000 });
  }
  async function defaultPlace() { const c = await loadCities(); const x = c.find(y => y[0] === 'Delhi') || c[0]; setPlace(x[2], x[3], x[0], zoneOf(x[5])); }
  async function pick() {
    const c = await loadCities();
    P.open('Pick a place', b => {
      const s = el('div', 'set picker'); const i = el('input'); i.type = 'search'; i.placeholder = 'Type a city'; s.appendChild(i); b.appendChild(s);
      const ul = el('ul', 'list'); b.appendChild(ul);
      const show = () => {
        const q = i.value.trim().toLowerCase(); ul.innerHTML = '';
        c.filter(x => !q || x[0].toLowerCase().startsWith(q) || x[1].toLowerCase().startsWith(q)).slice(0, 30).forEach(x => {
          const li = el('li'); li.innerHTML = `<div>${esc(x[0])} <small>${esc(x[1])} · ${x[2].toFixed(1)}°, ${x[3].toFixed(1)}°</small></div>`; li.style.cursor = 'pointer';
          li.onclick = () => { setPlace(x[2], x[3], x[0], zoneOf(x[5])); P.close(); }; ul.appendChild(li);
        });
      };
      i.oninput = show; show(); setTimeout(() => i.focus(), 50);
      P.note(b, 'Or type exact coordinates in Settings.');
    });
  }
  $('#btnLoc').onclick = locate; $('#btnPick').onclick = pick;
  $('#btnPrint').onclick = () => { if (S.lat == null) return toast('Choose a place first.'); $('#printArea').innerHTML = dialSvg(null) + gnomonSvg(); setTimeout(() => window.print(), 200); };
  $('#btnSave').onclick = () => {
    if (S.lat == null) return toast('Choose a place first.');
    const name = (S.place || 'sundial').replace(/\W+/g, '-').toLowerCase();
    Kit.download(new Blob([dialSvg(null)], { type: 'image/svg+xml' }), `sundial-${name}.svg`);
    setTimeout(() => Kit.download(new Blob([gnomonSvg()], { type: 'image/svg+xml' }), `gnomon-${name}.svg`), 600);
    toast('Saved the dial and the gnomon as SVG files, which print at true size.');
  };
  $('#btnSet').onclick = () => P.open('Dial', b => {
    P.opts(b, 'Kind', 'kind', [['table', 'Table or garden (flat)'], ['wall', 'Sunny wall (upright)']], 'A wall dial needs a wall that faces the equator squarely.', () => render());
    P.opts(b, 'Paper', 'paper', [['a4', 'A4'], ['letter', 'Letter']]);
    P.toggle(b, 'Quarter-hour marks', 'quarters', '', () => render());
    P.toggle(b, 'Roman numerals', 'roman', '', () => render());
    const m = el('div', 'set'); m.innerHTML = '<div class="lab"><span>Motto</span></div>'; const mi = el('input'); mi.type = 'text'; mi.maxLength = 50; mi.value = S.motto; mi.oninput = () => { S.motto = mi.value; persist(); render(); }; m.appendChild(mi); b.appendChild(m);
    P.grp(b, 'Exact place');
    const row = (lab, key, min, max) => { const d = el('div', 'set'); d.innerHTML = `<div class="lab"><span>${lab}</span></div>`; const x = el('input'); x.type = 'number'; x.step = 'any'; x.min = min; x.max = max; x.value = S[key] ?? ''; x.onchange = () => { const v = parseFloat(x.value); if (!isNaN(v) && v >= min && v <= max) { S[key] = v; if (key !== 'zone') S.place = 'My spot'; persist(); render(); } }; d.appendChild(x); b.appendChild(d); };
    row('Latitude (north positive)', 'lat', -89, 89); row('Longitude (east positive)', 'lon', -180, 180); row('Time zone, hours from UTC (for example 5.5)', 'zone', -12, 14);
    P.note(b, 'The dial is drawn for standard time, so it reads clock time once the correction table is added. Near the poles, a flat dial gets very stretched; a wall dial works better between about 10° and 60°.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); locate(); };
  if (store.data.seen) $('#start').hidden = true;
  if (S.lat != null) render(); else defaultPlace();
  loop();
  window.__dial = { S, st, dialSvg, gnomonSvg, lineAngle, hourAngleClock, eot, solarNoon, setPlace, render, zoneOf, maxH };
})();
