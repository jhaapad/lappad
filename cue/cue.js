/* Cue: an interview guide to tap through while recording. Keeps time per topic, stars moments, and gives timestamps. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { minutes: 45, offset: 0 };
  const store = Kit.store('cue.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const SAMPLE = `Warm-up: their day and work
- What does a usual day look like?
- How long have you done this work?
Getting there: how they travel
- Which route, and why?
- What does it cost each week?
Trouble on the way
- Can you tell me about a bad day?
- Who do you turn to?
Changes over time
- What is different from five years ago?
Hopes and plans
- What would make the biggest difference?
Closing: anything we missed`;
  // a session: { id, code, started, ended, guide: [{title, probes:[...]}], log: [{t, k:'topic'|'star'|'probe', i, j, note}] }
  const st = { s: null, timer: 0, open: -1 };
  const COLS = ['#68e1a0', '#78b7ff', '#ffb35c', '#ff7aa8', '#be96ff', '#ffd166', '#5ad1e6', '#ff8a5c', '#a3e05a', '#e6a0ff'];

  function parseGuide(text) {
    const g = [];
    text.split(/\r?\n/).forEach(l => {
      if (!l.trim()) return;
      const probe = /^\s+|^\s*[-*•–]\s*/.test(l) && g.length;
      const t = l.replace(/^\s*[-*•–]\s*/, '').replace(/^\s*\d+[.)]\s*/, '').trim();
      if (probe) g[g.length - 1].probes.push(t); else g.push({ title: t, probes: [] });
    });
    return g;
  }
  const guideText = () => store.data.guide || '';
  const fmt = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0'); };
  const now = () => Date.now();
  const elapsed = s => ((s.ended || now()) - s.started) / 1000;

  // seconds spent on each topic, from the log
  function spans(s) {
    const tl = s.log.filter(x => x.k === 'topic'), out = [];
    tl.forEach((x, n) => out.push({ i: x.i, a: x.t, b: n + 1 < tl.length ? tl[n + 1].t : elapsed(s) }));
    return out;
  }
  function perTopic(s) { const sec = s.guide.map(() => 0); spans(s).forEach(x => sec[x.i] += x.b - x.a); return sec; }
  function current(s) { const tl = s.log.filter(x => x.k === 'topic'); return tl.length ? tl[tl.length - 1].i : -1; }

  // ---------- live ----------
  function draw() {
    const s = st.s, g = s ? s.guide : parseGuide(guideText());
    const cur = s ? current(s) : -1, sec = s ? perTopic(s) : g.map(() => 0), covered = s ? new Set(s.log.filter(x => x.k === 'topic').map(x => x.i)) : new Set();
    const ticked = s ? new Set(s.log.filter(x => x.k === 'probe').map(x => x.i + ':' + x.j)) : new Set();
    $('#topics').innerHTML = g.length ? g.map((t, i) => `<div class="t${i === cur ? ' now' : ''}${covered.has(i) && i !== cur ? ' done' : ''}${i === st.open ? ' open' : ''}" data-i="${i}"><div class="h"><i></i><b>${esc(t.title)}</b><small>${sec[i] ? fmt(sec[i]) : ''}</small></div>${t.probes.length ? `<div class="probes">${t.probes.map((p, j) => `<button data-j="${j}" class="${ticked.has(i + ':' + j) ? 'on' : ''}">${esc(p)}</button>`).join('')}</div>` : ''}</div>`).join('')
      : '<p style="color:var(--dim);text-align:center;margin-top:30px">No guide yet. Tap Guide to write one.</p>';
    $('#sDone').textContent = covered.size + '/' + g.length; $('#sStars').textContent = s ? s.log.filter(x => x.k === 'star').length : 0;
    tick();
  }
  function tick() {
    const s = st.s;
    if (!s) { $('#clock').textContent = '00:00'; $('#sNow').textContent = '–'; $('#sLeft').textContent = fmt(S.minutes * 60).replace(/:00$/, 'm').replace(/^00:/, ''); $('#bar').innerHTML = ''; return; }
    const e = elapsed(s), cur = current(s), sp = spans(s);
    $('#clock').textContent = fmt(e + S.offset);
    $('#sNow').textContent = cur >= 0 ? fmt(sp[sp.length - 1].b - sp[sp.length - 1].a) : '–';
    const left = S.minutes * 60 - e; $('#sLeft').textContent = left >= 0 ? fmt(left) : '+' + fmt(-left);
    // pace: share of topics touched vs share of time used
    const g = s.guide, touched = new Set(s.log.filter(x => x.k === 'topic').map(x => x.i)).size, used = e / (S.minutes * 60);
    const pace = $('#pace');
    if (!g.length) pace.textContent = '';
    else if (s.ended) pace.textContent = 'Finished';
    else { const expect = Math.min(g.length, Math.floor(used * g.length)); const behind = touched + 1 < expect; pace.textContent = behind ? `Behind: ${g.length - touched} topics left, ${fmt(Math.max(0, left))} to go` : `${g.length - touched} topics left`; pace.classList.toggle('behind', behind); }
    const total = Math.max(e, S.minutes * 60);
    $('#bar').innerHTML = sp.map(x => `<span style="width:${100 * (x.b - x.a) / total}%;background:${COLS[x.i % COLS.length]}"></span>`).join('');
    const nowEl = document.querySelector('.t.now small'); if (nowEl && cur >= 0) nowEl.textContent = fmt(perTopic(s)[cur]);
  }
  function start() {
    const g = parseGuide(guideText()); if (!g.length) { openGuide(); return toast('Write your guide first.'); }
    st.s = { id: now().toString(36), code: store.data.code || '', started: now(), ended: 0, guide: g, log: [] };
    $('#btnGo').textContent = 'Pause'; $('#btnGo').classList.add('on'); Kit.wake(true);
    clearInterval(st.timer); st.timer = setInterval(tick, 500); save(); draw(); toast('Started. Start your recorder now if you have not.');
  }
  function save() { if (!st.s) return; const all = store.data.sessions || []; const k = all.findIndex(x => x.id === st.s.id); if (k >= 0) all[k] = st.s; else all.unshift(st.s); store.data.sessions = all.slice(0, 40); store.data.live = st.s.ended ? null : st.s.id; persist(); }
  function end() {
    if (!st.s) return; st.s.ended = now(); save(); clearInterval(st.timer); Kit.wake(false);
    $('#btnGo').textContent = 'Start'; $('#btnGo').classList.remove('on'); document.body.classList.remove('dim');
    const s = st.s; st.s = null; draw(); showAfter(s);
  }
  $('#topics').addEventListener('click', e => {
    const t = e.target.closest('.t'); if (!t) return; const i = +t.dataset.i, pb = e.target.closest('.probes button');
    if (!st.s) { st.open = st.open === i ? -1 : i; draw(); return; }
    if (pb) { const j = +pb.dataset.j, has = st.s.log.findIndex(x => x.k === 'probe' && x.i === i && x.j === j); if (has >= 0) st.s.log.splice(has, 1); else st.s.log.push({ t: elapsed(st.s), k: 'probe', i, j }); save(); draw(); return; }
    if (current(st.s) === i) return;
    st.s.log.push({ t: elapsed(st.s), k: 'topic', i }); if (navigator.vibrate) navigator.vibrate(15); save(); draw();
  });
  $('#btnGo').onclick = () => { if (!st.s) return start(); if (st.s.paused) { const gap = now() - st.s.paused; st.s.started += gap; st.s.paused = 0; $('#btnGo').textContent = 'Pause'; st.timer = setInterval(tick, 500); toast('Carrying on.'); } else { st.s.paused = now(); clearInterval(st.timer); $('#btnGo').textContent = 'Resume'; toast('Paused. Pause your recorder too, or the times will drift.'); } save(); };
  $('#btnStar').onclick = () => { if (!st.s) return toast('Start the interview first.'); const t = elapsed(st.s); st.s.log.push({ t, k: 'star', i: current(st.s), note: '' }); save(); draw(); if (navigator.vibrate) navigator.vibrate([10, 40, 10]); toast('★ Marked at ' + fmt(t + S.offset)); };
  $('#btnEnd').onclick = () => { if (!st.s) return toast('Nothing running.'); end(); };
  $('#btnDim').onclick = () => document.body.classList.toggle('dim');
  document.addEventListener('click', e => { if (document.body.classList.contains('dim') && !e.target.closest('#btnDim')) document.body.classList.remove('dim'); }, true);

  // ---------- after ----------
  function stamps(s) {
    const lines = [];
    s.log.filter(x => x.k !== 'probe').sort((a, b) => a.t - b.t).forEach(x => lines.push(`[${fmt(x.t + S.offset)}] ${x.k === 'star' ? '★ moment' + (x.note ? ': ' + x.note : '') + (x.i >= 0 ? ' (' + s.guide[x.i].title + ')' : '') : s.guide[x.i].title}`));
    return lines.join('\n');
  }
  function csv(s) {
    const rows = [['time', 'seconds', 'kind', 'topic', 'note']];
    s.log.slice().sort((a, b) => a.t - b.t).forEach(x => rows.push([fmt(x.t + S.offset), Math.round(x.t + S.offset), x.k === 'probe' ? 'probe asked' : x.k, x.i >= 0 ? s.guide[x.i].title : '', x.k === 'probe' ? s.guide[x.i].probes[x.j] : (x.note || '')]));
    return Files.csv(rows);
  }
  function showAfter(s) {
    const sec = perTopic(s), total = elapsed(s), sp = spans(s), missed = s.guide.map((g, i) => sec[i] ? null : g.title).filter(Boolean);
    const unasked = []; s.guide.forEach((g, i) => g.probes.forEach((p, j) => { if (!s.log.some(x => x.k === 'probe' && x.i === i && x.j === j)) unasked.push(p); }));
    $('#aTitle').textContent = (s.code ? s.code + ' · ' : '') + new Date(s.started).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    $('#aBody').innerHTML = `<p>${fmt(total)} in all, ${s.guide.length - missed.length} of ${s.guide.length} topics touched, ${s.log.filter(x => x.k === 'star').length} moments marked.</p>
      <h4>Timeline</h4><div class="tl">${sp.map(x => `<span style="left:${100 * x.a / total}%;width:${100 * (x.b - x.a) / total}%;background:${COLS[x.i % COLS.length]}"></span>`).join('')}${s.log.filter(x => x.k === 'star').map(x => `<em style="left:${100 * x.t / total}%">★</em>`).join('')}</div>
      <h4>Time per topic</h4><table>${s.guide.map((g, i) => `<tr><td><span style="color:${COLS[i % COLS.length]}">●</span> ${esc(g.title)}</td><td class="n${sec[i] ? '' : ' miss'}">${sec[i] ? fmt(sec[i]) : 'not reached'}</td></tr>`).join('')}</table>
      ${unasked.length ? `<h4>Probes not ticked</h4><p style="color:var(--dim)">${unasked.map(esc).join(' · ')}</p>` : ''}
      <h4>Moments</h4>${s.log.filter(x => x.k === 'star').map((x, n) => `<div class="row"><b style="font-family:ui-monospace,monospace">${fmt(x.t + S.offset)}</b><input class="code" data-n="${s.log.indexOf(x)}" placeholder="A few words to find it again" value="${esc(x.note || '')}" style="flex:1"></div>`).join('') || '<p style="color:var(--dim)">None marked.</p>'}
      <h4>Timestamps for the recording</h4><pre class="stamps" id="stampText">${esc(stamps(s))}</pre>
      <div class="row"><button class="go small" id="aCopy">Copy timestamps</button><button class="chip" id="aCsv">Save CSV</button><button class="chip" id="aDel">Delete this</button></div>`;
    $('#aBody').querySelectorAll('input[data-n]').forEach(inp => inp.oninput = () => { s.log[+inp.dataset.n].note = inp.value; const all = store.data.sessions || []; const k = all.findIndex(x => x.id === s.id); if (k >= 0) all[k] = s; persist(); $('#stampText').textContent = stamps(s); });
    $('#aCopy').onclick = async () => { try { await navigator.clipboard.writeText(stamps(s)); toast('Copied. Paste them at the top of your transcript.'); } catch (e) { toast('Could not copy here.'); } };
    $('#aCsv').onclick = () => Kit.download(new Blob([csv(s)], { type: 'text/csv' }), 'cue-' + (s.code || 'interview').replace(/\W+/g, '-') + '-' + Kit.stamp() + '.csv');
    $('#aDel').onclick = () => { if (!confirm('Delete this interview log?')) return; store.data.sessions = (store.data.sessions || []).filter(x => x.id !== s.id); persist(); $('#after').hidden = true; toast('Deleted.'); };
    $('#after').hidden = false; st.after = s;
  }
  $('#btnAfterClose').onclick = () => { $('#after').hidden = true; };

  // ---------- guide and history ----------
  function openGuide() {
    P.open('Your guide', b => {
      P.note(b, 'One topic per line. Put a dash or a space before a line to make it a probe under the topic above.');
      const t = el('textarea', 'guide'); t.value = guideText(); t.placeholder = SAMPLE; t.oninput = () => { store.data.guide = t.value; persist(); if (!st.s) draw(); }; b.appendChild(t);
      P.note(b, 'Respondent code, to label this interview (no real names):');
      const c = el('input', 'code'); c.value = store.data.code || ''; c.placeholder = 'R07'; c.oninput = () => { store.data.code = c.value; persist(); if (st.s) { st.s.code = c.value; save(); } }; b.appendChild(c);
      P.range(b, 'Planned length', 'minutes', 10, 180, 5, v => v + ' min', 'Used for the time left and the pace line.', () => tick());
      P.range(b, 'Recorder started earlier by', 'offset', 0, 120, 1, v => v + ' s', 'If your recorder started a few seconds before Cue, add them here and every timestamp moves to match.', () => tick());
    });
  }
  $('#btnGuide').onclick = openGuide; $('#btnSet').onclick = openGuide;
  $('#btnPast').onclick = () => P.open('Past interviews', b => {
    const all = store.data.sessions || [];
    if (!all.length) return P.note(b, 'Nothing yet. Interviews you end are kept on this device.');
    all.forEach(s => { const bt = el('button', 'past', `<b>${esc(s.code || 'Interview')}</b><small>${new Date(s.started).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · ${fmt(elapsed(s))}${s.ended ? '' : ' · still open'}</small>`); bt.onclick = () => { P.close(); if (!s.ended) { st.s = s; $('#btnGo').textContent = 'Pause'; $('#btnGo').classList.add('on'); st.timer = setInterval(tick, 500); draw(); } else showAfter(s); }; b.appendChild(bt); });
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); openGuide(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.data.guide = SAMPLE; persist(); draw(); toast('Sample guide loaded. Press Start to try it.'); };
  if (store.data.seen) $('#start').hidden = true;
  // carry on an interview that was open when the page closed
  if (store.data.live) { const s = (store.data.sessions || []).find(x => x.id === store.data.live); if (s && !s.ended) { st.s = s; $('#btnGo').textContent = s.paused ? 'Resume' : 'Pause'; $('#btnGo').classList.add('on'); if (!s.paused) st.timer = setInterval(tick, 500); toast('Carried on from where you were.'); } }
  draw();
  window.__cue = { parseGuide, spans, perTopic, stamps, csv, st, S, start, end, showAfter, store };
})();
