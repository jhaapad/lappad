/* Sahaj: how easy a piece of Hindi is to follow. Bookish words with everyday swaps, rare words, long sentences. On the device. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { rareRank: 12000, longAt: 15 };
  const store = Kit.store('sahaj.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const SAMPLE = `कृपया निम्नलिखित प्रश्नों के उत्तर दें। आपके द्वारा दी गई सूचना पूर्णतः गोपनीय रखी जाएगी तथा इसका प्रयोग केवल शोध हेतु किया जाएगा।
आपके परिवार की मासिक आय कितनी है?
क्या आपको सरकारी चिकित्सालय में निःशुल्क चिकित्सा सुविधा उपलब्ध है?
यदि नहीं, तो इसका मुख्य कारण क्या है?
आप प्रतिदिन कार्यस्थल तक पहुँचने हेतु किस वाहन का उपयोग करते हैं?
क्या आप इस सर्वेक्षण में स्वेच्छा से सम्मिलित होने के लिए सहमत हैं?`;
  // bookish word -> everyday words. Swaps keep meaning in most survey and consent wording; read each one in context.
  const SWAP = {
    'प्रयोग': ['इस्तेमाल'], 'उपयोग': ['इस्तेमाल'], 'सहायता': ['मदद'], 'आवश्यकता': ['ज़रूरत'], 'आवश्यक': ['ज़रूरी'], 'उपलब्ध': ['मिलती', 'मौजूद'], 'प्राप्त': ['मिला', 'मिली'],
    'प्रश्न': ['सवाल'], 'प्रश्नों': ['सवालों'], 'उत्तर': ['जवाब'], 'समस्या': ['दिक्कत', 'परेशानी'], 'समस्याएँ': ['दिक्कतें', 'परेशानियाँ'], 'निवास': ['घर', 'रहने की जगह'], 'आयु': ['उम्र'], 'व्यवसाय': ['काम-धंधा'],
    'आय': ['कमाई'], 'व्यय': ['ख़र्च'], 'सदस्य': ['लोग'], 'सदस्यों': ['लोगों'], 'निर्णय': ['फ़ैसला'], 'विचार': ['राय', 'सोच'], 'स्वास्थ्य': ['सेहत'], 'चिकित्सा': ['इलाज'], 'चिकित्सक': ['डॉक्टर'], 'चिकित्सालय': ['अस्पताल'],
    'विद्यालय': ['स्कूल'], 'शिक्षा': ['पढ़ाई'], 'शिक्षक': ['टीचर', 'मास्टर'], 'यात्रा': ['सफ़र'], 'वाहन': ['गाड़ी', 'सवारी'], 'मार्ग': ['रास्ता'], 'स्थान': ['जगह'], 'प्रतिदिन': ['रोज़'], 'प्रत्येक': ['हर'],
    'अधिक': ['ज़्यादा'], 'न्यून': ['कम'], 'पर्याप्त': ['काफ़ी'], 'संतुष्ट': ['ख़ुश'], 'असंतुष्ट': ['नाख़ुश'], 'सुविधा': ['सहूलियत'], 'प्रारंभ': ['शुरू'], 'प्रारम्भ': ['शुरू'], 'आरंभ': ['शुरू'], 'समाप्त': ['ख़त्म'],
    'पूर्ण': ['पूरा'], 'पूर्णतः': ['पूरी तरह'], 'अपूर्ण': ['अधूरा'], 'सम्मिलित': ['शामिल'], 'सूचना': ['जानकारी'], 'क्रय': ['ख़रीद'], 'विक्रय': ['बिक्री'], 'मूल्य': ['दाम', 'क़ीमत'], 'ऋण': ['क़र्ज़'], 'धन': ['पैसा'],
    'श्रमिक': ['मज़दूर'], 'ग्राम': ['गाँव'], 'नगर': ['शहर'], 'जल': ['पानी'], 'भोजन': ['खाना'], 'वस्त्र': ['कपड़े'], 'गृह': ['घर'], 'बालक': ['बच्चा'], 'बालिका': ['बच्ची'], 'कार्य': ['काम'], 'कार्यस्थल': ['काम की जगह'],
    'दूरभाष': ['फ़ोन'], 'उपरोक्त': ['ऊपर दिए'], 'निम्नलिखित': ['नीचे दिए'], 'अतः': ['इसलिए'], 'किन्तु': ['लेकिन'], 'किंतु': ['लेकिन'], 'परन्तु': ['लेकिन'], 'परंतु': ['लेकिन'], 'यदि': ['अगर'], 'तथा': ['और'], 'एवं': ['और'],
    'अथवा': ['या'], 'हेतु': ['के लिए'], 'पश्चात': ['बाद'], 'पश्चात्': ['बाद'], 'सम्भव': ['मुमकिन'], 'संभव': ['मुमकिन'], 'निश्चित': ['पक्का'], 'सम्बन्ध': ['रिश्ता'], 'संबंध': ['रिश्ता'], 'उद्देश्य': ['मक़सद'],
    'प्रभाव': ['असर'], 'परिवर्तन': ['बदलाव'], 'वृद्धि': ['बढ़ोतरी'], 'अवधि': ['समय'], 'दैनिक': ['रोज़ का'], 'मासिक': ['महीने की', 'महीने का'], 'वार्षिक': ['साल का', 'साल की'], 'शासन': ['सरकार'], 'लाभ': ['फ़ायदा'],
    'लाभार्थी': ['फ़ायदा पाने वाले'], 'हानि': ['नुक़सान'], 'कष्ट': ['तकलीफ़'], 'भय': ['डर'], 'प्रसन्न': ['ख़ुश'], 'इच्छा': ['मन', 'चाह'], 'आवेदन': ['अर्ज़ी'], 'प्रपत्र': ['फ़ॉर्म'], 'हस्ताक्षर': ['दस्तख़त'],
    'निःशुल्क': ['मुफ़्त'], 'शुल्क': ['फ़ीस'], 'अनुमति': ['इजाज़त'], 'सहमति': ['मंज़ूरी', 'हाँ'], 'सहमत': ['राज़ी'], 'गोपनीय': ['राज़', 'निजी'], 'स्वेच्छा': ['अपनी मर्ज़ी'], 'स्वैच्छिक': ['अपनी मर्ज़ी से'],
    'सर्वेक्षण': ['सर्वे'], 'मुख्य': ['सबसे बड़ा', 'ख़ास'], 'केवल': ['सिर्फ़'], 'द्वारा': ['से', 'की तरफ़ से'], 'वर्तमान': ['अभी का'], 'वर्तमान में': ['अभी'], 'अत्यधिक': ['बहुत ज़्यादा'], 'अल्प': ['थोड़ा'],
    'सम्पूर्ण': ['पूरा'], 'संपूर्ण': ['पूरा'], 'विवाह': ['शादी'], 'विवाहित': ['शादीशुदा'], 'पुत्र': ['बेटा'], 'पुत्री': ['बेटी'], 'माता': ['माँ'], 'पिता': ['पिताजी', 'पापा'], 'मृत्यु': ['मौत'], 'रोग': ['बीमारी'], 'रोगी': ['मरीज़'],
    'औषधि': ['दवा'], 'कृषि': ['खेती'], 'कृषक': ['किसान'], 'भूमि': ['ज़मीन'], 'आवास': ['मकान', 'घर'], 'नागरिक': ['लोग'], 'प्रक्रिया': ['तरीक़ा'], 'विधि': ['तरीक़ा'], 'उचित': ['ठीक'], 'अनुचित': ['ग़लत'], 'सत्य': ['सच'], 'असत्य': ['झूठ'],
  };
  const norm = w => w.replace(/\u093C/g, '').replace(/\u0901/g, '\u0902');
  const SWAPN = {}; for (const k in SWAP) SWAPN[norm(k)] = SWAP[k];
  let rank = null; // word -> rank in everyday spoken Hindi
  async function loadList() {
    if (rank) return; rank = new Map();
    try { const t = await (await fetch('hi.tsv')).text(); t.split('\n').forEach((l, i) => { const w = l.split('\t')[0]; if (w) { const n = norm(w); if (!rank.has(n)) rank.set(n, i + 1); } }); } catch (e) { toast('Could not load the word list. Rare words will not be marked.'); }
  }
  const aksharas = w => (w.match(/[\u0905-\u0939\u0958-\u0961]/g) || []).length;
  function wordInfo(w) {
    const n = norm(w), sw = SWAPN[n];
    if (sw) return { k: 'formal', alts: sw };
    const r = rank ? rank.get(n) : 0;
    const heavy = (w.match(/\u094D/g) || []).length >= 2 || aksharas(w) >= 6;
    if (rank && rank.size && aksharas(w) >= 2 && (!r || r > S.rareRank)) return { k: 'rare', r, heavy };
    if (heavy) return { k: 'heavy' };
    return null;
  }
  function sentences(text) { return text.split(/(?<=[।?!|.])\s+|\n+/).map(s => s.trim()).filter(Boolean); }
  function analyse(text) {
    const out = { sents: [], words: 0, rare: 0, formal: 0, heavy: 0, listRare: new Map(), listFormal: new Map() };
    for (const s of sentences(text)) {
      const toks = []; const re = /[\u0900-\u0963\u0966-\u097F\u200C\u200D]+/g; let m;
      while ((m = re.exec(s))) toks.push({ w: m[0], a: m.index, b: m.index + m[0].length, info: wordInfo(m[0]) });
      const nWords = toks.length; out.words += nWords;
      let score = 100 - Math.max(0, nWords - 10) * 2.2;
      toks.forEach(t => { if (!t.info) return; if (t.info.k === 'formal') { score -= 9; out.formal++; out.listFormal.set(t.w, (out.listFormal.get(t.w) || 0) + 1); } else if (t.info.k === 'rare') { score -= 6; out.rare++; out.listRare.set(t.w, (out.listRare.get(t.w) || 0) + 1); if (t.info.heavy) score -= 2; } else { score -= 3; out.heavy++; } });
      out.sents.push({ s, toks, n: nWords, score: Math.max(0, Math.min(100, Math.round(score))) });
    }
    const tw = out.sents.reduce((a, x) => a + Math.max(1, x.n), 0);
    out.score = out.sents.length ? Math.round(out.sents.reduce((a, x) => a + x.score * Math.max(1, x.n), 0) / tw) : null;
    out.avgLen = out.sents.length ? Math.round(10 * out.words / out.sents.length) / 10 : 0;
    return out;
  }
  const colour = sc => sc >= 80 ? '#68e1a0' : sc >= 60 ? '#ffd166' : '#ff6b6b';
  const word = sc => sc >= 80 ? 'easy' : sc >= 60 ? 'fair' : 'hard';
  const st = { res: null, view: 'in' };
  function render() {
    const r = st.res = analyse($('#src').value);
    $('#sScore').textContent = r.score == null ? '–' : r.score; $('#sLen').textContent = r.sents.length ? r.avgLen : '–'; $('#sRare').textContent = r.rare; $('#sFormal').textContent = r.formal;
    $('#sScore').style.color = r.score == null ? '' : colour(r.score);
    if (!r.sents.length) { $('#out').innerHTML = '<p style="color:var(--dim);font:14px system-ui">Your text will show here with its marks.</p>'; $('#sum').innerHTML = ''; return; }
    $('#out').innerHTML = `<div class="legend"><span style="background:rgba(255,179,92,.28)">bookish</span><span style="background:rgba(255,107,107,.22)">rare</span><span style="border-bottom:2px dotted rgba(190,150,255,.8)">heavy</span></div>` + r.sents.map((x, si) => {
      let h = '', i = 0; x.toks.forEach((t, ti) => { h += esc(x.s.slice(i, t.a)); h += t.info ? `<mark class="${t.info.k}" data-s="${si}" data-t="${ti}">${esc(t.w)}</mark>` : esc(t.w); i = t.b; }); h += esc(x.s.slice(i));
      return `<span class="sn" style="--c:${colour(x.score)}">${h}<small>${x.score} · ${word(x.score)} · ${x.n} words</small></span>`;
    }).join('');
    const hardest = r.sents.map((x, i) => [x, i]).sort((a, b) => a[0].score - b[0].score).slice(0, 3).filter(p => p[0].score < 80);
    const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w, n]) => `${esc(w)}${n > 1 ? ' ×' + n : ''}${k === 'formal' ? ' → ' + esc(SWAPN[norm(w)].join(' / ')) : ''}`).join(', ');
    $('#sum').innerHTML = `<h4>Overall</h4><p><b style="font-size:28px;color:${colour(r.score)}">${r.score}</b> out of 100, ${word(r.score)} to follow. ${r.sents.length} sentences, ${r.avgLen} words each on average${r.avgLen > S.longAt ? ', which is long for a survey question. Many guides suggest keeping questions under about 15 words' : ''}.</p><div class="meter"><i style="left:${r.score}%"></i></div>
      ${hardest.length ? `<h4>Fix these first</h4><ol>${hardest.map(([x]) => `<li lang="hi">${esc(x.s.length > 90 ? x.s.slice(0, 88) + '…' : x.s)} <small>(${x.score})</small></li>`).join('')}</ol>` : '<h4>Fix these first</h4><p>Every sentence reads easily.</p>'}
      ${r.listFormal.size ? `<h4>Bookish words</h4><p lang="hi">${top(r.listFormal, 'formal')}</p>` : ''}
      ${r.listRare.size ? `<h4>Rare in everyday speech</h4><p lang="hi">${top(r.listRare)}</p><p style="color:var(--dim);font-size:13px">Names and technical terms land here too. Keep the ones people know.</p>` : ''}`;
  }
  // tap a word to swap it
  let tip = null; const closeTip = () => { tip && tip.remove(); tip = null; };
  $('#out').addEventListener('click', e => {
    const m = e.target.closest('mark'); closeTip(); if (!m) return;
    const t = st.res.sents[+m.dataset.s].toks[+m.dataset.t], i = t.info;
    tip = el('div', 'tip'); document.body.appendChild(tip);
    const why = i.k === 'formal' ? 'A bookish word. Most people say:' : i.k === 'rare' ? (i.r ? `Rare in everyday speech (number ${i.r.toLocaleString()} in the list).` : 'Not in the list of everyday spoken words.') + ' Is there a plainer word?' : 'A long word with heavy consonant clusters, harder to read aloud.';
    tip.innerHTML = `<b lang="hi">${esc(t.w)}</b><br>${why}<div class="alts">${(i.alts || []).map(a => `<button class="chip" data-a="${esc(a)}" lang="hi">${esc(a)}</button>`).join('')}<button class="chip" data-x="1">Close</button></div>`;
    tip.querySelectorAll('[data-a]').forEach(b => b.onclick = () => swap(t.w, b.dataset.a, 1));
    tip.querySelector('[data-x]').onclick = closeTip;
  });
  function swap(from, to, times) {
    let t = $('#src').value, n = 0;
    const re = new RegExp('(?<![\\u0900-\\u097F])' + from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\u0900-\\u097F])', 'g');
    t = t.replace(re, m => (times && n >= times) ? m : (n++, to));
    $('#src').value = t; store.data.text = t; persist(); closeTip(); render(); return n;
  }
  $('#btnSwapAll').onclick = () => {
    if (!st.res) return; let n = 0;
    // a few need the words around them changed too, so they are left for a tap
    const ASK = new Set(['द्वारा', 'मुख्य', 'वार्षिक', 'दैनिक', 'सहमति', 'वर्तमान'].map(norm));
    let left = 0;
    for (const [w] of st.res.listFormal) { if (ASK.has(norm(w))) { left++; continue; } n += swap(w, SWAPN[norm(w)][0], 0); }
    toast(n ? `Swapped ${n} bookish word${n > 1 ? 's' : ''}.${left ? ` ${left} need the sentence reworded, so they are still marked.` : ''} Read it through once.` : 'No bookish words to swap.');
  };
  function setView(v) { st.view = v; closeTip(); document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); ['in', 'out', 'sum'].forEach(k => $('#v' + k[0].toUpperCase() + k.slice(1)).classList.toggle('on', k === v)); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm = 0; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { store.data.text = $('#src').value; persist(); render(); }, 400); });
  $('#btnRun').onclick = () => { render(); if (innerWidth < 900) setView('out'); };
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); render(); toast(fs[0].name + ' opened.'); } catch (e) { toast(e.message); } };
  $('#btnCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#src').value); toast('Copied.'); } catch (e) { toast('Could not copy here.'); } };
  $('#btnList').onclick = () => P.open('Everyday swaps', b => {
    P.note(b, `${Object.keys(SWAP).length} bookish words and the everyday words people tend to use instead. A swap can need a small change around it, like मासिक आय to महीने की कमाई.`);
    const t = el('div', ''); t.style.cssText = 'font:15px/1.9 "Noto Sans Devanagari",system-ui'; t.lang = 'hi';
    t.innerHTML = Object.entries(SWAP).map(([k, v]) => `${esc(k)} → ${esc(v.join(' / '))}`).join('<br>'); b.appendChild(t);
  });
  $('#btnSet').onclick = () => P.open('Sahaj', b => {
    P.range(b, 'Rare after rank', 'rareRank', 3000, 20000, 1000, v => v.toLocaleString(), 'Words less common than this in everyday spoken Hindi are marked rare.', render);
    P.range(b, 'Long sentence', 'longAt', 8, 30, 1, v => v + ' words', null, render);
    P.note(b, 'The score starts at 100 for each sentence and loses points for length past 10 words, bookish words, rare words and heavy clusters. It is a rough guide, not a published readability formula.');
    P.note(b, 'Word list: Hindi word frequencies from FrequencyWords by Hermit Dave, from OpenSubtitles, CC BY-SA 4.0.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = async () => { $('#start').hidden = true; $('#src').value = SAMPLE; await loadList(); render(); setView(innerWidth < 900 ? 'out' : 'in'); };
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.text) $('#src').value = store.data.text;
  setView('in'); render(); loadList().then(render);
  window.__sahaj = { analyse, render, swap, st, setView, loadList };
})();
