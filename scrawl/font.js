/* Scrawl single-stroke font. Each glyph is one continuous path on a grid
   that is 6 units tall (y up). Doubling back along the same line is fine:
   on the ground that is just walking back down the same street. */
(function () {
  const O = [[0,0],[0,6],[4,6],[4,0],[0,0],[4,0]];
  const G = {
    A: [[0,0],[1.4,4.2],[2,6],[2.6,4.2],[4,0],[3.3,2.2],[0.7,2.2],[3.3,2.2],[4,0]],
    B: [[0,0],[0,6],[3,6],[4,5],[4,4],[3,3],[0,3],[3,3],[4,2],[4,1],[3,0],[0,0],[3,0]],
    C: [[4,6],[0,6],[0,0],[4,0]],
    D: [[0,0],[0,6],[3,6],[4,5],[4,1],[3,0],[0,0],[3,0]],
    E: [[4,6],[0,6],[0,3],[3,3],[0,3],[0,0],[4,0]],
    F: [[4,6],[0,6],[0,3],[3,3],[0,3],[0,0]],
    G: [[4,5],[4,6],[0,6],[0,0],[4,0],[4,3],[2,3],[4,3],[4,0]],
    H: [[0,6],[0,0],[0,3],[4,3],[4,6],[4,0]],
    I: [[0,6],[0,0]],
    J: [[4,6],[4,0],[1,0],[0,1],[0,2],[0,1],[1,0],[4,0]],
    K: [[0,6],[0,0],[0,2.5],[4,6],[1.5,3.8],[4,0]],
    L: [[0,6],[0,0],[4,0]],
    M: [[0,0],[0,6],[2.5,2.5],[5,6],[5,0]],
    N: [[0,0],[0,6],[4,0],[4,6],[4,0]],
    O: O,
    P: [[0,0],[0,6],[3,6],[4,5],[4,4],[3,3],[0,3],[0,0]],
    Q: [[3,0],[0,0],[0,6],[4,6],[4,0],[3,0],[2,1.5],[3,0],[4,-1],[3,0],[4,0]],
    R: [[0,0],[0,6],[3,6],[4,5],[4,4],[3,3],[0,3],[1.5,3],[4,0]],
    S: [[4,6],[0,6],[0,3],[4,3],[4,0],[0,0],[4,0]],
    T: [[0,6],[4,6],[2,6],[2,0]],
    U: [[0,6],[0,0],[4,0],[4,6],[4,0]],
    V: [[0,6],[2,0],[4,6],[2,0]],
    W: [[0,6],[1.2,0],[2.5,4],[3.8,0],[5,6],[3.8,0]],
    X: [[0,6],[4,0],[2,3],[4,6],[0,0],[2,3],[4,0]],
    Y: [[0,6],[2,3],[4,6],[2,3],[2,0]],
    Z: [[0,6],[4,6],[0,0],[4,0]],
    '0': [[0,0],[0,6],[4,6],[4,0],[0,0],[4,6],[4,0]],
    '1': [[0,4.8],[1.5,6],[1.5,0]],
    '2': [[0,6],[4,6],[4,3],[0,3],[0,0],[4,0]],
    '3': [[0,6],[4,6],[4,3],[1,3],[4,3],[4,0],[0,0],[4,0]],
    '4': [[0,6],[0,3],[4,3],[4,6],[4,0]],
    '5': [[4,6],[0,6],[0,3],[4,3],[4,0],[0,0],[4,0]],
    '6': [[4,6],[0,6],[0,0],[4,0],[4,3],[0,3],[4,3],[4,0]],
    '7': [[0,6],[4,6],[1.5,0]],
    '8': [[0,0],[0,6],[4,6],[4,0],[0,0],[0,3],[4,3],[4,0]],
    '9': [[0,0],[4,0],[4,6],[0,6],[0,3],[4,3],[4,0]],
    '♥': [[3,0],[0,3.4],[0,5],[1,6],[2,6],[3,5],[4,6],[5,6],[6,5],[6,3.4],[3,0],[6,0]],
    '★': [[0.6,0],[3,6],[5.4,0],[0,3.8],[6,3.8],[0.6,0],[5.4,0]],
    '→': [[0,3],[6,3],[3.5,5.5],[6,3],[3.5,0.5],[6,3],[6,0]],
    '!': [[0,6],[0,1.8],[0,0]],
    '?': [[0,4.5],[0,6],[4,6],[4,3],[2,3],[2,0]],
    '-': [[0,3],[3,3],[3,0]],
    '+': [[0,3],[4,3],[2,3],[2,5],[2,1],[2,3],[4,3],[4,0]],
    '#': [[1,0],[1,6],[1,4],[0,4],[4,4],[3,4],[3,6],[3,0],[3,2],[4,2],[0,2],[1,2],[1,0],[4,0]],
    '@': [[3,2],[1.5,2],[1.5,4],[3,4],[3,1.5],[4,1.5],[4,6],[0,6],[0,0],[4,0]]
  };
  // Where each glyph is "entered" when joined: most start bottom left.
  function glyph(ch) {
    ch = ch.toUpperCase();
    if (ch === '<3' || ch === '❤' || ch === '❤️') ch = '♥';
    if (ch === '*') ch = '★';
    if (ch === '>') ch = '→';
    return G[ch] || null;
  }
  function width(p) { let m = 0; for (const q of p) m = Math.max(m, q[0]); return m; }

  /* Lay out a word as one path in units of letter height (1 = height).
     opts: spacing (gap in grid units), join 'base' (walk along the bottom)
     or 'direct' (straight line), slant (−0.5..0.5) */
  function layout(text, opts) {
    opts = opts || {};
    const gap = opts.spacing != null ? opts.spacing : 1.4;
    const slant = opts.slant || 0;
    const chars = [...String(text).replace(/<3/g, '♥')];
    const path = [], letters = [];
    let x = 0, lastEnd = null;
    for (const c of chars) {
      if (c === ' ') { x += 3; continue; }
      const g = glyph(c);
      if (!g) continue;
      const w = width(g);
      const pts = g.map(([a, b]) => [x + a + slant * b, b]);
      if (lastEnd) {
        const s = pts[0];
        if (opts.join !== 'direct' && (Math.abs(lastEnd[1]) > .01 || Math.abs(s[1]) > .01)) {
          // walk down to the baseline, along it, and up into the next letter
          if (Math.abs(lastEnd[1]) > .01) path.push([lastEnd[0] - slant * lastEnd[1], 0]);
          path.push([s[0] - slant * s[1], 0]);
        }
      }
      const start = path.length;
      for (const p of pts) path.push(p);
      letters.push({ ch: c, from: start, to: path.length - 1 });
      lastEnd = pts[pts.length - 1];
      x += w + gap;
    }
    // normalise to height 1, centre on 0,0
    const H = 6;
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    for (const p of path) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); }
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
    const out = dedupe(path.map(p => [(p[0] - cx) / H, (p[1] - cy) / H]));
    return { path: out, width: (maxx - minx) / H, height: (maxy - miny) / H, letters };
  }
  function dedupe(p) {
    const o = [];
    for (const q of p) { const l = o[o.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 1e-6) o.push(q); }
    return o;
  }
  window.ScrawlFont = { glyph, layout, chars: Object.keys(G) };
})();
