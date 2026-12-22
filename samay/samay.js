/* Samay: the Hindi way of telling the time. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const store = Kit.store('samay.v1', { score: 0, tries: 0 }), S = store.set;
  const H = ['बारह', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह'];
  const HR = ['baarah', 'ek', 'do', 'teen', 'chaar', 'paanch', 'chhah', 'saat', 'aath', 'nau', 'das', 'gyaarah', 'baarah'];
  const hr12 = h => ((h % 12) || 12);
  function part(h) { return h >= 5 && h < 12 ? ['सुबह', 'subah', 'morning'] : h >= 12 && h < 16 ? ['दोपहर', 'dopahar', 'afternoon'] : h >= 16 && h < 20 ? ['शाम', 'shaam', 'evening'] : ['रात', 'raat', 'night']; }
  /** [Hindi, Roman, English] for a time. */
  function words(h, m) {
    const a = hr12(h), b = hr12(h + 1), p = part(h);
    let hi, ro, en;
    if (m === 0) { hi = `${H[a]} बजे`; ro = `${HR[a]} baje`; en = `${a} o'clock`; }
    else if (m === 15) { hi = `सवा ${H[a]}`; ro = `savaa ${HR[a]}`; en = `quarter past ${a} ("a quarter more than ${a}")`; }
    else if (m === 30) { if (a === 1) { hi = 'डेढ़'; ro = 'dedh'; en = 'half past one ("one and a half")'; } else if (a === 2) { hi = 'ढाई'; ro = 'dhaai'; en = 'half past two ("two and a half")'; } else { hi = `साढ़े ${H[a]}`; ro = `saadhe ${HR[a]}`; en = `half past ${a} ("${a} and a half")`; } }
    else if (m === 45) { hi = `पौने ${H[b]}`; ro = `paune ${HR[b]}`; en = `quarter to ${b} ("a quarter less than ${b}")`; }
    else if (m < 30) { hi = `${H[a]} बजकर ${m} मिनट`; ro = `${HR[a]} bajkar ${m} minat`; en = `${m} minutes past ${a}`; }
    else { hi = `${H[b]} बजने में ${60 - m} मिनट`; ro = `${HR[b]} bajne mein ${60 - m} minat`; en = `${60 - m} minutes to ${b}`; }
    return [`${p[0]} ${hi}`, `${p[1]} ${ro}`, `${en}, in the ${p[2]}`, hi];
  }
  let h = 0, m = 0, mode = 'clock', quiz = null;
  function now() { const d = new Date(); h = d.getHours(); m = d.getMinutes(); show(); }
  function show() {
    draw();
    if (mode === 'clock') { const w = words(h, m); $('#say').innerHTML = `${esc(w[0])}<small>${esc(w[1])} · ${esc(w[2])}</small>`; $('#opts').innerHTML = ''; }
  }
  function ask() {
    const qs = [[15, 0.3], [30, 0.3], [45, 0.3], [0, 0.1]]; let r = Math.random(), mm = 0; for (const [v, p] of qs) { r -= p; if (r < 0) { mm = v; break; } }
    h = Math.floor(Math.random() * 24); m = mm; const right = words(h, m)[3];
    const pool = new Set([right]); while (pool.size < 4) { const hh = Math.floor(Math.random() * 12) + 1, m2 = [0, 15, 30, 45][Math.floor(Math.random() * 4)]; const near = Math.random() < 0.6 ? words(h + (Math.random() < 0.5 ? 1 : -1), m)[3] : words(hh, m2)[3]; pool.add(near); }
    const opts = [...pool].sort(() => Math.random() - 0.5); quiz = right; draw();
    $('#say').innerHTML = `What time is it?<small>${S.score} right out of ${S.tries}</small>`;
    $('#opts').innerHTML = ''; opts.forEach(o => { const b = el('button', '', esc(o)); b.onclick = () => { S.tries++; if (o === quiz) { S.score++; b.className = 'right'; } else { b.className = 'wrong'; [...$('#opts').children].find(x => x.textContent === quiz).className = 'right'; } store.save(); const w = words(h, m); $('#say').innerHTML = `${esc(w[0])}<small>${esc(w[1])} · ${S.score} right out of ${S.tries}</small>`; setTimeout(ask, 1800); }; $('#opts').appendChild(b); });
  }
  const cv = $('#cv'), x = cv.getContext('2d');
  function draw() {
    const d = devicePixelRatio || 1, W = cv.width = cv.clientWidth * d, R = W / 2 - 6 * d; cv.height = W; const c = W / 2; x.clearRect(0, 0, W, W);
    x.beginPath(); x.arc(c, c, R, 0, 7); x.fillStyle = '#171a1e'; x.fill(); x.lineWidth = 4 * d; x.strokeStyle = '#ffd166'; x.stroke();
    x.fillStyle = '#e8e8e8'; x.font = `600 ${R * 0.13}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2; x.fillText(i, c + Math.cos(a) * R * 0.8, c + Math.sin(a) * R * 0.8); }
    for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, l = i % 15 === 0 ? 0.1 : i % 5 ? 0.03 : 0.06; x.beginPath(); x.moveTo(c + Math.cos(a) * R * 0.97, c + Math.sin(a) * R * 0.97); x.lineTo(c + Math.cos(a) * R * (0.97 - l), c + Math.sin(a) * R * (0.97 - l)); x.lineWidth = (i % 15 ? 1 : 3) * d; x.strokeStyle = i % 15 ? '#555' : '#ffd166'; x.stroke(); }
    const ha = ((h % 12) + m / 60) / 12 * Math.PI * 2 - Math.PI / 2, ma = m / 60 * Math.PI * 2 - Math.PI / 2;
    x.lineCap = 'round'; x.strokeStyle = '#fff'; x.lineWidth = 8 * d; x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.cos(ha) * R * 0.5, c + Math.sin(ha) * R * 0.5); x.stroke();
    x.strokeStyle = '#6fb8ff'; x.lineWidth = 5 * d; x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.cos(ma) * R * 0.78, c + Math.sin(ma) * R * 0.78); x.stroke();
    x.beginPath(); x.arc(c, c, 6 * d, 0, 7); x.fillStyle = '#ffd166'; x.fill();
  }
  // drag the minute hand
  let drag = false, lastA = null;
  cv.addEventListener('pointerdown', e => { if (mode !== 'clock') return; drag = true; cv.setPointerCapture(e.pointerId); move(e); });
  cv.addEventListener('pointermove', e => { if (drag) move(e); });
  cv.addEventListener('pointerup', () => { drag = false; lastA = null; });
  function move(e) { const r = cv.getBoundingClientRect(); const a = Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) + Math.PI / 2; let mm = Math.round(((a / (Math.PI * 2) * 60) % 60 + 60) % 60); if (lastA != null) { if (lastA > 45 && mm < 15) h = (h + 1) % 24; if (lastA < 15 && mm > 45) h = (h + 23) % 24; } lastA = mm; m = mm % 60; show(); }
  $('#btnNow').onclick = () => { mode = 'clock'; $('#btnMode').textContent = 'Quiz'; now(); };
  $('#btnP').onclick = () => { if (mode !== 'clock') return; m += 15; if (m >= 60) { m -= 60; h = (h + 1) % 24; } m = Math.round(m / 15) * 15 % 60; show(); };
  $('#btnM').onclick = () => { if (mode !== 'clock') return; m -= 15; if (m < 0) { m += 60; h = (h + 23) % 24; } m = Math.round(m / 15) * 15 % 60; show(); };
  $('#btnMode').onclick = () => { mode = mode === 'clock' ? 'quiz' : 'clock'; $('#btnMode').textContent = mode === 'clock' ? 'Quiz' : 'Clock'; if (mode === 'quiz') ask(); else now(); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnSet').onclick = () => toast('सवा = a quarter more, साढ़े = and a half, पौने = a quarter less. डेढ़ is 1:30 and ढाई is 2:30.', 6000);
  if (store.data.seen) $('#start').hidden = true;
  now(); setInterval(() => { if (mode === 'clock' && !drag && Date.now() % 60000 < 1000) now(); }, 1000);
  window.__samay = { words };
})();
