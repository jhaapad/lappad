/* Hissa: split a shared fare by the stretch each person rode. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('hissa.v1', {}), S = store.set;
  let people = store.data.people || [{ n: 'Asha', at: 0, off: 2 }, { n: 'Ravi', at: 0, off: 5 }, { n: 'Meena', at: 0, off: 8 }, { n: 'You', at: 0, off: 8 }];
  const unit = () => ({ km: 'km', min: 'min', stop: 'stop' })[$('#by').value];
  function rows() {
    const by = $('#by').value;
    $('#rows').innerHTML = `<div class="pr" style="color:var(--dim);font-size:12px"><span>Who</span><span class="pick">Got in at</span><span>Got off at (${by === 'stop' ? 'stop no.' : unit()})</span><span></span></div>` + people.map((p, i) => `<div class="pr"><input class="f" data-i="${i}" data-k="n" value="${esc(p.n)}"><input class="f pick" data-i="${i}" data-k="at" type="number" inputmode="decimal" value="${p.at}"><input class="f" data-i="${i}" data-k="off" type="number" inputmode="decimal" value="${p.off}"><button class="x" data-x="${i}" aria-label="Remove">×</button></div>`).join('');
    $('#rows').querySelectorAll('input').forEach(e => e.oninput = () => { const p = people[+e.dataset.i]; p[e.dataset.k] = e.dataset.k === 'n' ? e.value : +e.value; calc(); });
    $('#rows').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { people.splice(+b.dataset.x, 1); rows(); calc(); });
  }
  function split(fare, ps) {
    const pts = [...new Set(ps.flatMap(p => [+p.at || 0, +p.off || 0]))].sort((a, b) => a - b);
    const start = pts[0], end = pts[pts.length - 1], span = end - start; if (!(span > 0)) return null;
    const owe = ps.map(() => 0), legs = [];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], cost = fare * (b - a) / span;
      const in_ = ps.map((p, i) => (+p.at || 0) <= a && (+p.off || 0) >= b ? i : -1).filter(i => i >= 0);
      if (!in_.length) continue; in_.forEach(i => owe[i] += cost / in_.length); legs.push({ a, b, cost, n: in_.length });
    }
    // whole rupees that still add up to the fare
    const fl = owe.map(Math.floor); let left = Math.round(fare) - fl.reduce((s, x) => s + x, 0);
    owe.map((x, i) => [x - Math.floor(x), i]).sort((p, q) => q[0] - p[0]).forEach(([, i]) => { if (left > 0) { fl[i]++; left--; } });
    return { owe: fl, exact: owe, legs };
  }
  let last = null;
  function calc() {
    store.data.people = people; store.save();
    const fare = +$('#fare').value; if (!(fare > 0) || people.length < 1) { $('#out').innerHTML = ''; return; }
    const r = last = split(fare, people); if (!r) { $('#out').innerHTML = '<p class="warn">Put in where each person got off.</p>'; return; }
    const eq = fare / people.length;
    $('#out').innerHTML = `<h4>Shares</h4>` + people.map((p, i) => `<div class="share"><span>${esc(p.n || 'Person ' + (i + 1))}</span><b>₹${r.owe[i]}</b></div>`).join('') +
      `<p class="legs">An equal split would be ₹${Math.round(eq)} each.</p><h4>Stretch by stretch</h4>` + r.legs.map(l => `<div class="legs">${l.a} to ${l.b} ${unit()}: ₹${l.cost.toFixed(0)} shared by ${l.n}, so ₹${(l.cost / l.n).toFixed(1)} each</div>`).join('');
  }
  $('#fare').oninput = calc; $('#by').onchange = () => { rows(); calc(); };
  $('#btnAdd').onclick = () => { const end = Math.max(0, ...people.map(p => +p.off || 0)); people.push({ n: 'Person ' + (people.length + 1), at: 0, off: end }); rows(); calc(); };
  $('#btnPick').onclick = () => { document.body.classList.toggle('picks'); toast(document.body.classList.contains('picks') ? 'Put in where each person got in; 0 means at the start.' : 'Everyone got in at the start.'); };
  $('#btnCopy').onclick = async () => {
    if (!last) return; const s = `Fare ₹${$('#fare').value}, split by how far each of us rode: ` + people.map((p, i) => `${p.n} ₹${last.owe[i]}`).join(', ') + '.';
    try { await navigator.clipboard.writeText(s); toast('Copied.'); } catch (e) { toast(s, 6000); }
  };
  $('#btnReset').onclick = () => { people = [{ n: 'Person 1', at: 0, off: 0 }, { n: 'Person 2', at: 0, off: 0 }]; rows(); calc(); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; people = [{ n: 'Asha', at: 0, off: 2 }, { n: 'Ravi', at: 0, off: 5 }, { n: 'Meena', at: 0, off: 8 }, { n: 'You', at: 0, off: 8 }]; $('#fare').value = 240; rows(); calc(); };
  $('#btnSet').onclick = () => toast('Hissa means share. Nothing here is saved anywhere but this phone.');
  if (store.data.seen) $('#start').hidden = true;
  rows(); calc();
  window.__hissa = { split };
})();
