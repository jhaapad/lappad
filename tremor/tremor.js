/* Tremor: a seismograph drum from the motion sensor, with event picking, an overnight log and a steady-hand test. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'drum', row: 30, scale: 30, ratio: 3, floor: 3 };
  const store = Kit.store('tremor.v1', D), S = store.set, data = store.data, persist = () => store.save();
  data.log = data.log || []; data.steady = data.steady || [];
  const P = Kit.panel(S, persist);
  const MODES = { drum: ['Drum', 'Lay the phone flat on a table or the floor. Each line is one stretch of time; red marks are events.'], steady: ['Steady hand', 'Hold the phone out at arm\'s length, press Start and keep it still for ten seconds.'] };
  const BIN = 0.05; // seconds per drum bin
  const cv = $('#cv'), cx = cv.getContext('2d');
  const st = { on: false, src: null, t: 0, t0: 0, last: 0, grav: null, hp: [0, 0, 0], prev: null,
    lo: [], hi: [], raw: new Float32Array(600), ri: 0, sta: 0, lta: 0, ev: null, events: [], peak: 0, now: 0, minute: null, steady: null, demo: null, dpr: 1 };

  /* ---------- samples in: metres per second squared, three axes, gravity included ---------- */
  function sample(ax, ay, az, dt, rot) {
    if (!st.grav) st.grav = [ax, ay, az];
    const k = Math.min(1, dt / 1.5); for (let i = 0; i < 3; i++) st.grav[i] += ([ax, ay, az][i] - st.grav[i]) * k;
    const g = st.grav, gn = Math.hypot(g[0], g[1], g[2]) || 9.81, d = [ax - g[0], ay - g[1], az - g[2]];
    const vert = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / gn, mg = vert / 9.81 * 1000; // along gravity, in thousandths of g
    st.t += dt; const a = Math.abs(mg); st.now = st.now * 0.9 + a * 0.1;
    st.raw[st.ri++ % st.raw.length] = mg;
    // drum envelope
    const b = Math.floor(st.t / BIN); while (st.lo.length <= b) { st.lo.push(0); st.hi.push(0); }
    if (mg < st.lo[b]) st.lo[b] = mg; if (mg > st.hi[b]) st.hi[b] = mg;
    // events: short-term against long-term average energy
    const e = mg * mg; st.sta += (e - st.sta) * Math.min(1, dt / 0.4); st.lta += (e - st.lta) * Math.min(1, dt / (st.ev ? 60 : 12));
    const ratio = st.sta / Math.max(st.lta, 0.25);
    if (!st.ev && st.t > 4 && ratio > S.ratio && Math.sqrt(st.sta) > S.floor) st.ev = { t: st.t, wall: Date.now(), peak: a, n: 0, zc: 0, s: Math.sign(mg) };
    if (st.ev) {
      const v = st.ev; v.peak = Math.max(v.peak, a); v.n++; if (Math.sign(mg) !== v.s && a > 1) { v.zc++; v.s = Math.sign(mg); }
      if (ratio < 1.4 || st.t - v.t > 30) { v.dur = st.t - v.t; v.hz = v.zc / 2 / Math.max(v.dur, 0.05); v.kind = kind(v); if (v.dur > 0.08) { st.events.push(v); onEvent(v); } st.ev = null; }
    }
    if (a > st.peak) st.peak = a;
    minute(a);
    if (st.steady && st.steady.phase === 'hold') { const r = rot ? Math.hypot(rot[0] || 0, rot[1] || 0, rot[2] || 0) : 0; st.steady.acc.push(Math.hypot(d[0], d[1], d[2]) / 9.81 * 1000); st.steady.rot.push(r); }
  }
  function kind(v) {
    if (v.dur < 0.35) return v.peak > 40 ? 'Bang or slam' : 'Knock or tap';
    if (v.dur < 2.5) return v.peak > 30 ? 'Door or a jolt' : 'A thud';
    if (v.hz > 0 && v.hz < 14 && v.peak < 25) return 'Rumble: traffic, a train or a machine';
    return 'Footsteps or movement';
  }
  function onEvent(v) { $('#sEv').textContent = st.events.length; if (S.mode === 'drum') $('#cue').textContent = `${v.kind} · ${v.peak.toFixed(0)} mg`; clearTimeout(st.cueT); st.cueT = setTimeout(() => { if (S.mode === 'drum' && st.on) $('#cue').textContent = ''; }, 3000); }
  // a summary of every minute, kept for the overnight log
  function minute(a) {
    const m = Math.floor(Date.now() / 60000);
    if (!st.minute || st.minute.m !== m) {
      if (st.minute && !st.demo) { data.log.push({ t: st.minute.m * 60000, max: +st.minute.max.toFixed(1), ev: st.events.length - st.minute.e0 }); if (data.log.length > 2880) data.log.splice(0, data.log.length - 2880); persist(); }
      st.minute = { m, max: 0, e0: st.events.length };
    }
    st.minute.max = Math.max(st.minute.max, a);
  }

  /* ---------- sources ---------- */
  function onMotion(e) {
    const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
    const now = performance.now(), dt = st.last ? Math.min(0.2, (now - st.last) / 1000) : (e.interval > 1 ? e.interval / 1000 : e.interval || 0.016); st.last = now;
    const r = e.rotationRate; sample(g.x, g.y, g.z, dt, r ? [r.alpha, r.beta, r.gamma] : null); st.got = true;
  }
  async function startSensor() {
    if (typeof DeviceMotionEvent === 'undefined') { toast('This device has no motion sensor. Try the demo.', 4000); return false; }
    if (DeviceMotionEvent.requestPermission) {
      const ios = /iP(hone|ad|od)|Macintosh.*Mobile/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      let r = 'denied'; try { r = await DeviceMotionEvent.requestPermission(); } catch (e) {}
      if (r !== 'granted' && ios) { toast('Motion access was refused. You can allow it in Safari settings for this site.', 5000); return false; }
    }
    st.got = false; window.addEventListener('devicemotion', onMotion);
    setTimeout(() => { if (st.on && !st.demo && !st.got) { toast('No readings from a motion sensor here. Laptops usually have none: try the demo.', 5000); stop(); } }, 2500);
    return true;
  }
  // a made-up house: hum, someone walking past, a door, a truck going by
  function demoSource() {
    let t = 0, ph = 0, last = performance.now(); const rnd = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.3;
    const id = setInterval(() => {
      const now = performance.now(), n = Math.min(240, Math.round((now - last) / 1000 * 240)); last += n / 240 * 1000;
      for (let k = 0; k < n; k++) {
        const dt = 1 / 240; t += dt; ph += dt; const c = t % 48; let mg = rnd() * 1.8;
        if (c > 5 && c < 11) { const s = (c - 5) % 0.55; mg += 30 * Math.exp(-s * 16) * Math.sin(2 * Math.PI * 24 * s) * (1 - Math.abs(c - 8) / 3.4); }
        if (c > 14 && c < 15.2) { const s = c - 14; mg += 70 * Math.exp(-s * 6) * Math.sin(2 * Math.PI * 13 * s); }
        if (c > 21 && c < 33) { const s = c - 21; mg += 11 * Math.sin(Math.PI * s / 12) * Math.sin(2 * Math.PI * 7.5 * s) * (1 + .3 * Math.sin(s * 3)); }
        if (c > 38 && c < 38.12) { const s = c - 38; mg += 22 * Math.exp(-s * 50) * Math.sin(2 * Math.PI * 40 * s); }
        const hand = st.steady ? [Math.sin(ph * 2 * Math.PI * 9) * 6 + rnd() * 4, rnd() * 3] : [0, 0];
        sample(hand[0] / 1000 * 9.81, hand[1] / 1000 * 9.81, 9.81 + mg / 1000 * 9.81, dt, st.steady ? [Math.sin(ph * 57) * 2.2 + rnd(), rnd(), rnd()] : null);
      }
    }, 1000 / 60);
    return { stop() { clearInterval(id); } };
  }
  async function go(demo) {
    if (st.on) return stop();
    reset();
    if (demo) st.demo = demoSource(); else if (!(await startSensor())) return;
    st.on = true; st.wall0 = Date.now(); Kit.wake(true); $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on');
    $('#cue').textContent = demo ? 'Demo: a made-up house' : S.mode === 'drum' ? 'Listening. Put the phone down flat.' : '';
    if (S.mode === 'steady') steadyStart();
    loop();
  }
  function stop() {
    st.on = false; window.removeEventListener('devicemotion', onMotion); if (st.demo) { st.demo.stop(); st.demo = null; }
    st.steady = null; Kit.wake(false); $('#btnGo').textContent = 'Start'; $('#btnGo').classList.remove('on'); cancelAnimationFrame(st.raf);
  }
  function reset() { Object.assign(st, { t: 0, last: 0, grav: null, lo: [], hi: [], ri: 0, sta: 0, lta: 0, ev: null, events: [], peak: 0, now: 0, minute: null }); st.raw.fill(0); $('#sEv').textContent = 0; }

  /* ---------- steady hand ---------- */
  function steadyStart() { st.steady = { phase: 'settle', t: st.t, acc: [], rot: [] }; }
  function steadyTick() {
    const s = st.steady; if (!s) return;
    const el2 = st.t - s.t;
    if (s.phase === 'settle') { $('#cue').textContent = `Arm out, hold still… ${Math.ceil(2 - el2)}`; if (el2 >= 2) { s.phase = 'hold'; s.t = st.t; } return; }
    $('#cue').textContent = `Keep still · ${Math.ceil(10 - el2)}`;
    if (el2 >= 10) {
      const rms = a => Math.sqrt(a.reduce((x, y) => x + y * y, 0) / Math.max(1, a.length));
      const acc = rms(s.acc), rot = rms(s.rot), score = Math.max(0, Math.min(100, Math.round(100 - acc * 2.2 - rot * 6)));
      const words = score > 85 ? 'Surgeon steady' : score > 70 ? 'Very steady' : score > 50 ? 'Steady enough' : score > 30 ? 'A bit shaky' : 'Shaky: coffee, cold or a long day';
      data.steady.unshift({ t: Date.now(), score, acc: +acc.toFixed(1), rot: +rot.toFixed(2) }); data.steady = data.steady.slice(0, 50); persist();
      const best = Math.max(...data.steady.map(x => x.score));
      st.result = { score, words, acc, rot, best }; stop(); $('#cue').textContent = `${score} out of 100 · ${words}`; draw();
    }
  }

  /* ---------- drawing ---------- */
  function loop() { if (!st.on) return; steadyTick(); draw(); stats(); st.raf = requestAnimationFrame(loop); }
  function size() { const d = st.dpr = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); } }
  function draw() {
    size(); const w = cv.width, h = cv.height, d = st.dpr;
    cx.fillStyle = '#f1ecdf'; cx.fillRect(0, 0, w, h);
    if (S.mode === 'steady') return drawSteady(w, h, d);
    // live strip at the top
    const top = Math.min(130 * d, h * 0.22), N = st.raw.length, full = S.scale;
    cx.fillStyle = '#e6dfcd'; cx.fillRect(0, 0, w, top);
    cx.strokeStyle = '#c22'; cx.lineWidth = 1.5 * d; cx.beginPath();
    for (let i = 0; i < N; i++) { const v = st.raw[(st.ri + i) % N], x = i / (N - 1) * w, y = top / 2 - Math.max(-1, Math.min(1, v / full)) * top * 0.46; i ? cx.lineTo(x, y) : cx.moveTo(x, y); }
    cx.stroke();
    cx.fillStyle = 'rgba(0,0,0,.45)'; cx.font = `${11 * d}px system-ui`; cx.textAlign = 'left'; cx.fillText(`live · full scale ${full} mg`, 6 * d, top - 6 * d);
    // the drum: one line per stretch of S.row seconds, newest at the bottom
    const rowH = 26 * d, area = h - top - 8 * d, rows = Math.max(1, Math.floor(area / rowH)), perRow = Math.round(S.row / BIN), nb = st.lo.length;
    const curRow = Math.floor(Math.max(0, nb - 1) / perRow), first = Math.max(0, curRow - rows + 1), lm = 46 * d, cw = w - lm - 8 * d;
    cx.font = `${10 * d}px system-ui`; cx.textAlign = 'right';
    for (let r = first; r <= curRow; r++) {
      const y0 = top + 8 * d + (r - first) * rowH + rowH / 2;
      cx.strokeStyle = 'rgba(0,0,0,.08)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(lm, y0); cx.lineTo(w, y0); cx.stroke();
      cx.fillStyle = 'rgba(0,0,0,.4)'; cx.fillText(label(r * S.row), lm - 6 * d, y0 + 3 * d);
      cx.strokeStyle = ['#1b1b1b', '#1d3fa0', '#a0201d', '#1d7a3a'][r % 4]; cx.lineWidth = 1.2 * d; cx.beginPath();
      for (let b = r * perRow, e = Math.min(nb, (r + 1) * perRow); b < e; b++) {
        const x = lm + (b - r * perRow) / perRow * cw, a = Math.max(-1.6, Math.min(1.6, st.lo[b] / full)), c = Math.max(-1.6, Math.min(1.6, st.hi[b] / full));
        cx.moveTo(x, y0 - c * rowH * 0.45); cx.lineTo(x, y0 - a * rowH * 0.45 + 0.5);
      }
      cx.stroke();
    }
    cx.fillStyle = 'rgba(200,30,20,.8)';
    for (const v of st.events) { const b = Math.floor(v.t / BIN), r = Math.floor(b / perRow); if (r < first) continue; const x = lm + (b - r * perRow) / perRow * cw, y = top + 8 * d + (r - first) * rowH + 2 * d; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x - 4 * d, y - 5 * d); cx.lineTo(x + 4 * d, y - 5 * d); cx.fill(); }
    if (!nb) { cx.fillStyle = 'rgba(0,0,0,.35)'; cx.font = `${15 * d}px system-ui`; cx.textAlign = 'center'; cx.fillText('Press Start, then put the phone down flat', w / 2, top + area / 2); }
  }
  function label(sec) { if (!st.wall0) return Kit.clock(sec); const t = new Date(st.wall0 + sec * 1000); return t.getHours() + ':' + String(t.getMinutes()).padStart(2, '0') + (S.row < 60 ? ':' + String(t.getSeconds()).padStart(2, '0') : ''); }
  function drawSteady(w, h, d) {
    const N = st.raw.length, full = 40; cx.strokeStyle = '#1d3fa0'; cx.lineWidth = 2 * d; cx.beginPath();
    for (let i = 0; i < N; i++) { const v = st.raw[(st.ri + i) % N], x = i / (N - 1) * w, y = h * 0.35 - Math.max(-1, Math.min(1, v / full)) * h * 0.25; i ? cx.lineTo(x, y) : cx.moveTo(x, y); }
    cx.stroke();
    const R = st.result; cx.textAlign = 'center'; cx.fillStyle = '#222';
    if (R && !st.on) {
      cx.font = `700 ${64 * d}px system-ui`; cx.fillText(R.score, w / 2, h * 0.72); cx.font = `${16 * d}px system-ui`; cx.fillText(R.words, w / 2, h * 0.72 + 30 * d);
      cx.fillStyle = 'rgba(0,0,0,.5)'; cx.font = `${13 * d}px system-ui`; cx.fillText(`shake ${R.acc.toFixed(1)} mg · turn ${R.rot.toFixed(2)}°/s · your best ${R.best}`, w / 2, h * 0.72 + 54 * d);
    } else if (!st.on) { cx.fillStyle = 'rgba(0,0,0,.4)'; cx.font = `${15 * d}px system-ui`; cx.fillText('Hold the phone out, then press Start', w / 2, h * 0.7); }
  }
  function stats() {
    $('#sNow').textContent = st.on ? st.now.toFixed(1) + ' mg' : '–'; $('#sPeak').textContent = st.peak ? st.peak.toFixed(0) + ' mg' : '–';
    $('#sTime').textContent = Kit.clock(st.t);
  }

  /* ---------- the log ---------- */
  function logPanel() {
    P.open('Log', b => {
      P.grp(b, 'This session');
      if (!st.events.length) P.note(b, 'No events yet.');
      else { const ul = el('ul', 'evs'); st.events.slice(-40).reverse().forEach(v => ul.appendChild(el('li', '', `<span>${esc(v.kind)}<br><small>${new Date(v.wall).toLocaleTimeString()} · ${v.dur.toFixed(1)} s</small></span><b>${v.peak.toFixed(0)} mg</b>`))); b.appendChild(ul); }
      P.grp(b, 'Overnight');
      const L = data.log.filter(x => x.t > Date.now() - 24 * 3600e3);
      if (!L.length) P.note(b, 'Leave Tremor running on a table, plugged in, and each minute\'s biggest shake and count of events lands here.');
      else {
        const box = el('div', 'bars'), m = Math.max(...L.map(x => x.max), 5); L.slice(-240).forEach(x => { const i = el('i'); i.style.height = (x.max / m * 100) + '%'; i.title = new Date(x.t).toLocaleTimeString() + ' · ' + x.max + ' mg'; box.appendChild(i); }); b.appendChild(box);
        const busy = L.slice().sort((a, c) => c.ev - a.ev || c.max - a.max).slice(0, 3).filter(x => x.ev);
        P.note(b, `${L.length} minutes logged, ${L.reduce((s, x) => s + x.ev, 0)} events.` + (busy.length ? ' Busiest: ' + busy.map(x => new Date(x.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })).join(', ') + '.' : ''));
      }
      const rb = el('div', 'rowbtns'); b.appendChild(rb);
      P.button(rb, 'Download CSV', () => { const rows = ['time,biggest_mg,events'].concat(data.log.map(x => `${new Date(x.t).toISOString()},${x.max},${x.ev}`)); Kit.download(new Blob([rows.join('\n')], { type: 'text/csv' }), 'tremor-' + Kit.stamp() + '.csv'); });
      P.button(rb, 'Clear log', () => { data.log = []; persist(); logPanel(); }, 'ghost');
      if (data.steady.length) { P.grp(b, 'Steady hand'); P.note(b, data.steady.slice(0, 8).map(x => `${Kit.when(x.t)}: <b>${x.score}</b>`).join('<br>')); }
    });
  }

  /* ---------- controls ---------- */
  function modes() {
    const box = $('#modes'); box.innerHTML = '';
    Object.entries(MODES).forEach(([k, m]) => { const b = el('button', 'chip', esc(m[0])); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { if (st.on) stop(); S.mode = k; persist(); st.result = null; $('#cue').textContent = ''; modes(); draw(); }; box.appendChild(b); });
    $('#how').textContent = MODES[S.mode][1];
  }
  $('#btnGo').onclick = () => go(false);
  $('#btnDemo').onclick = () => { if (st.on) stop(); go(true); };
  $('#btnLog').onclick = logPanel;
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'Each drum line covers', 'row', [[15, '15 s'], [30, '30 s'], [60, '1 min'], [300, '5 min']], 'Use 5 minutes for an overnight run.', draw);
    P.opts(b, 'Full scale', 'scale', [[10, '10 mg'], [30, '30 mg'], [100, '100 mg'], [300, '300 mg']], 'mg is a thousandth of gravity. A footstep nearby is about 5 to 30.', draw);
    P.range(b, 'Event trigger', 'ratio', 2, 8, 0.5, v => v + '×', 'How much louder than the recent background a shake must be to count. Lower picks up more.');
    P.range(b, 'Ignore shakes under', 'floor', 1, 20, 1, v => v + ' mg');
    P.note(b, 'Phones sense motion a few dozen to a few hundred times a second and some smooth it, so this sees footsteps, doors and traffic well, but not distant earthquakes. A hard floor works better than a sofa.');
  });
  window.addEventListener('resize', () => draw());
  $('#btnStart').onclick = () => { $('#start').hidden = true; data.seen = 1; persist(); };
  if (data.seen) $('#start').hidden = true;
  modes(); draw(); stats();
  window.__tremor = { st, S, data, sample, go, stop, draw, kind };
})();
