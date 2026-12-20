/* Whisper: 16-tone FSK. A start pattern on two marker tones, then length, bytes (two tones each) and a CRC-16. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { mode: 'clear', vol: .7 };
  const store = Kit.store('whisper.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const MODES = { clear: { name: 'Clear tones', f0: 1200, df: 120, mark: [900, 1050], T: .075 }, high: { name: 'High tones', f0: 16000, df: 140, mark: [15500, 15700], T: .09 } };
  const M = () => MODES[S.mode] || MODES.clear;
  const st = { view: 'send', got: store.data.got || [], ac: null, listening: false, buf: null };
  const ensure = () => { if (!st.ac) st.ac = new (window.AudioContext || window.webkitAudioContext)(); if (st.ac.state === 'suspended') st.ac.resume(); return st.ac; };

  function crc16(bytes) { let c = 0xffff; for (const b of bytes) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1; c &= 0xffff; } return c; }
  // message → tone list (frequencies), one per symbol
  function encode(text, m) {
    const bytes = [...new TextEncoder().encode(text)].slice(0, 200), c = crc16(bytes), all = [bytes.length, ...bytes, c >> 8, c & 255], tones = [];
    for (let i = 0; i < 4; i++) tones.push(m.mark[i % 2]);
    all.forEach(b => { tones.push(m.f0 + (b >> 4) * m.df, m.f0 + (b & 15) * m.df); });
    return tones;
  }
  function render(tones, m, sr) {
    const ns = Math.round(m.T * sr), out = new Float32Array(ns * (tones.length + 2)), ramp = Math.round(sr * .006); let ph = 0;
    tones.forEach((f, k) => { for (let i = 0; i < ns; i++) { ph += 2 * Math.PI * f / sr; const e = Math.min(1, i / ramp, (ns - i) / ramp); out[ns + k * ns + i] = Math.sin(ph) * e * .8; } });
    return out;
  }
  // decoding: Goertzel power on every tone, frame by frame, a quarter symbol apart
  function goertzel(x, s0, n, f, sr) { const k = 2 * Math.cos(2 * Math.PI * f / sr); let a = 0, b = 0; for (let i = 0; i < n; i++) { const w = .5 - .5 * Math.cos(2 * Math.PI * i / (n - 1)); const c = (x[s0 + i] || 0) * w + k * a - b; b = a; a = c; } return a * a + b * b - k * a * b; }
  function decode(x, sr, m) {
    const ns = Math.round(m.T * sr), hop = Math.round(ns / 4), win = Math.round(ns * .5), freqs = [...Array(16)].map((_, i) => m.f0 + i * m.df).concat(m.mark), out = [];
    const nf = Math.floor((x.length - ns) / hop); if (nf < 8) return out;
    const best = new Int8Array(nf), pw = new Float32Array(nf);
    for (let j = 0; j < nf; j++) { let bi = -1, bp = 0, tot = 0; for (let q = 0; q < freqs.length; q++) { const p = goertzel(x, j * hop + (ns - win) / 2 | 0, win, freqs[q], sr); tot += p; if (p > bp) { bp = p; bi = q; } } best[j] = bp > tot * .45 ? bi : -1; pw[j] = bp; }
    // find the start pattern: marker A, B, A, B on consecutive symbols
    for (let j = 0; j + 16 < nf; j++) {
      if (best[j] !== 16) continue;
      let ok = true; for (let s = 0; s < 4; s++) { const k = j + s * 4 + 1; if (best[k] !== 16 + (s % 2) && best[k + 1] !== 16 + (s % 2)) { ok = false; break; } } if (!ok) continue;
      // the end of the last marker symbol, then read symbols at their centres
      let e = j + 13; while (e < nf && (best[e] === 17 || best[e] === 16)) e++;
      const startSample = (e * hop) + Math.round((ns - win) / 2) - Math.round(ns * .25); // nudge to the symbol boundary
      const sym = k => { const c = startSample + k * ns + Math.round(ns * .25); let bq = 0, bp = -1; for (let q = 0; q < 16; q++) { const p = goertzel(x, c, win, freqs[q], sr); if (p > bp) { bp = p; bq = q; } } return bq; };
      const byte = k => (sym(2 * k) << 4) | sym(2 * k + 1);
      if (startSample + 2 * ns > x.length) break;
      const len = byte(0); if (!len || startSample + (2 * len + 6) * ns > x.length + ns) continue;
      const bytes = []; for (let k = 1; k <= len; k++) bytes.push(byte(k));
      const c = (byte(len + 1) << 8) | byte(len + 2);
      if (c === crc16(bytes)) { try { out.push({ text: new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)), end: startSample + (2 * len + 6) * ns }); j = Math.floor((startSample + (2 * len + 6) * ns) / hop); } catch (er) { } }
    }
    return out;
  }

  /* ---------- sending ---------- */
  function info() { const t = $('#msg').value, n = new TextEncoder().encode(t).length; $('#sLen').textContent = [...t].length; $('#sTime').textContent = ((4 + 2 * (n + 3)) * M().T + .2).toFixed(1) + ' s'; $('#sMode').textContent = S.mode === 'clear' ? 'Clear' : 'High'; $('#btnMode').textContent = M().name; $('#meta').textContent = n > 200 ? 'Too long: it will be cut short.' : ''; }
  $('#msg').addEventListener('input', info);
  async function send() {
    const t = $('#msg').value.trim(); if (!t) return toast('Type a message first.');
    const ac = ensure(), x = render(encode(t, M()), M(), ac.sampleRate), b = ac.createBuffer(1, x.length, ac.sampleRate); b.copyToChannel(x, 0);
    const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = S.vol; s.buffer = b; s.connect(g); g.connect(ac.destination); s.start();
    $('#btnGo').textContent = 'Playing…'; $('#btnGo').disabled = true; s.onended = () => { $('#btnGo').textContent = 'Play it'; $('#btnGo').disabled = false; };
  }

  /* ---------- listening ---------- */
  const cv = $('#cv'), g = cv.getContext('2d');
  async function listen() {
    if (st.listening) return stopListen();
    const ac = ensure(); let stream; try { stream = await DSP.mic(); } catch (e) { return toast('The microphone is blocked. Allow it to listen.'); }
    st.stream = stream; st.listening = true; $('#btnGo').textContent = 'Stop listening'; $('#btnGo').classList.add('on');
    const src = ac.createMediaStreamSource(stream), sp = ac.createScriptProcessor(4096, 1, 1), mute = ac.createGain(); mute.gain.value = 0;
    const sr = ac.sampleRate, keep = sr * 30; st.buf = new Float32Array(0); let since = 0;
    sp.onaudioprocess = e => {
      const d = e.inputBuffer.getChannelData(0), nb = new Float32Array(Math.min(keep, st.buf.length + d.length)); const tail = st.buf.subarray(Math.max(0, st.buf.length + d.length - keep)); nb.set(tail); nb.set(d, tail.length); st.buf = nb; since += d.length;
      bars(d, sr);
      if (since > sr * .5) { since = 0; const got = decode(st.buf, sr, M()); if (got.length) { got.forEach(m => receive(m.text)); st.buf = st.buf.subarray(Math.min(st.buf.length, got[got.length - 1].end)); } }
    };
    src.connect(sp); sp.connect(mute); mute.connect(ac.destination); st.nodes = [src, sp];
    showHeard();
  }
  function stopListen() { st.listening = false; (st.nodes || []).forEach(n => { try { n.disconnect(); } catch (e) { } }); if (st.stream) st.stream.getTracks().forEach(t => t.stop()); $('#btnGo').textContent = 'Listen'; $('#btnGo').classList.remove('on'); }
  function bars(d, sr) {
    const m = M(), dd = Math.min(2, devicePixelRatio || 1), R = cv.getBoundingClientRect(); cv.width = R.width * dd; cv.height = R.height * dd; const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    const fs = [...Array(16)].map((_, i) => m.f0 + i * m.df).concat(m.mark), ps = fs.map(f => goertzel(d, 0, Math.min(d.length, 2048), f, sr)), mx = Math.max(1e-6, ...ps);
    ps.forEach((p, i) => { const h = Math.sqrt(p / mx) * (H - 10 * dd); g.fillStyle = i >= 16 ? '#7ab6ff' : '#78f0c8'; g.fillRect(i * W / fs.length + 2 * dd, H - h, W / fs.length - 4 * dd, h); });
  }
  function receive(text) { if (st.got[0] && st.got[0].text === text && Date.now() - st.got[0].t < 5000) return; st.got.unshift({ text, t: Date.now() }); st.got = st.got.slice(0, 50); store.data.got = st.got; persist(); if (navigator.vibrate) navigator.vibrate([40, 40, 40]); showHeard(); toast('Message received.'); }
  function showHeard() {
    $('#sGot').textContent = st.got.length; const h = $('#heard'); if (st.view !== 'listen') return;
    h.innerHTML = st.got.length ? '' : `<div class="wait">${st.listening ? 'Listening. Play a message on the other device, close by.' : 'Tap Listen, then play a message on the other device.'}</div>`;
    st.got.forEach(m => { const d = el('div', 'got'); d.innerHTML = `<p>${esc(m.text)}</p><small>${Kit.when(m.t)}</small><div class="rowbtns"><button class="chip">Copy</button></div>`; d.querySelector('button').onclick = async () => { try { await navigator.clipboard.writeText(m.text); toast('Copied.'); } catch (e) { } }; h.appendChild(d); });
  }
  function setView(v) { st.view = v; document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); $('#pSend').hidden = v !== 'send'; $('#pListen').hidden = v !== 'listen'; if (v === 'send') { stopListen(); $('#btnGo').textContent = 'Play it'; } else { $('#btnGo').textContent = st.listening ? 'Stop listening' : 'Listen'; showHeard(); } }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  $('#btnGo').onclick = () => st.view === 'send' ? send() : listen();
  $('#btnMode').onclick = () => { S.mode = S.mode === 'clear' ? 'high' : 'clear'; persist(); info(); if (st.listening) { stopListen(); listen(); } toast(S.mode === 'high' ? 'High tones: quieter to people. Both devices must use the same setting.' : 'Clear tones: most reliable. Both devices must use the same setting.'); };
  $('#btnGot').onclick = () => setView('listen');
  $('#btnSet').onclick = () => P.open('Whisper', b => {
    P.range(b, 'Sending volume', 'vol', .1, 1, .05, v => Math.round(v * 100) + '%');
    P.grp(b, 'How it works'); P.note(b, 'Each byte of your message is sent as two short tones, chosen from sixteen pitches, after a start signal on two other pitches. The listener measures how strong each pitch is every few milliseconds, finds the start signal, then reads the tones in step. A checksum at the end means a garbled message is thrown away instead of shown wrong.');
    P.button(b, 'Clear received messages', () => { st.got = []; store.data.got = []; persist(); showHeard(); P.close(); });
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  info(); setView('send');
  window.__whisper = { encode, render, decode, MODES, S, receive };
})();
