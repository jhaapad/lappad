/* Kin: Hindi kinship terms for any relation, both ways, and a genealogy labelled from any ego. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const store = Kit.store('kin.v1', { ego: 'm', fam: null, egoId: null }), S = store.set;

  // ---------- the terms ----------
  // Steps: F father, M mother, B brother, Z sister (prefix e elder, y younger), S son, D daughter, H husband, W wife.
  // A key may start with m: or f: when the term depends on whether ego is a man or a woman.
  const T = {
    'F': ['पिता', 'pita', 'papa, pitaji, abba, bauji'], 'M': ['माँ', 'maa', 'mata, mummy, ammi'],
    'F F': ['दादा', 'dada'], 'F M': ['दादी', 'dadi'], 'M F': ['नाना', 'nana'], 'M M': ['नानी', 'nani'],
    'F F F': ['परदादा', 'pardada'], 'F F M': ['परदादी', 'pardadi'], 'M M F': ['परनाना', 'parnana'], 'M M M': ['परनानी', 'parnani'], 'F M F': ['परनाना', 'parnana', 'father’s mother’s father; some say pardada'], 'M F F': ['परनाना', 'parnana'], 'F M M': ['परनानी', 'parnani'], 'M F M': ['परनानी', 'parnani'],
    'F eB': ['ताऊ', 'tau', 'also tauji, bade papa'], 'F yB': ['चाचा', 'chacha', 'also chachaji'], 'F B': ['चाचा या ताऊ', 'chacha or tau', 'chacha if younger than your father, tau if elder'],
    'F eB W': ['ताई', 'tai'], 'F yB W': ['चाची', 'chachi'], 'F B W': ['चाची या ताई', 'chachi or tai'],
    'F Z': ['बुआ', 'bua', 'also phuphi, phupho'], 'F Z H': ['फूफा', 'phupha', 'also phuphaji'],
    'M B': ['मामा', 'mama'], 'M B W': ['मामी', 'mami'], 'M Z': ['मौसी', 'mausi', 'also masi, khala'], 'M Z H': ['मौसा', 'mausa', 'also masad, khalu'],
    'F F B': ['दादा', 'dada', 'chhote or bade dada'], 'F F Z': ['बुआ दादी', 'bua dadi'], 'M M Z': ['नानी', 'nani', 'mausi nani'], 'M F B': ['नाना', 'nana'], 'M M B': ['मामा नाना', 'mama nana'], 'F M B': ['मामा दादा', 'mama dada'],
    'B': ['भाई', 'bhai'], 'eB': ['भैया', 'bhaiya', 'elder brother; also dada, bhaiji'], 'yB': ['भाई', 'bhai', 'younger brother, called by name'],
    'Z': ['बहन', 'bahan'], 'eZ': ['दीदी', 'didi', 'elder sister; also jiji, aapa'], 'yZ': ['बहन', 'bahan', 'younger sister, called by name'],
    'eB W': ['भाभी', 'bhabhi'], 'yB W': ['भाभी', 'bhabhi', 'a younger brother’s wife is often called bahu or by name'], 'B W': ['भाभी', 'bhabhi'],
    'eZ H': ['जीजा', 'jija', 'also jijaji'], 'yZ H': ['बहनोई', 'bahnoi'], 'Z H': ['जीजा', 'jija', 'bahnoi in general'],
    'S': ['बेटा', 'beta'], 'D': ['बेटी', 'beti'], 'S W': ['बहू', 'bahu'], 'D H': ['दामाद', 'damad', 'also jamai'],
    'S S': ['पोता', 'pota'], 'S D': ['पोती', 'poti'], 'D S': ['नाती', 'nati', 'also dohta'], 'D D': ['नातिन', 'natin', 'also dohti'],
    'S S S': ['परपोता', 'parpota'], 'S S D': ['परपोती', 'parpoti'], 'D D S': ['परनाती', 'parnati'], 'S D S': ['परनाती', 'parnati'], 'D S S': ['परपोता', 'parpota'],
    'S S W': ['पोत बहू', 'pot bahu'], 'D S W': ['नात बहू', 'nat bahu'], 'S D H': ['पोती दामाद', 'poti damad'], 'D D H': ['नातिन दामाद', 'natin damad'],
    'B S': ['भतीजा', 'bhatija'], 'B D': ['भतीजी', 'bhatiji'], 'Z S': ['भांजा', 'bhanja'], 'Z D': ['भांजी', 'bhanji'],
    'B S W': ['भतीज बहू', 'bhatij bahu'], 'Z S W': ['भांज बहू', 'bhanj bahu'], 'B D H': ['भतीजी दामाद', 'bhatiji damad'], 'Z D H': ['भांजी दामाद', 'bhanji damad'],
    'F B S': ['चचेरा भाई', 'chachera bhai'], 'F B D': ['चचेरी बहन', 'chacheri bahan'], 'F Z S': ['फुफेरा भाई', 'phuphera bhai'], 'F Z D': ['फुफेरी बहन', 'phupheri bahan'],
    'M B S': ['ममेरा भाई', 'mamera bhai'], 'M B D': ['ममेरी बहन', 'mameri bahan'], 'M Z S': ['मौसेरा भाई', 'mausera bhai'], 'M Z D': ['मौसेरी बहन', 'mauseri bahan'],
    'H': ['पति', 'pati', 'also called by no name: unke papa, ye'], 'W': ['पत्नी', 'patni', 'also gharwali, biwi'],
    'H F': ['ससुर', 'sasur', 'called papaji or babuji'], 'H M': ['सास', 'saas', 'called mummyji or ammaji'], 'W F': ['ससुर', 'sasur'], 'W M': ['सास', 'saas'],
    'H eB': ['जेठ', 'jeth', 'husband’s elder brother'], 'H yB': ['देवर', 'devar', 'husband’s younger brother'], 'H B': ['जेठ या देवर', 'jeth or devar', 'jeth if elder than your husband, devar if younger'],
    'H eB W': ['जेठानी', 'jethani'], 'H yB W': ['देवरानी', 'devrani'], 'H B W': ['जेठानी या देवरानी', 'jethani or devrani'],
    'H Z': ['ननद', 'nanad'], 'H Z H': ['ननदोई', 'nandoi'], 'H eZ': ['ननद', 'nanad', 'also badi nanad'], 'H yZ': ['ननद', 'nanad'],
    'W B': ['साला', 'saala'], 'W B W': ['सलहज', 'salhaj'], 'W Z': ['साली', 'saali'], 'W Z H': ['साढ़ू', 'saadhu', 'also sadhu bhai'], 'W eB': ['साला', 'saala', 'often called bhaisahab'], 'W eZ': ['साली', 'saali', 'an elder one is often called didi'],
    'H F F': ['ददिया ससुर', 'dadiya sasur'], 'H F M': ['ददिया सास', 'dadiya saas'], 'H M F': ['ननिया ससुर', 'naniya sasur'], 'H M M': ['ननिया सास', 'naniya saas'],
    'W F F': ['ददिया ससुर', 'dadiya sasur'], 'W F M': ['ददिया सास', 'dadiya saas'],
    'H B S': ['भतीजा', 'bhatija'], 'H B D': ['भतीजी', 'bhatiji'], 'H Z S': ['भांजा', 'bhanja'], 'H Z D': ['भांजी', 'bhanji'], 'W B S': ['भतीजा', 'bhatija', 'saale ka beta'], 'W Z S': ['भांजा', 'bhanja', 'saali ka beta'], 'W B D': ['भतीजी', 'bhatiji'], 'W Z D': ['भांजी', 'bhanji'],
    'S W F': ['समधी', 'samdhi'], 'S W M': ['समधन', 'samdhan'], 'D H F': ['समधी', 'samdhi'], 'D H M': ['समधन', 'samdhan'],
    'F W': ['सौतेली माँ', 'sauteli maa', 'when she is not your mother'], 'M H': ['सौतेले पिता', 'sautele pita', 'when he is not your father'],
    'm:B W': ['भाभी', 'bhabhi'], 'f:B W': ['भाभी', 'bhabhi'],
    'H F B': ['चचिया ससुर', 'chachiya sasur'], 'H F B W': ['चचिया सास', 'chachiya saas'], 'H M B': ['ममिया ससुर', 'mamiya sasur'], 'H M Z': ['मौसिया सास', 'mausiya saas'],
  };
  const SEX = { F: 'm', M: 'f', B: 'm', Z: 'f', S: 'm', D: 'f', H: 'm', W: 'f' };
  const EN = { F: 'father', M: 'mother', B: 'brother', Z: 'sister', S: 'son', D: 'daughter', H: 'husband', W: 'wife' };
  const base = t => t.replace(/^[ey]/, '');
  const plain = path => path.map(base);
  function lookup(path, ego) {
    if (!path.length) return ['आप', 'aap', 'you'];
    const k1 = path.join(' '), k2 = plain(path).join(' ');
    for (const k of [ego + ':' + k1, k1, ego + ':' + k2, k2]) if (T[k]) return T[k];
    return null;
  }
  /** A term for any path: the table if it knows it, otherwise built up as "mama ka beta". */
  function term(path, ego) {
    const hit = lookup(path, ego); if (hit) return { dev: hit[0], rom: hit[1], note: hit[2] || '', exact: true };
    // longest known start, then the rest one step at a time
    let i = path.length - 1; while (i > 0 && !lookup(path.slice(0, i), ego)) i--;
    let cur = lookup(path.slice(0, i), ego) || ['', ''], dev = cur[0], rom = cur[1];
    for (let j = i; j < path.length; j++) { const b = base(path[j]), one = T[b] || T[path[j]]; const fem = SEX[b] === 'f'; dev = (dev ? dev + (fem ? ' की ' : ' का ') : '') + one[0]; rom = (rom ? rom + (fem ? ' ki ' : ' ka ') : '') + one[1]; }
    return { dev, rom, note: 'no single word for this; this is how it is said', exact: false };
  }
  /** The same relation seen from the other end: what they call you. */
  function reverse(path, ego) {
    const sexes = [ego].concat(path.map(t => SEX[base(t)])), inv = [];
    for (let k = path.length - 1; k >= 0; k--) {
      const t = path[k], b = base(t), prev = sexes[k];
      let r;
      if (b === 'F' || b === 'M') r = prev === 'm' ? 'S' : 'D';
      else if (b === 'S' || b === 'D') r = prev === 'm' ? 'F' : 'M';
      else if (b === 'H' || b === 'W') r = prev === 'm' ? 'H' : 'W';
      else { r = prev === 'm' ? 'B' : 'Z'; if (t[0] === 'e') r = 'y' + r; else if (t[0] === 'y') r = 'e' + r; }
      inv.push(r);
    }
    return { path: inv, ego: sexes[sexes.length - 1] };
  }
  const english = path => path.length ? 'Your ' + path.map(t => (t[0] === 'e' ? 'elder ' : t[0] === 'y' ? 'younger ' : '') + EN[base(t)]).join('’s ') : 'You';

  // ---------- the calculator ----------
  let path = [];
  const STEPS = [['F', 'Father', 'पिता'], ['M', 'Mother', 'माँ'], ['eB', 'Elder brother', 'बड़ा भाई'], ['yB', 'Younger brother', 'छोटा भाई'], ['eZ', 'Elder sister', 'बड़ी बहन'], ['yZ', 'Younger sister', 'छोटी बहन'], ['S', 'Son', 'बेटा'], ['D', 'Daughter', 'बेटी'], ['H', 'Husband', 'पति'], ['W', 'Wife', 'पत्नी'], ['B', 'Brother', 'age not known'], ['Z', 'Sister', 'age not known']];
  $('#steps').innerHTML = STEPS.map(s => `<button data-s="${s[0]}">${s[1]}<small>${s[2]}</small></button>`).join('');
  $('#steps').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; path.push(b.dataset.s); render(); };
  function cur() { return path.length ? SEX[base(path[path.length - 1])] : S.ego; }
  function render() {
    // a spouse step needs the right partner: a man has a wife, a woman a husband
    $('#steps').querySelector('[data-s=H]').disabled = cur() === 'f' ? false : true;
    $('#steps').querySelector('[data-s=W]').disabled = cur() === 'm' ? false : true;
    $('#path').textContent = english(path);
    if (!path.length) { $('#term').innerHTML = '<div class="note">Tap the steps to reach a relative, like Father, then Elder brother, then Wife.</div>'; return; }
    const t = term(path, S.ego), r = reverse(path, S.ego), rt = term(r.path, r.ego);
    $('#term').innerHTML = `<div class="dev">${esc(t.dev)}</div><div class="rom">${esc(t.rom)}</div>${t.note ? `<div class="note">${esc(t.note)}</div>` : ''}
      <div class="back">${SEX[base(path[path.length - 1])] === 'f' ? 'She' : 'He'} calls you <b>${esc(rt.dev)}</b> <span style="color:var(--dim)">${esc(rt.rom)}</span></div>`;
  }
  document.querySelectorAll('[data-ego]').forEach(b => b.onclick = () => { S.ego = b.dataset.ego; store.save(); document.querySelectorAll('[data-ego]').forEach(x => x.classList.toggle('on', x === b)); path = []; render(); });
  $('#btnUndo').onclick = () => { path.pop(); render(); };
  $('#btnClear').onclick = () => { path = []; render(); };
  $('#btnSay').onclick = () => { if (!path.length) return; const u = new SpeechSynthesisUtterance(term(path, S.ego).dev); u.lang = 'hi-IN'; speechSynthesis.cancel(); speechSynthesis.speak(u); };
  $('#btnQuiz').onclick = () => {
    if (!$('#fam').hidden) tab();
    const keys = Object.keys(T).filter(k => !k.includes(':') && k.split(' ').length >= 2 && !/ou | ya /.test(T[k][1]) && !T[k][0].includes('या'));
    const k = keys[Math.floor(Math.random() * keys.length)], right = T[k][0];
    const opts = new Set([right]); while (opts.size < 4) { const o = T[keys[Math.floor(Math.random() * keys.length)]][0]; opts.add(o); }
    const p = k.split(' '); S.ego = p[0] === 'H' ? 'f' : p[0] === 'W' ? 'm' : S.ego;
    $('#path').textContent = english(p) + '?';
    $('#term').innerHTML = `<div class="quiz">${[...opts].sort(() => Math.random() - .5).map(o => `<button class="chip" data-q="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
    $('#term').querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const ok = b.dataset.q === right; b.style.background = ok ? '#2f6b45' : '#6b2f2f'; toast(ok ? 'Right: ' + right + ' (' + T[k][1] + ')' : 'It is ' + right + ' (' + T[k][1] + ')', 3000); setTimeout(() => $('#btnQuiz').click(), ok ? 900 : 2200); });
  };

  // ---------- a family ----------
  let fam = S.fam || [], egoId = S.egoId;
  const byId = id => fam.find(p => p.id === id);
  const save = () => { S.fam = fam; S.egoId = egoId; store.save(); };
  /** Everyone directly related to p, with the step from p to them. */
  function links(p) {
    const out = [];
    if (p.father && byId(p.father)) out.push([byId(p.father), 'F']);
    if (p.mother && byId(p.mother)) out.push([byId(p.mother), 'M']);
    fam.forEach(q => { if (q.id !== p.id && (q.father === p.id || q.mother === p.id)) out.push([q, q.sex === 'm' ? 'S' : 'D']); });
    const sp = spouseOf(p); if (sp) out.push([sp, sp.sex === 'm' ? 'H' : 'W']);
    fam.forEach(q => { if (q.id === p.id) return; const shared = (p.father && q.father === p.father) || (p.mother && q.mother === p.mother); if (!shared) return;
      let t = q.sex === 'm' ? 'B' : 'Z'; if (p.born && q.born && p.born !== q.born) t = (q.born < p.born ? 'e' : 'y') + t; out.push([q, t]); });
    return out;
  }
  function spouseOf(p) { if (p.spouse && byId(p.spouse)) return byId(p.spouse); return fam.find(q => q.spouse === p.id) || null; }
  /** Shortest chain of steps from ego to everyone else. */
  function paths(ego) {
    const res = new Map([[ego.id, []]]), q = [ego];
    while (q.length) { const p = q.shift(); for (const [n, t] of links(p)) if (!res.has(n.id)) { res.set(n.id, res.get(p.id).concat(t)); q.push(n); } }
    return res;
  }
  function generations(ego) {
    const gen = new Map([[ego.id, 0]]), q = [ego];
    while (q.length) { const p = q.shift(); for (const [n, t] of links(p)) if (!gen.has(n.id)) { const b = base(t); gen.set(n.id, gen.get(p.id) + (b === 'F' || b === 'M' ? -1 : b === 'S' || b === 'D' ? 1 : 0)); q.push(n); } }
    fam.forEach(p => { if (!gen.has(p.id)) gen.set(p.id, 0); });
    return gen;
  }
  function drawTree() {
    const svg = $('#tree');
    if (!fam.length) { svg.setAttribute('width', 10); svg.setAttribute('height', 10); svg.innerHTML = ''; $('#famOut').innerHTML = '<p style="color:var(--dim)">Add the first person, then their parents, spouse and children.</p>'; return; }
    const ego = byId(egoId) || fam[0]; egoId = ego.id;
    const gen = generations(ego), ps = paths(ego);
    const gs = [...new Set(gen.values())].sort((a, b) => a - b);
    const rows = gs.map(g => fam.filter(p => gen.get(p.id) === g));
    // order each row: couples side by side, children under their parents, a few sweeps
    const xs = new Map(); rows.forEach(r => r.forEach((p, i) => xs.set(p.id, i)));
    for (let sweep = 0; sweep < 4; sweep++) rows.forEach((r, ri) => {
      r.forEach(p => { const par = [p.father, p.mother].filter(id => xs.has(id) && rows[ri - 1] && rows[ri - 1].some(q => q.id === id)); if (par.length) p._k = par.reduce((a, id) => a + xs.get(id), 0) / par.length; else { const sp = spouseOf(p); p._k = sp && xs.has(sp.id) ? xs.get(sp.id) + (p.sex === 'f' ? .1 : -.1) : xs.get(p.id); } });
      r.sort((a, b) => a._k - b._k);
      // keep spouses next to each other
      for (let i = 0; i < r.length; i++) { const sp = spouseOf(r[i]); if (!sp) continue; const j = r.indexOf(sp); if (j > i + 1) { r.splice(j, 1); r.splice(i + 1, 0, sp); } }
      let x = 0; r.forEach((p, i) => { const left = r[i - 1]; x += i === 0 ? 0 : (left && spouseOf(left) === p ? 1 : 1.3); xs.set(p.id, x); });
    });
    const CW = 120, RH = 120, PAD = 60, maxX = Math.max(...[...xs.values()]), W = (maxX + 1) * CW + PAD * 2, H = rows.length * RH + 40;
    const px = p => PAD + xs.get(p.id) * CW + CW / 2, py = p => 40 + gs.indexOf(gen.get(p.id)) * RH;
    let s = '';
    // marriage lines and descent lines
    const done = new Set();
    fam.forEach(p => { const sp = spouseOf(p); if (sp && !done.has(p.id)) { done.add(p.id); done.add(sp.id); s += `<line x1="${px(p)}" y1="${py(p)}" x2="${px(sp)}" y2="${py(sp)}" stroke="#ffb35c" stroke-width="2"/><line x1="${px(p)}" y1="${py(p) + 4}" x2="${px(sp)}" y2="${py(sp) + 4}" stroke="#ffb35c" stroke-width="2"/>`; } });
    const kids = new Map(); fam.forEach(c => { const key = [c.father, c.mother].filter(Boolean).sort().join('|'); if (!key) return; if (!kids.has(key)) kids.set(key, []); kids.get(key).push(c); });
    kids.forEach((cs, key) => { const pars = key.split('|').map(byId).filter(Boolean); if (!pars.length) return; const mx = pars.reduce((a, p) => a + px(p), 0) / pars.length, my = py(pars[0]) + 2, cy = py(cs[0]) - 40;
      s += `<path d="M${mx} ${my}V${cy}" stroke="#aaa" fill="none"/>`; const lx = Math.min(mx, ...cs.map(px)), rx = Math.max(mx, ...cs.map(px)); s += `<path d="M${lx} ${cy}H${rx}" stroke="#aaa"/>`; cs.forEach(c => s += `<path d="M${px(c)} ${cy}V${py(c) - 20}" stroke="#aaa"/>`); });
    fam.forEach(p => {
      const x = px(p), y = py(p), isEgo = p.id === ego.id, col = isEgo ? '#ffb35c' : p.sex === 'm' ? '#6fb8ff' : '#ff8aa8';
      const shape = p.sex === 'm' ? `<path d="M${x} ${y - 20}L${x + 20} ${y + 16}H${x - 20}Z" fill="${col}"/>` : `<circle cx="${x}" cy="${y}" r="18" fill="${col}"/>`;
      const dead = p.dead ? `<path d="M${x - 22} ${y + 18}L${x + 22} ${y - 22}" stroke="#fff" stroke-width="2"/>` : '';
      const t = ps.has(p.id) ? (isEgo ? { dev: 'ego' } : term(ps.get(p.id), ego.sex)) : { dev: 'not linked' };
      s += `<g class="node" data-id="${p.id}">${shape}${dead}<text x="${x}" y="${y + 36}" text-anchor="middle">${esc(p.name)}${p.born ? ' · ' + p.born : ''}</text><text class="t" x="${x}" y="${y + 52}" text-anchor="middle">${esc(t.dev)}</text></g>`;
    });
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = s;
    $('#ego').innerHTML = fam.map(p => `<option value="${p.id}" ${p.id === ego.id ? 'selected' : ''}>From ${esc(p.name)}'s side</option>`).join('');
    $('#famOut').innerHTML = `<table class="t"><tr><th>Person</th><th>Relation</th><th>Term</th></tr>${fam.filter(p => p.id !== ego.id).map(p => { const pa = ps.get(p.id); const t = pa ? term(pa, ego.sex) : null; return `<tr><td>${esc(p.name)}</td><td>${pa ? esc(english(pa).replace(/^Your/, ego.name + '’s')) : 'not linked'}</td><td>${t ? esc(t.dev) + ' <span style="color:var(--dim)">' + esc(t.rom) + '</span>' : ''}</td></tr>`; }).join('')}</table>`;
    save();
  }
  $('#tree').addEventListener('click', e => { const g = e.target.closest('.node'); if (g) edit(byId(g.dataset.id)); });
  $('#ego').onchange = () => { egoId = $('#ego').value; drawTree(); };
  let editing = null;
  function edit(p) {
    editing = p || null; const d = $('#dlg');
    $('#dlgTitle').textContent = p ? 'Change ' + p.name : 'Add a person';
    $('#pName').value = p ? p.name : ''; d.querySelectorAll('[name=sex]').forEach(r => r.checked = r.value === (p ? p.sex : 'm'));
    $('#pBorn').value = p && p.born || ''; $('#pDead').checked = !!(p && p.dead);
    const opt = (sel, sex) => '<option value="">none</option>' + fam.filter(q => (!p || q.id !== p.id) && (!sex || q.sex === sex)).map(q => `<option value="${q.id}" ${sel === q.id ? 'selected' : ''}>${esc(q.name)}</option>`).join('');
    $('#pFather').innerHTML = opt(p && p.father, 'm'); $('#pMother').innerHTML = opt(p && p.mother, 'f'); const sp = p && spouseOf(p); $('#pSpouse').innerHTML = opt(sp && sp.id);
    $('#btnDel').hidden = !p; d.showModal();
  }
  $('#dlg').addEventListener('close', () => {
    const v = $('#dlg').returnValue;
    if (v === 'del' && editing) { const id = editing.id; fam = fam.filter(q => q.id !== id); fam.forEach(q => { if (q.father === id) q.father = null; if (q.mother === id) q.mother = null; if (q.spouse === id) q.spouse = null; }); drawTree(); return; }
    if (v !== 'ok') return;
    const p = editing || { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) };
    p.name = $('#pName').value.trim() || 'Someone'; p.sex = $('#dlg').querySelector('[name=sex]:checked').value; p.born = +$('#pBorn').value || null; p.dead = $('#pDead').checked;
    p.father = $('#pFather').value || null; p.mother = $('#pMother').value || null;
    const sp = $('#pSpouse').value || null; fam.forEach(q => { if (q.spouse === p.id) q.spouse = null; }); p.spouse = sp; if (sp) { const q = byId(sp); if (q) q.spouse = p.id; }
    if (!editing) { fam.push(p); if (!egoId) egoId = p.id; }
    drawTree();
  });
  $('#btnAdd').onclick = () => edit(null);
  function tab() { const fv = $('#fam').hidden; $('#fam').hidden = !fv; $('#calc').hidden = fv; $('#btnTab').textContent = fv ? 'Any relation' : 'Family'; if (fv) drawTree(); }
  $('#btnTab').onclick = tab;
  const DEMO = () => { const P = (id, name, sex, born, father, mother, spouse, dead) => ({ id, name, sex, born, father, mother, spouse, dead: !!dead });
    return [P('a', 'Ramesh', 'm', 1950, null, null, 'b', 1), P('b', 'Kamla', 'f', 1955, null, null, 'a'), P('c', 'Suresh', 'm', 1975, 'a', 'b', 'd'), P('d', 'Sunita', 'f', 1978, null, null, 'c'), P('e', 'Mahesh', 'm', 1980, 'a', 'b', 'f'), P('f', 'Rekha', 'f', 1983, null, null, 'e'), P('g', 'Geeta', 'f', 1977, 'a', 'b', 'h'), P('h', 'Vinod', 'm', 1972, null, null, 'g'), P('i', 'Amit', 'm', 2002, 'c', 'd'), P('j', 'Pooja', 'f', 2005, 'c', 'd'), P('k', 'Rohan', 'm', 2008, 'e', 'f'), P('l', 'Neha', 'f', 2004, 'h', 'g')]; };
  const loadDemo = () => { fam = DEMO(); egoId = 'i'; if ($('#fam').hidden) tab(); else drawTree(); };
  $('#btnDemo').onclick = () => { $('#start').hidden = true; loadDemo(); };
  $('#btnDemo2').onclick = loadDemo;
  $('#btnSvg').onclick = () => { const svg = $('#tree').outerHTML.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" style="background:#13100c"'); Kit.download(new Blob([svg], { type: 'image/svg+xml' }), 'family.svg'); };
  $('#btnCsv').onclick = () => { if (!fam.length) return; const ego = byId(egoId), ps = paths(ego), q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['name', 'sex', 'born', 'relation_to_' + ego.name, 'hindi_term', 'roman']].concat(fam.map(p => { const pa = ps.get(p.id), t = p.id === ego.id ? null : pa ? term(pa, ego.sex) : null; return [p.name, p.sex, p.born, p.id === ego.id ? 'ego' : pa ? english(pa).replace(/^Your /, '') : 'not linked', t ? t.dev : '', t ? t.rom : '']; }));
    Kit.download(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }), 'family-terms.csv'); };
  $('#btnJson').onclick = () => Kit.download(new Blob([JSON.stringify({ kin: 1, egoId, fam }, null, 1)], { type: 'application/json' }), 'family.json');
  $('#btnLoad').onclick = async () => { const fs = await Files.pick('.json'); if (!fs.length) return; try { const j = JSON.parse(await fs[0].text()); fam = j.fam || []; egoId = j.egoId; drawTree(); } catch (e) { toast('That file is not a Kin family.'); } };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; store.save(); };
  if (store.data.seen) $('#start').hidden = true;
  document.querySelectorAll('[data-ego]').forEach(x => x.classList.toggle('on', x.dataset.ego === S.ego));
  render();
  window.__kin = { term, reverse, english, setPath: p => { path = p; render(); }, paths: () => { const e = byId(egoId); return [...paths(e)].map(([id, pa]) => byId(id).name + ':' + term(pa, e.sex).dev); } };
})();
