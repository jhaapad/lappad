/* Rehearse: time a talk script slide by slide, then rehearse with it scrolling. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('rehearse.v1', { slot: 15, wpm: 130 }), S = store.set;
  const SAMPLE = `Slide 1: Title
Good morning. I am going to talk about how free bus travel changed the way women in Delhi move around the city.

Slide 2: The question
In 2019, Delhi made bus travel free for women. The policy was meant to make the city safer and cheaper to move in. But we know little about what changed in everyday trips.

Slide 3: What we did
We interviewed forty women in three neighbourhoods and rode the routes they use, at different times of day. We also counted passengers at six stops for two weeks.

Slide 4: What we found
Three things stood out. First, women made more short trips, especially to markets and clinics. Second, the time of travel shifted: fewer women travelled after dark, even when the bus was free. Third, crowding became the main complaint, more than cost.

Slide 5: What it means
A free fare removes one barrier, but not the others. Safety after dark, and how often buses come, matter as much as the price of a ticket.

Slide 6: Thank you
Thank you. I am happy to take questions.`;
  let slides = [], cur = 0, t0 = 0, run = false, spent = [], slideT0 = 0, rec = null, said = 0, mode = 'plan';
  const words = s => (s.match(/[\p{L}\p{N}']+/gu) || []);
  function parse(t) {
    const parts = t.split(/^\s*(?:---+|slide\s*\d*\s*[:.\-–]?.*|#+\s.*)$/gim);
    const heads = t.match(/^\s*(?:---+|slide\s*\d*\s*[:.\-–]?.*|#+\s.*)$/gim) || [];
    const out = []; parts.forEach((p, i) => { const body = p.trim(); if (!body) return; const h = i > 0 ? (heads[i - 1] || '').replace(/^-+$/, '').trim() : ''; out.push({ head: h || 'Slide ' + (out.length + 1), body, words: words(body).length }); });
    return out;
  }
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  function plan() {
    S.slot = +$('#slot').value || 15; S.wpm = +$('#wpm').value || 130; store.data.text = $('#src').value; store.save();
    slides = parse($('#src').value); const pace = S.wpm / 60;
    if (!slides.length) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste a script to time it.</p>'; $('#sTot').textContent = '–'; return; }
    const total = slides.reduce((a, s) => a + s.words, 0) / pace, slot = S.slot * 60, over = total - slot;
    $('#sTot').textContent = mmss(total); $('#sSlot').textContent = mmss(slot);
    $('#out').innerHTML = `<p class="${over > 0 ? 'bad' : 'ok'}">${over > 0 ? `About ${mmss(over)} too long at ${S.wpm} words a minute. Cut about ${Math.round(over * pace)} words.` : `Fits, with ${mmss(-over)} to spare for pauses and slide changes.`}</p>` +
      `<div class="srow" style="color:var(--dim)"><span>Slide</span><span>words</span><span>time</span></div>` + slides.map(s => { const tt = s.words / pace, cut = over > 0 ? Math.round(s.words * over / total) : 0; return `<div class="srow"><span>${esc(s.head)}${cut ? ` <span class="cut">cut ~${cut} words</span>` : ''}</span><span>${s.words}</span><span>${mmss(tt)}</span></div>`; }).join('') +
      (spent.length ? `<h4>Last rehearsal</h4>` + slides.map((s, i) => spent[i] == null ? '' : `<div class="srow"><span>${esc(s.head)}</span><span>${mmss(s.words / pace)}</span><span class="${spent[i] > s.words / pace * 1.15 ? 'bad' : 'ok'}">${mmss(spent[i])}</span></div>`).join('') : '');
  }
  function showStage() {
    $('#tp').innerHTML = slides.map((s, i) => `<div class="sl" id="sl${i}"><div class="hd">${esc(s.head)} · ${mmss(s.words / (S.wpm / 60))}</div>${s.body.split(/(\s+)/).map(w => /\S/.test(w) ? `<span class="w">${esc(w)}</span>` : w).join('')}</div>`).join('');
    go(0);
  }
  function go(i) {
    if (run) { const now = performance.now(); spent[cur] = (spent[cur] || 0) + (now - slideT0) / 1000; slideT0 = now; }
    cur = Math.max(0, Math.min(slides.length - 1, i)); said = 0;
    document.querySelectorAll('.sl').forEach((e, k) => e.classList.toggle('on', k === cur));
    const e = $('#sl' + cur); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function setMode(m) {
    mode = m; $('#plan').hidden = m !== 'plan'; $('#tpwrap').hidden = m !== 'stage'; $('#btnMode').textContent = m === 'plan' ? 'Rehearse' : 'Plan';
    if (m === 'stage') { plan(); if (!slides.length) { setMode('plan'); return toast('Paste a script first.'); } showStage(); } else { stop(); plan(); }
  }
  function start() { if (mode !== 'stage') setMode('stage'); run = true; spent = []; t0 = slideT0 = performance.now(); go(0); $('#btnGo').textContent = 'Stop'; Kit.wake(true); }
  function stop() { if (!run) return; go(cur); run = false; $('#btnGo').textContent = 'Start'; Kit.wake(false); if (rec) { try { rec.stop(); } catch (e) {} rec = null; $('#btnListen').textContent = 'Follow my voice'; } }
  function tick() {
    requestAnimationFrame(tick); if (!run) return;
    const el = (performance.now() - t0) / 1000, pace = S.wpm / 60; $('#sNow').textContent = mmss(el);
    const planned = slides.slice(0, cur).reduce((a, s) => a + s.words, 0) / pace + Math.min(slides[cur].words / pace, (performance.now() - slideT0) / 1000);
    const d = el - planned; $('#sDiff').textContent = (d > 0 ? '+' : '−') + mmss(Math.abs(d)); $('#sDiff').style.color = d > 20 ? '#ff7a6a' : d < -20 ? '#6fb8ff' : '';
    if (el > S.slot * 60) $('#sNow').style.color = '#ff7a6a';
  }
  tick();
  // follow the voice: mark words as they are heard, and move on when the slide's last words are said
  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return toast('This browser has no speech recognition. Tap the slide buttons instead, or try Chrome.');
    if (rec) { rec.stop(); rec = null; $('#btnListen').textContent = 'Follow my voice'; return; }
    if (!run) start();
    rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = /[\u0900-\u097F]/.test($('#src').value) ? 'hi-IN' : 'en-IN';
    rec.onresult = e => { const heard = words(Array.from(e.results).slice(e.resultIndex).map(r => r[0].transcript).join(' ').toLowerCase()); follow(heard); };
    rec.onend = () => { if (rec) try { rec.start(); } catch (e) {} };
    rec.start(); $('#btnListen').textContent = 'Stop following';
  }
  function follow(heard) {
    const el = $('#sl' + cur); if (!el || !heard.length) return; const ws = [...el.querySelectorAll('.w')], low = ws.map(w => w.textContent.toLowerCase().replace(/[^\p{L}\p{N}']/gu, ''));
    for (const h of heard.slice(-6)) { for (let k = said; k < Math.min(low.length, said + 12); k++) if (low[k] === h) { for (let j = said; j <= k; j++) ws[j].classList.add('said'); said = k + 1; break; } }
    if (said >= ws.length - 2 && cur < slides.length - 1) setTimeout(() => go(cur + 1), 600);
  }
  $('#btnMode').onclick = () => setMode(mode === 'plan' ? 'stage' : 'plan');
  $('#btnGo').onclick = () => run ? (stop(), setMode('plan')) : start();
  $('#btnNext').onclick = () => go(cur + 1); $('#btnPrev').onclick = () => go(cur - 1);
  $('#btnListen').onclick = listen;
  addEventListener('keydown', e => { if (mode !== 'stage') return; if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(cur + 1); } if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(cur - 1); });
  ['slot', 'wpm'].forEach(id => $('#' + id).oninput = plan);
  let tm; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(plan, 300); });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; $('#slot').value = 3; plan(); };
  $('#btnSet').onclick = () => toast('Most people speak 120 to 150 words a minute when presenting. Time yourself once and set your own pace.', 6000);
  $('#slot').value = S.slot; $('#wpm').value = S.wpm;
  if (store.data.seen) $('#start').hidden = true; if (store.data.text) $('#src').value = store.data.text;
  plan();
  window.__rehearse = { parse, plan, go, start, stop, setMode, follow };
})();
