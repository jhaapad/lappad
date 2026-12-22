/* Limits: word counts by section, against a journal's limits. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('limits.v1', { lim: 8000, abs: 250, refs: true, caps: false }), S = store.set;
  const HEAD = /^(?:\d+(?:\.\d+)*\.?\s+)?(abstract|summary|introduction|background|literature review|review of literature|theory|theoretical framework|conceptual framework|context|study area|data|data and methods|methods?|methodology|materials and methods|research design|findings|results|analysis|discussion|results and discussion|conclusions?|concluding remarks|implications|limitations|policy implications|acknowledg(?:e)?ments?|funding|notes|endnotes|references|bibliography|works cited|appendix.*|annexure.*)\s*$/i;
  const REFS = /^(references|bibliography|works cited)$/i, SKIPS = /^(acknowledg|funding|notes|endnotes|appendix|annexure)/i;
  const words = s => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu) || []).length;
  function sections(t) {
    const out = [{ name: 'Before the first heading', text: '' }];
    t.split('\n').forEach(l => {
      const s = l.trim(); const m = s.match(HEAD);
      const numbered = /^\d+(\.\d+)*\.?\s+[A-Z\u0900-\u097F][^.!?]{2,70}$/.test(s) && words(s) <= 9;
      if (m || numbered) out.push({ name: s.replace(/^\d+(\.\d+)*\.?\s+/, ''), text: '', base: m ? m[1].toLowerCase() : 'other' });
      else out[out.length - 1].text += l + '\n';
    });
    return out.filter(s => s.text.trim() || s.base);
  }
  function run() {
    S.lim = +$('#lim').value; S.abs = +$('#abs').value; S.refs = $('#refs').checked; S.caps = $('#caps').checked; store.data.text = $('#src').value; store.save();
    const t = $('#src').value; if (!t.trim()) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste a paper to count.</p>'; return; }
    const secs = sections(t); let afterRefs = false;
    secs.forEach(s => {
      if (s.base && REFS.test(s.base)) afterRefs = true;
      let body = s.text; if (S.caps) body = body.split('\n').filter(l => !/^\s*(table|figure|fig\.|map|box|source|note)\s*[\d:.]/i.test(l) && !(l.split('\t').length > 2)).join('\n');
      s.n = words(body); s.counted = !(S.refs && (afterRefs && (REFS.test(s.base || '') || s.base === 'other' || SKIPS.test(s.base || ''))));
      if (s.base && SKIPS.test(s.base) && S.refs) s.counted = false;
      s.abs = /^(abstract|summary)$/i.test(s.base || '');
    });
    const counted = secs.filter(s => s.counted), total = counted.reduce((a, s) => a + s.n, 0), all = secs.reduce((a, s) => a + s.n, 0), body = counted.filter(s => !s.abs);
    const abs = secs.find(s => s.abs), over = total - S.lim;
    const rows = secs.map(s => { const cut = over > 0 && s.counted && !s.abs ? Math.round(over * s.n / body.reduce((a, b) => a + b.n, 0)) : 0; return `<div class="row"><span>${esc(s.name)}${s.counted ? '' : ' <small style="color:var(--dim)">(not counted)</small>'}<div class="bar" style="width:${Math.max(1, 100 * s.n / Math.max(1, all))}%;${s.counted ? '' : 'opacity:.25'}"></div></span><span>${s.n}</span><span>${s.counted && total ? Math.round(100 * s.n / total) + '%' : ''}</span><span class="${cut ? 'bad' : ''}">${cut ? '−' + cut : ''}</span></div>`; }).join('');
    $('#out').innerHTML = `<p class="big ${over > 0 ? 'bad' : 'ok'}">${total.toLocaleString()} <small style="font-size:15px;font-weight:500;color:var(--dim)">of ${S.lim.toLocaleString()} words${over > 0 ? `, ${over.toLocaleString()} over` : `, ${(-over).toLocaleString()} to spare`}</small></p>` +
      (abs ? `<p class="${abs.n > S.abs ? 'bad' : 'ok'}">Abstract: ${abs.n} of ${S.abs} words${abs.n > S.abs ? `, ${abs.n - S.abs} over` : ''}.</p>` : '<p style="color:var(--dim)">No abstract heading found.</p>') +
      `<div class="row" style="color:var(--dim);font-size:12px"><span>Section</span><span>words</span><span>share</span><span>${over > 0 ? 'cut' : ''}</span></div>${rows}` +
      `<p style="color:var(--dim);font-size:13px">With everything counted: ${all.toLocaleString()} words. Headings themselves are not counted. Check your journal's rule on what counts.</p>`;
  }
  ['lim', 'abs'].forEach(id => $('#' + id).oninput = run); ['refs', 'caps'].forEach(id => $('#' + id).onchange = run);
  let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 400); });
  $('#btnRun').onclick = run;
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); run(); } catch (e) { toast(e.message); } };
  const lorem = n => Array.from({ length: n }, (_, i) => ['the', 'study', 'women', 'bus', 'city', 'travel', 'data', 'shows', 'that', 'free', 'fares', 'changed', 'daily', 'trips'][i % 14]).join(' ') + '.';
  const SAMPLE = `Title of the paper\n\nAbstract\n${lorem(268)}\n\n1. Introduction\n${lorem(1450)}\n\n2. Literature review\n${lorem(2100)}\n\n3. Methods\n${lorem(1300)}\n\nTable 1: Sample by district\n\n4. Findings\n${lorem(2600)}\n\n5. Discussion\n${lorem(1200)}\n\n6. Conclusion\n${lorem(500)}\n\nReferences\n${lorem(1800)}`;
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; run(); };
  $('#btnSet').onclick = () => toast('Headings are found by their usual names (Introduction, Methods…) or by numbers like "3. Findings".', 5000);
  $('#lim').value = S.lim; $('#abs').value = S.abs; $('#refs').checked = S.refs; $('#caps').checked = S.caps;
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  run();
  window.__limits = { sections };
})();
