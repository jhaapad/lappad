/* Kolam: mirror curves on a dot grid. The line travels diagonally through the midpoints of cell edges
   and bounces off walls; merging strands at crossings gives a single closed line. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { shape: 'square', n: 5, sym: true, ink: 'flour', speed: 1 };
  const store = Kit.store('kolam.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const SHAPES = { square: 'Square', diamond: 'Diamond', steps: 'Steps', wide: 'Wide' };
  const INKS = { flour: ['#2a1712', '#f6efe2', '#f6efe2'], colour: ['#1b1022', '#ffd36e', '#ffffff'], chalk: ['#222a2a', '#e8f0ec', '#e8f0ec'], paper: ['#f5efe4', '#7a2a1f', '#1d1d1d'] };
  const st = { N: 5, M: 5, cells: null, wall: new Map(), curves: [], anim: 0, t0: 0 };
  const cv = $('#cv'), g = cv.getContext('2d');

  /* ---------- the grid: cells hold dots; edge points are where walls (mirrors) can sit ---------- */
  function makeCells() {
    const n = S.n; let N = n, M = n; if (S.shape === 'wide') { N = n + Math.ceil(n / 2); M = n; }
    if (S.shape === 'diamond') { N = M = n % 2 ? n : n + 1; }
    const has = (i, j) => { if (S.shape === 'diamond') { const c = (N - 1) / 2; return Math.abs(i - c) + Math.abs(j - c) <= c; } if (S.shape === 'steps') { const c = (N - 1) / 2; return Math.max(Math.abs(i - c), Math.abs(j - c)) <= c && (Math.abs(i - c) + Math.abs(j - c) <= c * 1.5); } return true; };
    st.N = N; st.M = M; st.cells = [...Array(N)].map((_, i) => [...Array(M)].map((_, j) => has(i, j)));
  }
  const cell = (i, j) => i >= 0 && j >= 0 && i < st.N && j < st.M && st.cells[i][j];
  // a point (x, y) on the doubled grid with x + y odd is the middle of an edge between two cells
  function cellsOf(x, y) { return x % 2 === 0 ? [[x / 2 - 1, (y - 1) / 2], [x / 2, (y - 1) / 2]] : [[(x - 1) / 2, y / 2 - 1], [(x - 1) / 2, y / 2]]; }
  function isWall(x, y) { const [a, b] = cellsOf(x, y); const ca = cell(...a), cb = cell(...b); if (ca !== cb) return true; if (!ca) return false; return !!st.wall.get(x + ',' + y); }
  function interiorEdges() { const out = []; for (let x = 1; x < 2 * st.N; x++) for (let y = 1; y < 2 * st.M; y++) if ((x + y) % 2 === 1) { const [a, b] = cellsOf(x, y); if (cell(...a) && cell(...b)) out.push([x, y]); } return out; }

  /* ---------- tracing ---------- */
  function trace() {
    const seen = new Set(), curves = [];
    const key = (x, y, dx, dy) => x + ',' + y + ',' + dx + ',' + dy;
    const starts = []; for (let x = 0; x <= 2 * st.N; x++) for (let y = 0; y <= 2 * st.M; y++) if ((x + y) % 2 === 1) { const [a, b] = cellsOf(x, y); if (cell(...a) || cell(...b)) for (const dx of [1, -1]) for (const dy of [1, -1]) starts.push([x, y, dx, dy]); }
    for (const [sx, sy, sdx, sdy] of starts) {
      if (seen.has(key(sx, sy, sdx, sdy))) continue;
      // only start on a step that leads into a cell
      if (!inCell(sx, sy, sdx, sdy)) continue;
      const pts = []; let x = sx, y = sy, dx = sdx, dy = sdy, guard = 0;
      while (guard++ < 20000) {
        if (seen.has(key(x, y, dx, dy))) break; seen.add(key(x, y, dx, dy)); seen.add(key(x, y, -dx, -dy) + 'r');
        pts.push([x, y]);
        x += dx; y += dy; // move diagonally through a cell corner region to the next edge midpoint
        if (isWall(x, y)) { if (x % 2 === 0) dx = -dx; else dy = -dy; }
      }
      if (pts.length > 2) { curves.push(pts); markReverse(pts, seen); }
    }
    st.curves = curves; return curves;
  }
  function inCell(x, y, dx, dy) { const cx = x + dx / 2, cy = y + dy / 2; return cell(Math.floor(cx / 2), Math.floor(cy / 2)); }
  function markReverse(pts, seen) { }
  // which curve passes through each interior edge, and in how many strands
  function strandsAt(curves) { const m = new Map(); curves.forEach((c, ci) => c.forEach(([x, y]) => { const k = x + ',' + y; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(ci); })); return m; }

  function generate() {
    makeCells(); st.wall = new Map();
    const E = interiorEdges(), orbit = (x, y) => { const X = 2 * st.N, Y = 2 * st.M; const set = new Set([[x, y], [X - x, y], [x, Y - y], [X - x, Y - y]].concat(st.N === st.M ? [[y, x], [Y - y, x], [y, X - x], [Y - y, X - x]] : []).map(p => p.join(','))); return [...set].map(s => s.split(',').map(Number)); };
    const p = .18 + Math.random() * .3;
    const done = new Set();
    E.forEach(([x, y]) => { const k = x + ',' + y; if (done.has(k)) return; const on = Math.random() < p, grp = S.sym ? orbit(x, y) : [[x, y]]; grp.forEach(([a, b]) => { done.add(a + ',' + b); if (on) st.wall.set(a + ',' + b, 1); }); });
    // merge strands until one line remains: first keeping full symmetry, then mirror symmetry only, then any single gap
    const orbit4 = (x, y) => { const X = 2 * st.N, Y = 2 * st.M; return [...new Set([[x, y], [X - x, y], [x, Y - y], [X - x, Y - y]].map(p => p.join(',')))].map(s => s.split(',').map(Number)); };
    const stages = S.sym ? [[orbit, 150], [orbit4, 150], [(x, y) => [[x, y]], 400]] : [[(x, y) => [[x, y]], 600]];
    for (const [orb, passes] of stages) for (let pass = 0; pass < passes; pass++) {
      const cs = dedupe(trace()); if (cs.length <= 1) break;
      const sm = strandsAt(cs), cands = E.filter(([x, y]) => { const s = sm.get(x + ',' + y); return s && s.size > 1; });
      if (!cands.length) break;
      const [x, y] = cands[Math.floor(Math.random() * cands.length)], grp = orb(x, y);
      const flip = () => grp.forEach(([a, b]) => { const k = a + ',' + b; if (st.wall.get(k)) st.wall.delete(k); else st.wall.set(k, 1); });
      flip(); if (dedupe(trace()).length > cs.length) flip();
    }
    st.curves = dedupe(trace()); store.data.last = { shape: S.shape, n: S.n, wall: [...st.wall.keys()] }; persist();
    start();
  }
  // the tracer finds each loop twice (once each way); keep one copy
  function dedupe(cs) { const out = [], seen = new Set(); cs.forEach(c => { const sig = c.map(p => p.join(',')).sort().join('|'); if (!seen.has(sig)) { seen.add(sig); out.push(c); } }); st.curves = out; return out; }

  /* ---------- drawing ---------- */
  function layout() { const d = Math.min(2, devicePixelRatio || 1), R = cv.getBoundingClientRect(); cv.width = Math.round(R.width * d); cv.height = Math.round(R.height * d); const s = Math.min(cv.width / (2 * st.N + 1.2), cv.height / (2 * st.M + 1.2)); return { d, s, ox: (cv.width - 2 * st.N * s) / 2, oy: (cv.height - 2 * st.M * s) / 2 }; }
  let Lt = null;
  function draw(frac) {
    if (!Lt) Lt = layout(); const { d, s, ox, oy } = Lt, [bg, ink, dot] = INKS[S.ink]; const X = x => ox + x * s, Y = y => oy + y * s;
    g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
    // a soft floor texture
    if (S.ink !== 'paper') { for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .025})`; g.fillRect(Math.random() * cv.width, Math.random() * cv.height, 2 * d, 2 * d); } }
    for (let i = 0; i < st.N; i++) for (let j = 0; j < st.M; j++) if (st.cells[i][j]) { g.fillStyle = dot; g.beginPath(); g.arc(X(2 * i + 1), Y(2 * j + 1), Math.max(2.2 * d, s * .09), 0, 7); g.fill(); }
    const total = st.curves.reduce((a, c) => a + c.length, 0); let budget = frac * total;
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(2 * d, s * .13); g.shadowColor = S.ink === 'colour' ? ink : 'transparent'; g.shadowBlur = S.ink === 'colour' ? 8 * d : 0;
    st.curves.forEach((c, ci) => {
      if (budget <= 0) return; const n = Math.min(c.length, Math.ceil(budget)); budget -= c.length;
      g.strokeStyle = S.ink === 'colour' && st.curves.length > 1 ? `hsl(${(ci * 67 + 30) % 360},90%,70%)` : ink;
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      g.beginPath(); const m0 = mid(c[c.length - 1], c[0]); g.moveTo(X(m0[0]), Y(m0[1]));
      for (let k = 0; k < n; k++) { const p = c[k], q = c[(k + 1) % c.length], m = mid(p, q); // round the turns: control point at the edge midpoint, pulled toward it
        g.quadraticCurveTo(X(p[0]), Y(p[1]), X(m[0]), Y(m[1])); }
      if (n === c.length) g.closePath(); g.stroke();
    });
    g.shadowBlur = 0;
  }
  function start() { Lt = layout(); st.t0 = performance.now(); cancelAnimationFrame(st.anim); const dur = 2500 + st.curves.reduce((a, c) => a + c.length, 0) * 12 / S.speed; const f = now => { const k = Math.min(1, (now - st.t0) / dur); draw(k); if (k < 1) st.anim = requestAnimationFrame(f); }; st.anim = requestAnimationFrame(f); info(); }
  function info() { $('#btnSize').textContent = S.shape === 'wide' ? `${st.N} × ${st.M}` : `${S.n} × ${S.n}`; const n = st.curves.length; if (n > 1) toast(`${n} loops this time. Tap a gap between two dots to join them, or make a new one.`); }

  /* ---------- tapping a gap toggles its mirror ---------- */
  cv.addEventListener('click', e => {
    if (!Lt) return; const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * Lt.d, py = (e.clientY - r.top) * Lt.d;
    const gx = Math.round((px - Lt.ox) / Lt.s), gy = Math.round((py - Lt.oy) / Lt.s);
    if ((gx + gy) % 2 !== 1) return; const [a, b] = cellsOf(gx, gy); if (!cell(...a) || !cell(...b)) return;
    const k = gx + ',' + gy; if (st.wall.get(k)) st.wall.delete(k); else st.wall.set(k, 1);
    dedupe(trace()); Lt = layout(); draw(1); const n = st.curves.length; toast(n === 1 ? 'One single line.' : n + ' separate loops.');
  });
  function shapes() { const b = $('#shapes'); b.innerHTML = ''; Object.entries(SHAPES).forEach(([k, t]) => { const x = el('button', '', t); x.setAttribute('aria-pressed', S.shape === k); x.onclick = () => { S.shape = k; persist(); shapes(); generate(); }; b.appendChild(x); }); }
  $('#btnNew').onclick = generate;
  $('#btnRedraw').onclick = start;
  $('#btnSize').onclick = () => { const sizes = [3, 4, 5, 6, 7, 9, 11, 13]; S.n = sizes[(sizes.indexOf(S.n) + 1) % sizes.length]; persist(); generate(); };
  $('#btnSym').onclick = () => { S.sym = !S.sym; persist(); $('#btnSym').setAttribute('aria-pressed', S.sym); generate(); };
  $('#btnSym').setAttribute('aria-pressed', S.sym);
  function svg() {
    const s = 20, W = 2 * st.N * s + 2 * s, H = 2 * st.M * s + 2 * s, X = x => s + x * s, Y = y => s + y * s, [bg, ink, dot] = INKS[S.ink];
    let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 4}" height="${H * 4}"><rect width="100%" height="100%" fill="${bg}"/>`;
    for (let i = 0; i < st.N; i++) for (let j = 0; j < st.M; j++) if (st.cells[i][j]) out += `<circle cx="${X(2 * i + 1)}" cy="${Y(2 * j + 1)}" r="1.9" fill="${dot}"/>`;
    st.curves.forEach(c => { const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m0 = mid(c[c.length - 1], c[0]); let dd = `M${X(m0[0])} ${Y(m0[1])}`; c.forEach((p, k) => { const m = mid(p, c[(k + 1) % c.length]); dd += ` Q${X(p[0])} ${Y(p[1])} ${X(m[0])} ${Y(m[1])}`; }); out += `<path d="${dd} Z" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`; });
    return out + '</svg>';
  }
  $('#btnSave').onclick = () => P.open('Save', b => {
    P.button(b, 'Picture (PNG)', () => { draw(1); cv.toBlob(bl => Kit.share(bl, 'kolam.png', 'Kolam')); });
    P.button(b, 'Lines (SVG)', () => Kit.download(new Blob([svg()], { type: 'image/svg+xml' }), 'kolam.svg'));
    P.note(b, 'The SVG keeps the line as one smooth path, good for printing large, for cutting machines and for pen plotters.');
  });
  $('#btnSet').onclick = () => P.open('Kolam', b => {
    P.opts(b, 'Ink', 'ink', [['flour', 'Rice flour'], ['colour', 'Colour'], ['chalk', 'Chalk'], ['paper', 'On paper']], '', () => { Lt = null; draw(1); });
    P.range(b, 'Drawing speed', 'speed', .3, 4, .1, v => v.toFixed(1) + '×');
    P.grp(b, 'How it works'); P.note(b, 'Each dot sits in its own square. The line runs diagonally from the middle of one square\'s side to the next. Where a mirror sits on a side, the line bounces back; where none does, it crosses. Mirrors on every outer edge keep the line inside. Adding or removing a mirror where two different loops cross joins them, so Kolam keeps flipping mirrors at such crossings until one line is left.');
  });
  addEventListener('resize', () => { Lt = null; draw(1); });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  shapes(); generate();
  window.__kolam = { st, S, generate, trace, dedupe, svg };
})();
