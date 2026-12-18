/* Afterimage: colour from a grey copy after staring at a negative, the waterfall (motion aftereffect) and Troxler fading. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'colour', stare: 20, after: 'grey', spin: 25 };
  const store = Kit.store('after.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const MODES = {
    colour: ['Colour from grey', 'Keep your eyes on the dot. When the picture turns grey, keep looking at the same dot: the colours come back for a few seconds.'],
    white: ['Ghost on a wall', 'Stare at the dot. When the screen goes white, your photo appears there, in its real colours, floating.'],
    water: ['Waterfall', 'Stare at the middle of the spiral. When it stops, look at the photo: it will seem to melt and breathe, though nothing moves.'],
    fade: ['Fade away', 'Look only at the cross, without moving your eyes. Within 20 seconds the coloured spots start to vanish.']
  };
  const cv = $('#cv'), cx = cv.getContext('2d');
  const st = { img: null, phase: 'idle', t0: 0, raf: 0 };
  function size() { const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); } return d; }

  /* ---------- the sample picture ---------- */
  function sample() {
    const c = el('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d');
    let gr = g.createLinearGradient(0, 0, 0, 300); gr.addColorStop(0, '#2d7fe0'); gr.addColorStop(1, '#9fd4ff'); g.fillStyle = gr; g.fillRect(0, 0, 640, 300);
    g.fillStyle = '#ffd21f'; g.beginPath(); g.arc(520, 90, 50, 0, 7); g.fill();
    g.fillStyle = '#2fa34a'; g.fillRect(0, 300, 640, 180);
    g.fillStyle = '#d8342c'; g.fillRect(150, 200, 190, 150); g.fillStyle = '#7a2a1c'; g.beginPath(); g.moveTo(130, 205); g.lineTo(245, 120); g.lineTo(360, 205); g.fill();
    g.fillStyle = '#ffe9a8'; g.fillRect(185, 235, 40, 40); g.fillRect(265, 235, 40, 40); g.fillStyle = '#5a3a1a'; g.fillRect(228, 290, 34, 60);
    g.fillStyle = '#6b4423'; g.fillRect(450, 240, 22, 110); g.fillStyle = '#1f8a3c'; g.beginPath(); g.arc(461, 215, 62, 0, 7); g.fill();
    g.fillStyle = '#ff7ab8'; [[60, 380], [110, 420], [560, 400], [600, 440]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill(); });
    g.fillStyle = '#fff'; [[90, 70, 60], [140, 60, 46], [300, 90, 50]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, r, r * .45, 0, 0, 7); g.fill(); });
    return c;
  }
  function setImg(src) {
    const c = el('canvas'), m = 900, k = Math.min(1, m / Math.max(src.width, src.height)); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); st.img = c; st.neg = transform(c, 'neg'); st.grey = transform(c, 'grey'); idle();
  }
  // the negative is made in a colour space where it is the true opposite of each colour, then pushed in saturation
  function transform(c, kind) {
    const o = el('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d'); g.drawImage(c, 0, 0);
    const im = g.getImageData(0, 0, o.width, o.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], y = .299 * r + .587 * gg + .114 * b;
      if (kind === 'grey') { d[i] = d[i + 1] = d[i + 2] = y; continue; }
      // keep brightness, flip the colour around grey, and boost it
      const k = 1.6; d[i] = clamp(y - (r - y) * k); d[i + 1] = clamp(y - (gg - y) * k); d[i + 2] = clamp(y - (b - y) * k);
    }
    g.putImageData(im, 0, 0); return o;
  }
  const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v;
  function fitDraw(img, d) {
    const w = cv.width, h = cv.height, k = Math.min(w / img.width, h / img.height), iw = img.width * k, ih = img.height * k;
    cx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
  }
  function dot(d, col) { cx.fillStyle = col || '#000'; cx.beginPath(); cx.arc(cv.width / 2, cv.height / 2, 5 * d, 0, 7); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 2 * d; cx.stroke(); }

  /* ---------- views ---------- */
  function idle() {
    cancelAnimationFrame(st.raf); st.phase = 'idle'; $('#cue').textContent = ''; $('#btnGo').textContent = 'Start staring'; $('#btnGo').classList.remove('on');
    const d = size(); cx.fillStyle = '#0a0a0a'; cx.fillRect(0, 0, cv.width, cv.height);
    if (S.mode === 'fade') return drawFade(d, 0);
    if (S.mode === 'water') { drawSpiral(d, 0); return; }
    if (st.img) { fitDraw(st.img, d); dot(d, '#000'); }
  }
  function go() {
    if (st.phase !== 'idle') return idle();
    if ((S.mode === 'colour' || S.mode === 'white' || S.mode === 'water') && !st.img) setImg(sample());
    st.phase = 'stare'; st.t0 = performance.now(); $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on'); Kit.wake(true);
    const d = size(), stare = S.mode === 'water' ? S.spin : S.mode === 'fade' ? 60 : S.stare;
    const frame = now => {
      if (st.phase === 'idle') return;
      const t = (now - st.t0) / 1000;
      if (st.phase === 'stare') {
        const left = Math.ceil(stare - t);
        if (S.mode === 'fade') { drawFade(d, t); $('#cue').textContent = 'Eyes on the cross. Don\'t move them.'; }
        else if (S.mode === 'water') { drawSpiral(d, t); $('#cue').textContent = `Look at the centre · ${left}`; }
        else { cx.fillStyle = '#808080'; cx.fillRect(0, 0, cv.width, cv.height); fitDraw(st.neg, d); dot(d, '#000'); $('#cue').textContent = `Eyes on the dot · ${left}`; }
        if (t >= stare) {
          if (S.mode === 'fade') { idle(); return; }
          st.phase = 'after'; st.t1 = now; if (navigator.vibrate) navigator.vibrate(40);
        }
      } else {
        const t2 = (now - st.t1) / 1000;
        if (S.mode === 'water') { cx.fillStyle = '#0a0a0a'; cx.fillRect(0, 0, cv.width, cv.height); fitDraw(st.img, d); $('#cue').textContent = 'Now look at the photo'; }
        else if (S.mode === 'white') { cx.fillStyle = '#f4f4f4'; cx.fillRect(0, 0, cv.width, cv.height); dot(d, '#000'); $('#cue').textContent = 'Keep looking at the dot'; }
        else { cx.fillStyle = '#808080'; cx.fillRect(0, 0, cv.width, cv.height); fitDraw(st.grey, d); dot(d, '#000'); $('#cue').textContent = 'Keep looking at the dot. Grey or colour?'; }
        if (t2 > 12) { idle(); return; }
      }
      st.raf = requestAnimationFrame(frame);
    };
    st.raf = requestAnimationFrame(frame);
  }
  function drawSpiral(d, t) {
    const w = cv.width, h = cv.height, R = Math.hypot(w, h) / 2, cx0 = w / 2, cy0 = h / 2, rot = t * 2.4;
    cx.fillStyle = '#0a0a0a'; cx.fillRect(0, 0, w, h);
    for (let arm = 0; arm < 6; arm++) {
      cx.beginPath(); for (let k = 0; k <= 160; k++) { const r = k / 160 * R, a = arm * Math.PI / 3 + r / (40 * d) - rot; const x = cx0 + Math.cos(a) * r, y = cy0 + Math.sin(a) * r; k ? cx.lineTo(x, y) : cx.moveTo(x, y); }
      for (let k = 160; k >= 0; k--) { const r = k / 160 * R, a = arm * Math.PI / 3 + Math.PI / 6 + r / (40 * d) - rot; cx.lineTo(cx0 + Math.cos(a) * r, cy0 + Math.sin(a) * r); }
      cx.fillStyle = '#f2f2f2'; cx.fill();
    }
    dot(d, '#ff2a6d');
  }
  function drawFade(d, t) {
    const w = cv.width, h = cv.height; cx.fillStyle = '#9a9a9a'; cx.fillRect(0, 0, w, h);
    const cols = ['#e86fb2', '#6fb7e8', '#e8d36f', '#8fe86f', '#c18fe8', '#e8946f'], r = Math.min(w, h) * .32;
    cols.forEach((c, i) => { const a = i / cols.length * Math.PI * 2 + .3, x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r, g = cx.createRadialGradient(x, y, 0, x, y, r * .45); g.addColorStop(0, c); g.addColorStop(1, 'rgba(154,154,154,0)'); cx.fillStyle = g; cx.fillRect(x - r, y - r, 2 * r, 2 * r); });
    cx.strokeStyle = '#000'; cx.lineWidth = 3 * d; const s = 10 * d; cx.beginPath(); cx.moveTo(w / 2 - s, h / 2); cx.lineTo(w / 2 + s, h / 2); cx.moveTo(w / 2, h / 2 - s); cx.lineTo(w / 2, h / 2 + s); cx.stroke();
  }

  /* ---------- controls ---------- */
  function modes() {
    const box = $('#modes'); box.innerHTML = '';
    Object.entries(MODES).forEach(([k, m]) => { const b = el('button', 'chip', esc(m[0])); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { S.mode = k; persist(); modes(); idle(); }; box.appendChild(b); });
    $('#how').textContent = MODES[S.mode][1]; $('#btnDemoPic').hidden = S.mode === 'fade'; $('#btnPhoto').hidden = S.mode === 'fade';
  }
  $('#btnPhoto').onclick = () => $('#file').click();
  $('#file').onchange = e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => { setImg(im); URL.revokeObjectURL(url); toast('Bold, simple photos with big areas of colour work best: flowers, a flag, a sunset, a face.', 4500); };
    im.onerror = () => toast('Couldn\'t open that picture.'); im.src = url; e.target.value = '';
  };
  $('#btnDemoPic').onclick = () => { setImg(sample()); toast('A simple sample picture. Press Start staring.'); };
  $('#btnGo').onclick = go;
  cv.onclick = () => { if (st.phase !== 'idle') idle(); };
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'Stare for', 'stare', [[15, '15 s'], [20, '20 s'], [30, '30 s'], [45, '45 s']], 'Longer stares give stronger, longer colours.');
    P.opts(b, 'Spiral turns for', 'spin', [[15, '15 s'], [25, '25 s'], [40, '40 s']]);
    P.grp(b, 'Why it works');
    P.note(b, 'The cells in your eye that sense red, green and blue tire when they see the same colour for a while. Shown a negative, the opposite cells tire; on a grey copy the rested cells answer louder, so your brain paints in the original colours. The waterfall works the same way for the cells that sense motion in one direction. Fade away is Troxler fading: your brain stops reporting soft, unchanging things at the edge of your view.');
  });
  window.addEventListener('resize', idle);
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); setImg(sample()); };
  if (store.data.seen) { $('#start').hidden = true; setImg(sample()); }
  modes(); idle();
  window.__after = { st, S, setImg, sample, go, idle };
})();
