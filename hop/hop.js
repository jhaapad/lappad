/* Hop: free fall reads as near-zero acceleration. The time between take-off and landing (threshold crossings,
   interpolated between samples) gives jump height h = g·t²/8. Jump rope mode counts flights and their rate. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'jump', who: 'Me', units: 'cm', thr: 0.45, beep: true };
  const store = Kit.store('hop.v1', D), S = store.set, persist = () => store.save();
  if (!store.data.jumps) store.data.jumps = [];
  const P = Kit.panel(S, persist);
  const st = { on: false, demo: null, buf: [], air: false, up: 0, jumps: [], runStart: 0, best: 0, last: 0, raf: 0, gotData: false };
  const G = 9.81;
  const fmt = cm => S.units === 'in' ? (cm / 2.54).toFixed(1) + '″' : cm.toFixed(1);

  /* ---------- motion ---------- */
  function sample(t, a) {
    const prev = st.buf[st.buf.length - 1]; st.buf.push({ t, a }); if (st.buf.length > 600) st.buf.shift();
    if (!prev) return;
    // an abrupt step jumps the threshold within one sample gap, so its true moment is anywhere in that gap: use the middle
    const T = S.thr, cross = () => Math.abs(a - prev.a) > 1.2 ? (prev.t + t) / 2 : prev.t + (t - prev.t) * (T - prev.a) / (a - prev.a);
    if (!st.air && prev.a >= T && a < T) { st.air = true; st.up = cross(); }
    else if (st.air && prev.a < T && a >= T) {
      st.air = false; const air = (cross() - st.up) / 1000;
      if (air > 0.1 && air < 1.3) land(air);
    } else if (st.air && t - st.up > 1500) st.air = false;
  }
  function land(air) {
    const h = G * air * air / 8 * 100, now = Date.now();
    if (S.mode === 'rope') {
      if (!st.jumps.length || now - st.jumps[st.jumps.length - 1].t > 1500) st.runStart = now;
      st.jumps.push({ t: now, air, h }); st.run = st.jumps.filter(j => j.t >= st.runStart).length; st.bestRun = Math.max(st.bestRun || 0, st.run);
    } else {
      st.jumps.push({ t: now, air, h }); store.data.jumps.push({ t: now, who: S.who, h: +h.toFixed(1), air: +air.toFixed(3) }); if (store.data.jumps.length > 1000) store.data.jumps.shift(); persist();
      if (S.beep) chirp(Math.min(1, h / 60));
      if (navigator.vibrate) navigator.vibrate(40);
    }
    st.last = h; st.best = Math.max(st.best, h); show();
  }
  function onMotion(e) {
    const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
    st.gotData = true; sample(e.timeStamp || performance.now(), Math.hypot(g.x, g.y, g.z) / G);
  }
  async function start() {
    if (st.on) return stop();
    if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) {
      try { if ((await DeviceMotionEvent.requestPermission()) !== 'granted') return toast('Motion access was refused. Allow it in Settings, or try the demo.', 4500); } catch (e) { return toast('Motion access is needed. Try the demo.'); }
    }
    begin(); addEventListener('devicemotion', onMotion);
    setTimeout(() => { if (st.on && !st.demo && !st.gotData) { toast('This device does not report motion. Here is the demo instead.', 4500); stop(); demo(); } }, 2500);
  }
  function begin() { st.on = true; st.jumps = []; st.best = 0; st.last = 0; st.buf = []; st.run = 0; st.bestRun = 0; $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on'); Kit.wake(true); show(); loop(); }
  function stop() { st.on = false; removeEventListener('devicemotion', onMotion); if (st.demo) { clearInterval(st.demo); st.demo = null; } cancelAnimationFrame(st.raf); $('#btnGo').textContent = 'Start'; $('#btnGo').classList.remove('on'); Kit.wake(false); show(); }
  function demo() {
    if (st.on) stop(); begin();
    // simulated chest-held phone: a dip, a push, flight, a landing spike
    const plan = S.mode === 'rope' ? [...Array(40)].map((_, i) => ({ at: 1 + i * .42, air: .22 + Math.random() * .04 })) : [0.48, 0.55, 0.43, 0.6].map((air, i) => ({ at: 1.5 + i * 2.6, air }));
    const t0 = performance.now();
    st.demo = setInterval(() => {
      const t = (performance.now() - t0) / 1000; let a = 1 + (Math.random() - .5) * .06;
      for (const j of plan) {
        const s = t - j.at; if (s < -.35 || s >= j.air + .2) continue;
        if (s > -.35 && s < -.15) a = .6 + Math.random() * .05; else if (s >= -.15 && s < 0) a = 1.9; else if (s >= 0 && s < j.air) a = .05 + Math.random() * .05; else if (s >= j.air && s < j.air + .06) a = 3.2; else if (s >= j.air + .06 && s < j.air + .2) a = 1.4;
        break;
      }
      sample(performance.now(), a);
      if (t > plan[plan.length - 1].at + 2) { clearInterval(st.demo); st.demo = null; }
    }, 16);
    toast(S.mode === 'rope' ? 'A pretend jump rope session.' : 'Four pretend jumps, from a phone held to the chest.');
  }
  let ac = null;
  function chirp(k) { try { ac = ac || new AudioContext(); const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.frequency.setValueAtTime(400 + k * 600, t); o.frequency.exponentialRampToValueAtTime(800 + k * 900, t + .12); g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.001, t + .2); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + .22); } catch (e) {} }

  /* ---------- screen ---------- */
  function show() {
    const rope = S.mode === 'rope';
    if (rope) {
      const n = st.jumps.length, mins = n > 1 ? (st.jumps[n - 1].t - st.jumps[0].t) / 60000 : 0, rate = mins > 0 ? Math.round((n - 1) / mins) : 0;
      $('#bigN').textContent = n; $('#bigL').textContent = st.on ? (n ? 'skips' : 'Start skipping, phone in a tight pocket') : n ? 'skips' : 'Phone in a tight pocket or held to your chest';
      $('#s1').textContent = rate || '–'; $('#l1').textContent = 'a minute'; $('#s2').textContent = st.run || 0; $('#l2').textContent = 'this run';
      $('#s3').textContent = st.bestRun || 0; $('#l3').textContent = 'longest run'; $('#s4').textContent = n ? Math.round(st.jumps.reduce((a, j) => a + j.air, 0) / n * 1000) : '–'; $('#l4').textContent = 'ms in the air';
    } else {
      $('#bigN').textContent = st.last ? fmt(st.last) : '–'; $('#bigL').textContent = st.last ? (S.units === 'in' ? 'inches' : 'cm') + ' · ' + tier(st.last) : st.on ? 'Jump straight up!' : 'Hold the phone flat against your chest';
      const j = st.jumps[st.jumps.length - 1];
      $('#s1').textContent = st.last ? fmt(st.last) : '–'; $('#l1').textContent = 'last jump'; $('#s2').textContent = j ? Math.round(j.air * 1000) + ' ms' : '–'; $('#l2').textContent = 'air time';
      $('#s3').textContent = st.best ? fmt(st.best) : '–'; $('#l3').textContent = 'best now'; $('#s4').textContent = st.jumps.length; $('#l4').textContent = 'jumps';
    }
    $('#btnWho').textContent = 'Jumper: ' + S.who;
  }
  const tier = h => h > 70 ? 'pro basketball territory' : h > 55 ? 'very springy' : h > 40 ? 'strong jump' : h > 25 ? 'a solid hop' : 'warming up';
  const cv = $('#cv'), g = cv.getContext('2d');
  function loop() {
    const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); if (cv.width !== Math.round(r.width * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
    const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    const now = performance.now(), span = 4000, y = a => H - 8 * d - Math.min(3.5, a) / 3.5 * (H - 16 * d);
    g.strokeStyle = 'rgba(255,255,255,.15)'; [0, 1, 2, 3].forEach(a => { g.beginPath(); g.moveTo(0, y(a)); g.lineTo(W, y(a)); g.stroke(); });
    g.strokeStyle = 'rgba(255,159,67,.6)'; g.setLineDash([5 * d, 5 * d]); g.beginPath(); g.moveTo(0, y(S.thr)); g.lineTo(W, y(S.thr)); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#a3ff6f'; g.lineWidth = 2 * d; g.beginPath();
    st.buf.forEach((s, i) => { const x = W - (now - s.t) / span * W; if (x < 0) return; i ? g.lineTo(x, y(s.a)) : g.moveTo(x, y(s.a)); }); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.4)'; g.font = `${10 * d}px system-ui`; g.fillText('1 g', 4 * d, y(1) - 3 * d); g.fillText('weightless', 4 * d, y(0) - 3 * d);
    if (st.on) st.raf = requestAnimationFrame(loop);
  }
  addEventListener('resize', loop);

  /* ---------- people and history ---------- */
  $('#btnWho').onclick = () => P.open('Who is jumping?', b => {
    const names = [...new Set(store.data.jumps.map(j => j.who).concat([S.who, 'Me']))];
    const o = el('div', 'set'); o.innerHTML = '<div class="lab"><span>Pick a name</span></div>'; const opts = el('div', 'opts'); names.forEach(n => { const x = el('button', n === S.who ? 'on' : '', esc(n)); x.onclick = () => { S.who = n; persist(); show(); P.close(); }; opts.appendChild(x); }); o.appendChild(opts); b.appendChild(o);
    const s = el('div', 'set'); s.innerHTML = '<div class="lab"><span>Or a new jumper</span></div>'; const i = el('input'); i.type = 'text'; i.maxLength = 20; s.appendChild(i); b.appendChild(s);
    P.button(b, 'Use this name', () => { if (i.value.trim()) { S.who = i.value.trim(); persist(); show(); P.close(); } }, 'go small');
  });
  $('#btnHist').onclick = () => P.open('Best jumps', b => {
    const by = {}; store.data.jumps.forEach(j => { (by[j.who] = by[j.who] || []).push(j); });
    const names = Object.keys(by).sort((a, c) => Math.max(...by[c].map(j => j.h)) - Math.max(...by[a].map(j => j.h)));
    if (!names.length) { P.note(b, 'No jumps saved yet. Jump rope sessions are not saved.'); return; }
    const ul = el('ul', 'list'); b.appendChild(ul);
    names.forEach((n, i) => { const L = by[n], best = L.reduce((a, j) => j.h > a.h ? j : a), avg = L.reduce((a, j) => a + j.h, 0) / L.length; const li = el('li'); li.innerHTML = `<b>${i + 1}</b><div>${esc(n)}: ${fmt(best.h)} ${S.units === 'in' ? 'in' : 'cm'}<small>${L.length} jumps · average ${fmt(avg)} · best on ${Kit.when(best.t)}</small></div>`; ul.appendChild(li); });
    P.button(b, 'Save CSV', () => Kit.download(new Blob([['time,jumper,height_cm,air_s', ...store.data.jumps.map(j => `${new Date(j.t).toISOString()},${j.who.replace(/,/g, ' ')},${j.h},${j.air}`)].join('\n')], { type: 'text/csv' }), 'hop.csv'));
    P.button(b, 'Clear history', () => { if (confirm('Delete every saved jump?')) { store.data.jumps = []; persist(); P.close(); } });
  });
  function modes() {
    const m = $('#modes'); m.innerHTML = '';
    [['jump', 'High jump'], ['rope', 'Jump rope']].forEach(([k, t]) => { const b = el('button', 'chip', t); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { if (st.on) stop(); S.mode = k; persist(); modes(); st.jumps = []; show(); }; m.appendChild(b); });
  }
  $('#btnSet').onclick = () => P.open('Hop', b => {
    P.opts(b, 'Units', 'units', [['cm', 'cm'], ['in', 'inches']], '', show);
    P.toggle(b, 'Chirp on landing', 'beep');
    P.range(b, 'Weightless below', 'thr', .25, .7, .05, v => v.toFixed(2) + ' g', 'Where the trace must dip to count as in the air (the dashed line).');
    P.note(b, 'Why it works: a body in the air rises and falls for the same time, so the height is g × t² ÷ 8. Bending your knees in the air, or landing on your toes later than you took off, makes it read high; keep your legs straight until you land. Phones report motion about 60 times a second, so expect about ±2 cm.');
  });
  $('#btnGo').onclick = start; $('#btnDemo').onclick = demo;
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  modes(); show(); loop();
  window.__hop = { S, st, sample, demo, stop, show };
})();
