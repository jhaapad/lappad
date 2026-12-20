/* Concord: keyword in context, collocates, keyness and dispersion for your own texts. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { width: 7, span: 5, stop: true, minFreq: 2, groupA: 'Group A', groupB: 'Group B' };
  const store = Kit.store('concord.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const STOP = new Set('a an the and or but if of to in on at for with by from as is are was were be been being am do does did have has had i me my we our you your he him his she her it its they them their this that these those there here what which who whom when where why how not no so very just also then than too can could will would should may might must shall into out up down over about after before again more most some such only own same all any both each few other s t don isn didn wasn aren weren hasn haven hadn doesn won wouldn couldn shouldn ll ve re d m o yes oh um uh like'.split(' '));
  const st = { texts: [], view: 'kwic', sort: 0, table: [] };
  const SAMPLES = [
    ['Older 1', 'A', 'When we came here the lane was all fields. My father kept buffaloes and we sold milk to the families near the canal. Everyone knew everyone. If someone was ill, the whole lane would come. Now the old houses are gone and the new buildings are rented to people from outside. I do not know the names of my neighbours. The temple is still there, and on festival days the old families come back.'],
    ['Older 2', 'A', 'We built this house brick by brick, with our own hands, over ten years. Back then there was no water line, we carried water from the well near the school. My wife cooked for the workers. The land was cheap but nobody wanted it. Today my sons say sell it, the price is good, but where will we go? This house is our whole life. The neighbours we had, they have mostly sold and gone.'],
    ['Older 3', 'A', 'I remember the first bus that came here. The whole lane went to see it. We used to sit outside in the evenings, the men on one charpai and the women near the door, and talk until late. Now everyone is inside with the phone. The market was small, three shops, and the shopkeeper gave on credit because he knew your family.'],
    ['Younger 1', 'B', 'I moved here for work, the rent is cheaper than near the metro and my office is forty minutes away. I share the flat with two friends from college. Honestly I do not know many people in the lane, I go to the gym and the cafe near the market. The landlord is fine, he only calls when the rent is late. On weekends we go out, the area is boring at night.'],
    ['Younger 2', 'B', 'Most of my friends here are from the coaching centre. We study all day and come back to the room only to sleep. The rent keeps going up every year. The food delivery comes in ten minutes, so we hardly cook. The metro is close, that is the main reason. I will move once I get a job, maybe to Gurgaon or Bangalore.'],
    ['Younger 3', 'B', 'I grew up in this lane but my friends are online, not here. The old people keep saying the neighbourhood was better before. Maybe. But now there is a gym, a cafe, a good internet connection and the metro. I work from home three days a week. The rent from the floor we added pays for my sister\'s college.']
  ];

  const tok = t => { const out = []; for (const m of t.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)) out.push({ w: m[0].toLowerCase().replace(/[’']s$/, '').replace(/’/g, "'"), s: m.index, e: m.index + m[0].length }); return out; };
  function addText(name, text, group) { st.texts.push({ name, text, group: group || 'A', toks: tok(text) }); }
  const N = g => st.texts.filter(t => !g || t.group === g).reduce((a, t) => a + t.toks.length, 0);
  function freqs(g) { const f = new Map(); st.texts.forEach(t => { if (g && t.group !== g) return; t.toks.forEach(k => f.set(k.w, (f.get(k.w) || 0) + 1)); }); return f; }

  function termRe(term) {
    return term.split('|').map(a => '^' + a.toLowerCase().replace(/[.+?^${}()[\]\\]/g, '\\$&').replace(/\*/g, '[\\p{L}\\p{N}\'-]*') + '$').join('|');
  }
  function hits(q) {
    q = q.trim(); if (!q) return [];
    const terms = q.split(/\s+/).map(t => new RegExp(termRe(t), 'u')), out = [];
    st.texts.forEach((t, ti) => {
      const k = t.toks;
      for (let i = 0; i + terms.length <= k.length; i++) { let ok = true; for (let j = 0; j < terms.length; j++) if (!terms[j].test(k[i + j].w)) { ok = false; break; } if (ok) out.push({ ti, i, n: terms.length }); }
    });
    return out;
  }

  /* ---------- views ---------- */
  function kwic(q) {
    const H = hits(q); $('#sHits').textContent = H.length;
    if (!q.trim()) return empty('Type a word to see every place it is used.');
    if (!H.length) return empty('No matches. Try a shorter form with a star, like work*.');
    const rows = H.map(h => { const t = st.texts[h.ti], k = t.toks, a = k[h.i].s, b = k[h.i + h.n - 1].e; const lw = k[h.i - 1] ? k[h.i - 1].w : '', rw = k[h.i + h.n] ? k[h.i + h.n].w : ''; return { t, a, b, lw, rw, m: t.text.slice(a, b) }; });
    if (st.sort === 1) rows.sort((x, y) => x.lw.localeCompare(y.lw)); if (st.sort === 2) rows.sort((x, y) => x.rw.localeCompare(y.rw)); if (st.sort === 3) rows.sort((x, y) => x.m.toLowerCase().localeCompare(y.m.toLowerCase()));
    const cw = S.width * 9;
    st.table = [['text', 'left', 'match', 'right']];
    $('#res').innerHTML = rows.slice(0, 2000).map(r => {
      const L = r.t.text.slice(Math.max(0, r.a - cw), r.a).replace(/\s+/g, ' '), R = r.t.text.slice(r.b, r.b + cw).replace(/\s+/g, ' ');
      st.table.push([r.t.name, L.trim(), r.m, R.trim()]);
      const full = r.t.text.slice(Math.max(0, r.a - 300), r.b + 300).replace(/\s+/g, ' ');
      return `<div class="kw"><div class="l"><span>${esc(L)}</span></div><div class="m">${esc(r.m)}</div><div class="r">${esc(R)}</div><div class="src">${esc(r.t.name)} · ${esc(full)}</div></div>`;
    }).join('') + (rows.length > 2000 ? `<div class="note">Showing the first 2,000 of ${rows.length}.</div>` : '');
    $('#res').querySelectorAll('.kw').forEach(d => d.onclick = () => d.classList.toggle('open'));
  }
  function coll(q) {
    const H = hits(q); $('#sHits').textContent = H.length;
    if (!q.trim()) return empty('Type a word to find the words that keep it company.');
    if (!H.length) return empty('No matches.');
    const f = freqs(), Nn = N(), span = S.span, o = new Map();
    H.forEach(h => { const k = st.texts[h.ti].toks; for (let j = h.i - span; j < h.i + h.n + span; j++) { if (j < 0 || j >= k.length || (j >= h.i && j < h.i + h.n)) continue; const w = k[j].w; if (S.stop && STOP.has(w)) continue; o.set(w, (o.get(w) || 0) + 1); } });
    const fn = H.length, rows = [];
    o.forEach((O, w) => { if (O < S.minFreq) return; const fc = f.get(w), E = fn * fc * 2 * span / Nn; const mi = Math.log2(O / E); const ll = 2 * (O * Math.log(O / E) - (O - E)); rows.push({ w, O, fc, mi, ll }); });
    rows.sort((a, b) => b.ll - a.ll);
    const top = rows.slice(0, 60), mx = Math.max(1, ...top.map(r => r.ll));
    st.table = [['word', 'together', 'total', 'MI', 'log likelihood']].concat(top.map(r => [r.w, r.O, r.fc, r.mi.toFixed(2), r.ll.toFixed(1)]));
    $('#res').innerHTML = top.length ? `<div class="note">Words within ${span} of "${esc(q)}", ranked by log likelihood (how unlikely the pairing is by chance). MI above 3 usually means a strong pairing.</div><table><tr><th>word</th><th>together</th><th>overall</th><th>MI</th><th>strength</th></tr>${top.map(r => `<tr><td class="w" data-w="${esc(r.w)}">${esc(r.w)}</td><td>${r.O}</td><td>${r.fc}</td><td>${r.mi.toFixed(1)}</td><td><span class="bar" style="width:${Math.max(3, r.ll / mx * 60)}px"></span>${r.ll.toFixed(1)}</td></tr>`).join('')}</table>` : empty('Nothing turns up near it at least ' + S.minFreq + ' times. Lower the minimum in Settings.', true);
    hook();
  }
  function keyness() {
    const A = st.texts.filter(t => t.group === 'A'), B = st.texts.filter(t => t.group === 'B');
    if (!A.length || !B.length) return empty(`Put some texts in ${esc(S.groupB)} to compare. Open Texts and tap B on each one.`);
    const fa = freqs('A'), fb = freqs('B'), c = N('A'), d = N('B'), rows = [];
    new Set([...fa.keys(), ...fb.keys()]).forEach(w => {
      if (S.stop && STOP.has(w)) return; const a = fa.get(w) || 0, b = fb.get(w) || 0; if (a + b < S.minFreq) return;
      const E1 = c * (a + b) / (c + d), E2 = d * (a + b) / (c + d); const g = 2 * ((a ? a * Math.log(a / E1) : 0) + (b ? b * Math.log(b / E2) : 0));
      const lr = Math.log2(((a + .5) / c) / ((b + .5) / d)); rows.push({ w, a, b, g, lr });
    });
    const star = g => g >= 15.13 ? '****' : g >= 10.83 ? '***' : g >= 6.63 ? '**' : g >= 3.84 ? '*' : '';
    const col = (list, name, side) => { const mx = Math.max(1, ...list.map(r => r.g)); return `<div><h3>${esc(name)}</h3><table><tr><th>word</th><th>${side === 'A' ? 'here' : 'here'}</th><th>other</th><th>G²</th></tr>${list.map(r => `<tr><td class="w" data-w="${esc(r.w)}">${esc(r.w)}</td><td>${side === 'A' ? r.a : r.b}</td><td>${side === 'A' ? r.b : r.a}</td><td><span class="bar" style="width:${Math.max(3, r.g / mx * 46)}px"></span>${r.g.toFixed(1)}${star(r.g)}</td></tr>`).join('')}</table></div>`; };
    const ta = rows.filter(r => r.lr > 0).sort((x, y) => y.g - x.g).slice(0, 40), tb = rows.filter(r => r.lr < 0).sort((x, y) => y.g - x.g).slice(0, 40);
    st.table = [['word', 'group', 'freq in ' + S.groupA, 'freq in ' + S.groupB, 'G2', 'log ratio']].concat(ta.map(r => [r.w, S.groupA, r.a, r.b, r.g.toFixed(2), r.lr.toFixed(2)]), tb.map(r => [r.w, S.groupB, r.a, r.b, r.g.toFixed(2), r.lr.toFixed(2)]));
    $('#res').innerHTML = `<div class="note">${esc(S.groupA)}: ${A.length} texts, ${c} words. ${esc(S.groupB)}: ${B.length} texts, ${d} words. G² is log likelihood; * p&lt;.05, ** p&lt;.01, *** p&lt;.001, **** p&lt;.0001. With small texts, read these as leads, not findings.</div><div class="kcols">${col(ta, 'More in ' + S.groupA, 'A')}${col(tb, 'More in ' + S.groupB, 'B')}</div>`;
    hook();
  }
  function freqList() {
    const f = freqs(), Nn = N(), rows = [...f.entries()].filter(([w]) => !(S.stop && STOP.has(w))).sort((a, b) => b[1] - a[1]).slice(0, 300);
    if (!rows.length) return empty('Add some texts first.');
    const mx = rows[0][1];
    st.table = [['word', 'count', 'per 1000 words', 'in how many texts']];
    const inTexts = w => st.texts.filter(t => t.toks.some(k => k.w === w)).length;
    $('#res').innerHTML = `<table><tr><th>word</th><th>count</th><th>per 1,000</th><th>texts</th></tr>${rows.map(([w, n]) => { const it = inTexts(w); st.table.push([w, n, (n / Nn * 1000).toFixed(2), it]); return `<tr><td class="w" data-w="${esc(w)}">${esc(w)}</td><td><span class="bar" style="width:${Math.max(3, n / mx * 60)}px"></span>${n}</td><td>${(n / Nn * 1000).toFixed(1)}</td><td>${it}/${st.texts.length}</td></tr>`; }).join('')}</table>`;
    hook();
  }
  function disp(q) {
    const H = hits(q); $('#sHits').textContent = H.length;
    if (!q.trim()) return empty('Type a word to see where it falls in each text.');
    st.table = [['text', 'matches', 'per 1000 words']];
    $('#res').innerHTML = '<div class="disp">' + st.texts.map((t, ti) => { const hh = H.filter(h => h.ti === ti), n = t.toks.length || 1; st.table.push([t.name, hh.length, (hh.length / n * 1000).toFixed(2)]); return `<div class="row"><div class="nm"><span>${esc(t.name)}</span><span>${hh.length} · ${(hh.length / n * 1000).toFixed(1)} per 1,000</span></div><div class="strip">${hh.map(h => `<i style="left:${(h.i / n * 100).toFixed(2)}%"></i>`).join('')}</div></div>`; }).join('') + '</div>';
  }
  function empty(t, ret) { const h = `<div class="empty">${t}</div>`; if (ret) return h; $('#res').innerHTML = h; st.table = []; }
  function hook() { $('#res').querySelectorAll('td.w').forEach(td => td.onclick = () => { $('#q').value = td.dataset.w; setView('kwic'); }); }
  function show() {
    $('#sTexts').textContent = st.texts.length; $('#sWords').textContent = N().toLocaleString(); $('#sTypes').textContent = freqs().size.toLocaleString();
    if (!st.texts.length) return empty('Add texts to begin: open files or paste.');
    const q = $('#q').value;
    $('.search').style.display = ['key', 'freq'].includes(st.view) ? 'none' : '';
    $('#btnSort').style.display = st.view === 'kwic' ? '' : 'none';
    ({ kwic, coll, key: keyness, freq: freqList, disp })[st.view](q);
  }
  function setView(v) { st.view = v; document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); show(); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm; $('#q').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(show, 200); });
  const SORTS = ['text', 'word before', 'word after', 'match'];
  $('#btnSort').onclick = () => { st.sort = (st.sort + 1) % 4; $('#btnSort').textContent = 'Sort: ' + SORTS[st.sort]; show(); };
  $('#btnOpen').onclick = async () => {
    const fs = await Files.pick('.txt,.md,.docx,.odt,.srt,.vtt,.text', true); let n = 0;
    for (const f of fs) { try { addText(f.name.replace(/\.[^.]+$/, ''), await Files.text(f), 'A'); n++; } catch (e) { toast(f.name + ': ' + e.message); } }
    if (n) { toast(n + ' added. Open Texts to put some in group B.'); show(); }
  };
  $('#btnPaste').onclick = () => P.open('Paste a text', b => {
    const name = el('input'); name.placeholder = 'Name, like Interview 4'; name.style.cssText = 'width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:var(--chip);margin-bottom:8px';
    const ta = el('textarea'); ta.rows = 12; ta.style.cssText = 'width:100%;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--chip)';
    b.append(name, ta); P.button(b, 'Add it', () => { if (!ta.value.trim()) return; addText(name.value.trim() || 'Text ' + (st.texts.length + 1), ta.value, 'A'); P.close(); show(); }, 'go small');
  });
  $('#btnTexts').onclick = openTexts;
  function openTexts() {
    P.open('Texts', b => {
      P.note(b, 'Put each text in a group to compare them under Sets apart.');
      const ul = el('ul', 'list tlist');
      st.texts.forEach((t, i) => { const li = el('li'); li.innerHTML = `<div>${esc(t.name)}<small>${t.toks.length} words</small></div><span class="g"><button class="${t.group === 'A' ? 'on' : ''}">A</button><button class="b ${t.group === 'B' ? 'on' : ''}">B</button><button>×</button></span>`; const [ba, bb, bx] = li.querySelectorAll('button'); ba.onclick = () => { t.group = 'A'; openTexts(); }; bb.onclick = () => { t.group = 'B'; openTexts(); }; bx.onclick = () => { st.texts.splice(i, 1); openTexts(); }; ul.appendChild(li); });
      b.appendChild(ul);
      const nm = (lab, key) => { const w = el('label', 'set'); w.innerHTML = `<div class="lab"><span>${lab}</span></div>`; const i = el('input'); i.type = 'text'; i.value = S[key]; i.onchange = () => { S[key] = i.value || D[key]; persist(); }; w.appendChild(i); b.appendChild(w); };
      nm('Name of group A', 'groupA'); nm('Name of group B', 'groupB');
    });
  }
  P.onclose = show;
  $('#btnCsv').onclick = () => { if (st.table.length < 2) return toast('Nothing to save in this view.'); Kit.download(new Blob([Files.csv(st.table)], { type: 'text/csv' }), 'concord-' + st.view + '.csv'); };
  $('#btnSet').onclick = () => P.open('Concord', b => {
    P.range(b, 'Context shown', 'width', 3, 14, 1, v => v + ' words or so');
    P.range(b, 'Company window', 'span', 1, 10, 1, v => v + ' words each side');
    P.range(b, 'Minimum count', 'minFreq', 1, 10, 1, v => v + ' times', 'For the Company and Sets apart tables.');
    P.toggle(b, 'Leave out common words', 'stop', 'Words like the, and, of, is.');
    P.grp(b, 'Searching');
    P.note(b, 'A star stands for any ending: work* finds work, worked and workers. A bar gives choices: rent|landlord. Several words find a phrase: the old.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); show(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; st.texts = []; SAMPLES.forEach(s => addText(s[0], s[2], s[1])); S.groupA = 'Older residents'; S.groupB = 'Younger residents'; $('#q').value = 'rent|neighbour*'; show(); };
  if (store.data.seen) $('#start').hidden = true;
  show();
  window.__concord = { st, S, hits, setView, show, addText };
})();
