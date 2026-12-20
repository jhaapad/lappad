/* Weave: name drafting. Letters choose shafts for the warp threading; a tie-up and a treadling order give the drawdown. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { text: 'lappad', shafts: 4, tie: 'twill', tread: 'drawn', pal: 0, smooth: true, cell: 6, repeat: 'mirror' };
  const store = Kit.store('weave.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const PALS = [['Indigo and cream', '#22305e', '#efe6cf'], ['Madder', '#8f2b24', '#f0d9a8'], ['Forest', '#2e4a2c', '#d9c27a'], ['Charcoal', '#26262b', '#c9c4bb'], ['Saffron', '#d9821e', '#3b1f3f'], ['Sea', '#1f6f78', '#f2e9dc'], ['Two blues', '#1e3a8a', '#7fb3e6'], ['Rose', '#b1475f', '#f6e3e7']];
  const TIES = { twill: 'Twill', plain: 'Plain weave', rose: 'Rosepath', broken: 'Broken twill', lace: 'Lacy', satin: 'Satin' };
  const TREADS = { drawn: 'As drawn in', rev: 'Reversed', twill: 'Straight', star: 'Star fashion' };
  const cv = $('#cv'), g = cv.getContext('2d');

  /* ---------- the draft ---------- */
  function threading(text, n, smooth) {
    const letters = [...text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')].filter(c => /[a-z0-9]/.test(c));
    if (!letters.length) letters.push('a');
    let seq = letters.map(c => { const k = /[0-9]/.test(c) ? c.charCodeAt(0) - 48 + 26 : c.charCodeAt(0) - 97; return Math.floor(k * n / 36) % n; }); // the alphabet split into n blocks, as in old name drafts
    // each letter becomes a pair of shafts, so floats stay short
    seq = seq.flatMap(s => [s, (s + 1) % n]);
    if (smooth) { const out = [seq[0]]; for (let i = 1; i < seq.length; i++) { let a = out[out.length - 1], b = seq[i]; if (a === b) { out.push((b + 1) % n); continue; } const up = (b - a + n) % n, down = (a - b + n) % n; if (up <= down) { while (a !== b) { a = (a + 1) % n; out.push(a); } } else { while (a !== b) { a = (a - 1 + n) % n; out.push(a); } } } seq = out; }
    if (S.repeat === 'mirror') seq = seq.concat(seq.slice(1, -1).reverse());
    return seq;
  }
  function tieup(n, kind) {
    const t = [...Array(n)].map(() => Array(n).fill(0)); // t[treadle][shaft] = 1 when lifted
    for (let r = 0; r < n; r++) for (let s = 0; s < n; s++) {
      const k = (s - r + n) % n;
      if (kind === 'twill') t[r][s] = k < n / 2 ? 1 : 0;
      else if (kind === 'plain') t[r][s] = (s + r) % 2;
      else if (kind === 'rose') t[r][s] = n === 4 ? [[1, 1, 0, 0], [0, 1, 1, 0], [0, 0, 1, 1], [1, 0, 0, 1]][r][s] : (k === 0 || k === 1 || k === 3) ? 1 : 0;
      else if (kind === 'broken') t[r][s] = ((r % 2 ? n - k - 1 : k) + n) % n < n / 2 ? 1 : 0;
      else if (kind === 'lace') t[r][s] = (k === 0 || (r % 2 === 0 && k === n / 2)) ? 1 : 0;
      else if (kind === 'satin') t[r][s] = (s * 2 + r * (n === 8 ? 3 : 1)) % n === 0 || (n === 4 && k === 0) ? 1 : 0;
    }
    return t;
  }
  function treadling(thr, n, kind) {
    if (kind === 'rev') return thr.slice().reverse();
    if (kind === 'twill') { const out = []; for (let i = 0; i < thr.length; i++) out.push(i % n); return out; }
    if (kind === 'star') return thr.map(s => (n - s) % n);
    return thr.slice();
  }
  function draft() {
    const n = S.shafts, thr = threading(S.text, n, S.smooth), tie = tieup(n, S.tie), trd = treadling(thr, n, S.tread);
    return { n, thr, tie, trd, up: (i, j) => tie[trd[j % trd.length]][thr[i % thr.length]] === 1 };
  }

  /* ---------- the cloth ---------- */
  function drawCloth(ctx, W, H, dr, cell, pal, shade) {
    const [, warpC, weftC] = PALS[pal]; const cw = cell, cols = Math.ceil(W / cw), rows = Math.ceil(H / cw);
    ctx.fillStyle = weftC; ctx.fillRect(0, 0, W, H);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const up = dr.up(i, j), x = i * cw, y = j * cw;
      ctx.fillStyle = up ? warpC : weftC; ctx.fillRect(x, y, cw, cw);
      if (shade && cw >= 5) { // a little shading so threads look round
        const gr = up ? ctx.createLinearGradient(x, 0, x + cw, 0) : ctx.createLinearGradient(0, y, 0, y + cw); gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(.45, 'rgba(255,255,255,.1)'); gr.addColorStop(1, 'rgba(0,0,0,.3)'); ctx.fillStyle = gr; ctx.fillRect(x, y, cw, cw);
      }
    }
  }
  function render() {
    const d = Math.min(2, devicePixelRatio || 1), R = cv.getBoundingClientRect(); cv.width = Math.round(R.width * d); cv.height = Math.round(R.height * d);
    const dr = draft(); drawCloth(g, cv.width, cv.height, dr, Math.max(3, S.cell * d), S.pal, true);
    // fold shadow, like cloth on a table
    const gr = g.createLinearGradient(0, 0, cv.width, 0); gr.addColorStop(0, 'rgba(0,0,0,.25)'); gr.addColorStop(.2, 'rgba(0,0,0,0)'); gr.addColorStop(.8, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = gr; g.fillRect(0, 0, cv.width, cv.height);
    $('#btnShafts').textContent = S.shafts + ' shafts'; $('#btnTie').textContent = TIES[S.tie]; $('#btnTread').textContent = TREADS[S.tread];
    pals();
  }
  function pals() { const b = $('#pal'); b.innerHTML = ''; PALS.forEach((p, i) => { const x = el('button', S.pal === i ? 'on' : '', `<i style="background:${p[1]}"></i><i style="background:${p[2]}"></i>`); x.title = p[0]; x.setAttribute('aria-label', 'Colours: ' + p[0]); x.onclick = () => { S.pal = i; persist(); render(); }; b.appendChild(x); }); }

  /* ---------- the written draft, as weavers draw it ---------- */
  function draftCanvas(maxThreads) {
    const dr = draft(), n = dr.n, T = Math.min(dr.thr.length, maxThreads || 120), Pk = Math.min(dr.trd.length, maxThreads || 120), c = 8, gap = c;
    const W = (T + n + 1) * c + gap + 2, H = (Pk + n + 1) * c + gap + 2, x0 = 1, y0 = 1;
    const k = document.createElement('canvas'); k.width = W; k.height = H; const q = k.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, W, H);
    const grid = (x, y, w, h) => { q.strokeStyle = '#bbb'; q.lineWidth = 1; for (let i = 0; i <= w; i++) { q.beginPath(); q.moveTo(x + i * c + .5, y); q.lineTo(x + i * c + .5, y + h * c); q.stroke(); } for (let j = 0; j <= h; j++) { q.beginPath(); q.moveTo(x, y + j * c + .5); q.lineTo(x + w * c, y + j * c + .5); q.stroke(); } };
    // threading, top left: columns are warp threads, rows are shafts (shaft 1 at the bottom)
    grid(x0, y0, T, n); q.fillStyle = '#222'; for (let i = 0; i < T; i++) q.fillRect(x0 + i * c + 1, y0 + (n - 1 - dr.thr[i]) * c + 1, c - 1, c - 1);
    // tie-up, top right
    const tx = x0 + T * c + gap; grid(tx, y0, n, n); for (let r = 0; r < n; r++) for (let s = 0; s < n; s++) if (dr.tie[r][s]) q.fillRect(tx + r * c + 1, y0 + (n - 1 - s) * c + 1, c - 1, c - 1);
    // treadling, right
    const ty = y0 + n * c + gap; grid(tx, ty, n, Pk); for (let j = 0; j < Pk; j++) q.fillRect(tx + dr.trd[j] * c + 1, ty + j * c + 1, c - 1, c - 1);
    // drawdown
    grid(x0, ty, T, Pk); const [, wc] = PALS[S.pal]; q.fillStyle = wc; for (let j = 0; j < Pk; j++) for (let i = 0; i < T; i++) if (dr.up(i, j)) q.fillRect(x0 + i * c + 1, ty + j * c + 1, c - 1, c - 1);
    return k;
  }
  function wif() {
    const dr = draft(), n = dr.n, [, wc, fc] = PALS[S.pal], rgb = h => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map(x => Math.round(x / 255 * 999)).join(','); };
    const L = ['[WIF]', 'Version=1.1', 'Date=' + new Date().toDateString(), 'Developers=lappad', 'Source Program=Weave (lappad)', '', '[CONTENTS]', 'COLOR PALETTE=true', 'WEAVING=true', 'WARP=true', 'WEFT=true', 'TIEUP=true', 'THREADING=true', 'TREADLING=true', 'COLOR TABLE=true', 'TEXT=true', '', '[TEXT]', 'Title=' + S.text.replace(/[\r\n]/g, ' '), '', '[COLOR PALETTE]', 'Entries=2', 'Range=0,999', '', '[COLOR TABLE]', '1=' + rgb(wc), '2=' + rgb(fc), '', '[WEAVING]', 'Shafts=' + n, 'Treadles=' + n, 'Rising Shed=true', '', '[WARP]', 'Threads=' + dr.thr.length, 'Color=1', '', '[WEFT]', 'Threads=' + dr.trd.length, 'Color=2', '', '[TIEUP]'];
    for (let r = 0; r < n; r++) L.push((r + 1) + '=' + dr.tie[r].map((v, s) => v ? s + 1 : 0).filter(Boolean).join(','));
    L.push('', '[THREADING]'); dr.thr.forEach((s, i) => L.push((i + 1) + '=' + (s + 1)));
    L.push('', '[TREADLING]'); dr.trd.forEach((t, j) => L.push((j + 1) + '=' + (t + 1)));
    return L.join('\r\n') + '\r\n';
  }

  /* ---------- controls ---------- */
  $('#words').value = S.text; let tm;
  $('#words').addEventListener('input', () => { S.text = $('#words').value || 'a'; persist(); clearTimeout(tm); tm = setTimeout(render, 60); });
  const cycle = (key, list) => { const k = Object.keys(list), i = k.indexOf(S[key]); S[key] = k[(i + 1) % k.length]; persist(); render(); };
  $('#btnShafts').onclick = () => { S.shafts = S.shafts === 4 ? 8 : 4; persist(); render(); };
  $('#btnTie').onclick = () => cycle('tie', TIES);
  $('#btnTread').onclick = () => cycle('tread', TREADS);
  $('#btnDraft').onclick = () => P.open('Draft', b => {
    const dr = draft(); P.note(b, `"${esc(S.text)}": ${dr.thr.length} warp threads in one repeat, ${dr.n} shafts, ${TIES[S.tie].toLowerCase()} tie-up, treadled ${TREADS[S.tread].toLowerCase()}.`);
    const img = draftCanvas(96); img.className = 'draftimg'; b.appendChild(img);
    P.note(b, 'Top: the threading, one column per warp thread, one row per shaft. Right: the tie-up and the treadling, one row per pick. The big grid is the drawdown: a filled square is a warp thread on top.');
    P.button(b, 'Print the draft', () => { const a = document.createElement('div'); a.id = 'printArea'; const im = new Image(); im.src = draftCanvas(160).toDataURL(); im.style.width = '100%'; a.innerHTML = `<h2 style="font:700 18px system-ui;color:#000">${esc(S.text)}: ${dr.n}-shaft ${TIES[S.tie].toLowerCase()}</h2>`; a.appendChild(im); document.body.appendChild(a); im.onload = () => { print(); setTimeout(() => a.remove(), 500); }; });
  });
  $('#btnSave').onclick = () => P.open('Save', b => {
    P.button(b, 'Cloth picture (PNG)', () => { const k = document.createElement('canvas'); k.width = 1600; k.height = 1600; drawCloth(k.getContext('2d'), 1600, 1600, draft(), 10, S.pal, true); k.toBlob(bl => Kit.share(bl, 'weave-' + S.text.replace(/\W+/g, '-') + '.png', 'Weave')); });
    P.button(b, 'Draft picture (PNG)', () => draftCanvas(200).toBlob(bl => Kit.download(bl, 'draft-' + S.text.replace(/\W+/g, '-') + '.png')));
    P.button(b, 'WIF file for loom software', () => Kit.download(new Blob([wif()], { type: 'text/plain' }), S.text.replace(/\W+/g, '-') + '.wif'));
    P.note(b, 'WIF is the shared format for weaving software such as Fiberworks, WeaveIt, iWeaveIt, Pixeloom and handweaving.net, and for computer-assisted dobby looms.');
  });
  $('#btnSet').onclick = () => P.open('Weave', b => {
    P.toggle(b, 'Smooth threading', 'smooth', 'Steps between shafts are filled in, so the pattern flows like a point twill. Off gives the raw name draft.', render);
    P.opts(b, 'Repeat', 'repeat', [['mirror', 'Mirror'], ['straight', 'Straight']], 'Mirrored repeats give the diamonds name drafts are known for.', render);
    P.range(b, 'Thread size on screen', 'cell', 3, 14, 1, v => v + ' px', '', render);
    P.grp(b, 'How names become cloth');
    P.note(b, 'The alphabet is split into as many groups as the loom has shafts. Each letter puts a pair of warp threads on the shafts of its group, so every name gives a different threading. The tie-up says which shafts each pedal lifts, and the treadling says the order the pedals are pressed.');
  });
  addEventListener('resize', render);
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); $('#words').focus(); };
  if (store.data.seen) $('#start').hidden = true;
  render();
  window.__weave = { S, draft, wif, render, threading };
})();
