/* Airtime: who is talking, from pitch and tone, or by tapping. Nothing is recorded. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const COLS = ['#b388ff', '#00e5a0', '#ffb703', '#ff5d8f', '#4cc9f0', '#f4a261'];
  const D = { mode: 'listen', n: 3, nudge: 90, gap: 0.8, vibrate: true, names: ['', '', '', '', '', ''] };
  const MODES = { listen: ['Listen', 'Put the phone in the middle of the table. Voices are told apart by pitch and tone, so give it a minute to learn them. Rename them in Settings.'], tap: ['Tap', 'Tap whoever is talking, like a chess clock. Tap Nobody for silences.'] };
  const store = Kit.store('airtime.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const WIN = 0.4; // seconds of sound judged together
  const cv = $('#cv'), cx = cv.getContext('2d');
  const st = { on: false, t: 0, spk: [], cur: -1, run: null, turns: 0, overlaps: 0, timeline: [], frames: [], noise: 0.004, cl: [], last: 0, demo: null, dpr: 1, wlast: 0 };
  const name = i => S.names[i] || `Voice ${i + 1}`;
  function blank() { return Array.from({ length: 6 }, () => ({ time: 0, turns: 0, longest: 0, jumps: 0 })); }
  st.spk = blank();

  /* ---------- pitch, as in Voicebrush ---------- */
  function detect(x, sr, lo, hi) {
    const n = x.length, minL = Math.max(2, Math.floor(sr / hi)), maxL = Math.min(n >> 1, Math.ceil(sr / lo)), nsdf = new Float32Array(maxL + 2);
    for (let L = minL - 1; L <= maxL + 1; L++) { let r = 0, m = 0; for (let i = 0, N = n - L; i < N; i++) { const a = x[i], b = x[i + L]; r += a * b; m += a * a + b * b; } nsdf[L] = m > 0 ? 2 * r / m : 0; }
    let best = 0; for (let L = minL; L <= maxL; L++) if (nsdf[L] > best) best = nsdf[L];
    if (best < 0.6) return 0;
    for (let L = minL; L <= maxL; L++) if (nsdf[L] >= 0.9 * best && nsdf[L] >= nsdf[L - 1] && nsdf[L] >= nsdf[L + 1]) { const a = nsdf[L - 1], b = nsdf[L], c = nsdf[L + 1], den = a - 2 * b + c; return sr / (L + (den ? 0.5 * (a - c) / den : 0)); }
    return 0;
  }
  const H = new Float32Array(1024);
  function half(b) { for (let i = 0; i < 1024; i++) H[i] = (b[2 * i] + b[2 * i + 1]) / 2; return H; }
  function centroid(spec, sr) { const bin = sr / 2 / spec.length; let s = 0, w = 0; for (let i = Math.floor(150 / bin); i < Math.min(spec.length, 5000 / bin); i++) { const m = Math.pow(10, spec[i] / 20); s += m * i * bin; w += m; } return w ? s / w : 0; }

  /* ---------- telling voices apart: a small online clustering of pitch and tone ---------- */
  function feat(hz, c) { return [12 * Math.log2(hz / 100) / 5, Math.log2(Math.max(200, c) / 600) * 0.5]; }
  function assign(f) {
    let best = -1, bd = 1e9;
    st.cl.forEach((c, i) => { const d = Math.hypot(f[0] - c.m[0], f[1] - c.m[1]); if (d < bd) { bd = d; best = i; } });
    if ((best < 0 || bd > 0.75) && st.cl.length < S.n) { st.cl.push({ m: f.slice(), n: 1 }); return st.cl.length - 1; }
    const c = st.cl[best], k = Math.max(0.03, 1 / (c.n + 1)); c.m[0] += (f[0] - c.m[0]) * k; c.m[1] += (f[1] - c.m[1]) * k; c.n++;
    return best;
  }

  /* ---------- time keeping ---------- */
  function credit(who, dt) {
    st.t += dt;
    const prevT = st.timeline[st.timeline.length - 1];
    if (prevT && prevT.who === who) prevT.d += dt; else st.timeline.push({ who, d: dt });
    if (who < 0) { if (st.run) { st.run.gap += dt; if (st.run.gap > 2.5) endRun(); } return; }
    const s = st.spk[who]; s.time += dt;
    if (st.run && st.run.who === who) { st.run.len += dt; st.run.gap = 0; }
    else {
      const quick = st.run && st.run.gap < 0.3; // came in without a pause
      if (st.run) endRun();
      st.run = { who, len: dt, gap: 0 }; s.turns++; st.turns++; if (quick) { s.jumps++; st.overlaps++; }
    }
    s.longest = Math.max(s.longest, st.run.len); st.cur = who;
    if (st.run.len > S.nudge && !st.run.nudged) { st.run.nudged = 1; nudge(who); }
  }
  function endRun() { st.run = null; }
  function nudge(who) {
    const c = $('#cue'); c.textContent = `${name(who)} has been talking for ${Kit.clock(S.nudge)}`; c.classList.add('nudge');
    if (S.vibrate && navigator.vibrate) navigator.vibrate([80, 80, 80]);
    clearTimeout(st.nt); st.nt = setTimeout(() => { c.classList.remove('nudge'); c.textContent = ''; }, 6000);
  }

  /* ---------- listening ---------- */
  async function ctx() {
    if (!st.ac) st.ac = new (window.AudioContext || window.webkitAudioContext)();
    if (st.ac.state === 'suspended') await st.ac.resume().catch(() => {});
    if (!st.an) { st.an = st.ac.createAnalyser(); st.an.fftSize = 2048; st.an.smoothingTimeConstant = 0; st.buf = new Float32Array(2048); st.spec = new Float32Array(1024); }
  }
  function tick(now) {
    if (!st.on) return; st.raf = requestAnimationFrame(tick);
    if (S.mode === 'tap') { const dt = st.last ? Math.min(0.5, (now - st.last) / 1000) : 0; st.last = now; credit(st.tap, dt); return draw(); }
    if (now - st.last < 30) return; const dt = st.last ? Math.min(0.2, (now - st.last) / 1000) : 0.03; st.last = now;
    st.an.getFloatTimeDomainData(st.buf); st.an.getFloatFrequencyData(st.spec);
    let rms = 0; for (let i = 0; i < 2048; i++) rms += st.buf[i] * st.buf[i]; rms = Math.sqrt(rms / 2048);
    st.noise = rms < st.noise ? st.noise * 0.9 + rms * 0.1 : st.noise * 0.9995 + rms * 0.0005;
    const loud = rms > Math.max(0.006, st.noise * 2.5), hz = loud ? detect(half(st.buf), st.ac.sampleRate / 2, 70, 450) : 0;
    st.frames.push({ dt, hz, c: hz ? centroid(st.spec, st.ac.sampleRate) : 0, loud });
    const span = st.frames.reduce((s, f) => s + f.dt, 0);
    if (span >= WIN) {
      const v = st.frames.filter(f => f.hz), sp = st.frames.filter(f => f.loud).length / st.frames.length;
      let who = -1;
      if (v.length >= st.frames.length * 0.35 && sp > 0.4) {
        const hs = v.map(f => f.hz).sort((a, b) => a - b), cs = v.map(f => f.c).sort((a, b) => a - b);
        who = assign(feat(hs[hs.length >> 1], cs[cs.length >> 1]));
      }
      // a short pause inside someone's turn still belongs to them
      if (who >= 0) { st.pause = 0; credit(who, span); }
      else { st.pause = (st.pause || 0) + span; if (st.run && st.pause <= S.gap) { credit(st.run.who, span); st.run.gap = st.pause; } else { credit(-1, span); st.cur = -1; } }
      st.frames = [];
    }
    draw();
  }
  async function go(demo) {
    if (st.on) return stop();
    if (S.mode === 'listen') {
      await ctx();
      if (demo) st.demo = demoTalk();
      else {
        try { st.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
        catch (e) { toast(e && e.name === 'NotAllowedError' ? 'Airtime needs the microphone to listen. Or use Tap, which needs nothing.' : 'No microphone found. Try Tap instead.', 5000); return; }
        st.src = st.ac.createMediaStreamSource(st.stream); st.src.connect(st.an);
      }
    } else { st.tap = st.tap == null ? -1 : st.tap; }
    st.on = true; st.last = 0; Kit.wake(true); $('#btnGo').textContent = 'Pause'; $('#btnGo').classList.add('on');
    $('#cue').textContent = demo ? 'Demo: three made-up voices taking turns' : S.mode === 'listen' ? 'Listening. Learning the voices…' : '';
    setTimeout(() => { if (!$('#cue').classList.contains('nudge') && !demo) $('#cue').textContent = ''; }, 4000);
    st.raf = requestAnimationFrame(tick);
  }
  function stop() {
    st.on = false; cancelAnimationFrame(st.raf); Kit.wake(false);
    if (st.src) { try { st.src.disconnect(); } catch (e) {} st.src = null; }
    if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
    if (st.demo) { st.demo.stop(); st.demo = null; }
    $('#btnGo').textContent = st.t ? 'Carry on' : 'Start listening'; $('#btnGo').classList.remove('on'); st.cur = -1; draw();
  }
  function reset() { stop(); Object.assign(st, { t: 0, spk: blank(), cur: -1, run: null, turns: 0, overlaps: 0, timeline: [], frames: [], cl: [], tap: -1 }); $('#btnGo').textContent = S.mode === 'tap' ? 'Start the clock' : 'Start listening'; taps(); draw(); }
  // three made-up voices taking turns, played into the same ears as the microphone
  function demoTalk() {
    const ac = st.ac, out = ac.createGain(); out.gain.value = 0.25; out.connect(ac.destination);
    const voices = [[105, 500, 1500], [190, 650, 1900], [255, 800, 2600]].map(([f0, a, b]) => {
      const o = ac.createOscillator(), f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = f0; lfo.frequency.value = 3; lg.gain.value = f0 * 0.06; lfo.connect(lg); lg.connect(o.frequency);
      f1.type = f2.type = 'bandpass'; f1.frequency.value = a; f2.frequency.value = b; f1.Q.value = 3; f2.Q.value = 5;
      o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.gain.value = 0; g.connect(st.an); g.connect(out); o.start(); lfo.start();
      return { o, lfo, g, f0 };
    });
    // who talks, for how long; the first voice tends to hold the floor
    const plan = [[0, 9], [1, 3], [0, 6], [2, 2.5], [1, 4], [0, 11], [2, 3], [1, 2], [0, 7], [2, 4], [1, 5], [0, 8]];
    let t = ac.currentTime + 0.2;
    for (let r = 0; r < 4; r++) for (const [who, d] of plan) {
      const v = voices[who];
      for (let s = 0; s < d; s += 0.35) { // syllables with tiny gaps and a moving melody
        const on = t + s, len = 0.26 + Math.random() * 0.06;
        v.g.gain.setTargetAtTime(0.6, on, 0.015); v.g.gain.setTargetAtTime(0, on + len, 0.02);
        v.o.frequency.setTargetAtTime(v.f0 * (1 + (Math.random() - 0.5) * 0.12), on, 0.05);
      }
      t += d + 0.5;
    }
    return { stop() { voices.forEach(v => { try { v.o.stop(); v.lfo.stop(); } catch (e) {} v.g.disconnect(); }); out.disconnect(); } };
  }

  /* ---------- drawing ---------- */
  function size() { const d = st.dpr = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(); if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); } }
  function draw() {
    size(); const w = cv.width, h = cv.height, d = st.dpr; cx.clearRect(0, 0, w, h);
    const tapH = S.mode === 'tap' ? $('#taps').offsetHeight * d + 20 * d : 0, stripH = 26 * d;
    const area = h - tapH - stripH - 30 * d, wide = w > h * 1.1, R = Math.max(30 * d, Math.min(wide ? w * 0.22 : w * 0.3, area * 0.36));
    const ox = wide ? w * 0.33 : w / 2, oy = 24 * d + (wide ? area / 2 : R + 14 * d);
    const tot = st.spk.reduce((s, x) => s + x.time, 0), n = S.n;
    // the ring of shares
    cx.lineWidth = R * 0.38; let a = -Math.PI / 2;
    cx.strokeStyle = 'rgba(255,255,255,.07)'; cx.beginPath(); cx.arc(ox, oy, R, 0, 7); cx.stroke();
    if (tot > 0) for (let i = 0; i < n; i++) { const f = st.spk[i].time / tot; if (!f) continue; cx.strokeStyle = COLS[i]; cx.globalAlpha = st.cur === i ? 1 : 0.8; cx.beginPath(); cx.arc(ox, oy, R, a, a + f * Math.PI * 2 - 0.02); cx.stroke(); a += f * Math.PI * 2; }
    cx.globalAlpha = 1;
    cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = `700 ${R * 0.34}px system-ui`;
    const cur = st.cur >= 0 ? st.cur : null; cx.fillText(cur != null && tot ? Math.round(st.spk[cur].time / tot * 100) + '%' : tot ? '…' : '', ox, oy - R * 0.06);
    cx.font = `${Math.max(11 * d, R * 0.12)}px system-ui`; cx.fillStyle = cur != null ? COLS[cur] : 'rgba(255,255,255,.5)'; cx.fillText(cur != null ? name(cur) : (st.on ? 'quiet' : ''), ox, oy + R * 0.22);
    // the people
    const lx = wide ? w * 0.6 : w * 0.08, ly = wide ? oy - n * 15 * d : oy + R * 1.35, lw = wide ? w * 0.34 : w * 0.84;
    cx.textBaseline = 'alphabetic';
    for (let i = 0; i < n; i++) {
      const s = st.spk[i], y = ly + i * 30 * d, f = tot ? s.time / tot : 0;
      if (y > h - tapH - stripH - 6 * d) break;
      cx.fillStyle = 'rgba(255,255,255,.06)'; cx.fillRect(lx, y, lw, 22 * d); cx.fillStyle = COLS[i]; cx.globalAlpha = 0.35; cx.fillRect(lx, y, lw * f, 22 * d); cx.globalAlpha = 1;
      cx.fillStyle = st.cur === i ? '#fff' : 'rgba(255,255,255,.85)'; cx.font = `${st.cur === i ? 700 : 500} ${13 * d}px system-ui`; cx.textAlign = 'left'; cx.fillText(name(i), lx + 8 * d, y + 15.5 * d);
      cx.textAlign = 'right'; cx.font = `${12 * d}px system-ui`; cx.fillStyle = 'rgba(255,255,255,.7)';
      cx.fillText(`${Math.round(f * 100)}% · ${Kit.clock(s.time)} · ${s.turns} turn${s.turns === 1 ? '' : 's'} · longest ${Kit.clock(s.longest)}`, lx + lw - 8 * d, y + 15.5 * d);
    }
    // the last few minutes as a strip
    const sy = h - tapH - stripH, span = 300; let x = w, acc = 0;
    cx.fillStyle = 'rgba(255,255,255,.05)'; cx.fillRect(0, sy, w, stripH - 6 * d);
    for (let k = st.timeline.length - 1; k >= 0 && acc < span; k--) { const s = st.timeline[k], ww = s.d / span * w; x -= ww; acc += s.d; if (s.who >= 0) { cx.fillStyle = COLS[s.who]; cx.fillRect(x, sy, ww + 0.5, stripH - 6 * d); } }
    cx.fillStyle = 'rgba(255,255,255,.4)'; cx.font = `${10 * d}px system-ui`; cx.textAlign = 'left'; cx.fillText('last 5 minutes', 4 * d, sy - 4 * d);
    stats(tot);
  }
  function balance(tot) {
    const sh = st.spk.slice(0, S.n).map(s => s.time / tot).filter(Boolean); if (sh.length < 2) return null;
    const H = -sh.reduce((s, p) => s + p * Math.log(p), 0); return H / Math.log(S.n);
  }
  function stats(tot) {
    $('#sTime').textContent = Kit.clock(st.t); $('#sTurns').textContent = st.turns;
    const b = tot ? balance(tot) : null; $('#sBal').textContent = b == null ? '–' : Math.round(b * 100) + '%'; $('#sBal').title = 'How evenly the talking is shared: 100% is perfectly even';
    $('#sNow').textContent = st.cur >= 0 ? name(st.cur) : '–'; $('#sNow').style.color = st.cur >= 0 ? COLS[st.cur] : '';
  }

  /* ---------- tap mode ---------- */
  function taps() {
    const box = $('#taps'); box.hidden = S.mode !== 'tap'; box.innerHTML = '';
    for (let i = 0; i < S.n; i++) { const b = el('button', '', esc(name(i))); b.style.background = COLS[i]; b.setAttribute('aria-pressed', st.tap === i); b.onclick = () => { st.tap = i; if (!st.on) go(false); taps(); }; box.appendChild(b); }
    const nb = el('button', 'none', 'Nobody'); nb.setAttribute('aria-pressed', st.tap === -1 && st.on); nb.onclick = () => { st.tap = -1; st.cur = -1; taps(); }; box.appendChild(nb);
  }

  /* ---------- summary ---------- */
  function summaryText() {
    const tot = st.spk.reduce((s, x) => s + x.time, 0) || 1, rows = st.spk.slice(0, S.n).map((s, i) => ({ i, s })).sort((a, b) => b.s.time - a.s.time);
    return [`Airtime, ${new Date().toLocaleString()}`, `Length ${Kit.clock(st.t)}, ${st.turns} turns, balance ${balance(tot) == null ? '–' : Math.round(balance(tot) * 100) + '%'}`]
      .concat(rows.map(({ i, s }) => `${name(i)}: ${Math.round(s.time / tot * 100)}% (${Kit.clock(s.time)}), ${s.turns} turns, longest ${Kit.clock(s.longest)}, came straight in ${s.jumps} time${s.jumps === 1 ? "" : "s"}`)).join('\n');
  }
  function summary() {
    P.open('Summary', b => {
      const tot = st.spk.reduce((s, x) => s + x.time, 0);
      if (!tot) return P.note(b, 'Nothing measured yet.');
      const t = el('table', 'sumt'); t.innerHTML = '<tr><th>Who</th><th>Share</th><th>Time</th><th>Turns</th><th>Longest</th><th>Cut in</th></tr>' +
        st.spk.slice(0, S.n).map((s, i) => `<tr><td style="color:${COLS[i]}">${esc(name(i))}</td><td>${Math.round(s.time / tot * 100)}%</td><td>${Kit.clock(s.time)}</td><td>${s.turns}</td><td>${Kit.clock(s.longest)}</td><td>${s.jumps}</td></tr>`).join('');
      b.appendChild(t);
      const bal = balance(tot); P.note(b, bal == null ? '' : `Balance ${Math.round(bal * 100)}%: ` + (bal > 0.9 ? 'very evenly shared.' : bal > 0.75 ? 'fairly even.' : bal > 0.55 ? 'one or two voices lead.' : 'mostly one voice.'));
      P.note(b, '"Cut in" counts turns that started with no pause after the person before. In Listen mode the split between voices is a rough guess.');
      const rb = el('div', 'rowbtns'); b.appendChild(rb);
      P.button(rb, 'Copy as text', () => { navigator.clipboard && navigator.clipboard.writeText(summaryText()).then(() => toast('Copied.'), () => toast('Couldn\'t copy.')); });
      P.button(rb, 'Download CSV', () => { const tot2 = tot || 1; const rows = ['who,share,seconds,turns,longest_seconds,cut_in'].concat(st.spk.slice(0, S.n).map((s, i) => `"${name(i).replace(/"/g, '""')}",${(s.time / tot2).toFixed(3)},${s.time.toFixed(1)},${s.turns},${s.longest.toFixed(1)},${s.jumps}`)); Kit.download(new Blob([rows.join('\n')], { type: 'text/csv' }), 'airtime-' + Kit.stamp() + '.csv'); });
    });
  }

  /* ---------- controls ---------- */
  function modes() {
    const box = $('#modes'); box.innerHTML = '';
    Object.entries(MODES).forEach(([k, m]) => { const b = el('button', 'chip', esc(m[0])); b.setAttribute('aria-pressed', S.mode === k); b.onclick = () => { if (S.mode === k) return; reset(); S.mode = k; persist(); modes(); taps(); reset(); }; box.appendChild(b); });
    $('#how').textContent = MODES[S.mode][1]; $('#btnDemo').hidden = S.mode === 'tap';
    $('#btnGo').textContent = S.mode === 'tap' ? 'Start the clock' : 'Start listening';
  }
  $('#btnGo').onclick = () => go(false);
  $('#btnDemo').onclick = () => { reset(); go(true); };
  $('#btnReset').onclick = reset;
  $('#btnSum').onclick = summary;
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.opts(b, 'People at the table', 'n', [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], 'In Listen mode it looks for at most this many voices.', () => { reset(); P.close(); $('#btnSet').click(); });
    P.grp(b, 'Names');
    const ul = el('ul', 'ppl'); for (let i = 0; i < S.n; i++) { const li = el('li', '', `<i style="background:${COLS[i]}"></i>`), inp = el('input'); inp.value = S.names[i]; inp.placeholder = `Voice ${i + 1}`; inp.maxLength = 24; inp.oninput = () => { S.names[i] = inp.value.trim(); persist(); taps(); draw(); }; li.appendChild(inp); ul.appendChild(li); } b.appendChild(ul);
    P.note(b, 'In Listen mode, the voice numbers follow the order voices were first heard. Rename them once you know who is who.');
    P.opts(b, 'Nudge after', 'nudge', [[60, '1 min'], [90, '1½ min'], [120, '2 min'], [300, '5 min'], [99999, 'Never']], 'A quiet flash on screen when one person has talked this long without a break.');
    P.toggle(b, 'Buzz with the nudge', 'vibrate');
    P.opts(b, 'A pause ends a turn after', 'gap', [[0.5, '0.5 s'], [0.8, '0.8 s'], [1.5, '1.5 s']]);
  });
  window.addEventListener('resize', draw);
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  modes(); taps(); draw();
  window.__airtime = { st, S, go, stop, reset, detect, assign, feat, credit, summaryText };
})();
