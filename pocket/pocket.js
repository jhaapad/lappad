/* Pocket: an interview guide laid out as cut-out cards. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('pocket.v1', { per: '4' }), S = store.set;
  const SAMPLE = `# Opening
Can you tell me a little about yourself and your family?
How long have you lived in this area?
- What brought you here?

# Daily travel
Walk me through a usual weekday, from the time you leave home.
How do you usually get to work?
- Why that way and not another?
- How long does it take?
What do you spend on travel in a week?
- Has that changed since the bus became free?

# Safety
Are there times or places you avoid when travelling?
- What would make you feel safer?
Has anything happened to you, or someone you know, on the way?
- Did you tell anyone? What happened then?

# Closing
Is there anything I didn't ask that you think matters?
Who else should I talk to?`;
  function parse(t) {
    const secs = []; let cur = null, n = 0;
    t.split('\n').forEach(raw => {
      const l = raw.trim(); if (!l) return;
      if (/^#+\s*/.test(l) || (/:$/.test(l) && l.length < 60)) { cur = { title: l.replace(/^#+\s*/, '').replace(/:$/, ''), items: [] }; secs.push(cur); return; }
      if (!cur) { cur = { title: '', items: [] }; secs.push(cur); }
      if (/^[-*•–]\s*/.test(l) || /^\s{2,}/.test(raw)) cur.items.push({ probe: true, t: l.replace(/^[-*•–]\s*/, '') });
      else cur.items.push({ probe: false, t: l.replace(/^\d+[.)]\s*/, ''), n: ++n });
    });
    return secs;
  }
  // how many lines fit on a card, roughly
  const CAP = { 4: 17, 8: 11, 2: 24 };
  function cards(secs, per) {
    const out = [], cap = CAP[per];
    secs.forEach(s => {
      let card = null, used = 0, part = 1;
      const open = () => { card = { title: s.title + (part > 1 ? ' (continued)' : ''), items: [] }; out.push(card); used = 2; part++; };
      open();
      s.items.forEach(it => { const lines = Math.ceil(it.t.length / (per == 8 ? 38 : per == 2 ? 70 : 46)) + (it.probe ? 0 : 0.3); if (used + lines > cap && card.items.length) open(); card.items.push(it); used += lines; });
    });
    return out;
  }
  function render() {
    S.per = $('#per').value; store.data.text = $('#src').value; store.data.title = $('#title').value; store.save();
    const per = +S.per, cs = cards(parse($('#src').value), per), title = $('#title').value.trim(), sheets = [];
    for (let i = 0; i < cs.length; i += per) sheets.push(cs.slice(i, i + per));
    $('#sheets').innerHTML = sheets.map(sh => `<div class="sheet p${per}">${sh.map((c, k) => `<div class="pc"><div class="top"><span>${esc(title)}</span><span>${cs.indexOf(c) + 1} / ${cs.length}</span></div>${c.title ? `<h3>${esc(c.title)}</h3>` : ''}${c.items.map(it => it.probe ? `<p class="pr">${esc(it.t)}</p>` : `<p class="q"><b>${it.n}</b>${esc(it.t)}</p>`).join('')}</div>`).join('')}${'<div class="pc" style="border-color:#eee"></div>'.repeat(per - sh.length)}</div>`).join('');
    fit();
  }
  function fit() { const w = Math.min(1, ($('.stage').clientWidth - 24) / (210 * 3.78)); document.querySelectorAll('.sheet').forEach(s => { s.style.transform = `scale(${w})`; s.style.marginBottom = `${-(297 * 3.78) * (1 - w)}px`; }); }
  addEventListener('resize', fit);
  $('#per').onchange = render; $('#title').oninput = render; let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(render, 300); });
  $('#btnPrint').onclick = () => { if (!$('#src').value.trim()) return toast('Paste a guide first.'); window.print(); };
  $('#btnSample').onclick = () => { $('#src').value = SAMPLE; $('#title').value = 'Women and the free bus'; render(); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#btnSample').click(); };
  $('#btnSet').onclick = () => toast('In the print window pick A4, no margins or "Default", and 100% scale, then cut along the dashed lines.', 6000);
  $('#per').value = S.per; if (store.data.text) $('#src').value = store.data.text; if (store.data.title) $('#title').value = store.data.title;
  if (store.data.seen) $('#start').hidden = true;
  render();
  window.__pocket = { parse, cards };
})();
