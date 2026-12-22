/* Xref: figure, table, map and box numbering and mentions. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('xref.v1', {});
  const SAMPLE = `Results

Most households travel by bus (Figure 1). Costs differ by district, as Table 2 shows, and Table 1 gives the sample.

Table 1: Sample by district
Table 2: Monthly travel cost
Figure 1. Main way to travel
Figure 3. Travel time by income

The map of routes (Map 1) shows gaps in the east. Income and time are related (see Figure 3). Women travel less at night (Figure 4).

Figure 2: Trips by hour
Box 1. Two voices from Saran`;
  const KINDS = [['Figure', /\b(?:fig(?:ure)?s?\.?)/i], ['Table', /\btables?/i], ['Map', /\bmaps?/i], ['Box', /\bbox(?:es)?/i], ['Chart', /\bcharts?/i], ['Graph', /\bgraphs?/i], ['Plate', /\bplates?/i], ['Annexure', /\bannex(?:ure)?s?/i], ['Appendix', /\bappendi(?:x|ces)/i]];
  const ID = '([A-Z]?\\d+(?:\\.\\d+)?[a-z]?|[A-Z])';
  const PL = { Box: 'Boxes', Appendix: 'Appendices' };
  function kindOf(w) { for (const [k, re] of KINDS) if (re.test(w)) return k; return null; }
  function scan(text) {
    const caps = [], refs = []; const lines = text.split('\n'); let pos = 0;
    lines.forEach((ln, li) => {
      const m = ln.match(new RegExp('^\\s*(fig(?:ure)?\\.?|table|map|box|chart|graph|plate|annex(?:ure)?|appendix)\\s+' + ID + '\\s*[:.\\-–—|]', 'i'));
      if (m && !/^[a-z]/.test(m[2])) caps.push({ kind: kindOf(m[1]), id: m[2], line: li + 1, pos: pos + ln.indexOf(m[0]) });
      const re = new RegExp('\\b(fig(?:ure)?s?\\.?|tables?|maps?|box(?:es)?|charts?|graphs?|plates?|annex(?:ure)?s?|appendi(?:x|ces))\\s+' + ID + '((?:\\s*(?:,|and|&|–|-|to)\\s*' + ID + ')*)', 'gi'); let r;
      while ((r = re.exec(ln))) {
        if (m && r.index <= ln.indexOf(m[1]) + 1) continue;
        if (/^[a-z]/.test(r[2])) continue;
        const kind = kindOf(r[1]), ids = [r[2]];
        const rest = r[3] || ''; const range = rest.match(/^\s*(?:–|-|to)\s*(\d+)/);
        if (range && /^\d+$/.test(r[2])) { for (let k = +r[2] + 1; k <= +range[1] && k - r[2] < 50; k++) ids.push(String(k)); }
        else (rest.match(new RegExp(ID, 'g')) || []).filter(x => !/^[a-z]/.test(x)).forEach(x => ids.push(x));
        ids.forEach(id => refs.push({ kind, id, line: li + 1, pos: pos + r.index }));
      }
      pos += ln.length + 1;
    });
    return { caps, refs };
  }
  const nkey = id => { const m = String(id).match(/^(\d+)(?:\.(\d+))?/); return m ? +m[1] * 1000 + +(m[2] || 0) : String(id).charCodeAt(0); };
  function run() {
    const t = $('#src').value; store.data.text = t; store.save();
    if (!t.trim()) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste a text to check.</p>'; return; }
    const { caps, refs } = scan(t); const out = [];
    const kinds = [...new Set(caps.map(c => c.kind).concat(refs.map(r => r.kind)))];
    for (const k of kinds) {
      const cs = caps.filter(c => c.kind === k), rs = refs.filter(r => r.kind === k), issues = [];
      const ids = cs.map(c => c.id);
      [...new Set(ids)].forEach(id => { const n = cs.filter(c => c.id === id); if (n.length > 1) issues.push(`${k} ${id} has ${n.length} captions (lines ${n.map(c => c.line).join(' and ')}).`); });
      const nums = [...new Set(ids.filter(x => /^\d+$/.test(x)).map(Number))].sort((a, b) => a - b);
      for (let n = 1; n <= (nums[nums.length - 1] || 0); n++) if (!nums.includes(n)) issues.push(`No caption for ${k} ${n}: the numbers skip it.`);
      for (let i = 1; i < cs.length; i++) if (/^\d+$/.test(cs[i].id) && /^\d+$/.test(cs[i - 1].id) && +cs[i].id < +cs[i - 1].id) issues.push(`The caption for ${k} ${cs[i].id} (line ${cs[i].line}) comes after ${k} ${cs[i - 1].id}.`);
      cs.forEach(c => { if (!rs.some(r => r.id === c.id)) issues.push(`${k} ${c.id} (line ${c.line}) is never mentioned in the text.`); });
      [...new Set(rs.map(r => r.id))].forEach(id => { if (!ids.includes(id)) issues.push(`${k} ${id} is mentioned (line ${rs.find(r => r.id === id).line}) but has no caption.`); });
      const firsts = [...new Set(rs.slice().sort((a, b) => a.pos - b.pos).map(r => r.id))].filter(id => ids.includes(id));
      for (let i = 1; i < firsts.length; i++) if (nkey(firsts[i]) < nkey(firsts[i - 1])) { issues.push(`${k} ${firsts[i]} is first mentioned after ${k} ${firsts[i - 1]}. Numbers usually follow the order of first mention.`); break; }
      out.push(`<h4>${PL[k] || k + 's'} · ${cs.length} caption${cs.length === 1 ? '' : 's'}, ${rs.length} mention${rs.length === 1 ? '' : 's'}</h4>` + (issues.length ? issues.map(s => `<div class="it">${esc(s)}</div>`).join('') : '<div class="it ok">All in order.</div>'));
    }
    $('#out').innerHTML = out.join('') || '<p style="color:var(--dim)">No figures, tables, maps or boxes found. Captions are read from lines that start like "Table 2:" or "Figure 3."</p>';
  }
  $('#btnRun').onclick = run;
  let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 500); });
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); run(); } catch (e) { toast(e.message); } };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; run(); };
  $('#btnSet').onclick = () => toast('Captions are lines that start like "Table 2:", "Figure 3." or "Map 1 –". Everything else counts as a mention.', 5000);
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  run();
  window.__xref = { scan };
})();
