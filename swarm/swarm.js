/* Swarm: every phone computes the same show from the wall clock and its seat number, so a crowd stays in step without talking to each other. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { seat: 1, n: 8, show: 'wave', sound: true, nudge: 0 };
  const store = Kit.store('swarm.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const SHOWS = { wave: 'Wave', rainbow: 'Rainbow', heart: 'Heartbeat', fire: 'Fireworks', chord: 'Walking chord', round: 'Round' };
  const BPM = 100, beatMs = 60000 / BPM;
  let ac = null, on = false, lastBeat = -1;
  // read seat, size and show from the link, so a shared link carries them
  (function fromHash() { const h = new URLSearchParams(location.hash.slice(1)); if (h.get('n')) S.n = Math.max(2, Math.min(64, +h.get('n') || S.n)); if (SHOWS[h.get('show')]) S.show = h.get('show'); })();
  function fill() {
    const sel = (id, list, v) => { const s = $(id); s.innerHTML = list.map(([k, t]) => `<option value="${k}">${t}</option>`).join(''); s.value = v; };
    sel('#selN', [...Array(63)].map((_, i) => [i + 2, i + 2]), S.n); if (S.seat > S.n) S.seat = S.n;
    sel('#selSeat', [...Array(S.n)].map((_, i) => [i + 1, i + 1]), S.seat); sel('#selShow', Object.entries(SHOWS), S.show);
    $('#seatBig').textContent = S.seat; $('#showName').textContent = SHOWS[S.show];
  }
  $('#selN').onchange = () => { S.n = +$('#selN').value; persist(); fill(); };
  $('#selSeat').onchange = () => { S.seat = +$('#selSeat').value; persist(); fill(); };
  $('#selShow').onchange = () => { S.show = $('#selShow').value; persist(); fill(); };
  const now = () => Date.now() + S.nudge;
  // colour for this seat at time t (ms); returns [h, s, l]
  function look(t) {
    const p = (S.seat - 1) / Math.max(1, S.n - 1), beat = t / beatMs, bar = beat / 4, k = S.seat - 1;
    switch (S.show) {
      case 'wave': { const front = (beat / 2) % 1.6 - .3, d = Math.abs(p - front); return [200 + 40 * Math.sin(bar), 90, Math.max(4, 62 - d * 260)]; }
      case 'rainbow': return [(p * 360 + beat * 45) % 360, 95, 52];
      case 'heart': { const ph = beat % 1, pulse = Math.exp(-ph * 9) + .6 * Math.exp(-Math.max(0, ph - .22) * 12) * (ph > .22 ? 1 : 0); return [350, 95, 6 + 50 * Math.min(1, pulse)]; }
      case 'fire': { const n = Math.floor(beat / 2), launch = Math.floor(hash(n) * S.n), dist = Math.abs(k - launch), age = (beat / 2 % 1) * 6 - dist * .6; return [hash(n * 3.1) * 360, 100, age > 0 && age < 1.4 ? 70 * Math.exp(-age * 2) : 3]; }
      case 'chord': { const step = Math.floor(beat) % S.n; return [40 + (Math.floor(bar) % 4) * 70, 90, step === k ? 60 : 10]; }
      case 'round': { const v = k % 4, step = Math.floor(beat) - v * 2; return [v * 90 + 20, 85, step >= 0 && step % 8 < 6 ? 30 + 25 * Math.exp(-(beat % 1) * 4) : 6]; }
    }
    return [0, 0, 10];
  }
  const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const CHORDS = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
  const ROUND = [0, 2, 4, 5, 7, 5, 4, 2];
  function sound(beat) {
    if (!S.sound || !ac) return; const k = S.seat - 1, bar = Math.floor(beat / 4), c = CHORDS[bar % 4], when = ac.currentTime + .02;
    let m = null, dur = .5, type = 'triangle', vol = .25;
    if (S.show === 'chord') { if (Math.floor(beat) % S.n === k) { m = 60 + c[k % 3] + 12 * Math.floor((k % 6) / 3); dur = .9; } }
    else if (S.show === 'round') { const v = k % 4, step = Math.floor(beat) - v * 2; if (step >= 0 && step % 8 < 6) m = 60 + 12 * (v % 2) + ROUND[step % 8]; }
    else if (S.show === 'heart') { m = 36; type = 'sine'; vol = .5; dur = .25; }
    else if (S.show === 'fire') { const n = Math.floor(beat / 2), launch = Math.floor(hash(n) * S.n); if (Math.floor(beat) % 2 === 1 && Math.abs(k - launch) <= 1) { m = 72 + Math.floor(hash(n * 5) * 12); type = 'sine'; } }
    else if (beat % 1 < .01 || true) { if (Math.floor(beat) % 4 === 0) { m = 48 + c[k % 3] + 12 * (k % 2); dur = 2.4; vol = .12; type = 'sine'; } }
    if (m == null) return;
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol, when + .01); g.gain.exponentialRampToValueAtTime(.0001, when + dur); o.connect(g); g.connect(ac.destination); o.start(when); o.stop(when + dur + .05);
  }
  function frame() {
    if (!on) return; const t = now(), [h, s, l] = look(t); $('#glow').style.background = `hsl(${h} ${s}% ${l}%)`;
    const beat = Math.floor(t / beatMs); if (beat !== lastBeat) { lastBeat = beat; sound(t / beatMs); }
    requestAnimationFrame(frame);
  }
  async function go() {
    if (on) { on = false; document.body.classList.remove('live'); $('#glow').style.background = '#111'; $('#btnGo').textContent = 'Join the show'; Kit.wake(false); return; }
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
    on = true; document.body.classList.add('live'); $('#btnGo').textContent = 'Leave'; Kit.wake(true);
    try { if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); } catch (e) { }
    toast('Tap the screen to leave.'); requestAnimationFrame(frame);
  }
  $('#btnGo').onclick = go; $('#glow').onclick = () => { if (on) go(); };
  $('#btnSound').onclick = () => { S.sound = !S.sound; persist(); $('#btnSound').setAttribute('aria-pressed', S.sound); };
  $('#btnSound').setAttribute('aria-pressed', S.sound);
  function link() { return location.origin + location.pathname + '#n=' + S.n + '&show=' + S.show; }
  $('#btnInvite').onclick = () => P.open('Invite', b => {
    P.note(b, `Everyone opens this link, keeps ${S.n} phones and the ${SHOWS[S.show].toLowerCase()} show, and picks their own seat, numbered left to right.`);
    try { const q = qrcode(0, 'M'); q.addData(link()); q.make(); const c = document.createElement('canvas'), n = q.getModuleCount(), s = 8; c.width = c.height = n * s; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000'; for (let r = 0; r < n; r++) for (let cc = 0; cc < n; cc++) if (q.isDark(r, cc)) x.fillRect(cc * s, r * s, s, s); c.className = 'qr'; b.appendChild(c); } catch (e) { }
    P.button(b, 'Share the link', async () => { const u = link(); try { if (navigator.share) return await navigator.share({ title: 'Join the Swarm', url: u }); } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(u); toast('Link copied.'); } catch (e) { prompt('Copy this link', u); } });
  });
  $('#btnNudge').onclick = () => P.open('Timing', b => {
    P.note(b, 'Phones set their clocks from the network, usually to within a few hundredths of a second. If one phone runs early or late, nudge it here until it flashes with its neighbours.');
    P.range(b, 'Nudge this phone', 'nudge', -500, 500, 10, v => (v > 0 ? '+' : '') + v + ' ms');
  });
  $('#btnSet').onclick = () => $('#btnNudge').click();
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  fill();
  window.__swarm = { S, look, go };
})();
