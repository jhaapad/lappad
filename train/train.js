/* Window seat: a procedural train journey. The world is laid out along the track by a seeded generator,
   drawn in parallax layers, and every sound is synthesised from the train's speed and surroundings. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { line: 'express', mins: 30, sky: 'now', announce: true, fade: true, rain: false, vWheels: 1, vHum: .8, vWind: .7, vRain: .8, vEvents: .9, vol: .8 };
  const store = Kit.store('train.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const LINES = {
    express: { name: 'Plains express', note: 'Fast, flat, fields and towns', cruise: 110, stopEvery: 9, hills: .25, trees: .5, houses: .5, water: 0, tunnels: .02, bridges: .1, cross: .18, pass: .14, palette: ['#5a7d48', '#7a9a52'], mtn: .15 },
    hill: { name: 'Hill line', note: 'Slow climbs, tunnels, viaducts', cruise: 45, stopEvery: 12, hills: 1, trees: .9, houses: .2, water: 0, tunnels: .2, bridges: .25, cross: .04, pass: .04, palette: ['#2f5d3a', '#3f7346'], mtn: 1 },
    coast: { name: 'Coast line', note: 'The sea on one side, the whole way', cruise: 80, stopEvery: 10, hills: .2, trees: .35, houses: .35, water: 1, tunnels: .06, bridges: .12, cross: .08, pass: .07, palette: ['#c9b27a', '#7da35a'], mtn: .3 },
    night: { name: 'Night sleeper', note: 'Dark country, little lights, long gaps', cruise: 95, stopEvery: 22, hills: .4, trees: .5, houses: .25, water: 0, tunnels: .05, bridges: .1, cross: .1, pass: .1, palette: ['#3a5236', '#4b6a40'], mtn: .3, night: true },
    city: { name: 'City suburban', note: 'Short hops between busy stations', cruise: 65, stopEvery: 3.2, hills: .05, trees: .2, houses: 1, water: 0, tunnels: .1, bridges: .15, cross: .05, pass: .3, palette: ['#4d5a4d', '#5b6a55'], mtn: 0, city: true }
  };
  const L = () => LINES[S.line] || LINES.express;

  /* ---------- seeded randomness along the track ---------- */
  const hash = n => { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const noise1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
  const fbm = (x, o) => { let s = 0, a = .5, f = 1; for (let k = 0; k < (o || 4); k++) { s += a * noise1(x * f + k * 17.3); f *= 2; a *= .5; } return s; };
  const SYL = ['al', 'ber', 'cor', 'dal', 'en', 'fen', 'gar', 'hol', 'is', 'kel', 'lin', 'mar', 'nor', 'or', 'pel', 'quin', 'ros', 'sel', 'tor', 'ul', 'val', 'wen', 'yar', 'zen', 'ash', 'brook', 'ford', 'mere', 'wick', 'stone', 'vale', 'thorn'];
  const SUF = ['', '', ' Junction', ' Road', ' Halt', ' Central', ' Town', ' Cross'];
  function stationName(k) { const a = SYL[Math.floor(hash(k * 3.1) * SYL.length)], b = SYL[Math.floor(hash(k * 7.7) * SYL.length)], s = SUF[Math.floor(hash(k * 1.9) * SUF.length)]; const n = (a + b).replace(/^./, c => c.toUpperCase()); return n + s; }

  /* ---------- the journey ---------- */
  const st = { on: false, x: 0, v: 0, t: 0, phase: 'idle', dwell: 0, stops: [], stopI: 0, events: [], last: 0, arrived: false, rainDrops: [], idleT: 0, horn: 0, fade: 1, trip: 0, seed: 1 };
  function plan() {
    const l = L(), km = Math.max(3, l.cruise * .78 * S.mins / 60); st.trip = km * 1000;
    const n = Math.max(1, Math.round(km / l.stopEvery)); st.stops = [];
    for (let i = 1; i <= n; i++) st.stops.push({ x: st.trip * i / n, name: stationName(st.seed * 100 + i), dwell: i === n ? 0 : 18 + hash(i * 9.3 + st.seed) * 22 });
    st.stopI = 0; st.x = 0; st.v = 0; st.t = 0; st.phase = 'dwell'; st.dwell = 6; st.arrived = false; st.fade = 1;
    // features along the line: tunnels, bridges, level crossings, passing trains
    st.events = []; let x = 1500;
    while (x < st.trip - 800) {
      const r = hash(x * .013 + st.seed * 7), near = st.stops.some(s => Math.abs(s.x - x) < 900) || x < 900;
      if (!near) {
        if (r < l.tunnels) st.events.push({ k: 'tunnel', a: x, b: x + 250 + hash(x) * 900 });
        else if (r < l.tunnels + l.bridges) st.events.push({ k: 'bridge', a: x, b: x + 80 + hash(x + 1) * 260 });
        else if (r < l.tunnels + l.bridges + l.cross) st.events.push({ k: 'cross', a: x, b: x + 14 });
        else if (r < l.tunnels + l.bridges + l.cross + l.pass) st.events.push({ k: 'pass', a: x, b: x + 1, len: 200 + hash(x + 2) * 300, done: false });
      }
      x += 500 + hash(x * .7) * 1100;
      const last = st.events[st.events.length - 1]; if (last && last.b > x) x = last.b + 300;
    }
  }
  const evAt = (k, x) => st.events.find(e => e.k === k && x >= e.a && x <= e.b);
  function update(dt) {
    const l = L(), s = st.stops[st.stopI];
    if (st.phase === 'dwell') { st.v = Math.max(0, st.v - 3 * dt); st.dwell -= dt; if (st.dwell <= 0 && !st.arrived) { st.phase = 'run'; announce('depart'); } }
    else if (st.phase === 'run' && s) {
      const toGo = s.x - st.x, cruise = l.cruise / 3.6 * (.85 + .3 * fbm(st.x / 4000 + 3, 2)) * (evAt('bridge', st.x) && S.line === 'hill' ? .7 : 1);
      const brakeD = st.v * st.v / (2 * .55) + 30;
      if (toGo < brakeD) { const want = Math.sqrt(Math.max(0, 2 * .55 * (toGo - 4))); st.v = Math.max(0, Math.min(st.v, want)); if (!s.told && toGo < brakeD + 400) { s.told = true; announce('next', s); } if (toGo < 3 || (st.v < .3 && toGo < 30)) { st.x = s.x; st.v = 0; arrive(s); } }
      else st.v += Math.max(-.6, Math.min(.35, cruise - st.v)) * dt;
      if (!s.told && toGo < 2500 + st.v * 20) { s.told = true; announce('next', s); }
    }
    st.x += st.v * dt; st.t += dt;
    st.events.forEach(e => { if (e.k === 'pass' && !e.done && st.x > e.a) { e.done = true; Snd.passing(); } if (e.k === 'cross' && !e.rang && st.x > e.a - 600) { e.rang = true; Snd.bell(e); if (hash(e.a) < .7) setTimeout(() => Snd.horn(.8), 600); } if (e.k === 'tunnel' && !e.honk && st.x > e.a - 250) { e.honk = true; Snd.horn(1); } });
    if (st.arrived && S.fade) st.fade = Math.max(0, st.fade - dt / 40);
  }
  function arrive(s) {
    st.phase = 'dwell'; st.dwell = s.dwell; st.stopI++; Snd.squeal();
    if (st.stopI >= st.stops.length) { st.arrived = true; announce('arrive', s); Kit.wake(false); } else announce('at', s);
  }
  function announce(kind, s) {
    const l = L(); let txt = '';
    if (kind === 'next') txt = s === st.stops[st.stops.length - 1] ? `We will shortly arrive at ${s.name}, where this train terminates.` : `The next station is ${s.name}.`;
    if (kind === 'at') txt = `This is ${s.name}.`;
    if (kind === 'arrive') txt = `We have arrived at ${s.name}. Thank you for travelling with us.`;
    if (kind === 'depart') { Snd.horn(.7); return; }
    Snd.chime(); board(); if (!S.announce || !window.speechSynthesis || !txt) return;
    setTimeout(() => { try { const u = new SpeechSynthesisUtterance(txt); u.rate = .92; u.pitch = 1; u.volume = Math.min(1, S.vol * S.vEvents * st.fade); speechSynthesis.speak(u); } catch (e) { } }, 1300);
  }
  function board() {
    const s = st.stops[st.stopI]; $('#bNext').textContent = st.arrived ? 'ARRIVED · ' + st.stops[st.stops.length - 1].name.toUpperCase() : st.phase === 'dwell' && st.stopI > 0 ? 'NOW AT ' + st.stops[st.stopI - 1].name.toUpperCase() : s ? 'NEXT · ' + s.name.toUpperCase() : '';
  }

  /* ---------- sound ---------- */
  const Snd = (function () {
    let ac, master, bus, nW, nB, rum, rumF, rumG, wind, windF, windG, hum, humG, rain, rainG, rev, revG, dryG, built = false;
    function buf(kind) { const b = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (kind === 'b') { l = (l + .02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; } return b; }
    function loop(b) { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s; }
    function impulse(sec) { const b = ac.createBuffer(2, ac.sampleRate * sec, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); } return b; }
    function build() {
      if (built) return; built = true; ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = S.vol; master.connect(ac.destination);
      bus = ac.createGain(); dryG = ac.createGain(); revG = ac.createGain(); revG.gain.value = 0; rev = ac.createConvolver(); rev.buffer = impulse(2.2);
      bus.connect(dryG); dryG.connect(master); bus.connect(rev); rev.connect(revG); revG.connect(master);
      nW = buf('w'); nB = buf('b');
      rum = loop(nB); rumF = ac.createBiquadFilter(); rumF.type = 'lowpass'; rumF.frequency.value = 120; rumG = ac.createGain(); rumG.gain.value = 0; rum.connect(rumF); rumF.connect(rumG); rumG.connect(bus);
      wind = loop(nW); windF = ac.createBiquadFilter(); windF.type = 'bandpass'; windF.Q.value = .6; windG = ac.createGain(); windG.gain.value = 0; wind.connect(windF); windF.connect(windG); windG.connect(bus);
      hum = []; humG = ac.createGain(); humG.gain.value = 0; const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 260; humG.connect(hf); hf.connect(bus);
      [1, 1.5, 2.01].forEach(m => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40 * m; o.connect(humG); o.start(); hum.push([o, m]); });
      rain = loop(nW); const rf = ac.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 2500; rainG = ac.createGain(); rainG.gain.value = 0; rain.connect(rf); rf.connect(rainG); rainG.connect(master);
    }
    function burst(t, f, q, gain, dur, dest) { const s = ac.createBufferSource(); s.buffer = nW; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(bp); bp.connect(g); g.connect(dest || bus); s.start(t, Math.random() * 2); s.stop(t + dur + .02); }
    function thump(t, gain) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(48, t + .08); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + .12); o.connect(g); g.connect(bus); o.start(t); o.stop(t + .14); }
    // one wheel crossing one rail joint
    function clack(t, a, bridge) { const k = S.vWheels * a; thump(t, .55 * k); burst(t, bridge ? 2600 : 1500, bridge ? 6 : 2.2, .5 * k, bridge ? .16 : .07); if (bridge) burst(t, 900, 12, .25 * k, .3); }
    let nextJoint = 0;
    const JOINT = 18, AXLE = 2.6, BOGIE = 16.5;
    function frame() {
      if (!built) return; const t = ac.currentTime, v = st.v, kmh = v * 3.6, tunnel = !!evAt('tunnel', st.x), bridge = !!evAt('bridge', st.x), f = st.fade;
      master.gain.setTargetAtTime(S.vol * f, t, .3);
      rumF.frequency.setTargetAtTime(80 + kmh * 2.2 + (tunnel ? 120 : 0), t, .2);
      rumG.gain.setTargetAtTime(S.vHum * Math.min(1, kmh / 70) * (tunnel ? 1.8 : 1) * .55, t, .3);
      windF.frequency.setTargetAtTime(300 + kmh * 9, t, .3); windG.gain.setTargetAtTime(S.vWind * Math.pow(Math.min(1, kmh / 120), 2) * (tunnel ? 1.6 : 1) * .35, t, .3);
      hum.forEach(([o, m]) => o.frequency.setTargetAtTime((34 + kmh * .55) * m, t, .3)); humG.gain.setTargetAtTime(S.vHum * (.02 + Math.min(.05, kmh / 2400)), t, .3);
      rainG.gain.setTargetAtTime(S.rain && !tunnel ? S.vRain * (.035 + Math.min(.05, kmh / 3000)) : 0, t, .4);
      revG.gain.setTargetAtTime(tunnel ? .55 : .06, t, .25); dryG.gain.setTargetAtTime(tunnel ? .8 : 1, t, .25);
      // schedule the joints that will pass under us in the next half second
      if (v > .6) {
        if (nextJoint < st.x) nextJoint = Math.ceil(st.x / JOINT) * JOINT;
        while ((nextJoint - st.x) / v < .5) {
          const base = t + (nextJoint - st.x) / v, a = .55 + .35 * hash(nextJoint * .37);
          [0, AXLE, BOGIE, BOGIE + AXLE].forEach((off, i) => { const tt = base + off / v; if (tt > t) clack(tt, a * (i < 2 ? 1 : .7), bridge); });
          nextJoint += JOINT;
        }
      } else nextJoint = 0;
      if (S.rain && Math.random() < .05) burst(t + Math.random() * .2, 5000 + Math.random() * 3000, 3, .04 * S.vRain, .02, master);
    }
    function horn(k) { if (!built) return; const t = ac.currentTime + .05, dur = .9 + Math.random() * .8; const g = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.09 * S.vEvents * (k || 1), t + .08); g.gain.setValueAtTime(.09 * S.vEvents * (k || 1), t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .25); lp.connect(g); g.connect(bus); [311, 370, 466].forEach(f => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(t); o.stop(t + dur + .3); }); }
    function bell(e) { if (!built) return; const t0 = ac.currentTime; for (let i = 0; i < 16; i++) { const t = t0 + i * .5, x = st.x + st.v * i * .5, dist = Math.abs(e.a - x) + 20, gain = Math.min(.12, 3 / dist) * S.vEvents; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 1250; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + .45); o.connect(g); g.connect(master); o.start(t); o.stop(t + .5); } }
    function passing() { if (!built) return; const t = ac.currentTime, dur = 2.5 + Math.random() * 2; const s = ac.createBufferSource(); s.buffer = nB; const bp = ac.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.setValueAtTime(400, t); bp.frequency.linearRampToValueAtTime(2200, t + .25); bp.frequency.linearRampToValueAtTime(700, t + dur); const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.4 * S.vEvents, t + .2); g.gain.setValueAtTime(1.4 * S.vEvents, t + dur - .5); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(bp); bp.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + .1);
      for (let i = 0; i < dur * 9; i++) clack(t + .2 + i / 9 + Math.random() * .03, .6, false);
      const hg = ac.createGain(); hg.gain.setValueAtTime(0, t); hg.gain.linearRampToValueAtTime(.07 * S.vEvents, t + .1); hg.gain.linearRampToValueAtTime(0, t + 1.6); hg.connect(bus); [349, 415].forEach(f => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.12, t); o.frequency.setValueAtTime(f * 1.12, t + .5); o.frequency.exponentialRampToValueAtTime(f * .9, t + .9); o.connect(hg); o.start(t); o.stop(t + 1.7); }); }
    function squeal() { if (!built) return; const t = ac.currentTime - 2.2; const o = ac.createOscillator(), g = ac.createGain(), m = ac.createOscillator(), mg = ac.createGain(); o.frequency.value = 3100; m.frequency.value = 7; mg.gain.value = 40; m.connect(mg); mg.connect(o.frequency); g.gain.setValueAtTime(0, ac.currentTime); g.gain.linearRampToValueAtTime(.025 * S.vEvents, ac.currentTime + .3); g.gain.linearRampToValueAtTime(0, ac.currentTime + 1.8); o.connect(g); g.connect(bus); o.start(); m.start(); o.stop(ac.currentTime + 2); m.stop(ac.currentTime + 2); burst(ac.currentTime + 1.6, 300, 1, .3 * S.vEvents, .6); }
    function chime() { if (!built) return; const t = ac.currentTime + .1; [[659, 0], [523, .45], [392, .9]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.08 * S.vEvents, t + d); g.gain.exponentialRampToValueAtTime(.0001, t + d + 1.2); o.connect(g); g.connect(master); o.start(t + d); o.stop(t + d + 1.3); }); }
    return { build, frame, horn, bell, passing, squeal, chime, resume() { if (ac && ac.state === 'suspended') ac.resume(); }, get ac() { return ac; } };
  })();

  /* ---------- drawing ---------- */
  const cv = $('#cv'), g = cv.getContext('2d');
  function skyHour() { if (L().night) return 23; if (S.sky === 'now') { const d = new Date(); return d.getHours() + d.getMinutes() / 60; } return { dawn: 6.2, day: 12, dusk: 18.3, night: 22.5 }[S.sky]; }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  function skyCols(h) {
    const K = [[0, [8, 10, 22], [14, 18, 34]], [5, [10, 14, 30], [30, 26, 48]], [6.3, [70, 90, 150], [250, 160, 110]], [8, [110, 160, 220], [190, 215, 235]], [16.5, [100, 150, 215], [200, 220, 235]], [18.2, [70, 80, 140], [250, 140, 90]], [19.3, [20, 24, 50], [60, 40, 70]], [24, [8, 10, 22], [14, 18, 34]]];
    for (let i = 0; i < K.length - 1; i++) if (h >= K[i][0] && h <= K[i + 1][0]) { const t = (h - K[i][0]) / (K[i + 1][0] - K[i][0]); return [mix(K[i][1], K[i + 1][1], t), mix(K[i][2], K[i + 1][2], t)]; }
    return [K[0][1], K[0][2]];
  }
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), R = cv.getBoundingClientRect(); if (cv.width !== Math.round(R.width * d) || cv.height !== Math.round(R.height * d)) { cv.width = Math.round(R.width * d); cv.height = Math.round(R.height * d); }
    const W = cv.width, H = cv.height, l = L(), h = skyHour(), dark = h < 5.8 || h > 19.2, dusk = (h > 17.5 && h <= 19.2) || (h >= 5.8 && h < 7.2);
    const ppm = Math.max(W, H * 1.2) / 90; // pixels per metre at the nearest layer
    const tunnel = evAt('tunnel', st.x + W / ppm * .5 * .25), x = st.x;
    const [top, hor] = skyCols(h); const sg = g.createLinearGradient(0, 0, 0, H * .62); sg.addColorStop(0, rgb(top)); sg.addColorStop(1, rgb(hor)); g.fillStyle = sg; g.fillRect(0, 0, W, H);
    const shade = dark ? .28 : dusk ? .65 : 1;
    if (dark) { for (let i = 0; i < 140; i++) { const sx = (hash(i * 3.3) * W * 1.3 - x * ppm * .0006) % (W * 1.3), sy = hash(i * 7.1) * H * .45; g.fillStyle = `rgba(255,255,255,${.3 + .6 * hash(i)})`; g.fillRect((sx + W * 1.3) % (W * 1.3), sy, 1.4 * d, 1.4 * d); } g.fillStyle = '#f2efe0'; g.beginPath(); g.arc(W * .78, H * .16, 14 * d, 0, 7); g.fill(); }
    else { const sy = H * (.62 - .5 * Math.sin(Math.max(0, Math.min(1, (h - 6) / 12)) * Math.PI)); g.fillStyle = dusk ? 'rgba(255,170,90,.9)' : 'rgba(255,248,220,.95)'; g.beginPath(); g.arc(W * .7, sy, 22 * d, 0, 7); g.fill(); }
    // clouds
    for (let i = 0; i < 6; i++) { const cx = ((hash(i * 5.5) * W * 2 - x * ppm * .004 * (1 + i * .15)) % (W * 2) + W * 2) % (W * 2) - W * .4, cy = H * (.08 + hash(i * 2.2) * .22); g.fillStyle = dark ? 'rgba(80,90,120,.12)' : `rgba(255,255,255,${S.rain ? .25 : .55})`; for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(cx + k * 26 * d, cy + Math.sin(k * 2) * 6 * d, 34 * d, 14 * d, 0, 0, 7); g.fill(); } }
    if (S.rain) { g.fillStyle = 'rgba(120,130,150,.35)'; g.fillRect(0, 0, W, H * .62); }
    const horizon = H * .58;
    // far mountains
    const band = (par, base, amp, freq, col, oct) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, H); for (let px = 0; px <= W + 8; px += 6 * d) { const wx = (px / ppm + x * par) * freq; g.lineTo(px, base - amp * fbm(wx, oct)); } g.lineTo(W, H); g.fill(); };
    const tint = (c, k) => `rgb(${c.map(v => Math.round(v * k)).join(',')})`;
    if (l.mtn) band(.015, horizon, H * .32 * l.mtn, .004, tint(mix(hor, [70, 90, 110], .6), shade), 5);
    band(.04, horizon + 4 * d, H * .12 * (.4 + l.hills), .02, tint(mix(hor, [60, 90, 80], .55), shade * .9), 4);
    // the sea, or fields
    if (l.water) { const sgr = g.createLinearGradient(0, horizon, 0, H); sgr.addColorStop(0, tint([90, 140, 170], shade)); sgr.addColorStop(1, tint([30, 70, 100], shade)); g.fillStyle = sgr; g.fillRect(0, horizon + 2 * d, W, H); for (let i = 0; i < 40; i++) { const wx = ((hash(i) * W * 3 - x * ppm * .08) % (W * 3) + W * 3) % (W * 3), wy = horizon + 8 * d + hash(i * 3) * H * .3; g.fillStyle = `rgba(255,255,255,${.15 * shade})`; g.fillRect(wx, wy, 18 * d, 1.5 * d); } for (let i = 0; i < 3; i++) { const bx = ((hash(i * 11) * W * 4 - x * ppm * .05) % (W * 4) + W * 4) % (W * 4), by = horizon + 10 * d + i * 9 * d; g.fillStyle = tint([230, 230, 230], shade); g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + 18 * d, by); g.lineTo(bx + 14 * d, by + 5 * d); g.lineTo(bx + 4 * d, by + 5 * d); g.fill(); g.fillRect(bx + 8 * d, by - 14 * d, 1.5 * d, 14 * d); } }
    else { g.fillStyle = tint(hexRgb(l.palette[0]), shade); g.fillRect(0, horizon + 2 * d, W, H); }
    // mid layer: trees, houses, fields lines
    const mid = .18, groundY = horizon + H * .08;
    if (!l.water) { g.strokeStyle = tint(hexRgb(l.palette[1]), shade); g.lineWidth = 2 * d; for (let i = 0; i < 9; i++) { const yy = groundY + i * i * 2.2 * d; g.globalAlpha = .35; g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); } g.globalAlpha = 1; }
    const span = W / ppm / mid, x0 = x * mid; // metres of mid layer visible
    for (let m = Math.floor((x - 60) / 12) * 12; m < x + span + 60; m += 12) {
      const r = hash(m * .91), px = (m - x) * ppm * mid + W * .02, k = hash(m * 2.3);
      if (r < l.trees * .6) { const s = (.6 + k * .8) * d * (l.city ? .7 : 1); g.fillStyle = tint([30, 60, 35], shade); g.fillRect(px - 2 * s, groundY - 16 * s, 4 * s, 16 * s); g.beginPath(); g.ellipse(px, groundY - 26 * s, 13 * s, 16 * s, 0, 0, 7); g.fill(); }
      else if (r < l.trees * .6 + l.houses * .45) {
        const w = (24 + k * 40) * d * (l.city ? 1.4 : 1), hh = (l.city ? 40 + hash(m * 5) * 120 : 18 + k * 18) * d, c = [[200, 190, 170], [170, 120, 100], [210, 205, 195], [150, 160, 175]][Math.floor(hash(m * 3.3) * 4)];
        g.fillStyle = tint(c, shade); g.fillRect(px, groundY - hh, w, hh);
        if (!l.city) { g.fillStyle = tint([120, 60, 50], shade); g.beginPath(); g.moveTo(px - 3 * d, groundY - hh); g.lineTo(px + w / 2, groundY - hh - 12 * d); g.lineTo(px + w + 3 * d, groundY - hh); g.fill(); }
        for (let wy = groundY - hh + 6 * d; wy < groundY - 8 * d; wy += 12 * d) for (let wx = px + 5 * d; wx < px + w - 6 * d; wx += 11 * d) { const lit = dark || dusk ? hash(wx * .1 + wy) < .55 : false; g.fillStyle = lit ? 'rgba(255,200,110,.95)' : tint([60, 70, 85], shade); g.fillRect(wx, wy, 5 * d, 6 * d); }
      }
    }
    // a nearer band of grass and bushes, to feel the speed
    if (!l.water && !l.city) { const np = .65; for (let m = Math.floor(x * np / 4) * 4 - 8; m < x * np + W / ppm + 8; m += 4) { const px = (m - x * np) * ppm, r = hash(m * 1.37); if (r < .45) { const sz = (8 + hash(m * 3.1) * 22) * d; g.fillStyle = tint([[45, 80, 40], [60, 95, 45], [80, 100, 50]][Math.floor(r * 6.6) % 3], shade); g.beginPath(); g.ellipse(px, H * .8, sz * 1.4, sz, 0, Math.PI, 0); g.fill(); } } }
    // the railway: a second track in front of us, gravel bank
    const trackY = H * .86;
    const bridge = evAt('bridge', x + W / ppm * .3);
    if (bridge) { g.fillStyle = tint([60, 100, 130], shade); g.fillRect(0, groundY + 10 * d, W, H); g.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 20; i++) g.fillRect(((hash(i) * W * 2 - x * ppm * .4) % W + W) % W, groundY + 20 * d + hash(i * 3) * (H - groundY), 26 * d, 2 * d); }
    else { g.fillStyle = tint([110, 100, 90], shade * .9); g.fillRect(0, trackY - 6 * d, W, H); g.fillStyle = tint([80, 75, 70], shade); g.fillRect(0, trackY + 14 * d, W, 3 * d); g.fillRect(0, trackY + 26 * d, W, 3 * d); }
    // poles and wires, every 50 m, very close: parallax 1.6
    const near = 1.6; for (let m = Math.floor(x / 50) * 50 - 50; m < x + W / ppm / near + 60; m += 50) {
      const px = (m - x) * ppm * near; if (px < -40 * d || px > W + 40 * d) continue;
      g.fillStyle = tint([70, 70, 75], shade); g.fillRect(px, H * .18, 6 * d, trackY - H * .18); g.fillRect(px - 20 * d, H * .2, 46 * d, 4 * d);
      const nx = px + 50 * ppm * near; g.strokeStyle = tint([40, 40, 45], shade); g.lineWidth = 1.5 * d; [H * .205, H * .23].forEach((wy, j) => { g.beginPath(); g.moveTo(px + 3 * d, wy); g.quadraticCurveTo((px + nx) / 2, wy + (18 + j * 6) * d, nx + 3 * d, wy); g.stroke(); });
    }
    if (bridge) { // girders flicking past
      for (let m = Math.floor(x / 6) * 6; m < x + W / ppm / 2.2 + 12; m += 6) { const px = (m - x) * ppm * 2.2; g.fillStyle = tint([90, 60, 50], shade); g.fillRect(px, 0, 10 * d, H); g.save(); g.strokeStyle = tint([110, 75, 60], shade); g.lineWidth = 6 * d; g.beginPath(); g.moveTo(px, 0); g.lineTo(px + 6 * ppm * 2.2, H); g.stroke(); g.restore(); }
      g.fillStyle = tint([90, 60, 50], shade); g.fillRect(0, H * .1, W, 8 * d); g.fillRect(0, H * .9, W, 8 * d);
    }
    // a passing train fills the near track for a few seconds
    st.events.forEach(e => { if (e.k !== 'pass' || !e.done) return; const age = (st.t - (e.t0 = e.t0 || st.t)); const rel = st.v + 35; const off = age * rel - 20; if (off > e.len + 60) return; const x1 = W - off * ppm * 1.2; for (let c = 0; c < e.len; c += 24) { const cx = x1 + c * ppm * 1.2; if (cx > W + 10 || cx + 23 * ppm * 1.2 < -10) continue; g.fillStyle = tint([140, 40, 40], shade); g.fillRect(cx, H * .25, 23 * ppm * 1.2, H * .6); g.fillStyle = dark ? 'rgba(255,220,150,.9)' : tint([30, 40, 50], shade); for (let w = 2; w < 22; w += 3) g.fillRect(cx + w * ppm * 1.2, H * .36, 1.8 * ppm * 1.2, H * .14); } });
    // stations
    const s = st.stops.find(z => Math.abs(z.x - x) < W / ppm + 200) || (st.stopI > 0 && Math.abs(st.stops[st.stopI - 1].x - x) < 300 ? st.stops[st.stopI - 1] : null);
    if (s) { const a = (s.x - 160 - x) * ppm * 1.1 + W * .5, b = (s.x + 160 - x) * ppm * 1.1 + W * .5; if (b > 0 && a < W) { g.fillStyle = tint([170, 165, 155], shade); g.fillRect(a, H * .66, b - a, H * .34); g.fillStyle = tint([200, 180, 60], shade); g.fillRect(a, H * .66, b - a, 4 * d); g.fillStyle = tint([70, 60, 55], shade); g.fillRect(a, H * .12, b - a, 10 * d); for (let m = -150; m <= 150; m += 30) { const px = (s.x + m - x) * ppm * 1.1 + W * .5; g.fillStyle = tint([70, 60, 55], shade); g.fillRect(px, H * .12, 5 * d, H * .54); if (dark || dusk) { g.fillStyle = 'rgba(255,220,150,.9)'; g.beginPath(); g.arc(px + 2 * d, H * .17, 5 * d, 0, 7); g.fill(); } }
        [-135, -90, -45, 0, 45, 90, 135].forEach(m => { const px = (s.x + m - x) * ppm * 1.1 + W * .5; g.fillStyle = '#123a7a'; g.fillRect(px, H * .3, 150 * d, 30 * d); g.fillStyle = '#fff'; g.font = `700 ${15 * d}px system-ui`; g.textAlign = 'center'; g.fillText(s.name, px + 75 * d, H * .3 + 20 * d); });
        const pm = ppm * 1.1; for (let i = 0; i < 24; i++) { const px = (s.x - 150 + hash(s.x + i * 1.7) * 300 - x) * pm + W * .5; if (px < -40 || px > W + 40) continue; const hgt = H * (.24 + hash(i * 9.1) * .08), base = H * (.8 + hash(i * 4.4) * .12); g.fillStyle = tint([[60, 80, 120], [150, 60, 60], [60, 120, 90], [200, 160, 60], [120, 70, 140]][i % 5], shade); g.beginPath(); g.roundRect ? g.roundRect(px - hgt * .13, base - hgt * .82, hgt * .26, hgt * .55, hgt * .08) : g.rect(px - hgt * .13, base - hgt * .82, hgt * .26, hgt * .55); g.fill(); g.fillStyle = tint([40, 40, 50], shade); g.fillRect(px - hgt * .1, base - hgt * .3, hgt * .08, hgt * .3); g.fillRect(px + hgt * .02, base - hgt * .3, hgt * .08, hgt * .3); g.beginPath(); g.arc(px, base - hgt * .9, hgt * .1, 0, 7); g.fillStyle = tint([150, 110, 85], shade); g.fill(); if (hash(i * 3.7) < .3) { g.fillStyle = tint([90, 70, 50], shade); g.fillRect(px + hgt * .14, base - hgt * .35, hgt * .22, hgt * .3); } } } }
    // tunnel: everything goes dark, lamps streak by
    const tun = evAt('tunnel', x); if (tun) { const into = Math.min(1, (x - tun.a) / 25, (tun.b - x) / 25); g.fillStyle = `rgba(6,6,8,${.94 * into})`; g.fillRect(0, 0, W, H); for (let m = Math.floor(x / 25) * 25; m < x + W / ppm + 30; m += 25) { const px = (m - x) * ppm * 1.3; g.fillStyle = `rgba(255,190,110,${.8 * into})`; g.fillRect(px, H * .3, 40 * d, 3 * d); } }
    // motion blur haze in the foreground at speed
    if (st.v > 8) { g.fillStyle = `rgba(0,0,0,${Math.min(.18, st.v / 300)})`; g.fillRect(0, trackY, W, H - trackY); }
    // rain on the glass: drops drift sideways at speed
    if (S.rain) { if (st.rainDrops.length < 160) st.rainDrops.push({ x: Math.random() * W, y: Math.random() * H, r: (1 + Math.random() * 2.5) * d, vx: 0 }); st.rainDrops.forEach(p => { p.vx = -st.v * (.4 + p.r / d * .3) * d * .5 - .2; p.x += p.vx; p.y += (.3 + p.r / d * .2) * d; if (p.x < -10 || p.y > H) { p.x = W * Math.random() + (st.v > 3 ? W * .3 : 0); p.y = Math.random() * H; } g.strokeStyle = 'rgba(220,230,255,.35)'; g.lineWidth = p.r * .7; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 3, p.y - .5 * d); g.stroke(); }); }
    // window frame and our own reflection at night
    if (dark && !tun) { g.fillStyle = 'rgba(255,230,190,.05)'; g.fillRect(0, 0, W, H); }
    const fr = Math.min(W, H) * .035; g.strokeStyle = '#1a1d24'; g.lineWidth = fr * 2; g.beginPath(); g.roundRect ? g.roundRect(0, 0, W, H, fr * 3) : g.rect(0, 0, W, H); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 2 * d; g.beginPath(); g.roundRect ? g.roundRect(fr, fr, W - 2 * fr, H - 2 * fr, fr * 2) : g.rect(fr, fr, W - 2 * fr, H - 2 * fr); g.stroke();
    if (st.fade < 1) { g.fillStyle = `rgba(0,0,0,${(1 - st.fade) * .8})`; g.fillRect(0, 0, W, H); }
  }
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

  /* ---------- loop and controls ---------- */
  function loop(now) {
    const dt = Math.min(.1, (now - (st.last || now)) / 1000); st.last = now;
    if (st.on) { update(dt); Snd.frame(); }
    draw(); hud();
    requestAnimationFrame(loop);
  }
  let hudT = 0;
  function hud() {
    if (performance.now() - hudT < 250) return; hudT = performance.now();
    $('#sSpeed').textContent = Math.round(st.v * 3.6);
    const s = st.stops[st.stopI]; $('#sNext').textContent = st.arrived ? 'arrived' : s ? s.name : '–';
    $('#sDone').textContent = (st.x / 1000).toFixed(1) + ' km';
    if (st.on && !st.arrived) { const rem = (st.trip - st.x) / Math.max(5, L().cruise / 3.6 * .78) + st.stops.slice(st.stopI).reduce((a, z) => a + (z.dwell || 0), 0); $('#sLeft').textContent = Kit.clock(rem); $('#bLeft').textContent = Kit.clock(rem); } else $('#sLeft').textContent = st.arrived ? '0:00' : '–';
    board();
  }
  function board2() { }
  async function go() {
    Snd.build(); Snd.resume();
    if (st.on && !st.arrived) { st.on = false; $('#btnGo').textContent = 'Continue'; $('#btnGo').classList.remove('on'); return; }
    if (!st.started || st.arrived) { st.seed = Math.floor(Math.random() * 1000); plan(); st.started = true; }
    st.on = true; $('#btnGo').textContent = 'Pause'; $('#btnGo').classList.add('on'); Kit.wake(true); idleSoon();
  }
  $('#btnGo').onclick = go;
  $('#btnHorn').onclick = () => { Snd.build(); Snd.resume(); Snd.horn(1); };
  $('#btnRain').onclick = () => { S.rain = !S.rain; persist(); $('#btnRain').setAttribute('aria-pressed', S.rain); };
  $('#btnRain').setAttribute('aria-pressed', S.rain);
  $('#btnFull').onclick = () => { const e = document.documentElement; if (!document.fullscreenElement && e.requestFullscreen) e.requestFullscreen().catch(() => { }); else if (document.exitFullscreen) document.exitFullscreen(); };
  let idleTimer = 0;
  function idleSoon() { document.body.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (st.on && $('#panel').hidden) document.body.classList.add('idle'); }, 5000); }
  ['pointerdown', 'pointermove', 'keydown'].forEach(e => addEventListener(e, idleSoon));
  function tripPanel() {
    P.open('Choose a trip', b => {
      const box = el('div', 'lines'); Object.entries(LINES).forEach(([k, v]) => { const bt = el('button', S.line === k ? 'on' : '', `<b>${esc(v.name)}</b><small>${esc(v.note)}</small>`); bt.onclick = () => { S.line = k; persist(); tripPanel(); }; box.appendChild(bt); }); b.appendChild(box);
      P.opts(b, 'Trip length', 'mins', [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour'], [90, '1½ hours'], [180, '3 hours']], 'The train arrives at the last station when the time is up, so it works as a focus timer.');
      P.opts(b, 'Time of day', 'sky', [['now', 'Like outside'], ['dawn', 'Dawn'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']]);
      P.toggle(b, 'Station announcements', 'announce', 'A chime, and the next station read out by your device\'s voice.');
      P.toggle(b, 'Fade out on arrival', 'fade', 'For falling asleep: the sound fades away over 40 seconds at the end.');
      P.button(b, st.on ? 'Start this trip now' : 'Board the train', () => { P.close(); st.started = false; st.on = false; go(); }, 'go small');
    });
  }
  $('#btnTrip').onclick = tripPanel;
  $('#btnMix').onclick = () => P.open('Sound', b => {
    P.range(b, 'Volume', 'vol', 0, 1, .05, v => Math.round(v * 100) + '%');
    P.range(b, 'Wheels on the joints', 'vWheels', 0, 1.5, .05, v => Math.round(v * 100) + '%');
    P.range(b, 'Hum and rumble', 'vHum', 0, 1.5, .05, v => Math.round(v * 100) + '%');
    P.range(b, 'Wind', 'vWind', 0, 1.5, .05, v => Math.round(v * 100) + '%');
    P.range(b, 'Rain on the glass', 'vRain', 0, 1.5, .05, v => Math.round(v * 100) + '%');
    P.range(b, 'Horns, bells and passing trains', 'vEvents', 0, 1.5, .05, v => Math.round(v * 100) + '%');
    P.note(b, 'Every sound is made in your browser from the train\'s speed: the wheels hit a rail joint every 18 metres, two axles at each end of the coach, so the rhythm speeds up as the train does.');
  });
  $('#btnSet').onclick = () => $('#btnMix').click();
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); tripPanel(); };
  if (store.data.seen) $('#start').hidden = true;
  st.seed = 7; plan(); st.phase = 'run'; st.x = 1200; st.v = 0;
  requestAnimationFrame(loop);
  window.__train = { st, S, plan, update, go, Snd, LINES, draw };
})();
