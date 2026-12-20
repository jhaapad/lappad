/* Typeprint: keystroke rhythm. Flight times between consecutive characters (and key hold times where the
   keyboard reports them) for a fixed phrase; scaled Manhattan distance against the enrolled samples. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { phrase: 'the quick brown fox jumps' };
  const store = Kit.store('typeprint.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const NEED = 5;
  const st = { mode: store.data.samples && store.data.samples.length >= NEED ? 'test' : 'teach', samples: store.data.samples || [], cur: null, down: {}, last: null };
  function fresh() { st.cur = { times: [], holds: [], start: 0, t0: 0 }; }
  fresh();
  const box = $('#box');
  function phraseView() { const v = box.value, p = S.phrase; $('#phrase').innerHTML = [...p].map((c, i) => `<span class="${i < v.length ? (v[i] === c ? 'ok' : 'bad') : i === v.length ? 'cur' : ''}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join(''); }
  box.addEventListener('keydown', e => { if (e.key && e.key.length === 1) st.down[e.code || e.key] = performance.now(); });
  box.addEventListener('keyup', e => { const k = e.code || e.key, t0 = st.down[k]; if (t0 != null && e.key && e.key.length === 1) { st.cur.holds.push(performance.now() - t0); delete st.down[k]; } });
  box.addEventListener('input', e => {
    const v = box.value, now = performance.now();
    if (!S.phrase.startsWith(v)) { // a mistake: start this sample again
      if (v.length > 0) { $('#msg').className = 'msg'; $('#msg').textContent = 'A slip. Start the phrase again.'; } box.value = ''; fresh(); phraseView(); return;
    }
    if (v.length === 1) { st.cur = { times: [now], holds: st.cur.holds.slice(-1), start: now }; }
    else st.cur.times[v.length - 1] = now;
    phraseView();
    if (v === S.phrase) done();
  });
  function features(c) { const f = []; for (let i = 1; i < c.times.length; i++) f.push(c.times[i] - c.times[i - 1]); return f; }
  function model() { const F = st.samples.map(s => s.f), n = F[0].length, mu = [], sd = []; for (let i = 0; i < n; i++) { const xs = F.map(f => f[i]), m = xs.reduce((a, b) => a + b) / xs.length; mu.push(m); sd.push(Math.max(25, Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, xs.length - 1)))); } return { mu, sd }; }
  function dist(f, m) { let s = 0; for (let i = 0; i < f.length; i++) s += Math.abs(f[i] - m.mu[i]) / m.sd[i]; return s / f.length; }
  // how far each teaching sample sits from the others gives the bar for "you"
  function threshold() { const ds = st.samples.map((s, i) => { const rest = st.samples.filter((_, j) => j !== i); const keep = st.samples; st.samples = rest; const m = model(); st.samples = keep; return dist(s.f, m); }); const m = ds.reduce((a, b) => a + b) / ds.length, sd = Math.sqrt(ds.reduce((a, b) => a + (b - m) ** 2, 0) / ds.length); return { m, cut: m + 2 * sd + .35 }; }
  function done() {
    const f = features(st.cur), secs = (st.cur.times[st.cur.times.length - 1] - st.cur.times[0]) / 1000, wpm = Math.round(S.phrase.length / 5 / (secs / 60));
    $('#sWpm').textContent = isFinite(wpm) ? wpm : '–';
    if (st.mode === 'teach') {
      st.samples.push({ f, hold: avg(st.cur.holds) }); store.data.samples = st.samples; persist();
      $('#msg').className = 'msg'; $('#msg').innerHTML = st.samples.length >= NEED ? '<b>Learned</b>Now test it: type it again, or hand it to someone else.' : `Got it. ${NEED - st.samples.length} more, at your normal speed.`;
      if (st.samples.length >= NEED) setMode('test');
      draw(f);
    } else {
      const m = model(), d = dist(f, m), th = threshold(), score = Math.max(0, Math.min(100, Math.round(100 * (1 - (d - th.m) / (th.cut * 1.8 - th.m)))));
      const verdict = d <= th.cut ? ['yes', 'Sounds like you'] : d <= th.cut * 1.5 ? ['maybe', 'Not sure'] : ['no', 'Someone else?'];
      $('#msg').className = 'msg ' + verdict[0]; $('#msg').innerHTML = `<b>${verdict[1]}</b>Rhythm match ${score}%`; $('#sMatch').textContent = score + '%';
      draw(f, m);
    }
    box.value = ''; fresh(); setTimeout(phraseView, 0); count();
  }
  const avg = a => a.length ? a.reduce((x, y) => x + y) / a.length : null;
  function setMode(m) { st.mode = m; $('#sStage').textContent = m === 'teach' ? 'Teach' : 'Test'; $('#btnMode').textContent = m === 'teach' ? (st.samples.length >= NEED ? 'Now test it' : 'Teaching…') : 'Teach it again'; $('#btnMode').disabled = m === 'teach' && st.samples.length < NEED; box.placeholder = m === 'teach' ? 'Type the phrase above' : 'Type it again, or hand it over'; count(); }
  function count() { $('#sCount').textContent = Math.min(st.samples.length, NEED) + '/' + NEED; }
  $('#btnMode').onclick = () => { if (st.mode === 'test') { st.samples = []; store.data.samples = []; persist(); setMode('teach'); $('#msg').textContent = 'Type the phrase five times.'; } else setMode('test'); box.focus(); };
  $('#btnReset').onclick = () => { st.samples = []; store.data.samples = []; persist(); setMode('teach'); $('#msg').textContent = ''; draw(); };
  const cv = $('#cv'), g = cv.getContext('2d');
  function draw(f, m) {
    const d = Math.min(2, devicePixelRatio || 1), R = cv.getBoundingClientRect(); cv.width = R.width * d; cv.height = R.height * d; const W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    m = m || (st.samples.length ? model() : null); if (!f && !m) { g.fillStyle = 'rgba(255,255,255,.35)'; g.font = `${13 * d}px system-ui`; g.textAlign = 'center'; g.fillText('Your rhythm appears here', W / 2, H / 2); return; }
    const n = S.phrase.length - 1, bw = W / n, mx = Math.max(400, ...(f || []), ...(m ? m.mu.map((x, i) => x + 2 * m.sd[i]) : []));
    const y = v => H - 18 * d - Math.min(1, v / mx) * (H - 30 * d);
    if (m) for (let i = 0; i < n; i++) { g.fillStyle = 'rgba(112,224,255,.14)'; g.fillRect(i * bw + 1, y(m.mu[i] + m.sd[i]), bw - 2, y(Math.max(0, m.mu[i] - m.sd[i])) - y(m.mu[i] + m.sd[i])); g.fillStyle = 'rgba(112,224,255,.6)'; g.fillRect(i * bw + 1, y(m.mu[i]) - d, bw - 2, 2 * d); }
    if (f) f.forEach((v, i) => { const off = m ? Math.abs(v - m.mu[i]) / m.sd[i] : 0; g.fillStyle = off > 2.5 ? '#ff7ad0' : '#ffffff'; g.fillRect(i * bw + bw * .3, y(v), bw * .4, H - 18 * d - y(v)); });
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `${11 * d}px ui-monospace, monospace`; g.textAlign = 'center'; [...S.phrase].slice(1).forEach((c, i) => g.fillText(c === ' ' ? '␣' : c, i * bw + bw / 2, H - 4 * d));
  }
  $('#btnSet').onclick = () => P.open('Typeprint', b => {
    const w = el('label', 'set'); w.innerHTML = '<div class="lab"><span>Phrase</span></div><div class="help">Changing it clears what Typeprint has learned. 20 to 40 letters works best.</div>'; const i = el('input'); i.type = 'text'; i.value = S.phrase; i.onchange = () => { const v = i.value.trim().toLowerCase(); if (v.length < 8) return toast('Use at least 8 characters.'); S.phrase = v; st.samples = []; store.data.samples = []; persist(); setMode('teach'); phraseView(); draw(); }; w.appendChild(i); b.appendChild(w);
    P.grp(b, 'How it works'); P.note(b, 'For every pair of letters in the phrase, Typeprint times the gap between them. From your five samples it learns your usual gap and how much it varies for each pair. A new sample is scored by how many of your usual spreads each gap sits from your usual gap, on average. This "scaled Manhattan distance" is one of the classic methods in keystroke research.');
  });
  addEventListener('resize', () => draw());
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); box.focus(); };
  if (store.data.seen) $('#start').hidden = true;
  setMode(st.mode); phraseView(); draw();
  window.__tp = { st, S, done, model, dist, threshold, setMode, box };
})();
