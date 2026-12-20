/* Refcheck: look up each reference in Crossref (then OpenAlex), score the match and flag differences. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = {};
  const store = Kit.store('refs.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { refs: store.data.refs || [], busy: false };
  const SAMPLE = `Harvey, D. (2008). The right to the city. New Left Review, 53, 23–40.
Roy, A. (2009). Why India cannot plan its cities: Informality, insurgence and the idiom of urbanization. Planning Theory, 8(1), 76–87.
Bhan, G. (2009). "This is no longer the city I once knew". Evictions, the urban poor and the right to the city in millennial Delhi. Environment and Urbanization, 21(1), 127-142. https://doi.org/10.1177/0956247809103009
Granovetter, M. (1983). The strength of weak ties. American Journal of Sociology, 78(6), 1360–1380.
Mehta, R. & Okonkwo, L. (2021). Rental precarity and digital tenancy platforms in tier-2 Indian cities. Journal of Urban Informatics, 14(3), 201–219.`;

  /* ---------- splitting a pasted list ---------- */
  function split(t) {
    t = t.replace(/\r/g, '').trim(); if (!t) return [];
    let parts;
    if (/\n\s*\n/.test(t)) parts = t.split(/\n\s*\n/);
    else if (/^\s*(\[\d+\]|\d+[.)])\s/m.test(t)) parts = t.split(/\n(?=\s*(?:\[\d+\]|\d+[.)])\s)/);
    else {
      // join wrapped lines: a new reference starts with "Surname, I." or "Surname I" and contains a year soon after
      const lines = t.split('\n'); parts = [];
      lines.forEach(l => { const startsNew = /^\s*[\p{Lu}][\p{L}'’-]+,?\s+(?:[\p{Lu}]\.|[\p{Lu}][\p{L}]+)/u.test(l) && /\(?\b(1[89]\d\d|20\d\d)[a-z]?\)?/.test(l.slice(0, 160)); if (!parts.length || startsNew) parts.push(l); else parts[parts.length - 1] += ' ' + l.trim(); });
    }
    return parts.map(p => p.replace(/^\s*(\[\d+\]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim()).filter(p => p.length > 15);
  }
  const doiOf = s => { const m = s.match(/10\.\d{4,9}\/[^\s"<>]+/i); return m ? m[0].replace(/[.,;)\]]+$/, '') : null; };
  const yearOf = s => { const m = s.match(/\b(1[89]\d\d|20\d\d)\b/); return m ? +m[1] : null; };
  const words = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || [];
  const STOPW = new Set('the a an of and in on for to with from by at as is are its into'.split(' '));
  // share of the candidate title's words that appear in the reference
  function titleSim(ref, title) { const r = new Set(words(ref)), t = words(title).filter(w => !STOPW.has(w)); if (!t.length) return 0; return t.filter(w => r.has(w)).length / t.length; }
  function surnameIn(ref, item) { const a = (item.author || [])[0]; if (!a || !a.family) return null; return words(ref).includes(words(a.family)[0]); }

  /* ---------- lookups ---------- */
  async function getJSON(u) { const r = await fetch(u, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
  async function crossrefSearch(s) { const j = await getJSON('https://api.crossref.org/works?rows=3&select=DOI,title,author,issued,container-title,volume,issue,page,type,publisher&query.bibliographic=' + encodeURIComponent(s.slice(0, 300))); return (j.message && j.message.items) || []; }
  async function crossrefDoi(d) { const j = await getJSON('https://api.crossref.org/works/' + encodeURIComponent(d)); return j.message; }
  async function openalexSearch(s) {
    const t = s.replace(/^[^()]*\(\d{4}[a-z]?\)\.?\s*/, '').split(/[.?!]\s/)[0].slice(0, 200);
    const j = await getJSON('https://api.openalex.org/works?per-page=3&search=' + encodeURIComponent(t));
    return (j.results || []).map(w => ({ DOI: w.doi ? w.doi.replace(/^https?:\/\/doi.org\//, '') : '', title: [w.title || w.display_name || ''], author: (w.authorships || []).map(a => { const n = (a.author && a.author.display_name) || ''; const p = n.split(' '); return { family: p.pop(), given: p.join(' ') }; }), issued: { 'date-parts': [[w.publication_year]] }, 'container-title': [w.primary_location && w.primary_location.source ? w.primary_location.source.display_name : ''], type: w.type, _oa: true }));
  }
  const itemYear = it => { const d = it && (it.issued || it['published-print'] || it['published-online']); return d && d['date-parts'] && d['date-parts'][0] ? d['date-parts'][0][0] : null; };
  const itemTitle = it => (it && it.title && it.title[0]) || '';

  async function check(r) {
    r.state = 'wait'; r.flags = []; draw();
    const doi = doiOf(r.text), y = yearOf(r.text);
    let best = null, bs = 0, alts = [];
    try {
      if (doi) {
        try { const it = await crossrefDoi(doi); const s = titleSim(r.text, itemTitle(it)); if (s >= .6) { best = it; bs = s; } else r.flags.push(`The DOI ${doi} belongs to a different work: "${itemTitle(it)}"`); } catch (e) { r.flags.push(`The DOI ${doi} was not found`); }
      }
      if (!best) { const c = await crossrefSearch(r.text); c.forEach(it => { const s = titleSim(r.text, itemTitle(it)); alts.push([it, s]); if (s > bs) { bs = s; best = it; } }); }
      if (bs < .75) { try { const o = await openalexSearch(r.text); o.forEach(it => { const s = titleSim(r.text, itemTitle(it)); alts.push([it, s]); if (s > bs) { bs = s; best = it; } }); } catch (e) { } }
    } catch (e) { r.state = 'error'; r.err = 'Could not reach the lookup services. Check the connection and try again.'; draw(); return; }
    r.alts = alts.filter(a => a[0] !== best && a[1] >= .4).slice(0, 2).map(a => a[0]);
    if (!best || bs < .6) { r.state = 'no'; r.item = null; r.sim = bs; if (best && bs >= .4) r.alts.unshift(best); draw(); return; }
    r.item = best; r.sim = bs;
    const iy = itemYear(best); if (y && iy && Math.abs(iy - y) >= 1) r.flags.push(`Year: the record says ${iy}, the reference says ${y}` + (Math.abs(iy - y) === 1 ? ' (often online first vs print)' : ''));
    const sn = surnameIn(r.text, best); if (sn === false) r.flags.push(`First author: the record has ${best.author[0].given || ''} ${best.author[0].family}`.replace(/\s+/g, ' '));
    if (bs < .85) r.flags.push('The title only partly matches; check this is the same work.');
    if (!doi && best.DOI) r.flags.push('No DOI in your reference. Adding one helps readers: ' + best.DOI);
    r.state = r.flags.filter(f => !f.startsWith('No DOI')).length ? 'odd' : 'ok'; draw();
  }
  async function checkAll() {
    if (st.busy) return; if (!st.refs.length) return toast('Paste a reference list first.');
    st.busy = true; $('#btnCheck').textContent = 'Checking…';
    const queue = st.refs.filter(r => r.state !== 'ok' && r.state !== 'odd' && r.state !== 'no'); let i = 0;
    const worker = async () => { while (i < queue.length) { const r = queue[i++]; await check(r); save(); await new Promise(z => setTimeout(z, 120)); } };
    await Promise.all([worker(), worker()]);
    st.busy = false; $('#btnCheck').textContent = 'Check again'; save();
  }
  const save = () => { store.data.refs = st.refs.map(r => ({ text: r.text, state: r.state, flags: r.flags, item: r.item, alts: r.alts })); persist(); };

  /* ---------- screen ---------- */
  function authors(it, n) { const a = (it.author || []).map(x => x.family ? x.family + (x.given ? ', ' + x.given.split(/[\s-]+/).map(g => g[0] + '.').join(' ') : '') : x.name).filter(Boolean); if (!a.length) return ''; if (a.length > n) return a.slice(0, n).join(', ') + ', et al.'; return a.length > 1 ? a.slice(0, -1).join(', ') + ', & ' + a[a.length - 1] : a[0]; }
  function apa(it) { const c = (it['container-title'] || [])[0] || '', y = itemYear(it) || 'n.d.'; let s = `${authors(it, 20)} (${y}). ${itemTitle(it)}.`; if (c) s += ` ${c}` + (it.volume ? `, ${it.volume}` : '') + (it.issue ? `(${it.issue})` : '') + (it.page ? `, ${it.page.replace('-', '–')}` : '') + '.'; else if (it.publisher) s += ` ${it.publisher}.`; if (it.DOI) s += ` https://doi.org/${it.DOI}`; return s.replace(/\s+/g, ' '); }
  function draw() {
    const R = st.refs;
    $('#sAll').textContent = R.length; $('#sOk').textContent = R.filter(r => r.state === 'ok').length; $('#sOdd').textContent = R.filter(r => r.state === 'odd').length; $('#sNo').textContent = R.filter(r => r.state === 'no').length;
    if (!R.length) { $('#res').innerHTML = '<div class="empty">Tap Paste and drop in a reference list in any style.</div>'; return; }
    const B = { ok: ['b-ok', 'Found'], odd: ['b-odd', 'Found, details differ'], no: ['b-no', 'Not found'], wait: ['b-wait', 'Checking'], error: ['b-no', 'Lookup failed'], new: ['b-wait', 'Not checked'] };
    $('#res').innerHTML = R.map((r, i) => {
      const b = B[r.state || 'new'] || B.new; let h = `<div class="ref"><div class="in"><span class="badge ${b[0]}">${b[1]}</span>${esc(r.text)}</div>`;
      if (r.item) h += `<div class="found">${esc(apa(r.item))}${r.item.DOI ? ` <a href="https://doi.org/${esc(r.item.DOI)}" target="_blank" rel="noopener">open</a>` : ''}</div>`;
      if (r.flags && r.flags.length) h += `<ul class="flags">${r.flags.map(f => `<li${f.startsWith('No DOI') ? ' class="tip"' : ''}>${esc(f)}</li>`).join('')}</ul>`;
      if (r.state === 'no') h += `<div class="flags">Not in Crossref or OpenAlex. It may be a book, report or thesis without a DOI, or it may not exist. Search for it by title before citing it.</div>`;
      if (r.err) h += `<div class="flags">${esc(r.err)}</div>`;
      if (r.alts && r.alts.length) h += `<div class="alt">${r.alts.map((a, j) => `<button data-i="${i}" data-j="${j}">Did you mean: ${esc(itemTitle(a).slice(0, 70))} (${itemYear(a) || 'n.d.'})?</button>`).join('')}</div>`;
      return h + '</div>';
    }).join('');
    $('#res').querySelectorAll('.alt button').forEach(bt => bt.onclick = () => { const r = st.refs[+bt.dataset.i], a = r.alts[+bt.dataset.j]; r.alts.splice(+bt.dataset.j, 1); if (r.item) r.alts.push(r.item); r.item = a; r.state = 'odd'; r.flags = ['You picked this match by hand.']; save(); draw(); });
  }
  $('#btnPaste').onclick = () => P.open('Paste references', b => {
    P.note(b, 'One reference per line, or separated by blank lines, or numbered. Wrapped lines are joined up.');
    const ta = el('textarea', 'paste'); ta.value = st.refs.map(r => r.text).join('\n\n'); b.appendChild(ta);
    P.button(b, 'Use this list', () => { const old = new Map(st.refs.map(r => [r.text, r])); st.refs = split(ta.value).map(t => old.get(t) || { text: t, state: 'new' }); save(); P.close(); draw(); $('#btnCheck').textContent = 'Check them'; }, 'go small');
  });
  $('#btnCheck').onclick = () => { if ($('#btnCheck').textContent === 'Check again') st.refs.forEach(r => r.state = 'new'); checkAll(); };
  function bibkey(it, i) { const a = ((it.author || [])[0] || {}).family || 'ref'; return words(a)[0] + (itemYear(it) || '') + (words(itemTitle(it)).find(w => !STOPW.has(w)) || i); }
  function bibtex() { return st.refs.filter(r => r.item).map((r, i) => { const it = r.item, type = /book-chapter/.test(it.type) ? 'incollection' : /book/.test(it.type) ? 'book' : 'article', f = { author: (it.author || []).map(a => a.family ? `${a.family}, ${a.given || ''}`.trim().replace(/,$/, '') : a.name).join(' and '), title: itemTitle(it), year: itemYear(it), journal: type === 'article' ? (it['container-title'] || [])[0] : '', booktitle: type === 'incollection' ? (it['container-title'] || [])[0] : '', volume: it.volume, number: it.issue, pages: it.page, publisher: it.publisher, doi: it.DOI }; return `@${type}{${bibkey(it, i)},\n` + Object.entries(f).filter(([, v]) => v).map(([k, v]) => `  ${k} = {${String(v).replace(/[{}]/g, '')}}`).join(',\n') + '\n}'; }).join('\n\n'); }
  function ris() { return st.refs.filter(r => r.item).map(r => { const it = r.item, ty = /book-chapter/.test(it.type) ? 'CHAP' : /book/.test(it.type) ? 'BOOK' : 'JOUR'; const L = [`TY  - ${ty}`]; (it.author || []).forEach(a => L.push(`AU  - ${a.family ? a.family + ', ' + (a.given || '') : a.name}`)); L.push(`TI  - ${itemTitle(it)}`, `PY  - ${itemYear(it) || ''}`); const c = (it['container-title'] || [])[0]; if (c) L.push(`T2  - ${c}`); if (it.volume) L.push(`VL  - ${it.volume}`); if (it.issue) L.push(`IS  - ${it.issue}`); if (it.page) { const [sp, ep] = it.page.split('-'); L.push(`SP  - ${sp}`); if (ep) L.push(`EP  - ${ep}`); } if (it.DOI) L.push(`DO  - ${it.DOI}`); L.push('ER  - '); return L.join('\n'); }).join('\n\n'); }
  $('#btnExport').onclick = () => P.open('Export', b => {
    const n = st.refs.filter(r => r.item).length; P.note(b, `${n} of ${st.refs.length} references have a matched record. Those not found are left out of BibTeX, RIS and APA, and listed in the report.`);
    P.button(b, 'BibTeX', () => Kit.download(new Blob([bibtex()], { type: 'text/plain' }), 'references.bib'));
    P.button(b, 'RIS', () => Kit.download(new Blob([ris()], { type: 'application/x-research-info-systems' }), 'references.ris'));
    P.button(b, 'APA list', () => Kit.download(new Blob([st.refs.filter(r => r.item).map(r => apa(r.item)).sort().join('\n\n')], { type: 'text/plain' }), 'references-apa.txt'));
    P.button(b, 'Report (CSV)', () => Kit.download(new Blob([Files.csv([['your reference', 'result', 'matched title', 'year', 'doi', 'notes']].concat(st.refs.map(r => [r.text, r.state, r.item ? itemTitle(r.item) : '', r.item ? itemYear(r.item) : '', r.item ? r.item.DOI : '', (r.flags || []).join(' | ')])))], { type: 'text/csv' }), 'reference-check.csv'));
  });
  $('#btnSet').onclick = () => P.open('Refcheck', b => {
    P.note(b, 'A reference counts as found when most of the words in a record\'s title appear in it. Flags show where the details differ, so you can fix them before submitting.');
    P.note(b, 'Crossref holds over 150 million records with DOIs and OpenAlex adds many more. Books without DOIs, government reports, theses and newspaper pieces are often missing, so "not found" is a prompt to check by hand.');
    P.button(b, 'Clear the list', () => { st.refs = []; save(); P.close(); draw(); });
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); if (!st.refs.length) $('#btnPaste').click(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; store.data.seen = 1; st.refs = split(SAMPLE).map(t => ({ text: t, state: 'new' })); save(); draw(); checkAll(); };
  if (store.data.seen) $('#start').hidden = true;
  draw();
  window.__refs = { st, split, check, checkAll, bibtex, ris, apa, titleSim };
})();
