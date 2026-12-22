/* Lakh: convert amounts between the Indian (lakh, crore) and international (million, billion) ways of writing them. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('lakh.v1', { to: 'intl', style: 'words' }), S = store.set;
  const SAMPLE = 'The scheme reached 12,34,567 households in 2023, up from 9.8 lakh the year before. Its budget rose from Rs 450 crore to Rs 1,200 crore, while the state added ₹2.5 crore for training. About 2.4 million people live in the district.';
  const UNIT = { lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, 'लाख': 1e5, crore: 1e7, crores: 1e7, cr: 1e7, 'करोड़': 1e7, 'करोड़': 1e7, thousand: 1e3, million: 1e6, millions: 1e6, mn: 1e6, billion: 1e9, billions: 1e9, bn: 1e9, trillion: 1e12, 'हज़ार': 1e3, 'हजार': 1e3 };
  const RE = /((?:₹|Rs\.?|INR|\$)\s?)?(\d{1,3}(?:,\d{2})+,\d{3}|\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(\s*(?:lakhs?|lacs?|crores?|cr\b|thousand|millions?|mn\b|billions?|bn\b|trillion|लाख|करो[ड़ड़]|ह[ज़ज]ार))?/gi;
  const trim = x => { if (x >= 1000) return Math.round(x).toLocaleString('en-US'); const s = x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0); return s.includes('.') ? s.replace(/\.?0+$/, '') : s; };
  const groupIntl = n => Math.round(n).toLocaleString('en-US');
  const groupInd = n => Math.round(n).toLocaleString('en-IN');
  function render(v, to, style) {
    if (to === 'intl') {
      if (style === 'words' && v >= 1e6) { for (const [u, d] of [['trillion', 1e12], ['billion', 1e9], ['million', 1e6]]) if (v >= d) return trim(v / d) + ' ' + u; }
      return groupIntl(v) + (v % 1 && v < 1e5 ? '' : '');
    }
    if (style === 'words' && v >= 1e5) { if (v >= 1e7) return trim(v / 1e7) + ' crore'; return trim(v / 1e5) + ' lakh'; }
    return groupInd(v);
  }
  function convert(text) {
    const to = $('#to').value, changes = [];
    const out = text.replace(RE, (m, cur, num, unit, off) => {
      const raw = num.replace(/,/g, ''), n = parseFloat(raw); if (!isFinite(n)) return m;
      const u = unit ? unit.trim().toLowerCase() : '', mult = u ? (UNIT[u] || UNIT[unit.trim()] || 1) : 1;
      const indianGroup = /^\d{1,2}(,\d{2})+,\d{3}$/.test(num), intlGroup = /^\d{1,3}(,\d{3})+$/.test(num) && !indianGroup;
      const isIndUnit = mult === 1e5 || mult === 1e7, isIntlUnit = mult === 1e6 || mult === 1e9 || mult === 1e12;
      // only change amounts written the other way, and leave years and small plain numbers alone
      if (unit ? (to === 'intl' ? !isIndUnit : !isIntlUnit) : (to === 'intl' ? !indianGroup : !intlGroup)) return m;
      // words stay words and digits stay digits, so nothing is rounded away
      const v = n * mult, rep = (cur || '') + render(v, to, unit ? 'words' : 'digits');
      changes.push([m.trim(), rep]); return `\u0001${rep}\u0002`;
    });
    return { out, changes };
  }
  let lastPlain = '';
  function run() {
    S.to = $('#to').value; store.data.text = $('#src').value; store.save();
    const t = $('#src').value.trim(); if (!t) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste text with amounts.</p>'; return; }
    if (/^[\d.,\s₹]+$/.test(t)) { // one number: show both ways
      const v = parseFloat(t.replace(/[^\d.]/g, '')); lastPlain = '';
      $('#out').innerHTML = `<div class="one">International: <b>${groupIntl(v)}</b> · ${v >= 1e6 ? render(v, 'intl', 'words') : groupIntl(v)}<br>Indian: <b>${groupInd(v)}</b> · ${v >= 1e5 ? render(v, 'ind', 'words') : groupInd(v)}</div>`; return;
    }
    const r = convert($('#src').value); lastPlain = r.out.replace(/[\u0001\u0002]/g, '');
    $('#out').innerHTML = `<h4>${r.changes.length} change${r.changes.length === 1 ? '' : 's'}</h4><div class="res">${esc(r.out).replace(/\u0001/g, '<mark>').replace(/\u0002/g, '</mark>')}</div>` + (r.changes.length ? `<h4>Check them</h4>` + r.changes.map(([a, b]) => `<div>${esc(a)} → <b>${esc(b)}</b></div>`).join('') : '');
  }
  $('#src').addEventListener('input', run); $('#to').onchange = run;
  $('#btnCopy').onclick = async () => { if (!lastPlain) return toast('Nothing to copy yet.'); try { await navigator.clipboard.writeText(lastPlain); toast('Copied.'); } catch (e) { toast('Could not copy here.'); } };
  $('#btnSample').onclick = () => { $('#src').value = SAMPLE; run(); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; run(); };
  $('#btnSet').onclick = () => toast('1 lakh = 100,000. 1 crore = 10 million. Years and small numbers are left alone.', 5000);
  $('#to').value = S.to; if (store.data.text) $('#src').value = store.data.text;
  if (store.data.seen) $('#start').hidden = true;
  run();
  window.__lakh = { convert, render };
})();
