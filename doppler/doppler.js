/* Doppler: speed of a passing sound source from the pitch drop, measured across all its tones by
   cross-correlating the log-frequency spectrum before and after the moment of closest approach. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { temp: 28, unit: 'kmh', maxSec: 8 };
  const store = Kit.store('doppler.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { ac: null, rec: null, res: null, log: store.data.log || [] };
  const cv = $('#cv'), g = cv.getContext('2d');
  const C = () => 331.3 + 0.606 * S.temp;
  const fmt = ms => S.unit === 'mph' ? Math.round(ms * 2.23694) + ' mph' : Math.round(ms * 3.6) + ' km/h';
  const ensure = () => { if (!st.ac) st.ac = new (window.AudioContext || window.webkitAudioContext)(); if (st.ac.state === 'suspended') st.ac.resume(); return st.ac; };

  function analyse(x, sr) {
    const n = sr > 30000 ? 4096 : 2048, hop = n / 4, fr = DSP.stft(x, n, hop), bin = sr / n;
    if (fr.length < 8) return { err: 'That recording is too short. Record for a few seconds while it passes.' };
    const lo = Math.floor(80 / bin), hi = Math.min(n / 2 - 2, Math.ceil(4500 / bin));
    const en = fr.map(m => { let s = 0; for (let i = lo; i < hi; i++) s += m[i] * m[i]; return s; });
    const sm = en.map((_, i) => { let s = 0, c = 0; for (let j = i - 3; j <= i + 3; j++) if (en[j] != null) { s += en[j]; c++; } return s / c; });
    let pk = 0; sm.forEach((v, i) => { if (v > sm[pk]) pk = i; });
    const fps = sr / hop, gap = Math.round(.35 * fps), span = Math.round(1.6 * fps);
    // log-frequency grid, whitened so that tones stand out
    const f0 = 120, f1 = 4200, step = 0.0005, K = Math.floor(Math.log(f1 / f0) / step), w = Math.round(.06 / step);
    const logSpec = m => { let s = 0; for (let k = lo; k < hi; k++) s += m[k]; s = s || 1; const o = new Float32Array(K); for (let i = 0; i < K; i++) { const f = f0 * Math.exp(i * step), b = f / bin, j = Math.floor(b), t = b - j; o[i] = Math.log(1e-6 + (m[j] * (1 - t) + m[j + 1] * t) / s); } const pre = new Float64Array(K + 1); for (let i = 0; i < K; i++) pre[i + 1] = pre[i] + o[i]; const c = new Float32Array(K); for (let i = 0; i < K; i++) { const a0 = Math.max(0, i - w), b0 = Math.min(K, i + w); c[i] = Math.max(0, o[i] - (pre[b0] - pre[a0]) / (b0 - a0)); } return c; };
    const win = Math.round(2.6 * fps), from = Math.max(0, pk - win), to = Math.min(fr.length - 1, pk + win);
    const ref = new Float32Array(K); for (let i = pk - 1; i <= pk + 1; i++) if (fr[i]) logSpec(fr[i]).forEach((v, j) => ref[j] += v);
    let nr = 0; for (let j = 0; j < K; j++) nr += ref[j] * ref[j]; nr = Math.sqrt(nr) || 1;
    const maxS = Math.round(Math.log(1.25) / step), pts = [];
    for (let i = from; i <= to; i++) {
      if (sm[i] < sm[pk] * .02) continue;
      const A = logSpec(fr[i]); let na = 0; for (let j = 0; j < K; j++) na += A[j] * A[j]; na = Math.sqrt(na) || 1;
      let bs = 0, bc = -1; const cc = new Float32Array(2 * maxS + 1);
      for (let s = -maxS; s <= maxS; s++) { let c = 0; const j0 = Math.max(0, s), j1 = Math.min(K, K + s); for (let j = j0; j < j1; j++) c += A[j] * ref[j - s]; c /= na * nr; cc[s + maxS] = c; if (c > bc) { bc = c; bs = s; } }
      const k = bs + maxS, y0 = cc[k - 1] || bc, y2 = cc[k + 1] || bc, dd = (y0 - y2) / (2 * (y0 - 2 * bc + y2) || 1);
      pts.push({ t: (i - pk) / fps, L: (bs + (isFinite(dd) ? Math.max(-.5, Math.min(.5, dd)) : 0)) * step, w: Math.max(0, bc) * Math.sqrt(sm[i] / sm[pk]) });
    }
    if (pts.length < 8) return { err: 'Not enough clear sound around the moment it passed.', pk, fr, sr, n };
    // fit the pass: L(t) = -ln(1 + v·u/c), u = s/√(s² + d²), s = v·(t − t0)
    const c = C(); let best = { e: Infinity };
    const err = (v, d, t0) => { let e = 0, ws = 0; for (const p of pts) { const s = v * (p.t - t0), u = s / Math.hypot(s, d), m = -Math.log(1 + v * u / c); e += p.w * (p.L - m) ** 2; ws += p.w; } return e / (ws || 1); };
    for (let v = 1; v <= 70; v += .5) for (let d = 1; d <= 40; d *= 1.15) for (let t0 = -.3; t0 <= .3; t0 += .05) { const e = err(v, d, t0); if (e < best.e) best = { e, v, d, t0 }; }
    for (let it = 0; it < 3; it++) { const sc = [.5, .2, .08][it]; for (let v = best.v - sc; v <= best.v + sc; v += sc / 5) for (let d = best.d * (1 - sc / 3); d <= best.d * (1 + sc / 3); d += best.d * sc / 15) for (let t0 = best.t0 - .05 * sc; t0 <= best.t0 + .05 * sc; t0 += .01 * sc) { if (v <= 0 || d <= 0) continue; const e = err(v, d, t0); if (e < best.e) best = { e, v, d, t0 }; } }
    const rms = Math.sqrt(best.e), v = best.v, early = pts.filter(p => p.t < -.4).map(p => Math.round(pk + p.t * fps)), late = pts.filter(p => p.t > .4).map(p => Math.round(pk + p.t * fps));
    let ai = 0; for (let i = 0; i < K; i++) if (ref[i] > ref[ai]) ai = i;
    const fp = f0 * Math.exp(ai * step), r = (1 + v / c) / (1 - v / c);
    const spread = pts.reduce((a, p) => Math.max(a, Math.abs(p.L)), 0);
    return { v, r, fa: fp * c / (c - v), fb: fp * c / (c + v), d: best.d, rms, sure: rms < .004 && spread > .01 ? 'high' : rms < .01 ? 'medium' : 'low', pk, early: early.length ? early : [pk], late: late.length ? late : [pk], pts, fr, sr, n, hop, fps };
  }

  function drawSpec(res) {
    const d = Math.min(2, devicePixelRatio || 1), R = cv.getBoundingClientRect(); cv.width = R.width * d; cv.height = R.height * d; const W = cv.width, H = cv.height;
    g.fillStyle = '#0b0e14'; g.fillRect(0, 0, W, H);
    if (!res || !res.fr) return;
    const { fr, sr, n } = res, bin = sr / n, fl = 100, fh = 4000, top = 110 * d, bot = H - 20 * d;
    const yOf = f => bot - Math.log(f / fl) / Math.log(fh / fl) * (bot - top);
    let mx = 0; fr.forEach(m => { for (let k = 2; k < m.length; k++) if (m[k] > mx) mx = m[k]; });
    const cw = W / fr.length;
    fr.forEach((m, i) => { for (let y = top; y < bot; y += 2 * d) { const f = fl * Math.exp((bot - y) / (bot - top) * Math.log(fh / fl)), k = Math.round(f / bin); const v = Math.log(1 + 40 * m[k] / mx) / Math.log(41); if (v < .08) continue; g.fillStyle = `hsla(${20 + 30 * v},100%,${20 + 50 * v}%,${Math.min(1, v * 1.4)})`; g.fillRect(i * cw, y, Math.ceil(cw), 2 * d); } });
    if (res.early) { g.fillStyle = 'rgba(255,210,92,.08)'; g.fillRect(res.early[0] * cw, top, res.early.length * cw, bot - top); g.fillStyle = 'rgba(92,180,255,.08)'; g.fillRect(res.late[0] * cw, top, res.late.length * cw, bot - top); }
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([4 * d, 4 * d]); g.beginPath(); g.moveTo((res.pk + .5) * cw, top); g.lineTo((res.pk + .5) * cw, bot); g.stroke(); g.setLineDash([]);
    if (res.fa) { g.lineWidth = 2 * d; g.strokeStyle = '#ffd25c'; g.beginPath(); g.moveTo(res.early[0] * cw, yOf(res.fa)); g.lineTo((res.pk) * cw, yOf(res.fa)); g.stroke(); g.strokeStyle = '#5cb4ff'; g.beginPath(); g.moveTo((res.pk + 1) * cw, yOf(res.fb)); g.lineTo((res.late[res.late.length - 1] + 1) * cw, yOf(res.fb)); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.45)'; g.font = `${11 * d}px system-ui`; [200, 500, 1000, 2000].forEach(f => g.fillText(f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz', 6 * d, yOf(f) - 3 * d));
    g.fillText('passing', (res.pk + 1) * cw + 4 * d, top + 12 * d);
  }
  function show(res) {
    st.res = res; drawSpec(res);
    if (!res || res.err) { $('#speed').textContent = '–'; $('#speedSub').textContent = res ? res.err : 'Record something passing'; ['sF1', 'sF2', 'sRatio', 'sSure'].forEach(i => $('#' + i).textContent = '–'); return; }
    $('#speed').textContent = fmt(res.v); $('#speedSub').textContent = res.sure === 'low' ? 'Unsure: try a clearer recording' : 'as it went past';
    $('#sF1').textContent = Math.round(res.fa) + ' Hz'; $('#sF2').textContent = Math.round(res.fb) + ' Hz'; $('#sRatio').textContent = ((res.r - 1) * 100).toFixed(1) + '%'; $('#sSure').textContent = res.sure;
    st.log.unshift({ t: Date.now(), v: res.v, sure: res.sure }); st.log = st.log.slice(0, 200); store.data.log = st.log; persist();
  }

  async function rec() {
    if (st.rec) { st.rec.stop(); return; }
    const ac = ensure(); let stream;
    try { stream = await DSP.mic(); } catch (e) { return toast('The microphone is blocked. Allow it in the browser to record.'); }
    st.rec = DSP.record(ac, stream, S.maxSec); $('#btnRec').textContent = 'Stop'; $('#btnRec').classList.add('on'); $('#speedSub').textContent = 'Recording. Let it pass, then stop.';
    const t = setInterval(() => { if (st.rec) $('#speed').textContent = st.rec.seconds().toFixed(1) + ' s'; }, 100);
    const x = await st.rec.done; clearInterval(t); stream.getTracks().forEach(k => k.stop()); st.rec = null; $('#btnRec').textContent = 'Record'; $('#btnRec').classList.remove('on');
    show(analyse(x, ac.sampleRate));
  }
  $('#btnRec').onclick = rec;
  $('#btnFile').onclick = async () => {
const i = document.createElement('input'); i.type = 'file'; i.accept = 'audio/*,video/*';
    i.onchange = async () => { const file = i.files[0]; if (!file) return; try { const ac = ensure(); const buf = await ac.decodeAudioData(await file.arrayBuffer()); const x = buf.getChannelData(0); show(analyse(x.length > buf.sampleRate * 20 ? x.subarray(0, buf.sampleRate * 20) : x, buf.sampleRate)); } catch (e) { toast('Could not read that file.'); } }; i.click();
  };
  // a made-up car with a 4-stroke engine note, passing 6 m away
  function demo(vkmh) {
    const sr = 44100, dur = 6, v = vkmh / 3.6, c = C(), x = new Float32Array(sr * dur), d0 = 6, tp = 3;
    const H = [1, .55, .8, .4, .5, .3, .35, .2, .25, .15, .12, .1], base = 92; const ph = new Float64Array(H.length);
    for (let i = 0; i < x.length; i++) {
      const t = i / sr, s = v * (t - tp), r = Math.hypot(s, d0), cos = -s / r, k = c / (c - v * cos);
      let y = 0; for (let h = 0; h < H.length; h++) { ph[h] += 2 * Math.PI * base * (h + 1) * k / sr; y += H[h] * Math.sin(ph[h]); }
      x[i] = y * 2.5 / r + (Math.random() - .5) * .02;
    }
    return { x, sr };
  }
  $('#btnDemo2').onclick = () => { const v = 40 + Math.round(Math.random() * 60); const { x, sr } = demo(v); const res = analyse(x, sr); show(res); toast(`The made-up car was doing ${v} km/h.`); if (st.ac || true) { try { const ac = ensure(); const b = ac.createBuffer(1, x.length, sr); b.copyToChannel(x, 0); const s = ac.createBufferSource(); s.buffer = b; const gn = ac.createGain(); gn.gain.value = .3; s.connect(gn); gn.connect(ac.destination); s.start(); } catch (e) { } } return res; };
  $('#btnLog').onclick = () => P.open('Log', b => {
    if (!st.log.length) return P.note(b, 'Speeds you measure are listed here.');
    const ul = el('ul', 'list'); st.log.forEach(l => { const li = el('li'); li.innerHTML = `<div>${fmt(l.v)}<small>${Kit.when(l.t)} · ${l.sure} confidence</small></div>`; ul.appendChild(li); }); b.appendChild(ul);
    P.button(b, 'Save CSV', () => Kit.download(new Blob([Files.csv([['time', 'speed_kmh', 'confidence']].concat(st.log.map(l => [new Date(l.t).toISOString(), (l.v * 3.6).toFixed(1), l.sure])))], { type: 'text/csv' }), 'doppler-log.csv'));
  });
  $('#btnSet').onclick = () => P.open('Doppler', b => {
    P.range(b, 'Air temperature', 'temp', -10, 45, 1, v => v + ' °C', 'Sound is a little faster in warm air.');
    P.opts(b, 'Units', 'unit', [['kmh', 'km/h'], ['mph', 'mph']]);
    P.range(b, 'Longest recording', 'maxSec', 4, 20, 1, v => v + ' s');
    P.grp(b, 'How it works');
    P.note(b, 'Coming towards you, every tone a vehicle makes is squeezed up in pitch by a factor of c/(c−v); going away, it is stretched down by c/(c+v). Doppler finds the loudest moment, when it passes, then compares the whole spectrum a second before with the whole spectrum a second after on a logarithmic scale, where the drop is the same shift for every tone. From that ratio r, the speed is v = c(r−1)/(r+1).');
    P.note(b, 'It assumes a steady engine note and that the vehicle passes fairly close to you. Changing gear or braking while passing will throw it off.');
  });
  addEventListener('resize', () => drawSpec(st.res));
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  drawSpec(null);
  window.__doppler = { analyse, demo, show, st, S };
})();
