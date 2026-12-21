/* Verbatim: check quotes in a paper against interview transcripts, word for word, on the device. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const store = Kit.store('verbatim.v1', {}), persist = () => store.save();
  const P = Kit.panel(store.set, persist);
  const DEMO_TR = `=== P3 ===
Interviewer: How do you get to work these days?
P3: Mostly the bus. The metro is faster, but the walk from the station is long and there is no shade, so in summer I just don't do it.
Interviewer: And the cost?
P3: The bus is free for us now. That changed everything, honestly. Before, I used to save the fare money by walking the last two stops.
Interviewer: Do you feel safe on the bus at night?
P3: At night I make sure I sit near the conductor. If it is very empty I get off and wait for the next one.

=== P7 ===
Interviewer: Tell me about a usual morning.
P7: I drop my son at school at seven thirty and then I take an auto to the market. The auto is costly but the bus never comes on time on our road.
Interviewer: Have you ever complained?
P7: We complained twice to the councillor. Nothing happened. After that we stopped asking.
Interviewer: So people don't bother complaining any more?
P7: What is the use? They come only at election time.`;
  const DEMO_MS = `Findings

For many women, the free bus fare reshaped daily routines. As one participant put it, "The bus is free for us now. That changed everything, honestly" (P3). Others weighed speed against comfort: "the metro is faster, but the walk from the station is long ... so in summer I just don't do it" (P3).

Safety shaped where women sat: "At night I always sit near the conductor" (P3). Reliability was a recurring complaint: "the bus never comes on time on [our] road" (P7).

Residents had largely given up on formal channels. "We complained twice to the councillor. They come only at election time" (P7). Another remarked that "people don't bother complaining any more" (P7), and one woman said that "the auto is cheap and quick" (P3).`;
  const st = { files: [], res: [], filter: 'all' };
  if (store.data.files) st.files = store.data.files;

  // ---------- text to tokens ----------
  const norm = s => s.normalize('NFC').replace(/[’‘`´]/g, "'").toLowerCase();
  function tokenize(text) {
    const toks = [], lines = [], starts = []; let line = 0, lastEnd = 0;
    const re = /[\p{L}\p{N}\p{M}]+(?:'[\p{L}\p{M}]+)*/gu; let m; const t = norm(text);
    while ((m = re.exec(t))) { for (let i = lastEnd; i < m.index; i++) if (t[i] === '\n') line++; lastEnd = m.index; toks.push(m[0]); lines.push(line); }
    return { toks, lines };
  }
  function sources() {
    const out = st.files.map(f => ({ name: f.name.replace(/\.(txt|md|docx|odt)$/i, ''), text: f.text }));
    const p = $('#trPaste').value;
    if (p.trim()) {
      const parts = p.split(/^\s*={2,}\s*(.+?)\s*={2,}\s*$/m);
      if (parts.length > 1) { for (let i = 1; i < parts.length; i += 2) out.push({ name: parts[i], text: (parts[i + 1] || '').replace(/^\r?\n/, '') }); }
      else out.push({ name: 'Pasted', text: p });
    }
    return out.map(s => { const tk = tokenize(s.text); const joined = ' ' + tk.toks.join(' ') + ' '; const cs = []; let c = 1; tk.toks.forEach(w => { cs.push(c); c += w.length + 1; }); const idx = new Map(); tk.toks.forEach((w, i) => { if (w.length < 3) return; let a = idx.get(w); if (!a) idx.set(w, a = []); a.push(i); }); return { ...s, ...tk, joined, cs, idx, rawLines: s.text.split('\n') }; });
  }
  // ---------- quotes in the paper ----------
  function quotes(text) {
    const out = [], re = /“([^”]{10,1200})”|"([^"\n]{10,1200})"|‘([^’]{25,1200})’/g; let m;
    while ((m = re.exec(text))) {
      const q = m[1] || m[2] || m[3]; if (tokenize(q).toks.length < 5) continue;
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 70);
      const at = (after.match(/^[\s,.;:]*\(([^)]{1,50})\)/) || after.match(/^[\s,]*[—–-]\s*([^\n.,;]{1,30})/) || [])[1] || '';
      out.push({ q, at: at.trim(), pos: m.index });
    }
    return out;
  }
  const idOf = s => { const m = String(s).match(/\b(?:P|R|I|IDI|FGD|participant|respondent|interviewee|interview|int)\s*[-#]?\s*(\d+)\b/i) || String(s).match(/^\s*(\d+)\s*$/); return m ? +m[1] : null; };
  const nameId = s => { const m = String(s).match(/(\d+)/); return m ? +m[1] : null; };
  // ---------- finding ----------
  function segs(q) {
    // split at ellipses (long gaps allowed) and [insertions] (short gaps)
    const out = []; const parts = norm(q).split(/\s*(?:\[\s*(?:\.\.\.|…)\s*\]|\.\.\.+|…)\s*/);
    parts.forEach((p, pi) => { const sub = p.split(/\s*\[[^\]]*\]\s*/); sub.forEach((s, si) => { const toks = tokenize(s).toks; if (toks.length) out.push({ toks, gap: si > 0 ? 8 : pi > 0 ? 600 : 0 }); }); });
    return out;
  }
  function findSeq(src, toks, from) {
    const needle = ' ' + toks.join(' ') + ' '; const hits = []; let i = src.joined.indexOf(needle, from ? src.cs[from] - 1 : 0);
    while (i >= 0 && hits.length < 50) { hits.push(tokAt(src, i + 1)); i = src.joined.indexOf(needle, i + 1); }
    return hits;
  }
  function tokAt(src, c) { let lo = 0, hi = src.cs.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (src.cs[mid] <= c) lo = mid; else hi = mid - 1; } return lo; }
  function exact(src, sg) {
    for (const h of findSeq(src, sg[0].toks)) {
      let at = h + sg[0].toks.length, ok = true;
      for (let k = 1; k < sg.length; k++) { const nx = findSeq(src, sg[k].toks, at).find(x => x >= at && x - at <= sg[k].gap); if (nx == null) { ok = false; break; } at = nx + sg[k].toks.length; }
      if (ok) return { start: h, end: at };
    }
    return null;
  }
  const STOP = new Set('the and that this with for was were are you but not have has had from they them then there what when which who will would your our their his her its she him just very also into than about been being only'.split(' '));
  function approx(srcs, Q) {
    const m = Q.length, votes = new Map();
    srcs.forEach((s, si) => Q.forEach((w, qi) => { if (w.length < 3 || STOP.has(w)) return; const a = s.idx.get(w); if (!a || a.length > 3000) return; a.forEach(p => { const k = si + ':' + Math.floor((p - qi) / 4); votes.set(k, (votes.get(k) || 0) + 1); }); }));
    const top = [...votes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
    let best = null;
    for (const [k] of top) {
      const [si, b] = k.split(':').map(Number), s = srcs[si];
      const a0 = Math.max(0, b * 4 - 10), a1 = Math.min(s.toks.length, b * 4 + m + 14), W = s.toks.slice(a0, a1);
      const al = align(Q, W); const sim = 1 - al.cost / m;
      if (!best || sim > best.sim) best = { sim, src: s, ops: al.ops, start: a0 + al.from, end: a0 + al.to };
    }
    return best;
  }
  function align(Q, W) {
    const m = Q.length, n = W.length, D = Array.from({ length: m + 1 }, () => new Float32Array(n + 1)), B = Array.from({ length: m + 1 }, () => new Uint8Array(n + 1));
    for (let i = 1; i <= m; i++) { D[i][0] = i; B[i][0] = 2; }
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      const sub = D[i - 1][j - 1] + (Q[i - 1] === W[j - 1] ? 0 : 1), del = D[i - 1][j] + 1, ins = D[i][j - 1] + 1;
      if (sub <= del && sub <= ins) { D[i][j] = sub; B[i][j] = 1; } else if (del <= ins) { D[i][j] = del; B[i][j] = 2; } else { D[i][j] = ins; B[i][j] = 3; }
    }
    let j = 0; for (let k = 1; k <= n; k++) if (D[m][k] < D[m][j]) j = k;
    const cost = D[m][j], to = j, ops = []; let i = m;
    while (i > 0) { const b = B[i][j]; if (b === 1) { ops.push(Q[i - 1] === W[j - 1] ? ['=', Q[i - 1]] : ['~', Q[i - 1], W[j - 1]]); i--; j--; } else if (b === 2) { ops.push(['-', Q[i - 1]]); i--; } else { ops.push(['+', W[j - 1]]); j--; } }
    return { cost, ops: ops.reverse(), from: j, to };
  }
  function speakerAt(src, tokIdx) { const line = src.rawLines[src.lines[tokIdx]] || ''; const m = line.match(/^\s*([^:]{1,24}):/); return m ? m[1].trim() : ''; }
  const INTERVIEWER = /^(?:i|q|int|interviewer|moderator|facilitator|researcher|साक्षात्कारकर्ता|शोधकर्ता)$/i;
  function check(q, srcs) {
    const sg = segs(q.q), r = { ...q, kind: 'no' };
    const hasEll = sg.some(s => s.gap === 600), hasBr = sg.some(s => s.gap === 8);
    const attId = idOf(q.at);
    const found = []; srcs.forEach(s => { const e = exact(s, sg); if (e) found.push({ s, ...e }); });
    if (found.length) {
      const pick = found.find(f => attId != null && nameId(f.s.name) === attId) || found[0];
      r.kind = hasEll ? 'cut' : 'ok'; r.src = pick.s; r.line = pick.s.lines[pick.start] + 1;
      r.note = hasEll ? 'Exact, with words left out where the ellipsis is.' + (hasBr ? ' Words in square brackets are yours.' : '') : hasBr ? 'Exact, with your words in square brackets.' : '';
      const sp = speakerAt(pick.s, pick.start); if (INTERVIEWER.test(sp)) { r.kind = 'who'; r.note = 'These are the interviewer\'s words, not the participant\'s.'; }
      else if (attId != null && nameId(pick.s.name) != null && nameId(pick.s.name) !== attId) { r.kind = 'who'; r.note = `Credited to ${q.at}, but found in ${pick.s.name}.`; }
      return r;
    }
    const Q = sg.flatMap(s => s.toks);
    // joined from two places without an ellipsis
    if (!hasEll && Q.length >= 8) {
      for (let k = 4; k <= Q.length - 4; k++) {
        for (const s of srcs) {
          const a = findSeq(s, Q.slice(0, k)), b = findSeq(s, Q.slice(k));
          if (a.length && b.length && !a.some(x => b.includes(x + k))) { r.kind = 'join'; r.src = s; r.line = s.lines[a[0]] + 1; r.note = `Joined from two places in ${s.name} (lines ${s.lines[a[0]] + 1} and ${s.lines[b[0]] + 1}) with no ellipsis between them. Put "…" where words were left out.`; r.split = k; return r; }
        }
      }
    }
    const best = approx(srcs, Q);
    if (best && best.sim >= 0.55) {
      r.kind = 'ch'; r.src = best.src; r.line = best.src.lines[best.start] + 1; r.sim = best.sim; r.ops = best.ops;
      const n = best.ops.filter(o => o[0] !== '=').length; r.note = `${n} word${n > 1 ? 's' : ''} differ from the transcript.`;
      if (attId != null && nameId(best.src.name) != null && nameId(best.src.name) !== attId) r.note += ` It is also credited to ${q.at}, but the closest match is in ${best.src.name}.`;
      const sp = speakerAt(best.src, best.start); if (INTERVIEWER.test(sp)) r.note += ' The closest match is the interviewer speaking.';
      return r;
    }
    r.note = 'No close match in the transcripts.'; return r;
  }
  const LABEL = { ok: 'Exact', cut: 'Cut properly', ch: 'Changed', join: 'Joined', who: 'Wrong speaker', no: 'Not found' };
  function run() {
    const srcs = sources(); $('#nTr').textContent = srcs.length;
    if (!srcs.length) { $('#out').innerHTML = '<p style="color:var(--dim)">Add transcripts to check against.</p>'; return; }
    const qs = quotes($('#ms').value);
    if (!qs.length) { $('#out').innerHTML = '<p style="color:var(--dim)">No quotes found in the paper. Quotes are read from inside quotation marks and need at least five words.</p>'; return stats([]); }
    st.res = qs.map(q => check(q, srcs)); stats(st.res); render();
  }
  function stats(rs) { $('#sQ').textContent = rs.length || '–'; $('#sOk').textContent = rs.length ? rs.filter(r => r.kind === 'ok' || r.kind === 'cut').length : '–'; $('#sCh').textContent = rs.length ? rs.filter(r => r.kind === 'ch' || r.kind === 'join' || r.kind === 'who').length : '–'; $('#sNo').textContent = rs.length ? rs.filter(r => r.kind === 'no').length : '–'; }
  function diff(ops) { return ops.map(o => o[0] === '=' ? esc(o[1]) : o[0] === '~' ? `<del>${esc(o[1])}</del><ins>${esc(o[2])}</ins>` : o[0] === '-' ? `<del>${esc(o[1])}</del>` : `<ins>${esc(o[1])}</ins>`).join(' '); }
  function render() {
    const order = { no: 0, who: 1, join: 2, ch: 3, cut: 4, ok: 5 };
    const rs = st.res.map((r, i) => ({ ...r, i })).filter(r => st.filter === 'all' || (st.filter === 'bad' ? order[r.kind] < 4 : order[r.kind] >= 4)).sort((a, b) => order[a.kind] - order[b.kind] || a.i - b.i);
    let h = `<div class="filter">${[['all', 'All'], ['bad', 'Needs a look'], ['good', 'Fine']].map(([k, t]) => `<button data-f="${k}" aria-pressed="${st.filter === k}">${t}</button>`).join('')}</div>`;
    h += rs.map(r => `<div class="qt"><div class="h"><span class="tag ${r.kind}">${LABEL[r.kind]}</span><span class="src">${r.src ? esc(r.src.name) + ', line ' + r.line : ''}${r.at ? ' · credited to ' + esc(r.at) : ''}</span></div><blockquote>${r.ops ? diff(r.ops) : esc(r.q)}</blockquote>${r.note ? `<div class="why">${esc(r.note)}${r.ops ? ' Struck out: your paper. Green: the transcript.' : ''}</div>` : ''}</div>`).join('') || '<p style="color:var(--dim)">Nothing here.</p>';
    $('#out').innerHTML = h;
    $('#out').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { st.filter = b.dataset.f; render(); });
  }
  function showFiles() {
    $('#trs').innerHTML = st.files.map((f, i) => `<span>${esc(f.name)} <button data-x="${i}" aria-label="Remove">×</button></span>`).join('');
    $('#trs').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { st.files.splice(+b.dataset.x, 1); saveFiles(); showFiles(); run(); });
    $('#nTr').textContent = sources().length;
  }
  function saveFiles() { store.data.files = st.files; if (!persist()) { delete store.data.files; persist(); toast('Too large to keep between visits; they stay until you close the page.'); } }
  function setView(v) { document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); ['ms', 'tr', 'out'].forEach(k => $('#v' + k[0].toUpperCase() + k.slice(1)).classList.toggle('on', k === v)); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { setView(b.dataset.v); if (b.dataset.v === 'out') run(); });
  let tm = 0; const later = () => { clearTimeout(tm); tm = setTimeout(() => { store.data.ms = $('#ms').value; store.data.tr = $('#trPaste').value; persist(); $('#nTr').textContent = sources().length; }, 500); };
  $('#ms').addEventListener('input', later); $('#trPaste').addEventListener('input', later);
  $('#btnRun').onclick = () => { run(); setView('out'); };
  $('#btnOpenMs').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#ms').value = await Files.text(fs[0]); later(); setView('ms'); toast(fs[0].name + ' opened.'); } catch (e) { toast(e.message); } };
  $('#btnOpenTr').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt', true); if (!fs.length) return; for (const f of fs) { try { st.files.push({ name: f.name, text: await Files.text(f) }); } catch (e) { toast(f.name + ': ' + e.message); } } saveFiles(); showFiles(); setView('tr'); toast(fs.length + ' transcript' + (fs.length > 1 ? 's' : '') + ' added.'); };
  $('#btnReport').onclick = () => { if (!st.res.length) return toast('Check the quotes first.'); const s = st.res.map((r, i) => `${i + 1}. [${LABEL[r.kind]}] "${r.q}"${r.at ? ' (' + r.at + ')' : ''}\n   ${r.src ? r.src.name + ', line ' + r.line : ''}${r.note ? '\n   ' + r.note : ''}${r.ops ? '\n   Transcript says: ' + r.ops.filter(o => o[0] !== '-').map(o => o[0] === '~' ? o[2] : o[1]).join(' ') : ''}`).join('\n\n'); Kit.download(new Blob([s + '\n\nChecked with Verbatim, jhaapad.github.io/lappad/verbatim\n'], { type: 'text/plain' }), 'verbatim-report.txt'); };
  $('#btnHow').onclick = () => P.open('How it reads', b => {
    P.note(b, '<b>Quotes</b> are the words inside quotation marks in your paper, five words or longer. A label in brackets right after the quote, such as (P3) or (Respondent 12), is read as who said it.');
    P.note(b, '<b>Transcripts</b> are matched by name: a file or section called P3 or Interview 3 counts as participant 3. Lines that start with Interviewer:, I: or Q: are the interviewer.');
    P.note(b, '<b>Matching</b> ignores capitals and punctuation. "..." or "…" means words were left out, so the parts must appear in order in the same transcript. Words in [square brackets] are yours and are skipped.');
    P.note(b, '<b>Changed</b> means the closest passage in any transcript differs by a few words. Joined means the quote is two real passages run together without an ellipsis.');
  });
  $('#btnSet').onclick = () => $('#btnHow').click();
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; st.files = []; $('#trPaste').value = DEMO_TR; $('#ms').value = DEMO_MS; showFiles(); run(); setView('out'); };
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.ms) $('#ms').value = store.data.ms; if (store.data.tr) $('#trPaste').value = store.data.tr;
  setView('ms'); showFiles();
  window.__verbatim = { run, quotes, segs, sources, check, setView, st };
})();
