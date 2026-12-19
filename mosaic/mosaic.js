/* Mosaic: photo to craft pattern. Downscale to the grid, pick a palette by k-means in Lab space, optional dithering, then chart it. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { kind: 'stitch', across: 60, colours: 16, dither: false, punch: 0, bright: 0, fabric: 14, palette: 'photo', grid: true, symbols: true };
  const store = Kit.store('mosaic.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const KINDS = {
    stitch: { name: 'Cross-stitch', unit: 'stitches', piece: 'stitches', mm: () => 25.4 / S.fabric, help: 'Full cross stitches. Thread is estimated at about 4.5 cm a stitch with 2 strands.' },
    beads: { name: 'Fuse beads', unit: 'beads', piece: 'beads', mm: () => 5, help: 'Standard 5 mm beads on 29 × 29 pegboards.' },
    bricks: { name: 'Brick studs', unit: 'studs', piece: 'round 1×1 plates', mm: () => 8, help: '1×1 round plates on 8 mm studs, 16 × 16 or 32 × 32 baseplates.' },
    tiles: { name: 'Tiles', unit: 'tiles', piece: 'tiles', mm: () => 20, help: '2 cm square glass or ceramic tiles.' },
  };
  // a small set of everyday colour names so the list reads "brick red" and not "#a8402f"
  const NAMES = [['white', 255, 255, 255], ['off white', 238, 232, 215], ['cream', 245, 228, 180], ['light grey', 200, 200, 200], ['grey', 140, 140, 140], ['dark grey', 75, 75, 78], ['black', 20, 20, 22],
    ['red', 215, 40, 45], ['brick red', 160, 55, 40], ['dark red', 110, 20, 30], ['pink', 245, 150, 180], ['hot pink', 230, 50, 130], ['salmon', 250, 130, 110], ['peach', 250, 195, 160],
    ['orange', 245, 130, 30], ['rust', 180, 85, 35], ['yellow', 250, 215, 40], ['mustard', 205, 160, 40], ['pale yellow', 250, 240, 160], ['lime', 170, 210, 50], ['green', 55, 150, 60],
    ['leaf green', 100, 160, 70], ['dark green', 30, 80, 45], ['olive', 120, 120, 55], ['mint', 165, 225, 190], ['teal', 20, 130, 130], ['turquoise', 60, 200, 200], ['sky blue', 120, 185, 235],
    ['blue', 40, 90, 200], ['navy', 25, 35, 90], ['lilac', 190, 160, 220], ['purple', 115, 55, 150], ['plum', 90, 30, 80], ['tan', 200, 160, 115], ['light brown', 160, 110, 70],
    ['brown', 110, 70, 40], ['dark brown', 60, 38, 25], ['skin light', 245, 210, 185], ['skin mid', 210, 160, 120], ['skin deep', 140, 90, 60]];
  const SYM = '●■▲◆★✚✖○□△◇☆♥♦♣♠✿❖◐◑▣▤▥▦▧▩⬟⬢ABCDEFGHJKLMNPRSTUVWXYZ'.split('');
  const BASIC = NAMES.map(n => [n[1], n[2], n[3]]);

  /* ---------- colour maths ---------- */
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  function lab(r, g, b) {
    const R = lin(r), G = lin(g), B = lin(b);
    let x = (R * .4124 + G * .3576 + B * .1805) / .95047, y = R * .2126 + G * .7152 + B * .0722, z = (R * .0193 + G * .1192 + B * .9505) / 1.08883;
    const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; x = f(x); y = f(y); z = f(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const nameOf = rgb => { const l = lab(...rgb); let best = 0, bd = 1e9; NAMES.forEach((n, i) => { const d = d2(l, lab(n[1], n[2], n[3])); if (d < bd) { bd = d; best = i; } }); return NAMES[best][0]; };
  const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

  /* ---------- the picture ---------- */
  const st = { src: null, w: 0, h: 0, idx: null, pal: [], counts: [], view: 'look', zoom: 1, ox: 0, oy: 0 };
  function sample() {
    const c = el('canvas'); c.width = 600; c.height = 600; const g = c.getContext('2d');
    let gr = g.createLinearGradient(0, 0, 0, 600); gr.addColorStop(0, '#ff9a5a'); gr.addColorStop(.55, '#ffd27a'); gr.addColorStop(.56, '#2b7a8c'); gr.addColorStop(1, '#123a4a'); g.fillStyle = gr; g.fillRect(0, 0, 600, 600);
    g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(300, 300, 85, Math.PI, 0); g.fill();
    g.fillStyle = 'rgba(255,240,200,.6)'; for (let i = 0; i < 8; i++) g.fillRect(230 + Math.sin(i) * 30, 345 + i * 22, 140 - i * 14, 5);
    g.fillStyle = '#3d2a4f'; g.beginPath(); g.moveTo(0, 330); g.lineTo(120, 220); g.lineTo(210, 330); g.fill(); g.beginPath(); g.moveTo(380, 330); g.lineTo(500, 200); g.lineTo(600, 300); g.lineTo(600, 330); g.fill();
    g.fillStyle = '#1d1430'; g.fillRect(60, 400, 8, 160); g.beginPath(); for (let i = 0; i < 6; i++) { g.ellipse(64, 400, 70, 16, i * Math.PI / 6, 0, 7); } g.fill();
    g.fillStyle = '#ff5d8f'; g.beginPath(); g.moveTo(470, 470); g.bezierCurveTo(470, 440, 520, 440, 520, 475); g.bezierCurveTo(520, 440, 570, 440, 570, 470); g.bezierCurveTo(570, 500, 520, 530, 520, 545); g.bezierCurveTo(520, 530, 470, 500, 470, 470); g.fill();
    g.fillStyle = '#ffffff'; [[150, 90, 40], [190, 80, 30], [430, 120, 34]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, r, r * .45, 0, 0, 7); g.fill(); });
    return c;
  }
  function setSrc(img) {
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = el('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); st.src = c; make();
  }
  async function loadFile(f) {
    if (!f) return;
    try { const bmp = await createImageBitmap(f); setSrc(bmp); $('#start').hidden = true; store.data.seen = 1; persist(); }
    catch (e) { toast('That picture could not be opened.'); }
  }
  $('#file').onchange = e => loadFile(e.target.files[0]); $('#file2').onchange = e => loadFile(e.target.files[0]);

  function make() {
    if (!st.src) return;
    const W = S.across, H = Math.max(1, Math.round(W * st.src.height / st.src.width));
    const c = el('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    // step down in halves for a cleaner average
    let tmp = st.src; while (tmp.width / 2 > W * 2) { const t = el('canvas'); t.width = Math.round(tmp.width / 2); t.height = Math.round(tmp.height / 2); t.getContext('2d').drawImage(tmp, 0, 0, t.width, t.height); tmp = t; }
    g.drawImage(tmp, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data, n = W * H, rgb = new Float32Array(n * 3), labs = new Array(n);
    const ct = 1 + S.punch / 100, br = S.bright * 2.55;
    for (let i = 0; i < n; i++) {
      let r = px[i * 4], gg = px[i * 4 + 1], b = px[i * 4 + 2];
      const y = .299 * r + .587 * gg + .114 * b;
      r = y + (r - y) * ct + br; gg = y + (gg - y) * ct + br; b = y + (b - y) * ct + br;
      rgb[i * 3] = Math.max(0, Math.min(255, r)); rgb[i * 3 + 1] = Math.max(0, Math.min(255, gg)); rgb[i * 3 + 2] = Math.max(0, Math.min(255, b));
      labs[i] = lab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
    }
    const pal = S.palette === 'basic' ? pickFrom(BASIC, labs, S.colours) : kmeans(rgb, labs, n, S.colours);
    const pl = pal.map(c => lab(...c)), idx = new Uint8Array(n);
    if (S.dither) {
      const e = Float32Array.from(rgb);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, r = e[i * 3], gg = e[i * 3 + 1], b = e[i * 3 + 2], l = lab(Math.max(0, Math.min(255, r)), Math.max(0, Math.min(255, gg)), Math.max(0, Math.min(255, b)));
        let best = 0, bd = 1e12; pl.forEach((p, j) => { const d = d2(l, p); if (d < bd) { bd = d; best = j; } }); idx[i] = best;
        const er = [r - pal[best][0], gg - pal[best][1], b - pal[best][2]];
        [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]].forEach(([dx, dy, w]) => { const X = x + dx, Y = y + dy; if (X < 0 || X >= W || Y >= H) return; const k = (Y * W + X) * 3; for (let q = 0; q < 3; q++) e[k + q] += er[q] * w / 16 * 0.75; });
      }
    } else for (let i = 0; i < n; i++) { let best = 0, bd = 1e12; pl.forEach((p, j) => { const d = d2(labs[i], p); if (d < bd) { bd = d; best = j; } }); idx[i] = best; }
    // drop colours nobody uses and order the list from most to least used
    const cnt = new Array(pal.length).fill(0); idx.forEach(v => cnt[v]++);
    const order = pal.map((_, i) => i).filter(i => cnt[i] > 0).sort((a, b) => cnt[b] - cnt[a]), remap = new Uint8Array(pal.length); order.forEach((o, j) => remap[o] = j);
    st.idx = idx.map(v => remap[v]); st.pal = order.map(i => pal[i].map(Math.round)); st.counts = order.map(i => cnt[i]); st.w = W; st.h = H;
    st.names = st.pal.map(nameOf); st.zoom = 1; st.ox = st.oy = 0;
    stats(); draw();
  }
  function kmeans(rgb, labs, n, k) {
    const step = Math.max(1, Math.floor(n / 6000)), pts = []; for (let i = 0; i < n; i += step) pts.push(i);
    const cen = [pts[Math.floor(pts.length / 2)]].map(i => labs[i].slice());
    while (cen.length < Math.min(k, pts.length)) {
      let far = pts[0], fd = -1; pts.forEach(i => { let m = 1e12; cen.forEach(c => { m = Math.min(m, d2(labs[i], c)); }); if (m > fd) { fd = m; far = i; } }); cen.push(labs[far].slice());
    }
    const asg = new Int16Array(pts.length);
    for (let it = 0; it < 12; it++) {
      pts.forEach((i, j) => { let b = 0, bd = 1e12; cen.forEach((c, q) => { const d = d2(labs[i], c); if (d < bd) { bd = d; b = q; } }); asg[j] = b; });
      const sum = cen.map(() => [0, 0, 0, 0]); pts.forEach((i, j) => { const s = sum[asg[j]]; s[0] += labs[i][0]; s[1] += labs[i][1]; s[2] += labs[i][2]; s[3]++; });
      sum.forEach((s, q) => { if (s[3]) cen[q] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    }
    // palette in rgb: mean of member colours
    const acc = cen.map(() => [0, 0, 0, 0]); pts.forEach((i, j) => { const a = acc[asg[j]]; a[0] += rgb[i * 3]; a[1] += rgb[i * 3 + 1]; a[2] += rgb[i * 3 + 2]; a[3]++; });
    return acc.filter(a => a[3]).map(a => [a[0] / a[3], a[1] / a[3], a[2] / a[3]]);
  }
  function pickFrom(list, labs, k) {
    // choose the k basic colours that best cover the picture, greedily
    const L = list.map(c => lab(...c)), step = Math.max(1, Math.floor(labs.length / 3000)), pts = []; for (let i = 0; i < labs.length; i += step) pts.push(labs[i]);
    const chosen = [], best = pts.map(() => 1e12);
    while (chosen.length < Math.min(k, list.length)) {
      let bi = -1, bs = Infinity;
      L.forEach((c, j) => { if (chosen.includes(j)) return; let s = 0; pts.forEach((p, q) => { s += Math.min(best[q], d2(p, c)); }); if (s < bs) { bs = s; bi = j; } });
      chosen.push(bi); pts.forEach((p, q) => { best[q] = Math.min(best[q], d2(p, L[bi])); });
    }
    return chosen.map(j => list[j]);
  }

  /* ---------- drawing ---------- */
  const cv = $('#cv'), cx = cv.getContext('2d');
  function fit() { const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); return d; }
  function cell() { return Math.min((cv.width - 20) / st.w, (cv.height - 20) / st.h) * st.zoom; }
  function draw() {
    const dpr = fit(); cx.fillStyle = '#100e14'; cx.fillRect(0, 0, cv.width, cv.height);
    if (!st.idx) return;
    const s = cell(), W = st.w * s, H = st.h * s, x0 = (cv.width - W) / 2 + st.ox, y0 = (cv.height - H) / 2 + st.oy;
    const chart = st.view === 'chart';
    if (S.kind === 'stitch' && !chart) { cx.fillStyle = '#f1ede2'; cx.fillRect(x0, y0, W, H); }
    if (S.kind === 'bricks' && !chart) { cx.fillStyle = '#26232b'; cx.fillRect(x0, y0, W, H); }
    for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
      const v = st.idx[y * st.w + x], c = st.pal[v], X = x0 + x * s, Y = y0 + y * s;
      if (X > cv.width || Y > cv.height || X + s < 0 || Y + s < 0) continue;
      if (chart) {
        cx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},.55)`; cx.fillRect(X, Y, s, s);
        if (S.symbols && s >= 9) { cx.fillStyle = (c[0] * .3 + c[1] * .59 + c[2] * .11) > 140 ? '#111' : '#fff'; cx.font = `${s * .7}px system-ui`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(SYM[v % SYM.length], X + s / 2, Y + s * .54); }
        continue;
      }
      cx.fillStyle = hex(c);
      if (S.kind === 'stitch') {
        cx.strokeStyle = hex(c); cx.lineWidth = s * .28; cx.lineCap = 'round';
        cx.beginPath(); cx.moveTo(X + s * .2, Y + s * .2); cx.lineTo(X + s * .8, Y + s * .8); cx.moveTo(X + s * .8, Y + s * .2); cx.lineTo(X + s * .2, Y + s * .8); cx.stroke();
      } else if (S.kind === 'beads') {
        cx.beginPath(); cx.arc(X + s / 2, Y + s / 2, s * .46, 0, 7); cx.arc(X + s / 2, Y + s / 2, s * .17, 0, 7, true); cx.fill('evenodd');
      } else if (S.kind === 'bricks') {
        cx.fillRect(X + s * .03, Y + s * .03, s * .94, s * .94); cx.fillStyle = 'rgba(255,255,255,.18)'; cx.beginPath(); cx.arc(X + s / 2, Y + s / 2, s * .3, 0, 7); cx.fill();
        cx.fillStyle = 'rgba(0,0,0,.18)'; cx.beginPath(); cx.arc(X + s / 2 + s * .04, Y + s / 2 + s * .05, s * .3, 0, Math.PI); cx.fill();
      } else { cx.fillRect(X + s * .06, Y + s * .06, s * .88, s * .88); }
    }
    if ((chart || S.grid) && s >= 5) {
      for (let x = 0; x <= st.w; x++) { cx.strokeStyle = x % 10 === 0 ? 'rgba(0,0,0,.65)' : 'rgba(0,0,0,.18)'; cx.lineWidth = x % 10 === 0 ? dpr * 1.2 : dpr * .5; if (!chart && x % 10) continue; cx.beginPath(); cx.moveTo(x0 + x * s, y0); cx.lineTo(x0 + x * s, y0 + H); cx.stroke(); }
      for (let y = 0; y <= st.h; y++) { cx.strokeStyle = y % 10 === 0 ? 'rgba(0,0,0,.65)' : 'rgba(0,0,0,.18)'; cx.lineWidth = y % 10 === 0 ? dpr * 1.2 : dpr * .5; if (!chart && y % 10) continue; cx.beginPath(); cx.moveTo(x0, y0 + y * s); cx.lineTo(x0 + W, y0 + y * s); cx.stroke(); }
    }
    $('#cue').textContent = chart ? (s < 9 ? 'Pinch or scroll to zoom in for symbols' : 'Chart: every 10th line is darker') : '';
  }
  // pan and zoom
  const pts = new Map(); let pinch0 = 0, zoom0 = 1;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom0 = st.zoom; } });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const p = pts.get(e.pointerId), d = Math.min(2, devicePixelRatio || 1);
    if (pts.size === 1) { st.ox += (e.clientX - p[0]) * d; st.oy += (e.clientY - p[1]) * d; }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; st.zoom = Math.max(1, Math.min(12, zoom0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch0)); }
    draw();
  });
  const up = e => pts.delete(e.pointerId); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); st.zoom = Math.max(1, Math.min(12, st.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); if (st.zoom === 1) st.ox = st.oy = 0; draw(); }, { passive: false });
  cv.addEventListener('dblclick', () => { st.zoom = 1; st.ox = st.oy = 0; draw(); });
  addEventListener('resize', draw);

  /* ---------- numbers ---------- */
  function stats() {
    const K = KINDS[S.kind], mm = K.mm(), n = st.w * st.h;
    $('#sSize').textContent = `${st.w} × ${st.h}`; $('#sCols').textContent = st.pal.length;
    $('#sReal').textContent = `${(st.w * mm / 10).toFixed(st.w * mm < 1000 ? 1 : 0)} × ${(st.h * mm / 10).toFixed(st.h * mm < 1000 ? 1 : 0)} cm`;
    $('#sCount').textContent = n.toLocaleString(); $('#sCountL').textContent = K.unit;
  }
  function extra() {
    const n = st.w * st.h;
    if (S.kind === 'beads') { const b = Math.ceil(st.w / 29) * Math.ceil(st.h / 29); return `${b} pegboard${b > 1 ? 's' : ''} of 29 × 29.`; }
    if (S.kind === 'bricks') { const b = Math.ceil(st.w / 32) * Math.ceil(st.h / 32); return `${b} baseplate${b > 1 ? 's' : ''} of 32 × 32.`; }
    if (S.kind === 'stitch') { const w = st.w / S.fabric * 2.54 + 10, h = st.h / S.fabric * 2.54 + 10; return `Cut fabric about ${Math.ceil(w)} × ${Math.ceil(h)} cm (${S.fabric}-count, with 5 cm spare on every side).`; }
    return `About ${(n * 0.04).toFixed(1)} kg of tiles and ${(n * 0.0005).toFixed(2)} m² of adhesive cover.`;
  }
  function list() {
    if (!st.idx) return toast('Choose a photo first.');
    const K = KINDS[S.kind];
    P.open('Shopping list', b => {
      P.note(b, `${esc(K.name)}: ${st.w} × ${st.h} ${K.unit}, ${st.pal.length} colours. ${extra()}`);
      const ul = el('ul', 'list'); b.appendChild(ul);
      st.pal.forEach((c, i) => {
        const li = el('li'); const n = st.counts[i];
        let amt = `${n.toLocaleString()} ${K.piece}`;
        if (S.kind === 'stitch') { const m = n * 0.045; amt += ` · about ${Math.max(1, Math.ceil(m / 8))} skein${m > 8 ? 's' : ''} (${m.toFixed(1)} m)`; }
        if (S.kind === 'beads' || S.kind === 'bricks') amt += ` · buy ${Math.ceil(n * 1.05 / 10) * 10} with spares`;
        const lum = c[0] * .3 + c[1] * .59 + c[2] * .11;
        li.innerHTML = `<span class="sw" style="background:${hex(c)};color:${lum > 140 ? '#111' : '#fff'}">${S.kind === 'stitch' ? esc(SYM[i % SYM.length]) : ''}</span><div>${esc(st.names[i])} <small>${amt} · ${hex(c)}</small></div>`;
        ul.appendChild(li);
      });
      P.note(b, 'Colour names are the nearest everyday name, not a brand\'s code. Take the hex code or a printed swatch to the shop to match it.');
      P.button(b, 'Copy the list', () => { const t = st.pal.map((c, i) => `${S.kind === 'stitch' ? SYM[i % SYM.length] + ' ' : ''}${st.names[i]} ${hex(c)}: ${st.counts[i]}`).join('\n'); navigator.clipboard && navigator.clipboard.writeText(`${K.name} ${st.w}×${st.h}\n${t}\n${extra()}`).then(() => toast('List copied.')); });
    });
  }
  $('#btnList').onclick = list;

  /* ---------- saving and printing ---------- */
  function chartCanvas(x0, y0, w, h, s) {
    const c = el('canvas'), pad = 26; c.width = w * s + pad * 2; c.height = h * s + pad * 2; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = st.idx[(y0 + y) * st.w + x0 + x], col = st.pal[v];
      g.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},.45)`; g.fillRect(pad + x * s, pad + y * s, s, s);
      g.fillStyle = '#000'; g.font = `${s * .66}px system-ui`; g.fillText(SYM[v % SYM.length], pad + x * s + s / 2, pad + y * s + s * .54);
    }
    for (let x = 0; x <= w; x++) { const X = x0 + x; g.strokeStyle = X % 10 === 0 ? '#000' : '#aaa'; g.lineWidth = X % 10 === 0 ? 1.6 : .5; g.beginPath(); g.moveTo(pad + x * s, pad); g.lineTo(pad + x * s, pad + h * s); g.stroke(); if (X % 10 === 0) { g.fillStyle = '#000'; g.font = '11px system-ui'; g.fillText(X, pad + x * s, pad / 2); } }
    for (let y = 0; y <= h; y++) { const Y = y0 + y; g.strokeStyle = Y % 10 === 0 ? '#000' : '#aaa'; g.lineWidth = Y % 10 === 0 ? 1.6 : .5; g.beginPath(); g.moveTo(pad, pad + y * s); g.lineTo(pad + w * s, pad + y * s); g.stroke(); if (Y % 10 === 0) { g.fillStyle = '#000'; g.font = '11px system-ui'; g.fillText(Y, pad / 2, pad + y * s); } }
    return c;
  }
  function savePng() {
    if (!st.idx) return toast('Choose a photo first.');
    const s = Math.max(8, Math.min(24, Math.floor(2400 / st.w)));
    const c = chartCanvas(0, 0, st.w, st.h, s), legH = Math.ceil(st.pal.length / 3) * 26 + 40, out = el('canvas'); out.width = c.width; out.height = c.height + legH;
    const g = out.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height); g.drawImage(c, 0, 0);
    g.font = '15px system-ui'; g.textBaseline = 'middle';
    st.pal.forEach((col, i) => { const X = 20 + (i % 3) * (out.width - 40) / 3, Y = c.height + 24 + Math.floor(i / 3) * 26; g.fillStyle = hex(col); g.fillRect(X, Y - 10, 20, 20); g.fillStyle = '#000'; g.fillText(`${SYM[i % SYM.length]}  ${st.names[i]}  ${hex(col)}  ×${st.counts[i]}`, X + 28, Y); });
    out.toBlob(b => Kit.share(b, `mosaic-${S.kind}-${st.w}x${st.h}.png`, 'Pattern'));
  }
  $('#btnSave').onclick = savePng;
  $('#btnPrint').onclick = () => {
    if (!st.idx) return toast('Choose a photo first.');
    const pa = $('#printArea'); pa.innerHTML = '';
    const bw = 50, bh = 70, pages = [];
    for (let y = 0; y < st.h; y += bh) for (let x = 0; x < st.w; x += bw) pages.push([x, y]);
    pages.forEach(([x, y], i) => { pa.appendChild(el('h3', '', `Page ${i + 1} of ${pages.length}: across ${x + 1} to ${Math.min(st.w, x + bw)}, down ${y + 1} to ${Math.min(st.h, y + bh)}`)); const im = el('img'); im.src = chartCanvas(x, y, Math.min(bw, st.w - x), Math.min(bh, st.h - y), 14).toDataURL(); pa.appendChild(im); });
    const t = el('table'); t.innerHTML = st.pal.map((c, i) => `<tr><td style="background:${hex(c)};width:20px"></td><td>${esc(SYM[i % SYM.length])}</td><td>${esc(st.names[i])}</td><td>${hex(c)}</td><td>${st.counts[i]}</td></tr>`).join('');
    pa.appendChild(el('h3', '', `Colours · ${extra()}`)); pa.appendChild(t);
    setTimeout(() => window.print(), 300);
  };
  $('#btnView').onclick = () => { st.view = st.view === 'chart' ? 'look' : 'chart'; $('#btnView').textContent = st.view === 'chart' ? 'Picture' : 'Chart'; if (st.view === 'chart' && st.zoom < 2 && st.w > 40) st.zoom = 2.5; draw(); };

  /* ---------- modes and settings ---------- */
  function modes() {
    const m = $('#modes'); m.innerHTML = '';
    Object.entries(KINDS).forEach(([k, v]) => { const b = el('button', 'chip', esc(v.name)); b.setAttribute('aria-pressed', S.kind === k); b.onclick = () => { S.kind = k; if (k === 'beads' && S.across > 87) S.across = 58; persist(); modes(); if (st.src) { stats(); draw(); } }; m.appendChild(b); });
  }
  $('#btnSet').onclick = () => P.open('Mosaic', b => {
    P.grp(b, 'Pattern');
    P.range(b, 'Across', 'across', 16, 200, 2, v => v + ' ' + KINDS[S.kind].unit, 'More gives detail; fewer is quicker to make.', make);
    P.range(b, 'Colours', 'colours', 2, 40, 1, v => v, '', make);
    P.opts(b, 'Palette', 'palette', [['photo', 'From the photo'], ['basic', 'Common craft colours']], 'Common colours are easier to buy; colours from the photo look closer.', make);
    P.toggle(b, 'Dither', 'dither', 'Mixes neighbouring colours to fake in-between shades. Good for photos, noisy for logos.', make);
    P.range(b, 'Colour boost', 'punch', -50, 100, 5, v => (v > 0 ? '+' : '') + v + '%', '', make);
    P.range(b, 'Brightness', 'bright', -40, 40, 2, v => (v > 0 ? '+' : '') + v, '', make);
    P.grp(b, 'Material');
    P.opts(b, 'Fabric count', 'fabric', [[11, '11'], [14, '14'], [16, '16'], [18, '18']], 'Stitches per inch on Aida cloth. Sets the finished size.', () => { stats(); });
    P.toggle(b, 'Grid lines on the picture', 'grid', '', draw);
    P.toggle(b, 'Symbols on the chart', 'symbols', '', draw);
    P.note(b, KINDS[S.kind].help);
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); setSrc(sample()); };
  if (store.data.seen) { $('#start').hidden = true; setSrc(sample()); }
  modes(); draw();
  window.__mosaic = { S, st, make, setSrc, sample, draw, list, savePng, chartCanvas, modes };
})();
