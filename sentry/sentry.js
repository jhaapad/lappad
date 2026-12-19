/* Sentry: background model + changed-pixel share inside a chosen area; on movement, a burst of three JPEGs is saved to IndexedDB. */
(function () {
  'use strict';
  const { $, el, esc, toast } = Kit;
  const D = { sens: 0.012, delay: 10, burst: true, alarm: false, dark: false, facing: 'environment', area: [.08, .12, .92, .88], cool: 4 };
  const store = Kit.store('sentry.v1', D), S = store.set, persist = () => store.save();
  const P = Kit.panel(S, persist);
  const view = $('#view'), vg = view.getContext('2d'), work = el('canvas'), wg = work.getContext('2d', { willReadFrequently: true });
  const st = { src: null, stream: null, on: false, armed: false, armAt: 0, t0: 0, bg: null, level: 0, events: 0, lastEv: 0, demo: null, raf: 0, hot: null, session: 0 };

  /* ---------- storage ---------- */
  let dbp = null;
  function db() { if (!dbp) dbp = new Promise((res, rej) => { const r = indexedDB.open('sentry', 1); r.onupgradeneeded = () => r.result.createObjectStore('shots', { keyPath: 'id', autoIncrement: true }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return dbp; }
  async function put(rec) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('shots', 'readwrite'); tx.objectStore('shots').add(rec); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
  async function all() { const d = await db(); return new Promise((res, rej) => { const r = d.transaction('shots').objectStore('shots').getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function clear() { const d = await db(); return new Promise(res => { const tx = d.transaction('shots', 'readwrite'); tx.objectStore('shots').clear(); tx.oncomplete = res; }); }

  /* ---------- watching ---------- */
  function analyse() {
    const src = st.src, sw = src.videoWidth || src.width, sh = src.videoHeight || src.height; if (!sw) return 0;
    const W = 120, H = Math.round(120 * sh / sw); work.width = W; work.height = H; wg.drawImage(src, 0, 0, W, H);
    const px = wg.getImageData(0, 0, W, H).data, n = W * H, g = new Float32Array(n);
    for (let i = 0; i < n; i++) g[i] = px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11;
    // ignore overall brightness drift (clouds, auto exposure) by matching the means first
    if (!st.bg || st.bg.length !== n) { st.bg = Float32Array.from(g); st.W = W; st.H = H; return 0; }
    let mg = 0, mb = 0; for (let i = 0; i < n; i++) { mg += g[i]; mb += st.bg[i]; } const off = (mg - mb) / n;
    const [ax, ay, bx, by] = S.area, x0 = Math.floor(ax * W), x1 = Math.ceil(bx * W), y0 = Math.floor(ay * H), y1 = Math.ceil(by * H);
    let hit = 0, tot = 0; const hot = new Uint8Array(n);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; tot++; if (Math.abs(g[i] - off - st.bg[i]) > 30) { hit++; hot[i] = 1; } }
    for (let i = 0; i < n; i++) st.bg[i] += (g[i] - st.bg[i]) * (hot[i] ? 0.01 : 0.08);
    st.hot = hot; return tot ? hit / tot : 0;
  }
  function tick(now) {
    if (!st.on) return;
    if (st.demo) st.demo.tick(now);
    const lv = analyse(); st.level = st.level * .6 + lv * .4;
    if (st.armed && now > st.armAt) {
      if (lv > S.sens && now - st.lastEv > S.cool * 1000) trigger(now, lv);
    }
    if (!S.dark || !st.armed) draw();
    status(now);
    st.raf = requestAnimationFrame(tick);
  }
  async function trigger(now, lv) {
    st.lastEv = now; st.events++; store.data.events = (store.data.events || 0) + 1; persist();
    if (S.alarm) siren();
    const shots = [grab()];
    if (S.burst) { await wait(500); shots.push(grab()); await wait(600); shots.push(grab()); }
    const t = Date.now(), blobs = await Promise.all(shots.map(c => new Promise(r => c.toBlob(r, 'image/jpeg', .75))));
    for (let i = 0; i < blobs.length; i++) if (blobs[i]) await put({ t, k: i, amount: +lv.toFixed(3), session: st.session, demo: !!st.demo, blob: blobs[i] }).catch(() => toast('Storage is full. Clear old photos.'));
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function grab() { const src = st.src, sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, k = Math.min(1, 960 / sw), c = el('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k); const g = c.getContext('2d'); g.drawImage(src, 0, 0, c.width, c.height); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, c.height - 26, 230, 26); g.fillStyle = '#fff'; g.font = '15px system-ui'; g.fillText(new Date().toLocaleString(), 8, c.height - 8); return c; }
  let ac = null;
  function siren() { try { ac = ac || new AudioContext(); const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = 'square'; for (let i = 0; i < 8; i++) o.frequency.setValueAtTime(i % 2 ? 660 : 990, t + i * .25); g.gain.setValueAtTime(.25, t); g.gain.setValueAtTime(0, t + 2); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 2.05); } catch (e) {} }

  /* ---------- screen ---------- */
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), r = view.getBoundingClientRect();
    if (view.width !== Math.round(r.width * d) || view.height !== Math.round(r.height * d)) { view.width = Math.round(r.width * d); view.height = Math.round(r.height * d); }
    const W = view.width, H = view.height; vg.fillStyle = '#000'; vg.fillRect(0, 0, W, H);
    if (!st.src) { vg.fillStyle = 'rgba(255,255,255,.5)'; vg.font = `${15 * d}px system-ui`; vg.textAlign = 'center'; vg.fillText('Press Start watching', W / 2, H / 2); return; }
    const sw = st.src.videoWidth || st.src.width, sh = st.src.videoHeight || st.src.height; if (!sw) return;
    const k = Math.min(W / sw, H / sh), b = { x: (W - sw * k) / 2, y: (H - sh * k) / 2, w: sw * k, h: sh * k }; st.box = b;
    vg.save(); if (S.facing === 'user' && !st.demo) { vg.translate(W, 0); vg.scale(-1, 1); } vg.drawImage(st.src, b.x, b.y, b.w, b.h); vg.restore();
    if (st.hot && st.W) { vg.fillStyle = 'rgba(255,92,138,.45)'; const cw = b.w / st.W, ch = b.h / st.H; for (let i = 0; i < st.hot.length; i++) if (st.hot[i]) vg.fillRect(b.x + (i % st.W) * cw, b.y + Math.floor(i / st.W) * ch, cw + .5, ch + .5); }
    const [ax, ay, bx, by] = S.area; vg.strokeStyle = st.armed ? '#ff5c8a' : '#7df9ff'; vg.lineWidth = 2 * d; vg.setLineDash([8 * d, 6 * d]); vg.strokeRect(b.x + ax * b.w, b.y + ay * b.h, (bx - ax) * b.w, (by - ay) * b.h); vg.setLineDash([]);
    [[ax, ay], [bx, ay], [ax, by], [bx, by]].forEach(([x, y]) => { vg.fillStyle = '#7df9ff'; vg.beginPath(); vg.arc(b.x + x * b.w, b.y + y * b.h, 7 * d, 0, 7); vg.fill(); });
    const lvw = Math.min(1, st.level / (S.sens * 2)); vg.fillStyle = 'rgba(0,0,0,.5)'; vg.fillRect(12 * d, 12 * d, 120 * d, 10 * d); vg.fillStyle = st.level > S.sens ? '#ff5c8a' : '#7df9ff'; vg.fillRect(12 * d, 12 * d, 120 * d * lvw, 10 * d); vg.fillStyle = '#fff'; vg.fillRect(12 * d + 60 * d, 9 * d, 2 * d, 16 * d);
  }
  function status(now) {
    const s = !st.on ? 'Off' : !st.armed ? 'Ready' : now < st.armAt ? Math.ceil((st.armAt - now) / 1000) + ' s' : 'Watching';
    $('#sState').textContent = s; $('#sEvents').textContent = st.events;
    $('#sLast').textContent = st.lastEv ? new Date(Date.now() - (now - st.lastEv)).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '–';
    $('#sTime').textContent = st.armed && now > st.armAt ? Kit.clock((now - st.armAt) / 1000) : '–';
    $('#hint').textContent = !st.on ? '' : !st.armed ? 'Drag the corners to choose the area to watch. Pink shows movement.' : now < st.armAt ? 'Leave now. Watching starts when the count ends.' : '';
    if (S.dark && st.armed) $('#blackClock').textContent = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  let drag = -1;
  view.addEventListener('pointerdown', e => { const b = st.box; if (!b || st.armed) return; const d = Math.min(2, devicePixelRatio || 1), r = view.getBoundingClientRect(), x = ((e.clientX - r.left) * d - b.x) / b.w, y = ((e.clientY - r.top) * d - b.y) / b.h, [ax, ay, bx, by] = S.area; const c = [[ax, ay], [bx, ay], [ax, by], [bx, by]]; drag = c.findIndex(([cx, cy]) => Math.hypot((cx - x) * b.w, (cy - y) * b.h) < 30 * d); if (drag >= 0) view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', e => { if (drag < 0) return; const b = st.box, d = Math.min(2, devicePixelRatio || 1), r = view.getBoundingClientRect(), x = Math.max(0, Math.min(1, ((e.clientX - r.left) * d - b.x) / b.w)), y = Math.max(0, Math.min(1, ((e.clientY - r.top) * d - b.y) / b.h)); const a = S.area; if (drag % 2 === 0) a[0] = Math.min(x, a[2] - .1); else a[2] = Math.max(x, a[0] + .1); if (drag < 2) a[1] = Math.min(y, a[3] - .1); else a[3] = Math.max(y, a[1] + .1); });
  view.addEventListener('pointerup', () => { if (drag >= 0) persist(); drag = -1; });
  let lastTap = 0; $('#black').addEventListener('pointerup', () => { const n = performance.now(); if (n - lastTap < 400) { $('#black').hidden = true; } lastTap = n; });

  /* ---------- controls ---------- */
  async function openCam() {
    if (st.stream) st.stream.getTracks().forEach(t => t.stop());
    try { st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: S.facing, width: { ideal: 1280 } }, audio: false }); }
    catch (e) { toast('The camera could not start. Try the demo.'); return false; }
    const v = $('#cam'); v.srcObject = st.stream; await v.play(); st.src = v; st.demo = null; st.bg = null; return true;
  }
  async function on() { if (!st.on) { if (!st.demo && !(await openCam())) return false; st.on = true; cancelAnimationFrame(st.raf); st.raf = requestAnimationFrame(tick); } return true; }
  async function arm() {
    if (st.armed) return disarm();
    if (!(await on())) return;
    st.armed = true; st.session = Date.now(); st.events = 0; st.lastEv = 0; st.armAt = performance.now() + (st.demo ? 2 : S.delay) * 1000;
    $('#btnArm').textContent = 'Stop watching'; $('#btnArm').classList.add('on'); Kit.wake(true);
    if (S.dark) setTimeout(() => { if (st.armed) $('#black').hidden = false; }, (st.demo ? 2 : S.delay) * 1000);
  }
  async function disarm() {
    st.armed = false; $('#btnArm').textContent = 'Start watching'; $('#btnArm').classList.remove('on'); $('#black').hidden = true; Kit.wake(false);
    const n = st.events; if (n) { toast(`${n} movement${n > 1 ? 's' : ''} while you were away.`, 4000); setTimeout(() => seen(st.session), 400); } else toast('Nothing moved.');
  }
  $('#btnArm').onclick = arm;
  $('#btnFlip').onclick = async () => { S.facing = S.facing === 'user' ? 'environment' : 'user'; persist(); $('#btnFlip').textContent = S.facing === 'user' ? 'Back camera' : 'Front camera'; if (st.on && !st.demo) await openCam(); };
  $('#btnDemo').onclick = () => {
    if (st.stream) { st.stream.getTracks().forEach(t => t.stop()); st.stream = null; }
    const c = el('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); let t0 = null;
    st.demo = { tick(now) {
      if (t0 == null) t0 = now; const t = (now - t0) / 1000;
      g.fillStyle = '#c9b79c'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#8b6b4a'; g.fillRect(0, 300, 640, 180);
      g.fillStyle = '#ddd'; g.fillRect(380, 200, 160, 110); g.fillStyle = '#222'; g.fillRect(390, 210, 140, 85); g.fillStyle = '#b33'; g.fillRect(120, 250, 70, 60);
      const cyc = t % 9; if (cyc > 4 && cyc < 7) { const x = -120 + (cyc - 4) / 3 * 900; g.fillStyle = '#3a3a3a'; g.beginPath(); g.ellipse(x, 230, 38, 110, 0, 0, 7); g.fill(); g.beginPath(); g.arc(x, 100, 30, 0, 7); g.fill(); }
      const noise = (Math.sin(t * 13) + 1) * 2; g.fillStyle = `rgba(0,0,0,${noise / 100})`; g.fillRect(0, 0, 640, 480);
    } };
    st.src = c; st.bg = null; st.demo.tick(0); $('#start').hidden = true; store.data.seen = 1; persist();
    toast('A drawn room. Someone walks past every few seconds.'); on().then(() => { if (!st.armed) arm(); });
  };

  /* ---------- what happened ---------- */
  async function seen(session) {
    let recs = []; try { recs = await all(); } catch (e) { return toast('Photos could not be read on this browser.'); }
    const groups = new Map(); recs.forEach(r => { const k = r.session + ':' + r.t; if (!groups.has(k)) groups.set(k, { t: r.t, session: r.session, demo: r.demo, amount: r.amount, shots: [] }); groups.get(k).shots[r.k] = r.blob; });
    const evs = [...groups.values()].sort((a, b) => b.t - a.t), urls = [];
    P.open('What moved', b => {
      if (!evs.length) { P.note(b, 'Nothing has been caught yet.'); return; }
      const sessions = [...new Set(evs.map(e => e.session))];
      P.note(b, `${evs.length} movement${evs.length > 1 ? 's' : ''} saved over ${sessions.length} watch${sessions.length > 1 ? 'es' : ''}.${session ? ' The newest watch is at the top.' : ''}`);
      evs.slice(0, 60).forEach(e => {
        const d = el('div', 'ev'); d.innerHTML = `<b>${esc(new Date(e.t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit' }))}</b> <small style="color:var(--dim)">${Math.round(e.amount * 100)}% of the area changed${e.demo ? ' · demo' : ''}</small>`;
        const row = el('div', 'row'); e.shots.forEach(bl => { if (!bl) return; const u = URL.createObjectURL(bl); urls.push(u); const im = el('img'); im.src = u; im.alt = 'Snapshot'; im.onclick = () => { const z = el('div', 'big'); z.innerHTML = `<img src="${u}" alt="">`; z.onclick = () => z.remove(); document.body.appendChild(z); }; row.appendChild(im); });
        d.appendChild(row); b.appendChild(d);
      });
      const rb = el('div', 'rowbtns'); b.appendChild(rb);
      P.button(rb, 'Save as one sheet', () => sheet(evs));
      P.button(rb, 'Delete all photos', async () => { if (!confirm('Delete every saved photo?')) return; await clear(); P.close(); toast('Deleted.'); });
    });
    P.onclose = () => urls.forEach(u => URL.revokeObjectURL(u));
  }
  async function sheet(evs) {
    const list = evs.slice(0, 24), cols = 3, cw = 320, chh = 240, c = el('canvas'); c.width = cols * cw * 1 + 20; c.height = list.length * (chh + 30) + 50; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000'; g.font = 'bold 20px system-ui'; g.fillText(`Sentry · ${list.length} movements`, 10, 30);
    for (let i = 0; i < list.length; i++) {
      const e = list[i], y = 50 + i * (chh + 30); g.font = '14px system-ui'; g.fillText(new Date(e.t).toLocaleString(), 10, y + 14);
      for (let k = 0; k < e.shots.length; k++) { if (!e.shots[k]) continue; const bmp = await createImageBitmap(e.shots[k]); g.drawImage(bmp, 10 + k * cw, y + 20, cw - 6, chh); }
    }
    c.toBlob(b => Kit.share(b, `sentry-${Kit.stamp()}.jpg`, 'Sentry'), 'image/jpeg', .85);
  }
  $('#btnSeen').onclick = () => seen();
  $('#btnSet').onclick = () => P.open('Sentry', b => {
    P.range(b, 'Sensitivity', 'sens', .003, .08, .001, v => v < .008 ? 'very touchy' : v < .02 ? 'normal' : 'only big changes', 'How much of the watched area must change. The white mark on the meter is the trigger point.');
    P.opts(b, 'Time to leave', 'delay', [[5, '5 s'], [10, '10 s'], [30, '30 s'], [60, '1 min']]);
    P.opts(b, 'Wait between photos', 'cool', [[2, '2 s'], [4, '4 s'], [10, '10 s'], [30, '30 s']], 'After a movement, how long before it can trigger again.');
    P.toggle(b, 'Three photos each time', 'burst', 'One at once, then two more over the next second.');
    P.toggle(b, 'Dark screen while watching', 'dark', 'The screen goes black so it looks off. Double-tap to wake it.');
    P.toggle(b, 'Sound an alarm', 'alarm', 'A loud two-second siren on every movement.');
    P.note(b, 'The phone must stay on this page with the screen awake; most phones stop the camera when the screen locks. Sudden light changes, like a lamp switching on, can count as movement.');
  });
  addEventListener('resize', draw);
  $('#btnStart').onclick = () => { $('#start').hidden = true; store.data.seen = 1; persist(); on(); };
  if (store.data.seen) $('#start').hidden = true;
  draw();
  window.__sentry = { S, st, arm, disarm, seen, all, clear, analyse };
})();
