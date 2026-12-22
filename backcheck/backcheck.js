/* Backcheck: compare a questionnaire with its back-translation, item by item. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('backcheck.v1', {}), S = store.set;
  let view = 'flag', rows = [];

  const SA = `Q1. In the last 12 months, has anyone in your household gone without enough food?
Q2. How often do you send money to your family? (Never / Sometimes / Often / Always)
Q3. Do you feel safe walking alone in your area after dark?
Q4. How many days in the past week did you work more than 10 hours?
Q5. Have you ever been refused work because of where you come from?
Q6. Who in the household decides how the money is spent?
Q7. Are you satisfied with your current housing and working conditions?
Q8. Do you not have a ration card?`;
  const SB = `Q1. In the last month, did anyone in your family not get enough food?
Q2. How often do you send money to your family? (Never / Rarely / Often / Always)
Q3. Do you feel safe walking in your area at night?
Q4. How many days in the past week did you work more than 8 hours?
Q5. Were you refused work because of your caste or where you come from?
Q6. Who in the household decides how the money is spent?
Q7. Are you satisfied with your current housing?
Q8. Do you have a ration card?`;

  const STOP = new Set('a an the of in on at to for by with and or is are was were be been do does did you your yours i we they he she it this that these those any some has have had there here as from about into'.split(' '));
  const NEG = /\b(not|no|never|none|nobody|nothing|neither|nor|without|n't|cannot|can't|don't|doesn't|didn't|won't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't)\b|n't\b/gi;
  const NEG1 = new RegExp(NEG.source, 'i');
  const TIME = /\b(today|yesterday|tonight|this (?:week|month|year|season)|last (?:\d+\s+)?(?:days?|weeks?|months?|years?|night|week|month|year)|past (?:\d+\s+)?(?:days?|weeks?|months?|years?)|(?:in|during|over) the (?:last|past) (?:\d+\s+|few\s+|two\s+|three\s+|six\s+|twelve\s+)?(?:days?|weeks?|months?|years?)|ever|currently|now|usually|since \w+|after dark|at night|in the morning|in the evening|daily|weekly|monthly|yearly|every (?:day|week|month|year))\b/gi;
  const SCALE = /\b(never|rarely|seldom|sometimes|occasionally|often|frequently|usually|always|very|somewhat|slightly|extremely|not at all|a little|a lot|strongly|agree|disagree|neutral|satisfied|dissatisfied|good|poor|fair|excellent|bad)\b/gi;
  const NUM = /\b\d+(?:[.,]\d+)?\b|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|fifty|hundred|thousand|lakh|crore|half|quarter|dozen)\b/gi;
  const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, fifty: 50, hundred: 100, thousand: 1000, half: .5, quarter: .25, dozen: 12 };
  // near-synonyms that back-translators often swap; counted as the same word
  const SYN = [['family', 'household', 'home', 'house'], ['money', 'cash', 'remittance', 'remittances'], ['job', 'work', 'employment'], ['area', 'locality', 'neighbourhood', 'neighborhood', 'mohalla'], ['refused', 'denied', 'rejected'], ['area', 'place'], ['children', 'kids'], ['spouse', 'husband', 'wife'], ['buy', 'purchase'], ['get', 'receive', 'obtain'], ['enough', 'sufficient', 'adequate'], ['village', 'gaon'], ['town', 'city'], ['help', 'assistance', 'support']];
  const SYNMAP = new Map(); SYN.forEach(g => g.forEach(w => SYNMAP.set(w, g[0])));
  const stem = w => { w = w.toLowerCase().replace(/’/g, "'"); if (SYNMAP.has(w)) return SYNMAP.get(w); return w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '').replace(/(.)\1$/, '$1') || w; };
  const toks = s => s.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?|[^\s\p{L}\p{N}]/gu) || [];

  function split(t) {
    const lines = t.split('\n').map(l => l.trim()).filter(Boolean);
    const out = []; lines.forEach(l => {
      const m = l.match(/^(?:Q|Qn|Question|प्रश्न)?\.?\s*([A-Z]?\d{1,3}[a-z]?(?:\.\d{1,2})?)\s*[.):\-–]\s*(.*)$/i);
      if (m) out.push({ id: m[1].toUpperCase(), text: m[2] });
      else if (out.length && /^[(\[]|^\s*(?:\d\s*[=.)]|[a-d][).])/.test(l)) out[out.length - 1].text += ' ' + l; // answer options stay with their item
      else out.push({ id: null, text: l });
    });
    return out;
  }
  function pair(A, B) {
    const numbered = A.filter(x => x.id).length >= A.length * .6 && B.filter(x => x.id).length >= B.length * .6;
    const res = [];
    if (numbered) {
      const bm = new Map(); B.forEach(b => b.id && bm.set(b.id, b));
      A.forEach((a, i) => res.push({ id: a.id || String(i + 1), a: a.text, b: a.id && bm.has(a.id) ? bm.get(a.id).text : null }));
      B.forEach(b => { if (b.id && !A.some(a => a.id === b.id)) res.push({ id: b.id, a: null, b: b.text }); });
    } else {
      const n = Math.max(A.length, B.length); for (let i = 0; i < n; i++) res.push({ id: String(i + 1), a: A[i] ? A[i].text : null, b: B[i] ? B[i].text : null });
    }
    return res;
  }
  // word diff by longest common subsequence on stems
  function diff(a, b) {
    const x = toks(a), y = toks(b), sx = x.map(stem), sy = y.map(stem);
    const n = x.length, m = y.length, L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = sx[i] === sy[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const A = [], B = []; let i = 0, j = 0;
    while (i < n && j < m) { if (sx[i] === sy[j]) { A.push([x[i], 0]); B.push([y[j], 0]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) A.push([x[i++], 1]); else B.push([y[j++], 1]); }
    while (i < n) A.push([x[i++], 1]); while (j < m) B.push([y[j++], 1]);
    const content = arr => arr.filter(([w]) => /[\p{L}\p{N}]/u.test(w) && !STOP.has(w.toLowerCase()));
    const ca = content(A), cb = content(B), kept = ca.filter(t => !t[1]).length;
    const score = (ca.length + cb.length) ? Math.round(200 * kept / (ca.length + cb.length)) : 100;
    return { A, B, score, lost: ca.filter(t => t[1]).map(t => t[0]), added: cb.filter(t => t[1]).map(t => t[0]) };
  }
  const html = arr => arr.map(([w, d], k) => { const sp = k && /[\p{L}\p{N}(]/u.test(w) ? ' ' : ''; return sp + (d ? (arr === null ? '' : '<x>' + esc(w) + '</x>') : esc(w)); }).join('');
  const bag = (s, re) => (s.match(re) || []).map(w => w.toLowerCase().replace(/\s+/g, ' ').replace(/^(?:in|during|over) the /, '').replace(/^past /, 'last '));
  const nums = s => (s.match(NUM) || []).map(w => WORDNUM[w.toLowerCase()] != null ? String(WORDNUM[w.toLowerCase()]) : w.replace(',', ''));
  const setDiff = (p, q) => p.filter(v => !q.includes(v));

  function flags(a, b, d) {
    const f = [];
    const na = (a.match(NEG) || []).length, nb = (b.match(NEG) || []).length;
    if (na !== nb) f.push(['r', na > nb ? 'A negation was lost' : 'A negation was added', 'Check that the question still asks the same thing, not its opposite.']);
    const ta = bag(a, TIME), tb = bag(b, TIME);
    if (setDiff(ta, tb).length || setDiff(tb, ta).length) f.push(['r', `Time frame: ${ta.join(', ') || 'none'} → ${tb.join(', ') || 'none'}`, 'Answers about a different period are not comparable.']);
    const xa = nums(a), xb = nums(b);
    if (setDiff(xa, xb).length || setDiff(xb, xa).length) f.push(['r', `Numbers: ${xa.join(', ') || 'none'} → ${xb.join(', ') || 'none'}`]);
    const sa = bag(a, SCALE), sb = bag(b, SCALE);
    if ((setDiff(sa, sb).length || setDiff(sb, sa).length) && (sa.length >= 2 || sb.length >= 2)) f.push(['', `Scale words: ${setDiff(sa, sb).join(', ') || '–'} → ${setDiff(sb, sa).join(', ') || '–'}`, 'A changed answer label changes the scale.']);
    const wa = toks(a).filter(w => /\p{L}/u.test(w)).length, wb = toks(b).filter(w => /\p{L}/u.test(w)).length;
    if (wa >= 6 && (wb < wa * .65 || wb > wa * 1.5)) f.push(['', wb < wa ? `Much shorter (${wa} → ${wb} words)` : `Much longer (${wa} → ${wb} words)`]);
    if (/\band\b|\bor\b/i.test(a) && !/\band\b|\bor\b/i.test(b) && d.lost.length) f.push(['', 'One half of an "and/or" may be missing']);
    if (/\?\s*$/.test(a) !== /\?\s*$/.test(b)) f.push(['', 'One is a question and the other is not']);
    return f;
  }

  function run() {
    S.a = $('#a').value; S.b = $('#b').value; store.save();
    if (!S.a.trim() || !S.b.trim()) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste the original and the back-translation to compare them.</p>'; rows = []; return; }
    rows = pair(split(S.a), split(S.b)).map(r => {
      if (r.a == null || r.b == null) return { ...r, missing: true, score: 0, f: [['r', r.a == null ? 'Only in the back-translation' : 'Missing from the back-translation']] };
      const d = diff(r.a, r.b); const f = flags(r.a, r.b, d);
      if (d.score < 70 && !f.length) f.push(['', 'Many words changed']);
      const ex = new Set(f.map(x => x[1]).join(' ').toLowerCase().split(/\W+/));
      const lost = d.lost.filter(w => !ex.has(w.toLowerCase()) && !NEG1.test(w)), added = d.added.filter(w => !ex.has(w.toLowerCase()) && !NEG1.test(w));
      if (lost.length && lost.length <= 4) f.push(['', 'Dropped: ' + lost.join(', ')]);
      if (added.length && added.length <= 4) f.push(['', 'Added: ' + added.join(', ')]);
      return { ...r, d, score: d.score, f };
    });
    const flagged = rows.filter(r => r.f.length), red = rows.filter(r => r.f.some(x => x[0] === 'r'));
    const avg = rows.length ? Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length) : 0;
    let h = `<p><span class="big">${rows.length}</span> items · <span class="${red.length ? 'bad' : 'ok'}">${red.length} likely changed meaning</span> · ${flagged.length - red.length} to look at · words kept on average <b>${avg}%</b></p>`;
    const list = view === 'flag' ? flagged : rows;
    if (!list.length) h += '<p class="ok">Nothing flagged. Every item kept its negations, time frame, numbers and scale.</p>';
    h += list.map(r => {
      const col = r.score >= 85 ? 'ok' : r.score >= 65 ? 'warn' : 'bad';
      const sp = (arr, k, w) => k && /[\p{L}\p{N}(]/u.test(w) && !/^[(\/\-]$/.test(arr[k - 1][0]) ? ' ' : '';
      const la = r.d ? r.d.A.map(([w, d], k, arr) => sp(arr, k, w) + (d ? '<del>' + esc(w) + '</del>' : esc(w))).join('') : esc(r.a || '');
      const lb = r.d ? r.d.B.map(([w, d], k, arr) => sp(arr, k, w) + (d ? '<ins>' + esc(w) + '</ins>' : esc(w))).join('') : esc(r.b || '');
      return `<div class="it"><span class="n">${esc(r.id)}</span><span class="sc ${col}">${r.score}%</span>
        <div class="ln"><small>A</small>${la || '<i style="color:var(--dim)">missing</i>'}</div><div class="ln"><small>B</small>${lb || '<i style="color:var(--dim)">missing</i>'}</div>
        <div>${r.f.map(x => `<span class="flag ${x[0]}" title="${esc(x[2] || '')}">${esc(x[1])}</span>`).join('')}</div></div>`;
    }).join('');
    $('#out').innerHTML = h;
  }

  document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { view = b.dataset.v; document.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b)); run(); });
  $('#btnRun').onclick = run;
  let tm; ['#a', '#b'].forEach(s => $(s).addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 500); }));
  $('#btnCsv').onclick = () => {
    if (!rows.length) return toast('Compare first.');
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = ['item,original,back_translation,words_kept_percent,flags,words_lost,words_added,decision'].concat(rows.map(r => [r.id, r.a, r.b, r.score, r.f.map(x => x[1]).join('; '), r.d ? r.d.lost.join(' ') : '', r.d ? r.d.added.join(' ') : '', ''].map(q).join(','))).join('\n');
    Kit.download(new Blob(['\ufeff' + csv], { type: 'text/csv' }), 'backcheck.csv');
  };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#a').value = SA; $('#b').value = SB; run(); };
  if (store.data.seen) $('#start').hidden = true; if (S.a) $('#a').value = S.a; if (S.b) $('#b').value = S.b;
  run();
  window.__bc = { diff, flags };
})();
