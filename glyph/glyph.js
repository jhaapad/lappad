/* Glyph: draw an alphabet on screen, turn the strokes into outlines and build a real OpenType font in the browser. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { name: 'Mine', pen: 'mono', weight: 70, slant: 0, side: 60, word: 300, borrow: true, trace: true, guides: true, sets: ['upper', 'lower', 'digits', 'punct'], size: 46 };
  const store = Kit.store('glyph.v1', D), S = store.set, persist = () => store.save();
  if (!store.data.g) store.data.g = {};
  const G = store.data.g;
  const P = Kit.panel(S, persist);
  const SETS = {
    upper: ['Capitals', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
    lower: ['Small letters', 'abcdefghijklmnopqrstuvwxyz'],
    digits: ['Numbers', '0123456789'],
    punct: ['Marks', '.,!?\'"-:;()&@/+'],
    extra: ['Extras', '#%*=$€₹£<>[]_~'],
  };
  // font units: x 0..1000 across the square, y from -250 (bottom) to 750 (top); baseline 0
  const CAP = 700, XH = 480, DESC = -200, TOP = 750, BOT = -250;
  const chars = () => S.sets.flatMap(k => [...(SETS[k] ? SETS[k][1] : '')]);
  const has = c => G[c] && G[c].s && G[c].s.length;

  /* ---------- grid of letters ---------- */
  const grid = $('#grid');
  function buildSets() {
    const b = $('#sets'); b.innerHTML = '';
    Object.entries(SETS).forEach(([k, [t]]) => {
      const x = el('button', 'chip', esc(t)); x.setAttribute('aria-pressed', S.sets.includes(k));
      x.onclick = () => { S.sets = S.sets.includes(k) ? S.sets.filter(y => y !== k) : Object.keys(SETS).filter(y => y === k || S.sets.includes(y)); persist(); buildSets(); buildGrid(); };
      b.appendChild(x);
    });
  }
  function buildGrid() {
    grid.innerHTML = '';
    chars().forEach(c => {
      const b = el('button', 'cell' + (has(c) ? ' done' : '')); b.dataset.c = c; b.setAttribute('aria-label', 'Draw ' + c);
      b.innerHTML = `<span class="ghost-ch">${esc(c)}</span><span class="ch">${esc(c)}</span>`;
      if (has(c)) { const cv = el('canvas'); cv.width = cv.height = 124; b.querySelector('.ghost-ch').remove(); b.appendChild(cv); thumb(cv, G[c].s); }
      b.onclick = () => openPad(c);
      grid.appendChild(b);
    });
    stats();
  }
  function thumb(cv, strokes) {
    const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
    const k = cv.width / 1000; drawStrokes(g, strokes, k, 0, TOP * k, '#ffe3a1');
  }
  function drawStrokes(g, strokes, k, ox, oy, col) {
    g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
    strokes.forEach(s => {
      if (s.length === 1) { g.fillStyle = col; g.beginPath(); g.arc(ox + s[0][0] * k, oy - s[0][1] * k, Math.max(1, s[0][2] * k / 2), 0, 7); g.fill(); return; }
      for (let i = 1; i < s.length; i++) {
        g.lineWidth = Math.max(1, (s[i - 1][2] + s[i][2]) / 2 * k);
        g.beginPath(); g.moveTo(ox + s[i - 1][0] * k, oy - s[i - 1][1] * k); g.lineTo(ox + s[i][0] * k, oy - s[i][1] * k); g.stroke();
      }
    });
  }
  function stats() {
    const all = chars(), done = all.filter(has).length;
    $('#sDone').textContent = done; $('#sLeft').textContent = all.length - done; $('#sName').textContent = S.name;
    $('#btnDraw').textContent = done === all.length ? 'Try your font' : done ? 'Draw next letter' : 'Draw the first letter';
  }

  /* ---------- drawing pad ---------- */
  const pad = $('#pad'), pcv = $('#padCv'), pg = pcv.getContext('2d');
  const st = { c: null, cur: null, last: 0, lastPt: null, font: null, fontN: 0, buf: null };
  let box = { x: 0, y: 0, s: 1 };
  function openPad(c) { st.c = c; pad.hidden = false; $('#padChar').textContent = c; sizePad(); drawPad(); }
  function sizePad() {
    const d = Math.min(2, devicePixelRatio || 1), r = pcv.getBoundingClientRect();
    pcv.width = Math.round(r.width * d); pcv.height = Math.round(r.height * d);
    const s = Math.min(pcv.width, pcv.height) * 0.94; box = { x: (pcv.width - s) / 2, y: (pcv.height - s) / 2, s, d };
  }
  const toU = (px, py) => [(px - box.x) / box.s * 1000, TOP - (py - box.y) / box.s * 1000];
  const toPx = (x, y) => [box.x + x / 1000 * box.s, box.y + (TOP - y) / 1000 * box.s];
  function drawPad() {
    const g = pg, k = box.s / 1000; g.clearRect(0, 0, pcv.width, pcv.height);
    g.fillStyle = '#1b1712'; g.fillRect(box.x, box.y, box.s, box.s);
    if (S.trace) { g.fillStyle = 'rgba(255,255,255,.06)'; g.font = `${CAP * 1.02 * k}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const [x, y] = toPx(500, 0); g.fillText(st.c, x, y); }
    if (S.guides) {
      [[CAP, 'capital height', 'rgba(255,207,90,.5)'], [XH, 'small letter height', 'rgba(255,207,90,.3)'], [0, 'baseline', 'rgba(255,122,69,.8)'], [DESC, 'tails', 'rgba(255,207,90,.25)']].forEach(([y, t, c]) => {
        const p = toPx(0, y); g.strokeStyle = c; g.lineWidth = box.d; g.setLineDash(y === 0 ? [] : [6 * box.d, 6 * box.d]);
        g.beginPath(); g.moveTo(box.x, p[1]); g.lineTo(box.x + box.s, p[1]); g.stroke();
        g.fillStyle = c; g.font = `${11 * box.d}px system-ui`; g.textAlign = 'left'; g.fillText(t, box.x + 6 * box.d, p[1] - 4 * box.d);
      });
      g.setLineDash([]);
    }
    const strokes = (G[st.c] && G[st.c].s) || [];
    drawStrokes(g, st.cur ? strokes.concat([st.cur]) : strokes, k, box.x, box.y + TOP * k, '#fff3d1');
    $('#padHint').textContent = strokes.length ? `${strokes.length} stroke${strokes.length > 1 ? 's' : ''}. Tap › for the next letter.` : (st.c >= 'a' && st.c <= 'z' ? 'Small letters sit on the baseline and reach the middle line.' : 'Draw the letter between the lines.');
  }
  function width(e, pt) {
    const w = S.weight;
    if (S.pen === 'mono') return w;
    if (S.pen === 'marker') return w * 1.15;
    if (e.pointerType === 'pen' && e.pressure > 0) return w * (0.35 + e.pressure * 1.1);
    const lp = st.lastPt, now = performance.now();
    if (!lp) return w * 0.9;
    const v = Math.hypot(pt[0] - lp[0], pt[1] - lp[1]) / Math.max(4, now - st.last);
    const target = w * Math.max(0.35, Math.min(1.35, 1.35 - v * 0.55));
    return lp[2] + (target - lp[2]) * 0.35;
  }
  pcv.addEventListener('pointerdown', e => {
    pcv.setPointerCapture(e.pointerId);
    const r = pcv.getBoundingClientRect(), u = toU((e.clientX - r.left) * box.d, (e.clientY - r.top) * box.d);
    st.lastPt = null; const w = width(e, u); st.cur = [[u[0], u[1], w]]; st.lastPt = st.cur[0]; st.last = performance.now(); drawPad();
  });
  pcv.addEventListener('pointermove', e => {
    if (!st.cur) return;
    const r = pcv.getBoundingClientRect(), u = toU((e.clientX - r.left) * box.d, (e.clientY - r.top) * box.d);
    const lp = st.lastPt; if (Math.hypot(u[0] - lp[0], u[1] - lp[1]) < 4) return;
    const p = [u[0], u[1], width(e, u)]; st.cur.push(p); st.lastPt = p; st.last = performance.now(); drawPad();
  });
  const endStroke = () => {
    if (!st.cur) return;
    const s = simplify(st.cur, 3).map(p => p.map(v => Math.round(v)));
    if (!G[st.c]) G[st.c] = { s: [] };
    G[st.c].s.push(s); st.cur = null; changed(); drawPad();
  };
  pcv.addEventListener('pointerup', endStroke); pcv.addEventListener('pointercancel', endStroke);
  function changed() { st.font = null; persist(); }
  function step(d) {
    const all = chars(); let i = all.indexOf(st.c);
    i = (i + d + all.length) % all.length; openPad(all[i]);
  }
  $('#padPrev').onclick = () => step(-1); $('#padNext').onclick = () => step(1);
  $('#padUndo').onclick = () => { if (has(st.c)) { G[st.c].s.pop(); if (!G[st.c].s.length) delete G[st.c]; changed(); drawPad(); } };
  $('#padClear').onclick = () => { delete G[st.c]; changed(); drawPad(); };
  $('#padDone').onclick = () => { pad.hidden = true; buildGrid(); };
  addEventListener('keydown', e => {
    if (pad.hidden) return;
    if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
    else if ((e.ctrlKey || e.metaKey) && e.key === 'z') $('#padUndo').click();
    else if (e.key === 'Escape') $('#padDone').click();
    else if (e.key.length === 1 && chars().includes(e.key) && !e.ctrlKey && !e.metaKey) openPad(e.key);
  });
  addEventListener('resize', () => { if (!pad.hidden) { sizePad(); drawPad(); } });

  // Ramer–Douglas–Peucker on x,y, keeping the width of the kept points
  function simplify(pts, eps) {
    if (pts.length < 3) return pts.slice();
    let dmax = 0, idx = 0; const a = pts[0], b = pts[pts.length - 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / L;
      const dw = Math.abs(pts[i][2] - (a[2] + b[2]) / 2) * 0.3;
      if (d + dw > dmax) { dmax = d + dw; idx = i; }
    }
    if (dmax <= eps) return [a, b];
    return simplify(pts.slice(0, idx + 1), eps).slice(0, -1).concat(simplify(pts.slice(idx), eps));
  }

  /* ---------- strokes to outlines ---------- */
  // Each stroke becomes a union of round dots and four-sided pieces, all wound the same way, so the
  // font's non-zero fill rule merges them into one solid shape with no gaps at the bends.
  function outline(strokes, xs) {
    const path = new opentype.Path(), sk = Math.tan(S.slant * Math.PI / 180);
    const T = (x, y) => [x + xs + y * sk, y];
    const poly = pts => {
      let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
      if (a < 0) pts = pts.slice().reverse();
      pts.forEach((p, i) => { const t = T(p[0], p[1]); i ? path.lineTo(t[0], t[1]) : path.moveTo(t[0], t[1]); }); path.close();
    };
    const dot = (x, y, r) => {
      const c = r * 0.5523, P0 = [[x + r, y], [x, y + r], [x - r, y], [x, y - r]];
      const t0 = T(x + r, y); path.moveTo(t0[0], t0[1]);
      const seg = [[x + r, y + c, x + c, y + r, x, y + r], [x - c, y + r, x - r, y + c, x - r, y], [x - r, y - c, x - c, y - r, x, y - r], [x + c, y - r, x + r, y - c, x + r, y]];
      seg.forEach(s => { const a = T(s[0], s[1]), b = T(s[2], s[3]), e = T(s[4], s[5]); path.curveTo(a[0], a[1], b[0], b[1], e[0], e[1]); });
      path.close(); return P0;
    };
    strokes.forEach(s => {
      if (s.length === 1) { dot(s[0][0], s[0][1], s[0][2] / 2); return; }
      for (let i = 0; i < s.length; i++) {
        const p = s[i], r = p[2] / 2;
        let need = i === 0 || i === s.length - 1;
        if (!need) {
          const a = s[i - 1], b = s[i + 1];
          const t1 = Math.atan2(p[1] - a[1], p[0] - a[0]), t2 = Math.atan2(b[1] - p[1], b[0] - p[0]);
          let dt = Math.abs(t2 - t1); if (dt > Math.PI) dt = 2 * Math.PI - dt;
          need = dt > 0.12 || Math.abs(a[2] - p[2]) > 2 || Math.abs(b[2] - p[2]) > 2;
        }
        if (need) dot(p[0], p[1], r);
        if (i < s.length - 1) {
          const q = s[i + 1], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
          if (L < 0.5) continue;
          const nx = -dy / L, ny = dx / L, rq = q[2] / 2;
          poly([[p[0] + nx * r, p[1] + ny * r], [q[0] + nx * rq, q[1] + ny * rq], [q[0] - nx * rq, q[1] - ny * rq], [p[0] - nx * r, p[1] - ny * r]]);
        }
      }
    });
    return path;
  }
  function inkBox(strokes) {
    let a = Infinity, b = -Infinity;
    strokes.forEach(s => s.forEach(p => { a = Math.min(a, p[0] - p[2] / 2); b = Math.max(b, p[0] + p[2] / 2); }));
    return [a, b];
  }
  function scaled(strokes, kx, ky) { return strokes.map(s => s.map(p => [p[0] * kx, p[1] * ky, p[2] * Math.min(1, (kx + ky) / 1.6 + 0.15)])); }
  function strokesFor(c) {
    if (has(c)) return G[c].s;
    if (!S.borrow) return null;
    const lo = c.toLowerCase(), up = c.toUpperCase();
    if (c === lo && c !== up && has(up)) return scaled(G[up].s, 0.86, XH / CAP);
    if (c === up && c !== lo && has(lo)) return scaled(G[lo].s, 1.12, CAP / XH);
    return null;
  }
  function build() {
    const glyphs = [new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 500, path: new opentype.Path() }), new opentype.Glyph({ name: 'space', unicode: 32, advanceWidth: S.word, path: new opentype.Path() })];
    const used = new Set();
    Object.values(SETS).forEach(([, str]) => [...str].forEach(c => {
      if (used.has(c)) return; used.add(c);
      const s = strokesFor(c); if (!s || !s.length) return;
      const [a, b] = inkBox(s), sk = Math.max(0, Math.tan(S.slant * Math.PI / 180) * CAP * 0.5);
      const path = outline(s, S.side - a);
      glyphs.push(new opentype.Glyph({ name: 'u' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'), unicode: c.codePointAt(0), advanceWidth: Math.round(b - a + S.side * 2 + sk * 0.4), path }));
    }));
    const fam = (S.name || 'Mine').replace(/[^\w \-]/g, '').trim() || 'Mine';
    const font = new opentype.Font({ familyName: fam, styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -220, designer: 'Drawn in Glyph (lappad)', glyphs });
    st.font = font; st.buf = font.toArrayBuffer(); st.glyphCount = glyphs.length - 2;
    $('#sSize').textContent = Math.max(1, Math.round(st.buf.byteLength / 1024)) + ' KB';
    return font;
  }
  async function preview() {
    if (!st.font) build();
    if (st.glyphCount < 1) { $('#tryOut').innerHTML = '<span style="font-size:16px;color:var(--dim)">Draw a few letters first, then they appear here.</span>'; return; }
    const fam = 'GlyphPreview' + (++st.fontN);
    try { const ff = new FontFace(fam, st.buf.slice(0)); await ff.load(); document.fonts.add(ff); $('#tryOut').style.fontFamily = `'${fam}', system-ui`; st.loaded = fam; }
    catch (e) { toast('Your browser could not load the preview, but the download still works.'); }
    $('#tryOut').textContent = $('#tryText').value;
    $('#tryOut').style.fontSize = S.size + 'px';
  }
  function openTry() { $('#try').hidden = false; preview(); }
  $('#tryText').oninput = () => { $('#tryOut').textContent = $('#tryText').value; };
  $('#tryClose').onclick = () => { $('#try').hidden = true; };
  $('#tryBig').onclick = () => { const z = [28, 46, 72, 110]; S.size = z[(z.indexOf(S.size) + 1) % z.length] || 46; persist(); $('#tryOut').style.fontSize = S.size + 'px'; };
  $('#btnTry').onclick = openTry;
  function save() {
    if (!Object.keys(G).length) return toast('Draw at least one letter first.');
    build();
    const fam = st.font.names.fontFamily.en.replace(/\s+/g, '');
    Kit.share(new Blob([st.buf], { type: 'font/otf' }), fam + '-Regular.otf', 'My font');
    toast(`${st.glyphCount} characters saved in ${fam}-Regular.otf. Open it to install.`, 4200);
  }
  $('#btnSave').onclick = save;
  $('#btnDraw').onclick = () => { const next = chars().find(c => !has(c)); next ? openPad(next) : openTry(); };

  /* ---------- a sample hand, so the idea is clear before drawing ---------- */
  const U = CAP / 6;
  const arc = (cx, cy, rx, ry, a0, a1) => { const n = Math.max(6, Math.round(Math.abs(a1 - a0) / 12)), o = []; for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; o.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); } return o; };
  const SAMPLE = {
    A: [[[0, 0], [2, 6], [4, 0]], [[0.7, 2], [3.3, 2]]], B: [[[0, 0], [0, 6], [2.5, 6], ...arc(2.5, 4.5, 1, 1.5, 90, -90), [0, 3]], [[2.5, 3], ...arc(2.6, 1.5, 1.2, 1.5, 90, -90), [0, 0]]],
    C: [arc(2.3, 3, 2.2, 3, 45, 315)], D: [[[0, 0], [0, 6], [1.6, 6], ...arc(1.6, 3, 2.4, 3, 90, -90), [0, 0]]], E: [[[3.5, 6], [0, 6], [0, 0], [3.5, 0]], [[0, 3], [2.8, 3]]],
    F: [[[3.5, 6], [0, 6], [0, 0]], [[0, 3], [2.8, 3]]], G: [arc(2.3, 3, 2.2, 3, 45, 360), [[2.7, 3], [4.5, 3], [4.5, 0.3]]], H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
    I: [[[1, 6], [3, 6]], [[2, 6], [2, 0]], [[1, 0], [3, 0]]], J: [[[1.5, 6], [4, 6]], [[3.2, 6], [3.2, 1.5], ...arc(1.8, 1.5, 1.4, 1.5, 0, -180)]], K: [[[0, 0], [0, 6]], [[3.8, 6], [0, 2.2]], [[1.3, 3.4], [4, 0]]],
    L: [[[0, 6], [0, 0], [3.4, 0]]], M: [[[0, 0], [0.3, 6], [2.2, 1.8], [4.1, 6], [4.4, 0]]], N: [[[0, 0], [0, 6], [4, 0], [4, 6]]], O: [arc(2.3, 3, 2.3, 3, 90, 450)],
    P: [[[0, 0], [0, 6], [2.4, 6], ...arc(2.4, 4.5, 1.3, 1.5, 90, -90), [0, 3]]], Q: [arc(2.3, 3, 2.3, 3, 90, 450), [[2.7, 1.4], [4.5, -0.4]]],
    R: [[[0, 0], [0, 6], [2.4, 6], ...arc(2.4, 4.5, 1.3, 1.5, 90, -90), [0, 3]], [[1.8, 3], [3.8, 0]]], S: [[...arc(2, 4.5, 1.8, 1.5, 15, 270), ...arc(2, 1.5, 1.9, 1.5, 90, -165)]],
    T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]], U: [[[0, 6], [0, 1.8], ...arc(2, 1.8, 2, 1.8, 180, 360), [4, 6]]], V: [[[0, 6], [2, 0], [4, 6]]], W: [[[0, 6], [1.1, 0], [2.2, 4.5], [3.3, 0], [4.4, 6]]],
    X: [[[0, 6], [4, 0]], [[4, 6], [0, 0]]], Y: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]], Z: [[[0, 6], [4, 6], [0, 0], [4, 0]]],
    0: [arc(1.9, 3, 1.9, 3, 90, 450)], 1: [[[0.8, 4.8], [2, 6], [2, 0]], [[0.8, 0], [3.2, 0]]], 2: [[...arc(1.9, 4.3, 1.8, 1.7, 160, -30), [0, 0], [3.8, 0]]],
    3: [[...arc(1.9, 4.6, 1.6, 1.4, 150, -90), ...arc(1.9, 1.6, 1.8, 1.6, 90, -150)]], 4: [[[3, 0], [3, 6], [0, 1.8], [4, 1.8]]], 5: [[[3.6, 6], [0.6, 6], [0.3, 3.3], ...arc(1.9, 1.9, 1.9, 1.9, 135, -150)]],
    6: [[...arc(2, 3, 2, 3, 60, 180), ...arc(2, 1.8, 2, 1.8, 180, 540)]], 7: [[[0, 6], [4, 6], [1.4, 0]]], 8: [arc(2, 4.6, 1.5, 1.4, -90, 270), arc(2, 1.6, 1.8, 1.6, 90, 450)],
    9: [[...arc(2, 4.2, 1.9, 1.8, 0, 360), [3.9, 1.5], [2.6, 0]]], '.': [[[0.5, 0.3]]], ',': [[[0.6, 0.4], [0.3, -0.8]]], '!': [[[0.5, 6], [0.5, 1.8]], [[0.5, 0.3]]],
    '?': [[...arc(1.8, 4.6, 1.6, 1.4, 160, -60), [1.8, 2.4], [1.8, 1.7]], [[1.8, 0.3]]], '-': [[[0, 2.6], [2, 2.6]]], '\'': [[[0.5, 6], [0.4, 4.8]]],
  };
  function sample(onlyEmpty) {
    let rnd = 7; const r = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647 - 0.5);
    let n = 0;
    Object.entries(SAMPLE).forEach(([c, strokes]) => {
      if (onlyEmpty && has(c)) return;
      G[c] = { s: strokes.map(s => s.map(([x, y]) => [Math.round(60 + x * U + r() * 10), Math.round(y * U + r() * 10), Math.round(S.weight * (0.9 + r() * 0.2))])) }; n++;
    });
    changed(); buildGrid(); return n;
  }

  /* ---------- settings ---------- */
  function more() {
    P.open('Glyph', b => {
      P.grp(b, 'Font');
      const s = el('div', 'set'); s.innerHTML = '<div class="lab"><span>Font name</span></div>';
      const i = el('input'); i.type = 'text'; i.maxLength = 28; i.value = S.name; i.oninput = () => { S.name = i.value; changed(); stats(); }; s.appendChild(i); b.appendChild(s);
      P.range(b, 'Slant', 'slant', -10, 20, 1, v => v ? v + '°' : 'upright', 'Leans every letter, like italics.', changed);
      P.range(b, 'Letter spacing', 'side', 0, 180, 5, v => v + ' units', 'Room on each side of every letter.', changed);
      P.range(b, 'Word spacing', 'word', 120, 600, 10, v => v + ' units', '', changed);
      P.toggle(b, 'Borrow missing letters', 'borrow', 'Small letters you skip become small capitals, and the other way round.', changed);
      P.grp(b, 'Pen');
      P.opts(b, 'Pen', 'pen', [['mono', 'Even line'], ['marker', 'Marker'], ['brush', 'Brush']], 'Brush gets thinner when you move fast, or follows a stylus\'s pressure.');
      P.range(b, 'Thickness', 'weight', 20, 160, 5, v => v + ' units', 'For new strokes.');
      P.toggle(b, 'Show a faint letter to trace', 'trace');
      P.toggle(b, 'Show guide lines', 'guides');
      P.grp(b, 'Your drawings');
      const rb = el('div', 'rowbtns'); b.appendChild(rb);
      P.button(rb, 'Fill the empty ones with a sample hand', () => { const n = sample(true); toast(n ? `Added ${n} sample letters. Redraw any of them.` : 'Nothing empty to fill.'); });
      P.button(rb, 'Save drawings', () => Kit.download(new Blob([JSON.stringify({ glyph: 1, name: S.name, g: G })], { type: 'application/json' }), 'glyph-' + (S.name || 'mine') + '.json'));
      const lab = el('label', 'chip', 'Open drawings'); const f = el('input'); f.type = 'file'; f.accept = '.json,application/json'; f.hidden = true; lab.appendChild(f); rb.appendChild(lab);
      f.onchange = async () => { try { const j = JSON.parse(await f.files[0].text()); if (!j.g) throw 0; Object.keys(G).forEach(k => delete G[k]); Object.assign(G, j.g); if (j.name) S.name = j.name; changed(); buildGrid(); P.close(); toast('Drawings opened.'); } catch (e) { toast('That file is not a Glyph drawing.'); } };
      P.button(rb, 'Start again', () => { if (!confirm('Delete every letter you drew?')) return; Object.keys(G).forEach(k => delete G[k]); changed(); buildGrid(); P.close(); });
      P.note(b, 'To install: on a computer, open the .otf file and choose Install. On Android and iPhone, most apps need a font app to install it, but Canva, Figma and websites can upload it directly.');
    });
  }
  $('#btnMore').onclick = more; $('#btnSet').onclick = more;
  P.onclose = () => { buildGrid(); };

  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  buildSets(); buildGrid();
  window.__glyph = { S, G, st, build, outline, sample, openPad, preview, openTry, save, simplify, strokesFor, buildGrid };
})();
