/**
 * Colour codes to styled pieces of text: [{ t: "text", c: "class names" }].
 * The 16 colours are classes (f0 to f15, g0 to g15 behind the text, see term.css). Any other colour cannot be a class: that piece also has s, a style for React.
 */
const RE = /\x1b\[([\d;:?]*)([A-Za-z])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const hex = (...c) => `#${c.map(x => Math.max(0, Math.min(255, Math.trunc(x) || 0)).toString(16).padStart(2, "0")).join("")}`;
/** One of the 256 colours: 16 that have a class, a cube of 6 x 6 x 6, and 24 greys. */
const shade = n => n < 16 ? n : n < 232 ? hex(...[36, 6, 1].map(d => { const k = Math.floor((n - 16) / d) % 6; return k ? 55 + 40 * k : 0; })) : hex(...Array(3).fill(8 + 10 * (n - 232)));
const OFF = { 21: ["b"], 22: ["b", "d"], 23: ["i"], 24: ["u"], 27: ["r"], 28: ["h"], 29: ["x"], 39: ["f"], 49: ["g"] }, ON = { 1: "b", 2: "d", 3: "i", 4: "u", 7: "r", 8: "h", 9: "x" };

function paint(st, codes) {
  const n = codes === "" ? [0] : codes.split(/[;:]/).map(Number);
  for (let i = 0; i < n.length; i++) {
    const k = n[i]; if (k === 0) { for (const x of Object.keys(st)) delete st[x]; } else if (ON[k]) st[ON[k]] = 1; else if (OFF[k]) for (const x of OFF[k]) delete st[x];
    else if (k >= 30 && k <= 37) st.f = k - 30; else if (k >= 90 && k <= 97) st.f = k - 82; else if (k >= 40 && k <= 47) st.g = k - 40; else if (k >= 100 && k <= 107) st.g = k - 92;
    else if (k === 38 || k === 48) { const to = k === 38 ? "f" : "g"; if (n[i + 1] === 5) { if (n[i + 2] >= 0 && n[i + 2] < 256) st[to] = shade(n[i + 2]); i += 2; } else if (n[i + 1] === 2) { st[to] = hex(n[i + 2], n[i + 3], n[i + 4]); i += 4; } }
  }
}
/** Classes and, where no class fits, a style. Turned around (reverse) the two colours change places, and bold makes the 8 dark ones bright, as in the real window. */
function look(st) {
  let { f, g } = st; if (st.r) { [f, g] = [g, f]; if (st.b && g < 8) g += 8; } const num = x => typeof x === "number", own = x => typeof x === "string", c = [num(f) && `f${f}`, num(g) && `g${g}`, st.b && "bold", st.d && "dim", st.i && "it", st.u && "ul", st.x && "gone", st.h && "unseen", st.r && "rev"].filter(Boolean).join(" ");
  return own(f) || own(g) ? { c, s: { ...(own(f) ? { color: f } : null), ...(own(g) ? { backgroundColor: g } : null) } } : { c };
}

/** Split a string into styled parts. `st` carries the style from one write to the next. */
export function ansi(s, st = {}) {
  const out = []; let last = 0; RE.lastIndex = 0;
  for (let m; (m = RE.exec(s));) { if (m.index > last) out.push({ t: s.slice(last, m.index), ...look(st) }); if (m[2] === "m") paint(st, m[1]); last = RE.lastIndex; }
  if (last < s.length) out.push({ t: s.slice(last), ...look(st) }); return out;
}
export const width = parts => parts.reduce((n, p) => n + p.t.length, 0);
export const plain = parts => parts.map(p => p.t).join("");
/** Cut one line into rows of at most `cols` characters. */
export function wrap(parts, cols) {
  const rows = [[]]; let n = 0;
  for (const p of parts) for (let t = p.t; t;) { if (n === cols) { rows.push([]); n = 0; } const cut = t.slice(0, cols - n); rows[rows.length - 1].push({ ...p, t: cut }); n += cut.length; t = t.slice(cut.length); }
  return rows;
}
/** Parts with line breaks in them -> one list of parts for every line. */
export function lines(parts) { const out = [[]]; for (const p of parts) p.t.split("\n").forEach((t, i) => { if (i) out.push([]); if (t) out.at(-1).push({ ...p, t }); }); return out; }
/** The letters from `a` up to `b` of one line. */
export function slice(parts, a, b = Infinity) { const out = []; let n = 0; for (const p of parts) { const t = p.t.slice(Math.max(0, a - n), Math.max(0, b - n)); if (t) out.push({ ...p, t }); n += p.t.length; } return out; }
/** Extra classes for pieces of a line: marks are [from, to, class]. A mark behind the end makes the line longer. */
export function overlay(parts, marks) {
  if (!marks.length) return parts; const n = width(parts), end = Math.max(...marks.map(m => m[1])), P = end > n ? [...parts, { t: " ".repeat(end - n), c: "" }] : parts, cuts = marks.flatMap(m => [m[0], m[1]]).sort((a, b) => a - b), out = []; let at = 0;
  for (const p of P) for (let t = p.t; t;) { const cut = t.slice(0, (cuts.find(c => c > at) ?? Infinity) - at), c = marks.filter(m => at >= m[0] && at < m[1]).map(m => m[2]); out.push(c.length ? { ...p, t: cut, c: [p.c, ...c].filter(Boolean).join(" ") } : { ...p, t: cut }); at += cut.length; t = t.slice(cut.length); }
  return out;
}
/** Turn tabs into spaces, counting from column `at`. */
export const untab = (s, at = 0, size = 8) => { if (!s.includes("\t")) return s; let out = "", n = at; for (const ch of s) { if (ch === "\t") { const k = size - n % size; out += " ".repeat(k); n += k; } else { out += ch; n++; } } return out; };
