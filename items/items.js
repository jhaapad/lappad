/* Items: wording and answer-option checks for a survey questionnaire, by pattern, on the device. */
(function () {
  'use strict';
  const { $, esc, toast } = Kit;
  const store = Kit.store('items.v1', {}), persist = () => store.save();
  const P = Kit.panel(store.set, persist);
  const SAMPLE = `1. How often do you use public transport and cycle to work?
a) Never
b) Sometimes
c) Often
d) Always

2. What is your monthly household income?
a) Less than 10,000
b) 10,000 - 20,000
c) 20,000 - 30,000
d) 35,000 - 50,000
e) More than 50,000

3. Don't you agree that the new metro line is a waste of money?
(Strongly agree / Agree / Neutral / Disagree)

4. How satisfied are you with the bus service?
a) Very satisfied
b) Satisfied
c) Somewhat satisfied
d) Dissatisfied

5. Which of these do you own?
a) Scooter
b) Car
c) Bicycle
d) Car
e) Auto-rickshaw

6. How many times did you visit a doctor in the last five years?

7. आपके घर में कितने सदस्य हैं?
a) 1 से 3
b) 3 से 5
c) 6 या अधिक

8. Do you think the government should not stop funding NGOs that do not report their accounts?
a) Yes
b) No`;
  const OPT = /^\s*(?:\(?[a-hA-H]\)|[a-hA-H][.)]\s|[-*•·☐□○◯▢]\s?|\[\s?\]|\(\s?\)|[0-9]{1,2}\s?=)/;
  const QNUM = /^\s*(?:Q\.?\s*\d+[.:)]?|\d+[.):]|प्र\.?\s*\d+[.:)]?)\s*/i;
  function parse(text) {
    const items = []; let cur = null;
    const lines = text.split(/\r?\n/);
    for (let raw of lines) {
      const l = raw.trim(); if (!l) continue;
      const isOpt = OPT.test(l) || (cur && /^\d{1,2}[.)]\s*\S/.test(l) && !/[?।]\s*$/.test(l) && l.split(/\s+/).length <= 6 && cur.opts.length + 1 === +l.match(/^\d+/)[0]);
      if (cur && isOpt) { l.replace(OPT, '').split(/\s*[\/|]\s*(?=\S)/).length > 1 && /\d\s?=/.test(l) ? null : null; cur.opts.push(l.replace(OPT, '').replace(/^\d{1,2}[.)]\s*/, '').trim()); continue; }
      let q = l.replace(QNUM, '').trim();
      const m = q.match(/\(([^()]*[\/|;][^()]*)\)\s*$/) || q.match(/\[([^\[\]]*[\/|;][^\[\]]*)\]\s*$/);
      let inline = [];
      if (m) { inline = m[1].split(/\s*[\/|;]\s*/).map(s => s.trim()).filter(Boolean); q = q.slice(0, m.index).trim(); }
      if (cur && !cur.opts.length && !/[?।]\s*$/.test(cur.q) && !QNUM.test(l) && !/[?।]\s*$/.test(q) && q.split(/\s+/).length < 12 && !inline.length) { cur.q += ' ' + q; continue; }
      if (cur && cur.opts.length === 0 && /^[\[(]?[^?।]+(?:\s*[\/|]\s*[^?।\/|]+)+[\])]?$/.test(l) && l.split(/[\/|]/).length >= 2 && l.split(/\s+/).length <= 30) { cur.opts = l.replace(/^[\[(]|[\])]$/g, '').split(/\s*[\/|]\s*/).map(x => x.trim()).filter(Boolean); continue; }
      cur = { q, opts: inline, line: raw }; items.push(cur);
    }
    return items.filter(i => i.q.length > 2);
  }
  const num = s => +String(s).replace(/[,₹\s]/g, '').replace(/k$/i, '000');
  const N = '(?:₹\\s?)?(\\d[\\d,]*(?:\\.\\d+)?k?)';
  function range(o) {
    let m;
    if ((m = o.match(new RegExp('(?:less than|under|below|fewer than|<)\\s*' + N, 'i')) || o.match(new RegExp(N + '\\s*से\\s*कम')))) return { lo: -Infinity, hi: num(m[1]), hiEx: true };
    if ((m = o.match(new RegExp('(?:up to|upto|at most|≤)\\s*' + N, 'i')))) return { lo: -Infinity, hi: num(m[1]) };
    if ((m = o.match(new RegExp('(?:more than|over|above|greater than|>)\\s*' + N, 'i')) || o.match(new RegExp(N + '\\s*से\\s*(?:अधिक|ज़?्यादा)')))) return { lo: num(m[1]), hi: Infinity, loEx: true };
    if ((m = o.match(new RegExp(N + '\\s*(?:\\+|or more|and above|or above|या\\s*(?:अधिक|ज़?्यादा))', 'i')))) return { lo: num(m[1]), hi: Infinity };
    if ((m = o.match(new RegExp(N + '\\s*(?:-|–|—|to|से)\\s*' + N, 'i')))) return { lo: num(m[1]), hi: num(m[2]) };
    if ((m = o.match(/^\s*(\d[\d,]*)\s*$/))) return { lo: num(m[1]), hi: num(m[1]) };
    return null;
  }
  const POS = /\b(?:strongly agree|agree|very satisfied|satisfied|excellent|very good|good|very likely|likely|happy|very important|important|support|approve)\b|(?<!अ)सहमत|(?<!अ)संतुष्ट|अच्छा|बहुत अच्छा/i;
  const NEG = /\b(?:strongly disagree|disagree|very dissatisfied|dissatisfied|unsatisfied|very poor|poor|bad|very unlikely|unlikely|unhappy|not (?:at all )?important|unimportant|oppose|disapprove)\b|असहमत|असंतुष्ट|बुरा|ख़?राब/i;
  const MID = /\b(?:neither|neutral|undecided|average|fair|somewhat|okay|ok)\b|न सहमत न असहमत|तटस्थ|ठीक/i;
  const DK = /\b(?:don'?t know|do not know|not sure|can'?t say|cannot say|no opinion|prefer not|rather not|not applicable|n\/a)\b|पता नहीं|कह नहीं सकते|नहीं बताना|लागू नहीं/i;
  const W = [
    ['two', /\b(?:and|or|as well as)\b|\s(?:और|या|तथा)\s/i, 'May ask two things at once.', 'Split it into two questions, so one answer does not have to cover both.', q => !/\bbetween\b.*\band\b|\b(?:yes or no|more or less|either)\b/i.test(q)],
    ['lead', /\b(?:don'?t you (?:agree|think)|do you agree that|wouldn'?t you|isn'?t it|aren'?t you|most people|everyone knows|as you know|obviously|surely|of course)\b|क्या आप (?:सहमत )?नहीं|ज़?ाहिर है|सब जानते हैं|अधिकतर लोग|आप भी मानेंगे/i, 'Leads the person to an answer.', 'Ask it neutrally: "What do you think about…" or give both sides.'],
    ['load', /\b(?:waste of (?:money|time)|corrupt|lazy|wasteful|terrible|wonderful|so-called|backward|disgraceful|heroic)\b|बर्बादी|भ्रष्ट|निकम्म/i, 'Uses a loaded word that tells people what to think.', 'Use a neutral word for the thing itself.'],
    ['vague', /\b(?:often|regularly|frequently|recently|usually|sometimes|rarely|occasionally|a lot|several)\b|अक्सर|कभी-कभी|कभी कभी|हाल ही में|आमतौर पर|ज़?्यादातर/i, 'Has a vague word that people read differently.', 'Give a period and a count instead, such as "in the last 7 days, how many days…".'],
    ['recall', /\b(?:in the (?:last|past) (?:(?:two|three|four|five|ten|\d+) years|year|12 months|decade)|in your (?:whole )?life|ever|since childhood)\b|पिछले\s*(?:\d+|पाँच|पांच|दस)\s*सालों?|पूरी ज़?िंदगी/i, 'Asks people to remember a long stretch of time.', 'Shorten the period, or ask about a recent one people can count.', q => /\b(?:how many|how often|number of)\b|कितनी बार|कितने/i.test(q)],
    ['hypo', /\bwould you\b.*\bif\b|\bif you were\b|अगर आप .* होते/i, 'Asks about an imagined situation, which people answer poorly.', 'Ask about what people have done, or make the situation concrete.'],
    ['why', /^(?:why do you|why did you|what do you (?:like|love) about|how much do you (?:enjoy|like))/i, 'Assumes something about the person.', 'First ask whether it applies to them, then follow up.'],
  ];
  function check(it) {
    const q = it.q, f = [], words = q.split(/\s+/).length, o = it.opts;
    for (const [id, re, msg, fix, cond] of W) if (re.test(q) && (!cond || cond(q))) f.push({ kind: 'w', id, msg, fix, hit: (q.match(re) || [''])[0].trim() });
    const negs = (q.match(/\b(?:not|no|never|nor|without|ban|stop|oppose)\b|n't\b|नहीं|मत\b|न\s/gi) || []).length;
    if (negs >= 2) f.push({ kind: 'w', msg: 'Has more than one negative, which makes yes and no hard to read.', fix: 'Say it positively, with at most one "not".' });
    if (words > 25) f.push({ kind: 'w', msg: `Long: ${words} words.`, fix: 'Cut it to about 20 words, or move the explanation before the question.' });
    const ab = (q.match(/\b[A-Z]{2,6}s?\b/g) || []).filter(w => !/^(?:I|OK|TV|ID|PM|AM)$/.test(w));
    if (ab.length) f.push({ kind: 'w', msg: 'Uses an abbreviation: ' + [...new Set(ab)].join(', ') + '.', fix: 'Spell it out the first time.' });
    if (/\b(?:income|salary|earn|earnings|caste|religion|sexual|debt|loan|vote|voted|alcohol|drugs?|violence|weight)\b|आय|कमाई|जाति|धर्म|क़?र्ज़?|शराब|हिंसा|वोट/i.test(q) && o.length && !o.some(x => DK.test(x))) f.push({ kind: 'o', msg: 'A sensitive question with no way to decline.', fix: 'Add "Prefer not to say", and place it later in the questionnaire.' });
    if (o.length) {
      const bad = new Set();
      const norm = o.map(x => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim());
      norm.forEach((x, i) => { if (norm.indexOf(x) !== i) { bad.add(i); f.push({ kind: 'o', msg: `"${o[i]}" appears twice.`, fix: 'Remove the repeat.' }); } });
      const rs = o.map(range);
      if (rs.filter(Boolean).length >= 2) {
        const ints = o.every(x => !/\d\.\d/.test(x));
        const list = rs.map((r, i) => r && { ...r, i }).filter(Boolean);
        for (let k = 1; k < list.length; k++) {
          const a = list[k - 1], b = list[k];
          if (b.lo < a.lo) { f.push({ kind: 'o', msg: 'The ranges are not in order.', fix: 'List them from low to high.' }); break; }
          const overlap = a.hi > b.lo || (a.hi === b.lo && !a.hiEx && !b.loEx);
          const gap = ints ? (b.lo - a.hi > 1 || (b.lo - a.hi === 1 && (a.hiEx || b.loEx))) : (b.lo > a.hi);
          if (overlap) { bad.add(a.i); bad.add(b.i); f.push({ kind: 'o', msg: `"${o[a.i]}" and "${o[b.i]}" overlap: someone at ${fmt(b.lo)} could pick either.`, fix: `Make one end where the other starts, for example ${fmt(a.lo === -Infinity ? b.lo : a.lo)} to ${fmt(b.lo - (ints ? 1 : 0.01))} and ${fmt(b.lo)} to ${fmt(b.hi)}.` }); }
          else if (gap) { bad.add(a.i); bad.add(b.i); f.push({ kind: 'o', msg: `Gap between "${o[a.i]}" and "${o[b.i]}": nobody can answer ${fmt(a.hiEx ? a.hi : a.hi + (ints ? 1 : 0))}${b.lo - a.hi > 2 ? ' to ' + fmt(b.loEx ? b.lo : b.lo - 1) : ''}.`, fix: 'Close the gap so every value has a place.' }); }
        }
        if (list[0].lo !== -Infinity && list[0].lo > 1) f.push({ kind: 'o', msg: `Nothing below ${fmt(list[0].lo)}.`, fix: `Add a first option for under ${fmt(list[0].lo)}, or start at 0.` });
        const top = list[list.length - 1].hi, cap = (/\bdays?\b|दिन/i.test(q) && top === 7) || (/\bmonths?\b|महीन/i.test(q) && top === 12) || (/\bhours?\b|घंट/i.test(q) && top === 24) || (/%|percent|प्रतिशत/i.test(q + o.join(' ')) && top === 100);
        if (top !== Infinity && !cap) f.push({ kind: 'o', msg: `Nothing above ${fmt(list[list.length - 1].hi)}.`, fix: `Add "${fmt(list[list.length - 1].hi + (ints ? 1 : 0))} or more" at the end.` });
      }
      const isMid = x => /\bneither\b|न .* न /i.test(x) || (MID.test(x) && !POS.test(x) && !NEG.test(x)); const pos = o.filter(x => !isMid(x) && POS.test(x) && !NEG.test(x)).length, neg = o.filter(x => !isMid(x) && NEG.test(x)).length, mid = o.filter(x => MID.test(x) && !POS.test(x) && !NEG.test(x)).length;
      const freq = o.filter(x => /\b(?:never|rarely|seldom|sometimes|often|always|daily|weekly|monthly|every day|once a)\b|कभी नहीं|कभी-कभी|अक्सर|हमेशा|रोज़?/i.test(x)).length >= 3;
      const scale = (pos + neg >= 2 && pos >= 1 && neg >= 1) || pos + neg >= 3;
      if (freq) f.push({ kind: 'o', msg: 'The answers are words like "often" and "sometimes", which people read differently.', fix: 'Where you can, use counts for a set period, such as "0 days, 1 to 2 days, 3 to 5 days, 6 to 7 days in the last week".' });
      if (scale && pos !== neg) f.push({ kind: 'o', msg: `The scale is lopsided: ${pos} good-side and ${neg} bad-side options.`, fix: 'Give the same number of points on each side of the middle.' });
      if (scale && !o.some(x => DK.test(x))) f.push({ kind: 'o', msg: 'No "don\'t know" or "can\'t say".', fix: 'Add one, kept apart from the scale, so people without a view are not pushed into the middle.' });
      const agree = o.filter(x => /\bagree\b|सहमत/i.test(x)).length >= 2;
      if (agree && /^(?:do|does|did|is|are|was|were|have|has|can|will|should|how|what|which|when|where)\b/i.test(q)) f.push({ kind: 'o', msg: 'A question with an agree or disagree scale.', fix: 'Either turn the question into a statement to agree with, or give answers that fit the question.' });
      if (/^(?:how|what|which|when|where|why)\b|^(?:कितन|कब|कहाँ|क्यों|कौन)/i.test(q) && o.length <= 2 && o.every(x => /^(?:yes|no|हाँ|नहीं)$/i.test(x.trim()))) f.push({ kind: 'o', msg: 'A how or what question with yes or no answers.', fix: 'Give answers that fit the question.' });
      if (/\b(?:how many|how much|number of)\b|कितन/i.test(q) && !rs.some(Boolean) && o.some(x => /\b(?:few|some|many|lot|several)\b|कुछ|बहुत/i.test(x))) f.push({ kind: 'o', msg: 'Asks "how many" but the answers are words like "a few".', fix: 'Use number ranges.' });
      if (!rs.some(Boolean) && !scale && !freq && o.length >= 4 && !o.some(x => /\bother\b|अन्य|\bnone\b|कोई नहीं/i.test(x))) f.push({ kind: 'o', msg: 'A list of choices with no "other".', fix: 'Add "Other (please write)" and "None" if they can apply.' });
      it.bad = bad;
    }
    if (!o.length && /^(?:how many|how often|how much)/i.test(q) && !/\d/.test(q)) {}
    it.flags = f; return it;
  }
  const fmt = n => n === Infinity ? 'the top' : n === -Infinity ? 'the bottom' : (Math.round(n * 100) / 100).toLocaleString('en-IN');
  // rough interview length: the question and options read aloud, plus time to answer
  function minutes(items) {
    let sec = 0;
    for (const it of items) {
      const hi = /[\u0900-\u097F]/.test(it.q), words = (it.q + ' ' + it.opts.join(' ')).split(/\s+/).filter(Boolean).length;
      sec += words / (hi ? 110 : 140) * 60 + (it.opts.length ? 4 + it.opts.length * 0.8 : /^(?:why|how|what|describe|tell|explain|क्यों|कैसे|बताइए|बताएं)/i.test(it.q) ? 45 : 10);
    }
    const m = sec / 60; return m < 1 ? '<1 min' : Math.round(m) + ' min';
  }
  let last = [];
  function render() {
    const items = last = parse($('#src').value).map(check);
    if (!items.length) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste a questionnaire to check it.</p>'; ['sQ', 'sOk'].forEach(i => $('#' + i).textContent = '–'); $('#sW').textContent = $('#sO').textContent = 0; return; }
    const w = items.reduce((a, i) => a + i.flags.filter(f => f.kind === 'w').length, 0), o = items.reduce((a, i) => a + i.flags.filter(f => f.kind === 'o').length, 0);
    $('#sQ').textContent = items.length; $('#sW').textContent = w; $('#sO').textContent = o; $('#sOk').textContent = minutes(items);
    $('#out').innerHTML = items.map((it, n) => `<div class="q"><b>${n + 1}. ${esc(it.q)}</b>${it.opts.length ? `<div class="opts">${it.opts.map((x, i) => `<span class="${it.bad && it.bad.has(i) ? 'bad' : ''}">${esc(x)}</span>`).join('')}</div>` : ''}${it.flags.length ? it.flags.map(f => `<div class="fl ${f.kind}">${esc(f.msg)}${f.hit ? ` <q>${esc(f.hit)}</q>` : ''}<i>${esc(f.fix)}</i></div>`).join('') : '<div class="okq">No problems found.</div>'}</div>`).join('');
  }
  function setView(v) { document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); $('#vIn').classList.toggle('on', v === 'in'); $('#vOut').classList.toggle('on', v === 'out'); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm = 0; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { store.data.text = $('#src').value; persist(); render(); }, 400); });
  $('#btnRun').onclick = () => { render(); if (innerWidth < 900) setView('out'); };
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt,.csv'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); render(); if (innerWidth < 900) setView('out'); } catch (e) { toast(e.message); } };
  $('#btnReport').onclick = () => { if (!last.length) return toast('Nothing to save yet.'); const s = last.map((it, n) => `${n + 1}. ${it.q}\n${it.opts.map(x => '   - ' + x).join('\n')}${it.opts.length ? '\n' : ''}${it.flags.length ? it.flags.map(f => `   ! ${f.msg}\n     ${f.fix}`).join('\n') : '   No problems found.'}`).join('\n\n'); Kit.download(new Blob([s + '\n\nMade with Items, jhaapad.github.io/lappad/items\n'], { type: 'text/plain' }), 'items-report.txt'); };
  $('#btnList').onclick = () => P.open('What it checks', b => {
    P.note(b, '<b>Answer options:</b> number ranges that overlap, leave gaps, are out of order or stop short; scales with more points on one side; no "don\'t know"; repeats; no "other" in a list; a sensitive question with no way to decline.');
    P.note(b, '<b>Wording:</b> two questions in one, leading phrases, loaded words, more than one negative, vague words, long recall periods, imagined situations, questions that assume, more than 25 words, abbreviations.');
    P.note(b, '<b>Mismatches:</b> an agree scale under a question, yes or no answers to a how or what question, word answers to "how many".');
    P.note(b, 'How it reads your text: a question goes on one line, with answer options on the lines under it that start with a) b), a hyphen, a bullet or a box, or in brackets at the end of the question, split by / or |.');
  });
  $('#btnSet').onclick = () => $('#btnList').click();
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; render(); setView(innerWidth < 900 ? 'out' : 'in'); };
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.text) $('#src').value = store.data.text;
  setView('in'); render();
  window.__items = { parse, check, range, render, setView };
})();
