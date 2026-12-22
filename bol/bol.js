/* Bol: tabla bols typed and played in a taal, with a synthesized tabla and tanpura. */
(function () {
  'use strict';
  const { $, toast } = Kit;
  const store = Kit.store('bol.v1', { taal: 'teen', bpm: 90, sa: 1 }), S = store.set;
  const TAALS = {
    teen: ['Teentaal', 16, [4, 4, 4, 4], ['x', '2', '0', '3'], 'dha dhin dhin dha dha dhin dhin dha dha tin tin ta ta dhin dhin dha'],
    keherwa: ['Keherwa', 8, [4, 4], ['x', '0'], 'dha ge na ti na ka dhi na'],
    dadra: ['Dadra', 6, [3, 3], ['x', '0'], 'dha dhi na dha ti na'],
    rupak: ['Rupak', 7, [3, 2, 2], ['0', '1', '2'], 'tin tin na dhi na dhi na'],
    jhap: ['Jhaptaal', 10, [2, 3, 2, 3], ['x', '2', '0', '3'], 'dhi na dhi dhi na ti na dhi dhi na'],
    ek: ['Ektaal', 12, [2, 2, 2, 2, 2, 2], ['x', '0', '2', '0', '3', '4'], 'dhin dhin dhage tirakita tu na kat ta dhage tirakita dhi na'],
  };
  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const SYL = ['dhin', 'dhet', 'dha', 'dhi', 'dhe', 'tin', 'tun', 'tit', 'ghe', 'kat', 'kre', 'tra', 'na', 'ta', 'ti', 'te', 'tu', 'ge', 'ga', 'ke', 'ka', 'ki', 're', 'ra', 'di', 'da', 'ne', 'ghi', 'gi', '-', 's'];
  function beats(text) { return text.toLowerCase().replace(/[|x0-9]/g, ' ').split(/\s+/).filter(Boolean).map(tok => { const out = []; let s = tok; while (s.length) { const m = SYL.find(p => s.startsWith(p)); if (!m) { s = s.slice(1); continue; } out.push(m); s = s.slice(m.length); } return out.length ? out : ['-']; }); }
  // ---------- sound ----------
  let ac = null, out = null, drone = null;
  function ctx() { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createDynamicsCompressor(); out.connect(ac.destination); } if (ac.state === 'suspended') ac.resume(); return ac; }
  const saHz = () => 261.63 * Math.pow(2, (S.sa) / 12) / 1; // Sa near middle C
  function ring(t, f, dec, vol, partials) { partials.forEach(([m, a]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * a, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dec * (1 / Math.sqrt(m))); o.connect(g).connect(out); o.start(t); o.stop(t + dec + 0.05); }); }
  function noise(t, dur, vol, freq, q) { const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.18)); n.buffer = b; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; const g = ac.createGain(); g.gain.value = vol; n.connect(f).connect(g).connect(out); n.start(t); }
  const HAR = [[1, 1], [2, 0.5], [3, 0.35], [4, 0.2], [5, 0.12]]; // the dayan's tuned rings
  function bayan(t, open) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(open ? 105 : 85, t + 0.25); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + (open ? 0.9 : 0.35)); o.connect(g).connect(out); o.start(t); o.stop(t + 1); }
  const STROKE = {
    na: t => { ring(t, saHz() * 2, 0.7, 0.35, HAR); noise(t, 0.04, 0.3, 4000, 2); },
    ta: t => STROKE.na(t), ne: t => STROKE.na(t), ra: t => { ring(t, saHz() * 2, 0.18, 0.2, HAR.slice(0, 3)); },
    tin: t => { ring(t, saHz() * 2, 1.1, 0.3, [[1, 0.6], [2, 1], [3, 0.4], [4, 0.2]]); },
    tun: t => { ring(t, saHz(), 1.4, 0.4, [[1, 1], [2, 0.3]]); },
    tu: t => STROKE.tun(t),
    ti: t => { noise(t, 0.05, 0.5, 2500, 3); ring(t, saHz() * 2, 0.06, 0.12, HAR.slice(0, 2)); }, te: t => STROKE.ti(t), di: t => STROKE.ti(t), da: t => STROKE.ti(t), tit: t => STROKE.ti(t),
    re: t => { noise(t, 0.04, 0.4, 1800, 2); }, ki: t => STROKE.ke(t),
    ge: t => bayan(t, true), ga: t => bayan(t, true), ghe: t => bayan(t, true), gi: t => bayan(t, true), ghi: t => bayan(t, true),
    ke: t => { noise(t, 0.06, 0.8, 300, 1.2); }, ka: t => STROKE.ke(t), kat: t => STROKE.ke(t),
    dha: t => { STROKE.na(t); bayan(t, true); }, dhin: t => { STROKE.tin(t); bayan(t, true); }, dhi: t => { STROKE.tin(t); bayan(t, false); }, dhe: t => { STROKE.ti(t); bayan(t, true); }, dhet: t => { STROKE.ti(t); bayan(t, false); },
    kre: t => { STROKE.ke(t); STROKE.re(t + 0.03); }, tra: t => { STROKE.ti(t); STROKE.re(t + 0.03); },
    '-': () => {}, s: () => {},
  };
  function tanpura(on) {
    if (drone) { drone.forEach(n => { try { n.stop(); } catch (e) {} }); drone = null; }
    if (!on) return; ctx(); drone = [];
    const base = saHz() / 2, notes = [base * 1.5 / 2 * 2 * 0.5 * 2, base * 2, base * 2, base], t0 = ac.currentTime; // Pa (lower), Sa, Sa, low Sa
    const g = ac.createGain(); g.gain.value = 0.06; g.connect(out);
    notes.forEach((f, i) => { [1, 2, 3, 4, 5, 6].forEach(m => { const o = ac.createOscillator(), og = ac.createGain(); o.frequency.value = f * m * (1 + (Math.random() - 0.5) * 0.002); og.gain.value = 0; const per = 4; for (let k = 0; k < 400; k++) { const st = t0 + k * per + i * per / 4; og.gain.setValueAtTime(0.0001, st); og.gain.linearRampToValueAtTime(0.5 / m, st + 0.05); og.gain.exponentialRampToValueAtTime(0.001, st + per * 0.95); } o.connect(og).connect(g); o.start(t0); drone.push(o); }); });
  }
  // ---------- playing ----------
  let playing = false, next = 0, idx = 0, seq = [], tmr = 0, mult = 1, lastBeat = -1, lastBeatAt = 0;
  function schedule() {
    const spb = 60 / S.bpm / mult;
    while (next < ac.currentTime + 0.12) {
      const b = seq[idx % seq.length], sub = spb / b.length;
      b.forEach((s, k) => (STROKE[s] || (() => {}))(next + k * sub));
      const at = next, bi = idx % seq.length; setTimeout(() => { lastBeat = bi; lastBeatAt = performance.now(); }, Math.max(0, (at - ac.currentTime) * 1000));
      next += spb; idx++;
    }
  }
  function play() { ctx(); if (playing) return stop(); seq = beats($('#src').value); if (!seq.length) return toast('Type some bols first.'); playing = true; idx = 0; next = ac.currentTime + 0.08; tmr = setInterval(schedule, 25); $('#btnPlay').textContent = 'Stop'; }
  function stop() { playing = false; clearInterval(tmr); $('#btnPlay').textContent = 'Play'; lastBeat = -1; }
  // ---------- the circle ----------
  const cv = $('#cv'), x = cv.getContext('2d');
  function draw() {
    requestAnimationFrame(draw); const d = devicePixelRatio || 1, W = cv.width = cv.clientWidth * d, H = cv.height = cv.clientHeight * d; x.clearRect(0, 0, W, H);
    const T = TAALS[S.taal], bs = beats($('#src').value), n = bs.length || T[1], cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.38;
    const marks = {}; let c = 0; T[2].forEach((v, i) => { marks[c] = T[3][i]; c += v; });
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + i / n * Math.PI * 2, px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R, on = i === lastBeat, pulse = on ? Math.max(0, 1 - (performance.now() - lastBeatAt) / 300) : 0;
      const m = n === T[1] ? marks[i] : null;
      x.beginPath(); x.arc(px, py, (R * 0.11) * (1 + pulse * 0.4), 0, 7); x.fillStyle = m === 'x' ? '#f0a35e' : m === '0' ? '#3a2a24' : '#2a1d18'; if (on) x.fillStyle = '#ffd27a'; x.fill();
      x.strokeStyle = m === '0' ? '#8a7060' : 'transparent'; x.lineWidth = 2 * d; x.stroke();
      x.fillStyle = on || m === 'x' ? '#1a0a00' : '#f3e1c7'; x.font = `600 ${Math.round(R * 0.085)}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(bs[i] ? bs[i].join('') : '', px, py);
      if (m) { x.fillStyle = '#c9a98f'; x.font = `700 ${Math.round(R * 0.07)}px system-ui`; x.fillText(m === 'x' ? 'X' : m, cx + Math.cos(a) * R * 1.25, cy + Math.sin(a) * R * 1.25); }
    }
    x.fillStyle = '#f3e1c7'; x.font = `800 ${Math.round(R * 0.16)}px system-ui`; x.fillText(T[0], cx, cy - R * 0.08); x.font = `${Math.round(R * 0.08)}px system-ui`; x.fillStyle = '#c9a98f'; x.fillText(`${n} beats · ${S.bpm * mult} a minute`, cx, cy + R * 0.12);
  }
  draw();
  function setTaal(k) { S.taal = k; store.save(); $('#btnTaal').textContent = TAALS[k][0]; $('#src').value = TAALS[k][4]; seq = beats($('#src').value); }
  $('#btnTaal').onclick = () => { const ks = Object.keys(TAALS); setTaal(ks[(ks.indexOf(S.taal) + 1) % ks.length]); };
  $('#btnPlay').onclick = play;
  $('#src').addEventListener('input', () => { seq = beats($('#src').value); store.data.text = $('#src').value; store.save(); });
  $('#bpm').oninput = () => { S.bpm = +$('#bpm').value; $('#bpmL').textContent = S.bpm; store.save(); };
  $('#btnDrone').onclick = () => { const on = !drone; tanpura(on); $('#btnDrone').textContent = on ? 'Tanpura off' : 'Tanpura'; };
  $('#btnPitch').onclick = () => { S.sa = (S.sa + 1) % 12; store.save(); $('#btnPitch').textContent = 'Sa: ' + NOTES[S.sa]; if (drone) { tanpura(false); tanpura(true); } };
  $('#btnDouble').onclick = () => { mult = mult === 1 ? 2 : mult === 2 ? 4 : 1; $('#btnDouble').textContent = mult === 1 ? 'Double speed' : mult === 2 ? 'Quadruple' : 'Normal speed'; };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); ctx(); };
  $('#btnSet').onclick = () => toast('Teentaal 16, Keherwa 8, Dadra 6, Rupak 7, Jhaptaal 10, Ektaal 12. X is sam, 0 is khali.', 5000);
  $('#bpm').value = S.bpm; $('#bpmL').textContent = S.bpm; $('#btnPitch').textContent = 'Sa: ' + NOTES[S.sa]; $('#btnTaal').textContent = TAALS[S.taal][0];
  $('#src').value = store.data.text || TAALS[S.taal][4];
  if (store.data.seen) $('#start').hidden = true;
  window.__bol = { beats, setTaal, play, stop };
})();
