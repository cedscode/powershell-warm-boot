/** A tiny painter for pixel art: shapes on a grid, and sprites written as rows of letters. No DOM in here, except in canvasOf. */
export const C = {
  // The colours of the island, the same names as the CSS variables.
  night: "#0a2230", deep: "#10394a", sea: "#17677a", lagoon: "#2fc3b4", foam: "#e6f6f1", sand: "#f1d6a3", wood: "#9a6a43", coral: "#ff7059", lantern: "#ffc65a", leaf: "#4fae5b", dusk: "#5b3f7d", ink: "#0d1b24", term: "#012456", "term-ink": "#e9eef5", termInk: "#e9eef5",
  // Their shades: l lighter, d darker.
  nightd: "#071822", deepl: "#17505f", seal: "#2293a0", lagoonl: "#9af0dc", lagoond: "#1b8b8a", lagoondd: "#125c66", white: "#ffffff", foamd: "#b9dcd8", foamdd: "#83b2b6", sandl: "#fff1cf", sandd: "#cfa269", sanddd: "#8f6a4c", woodl: "#c8925c", woodd: "#6d4532", wooddd: "#432b27",
  corall: "#ffa988", corald: "#cf4642", coraldd: "#842c39", lanternl: "#fff0b4", lanternd: "#dc9134", lanterndd: "#8f5426", leafl: "#a5e07c", leafd: "#2b7d4e", leafdd: "#184f42", duskl: "#8c62b2", duskll: "#c79fe0", duskd: "#3b2b5c", duskdd: "#271f42", rose: "#e8608a", rosed: "#a3386a", rosel: "#ffa3b5", sky: "#6cc1e8", skyd: "#3a83bb", skydd: "#25548a", skyl: "#c4ecfa",
  // The names of Cold Boot's palette, in the light of this island. A file that was adapted from there finds all of them.
  n0: "#071822", n1: "#0a2230", n2: "#10394a", n3: "#1c5567", n4: "#33788a", n5: "#6caab4", s0: "#ffffff", s1: "#e6f6f1", s2: "#c2ded9", s3: "#94bdc0", s4: "#628f99",
  red: "#ff7059", redd: "#cf4642", redl: "#ffa988", wine: "#842c39", lamp: "#ffc65a", lampl: "#fff0b4", lampd: "#dc9134", brown: "#9a6a43", brownd: "#6d4532", brownl: "#c8925c", tan: "#e0b27c", skin: "#f0c09a", skind: "#cf9670", skin2: "#a8714c", skin2d: "#83533a",
  au: "#2fc3b4", aud: "#1b8b8a", aul: "#9af0dc", ice: "#6cc1e8", iced: "#3a83bb", icel: "#c4ecfa", alarm: "#ff4d5e", alarmd: "#a8283f", violet: "#8c62b2", violetd: "#5b3f7d", pink: "#ffb3ae", grey: "#8ba2a8", greyd: "#546c76", greyl: "#bfd0d1"
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** The threshold of a pixel in the dither pattern, 0..1. A light that is stronger than this reaches the pixel. */
export const grain = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
/** Pick a colour from light to dark for v in 0..1, dithered at the borders. soft 0 = hard bands. */
export function ramp(colors, v, x, y, soft = 0.5) { const t = v * colors.length - 0.5 + (grain(x, y) - 0.5) * soft; return colors[Math.max(0, Math.min(colors.length - 1, Math.round(t)))]; }
/** Fill for round things, lit from the upper left. */
export const lit = (colors, soft = 0.5) => (nx, ny, x, y) => ramp(colors, Math.max(0, Math.min(0.999, 0.5 + nx * 0.28 + ny * 0.42 + (nx * nx + ny * ny) * 0.12)), x, y, soft);
/** Fill for walls: light above, dark below. */
export const wall = (colors, soft = 0.4, side = 0.12) => (nx, ny, x, y) => ramp(colors, Math.max(0, Math.min(0.999, 0.5 + ny * 0.42 + nx * side)), x, y, soft);
/** Repeatable noise in 0..1. */
export const rnd = (x, y = 0, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** A repeatable number for a name. */
export const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return h >>> 0; };

const known = new Map(), num = c => { let n = known.get(c); if (n === undefined) known.set(c, n = parseInt(c.slice(1), 16)); return n; };
const blends = new Map();
/** A colour between two others. t 0 = a, 1 = b. In 32 steps, so that a picture keeps a small palette. */
export function mix(a, b, t) {
  const k = Math.max(0, Math.min(32, Math.round(t * 32))); if (!k) return a; if (k === 32) return b; const id = a + b + k; let c = blends.get(id); if (c) return c;
  const x = num(a), y = num(b), f = s => Math.round(((x >> s) & 255) + (((y >> s) & 255) - ((x >> s) & 255)) * k / 32); c = `#${((f(16) << 16) | (f(8) << 8) | f(0)).toString(16).padStart(6, "0")}`; blends.set(id, c); return c;
}

export class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Array(w * h).fill(null); }
  px(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; return this; }
  at(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.d[y * this.w + x] : null; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, typeof c === "function" ? c(i / w * 2 - 1, j / h * 2 - 1, x + i, y + j) : c); return this; }
  ell(cx, cy, rx, ry, c) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const nx = (x - cx) / (rx + 0.35), ny = (y - cy) / (ry + 0.35); if (nx * nx + ny * ny <= 1) this.px(x, y, typeof c === "function" ? c(nx, ny, x, y) : c); } return this; }
  poly(P, c) {
    const ys = P.map(p => p[1]), a = Math.floor(Math.min(...ys)), b = Math.ceil(Math.max(...ys)), xs = P.map(p => p[0]), l = Math.min(...xs), r = Math.max(...xs);
    for (let y = a; y <= b; y++) for (let x = Math.floor(l); x <= Math.ceil(r); x++) { let inside = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } if (inside) this.px(x, y, typeof c === "function" ? c((x - l) / (r - l || 1) * 2 - 1, (y - a) / (b - a || 1) * 2 - 1, x, y) : c); } return this;
  }
  line(x0, y0, x1, y1, c, t = 1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (t <= 1) this.px(x, y, c); else this.ell(x, y, t / 2, t / 2, c); } return this; }
  /** A bent tube from a to c, pulled towards b. w0 and w1: thickness at both ends. fill gets (along 0..1, across -1..1, x, y). */
  tube(a, b, c, w0, w1, fill) { const n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) + Math.hypot(b[0] - a[0], b[1] - a[1])) * 2; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t, x = u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], y = u * u * a[1] + 2 * u * t * b[1] + t * t * c[1], dx = 2 * u * (b[0] - a[0]) + 2 * t * (c[0] - b[0]), dy = 2 * u * (b[1] - a[1]) + 2 * t * (c[1] - b[1]), l = Math.hypot(dx, dy) || 1, r = (w0 + (w1 - w0) * t) / 2; for (let k = -r; k <= r; k += 0.5) this.px(x - dy / l * k, y + dx / l * k, typeof fill === "function" ? fill(t, r ? k / r : 0, Math.round(x - dy / l * k), Math.round(y + dx / l * k)) : fill); } return this; }
  /** Rows of letters. Space and dot are see-through. map: letter -> colour. */
  rows(x, y, rows, map) { rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== " " && ch !== "." && map[ch]) this.px(x + i, y + j, map[ch]); })); return this; }
  /** Draw a one-pixel line around everything that is there. */
  outline(c = C.ink) { const add = []; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.at(x, y) && (this.at(x - 1, y) || this.at(x + 1, y) || this.at(x, y - 1) || this.at(x, y + 1))) add.push([x, y]); for (const [x, y] of add) this.px(x, y, c); return this; }
  stamp(p, x, y, { flip = false, tint = null } = {}) { for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) { const c = p.d[j * p.w + (flip ? p.w - 1 - i : i)]; if (c) this.px(x + i, y + j, tint ?? c); } return this; }
  /** Every pixel that is there gets a new colour: f(colour, x, y). null takes it away. */
  tone(f) { for (let i = 0; i < this.d.length; i++) if (this.d[i]) this.d[i] = f(this.d[i], i % this.w, Math.floor(i / this.w)); return this; }
  /** Copy the left half onto the right. */
  mirror() { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w / 2; x++) this.d[y * this.w + this.w - 1 - x] = this.d[y * this.w + x]; return this; }
  copy() { const p = new Pix(this.w, this.h); p.d = this.d.slice(); return p; }
}

const cache = new WeakMap();
/** The same picture as a small canvas, made once. Browser only. */
export function canvasOf(p) {
  let c = cache.get(p); if (c) return c; c = document.createElement("canvas"); c.width = p.w; c.height = p.h; const g = c.getContext("2d"), im = g.createImageData(p.w, p.h), out = im.data;
  for (let i = 0, k = 0; i < p.d.length; i++, k += 4) { const col = p.d[i]; if (!col) continue; const n = num(col); out[k] = n >> 16; out[k + 1] = (n >> 8) & 255; out[k + 2] = n & 255; out[k + 3] = 255; }
  g.putImageData(im, 0, 0); cache.set(p, c); return c;
}
