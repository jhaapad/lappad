/* Probe: how an interview went, read from its transcript. Talk shares, question types, cut-short answers. On the device. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { who: '' };
  const store = Kit.store('probe.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const st = { turns: [], speakers: [], res: null, view: 'in', filt: 'all' };
  const SAMPLE = `I: Thanks for making time. To start, could you tell me how you came to live in this area?
R: My brother was already working here, at the printing press near the station. He said come, there is work. So in 2012 I came with my wife and we stayed with him for almost a year before we found our own room.
I: And was that hard, finding a room?
R: Yes.
I: Don't you think the landlords here are unfair to people from outside?
R: Some are, some are not. One landlord asked for six months' advance, which we could not
I: So rent is the biggest problem, right?
R: Rent, and water. In summer the water comes at four in the morning, so someone has to wake up and fill the drums. My wife does it mostly.
I: How do you and your neighbours manage the water? What happens when someone misses it? Do you share?
R: We share. There is a WhatsApp group now. Whoever is awake first sends a message, "pani aa gaya", and then everyone comes down with buckets. Before the group it was shouting from the roof.
I: Interesting. Tell me more about the group.
R: A college boy made it. At first only ten families, now maybe sixty. People also post about jobs, lost things, sometimes fights also happen in the group, then the old uncle scolds everyone.
I: You must feel more settled now, with all these connections.
R: Hmm. Settled, I don't know. We still think we will go back one day.
I: Why do you say that?
R: Because our land is there, my parents are there. Here we are renters. Ten years, and still the landlord can say leave by next month.`;

  // ---------- reading the transcript ----------
  const LABEL = /^\s*(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*)?([^:\n]{1,32}?)\s*[:：]\s*(.*)$/;
  function parse(text) {
    // subtitle files: keep only the spoken lines
    text = text.replace(/^\d+\s*$/gm, '').replace(/^\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->.*$/gm, '').replace(/^WEBVTT.*$/m, '');
    const turns = []; let cur = null;
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim(); if (!l) continue;
      const m = l.match(LABEL);
      if (m && m[1].split(/\s+/).length <= 4 && !/^(?:https?|note|time)$/i.test(m[1])) { cur = { who: m[1].trim(), text: m[2] }; turns.push(cur); }
      else if (cur) cur.text += ' ' + l;
      else { cur = { who: '?', text: l }; turns.push(cur); }
    }
    turns.forEach(t => { t.words = (t.text.match(/[\p{L}\p{N}']+/gu) || []).length; });
    return turns.filter(t => t.words || t.text.trim());
  }
  function guessInterviewer(turns, speakers) {
    const named = speakers.find(s => /^(i|q|int|interviewer|researcher|moderator|me|mod)\b\.?$/i.test(s));
    if (named) return named;
    const qn = s => turns.filter(t => t.who === s && /\?/.test(t.text)).length / Math.max(1, turns.filter(t => t.who === s).length);
    return speakers.slice().sort((a, b) => qn(b) - qn(a))[0] || '';
  }

  // ---------- questions ----------
  const LEAD = [/\b(?:don'?t|doesn'?t|didn'?t|wouldn'?t|isn'?t|aren'?t|wasn'?t|shouldn'?t|can'?t) you (?:think|agree|feel|find|say)\b/i, /\byou (?:must|surely|probably|obviously) (?:feel|think|have|be|agree|find)\b/i,
    /\b(?:surely|obviously|of course)\b/i, /,\s*(?:right|no|isn'?t it|don'?t you|didn'?t you|wasn'?t it|correct|yes)\s*\?\s*$/i, /\bi (?:guess|suppose|imagine|assume) (?:that )?you\b/i,
    /\bso (?:you'?re|you are|it'?s|it is|that means|the (?:main|biggest))\b.*\?\s*$/i, /\bwouldn'?t it be\b/i, /\bhow (?:bad|terrible|hard|difficult|great|wonderful) (?:was|is|were)\b/i, /\bन\s*\?\s*$|\bहै\s+ना\s*\?/];
  const OPEN = /^\W*(?:how|why|what|which|where|when|who|whom|whose|tell me|describe|explain|walk me through|talk (?:me )?(?:through|about)|in what way|could you (?:tell|describe|explain|talk|say more|walk)|can you (?:tell|describe|explain|talk|say more|walk)|would you (?:tell|describe|explain|talk)|say more|go on|kaise|kyun|kyon|kab|kahan|kaun|kis|bataiye|batao|kya hua|कैसे|क्यों|कब|कहाँ|कहां|कौन|किस|बताइए|बताइये|बताओ)\b/i;
  const CLOSED = /^\W*(?:do|does|did|is|are|was|were|have|has|had|can|could|will|would|shall|should|may|might|must|am|kya|क्या)\b/i;
  function split(text) { return text.split(/(?<=[?.!।])\s+/).map(s => s.trim()).filter(Boolean); }
  const PROMPT = /^\W*(?:tell me|describe|explain|walk me through|talk me through|say more|go on|bataiye|batao|बताइए|बताओ)\b/i;
  const isAsk = s => /\?\s*$/.test(s) || PROMPT.test(s) || LEAD.some(r => r.test(s));
  function classify(q) {
    // judge the part that asks: the last clause before the question mark
    let tail = q.replace(/^.*?[.!;]\s+(?=[^.!;]*\?\s*$)/, '');
    if (LEAD.some(r => r.test(q))) return 'leading';
    tail = tail.replace(/^\W*(?:and|so|but|or|okay|ok|now|then)\b[\s,]*/i, '');
    // skip a lead-in like "To start," or "Okay, so"
    for (let k = 0; k < 2; k++) { if (OPEN.test(tail) || CLOSED.test(tail)) break; const c = tail.indexOf(','); if (c < 0 || c > 30) break; tail = tail.slice(c + 1).trim(); }
    if (OPEN.test(tail)) return 'open';
    if (CLOSED.test(tail)) return 'closed';
    if (/^\W*(?:and|so|but|or)\b/i.test(tail)) { const t2 = tail.replace(/^\W*(?:and|so|but|or)\s+/i, ''); if (OPEN.test(t2)) return 'open'; if (CLOSED.test(t2)) return 'closed'; }
    if (/\b(?:or)\b[^?]*\?\s*$/i.test(tail)) return 'closed';
    return tail.split(/\s+/).length <= 2 ? 'open' : 'closed';
  }
  const TRY = { leading: 'Try asking without the answer in it, like "What was that like for you?"', closed: 'Try opening it up, like "How was that?" or "Tell me about that."', stacked: 'Ask one at a time. People tend to answer only the last question.' };
  // a "question" may also be a prompt with no question mark
  function asks(text) { return split(text).some(isAsk); }

  function analyse() {
    const turns = st.turns, who = S.who || guessInterviewer(turns, st.speakers);
    const by = new Map(); turns.forEach(t => { const x = by.get(t.who) || { words: 0, turns: 0, longest: 0 }; x.words += t.words; x.turns++; x.longest = Math.max(x.longest, t.words); by.set(t.who, x); });
    const total = turns.reduce((a, t) => a + t.words, 0);
    const qs = [];
    turns.forEach((t, i) => {
      if (t.who !== who || !asks(t.text)) return;
      const parts = split(t.text).filter(isAsk);
      const nq = parts.filter(s => /\?\s*$/.test(s)).length;
      const ans = turns.slice(i + 1).find(x => x.who !== who);
      const answerWords = ans && turns.indexOf(ans) === i + 1 ? ans.words : 0;
      const last = parts[parts.length - 1] || t.text;
      const kind = classify(last), lead = parts.some(p => classify(p) === 'leading');
      qs.push({ i, text: t.text, kind: lead ? 'leading' : kind, stacked: nq >= 2, answer: answerWords, n: nq });
    });
    // answers that stop mid-sentence, followed by the interviewer
    const cut = [];
    turns.forEach((t, i) => { if (t.who === who || i + 1 >= turns.length || turns[i + 1].who !== who) return; if (/(?:[-–—]|\.\.\.|…)\s*$/.test(t.text) || (!/[.!?।"')\]]\s*$/.test(t.text) && t.words >= 4)) cut.push(i); });
    const short = turns.filter((t, i) => t.who !== who && t.words <= 3 && i > 0 && turns[i - 1].who === who).length;
    const resp = turns.filter(t => t.who !== who);
    let run = 0, longestRun = 0; turns.forEach(t => { if (t.who !== who) { run += t.words; longestRun = Math.max(longestRun, run); } else run = 0; });
    const avg = arr => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
    const after = k => qs.filter(q => q.kind === k && !q.stacked).map(q => q.answer);
    return { who, by, total, qs, cut, short, longestRun, respTurns: resp.length,
      afterOpen: avg(after('open')), afterClosed: avg(after('closed')), afterLead: avg(after('leading')),
      nOpen: qs.filter(q => q.kind === 'open').length, nClosed: qs.filter(q => q.kind === 'closed').length, nLead: qs.filter(q => q.kind === 'leading').length, nStack: qs.filter(q => q.stacked).length };
  }

  // ---------- showing it ----------
  const COLS = ['#b49bff', '#ff8a5c', '#68e1a0', '#78b7ff', '#ffd166', '#ff7aa8'];
  const colOf = s => COLS[Math.max(0, st.speakers.indexOf(s)) % COLS.length];
  function render() {
    st.turns = parse($('#src').value); st.speakers = [...new Set(st.turns.map(t => t.who))];
    $('#sTurns').textContent = st.turns.length;
    if (st.speakers.length < 2) { st.res = null; $('#sShare').textContent = '–'; $('#sOpen').textContent = '–'; $('#sLead').textContent = 0; $('#out').innerHTML = '<p class="note">Paste a transcript with at least two speakers, each turn starting with a label and a colon, like "I:" and "R:".</p>'; $('#qs').innerHTML = ''; return; }
    const r = st.res = analyse(), me = r.by.get(r.who) || { words: 0, turns: 0 }, share = r.total ? me.words / r.total : 0, asked = r.qs.length;
    $('#sShare').textContent = Math.round(share * 100) + '%'; $('#sOpen').textContent = asked ? Math.round(100 * r.nOpen / asked) + '%' : '–'; $('#sLead').textContent = r.nLead;
    const shareNote = share > .35 ? 'That is a lot. In most qualitative interviews the interviewer speaks well under a third of the words.' : share > .2 ? 'A fair share. Many interviewers aim to stay under about a fifth.' : 'You left plenty of room for them to talk.';
    const sp = st.speakers.map(s => ({ s, w: (r.by.get(s) || {}).words || 0 }));
    let h = `<h4>Who talked</h4><div class="share">${sp.map(x => `<span style="width:${100 * x.w / Math.max(1, r.total)}%;background:${colOf(x.s)}"></span>`).join('')}</div>
      <div class="legend">${sp.map(x => `<span><i style="background:${colOf(x.s)}"></i>${esc(x.s)}${x.s === r.who ? ' (interviewer)' : ''}: ${Math.round(100 * x.w / Math.max(1, r.total))}%, ${(r.by.get(x.s) || {}).turns} turns</span>`).join('')}</div>
      <p class="note">${shareNote} The longest stretch they spoke without you coming in was ${r.longestRun} words.</p>
      <h4>The interview, turn by turn</h4><div class="strip">${st.turns.map(t => `<span title="${esc(t.who)}: ${t.words} words" style="flex:${Math.max(1, t.words)};background:${colOf(t.who)}"></span>`).join('')}</div>
      <p class="note">Each block is a turn, as wide as its words.</p>
      <h4>Your questions</h4><p><span class="big">${asked}</span> questions or prompts: ${r.nOpen} open, ${r.nClosed} closed, ${r.nLead} leading${r.nStack ? `, and ${r.nStack} turn${r.nStack > 1 ? 's' : ''} with more than one question at once` : ''}.</p>`;
    const mx = Math.max(1, r.afterOpen, r.afterClosed, r.afterLead);
    h += `<h4>How long the answers were</h4><div class="bars">${[['After open questions', r.afterOpen, '#68e1a0'], ['After closed questions', r.afterClosed, '#78b7ff'], ['After leading questions', r.afterLead, '#ff8080']].filter(x => x[1] || x[0].includes('open') || x[0].includes('closed')).map(([l, v, c]) => `<div><span style="width:150px;flex:none">${l}</span><b style="width:${Math.max(2, 120 * v / mx)}px;background:${c};flex:none"></b><span style="white-space:nowrap">${v} word${v === 1 ? '' : 's'}</span></div>`).join('')}</div>
      <p class="note">${r.afterOpen > r.afterClosed * 1.5 ? 'Your open questions drew much longer answers, as they tend to.' : r.afterOpen && r.afterClosed ? 'Open and closed questions drew similar answers here.' : ''}</p>`;
    h += `<h4>Answers that may have been cut short</h4>` + (r.cut.length ? r.cut.map(i => `<div class="q"><b style="color:${colOf(st.turns[i].who)}">${esc(st.turns[i].who)}:</b> …${esc(st.turns[i].text.slice(-90))}<div class="try">Then ${esc(r.who)} came in: "${esc(st.turns[i + 1].text.slice(0, 80))}${st.turns[i + 1].text.length > 80 ? '…' : ''}"</div></div>`).join('') : '<p class="note">None found. Answers end on a full stop or a finished thought.</p>');
    if (r.short) h += `<p class="note">${r.short} answer${r.short > 1 ? 's were' : ' was'} three words or fewer. Short answers often follow closed questions.</p>`;
    $('#out').innerHTML = h;
    renderQs();
  }
  function renderQs() {
    const r = st.res; if (!r) return;
    const f = st.filt, list = r.qs.filter(q => f === 'all' || q.kind === f || (f === 'stacked' && q.stacked));
    $('#qs').innerHTML = `<div class="filters">${[['all', 'All'], ['open', 'Open'], ['closed', 'Closed'], ['leading', 'Leading'], ['stacked', 'Stacked']].map(([k, l]) => `<button data-f="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>` +
      (list.map(q => `<div class="q"><span class="tag ${q.kind}">${q.kind}</span>${q.stacked ? '<span class="tag stacked">stacked</span>' : ''}${esc(q.text)}${q.kind !== 'open' || q.stacked ? `<div class="try">${TRY[q.stacked ? 'stacked' : q.kind]}</div>` : ''}<div class="ans">Answer: ${q.answer} word${q.answer === 1 ? '' : 's'}</div></div>`).join('') || '<p class="note">None of this kind.</p>');
    $('#qs').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { st.filt = b.dataset.f; renderQs(); });
  }
  function setView(v) { st.view = v; document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); ['in', 'out', 'qs'].forEach(k => $('#v' + k[0].toUpperCase() + k.slice(1)).classList.toggle('on', k === v)); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm = 0; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { store.data.text = $('#src').value; persist(); render(); }, 400); });
  $('#btnRun').onclick = () => { render(); if (innerWidth < 900) setView('out'); };
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt,.srt,.vtt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); S.who = ''; render(); toast(fs[0].name + ' opened.'); if (innerWidth < 900) setView('out'); } catch (e) { toast(e.message); } };
  $('#btnReport').onclick = () => {
    const r = st.res; if (!r) return toast('Nothing to save yet.');
    let s = `Probe report, ${new Date().toLocaleString()}\nInterviewer: ${r.who}\n\n`;
    st.speakers.forEach(x => { const b = r.by.get(x); s += `${x}: ${b.words} words (${Math.round(100 * b.words / Math.max(1, r.total))}%), ${b.turns} turns\n`; });
    s += `\nQuestions: ${r.qs.length} (open ${r.nOpen}, closed ${r.nClosed}, leading ${r.nLead}, stacked ${r.nStack})\nAverage answer: ${r.afterOpen} words after open, ${r.afterClosed} after closed\n\n`;
    r.qs.forEach(q => { s += `[${q.kind}${q.stacked ? ', stacked' : ''}] ${q.text} (answer ${q.answer} words)\n`; });
    Kit.download(new Blob([s], { type: 'text/plain' }), 'probe-report-' + Kit.stamp() + '.txt');
  };
  $('#btnWho').onclick = () => P.open('Speakers', b => {
    if (st.speakers.length < 2) return P.note(b, 'No speakers found yet. Start each turn with a label and a colon, like "I:" or "Priya:".');
    P.note(b, 'Which speaker is the interviewer? Probe guesses from labels like "I" or "Interviewer", or from who asks the most questions.');
    P.opts(b, 'Interviewer', 'who', st.speakers.map(s => [s, s]), null, () => render());
  });
  $('#btnSet').onclick = () => P.open('Probe', b => {
    P.note(b, '<b>Open</b> questions start with how, why, what, tell me, describe, and the like, and leave the answer to them.');
    P.note(b, '<b>Closed</b> questions can be answered yes or no.');
    P.note(b, '<b>Leading</b> questions carry the answer in them: "Don\'t you think…", "You must feel…", "…, right?"');
    P.note(b, '<b>Stacked</b> turns ask two or more questions at once.');
    P.note(b, 'These are word rules, so a closed question can be exactly right, and a leading one can be a deliberate check. Use them to notice habits across many interviews.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; S.who = ''; render(); setView(innerWidth < 900 ? 'out' : 'in'); };
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.text) $('#src').value = store.data.text;
  setView('in'); render();
  window.__probe = { parse, classify, analyse, render, st, S, setView };
})();
