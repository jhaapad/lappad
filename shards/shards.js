/* Shards: Shamir secret sharing over GF(256), with printable cards, checksummed codes and QR codes. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { n: 5, k: 3, pad: true, qr: true };
  const store = Kit.store('shards.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);

  /* ---------- GF(256) arithmetic (AES field, generator 3) ---------- */
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  (function () { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x ^= (x << 1) ^ ((x & 0x80) ? 0x11b : 0); x &= 0xff; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
  const mul = (a, b) => (a && b) ? EXP[LOG[a] + LOG[b]] : 0;
  const div = (a, b) => a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0;
  function split(bytes, n, k) {
    const shares = Array.from({ length: n }, () => new Uint8Array(bytes.length)), co = new Uint8Array(k - 1);
    for (let i = 0; i < bytes.length; i++) {
      crypto.getRandomValues(co);
      for (let x = 1; x <= n; x++) { let y = 0; for (let j = k - 2; j >= 0; j--) y = mul(y ^ co[j], x); shares[x - 1][i] = y ^ bytes[i]; }
    }
    return shares;
  }
  // Lagrange interpolation at zero
  function combine(parts) {
    const len = parts[0].y.length, out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      let s = 0;
      for (let a = 0; a < parts.length; a++) {
        let num = 1, den = 1;
        for (let b = 0; b < parts.length; b++) if (a !== b) { num = mul(num, parts[b].x); den = mul(den, parts[a].x ^ parts[b].x); }
        s ^= mul(parts[a].y[i], div(num, den));
      }
      out[i] = s;
    }
    return out;
  }

  /* ---------- codes ---------- */
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function b32(bytes) { let bits = 0, v = 0, o = ''; for (const b of bytes) { v = (v << 8) | b; bits += 8; while (bits >= 5) { o += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) o += B32[(v << (5 - bits)) & 31]; return o; }
  function unb32(s) {
    s = s.toUpperCase().replace(/[O]/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V').replace(/[^0-9A-Z]/g, '');
    const o = []; let bits = 0, v = 0;
    for (const c of s) { const i = B32.indexOf(c); if (i < 0) return null; v = ((v << 5) | i) & 0xffffff; bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } }
    return new Uint8Array(o);
  }
  function crc16(b) { let c = 0xffff; for (const x of b) { c ^= x << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c; }
  const group = s => s.match(/.{1,4}/g).join('-');
  const setName = (a, b) => b32([a, b]).slice(0, 4);
  function encode(set, k, x, hash, y) {
    const b = new Uint8Array(7 + y.length + 2); b.set([1, set[0], set[1], k, x, hash[0], hash[1]]); b.set(y, 7);
    const c = crc16(b.subarray(0, b.length - 2)); b[b.length - 2] = c >> 8; b[b.length - 1] = c & 255;
    return group(b32(b));
  }
  function decode(text) {
    const b = unb32(text || ''); if (!b || b.length < 10) return { err: text && text.replace(/\W/g, '').length > 4 ? 'too short' : '' };
    const c = crc16(b.subarray(0, b.length - 2));
    if (b[b.length - 2] !== c >> 8 || b[b.length - 1] !== (c & 255)) return { err: 'typo somewhere' };
    if (b[0] !== 1) return { err: 'unknown format' };
    return { set: setName(b[1], b[2]), k: b[3], x: b[4], hash: [b[5], b[6]], y: b.slice(7, b.length - 2) };
  }
  async function sha(b) { return new Uint8Array(await crypto.subtle.digest('SHA-256', b)); }
  function payload(text) {
    const raw = new TextEncoder().encode(text);
    if (!S.pad) { const o = new Uint8Array(raw.length + 1); o[0] = 0; o.set(raw, 1); return o; }
    const len = Math.ceil((raw.length + 3) / 16) * 16, o = new Uint8Array(len); crypto.getRandomValues(o);
    o[0] = 1; o[1] = raw.length >> 8; o[2] = raw.length & 255; o.set(raw, 3); return o;
  }
  function unpayload(b) {
    if (b[0] === 0) return new TextDecoder().decode(b.subarray(1));
    if (b[0] === 1) { const n = (b[1] << 8) | b[2]; if (n > b.length - 3) return null; return new TextDecoder().decode(b.subarray(3, 3 + n)); }
    return null;
  }

  /* ---------- split ---------- */
  const st = { codes: [], set: '', made: false };
  function fillSelects() {
    const n = $('#n'), k = $('#k');
    n.innerHTML = ''; for (let i = 2; i <= 10; i++) n.appendChild(new Option(i + ' cards', i)); n.value = S.n;
    k.innerHTML = ''; for (let i = 2; i <= S.n; i++) k.appendChild(new Option(`any ${i}`, i)); k.value = Math.min(S.k, S.n);
    S.k = +k.value; explain();
  }
  function explain() {
    $('#why').innerHTML = `Makes <b>${S.n}</b> cards. Any <b>${S.k}</b> of them unlock the secret. With ${S.k - 1} or fewer, it cannot be worked out at all. You can lose ${S.n - S.k} card${S.n - S.k === 1 ? '' : 's'} and still get it back.`;
  }
  $('#n').onchange = () => { S.n = +$('#n').value; if (S.k > S.n) S.k = S.n; persist(); fillSelects(); };
  $('#k').onchange = () => { S.k = +$('#k').value; persist(); explain(); };
  async function make() {
    const text = $('#secret').value; if (!text.trim()) { toast('Type the secret first.'); $('#secret').focus(); return; }
    const pl = payload(text), h = await sha(pl), set = crypto.getRandomValues(new Uint8Array(2));
    const ys = split(pl, S.n, S.k);
    st.codes = ys.map((y, i) => encode(set, S.k, i + 1, h, y)); st.set = setName(set[0], set[1]); st.label = $('#label').value.trim();
    // check straight away that a random handful of cards brings the secret back
    const pick = [...st.codes.keys()].sort(() => Math.random() - .5).slice(0, S.k).map(i => decode(st.codes[i]));
    const back = await join(pick);
    if (back.text !== text) { toast('Something went wrong while checking. Nothing was made.'); st.codes = []; return; }
    st.made = true; drawCards();
    $('#why').innerHTML = `<span class="ok">Checked: cards ${pick.map(p => p.x).sort((a, b) => a - b).join(', ')} brought the secret back.</span> Print them, or copy each code somewhere different. Then clear this page.`;
    $('#btnPrint').disabled = $('#btnText').disabled = false;
  }
  function qrCanvas(text) {
    const q = qrcode(0, 'M'); q.addData(text.replace(/-/g, '')); q.make();
    const n = q.getModuleCount(), m = 4, c = el('canvas'); c.width = c.height = (n + m * 2) * 4; c.className = 'qr';
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let cc = 0; cc < n; cc++) if (q.isDark(r, cc)) g.fillRect((cc + m) * 4, (r + m) * 4, 4, 4);
    return c;
  }
  function drawCards() {
    const b = $('#cards'); b.innerHTML = '';
    const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    st.codes.forEach((code, i) => {
      const c = el('div', 'sc');
      c.innerHTML = `<h3>${esc(st.label || 'Secret')}</h3><div class="meta">Card ${i + 1} of ${S.n} · any ${S.k} unlock it · set ${st.set}</div>`;
      if (S.qr) c.appendChild(qrCanvas(code));
      c.appendChild(el('div', 'code', esc(code)));
      c.appendChild(el('div', 'foot', `Made ${esc(date)}. To unlock, bring ${S.k} cards from set ${st.set} together and open jhaapad.github.io/lappad/shards, then choose Join.`));
      const cp = el('button', 'cp', 'Copy'); cp.onclick = () => navigator.clipboard && navigator.clipboard.writeText(code).then(() => toast(`Card ${i + 1} copied.`)); c.appendChild(cp);
      b.appendChild(c);
    });
  }
  $('#btnGo').onclick = () => st.mode === 'join' ? tryJoin(true) : make();
  $('#btnPrint').onclick = () => window.print();
  $('#btnText').onclick = () => {
    if (!confirm('One file with every card in it can unlock the secret by itself. Save it anyway? Keep the cards apart afterwards.')) return;
    const t = st.codes.map((c, i) => `${st.label || 'Secret'} · card ${i + 1} of ${S.n} · any ${S.k} unlock it · set ${st.set}\n${c}\n`).join('\n');
    Kit.download(new Blob([t + '\nJoin at jhaapad.github.io/lappad/shards\n'], { type: 'text/plain' }), `shards-${st.set}.txt`);
  };
  $('#btnClear').onclick = () => {
    $('#secret').value = ''; $('#label').value = ''; st.codes = []; st.made = false; $('#cards').innerHTML = ''; explain(); $('#btnPrint').disabled = $('#btnText').disabled = true;
    $('#inputs').innerHTML = ''; addBox(); addBox(); addBox(); $('#out').innerHTML = ''; toast('Cleared.');
  };

  /* ---------- join ---------- */
  async function join(parts) {
    if (!parts.length) return { need: 0 };
    const k = parts[0].k, seen = new Map(); parts.forEach(p => seen.set(p.x, p));
    const uniq = [...seen.values()];
    if (uniq.length < k) return { need: k - uniq.length, k };
    const pl = combine(uniq.slice(0, k)), h = await sha(pl);
    if (h[0] !== uniq[0].hash[0] || h[1] !== uniq[0].hash[1]) return { err: 'These cards do not fit together. One may be from an older set with the same name.' };
    return { text: unpayload(pl), k };
  }
  function addBox(v) {
    const b = el('div', 'box'), i = el('input'); i.placeholder = 'Card code'; i.autocomplete = 'off'; i.spellcheck = false; i.value = v || '';
    const s = el('small'); i.oninput = () => tryJoin(); b.append(i, s); $('#inputs').appendChild(b); return i;
  }
  async function tryJoin(loud) {
    const boxes = [...$('#inputs').querySelectorAll('.box')], parts = [];
    boxes.forEach(b => {
      const i = b.querySelector('input'), s = b.querySelector('small'), d = decode(i.value);
      if (d.err !== undefined) { s.className = d.err ? 'bad' : ''; s.textContent = d.err; return; }
      s.className = 'ok'; s.textContent = `card ${d.x} · ${d.set}`; parts.push(d);
    });
    const out = $('#out');
    if (!parts.length) { out.innerHTML = ''; if (loud) toast('Type or scan a card first.'); return; }
    const sets = [...new Set(parts.map(p => p.set))];
    if (sets.length > 1) { out.innerHTML = `<p class="bad">These cards come from ${sets.length} different sets (${sets.join(', ')}). Use cards from one set.</p>`; return; }
    const r = await join(parts);
    if (r.need) { out.innerHTML = `<p class="why">Set ${sets[0]}: ${parts.length} card${parts.length > 1 ? 's' : ''} so far. ${r.need} more needed.</p>`; if (boxes.every(b => b.querySelector('input').value)) addBox(); return; }
    if (r.err || r.text == null) { out.innerHTML = `<p class="bad">${esc(r.err || 'Could not read the secret.')}</p>`; return; }
    out.innerHTML = `<p class="ok">Unlocked with ${r.k} cards from set ${sets[0]}.</p>`;
    const rv = el('div', 'reveal', esc(r.text)); out.appendChild(rv);
    const rb = el('div', 'rowbtns'); out.appendChild(rb);
    P.button(rb, 'Copy', () => navigator.clipboard && navigator.clipboard.writeText(r.text).then(() => toast('Copied.')));
    P.button(rb, 'Hide', () => { rv.textContent = '••••••••'; });
  }
  $('#addBox').onclick = () => addBox().focus();
  const vid = $('#vid'); let stream = null, scanning = false;
  $('#scan').onclick = async () => {
    if (scanning) return stopScan();
    if (!('BarcodeDetector' in window)) return toast('This browser cannot scan codes. Type the code under the square instead.');
    try {
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      vid.srcObject = stream; vid.hidden = false; await vid.play(); scanning = true; $('#scan').textContent = 'Stop scanning';
      const loop = async () => {
        if (!scanning) return;
        try {
          const f = await det.detect(vid);
          for (const c of f) {
            const d = decode(c.rawValue);
            if (!d.err && d.y) {
              const ins = [...$('#inputs').querySelectorAll('input')];
              if (!ins.some(i => decode(i.value).x === d.x && decode(i.value).set === d.set)) { const e = ins.find(i => !i.value) || addBox(); e.value = group(c.rawValue.replace(/\W/g, '')); toast(`Card ${d.x} read.`); if (navigator.vibrate) navigator.vibrate(60); tryJoin(); }
            }
          }
        } catch (e) {}
        setTimeout(loop, 250);
      };
      loop();
    } catch (e) { toast('The camera could not start. Type the code instead.'); stopScan(); }
  };
  function stopScan() { scanning = false; vid.hidden = true; $('#scan').textContent = 'Scan a card'; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; }

  /* ---------- tabs and settings ---------- */
  function tab(m) {
    st.mode = m; $('#split').hidden = m !== 'split'; $('#join').hidden = m !== 'join';
    $('#tabSplit').setAttribute('aria-pressed', m === 'split'); $('#tabJoin').setAttribute('aria-pressed', m === 'join');
    $('#btnGo').textContent = m === 'split' ? 'Make the cards' : 'Unlock'; $('#btnPrint').hidden = $('#btnText').hidden = m !== 'split';
    if (m !== 'join') stopScan();
  }
  $('#tabSplit').onclick = () => tab('split'); $('#tabJoin').onclick = () => tab('join');
  $('#btnSet').onclick = () => P.open('Shards', b => {
    P.toggle(b, 'Hide how long the secret is', 'pad', 'Pads every card to a multiple of 16 characters, so a card does not give away that the secret is short.');
    P.toggle(b, 'Print a square code on each card', 'qr', 'Lets a phone scan the card instead of typing.');
    P.grp(b, 'How it works');
    P.note(b, 'Each character of your secret becomes a point on a random curve. Every card holds one point. With enough points the curve, and so the secret, can be traced back; with one too few, every possible secret fits equally well. This is Shamir\'s secret sharing (1979).');
    P.note(b, 'Each card has a check built in, so a typo shows up straight away, and a fingerprint of the secret, so cards from the wrong set are caught.');
    P.note(b, 'Nothing is sent or saved. Closing the page forgets the secret. Keep a note of which person or place has which card.');
  });
  P.onclose = () => { if (st.made) drawCards(); };
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); };
  if (store.data.seen) $('#start').hidden = true;
  if (location.hash === '#join') tab('join'); else tab('split');
  fillSelects(); addBox(); addBox(); addBox();
  window.__shards = { S, st, split, combine, encode, decode, join, make, tab, addBox, tryJoin, b32, unb32 };
})();
