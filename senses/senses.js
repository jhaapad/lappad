/* Senses: five small adaptive tests of your own perception. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { test: 'hear', vol: .35 };
  const store = Kit.store('senses.v1', D), S = store.set, persist = () => store.save();
  store.data.res = store.data.res || {};
  const P = Kit.panel(S, persist);
  const A = $('#arena');
  let ac = null, run = 0;
  const audio = () => { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; };
  function tone(f, secs, vol, when) {
    const a = audio(), o = a.createOscillator(), g = a.createGain(), t = (when || a.currentTime) + .02;
    o.frequency.value = f; o.connect(g).connect(a.destination);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .03); g.gain.setValueAtTime(vol, t + secs - .04); g.gain.linearRampToValueAtTime(0, t + secs);
    o.start(t); o.stop(t + secs + .05); return o;
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const html = h => { A.innerHTML = h; return A; };

  const TESTS = {
    hear: { name: 'Hearing', unit: 'Hz', better: 'high', fmt: v => (v / 1000).toFixed(1) + ' kHz', typ: '12 to 17 kHz', start: hearing,
      info: 'A tone climbs slowly from 8 kHz. Tap the moment it disappears. Two climbs, averaged.' },
    pitch: { name: 'Pitch', unit: 'cents', better: 'low', fmt: v => v.toFixed(v < 10 ? 1 : 0) + ' cents', typ: '10 to 30 cents', start: pitch,
      info: 'Two tones, one after the other. Which was higher? The gap shrinks as you get them right.' },
    colour: { name: 'Colour', unit: 'ΔE', better: 'low', fmt: v => v.toFixed(1), typ: '2 to 4', start: colour,
      info: 'One tile is a slightly different colour. Find it. The difference shrinks as you get them right.' },
    time: { name: '10 seconds', unit: 's', better: 'close', fmt: v => v.toFixed(2) + ' s', typ: '8 to 12 s', start: tenSecs,
      info: 'Press Start, then press again when you think ten seconds have passed. No counting out loud.' },
    react: { name: 'Reaction', unit: 'ms', better: 'low', fmt: v => Math.round(v) + ' ms', typ: '200 to 270 ms', start: reaction,
      info: 'Wait for green, then tap as fast as you can. Five rounds; the middle one counts.' }
  };
  function save(k, v, extra) {
    const r = store.data.res[k] = store.data.res[k] || []; r.unshift(Object.assign({ t: Date.now(), v }, extra || {})); store.data.res[k] = r.slice(0, 60); persist(); stats();
  }
  function best(k) {
    const r = store.data.res[k] || []; if (!r.length) return null; const T = TESTS[k];
    return r.reduce((b, x) => T.better === 'high' ? (x.v > b.v ? x : b) : T.better === 'low' ? (x.v < b.v ? x : b) : (Math.abs(x.v - 10) < Math.abs(b.v - 10) ? x : b));
  }
  function stats() {
    const k = S.test, T = TESTS[k], r = store.data.res[k] || [], b = best(k);
    $('#sLast').textContent = r.length ? T.fmt(r[0].v) : '–'; $('#sBest').textContent = b ? T.fmt(b.v) : '–'; $('#sTyp').textContent = T.typ; $('#sN').textContent = r.length;
  }
  function menu() {
    const box = $('#tests'); box.innerHTML = '';
    Object.entries(TESTS).forEach(([k, T]) => { const b = el('button', 'chip', esc(T.name)); b.setAttribute('aria-pressed', S.test === k); b.onclick = () => { S.test = k; persist(); menu(); intro(); }; box.appendChild(b); });
    stats();
  }
  function intro() {
    run++; const T = TESTS[S.test];
    html(`<h3>${esc(T.name)}</h3><p>${esc(T.info)}</p><button class="go" id="go">Begin</button>`);
    $('#go').onclick = () => T.start(++run);
  }

  /* ---------- hearing: the highest tone you can hear ---------- */
  const AGES = [[19000, 'under 20'], [17400, 'under 25'], [16000, 'under 30'], [15000, 'under 40'], [12000, 'under 50'], [10000, 'under 60'], [8000, 'any age']];
  async function hearing(id) {
    const got = [];
    for (let rep = 0; rep < 2; rep++) {
      html(`<h3>Climb ${rep + 1} of 2</h3><div class="big" id="hf">8.0 kHz</div><div class="meter"><i id="hm"></i></div><button class="go" id="gone">I can't hear it now</button><p>Can't hear anything at all? Turn the volume up a little.</p>`);
      const a = audio(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime + .05, dur = 26;
      o.frequency.setValueAtTime(8000, t); o.frequency.exponentialRampToValueAtTime(21000, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(S.vol, t + .2); o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
      const f = await new Promise(res => {
        let over = false; const fin = v => { over = true; res(v); };
        const show = () => { if (over) return; if (id !== run) return fin(null); const e = Math.min(dur, a.currentTime - t), fr = 8000 * Math.pow(21000 / 8000, e / dur); $('#hf').textContent = (fr / 1000).toFixed(1) + ' kHz'; $('#hm').style.width = (e / dur * 100) + '%'; if (e >= dur) return fin(21000); requestAnimationFrame(show); };
        $('#gone').onclick = () => fin(8000 * Math.pow(21000 / 8000, Math.max(0, a.currentTime - t) / dur)); show();
      });
      try { g.gain.cancelScheduledValues(a.currentTime); g.gain.setValueAtTime(0, a.currentTime); o.stop(); } catch (e) {}
      if (f == null || id !== run) return; got.push(f); await wait(700); if (id !== run) return;
    }
    const v = (got[0] + got[1]) / 2, band = AGES.find(([f]) => v >= f) || [0, 'below 8 kHz'];
    save('hear', v);
    html(`<h3>You heard up to</h3><div class="big">${(v / 1000).toFixed(1)} kHz</div><p>That is typical of ears <b>${esc(band[1])}</b>. The top of hearing drops with age and loud noise; a phone speaker can also run out before your ears do, so try headphones.</p><p>Two climbs: ${got.map(x => (x / 1000).toFixed(1)).join(' and ')} kHz${Math.abs(got[0] - got[1]) > 1500 ? '. They differ a lot; try again in a quiet room.' : '.'}</p><button class="go" id="go">Again</button>`);
    $('#go').onclick = () => hearing(++run);
  }

  /* ---------- pitch: two tones, which is higher (2 down, 1 up) ---------- */
  async function pitch(id) {
    let cents = 60, right = 0, dir = 0, revs = [], n = 0;
    while (revs.length < 8 && n < 60) {
      if (id !== run) return;
      n++; const base = 400 * Math.pow(2, Math.random() * 1.2), up = Math.random() < .5, f2 = base * Math.pow(2, (up ? 1 : -1) * cents / 1200);
      html(`<h3>Which was higher?</h3><p>Round ${n} · gap ${cents.toFixed(1)} cents</p><div class="row"><button class="pick" id="p1" disabled>First</button><button class="pick" id="p2" disabled>Second</button></div><button class="chip" id="rep">Play again</button>`);
      const play = () => { const a = audio(), t = a.currentTime + .05; tone(base, .45, S.vol, t); tone(f2, .45, S.vol, t + .7); };
      play(); $('#rep').onclick = play; await wait(1250); if (id !== run) return;
      $('#p1').disabled = $('#p2').disabled = false;
      const ans = await new Promise(r => { $('#p1').onclick = () => r(false); $('#p2').onclick = () => r(true); });
      if (id !== run) return; const ok = ans === up;
      A.querySelector(ans ? '#p2' : '#p1').style.borderColor = ok ? '#7dffb0' : '#ff5c7a';
      await wait(350);
      if (ok) { right++; if (right === 2) { right = 0; if (dir === 1) revs.push(cents); dir = -1; cents = Math.max(.5, cents / 1.4); } }
      else { right = 0; if (dir === -1) revs.push(cents); dir = 1; cents = Math.min(200, cents * 1.4); }
    }
    const last = revs.slice(2), v = Math.exp(last.reduce((s, x) => s + Math.log(x), 0) / last.length);
    save('pitch', v);
    const word = v < 5 ? 'finer than most trained musicians' : v < 12 ? 'very fine, like a trained musician' : v < 30 ? 'about average' : v < 80 ? 'a bit coarser than average' : 'coarse; tired ears or a noisy room can do that';
    html(`<h3>You can tell apart</h3><div class="big">${v.toFixed(v < 10 ? 1 : 0)} cents</div><p>A semitone is 100 cents. That is ${(v / 100 * 5.95).toFixed(2)}% in frequency: ${esc(word)}.</p><button class="go" id="go">Again</button>`);
    $('#go').onclick = () => pitch(++run);
  }

  /* ---------- colour: odd tile out, shrinking difference ---------- */
  function lab2rgb(L, a, b) {
    let y = (L + 16) / 116, x = a / 500 + y, z = y - b / 200;
    const f = t => t ** 3 > .008856 ? t ** 3 : (t - 16 / 116) / 7.787; x = .95047 * f(x); y = f(y); z = 1.08883 * f(z);
    let r = x * 3.2406 + y * -1.5372 + z * -.4986, g = x * -.9689 + y * 1.8758 + z * .0415, bb = x * .0557 + y * -.204 + z * 1.057;
    const c = v => Math.max(0, Math.min(255, Math.round(255 * (v > .0031308 ? 1.055 * v ** (1 / 2.4) - .055 : 12.92 * v))));
    return `rgb(${c(r)},${c(g)},${c(bb)})`;
  }
  async function colour(id) {
    let dE = 16, right = 0, dir = 0, revs = [], n = 0;
    while (revs.length < 8 && n < 50) {
      if (id !== run) return; n++;
      const L = 55 + Math.random() * 20, h = Math.random() * Math.PI * 2, C = 25 + Math.random() * 20, a = C * Math.cos(h), b = C * Math.sin(h);
      const ang = Math.random() * Math.PI * 2, odd = Math.floor(Math.random() * 16), base = lab2rgb(L, a, b), other = lab2rgb(L, a + dE * Math.cos(ang), b + dE * Math.sin(ang));
      html(`<h3>Tap the odd one</h3><p>Round ${n} · difference ${dE.toFixed(1)}</p><div class="grid" id="g" style="grid-template-columns:repeat(4,1fr)"></div>`);
      const g = $('#g'); for (let i = 0; i < 16; i++) { const t = el('button'); t.style.background = i === odd ? other : base; t.dataset.i = i; t.setAttribute('aria-label', 'Tile ' + (i + 1)); g.appendChild(t); }
      const pick = await new Promise(r => g.onclick = e => { if (e.target.dataset.i != null) r(+e.target.dataset.i); });
      if (id !== run) return; const ok = pick === odd; g.children[odd].style.outline = `4px solid ${ok ? '#7dffb0' : '#ff5c7a'}`; await wait(ok ? 250 : 700);
      if (ok) { right++; if (right === 2) { right = 0; if (dir === 1) revs.push(dE); dir = -1; dE = Math.max(.4, dE / 1.35); } }
      else { right = 0; if (dir === -1) revs.push(dE); dir = 1; dE = Math.min(40, dE * 1.35); }
    }
    const last = revs.slice(2), v = Math.exp(last.reduce((s, x) => s + Math.log(x), 0) / last.length);
    save('colour', v);
    html(`<h3>Smallest difference you saw</h3><div class="big">ΔE ${v.toFixed(1)}</div><p>ΔE is the standard unit of colour difference. Around 2.3 is the smallest step most people notice side by side; under 2 is a keen eye. Screen brightness and night mode change the result.</p><button class="go" id="go">Again</button>`);
    $('#go').onclick = () => colour(++run);
  }

  /* ---------- ten seconds ---------- */
  function tenSecs(id) {
    html(`<h3>Ten seconds</h3><p>Press Start, look away from the clock, and press Stop when you feel ten seconds have passed.</p><button class="go" id="b">Start</button>`);
    let t0 = 0; $('#b').onclick = () => {
      if (!t0) { t0 = performance.now(); $('#b').textContent = 'Stop'; A.querySelector('p').textContent = 'Counting in your head...'; return; }
      const v = (performance.now() - t0) / 1000; save('time', v);
      const err = (v - 10) / 10 * 100, r = store.data.res.time, avg = r.slice(0, 5).reduce((s, x) => s + x.v, 0) / Math.min(5, r.length);
      html(`<h3>You stopped at</h3><div class="big">${v.toFixed(2)} s</div><p>${Math.abs(err) < 3 ? 'Spot on.' : err > 0 ? `${err.toFixed(0)}% long: your inner clock runs slow right now.` : `${(-err).toFixed(0)}% short: your inner clock runs fast right now.`} Stress, heat and caffeine tend to make time feel longer, so people stop early. ${r.length > 2 ? `Your last ${Math.min(5, r.length)} average ${avg.toFixed(2)} s.` : ''}</p><button class="go" id="go">Again</button>`);
      $('#go').onclick = () => tenSecs(++run);
    };
  }

  /* ---------- reaction ---------- */
  async function reaction(id) {
    const times = [];
    for (let i = 0; i < 5; i++) {
      if (id !== run) return;
      html(`<button class="react" id="z" style="background:#7a1630">Wait for green<br>round ${i + 1} of 5</button>`);
      const z = $('#z'); let early = false, go = 0;
      const tm = setTimeout(() => { go = performance.now(); z.style.background = '#14a35a'; z.innerHTML = 'TAP!'; }, 1400 + Math.random() * 2600);
      const v = await new Promise(r => z.onpointerdown = () => { if (!go) { early = true; clearTimeout(tm); r(null); } else r(performance.now() - go); });
      if (early) { z.style.background = '#444'; z.innerHTML = 'Too soon. Again.'; await wait(900); i--; continue; }
      times.push(v); z.innerHTML = Math.round(v) + ' ms'; await wait(700);
    }
    const sorted = times.slice().sort((a, b) => a - b), v = sorted[2]; save('react', v);
    html(`<h3>Your reaction time</h3><div class="big">${Math.round(v)} ms</div><p>The middle of five: ${times.map(Math.round).join(', ')} ms. Typical on a phone is 200 to 270 ms, and the screen itself adds 20 to 50 ms. Tiredness shows up here first.</p><button class="go" id="go">Again</button>`);
    $('#go').onclick = () => reaction(++run);
  }

  /* ---------- history, settings ---------- */
  function hist() {
    P.open('History', b => {
      let any = false;
      Object.entries(TESTS).forEach(([k, T]) => {
        const r = store.data.res[k] || []; if (!r.length) return; any = true;
        P.grp(b, T.name); const ul = el('ul', 'list'); r.slice(0, 12).forEach(x => ul.appendChild(el('li', '', `<div><b>${esc(T.fmt(x.v))}</b><small>${Kit.when(x.t)}</small></div>`))); b.appendChild(ul);
      });
      if (!any) P.note(b, 'Results show here after your first test.');
      else P.button(b, 'Clear all results', () => { if (confirm('Clear all results?')) { store.data.res = {}; persist(); stats(); hist(); } });
    });
  }
  $('#btnHist').onclick = hist;
  $('#btnSet').onclick = () => P.open('Settings', b => {
    P.range(b, 'Tone volume', 'vol', .05, .8, .05, v => Math.round(v * 100) + '%', 'Keep it comfortable. For hearing, set the phone volume once and leave it.');
    P.button(b, 'Play a test tone', () => tone(1000, .6, S.vol));
    P.grp(b, 'How it works');
    P.note(b, 'Pitch and colour use a staircase: two right answers make it harder, one wrong answer makes it easier. After eight turns of direction the result is the average of the last six. The hearing ages are a rough guide from common hearing charts, not a diagnosis.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); audio(); };
  if (store.data.seen) $('#start').hidden = true;
  menu(); intro();
  window.__senses = { S, TESTS, save, lab2rgb, run: () => run };
})();
