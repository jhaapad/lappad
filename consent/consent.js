/* Consent: which of the usual items a participant information sheet and consent form covers. Word rules, on the device. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { lang: 'en' };
  const store = Kit.store('consent.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const SAMPLE = `Participant Information Sheet

My name is Asha Rao and I am a PhD student at the Institute of Social Studies. I am doing a study on how families in this area use public transport.

You are hereby invited to participate in the aforementioned study. If you agree, I will ask you some questions about your daily travel. The interview will take about 40 minutes and, with your permission, will be audio recorded.

Your participation is voluntary. Your name will not be used in any report and the information will be kept confidential. The findings will be used in my thesis and may be published.

If you have any questions you can contact me on 98100 00000.

I agree to take part in this study.
Signature: __________   Date: ________`;
  // id, core?, label, find (English and Hindi), sentence to add in English, in Hindi
  const ITEMS = [
    ['who', 1, 'Who is doing the research', /\b(?:my name is|i am a|we are|researcher|university|institute|college|department|centre|center)\b|शोधकर्ता|विश्वविद्यालय|संस्थान|मेरा नाम/i, 'My name is [name]. I am a [role] at [institution].', 'मेरा नाम [नाम] है। मैं [संस्थान] में [पद] हूँ।'],
    ['purpose', 1, 'What the study is for', /\b(?:purpose|aim|objective|this study (?:is|looks|explores|asks)|study (?:on|about)|we want to (?:understand|learn|know)|to understand)\b|उद्देश्य|मक़?सद|अध्ययन\s*(?:का|के)/i, 'This study wants to understand [topic], so that [why it matters].', 'यह अध्ययन [विषय] को समझना चाहता है, ताकि [क्यों ज़रूरी है]।'],
    ['what', 1, 'What taking part involves', /\b(?:you will be asked|i will ask|we will ask|interview|questionnaire|survey|focus group|discussion|you will|taking part (?:means|involves))\b|पूछे?ंगे|बातचीत|प्रश्नावली|साक्षात्कार/i, 'If you agree, I will ask you questions about [topic] in a conversation.', 'अगर आप राज़ी हैं, तो मैं आपसे बातचीत में [विषय] के बारे में कुछ सवाल पूछूँगा/पूछूँगी।'],
    ['time', 1, 'How long it takes', /\b\d+\s*(?:minutes?|mins?|hours?|hrs?)\b|\bduration\b|\bhow long\b|मिनट|घंटे|समय\s*लगेगा/i, 'It will take about [number] minutes.', 'इसमें लगभग [संख्या] मिनट लगेंगे।'],
    ['vol', 1, 'Taking part is voluntary', /\bvoluntar|\byour (?:choice|decision)\b|\bfree to (?:decide|choose)\b|\bdo not have to\b|\bdon'?t have to\b|स्वेच्छा|अपनी\s*मर्ज़?ी|ज़?रूरी\s*नहीं/i, 'Taking part is your choice. You do not have to take part.', 'भाग लेना आपकी मर्ज़ी है। आपके लिए भाग लेना ज़रूरी नहीं है।'],
    ['stop', 1, 'The right to stop or skip questions, with no penalty', /\bwithdraw|\bstop (?:at )?any ?time|\bskip any question|\brefuse to answer|\bwithout (?:any )?(?:penalty|consequence|loss|giving a reason)|कभी\s*भी\s*(?:रोक|छोड़|बंद)|किसी\s*भी\s*सवाल\s*का\s*जवाब\s*न/i, 'You can skip any question, and you can stop at any time without giving a reason. This will not affect you in any way.', 'आप किसी भी सवाल का जवाब छोड़ सकते हैं, और बिना कारण बताए कभी भी रुक सकते हैं। इससे आप पर कोई असर नहीं पड़ेगा।'],
    ['risk', 1, 'Risks or discomfort', /\brisks?\b|\bdiscomfort|\bharm\b|\bupset|\bdistress|जोखिम|असुविधा|नुक़?सान|परेशानी/i, 'Some questions may feel personal. If any question makes you uncomfortable, you can skip it.', 'कुछ सवाल निजी लग सकते हैं। अगर कोई सवाल असहज लगे, तो आप उसे छोड़ सकते हैं।'],
    ['benefit', 0, 'Benefits, or that there is no direct benefit', /\bbenefit|\bno direct|\bhelp (?:us|others|future)\b|लाभ|फ़?ायदा/i, 'There is no direct benefit to you, but what you share may help [who].', 'इससे आपको सीधा कोई फ़ायदा नहीं है, पर आपकी बातें [किसकी] मदद कर सकती हैं।'],
    ['conf', 1, 'Privacy: names kept out, information kept private', /\bconfidential|\banonym|\bpseudonym|\bwill not (?:be )?(?:use|name|identify|share)|\bnot be (?:identified|named)|गोपनीय|नाम\s*(?:नहीं|गुप्त)|पहचान\s*नहीं/i, 'Your name will not appear in anything we write, and what you say will be kept private.', 'आपका नाम कहीं नहीं लिखा जाएगा, और आपकी बातें निजी रखी जाएँगी।'],
    ['store', 0, 'How data is stored, for how long, and who sees it', /\bstored?\b|\bstorage\b|\bkept (?:securely|safe|for)\b|\bdestroy|\bdelete[ds]? after\b|\bpassword|\bencrypt|\bonly (?:the )?research team\b|सुरक्षित\s*(?:रखा|रखी)|नष्ट/i, 'The notes and recordings will be kept on a locked, password-protected device, seen only by the research team, and deleted after [period].', 'नोट्स और रिकॉर्डिंग पासवर्ड वाले उपकरण में सुरक्षित रखी जाएँगी, सिर्फ़ शोध दल देखेगा, और [अवधि] के बाद मिटा दी जाएँगी।'],
    ['rec', 0, 'Recording, and asking first', /\brecord|\baudio\b|\bvideo\b|\bphotograph|रिकॉर्ड|फ़?ोटो/i, 'With your permission, I will record the conversation. You can ask me to stop recording at any time.', 'आपकी अनुमति से मैं बातचीत रिकॉर्ड करूँगा/करूँगी। आप कभी भी रिकॉर्डिंग रोकने को कह सकते हैं।'],
    ['pay', 0, 'Payment, costs or compensation', /\bcompensat|\breimburs|\bpayment|\bpaid\b|\bhonorarium|\btoken of (?:thanks|appreciation)|\bno cost\b|\bcost to you\b|मुआवज़?ा|भुगतान|ख़?र्च/i, 'There is no cost to you. [As thanks, you will receive …] / [You will not be paid for taking part.]', 'इसमें आपका कोई ख़र्च नहीं है। [धन्यवाद के रूप में …] / [भाग लेने के लिए कोई भुगतान नहीं होगा।]'],
    ['results', 0, 'How results will be used and shared', /\bresults?\b|\bfindings\b|\bpublish|\bthesis\b|\breport\b|\bdissertation|परिणाम|नतीजे|प्रकाशित|रिपोर्ट/i, 'The findings will be used in [thesis or report] and may be published, without names.', 'नतीजे [थीसिस या रिपोर्ट] में इस्तेमाल होंगे और बिना नाम के छप सकते हैं।'],
    ['future', 0, 'Any future use or sharing of the data', /\bfuture (?:research|studies|use)\b|\bshare(?:d)? (?:the )?(?:data|anonymi[sz]ed)|\barchive|\brepository\b|\bother researchers\b|भविष्य/i, 'The anonymised data [will / will not] be kept for future research or shared with other researchers.', 'बिना पहचान वाला डेटा भविष्य के शोध के लिए [रखा जाएगा / नहीं रखा जाएगा]।'],
    ['contact', 1, 'Whom to contact with questions', /\bcontact\b|\bphone\b|\bcall\b|\be-?mail\b|@|\b[6-9]\d{4}\s?\d{5}\b|संपर्क|फ़?ोन/i, 'If you have questions later, you can contact [name] on [phone] or [email].', 'बाद में कोई सवाल हो तो [नाम] से [फ़ोन] या [ईमेल] पर संपर्क करें।'],
    ['ethics', 0, 'An ethics committee and how to reach it', /\bethics? committee|\binstitutional (?:review|ethics)|\bIEC\b|\bIRB\b|\bethical approval|नैतिकता\s*समिति|एथिक्स/i, 'This study was approved by [committee name]. For concerns about your rights, contact them on [phone or email].', 'इस अध्ययन को [समिति का नाम] ने मंज़ूरी दी है। अपने अधिकारों से जुड़ी चिंता के लिए [फ़ोन या ईमेल] पर संपर्क करें।'],
    ['support', 0, 'Where to get support, for sensitive topics', /\bhelpline|\bcounsell?ing|\bsupport (?:service|line|organi[sz]ation)|\bTele-?MANAS\b|हेल्पलाइन|परामर्श/i, 'If talking about this brings up difficult feelings, you can contact [support service].', 'अगर इस बातचीत से मन भारी हो, तो आप [सहायता सेवा] से संपर्क कर सकते हैं।'],
    ['agree', 1, 'A consent statement to sign, thumbprint or say', /\bi (?:agree|consent)\b|\bsignature\b|\bthumb ?(?:print|impression)\b|\bverbal consent\b|सहमत|हस्ताक्षर|अँ?ंगूठ/i, 'I have understood this information and I agree to take part. Signature or thumbprint: ____ Date: ____', 'मैंने यह जानकारी समझ ली है और मैं भाग लेने के लिए राज़ी हूँ। हस्ताक्षर या अँगूठा: ____ तारीख़: ____'],
    ['copy', 0, 'A copy for the participant to keep', /\bcopy (?:of this|for you)|\bkeep (?:a|this) copy|\bkeep this sheet\b|प्रति\s*(?:रखें|दी)/i, 'You can keep a copy of this sheet.', 'यह पत्र अपने पास रख सकते हैं।'],
    ['questions', 0, 'A chance to ask questions first', /\bask (?:any )?questions\b|\bany questions\b|\bquestions before\b|सवाल\s*पूछ/i, 'Please ask me anything before you decide.', 'फ़ैसला करने से पहले आप मुझसे कुछ भी पूछ सकते हैं।'],
  ];
  const JARGON = /\b(?:hereby|herein|hereto|aforementioned|aforesaid|pursuant|notwithstanding|whereas|thereof|therein|heretofore|shall|indemnif\w*|in accordance with|said study|undersigned)\b/gi;
  const st = { res: null, view: 'in' };
  function sentences(t) { return t.split(/(?<=[.!?।])\s+|\n+/).map(s => s.trim()).filter(Boolean); }
  function analyse(text) {
    const ss = sentences(text), found = {};
    ITEMS.forEach(([id, core, label, re]) => { const s = ss.find(x => re.test(x)); if (s) found[id] = s; });
    const words = s => (s.match(/[\p{L}\p{N}']+/gu) || []).length;
    const long = ss.filter(s => words(s) > 25);
    const jargon = [...new Set((text.match(JARGON) || []).map(w => w.toLowerCase()))];
    return { found, long, jargon, core: ITEMS.filter(i => i[1]).length, coreHave: ITEMS.filter(i => i[1] && found[i[0]]).length, have: Object.keys(found).length };
  }
  function render() {
    const t = $('#src').value, r = st.res = analyse(t);
    if (!t.trim()) { $('#out').innerHTML = '<p style="color:var(--dim)">Paste a form to see the checklist.</p>'; ['sCore', 'sAll', 'sLong'].forEach(i => $('#' + i).textContent = '–'); $('#sJargon').textContent = 0; return; }
    $('#sCore').textContent = r.coreHave + '/' + r.core; $('#sAll').textContent = r.have + '/' + ITEMS.length; $('#sLong').textContent = r.long.length; $('#sJargon').textContent = r.jargon.length;
    const hi = S.lang === 'hi';
    let h = `<div class="lang"><span style="color:var(--dim);font-size:13px;align-self:center">Sentences to add in</span><button data-l="en" aria-pressed="${!hi}">English</button><button data-l="hi" aria-pressed="${hi}">हिंदी</button></div>`;
    const missing = ITEMS.filter(i => !r.found[i[0]]), have = ITEMS.filter(i => r.found[i[0]]);
    h += `<h4>Missing · ${missing.length}</h4>` + (missing.length ? missing.map(i => `<div class="it no"><span class="m">✗</span><div><b>${esc(i[2])}${i[1] ? '<span class="core">core</span>' : ''}</b><div class="add">${esc(hi ? i[5] : i[4])}<br><button class="chip" data-add="${i[0]}">Add to the form</button></div></div></div>`).join('') : '<p>Everything on the list is there.</p>');
    h += `<h4>Found · ${have.length}</h4>` + have.map(i => `<div class="it ok"><span class="m">✓</span><div><b>${esc(i[2])}${i[1] ? '<span class="core">core</span>' : ''}</b><q>${esc(r.found[i[0]].slice(0, 160))}</q></div></div>`).join('');
    if (r.long.length || r.jargon.length) h += `<h4>Easier to read</h4>` + (r.long.length ? `<p>${r.long.length} sentence${r.long.length > 1 ? 's are' : ' is'} over 25 words. Split ${r.long.length > 1 ? 'them' : 'it'} in two:</p><ul>${r.long.slice(0, 5).map(s => `<li>${esc(s.slice(0, 150))}${s.length > 150 ? '…' : ''}</li>`).join('')}</ul>` : '') + (r.jargon.length ? `<p>Legal words that most people would not use: <b>${r.jargon.map(esc).join(', ')}</b>. Say it the way you would say it aloud.</p>` : '');
    $('#out').innerHTML = h;
    $('#out').querySelectorAll('[data-l]').forEach(b => b.onclick = () => { S.lang = b.dataset.l; persist(); render(); });
    $('#out').querySelectorAll('[data-add]').forEach(b => b.onclick = () => { const it = ITEMS.find(i => i[0] === b.dataset.add); $('#src').value = $('#src').value.replace(/\s*$/, '') + '\n\n' + (S.lang === 'hi' ? it[5] : it[4]); store.data.text = $('#src').value; persist(); render(); toast('Added at the end. Fill in the parts in square brackets.'); });
  }
  function setView(v) { st.view = v; document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); ['in', 'out'].forEach(k => $('#v' + k[0].toUpperCase() + k.slice(1)).classList.toggle('on', k === v)); }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setView(b.dataset.v));
  let tm = 0; $('#src').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { store.data.text = $('#src').value; persist(); render(); }, 400); });
  $('#btnRun').onclick = () => { render(); if (innerWidth < 900) setView('out'); };
  $('#btnOpen').onclick = async () => { const fs = await Files.pick('.txt,.md,.docx,.odt'); if (!fs.length) return; try { $('#src').value = await Files.text(fs[0]); render(); toast(fs[0].name + ' opened.'); if (innerWidth < 900) setView('out'); } catch (e) { toast(e.message); } };
  $('#btnCopyMissing').onclick = async () => {
    if (!st.res) return; const miss = ITEMS.filter(i => !st.res.found[i[0]]); if (!miss.length) return toast('Nothing missing.');
    const s = miss.map(i => `${i[2]}:\n${S.lang === 'hi' ? i[5] : i[4]}`).join('\n\n');
    try { await navigator.clipboard.writeText(s); toast('Copied ' + miss.length + ' sentences to add.'); } catch (e) { toast('Could not copy here.'); }
  };
  $('#btnList').onclick = () => P.open('What it looks for', b => {
    P.note(b, 'These are the items most ethics committees ask a participant information sheet and consent form to cover, drawn from common guidance such as the ICMR National Ethical Guidelines (2017) for India. Your own committee\'s checklist may ask for more, such as specific wording for children, for sensitive topics, or for biological samples.');
    P.note(b, ITEMS.map(i => (i[1] ? '<b>' : '') + esc(i[2]) + (i[1] ? '</b> (core)' : '')).join('<br>'));
  });
  $('#btnSet').onclick = () => P.open('Consent', b => {
    P.opts(b, 'Sentences to add in', 'lang', [['en', 'English'], ['hi', 'हिंदी']], 'The Hindi sentences use everyday words. Fill in the parts in square brackets.', render);
    P.note(b, 'Each item is found by its usual words, in English or Hindi. A form can cover an item in other words, so read the missing list as questions, not verdicts.');
  });
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; $('#src').value = SAMPLE; render(); setView(innerWidth < 900 ? 'out' : 'in'); };
  if (store.data.seen) $('#start').hidden = true;
  if (store.data.text) $('#src').value = store.data.text;
  setView('in'); render();
  window.__consent = { analyse, render, setView, ITEMS };
})();
