/* Spin: phone spun flat on a table; gyroscope z rate gives speed, its integral gives turns and a room-fixed needle. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { sound: true };
  const store = Kit.store('spin.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { on: false, rate: 0, angle: 0, turns: 0, peak: 0, t0: 0, dur: 0, spinning: false, lastTurn: 0, best: store.data.best || { peak: 0, turns: 0, dur: 0 }, hist: store.data.hist || [], trail: [], demo: null };
  const cv = $('#cv'), g = cv.getContext('2d');
  let ac = null, osc = null, og = null;
  function audio() {
    if (ac) return; ac = new (window.AudioContext || window.webkitAudioContext)();
    osc = ac.createOscillator(); osc.type = 'triangle'; og = ac.createGain(); og.gain.value = 0; const lp = ac.createBiquadFilter(); lp.frequency.value = 2400; osc.connect(lp); lp.connect(og); og.connect(ac.destination); osc.start();
  }
  function tick() { if (!ac || !S.sound) return; const t = ac.currentTime, o = ac.createOscillator(), gg = ac.createGain(); o.frequency.value = 1800; gg.gain.setValueAtTime(.12, t); gg.gain.exponentialRampToValueAtTime(.0001, t + .03); o.connect(gg); gg.connect(ac.destination); o.start(t); o.stop(t + .04); }
  // one gyroscope reading: rate in degrees a second around the axis through the screen
  function feed(rateDeg, dt) {
    st.rate = rateDeg; st.angle += rateDeg * dt;
    const rpm = Math.abs(rateDeg) / 6;
    const now = performance.now();
    if (rpm > 25) { if (!st.spinning) { st.spinning = true; st.t0 = now; st.turns = 0; st.peak = 0; st.base = st.angle; st.lastTurn = 0; } st.peak = Math.max(st.peak, rpm); st.dur = (now - st.t0) / 1000; const t = Math.floor(Math.abs(st.angle - st.base) / 360); if (t > st.lastTurn) { st.lastTurn = t; st.turns = t; tick(); } }
    else if (st.spinning && rpm < 8) { st.spinning = false; finish(); }
    if (og) { const t = ac.currentTime; og.gain.setTargetAtTime(S.sound && rpm > 15 ? Math.min(.18, rpm / 1500) : 0, t, .05); osc.frequency.setTargetAtTime(110 * Math.pow(2, Math.min(4.5, rpm / 120)), t, .05); }
    st.trail.push(rpm); if (st.trail.length > 400) st.trail.shift();
  }
  function finish() {
    if (st.dur < .6 || st.turns < 1) return;
    const r = { t: Date.now(), peak: Math.round(st.peak), turns: st.turns, dur: +st.dur.toFixed(1) }; st.hist.unshift(r); st.hist = st.hist.slice(0, 100);
    const msgs = []; if (r.peak > st.best.peak) { st.best.peak = r.peak; msgs.push('fastest'); } if (r.turns > st.best.turns) { st.best.turns = r.turns; msgs.push('most turns'); } if (r.dur > st.best.dur) { st.best.dur = r.dur; msgs.push('longest'); }
    store.data.best = st.best; store.data.hist = st.hist; persist();
    toast(`${r.turns} turns, top ${r.peak} a minute, ${r.dur} s.` + (msgs.length ? ' New record: ' + msgs.join(', ') + '!' : ''));
  }
  let last = 0;
  function onMotion(e) { const r = e.rotationRate; if (!r || r.alpha == null) return; const now = performance.now(), dt = last ? Math.min(.1, (now - last) / 1000) : (e.interval > 1 ? e.interval / 1000 : e.interval || .016); last = now; feed(r.alpha, dt); }
  async function go() {
    audio(); if (ac.state === 'suspended') ac.resume();
    if (st.on) { st.on = false; removeEventListener('devicemotion', onMotion); $('#btnGo').textContent = 'Ready'; $('#btnGo').classList.remove('on'); return; }
    if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) { try { if (await DeviceMotionEvent.requestPermission() !== 'granted') return toast('Motion access is needed to measure the spin.'); } catch (e) { return toast('Motion access is needed to measure the spin.'); } }
    st.on = true; last = 0; addEventListener('devicemotion', onMotion); $('#btnGo').textContent = 'Stop'; $('#btnGo').classList.add('on');
    Kit.wake(true); toast('Lay it flat and give it a flick.');
    setTimeout(() => { if (st.on && !st.trail.length) toast('No gyroscope readings. This needs a phone or tablet with a gyroscope.'); }, 2500);
  }
  $('#btnGo').onclick = go;
  $('#btnSound').onclick = () => { S.sound = !S.sound; persist(); $('#btnSound').setAttribute('aria-pressed', S.sound); };
  $('#btnSound').setAttribute('aria-pressed', S.sound);
  // a made-up spin: a flick to about 330 turns a minute, slowing with friction and air
  $('#btnDemo2').onclick = () => {
    audio(); if (ac.state === 'suspended') ac.resume(); if (st.demo) return;
    let w = 1980, t = 0; const dt = 1 / 60;
    st.demo = setInterval(() => { t += dt; w -= (70 + w * .32) * dt; if (w < 5) { feed(0, dt); clearInterval(st.demo); st.demo = null; return; } feed(w * (t < .08 ? t / .08 : 1), dt); }, 1000 / 60);
  };
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), R = cv.getBoundingClientRect(); if (cv.width !== Math.round(R.width * d)) { cv.width = R.width * d; cv.height = R.height * d; }
    const W = cv.width, H = cv.height, cx = W / 2, cy = H * .44, rad = Math.min(W, H) * .32, rpm = Math.abs(st.rate) / 6;
    g.clearRect(0, 0, W, H);
    // speed ring
    g.lineWidth = 14 * d; g.strokeStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.stroke();
    const frac = Math.min(1, rpm / 600); g.strokeStyle = `hsl(${280 - frac * 230},90%,65%)`; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); g.stroke();
    // the room-fixed needle: the phone turned by +angle, so the needle turns by −angle on screen
    g.save(); g.translate(cx, cy); g.rotate(-st.angle * Math.PI / 180);
    g.fillStyle = '#ffd25c'; g.beginPath(); g.moveTo(0, -rad * .78); g.lineTo(9 * d, 0); g.lineTo(-9 * d, 0); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.moveTo(0, rad * .55); g.lineTo(7 * d, 0); g.lineTo(-7 * d, 0); g.closePath(); g.fill();
    g.restore(); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 6 * d, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `900 ${46 * d}px system-ui`; g.fillText(Math.round(rpm), cx, cy + rad + 62 * d);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `${13 * d}px system-ui`; g.fillText(st.on || st.demo ? (st.spinning ? 'turns a minute' : 'waiting for a spin') : 'tap Ready, then spin', cx, cy + rad + 84 * d);
    // speed trace
    const tr = st.trail, y0 = H - 10 * d, hh = 50 * d; if (tr.length > 1) { g.strokeStyle = 'rgba(199,125,255,.7)'; g.lineWidth = 2 * d; g.beginPath(); tr.forEach((v, i) => { const x = i / 400 * W, y = y0 - Math.min(1, v / 600) * hh; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }
    $('#sRpm').textContent = Math.round(rpm); $('#sPeak').textContent = Math.round(st.peak); $('#sTurns').textContent = st.turns; $('#sTime').textContent = st.dur.toFixed(1) + ' s';
    requestAnimationFrame(draw);
  }
  $('#btnBest').onclick = () => P.open('Records', b => {
    P.note(b, `Fastest: ${st.best.peak} turns a minute. Most turns: ${st.best.turns}. Longest: ${st.best.dur} s.`);
    const ul = el('ul', 'list'); st.hist.slice(0, 30).forEach(r => { const li = el('li'); li.innerHTML = `<div>${r.turns} turns · top ${r.peak} a minute<small>${Kit.when(r.t)} · ${r.dur} s</small></div>`; ul.appendChild(li); }); b.appendChild(ul);
    P.button(b, 'Clear records', () => { st.best = { peak: 0, turns: 0, dur: 0 }; st.hist = []; store.data.best = st.best; store.data.hist = []; persist(); P.close(); });
  });
  $('#btnSet').onclick = () => P.open('Spin', b => {
    P.toggle(b, 'Sound', 'sound', 'A note that rises with speed and a tick on every turn.', v => $('#btnSound').setAttribute('aria-pressed', v));
    P.grp(b, 'How it works'); P.note(b, 'The gyroscope reports how fast the phone turns around the axis through its screen, many times a second. Adding those readings up gives the angle turned, so Spin can count turns and draw the needle turned back by the same amount, which keeps it pointing at one spot in the room.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  requestAnimationFrame(draw);
  window.__spin = { st, feed };
})();
