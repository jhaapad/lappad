/* Aasmaan: keep the colour of the sky, day after day. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('aasmaan.v1', {}); const D = store.data; D.skies = D.skies || [];
  const NAMES = [
    ['Deep blue', [52, 98, 168]], ['Clear blue', [96, 150, 214]], ['Pale blue', [160, 196, 230]], ['Washed blue', [190, 210, 228]],
    ['Winter haze', [200, 204, 205]], ['Smoky haze', [178, 176, 168]], ['Dusty yellow', [212, 196, 160]], ['Smog brown', [170, 150, 120]],
    ['Monsoon grey', [128, 138, 148]], ['Storm slate', [84, 94, 110]], ['Cloud white', [232, 234, 236]],
    ['Dawn pink', [236, 182, 178]], ['Sunset orange', [236, 150, 92]], ['Golden hour', [240, 196, 120]], ['Dusk violet', [120, 104, 150]],
    ['Twilight blue', [44, 62, 110]], ['Night', [18, 22, 34]], ['City night', [60, 48, 48]],
  ];
  const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  function name(c) { let b = null, bd = 1e9; for (const [n, r] of NAMES) { const d = (c[0] - r[0]) ** 2 + (c[1] - r[1]) ** 2 * 1.2 + (c[2] - r[2]) ** 2; if (d < bd) { bd = d; b = n; } } return b; }
  function sample(src, w, h) {
    const cv = document.createElement('canvas'), s = 96; cv.width = cv.height = s; const x = cv.getContext('2d');
    const side = Math.min(w, h) * 0.34; x.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, s, s);
    const d = x.getImageData(0, 0, s, s).data, px = [];
    for (let i = 0; i < d.length; i += 4) { const dx = (i / 4) % s - s / 2, dy = Math.floor(i / 4 / s) - s / 2; if (dx * dx + dy * dy > (s / 2) ** 2) continue; const l = d[i] + d[i + 1] + d[i + 2]; if (l > 740) continue; px.push([d[i], d[i + 1], d[i + 2], l]); }
    if (!px.length) return null; px.sort((a, b) => a[3] - b[3]); const mid = px.slice(Math.floor(px.length * 0.2), Math.ceil(px.length * 0.8));
    return [0, 1, 2].map(k => mid.reduce((a, p) => a + p[k], 0) / mid.length);
  }
  let stream = null;
  async function cam() { try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); $('#vid').srcObject = stream; await $('#vid').play(); live(); } catch (e) { toast('No camera here. Use From a photo instead.'); } }
  function live() { requestAnimationFrame(live); const v = $('#vid'); if (!v.videoWidth || $('.cam').hidden) return; if (performance.now() % 500 > 40) return; const c = sample(v, v.videoWidth, v.videoHeight); if (c) { $('#ring').style.background = hex(c); $('#now').textContent = name(c); } }
  function keep(c, t) { D.skies.push({ t: t || Date.now(), c: c.map(Math.round) }); store.save(); toast(`Kept: ${name(c)}, ${hex(c)}.`); }
  $('#btnCatch').onclick = () => { const v = $('#vid'); if (!v.videoWidth) return toast('Open the camera first, or use a photo.'); const c = sample(v, v.videoWidth, v.videoHeight); if (!c) return toast('Too bright: point away from the sun.'); keep(c); };
  $('#btnPhoto').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files[0]; if (!f) return; const img = new Image(); img.onload = () => { const c = sample(img, img.naturalWidth, img.naturalHeight); if (c) keep(c, f.lastModified || Date.now()); URL.revokeObjectURL(img.src); }; img.src = URL.createObjectURL(f); }; i.click(); };
  function diary() {
    const byDay = new Map(); D.skies.slice().sort((a, b) => a.t - b.t).forEach(s => { const d = new Date(s.t).toDateString(); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(s); });
    const counts = {}; D.skies.forEach(s => { const n = name(s.c); counts[n] = (counts[n] || 0) + 1; });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, k]) => `${n} (${k})`).join(', ');
    $('#diary').innerHTML = (D.skies.length ? `<div class="sum">${D.skies.length} skies on ${byDay.size} days. Most often: ${esc(top)}.</div>` : '<div class="sum">No skies yet. Keep one from the camera.</div>') +
      [...byDay.entries()].reverse().map(([d, ss]) => `<div class="day"><small>${new Date(ss[0].t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small>${ss.map(s => `<div class="sw" style="background:${hex(s.c)}" data-t="${new Date(s.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${esc(name(s.c))}"></div>`).join('')}</div>`).join('');
  }
  let view = 'cam';
  $('#btnDiary').onclick = () => { view = view === 'cam' ? 'diary' : 'cam'; $('.cam').hidden = view !== 'cam'; $('#diary').hidden = view !== 'diary'; $('#btnDiary').textContent = view === 'cam' ? 'Diary' : 'Camera'; if (view === 'diary') diary(); };
  $('#btnPoster').onclick = () => {
    if (!D.skies.length) return toast('Keep a few skies first.');
    const ss = D.skies.slice().sort((a, b) => a.t - b.t), cols = Math.ceil(Math.sqrt(ss.length * 1.5)), rows = Math.ceil(ss.length / cols), cell = 90, pad = 60, W = cols * cell + pad * 2, H = rows * cell + pad * 2 + 60;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, W, H);
    ss.forEach((s, i) => { x.fillStyle = hex(s.c); x.fillRect(pad + (i % cols) * cell + 4, pad + Math.floor(i / cols) * cell + 4, cell - 8, cell - 8); });
    x.fillStyle = '#333'; x.font = '600 22px system-ui'; x.fillText('My sky · ' + new Date(ss[0].t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) + ' to ' + new Date(ss[ss.length - 1].t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }), pad, H - 40);
    cv.toBlob(b => Kit.download(b, 'aasmaan-' + Kit.stamp() + '.png'));
  };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); cam(); };
  $('#btnDemo').onclick = () => {
    $('#start').hidden = true; if (D.skies.length) { $('#btnDiary').click(); return; }
    const now = Date.now(); let seed = 5; const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let d = 40; d >= 0; d--) for (const hr of [8, 13, 18]) { const winter = d > 20; const base = hr === 18 ? (r() < 0.5 ? [236, 160, 100] : [120, 110, 150]) : winter ? [196, 198, 196] : r() < 0.4 ? [128, 138, 148] : [100, 150, 210]; D.skies.push({ t: now - d * 864e5 + (hr - 12) * 36e5, c: base.map(v => Math.max(0, Math.min(255, v + (r() - 0.5) * 30))), demo: 1 }); }
    store.save(); $('#btnDiary').click(); toast('A made-up diary. Clear it in Settings.');
  };
  $('#btnSet').onclick = () => { if (confirm('Delete all kept skies?')) { D.skies = []; store.save(); diary(); } };
  if (store.data.seen) { $('#start').hidden = true; cam(); }
  window.__sky = { name, hex, sample, diary };
})();
