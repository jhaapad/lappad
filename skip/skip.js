/* Skip: checks the routing written into a questionnaire. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const store = Kit.store('skip.v1', {}), S = store.set;
  let view = 'check', Q = [], R = [], P = [], walk = null;

  const SAMPLE = `Section A: Household
Q1. How many people live in this household?
Q2. Has any member of the household moved out of the district for work in the last five years?
  1. Yes
  2. No → Go to Q8
Q3. Where did they move to?
  1. Within Bihar
  2. Another state
  3. Abroad → Go to Q14
Q4. What kind of work do they do there?
Q5. Do they send money home?
  1. Yes
  2. No → Skip to Q7
Q6. How often do they send money?
Q7. How is the money mostly used?
Q7. Does the household own any land?
  1. Yes
  2. No → go to Q9
Q8. How much land does the household own?
Q9. Has anyone returned in the last year?
  1. Yes → go to Q6
  2. No
Q10. Is anyone planning to move in the coming year? Go to Q12.
Q11. Why are they planning to move?
Q12. If no one is planning, what keeps them here?
  1. Family
  2. Work found here
  3. Refused → End interview
Q13. Any other comments?`;

  const norm = id => id.toUpperCase().replace(/\s+/g, '').replace(/^(?:Q|QUESTION|QN|प्रश्न)\.?(?=[A-Z]?\d)/, '').replace(/\.$/, '');
  const ID = String.raw`(?:[A-Z]{1,2}\s?)?\d{1,3}[a-z]?(?:\.\d{1,2})?`;
  const QHEAD_Q = new RegExp(String.raw`^\s*(?:Q|Qn|Question|प्रश्न)\.?\s*(${ID})\s*[.):\-–]?\s+(.*)$`, 'i');
  const QHEAD_N = new RegExp(String.raw`^\s*(${ID})\s*[.):\-–]\s+(.*)$`);
  const GO = new RegExp(String.raw`(?:go\s*to|goto|skip\s*to|jump\s*to|proceed\s*to|continue\s*(?:with|to|at)|move\s*on\s*to|move\s*to|then\s*ask|ask|→|->|=>|»)\s*(?:q(?:uestion|n)?\.?\s*)?(${ID})(?![\d])`, 'gi');
  const GO_HI = new RegExp(String.raw`(?:प्रश्न|Q)\s*(${ID})\s*(?:पर|पे)\s*(?:जा|जाएँ|जाएं|जाइए|चलें)`, 'g');
  const END = /(end\s*(?:the\s*)?(?:interview|survey|questionnaire|here)|terminate|thank\s*(?:the\s*)?respondent\s*and\s*end|stop\s*(?:the\s*)?interview|साक्षात्कार\s*समाप्त|समाप्त\s*करें)/i;
  const SECTION = /(?:go\s*to|skip\s*to|proceed\s*to|move\s*to)\s*(?:section|part|module)\s*([A-Z0-9]{1,3})\b/i;
  const CONDITIONAL = /\b(if|unless|when|those|only|for\s+(?:all|those|any)|in\s+case)\b|यदि|अगर|जिनका|जिन्होंने/i;

  function parse(t) {
    const lines = t.split('\n');
    const qMode = lines.filter(l => QHEAD_Q.test(l)).length >= 3;
    Q = []; R = []; let cur = null, lastNum = -1;
    const numOf = id => { const m = id.match(/\d+/); return m ? +m[0] : -1; };
    lines.forEach((line, li) => {
      if (!line.trim()) return;
      let m = line.match(QHEAD_Q), head = null;
      if (m) head = m;
      else if (!qMode && (m = line.match(QHEAD_N))) {
        const n = numOf(m[1]), txt = m[2];
        // a bare number counts as a new question when it moves the numbering on and reads like a question, not an answer code
        const looksQ = /[?？।]\s*(?:→|->|go|skip|$)/i.test(txt) || txt.split(/\s+/).length >= 5 || /^[A-Z]{1,2}\s?\d/.test(m[1]);
        if (looksQ && (n > lastNum || cur == null || /^[A-Z]/.test(m[1]))) head = m;
      }
      if (head) {
        const raw = head[1], id = norm(raw);
        cur = { id, raw: (qMode && m === head && QHEAD_Q.test(line) ? 'Q' : '') + raw.trim(), text: head[2].trim(), line: li + 1, opts: [], i: Q.length };
        Q.push(cur); lastNum = numOf(raw); scan(head[2], cur, li, true);
      } else if (cur) {
        const isOpt = /^\s*(?:\(?[a-z0-9]{1,2}[).=:]|\[\s?\]|☐|○|●|-|•|\d{1,2}\s)/i.test(line);
        if (isOpt) cur.opts.push(line.trim().replace(/\s*(?:→|->|=>|»).*$/, '').replace(/\s*\(?(?:go|skip|jump|proceed)\s*to.*$/i, ''));
        scan(line, cur, li, false, isOpt);
      }
    });
    return Q;
  }
  function scan(s, q, li, isHead, isOpt) {
    const found = [];
    let m; GO.lastIndex = 0;
    while ((m = GO.exec(s))) {
      const before = s.slice(0, m.index);
      // "ask" alone is too loose unless it is followed by a question number
      if (/^ask/i.test(m[0]) && !/q/i.test(m[0].slice(3))) continue;
      found.push({ to: norm(m[1]), at: m.index, raw: m[0] });
    }
    GO_HI.lastIndex = 0; while ((m = GO_HI.exec(s))) found.push({ to: norm(m[1]), at: m.index, raw: m[0] });
    if (END.test(s)) found.push({ to: 'END', at: s.search(END), raw: s.match(END)[0] });
    const sec = s.match(SECTION); if (sec) found.push({ to: 'SECTION ' + sec[1].toUpperCase(), sec: sec[1].toUpperCase(), at: sec.index, raw: sec[0] });
    found.forEach(f => {
      // work out whether the jump is for everyone or only for some answers
      const sentStart = Math.max(s.lastIndexOf('.', f.at - 1), s.lastIndexOf(';', f.at - 1), s.lastIndexOf('(', f.at - 1));
      const clause = s.slice(sentStart + 1, f.at + f.raw.length);
      const cond = !!isOpt || CONDITIONAL.test(clause) || (!isHead && CONDITIONAL.test(s));
      let label = isOpt ? '“' + s.trim().replace(/^\(?[a-z0-9]{1,2}[).=:]\s*/i, '').replace(/\s*(?:→|->|=>|»).*$/, '').replace(/\s*\(?(?:go|skip|jump|proceed)\s*to.*$/i, '').slice(0, 50) + '”' : (cond ? clause.replace(f.raw, '').replace(/[,\s→\-]+$/, '').trim().slice(0, 60) || 'some answers' : 'everyone');
      R.push({ from: q.raw, fi: q.i, to: f.to, cond, label, line: li + 1, sec: f.sec });
    });
  }

  const disp = id => (Q.length && /^Q/.test(Q[0].raw) && /^\d/.test(id) ? 'Q' : '') + id;
  function check() {
    P = [];
    const byId = new Map(); Q.forEach(q => { if (!byId.has(q.id)) byId.set(q.id, []); byId.get(q.id).push(q); });
    byId.forEach((qs, id) => { if (qs.length > 1) P.push({ k: 'bad', t: `<b>${esc(qs[0].raw)}</b> is used ${qs.length} times, on lines ${qs.map(q => q.line).join(', ')}. A jump to it can only reach the first.` }); });
    // numbering gaps inside the same prefix
    const groups = {}; Q.forEach(q => { const m = q.id.match(/^([A-Z]*)(\d+)$/); if (m) (groups[m[1]] = groups[m[1]] || []).push(+m[2]); });
    Object.entries(groups).forEach(([pre, ns]) => { for (let i = 1; i < ns.length; i++) if (ns[i] > ns[i - 1] + 1 && ns[i] - ns[i - 1] < 6) P.push({ k: 'w', t: `Numbering goes from <b>${disp(pre + ns[i - 1])}</b> to <b>${disp(pre + ns[i])}</b>. If questions were removed, check that nothing still points to them.` }); });
    const first = id => byId.get(id) ? byId.get(id)[0] : null;
    R.forEach(r => {
      if (r.to === 'END') return;
      if (r.sec) { if (!Q.some(q => q.id.startsWith(r.sec))) P.push({ k: 'w', t: `<b>${esc(r.from)}</b> sends people to section ${esc(r.sec)}, and no question is numbered ${esc(r.sec)}1, ${esc(r.sec)}2 and so on, so I can't check where that starts.` }); return; }
      const t = first(r.to);
      if (!t) { P.push({ k: 'bad', t: `<b>${esc(r.from)}</b> goes to <b>${esc(disp(r.to))}</b>, which isn't in the questionnaire (line ${r.line}${r.cond ? ', for ' + esc(r.label) : ''}).` }); return; }
      r.ti = t.i;
      if (t.i === r.fi) P.push({ k: 'bad', t: `<b>${esc(r.from)}</b> goes to itself (line ${r.line}).` });
      else if (t.i < r.fi) P.push({ k: 'bad', t: `<b>${esc(r.from)}</b> jumps back to <b>${esc(disp(r.to))}</b>${r.cond ? ' for ' + esc(r.label) : ''}. Respondents will be asked ${t.i === r.fi - 1 ? 'that question' : (r.fi - t.i) + ' questions'} again, or go round in a loop.` });
      else if (t.i === r.fi + 1) P.push({ k: 'w', t: `<b>${esc(r.from)}</b> "goes to" <b>${esc(disp(r.to))}</b>, which comes next anyway${r.cond ? ' (' + esc(r.label) + ')' : ''}. Harmless, but check that a different question wasn't meant.` });
    });
    // reachability: follow every route plus the default next question
    const next = Q.map(() => []);
    Q.forEach((q, i) => {
      const rs = R.filter(r => r.fi === i);
      const uncond = rs.find(r => !r.cond);
      rs.forEach(r => { if (r.ti != null) next[i].push(r.ti); });
      const hasOpts = q.opts.length > 0, allOptsRouted = hasOpts && rs.filter(r => r.cond).length >= q.opts.length;
      if (!uncond && !allOptsRouted && i + 1 < Q.length) next[i].push(i + 1);
    });
    const seen = new Set([0]), st = [0]; while (st.length) { const i = st.pop(); next[i].forEach(j => { if (!seen.has(j)) { seen.add(j); st.push(j); } }); }
    const unreached = Q.filter((q, i) => !seen.has(i) && Q.findIndex(x => x.id === q.id) === i);
    if (Q.length && unreached.length) P.push({ k: 'bad', t: `No path reaches ${unreached.map(q => '<b>' + esc(q.raw) + '</b>').join(', ')}. Usually a "go to" just above jumps past ${unreached.length > 1 ? 'them' : 'it'} for everyone.` });
    // questions that look like they depend on an earlier answer but nothing routes around them
    Q.forEach((q, i) => { if (/^\s*(if|for those|only (for|if)|यदि|अगर)/i.test(q.text) && !R.some(r => r.ti != null && r.ti > i && r.fi < i && r.cond)) P.push({ k: 'w', t: `<b>${esc(q.raw)}</b> starts "${esc(q.text.split(/\s+/).slice(0, 4).join(' '))}…" but no earlier answer skips past it, so everyone is asked it.` }); });
    return { next, seen };
  }

  function render() {
    const t = $('#src').value; store.data.text = t; store.save();
    if (!t.trim()) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste a questionnaire to check it.</p>'; return; }
    parse(t); const g = check();
    if (!Q.length) { $('#out').innerHTML = '<p class="warn">I found no numbered questions. Skip looks for lines that start like Q1., 1., B3) or 2a.</p>'; return; }
    const bad = P.filter(p => p.k === 'bad').length, warn = P.length - bad;
    const head = `<p><span class="big">${Q.length}</span> questions · <b>${R.length}</b> routing instructions · <span class="${bad ? 'bad' : 'ok'}">${bad} problem${bad === 1 ? '' : 's'}</span>${warn ? ` · <span class="warn">${warn} to check</span>` : ''}</p>`;
    let body = '';
    if (view === 'check') body = P.length ? P.map(p => `<div class="prob ${p.k === 'w' ? 'w' : ''}">${p.t}</div>`).join('') : '<p class="ok">Every jump lands on a question that exists and comes later, and every question can be reached.</p>';
    else if (view === 'list') body = R.length ? `<table class="t"><tr><th>From</th><th>For</th><th>To</th><th>Line</th></tr>${R.map(r => `<tr><td class="qid">${esc(r.from)}</td><td>${esc(r.label)}</td><td class="${r.to !== 'END' && r.ti == null && !r.sec ? 'bad' : ''}">${esc(r.to === 'END' ? 'End' : disp(r.to))}</td><td>${r.line}</td></tr>`).join('')}</table>` : '<p>No routing found.</p>';
    else if (view === 'map') body = map(g);
    else if (view === 'time') body = timeView(g);
    else body = walkView();
    $('#out').innerHTML = head + body;
  }

  function map(g) {
    const rh = 28, w = 480, h = Q.length * rh + 44, xBox = 200;
    let s = `<svg class="map" viewBox="0 0 ${w} ${h}" width="100%" style="max-height:none">`;
    Q.forEach((q, i) => {
      const y = 20 + i * rh; const dead = !g.seen.has(i);
      s += `<text class="id" x="4" y="${y + 4}"${dead ? ' style="fill:#ff7a6a"' : ''}>${esc(q.raw)}</text><text x="58" y="${y + 4}" style="opacity:${dead ? .45 : .85}">${esc(q.text.slice(0, 17))}${q.text.length > 17 ? '…' : ''}</text>`;
      s += `<circle cx="${xBox}" cy="${y}" r="4" fill="${dead ? '#ff7a6a' : '#68e1a0'}"/>`;
    });
    let lane = 0;
    R.forEach(r => {
      const y1 = 20 + r.fi * rh;
      if (r.to === 'END' || r.sec) { s += `<path d="M${xBox + 6} ${y1}h${30}" stroke="#8a8f98" stroke-width="2"/><text x="${xBox + 40}" y="${y1 + 4}" style="fill:#8a8f98">${r.to === 'END' ? 'end' : esc(r.to.toLowerCase())}</text>`; return; }
      if (r.ti == null) { s += `<path d="M${xBox + 6} ${y1}h40" stroke="#ff7a6a" stroke-width="2" stroke-dasharray="4 3"/><text x="${xBox + 50}" y="${y1 + 4}" style="fill:#ff7a6a">${esc(disp(r.to))} missing</text>`; return; }
      const y2 = 20 + r.ti * rh, back = r.ti <= r.fi; lane++;
      const bulge = 36 + (lane % 6) * 26 + Math.min(110, Math.abs(r.ti - r.fi) * 7);
      const col = back ? '#ff7a6a' : r.cond ? '#ffb35c' : '#6fb8ff';
      s += `<path d="M${xBox + 5} ${y1}C${xBox + bulge} ${y1} ${xBox + bulge} ${y2} ${xBox + 7} ${y2}" fill="none" stroke="${col}" stroke-width="2" opacity=".85"/><path d="M${xBox + 14} ${y2 - 4}l-7 4 7 4" fill="none" stroke="${col}" stroke-width="2"/>`;
    });
    s += `<text x="4" y="${h - 4}" style="fill:#8a8f98">orange: some answers · blue: everyone · red: problem</text></svg>`;
    return s;
  }

  // ---------- how long the interview takes ----------
  const tstore = Kit.store('skip.time', { wpm: 110, ans: 6, open: 25, readOpts: true }), tset = tstore.set;
  function secs(q) {
    const words = (q.text + ' ' + (tset.readOpts ? q.opts.join(' ') : '')).split(/\s+/).filter(Boolean).length;
    return words / tset.wpm * 60 + (q.opts.length ? tset.ans : tset.open);
  }
  function timeView(g) {
    const n = Q.length, t = Q.map(secs), fwd = Q.map((_, i) => g.next[i].filter(j => j > i));
    const END = n; const memo = new Map();
    // longest and shortest way to the end, following only forward jumps
    const best = (i, pick) => { if (i >= n) return 0; const k = i + pick; if (memo.has(k)) return memo.get(k); const nx = fwd[i].length ? fwd[i] : [END]; const vals = nx.map(j => best(j, pick)); const v = t[i] + (pick === 'L' ? Math.max(...vals) : Math.min(...vals)); memo.set(k, v); return v; };
    let typical = 0, i = 0, steps = 0; while (i < n && steps++ < n * 2) { typical += t[i]; const u = R.find(r => r.fi === i && !r.cond); i = u ? (u.to === 'END' ? n : u.ti != null && u.ti > i ? u.ti : i + 1) : i + 1; }
    const all = t.reduce((a, b) => a + b, 0), mins = x => (x / 60).toFixed(1);
    const slow = Q.map((q, k) => [q, t[k]]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return `<div class="rowf"><label>Reading speed</label><input class="f" id="wpm" type="number" value="${tset.wpm}" style="width:80px"><label>words a minute · answer</label><input class="f" id="ans" type="number" value="${tset.ans}" style="width:60px"><label>s · open answer</label><input class="f" id="opn" type="number" value="${tset.open}" style="width:60px"><label>s</label><label><input type="checkbox" id="ropt" ${tset.readOpts ? 'checked' : ''}> options read aloud</label></div>
      <table class="t"><tr><td>Every question asked</td><td class="big" style="font-size:20px">${mins(all)} min</td></tr><tr><td>Longest path through the routing</td><td><b>${mins(best(0, 'L'))} min</b></td></tr><tr><td>Path when no answer triggers a skip</td><td><b>${mins(typical)} min</b></td></tr><tr><td>Shortest path</td><td><b>${mins(best(0, 'S'))} min</b></td></tr></table>
      <p style="color:var(--dim);font-size:13px">About 110 words a minute suits Hindi read aloud carefully; 150 for English. Add time for consent, rapport and roster tables, which a script does not show.</p>
      <h4 style="margin:12px 0 4px">Slowest questions</h4>${slow.map(([q, x]) => `<div><span class="qid">${esc(q.raw)}</span> ${Math.round(x)} s · ${esc(q.text.slice(0, 70))}${q.text.length > 70 ? '…' : ''}</div>`).join('')}`;
  }
  $('#out').addEventListener('change', e => { const m = { wpm: 'wpm', ans: 'ans', opn: 'open' }[e.target.id]; if (m) { tset[m] = +e.target.value || tset[m]; } if (e.target.id === 'ropt') tset.readOpts = e.target.checked; tstore.save(); render(); });
  function walkView() {
    if (!walk) walk = { at: 0, trail: [] };
    const q = Q[walk.at];
    const trail = walk.trail.length ? `<div class="trail">${walk.trail.map(i => esc(Q[i].raw)).join(' → ')} → <b>${q ? esc(q.raw) : 'end'}</b></div>` : '';
    if (!q) return trail + `<p class="ok">Interview over after ${walk.trail.length} questions.</p><button class="chip" data-walk="restart">Start again</button>`;
    const rs = R.filter(r => r.fi === walk.at), uncond = rs.find(r => !r.cond);
    let btns = '';
    rs.filter(r => r.cond).forEach((r, k) => { btns += `<button class="chip" data-walk="r${R.indexOf(r)}">${esc(r.label)} → ${esc(r.to === 'END' ? 'end' : disp(r.to))}</button>`; });
    const def = uncond ? uncond : null;
    const nextLabel = def ? `${def.label === 'everyone' ? 'Answer' : esc(def.label)} → ${esc(def.to === 'END' ? 'end' : disp(def.to))}` : (rs.length ? 'Any other answer → next' : 'Answer → next');
    btns += `<button class="chip on" data-walk="${def ? 'r' + R.indexOf(def) : 'next'}">${nextLabel}</button>`;
    return trail + `<div class="walkq"><span class="qid">${esc(q.raw)}</span><div class="txt">${esc(q.text)}</div>${q.opts.length ? `<div style="color:var(--dim);font-size:13px;margin-bottom:8px">${q.opts.map(esc).join(' · ')}</div>` : ''}${btns}</div><button class="chip" data-walk="back">Back</button> <button class="chip" data-walk="restart">Start again</button>`;
  }
  $('#out').addEventListener('click', e => {
    const b = e.target.closest('[data-walk]'); if (!b || !walk) return; const a = b.dataset.walk;
    if (a === 'restart') walk = { at: 0, trail: [] };
    else if (a === 'back') { if (walk.trail.length) walk.at = walk.trail.pop(); }
    else if (a === 'next') { walk.trail.push(walk.at); walk.at = walk.at + 1; }
    else { const r = R[+a.slice(1)]; walk.trail.push(walk.at); if (r.to === 'END' || r.sec) walk.at = Q.length; else if (r.ti == null) { toast(r.to + " isn't in the questionnaire."); walk.trail.pop(); } else walk.at = r.ti; }
    if (walk.trail.length > Q.length * 3) { toast('This path loops.'); walk.trail.pop(); }
    render();
  });
  document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { view = b.dataset.v; document.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b)); if (view === 'walk') walk = null; render(); });
  $('#btnRun').onclick = () => { walk = null; render(); };
  let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { walk = null; render(); }, 400); });
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); walk = null; render(); } catch (err) { toast(err.message); } };
  $('#btnSave').onclick = () => {
    if (!Q.length) return toast('Nothing to save yet.');
    const txt = `Skip report, ${new Date().toLocaleString()}\n${Q.length} questions, ${R.length} routing instructions\n\nProblems and things to check\n` + (P.length ? P.map(p => (p.k === 'bad' ? '[problem] ' : '[check] ') + p.t.replace(/<[^>]+>/g, '')).join('\n') : 'None found.') + `\n\nAll routes\n` + R.map(r => `${r.from}\t${r.label}\t${r.to === 'END' ? 'End' : r.to}\tline ${r.line}`).join('\n');
    Kit.download(new Blob([txt], { type: 'text/plain' }), 'skip-report.txt');
  };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; walk = null; render(); };
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  render();
  window.__skip = { parse: t => (parse(t), check(), { Q, R, P }) };
})();
