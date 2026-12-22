/* Jitter: geographic masking of GPS points before sharing data. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('jitter.v1', { how: 'donut', a: 100, b: 500, keep: false }), S = store.set;
  function csv(t) {
    const rows = []; let row = [], f = '', q = false; const sep = (t.split('\n')[0].match(/\t/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
    for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; } else if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
    if (f || row.length) { row.push(f); rows.push(row); } return rows.filter(r => r.some(x => x.trim()));
  }
  const map = L.map('map', { zoomControl: false }).setView([25.78, 84.73], 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map);
  const lay = L.layerGroup().addTo(map), orig = L.layerGroup();
  let data = null, moved = null, showOrig = false;
  const R = 6371000, rad = Math.PI / 180;
  function move(la, ln, how, a, b, rnd) {
    if (how === 'grid') { const dLa = a / 111320, dLn = a / (111320 * Math.cos(la * rad)); return [(Math.floor(la / dLa) + 0.5) * dLa, (Math.floor(ln / dLn) + 0.5) * dLn]; }
    const th = rnd() * 2 * Math.PI, r = Math.sqrt(a * a + rnd() * (b * b - a * a)); // even spread over the ring's area
    return [la + r * Math.cos(th) / 111320, ln + r * Math.sin(th) / (111320 * Math.cos(la * rad))];
  }
  const dist = (p, q) => { const dl = (q[0] - p[0]) * rad, dn = (q[1] - p[1]) * rad, x = Math.sin(dl / 2) ** 2 + Math.cos(p[0] * rad) * Math.cos(q[0] * rad) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  function parse() {
    const rows = csv($('#src').value); if (rows.length < 2) return null;
    const h = rows[0].map(x => x.trim().toLowerCase());
    let la = h.findIndex(x => /^(lat|latitude|y|gps_latitude|_gps_latitude)$/.test(x) || /latitude/.test(x)), ln = h.findIndex(x => /^(lon|lng|long|longitude|x|gps_longitude|_gps_longitude)$/.test(x) || /longitude/.test(x));
    if (la < 0 || ln < 0) return { err: 'Could not find latitude and longitude columns. Name them lat and lon.' };
    const pts = []; rows.slice(1).forEach((r, i) => { const a = parseFloat(r[la]), b = parseFloat(r[ln]); if (isFinite(a) && isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) pts.push({ i, ll: [a, b], row: r }); });
    return { head: rows[0], la, ln, pts };
  }
  function run() {
    S.how = $('#how').value; S.a = +$('#a').value; S.b = +$('#b').value; S.keep = $('#keep').checked; store.data.text = $('#src').value; store.save();
    $('#andL').style.display = $('#b').style.display = S.how === 'grid' ? 'none' : '';
    data = parse(); lay.clearLayers(); orig.clearLayers();
    if (!data) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste points to move.</p>'; return; }
    if (data.err) { $('#out').innerHTML = `<p class="bad">${esc(data.err)}</p>`; return; }
    if (S.how === 'donut' && !(S.b > S.a && S.a >= 0)) { $('#out').innerHTML = '<p class="bad">The larger distance must be bigger than the smaller one.</p>'; return; }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]; let s = seed; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    moved = data.pts.map(p => move(p.ll[0], p.ll[1], S.how, S.a, S.b, rnd));
    data.pts.forEach((p, k) => { L.circleMarker(moved[k], { radius: 5, color: '#ffb35c', weight: 1, fillOpacity: 0.9 }).addTo(lay); L.circleMarker(p.ll, { radius: 4, color: '#ff4d4d', weight: 1, fillOpacity: 0.7 }).addTo(orig); L.polyline([p.ll, moved[k]], { color: '#ff4d4d', weight: 1, opacity: 0.5 }).addTo(orig); });
    map.fitBounds(L.latLngBounds(data.pts.map(p => p.ll)).pad(0.2));
    // how well hidden: distance moved, and whether the nearest real home is still the true one
    const d = data.pts.map((p, k) => dist(p.ll, moved[k])).sort((a, b) => a - b), med = d[d.length >> 1];
    let own = 0, ranks = []; data.pts.forEach((p, k) => { const m = moved[k], dOwn = dist(m, p.ll); let closer = 0; data.pts.forEach((q, j) => { if (j !== k && dist(m, q.ll) < dOwn) closer++; }); if (closer === 0) own++; ranks.push(closer); });
    ranks.sort((a, b) => a - b);
    const shared = S.how === 'grid' ? new Set(moved.map(m => m.join())).size : null;
    $('#out').innerHTML = `<h4>${data.pts.length} points moved</h4>Half moved more than <b>${Math.round(med)} m</b>; the least moved ${Math.round(d[0])} m and the most ${Math.round(d[d.length - 1])} m.` +
      (shared ? `<br>They now sit on ${shared} grid centres, so on average ${(data.pts.length / shared).toFixed(1)} points share each one.` : '') +
      `<h4>How well hidden</h4>For <b>${own}</b> of ${data.pts.length} points (${Math.round(100 * own / data.pts.length)}%), the moved point is still closer to its own home than to any other point in the data. Someone who knew every home could guess those. Typical: ${ranks[ranks.length >> 1]} other homes are closer than the true one.` +
      `<p style="color:var(--dim)">With more homes around that are not in your data, the real protection is higher. Aim for a distance at which each moved point could belong to several homes, and check what your ethics committee or data archive asks for.</p>`;
  }
  $('#btnRun').onclick = run; ['how', 'keep'].forEach(id => $('#' + id).onchange = run);
  $('#btnShow').onclick = () => { showOrig = !showOrig; if (showOrig) orig.addTo(map); else map.removeLayer(orig); $('#btnShow').textContent = showOrig ? 'Hide originals' : 'Show originals'; };
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.csv,.tsv,.txt'); if (!fs.length) return; $('#src').value = await fs[0].text(); run(); };
  $('#btnSave').onclick = () => {
    if (!moved) return toast('Move the points first.');
    const h = data.head.slice(), rows = [];
    const out = h.map((c, i) => i === data.la ? 'lat_masked' : i === data.ln ? 'lon_masked' : c); if (S.keep) out.push('lat_original', 'lon_original');
    rows.push(out);
    data.pts.forEach((p, k) => { const r = p.row.slice(); r[data.la] = moved[k][0].toFixed(6); r[data.ln] = moved[k][1].toFixed(6); if (S.keep) r.push(p.ll[0], p.ll[1]); rows.push(r); });
    Kit.download(new Blob([Files.csv(rows) + '\n'], { type: 'text/csv' }), 'masked-' + Kit.stamp() + '.csv');
    toast(S.keep ? 'Saved with the originals too: keep that file private.' : 'Saved without the original points.');
  };
  const SAMPLE = (() => { let s = 'household,lat,lon,members\n', seed = 3; const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280; for (let i = 1; i <= 60; i++) { const c = i % 3; const la = 25.78 + [0, 0.02, -0.015][c] + (r() - 0.5) * 0.012, ln = 84.73 + [0, 0.025, 0.03][c] + (r() - 0.5) * 0.012; s += `H${i},${la.toFixed(6)},${ln.toFixed(6)},${2 + Math.floor(r() * 6)}\n`; } return s; })();
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); setTimeout(() => map.invalidateSize(), 100); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; setTimeout(() => { map.invalidateSize(); run(); }, 100); };
  $('#btnSet').onclick = () => toast('Each run uses fresh randomness, so run it once and save that file. Never share the file with original columns.', 6000);
  $('#how').value = S.how; $('#a').value = S.a; $('#b').value = S.b; $('#keep').checked = S.keep;
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  run();
  window.__jitter = { move, dist, run };
})();
