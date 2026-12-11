// Built by tools/build-sky.mjs from tools/sky/. Do not edit here.
(() => {
'use strict';
// The sums behind the moonlit sky, kept apart from the canvas: a seeded star field, the
// moon's fixed crescent and its place, the aurora ribbons' slow paths, the tint that follows
// the clock, and the odd shooting star. Nothing here touches the page.

/** A small seeded random generator (mulberry32): the same seed gives the same sky every launch. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));

/** `#rgb`, `#rrggbb`, `rgb(…)` or `rgba(…)` as [r, g, b]; null for anything else. */
function parseColour(text) {
  const s = String(text ?? '').trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  if (m) return [m[1], m[2], m[3]].map((v) => Math.round(Math.min(255, Number(v))));
  return null;
}

// ---- the stars ----

/** How far (px) each depth layer follows the pointer: far, middle, near. */
const PARALLAX = [4, 9, 16];

/**
 * `n` stars, positions 0..1 of the window, so a resize stretches the sky and never reshuffles it.
 * Three depth layers (0 far: many, small, dim; 2 near: few, larger, brighter); about a third sit
 * along a faint diagonal band. `tint`: 0 the text colour, 1 lavender, 2 blue-white, 3 gold.
 * Every third near star carries a four-point glint.
 */
function makeStars(seed, n = 220) {
  const r = seeded(seed);
  const out = [];
  const far = Math.round(n * 0.6), mid = Math.round(n * 0.28);
  let nearIndex = 0;
  for (let i = 0; i < n; i++) {
    const layer = i < far ? 0 : i < far + mid ? 1 : 2;
    let x = r(), y = r();
    if (r() < 0.34) {
      const along = r();
      const off = Math.sqrt(-2 * Math.log(1 - r() * 0.999)) * Math.cos(TAU * r()) * 0.07;
      x = along + off * 0.45;
      y = 0.92 - along * 0.85 + off;
      x = ((x % 1) + 1) % 1;
      y = Math.min(0.999, Math.max(0, y));
    }
    const k = r();
    const size = [0.8 + k * 0.5, 1.15 + k * 0.5, 1.75 + k * 0.9][layer];
    const alpha = [0.36 + r() * 0.3, 0.45 + r() * 0.3, 0.64 + r() * 0.32][layer];
    const pick = r();
    const sp = 0.35 + r() * 1.3;
    const glint = layer === 2 && nearIndex++ % 3 === 0;
    out.push({
      x, y, layer, size, alpha,
      tint: pick < 0.78 ? 0 : pick < 0.88 ? 1 : pick < 0.96 ? 2 : 3,
      tw: glint ? 0.22 : 0.25 + r() * 0.3,
      sp, sp2: sp * (0.31 + r() * 0.22),
      ph: r() * TAU, ph2: r() * TAU,
      glint,
    });
  }
  return out;
}

/** How bright a star is at time `t` (seconds): two slow waves of its own, so the dips come irregularly. */
function starAlpha(s, t) {
  const f = (0.5 + 0.5 * Math.sin(t * s.sp + s.ph)) * (0.5 + 0.5 * Math.sin(t * s.sp2 + s.ph2));
  return s.alpha * (1 - s.tw * f);
}

/** The brightness a still (non-twinkling) star is drawn at: its average over the two waves. */
const staticAlpha = (s) => s.alpha * (1 - s.tw * 0.25);

/** Which stars twinkle (indices): about `n` of the middle and near layers that show, glints first. */
function pickTwinklers(stars, vis, n = 25) {
  const ok = stars.map((s, i) => i).filter((i) => stars[i].layer > 0 && vis[i] > 0.02);
  const glints = ok.filter((i) => stars[i].glint);
  const rest = ok.filter((i) => !stars[i].glint)
    .sort((a, b) => stars[b].tw * stars[b].alpha * vis[b] - stars[a].tw * stars[a].alpha * vis[a] || a - b);
  return [...glints, ...rest].slice(0, n);
}

/** For the first box, the indices of the other boxes it touches. */
function touching(first, boxes) {
  const out = [];
  boxes.forEach((b, j) => { if (b.x0 < first.x1 && b.x1 > first.x0 && b.y0 < first.y1 && b.y1 > first.y0) out.push(j); });
  return out;
}

// ---- the moon ----

/** The moon the sky shows: always the same clear waxing crescent (about a sixth lit). */
const CRESCENT_AGE = 0.14;

/** How the moon is lit at `age` (0 new, 0.5 full): light direction, lit fraction, earthshine. */
function moonLight(age) {
  const a = ((age % 1) + 1) % 1;
  return {
    lx: Math.sin(TAU * a),
    lz: -Math.cos(TAU * a),
    lit: (1 - Math.cos(TAU * a)) / 2,
    earthshine: ((1 + Math.cos(TAU * a)) / 2) ** 1.5,
  };
}

/** Where the moon sits: near the top right of the page area (the rectangle beside the sidebar). */
function moonPlace(page, w, h) {
  const pw = Math.max(1, page.right - page.left);
  const r = Math.min(180, Math.max(52, 0.075 * Math.min(pw, 1.5 * h)));
  const x = Math.min(w - r * 1.1, page.right - r - Math.max(0.035 * pw, r * 0.35));
  const y = page.top + r * 0.85 + 0.025 * h;
  return { x, y, r };
}

// ---- the aurora ----

/** The ribbons, in the aurora canvas's own units (0..1 across and down). */
const RIBBONS = [
  { y: 0.46, tilt: -0.1, bow: 0.1, amp: [0.07, 0.03, 0.01], fq: [0.8, 2.1, 5.3], w: [1 / 97, -1 / 61, 1 / 43], ph: [0.3, 1.9, 4.2], h: 0.42, below: 0.08, alpha: 0.95, env: [0.62, 1 / 131, 0.7] },
  { y: 0.3, tilt: 0.07, bow: 0.06, amp: [0.05, 0.025, 0.009], fq: [1.1, 2.7, 6.1], w: [-1 / 113, 1 / 71, -1 / 53], ph: [2.2, 0.4, 3.3], h: 0.3, below: 0.06, alpha: 0.85, env: [0.9, -1 / 157, 2.4] },
  { y: 0.58, tilt: 0.05, bow: 0.05, amp: [0.04, 0.02, 0.008], fq: [0.6, 1.9, 4.7], w: [1 / 89, 1 / 67, -1 / 47], ph: [4.1, 2.8, 0.9], h: 0.34, below: 0.08, alpha: 0.5, env: [0.45, 1 / 173, 4.4] },
];

/** Ribbon `i` at `u` (0..1 across) and time `t` (seconds): lower edge `y`, brightness `a`, height `h`. */
function auroraRibbon(i, u, t) {
  const R = RIBBONS[i];
  const c = u - 0.5;
  let y = R.y + R.tilt * c + R.bow * 4 * c * c;
  for (let k = 0; k < 3; k++) y += R.amp[k] * Math.sin(TAU * (R.fq[k] * u + R.w[k] * t) + R.ph[k]);
  const e = (0.5 + 0.5 * Math.sin(TAU * (R.env[0] * u + R.env[1] * t) + R.env[2])) ** 2.2;
  const rays = 0.84 + 0.16 * (0.55 * Math.sin(TAU * 11 * u + t * 0.13 + i)
    + 0.3 * Math.sin(TAU * 23 * u - t * 0.09 + 1 + i)
    + 0.15 * Math.sin(TAU * 37 * u + t * 0.05 + 2 * i));
  return { y, a: clamp01(R.alpha * (0.04 + 0.96 * e) * rays), h: R.h * (0.8 + 0.35 * e) };
}

// ---- the colours, and the time of day ----

/** `c` pushed away from its own grey by `k` (1 keeps it): a warm colour stays clean, never brown. */
function saturate(c, k) {
  const g = (c[0] + c[1] + c[2]) / 3;
  return c.map((v) => Math.round(Math.min(255, Math.max(0, g + (v - g) * k))));
}

// Four tints blended by the local clock (no location: fixed times). Dawn 05:30–08:00, day to 17:00,
// dusk to 20:00, deep night after. Each change takes an hour, half an hour either side of its time.
const DAWN_AT = 330, DAY_AT = 480, DUSK_AT = 1020, NIGHT_AT = 1200, BLEND_MIN = 30;

/** Deep night: the tint that changes nothing. */
const NIGHT = Object.freeze({ dawn: 0, day: 0, dusk: 0, night: 1 });

/** The weights (adding up to 1) of dawn, day, dusk and deep night at `minutes` past local midnight. */
function dayTint(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  const up = (at) => smooth(at - BLEND_MIN, at + BLEND_MIN, m);
  const dawn = up(DAWN_AT) * (1 - up(DAY_AT));
  const day = up(DAY_AT) * (1 - up(DUSK_AT));
  const dusk = up(DUSK_AT) * (1 - up(NIGHT_AT));
  return { dawn, day, dusk, night: Math.max(0, 1 - dawn - day - dusk) };
}

const localMinutes = (d) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
const TINT_EVERY_MS = 600000;
const sameTint = (a, b, eps = 0.01) => ['dawn', 'day', 'dusk', 'night'].every((k) => Math.abs(a[k] - b[k]) < eps);

/**
 * The sky's colours from the theme colours `col` (text, bg, glow, glow2, lavender, teal, mint,
 * blue, gold, rose), moved by the tint: three ribbons as [lower edge, top], the glow round the
 * moon, the horizon haze and the moon's halo. The window stays dark at every hour.
 */
function skyPalette(col, tint = NIGHT) {
  const teal = mix(col.teal, col.mint, 0.15);
  const top = mix(col.lavender, col.blue, 0.15);
  const haze = mix(col.glow2, col.glow, 0.45);
  const base = {
    ribbons: [[teal, col.lavender], [col.lavender, top], [mix(teal, col.lavender, 0.25), col.lavender]],
    halo: mix(col.text, col.lavender, 0.55),
  };
  const t = {
    night: { bg: col.bg, glow: col.glow, haze, hazeGain: 1, hazeTop: 0.62, auroraGain: 1 },
    dawn: { bg: mix(col.bg, col.rose, 0.035), glow: mix(col.glow, col.rose, 0.2), haze: saturate(mix(col.rose, col.lavender, 0.2), 1.15), hazeGain: 1.35, hazeTop: 0.46, auroraGain: 0.8 },
    day: { bg: mix(col.bg, col.blue, 0.05), glow: mix(col.glow, col.blue, 0.25), haze: mix(haze, col.blue, 0.45), hazeGain: 1.2, hazeTop: 0.56, auroraGain: 0.7 },
    dusk: { bg: mix(col.bg, col.rose, 0.025), glow: mix(col.glow, col.rose, 0.18), haze: saturate(mix(col.gold, col.rose, 0.3), 1.35), hazeGain: 1.4, hazeTop: 0.44, auroraGain: 0.9 },
  };
  const names = ['dawn', 'day', 'dusk', 'night'];
  const colour = (key) => [0, 1, 2].map((i) => Math.round(clamp255(names.reduce((s, n) => s + (tint[n] ?? 0) * t[n][key][i], 0))));
  const number = (key) => names.reduce((s, n) => s + (tint[n] ?? 0) * t[n][key], 0);
  return { ...base, bg: colour('bg'), glow: colour('glow'), haze: colour('haze'), hazeGain: number('hazeGain'), hazeTop: number('hazeTop'), auroraGain: number('auroraGain') };
}
const clamp255 = (v) => Math.min(255, Math.max(0, v));

// ---- shooting stars ----

/** Milliseconds until the next shooting star: 40 to 90 seconds. */
const nextShootIn = (rand) => 40000 + rand() * 50000;

/** Whether the segment (x0,y0)-(x1,y1) crosses or lies in the rectangle (Liang–Barsky). */
function segmentHitsRect(x0, y0, x1, y1, r) {
  const dx = x1 - x0, dy = y1 - y0;
  let lo = 0, hi = 1;
  for (const [p, q] of [[-dx, x0 - r.left], [dx, r.right - x0], [-dy, y0 - r.top], [dy, r.bottom - y0]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > hi) return false; if (t > lo) lo = t; } else { if (t < lo) return false; if (t < hi) hi = t; }
  }
  return lo <= hi;
}

function segDist(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const q = clamp01(((px - x0) * dx + (py - y0) * dy) / Math.max(1e-9, dx * dx + dy * dy));
  return Math.hypot(px - (x0 + dx * q), py - (y0 + dy * q));
}

/** A path for one shooting star: starts high, falls shallow, never crosses the page's middle or the moon. */
function planShoot(rand, w, h, page, moon) {
  const pw = page.right - page.left, ph = page.bottom - page.top;
  const avoid = { left: page.left + 0.2 * pw, top: page.top + 0.2 * ph, right: page.right - 0.2 * pw, bottom: page.bottom };
  for (let i = 0; i < 12; i++) {
    const x0 = w * (0.04 + 0.92 * rand());
    const y0 = h * (0.02 + 0.14 * rand());
    const dir = rand() < 0.5 ? -1 : 1;
    const ang = (14 + 18 * rand()) * Math.PI / 180;
    const len = Math.min(440, w * (0.09 + 0.08 * rand()));
    const x1 = x0 + dir * Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    const dur = 700 + 600 * rand();
    if (x1 < -40 || x1 > w + 40) continue;
    if (segmentHitsRect(x0, y0, x1, y1, avoid)) continue;
    if (moon && segDist(moon.x, moon.y, x0, y0, x1, y1) < moon.r * 1.4) continue;
    return { x0, y0, x1, y1, dur };
  }
  return null;
}

/** The shooting star `elapsed` ms into its path: head position, brightness, tail length; null outside it. */
function shootAt(p, elapsed) {
  if (!(elapsed >= 0 && elapsed <= p.dur)) return null;
  const q = elapsed / p.dur;
  const len = Math.hypot(p.x1 - p.x0, p.y1 - p.y0);
  return {
    x: p.x0 + (p.x1 - p.x0) * q,
    y: p.y0 + (p.y1 - p.y0) * q,
    alpha: smooth(0, 0.12, q) * (1 - smooth(0.55, 1, q)),
    tail: len * 0.38 * Math.min(1, 0.15 + q / 0.35),
    angle: Math.atan2(p.y1 - p.y0, p.x1 - p.x0),
  };
}

// (Adapted from the author's own sky code; the Steam copy adds a slow colour drift of the aurora: driftRibbons.)
// The window's background: a moonlit sky in layers, so as few pixels as possible change.
// WebKitGTK rasters every canvas on the processor and composites each changed pixel again
// under the translucent cards, so:
//   #sky          the still layer: deep sky, a lavender glow, the moon with its halo, the horizon
//                 haze and the far stars. Drawn on resize and when the clock's tint moves.
//   .sky-aurora   three soft ribbons on a tiny canvas the compositor stretches over the top of
//                 the window; redrawn four times a second.
//   .sky-stars    the middle and near stars, one canvas each, drawn once. About 25 twinkle:
//                 eight times a second each is cleared and redrawn in its own small rectangle.
//                 The pointer shifts the two canvases with a CSS transform (no redraw).
//   .sky-shoot    the odd shooting star, on a small canvas that exists only along its path.
// The sky moves only while the Steam window is the focused window and showing. In the background,
// hidden, or with reduced motion it draws one still frame and runs nothing.

const SEED = 20261209;
const TICK_MS = 125; // the twinkle: 8 redraws a second
const AURORA_EVERY = 2; // the aurora on every second tick: 4 a second
const MOVE_FPS = 30; // parallax and a shooting star, only while they move
const STILL_T = 42; // the moment a still frame shows
const AW = 320, AH = 144; // the aurora canvas: tiny, stretched by the compositor
const SH = 96; // height of a ribbon's colour profile
const EDGE = 0.84; // where in that profile the bright lower edge sits
const AURORA_GAIN = 0.72;
const MOON_R0 = 200; // the moon is rendered once at this radius, then scaled
const MOON_ALPHA = 0.5;
const MOON_TILT = 0.28; // the lit side turned a little downward, as an evening crescent leans

const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** A smooth, seeded value noise (for the moon's faint seas). */
function valueNoise(seed) {
  const r = seeded(seed);
  const N = 64, g = new Float32Array(N * N);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const at = (x, y) => g[((y % N + N) % N) * N + ((x % N + N) % N)];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
}

/** The moon's surface brightness (about 0.7 to 1): faint darker seas and a fine grain. */
function moonAlbedo(size) {
  const n = valueNoise(SEED + 7);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const low = 0.6 * n(u * 3.1 + 11, v * 3.1 + 5) + 0.4 * n(u * 6.3 + 3, v * 6.3 + 17);
      const fine = n(u * 19 + 31, v * 19 + 7) - 0.5;
      out[y * size + x] = 0.95 - 0.24 * smooth(0.5, 0.72, low) + 0.07 * fine;
    }
  }
  return out;
}

/**
 * Starts the sky on `canvas` (the still layer; the other layers are made here and placed after
 * it). `area` is the page area beside the sidebar: the moon sits at its top right.
 * `reduced()` says whether motion is off; `onReduce(fn)` calls back when that changes.
 */
function startSky(canvas, { area, reduced, onReduce }) {
  const sctx = canvas.getContext('2d');
  const aurora = canvasOf(AW, AH);
  const layerEls = [1, 2].map((l) => { const c = document.createElement('canvas'); c.className = `sky-layer sky-stars sky-stars-${l}`; return c; });
  const shootEl = document.createElement('canvas');
  aurora.className = 'sky-layer sky-aurora';
  shootEl.className = 'sky-shoot';
  shootEl.hidden = true;
  for (const el of [aurora, ...layerEls, shootEl]) el.setAttribute('aria-hidden', 'true');
  canvas.after(aurora, ...layerEls, shootEl);
  const actx = aurora.getContext('2d');
  const lctx = layerEls.map((c) => c.getContext('2d'));
  const shctx = shootEl.getContext('2d');

  const stars = makeStars(SEED, 220);
  const starVis = new Float32Array(stars.length);
  const rand = Math.random;
  const params = new URLSearchParams(location.search);
  // In the browser preview, `?clock=HH:MM` holds the tint still for pictures.
  const clock = /^(\d{1,2}):(\d{2})$/.exec(params.get('clock') ?? '');
  const forcedTint = clock ? dayTint(Number(clock[1]) * 60 + Number(clock[2])) : null;

  let col = null, pal = null, sprites = null, moonSprite = null;
  let tint = NIGHT, tintTimer = null;
  let w = 0, h = 0, ss = 1, sd = 1;
  let page = { left: 0, top: 0, right: 1, bottom: 1 };
  let moon = { x: 0, y: 0, r: 60 };
  let twinklers = [], twBoxes = [], twNear = [];
  const isTwinkler = new Set();
  const ribbonSprites = [];
  let timer = null, raf = null, lastMove = null, ticks = 0;
  let focused = document.hasFocus();
  const pointer = { tx: 0, ty: 0, x: 0, y: 0, shown: '' };
  const t0 = performance.now();
  let nextShoot = null, shooting = null;
  let stale = false; // a size or tint change that arrived while hidden

  // ---- colours ----
  function readColours() {
    const probe = document.createElement('span');
    probe.style.display = 'none';
    document.body.append(probe);
    probe.style.color = 'var(--text)';
    const text = parseColour(getComputedStyle(probe).color) ?? [255, 255, 255];
    const read = (v) => {
      probe.style.color = '';
      probe.style.color = `var(${v})`;
      return parseColour(getComputedStyle(probe).color) ?? text;
    };
    col = {
      text, bg: read('--bg'), glow: read('--bg-glow'), glow2: read('--bg-glow-2'),
      lavender: read('--c2'), teal: read('--c6'), mint: read('--c3'), blue: read('--c5'),
      gold: read('--accent'), rose: read('--c4'),
    };
    probe.remove();
  }

  // ---- sprites ----
  /** A 1-pixel-wide column: a bright soft lower edge, a long fade upwards, `low` turning to `high`. */
  function ribbonProfile(low, high, into = canvasOf(1, SH)) {
    const c = into.getContext('2d');
    const img = c.createImageData(1, SH);
    for (let i = 0; i < SH; i++) {
      const v = (i + 0.5) / SH;
      const p = v >= EDGE ? Math.exp(-(((v - EDGE) / 0.085) ** 2)) : Math.exp(-(EDGE - v) / 0.32) * smooth(0, 0.45, v);
      const rgb = mix(high, low, smooth(0.35, EDGE, v));
      img.data.set([rgb[0], rgb[1], rgb[2], Math.round(p * 255)], i * 4);
    }
    c.putImageData(img, 0, 0);
    return into;
  }

  function retint() {
    pal = skyPalette(col, tint);
    pal.ribbons.forEach(([low, high], i) => { ribbonSprites[i] = ribbonProfile(low, high, ribbonSprites[i]); });
  }

  // The aurora slowly changes colour while it moves: each ribbon walks round the cool colours of
  // the palette (teal, mint, blue, lavender, rose-lavender), one full round every DRIFT_S seconds.
  // Neighbours are blended, never gold into lavender (that gives grey). A still frame keeps the
  // palette's own colours.
  const DRIFT_S = 300;
  let drifted = false;
  function driftRibbons(t) {
    const stops = [pal.ribbons[0][0], col.mint, col.blue, col.lavender, mix(col.lavender, col.rose, 0.45)];
    const at = (x) => {
      const p = (((x % 1) + 1) % 1) * stops.length, i = Math.floor(p);
      return mix(stops[i], stops[(i + 1) % stops.length], smooth(0, 1, p - i));
    };
    const ph = t / DRIFT_S;
    [0, 0.42, 0.2].forEach((off, i) => { ribbonSprites[i] = ribbonProfile(at(ph + off), at(ph + off + 0.3), ribbonSprites[i]); });
    drifted = true;
  }

  function buildSprites() {
    const dot = (c) => {
      const s = canvasOf(24, 24), x = s.getContext('2d');
      const g = x.createRadialGradient(12, 12, 0, 12, 12, 12);
      g.addColorStop(0, rgba(c, 1));
      g.addColorStop(0.16, rgba(c, 0.92));
      g.addColorStop(0.32, rgba(c, 0.28));
      g.addColorStop(0.6, rgba(c, 0.06));
      g.addColorStop(1, rgba(c, 0));
      x.fillStyle = g;
      x.fillRect(0, 0, 24, 24);
      return s;
    };
    const tints = [col.text, mix(col.text, col.lavender, 0.6), mix(col.text, col.blue, 0.55), mix(col.text, col.gold, 0.6)];
    // The glint: a four-point star, long thin rays fading out, drawn at device pixels.
    const glint = (c) => {
      const n = Math.round(44 * sd), m = n / 2, s = canvasOf(n, n), x = s.getContext('2d');
      for (const [dx, dy, len] of [[1, 0, m], [0, 1, m * 0.82]]) {
        const g = x.createLinearGradient(m - dx * len, m - dy * len, m + dx * len, m + dy * len);
        g.addColorStop(0, rgba(c, 0));
        g.addColorStop(0.5, rgba(c, 0.9));
        g.addColorStop(1, rgba(c, 0));
        x.fillStyle = g;
        const th = Math.max(1, sd);
        if (dx) x.fillRect(m - len, m - th / 2, len * 2, th); else x.fillRect(m - th / 2, m - len, th, len * 2);
      }
      return s;
    };
    const streak = canvasOf(256, 8), sx = streak.getContext('2d');
    const g = sx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, rgba(col.text, 0));
    g.addColorStop(0.7, rgba(mix(col.text, col.lavender, 0.4), 0.35));
    g.addColorStop(1, rgba(col.text, 0.95));
    sx.fillStyle = g;
    sx.fillRect(0, 3, 256, 2);
    sx.globalAlpha = 0.25;
    sx.fillRect(0, 2, 256, 4);
    // Dither: one level of noise, added, breaks the bands a slow dark gradient makes on 8-bit screens.
    const noise = canvasOf(128, 128), nx = noise.getContext('2d');
    const img = nx.createImageData(128, 128), nr = seeded(SEED + 3);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = nr() < 0.5 ? 1 : 0;
      img.data[i + 3] = 255;
    }
    nx.putImageData(img, 0, 0);
    sprites = { dots: tints.map(dot), glints: tints.map(glint), streak, dither: sctx.createPattern(noise, 'repeat') };
  }

  /** The moon as a fixed crescent, rendered per pixel once: lit like a sphere, faint seas, earthshine. */
  function buildMoon() {
    const L = moonLight(CRESCENT_AGE);
    const R = MOON_R0, size = R * 2 + 4, c = size / 2;
    const albedo = moonAlbedo(size);
    const lx = L.lx * Math.cos(MOON_TILT), ly = L.lx * Math.sin(MOON_TILT), lz = L.lz;
    const lit = col.text;
    const earth = mix(col.blue, col.lavender, 0.4);
    const es = 0.06 * L.earthshine + 0.015;
    moonSprite = canvasOf(size, size);
    const x = moonSprite.getContext('2d');
    const img = x.createImageData(size, size);
    const d = img.data;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const nx = (px + 0.5 - c) / R, ny = (py + 0.5 - c) / R;
        const d2 = nx * nx + ny * ny;
        const cov = Math.min(1, Math.max(0, (1 - Math.sqrt(d2)) * R + 0.5));
        if (cov <= 0) continue;
        const nz = Math.sqrt(Math.max(0, 1 - d2));
        const mu0 = nx * lx + ny * ly + nz * lz;
        // Lommel–Seeliger: the moon is about as bright at its rim as at its middle.
        const ls = mu0 > 0 ? Math.min(1.15, (2 * mu0) / (mu0 + nz + 0.02)) : 0;
        const a = albedo[py * size + px];
        const sun = ls * smooth(-0.015, 0.12, mu0) * a;
        const shine = es * (0.55 + 0.45 * nz) * a * (1 - smooth(0, 0.2, mu0));
        const lum = sun + shine;
        if (lum <= 0) continue;
        const f = sun / lum;
        const o = (py * size + px) * 4;
        d[o] = earth[0] + (lit[0] - earth[0]) * f;
        d[o + 1] = earth[1] + (lit[1] - earth[1]) * f;
        d[o + 2] = earth[2] + (lit[2] - earth[2]) * f;
        d[o + 3] = Math.min(255, lum * 255) * cov;
      }
    }
    x.putImageData(img, 0, 0);
    moonSprite.light = L;
  }

  // ---- layout ----
  const starPx = (s) => [s.x * w, s.y * h];
  const dotSize = (s) => s.size * 3.4;
  /** The star's rectangle in CSS px, on whole device pixels, glint included. */
  function boxOf(s) {
    const [x, y] = starPx(s);
    const half = Math.max(dotSize(s) / 2, s.glint ? sprites.glints[s.tint].width / sd / 2 : 0) + 1;
    const snap = (v, up) => (up ? Math.ceil(v * sd) : Math.floor(v * sd)) / sd;
    return { x0: snap(x - half, false), y0: snap(y - half, false), x1: snap(x + half, true), y1: snap(y + half, true) };
  }

  function layout() {
    const dpr = window.devicePixelRatio || 1;
    w = window.innerWidth;
    h = window.innerHeight;
    // Soft layers need no more than one pixel per CSS pixel; the stars stay crisp up to 2x.
    ss = Math.min(dpr, 1, 2560 / Math.max(1, w));
    sd = Math.min(dpr, 2);
    canvas.width = Math.max(1, Math.round(w * ss));
    canvas.height = Math.max(1, Math.round(h * ss));
    for (const el of layerEls) {
      el.width = Math.max(1, Math.round(w * sd));
      el.height = Math.max(1, Math.round(h * sd));
    }
    const r = area?.getBoundingClientRect();
    page = r && r.width > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : { left: 0, top: 0, right: w, bottom: h };
    moon = moonPlace(page, w, h);
    // How much of each star shows: none behind the moon's disc, fewer in its glow and in the haze.
    stars.forEach((s, i) => {
      const dist = Math.hypot(s.x * w - moon.x, s.y * h - moon.y);
      const nearMoon = dist < moon.r * 1.12 ? 0 : 0.2 + 0.8 * smooth(moon.r * 1.12, moon.r * 2.9, dist);
      starVis[i] = nearMoon * (1 - 0.65 * smooth(0.78, 1, s.y));
    });
    buildSprites();
    twinklers = pickTwinklers(stars, starVis);
    isTwinkler.clear();
    for (const i of twinklers) isTwinkler.add(i);
    twBoxes = twinklers.map((i) => boxOf(stars[i]));
    // Every star of the same layer whose rectangle touches a twinkler's is redrawn with it, clipped.
    twNear = twinklers.map((i, k) => {
      const same = stars.map((s, j) => j).filter((j) => stars[j].layer === stars[i].layer && starVis[j] > 0.01);
      return touching(twBoxes[k], same.map((j) => boxOf(stars[j]))).map((n) => same[n]);
    });
  }

  // ---- drawing ----
  /** A star at time `t` (null: its still brightness). Only twinklers change with time. */
  function drawStar(c, i, t) {
    const s = stars[i];
    const live = isTwinkler.has(i) && t != null;
    const a = (live ? starAlpha(s, t) : staticAlpha(s)) * starVis[i];
    if (a < 0.02) return;
    const [x, y] = starPx(s);
    const d = dotSize(s);
    c.globalAlpha = a;
    c.drawImage(sprites.dots[s.tint], x - d / 2, y - d / 2, d, d);
    if (s.glint) {
      const gs = sprites.glints[s.tint];
      const gw = gs.width / sd;
      c.globalAlpha = a * (0.42 + (live ? 0.18 * Math.sin(t * 0.5 + s.ph) : 0));
      c.drawImage(gs, x - gw / 2, y - gw / 2, gw, gw);
    }
  }

  function drawStatic() {
    const c = sctx;
    c.setTransform(ss, 0, 0, ss, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = rgba(pal.bg, 1);
    c.fillRect(0, 0, w, h);
    const big = Math.max(w, h);
    // The lavender glow the moon throws over the upper sky.
    let g = c.createRadialGradient(moon.x, moon.y - moon.r * 0.4, 0, moon.x, moon.y - moon.r * 0.4, big * 0.78);
    g.addColorStop(0, rgba(pal.glow, 0.2));
    g.addColorStop(0.3, rgba(pal.glow, 0.085));
    g.addColorStop(0.65, rgba(pal.glow, 0.025));
    g.addColorStop(1, rgba(pal.glow, 0));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // A faint warmth low on the left.
    g = c.createRadialGradient(w * 0.08, h * 1.08, 0, w * 0.08, h * 1.08, big * 0.5);
    g.addColorStop(0, rgba(col.glow2, 0.07));
    g.addColorStop(1, rgba(col.glow2, 0));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // The horizon haze (stronger at dawn and dusk).
    const hg = pal.hazeGain, ht = pal.hazeTop;
    g = c.createLinearGradient(0, h * ht, 0, h);
    g.addColorStop(0, rgba(pal.haze, 0));
    g.addColorStop(0.55, rgba(pal.haze, 0.035 * hg));
    g.addColorStop(0.85, rgba(pal.haze, 0.08 * hg));
    g.addColorStop(1, rgba(pal.haze, Math.min(1, 0.12 * hg)));
    c.fillStyle = g;
    c.fillRect(0, h * ht, w, h * (1 - ht));
    // The far stars: small and dim, part of the still sky.
    for (let i = 0; i < stars.length; i++) if (stars[i].layer === 0 && starVis[i] > 0.01) drawStar(c, i, null);
    c.globalAlpha = 1;
    // The moon's halo: glare around its lit part.
    const L = moonSprite.light, hb = 0.35 + 0.65 * Math.sqrt(L.lit);
    const hx = moon.x + L.lx * Math.cos(MOON_TILT) * moon.r * 0.55, hy = moon.y + L.lx * Math.sin(MOON_TILT) * moon.r * 0.55;
    g = c.createRadialGradient(hx, hy, 0, hx, hy, moon.r * 3.4);
    g.addColorStop(0, rgba(pal.halo, 0.17 * hb));
    g.addColorStop(0.3, rgba(pal.halo, 0.075 * hb));
    g.addColorStop(0.6, rgba(pal.halo, 0.022 * hb));
    g.addColorStop(1, rgba(pal.halo, 0));
    c.fillStyle = g;
    c.fillRect(hx - moon.r * 3.4, hy - moon.r * 3.4, moon.r * 6.8, moon.r * 6.8);
    // The moon's body hides the glow behind it, so its dark part reads as a sphere, not a hole.
    g = c.createRadialGradient(moon.x, moon.y, 0, moon.x, moon.y, moon.r);
    g.addColorStop(0, rgba(pal.bg, 0.55));
    g.addColorStop(0.9, rgba(pal.bg, 0.5));
    g.addColorStop(1, rgba(pal.bg, 0));
    c.fillStyle = g;
    c.fillRect(moon.x - moon.r, moon.y - moon.r, moon.r * 2, moon.r * 2);
    c.globalAlpha = MOON_ALPHA * (1 - 0.42 * L.lit);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    const k = moon.r / MOON_R0, half = moonSprite.width / 2;
    c.drawImage(moonSprite, moon.x - half * k, moon.y - half * k, half * 2 * k, half * 2 * k);
    c.globalAlpha = 1;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = sprites.dither;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.globalCompositeOperation = 'source-over';
  }

  function drawAurora(t) {
    const c = actx;
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, AW, AH);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < RIBBONS.length; i++) {
      const sprite = ribbonSprites[i];
      for (let x = 0; x < AW; x++) {
        const r = auroraRibbon(i, (x + 0.5) / AW, t);
        if (r.a < 0.01) continue;
        const hh = r.h * AH;
        c.globalAlpha = r.a * AURORA_GAIN * pal.auroraGain;
        c.drawImage(sprite, 0, 0, 1, SH, x, r.y * AH - hh, 1, hh / EDGE);
      }
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  }

  /** The middle and near star canvases in full, the twinklers at time `t`. */
  function drawLayers(t) {
    for (const [k, c] of lctx.entries()) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, layerEls[k].width, layerEls[k].height);
      c.setTransform(sd, 0, 0, sd, 0, 0);
      for (let i = 0; i < stars.length; i++) if (stars[i].layer === k + 1 && starVis[i] > 0.01) drawStar(c, i, t);
      c.globalAlpha = 1;
    }
  }

  /** The twinkle: each twinkler's small rectangle cleared and its stars redrawn, clipped to it. */
  function drawTwinkle(t) {
    for (let k = 0; k < twinklers.length; k++) {
      const c = lctx[stars[twinklers[k]].layer - 1];
      const b = twBoxes[k];
      c.save();
      c.setTransform(sd, 0, 0, sd, 0, 0);
      c.beginPath();
      c.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      c.clip();
      c.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      for (const j of twNear[k]) drawStar(c, j, t);
      c.restore();
    }
  }

  /** The parallax: the two star canvases follow the pointer by a CSS transform, written only when it changed. */
  function placeLayers() {
    const key = `${pointer.x.toFixed(3)}|${pointer.y.toFixed(3)}`;
    if (key === pointer.shown) return;
    pointer.shown = key;
    layerEls.forEach((el, k) => {
      const p = PARALLAX[k + 1];
      el.style.transform = `translate(${(pointer.x * p).toFixed(2)}px, ${(pointer.y * p * 0.7).toFixed(2)}px)`;
    });
  }

  function drawShoot(ts) {
    const p = shootAt(shooting.plan, ts - shooting.start);
    if (!p) { shooting = null; shootEl.hidden = true; return; }
    const b = shooting.box;
    const c = shctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, shootEl.width, shootEl.height);
    if (p.alpha <= 0.01) return;
    c.setTransform(sd, 0, 0, sd, 0, 0);
    c.translate(p.x - b.x0, p.y - b.y0);
    c.rotate(p.angle);
    c.globalAlpha = p.alpha * 0.85;
    c.drawImage(sprites.streak, -p.tail, -2, p.tail, 4);
    c.globalAlpha = p.alpha;
    c.drawImage(sprites.dots[0], -3, -3, 6, 6);
    c.globalAlpha = 1;
  }

  /** A shooting star on its own small canvas, laid over its path only. */
  function startShoot(ts) {
    const plan = planShoot(rand, w, h, page, moon);
    if (!plan) return;
    const pad = 12;
    const box = {
      x0: Math.floor(Math.min(plan.x0, plan.x1) - pad), y0: Math.floor(Math.min(plan.y0, plan.y1) - pad),
      x1: Math.ceil(Math.max(plan.x0, plan.x1) + pad), y1: Math.ceil(Math.max(plan.y0, plan.y1) + pad),
    };
    shootEl.width = Math.round((box.x1 - box.x0) * sd);
    shootEl.height = Math.round((box.y1 - box.y0) * sd);
    shootEl.style.width = `${box.x1 - box.x0}px`;
    shootEl.style.height = `${box.y1 - box.y0}px`;
    shootEl.style.transform = `translate(${box.x0}px, ${box.y0}px)`;
    shootEl.hidden = false;
    shooting = { plan, start: ts, box };
    wantMove();
  }

  /** Everything, at one moment: used for the first frame, a resize, a tint change, and when the sky stops. */
  function drawAll(t) {
    drawStatic();
    drawAurora(t);
    drawLayers(t);
    stale = false;
  }

  // ---- the loops ----
  const shown = () => document.visibilityState !== 'hidden';
  const live = () => shown() && focused && !reduced();
  const seconds = () => (performance.now() - t0) / 1000;

  /** The slow loop: the twinkle every tick, the aurora every second tick. */
  function tick() {
    timer = null;
    if (!live()) return;
    const begin = performance.now();
    const t = (begin - t0) / 1000;
    if (ticks % (AURORA_EVERY * 8) === 0) driftRibbons(t); // the colours: once every two seconds
    if (ticks++ % AURORA_EVERY === 0) drawAurora(t);
    drawTwinkle(t);
    if (nextShoot == null) nextShoot = begin + (params.has('shoot') ? 1500 : nextShootIn(rand));
    if (!shooting && begin >= nextShoot) {
      startShoot(begin);
      nextShoot = begin + nextShootIn(rand);
    }
    timer = setTimeout(tick, TICK_MS);
  }

  /** The fast loop, only while something moves: the parallax easing and a shooting star. */
  function moveFrame(ts) {
    raf = null;
    if (!live()) return;
    if (lastMove == null || ts - lastMove >= 1000 / MOVE_FPS - 4) {
      lastMove = ts;
      pointer.x += (pointer.tx - pointer.x) * 0.12;
      pointer.y += (pointer.ty - pointer.y) * 0.12;
      if (Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) < 0.002) { pointer.x = pointer.tx; pointer.y = pointer.ty; }
      placeLayers();
      if (shooting) drawShoot(ts);
    }
    if (pointer.x !== pointer.tx || pointer.y !== pointer.ty || shooting) raf = requestAnimationFrame(moveFrame);
  }

  function wantMove() {
    if (raf == null && live()) { lastMove = null; raf = requestAnimationFrame(moveFrame); }
  }

  /** Runs or stops the loops to match the current state. */
  function update() {
    if (live()) {
      if (stale) drawAll(seconds());
      if (timer == null) { nextShoot = null; timer = setTimeout(tick, 0); }
    } else {
      if (timer != null) { clearTimeout(timer); timer = null; }
      if (raf != null) { cancelAnimationFrame(raf); raf = null; }
      shooting = null;
      shootEl.hidden = true;
      if (drifted && reduced()) { retint(); drifted = false; }
      if (shown() && (stale || reduced())) {
        pointer.x = pointer.y = pointer.tx = pointer.ty = 0;
        placeLayers();
        drawAll(reduced() ? STILL_T : seconds());
      }
    }
    if (shown()) { applyTint(); scheduleTint(); }
    else if (tintTimer != null) { clearTimeout(tintTimer); tintTimer = null; }
  }

  // ---- the time of day ----
  /** Reads the clock's tint and, if it moved, recolours the sky once. */
  function applyTint() {
    const next = forcedTint ?? dayTint(localMinutes(new Date()));
    if (sameTint(next, tint)) return;
    tint = next;
    retint();
    if (!shown()) { stale = true; return; }
    drawStatic();
    if (!live()) drawAurora(reduced() ? STILL_T : seconds());
  }

  function scheduleTint() {
    if (tintTimer != null || forcedTint || !shown()) return;
    tintTimer = setTimeout(() => { tintTimer = null; if (!shown()) return; applyTint(); scheduleTint(); }, TINT_EVERY_MS);
  }

  readColours();
  buildMoon();
  layout();
  tint = forcedTint ?? dayTint(localMinutes(new Date()));
  retint();
  drawAll(reduced() ? STILL_T : 0);

  // A drag-resize fires many events; the canvases are resized once per animation frame.
  let resizeAsk = null;
  window.addEventListener('resize', () => {
    if (resizeAsk != null) return;
    resizeAsk = requestAnimationFrame(() => {
      resizeAsk = null;
      layout();
      if (shown()) drawAll(reduced() ? STILL_T : seconds()); else stale = true;
    });
  });
  window.addEventListener('pointermove', (e) => {
    if (!live()) return;
    pointer.tx = (e.clientX / Math.max(1, w)) * 2 - 1;
    pointer.ty = (e.clientY / Math.max(1, h)) * 2 - 1;
    wantMove();
  }, { passive: true });
  window.addEventListener('focus', () => { focused = true; update(); });
  window.addEventListener('blur', () => { focused = false; update(); });
  document.addEventListener('visibilitychange', update);
  onReduce(update);
  update();

  return { get running() { return timer != null || raf != null; } };
}


// ---- Steam: put the sky behind the main window ----
function moonlitSky() {
  if (window.__moonlitSky || !document.body) return;
  // skin.json loads this script only into the main Steam window.
  const canvas = document.createElement('canvas');
  canvas.id = 'moonlit-sky';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  // The sky moves (aurora, twinkle, the odd shooting star) only while the Steam window is in
  // front and showing. The theme option "Still sky" sets --moonlit-sky-still, which freezes it.
  const still = () => getComputedStyle(document.documentElement).getPropertyValue('--moonlit-sky-still').trim() !== '';
  let changed = () => {};
  let was = still();
  // The option can change while Steam runs: looked at when the window gains or loses focus.
  const recheck = () => { const now = still(); if (now !== was) { was = now; changed(); } };
  window.addEventListener('focus', recheck);
  window.addEventListener('blur', recheck);
  // The moon sits at the top right of the page area, under the top bar.
  const area = { getBoundingClientRect: () => (document.querySelector('.ContentFrame') || document.body).getBoundingClientRect() };
  window.__moonlitSky = startSky(canvas, { area, reduced: still, onReduce: (fn) => { changed = fn; } });
}
// The sky reads its colours from the theme's style sheet, which may arrive after this script:
// wait for it (checked every 200 ms, given up after 30 s; nothing runs after that).
function moonlitWhenReady(tries) {
  const ready = document.body && getComputedStyle(document.documentElement).getPropertyValue('--bg-glow').trim();
  if (ready) moonlitSky();
  else if (tries > 0) setTimeout(() => moonlitWhenReady(tries - 1), 200);
}
moonlitWhenReady(150);
})();
