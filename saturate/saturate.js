/* Saturate: thematic saturation by base, run and new-information threshold (Guest, Namey and Chen 2020),
   with an order check over random reshuffles. Everything runs on the device. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { base: 4, run: 2, thr: 5, shuffles: 5000 };
  const store = Kit.store('saturate.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { ints: [], res: null, view: 'in' };
  const SAMPLE = `P01: cost of travel, distrust of staff, long queues, missing papers, family pressure
P02: cost of travel, long queues, paperwork confusion, phone access
P03: distrust of staff, middlemen, cost of travel, fear of being refused
P04: long queues, middlemen, missing papers, lost wages
P05: cost of travel, lost wages, paperwork confusion, help from neighbours
P06: distrust of staff, help from neighbours, phone access, language barrier
P07: long queues, middlemen, cost of travel, language barrier
P08: missing papers, lost wages, fear of being refused
P09: cost of travel, distrust of staff, help from neighbours
P10: paperwork confusion, long queues, office timings
P11: middlemen, lost wages, cost of travel
P12: distrust of staff, phone access, long queues`;

  // ---------- reading what was pasted ----------
  const norm = s => s.replace(/\s+/g, ' ').trim().toLowerCase();
  function splitRow(l, sep) { const out = []; let cur = '', q = false; for (const c of l) { if (c === '"') q = !q; else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.map(x => x.trim()); }
  function parse(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return [];
    // a table: interviews in rows, codes in columns, cells 0/1 or counts
    const colon = lines.filter(l => /^\s*[^:,\t]{1,40}:/.test(l)).length > lines.length / 2;
    const sep = colon ? null : lines[0].includes('\t') ? '\t' : (lines.length > 1 && (lines.every(l => splitRow(l, ',').length === 2) || (lines[0].split(',').length > 2 && /^[^,]*(,\s*\d*\s*)+$/.test(lines[1]))) ? ',' : null);
    if (sep) {
      const head = splitRow(lines[0], sep), rows = lines.slice(1).map(l => splitRow(l, sep));
      const numeric = rows.every(r => r.slice(1).every(c => c === '' || /^\d+(\.\d+)?$/.test(c)));
      if (numeric && head.length > 2) return rows.map((r, i) => ({ name: r[0] || 'Interview ' + (i + 1), codes: [...new Set(head.slice(1).filter((h, j) => +r[j + 1] > 0).map(norm))], labels: head.slice(1) }));
      // long form: interview, code
      if (head.length === 2 || rows.every(r => r.length === 2)) {
        const map = new Map(); const body = /interview|participant|id/i.test(head[0]) ? rows : [head, ...rows];
        body.forEach(r => { if (!r[1]) return; if (!map.has(r[0])) map.set(r[0], new Set()); map.get(r[0]).add(norm(r[1])); });
        return [...map].map(([name, set]) => ({ name, codes: [...set] }));
      }
    }
    return lines.map((l, i) => {
      const m = l.match(/^\s*([^:]{1,40}):\s*(.*)$/);
      const name = m ? m[1].trim() : 'Interview ' + (i + 1), body = m ? m[2] : l;
      return { name, codes: [...new Set(body.split(/[,;|]/).map(norm).filter(Boolean))] };
    }).filter(x => x.codes.length || true);
  }

  // ---------- the method ----------
  // newPer[i]: codes in interview i not seen in interviews 0..i-1
  function newCounts(ints) { const seen = new Set(); return ints.map(it => { let n = 0; for (const c of it.codes) if (!seen.has(c)) { seen.add(c); n++; } return n; }); }
  /* Base = unique codes in the first `base` interviews. A run is `run` interviews in a row after the base,
     moving forward one at a time. Saturation is met at the first run whose new codes, as a share of the base,
     are at or below the threshold. It is reported as the interview before that run, plus the run: "6+2". */
  function assess(newPer, base, run, thr) {
    const N = newPer.length; if (N < base + run) return { ok: false, reason: 'short', runs: [] };
    const baseN = newPer.slice(0, base).reduce((a, b) => a + b, 0);
    const runs = [];
    for (let s = base; s + run <= N; s++) {
      const add = newPer.slice(s, s + run).reduce((a, b) => a + b, 0), pct = baseN ? 100 * add / baseN : 0;
      runs.push({ from: s + 1, to: s + run, add, pct });
      if (pct <= thr + 1e-9) return { ok: true, at: s, run, baseN, runs, hit: runs.length - 1 };
    }
    return { ok: false, reason: 'not yet', baseN, runs };
  }
  function shuffled(a, rnd) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
  function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function orderCheck(ints, base, run, thr, times) {
    const rnd = mulberry(20200505), at = []; let never = 0;
    for (let k = 0; k < times; k++) { const r = assess(newCounts(shuffled(ints, rnd)), base, run, thr); if (r.ok) at.push(r.at); else never++; }
    at.sort((a, b) => a - b);
    const q = p => at.length ? at[Math.min(at.length - 1, Math.floor(p * at.length))] : null;
    return { at, never, times, median: q(.5), p10: q(.1), p90: q(.9) };
  }
  function analyse() {
    const ints = st.ints, newPer = newCounts(ints);
    const main = assess(newPer, S.base, S.run, S.thr);
    const grid = [];
    for (const b of [4, 5, 6]) for (const r of [2, 3]) for (const t of [5, 0]) { const a = assess(newPer, b, r, t); grid.push({ b, r, t, a }); }
    const freq = new Map(), first = new Map();
    ints.forEach((it, i) => it.codes.forEach(c => { freq.set(c, (freq.get(c) || 0) + 1); if (!first.has(c)) first.set(c, i); }));
    return { newPer, main, grid, freq, first, total: freq.size };
  }

  // ---------- drawing ----------
  function sized(cv) { const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w) return null; cv.width = w * d; cv.height = h * d; const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); return [g, w, h]; }
  function chart() {
    const z = sized($('#chart')); if (!z || !st.res) return; const [g, w, h] = z, r = st.res, n = r.newPer.length;
    const L = 30, B = 22, T = 8, cw = (w - L - 8) / n, maxNew = Math.max(1, ...r.newPer), cum = []; r.newPer.reduce((a, b, i) => (cum[i] = a + b), 0);
    g.clearRect(0, 0, w, h); g.font = '11px system-ui'; g.fillStyle = 'rgba(255,255,255,.5)'; g.textAlign = 'center';
    // base and the run that met the threshold
    g.fillStyle = 'rgba(120,183,255,.08)'; g.fillRect(L, T, cw * Math.min(S.base, n), h - T - B);
    if (r.main.ok) { g.fillStyle = 'rgba(255,179,92,.14)'; g.fillRect(L + cw * r.main.at, T, cw * S.run, h - T - B); }
    for (let i = 0; i < n; i++) {
      const bh = (h - T - B) * r.newPer[i] / maxNew * .9;
      g.fillStyle = i < S.base ? '#78b7ff' : '#4d6f99'; g.fillRect(L + i * cw + cw * .18, h - B - bh, cw * .64, bh);
      g.fillStyle = 'rgba(255,255,255,.55)'; if (n <= 30 || i % 2 === 0) g.fillText(i + 1, L + i * cw + cw / 2, h - 7);
    }
    g.strokeStyle = '#ffb35c'; g.lineWidth = 2; g.beginPath();
    cum.forEach((v, i) => { const x = L + i * cw + cw / 2, y = h - B - (h - T - B) * v / Math.max(1, r.total) * .95; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    g.textAlign = 'left'; g.fillStyle = '#78b7ff'; g.fillText('new codes', L + 4, T + 12); g.fillStyle = '#ffb35c'; g.fillText('all codes so far: ' + r.total, L + 74, T + 12);
    g.fillStyle = 'rgba(255,255,255,.4)'; g.textAlign = 'right'; g.fillText(maxNew, L - 6, T + 12); g.fillText(0, L - 6, h - B);
  }
  function hist(o) {
    const z = sized($('#hist')); if (!z) return; const [g, w, h] = z, n = st.ints.length; g.clearRect(0, 0, w, h);
    const counts = new Array(n + 1).fill(0); o.at.forEach(a => counts[a]++); const mx = Math.max(1, ...counts), B = 20, cw = (w - 16) / (n + 1);
    g.font = '11px system-ui'; g.textAlign = 'center';
    for (let i = 0; i <= n; i++) { const bh = (h - B - 6) * counts[i] / mx; g.fillStyle = i === st.res.main.at ? '#ffb35c' : '#78b7ff'; g.fillRect(8 + i * cw + cw * .15, h - B - bh, cw * .7, bh); if (counts[i] || i % 2 === 0) { g.fillStyle = 'rgba(255,255,255,.5)'; g.fillText(i, 8 + i * cw + cw / 2, h - 6); } }
  }

  // ---------- the page ----------
  const pct = x => (Math.round(x * 10) / 10) + '%';
  function render() {
    st.ints = parse($('#src').value); const n = st.ints.length;
    $('#sInt').textContent = n;
    if (!n) { st.res = null; $('#sCodes').textContent = 0; $('#sSat').textContent = '–'; $('#sOne').textContent = 0; $('#verdict').innerHTML = 'Paste the codes from each interview, in the order you did them.'; return; }
    const r = st.res = analyse(), m = r.main, ones = [...r.freq.values()].filter(v => v === 1).length;
    $('#sCodes').textContent = r.total; $('#sOne').textContent = ones; $('#sSat').textContent = m.ok ? m.at + '+' + m.run : 'not yet';
    const v = $('#verdict'); v.classList.toggle('no', !m.ok);
    if (m.ok) v.innerHTML = `<b class="big">${m.at}+${m.run}</b>The first ${S.base} interviews gave ${m.baseN} codes. Interviews ${m.at + 1} and ${m.at + m.run > m.at + 1 ? 'to ' + (m.at + m.run) : ''} added ${m.runs[m.hit].add}, which is ${pct(m.runs[m.hit].pct)} of that base, at or under your ${S.thr}% line. So saturation was reached at interview ${m.at}, and the next ${m.run} confirmed it.`.replace(' and to ', ' to ');
    else if (m.reason === 'short') v.innerHTML = `<b class="big">Too few</b>This needs at least ${S.base + S.run} interviews: a base of ${S.base} and a run of ${S.run}.`;
    else { const last = m.runs[m.runs.length - 1]; v.innerHTML = `<b class="big">Not yet</b>No run of ${S.run} interviews came in at or under ${S.thr}% new codes. The last run, interviews ${last.from} to ${last.to}, added ${last.add} new, ${pct(last.pct)} of the ${m.baseN} base codes. More interviews would probably still bring new ideas.`; }
    $('#runs').innerHTML = m.runs.length ? '<table><tr><th>Run</th><th class="n">New codes</th><th class="n">Share of base</th></tr>' + m.runs.map((x, i) => `<tr class="${m.ok && i === m.hit ? 'hit' : ''}"><td>Interviews ${x.from} to ${x.to}</td><td class="n">${x.add}</td><td class="n">${pct(x.pct)}</td></tr>`).join('') + '</table>' : '';
    $('#grid').innerHTML = '<table><tr><th>Base</th><th>Run</th><th>Threshold</th><th class="n">Saturation</th></tr>' + r.grid.map(x => `<tr class="${x.b === S.base && x.r === S.run && x.t === S.thr ? 'hit' : ''}"><td>${x.b}</td><td>${x.r}</td><td>${x.t}%</td><td class="n">${x.a.ok ? x.a.at + '+' + x.a.run : x.a.reason === 'short' ? 'too few' : 'not yet'}</td></tr>`).join('') + '</table>';
    // order check
    let o = null;
    if (n >= S.base + S.run) {
      o = orderCheck(st.ints, S.base, S.run, S.thr, Math.min(S.shuffles, n > 60 ? 1000 : S.shuffles)); st.order = o; hist(o);
      const share = 100 * o.at.length / o.times;
      $('#orderOut').innerHTML = `<p class="dimp">In ${o.times.toLocaleString()} random orders, saturation was reached in ${pct(share)} of them${o.at.length ? `, most often by interview ${o.median} (eight in ten fell between ${o.p10} and ${o.p90})` : ''}. ${m.ok ? (o.median != null && m.at < o.p10 ? 'Your order reached it early, so the first interviews may have been unusually rich.' : o.median != null && m.at > o.p90 ? 'Your order reached it late, so the first interviews may have been unusually alike.' : 'Your order sits within the usual range, so the result does not hang on who came first.') : ''}</p>`;
    } else { $('#orderOut').innerHTML = ''; const z = sized($('#hist')); z && z[0].clearRect(0, 0, z[1], z[2]); }
    st.cite = m.ok ? `Thematic saturation was assessed with the base, run and new-information approach of Guest, Namey and Chen (2020). With a base of ${S.base} interviews (${m.baseN} codes), runs of ${S.run} and a new-information threshold of ${S.thr}%, saturation was reached at ${m.at}+${m.run} interviews: interviews ${m.at + 1} to ${m.at + m.run} added ${m.runs[m.hit].add} new codes (${pct(m.runs[m.hit].pct)} of the base). ${o ? `Across ${o.times.toLocaleString()} random reorderings of the ${n} interviews, saturation was reached in ${pct(100 * o.at.length / o.times)} of orders${o.median != null ? `, at a median of ${o.median} interviews` : ''}.` : ''}`
      : `Thematic saturation was assessed with the base, run and new-information approach of Guest, Namey and Chen (2020). With a base of ${S.base}, runs of ${S.run} and a ${S.thr}% threshold, saturation was not reached within ${n} interviews.`;
    $('#cite').innerHTML = esc(st.cite) + '<br><br><small>Guest, G., Namey, E., &amp; Chen, M. (2020). A simple method to assess and report thematic saturation in qualitative research. <i>PLoS ONE</i>, 15(5), e0232076.</small>';
    const codes = [...r.freq].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    $('#codes').innerHTML = `<p class="dimp">${r.total} codes. ${ones} came up in only one interview: check whether they are really new ideas or another name for one you already have.</p><table><tr><th>Code</th><th class="n">Interviews</th><th class="n">First in</th></tr>` + codes.map(([c, f]) => `<tr><td>${esc(c)}${f === 1 ? '<span class="one">once</span>' : ''}</td><td class="n">${f}</td><td class="n">${r.first.get(c) + 1}</td></tr>`).join('') + '</table>';
    chart();
  }
  function setView(v) { st.view = v; document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); ['in', 'out', 'codes'].forEach(k => $('#v' + k[0].toUpperCase() + k.slice(1)).classList.toggle('on', k === v)); if (v === 'out') setTimeout(() => { chart(); st.order && hist(st.order); }, 30); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm = 0; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { store.data.text = $('#src').value; persist(); render(); }, 400); });
  $('#btnRun').onclick = () => { render(); if (innerWidth < 900) setView('out'); };
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.csv,.tsv,.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); render(); toast(fs[0].name + ' opened.'); } catch (e) { toast(e.message); } };
  $('#btnCopy').onclick = async () => { if (!st.cite) return toast('Check saturation first.'); try { await navigator.clipboard.writeText(st.cite + '\n\nGuest, G., Namey, E., & Chen, M. (2020). A simple method to assess and report thematic saturation in qualitative research. PLoS ONE, 15(5), e0232076.'); toast('Copied.'); } catch (e) { toast('Could not copy here. Select the text instead.'); } };
  $('#btnCsv').onclick = () => {
    if (!st.res) return toast('Nothing to save yet.');
    const rows = [['interview', 'name', 'codes', 'new_codes', 'codes_so_far']]; let cum = 0;
    st.ints.forEach((it, i) => { cum += st.res.newPer[i]; rows.push([i + 1, it.name, it.codes.length, st.res.newPer[i], cum]); });
    Kit.download(new Blob([Files.csv(rows)], { type: 'text/csv' }), 'saturation-' + Kit.stamp() + '.csv');
  };
  $('#btnData').onclick = () => P.open('Your data', b => {
    P.note(b, 'Three ways to paste: one interview per line with codes after a colon; a table with interviews in rows and codes in columns marked 1 or 0; or two columns, interview and code, one code a row. Keep interviews in the order you did them.');
    P.note(b, 'Codes are matched ignoring capitals and extra spaces, so "Cost of travel" and "cost of travel" count as one. Merge near-duplicates in your codebook first.');
  });
  $('#btnSet').onclick = () => P.open('Saturate', b => {
    P.grp(b, 'The method');
    P.opts(b, 'Base', 'base', [[4, '4'], [5, '5'], [6, '6']], 'How many of the first interviews set the codes that later ones are measured against. Guest and colleagues found 4 enough.', render);
    P.opts(b, 'Run', 'run', [[2, '2'], [3, '3']], 'How many interviews in a row must bring little that is new. 3 is stricter.', render);
    P.opts(b, 'Threshold', 'thr', [[10, '10%'], [5, '5%'], [0, '0%']], 'How much new is "little": 5% of the base, or nothing at all.', render);
    P.grp(b, 'Order check');
    P.opts(b, 'Reshuffles', 'shuffles', [[1000, '1,000'], [5000, '5,000'], [20000, '20,000']], 'More is steadier but slower on big studies.', render);
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; render(); setView(innerWidth < 900 ? 'out' : 'in'); };
  addEventListener('resize', () => { chart(); st.order && hist(st.order); });
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.text) $('#src').value = store.data.text;
  setView('in'); render();
  window.__saturate = { parse, newCounts, assess, orderCheck, render, st, S };
})();
