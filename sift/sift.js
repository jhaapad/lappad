/* Sift: search many PDFs at once, with proximity, a terms grid and a quote basket. Text is kept in IndexedDB. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { near: 12, snippet: 28 };
  const store = Kit.store('sift.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = '../lib/pdfjs/pdf.worker.min.js';
  const st = { docs: [], quotes: [], view: 'find', busy: false, blobs: new Map() };

  /* ---------- storage ---------- */
  let dbp = null;
  function db() { return dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('sift', 1); r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('blobs'); r.result.createObjectStore('quotes', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); }
  async function tx(name, mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(name, mode), s = t.objectStore(name); const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); }
  const all = name => tx(name, 'readonly', s => s.getAll());
  async function load() { try { st.docs = await all('docs'); st.quotes = (await all('quotes')).sort((a, b) => a.t - b.t); } catch (e) { } st.docs.forEach(index); show(); }

  /* ---------- reading PDFs ---------- */
  function index(doc) { doc.pages.forEach(p => { p.toks = []; for (const m of p.text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)) p.toks.push({ w: m[0].toLowerCase(), s: m.index, e: m.index + m[0].length }); }); }
  async function readPdf(file, onProg) {
    const buf = await file.arrayBuffer(), pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
    let labels = null; try { labels = await pdf.getPageLabels(); } catch (e) { }
    let title = ''; try { const m = await pdf.getMetadata(); title = (m.info && m.info.Title) || ''; } catch (e) { }
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const pg = await pdf.getPage(i), tc = await pg.getTextContent();
      let text = '', lastY = null;
      tc.items.forEach(it => { if (!('str' in it)) return; const y = it.transform ? it.transform[5] : null; if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) { if (/[a-z]-$/.test(text)) text = text.slice(0, -1); else text += ' '; } text += it.str; if (it.hasEOL && !/-$/.test(text)) text += ' '; lastY = y; });
      pages.push({ n: i, label: labels && labels[i - 1] ? labels[i - 1] : String(i), text: text.replace(/\s+/g, ' ').trim() });
      onProg && onProg(i / pdf.numPages);
    }
    return { id: file.name + ':' + file.size, name: file.name.replace(/\.pdf$/i, ''), title, pages, added: Date.now() };
  }
  async function add() {
    if (st.busy) return; const fs = await Files.pick('.pdf,application/pdf', true); if (!fs.length) return;
    st.busy = true; let done = 0, empty = 0;
    for (const f of fs) {
      $('#res').innerHTML = `<div class="prog">Reading ${esc(f.name)} (${done + 1} of ${fs.length})<i style="width:0"></i></div>`;
      try {
        const d = await readPdf(f, p => { const i = $('#res i'); if (i) i.style.width = (p * 100) + '%'; });
        if (!d.pages.some(p => p.text.length > 20)) empty++;
        await tx('docs', 'readwrite', s => s.put(d)); await tx('blobs', 'readwrite', s => s.put(f, d.id));
        index(d); st.docs = st.docs.filter(x => x.id !== d.id).concat(d); done++;
      } catch (e) { toast(f.name + ': could not read it'); }
    }
    st.busy = false; show(); toast(`${done} PDF${done === 1 ? '' : 's'} added.` + (empty ? ` ${empty} had no text to search, probably scans.` : ''));
  }

  /* ---------- searching ---------- */
  function parse(q) {
    const phrases = [], terms = [], not = [];
    q = q.replace(/"([^"]+)"/g, (m, p) => { phrases.push(p.toLowerCase().split(/\s+/).filter(Boolean).map(rx)); return ' '; });
    q.split(/\s+/).filter(Boolean).forEach(t => { if (t.startsWith('-') && t.length > 1) not.push(rx(t.slice(1))); else terms.push(rx(t)); });
    return { phrases, terms, not };
  }
  function rx(t) { return new RegExp('^(?:' + t.toLowerCase().split('|').map(a => a.replace(/[.+?^${}()[\]\\]/g, '\\$&').replace(/\*/g, '.*')).join('|') + ')$', 'u'); }
  // each required unit (a word or a phrase) must occur, all within S.near words of each other
  function matchPage(p, Q) {
    const k = p.toks; if (Q.not.some(r => k.some(t => r.test(t.w)))) return null;
    const units = [...Q.terms.map(r => [r]), ...Q.phrases]; if (!units.length) return null;
    const pos = units.map(u => { const out = []; for (let i = 0; i + u.length <= k.length; i++) { let ok = true; for (let j = 0; j < u.length; j++) if (!u[j].test(k[i + j].w)) { ok = false; break; } if (ok) out.push([i, i + u.length - 1]); } return out; });
    if (pos.some(x => !x.length)) return null;
    if (units.length === 1) return { spans: pos[0], best: pos[0][0][0], count: pos[0].length };
    // smallest window holding one of each unit
    const ev = []; pos.forEach((l, u) => l.forEach(([a, b]) => ev.push([a, b, u]))); ev.sort((x, y) => x[0] - y[0]);
    const have = new Map(); let lo = 0, best = null;
    for (let hi = 0; hi < ev.length; hi++) {
      have.set(ev[hi][2], (have.get(ev[hi][2]) || 0) + 1);
      while (have.size === units.length) { const w = ev[hi][1] - ev[lo][0]; if (!best || w < best.w) best = { w, a: ev[lo][0], b: Math.max(...ev.slice(lo, hi + 1).map(e => e[1])) }; const u = ev[lo][2]; have.set(u, have.get(u) - 1); if (!have.get(u)) have.delete(u); lo++; }
    }
    if (!best || best.w > S.near) return null;
    let count = 0; // how many separate close clusters
    return { spans: ev.filter(e => e[0] >= best.a - S.near && e[1] <= best.b + S.near).map(e => [e[0], e[1]]), best: best.a, count: Math.max(1, count + 1) };
  }
  function snippet(p, m) {
    const k = p.toks, a = Math.max(0, m.best - S.snippet), b = Math.min(k.length - 1, m.best + S.snippet + 6);
    const s0 = k[a].s, s1 = k[b].e, marks = m.spans.filter(([x, y]) => x >= a && y <= b).map(([x, y]) => [k[x].s, k[y].e]).sort((x, y) => x[0] - y[0]);
    let h = '', last = s0; marks.forEach(([x, y]) => { if (x < last) return; h += esc(p.text.slice(last, x)) + '<em>' + esc(p.text.slice(x, y)) + '</em>'; last = y; });
    h += esc(p.text.slice(last, s1));
    return { html: (a > 0 ? '… ' : '') + h + (b < k.length - 1 ? ' …' : ''), plain: p.text.slice(s0, s1) };
  }
  function find() {
    const q = $('#q').value.trim();
    if (!q) { $('#sHits').textContent = 0; return empty(st.docs.length ? 'Type what you are looking for. Two words find pages where both are close together.' : 'Add PDFs to begin.'); }
    const Q = parse(q), out = [];
    st.docs.forEach(d => d.pages.forEach(p => { const m = matchPage(p, Q); if (m) out.push({ d, p, m }); }));
    $('#sHits').textContent = out.length;
    if (!out.length) return empty('Nothing on any page. Try a star for word endings, like evict*, or allow a wider distance.');
    out.sort((x, y) => y.m.spans.length - x.m.spans.length);
    $('#res').innerHTML = out.slice(0, 400).map((r, i) => { const sn = snippet(r.p, r.m); r.sn = sn; const kept = st.quotes.some(q => q.doc === r.d.id && q.page === r.p.n && q.text === sn.plain); return `<div class="hit"><div class="h"><b>${esc(r.d.name)}</b><span>p. ${esc(r.p.label)}</span></div><p>${sn.html}</p><div class="act"><button data-k="${i}" class="${kept ? 'kept' : ''}">${kept ? 'Kept' : 'Keep quote'}</button><button data-o="${i}">Open page</button></div></div>`; }).join('') + (out.length > 400 ? `<div class="note">First 400 of ${out.length} pages.</div>` : '');
    $('#res').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const r = out[+b.dataset.k]; keep(r.d, r.p, r.sn.plain); b.textContent = 'Kept'; b.classList.add('kept'); });
    $('#res').querySelectorAll('[data-o]').forEach(b => b.onclick = () => { const r = out[+b.dataset.o]; openPage(r.d, r.p); });
  }
  function grid() {
    const terms = $('#gq').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 8);
    if (!st.docs.length) return empty('Add PDFs to begin.');
    if (!terms.length) return empty('Type a few terms separated by commas, like: rent, eviction, landlord*. Each cell counts the pages where a PDF mentions the term.');
    const Qs = terms.map(parse), rows = st.docs.map(d => ({ d, c: Qs.map(Q => d.pages.filter(p => matchPage(p, Q)).length) }));
    const mx = Math.max(1, ...rows.flatMap(r => r.c));
    st.gridTable = [['PDF', ...terms]].concat(rows.map(r => [r.d.name, ...r.c]));
    $('#sHits').textContent = rows.reduce((a, r) => a + r.c.reduce((x, y) => x + y, 0), 0);
    $('#res').innerHTML = `<div class="note">Pages that mention each term, per PDF. Tap a number to see those pages.</div><table><tr><th>PDF</th>${terms.map(t => `<th>${esc(t)}</th>`).join('')}</tr>${rows.map((r, ri) => `<tr><td>${esc(r.d.name)}</td>${r.c.map((c, ci) => `<td class="c" data-r="${ri}" data-c="${ci}"><b style="--a:${(c / mx * .55).toFixed(2)}">${c}</b></td>`).join('')}</tr>`).join('')}</table>`;
    $('#res').querySelectorAll('td.c').forEach(td => td.onclick = () => { $('#q').value = terms[+td.dataset.c]; setView('find'); });
  }
  function empty(t) { $('#res').innerHTML = `<div class="empty">${t}</div>`; }
  async function openPage(d, p) {
    let b = st.blobs.get(d.id); if (!b) { try { b = await tx('blobs', 'readonly', s => s.get(d.id)); } catch (e) { } }
    if (!b) return toast('The PDF itself is not on this device any more. Add it again to open pages.');
    st.blobs.set(d.id, b); const u = URL.createObjectURL(b); window.open(u + '#page=' + p.n, '_blank');
  }
  async function keep(d, p, text) {
    const q = { id: d.id + ':' + p.n + ':' + Date.now(), doc: d.id, name: d.name, title: d.title, page: p.n, label: p.label, text, note: '', t: Date.now() };
    st.quotes.push(q); try { await tx('quotes', 'readwrite', s => s.put(q)); } catch (e) { } count();
  }
  function count() { $('#nQ').textContent = st.quotes.length; $('#sQ').textContent = st.quotes.length; }
  function show() {
    $('#sFiles').textContent = st.docs.length; $('#sPages').textContent = st.docs.reduce((a, d) => a + d.pages.length, 0).toLocaleString(); count();
    $('#findBar').hidden = st.view !== 'find'; $('#gridBar').hidden = st.view !== 'grid';
    (st.view === 'find' ? find : grid)();
  }
  function setView(v) { st.view = v; document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); show(); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm; ['#q', '#gq'].forEach(s => $(s).addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(show, 250); }));
  const NEAR = [5, 12, 25, 60, 200];
  $('#btnNear').onclick = () => { S.near = NEAR[(NEAR.indexOf(S.near) + 1) % NEAR.length]; persist(); $('#btnNear').textContent = S.near >= 200 ? 'same page' : 'within ' + S.near; show(); };
  $('#btnNear').textContent = S.near >= 200 ? 'same page' : 'within ' + S.near;
  $('#btnOpen').onclick = add;
  $('#btnLib').onclick = openLib;
  function openLib() {
    P.open('Library', b => {
      if (!st.docs.length) P.note(b, 'No PDFs yet.');
      const ul = el('ul', 'list');
      st.docs.slice().sort((a, c) => a.name.localeCompare(c.name)).forEach(d => { const li = el('li'); const words = d.pages.reduce((a, p) => a + p.toks.length, 0); li.innerHTML = `<div>${esc(d.name)}<small>${d.pages.length} pages · ${words.toLocaleString()} words${words < d.pages.length * 20 ? ' · little text, maybe a scan' : ''}</small></div><button class="chip">Remove</button>`; li.querySelector('button').onclick = async () => { st.docs = st.docs.filter(x => x !== d); try { await tx('docs', 'readwrite', s => s.delete(d.id)); await tx('blobs', 'readwrite', s => s.delete(d.id)); } catch (e) { } openLib(); }; ul.appendChild(li); });
      b.appendChild(ul);
    });
  }
  $('#btnQuotes').onclick = openQuotes;
  function openQuotes() {
    P.open('Quotes', b => {
      if (!st.quotes.length) P.note(b, 'Quotes you keep from search results gather here, with their page numbers.');
      st.quotes.forEach(q => { const d = el('div', 'q'); d.innerHTML = `<blockquote>“${esc(q.text)}”</blockquote><small>${esc(q.name)}, p. ${esc(q.label)}</small><textarea rows="2" placeholder="Your note"></textarea><div class="rowbtns"><button class="chip">Remove</button></div>`; const ta = d.querySelector('textarea'); ta.value = q.note || ''; ta.onchange = async () => { q.note = ta.value; try { await tx('quotes', 'readwrite', s => s.put(q)); } catch (e) { } }; d.querySelector('button').onclick = async () => { st.quotes = st.quotes.filter(x => x !== q); try { await tx('quotes', 'readwrite', s => s.delete(q.id)); } catch (e) { } count(); openQuotes(); }; b.appendChild(d); });
    });
  }
  P.onclose = show;
  $('#btnExport').onclick = () => P.open('Export', b => {
    if (st.view === 'grid' && st.gridTable) P.button(b, 'Grid as CSV', () => Kit.download(new Blob([Files.csv(st.gridTable)], { type: 'text/csv' }), 'sift-grid.csv'));
    if (!st.quotes.length) return P.note(b, 'Keep some quotes first.');
    P.note(b, st.quotes.length + ' quotes.');
    P.button(b, 'Markdown', () => Kit.download(new Blob([st.quotes.map(q => `> ${q.text}\n\n— ${q.name}${q.title && q.title !== q.name ? ' (' + q.title + ')' : ''}, p. ${q.label}${q.note ? '\n\nNote: ' + q.note : ''}\n`).join('\n')], { type: 'text/markdown' }), 'sift-quotes.md'));
    P.button(b, 'CSV', () => Kit.download(new Blob([Files.csv([['file', 'title', 'page', 'quote', 'note']].concat(st.quotes.map(q => [q.name, q.title, q.label, q.text, q.note])))], { type: 'text/csv' }), 'sift-quotes.csv'));
    P.button(b, 'Copy all', async () => { try { await navigator.clipboard.writeText(st.quotes.map(q => `“${q.text}” (${q.name}, p. ${q.label})`).join('\n\n')); toast('Copied.'); } catch (e) { toast('Could not copy here.'); } });
  });
  $('#btnSet').onclick = () => P.open('Sift', b => {
    P.range(b, 'Snippet length', 'snippet', 10, 60, 2, v => v + ' words each side');
    P.grp(b, 'Searching');
    P.note(b, 'Several words find pages where all of them sit within the distance shown on the button next to the search box. Quotes keep words together. A star matches endings (evict*), a bar gives choices (rent|lease), and a minus leaves pages out (-appendix).');
    P.note(b, 'Page numbers use the numbers printed in the PDF when it has them, so they match what you would cite.');
    P.button(b, 'Clear the library', async () => { if (!confirm('Remove every PDF and quote from this device?')) return; st.docs = []; st.quotes = []; try { await tx('docs', 'readwrite', s => s.clear()); await tx('blobs', 'readwrite', s => s.clear()); await tx('quotes', 'readwrite', s => s.clear()); } catch (e) { } P.close(); });
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); show(); };
  if (store.data.seen) $('#start').hidden = true;
  load();
  window.__sift = { st, S, readPdf, index, add, show, setView, parse, matchPage, keep, tx };
})();
