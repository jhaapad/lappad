/* Anchor: a life history calendar with remembered events, for interviews. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('anchor.v1', { people: [], cur: null, local: [], region: 'all', hide: [] }), S = store.set;
  const NOW = new Date().getFullYear();
  // national events, and a few by state; [year, text, region]
  const EVENTS = [
    [1947, 'Independence and Partition', 'all'], [1950, 'India becomes a republic', 'all'], [1952, 'First general election', 'all'], [1962, 'War with China', 'all'], [1964, 'Nehru dies', 'all'],
    [1965, 'War with Pakistan', 'all'], [1966, 'Indira Gandhi becomes prime minister', 'all'], [1966, 'Haryana becomes a state', 'Haryana'], [1967, 'Bihar famine', 'Bihar'], [1969, 'Banks nationalised', 'all'], [1971, 'Bangladesh war', 'all'],
    [1974, 'JP movement', 'Bihar'], [1975, 'The Emergency', 'all'], [1977, 'Janata government', 'all'], [1982, 'Asian Games in Delhi, colour TV arrives', 'all'], [1983, 'India wins the Cricket World Cup', 'all'],
    [1984, 'Indira Gandhi killed', 'all'], [1984, 'Bhopal gas leak', 'all'], [1987, 'Ramayan on Doordarshan', 'all'], [1987, 'Great drought', 'all'], [1990, 'Mandal Commission protests', 'all'],
    [1991, 'Rajiv Gandhi killed', 'all'], [1991, 'Economic reforms, the rupee devalued', 'all'], [1992, 'Babri Masjid demolished', 'all'], [1993, 'Latur earthquake', 'Maharashtra'], [1998, 'Pokhran nuclear tests', 'all'],
    [1999, 'Kargil war', 'all'], [1999, 'Odisha super cyclone', 'Odisha'], [2000, 'Jharkhand, Uttarakhand and Chhattisgarh become states', 'all'], [2001, 'Gujarat earthquake', 'Gujarat'], [2002, 'Delhi Metro opens', 'Delhi'],
    [2004, 'Indian Ocean tsunami', 'all'], [2005, 'Nitish Kumar becomes chief minister', 'Bihar'], [2006, 'NREGA job scheme begins', 'all'], [2008, 'Kosi flood', 'Bihar'], [2008, 'Mumbai attacks', 'all'],
    [2010, 'Commonwealth Games in Delhi', 'Delhi'], [2011, 'India wins the Cricket World Cup again', 'all'], [2011, 'Anna Hazare movement', 'all'], [2013, 'Kedarnath flood', 'Uttarakhand'], [2014, 'Narendra Modi becomes prime minister', 'all'],
    [2014, 'Telangana becomes a state', 'Telangana'], [2014, 'Jan Dhan bank accounts', 'all'], [2016, 'Demonetisation of 500 and 1000 rupee notes', 'all'], [2016, 'Alcohol banned in Bihar', 'Bihar'], [2016, 'Jio launches cheap mobile data', 'all'],
    [2017, 'GST begins', 'all'], [2019, 'Article 370 removed', 'all'], [2020, 'Covid lockdown, walk home from cities', 'all'], [2021, 'Covid second wave', 'all'], [2023, 'Chandrayaan-3 lands on the Moon', 'all'],
  ];
  const REGIONS = ['all', 'Bihar', 'Delhi', 'Gujarat', 'Haryana', 'Maharashtra', 'Odisha', 'Telangana', 'Uttarakhand'];
  const DOMAINS = ['Residence', 'Work', 'Marriage', 'Children', 'Schooling', 'Migration', 'Health', 'Land and house', 'Debt'];
  const COLS = { Residence: '#6fb8ff', Work: '#68e1a0', Marriage: '#ff8aa8', Children: '#ffd36f', Schooling: '#c79bff', Migration: '#4fd1ff', Health: '#ff7a6a', 'Land and house': '#b8e06f', Debt: '#ffb35c' };
  let tab = 'age';
  const person = () => S.people.find(p => p.id === S.cur);
  const save = () => store.save();
  const events = () => EVENTS.concat(S.local.map(l => [l.year, l.text, 'local'])).filter(e => (S.region === 'all' ? true : e[2] === 'all' || e[2] === S.region || e[2] === 'local') && !S.hide.includes(e[0] + e[1])).sort((a, b) => a[0] - b[0]);

  // ---------- birth year from remembered events ----------
  function estimate(p) {
    const xs = Object.entries(p.anchors || {}).filter(([, a]) => a !== '' && a != null).map(([k, a]) => +k.slice(0, 4) - +a);
    if (!xs.length) return null;
    const s = xs.slice().sort((a, b) => a - b), m = s.length % 2 ? s[s.length >> 1] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
    return { year: m, lo: s[0], hi: s[s.length - 1], n: s.length };
  }
  const born = p => p.born || (estimate(p) || {}).year || null;
  function ageView(p) {
    const est = estimate(p);
    let h = `<div class="rowf"><label>Region</label><select class="f" id="region">${REGIONS.map(r => `<option ${r === S.region ? 'selected' : ''} value="${r}">${r === 'all' ? 'All India' : r}</option>`).join('')}</select><label>Known birth year</label><input class="f" id="born" type="number" value="${p.born || ''}" placeholder="if known" style="width:110px"></div>`;
    if (est) h += `<div class="est">Likely born in <b style="font-size:24px">${est.year}</b>${est.n > 1 ? `, between ${est.lo} and ${est.hi} by ${est.n} events` : ', from one event'}. ${est.hi - est.lo > 6 ? '<span class="warn">The events disagree by more than six years; ask again about the ones furthest out.</span>' : ''} <button class="chip" id="useEst">Use ${est.year}</button></div>`;
    h += `<p class="hint" style="color:var(--dim)">Ask: do you remember this? How old were you then? Type the age next to any event they remember.</p>`;
    h += events().map(e => { const k = e[0] + e[1]; return `<div class="ev"><span class="y">${e[0]}</span><span>${esc(e[1])}${e[2] !== 'all' ? ` <small style="color:var(--dim)">${esc(e[2])}</small>` : ''}</span><input class="f" type="number" data-anc="${esc(k)}" value="${(p.anchors || {})[k] ?? ''}" placeholder="age"></div>`; }).join('');
    return h;
  }

  // ---------- the calendar ----------
  function lanes(sp) { const L = []; sp.slice().sort((a, b) => a.from - b.from).forEach(s => { let l = L.find(l => l[l.length - 1].to < s.from); if (!l) { l = []; L.push(l); } l.push(s); }); return L.length ? L : [[]]; }
  function calView(p) {
    const b = born(p) || NOW - 40, y0 = Math.min(b, ...((p.spells || []).map(s => s.from))), years = []; for (let y = y0; y <= NOW; y++) years.push(y);
    const evs = events();
    let h = `<div class="rowf"><select class="f" id="sDom">${DOMAINS.map(d => `<option>${d}</option>`).join('')}</select><input class="f" id="sFrom" type="number" placeholder="from" style="width:84px"><input class="f" id="sTo" type="number" placeholder="to" style="width:84px"><input class="f" id="sLab" placeholder="what, like Delhi, mason, married Sita" style="flex:1"><button class="go" id="sAdd">Add</button></div>
      <p class="legend">Leave "to" empty for something that happened in one year or is still going on. Tap a coloured bar to remove it. Orange cells along the top are remembered events: hover or tap for the name.</p>`;
    h += `<div class="calwrap"><table class="cal" style="width:${130 + years.length * 26}px"><colgroup><col style="width:130px">${years.map(() => '<col style="width:26px">').join('')}</colgroup><thead><tr><th class="dom" style="writing-mode:horizontal-tb;transform:none">Year</th>${years.map(y => `<th>${y}</th>`).join('')}</tr></thead><tbody>`;
    h += `<tr><th class="dom">Events</th>${years.map(y => { const e = evs.filter(x => x[0] === y); return e.length ? `<td class="anc" title="${esc(e.map(x => x[1]).join('; '))}" data-ev="${esc(e.map(x => x[1]).join('; '))}"></td>` : '<td></td>'; }).join('')}</tr>`;
    h += `<tr><th class="dom">Age</th>${years.map(y => `<td class="age">${born(p) && y >= born(p) ? y - born(p) : ''}</td>`).join('')}</tr>`;
    DOMAINS.forEach(d => {
      const sp = (p.spells || []).map((s, i) => ({ ...s, i, to: s.to || (s.open ? NOW : s.from) })).filter(s => s.dom === d);
      lanes(sp).forEach((lane, li) => {
        h += `<tr><th class="dom" style="color:${COLS[d]}">${li ? '' : d}</th>`; let y = y0;
        lane.forEach(s => { const from = Math.max(y0, s.from), to = Math.min(NOW, s.to); while (y < from) { h += '<td></td>'; y++; } if (to >= from) { h += `<td class="sp" colspan="${to - from + 1}" data-sp="${s.i}" title="${esc(s.label)}" style="background:${COLS[d]}">${esc(s.label)}</td>`; y = to + 1; } });
        while (y <= NOW) { h += '<td></td>'; y++; } h += '</tr>';
      });
    });
    h += '</tbody></table></div>';
    const probs = checks(p); if (probs.length) h += `<h4 style="margin:12px 0 4px">To check with the respondent</h4>${probs.map(x => `<div class="${x[0]}" style="margin:3px 0">${esc(x[1])}</div>`).join('')}`;
    return h;
  }
  function checks(p) {
    const out = [], b = born(p), sp = (p.spells || []).map(s => ({ ...s, to: s.to || (s.open ? NOW : s.from) }));
    sp.forEach(s => {
      if (s.from > NOW || s.to > NOW) out.push(['bad', `${s.dom} “${s.label}” runs past this year.`]);
      if (s.to < s.from) out.push(['bad', `${s.dom} “${s.label}” ends before it starts.`]);
      if (b && s.from < b && s.dom !== 'Land and house') out.push(['bad', `${s.dom} “${s.label}” starts in ${s.from}, before the birth year ${b}.`]);
      if (b && s.dom === 'Marriage' && s.from - b < 18) out.push(['warn', `Married at about ${s.from - b}: under 18. Check the year.`]);
      if (b && s.dom === 'Children' && s.from - b < 15) out.push(['warn', `A child in ${s.from}, when the respondent was about ${s.from - b}. Check the year.`]);
      if (b && s.dom === 'Work' && s.from - b < 14) out.push(['warn', `Work from about age ${s.from - b}. Child work, or a wrong year?`]);
    });
    const res = sp.filter(s => s.dom === 'Residence').sort((a, c) => a.from - c.from);
    for (let i = 1; i < res.length; i++) if (res[i].from < res[i - 1].to) out.push(['warn', `Lived in “${res[i - 1].label}” and “${res[i].label}” at the same time, ${res[i].from} to ${Math.min(res[i].to, res[i - 1].to)}. Two homes, or overlapping years?`]);
    for (let i = 1; i < res.length; i++) if (res[i].from > res[i - 1].to + 1) out.push(['warn', `No home recorded from ${res[i - 1].to + 1} to ${res[i].from - 1}.`]);
    const est = estimate(p); if (p.born && est && Math.abs(p.born - est.year) > 3) out.push(['warn', `The stated birth year ${p.born} and the events (${est.year}) differ by ${Math.abs(p.born - est.year)} years.`]);
    return out;
  }
  // ---------- events list ----------
  function eventsView() {
    return `<p style="color:var(--dim)">Add local events people in the area will remember: a flood, a fair, a new road or bridge, an election, a factory closing. They join the list and the calendar.</p>
      <div class="rowf"><input class="f" id="lY" type="number" placeholder="Year" style="width:90px"><input class="f" id="lT" placeholder="Event" style="flex:1"><button class="go" id="lAdd">Add</button></div>
      ${EVENTS.concat(S.local.map(l => [l.year, l.text, 'local'])).sort((a, b) => a[0] - b[0]).map(e => { const k = e[0] + e[1], off = S.hide.includes(k); return `<div class="ev" style="${off ? 'opacity:.4' : ''}"><span class="y">${e[0]}</span><span>${esc(e[1])} <small style="color:var(--dim)">${esc(e[2] === 'all' ? '' : e[2])}</small></span><button class="chip" data-hide="${esc(k)}">${e[2] === 'local' ? 'Remove' : off ? 'Show' : 'Hide'}</button></div>`; }).join('')}`;
  }

  function render() {
    const p = person();
    $('#resp').innerHTML = S.people.length ? S.people.map(q => `<option value="${q.id}" ${q.id === S.cur ? 'selected' : ''}>${esc(q.name)}${born(q) ? ' · born ' + born(q) : ''}</option>`).join('') : '<option>No respondents yet</option>';
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    if (tab === 'events') { $('#view').innerHTML = eventsView(); save(); return; }
    if (!p) { $('#view').innerHTML = '<p style="color:var(--dim)">Add a respondent to begin.</p>'; return; }
    $('#view').innerHTML = tab === 'age' ? ageView(p) : calView(p);
    save();
  }
  function newPerson(name) { const p = { id: 'r' + Date.now().toString(36), name: name || 'Respondent ' + (S.people.length + 1), born: null, anchors: {}, spells: [] }; S.people.push(p); S.cur = p.id; return p; }
  $('#btnNew').onclick = () => { const n = prompt('Name or ID of the respondent'); if (n == null) return; newPerson(n.trim()); tab = 'age'; render(); };
  $('#btnWho').onclick = () => { const p = person(); if (!p) return $('#btnNew').click(); const n = prompt('Rename, or type DELETE to remove this respondent', p.name); if (n == null) return; if (n === 'DELETE') { S.people = S.people.filter(q => q !== p); S.cur = S.people[0] && S.people[0].id; } else p.name = n; render(); };
  $('#resp').onchange = () => { S.cur = $('#resp').value; render(); };
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
  $('#view').addEventListener('change', e => {
    const p = person(), t = e.target;
    if (t.id === 'region') { S.region = t.value; render(); return; }
    if (t.id === 'born') { p.born = +t.value || null; render(); return; }
    if (t.dataset.anc != null) { p.anchors[t.dataset.anc] = t.value === '' ? '' : +t.value; const keep = document.activeElement && document.activeElement.dataset.anc; render(); }
  });
  $('#view').addEventListener('click', e => {
    const p = person(), t = e.target;
    if (t.id === 'useEst') { p.born = estimate(p).year; render(); return; }
    if (t.id === 'sAdd') { const from = +$('#sFrom').value, to = +$('#sTo').value || null, lab = $('#sLab').value.trim(); if (!from) return toast('Give at least the year it started.'); p.spells.push({ dom: $('#sDom').value, from, to, open: !to && ['Residence', 'Work', 'Marriage', 'Land and house', 'Debt', 'Health'].includes($('#sDom').value) && $('#sDom').value !== 'Health' ? true : false, label: lab || $('#sDom').value }); const d = $('#sDom').value; render(); $('#sDom').value = d; return; }
    const sp = t.closest('[data-sp]'); if (sp) { const s = p.spells[+sp.dataset.sp]; if (confirm(`Remove ${s.dom}: ${s.label}?`)) { p.spells.splice(+sp.dataset.sp, 1); render(); } return; }
    const ev = t.closest('[data-ev]'); if (ev) { toast(ev.dataset.ev, 3500); return; }
    if (t.id === 'lAdd') { const y = +$('#lY').value, tx = $('#lT').value.trim(); if (!y || !tx) return toast('Give a year and the event.'); S.local.push({ year: y, text: tx }); render(); return; }
    const hd = t.closest('[data-hide]'); if (hd) { const k = hd.dataset.hide, loc = S.local.findIndex(l => l.year + l.text === k); if (loc >= 0) S.local.splice(loc, 1); else if (S.hide.includes(k)) S.hide = S.hide.filter(x => x !== k); else S.hide.push(k); render(); }
  });
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  $('#btnCsv').onclick = () => {
    const rows = [['respondent', 'birth_year', 'birth_year_from_events', 'domain', 'from', 'to', 'what']];
    S.people.forEach(p => { const e = estimate(p); (p.spells.length ? p.spells : [{}]).forEach(s => rows.push([p.name, p.born, e ? e.year : '', s.dom, s.from, s.to || (s.open ? 'ongoing' : s.from), s.label])); });
    Kit.download(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }), 'life-history.csv');
  };
  $('#btnPng').onclick = () => {
    const p = person(); if (!p) return; const b = born(p) || NOW - 40, y0 = Math.min(b, ...p.spells.map(s => s.from)), n = NOW - y0 + 1, cw = Math.max(14, Math.min(30, 1500 / n)), W = 170 + n * cw + 20, rh = 34;
    const cv = document.createElement('canvas'), rowsN = DOMAINS.length + 2; cv.width = W; cv.height = 90 + rowsN * rh + 30; const g = cv.getContext('2d');
    g.fillStyle = '#0f1014'; g.fillRect(0, 0, W, cv.height); g.fillStyle = '#fff'; g.font = '600 24px system-ui'; g.fillText(`${p.name}${born(p) ? ', born ' + born(p) : ''}`, 20, 36);
    const X = y => 170 + (y - y0) * cw;
    g.font = '11px system-ui'; g.fillStyle = '#999'; for (let y = y0; y <= NOW; y += 5) g.fillText(y, X(y), 64);
    events().forEach(e => { if (e[0] >= y0) { g.fillStyle = 'rgba(255,179,92,.5)'; g.fillRect(X(e[0]), 72, cw - 1, rh - 6); } });
    g.fillStyle = '#ffb35c'; g.font = '600 14px system-ui'; g.fillText('Events', 20, 72 + rh / 2);
    DOMAINS.forEach((d, i) => { const y = 72 + (i + 1) * rh; g.fillStyle = COLS[d]; g.font = '600 14px system-ui'; g.fillText(d, 20, y + rh / 2);
      p.spells.filter(s => s.dom === d).forEach(s => { const to = s.to || (s.open ? NOW : s.from); g.fillStyle = COLS[d]; g.globalAlpha = .8; g.fillRect(X(s.from), y + 4, (to - s.from + 1) * cw - 1, rh - 8); g.globalAlpha = 1; g.fillStyle = '#08090b'; g.font = '12px system-ui, "Noto Sans Devanagari", sans-serif'; g.fillText(s.label.slice(0, Math.max(2, Math.floor((to - s.from + 1) * cw / 7))), X(s.from) + 4, y + rh / 2 + 4); }); });
    cv.toBlob(bl => Kit.download(bl, `life-history-${p.name}.png`));
  };
  $('#btnAll').onclick = () => Kit.download(new Blob([JSON.stringify({ anchor: 1, people: S.people, local: S.local }, null, 1)], { type: 'application/json' }), 'anchor.json');
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.json'); if (!fs.length) return; try { const j = JSON.parse(await fs[0].text()); S.people = j.people || []; S.local = j.local || []; S.cur = S.people[0] && S.people[0].id; render(); } catch (e) { toast('That is not an Anchor file.'); } };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => {
    $('#start').hidden = true; S.region = 'Bihar';
    const p = newPerson('Respondent 12 (sample)'); p.anchors = { '1984Indira Gandhi killed': 12, '1987Ramayan on Doordarshan': 15, '1991Rajiv Gandhi killed': 18, '2008Kosi flood': 35 };
    p.spells = [{ dom: 'Residence', from: 1973, to: 1993, label: 'Siwan village' }, { dom: 'Residence', from: 1993, to: 2008, label: 'Delhi, Shahdara' }, { dom: 'Residence', from: 2006, to: null, open: true, label: 'Siwan again' },
      { dom: 'Schooling', from: 1978, to: 1986, label: 'Village school' }, { dom: 'Work', from: 1984, to: 1993, label: 'Family farm' }, { dom: 'Work', from: 1993, to: 2008, label: 'Mason' }, { dom: 'Marriage', from: 1989, to: null, open: true, label: 'Married' },
      { dom: 'Children', from: 1992, label: 'Son' }, { dom: 'Children', from: 1995, label: 'Daughter' }, { dom: 'Migration', from: 1993, label: 'To Delhi' }, { dom: 'Migration', from: 2008, label: 'Back after flood' }, { dom: 'Debt', from: 2009, to: 2014, label: 'Loan for house' }];
    tab = 'age'; render();
  };
  if (store.data.seen) $('#start').hidden = true;
  if (!S.cur && S.people[0]) S.cur = S.people[0].id;
  render();
  window.__anchor = { estimate: () => estimate(person()), checks: () => checks(person()), tab: t => { tab = t; render(); } };
})();
