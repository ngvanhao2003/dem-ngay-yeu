// Full-screen fireworks per occasion. Each occasion has its own spark shapes, burst styles, sky colour and ambient effect:
//   love             love milestones and yearly anniversaries: pink hearts in the theme colour
//   birthday         birthdays: stars, confetti, balloons
//   valentine        Feb 14: roses, two interlocked hearts, falling rose petals
//   intl-womens-day  Mar 8: purple flowers with yellow centres, mimosa
//   vn-womens-day    Oct 20: tulips, lotus, pale pink petals
//   christmas        Christmas: pine trees, snowflakes, gold stars, falling snow

/** Whether fireworks can be drawn: needs canvas, Path2D and no "reduce motion" preference. */
export function canShowFireworks() {
  return (
    typeof window !== 'undefined' &&
    typeof Path2D === 'function' &&
    typeof requestAnimationFrame === 'function' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

// ---------------------------------------------------------------- outlines for "shaped" bursts (coordinates -1..1, y points down)
function samplePolyline(vertices, n, closed = true) {
  const pts = closed ? [...vertices, vertices[0]] : vertices;
  const lens = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    lens.push(len);
    total += len;
  }
  const out = [];
  for (let k = 0; k < n; k += 1) {
    let d = (total * k) / (closed ? n : Math.max(1, n - 1));
    let i = 0;
    while (i < lens.length - 1 && d > lens[i]) {
      d -= lens[i];
      i += 1;
    }
    const t = lens[i] ? Math.min(1, d / lens[i]) : 0;
    out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]);
  }
  return out;
}

const heartCurve = (n) =>
  Array.from({ length: n }, (_, k) => {
    const t = (Math.PI * 2 * k) / n;
    return [(16 * Math.sin(t) ** 3) / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17];
  });

export const CURVES = {
  heart: heartCurve,
  star: (n) =>
    samplePolyline(
      Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 0.42 : 1;
        return [r * Math.cos(a), r * Math.sin(a)];
      }),
      n,
    ),
  // Two interlocked hearts, tilted towards each other.
  doubleHeart: (n) => {
    const half = Math.floor(n / 2);
    const place = (pts, dx, rot) =>
      pts.map(([x, y]) => {
        const sx = x * 0.62;
        const sy = y * 0.62;
        return [sx * Math.cos(rot) - sy * Math.sin(rot) + dx, sx * Math.sin(rot) + sy * Math.cos(rot) + 0.05];
      });
    return [...place(heartCurve(half), -0.34, -0.2), ...place(heartCurve(n - half), 0.34, 0.2)];
  },
  // Five-petal flower with one petal pointing up.
  flower: (n) =>
    Array.from({ length: n }, (_, k) => {
      const t = (Math.PI * 2 * k) / n;
      const r = 0.45 + 0.55 * Math.abs(Math.cos(2.5 * t));
      return [r * Math.cos(t - Math.PI / 2), r * Math.sin(t - Math.PI / 2)];
    }),
  tulip: (n) =>
    samplePolyline(
      [[-0.62, -0.62], [-0.3, -0.26], [0, -0.82], [0.3, -0.26], [0.62, -0.62], [0.64, -0.05], [0.5, 0.32], [0.24, 0.5], [0, 0.54], [-0.24, 0.5], [-0.5, 0.32], [-0.64, -0.05]],
      n,
    ),
  tulipStem: (n) => samplePolyline([[0, 0.58], [0, 1.1]], n, false),
  // Three-tier pine tree with a trunk.
  tree: (n) =>
    samplePolyline(
      [[0, -1], [0.38, -0.45], [0.2, -0.45], [0.6, 0.05], [0.38, 0.05], [0.8, 0.52], [0.14, 0.52], [0.14, 0.82], [-0.14, 0.82], [-0.14, 0.52], [-0.8, 0.52], [-0.38, 0.05], [-0.6, 0.05], [-0.2, -0.45], [-0.38, -0.45]],
      n,
    ),
};

// ---------------------------------------------------------------- spark shapes (24×24 frame, centre 12,12)
const HEART_PATH =
  'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';

function buildPaths() {
  const P = (d) => new Path2D(d);
  const star = new Path2D();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 4.6 : 11;
    const x = 12 + r * Math.cos(a);
    const y = 12.8 + r * Math.sin(a);
    if (i) star.lineTo(x, y);
    else star.moveTo(x, y);
  }
  star.closePath();

  const petals = new Path2D();
  for (let i = 0; i < 5; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    const one = new Path2D();
    one.ellipse(12 + Math.cos(a) * 5.4, 12 + Math.sin(a) * 5.4, 5.2, 3.7, a, 0, Math.PI * 2);
    petals.addPath(one);
  }
  const center = new Path2D();
  center.arc(12, 12, 3, 0, Math.PI * 2);
  const roseBody = new Path2D();
  roseBody.arc(12, 12, 8, 0, Math.PI * 2);

  const snow = new Path2D();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3;
    const ex = 12 + Math.cos(a) * 10;
    const ey = 12 + Math.sin(a) * 10;
    snow.moveTo(12, 12);
    snow.lineTo(ex, ey);
    const bx = 12 + Math.cos(a) * 6;
    const by = 12 + Math.sin(a) * 6;
    for (const side of [-0.75, 0.75]) {
      snow.moveTo(bx, by);
      snow.lineTo(bx + Math.cos(a + side) * 3.4, by + Math.sin(a + side) * 3.4);
    }
  }

  return {
    heart: P(HEART_PATH),
    star,
    petals,
    center,
    roseBody,
    roseSwirl: P('M10.8 12 a1.2 1.2 0 1 1 2.4 0 a2.6 2.6 0 1 1 -5.2 0 a4.2 4.2 0 1 1 8.4 0 a5.8 5.8 0 1 1 -11.6 0'),
    roseLeaves: P('M5 17 C2 16 1.5 13 2.5 11.5 C5 12 6.5 14.5 5 17 Z M19 17 C22 16 22.5 13 21.5 11.5 C19 12 17.5 14.5 19 17 Z'),
    tulipHead: P('M6 7.5 L8.6 10 L12 5 L15.4 10 L18 7.5 C18.4 13.5 16 17.5 12 17.5 C8 17.5 5.6 13.5 6 7.5 Z'),
    tulipStem: P('M12 17.5 L12 23'),
    tulipLeaf: P('M12 21.5 C14 18.8 16.5 18.2 17.6 18.7 C16.6 20.7 14.5 21.8 12 21.5 Z'),
    petal: P('M12 3 C16.5 7 16.5 14 12 21 C7.5 14 7.5 7 12 3 Z'),
    lotus: P(
      'M12 4 C14.6 8 14.6 13 12 17 C9.4 13 9.4 8 12 4 Z M12 17 C8 16.4 5 12.6 4.4 8.4 C8 9.2 10.6 12.2 12 17 Z M12 17 C16 16.4 19 12.6 19.6 8.4 C16 9.2 13.4 12.2 12 17 Z M5.5 17.2 Q12 21.5 18.5 17.2 Q12 19.2 5.5 17.2 Z',
    ),
    snow,
  };
}

// ---------------------------------------------------------------- per occasion: colours, burst styles, ambient effects
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const THEMES = {
  love: {
    palette: (c) => [c, '#ff4d6d', '#ff8fab', '#ffd166', '#ff6fae'],
    head: 'heart',
    bursts: [
      (fx, r, pal) => {
        fx.flash(r, 'heart', r.color);
        fx.outline(r, CURVES.heart(38), { speed: rnd(150, 185), every: 2, alt: { shape: 'heart', size: 8 }, colors: (k) => (k % 5 === 0 ? '#ffffff' : r.color) });
      },
      (fx, r, pal) => {
        fx.flash(r, 'heart', r.color);
        fx.ring(r, { n: 18 + Math.floor(Math.random() * 8), shape: 'heart', glow: true, colors: () => (Math.random() < 0.7 ? r.color : pick(pal)) });
        fx.sparks(r, {});
      },
    ],
    ambient: [],
  },
  birthday: {
    palette: () => ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff8fab', '#4cc9f0'],
    head: 'star',
    bursts: [
      (fx, r, pal) => {
        fx.flash(r, 'star', '#ffd166');
        fx.ring(r, { n: 14, shape: 'star', size: [9, 15], glow: true, colors: () => pick(pal) });
        fx.ring(r, { n: 26, shape: 'confetti', speed: [120, 300], size: [6, 9], flip: [6, 12], spin: 6, g: 90, life: [1.7, 2.3], colors: () => pick(pal) });
      },
      (fx, r, pal) => {
        fx.flash(r, 'star', '#ffd166');
        fx.outline(r, CURVES.star(44), { speed: rnd(150, 180), every: 3, alt: { shape: 'star', size: 8 }, colors: (k) => pal[k % pal.length] });
      },
      (fx, r, pal) => {
        fx.ring(r, { n: 38, shape: 'dot', speed: [90, 300], size: [2.2, 3], twinkle: true, colors: () => pick(pal) });
        fx.ring(r, { n: 22, shape: 'confetti', speed: [100, 260], size: [6, 9], flip: [6, 12], spin: 6, g: 90, life: [1.7, 2.3], colors: () => pick(pal) });
      },
    ],
    ambient: [
      { rate: 16, prefill: 1.5, make: (fx, pal) => fx.fall({ shape: 'confetti', size: rnd(6, 10), vy: rnd(70, 130), sway: rnd(20, 50), flip: rnd(6, 12), vr: rnd(-2, 2), color: pick(pal) }) },
      { rate: 0.9, make: (fx, pal) => fx.rise({ shape: 'balloon', size: rnd(17, 25), vy: -rnd(70, 110), sway: rnd(8, 18), color: pick(pal.slice(0, 6)) }) },
    ],
  },
  valentine: {
    palette: () => ['#e5383b', '#c9184a', '#ff4d6d', '#ffd166', '#ffb3c1'],
    head: 'dot',
    bursts: [
      (fx, r) => {
        fx.flash(r, 'rose', '#e5383b');
        fx.ring(r, { n: 12, shape: 'rose', size: [18, 26], spin: 2, g: 90, colors: () => pick(['#e5383b', '#c9184a', '#ff4d6d']) });
        fx.sparks(r, { n: 18, colors: ['#ffd166', '#ffe8a3'] });
      },
      (fx, r) => {
        fx.flash(r, 'rose', '#c9184a');
        const pts = CURVES.doubleHeart(56);
        fx.outline(r, pts, { speed: rnd(165, 190), size: 2.5, colors: (k) => (k < pts.length / 2 ? (k % 4 ? '#ff2e4d' : '#ffffff') : k % 4 ? '#ffd166' : '#ffffff') });
      },
      (fx, r) => {
        fx.ring(r, { n: 28, shape: 'petal', speed: [110, 240], size: [9, 14], flip: [4, 8], spin: 2, g: 70, life: [1.7, 2.3], colors: () => pick(['#e5383b', '#c9184a', '#ff4d6d', '#ff758f']) });
        fx.sparks(r, { n: 16, colors: ['#ffd166'] });
      },
    ],
    ambient: [
      { rate: 9, prefill: 1.5, make: (fx) => fx.fall({ shape: 'petal', size: rnd(9, 14), vy: rnd(50, 90), sway: rnd(30, 60), flip: rnd(3, 6), vr: rnd(-1, 1), color: pick(['#e5383b', '#c9184a', '#ff4d6d', '#ff758f']) }) },
    ],
  },
  'intl-womens-day': {
    palette: () => ['#9d4edd', '#c77dff', '#e0aaff', '#7b2cbf', '#ffd60a'],
    head: 'dot',
    bursts: [
      (fx, r) => {
        fx.flash(r, 'flower', '#c77dff');
        fx.outline(r, CURVES.flower(46), { speed: rnd(155, 185), size: 2.6, colors: (k) => (k % 3 ? '#c77dff' : '#e0aaff') });
        fx.ring(r, { n: 12, shape: 'puff', speed: [10, 45], size: [2.6, 3.4], drag: 0.95, g: 30, life: [1.6, 1.9], colors: () => '#ffd60a' });
      },
      (fx, r) => {
        fx.flash(r, 'flower', '#9d4edd');
        fx.ring(r, { n: 13, shape: 'flower', size: [16, 23], spin: 2, g: 90, colors: () => pick(['#9d4edd', '#c77dff', '#e0aaff', '#7b2cbf']) });
        fx.sparks(r, { n: 14, colors: ['#e0aaff', '#ffffff'] });
      },
      (fx, r) => {
        fx.ring(r, { n: 42, shape: 'puff', speed: [60, 230], size: [2.2, 3.6], drag: 0.94, g: 50, life: [1.7, 2.3], colors: () => pick(['#ffd60a', '#ffc300', '#ffe066']) });
        fx.ring(r, { n: 12, shape: 'petal', speed: [100, 200], size: [8, 12], flip: [4, 8], g: 60, life: [1.7, 2.2], colors: () => pick(['#9d4edd', '#c77dff']) });
      },
    ],
    ambient: [
      { rate: 6, prefill: 1.5, make: (fx) => fx.fall({ shape: 'puff', size: rnd(2.4, 3.8), vy: rnd(40, 80), sway: rnd(15, 35), color: pick(['#ffd60a', '#ffc300', '#ffe066']) }) },
      { rate: 4, prefill: 1.5, make: (fx) => fx.fall({ shape: 'petal', size: rnd(8, 12), vy: rnd(50, 85), sway: rnd(25, 50), flip: rnd(3, 6), vr: rnd(-1, 1), color: pick(['#9d4edd', '#c77dff', '#e0aaff']) }) },
    ],
  },
  'vn-womens-day': {
    palette: () => ['#ff4f79', '#ff7aa2', '#ff9f68', '#ffc8dd', '#f72585'],
    head: 'dot',
    bursts: [
      (fx, r) => {
        fx.flash(r, 'tulip', '#ff4f79');
        fx.ring(r, { n: 12, shape: 'tulip', size: [18, 26], spin: 1.5, g: 90, colors: () => pick(['#ff4f79', '#ff7aa2', '#ff9f68', '#f72585']) });
        fx.sparks(r, { n: 14, colors: ['#ffc8dd', '#ffffff'] });
      },
      (fx, r) => {
        fx.flash(r, 'tulip', '#ff7aa2');
        const speed = rnd(160, 185);
        fx.outline(r, CURVES.tulip(40), { speed, size: 2.6, colors: (k) => (k % 3 ? '#ff4f79' : '#ff9f68') });
        fx.outline(r, CURVES.tulipStem(7), { speed, size: 2.4, colors: () => '#52b788' });
      },
      (fx, r) => {
        fx.flash(r, 'lotus', '#ff8fab');
        fx.ring(r, { n: 12, shape: 'lotus', size: [18, 25], spin: 1.2, g: 90, colors: () => pick(['#ffafcc', '#ff8fab', '#ffc8dd', '#ff4f79']) });
        fx.ring(r, { n: 16, shape: 'petal', speed: [100, 220], size: [8, 12], flip: [4, 8], g: 60, life: [1.7, 2.2], colors: () => pick(['#ffc8dd', '#ffafcc']) });
      },
    ],
    ambient: [
      { rate: 10, prefill: 1.5, make: (fx) => fx.fall({ shape: 'petal', size: rnd(8, 13), vy: rnd(45, 85), sway: rnd(30, 55), flip: rnd(3, 6), vr: rnd(-1, 1), color: pick(['#ffc8dd', '#ffafcc', '#ff8fab', '#ff9f68']) }) },
    ],
  },
  christmas: {
    palette: () => ['#e63946', '#2dc653', '#ffd166', '#ffffff', '#b8f2ff'],
    head: 'star',
    bursts: [
      (fx, r) => {
        fx.flash(r, 'star', '#ffd166');
        const speed = rnd(165, 190);
        fx.outline(r, CURVES.tree(58), { speed, size: 2.5, colors: (k) => (k % 3 ? '#2dc653' : '#95d5b2') });
        // Baubles in the tree and the star on top: they scale together, so the shape is preserved.
        for (let i = 0; i < 9; i += 1) {
          const y = rnd(-0.55, 0.42);
          const x = rnd(-1, 1) * (0.15 + ((y + 1) / 1.52) * 0.5);
          fx.outline(r, [[x, y]], { speed, size: 3.4, colors: () => pick(['#e63946', '#ffd166', '#4cc9f0']) });
        }
        fx.outline(r, [[0, -1.16]], { speed, shape: 'star', size: 13, glow: true, colors: () => '#ffd166' });
      },
      (fx, r) => {
        fx.flash(r, 'star', '#ffffff');
        fx.ring(r, { n: 14, shape: 'snow', size: [14, 20], spin: 1.2, drag: 0.95, g: 60, life: [1.7, 2.2], colors: () => pick(['#ffffff', '#b8f2ff', '#e0fbfc']) });
        fx.sparks(r, { n: 16, colors: ['#ffffff', '#b8f2ff'] });
      },
      (fx, r) => {
        fx.ring(r, { n: 40, shape: 'dot', speed: [110, 200], size: [1.8, 2.4], drag: 0.965, g: 160, life: [1.9, 2.4], twinkle: true, colors: () => pick(['#ffd166', '#ffe8a3']) });
        fx.ring(r, { n: 8, shape: 'star', size: [9, 13], glow: true, colors: () => pick(['#e63946', '#2dc653', '#ffd166']) });
      },
    ],
    ambient: [
      { rate: 22, prefill: 2, make: (fx) => (Math.random() < 0.65 ? fx.fall({ shape: 'dot', size: rnd(1.4, 2.8), vy: rnd(40, 90), sway: rnd(15, 40), color: '#ffffff' }) : fx.fall({ shape: 'snow', size: rnd(7, 11), vy: rnd(40, 80), sway: rnd(15, 35), vr: rnd(-0.8, 0.8), color: pick(['#ffffff', '#e0fbfc']) })) },
    ],
  },
};

export const FIREWORK_THEMES = Object.freeze(Object.keys(THEMES));

// Launch schedule: [time (ms), horizontal position 0..1]. After the last launch, let the sparks fall and fade out.
const PLAN = [
  [150, 0.5], [650, 0.24], [1000, 0.76], [1450, 0.42], [1800, 0.63],
  [2300, 0.18], [2550, 0.82], [3000, 0.5], [3350, 0.32], [3550, 0.68],
];
const DURATION = 6400;
const FADE_MS = 700;
const AMBIENT_UNTIL = DURATION - 1300;

/**
 * Launch full-screen fireworks (touch-through), removed automatically when finished.
 * themes: today's occasions in priority order (when several fall on the same day, bursts alternate between them).
 * lines: strings or { text, small } shown in the middle of the screen. Returns { stop() }, or null if it cannot draw.
 */
export function launchFireworks(host, { themes = ['love'], color = '#e8466b', lines = [], icon = '' } = {}) {
  if (!host || !canShowFireworks()) return null;
  const list = themes.filter((t) => THEMES[t]);
  if (!list.length) list.push('love');
  const doc = host.ownerDocument;
  const win = doc.defaultView;

  const layer = doc.createElement('div');
  layer.className = `fireworks theme-${list[0]}`;
  layer.setAttribute('aria-hidden', 'true');
  const canvas = doc.createElement('canvas');
  layer.append(canvas);
  if (lines.length) {
    const msg = doc.createElement('div');
    msg.className = 'fireworks-msg';
    if (icon) {
      const i = doc.createElement('span');
      i.className = 'fw-icon';
      i.textContent = icon;
      msg.append(i);
    }
    for (const line of lines) {
      const { text, small } = typeof line === 'string' ? { text: line, small: false } : line;
      const p = doc.createElement('p');
      if (small) p.className = 'small';
      p.textContent = text;
      msg.append(p);
    }
    layer.append(msg);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  host.append(layer);

  const paths = buildPaths();
  let w = 0;
  let h = 0;
  let dpr = 1;
  let unit = 1;
  const resize = () => {
    w = win.innerWidth;
    h = win.innerHeight;
    dpr = Math.min(2, win.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    unit = Math.max(0.85, Math.min(1.6, Math.min(w, h) / 360));
  };
  resize();
  win.addEventListener('resize', resize);

  const palettes = Object.fromEntries(list.map((t) => [t, THEMES[t].palette(color)]));
  const rockets = [];
  const parts = [];

  // Particle factories that each occasion uses to compose its own burst styles.
  const add = (p) =>
    parts.push({ age: 0, rot: 0, vr: 0, drag: 0.952, g: 0, seed: Math.random() * 6, flip: 0, sway: 0, swayF: 0, ...p });
  const fx = {
    flash(r, shape, col) {
      add({ shape, flash: true, x: r.x, y: r.y, vx: 0, vy: 0, life: 0.5, size: 54 * unit, color: col });
    },
    ring(r, { n, shape, speed = [140, 260], size = [8, 17], colors, drag = 0.952, g = 110, life = [1.2, 1.7], spin = 3, glow = false, flip = null, twinkle = false }) {
      for (let k = 0; k < n; k += 1) {
        const a = (Math.PI * 2 * k) / n + Math.random() * 0.3;
        const sp = rnd(speed[0], speed[1]) * unit;
        add({
          shape, x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag, g: g * unit,
          life: rnd(life[0], life[1]), size: rnd(size[0], size[1]) * unit, rot: rnd(-0.4, 0.4), vr: rnd(-spin / 2, spin / 2),
          color: colors(k), glow, twinkle, flip: flip ? rnd(flip[0], flip[1]) : 0,
        });
      }
    },
    sparks(r, { n = 14, colors = ['#ffe8a3'] }) {
      fx.ring(r, { n, shape: 'dot', speed: [220, 380], size: [1.7, 2.1], drag: 0.94, g: 140, life: [0.7, 1.1], spin: 0, twinkle: true, colors: () => pick(colors) });
    },
    outline(r, pts, { speed, shape = 'dot', size = 2.4, colors, every = 0, alt = null, glow = false }) {
      pts.forEach(([px, py], k) => {
        const useAlt = alt && every && k % every === 0;
        add({
          shape: useAlt ? alt.shape : shape, x: r.x, y: r.y, vx: px * speed * unit, vy: py * speed * unit, drag: 0.955, g: 34 * unit,
          life: rnd(1.55, 1.85), size: (useAlt ? alt.size : size) * unit, color: colors(k), glow: glow || useAlt, twinkle: !useAlt && shape === 'dot',
        });
      });
    },
    fall({ shape, size, vy, sway, flip = 0, vr = 0, color: col, y = -20 }) {
      add({ shape, x: Math.random() * w, y, vx: 0, vy: vy * unit, drag: 1, g: 0, life: 30, size: size * unit, rot: rnd(0, Math.PI * 2), vr, sway: sway * unit, swayF: rnd(1.5, 3), flip, color: col, steady: true });
    },
    rise({ shape, size, vy, sway, color: col }) {
      add({ shape, x: rnd(0.08, 0.92) * w, y: h + 30 * unit, vx: 0, vy: vy * unit, drag: 1, g: 0, life: 30, size: size * unit, rot: rnd(-0.15, 0.15), vr: 0, sway: sway * unit, swayF: rnd(0.8, 1.6), color: col, steady: true });
    },
  };

  const ambient = list.flatMap((t) => THEMES[t].ambient.map((a) => ({ ...a, pal: palettes[t], acc: 0 })));
  // Confetti, snow and petals already on screen from the start.
  for (const a of ambient) {
    if (!a.prefill) continue;
    for (let i = 0; i < Math.round(a.rate * a.prefill); i += 1) {
      a.make(fx, a.pal);
      const q = parts[parts.length - 1];
      q.y = Math.random() * h * 0.9;
      q.age = Math.random() * 0.4;
    }
  }

  function launch(index, fxPos) {
    const theme = list[index % list.length];
    const pal = palettes[theme];
    const x = w * (fxPos + (Math.random() - 0.5) * 0.08);
    rockets.push({
      theme, round: Math.floor(index / list.length), x0: x, x, y0: h + 10, y: h + 10,
      tx: x + (Math.random() - 0.5) * w * 0.1, ty: h * (0.14 + Math.random() * 0.26),
      t: 0, T: 0.8 + Math.random() * 0.25, color: pick(pal.slice(0, Math.min(5, pal.length))), trail: [],
    });
  }

  function explode(r) {
    const t = THEMES[r.theme];
    t.bursts[r.round % t.bursts.length](fx, r, palettes[r.theme]);
  }

  // ---------------------------------------------------------------- drawing
  function withShape(x, y, size, rot, flip, draw) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    if (flip) ctx.scale(flip, 1);
    const s = size / 20;
    ctx.scale(s, s);
    ctx.translate(-12, -12);
    draw();
    ctx.restore();
  }

  function drawPathShape(shape, x, y, size, rot, flip, col, alpha) {
    ctx.globalAlpha = alpha;
    withShape(x, y, size, rot, flip, () => {
      ctx.fillStyle = col;
      if (shape === 'heart') ctx.fill(paths.heart);
      else if (shape === 'star') ctx.fill(paths.star);
      else if (shape === 'petal') ctx.fill(paths.petal);
      else if (shape === 'lotus') ctx.fill(paths.lotus);
      else if (shape === 'flower') {
        ctx.fill(paths.petals);
        ctx.fillStyle = '#ffd60a';
        ctx.fill(paths.center);
      } else if (shape === 'rose') {
        ctx.fillStyle = '#2d6a4f';
        ctx.fill(paths.roseLeaves);
        ctx.fillStyle = col;
        ctx.fill(paths.roseBody);
        ctx.strokeStyle = 'rgba(80, 0, 16, 0.55)';
        ctx.lineWidth = 1.3;
        ctx.stroke(paths.roseSwirl);
      } else if (shape === 'tulip') {
        ctx.strokeStyle = '#52b788';
        ctx.lineWidth = 1.8;
        ctx.stroke(paths.tulipStem);
        ctx.fillStyle = '#52b788';
        ctx.fill(paths.tulipLeaf);
        ctx.fillStyle = col;
        ctx.fill(paths.tulipHead);
      } else if (shape === 'snow') {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.stroke(paths.snow);
      }
    });
  }

  function drawDot(x, y, r, col, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawParticle(q, alpha) {
    const flip = q.flip ? Math.cos(q.age * q.flip + q.seed) : 0;
    if (q.shape === 'dot') {
      const tw = q.twinkle ? 0.65 + 0.35 * Math.sin(q.age * 28 + q.seed) : 1;
      drawDot(q.x, q.y, q.size, q.color, alpha * tw);
    } else if (q.shape === 'puff') {
      drawDot(q.x, q.y, q.size * 2, q.color, alpha * 0.28);
      drawDot(q.x, q.y, q.size, q.color, alpha);
    } else if (q.shape === 'confetti') {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(q.x, q.y);
      ctx.rotate(q.rot);
      if (q.flip) ctx.scale(Math.abs(flip) < 0.05 ? 0.05 : flip, 1);
      ctx.fillStyle = q.color;
      ctx.fillRect(-q.size / 2, -q.size * 0.3, q.size, q.size * 0.6);
      ctx.restore();
    } else if (q.shape === 'balloon') {
      const s = q.size;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(q.x, q.y);
      ctx.rotate(q.rot + Math.sin(q.age * 1.3 + q.seed) * 0.08);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, s * 1.12);
      ctx.quadraticCurveTo(s * 0.35, s * 1.8, 0, s * 2.6);
      ctx.stroke();
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.78, s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, s * 0.95);
      ctx.lineTo(-s * 0.15, s * 1.14);
      ctx.lineTo(s * 0.15, s * 1.14);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = alpha * 0.4;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-s * 0.3, -s * 0.4, s * 0.15, s * 0.28, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      if (q.glow) drawPathShape(q.shape, q.x, q.y, q.size * 1.9, q.rot, flip, q.color, alpha * 0.22);
      drawPathShape(q.shape, q.x, q.y, q.size, q.rot, flip, q.color, alpha);
    }
  }

  // ---------------------------------------------------------------- run loop
  let raf = 0;
  let begin = null;
  let last = 0;
  let launched = 0;
  let removeTimer = null;
  let done = false;

  function stop() {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    clearTimeout(removeTimer);
    win.removeEventListener('resize', resize);
    layer.remove();
  }

  function frame(ts) {
    if (done) return;
    if (!layer.isConnected) {
      stop();
      return;
    }
    if (begin === null) {
      begin = ts;
      last = ts;
    }
    const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000));
    last = ts;
    const elapsed = ts - begin;
    while (launched < PLAN.length && elapsed >= PLAN[launched][0]) {
      launch(launched, PLAN[launched][1]);
      launched += 1;
    }
    if (elapsed < AMBIENT_UNTIL) {
      for (const a of ambient) {
        a.acc += a.rate * dt;
        while (a.acc >= 1) {
          a.acc -= 1;
          a.make(fx, a.pal);
        }
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Sparks and ambient effects (drawn first so rocket heads sit on top).
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const q = parts[i];
      q.age += dt;
      if (q.age >= q.life || (q.steady && (q.y > h + 60 || q.y < -120))) {
        parts.splice(i, 1);
        continue;
      }
      const k = q.age / q.life;
      if (q.flash) {
        drawPathShape(q.shape, q.x, q.y, q.size * (0.4 + k * 0.9), 0, 0, q.color, 0.5 * (1 - k));
        continue;
      }
      const damp = q.drag === 1 ? 1 : q.drag ** (dt * 60);
      q.vx *= damp;
      q.vy = q.vy * damp + q.g * dt;
      q.x += (q.vx + (q.sway ? Math.cos(q.age * q.swayF + q.seed) * q.sway : 0)) * dt;
      q.y += q.vy * dt;
      q.rot += q.vr * dt;
      const alpha = q.steady ? Math.min(1, q.age / 0.5) : k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
      drawParticle(q, alpha);
    }

    // Rocket heads rise, leaving a light trail.
    for (let i = rockets.length - 1; i >= 0; i -= 1) {
      const r = rockets[i];
      r.t += dt;
      const p = Math.min(1, r.t / r.T);
      const e = 1 - (1 - p) ** 2;
      r.x = r.x0 + (r.tx - r.x0) * e;
      r.y = r.y0 + (r.ty - r.y0) * e;
      r.trail.push([r.x, r.y]);
      if (r.trail.length > 10) r.trail.shift();
      r.trail.forEach(([tx, ty], j) => drawDot(tx, ty, (1 + j * 0.22) * unit, '#ffe1a8', ((j + 1) / r.trail.length) * 0.6));
      const head = THEMES[r.theme].head;
      if (head === 'dot') drawDot(r.x, r.y, 3.2 * unit, '#fff3d6', 1);
      else drawPathShape(head, r.x, r.y, 9 * unit, 0, 0, '#fff3d6', 1);
      if (p >= 1) {
        rockets.splice(i, 1);
        explode(r);
      }
    }
    ctx.globalAlpha = 1;

    if (elapsed >= DURATION - FADE_MS && !layer.classList.contains('out')) {
      layer.classList.add('out');
      removeTimer = setTimeout(stop, FADE_MS + 50);
    }
    raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);
  return { stop, element: layer };
}
