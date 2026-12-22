/* Diverge: diverging stacked bars for Likert-type survey answers. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('diverge.v1', { sort: 'pos', mid: 'split', pal: 'rb' }), S = store.set;
  const SCALES = [
    ['strongly disagree', 'disagree', 'neither agree nor disagree|neutral|neither|undecided|not sure', 'agree', 'strongly agree'],
    ['very dissatisfied', 'dissatisfied', 'neither satisfied nor dissatisfied|neutral|neither', 'satisfied', 'very satisfied'],
    ['never', 'rarely', 'sometimes', 'often', 'always'],
    ['very poor', 'poor', 'fair|average', 'good', 'very good|excellent'],
    ['very unlikely', 'unlikely', 'neither likely nor unlikely|neutral|not sure', 'likely', 'very likely'],
    ['not at all important', 'slightly important', 'moderately important', 'very important', 'extremely important'],
    ['पूरी तरह असहमत|बिल्कुल असहमत', 'असहमत', 'न सहमत न असहमत|तटस्थ|पता नहीं', 'सहमत', 'पूरी तरह सहमत|बिल्कुल सहमत'],
  ];
  function csv(t) {
    const rows = []; let row = [], f = '', q = false; const sep = (t.split('\n')[0].match(/\t/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
    for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; } else if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
    if (f || row.length) { row.push(f); rows.push(row); } return rows.filter(r => r.some(x => x.trim()));
  }
  const norm = s => s.trim().toLowerCase().replace(/\s+/g, ' ');
  function levelOf(v, scale) { const n = norm(v); for (let i = 0; i < scale.length; i++) if (scale[i].split('|').some(x => x === n)) return i; return -1; }
  function analyse(text) {
    const rows = csv(text); if (rows.length < 2) return null;
    const head = rows[0], body = rows.slice(1), items = [];
    head.forEach((h, c) => {
      const vals = body.map(r => (r[c] || '').trim()).filter(Boolean); if (vals.length < 2) return;
      // a numbered scale
      if (vals.every(v => /^\d+$/.test(v))) { const mx = Math.max(...vals.map(Number)), mn = Math.min(...vals.map(Number)); if (mx <= 7 && mn >= 1 && mx >= 3) { const k = Math.max(mx, 5) === 7 ? 7 : mx <= 5 ? 5 : mx; const counts = Array(k).fill(0); vals.forEach(v => counts[+v - 1]++); items.push({ q: h, labels: Array.from({ length: k }, (_, i) => String(i + 1)), counts, n: vals.length }); } return; }
      let best = null, bestHit = 0; for (const sc of SCALES) { const hit = vals.filter(v => levelOf(v, sc) >= 0).length; if (hit > bestHit) { bestHit = hit; best = sc; } }
      if (!best || bestHit < vals.length * 0.8) return;
      const counts = Array(best.length).fill(0); vals.forEach(v => { const l = levelOf(v, best); if (l >= 0) counts[l]++; });
      items.push({ q: h, labels: best.map(s => s.split('|')[0].replace(/^./, c => c.toUpperCase())), counts, n: counts.reduce((a, b) => a + b, 0), skipped: vals.length - bestHit });
    });
    return items;
  }
  const PAL = { rb: ['#b2182b', '#ef8a62', '#d9d9d9', '#67a9cf', '#2166ac'], og: ['#d95f02', '#fdb863', '#d9d9d9', '#a6dba0', '#1b7837'], grey: ['#252525', '#737373', '#d9d9d9', '#bdbdbd', '#525252'] };
  function colours(k) { const p = PAL[S.pal]; if (k === 5) return p; if (k === 3) return [p[1], p[2], p[3]]; if (k === 4) return [p[0], p[1], p[3], p[4]]; if (k === 7) return [p[0], p[0] + 'cc', p[1], p[2], p[3], p[4] + 'cc', p[4]]; return Array.from({ length: k }, (_, i) => i < k / 2 - 0.5 ? p[0] : i > k / 2 - 0.5 ? p[4] : p[2]); }
  let items = [];
  function draw() {
    S.sort = $('#sort').value; S.mid = $('#mid').value; S.pal = $('#pal').value; store.data.text = $('#src').value; store.save();
    items = analyse($('#src').value) || [];
    const cv = $('#cv'), x = cv.getContext('2d');
    if (!items.length) { cv.style.display = 'none'; $('#out').innerHTML = '<p style="color:var(--dim)">No agree-disagree style columns found yet. The first row should be the questions.</p>'; return; }
    cv.style.display = 'block';
    const k = items[0].labels.length, its = items.filter(i => i.labels.length === k), mid = k % 2 ? (k - 1) / 2 : -1;
    const share = it => it.counts.map(c => c / it.n);
    const pos = it => share(it).reduce((a, v, i) => a + (i > mid && (mid >= 0 || i >= k / 2) ? v : 0), 0), neg = it => share(it).reduce((a, v, i) => a + (i < (mid >= 0 ? mid : k / 2) ? v : 0), 0);
    if (S.sort === 'pos') its.sort((a, b) => pos(b) - pos(a)); else if (S.sort === 'neg') its.sort((a, b) => neg(b) - neg(a));
    const W = 1200, rowH = 46, top = 70, labW = 330, side = S.mid === 'side' && mid >= 0, plotW = W - labW - 40 - (side ? 120 : 0), H = top + its.length * rowH + 30;
    cv.width = W; cv.height = H; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const col = colours(k), cx = labW + plotW / 2, sc = plotW / 2 / Math.max(0.5, ...its.map(it => Math.max(neg(it) + (side ? 0 : share(it)[mid] / 2 || 0), pos(it) + (side ? 0 : share(it)[mid] / 2 || 0))));
    x.font = '15px system-ui, sans-serif'; x.textBaseline = 'middle';
    // legend
    let lx = labW; its[0].labels.forEach((l, i) => { x.fillStyle = col[i]; x.fillRect(lx, 18, 16, 16); x.fillStyle = '#222'; x.fillText(l, lx + 22, 26); lx += x.measureText(l).width + 46; });
    its.forEach((it, r) => {
      const y = top + r * rowH, sh = share(it);
      x.fillStyle = '#222'; x.textAlign = 'right'; let q = it.q; while (x.measureText(q).width > labW - 20 && q.length > 4) q = q.slice(0, -2); if (q !== it.q) q += '…'; x.fillText(q, labW - 14, y + rowH / 2);
      x.textAlign = 'center';
      // left of centre: negatives outward from centre, then half of neutral
      let left = cx - (mid >= 0 && !side ? sh[mid] / 2 * sc : 0);
      for (let i = (mid >= 0 ? mid : k / 2) - 1; i >= 0; i--) { const w = sh[i] * sc; left -= w; bar(x, left, y + 8, w, rowH - 16, col[i], sh[i]); }
      let right = cx + (mid >= 0 && !side ? sh[mid] / 2 * sc : 0);
      if (mid >= 0 && !side) bar(x, cx - sh[mid] / 2 * sc, y + 8, sh[mid] * sc, rowH - 16, col[mid], sh[mid]);
      for (let i = (mid >= 0 ? mid + 1 : k / 2); i < k; i++) { const w = sh[i] * sc; bar(x, right, y + 8, w, rowH - 16, col[i], sh[i]); right += w; }
      if (side) { bar(x, W - 140, y + 8, sh[mid] * 120, rowH - 16, col[mid], sh[mid]); }
      x.fillStyle = '#888'; x.textAlign = 'left'; x.font = '12px system-ui'; x.fillText('n=' + it.n, side ? W - 138 + sh[mid] * 120 + 4 : Math.min(W - 50, right + 6), y + rowH / 2); x.font = '15px system-ui, sans-serif';
    });
    x.strokeStyle = '#444'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx, top - 6); x.lineTo(cx, top + its.length * rowH + 6); x.stroke();
    const others = items.length - its.length;
    $('#out').innerHTML = `${its.length} question${its.length === 1 ? '' : 's'} on a ${k}-point scale.` + (others ? ` ${others} more use a different scale; paste them separately.` : '') + (its.some(i => i.skipped) ? ' Some answers did not match the scale and were left out.' : '');
  }
  function bar(x, l, y, w, h, c, v) { if (w <= 0) return; x.fillStyle = c; x.fillRect(l, y, w, h); if (v >= 0.06) { x.fillStyle = /#(2|1|5|b2|d95)/.test(c) && !/#d9/.test(c) ? '#fff' : '#111'; x.fillText(Math.round(v * 100) + '%', l + w / 2, y + h / 2); } }
  ['sort', 'mid', 'pal'].forEach(id => $('#' + id).onchange = draw);
  let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(draw, 400); });
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.csv,.tsv,.txt'); if (!fs.length) return; $('#src').value = await fs[0].text(); draw(); };
  $('#btnPng').onclick = () => { if (!items.length) return toast('Paste some answers first.'); $('#cv').toBlob(b => Kit.download(b, 'diverge-' + Kit.stamp() + '.png')); };
  $('#btnTable').onclick = async () => { if (!items.length) return; const L = items[0].labels; const s = ['Question\t' + L.join('\t') + '\tn'].concat(items.filter(i => i.labels.length === L.length).map(i => i.q + '\t' + i.counts.map(c => (100 * c / i.n).toFixed(1)).join('\t') + '\t' + i.n)).join('\n'); try { await navigator.clipboard.writeText(s); toast('Copied. It pastes as a table.'); } catch (e) { toast('Could not copy here.'); } };
  const SAMPLE = (() => { const qs = ['Buses come on time', 'I feel safe on the bus at night', 'Fares are affordable', 'Drivers stop for women', 'Stops have shelter']; const L = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree']; const w = [[3, 5, 2, 2, 1], [2, 4, 3, 3, 1], [1, 1, 2, 5, 4], [2, 3, 3, 4, 2], [5, 4, 2, 1, 1]]; let s = qs.join(',') + '\n'; let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280; for (let r = 0; r < 60; r++) s += qs.map((_, i) => { const t = w[i].reduce((a, b) => a + b); let u = rnd() * t; for (let j = 0; j < 5; j++) { u -= w[i][j]; if (u < 0) return L[j]; } return L[4]; }).join(',') + '\n'; return s; })();
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; draw(); };
  $('#btnSet').onclick = () => toast('Recognised: agree, satisfied, never to always, poor to excellent, likely, important, and Hindi सहमत-असहमत, or numbers 1 to 5 or 7.', 6000);
  $('#sort').value = S.sort; $('#mid').value = S.mid; $('#pal').value = S.pal;
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  draw();
  window.__diverge = { analyse, csv };
})();
