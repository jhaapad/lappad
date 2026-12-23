/* Groundwork: participatory exercises on one tablet, kept as data. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('groundwork.v1', { tab: 'pw', ses: null }), S = store.set;
  const blank = () => ({ meta: { village: '', date: new Date().toISOString().slice(0, 10), facilitator: '', men: '', women: '', notes: '' },
    pw: { items: [], votes: {} }, mx: { items: [], crit: [], score: {} }, sc: { rows: [], cal: 'en', val: {} },
    vn: { circles: [] }, tl: { events: [], trends: [], periods: [] }, wr: { piles: [{ name: 'Better off', crit: '' }, { name: 'Middle', crit: '' }, { name: 'Poor', crit: '' }, { name: 'Very poor', crit: '' }], cards: [] } });
  let ses = S.ses || blank(), minus = false, sel = null;
  const save = () => { S.ses = ses; store.save(); };
  const TABS = [['pw', 'Pairwise ranking'], ['mx', 'Matrix scoring'], ['sc', 'Seasonal calendar'], ['vn', 'Venn diagram'], ['tl', 'Timeline and trends'], ['wr', 'Wealth ranking']];
  const MONTHS = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], hi: ['चैत', 'बैसाख', 'जेठ', 'आषाढ़', 'सावन', 'भादो', 'क्वार', 'कार्तिक', 'अगहन', 'पूस', 'माघ', 'फागुन'] };
  $('#tabs').innerHTML = TABS.map(t => `<button data-t="${t[0]}">${t[1]}</button>`).join('');
  $('#tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { S.tab = b.dataset.t; store.save(); sel = null; render(); } };
  const addBox = (ph, id) => `<div class="rowf"><input class="f" id="${id}" placeholder="${esc(ph)}" style="flex:1"><button class="chip" data-add="${id}">Add</button></div>`;
  const chips = (list, key) => `<div class="items">${list.map((x, i) => `<span>${esc(x)}<b data-del="${key}" data-i="${i}">×</b></span>`).join('')}</div>`;
  const stones = n => `<div class="stones">${'<i></i>'.repeat(n)}</div>`;

  // ---------- pairwise ranking ----------
  function pwPairs() { const n = ses.pw.items.length, p = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) p.push([i, j]); return p; }
  function pwScores() { const n = ses.pw.items.length, s = new Array(n).fill(0); for (const [k, w] of Object.entries(ses.pw.votes)) { const [i, j] = k.split('|').map(Number); if (w === -1) { s[i] += .5; s[j] += .5; } else if (w != null) s[w]++; } return s; }
  const rankOf = (sc, i) => 1 + sc.filter(v => v > sc[i]).length;
  function pw() {
    const P = ses.pw, pairs = pwPairs(), next = pairs.find(([i, j]) => P.votes[i + '|' + j] === undefined), done = pairs.length - (next ? pairs.filter(([i, j]) => P.votes[i + '|' + j] === undefined).length : 0);
    let h = `<p class="hint">List what the group will compare, such as problems, crops or needs. Then they choose between two at a time, and the most chosen comes first.</p>${addBox('Add an item, like "drinking water"', 'pwIn')}${chips(P.items, 'pw')}`;
    if (P.items.length < 2) return h;
    if (next) h += `<p class="hint">Pair ${done + 1} of ${pairs.length}. Which matters more?</p><div class="pair"><button data-v="${next[0]}">${esc(P.items[next[0]])}</button><span class="vs">or<br><button class="chip" data-v="-1">Same</button></span><button data-v="${next[1]}">${esc(P.items[next[1]])}</button></div>`;
    else h += '<p class="ok">All pairs done.</p>';
    if (done) h += `<button class="chip" id="pwUndo">Undo last choice</button>`;
    const sc = pwScores(), order = P.items.map((_, i) => i).sort((a, b) => sc[b] - sc[a]);
    h += `<div class="grid2"><table class="m"><tr><th></th>${P.items.map((x, i) => `<th>${i + 1}</th>`).join('')}<th>Score</th><th>Rank</th></tr>${P.items.map((x, i) => `<tr><th style="text-align:left">${i + 1}. ${esc(x)}</th>${P.items.map((y, j) => { if (i === j) return '<td style="opacity:.3">–</td>'; const k = i < j ? i + '|' + j : j + '|' + i, w = P.votes[k]; return `<td>${w === undefined ? '' : w === -1 ? '=' : esc(String(w + 1))}</td>`; }).join('')}<td><b>${sc[i]}</b></td><td>${rankOf(sc, i)}</td></tr>`).join('')}</table></div>`;
    h += `<p>Order: ${order.map(i => `<b>${esc(P.items[i])}</b>`).join(' › ')}</p>`;
    return h;
  }
  // ---------- matrix scoring ----------
  function mxTotals() { const M = ses.mx; return M.items.map((_, i) => M.crit.reduce((a, _, c) => a + (M.score[i + '|' + c] || 0), 0)); }
  function mx() {
    const M = ses.mx; let h = `<p class="hint">Items down the side, things that matter across the top. The group puts up to 10 stones in each box. Tap a box to add a stone${minus ? '; remove mode is on' : ''}.</p>
      ${addBox('Add an item, like "wheat"', 'mxIn')}${chips(M.items, 'mxi')}${addBox('Add something that matters, like "needs little water"', 'mxC')}${chips(M.crit, 'mxc')}
      <button class="chip ${minus ? 'on' : ''}" id="minus">Remove stones</button>`;
    if (!M.items.length || !M.crit.length) return h;
    const tot = mxTotals();
    h += `<div class="grid2"><table class="m"><tr><th></th>${M.crit.map(c => `<th>${esc(c)}</th>`).join('')}<th>Total</th><th>Rank</th></tr>${M.items.map((x, i) => `<tr><th style="text-align:left">${esc(x)}</th>${M.crit.map((_, c) => `<td class="c" data-mx="${i}|${c}">${stones(M.score[i + '|' + c] || 0)}</td>`).join('')}<td><b>${tot[i]}</b></td><td>${rankOf(tot, i)}</td></tr>`).join('')}</table></div>`;
    return h;
  }
  // ---------- seasonal calendar ----------
  function sc() {
    const C = ses.sc, m = MONTHS[C.cal]; let h = `<p class="hint">One row for each thing that changes through the year: rain, work, illness, migration, food, debt, festivals. Tap a month to add a stone, up to five.</p>
      ${addBox('Add a row, like "work away from home"', 'scIn')}${chips(C.rows, 'sc')}<div class="rowf"><button class="chip ${C.cal === 'en' ? 'on' : ''}" data-cal="en">Jan to Dec</button><button class="chip ${C.cal === 'hi' ? 'on' : ''}" data-cal="hi">चैत से फागुन</button><button class="chip ${minus ? 'on' : ''}" id="minus">Remove stones</button></div>`;
    if (!C.rows.length) return h;
    h += `<div class="grid2"><table class="m"><tr><th></th>${m.map(x => `<th>${x}</th>`).join('')}</tr>${C.rows.map((r, i) => `<tr><th style="text-align:left">${esc(r)}</th>${m.map((_, k) => { const v = C.val[i + '|' + k] || 0; return `<td class="c" data-sc="${i}|${k}" style="background:rgba(255,179,92,${v * .14})">${stones(v)}</td>`; }).join('')}</tr>`).join('')}</table></div>`;
    if (C.cal === 'hi') h += '<p class="hint">Hindu months run roughly mid-month to mid-month: Chait is March to April.</p>';
    return h;
  }
  // ---------- Venn diagram ----------
  function vn() {
    const V = ses.vn; let h = `<p class="hint">Add the institutions and groups people deal with. Drag each one: closer to the village means easier to reach. Tap one and use the buttons to make it bigger if it matters more.</p>${addBox('Add, like "gram panchayat" or "moneylender"', 'vnIn')}
      <div class="rowf"><button class="chip" id="vnBig">Bigger</button><button class="chip" id="vnSmall">Smaller</button><button class="chip" id="vnDel">Remove</button><span class="hint">${sel != null && V.circles[sel] ? 'Selected: ' + esc(V.circles[sel].name) : 'Tap a circle to select it'}</span></div>`;
    h += `<svg class="venn" id="venn" viewBox="0 0 1000 700">${vennSvg()}</svg>`;
    return h;
  }
  const COLS = ['#6fb8ff', '#ffb35c', '#ff8aa8', '#c79bff', '#68e1a0', '#ffd36f', '#4fd1ff', '#ff7a6a'];
  function vennSvg() {
    const V = ses.vn; let s = `<circle cx="500" cy="350" r="70" fill="#68e1a0" opacity=".9"/><text x="500" y="358" text-anchor="middle" style="font-weight:700;fill:#06140c">${esc(ses.meta.village || 'Village')}</text>`;
    s += [180, 300].map(r => `<circle cx="500" cy="350" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-dasharray="6 6"/>`).join('');
    V.circles.forEach((c, i) => { s += `<g data-c="${i}"><circle cx="${c.x}" cy="${c.y}" r="${c.r}" fill="${COLS[i % COLS.length]}" opacity=".55" stroke="${i === sel ? '#fff' : 'none'}" stroke-width="3" style="pointer-events:all"/><text x="${c.x}" y="${c.y + 9}" text-anchor="middle" style="font-size:26px">${esc(c.name)}</text></g>`; });
    return s;
  }
  // ---------- timeline and trends ----------
  function tl() {
    const L = ses.tl; let h = `<p class="hint">Mark the events the group remembers, with the year. Then add things that rose or fell over time, and give each period up to five stones.</p>
      <div class="rowf"><input class="f" id="tlY" type="number" placeholder="Year" style="width:100px"><input class="f" id="tlE" placeholder='Event, like "big flood"' style="flex:1"><button class="chip" data-add="tlE">Add event</button></div>
      <div class="items">${L.events.map((e, i) => `<span>${e.year}: ${esc(e.text)}<b data-del="tle" data-i="${i}">×</b></span>`).join('')}</div>
      <div class="rowf"><input class="f" id="tlP" placeholder="Periods, like 1990, 2000, 2010, 2020" style="flex:1"><button class="chip" data-add="tlP">Set periods</button></div>
      ${addBox('Add a trend, like "people going to cities"', 'tlT')}${chips(L.trends.map(t => t.name), 'tlt')}<button class="chip ${minus ? 'on' : ''}" id="minus">Remove stones</button>`;
    const per = periods();
    if (L.trends.length && per.length) h += `<div class="grid2"><table class="m"><tr><th></th>${per.map(p => `<th>${p}</th>`).join('')}</tr>${L.trends.map((t, i) => `<tr><th style="text-align:left">${esc(t.name)}</th>${per.map(p => `<td class="c" data-tl="${i}|${p}">${stones(t.vals[p] || 0)}</td>`).join('')}</tr>`).join('')}</table></div>`;
    if (L.events.length || L.trends.length) h += `<svg viewBox="0 0 1000 380" style="width:100%;background:rgba(0,0,0,.25);border-radius:14px;margin-top:8px">${tlSvg()}</svg>`;
    return h;
  }
  function periods() { const L = ses.tl; if (L.periods.length) return L.periods; const ys = [...new Set(L.events.map(e => e.year))].sort((a, b) => a - b); return ys; }
  function tlSvg() {
    const L = ses.tl, per = periods(), ys = per.concat(L.events.map(e => e.year)); if (!ys.length) return '';
    const y0 = Math.min(...ys), y1 = Math.max(...ys) === y0 ? y0 + 1 : Math.max(...ys), X = y => 60 + (y - y0) / (y1 - y0) * 880;
    let s = `<line x1="60" y1="300" x2="940" y2="300" stroke="#888"/>`;
    L.events.slice().sort((a, b) => a.year - b.year).forEach((e, i) => { const x = X(e.year); s += `<line x1="${x}" y1="300" x2="${x}" y2="${310 + (i % 3) * 18}" stroke="#ffb35c"/><circle cx="${x}" cy="300" r="5" fill="#ffb35c"/><text x="${x}" y="${326 + (i % 3) * 18}" text-anchor="middle" style="font:12px system-ui;fill:#ffcf8f">${e.year} ${esc(e.text)}</text>`; });
    L.trends.forEach((t, k) => { const pts = per.filter(p => t.vals[p] != null).map(p => [X(p), 280 - (t.vals[p] || 0) * 48]); if (!pts.length) return; const c = COLS[k % COLS.length];
      s += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="5" fill="${c}"/>`).join('')}<text x="${pts[pts.length - 1][0] + 8}" y="${pts[pts.length - 1][1] + 4}" style="font:13px system-ui;fill:${c}">${esc(t.name)}</text>`; });
    per.forEach(p => s += `<text x="${X(p)}" y="296" text-anchor="middle" style="font:11px system-ui;fill:#aaa">${p}</text>`);
    return s;
  }
  // ---------- wealth ranking ----------
  function wr() {
    const W = ses.wr; let h = `<p class="hint">Write each household on a card, then the group sorts the cards into piles. Tap a card, then tap a pile to move it. Note why each pile is different.</p>
      <div class="rowf"><textarea class="src" id="wrIn" placeholder="Household names, one per line" style="min-height:70px;flex:1"></textarea><button class="chip" data-add="wrIn">Add cards</button></div>
      ${addBox('Add a pile', 'wrP')}<div class="piles"><div class="pile" data-pile="-1"><h4>Not sorted yet</h4>${cardsIn(-1)}</div>${W.piles.map((p, i) => `<div class="pile" data-pile="${i}"><h4>${esc(p.name)} · ${W.cards.filter(c => c.pile === i).length}<b data-del="wrp" data-i="${i}" style="float:right;cursor:pointer">×</b></h4><input class="f" data-crit="${i}" placeholder="What marks this pile" value="${esc(p.crit)}" style="width:100%;font-size:12px;margin-bottom:6px">${cardsIn(i)}</div>`).join('')}</div>`;
    return h;
  }
  const cardsIn = i => ses.wr.cards.map((c, k) => c.pile === i ? `<div class="card2 ${sel === k ? 'sel' : ''}" data-card="${k}">${esc(c.name)}</div>` : '').join('');

  // ---------- render and events ----------
  function render() {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === S.tab));
    $('#view').innerHTML = `<div class="pane">${({ pw, mx, sc, vn, tl, wr })[S.tab]()}</div>`;
    if (S.tab === 'vn') vennDrag();
    save();
  }
  $('#view').addEventListener('click', e => {
    const t = e.target, a = t.closest('[data-add]');
    if (a) { add(a.dataset.add); return; }
    const d = t.closest('[data-del]'); if (d) { del(d.dataset.del, +d.dataset.i); return; }
    if (t.closest('[data-v]')) { const P = ses.pw, next = pwPairs().find(([i, j]) => P.votes[i + '|' + j] === undefined); if (next) { P.votes[next[0] + '|' + next[1]] = +t.closest('[data-v]').dataset.v; P.order = (P.order || []).concat(next[0] + '|' + next[1]); } render(); return; }
    if (t.id === 'pwUndo') { const k = (ses.pw.order || []).pop(); if (k) delete ses.pw.votes[k]; render(); return; }
    if (t.id === 'minus') { minus = !minus; render(); return; }
    const cal = t.closest('[data-cal]'); if (cal) { ses.sc.cal = cal.dataset.cal; render(); return; }
    const stone = (obj, k, max) => { obj[k] = Math.max(0, Math.min(max, (obj[k] || 0) + (minus ? -1 : 1))); };
    const m = t.closest('[data-mx]'); if (m) { stone(ses.mx.score, m.dataset.mx, 10); render(); return; }
    const s = t.closest('[data-sc]'); if (s) { stone(ses.sc.val, s.dataset.sc, 5); render(); return; }
    const l = t.closest('[data-tl]'); if (l) { const [i, p] = l.dataset.tl.split('|'); stone(ses.tl.trends[+i].vals, p, 5); render(); return; }
    const c = t.closest('[data-card]'); if (c) { sel = sel === +c.dataset.card ? null : +c.dataset.card; render(); return; }
    const pl = t.closest('[data-pile]'); if (pl && sel != null && !t.closest('input')) { ses.wr.cards[sel].pile = +pl.dataset.pile; sel = null; render(); return; }
    if (t.id === 'vnBig' || t.id === 'vnSmall') { const C = ses.vn.circles[sel]; if (C) { C.r = Math.max(30, Math.min(200, C.r + (t.id === 'vnBig' ? 15 : -15))); render(); } else toast('Tap a circle first.'); return; }
    if (t.id === 'vnDel') { if (sel != null) { ses.vn.circles.splice(sel, 1); sel = null; render(); } return; }
  });
  $('#view').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id && document.querySelector(`[data-add="${e.target.id}"]`) && e.target.tagName === 'INPUT') add(e.target.id); });
  $('#view').addEventListener('change', e => { const c = e.target.dataset && e.target.dataset.crit; if (c != null) { ses.wr.piles[+c].crit = e.target.value; save(); } });
  function add(id) {
    const v = ($('#' + id).value || '').trim(); if (!v && id !== 'tlP') return;
    if (id === 'pwIn') { if (ses.pw.items.length >= 12) return toast('Twelve items at most: that is already 66 pairs.'); ses.pw.items.push(v); ses.pw.votes = {}; ses.pw.order = []; }
    if (id === 'mxIn') ses.mx.items.push(v); if (id === 'mxC') ses.mx.crit.push(v);
    if (id === 'scIn') ses.sc.rows.push(v);
    if (id === 'vnIn') { const n = ses.vn.circles.length, a = n * 2.4; ses.vn.circles.push({ name: v, x: 500 + Math.cos(a) * 240, y: 350 + Math.sin(a) * 220, r: 60 }); }
    if (id === 'tlE') { const y = +$('#tlY').value; if (!y) return toast('Give the year first.'); ses.tl.events.push({ year: y, text: v }); }
    if (id === 'tlP') ses.tl.periods = v.split(/[^\d]+/).filter(Boolean).map(Number).sort((a, b) => a - b);
    if (id === 'tlT') ses.tl.trends.push({ name: v, vals: {} });
    if (id === 'wrIn') v.split('\n').map(x => x.trim()).filter(Boolean).forEach(name => ses.wr.cards.push({ name, pile: -1 }));
    if (id === 'wrP') ses.wr.piles.push({ name: v, crit: '' });
    render(); const box = $('#' + id); if (box) box.focus();
  }
  function del(kind, i) {
    if (!confirm('Remove this?')) return;
    if (kind === 'pw') { ses.pw.items.splice(i, 1); ses.pw.votes = {}; ses.pw.order = []; }
    if (kind === 'mxi') { ses.mx.items.splice(i, 1); ses.mx.score = shift(ses.mx.score, i, 0); }
    if (kind === 'mxc') { ses.mx.crit.splice(i, 1); ses.mx.score = shift(ses.mx.score, i, 1); }
    if (kind === 'sc') { ses.sc.rows.splice(i, 1); ses.sc.val = shift(ses.sc.val, i, 0); }
    if (kind === 'tle') ses.tl.events.splice(i, 1); if (kind === 'tlt') ses.tl.trends.splice(i, 1);
    if (kind === 'wrp') { ses.wr.piles.splice(i, 1); ses.wr.cards.forEach(c => { if (c.pile === i) c.pile = -1; else if (c.pile > i) c.pile--; }); }
    render();
  }
  // removing a row or column moves the stones of the ones after it
  function shift(obj, i, pos) { const out = {}; for (const [k, v] of Object.entries(obj)) { const p = k.split('|').map(Number); if (p[pos] === i) continue; if (p[pos] > i) p[pos]--; out[p.join('|')] = v; } return out; }
  function vennDrag() {
    const svg = $('#venn'); let drag = null, ox = 0, oy = 0;
    const pt = e => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 1000, (e.clientY - r.top) / r.height * 700]; };
    svg.addEventListener('pointerdown', e => { const g = e.target.closest('[data-c]'); if (!g) return; drag = +g.dataset.c; sel = drag; const [x, y] = pt(e); ox = x - ses.vn.circles[drag].x; oy = y - ses.vn.circles[drag].y; svg.setPointerCapture(e.pointerId); svg.innerHTML = vennSvg(); });
    svg.addEventListener('pointermove', e => { if (drag == null) return; const [x, y] = pt(e), c = ses.vn.circles[drag]; c.x = Math.max(0, Math.min(1000, x - ox)); c.y = Math.max(0, Math.min(700, y - oy)); svg.innerHTML = vennSvg(); });
    svg.addEventListener('pointerup', () => { if (drag != null) { drag = null; render(); } });
  }

  // ---------- results as data ----------
  const dist = c => Math.round(Math.hypot(c.x - 500, c.y - 350));
  function table() {
    const t = S.tab;
    if (t === 'pw') { const sc = pwScores(); return [['item', 'score', 'rank']].concat(ses.pw.items.map((x, i) => [x, sc[i], rankOf(sc, i)])); }
    if (t === 'mx') { const tot = mxTotals(); return [['item'].concat(ses.mx.crit, ['total', 'rank'])].concat(ses.mx.items.map((x, i) => [x].concat(ses.mx.crit.map((_, c) => ses.mx.score[i + '|' + c] || 0), [tot[i], rankOf(tot, i)]))); }
    if (t === 'sc') return [[''].concat(MONTHS[ses.sc.cal])].concat(ses.sc.rows.map((r, i) => [r].concat(MONTHS.en.map((_, k) => ses.sc.val[i + '|' + k] || 0))));
    if (t === 'vn') return [['institution', 'importance (size)', 'distance from village (0 to 600)']].concat(ses.vn.circles.map(c => [c.name, c.r, dist(c)]));
    if (t === 'tl') { const per = periods(); return [['kind', 'name', 'year'].concat(per)].concat(ses.tl.events.map(e => ['event', e.text, e.year, ...per.map(() => '')]), ses.tl.trends.map(tr => ['trend', tr.name, '', ...per.map(p => tr.vals[p] || 0)])); }
    if (t === 'wr') return [['household', 'pile', 'pile rank', 'what marks the pile']].concat(ses.wr.cards.map(c => [c.name, c.pile < 0 ? 'not sorted' : ses.wr.piles[c.pile].name, c.pile < 0 ? '' : c.pile + 1, c.pile < 0 ? '' : ses.wr.piles[c.pile].crit]));
  }
  const csv = rows => '\ufeff' + rows.map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\n');
  const title = () => TABS.find(t => t[0] === S.tab)[1] + (ses.meta.village ? ' · ' + ses.meta.village : '') + ' · ' + ses.meta.date;
  $('#btnCsv').onclick = () => Kit.download(new Blob([csv(table())], { type: 'text/csv' }), `${S.tab}-${ses.meta.date}.csv`);
  $('#btnPng').onclick = async () => {
    const W = 1600; let cv;
    if (S.tab === 'vn' || S.tab === 'tl') {
      const inner = S.tab === 'vn' ? vennSvg() : tlSvg(), vb = S.tab === 'vn' ? '0 0 1000 700' : '0 0 1000 380', h = S.tab === 'vn' ? 1120 : 610;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${W}" height="${h}"><rect width="100%" height="100%" fill="#10130d"/>${inner}</svg>`;
      const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
      cv = document.createElement('canvas'); cv.width = W; cv.height = h + 70; const g = cv.getContext('2d'); g.fillStyle = '#10130d'; g.fillRect(0, 0, W, cv.height); g.drawImage(img, 0, 70);
      g.fillStyle = '#fff'; g.font = '600 32px system-ui'; g.fillText(title(), 30, 48);
    } else {
      const rows = table(), cw = Math.min(260, (W - 60) / rows[0].length), rh = 46; cv = document.createElement('canvas'); cv.width = W; cv.height = 100 + rows.length * rh; const g = cv.getContext('2d');
      g.fillStyle = '#10130d'; g.fillRect(0, 0, W, cv.height); g.fillStyle = '#fff'; g.font = '600 32px system-ui'; g.fillText(title(), 30, 48);
      rows.forEach((r, i) => r.forEach((v, j) => { const x = 30 + j * cw, y = 80 + i * rh; g.strokeStyle = 'rgba(255,255,255,.2)'; g.strokeRect(x, y, cw, rh); g.fillStyle = i === 0 ? '#68e1a0' : '#eee'; g.font = (i === 0 || j === 0 ? '600 ' : '') + '20px system-ui, "Noto Sans Devanagari", sans-serif'; let s = String(v); while (g.measureText(s).width > cw - 12 && s.length > 2) s = s.slice(0, -2) + '…'; g.fillText(s, x + 8, y + 30); }));
    }
    cv.toBlob(b => Kit.download(b, `${S.tab}-${ses.meta.date}.png`));
  };
  $('#btnAll').onclick = () => Kit.download(new Blob([JSON.stringify({ groundwork: 1, ses }, null, 1)], { type: 'application/json' }), `groundwork-${ses.meta.village || 'session'}-${ses.meta.date}.json`);
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.json'); if (!fs.length) return; try { const j = JSON.parse(await fs[0].text()); if (!j.ses) throw 0; ses = Object.assign(blank(), j.ses); render(); } catch (e) { toast('That is not a Groundwork session.'); } };
  $('#btnMeta').onclick = () => {
    const m = ses.meta; const v = prompt('Village or place', m.village); if (v == null) return; m.village = v;
    m.date = prompt('Date', m.date) || m.date; m.facilitator = prompt('Facilitator', m.facilitator) || m.facilitator;
    m.men = prompt('How many men took part', m.men) || m.men; m.women = prompt('How many women took part', m.women) || m.women; render();
  };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => {
    $('#start').hidden = true; ses = blank(); ses.meta.village = 'Rampur';
    ses.pw.items = ['Drinking water', 'Road', 'School teacher', 'Health centre', 'Work in the village'];
    [[0, 1, 0], [0, 2, 0], [0, 3, 3], [0, 4, 4], [1, 2, 2], [1, 3, 3], [1, 4, 4], [2, 3, 3], [2, 4, 4], [3, 4, 4]].forEach(([i, j, w]) => ses.pw.votes[i + '|' + j] = w);
    ses.mx.items = ['Wheat', 'Mustard', 'Paddy']; ses.mx.crit = ['Little water', 'Good price', 'Less work']; [[0, 0, 4], [0, 1, 6], [0, 2, 5], [1, 0, 8], [1, 1, 5], [1, 2, 7], [2, 0, 1], [2, 1, 7], [2, 2, 2]].forEach(([i, c, v]) => ses.mx.score[i + '|' + c] = v);
    ses.sc.rows = ['Rain', 'Farm work', 'Work away from home', 'Illness']; [[0, 6, 5], [0, 7, 5], [0, 8, 3], [1, 5, 3], [1, 6, 4], [1, 9, 5], [1, 10, 4], [1, 3, 5], [2, 0, 4], [2, 1, 4], [2, 11, 3], [3, 7, 4], [3, 8, 5]].forEach(([i, k, v]) => ses.sc.val[i + '|' + k] = v);
    ses.vn.circles = [{ name: 'Gram panchayat', x: 640, y: 260, r: 90 }, { name: 'Moneylender', x: 380, y: 300, r: 75 }, { name: 'Bank', x: 860, y: 560, r: 70 }, { name: 'SHG', x: 470, y: 470, r: 60 }, { name: 'Block office', x: 140, y: 120, r: 80 }];
    ses.tl.events = [{ year: 1987, text: 'Drought' }, { year: 2002, text: 'Road built' }, { year: 2008, text: 'Big flood' }, { year: 2020, text: 'Lockdown' }];
    ses.tl.periods = [1990, 2000, 2010, 2020]; ses.tl.trends = [{ name: 'People working in cities', vals: { 1990: 1, 2000: 2, 2010: 4, 2020: 5 } }, { name: 'Farm income', vals: { 1990: 3, 2000: 3, 2010: 2, 2020: 2 } }];
    ses.wr.cards = ['Ram Singh', 'Shanti Devi', 'Mohan', 'Fatima', 'Babulal', 'Kishan', 'Radha', 'Iqbal'].map((name, i) => ({ name, pile: [0, 2, 1, 3, 2, 1, -1, 2][i] }));
    ses.wr.piles[0].crit = 'Pucca house, tractor'; ses.wr.piles[3].crit = 'No land, works for others';
    render();
  };
  if (store.data.seen) $('#start').hidden = true;
  render();
  window.__gw = { table: t => { S.tab = t; render(); return table(); } };
})();
