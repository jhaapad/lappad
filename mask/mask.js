/* Mask: pseudonymise transcripts on the device. Same original, same stand-in, across all files. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { brackets: true, dates: false, pins: true, guess: true, labels: true };
  const store = Kit.store('mask.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { files: [], cur: 0, ents: new Map(), extra: [], view: 'in', swaps: 0 };
  const SAMPLE = `Interviewer: Thank you for meeting me. Could you tell me about your work?
Ramesh Kumar: I came to Delhi from Gaya in 2009. First I worked at a dhaba near Karol Bagh, then Sunita didi helped me get a job.
Interviewer: How did you meet Sunita?
Ramesh Kumar: She lives two lanes from us in Sangam Vihar. Her husband Mr. Verma drives an auto. Ramesh ji, she said, call this number, 98110 45672.
Interviewer: And the job now?
Ramesh Kumar: Security guard. The agency took my Aadhaar, 4521 8890 1234, and my PAN, ABCPK1234D. Salary comes on the 7th. My son Aman studies at a school in Dwarka.
Interviewer: Can I write to you later?
Ramesh Kumar: Yes, my nephew made an email: ramesh.k1985@gmail.com. Pincode is 110080.`;

  // capitalised words that are rarely names
  const COMMON = new Set(('I Im Ive Id Ill The A An And But Or So If When Then Yes No Ok Okay Oh Thank Thanks Please Hello Hi Sir Madam Mam Ji Interviewer Respondent Speaker Q A Mr Mrs Ms Dr Prof Shri Smt Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December ' +
    'What Who Where Why How Which Could Would Should Can Will Do Did Does Is Are Was Were My Your Our Their His Her Its We You They He She It This That These Those There Here First Second Third Now Later After Before Also Because Since Still Just Very Some Many Every Each All Both Not Never Always Maybe Well Yeah Hmm Uh Um Right Sure Of In On At To From For With By About As Into Like ' +
    'English Hindi India Indian God Covid Diwali Holi Eid Christmas Government Police School College University Hospital Aadhaar PAN Ration Card Bank Salary Agency Security Guard Auto Metro Bus Didi Bhaiya Bhai Uncle Aunty Mother Father Son Daughter Husband Wife').split(' ').map(w => w.toLowerCase()));
  const HON = '(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt|Sri|Kumari|Pandit|Ustad|Maulana|Sardar|Babu)\\.?';
  const PLACE_CUE = /\b(?:in|at|from|near|to|towards|of)\s+$/i;
  const B = s => `(?<![\\p{L}\\p{N}_])${s}(?![\\p{L}\\p{N}_])`;
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function detect() {
    const found = new Map(); // key: lowercase original
    const add = (orig, type, auto) => { orig = orig.trim(); if (orig.length < 2) return; const k = orig.toLowerCase(); const old = st.ents.get(k); if (found.has(k)) { found.get(k).count++; return; } found.set(k, { orig, type: old ? old.type : type, on: old ? old.on : auto !== false, rep: old ? old.rep : '', count: 1, manual: old && old.manual }); };
    const all = st.files.map(f => f.text).join('\n\u0000\n');
    // fixed patterns
    for (const m of all.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) add(m[0], 'email');
    for (const m of all.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"')]+/g)) add(m[0], 'link');
    for (const m of all.matchAll(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g)) add(m[0], 'id');
    for (const m of all.matchAll(/\b[A-Z]{5}\d{4}[A-Z]\b/g)) add(m[0], 'id');
    for (const m of all.matchAll(/(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{3,5}(?:[\s-]?\d{2,5})?/g)) { const d = m[0].replace(/\D/g, ''); if (d.length >= 10 && d.length <= 13 && !/^\d{4}[\s-]?\d{4}[\s-]?\d{4}$/.test(m[0].trim())) add(m[0], 'phone'); }
    if (S.pins) for (const m of all.matchAll(/\b[1-9]\d{5}\b/g)) add(m[0], 'pin');
    if (S.dates) for (const m of all.matchAll(/\b(?:\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?(?:\s+\d{4})?)\b/gi)) add(m[0], 'date');
    // speaker labels at the start of a line
    const labels = new Set();
    if (S.labels) for (const m of all.matchAll(/^[ \t]*([\p{Lu}][\p{L}.'-]*(?:[ \t]+[\p{Lu}][\p{L}.'-]*){0,3})[ \t]*:/gmu)) { const n = m[1].trim(); if (!COMMON.has(n.toLowerCase().replace(/\W/g, ''))) { labels.add(n.toLowerCase()); add(n, 'person'); } }
    // titles: Mr. Verma, Dr Sharma
    for (const m of all.matchAll(new RegExp(HON + '\\s+([\\p{Lu}][\\p{L}\'-]+(?:\\s+[\\p{Lu}][\\p{L}\'-]+)?)', 'gu'))) add(m[1], 'person');
    // "Name ji / didi / bhaiya / sir"
    for (const m of all.matchAll(/([\p{Lu}][\p{L}'-]+)\s+(?:ji|didi|bhaiya|bhai|sahab|saab|sir|madam|aunty|uncle|chacha|mausi)\b/gu)) if (!COMMON.has(m[1].toLowerCase())) add(m[1], 'person');
    // capitalised runs in the middle of a sentence
    if (S.guess) for (const m of all.matchAll(/(?<=[\p{Ll},;)\d]\s{1,3})([\p{Lu}][\p{Ll}'-]+(?:\s+[\p{Lu}][\p{Ll}'-]+){0,2})/gu)) {
      const words = m[1].split(/\s+/).filter(w => !COMMON.has(w.toLowerCase())); if (!words.length) continue;
      const name = words.join(' '); if (name.length < 3) continue;
      const before = all.slice(Math.max(0, m.index - 12), m.index);
      add(name, PLACE_CUE.test(before) ? 'place' : 'person');
    }
    st.extra.forEach(x => { const k = x.orig.toLowerCase(); if (!found.has(k)) found.set(k, { ...x, count: 0, manual: true }); else found.get(k).manual = true; });
    // count real occurrences, and link a first name to a full name already found
    const people = [...found.values()].filter(e => e.type === 'person' && /\s/.test(e.orig));
    found.forEach(e => {
      e.count = (all.match(new RegExp(B(reEsc(e.orig)), 'giu')) || []).length;
      if (e.type === 'person' && !/\s/.test(e.orig)) { const full = people.find(p => p.orig.toLowerCase().split(/\s+/).includes(e.orig.toLowerCase())); e.link = full ? full.orig.toLowerCase() : null; }
    });
    st.ents = found; number();
  }
  // give stand-ins in order of first appearance, keeping any the person typed
  function number() {
    const all = st.files.map(f => f.text).join('\n'); const order = [...st.ents.values()].sort((a, b) => idx(all, a.orig) - idx(all, b.orig));
    const n = { person: 0, place: 0, email: 0, phone: 0, id: 0, link: 0, pin: 0, date: 0 }, letters = i => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '');
    const label = { email: 'Email', phone: 'Phone', id: 'ID', link: 'Link', pin: 'PIN', date: 'Date' };
    const given = new Map();
    order.forEach(e => {
      if (e.custom) return;
      if (e.link && st.ents.get(e.link)) { e.rep = ''; return; }
      let r; if (e.type === 'person') r = 'Person ' + (++n.person); else if (e.type === 'place') r = 'Place ' + letters(n.place++); else r = label[e.type] + ' ' + (++n[e.type]);
      e.rep = S.brackets ? '[' + r + ']' : r; given.set(e.orig.toLowerCase(), e.rep);
    });
    order.forEach(e => { if (e.link && !e.custom) e.rep = (st.ents.get(e.link) || {}).rep || e.rep; });
  }
  const idx = (t, s) => { const i = t.toLowerCase().indexOf(s.toLowerCase()); return i < 0 ? 1e9 : i; };

  function maskText(t) {
    const on = [...st.ents.values()].filter(e => e.on && e.rep).sort((a, b) => b.orig.length - a.orig.length);
    if (!on.length) return { text: t, html: esc(t), n: 0 };
    const map = new Map(on.map(e => [e.orig.toLowerCase(), e]));
    const re = new RegExp(on.map(e => /^\w/.test(e.orig) && /\w$/.test(e.orig) ? B(reEsc(e.orig)) : reEsc(e.orig)).join('|'), 'giu');
    let n = 0, html = '', last = 0;
    const text = t.replace(re, m => { n++; return map.get(m.toLowerCase()).rep; });
    t.replace(re, (m, ...a) => { const off = a[a.length - 2]; const e = map.get(m.toLowerCase()); html += esc(t.slice(last, off)) + `<mark class="${e.type === 'person' ? '' : e.type === 'place' ? 'pl' : 'ot'}" title="${esc(e.orig)}">${esc(e.rep)}</mark>`; last = off + m.length; return m; });
    html += esc(t.slice(last));
    return { text, html, n };
  }

  /* ---------- screen ---------- */
  function render() {
    const f = st.files[st.cur];
    $('#files').innerHTML = st.files.length > 1 ? st.files.map((x, i) => `<button data-i="${i}" class="${i === st.cur ? 'on' : ''}">${esc(x.name)}</button>`).join('') : '';
    $('#files').querySelectorAll('button').forEach(b => b.onclick = () => { st.cur = +b.dataset.i; $('#src').value = st.files[st.cur].text; render(); });
    let swaps = 0; const parts = st.files.map(x => { const r = maskText(x.text); swaps += r.n; return [x, r]; });
    $('#out').innerHTML = parts.length > 1 ? parts.map(([x, r]) => `<h4>${esc(x.name)}</h4>${r.html}`).join('') : (parts[0] ? parts[0][1].html : '');
    if (!st.files.length || !st.files.some(x => x.text.trim())) $('#out').innerHTML = '<span style="color:var(--dim)">The masked text shows here.</span>';
    st.swaps = swaps;
    const ents = [...st.ents.values()].filter(e => e.count > 0 || e.manual);
    $('#nFound').textContent = ents.filter(e => e.on).length;
    $('#sPeople').textContent = new Set(ents.filter(e => e.on && e.type === 'person').map(e => e.rep)).size;
    $('#sPlaces').textContent = new Set(ents.filter(e => e.on && e.type === 'place').map(e => e.rep)).size;
    $('#sOther').textContent = ents.filter(e => e.on && !['person', 'place'].includes(e.type)).length;
    $('#sSwaps').textContent = swaps;
    const g = $('#found'); g.innerHTML = '';
    const groups = [['person', 'People'], ['place', 'Places'], ['phone', 'Phone numbers'], ['email', 'Emails'], ['id', 'ID numbers'], ['link', 'Links'], ['pin', 'PIN codes'], ['date', 'Dates']];
    groups.forEach(([t, name]) => {
      const list = ents.filter(e => e.type === t).sort((a, b) => (a.rep || '').localeCompare(b.rep || '', undefined, { numeric: true }));
      if (!list.length) return; g.appendChild(el('div', 'grph', esc(name)));
      list.forEach(e => {
        const r = el('div', 'ent');
        r.innerHTML = `<input type="checkbox" ${e.on ? 'checked' : ''} aria-label="Mask ${esc(e.orig)}"><div class="o">${esc(e.orig)}<small>${t === 'person' || t === 'place' ? `<a href="#" data-sw>${t === 'person' ? 'it is a place' : 'it is a person'}</a>` : ''}</small></div><input type="text" value="${esc(e.rep)}" aria-label="Stand-in for ${esc(e.orig)}"><span class="n">×${e.count}</span>`;
        r.querySelector('input[type=checkbox]').onchange = ev => { e.on = ev.target.checked; render(); };
        r.querySelector('input[type=text]').onchange = ev => { e.rep = ev.target.value; e.custom = true; st.ents.forEach(x => { if (x.link === e.orig.toLowerCase()) { x.rep = e.rep; x.custom = true; } }); render(); };
        const sw = r.querySelector('[data-sw]'); if (sw) sw.onclick = ev => { ev.preventDefault(); e.type = t === 'person' ? 'place' : 'person'; e.custom = false; number(); render(); };
        g.appendChild(r);
      });
    });
    if (!g.children.length) g.appendChild(el('p', '', '<span style="color:var(--dim)">Nothing found yet.</span>'));
  }
  function setView(v) { st.view = v; document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); ['in', 'out', 'found'].forEach(k => $('#v' + k[0].toUpperCase() + k.slice(1)).classList.toggle('on', k === v)); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm = 0;
  $('#src').addEventListener('input', () => {
    if (!st.files.length) st.files.push({ name: 'Pasted text', text: '' });
    st.files[st.cur].text = $('#src').value; clearTimeout(tm); tm = setTimeout(() => { detect(); render(); }, 350);
  });
  async function open() {
    const fs = await Files.pick('.txt,.md,.docx,.odt,.srt,.vtt,.csv,.text', true); if (!fs.length) return;
    const added = [];
    for (const f of fs) { try { added.push({ name: f.name, text: await Files.text(f) }); } catch (e) { toast(f.name + ': ' + e.message); } }
    if (!added.length) return;
    if (st.files.length === 1 && st.files[0].name === 'Pasted text' && !st.files[0].text.trim()) st.files = [];
    st.files.push(...added); st.cur = st.files.length - added.length; $('#src').value = st.files[st.cur].text;
    detect(); render(); toast(`${added.length} file${added.length > 1 ? 's' : ''} opened. Check the Found list.`);
  }
  $('#btnOpen').onclick = open;
  $('#btnAdd').onclick = () => {
    const v = $('#addName').value.trim(); if (!v) return;
    st.extra.push({ orig: v, type: /^(?:in|at)\s/i.test(v) ? 'place' : 'person', on: true }); $('#addName').value = '';
    detect(); render();
  };
  $('#addName').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnAdd').click(); });
  function keyCsv() {
    const rows = [['stand_in', 'original', 'type', 'times']];
    [...st.ents.values()].filter(e => e.on && e.rep && (e.count || e.manual)).forEach(e => rows.push([e.rep, e.orig, e.type, e.count]));
    return Files.csv(rows);
  }
  $('#btnSave').onclick = () => {
    if (!st.files.length || !st.files.some(f => f.text.trim())) return toast('Nothing to save yet.');
    st.files.forEach(f => Kit.download(new Blob([maskText(f.text).text], { type: 'text/plain' }), f.name.replace(/\.[^.]+$/, '') + '-masked.txt'));
    toast('Saved. Keep the key file somewhere else.');
  };
  $('#btnSaveKey').onclick = () => { if (!st.ents.size) return toast('Nothing to save yet.'); Kit.download(new Blob([keyCsv()], { type: 'text/csv' }), 'mask-key-' + Kit.stamp() + '.csv'); toast('Key saved. Store it away from the masked files.'); };
  $('#btnRestore').onclick = async () => {
    toast('Pick the key file, then the masked files.');
    const k = await Files.pick('.csv'); if (!k.length) return;
    const rows = (await k[0].text()).split(/\r?\n/).slice(1).map(l => { const out = []; let cur = '', q = false; for (const c of l) { if (c === '"') q = !q; else if (c === ',' && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }).filter(r => r[0]);
    const fs = await Files.pick('.txt,.md', true); if (!fs.length) return;
    const pairs = new Map(); rows.forEach(r => { if (!pairs.has(r[0])) pairs.set(r[0], r[1]); });
    const re = new RegExp([...pairs.keys()].sort((a, b) => b.length - a.length).map(reEsc).join('|'), 'g');
    for (const f of fs) { const t = await f.text(); Kit.download(new Blob([t.replace(re, m => pairs.get(m))], { type: 'text/plain' }), f.name.replace(/-masked/, '').replace(/\.[^.]+$/, '') + '-restored.txt'); }
    toast('Restored copies saved.');
  };
  $('#btnKey').onclick = () => P.open('Key', b => {
    P.note(b, 'The key matches each stand-in to the real name or number. Anyone with the key and the masked text can undo the masking, so keep them apart.');
    const t = el('pre', '', esc(keyCsv())); t.style.cssText = 'white-space:pre-wrap;font-size:12px;background:var(--chip);padding:10px;border-radius:10px;max-height:60vh;overflow:auto'; b.appendChild(t);
  });
  $('#btnSet').onclick = () => P.open('Mask', b => {
    P.grp(b, 'What to look for');
    P.toggle(b, 'Speaker labels', 'labels', 'Names before a colon at the start of a line, like "Ramesh:".', redo);
    P.toggle(b, 'Guess names and places', 'guess', 'Capitalised words in the middle of a sentence. Check the list: it will catch some ordinary words.', redo);
    P.toggle(b, 'PIN codes', 'pins', 'Six-digit Indian postal codes.', redo);
    P.toggle(b, 'Dates', 'dates', 'Dates can point to a person when combined with other details.', redo);
    P.grp(b, 'Stand-ins');
    P.toggle(b, 'Put stand-ins in brackets', 'brackets', 'Like [Person 2], so readers can see what was changed.', () => { st.ents.forEach(e => e.custom = false); number(); render(); });
    P.grp(b, 'Good to know');
    P.note(b, 'Mask finds the usual clues, not all of them. A job, a village, a rare event or a relative can still point to someone. Read the masked text once yourself before sharing it.');
  });
  function redo() { detect(); render(); }
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; st.files = [{ name: 'Pasted text', text: SAMPLE }]; st.cur = 0; $('#src').value = SAMPLE; detect(); render(); setView(innerWidth < 900 ? 'out' : 'in'); };
  if (store.data.seen) $('#start').hidden = true;
  setView('in'); render();
  window.__mask = { st, S, detect, render, maskText, keyCsv, setView };
})();
