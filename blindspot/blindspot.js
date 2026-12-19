/* Blindspot: card-size calibration for millimetres per pixel, a moving dot to find the blind spot (and from its
   ~15.5° offset, the viewing distance), then a grid of flashed dots to map its shape, plus filling-in tricks. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { eye: 'right', mmPerPx: null, dotMm: 3 };
  const store = Kit.store('blind.v1', D), S = store.set, persist = () => store.save();
  if (!store.data.maps) store.data.maps = [];
  const P = Kit.panel(S, persist);
  const cv = $('#cv'), g = cv.getContext('2d');
  const OFF = 15.5, CARD = 85.6; // typical blind spot centre, degrees from fixation; bank card width, mm
  const st = { phase: 'idle', dpr: 1, W: 0, H: 0, card: 260, sweep: null, centre: null, distMm: null, trials: [], ti: 0, dot: null, seen: false, res: null, trick: 0, timer: 0, speed: 1 };

  function size() { const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); st.dpr = d; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); st.W = cv.width; st.H = cv.height; }
  const pxPerMm = () => 1 / (S.mmPerPx || (0.2646 / (devicePixelRatio || 1))) / 1; // fallback: 96 css px per inch
  const sideSign = () => S.eye === 'right' ? 1 : -1; // the blind spot is on the temporal side: right of fixation for the right eye
  function fix() { const m = 30 * st.dpr; return { x: S.eye === 'right' ? m + 20 * st.dpr : st.W - m - 20 * st.dpr, y: st.H * .5 }; }
  function cross(x, y) { g.strokeStyle = '#000'; g.lineWidth = 3 * st.dpr; const s = 10 * st.dpr; g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s); g.stroke(); }
  function steps() {
    const names = [['card', 'Screen size'], ['find', 'Find it'], ['map', 'Map it'], ['res', 'Result']], order = names.map(n => n[0]), i = order.indexOf(st.phase === 'idle' ? 'card' : st.phase === 'trick' ? 'res' : st.phase);
    $('#steps').innerHTML = names.map(([k, t], j) => `<span class="${j === i ? 'on' : j < i ? 'done' : ''}">${t}</span>`).join('');
  }
  function msg(t) { $('#msg').textContent = t; }

  /* ---------- 1. card calibration ---------- */
  function cardStep() {
    st.phase = 'card'; steps(); size(); if (S.mmPerPx) st.card = CARD / S.mmPerPx * st.dpr / st.dpr;
    msg('Hold a bank card against the screen and drag the edge until the box matches its width.');
    $('#btnGo').textContent = 'It matches'; $('#btnSee').hidden = true; drawCard();
  }
  function drawCard() {
    g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, st.W, st.H);
    const w = st.card * st.dpr, h = w * 53.98 / CARD, x = (st.W - w) / 2, y = (st.H - h) / 2;
    g.fillStyle = '#4361ee'; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 12 * st.dpr) : g.rect(x, y, w, h); g.fill();
    g.fillStyle = '#ffd166'; g.fillRect(x + w * .1, y + h * .3, w * .16, h * .22);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + w, y + h / 2, 14 * st.dpr, 0, 7); g.fill(); g.strokeStyle = '#4361ee'; g.lineWidth = 3 * st.dpr; g.stroke();
    g.fillStyle = '#fff'; g.font = `${14 * st.dpr}px system-ui`; g.textAlign = 'center'; g.fillText('drag the right edge ⟷', x + w / 2, y + h * .8);
  }

  /* ---------- 2. find it ---------- */
  function findStep() {
    st.phase = 'find'; steps(); size();
    msg(`Close your ${S.eye === 'right' ? 'left' : 'right'} eye. Look only at the cross. Tap when the red dot disappears, and again when it comes back.`);
    st.sweep = { x: 30 * st.dpr, t0: performance.now(), gone: null, back: null };
    $('#btnGo').textContent = 'Start again'; $('#btnSee').hidden = false; $('#btnSee').textContent = 'It vanished';
    cancelAnimationFrame(st.timer); const run = () => { if (st.phase !== 'find') return; sweepDraw(); st.timer = requestAnimationFrame(run); }; run();
  }
  function sweepDraw() {
    const f = fix(), s = st.sweep, speed = 22 * pxPerMm() * st.dpr / 1000 * 0.6; // about 13 mm a second
    s.x = 25 * st.dpr + (performance.now() - s.t0) * speed;
    g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, st.W, st.H); cross(f.x, f.y);
    const x = f.x + sideSign() * s.x;
    if (x < 0 || x > st.W) { msg('The dot reached the edge. Move a little closer to the screen, then press Start again.'); st.phase = 'findfail'; return; }
    g.fillStyle = '#e63946'; g.beginPath(); g.arc(x, f.y + st.H * .03, S.dotMm * pxPerMm() * st.dpr * 1.6, 0, 7); g.fill();
  }
  function tapFind() {
    const s = st.sweep; if (!s) return;
    if (s.gone == null) { s.gone = s.x; $('#btnSee').textContent = 'It came back'; return; }
    s.back = s.x; const mid = (s.gone + s.back) / 2, mm = mid / st.dpr / pxPerMm();
    st.distMm = mm / Math.tan(OFF * Math.PI / 180); st.centre = { dx: mid, w: s.back - s.gone };
    msg(`Found it. You are about ${Math.round(st.distMm / 10)} cm from the screen. Now its shape.`);
    setTimeout(mapStep, 1600); st.phase = 'wait';
  }

  /* ---------- 3. map it ---------- */
  function mapStep() {
    st.phase = 'map'; steps(); size();
    const f = fix(), deg = st.distMm * Math.tan(Math.PI / 180) * pxPerMm() * st.dpr; // pixels in one degree, near the spot
    st.deg = deg;
    const pts = [];
    for (let a = -4.5; a <= 4.51; a += 1.5) for (let b = -6; b <= 4.51; b += 1.5) pts.push({ dx: st.centre.dx + a * deg, dy: b * deg + st.H * .03, a, b, catch: false });
    for (let k = 0; k < 8; k++) pts.push({ dx: st.centre.dx * (.35 + Math.random() * .3), dy: (Math.random() - .5) * 8 * deg, catch: true });
    st.trials = pts.filter(p => { const x = f.x + sideSign() * p.dx, y = f.y + p.dy; return x > 10 && x < st.W - 10 && y > 10 && y < st.H - 10; }).sort(() => Math.random() - .5);
    st.ti = 0; $('#btnGo').textContent = 'Start again'; $('#btnSee').hidden = false; $('#btnSee').textContent = 'I see it';
    msg('Keep one eye closed and stare at the cross. Tap I see it (or press space) every time a dot flashes.');
    setTimeout(nextTrial, 1500);
  }
  function nextTrial() {
    if (st.phase !== 'map') return;
    const f = fix(); g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, st.W, st.H); cross(f.x, f.y);
    if (st.ti >= st.trials.length) return result();
    const p = st.trials[st.ti]; st.seen = false;
    g.fillStyle = '#e63946'; g.beginPath(); g.arc(f.x + sideSign() * p.dx, f.y + p.dy, Math.max(3, st.deg * .35), 0, 7); g.fill();
    setTimeout(() => { if (st.phase !== 'map') return; g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, st.W, st.H); cross(f.x, f.y); g.fillStyle = 'rgba(0,0,0,.25)'; g.font = `${12 * st.dpr}px system-ui`; g.textAlign = 'center'; g.fillText(`${st.ti + 1} / ${st.trials.length}`, st.W / 2, st.H - 12 * st.dpr); }, 250 * st.speed);
    st.timer = setTimeout(() => { p.seen = st.seen; st.ti++; nextTrial(); }, (1000 + Math.random() * 300) * st.speed);
  }
  function result() {
    const grid = st.trials.filter(p => !p.catch), miss = grid.filter(p => !p.seen), catches = st.trials.filter(p => p.catch), caught = catches.filter(p => p.seen).length;
    let w = 0, h = 0, cx = 0, cy = 0;
    if (miss.length) { const as = miss.map(p => p.a), bs = miss.map(p => p.b); w = Math.max(...as) - Math.min(...as) + 1.5; h = Math.max(...bs) - Math.min(...bs) + 1.5; cx = OFF + as.reduce((a, b) => a + b, 0) / as.length; cy = -bs.reduce((a, b) => a + b, 0) / bs.length - st.H * .03 / st.deg; }
    st.res = { miss: miss.length, n: grid.length, w, h, cx, cy, caught, catches: catches.length, dist: st.distMm, eye: S.eye, t: Date.now() };
    store.data.maps.push(Object.assign({}, st.res, { pts: grid.map(p => [p.a, p.b, p.seen ? 1 : 0]) })); store.data.maps = store.data.maps.slice(-20); persist();
    st.phase = 'res'; steps(); drawResult(grid); $('#btnSee').hidden = true; $('#btnGo').textContent = 'Test the other eye';
  }
  function drawResult(grid) {
    size(); g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, st.W, st.H);
    const r = st.res, cell = Math.min(st.W * .6 / 11, st.H * .75 / 12), ox = st.W / 2, oy = st.H * .45;
    g.font = `${11 * st.dpr}px system-ui`; g.textAlign = 'center';
    grid.forEach(p => { const x = ox + p.a * cell / 1.5 * (S.eye === 'right' ? 1 : -1), y = oy + p.b * cell / 1.5; g.fillStyle = p.seen ? 'rgba(0,0,0,.12)' : '#111'; g.beginPath(); g.arc(x, y, cell * .32, 0, 7); g.fill(); });
    g.fillStyle = '#111'; g.font = `bold ${15 * st.dpr}px system-ui`;
    const mmRetina = (r.w + r.h) / 2 * 0.29;
    g.fillText(r.miss ? `${r.eye === 'right' ? 'Right' : 'Left'} eye: a blind patch ${r.w.toFixed(1)}° wide and ${r.h.toFixed(1)}° tall` : 'No blind dots found. Try again with one eye firmly closed.', st.W / 2, st.H * .87);
    g.font = `${12 * st.dpr}px system-ui`; g.fillStyle = '#333';
    if (r.miss) g.fillText(`Centred ${r.cx.toFixed(1)}° out from where you looked. Typical: about 5.5° × 7.5°, 15.5° out. Your optic disc: about ${mmRetina.toFixed(1)} mm across.`, st.W / 2, st.H * .87 + 20 * st.dpr);
    g.fillText(`Black dots were never seen. ${r.caught} of ${r.catches} check dots seen${r.caught < r.catches * .7 ? ', so your eye may have wandered' : ''}.`, st.W / 2, st.H * .87 + 38 * st.dpr);
    msg('');
  }

  /* ---------- tricks ---------- */
  const TRICKS = [['Vanishing coin', 'Close one eye, stare at the cross and move closer or further until the coin vanishes.'], ['Mended line', 'Stare at the cross. The gap in the line disappears: your brain joins it up.'], ['Filled-in stripes', 'Stare at the cross. The blank spot in the stripes fills in with stripes.'], ['Missing face', 'Stare at the cross until the face is gone.']];
  function tricks() {
    st.phase = 'trick'; steps(); size(); cancelAnimationFrame(st.timer); clearTimeout(st.timer);
    const f = fix(), dx = st.centre ? st.centre.dx : (st.distMm || 400) * Math.tan(OFF * Math.PI / 180) * pxPerMm() * st.dpr, x = f.x + sideSign() * dx, y = f.y + st.H * .03, R = (st.deg || dx / OFF) * 1.8;
    g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, st.W, st.H); cross(f.x, f.y);
    const k = st.trick % TRICKS.length;
    if (k === 0) { const gr = g.createRadialGradient(x - R * .3, y - R * .3, 2, x, y, R); gr.addColorStop(0, '#fff1a8'); gr.addColorStop(1, '#c9a227'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, R * .9, 0, 7); g.fill(); g.fillStyle = '#9c7b16'; g.font = `bold ${R}px Georgia`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('₹', x, y); g.textBaseline = 'alphabetic'; }
    if (k === 1) { g.fillStyle = '#111'; g.fillRect(f.x + sideSign() * 40 * st.dpr, y - 4 * st.dpr, sideSign() * (dx - R * .9 - 40 * st.dpr), 8 * st.dpr); g.fillRect(x + sideSign() * R * .9, y - 4 * st.dpr, sideSign() * R * 3, 8 * st.dpr); }
    if (k === 2) { for (let yy = y - R * 3; yy < y + R * 3; yy += 12 * st.dpr) { g.fillStyle = Math.round((yy - y) / (12 * st.dpr)) % 2 ? '#2a9d8f' : '#f4f4f0'; g.fillRect(x - R * 3, yy, R * 6, 12 * st.dpr); } g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(x, y, R * .8, 0, 7); g.fill(); }
    if (k === 3) { g.fillStyle = '#ffd166'; g.beginPath(); g.arc(x, y, R * .9, 0, 7); g.fill(); g.fillStyle = '#222'; g.beginPath(); g.arc(x - R * .3, y - R * .2, R * .1, 0, 7); g.arc(x + R * .3, y - R * .2, R * .1, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = R * .08; g.beginPath(); g.arc(x, y + R * .05, R * .45, .2 * Math.PI, .8 * Math.PI); g.stroke(); }
    msg(`${TRICKS[k][0]}: ${TRICKS[k][1]}${st.centre ? '' : ' (Find your blind spot first for a perfect fit.)'}`);
    $('#btnTricks').textContent = 'Next trick'; $('#btnGo').textContent = 'Map my blind spot';
  }

  /* ---------- controls ---------- */
  let drag = false;
  cv.addEventListener('pointerdown', e => { if (st.phase !== 'card') return; drag = true; cv.setPointerCapture(e.pointerId); move(e); });
  cv.addEventListener('pointermove', e => { if (drag) move(e); });
  cv.addEventListener('pointerup', () => { drag = false; });
  function move(e) { const r = cv.getBoundingClientRect(); st.card = Math.max(120, Math.min(r.width - 20, (e.clientX - r.left - r.width / 2) * 2)); drawCard(); }
  function go() {
    if (st.phase === 'idle' || st.phase === 'trick') return S.mmPerPx ? findStep() : cardStep();
    if (st.phase === 'card') { S.mmPerPx = CARD / st.card; persist(); return findStep(); }
    if (st.phase === 'res') { S.eye = S.eye === 'right' ? 'left' : 'right'; persist(); eyeBtn(); return findStep(); }
    clearTimeout(st.timer); findStep();
  }
  function see() { if (st.phase === 'find') tapFind(); else if (st.phase === 'map') st.seen = true; }
  $('#btnGo').onclick = go; $('#btnSee').onclick = see;
  addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); see(); } });
  cv.addEventListener('click', () => { if (st.phase === 'map' || st.phase === 'find') see(); });
  $('#btnTricks').onclick = () => { if (st.phase === 'trick') st.trick++; tricks(); };
  function eyeBtn() { $('#btnEye').textContent = S.eye === 'right' ? 'Right eye' : 'Left eye'; }
  $('#btnEye').onclick = () => { S.eye = S.eye === 'right' ? 'left' : 'right'; persist(); eyeBtn(); if (st.phase === 'find' || st.phase === 'map') findStep(); else if (st.phase === 'trick') tricks(); };
  $('#btnSet').onclick = () => P.open('Blindspot', b => {
    P.button(b, 'Measure the screen again', () => { P.close(); cardStep(); });
    const L = store.data.maps.slice().reverse();
    if (L.length) { P.grp(b, 'Earlier maps'); const ul = el('ul', 'list'); b.appendChild(ul); L.forEach(m => { const li = el('li'); li.innerHTML = `<div>${m.eye === 'right' ? 'Right' : 'Left'} eye: ${m.miss ? m.w.toFixed(1) + '° × ' + m.h.toFixed(1) + '°' : 'not found'}<small>${Kit.when(m.t)} · about ${Math.round(m.dist / 10)} cm away</small></div>`; ul.appendChild(li); }); }
    P.note(b, 'Why it exists: the nerve fibres from the retina gather into one cable and leave the eye through the optic disc, which has no light sensors. The other eye covers the gap, and the brain fills in what remains from the surroundings.');
    P.note(b, 'This is a curiosity, not a medical test. If you notice blank patches in your vision in daily life, see an eye doctor.');
  });
  addEventListener('resize', () => { if (st.phase === 'card') { size(); drawCard(); } else if (st.phase === 'res') drawResult(st.trials.filter(p => !p.catch)); else if (st.phase === 'trick') tricks(); });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); cardStep(); };
  if (store.data.seen) { $('#start').hidden = true; }
  size(); steps(); eyeBtn(); g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, st.W, st.H);
  window.__blind = { S, st, cardStep, findStep, tapFind, mapStep, result, tricks, see, go };
})();
