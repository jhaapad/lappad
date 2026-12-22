/* Mehndi: generated and symmetry-drawn henna designs. */
(function () {
  'use strict';
  const { $, toast } = Kit;
  const store = Kit.store('mehndi.v1', { skin: 0, fold: 8 }), S = store.set;
  const SKINS = [['#f1d0b0', '#6b2f12'], ['#d7a77f', '#4a1e08'], ['#a8714a', '#2e1205'], ['#f6efe3', '#7a3a16']];
  const cv = $('#cv'), x = cv.getContext('2d'); let W, H, R, cx, cy, mode = 'grow', strokes = [], seed = Date.now() % 100000, growT = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function size() { const d = devicePixelRatio || 1; W = cv.width = cv.clientWidth * d; H = cv.height = cv.clientHeight * d; cx = W / 2; cy = H / 2; R = Math.min(W, H) * 0.46; }
  // ---------- motifs, drawn in a wedge that points up, at radius r ----------
  const M = {
    petal(r, w, f) { x.beginPath(); x.moveTo(0, -r); x.quadraticCurveTo(w, -r - w * 1.4, 0, -r - w * 2.6); x.quadraticCurveTo(-w, -r - w * 1.4, 0, -r); if (f) x.fill(); x.stroke(); x.beginPath(); x.moveTo(0, -r - w * 0.4); x.lineTo(0, -r - w * 2.1); x.stroke(); },
    paisley(r, w) { x.beginPath(); x.moveTo(0, -r); x.bezierCurveTo(w * 1.6, -r - w * 0.4, w * 1.4, -r - w * 2.6, 0, -r - w * 2.4); x.bezierCurveTo(-w * 0.6, -r - w * 2.2, w * 0.2, -r - w * 1.6, w * 0.5, -r - w * 1.9); x.bezierCurveTo(w * 0.9, -r - w * 1.1, -w * 0.4, -r - w * 0.4, 0, -r); x.stroke(); x.beginPath(); x.arc(w * 0.45, -r - w * 1.0, w * 0.25, 0, 7); x.stroke(); },
    dots(r, w) { for (let k = -1; k <= 1; k++) { x.beginPath(); x.arc(k * w * 0.9, -r - w * (k ? 0.3 : 0.9), w * 0.28, 0, 7); x.fill(); } },
    scallop(r, w, f, n) { const a = Math.PI / n; x.beginPath(); x.arc(0, 0, r + w, -Math.PI / 2 - a, -Math.PI / 2 + a); x.stroke(); x.beginPath(); x.moveTo(Math.sin(-a) * r, -Math.cos(a) * r); x.quadraticCurveTo(0, -r - w * 2, Math.sin(a) * r, -Math.cos(a) * r); x.stroke(); x.beginPath(); x.arc(0, -r - w * 1.2, w * 0.22, 0, 7); x.fill(); },
    vine(r, w, f, n) { const a = Math.PI / n; x.beginPath(); for (let t = -a; t <= a + 1e-6; t += a / 10) { const rr = r + w * Math.sin((t + a) / (2 * a) * Math.PI * 2) * 0.8; x.lineTo(Math.sin(t) * rr, -Math.cos(t) * rr); } x.stroke(); x.beginPath(); x.ellipse(0, -r - w * 1.3, w * 0.25, w * 0.6, 0, 0, 7); x.stroke(); },
    net(r, w, f, n) { const a = Math.PI / n; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(Math.sin(s * a) * r, -Math.cos(a) * r); x.lineTo(0, -r - w * 2); x.stroke(); } x.beginPath(); x.moveTo(Math.sin(-a) * (r + w * 2), -Math.cos(a) * (r + w * 2)); x.lineTo(0, -r); x.lineTo(Math.sin(a) * (r + w * 2), -Math.cos(a) * (r + w * 2)); x.stroke(); },
    leaf(r, w, f) { x.beginPath(); x.ellipse(0, -r - w * 1.2, w * 0.55, w * 1.2, 0, 0, 7); if (f) x.fill(); x.stroke(); for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(0, -r - w * (0.6 + k * 0.5)); x.lineTo(w * 0.4, -r - w * (0.9 + k * 0.5)); x.stroke(); } },
  };
  const KINDS = Object.keys(M);
  let rings = [];
  function design() {
    rings = []; let r = R * 0.07; const ink = SKINS[S.skin][1];
    rings.push({ kind: 'center' });
    while (r < R * 0.9) {
      const n = [6, 8, 8, 10, 12, 12, 16, 16, 20, 24][Math.floor(rnd() * 10)], kind = KINDS[Math.floor(rnd() * KINDS.length)];
      const w = Math.min(R * 0.085, (2 * Math.PI * r / n) * 0.36) * (0.9 + rnd() * 0.5), fill = rnd() < 0.35, rot = rnd() < 0.5 ? 0 : Math.PI / n;
      rings.push({ kind, r, w, n, fill, rot, band: rnd() < 0.5 });
      r += w * 2.6 + R * 0.01;
    }
    growT = performance.now();
  }
  function paint(t) {
    const [skin, ink] = SKINS[S.skin]; x.fillStyle = skin; x.fillRect(0, 0, W, H);
    x.save(); x.translate(cx, cy); x.strokeStyle = ink; x.fillStyle = ink; x.lineCap = 'round'; x.lineJoin = 'round';
    if (mode === 'grow') {
      const shown = Math.min(rings.length, (t - growT) / 260);
      rings.forEach((g, i) => {
        if (i > shown) return; const a = Math.min(1, shown - i); x.globalAlpha = a;
        if (g.kind === 'center') { x.lineWidth = R * 0.008; for (let k = 1; k <= 3; k++) { x.beginPath(); x.arc(0, 0, R * 0.022 * k, 0, 7); x.stroke(); } x.beginPath(); x.arc(0, 0, R * 0.012, 0, 7); x.fill(); return; }
        x.lineWidth = Math.max(1.5, g.w * 0.15);
        if (g.band) { x.beginPath(); x.arc(0, 0, g.r - g.w * 0.25, 0, 7); x.stroke(); }
        for (let k = 0; k < g.n; k++) { x.save(); x.rotate(g.rot + k * 2 * Math.PI / g.n); M[g.kind](g.r, g.w, g.fill, g.n); x.restore(); }
      });
      x.globalAlpha = 1;
    } else {
      const f = S.fold; x.lineWidth = R * 0.012;
      x.strokeStyle = ink + '22'; x.lineWidth = 1; for (let k = 0; k < f; k++) { x.save(); x.rotate(k * 2 * Math.PI / f); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -R); x.stroke(); x.restore(); }
      x.strokeStyle = ink; x.lineWidth = R * 0.012;
      for (const s of strokes) for (let k = 0; k < f; k++) for (const m of [1, -1]) { x.save(); x.rotate(k * 2 * Math.PI / f); x.scale(m, 1); x.beginPath(); s.forEach((p, i) => i ? x.lineTo(p[0] * R, p[1] * R) : x.moveTo(p[0] * R, p[1] * R)); x.stroke(); x.restore(); }
    }
    x.restore();
  }
  function loop(t) { paint(t); requestAnimationFrame(loop); }
  let drawing = null;
  cv.addEventListener('pointerdown', e => { if (mode !== 'draw') return; const p = pt(e); drawing = [p]; strokes.push(drawing); cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (drawing) drawing.push(pt(e)); });
  addEventListener('pointerup', () => { drawing = null; });
  function pt(e) { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; return [((e.clientX - r.left) * d - cx) / R, ((e.clientY - r.top) * d - cy) / R]; }
  $('#btnNew').onclick = () => { if (mode === 'draw') { strokes = []; return; } seed = Math.floor(Math.random() * 1e9) % 2147483646 + 1; design(); };
  $('#btnMode').onclick = () => { mode = mode === 'grow' ? 'draw' : 'grow'; $('#btnMode').textContent = mode === 'grow' ? 'Draw' : 'Grow'; $('#btnNew').textContent = mode === 'grow' ? 'New design' : 'Clear'; if (mode === 'draw') toast('Draw in one slice: it repeats round the circle.'); else design(); };
  $('#btnSkin').onclick = () => { S.skin = (S.skin + 1) % SKINS.length; store.save(); };
  $('#btnFold').onclick = () => { const o = [6, 8, 12, 16]; S.fold = o[(o.indexOf(S.fold) + 1) % o.length]; store.save(); $('#btnFold').textContent = S.fold + '-fold'; };
  $('#btnUndo').onclick = () => { if (mode === 'draw') strokes.pop(); else { rings.pop(); } };
  $('#btnSave').onclick = () => { growT = -1e9; paint(performance.now()); cv.toBlob(b => Kit.download(b, 'mehndi-' + Kit.stamp() + '.png')); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnSet').onclick = () => toast('Each design comes from rings of seven motifs, chosen and sized at random.', 4000);
  $('#btnFold').textContent = S.fold + '-fold';
  if (store.data.seen) $('#start').hidden = true;
  addEventListener('resize', () => { size(); design(); });
  size(); design(); requestAnimationFrame(loop);
  window.__mehndi = { design, rings: () => rings };
})();
