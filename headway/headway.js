/* Headway: a bus stop survey: arrivals by route, gaps, bunching, crowding and excess waiting time. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('headway.v1', { stop: '', routes: [], log: [], waiting: [], counts: false }), S = store.set;
  const COLS = ['#ff6a5c', '#ffb35c', '#6fb8ff', '#68e1a0', '#c79bff', '#ff8aa8', '#4fd1ff', '#ffd36f', '#b8e06f', '#f0a0ff'];
  const CROWD = ['Seats free', 'Standing', 'Packed', 'Did not stop'];
  let tab = 'log', pending = null, wakeOn = null;
  const save = () => store.save();
  const fmt = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const col = name => COLS[Math.max(0, S.routes.findIndex(r => r.name === name)) % COLS.length];

  // ---------- watching ----------
  function logView() {
    if (!S.routes.length) return '<p style="color:var(--dim)">Add the routes that use this stop under Stop and routes first.</p>';
    let h = `<div class="rowf"><span class="clock" id="clock"></span><span style="color:var(--dim)">${esc(S.stop || 'Unnamed stop')} · ${S.log.length} buses</span></div>`;
    h += `<div class="routes">${S.routes.map(r => { const last = S.log.filter(l => l.route === r.name).slice(-1)[0]; return `<button data-r="${esc(r.name)}" style="background:${col(r.name)}">${esc(r.name)}<small>${last ? 'last ' + ago(last.t) : 'none yet'}</small></button>`; }).join('')}</div>`;
    if (pending != null) {
      const l = S.log[pending];
      h += `<div class="follow"><b>${esc(l.route)}</b> at ${fmt(l.t)}. How full?<div class="rowf">${CROWD.map((c, i) => `<button class="chip ${l.crowd === i ? 'on' : ''}" data-c="${i}">${c}</button>`).join('')}</div>
        ${S.counts ? `<div class="rowf"><span class="cnt">Got on <button class="chip" data-n="on|-1">−</button><b>${l.on || 0}</b><button class="chip" data-n="on|1">+</button></span><span class="cnt">Got off <button class="chip" data-n="off|-1">−</button><b>${l.off || 0}</b><button class="chip" data-n="off|1">+</button></span></div>` : ''}
        <div class="rowf"><input class="f" id="note" placeholder="Note, like electric, AC, driver skipped" value="${esc(l.note || '')}" style="flex:1"><button class="go" id="done">Done</button></div></div>`;
    }
    h += `<div class="rowf"><button class="chip" id="wait">Someone came to wait · ${S.waiting.length}</button></div>`;
    h += `<div class="feed">${S.log.slice(-8).reverse().map(l => `<div><b style="color:${col(l.route)}">${esc(l.route)}</b> ${fmt(l.t)} · ${l.crowd == null ? '' : CROWD[l.crowd]}${l.on || l.off ? ` · on ${l.on || 0}, off ${l.off || 0}` : ''}${l.note ? ' · ' + esc(l.note) : ''}</div>`).join('')}</div>`;
    return h;
  }
  function ago(t) { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m + ' min ago'; }

  // ---------- results ----------
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  function stats(name) {
    const ts = S.log.filter(l => (name == null || l.route === name)).map(l => l.t).sort((a, b) => a - b);
    const h = []; for (let i = 1; i < ts.length; i++) h.push((ts[i] - ts[i - 1]) / 60000);
    const r = S.routes.find(x => x.name === name), sched = r && r.sched ? +r.sched : null;
    if (h.length < 2) return { name, n: ts.length, h };
    const m = mean(h), sd = Math.sqrt(mean(h.map(x => (x - m) ** 2))), cv = sd / m;
    const awt = mean(h.map(x => x * x)) / (2 * m);
    const bunched = h.filter(x => x < Math.max(1, .25 * (sched || m))).length, gaps = h.filter(x => x > 2 * (sched || m)).length;
    const crowd = S.log.filter(l => l.route === name && l.crowd != null), packed = crowd.length ? crowd.filter(l => l.crowd >= 2).length / crowd.length : null;
    const skipped = S.log.filter(l => l.route === name && l.crowd === 3).length;
    return { name, n: ts.length, h, m, sd, cv, awt, swt: sched ? sched / 2 : null, ewt: sched ? awt - sched / 2 : null, sched, bunched, gaps, packed, skipped, span: (ts[ts.length - 1] - ts[0]) / 60000 };
  }
  const f1 = x => x == null || isNaN(x) ? '–' : x.toFixed(1);
  function statsView() {
    if (S.log.length < 3) return '<p style="color:var(--dim)">Log a few buses first. Gaps need at least three buses of a route.</p>';
    const rows = S.routes.map(r => stats(r.name)).concat([Object.assign(stats(null), { name: 'Any route' })]);
    let h = `<p style="color:var(--dim)">Gaps in minutes. The wait is what a person arriving at random waits on average: it grows when buses come unevenly, even if as many come. Excess wait is that minus half the timetable gap.</p><div class="grid2" style="overflow:auto"><table class="t"><tr><th>Route</th><th>Buses</th><th>Mean gap</th><th>Spread (CV)</th><th>Bunched</th><th>Long gaps</th><th>Wait</th><th>Excess wait</th><th>Packed</th></tr>`;
    rows.forEach(s => { h += `<tr><td><b style="color:${s.name === 'Any route' ? '#fff' : col(s.name)}">${esc(s.name)}</b></td><td>${s.n}</td><td>${f1(s.m)}${s.sched ? ` <small style="color:var(--dim)">plan ${s.sched}</small>` : ''}</td><td class="${s.cv > .5 ? 'bad' : s.cv > .3 ? 'warn' : 'ok'}">${s.cv != null ? s.cv.toFixed(2) : '–'}</td><td>${s.bunched ?? '–'}</td><td>${s.gaps ?? '–'}</td><td>${f1(s.awt)}</td><td class="${s.ewt > 2 ? 'bad' : ''}">${s.ewt != null ? f1(s.ewt) : '<small style="color:var(--dim)">give plan</small>'}</td><td>${s.packed == null ? '–' : Math.round(s.packed * 100) + '%'}</td></tr>`; });
    h += '</table></div>';
    h += `<h4 style="margin:14px 0 6px">Arrivals over time</h4>${strip()}`;
    const all = stats(null);
    if (all.m) h += `<p>${S.log.length} buses in ${Math.round(all.span)} minutes. ${all.cv > .5 ? 'Buses came very unevenly: bunches and long gaps.' : all.cv > .3 ? 'Buses came somewhat unevenly.' : 'Buses came fairly evenly.'} ${S.waiting.length ? `${S.waiting.length} people came to wait.` : ''}</p>`;
    return h;
  }
  function strip() {
    const ts = S.log.map(l => l.t); const t0 = Math.min(...ts), t1 = Math.max(...ts) + 1, W = 1000, rh = 30, H = S.routes.length * rh + 30, X = t => 90 + (t - t0) / (t1 - t0) * (W - 110);
    let s = `<svg class="strip" viewBox="0 0 ${W} ${H}">`;
    S.routes.forEach((r, i) => { const y = 18 + i * rh; s += `<text x="8" y="${y + 5}" style="font:600 14px system-ui;fill:${col(r.name)}">${esc(r.name)}</text><line x1="90" y1="${y}" x2="${W - 20}" y2="${y}" stroke="rgba(255,255,255,.1)"/>`;
      S.log.filter(l => l.route === r.name).forEach(l => s += `<circle cx="${X(l.t)}" cy="${y}" r="${l.crowd === 2 ? 8 : 6}" fill="${col(r.name)}" ${l.crowd === 3 ? 'fill-opacity="0" stroke="' + col(r.name) + '" stroke-width="2"' : ''}/>`); });
    for (let k = 0; k <= 4; k++) { const t = t0 + (t1 - t0) * k / 4; s += `<text x="${X(t)}" y="${H - 4}" text-anchor="middle" style="font:11px system-ui;fill:#999">${new Date(t).toTimeString().slice(0, 5)}</text>`; }
    return s + '</svg>';
  }

  // ---------- setup ----------
  function setView() {
    return `<label style="color:var(--dim)">Stop<input class="f" id="stop" value="${esc(S.stop)}" placeholder="Name of the stop" style="width:100%"></label>
      <p style="color:var(--dim)">Routes at this stop, with the timetable gap in minutes if you know it (for excess wait).</p>
      ${S.routes.map((r, i) => `<div class="rowf"><b style="color:${col(r.name)};min-width:80px">${esc(r.name)}</b><input class="f" type="number" data-sched="${i}" value="${r.sched || ''}" placeholder="every … min" style="width:120px"><button class="chip" data-delr="${i}">Remove</button></div>`).join('')}
      <div class="rowf"><input class="f" id="newR" placeholder="Route, like 534 or 990A" style="flex:1"><button class="go" id="addR">Add</button></div>
      <label style="display:block;margin:10px 0"><input type="checkbox" id="counts" ${S.counts ? 'checked' : ''}> Count people getting on and off each bus</label>
      <button class="chip" id="clear">Start a new survey (clears the log)</button>`;
  }

  function render() {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    $('#view').innerHTML = tab === 'log' ? logView() : tab === 'stats' ? statsView() : setView();
    tick(); save();
  }
  function tick() { const c = $('#clock'); if (c) c.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  setInterval(tick, 1000);
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; pending = null; render(); });
  $('#view').addEventListener('click', e => {
    const t = e.target, r = t.closest('[data-r]');
    if (r) { S.log.push({ route: r.dataset.r, t: Date.now(), crowd: null }); pending = S.log.length - 1; if (navigator.vibrate) navigator.vibrate(30); if (!wakeOn) { wakeOn = true; try { Kit.wake && Kit.wake(true); } catch (err) { } } render(); return; }
    const c = t.closest('[data-c]'); if (c && pending != null) { S.log[pending].crowd = +c.dataset.c; if (!S.counts) pending = null; render(); return; }
    const n = t.closest('[data-n]'); if (n && pending != null) { const [k, d] = n.dataset.n.split('|'); S.log[pending][k] = Math.max(0, (S.log[pending][k] || 0) + +d); render(); return; }
    if (t.id === 'done') { if (pending != null) S.log[pending].note = $('#note').value.trim(); pending = null; render(); return; }
    if (t.id === 'wait') { S.waiting.push(Date.now()); render(); return; }
    if (t.id === 'addR') { const v = $('#newR').value.trim(); if (v && !S.routes.some(x => x.name === v)) S.routes.push({ name: v, sched: null }); render(); $('#newR').focus(); return; }
    const d = t.closest('[data-delr]'); if (d) { S.routes.splice(+d.dataset.delr, 1); render(); return; }
    if (t.id === 'clear') { if (confirm('Clear the log and start a new survey? Save it first if you need it.')) { S.log = []; S.waiting = []; pending = null; render(); } }
  });
  $('#view').addEventListener('change', e => { const t = e.target; if (t.id === 'stop') S.stop = t.value; if (t.dataset.sched != null) S.routes[+t.dataset.sched].sched = +t.value || null; if (t.id === 'counts') S.counts = t.checked; save(); });
  $('#view').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'newR') $('#addR').click(); });
  $('#btnUndo').onclick = () => { if (!S.log.length) return; S.log.pop(); pending = null; render(); toast('Removed the last bus.'); };
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  $('#btnCsv').onclick = () => { const rows = [['stop', 'route', 'time', 'crowding', 'got_on', 'got_off', 'note']].concat(S.log.map(l => [S.stop, l.route, new Date(l.t).toISOString(), l.crowd == null ? '' : CROWD[l.crowd], l.on ?? '', l.off ?? '', l.note || ''])); Kit.download(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }), `headway-log-${(S.stop || 'stop').replace(/\W+/g, '-')}.csv`); };
  $('#btnSum').onclick = () => { const rows = [['route', 'buses', 'mean_gap_min', 'sd_min', 'cv', 'bunched', 'long_gaps', 'avg_wait_min', 'scheduled_gap_min', 'excess_wait_min', 'share_packed']].concat(S.routes.map(r => stats(r.name)).concat([Object.assign(stats(null), { name: 'any' })]).map(s => [s.name, s.n, f1(s.m), f1(s.sd), s.cv ? s.cv.toFixed(3) : '', s.bunched ?? '', s.gaps ?? '', f1(s.awt), s.sched || '', s.ewt != null ? f1(s.ewt) : '', s.packed == null ? '' : s.packed.toFixed(2)])); Kit.download(new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }), 'headway-results.csv'); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); if (!S.routes.length) { tab = 'set'; render(); } };
  $('#btnDemo').onclick = () => {
    $('#start').hidden = true; S.stop = 'Sample stop'; S.routes = [{ name: '534', sched: 10 }, { name: '990A', sched: 15 }, { name: '33', sched: 12 }]; S.log = [];
    const t0 = Date.now() - 3600e3; [['534', [2, 4, 21, 23, 40, 52, 55]], ['990A', [6, 20, 37, 39, 58]], ['33', [10, 22, 35, 47, 59]]].forEach(([r, ms]) => ms.forEach((m, i) => S.log.push({ route: r, t: t0 + m * 60e3 + i * 7e3, crowd: [0, 1, 2, 1, 2, 3, 0][i % 7] })));
    S.log.sort((a, b) => a.t - b.t); tab = 'stats'; render();
  };
  if (store.data.seen) $('#start').hidden = true;
  render();
  window.__hw = { stats, tab: t => { tab = t; render(); } };
})();
