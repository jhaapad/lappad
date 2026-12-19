/* Bounce: sample-accurate onset detection on the microphone, then free-fall physics. The time between bounces n and n+1
   is 2v/g, the height reached is g·t²/8, and the ratio of successive gaps is the coefficient of restitution. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { units: 'cm', g: 9.81, sens: 1 };
  const store = Kit.store('bounce.v1', D), S = store.set, persist = () => store.save();
  if (!store.data.balls) store.data.balls = [];
  const P = Kit.panel(S, persist);
  const st = { ac: null, sp: null, src: null, stream: null, listening: false, on: [], noise: 1e-6, lastOn: -1, t: 0, res: null, demo: null, hp: [0, 0] };

  /* ---------- listening ---------- */
  async function ctx() { if (!st.ac) st.ac = new (window.AudioContext || window.webkitAudioContext)(); if (st.ac.state === 'suspended') await st.ac.resume().catch(() => {}); return st.ac; }
  function processor() {
    const ac = st.ac, sp = ac.createScriptProcessor(1024, 1, 1), sr = ac.sampleRate, blk = 64, mute = ac.createGain(); mute.gain.value = 0;
    let prev = 0, prevY = 0;
    sp.onaudioprocess = e => {
      const x = e.inputBuffer.getChannelData(0), t0 = e.playbackTime || ac.currentTime;
      for (let b = 0; b < x.length; b += blk) {
        let en = 0;
        for (let i = b; i < b + blk; i++) { const y = 0.95 * (prevY + x[i] - prev); prev = x[i]; prevY = y; en += y * y; } // high-pass keeps the click, drops rumble
        en /= blk; const t = t0 + b / sr;
        if (!st.listening) { st.noise = st.noise * .995 + en * .005; continue; }
        const thr = Math.max(st.noise * 30 / S.sens, 2e-5 / S.sens);
        if (en > thr && t - st.lastOn > 0.03) { st.on.push(t); st.lastOn = t; }
        st.noise = st.noise * .999 + Math.min(en, thr) * .001;
      }
    };
    sp.connect(mute); mute.connect(ac.destination); return sp;
  }
  async function listen(demo) {
    if (st.listening) return finish();
    await ctx(); if (!st.sp) st.sp = processor();
    if (!demo && !st.src) {
      try { st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
      catch (e) { toast('Bounce needs the microphone. Allow it, or try the demo.', 4000); return; }
      st.src = st.ac.createMediaStreamSource(st.stream); st.src.connect(st.sp);
    }
    st.on = []; st.lastOn = -1; st.res = null; st.listening = true; st.t = st.ac.currentTime;
    $('#btnGo').textContent = 'Stop listening'; $('#btnGo').classList.add('on'); $('#cue').textContent = demo ? 'Dropping a pretend ball…' : 'Listening. Drop the ball now.';
    if (demo) st.demo = demoDrop(demo);
    watch();
  }
  function watch() {
    if (!st.listening) return;
    const now = st.ac.currentTime, on = st.on;
    // finished when the gaps were shrinking and nothing new came for a while
    if (on.length >= 3) { const last = on[on.length - 1], gap = on[on.length - 1] - on[on.length - 2]; if (now - last > Math.max(.5, gap * 2.5)) return finish(); }
    if (now - st.t > 15) return finish();
    draw(); setTimeout(watch, 60);
  }
  function finish() {
    st.listening = false; $('#btnGo').textContent = 'Listen again'; $('#btnGo').classList.remove('on');
    if (st.src) { st.src.disconnect(); st.src = null; } if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
    st.res = solve(st.on); show(); draw();
  }
  // the bounce sequence: the longest run where each gap is a bit shorter than the one before
  function solve(on) {
    if (on.length < 3) return null;
    let best = [];
    for (let s = 0; s < on.length - 2; s++) {
      const seq = [on[s]]; let gap = Infinity;
      for (let j = s + 1; j < on.length; j++) { const g = on[j] - seq[seq.length - 1]; if (g < 0.04) continue; if (g <= gap * 1.08 && (gap === Infinity || g >= gap * .35)) { seq.push(on[j]); gap = g; } else if (g > gap * 1.08) break; }
      if (seq.length > best.length) best = seq;
    }
    if (best.length < 3) return null;
    const gaps = best.slice(1).map((t, i) => t - best[i]);
    // fit log(gap) against bounce number: the slope is log(e)
    const n = Math.min(gaps.length, 8), xs = [...Array(n).keys()], ys = gaps.slice(0, n).map(Math.log), mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
    let num = 0, den = 0; xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
    const e = n > 1 ? Math.exp(num / den) : gaps[1] / gaps[0], g0 = Math.exp(my - (num / den) * mx);
    const g = S.g, h1 = g * g0 * g0 / 8, h0 = h1 / (e * e);
    const ratios = gaps.slice(1).map((x, i) => x / gaps[i]), spread = ratios.length > 1 ? Math.sqrt(ratios.reduce((a, r) => a + (r - e) ** 2, 0) / ratios.length) : 0;
    return { times: best, gaps, e, h0, heights: gaps.map(t => g * t * t / 8), spread, stop: best[best.length - 1] - best[0] + gaps[gaps.length - 1] * e / (1 - e) };
  }
  const len = m => S.units === 'in' ? (m * 39.37).toFixed(m < .254 ? 1 : 0) + ' in' : m < 1 ? Math.round(m * 100) + ' cm' : m.toFixed(2) + ' m';
  function show() {
    const r = st.res;
    if (!r) { $('#cue').textContent = st.on.length ? 'I heard sounds but not a clear run of bounces. Try a harder floor or a quieter room.' : 'Nothing heard. Drop it closer to the phone.'; ['#sH', '#sE', '#sN', '#sLoss'].forEach(s => $(s).textContent = '–'); $('#btnSave').disabled = true; return; }
    $('#sH').textContent = len(r.h0); $('#sE').textContent = Math.round(r.e * 100) + '%'; $('#sN').textContent = r.times.length; $('#sLoss').textContent = Math.round((1 - r.e * r.e) * 100) + '%';
    $('#cue').textContent = r.spread > .08 ? 'Bounces were uneven, so treat these as rough.' : `${verdict(r.e)} It would stop after about ${r.stop.toFixed(1)} s.`;
    $('#btnSave').disabled = false;
  }
  const verdict = e => e > .88 ? 'Super bouncy, like a rubber ball on stone.' : e > .75 ? 'Very bouncy, like a good ping pong ball.' : e > .6 ? 'Lively, like a tennis or basket ball.' : e > .4 ? 'A tired bounce.' : 'Barely bounces.';

  /* ---------- picture ---------- */
  const cv = $('#cv'), g = cv.getContext('2d');
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    const W = cv.width, H = cv.height, floor = H - 40 * d; g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2 * d; g.beginPath(); g.moveTo(20 * d, floor); g.lineTo(W - 20 * d, floor); g.stroke();
    const res = st.res;
    if (!res) {
      // live: a tick for every sound heard
      const span = 6, now = st.ac ? st.ac.currentTime : 0;
      st.on.forEach(t => { const x = W - 20 * d - (now - t) / span * (W - 40 * d); if (x < 20 * d) return; g.fillStyle = '#ffd23f'; g.fillRect(x - d, floor - 50 * d, 2 * d, 50 * d); });
      if (!st.listening) { g.fillStyle = 'rgba(255,255,255,.45)'; g.font = `${15 * d}px system-ui`; g.textAlign = 'center'; g.fillText('Press Listen, then drop a ball', W / 2, H / 2); }
      return;
    }
    // the flight, drawn to scale: first fall, then each arc
    const total = res.times[res.times.length - 1] - res.times[0] + Math.sqrt(2 * res.h0 / S.g);
    const sx = (W - 60 * d) / total, sy = (floor - 50 * d) / res.h0, x0 = 30 * d;
    const fall = Math.sqrt(2 * res.h0 / S.g);
    g.strokeStyle = '#ffd23f'; g.lineWidth = 2.5 * d; g.beginPath();
    for (let k = 0; k <= 30; k++) { const t = fall * k / 30, h = res.h0 - S.g * t * t / 2; const x = x0 + t * sx, y = floor - h * sy; k ? g.lineTo(x, y) : g.moveTo(x, y); }
    let tx = fall;
    res.gaps.forEach((gp, i) => { for (let k = 0; k <= 24; k++) { const t = gp * k / 24, h = S.g / 2 * t * (gp - t); g.lineTo(x0 + (tx + t) * sx, floor - h * sy); } tx += gp; });
    g.stroke();
    g.fillStyle = '#ff6b35'; g.beginPath(); g.arc(x0, floor - res.h0 * sy, 9 * d, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.8)'; g.font = `${12 * d}px system-ui`; g.textAlign = 'left'; g.fillText(len(res.h0), x0 + 14 * d, floor - res.h0 * sy + 4 * d);
    tx = fall; g.textAlign = 'center';
    res.gaps.slice(0, 6).forEach((gp, i) => { const h = res.heights[i]; g.fillStyle = 'rgba(255,255,255,.65)'; g.fillText(len(h), x0 + (tx + gp / 2) * sx, floor - h * sy - 8 * d); tx += gp; });
  }
  addEventListener('resize', draw);

  /* ---------- demo ---------- */
  function demoDrop() {
    const ac = st.ac, e = .74 + Math.random() * .1, h0 = .6 + Math.random() * .6, gg = 9.81;
    let v = Math.sqrt(2 * gg * h0) * e, t = ac.currentTime + .5 + Math.sqrt(2 * h0 / gg);
    const buf = ac.createBuffer(1, 600, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 60);
    const out = ac.createGain(); out.connect(st.sp); out.connect(ac.destination);
    let amp = 1; const truth = { e: +e.toFixed(3), h0: +h0.toFixed(3) };
    for (let k = 0; k < 14 && v > .25; k++) { const s = ac.createBufferSource(), gn = ac.createGain(); s.buffer = buf; gn.gain.value = .6 * amp; s.connect(gn); gn.connect(out); s.start(t); t += 2 * v / gg; v *= e; amp *= .85; }
    st.truth = truth; return truth;
  }

  /* ---------- ball board ---------- */
  $('#btnSave').onclick = () => {
    if (!st.res) return;
    P.open('Save this ball', b => {
      const s = el('div', 'set'); s.innerHTML = '<div class="lab"><span>Ball and floor</span></div>'; const i = el('input'); i.type = 'text'; i.placeholder = 'Tennis ball on wooden floor'; i.maxLength = 50; s.appendChild(i); b.appendChild(s);
      P.button(b, 'Save', () => { store.data.balls.push({ name: i.value.trim() || 'Ball ' + (store.data.balls.length + 1), e: +st.res.e.toFixed(3), h0: +st.res.h0.toFixed(3), n: st.res.times.length, t: Date.now() }); persist(); toast('Saved.'); board(); }, 'go small');
      setTimeout(() => i.focus(), 50);
    });
  };
  function board() {
    P.open('Your balls', b => {
      const L = store.data.balls.slice().sort((a, c) => c.e - a.e);
      if (!L.length) { P.note(b, 'Save a drop to start comparing balls and floors.'); return; }
      const ul = el('ul', 'list'); b.appendChild(ul);
      L.forEach((x, i) => { const li = el('li'); li.innerHTML = `<b>${i + 1}</b><div>${esc(x.name)}<small>${Math.round(x.e * 100)}% bouncy · from ${len(x.h0)} · ${Kit.when(x.t)}</small></div>`; const del = el('button', 'chip', 'Remove'); del.onclick = () => { store.data.balls = store.data.balls.filter(y => y !== x); persist(); board(); }; li.appendChild(del); ul.appendChild(li); });
      P.note(b, 'Bounciness is the share of speed a ball keeps after hitting the floor. Official rules want about 89 to 92% for a table tennis ball dropped on steel, and about 73% for a tennis ball on concrete.');
    });
  }
  $('#btnBoard').onclick = board;
  $('#btnSet').onclick = () => P.open('Bounce', b => {
    P.opts(b, 'Units', 'units', [['cm', 'cm and m'], ['in', 'inches']], '', () => { show(); draw(); });
    P.range(b, 'Hearing', 'sens', .3, 3, .1, v => v < .8 ? 'only loud bounces' : v > 1.6 ? 'very sharp' : 'normal', 'Turn it up for soft balls, down in a noisy room.');
    P.opts(b, 'Gravity', 'g', [[9.81, 'Earth'], [1.62, 'Moon'], [3.71, 'Mars']], 'Just for fun: what the numbers would mean elsewhere.', () => { if (st.on.length) { st.res = solve(st.res ? st.res.times : st.on); show(); draw(); } });
    P.note(b, 'How it works: a ball in flight spends time 2v/g in the air, so the gap between two bounces gives its speed and the height it reached. Each gap is shorter than the last by the same ratio, and that ratio is the bounciness. The first drop height comes from working the first bounce backwards.');
  });
  $('#btnGo').onclick = () => listen(false);
  $('#btnDemo').onclick = () => { if (st.listening) finish(); listen(true); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  draw();
  window.__bounce = { S, st, solve, listen, finish };
})();
