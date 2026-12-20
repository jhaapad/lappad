/* Marble: a photo becomes a grid of walls (dark or edgy cells); a marble rolls by tilt through the open cells. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { cols: 26, wall: .5, speed: 1, size: .55 };
  const store = Kit.store('marble.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { img: null, grid: null, C: 0, R: 0, ball: null, goal: null, stars: [], t0: 0, done: false, tilt: [0, 0], keys: {}, mode: 'keys', id: 'sample', best: store.data.best || {} };
  const cv = $('#cv'), g = cv.getContext('2d');

  function build(img, id) {
    st.img = img; st.id = id;
    const R0 = cv.getBoundingClientRect(), aspect = R0.height / R0.width, C = S.cols, R = Math.max(10, Math.round(C * aspect));
    const k = document.createElement('canvas'); k.width = C * 4; k.height = R * 4; const x = k.getContext('2d');
    // cover-fit the photo into the play area
    const sc = Math.max(k.width / img.width, k.height / img.height), w = img.width * sc, h = img.height * sc; x.drawImage(img, (k.width - w) / 2, (k.height - h) / 2, w, h);
    st.bgFit = { sx: (k.width - w) / 2 / k.width, sy: (k.height - h) / 2 / k.height, sw: w / k.width, sh: h / k.height };
    const px = x.getImageData(0, 0, k.width, k.height).data, W4 = k.width, lum = (X, Y) => { const i = (Y * W4 + X) * 4; return .3 * px[i] + .59 * px[i + 1] + .11 * px[i + 2]; };
    // per cell: darkness and edginess
    const dark = [], edge = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { let s = 0, e = 0; for (let y = 0; y < 4; y++) for (let xx = 0; xx < 4; xx++) { const X = c * 4 + xx, Y = r * 4 + y, L = lum(X, Y); s += L; if (X + 1 < W4) e += Math.abs(L - lum(X + 1, Y)); if (Y + 1 < R * 4) e += Math.abs(L - lum(X, Y + 1)); } dark.push(s / 16); edge.push(e / 32); }
    const sorted = dark.slice().sort((a, b) => a - b), es = edge.slice().sort((a, b) => b - a);
    let frac = .18 + S.wall * .3, grid, comp, tries = 0;
    do {
      const dthr = sorted[Math.floor(sorted.length * frac * .6)], ethr = es[Math.floor(es.length * frac * .5)];
      grid = dark.map((v, i) => v <= dthr || edge[i] >= ethr ? 1 : 0);
      for (let c = 0; c < C; c++) { grid[c] = 1; grid[(R - 1) * C + c] = 1; } for (let r = 0; r < R; r++) { grid[r * C] = 1; grid[r * C + C - 1] = 1; }
      comp = largest(grid, C, R); frac *= .85;
    } while (comp.cells.length < C * R * .3 && ++tries < 8);
    // join every sizeable open area to the main one by cutting the shortest way through the walls
    for (let k = 0; k < 14; k++) {
      const comps = allComps(grid, C, R); if (comps.length < 2) break;
      const main = comps[0], others = comps.slice(1).filter(c => c.length >= 12); if (!others.length) break;
      const owner = new Int32Array(C * R).fill(-1); others.forEach((c, j) => c.forEach(i => owner[i] = j));
      // 0-1 search from the main area: open cells cost nothing, walls cost one
      const dist = new Int32Array(C * R).fill(1e9), prev = new Int32Array(C * R).fill(-1), dq = []; main.forEach(i => { dist[i] = 0; dq.push(i); });
      let hitCell = -1;
      for (let h = 0; h < dq.length && hitCell < 0; h++) { const u = dq[h]; for (const n of nbrs(u, C, R)) { const r0 = (n / C) | 0, c0 = n % C; if (r0 === 0 || c0 === 0 || r0 === R - 1 || c0 === C - 1) continue; const w = grid[n] ? 1 : 0; if (dist[u] + w < dist[n]) { dist[n] = dist[u] + w; prev[n] = u; if (owner[n] >= 0) { hitCell = n; break; } w ? dq.push(n) : dq.splice(h + 1, 0, n); } } }
      if (hitCell < 0) break; let cur = hitCell; while (cur >= 0 && dist[cur] > 0) { grid[cur] = 0; cur = prev[cur]; }
    }
    comp = largest(grid, C, R);
    // anything still cut off becomes wall, so every gap is reachable
    const inMain = new Uint8Array(C * R); comp.cells.forEach(i => inMain[i] = 1); grid = grid.map((v, i) => inMain[i] ? 0 : 1);
    st.grid = grid; st.C = C; st.R = R;
    // start and goal: far apart along the paths
    const d1 = bfs(grid, C, R, comp.cells[0]), far1 = argmax(d1), d2 = bfs(grid, C, R, far1), far2 = argmax(d2);
    st.startCell = far1; st.goal = far2;
    const path = []; let cur = far2; while (cur !== far1 && path.length < 1e5) { path.push(cur); let nb = -1; for (const n of nbrs(cur, C, R)) if (d2[n] === d2[cur] - 1 && !grid[n]) { nb = n; break; } if (nb < 0) break; cur = nb; }
    // five stars spread along the way, a little off the direct path
    st.stars = []; const open = comp.cells; for (let i = 1; i <= 5; i++) { const target = Math.round(d2[far2] * i / 6); const cands = open.filter(c => d2[c] === target); if (cands.length) st.stars.push({ c: cands[Math.floor(Math.random() * cands.length)], got: false }); }
    reset();
  }
  const nbrs = (i, C, R) => { const c = i % C, r = (i / C) | 0, o = []; if (c > 0) o.push(i - 1); if (c < C - 1) o.push(i + 1); if (r > 0) o.push(i - C); if (r < R - 1) o.push(i + C); return o; };
  function bfs(grid, C, R, s) { const d = new Int32Array(C * R).fill(-1); d[s] = 0; const q = [s]; for (let h = 0; h < q.length; h++) for (const n of nbrs(q[h], C, R)) if (!grid[n] && d[n] < 0) { d[n] = d[q[h]] + 1; q.push(n); } return d; }
  const argmax = d => { let b = 0; for (let i = 0; i < d.length; i++) if (d[i] > d[b]) b = i; return b; };
  function allComps(grid, C, R) { const seen = new Uint8Array(C * R), out = []; for (let i = 0; i < C * R; i++) { if (grid[i] || seen[i]) continue; const cells = [i]; seen[i] = 1; for (let h = 0; h < cells.length; h++) for (const n of nbrs(cells[h], C, R)) if (!grid[n] && !seen[n]) { seen[n] = 1; cells.push(n); } out.push(cells); } return out.sort((a, b) => b.length - a.length); }
  function largest(grid, C, R) { const seen = new Uint8Array(C * R); let best = { cells: [] }; for (let i = 0; i < C * R; i++) { if (grid[i] || seen[i]) continue; const cells = [i]; seen[i] = 1; for (let h = 0; h < cells.length; h++) for (const n of nbrs(cells[h], C, R)) if (!grid[n] && !seen[n]) { seen[n] = 1; cells.push(n); } if (cells.length > best.cells.length) best = { cells }; } return best; }
  function reset() { const c = st.startCell % st.C, r = (st.startCell / st.C) | 0; st.ball = { x: c + .5, y: r + .5, vx: 0, vy: 0 }; st.stars.forEach(s => s.got = false); st.t0 = performance.now(); st.done = false; }

  /* ---------- physics in cell units ---------- */
  const solid = (c, r) => c < 0 || r < 0 || c >= st.C || r >= st.R || st.grid[r * st.C + c] === 1;
  function step(dt) {
    const b = st.ball; if (!b || st.done) return; const rad = S.size / 2;
    let ax = st.tilt[0], ay = st.tilt[1]; if (st.keys.ArrowLeft) ax -= 1; if (st.keys.ArrowRight) ax += 1; if (st.keys.ArrowUp) ay -= 1; if (st.keys.ArrowDown) ay += 1;
    const A = 28 * S.speed; b.vx = (b.vx + ax * A * dt) * Math.pow(.35, dt); b.vy = (b.vy + ay * A * dt) * Math.pow(.35, dt);
    const sub = 4; for (let k = 0; k < sub; k++) {
      b.x += b.vx * dt / sub; if (hit(b.x, b.y, rad)) { b.x -= b.vx * dt / sub; b.vx *= -.35; }
      b.y += b.vy * dt / sub; if (hit(b.x, b.y, rad)) { b.y -= b.vy * dt / sub; b.vy *= -.35; }
    }
    st.stars.forEach(s => { if (!s.got && Math.hypot(b.x - (s.c % st.C + .5), b.y - (((s.c / st.C) | 0) + .5)) < .7) { s.got = true; if (navigator.vibrate) navigator.vibrate(15); } });
    const gx = st.goal % st.C + .5, gy = ((st.goal / st.C) | 0) + .5;
    if (Math.hypot(b.x - gx, b.y - gy) < .55 && st.stars.every(s => s.got)) finish();
  }
  function hit(x, y, r) { for (let c = Math.floor(x - r); c <= Math.floor(x + r); c++) for (let rr = Math.floor(y - r); rr <= Math.floor(y + r); rr++) if (solid(c, rr)) { const nx = Math.max(c, Math.min(x, c + 1)), ny = Math.max(rr, Math.min(y, rr + 1)); if ((nx - x) ** 2 + (ny - y) ** 2 < r * r) return true; } return false; }
  function finish() { st.done = true; const t = (performance.now() - st.t0) / 1000, prev = st.best[st.id]; if (!prev || t < prev) { st.best[st.id] = +t.toFixed(1); store.data.best = st.best; persist(); } toast(`In the hole in ${t.toFixed(1)} s${!prev || t < prev ? ', a new best!' : '.'}`); if (navigator.vibrate) navigator.vibrate([60, 40, 120]); }

  /* ---------- drawing ---------- */
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), R0 = cv.getBoundingClientRect(); if (cv.width !== Math.round(R0.width * d)) { cv.width = Math.round(R0.width * d); cv.height = Math.round(R0.height * d); }
    const W = cv.width, H = cv.height; g.fillStyle = '#0d0c10'; g.fillRect(0, 0, W, H); if (!st.grid) return;
    const cw = Math.min(W / st.C, H / st.R), ox = (W - cw * st.C) / 2, oy = (H - cw * st.R) / 2, GW = cw * st.C, GH = cw * st.R;
    if (st.img) { g.save(); g.globalAlpha = .55; const f = st.bgFit; g.drawImage(st.img, ox + f.sx * GW, oy + f.sy * GH, f.sw * GW, f.sh * GH); g.restore(); }
    g.fillStyle = 'rgba(10,8,14,.72)'; for (let r = 0; r < st.R; r++) for (let c = 0; c < st.C; c++) if (st.grid[r * st.C + c]) g.fillRect(ox + c * cw, oy + r * cw, cw + .5, cw + .5);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.2 * d; g.beginPath(); for (let r = 0; r < st.R; r++) for (let c = 0; c < st.C; c++) { if (!st.grid[r * st.C + c]) continue; const x = ox + c * cw, y = oy + r * cw; if (!solid(c, r - 1)) { g.moveTo(x, y); g.lineTo(x + cw, y); } if (!solid(c, r + 1)) { g.moveTo(x, y + cw); g.lineTo(x + cw, y + cw); } if (!solid(c - 1, r)) { g.moveTo(x, y); g.lineTo(x, y + cw); } if (!solid(c + 1, r)) { g.moveTo(x + cw, y); g.lineTo(x + cw, y + cw); } } g.stroke();
    const gx = ox + (st.goal % st.C + .5) * cw, gy = oy + (((st.goal / st.C) | 0) + .5) * cw, open = st.stars.every(s => s.got);
    g.fillStyle = '#000'; g.beginPath(); g.arc(gx, gy, cw * .48, 0, 7); g.fill(); g.strokeStyle = open ? '#6ee7a0' : 'rgba(255,255,255,.5)'; g.lineWidth = 2.5 * d; g.stroke();
    st.stars.forEach(s => { if (s.got) return; const x = ox + (s.c % st.C + .5) * cw, y = oy + (((s.c / st.C) | 0) + .5) * cw, r = cw * .38; g.fillStyle = '#ffd25c'; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); });
    const b = st.ball; if (b) { const x = ox + b.x * cw, y = oy + b.y * cw, r = S.size / 2 * cw; const gr = g.createRadialGradient(x - r * .35, y - r * .35, r * .1, x, y, r); gr.addColorStop(0, '#fff'); gr.addColorStop(.4, '#c8d6ff'); gr.addColorStop(1, '#4a5a8a'); g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(x + r * .2, y + r * .3, r, 0, 7); g.fill(); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }
  let last = 0; function loop(now) { const dt = Math.min(.04, (now - (last || now)) / 1000); last = now; step(dt); draw(); hud(); requestAnimationFrame(loop); }
  function hud() { if (!st.ball) return; $('#sTime').textContent = (st.done ? '' : '') + ((st.done ? st.doneT || (st.doneT = (performance.now() - st.t0) / 1000) : (performance.now() - st.t0) / 1000)).toFixed(1) + ' s'; if (!st.done) st.doneT = 0; $('#sStars').textContent = st.stars.filter(s => s.got).length + '/' + st.stars.length; $('#sBest').textContent = st.best[st.id] ? st.best[st.id] + ' s' : '–'; $('#sTilt').textContent = st.mode === 'tilt' ? 'tilt' : 'keys'; }

  /* ---------- tilt and keys ---------- */
  function onTilt(e) { if (e.beta == null) return; st.mode = 'tilt'; const k = 1 / 25; st.tilt = [Math.max(-1.4, Math.min(1.4, (e.gamma || 0) * k)), Math.max(-1.4, Math.min(1.4, ((e.beta || 0) - 15) * k))]; }
  async function tiltOn() { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch (e) { return; } } addEventListener('deviceorientation', onTilt); }
  addEventListener('keydown', e => { if (e.key.startsWith('Arrow')) { st.keys[e.key] = true; e.preventDefault(); } });
  addEventListener('keyup', e => { st.keys[e.key] = false; });
  // drag on a computer screen also tilts
  let drag = null; cv.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; }); addEventListener('pointermove', e => { if (!drag || st.mode === 'tilt') return; st.tilt = [Math.max(-1.4, Math.min(1.4, (e.clientX - drag[0]) / 80)), Math.max(-1.4, Math.min(1.4, (e.clientY - drag[1]) / 80))]; }); addEventListener('pointerup', () => { drag = null; if (st.mode !== 'tilt') st.tilt = [0, 0]; });

  function sample() { // a made-up picture: shelves, a sun and scribbles
    const c = document.createElement('canvas'); c.width = 600; c.height = 900; const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 900); gr.addColorStop(0, '#9fd0ff'); gr.addColorStop(1, '#fff2d6'); x.fillStyle = gr; x.fillRect(0, 0, 600, 900);
    x.fillStyle = '#2b2233'; for (let i = 0; i < 9; i++) { const y = 80 + i * 92, l = i % 2 ? 0 : 120; x.fillRect(l, y, 480, 22); } for (let i = 0; i < 14; i++) { x.fillRect(60 + (i * 137) % 480, 100 + (i * 211) % 700, 20, 60 + (i * 31) % 50); }
    x.fillStyle = '#ffb347'; x.beginPath(); x.arc(470, 140, 60, 0, 7); x.fill(); return c;
  }
  $('#btnPhoto').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.capture = 'environment'; i.onchange = async () => { const f = i.files[0]; if (!f) return; try { const img = await createImageBitmap(f); tiltOn(); build(img, f.name + f.size); toast('Collect the five stars, then find the hole.'); } catch (e) { toast('Could not open that picture.'); } }; i.click(); };
  $('#btnDemo2').onclick = () => { tiltOn(); build(sample(), 'sample'); };
  $('#btnAgain').onclick = reset;
  $('#btnBest').onclick = () => P.open('Times', b => { const e = Object.entries(st.best); if (!e.length) return P.note(b, 'Finish a maze to set a time.'); const ul = el('ul', 'list'); e.forEach(([k, v]) => { const li = el('li'); li.innerHTML = `<div>${v} s<small>${esc(k === 'sample' ? 'Sample maze' : 'Your photo')}</small></div>`; ul.appendChild(li); }); b.appendChild(ul); });
  $('#btnSet').onclick = () => P.open('Marble', b => {
    P.range(b, 'Maze detail', 'cols', 18, 60, 2, v => v + ' cells across', 'More cells make narrower paths.', () => st.img && build(st.img, st.id));
    P.range(b, 'Walls', 'wall', 0, 1, .05, v => v < .3 ? 'few' : v < .7 ? 'some' : 'many', '', () => st.img && build(st.img, st.id));
    P.range(b, 'Marble size', 'size', .3, .8, .05, v => Math.round(v * 100) + '% of a path');
    P.range(b, 'Roll speed', 'speed', .4, 2, .1, v => v.toFixed(1) + '×');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); tiltOn(); build(sample(), 'sample'); };
  if (store.data.seen) { $('#start').hidden = true; }
  setTimeout(() => build(sample(), 'sample'), 50);
  requestAnimationFrame(loop);
  window.__marble = { st, S, build, step, reset, sample };
})();
