/* Abbr: abbreviations in a text, whether and where each is spelled out, and a list for the front pages. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('abbr.v1', {});
  const SAMPLE = `Abstract
This study looks at how NGOs work with the Gram Panchayat (GP) in rural Bihar. Data from the NSSO were combined with interviews.

1. Introduction
Non-governmental organisations (NGOs) have grown in number since the 1990s. Under the Mahatma Gandhi National Rural Employment Guarantee Act (MGNREGA), the GP plans local works. The National Sample Survey Office (NSSO) collects data on household spending. We also use the PLFA.

2. Methods
Interviews were held with 40 GP members and 12 NGO staff. Self-help groups (SHGs) were present in every village. Later, Gram Panchayat (GP) records were checked against MGNREGA job cards. The ICDS appears once.`;
  const SKIP = new Set('I II III IV V VI VII VIII IX X XI XII OK AM PM USA UK UN AD BC CE BCE A'.split(' '));
  function find(text) {
    const res = new Map();
    const re = /\b([A-Z][A-Za-z0-9&]*[A-Z][A-Za-z0-9&]*|[A-Z]{2,})(s?)\b/g; let m;
    while ((m = re.exec(text))) {
      let ab = m[1]; if (/^[A-Z0-9&]{2,}s$/.test(ab)) ab = ab.slice(0, -1); if (SKIP.has(ab) || ab.length > 10 || /^[A-Z][a-z]+[A-Z][a-z]+/.test(ab) && !/[A-Z]{2}/.test(ab)) continue;
      if (!/[A-Z].*[A-Z]/.test(ab)) continue;
      if (text.slice(Math.max(0, m.index - 1), m.index) === '@' ) continue;
      let r = res.get(ab); if (!r) res.set(ab, r = { ab, uses: [], defs: [] });
      const before = text.slice(Math.max(0, m.index - 2), m.index), after = text.slice(m.index + m[0].length, m.index + m[0].length + 2);
      const inParen = before.endsWith('(') && after.startsWith(')');
      if (inParen) { const full = expandBefore(text, m.index - 1, ab); if (full) { r.defs.push({ at: m.index, full }); continue; } }
      const fwd = text.slice(m.index + m[0].length).match(/^\s*\(([^()]{3,90})\)/); if (fwd && initials(fwd[1], ab)) { r.defs.push({ at: m.index, full: fwd[1].trim() }); continue; }
      r.uses.push(m.index);
    }
    return [...res.values()];
  }
  // the words before "(ABC)" whose first letters spell ABC
  function expandBefore(text, parenAt, ab) {
    const words = text.slice(Math.max(0, parenAt - 160), parenAt).trim().split(/\s+/);
    for (let n = 1; n <= Math.min(words.length, ab.length + 5); n++) { const cand = words.slice(-n).join(' '); if (initials(cand, ab)) return cand.replace(/^[^A-Za-z]+/, ''); }
    return null;
  }
  function initials(phrase, ab) {
    const want = ab.replace(/s$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const ws = phrase.split(/[\s-]+/).filter(Boolean), big = ws.filter(w => !/^(of|and|for|the|in|on|to|de|la|&)$/i.test(w));
    const a = big.map(w => w[0].toUpperCase()).join(''), b = ws.map(w => w[0].toUpperCase()).join('');
    if (a === want || b === want) return true;
    // letters of the abbreviation appear in order at word starts or inside words (NSSO = National Sample Survey Office)
    let i = 0; const s = phrase.toUpperCase(); for (const ch of s) { if (ch === want[i]) i++; if (i === want.length) break; }
    return i === want.length && ws[0][0].toUpperCase() === want[0] && big.length >= Math.ceil(want.length / 2);
  }
  let last = [];
  function run() {
    const t = $('#src').value; store.data.text = t; store.save();
    if (!t.trim()) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste a text to check.</p>'; return; }
    const all = last = find(t).filter(r => r.uses.length + r.defs.length > 0).sort((a, b) => a.ab.localeCompare(b.ab));
    const line = p => t.slice(0, p).split('\n').length;
    const issues = [], ok = [];
    for (const r of all) {
      const first = Math.min(...r.uses, ...r.defs.map(d => d.at)), def = r.defs[0];
      const notes = [];
      if (!def) notes.push(`<span class="bad">never spelled out</span>`);
      else if (r.uses.length && r.uses[0] < def.at) notes.push(`<span class="warn">first used on line ${line(r.uses[0])}, spelled out later on line ${line(def.at)}</span>`);
      if (r.defs.length > 1) notes.push(`<span class="warn">spelled out ${r.defs.length} times (lines ${r.defs.map(d => line(d.at)).join(', ')})</span>`);
      if (r.uses.length + r.defs.length === 1) notes.push(`<span class="warn">used only once: the full words may read better</span>`);
      if (def && r.uses.length === 0 && r.defs.length === 1) notes.length = 0, notes.push(`<span class="warn">spelled out but never used again</span>`);
      const row = `<div class="ab"><b>${esc(r.ab)}</b> ${def ? esc(def.full) : ''}<small>${r.uses.length + r.defs.length} uses · first on line ${line(first)}${notes.length ? ' · ' + notes.join(' · ') : ''}</small></div>`;
      (notes.length ? issues : ok).push(row);
    }
    $('#out').innerHTML = `<h4>${issues.length} to look at</h4>${issues.join('') || '<p class="ok">Nothing to fix.</p>'}<h4>${ok.length} fine</h4>${ok.join('')}`;
  }
  $('#btnRun').onclick = run;
  let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 500); });
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); run(); } catch (e) { toast(e.message); } };
  $('#btnList').onclick = async () => {
    const rows = last.filter(r => r.defs.length).map(r => `${r.ab}\t${r.defs[0].full}`); if (!rows.length) return toast('No spelled-out abbreviations yet.');
    try { await navigator.clipboard.writeText(rows.join('\n')); toast(`Copied ${rows.length}, one a line with a tab between, so it pastes as a table.`); } catch (e) { toast('Could not copy here.'); }
  };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; run(); };
  $('#btnSet').onclick = () => toast('Roman numerals, AM and PM, and words in all capitals inside email addresses are skipped.', 5000);
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  run();
  window.__abbr = { find, initials };
})();
