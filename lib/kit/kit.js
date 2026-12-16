/* Small shared helpers for lappad experiments: settings panels, toasts, downloads, screen wake. */
window.Kit = (function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastT;
  function toast(t, ms) { const e = $('#toast'); if (!e) return; e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms || 3200); }
  function store(key, defaults) {
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) {}
    const set = Object.assign({}, defaults, saved.set || {});
    const data = saved.data || {};
    function save() { try { localStorage.setItem(key, JSON.stringify({ set, data })); return true; } catch (e) { return false; } }
    return { set, data, save, reset() { Object.keys(set).forEach(k => delete set[k]); Object.assign(set, defaults); save(); } };
  }
  function panel(S, persist) {
    const P = {};
    P.open = (title, build) => { $('#panelTitle').textContent = title; const b = $('#panelBody'); b.innerHTML = ''; build(b); $('#panel').hidden = false; P.onopen && P.onopen(); };
    P.close = () => { $('#panel').hidden = true; P.onclose && P.onclose(); };
    $('#btnClose').onclick = P.close;
    $('#panel').addEventListener('click', e => { if (e.target.id === 'panel') P.close(); });
    P.grp = (b, t) => b.appendChild(el('div', 'grp', esc(t)));
    P.note = (b, t) => b.appendChild(el('p', '', t));
    P.opts = (b, label, key, choices, help, after) => {
      const s = el('div', 'set'); s.appendChild(el('div', 'lab', `<span>${esc(label)}</span>`));
      const o = el('div', 'opts');
      choices.forEach(([v, t]) => {
        const bt = el('button', S[key] === v ? 'on' : '', esc(t));
        bt.onclick = () => { S[key] = v; [...o.children].forEach(x => x.classList.remove('on')); bt.classList.add('on'); persist(); after && after(v); };
        o.appendChild(bt);
      });
      s.appendChild(o); if (help) s.appendChild(el('div', 'help', esc(help))); b.appendChild(s); return s;
    };
    P.range = (b, label, key, min, max, step, fmt, help, after) => {
      const s = el('div', 'set'), lab = el('div', 'lab', `<span>${esc(label)}</span><span>${esc(fmt(S[key]))}</span>`);
      const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = S[key]; i.setAttribute('aria-label', label);
      i.oninput = () => { S[key] = +i.value; lab.lastChild.textContent = fmt(+i.value); after && after(+i.value); };
      i.onchange = persist;
      s.append(lab, i); if (help) s.appendChild(el('div', 'help', esc(help))); b.appendChild(s); return s;
    };
    P.toggle = (b, label, key, help, after) => {
      const s = el('label', 'set toggle'), t = el('div', '', `<div>${esc(label)}</div>` + (help ? `<div class="help">${esc(help)}</div>` : ''));
      const i = el('input'); i.type = 'checkbox'; i.checked = !!S[key];
      i.onchange = () => { S[key] = i.checked; persist(); after && after(i.checked); };
      s.append(t, i); b.appendChild(s); return s;
    };
    P.button = (b, label, fn, cls) => { const bt = el('button', cls || 'chip', esc(label)); bt.onclick = fn; b.appendChild(bt); return bt; };
    return P;
  }
  function download(blob, name) {
    const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  async function share(blob, name, title) {
    try {
      const f = new File([blob], name, { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title }); return true; }
    } catch (e) { if (e && e.name === 'AbortError') return true; }
    download(blob, name); return false;
  }
  let lock = null, wantLock = false;
  async function wake(on) {
    wantLock = on;
    if (!on) { try { lock && lock.release(); } catch (e) {} lock = null; return; }
    if (!('wakeLock' in navigator)) return;
    try { lock = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (wantLock && document.visibilityState === 'visible') wake(true); });
  const clock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const stamp = d => { d = d || new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
  const when = t => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return { $, el, esc, toast, store, panel, download, share, wake, clock, stamp, when };
})();
