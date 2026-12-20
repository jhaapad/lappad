/* Ricochet engine: deterministic ball physics + musical mapping.
   Pure JS, no DOM, so it runs in the browser and in Node for tests. */
(function (root) {
  'use strict';

  const SCALES = {
    'Major pentatonic': [0, 2, 4, 7, 9],
    'Minor pentatonic': [0, 3, 5, 7, 10],
    'Hirajoshi': [0, 2, 3, 7, 8],
    'Dorian': [0, 2, 3, 5, 7, 9, 10],
    'Lydian': [0, 2, 4, 6, 7, 9, 11],
    'Whole tone': [0, 2, 4, 6, 8, 10],
    'Blues': [0, 3, 5, 6, 7, 10],
    'Chromatic chaos': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    'Japanese In': [0, 1, 5, 7, 8],
    'Hijaz': [0, 1, 4, 5, 7, 8, 10],
    'Harmonic minor': [0, 2, 3, 5, 7, 8, 11],
    'Prometheus': [0, 2, 4, 6, 9, 10],
    'Raga Bhupali': [0, 2, 4, 7, 9],
    // added later: new scales go at the end so old share links keep their scale
    'Major': [0, 2, 4, 5, 7, 9, 11],
    'Natural minor': [0, 2, 3, 5, 7, 8, 10],
    'Mixolydian': [0, 2, 4, 5, 7, 9, 10],
    'Phrygian': [0, 1, 3, 5, 7, 8, 10],
    'Pelog': [0, 1, 3, 7, 8],
    'Raga Yaman': [0, 2, 4, 6, 7, 9, 11],
    'Raga Bhairav': [0, 1, 4, 5, 7, 8, 11],
    'Egyptian': [0, 2, 5, 7, 10],
    'Hungarian minor': [0, 2, 3, 6, 7, 8, 11],
    'Kumoi': [0, 2, 3, 7, 9],
  };
  const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const INTERVALS = [0.5, 1, 1.5, 2, 3, 4];
  const INSTRUMENTS = ['Marimba', 'Bell', 'Harp', 'Synth', 'Kalimba', 'Steel pan', 'Music box', 'Pad', 'Bass', 'Woodblock', 'Choir',
    'Piano', 'Guitar', 'Vibes', 'Glass', 'Flute', 'Organ', 'Koto', 'Sitar', '808', 'Hand drum', 'Drum kit', 'Celesta', 'Your sound'];

  /* Modes change the feel of whatever machine is on screen: physics, tempo, scale and effects. */
  const MODES = {
    Classic: { bpm: 96, gravity: 1100, bounce: 0.84, scale: 'Major pentatonic', collide: false, jitter: 0, burst: 1,
      fx: { verb: 0.32, echo: 0.16, fb: 0.38, drive: 0 }, look: 'classic', blurb: 'The original: clean bounces, every note in key.' },
    Meditation: { bpm: 52, gravity: 380, bounce: 0.9, scale: 'Major pentatonic', collide: false, jitter: 0, burst: 1,
      fx: { verb: 0.7, echo: 0.3, fb: 0.52, drive: 0 }, look: 'calm', blurb: 'Slow, floating balls in a big warm hall. Breathe with it.' },
    Chaos: { bpm: 132, gravity: 1300, bounce: 0.95, scale: 'Whole tone', collide: true, jitter: 0.6, burst: 1,
      fx: { verb: 0.3, echo: 0.24, fb: 0.45, drive: 0.15 }, look: 'glitch', blurb: 'Balls spray in random directions and crash into each other.' },
    Berserk: { bpm: 176, gravity: 2100, bounce: 0.97, scale: 'Blues', collide: true, jitter: 0.35, burst: 3, 
      fx: { verb: 0.24, echo: 0.26, fb: 0.5, drive: 0.55 }, look: 'berserk', blurb: 'Triple drips, heavy gravity, distortion and a shaking screen.' },
    'Lo-fi': { bpm: 78, gravity: 900, bounce: 0.8, scale: 'Dorian', collide: false, jitter: 0, burst: 1,
      fx: { verb: 0.28, echo: 0.2, fb: 0.35, drive: 0.12, lp: 2400, crackle: 0.5, wow: 1 }, look: 'lofi', blurb: 'Warm and dusty: a muffled tape, vinyl crackle and a lazy tempo.' },
    Space: { bpm: 64, gravity: 120, bounce: 0.97, scale: 'Lydian', collide: true, jitter: 0, burst: 1,
      fx: { verb: 0.82, echo: 0.42, fb: 0.6, drive: 0 }, look: 'space', blurb: 'Almost no gravity. Balls drift and ring out among the stars.' },
    Underwater: { bpm: 70, gravity: 320, bounce: 0.6, scale: 'Minor pentatonic', collide: false, jitter: 0.1, burst: 1,
      fx: { verb: 0.6, echo: 0.3, fb: 0.5, drive: 0, lp: 650 }, look: 'water', blurb: 'Slow, heavy and muffled, as if heard from under the sea.' },
    Rain: { bpm: 120, gravity: 1400, bounce: 0.7, scale: 'Japanese In', collide: false, jitter: 0.35, burst: 2,
      fx: { verb: 0.45, echo: 0.18, fb: 0.3, drive: 0 }, look: 'rain', blurb: 'Two drops a beat, scattered like a shower on a roof.' },
    Gamelan: { bpm: 104, gravity: 1100, bounce: 0.86, scale: 'Pelog', collide: false, jitter: 0, burst: 1,
      fx: { verb: 0.4, echo: 0.22, fb: 0.4, drive: 0 }, look: 'gold', blurb: 'The bronze tuning of Javanese gongs and metallophones.' },
    Raga: { bpm: 66, gravity: 700, bounce: 0.88, scale: 'Raga Yaman', collide: false, jitter: 0, burst: 1, backing: 1,
      fx: { verb: 0.55, echo: 0.24, fb: 0.42, drive: 0 }, look: 'dusk', blurb: 'An evening raga over a constant drone, like a tanpura.' },
    Arcade: { bpm: 150, gravity: 1600, bounce: 0.9, scale: 'Major', collide: true, jitter: 0.1, burst: 1,
      fx: { verb: 0.12, echo: 0.15, fb: 0.3, drive: 0, crush: 0.7 }, look: 'arcade', blurb: 'Crunchy 8-bit sound and bright pixel colours.' },
    Groove: { bpm: 96, gravity: 1100, bounce: 0.82, scale: 'Mixolydian', collide: false, jitter: 0, burst: 1, backing: 4, snap: 2,
      fx: { verb: 0.25, echo: 0.14, fb: 0.32, drive: 0.05 }, look: 'classic', blurb: 'A beat and chords play along, and every bounce snaps to the groove.' },
  };

  const BALL_R = 9;
  const LINE_HALF = 2.5;
  const HIT_R = BALL_R + LINE_HALF;
  const L_REF = 900;       // a line this long plays the lowest note
  const OCTAVES = 4;       // pitch range above the lowest note
  const SUBSTEP = 1 / 400; // fixed physics step, seconds
  const MAX_SPEED = 2600;
  const MAX_BALLS = 160;
  const HIST = 128;        // substeps of position history kept per ball (for audio/visual sync)

  function noteName(midi) {
    return KEYS[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  }

  function lineLength(l) {
    return Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
  }

  /* Length -> scale degree -> MIDI note. Longer lines sing lower, like strings. */
  function degreeFor(len, scale) {
    const n = scale.length;
    const d = Math.round(Math.log2(L_REF / Math.max(len, 1)) * n);
    return Math.max(0, Math.min(OCTAVES * n, d));
  }
  function midiFor(len, settings) {
    const scale = SCALES[settings.scale] || SCALES['Major pentatonic'];
    const d = degreeFor(len, scale);
    const n = scale.length;
    return 36 + settings.key + 12 * Math.floor(d / n) + scale[d % n];
  }

  function defaultSettings() {
    return { bpm: 96, gravity: 1100, bounce: 0.84, scale: 'Major pentatonic', key: 2, collide: false, jitter: 0, burst: 1, mode: 'Classic', backing: 0, snap: 0 };
  }

  class World {
    constructor() {
      this.settings = defaultSettings();
      this.lines = [];
      this.drips = [];
      this.balls = [];
      this.time = 0;
      this.beat = 0;
      this.steps = 0;
      this.nextId = 1;
      this.bounds = { minX: -500, maxX: 500, minY: -500, maxY: 500 };
      this.onHit = null;   // (event) => void
      this.onSpawn = null; // (drip, ball) => void
      this.onBallHit = null; // (event) => void, balls hitting each other
      this.seed = 1;
      this.tilt = [0, 1]; // direction of gravity; the phone's tilt can steer it
    }

    /* ---------- editing ---------- */
    addLine(x1, y1, x2, y2, inst) {
      const l = { id: this.nextId++, x1, y1, x2, y2, inst: inst | 0, hitT: -99, hitAmp: 0, hitU: 0.5 };
      this.lines.push(l);
      return l;
    }
    addDrip(x, y, vx, vy, every) {
      const d = { id: this.nextId++, x, y, vx: vx || 0, vy: vy || 0, every: every || 1, next: 0, pulseT: -99 };
      d.next = this.nextGridBeat(d.every);
      this.drips.push(d);
      return d;
    }
    nextGridBeat(every) {
      // align to a global grid so drips with the same interval fall together
      return Math.ceil((this.beat - 1e-9) / every) * every;
    }
    removeLine(l) { this.lines = this.lines.filter(x => x !== l); }
    removeDrip(d) { this.drips = this.drips.filter(x => x !== d); }
    clear() { this.lines = []; this.drips = []; this.balls = []; }
    rand() { // deterministic, so even chaos repeats when nothing changes
      let t = (this.seed = (this.seed + 0x6D2B79F5) | 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    applyMode(name) {
      const m = MODES[name];
      if (!m) return;
      Object.assign(this.settings, { bpm: m.bpm, gravity: m.gravity, bounce: m.bounce, scale: m.scale,
        collide: m.collide, jitter: m.jitter, burst: m.burst, mode: name, backing: m.backing || 0, snap: m.snap || 0 });
    }
    clearBalls() { this.balls = []; }

    midiOf(l) { return midiFor(lineLength(l), this.settings); }

    /* where ball b was `lag` seconds ago (null if it did not exist yet) */
    ballAt(b, lag) {
      let back = Math.round(lag / SUBSTEP);
      if (back > HIST - 2) back = HIST - 2;
      const step = this.steps - back;
      if (step < b.bornStep) return null;
      const i = ((step % HIST) + HIST) % HIST;
      return [b.hx[i], b.hy[i]];
    }

    /* ---------- serialisation ---------- */
    toJSON() {
      const r = Math.round;
      const s = this.settings;
      return {
        v: 1,
        s: [s.bpm, s.gravity, Math.round(s.bounce * 100), Object.keys(SCALES).indexOf(s.scale), s.key,
          s.collide ? 1 : 0, Math.round(s.jitter * 100), s.burst, Object.keys(MODES).indexOf(s.mode), s.backing || 0, s.snap || 0],
        l: this.lines.map(l => [r(l.x1), r(l.y1), r(l.x2), r(l.y2), l.inst]),
        d: this.drips.map(d => [r(d.x), r(d.y), r(d.vx), r(d.vy), INTERVALS.indexOf(d.every)]),
      };
    }
    load(obj) {
      this.clear();
      if (!obj || obj.v !== 1) return false;
      const s = obj.s || [];
      const names = Object.keys(SCALES);
      const num = (v, lo, hi, def) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
      const def = defaultSettings();
      this.settings = {
        bpm: num(s[0], 40, 200, def.bpm),
        gravity: num(s[1], 0, 2500, def.gravity),
        bounce: num(s[2], 30, 98, def.bounce * 100) / 100,
        scale: names[num(s[3], 0, names.length - 1, 0) | 0],
        key: num(s[4], 0, 11, def.key) | 0,
        collide: s[5] === 1,
        jitter: num(s[6], 0, 100, 0) / 100,
        burst: num(s[7], 1, 3, 1) | 0,
        mode: Object.keys(MODES)[num(s[8], 0, Object.keys(MODES).length - 1, 0) | 0],
        backing: num(s[9], 0, 4, 0) | 0,
        snap: num(s[10], 0, 2, 0) | 0,
      };
      for (const a of (obj.l || []).slice(0, 400)) {
        if (Array.isArray(a) && a.length >= 4 && a.slice(0, 4).every(v => typeof v === 'number' && isFinite(v))) {
          this.addLine(a[0], a[1], a[2], a[3], num(a[4], 0, INSTRUMENTS.length - 1, 0) | 0);
        }
      }
      for (const a of (obj.d || []).slice(0, 40)) {
        if (Array.isArray(a) && a.length >= 2 && a.slice(0, 4).every(v => typeof v === 'number' && isFinite(v))) {
          this.addDrip(a[0], a[1], a[2] || 0, a[3] || 0, INTERVALS[num(a[4], 0, INTERVALS.length - 1, 1) | 0]);
        }
      }
      return true;
    }

    /* ---------- simulation ---------- */
    advance(dt) {
      // fixed substeps so the same machine always plays the same music
      this._acc = (this._acc || 0) + dt;
      while (this._acc >= SUBSTEP) {
        this._acc -= SUBSTEP;
        this.step(SUBSTEP);
      }
    }

    spawn(d, t) {
      const s = this.settings, n = s.burst || 1;
      for (let i = 0; i < n; i++) {
        let vx = d.vx, vy = d.vy;
        if (n > 1) vx += (i - (n - 1) / 2) * 160;
        if (s.jitter > 0) {
          const sp = Math.hypot(vx, vy), a = Math.atan2(vy, vx) + (this.rand() - 0.5) * Math.PI * s.jitter;
          const kick = sp * (1 + (this.rand() - 0.5) * s.jitter) + this.rand() * 420 * s.jitter;
          vx = Math.cos(a) * kick; vy = Math.sin(a) * kick;
          if (sp < 1) { vx = (this.rand() - 0.5) * 900 * s.jitter; vy = -this.rand() * 300 * s.jitter; }
        }
        this.spawnBall(d, t, vx, vy);
      }
      d.pulseT = t;
    }

    spawnBall(d, t, vx, vy) {
      const b = {
        x: d.x, y: d.y, vx, vy, born: t, last: new Map(), bb: -9,
        slow: 0, dying: 0, bornStep: this.steps, hx: new Float32Array(HIST), hy: new Float32Array(HIST),
        tint: -1,
      };
      if (this.balls.length >= MAX_BALLS) {
        const live = this.balls.find(x => !x.dying);
        if (live) live.dying = 0.0001;
      }
      this.balls.push(b);
      if (this.onSpawn) this.onSpawn(d, b);
    }

    step(dt) {
      const s = this.settings;
      this.time += dt;
      this.steps = (this.steps || 0) + 1;
      this.beat += dt * s.bpm / 60;
      const t = this.time;

      for (const d of this.drips) {
        if (this.beat >= d.next) {
          this.spawn(d, t);
          d.next += d.every;
          if (d.next < this.beat) d.next = this.nextGridBeat(d.every);
        }
      }

      const g = s.gravity, e = s.bounce, B = this.bounds;
      const lines = this.lines;
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const b = this.balls[i];
        if (b.dying) {
          b.dying += dt;
          if (b.dying > 0.5) { this.balls.splice(i, 1); continue; }
        }
        b.vx += g * this.tilt[0] * dt;
        b.vy += g * this.tilt[1] * dt;
        let sp = Math.hypot(b.vx, b.vy);
        if (sp > MAX_SPEED) { b.vx *= MAX_SPEED / sp; b.vy *= MAX_SPEED / sp; sp = MAX_SPEED; }
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        for (let k = 0; k < lines.length; k++) {
          const l = lines[k];
          const ax = l.x1, ay = l.y1, ex = l.x2 - ax, ey = l.y2 - ay;
          const len2 = ex * ex + ey * ey;
          let u = len2 > 0 ? ((b.x - ax) * ex + (b.y - ay) * ey) / len2 : 0;
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          const px = ax + ex * u, py = ay + ey * u;
          let nx = b.x - px, ny = b.y - py;
          const dist2 = nx * nx + ny * ny;
          if (dist2 >= HIT_R * HIT_R) continue;
          let dist = Math.sqrt(dist2);
          if (dist < 1e-6) {
            const L = Math.sqrt(len2) || 1;
            nx = -ey / L; ny = ex / L; dist = 1;
            if (nx * b.vx + ny * b.vy > 0) { nx = -nx; ny = -ny; }
          } else { nx /= dist; ny /= dist; }
          const vn = b.vx * nx + b.vy * ny;
          b.x = px + nx * HIT_R;
          b.y = py + ny * HIT_R;
          if (vn < 0) {
            b.vx -= (1 + e) * vn * nx;
            b.vy -= (1 + e) * vn * ny;
            const prev = b.last.get(l.id);
            if (-vn > 70 && !b.dying && (prev === undefined || t - prev > 0.07)) {
              b.last.set(l.id, t);
              const amp = Math.min(1, -vn / 1100);
              l.hitT = t; l.hitAmp = Math.max(amp, l.hitAmp * 0.5); l.hitU = u;
              if (this.onHit) {
                this.onHit({ time: t, line: l, ball: b, x: px, y: py, vn: -vn, amp, midi: this.midiOf(l), inst: l.inst });
              }
            } else if (prev !== undefined) {
              b.last.set(l.id, t);
            }
          }
        }

        const hi = this.steps % HIST;
        b.hx[hi] = b.x; b.hy[hi] = b.y;
        sp = Math.hypot(b.vx, b.vy);
        b.slow = sp < 35 ? b.slow + dt : 0;
        if (!b.dying && (b.slow > 1.2 || t - b.born > 45)) b.dying = 0.0001;
        if (b.y > B.maxY + 80 || b.y < B.minY - 4000 || b.x < B.minX - 600 || b.x > B.maxX + 600) {
          this.balls.splice(i, 1);
        }
      }
      if (s.collide) this.collideBalls(t, e);
    }

    collideBalls(t, e) {
      const bs = this.balls, D = BALL_R * 2, D2 = D * D;
      for (let i = 0; i < bs.length; i++) {
        const a = bs[i];
        if (a.dying) continue;
        for (let j = i + 1; j < bs.length; j++) {
          const b = bs[j];
          const dx = b.x - a.x;
          if (dx > D || dx < -D) continue;
          const dy = b.y - a.y, d2 = dx * dx + dy * dy;
          if (d2 >= D2 || d2 < 1e-6 || b.dying) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
          const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          const push = (D - d) / 2;
          a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
          if (rel <= 0) continue;
          const k = rel * (1 + e) / 2;
          a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny;
          if (rel > 120 && t - a.bb > 0.06 && t - b.bb > 0.06) {
            a.bb = b.bb = t;
            if (this.onBallHit) this.onBallHit({ time: t, x: a.x + nx * BALL_R, y: a.y + ny * BALL_R, amp: Math.min(1, rel / 1400) });
          }
        }
      }
    }
  }

  /* ---------- presets ---------- */
  function polar(cx, cy, len, deg) {
    const a = deg * Math.PI / 180, h = len / 2;
    return [cx - Math.cos(a) * h, cy - Math.sin(a) * h, cx + Math.cos(a) * h, cy + Math.sin(a) * h];
  }

  const PRESETS = {
    'Bouncing choir': (w) => {
      // five drips over five trampolines: each ball bounces faster and faster, like a dropped ping-pong ball
      w.settings = Object.assign(defaultSettings(), { bpm: 84, bounce: 0.86, scale: 'Major pentatonic', key: 2 });
      const lens = [200, 150, 112, 90, 70];
      const ev = [2, 1.5, 3, 2, 4];
      for (let i = 0; i < 5; i++) {
        const x = -380 + i * 190;
        const [a, b, c, d] = polar(x, 330 - i * 18, lens[i], i % 2 ? -4 : 4);
        w.addLine(a, b, c, d, i % 2 ? 1 : 0);
        w.addDrip(x + (i % 2 ? 6 : -6), -440 + i * 20, 0, 0, ev[i]);
      }
    },
    'Harp well': (w) => {
      // balls thrown sideways down a narrow well of strings: a falling glissando
      w.settings = Object.assign(defaultSettings(), { bpm: 76, bounce: 0.97, gravity: 420, scale: 'Lydian', key: 7 });
      const wall = (x, lean, first) => {
        let y = -380;
        for (let k = 0; k < 6; k++) {
          const len = 200 * Math.pow(2, -(2 * k + first) / 7);
          w.addLine(x, y, x + lean, y + len, 2);
          y += len;
        }
      };
      wall(-92, -2, 0);
      wall(92, 2, 1);
      w.addDrip(-60, -360, 640, -60, 4);
      w.addDrip(60, -340, -600, -60, 3);
      w.addLine(-150, 420, 0, 450, 1);
      w.addLine(150, 420, 0, 450, 1);
    },
    'Polyrhythm funnels': (w) => {
      // three funnels, three tempos: each ball plays a two-note figure, then a bass note below
      w.settings = Object.assign(defaultSettings(), { bpm: 100, bounce: 0.8, scale: 'Hirajoshi', key: 9 });
      const conf = [[-300, 1, 150, 110, 0], [0, 1.5, 130, 92, 1], [300, 2, 175, 72, 3]];
      for (const [x, every, la, lb, inst] of conf) {
        const [a, b, c, d] = polar(x - 64, 0, la, 38);
        w.addLine(a, b, c, d, inst);
        const [e, f, g, h] = polar(x + 64, 0, lb, 180 - 38);
        w.addLine(e, f, g, h, inst);
        w.addDrip(x - 40, -400, 0, 0, every);
      }
      w.addLine(-470, 250, 470, 470, 2);
    },
    'Staircase': (w) => {
      // two balls tumble down the same stairs at different speeds: a canon
      w.settings = Object.assign(defaultSettings(), { bpm: 92, bounce: 0.65, scale: 'Dorian', key: 0 });
      const n = 8, dx = 78, dy = 80;
      const x0 = -(n - 1) * dx / 2, y0 = -(n - 1) * dy / 2 + 20;
      for (let i = 0; i < n; i++) {
        const len = (200 - i * 18) * 0.7;
        w.addLine(x0 + i * dx - len / 2, y0 + i * dy, x0 + i * dx + len / 2, y0 + i * dy, i % 4);
      }
      w.addDrip(x0 - 20, y0 - 120, 40, 0, 3);
      w.addDrip(x0 - 20, y0 - 120, 80, 0, 4);
    },
    'Zen garden': (w) => {
      // long low strings, slow drips, floating balls: made for Meditation mode
      w.settings = defaultSettings();
      w.applyMode('Meditation');
      w.settings.key = 4;
      const rows = [[-330, -60, 230, 5, 7], [-110, 120, 190, -6, 1], [110, -10, 160, 6, 6], [330, 170, 130, -5, 4], [0, 360, 420, 2, 7]];
      for (const [x, y, len, ang, inst] of rows) {
        const [a, b, c, d] = polar(x, y, len, ang);
        w.addLine(a, b, c, d, inst);
      }
      w.addDrip(-330, -440, 0, 0, 4);
      w.addDrip(-110, -440, 0, 0, 3);
      w.addDrip(110, -440, 0, 0, 6);
      w.addDrip(330, -440, 0, 0, 4);
    },
    'Pachinko': (w) => {
      // a field of tiny pegs; Chaos mode sprays the balls so no two runs match
      w.settings = defaultSettings();
      w.applyMode('Chaos');
      w.settings.key = 1;
      for (let r = 0; r < 6; r++) {
        const n = r % 2 ? 5 : 6;
        for (let c = 0; c < n; c++) {
          const x = -400 + c * 160 + (r % 2 ? 80 : 0), y = -260 + r * 110;
          const len = 70 + ((r * 7 + c * 3) % 5) * 20;
          const [a, b, cc, d] = polar(x, y, len, (c + r) % 2 ? 26 : -26);
          w.addLine(a, b, cc, d, [9, 6, 4, 5][(r + c) % 4]);
        }
      }
      w.addDrip(-200, -440, 0, 0, 1);
      w.addDrip(0, -440, 0, 0, 1.5);
      w.addDrip(200, -440, 0, 0, 2);
      w.addLine(-470, 450, 470, 450, 8);
    },
    'Meltdown': (w) => {
      // a bowl that keeps the balls rattling: made for Berserk mode
      w.settings = defaultSettings();
      w.applyMode('Berserk');
      w.settings.key = 9;
      w.addLine(-470, -60, -180, 330, 3);
      w.addLine(470, -60, 180, 330, 3);
      w.addLine(-180, 330, -40, 400, 8);
      w.addLine(180, 330, 40, 400, 8);
      for (let i = 0; i < 4; i++) {
        const [a, b, c, d] = polar(-225 + i * 150, 60 + (i % 2) * 70, 90 - i * 12, i % 2 ? 12 : -12);
        w.addLine(a, b, c, d, [0, 9, 5, 1][i]);
      }
      w.addDrip(-120, -440, 0, 0, 2);
      w.addDrip(120, -440, 0, 0, 3);
    },
    'Lo-fi beat': (w) => {
      // a dusty piano and vibes in a V, an 808 below, with the beat playing along
      w.settings = defaultSettings(); w.applyMode('Lo-fi'); w.settings.key = 5; w.settings.backing = 3; w.settings.snap = 1;
      const left = [[-300, -150, 210, 22, 11], [-190, 10, 170, 18, 13], [-90, 160, 140, 14, 11]];
      left.forEach(([x, y, len, ang, inst]) => { const a = polar(x, y, len, ang); w.addLine(...a, inst); const b = polar(-x, y + 40, len * 0.84, -ang); w.addLine(...b, inst === 11 ? 13 : 11); });
      w.addLine(-260, 420, 260, 420, 19);
      w.addDrip(-330, -440, 0, 0, 2); w.addDrip(320, -420, 0, 0, 3); w.addDrip(-60, -440, 0, 0, 1.5);
    },
    'Drum circle': (w) => {
      // long strings thump like kicks, middling ones crack like snares, short ones tick like hats
      w.settings = Object.assign(defaultSettings(), { bpm: 100, bounce: 0.55, gravity: 1300, scale: 'Major pentatonic', key: 0 });
      w.addLine(-420, 300, 20, 330, 21); // kick
      w.addLine(80, 140, 320, 150, 21);  // snare
      w.addLine(-300, -60, -210, -50, 21); w.addLine(250, -120, 330, -112, 21); // hats
      w.addLine(-80, 40, 80, 50, 20); w.addLine(340, 300, 470, 260, 20); // hand drums
      w.addDrip(-200, -440, 0, 0, 1); w.addDrip(200, -440, 0, 0, 2); w.addDrip(-255, -440, 0, 0, 0.5); w.addDrip(290, -440, 0, 0, 1.5); w.addDrip(0, -440, 0, 0, 3); w.addDrip(410, -440, 0, 0, 4);
    },
    'Raga evening': (w) => {
      // sitar and koto strings over a drone, in the evening raga Yaman
      w.settings = defaultSettings(); w.applyMode('Raga'); w.settings.key = 1;
      const rows = [[-330, -120, 240, 10, 18], [-130, 40, 200, -12, 17], [70, -40, 170, 14, 18], [260, 120, 150, -10, 17], [-40, 260, 300, 4, 2], [330, 330, 120, -18, 18]];
      rows.forEach(([x, y, len, ang, inst]) => w.addLine(...polar(x, y, len, ang), inst));
      w.addDrip(-330, -440, 0, 0, 3); w.addDrip(-130, -440, 0, 0, 2); w.addDrip(70, -440, 0, 0, 4); w.addDrip(260, -440, 0, 0, 1.5);
    },
    'Gamelan court': (w) => {
      // rows of bronze: bells, vibes and celesta above a deep hand drum
      w.settings = defaultSettings(); w.applyMode('Gamelan'); w.settings.key = 3;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const x = -330 + c * 220 + (r % 2 ? 110 : 0), y = -200 + r * 150, len = 150 - r * 25 - c * 8;
        if (x > 440) continue;
        w.addLine(...polar(x, y, len, (c + r) % 2 ? 12 : -12), [1, 13, 22, 5][(r + c) % 4]);
      }
      w.addLine(-350, 380, 350, 400, 20);
      w.addDrip(-330, -440, 0, 0, 1); w.addDrip(-110, -440, 0, 0, 2); w.addDrip(110, -440, 0, 0, 1.5); w.addDrip(330, -440, 0, 0, 3);
    },
    'Wind chimes': (w) => {
      // short glass and celesta chimes hanging in near-zero gravity, nudged by drifting balls
      w.settings = defaultSettings(); w.applyMode('Space'); w.settings.key = 7; w.settings.jitter = 0.25;
      for (let i = 0; i < 9; i++) { const x = -360 + i * 90, len = 60 + (i % 4) * 22; w.addLine(x, -120 + (i % 3) * 40, x + 8, -120 + (i % 3) * 40 + len, i % 2 ? 14 : 22); }
      w.addLine(-420, 200, 420, 240, 7);
      w.addDrip(-200, -400, 60, 40, 3); w.addDrip(200, -400, -60, 40, 4);
    },
    'Rain on tin roofs': (w) => {
      // staggered sloping roofs: kalimba, steel and glass, under a scattered shower
      w.settings = defaultSettings(); w.applyMode('Rain'); w.settings.key = 2;
      const roofs = [[-300, -120, 220, 24, 4], [40, -80, 200, -22, 5], [330, -10, 170, 26, 14], [-180, 150, 240, -18, 4], [190, 210, 210, 20, 5], [-20, 380, 320, -6, 8]];
      roofs.forEach(([x, y, len, ang, inst]) => w.addLine(...polar(x, y, len, ang), inst));
      w.addDrip(-280, -440, 0, 0, 1); w.addDrip(60, -440, 0, 0, 1.5); w.addDrip(320, -440, 0, 0, 2);
    },
    'Arpeggiator': (w) => {
      // a rising stair of piano strings; every note snaps to the sixteenth grid with chords underneath
      w.settings = Object.assign(defaultSettings(), { bpm: 112, bounce: 0.6, scale: 'Major', key: 0, backing: 2, snap: 2 });
      const n = 7, dx = 120;
      for (let i = 0; i < n; i++) { const len = 230 - i * 26, x = -360 + i * dx, y = 320 - i * 70; w.addLine(x - len / 2, y, x + len / 2, y + 8, i % 3 === 2 ? 13 : 11); }
      w.addDrip(-360, -440, 0, 0, 1); w.addDrip(-120, -440, 0, 0, 2); w.addDrip(120, -440, 0, 0, 1.5); w.addDrip(360, -440, 0, 0, 3);
    },
    'Underwater cave': (w) => {
      // an arch of choir and glass strings, heard through the water
      w.settings = defaultSettings(); w.applyMode('Underwater'); w.settings.key = 9;
      for (let i = 0; i < 7; i++) { const a = Math.PI * (0.15 + 0.7 * i / 6), x = -Math.cos(a) * 380, y = 320 - Math.sin(a) * 380; w.addLine(...polar(x, y, 130 - Math.abs(3 - i) * 10, (a * 180 / Math.PI) - 90), [10, 14, 7][i % 3]); }
      w.addDrip(-150, -440, 0, 0, 2); w.addDrip(150, -440, 0, 0, 3); w.addDrip(0, -440, 0, 0, 4);
    },
    'Pinball': (w) => {
      // Arcade mode: bumpers, flippers and a crunchy 8-bit sound
      w.settings = defaultSettings(); w.applyMode('Arcade'); w.settings.key = 0;
      [[-260, -160, 80, 30, 3], [0, -220, 70, -30, 3], [260, -160, 80, 30, 3], [-130, 0, 70, -40, 9], [130, 0, 70, 40, 9], [0, 120, 60, 0, 21]].forEach(([x, y, len, ang, inst]) => w.addLine(...polar(x, y, len, ang), inst));
      w.addLine(-440, 200, -120, 380, 8); w.addLine(440, 200, 120, 380, 8); w.addLine(-460, -300, -440, 200, 3); w.addLine(460, -300, 440, 200, 3);
      w.addDrip(-60, -440, 220, 0, 1); w.addDrip(60, -440, -220, 0, 1.5);
    },
    'Pop machine': (w) => {
      // Groove mode: piano and guitar strings with bass below, over a beat and chords
      w.settings = defaultSettings(); w.applyMode('Groove'); w.settings.key = 7;
      [[-320, -120, 190, 16, 11], [-120, -40, 160, -14, 12], [90, -110, 170, 18, 11], [300, -20, 150, -16, 12], [-200, 180, 230, -8, 13], [180, 200, 220, 10, 13], [0, 400, 380, 2, 8]].forEach(([x, y, len, ang, inst]) => w.addLine(...polar(x, y, len, ang), inst));
      w.addDrip(-320, -440, 0, 0, 2); w.addDrip(-120, -440, 0, 0, 1); w.addDrip(90, -440, 0, 0, 3); w.addDrip(300, -440, 0, 0, 1.5);
    },
    'Random machine': (w) => {
      // dream up 30 contraptions, audition each one silently for 12 seconds, keep the most musical
      let best = null, bestScore = -1;
      for (let i = 0; i < 30; i++) {
        const cand = new World();
        randomInto(cand);
        const plan = cand.toJSON();
        const used = new Set(); let hits = 0;
        cand.onHit = e => { used.add(e.line.id); hits++; };
        for (let k = 0; k < 12 * 30; k++) cand.advance(1 / 30);
        const score = used.size * 4 + Math.min(hits, 160) / 20 - Math.max(0, hits - 320) / 10;
        if (score > bestScore) { bestScore = score; best = plan; }
      }
      w.load(best);
    },
    'Empty canvas': (w) => {
      w.settings = defaultSettings();
    },
  };

  function randomInto(w) {
    // tilted strings scattered under a few drips
    const R = Math.random;
    const names = Object.keys(SCALES).filter(n => n !== 'Chromatic chaos');
    w.settings = Object.assign(defaultSettings(), {
      bpm: 70 + Math.round(R() * 60), bounce: 0.72 + R() * 0.2,
      scale: names[Math.floor(R() * names.length)], key: Math.floor(R() * 12),
    });
    const n = 9 + Math.floor(R() * 8);
    let tries = 0;
    while (w.lines.length < n && tries++ < 400) {
      const cx = -420 + R() * 840, cy = -220 + R() * 680;
      const len = 60 + Math.pow(R(), 1.6) * 260;
      const ang = (R() - 0.5) * 70;
      const [a, b, c, d] = polar(cx, cy, len, ang);
      if (Math.min(a, c) < -480 || Math.max(a, c) > 480) continue;
      const clear = w.lines.every(l => Math.hypot((l.x1 + l.x2) / 2 - cx, (l.y1 + l.y2) / 2 - cy) > 110);
      if (clear) w.addLine(a, b, c, d, Math.floor(R() * 4));
    }
    const k = 2 + Math.floor(R() * 3);
    for (let i = 0; i < k; i++) {
      const l = w.lines[Math.floor(R() * w.lines.length)];
      const x = (l.x1 + l.x2) / 2 + (R() - 0.5) * 30;
      w.addDrip(Math.max(-460, Math.min(460, x)), -440 + R() * 60, 0, 0, INTERVALS[1 + Math.floor(R() * 5)]);
    }
  }

  const api = { SUBSTEP, MODES, World, SCALES, KEYS, INTERVALS, INSTRUMENTS, PRESETS, BALL_R, LINE_HALF, midiFor, degreeFor, noteName, lineLength, defaultSettings };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Ricochet = api;
})(typeof window !== 'undefined' ? window : globalThis);
