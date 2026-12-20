/* Hedge: marks overclaims, uncited facts, cause words and piled hedges in a draft. Word rules only, on the device. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { over: true, src: true, cause: true, hedge: true, vague: true };
  const store = Kit.store('hedge.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { view: 'in', res: null };
  const SAMPLE = `Mobile money has clearly transformed rural households. Our survey of 412 households proves that access to mobile wallets leads to higher savings, and it is well known that women benefit the most. Studies show that 70% of rural adults now hold an account.

The effect of mobile money on remittances is undeniable. Every household we met had changed how it sends money home, which demonstrates a fundamental shift in village economies (Suri and Jack, 2016).

However, these findings may possibly suggest that some households could perhaps be left behind. Older respondents were significantly less likely to use wallets, and many reported fear of fraud. This seems to indicate a gap that policy might potentially address.`;

  // ---------- word lists ----------
  // overclaims: [pattern, gentler options]
  const OVER = [
    ['proves?|proved|proven', ['shows', 'suggests', 'supports the view that']], ['clearly', ['(cut it)', 'notably']], ['obviously|evidently', ['(cut it)']],
    ['undoubtedly|undeniabl[ey]|unquestionabl[ey]|without (?:a |any )?doubt|beyond doubt|no doubt', ['(cut it)', 'very likely']],
    ['certainly|definitely|surely|conclusively', ['(cut it)', 'likely']], ['always', ['usually', 'often', 'in our data']], ['never', ['rarely', 'in no case we saw']],
    ['every(?:one|body)?|all of them', ['most', 'nearly all', 'all those we met']], ['nobody|no one|none of them', ['few', 'hardly anyone']],
    ['it is (?:well[- ]known|widely accepted|common knowledge|a fact) that', ['(cite who says so)', 'several studies find that']],
    ['demonstrates?|establish(?:es|ed)?', ['shows', 'indicates', 'is consistent with']], ['fundamental(?:ly)?|revolutionar(?:y|ise[sd]?|ize[sd]?)|groundbreaking|unprecedented', ['major', 'large', 'new']],
    ['transform(?:s|ed)?', ['changed', 'reshaped']], ['the (?:first|only) (?:study|paper|work)', ['one of few studies', 'among the first']], ['completely|entirely|totally|absolutely', ['(cut it)', 'largely']],
    ['impossible', ['very hard', 'unlikely']], ['the (?:key|main|sole) (?:reason|cause|factor)', ['a key factor', 'one reason']],
  ];
  const CAUSE = [['leads? to|led to|leading to', ['is linked to', 'goes with']], ['causes?|caused|causing', ['is associated with']], ['results? in|resulted in', ['comes with']], ['drives?|driven by|drove', ['is linked to', 'goes with']],
    ['due to|because of|as a result of', ['alongside', 'linked to']], ['(?:the )?(?:effect|impact|influence) of', ['the link between', 'the association of']], ['determines?|determined by', ['shapes', 'is related to']],
    ['boosts?|improves?|increases?|reduces?|decreases?|raises?|lowers?', ['is higher with', 'goes with more', 'goes with less']]];
  const HEDGES = 'may|might|could|can|possibly|perhaps|potentially|probably|likely|arguably|somewhat|seems?|seemingly|appears?|apparently|suggests?|indicates?|tends? to|to some extent|in some cases|relatively|rather|fairly'.split('|');
  const VAGUE = [['significant(?:ly)?', ['(statistically? then give the test)', 'large', 'clear']], ['a lot of|lots of|many|several|numerous|a number of|most', ['(give the number)']], ['very|extremely|highly|hugely', ['(cut it)']]];
  const CITE = /\([^()]*\b(?:1[89]|20)\d{2}[a-z]?\b[^()]*\)|\[\d+(?:\s*[,–-]\s*\d+)*\]|\bet al\.|\b(?:1[89]|20)\d{2}[a-z]?\)|\[\w+\]|\^\d+/;
  const NEEDS = /\b\d+(?:\.\d+)?\s*(?:%|per ?cent|percent)|\b(?:studies|research|evidence|literature|scholars|experts|data|surveys?|reports?)\s+(?:show|shows|suggest|suggests|find|finds|found|indicate|indicates|argue|argues|confirm|confirms)|\baccording to\b|\b(?:in|since|by) (?:1[89]|20)\d{2}\b|\b\d{1,3}(?:,\d{3})+\b|\b(?:million|billion|crore|lakh)s?\b/i;
  const OWN = /\b(?:we|our|us|this study|this paper|the present study|respondents|participants|interviewees|households we)\b/i;

  const mk = list => list.map(([p, alt]) => ({ re: new RegExp('(?<![\\p{L}])(?:' + p + ')(?![\\p{L}])', 'giu'), alt }));
  const R = { over: mk(OVER), cause: mk(CAUSE), vague: mk(VAGUE) };
  const HRE = new RegExp('(?<![\\p{L}])(?:' + HEDGES.join('|') + ')(?![\\p{L}])', 'giu');

  // ---------- reading ----------
  function sentences(par) {
    const prot = par.replace(/\b(et al|e\.g|i\.e|cf|vs|etc|Dr|Prof|Mr|Mrs|Ms|No|pp|vol|Fig|approx)\./g, (m, a) => a + '\u0001');
    return prot.split(/(?<=[.!?]["”’)]?)\s+(?=["“‘(]?[\p{Lu}\d])/u).map(s => s.replace(/\u0001/g, '.')).filter(s => s.trim());
  }
  function analyse(text) {
    const pars = text.split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    const out = { pars: [], n: { over: 0, src: 0, cause: 0, hedge: 0, vague: 0 }, words: 0, list: { over: [], src: [], cause: [], hedge: [], vague: [] } };
    pars.forEach((p, pi) => {
      const ss = sentences(p), P0 = { sents: [], strong: 0, soft: 0, words: (p.match(/\S+/g) || []).length };
      out.words += P0.words;
      ss.forEach(s => {
        const marks = [];
        for (const k of ['over', 'cause', 'vague']) for (const r of R[k]) { r.re.lastIndex = 0; for (const m of s.matchAll(r.re)) marks.push({ k, a: m.index, b: m.index + m[0].length, w: m[0], alt: r.alt }); }
        // piled hedges: two or more hedge words within six words of each other
        const hs = [...s.matchAll(HRE)];
        const hedgeIdx = new Set();
        for (let i = 1; i < hs.length; i++) { const gap = s.slice(hs[i - 1].index + hs[i - 1][0].length, hs[i].index).split(/\s+/).filter(Boolean).length; if (gap <= 5) { hedgeIdx.add(i - 1); hedgeIdx.add(i); } }
        let piled = 0; [...hedgeIdx].sort((a, b) => a - b).forEach(i => { marks.push({ k: 'hedge', a: hs[i].index, b: hs[i].index + hs[i][0].length, w: hs[i][0], alt: ['(keep one hedge)'] }); piled++; });
        // drop overlaps: keep the earliest and longest
        marks.sort((x, y) => x.a - y.a || (y.b - y.a) - (x.b - x.a));
        const keep = []; let end = -1; for (const m of marks) if (m.a >= end) { keep.push(m); end = m.b; }
        const needSrc = NEEDS.test(s) && !CITE.test(s) && !(OWN.test(s) && !/\b(?:studies|research|literature|scholars|according to)\b/i.test(s));
        keep.forEach(m => { if (m.k === 'hedge') return; out.n[m.k]++; out.list[m.k].push({ w: m.w, s, pi }); });
        if (piled) { out.n.hedge++; out.list.hedge.push({ w: hs.filter((_, i) => hedgeIdx.has(i)).map(x => x[0]).join(' … '), s, pi }); }
        if (needSrc) { out.n.src++; out.list.src.push({ w: '', s, pi }); }
        P0.strong += keep.filter(m => m.k === 'over').length; P0.soft += hs.length;
        P0.sents.push({ s, marks: keep, needSrc });
      });
      out.pars.push(P0);
    });
    return out;
  }

  // ---------- showing ----------
  const COLORS = { over: '#ff6b6b', src: '#78b7ff', cause: '#ffb35c', hedge: '#be96ff', vague: '#ffd166' };
  const NAMES = { over: 'Overclaims', src: 'Needs a source', cause: 'Cause words', hedge: 'Piled hedges', vague: 'Vague words' };
  const WHY = { over: 'Stronger than most evidence can carry. Reviewers often ask you to soften it.', cause: 'Says one thing causes another. Fine for an experiment or a strong design; for a survey or correlation, "is linked to" is safer.', hedge: 'Several hedges stacked together. One is usually enough.', vague: 'A reader will want the number or the test behind it.' };
  function heat(p) { const t = p.words ? (p.strong * 3 - p.soft) / Math.max(4, p.words / 12) : 0; const x = Math.max(-1, Math.min(1, t)); return x >= 0 ? `rgba(255,107,107,${.15 + .7 * x})` : `rgba(190,150,255,${.15 + .7 * -x})`; }
  function render() {
    const text = $('#src').value; const r = st.res = analyse(text);
    $('#sOver').textContent = r.n.over; $('#sSrc').textContent = r.n.src; $('#sCause').textContent = r.n.cause; $('#sHedge').textContent = r.n.hedge;
    const out = $('#out'); out.className = 'out ' + Object.keys(D).filter(k => !S[k]).map(k => 'off-' + k).join(' ');
    if (!r.pars.length) { out.innerHTML = '<p style="color:var(--dim)">Your draft will show here with its marks.</p>'; $('#sum').innerHTML = ''; return; }
    out.innerHTML = r.pars.map((p, pi) => `<p style="--heat:${heat(p)}">` + p.sents.map((x, si) => {
      let h = '', i = 0; x.marks.forEach((m, mi) => { h += esc(x.s.slice(i, m.a)) + `<mark class="${m.k}" data-p="${pi}" data-s="${si}" data-m="${mi}">${esc(m.w)}</mark>`; i = m.b; }); h += esc(x.s.slice(i));
      return `<span class="s${x.needSrc ? ' src' : ''}" data-p="${pi}" data-s="${si}">${h}</span> `;
    }).join('') + '</p>').join('');
    const total = Object.values(r.n).reduce((a, b) => a + b, 0);
    $('#sum').innerHTML = `<p>${r.words.toLocaleString()} words in ${r.pars.length} paragraph${r.pars.length > 1 ? 's' : ''}. ${total ? `${total} marks, about one every ${Math.round(r.words / total)} words.` : 'Nothing marked.'}</p>
      <h4>How sure each paragraph sounds</h4><div class="strip">${r.pars.map(p => `<span style="background:${heat(p)}" title="${p.strong} strong, ${p.soft} soft"></span>`).join('')}</div><p style="color:var(--dim);font-size:13px">Red sounds certain, purple sounds unsure. A sudden swing often marks where one section was written in a different mood.</p>` +
      ['over', 'src', 'cause', 'hedge', 'vague'].map(k => r.list[k].length ? `<h4 style="color:${COLORS[k]}">${NAMES[k]} · ${r.list[k].length}</h4><ul>` + r.list[k].slice(0, 12).map(x => `<li>${x.w ? '<b>' + esc(x.w) + '</b>: ' : ''}${esc(x.s.length > 140 ? x.s.slice(0, 137) + '…' : x.s)}</li>`).join('') + (r.list[k].length > 12 ? `<li>and ${r.list[k].length - 12} more</li>` : '') + '</ul>' : '').join('');
  }
  function filters() {
    $('#filters').innerHTML = Object.keys(D).map(k => `<button data-k="${k}" aria-pressed="${S[k]}"><i style="background:${COLORS[k]}"></i>${NAMES[k]}</button>`).join('');
    document.querySelectorAll('#filters button').forEach(b => b.onclick = () => { S[b.dataset.k] = !S[b.dataset.k]; persist(); filters(); render(); });
  }
  // tap a mark for why and what to swap in
  let tip = null;
  function closeTip() { tip && tip.remove(); tip = null; }
  $('#out').addEventListener('click', e => {
    const m = e.target.closest('mark'), sp = e.target.closest('.s.src'); closeTip();
    if (!m && !sp) return;
    tip = el('div', 'tip'); document.body.appendChild(tip);
    if (m) {
      const x = st.res.pars[+m.dataset.p].sents[+m.dataset.s].marks[+m.dataset.m];
      tip.innerHTML = `<b>${NAMES[x.k]}: "${esc(x.w)}"</b><br>${WHY[x.k]}<div class="alts">${x.alt.map(a => `<button class="chip" data-a="${esc(a)}">${esc(a)}</button>`).join('')}<button class="chip" data-x="1">Close</button></div>`;
      tip.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const a = b.dataset.a; if (a.startsWith('(') && a !== '(cut it)') return toast(a.slice(1, -1)); swap(x, a === '(cut it)' ? '' : a); });
    } else tip.innerHTML = `<b>Needs a source</b><br>This sentence gives a figure or says what studies show, but no citation is in it. If the figure is your own result, ignore this.<div class="alts"><button class="chip" data-x="1">Close</button></div>`;
    tip.querySelector('[data-x]').onclick = closeTip;
  });
  // swap a word in the draft itself, keeping its capital letter
  function swap(x, rep) {
    const t = $('#src').value, i = t.indexOf(x.w === '' ? '\u0000' : x.w); if (i < 0) return toast('Could not find it in the draft.');
    let r = rep; if (r && /^\p{Lu}/u.test(x.w)) r = r[0].toUpperCase() + r.slice(1);
    let a = i, b = i + x.w.length; if (!r) { if (t[b] === ' ') b++; else if (t[a - 1] === ' ') a--; }
    $('#src').value = t.slice(0, a) + r + t.slice(b); store.data.text = $('#src').value; persist(); closeTip(); render(); toast(r ? 'Swapped in "' + r + '".' : 'Cut.');
  }
  function setView(v) { st.view = v; closeTip(); document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); ['in', 'out', 'sum'].forEach(k => $('#v' + k[0].toUpperCase() + k.slice(1)).classList.toggle('on', k === v)); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm = 0; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { store.data.text = $('#src').value; persist(); render(); }, 400); });
  $('#btnRun').onclick = () => { render(); if (innerWidth < 900) setView('out'); };
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); render(); toast(fs[0].name + ' opened.'); if (innerWidth < 900) setView('out'); } catch (e) { toast(e.message); } };
  $('#btnCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#src').value); toast('Draft copied, with your swaps.'); } catch (e) { toast('Could not copy here.'); } };
  $('#btnReport').onclick = () => {
    if (!st.res || !st.res.pars.length) return toast('Nothing to save yet.');
    const r = st.res; let s = `Hedge report, ${new Date().toLocaleString()}\n${r.words} words\n\n`;
    for (const k of ['over', 'src', 'cause', 'hedge', 'vague']) { if (!r.list[k].length) continue; s += `${NAMES[k]} (${r.list[k].length})\n` + r.list[k].map(x => `- ${x.w ? '[' + x.w + '] ' : ''}${x.s}`).join('\n') + '\n\n'; }
    Kit.download(new Blob([s], { type: 'text/plain' }), 'hedge-report-' + Kit.stamp() + '.txt');
  };
  $('#btnKey').onclick = () => P.open('What the colours mean', b => { for (const k of Object.keys(D)) P.note(b, `<b style="color:${COLORS[k]}">${NAMES[k]}</b>: ${k === 'src' ? 'a sentence with a figure, a date, or "studies show", and no citation in it. Your own results are left alone when the sentence says "we" or "our".' : WHY[k]}`); P.note(b, 'The bar beside each paragraph shows its tone: red for certain, purple for unsure.'); });
  $('#btnSet').onclick = () => P.open('Hedge', b => { P.grp(b, 'Mark'); for (const k of Object.keys(D)) P.toggle(b, NAMES[k], k, null, () => { filters(); render(); }); });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; render(); setView(innerWidth < 900 ? 'out' : 'in'); };
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.text) $('#src').value = store.data.text;
  filters(); setView('in'); render();
  window.__hedge = { analyse, render, swap, st, setView };
})();
