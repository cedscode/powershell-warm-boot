/** The ten monsters. Each is 72 by 60 and drawn in code. mood: idle, hurt, down. */
import { C, Pix, lit, ramp, rnd } from "./pix.js";

const W = 72, H = 60, X = 36, TAU = Math.PI * 2;
/** Eyes in all moods. list: [x, y, r]. pupil "slit" stands upright, "bar" lies down. */
const eyesOf = (p, list, mood, { white = C.white, iris = C.ink, r = 4, look = [0.6, 0.8], pupil = "round", line = C.ink } = {}) => {
  for (const [x, y, rr = r] of list) {
    if (mood === "down") { p.line(x - rr + 1, y - rr + 1, x + rr - 1, y + rr - 1, line, 1.7).line(x + rr - 1, y - rr + 1, x - rr + 1, y + rr - 1, line, 1.7); continue; }
    if (mood === "hurt") { const s = x < X ? 1 : -1; p.line(x - rr * s, y - rr * 0.6, x + rr * 0.7 * s, y, line, 1.8).line(x + rr * 0.7 * s, y, x - rr * s, y + rr * 0.6, line, 1.8); continue; }
    p.ell(x, y, rr, rr, white); if (pupil === "slit") p.ell(x + look[0], y, rr * 0.28, rr * 0.8, iris); else if (pupil === "bar") p.ell(x, y + look[1], rr * 0.75, rr * 0.3, iris); else p.ell(x + look[0], y + look[1], rr * 0.48, rr * 0.55, iris); p.px(x - 1, y - rr * 0.5, C.white);
  }
};
const teeth = (p, x, y, n, w, h, c = C.foam) => { for (let i = 0; i < n; i++) p.poly([[x + i * w, y], [x + i * w + w, y], [x + i * w + w / 2, y + h]], c).rect(x + i * w, y + (h < 0 ? -1 : 0), w - 1, 1, c); };
/** The sea at the feet of a monster: waves, and foam where it comes out of the water. */
const surf = (p, y0, { from = 2, to = 69, cols = [C.lagoon, C.seal, C.sea, C.deepl], foam = [] } = {}) => {
  for (let x = from; x <= to; x++) { const edge = Math.min(x - from, to - x), top = y0 + Math.sin(x * 0.55) * 1.1 + Math.sin(x * 0.21 + 1) * 0.9 + Math.max(0, 5 - edge) * 0.8; for (let y = Math.round(top); y < Math.min(H - 1, 59 - Math.max(0, 4 - edge) * 0.7); y++) p.px(x, y, ramp(cols, (y - top) / (60 - y0), x, y, 0.8)); p.px(x, top, (x * 7) % 5 < 3 ? C.foam : C.lagoonl); }
  for (const [x, y, r] of foam) for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, k = rnd(i, x, 3); p.px(x + Math.cos(a) * (r + k * 1.5), y + Math.sin(a) * (1.6 + k * 0.8), k > 0.45 ? C.white : C.foamd); }
  for (let i = 0; i < 9; i++) { const x = from + 5 + rnd(i, y0, 8) * (to - from - 14); p.rect(x, y0 + 3 + rnd(i, y0, 9) * (55 - y0), 3 + rnd(i, 5) * 4, 1, i % 2 ? C.lagoonl : C.lagoon); }
};
const bolt = (p, x, y, s, c = C.lantern) => p.poly([[x, y], [x + 6 * s, y], [x + 3 * s, y + 6], [x + 7 * s, y + 6], [x - 2 * s, y + 16], [x + 1 * s, y + 8], [x - 3 * s, y + 8]], c);
const plank = (p, x0, y0, x1, y1, w, dark = 0) => { const l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l * w / 2, ny = (x1 - x0) / l * w / 2, c = [[C.woodl, C.wood, C.woodd], [C.wood, C.woodd, C.wooddd]][dark]; p.poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], (a, b, x, y) => rnd(Math.round((x * nx + y * ny) / 2), 5) > 0.72 ? c[2] : ramp(c, 0.45 + b * 0.3, x, y, 0.5)); p.px(x0 + (x1 - x0) * 0.1, y0 + (y1 - y0) * 0.1, C.greyl).px(x0 + (x1 - x0) * 0.9, y0 + (y1 - y0) * 0.9, C.greyl); };

const DRAW = {
  /** Everything the sea did not want, in one pile, with an opinion. */
  flotsam(p, m) {
    const d = m === "down" ? 5 : 0, h = m === "hurt" ? 1 : 0;
    // mast with a torn sail, an oar and an anchor for arms
    p.line(47, 26, 52, 2 + d, C.woodd, 2.2).poly([[53, 3 + d], [68, 9 + d], [62, 13 + d], [66, 19 + d], [51, 20 + d]], (a, b, x, y) => ramp([C.sandl, C.sand, C.sandd], 0.45 + b * 0.4, x, y, 0.5)).rect(56, 9 + d, 4, 4, C.coral).px(57, 10 + d, C.corall);
    plank(p, 20, 42, 7, 20 + d, 3.4); p.ell(5.5, 15 + d, 4.4, 7.5, lit([C.woodl, C.wood, C.woodd], 0.5)).line(5.5, 10 + d, 6, 20 + d, C.woodl);
    p.line(52, 41, 64, 34 + d, C.greyd, 2.6).line(64, 28 + d, 65, 44 + d, C.grey, 2.6).line(60, 31 + d, 69, 30 + d, C.grey, 2).tube([57, 40 + d], [65, 49 + d], [71, 39 + d], 2, 2, C.grey).ell(64, 26 + d, 2, 2, C.grey);
    // barrel, tyre and net
    p.ell(X, 45, 20, 13, (a, b, x, y) => Math.abs(a * 5 - Math.round(a * 5)) < 0.09 ? C.wooddd : ramp([C.woodl, C.wood, C.woodd, C.wooddd], 0.45 + a * 0.35 + b * 0.2, x, y, 0.6)); for (const y of [39, 49]) for (let x = 17; x < 56; x++) if (p.at(x, y)) p.px(x, y, C.grey).px(x, y + 1, C.greyd);
    p.ell(X, 32, 19, 5.5, (a, b, x) => Math.floor((a + 1) * 3.4) % 2 ? C.white : C.coral).ell(X, 30.4, 13, 2.6, C.ink); for (let i = 18; i < 55; i++) if (p.at(i, 36) === C.coral || p.at(i, 36) === C.white) p.px(i, 36, p.at(i, 36) === C.coral ? C.corald : C.foamd);
    for (let i = 0; i < 9; i++) p.line(18 + i * 3, 38, 14 + i * 4, 54, C.lagoondd).line(14, 39 + i * 2, 44 - i, 42 + i * 2, C.lagoondd); for (const [x, y] of [[17, 41], [26, 44], [21, 51], [36, 52]]) p.ell(x, y, 2, 2, C.lantern).px(x - 1, y - 1, C.lanternl);
    // the crate is the head
    p.rect(19, 7 + d, 32, 23, C.wooddd); plank(p, 18, 9 + d, 52, 8 + d + h, 5); plank(p, 18, 27 + d, 52, 28 + d, 5); plank(p, 20, 6 + d, 20, 30 + d, 4, 1); plank(p, 50, 6 + d, 50, 30 + d, 4, 1); p.rect(22, 12 + d, 26, 12, C.nightd);
    if (m === "idle") p.ell(28, 16, 3.4, 3.4, C.lantern).ell(42, 16, 4.6, 4.6, C.lanternl).ell(28.6, 16.6, 1.3, 1.6, C.ink).ell(42.6, 16.8, 1.8, 2, C.ink); else eyesOf(p, [[28, 16 + d, 3.4], [42, 16 + d, 4]], m, { line: C.lantern });
    if (m !== "down") teeth(p, 24, 21, 6, 4, 3, C.sandl); else p.rect(28, 21 + d, 14, 1, C.sandl);
    // seaweed, a bottle with a message, a gull
    for (const [x, l] of [[17, 12], [20, 8], [48, 9], [52, 14], [54, 7]]) for (let i = 0; i < l; i++) p.px(x + Math.sin(i * 0.8 + x) * 1.3, 8 + d + i, i % 3 ? C.leafd : C.leaf).px(x + 1 + Math.sin(i * 0.8 + x) * 1.3, 8 + d + i, C.leaf);
    p.rows(28, d ? 3 : 0, ["...wwww....", "..wwewwyy..", ".gwwwww....", "ggggwwww...", "..ggggww...", "....y.y...."], { w: C.white, e: C.ink, y: C.lanternd, g: C.grey }); surf(p, 53, { foam: [[X, 54, 22]] });
    p.rect(8, 50, 9, 4, C.lagoon).rect(17, 51, 3, 2, C.lagoonl).rect(20, 51, 2, 2, C.woodd).rect(10, 51, 5, 2, C.sandl).rect(8, 50, 9, 1, C.lagoonl);
  },
  /** Eight arms, and a pipe in every second one. */
  kraken(p, m) {
    const sk = [C.duskll, C.duskl, C.dusk, C.duskd], hurt = m !== "idle", d = m === "down" ? 6 : 0;
    const arm = (a, b, c, w0 = 8, w1 = 2.4) => { p.tube(a, b, c, w0 + 2, w1 + 2, C.ink); p.tube(a, b, c, w0, w1, (t, k, x, y) => ramp(sk, 0.42 + k * 0.4, x, y, 0.6)); const n = 7; for (let i = 1; i < n; i++) { const t = i / n, u = 1 - t, x = u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], y = u * u * a[1] + 2 * u * t * b[1] + t * t * c[1], dx = 2 * u * (b[0] - a[0]) + 2 * t * (c[0] - b[0]), dy = 2 * u * (b[1] - a[1]) + 2 * t * (c[1] - b[1]), l = Math.hypot(dx, dy) || 1, r = (w0 + (w1 - w0) * t) / 2 - 1; p.ell(x - dy / l * r * (c[0] < X ? 1 : -1), y + dx / l * r * (c[0] < X ? 1 : -1), r > 1.6 ? 1.3 : 0.6, r > 1.6 ? 1.3 : 0.6, C.corall); } };
    const pipe = (x, y, l, v) => { p.rect(v ? x : x, y, v ? 5 : l, v ? l : 5, (a, b, i, j) => ramp([C.greyl, C.grey, C.greyd], 0.45 + (v ? a : b) * 0.45, i, j, 0.3)); for (const k of [0, l - 3]) p.rect(v ? x - 1 : x + k, v ? y + k : y - 1, v ? 7 : 3, v ? 3 : 7, C.greyd).rect(v ? x - 1 : x + k, v ? y + k : y - 1, v ? 2 : 3, v ? 3 : 2, C.grey); };
    pipe(3, 5 + d, 18, true); pipe(54, 3 + d, 15, false); arm([24, 48], [4, 44], [7, 13 + d], 8); arm([48, 48], [70, 42], [61, 6 + d], 8);
    p.ell(X, 20 + d, 17, 16, lit(sk, 0.8)).ell(X, 33 + d, 14, 11, lit(sk, 0.8)); for (const [x, y, r] of [[27, 8, 2], [33, 5, 1.4], [44, 9, 2.4], [48, 15, 1.4], [24, 14, 1.3]]) p.ell(x, y + d, r, r * 0.8, C.dusk).px(x - 1, y - 1 + d, C.duskll);
    arm([26, 46], [12, 60], [3, 41], 7.5); arm([46, 46], [60, 60], [69, 38], 7.5); arm([30, 46], [22, 58], [16, 47], 7, 2.6); arm([42, 46], [50, 58], [56, 47], 7, 2.6);
    p.ell(28, 28 + d, 6.4, 6.4, C.duskd).ell(45, 28 + d, 6.4, 6.4, C.duskd); eyesOf(p, [[28, 28 + d, 5.4], [45, 28 + d, 5.4]], m, { white: C.lantern, pupil: "bar", line: C.lantern }); if (!hurt) p.line(21, 20, 33, 25, C.duskd, 2.4).line(52, 20, 40, 25, C.duskd, 2.4);
    p.poly([[33, 38 + d], [41, 38 + d], [37, m === "hurt" ? 47 : 44 + d]], C.lanternd).poly([[33, 38 + d], [37, 38 + d], [37, 43 + d]], C.lantern); surf(p, 51, { foam: [[X, 52, 17], [15, 52, 5], [57, 52, 5]] });
  },
  /** Sings the log files until nobody can find the one line that matters. */
  siren(p, m) {
    const hair = [C.corall, C.coral, C.corald, C.coraldd], skin = ["#c8f0dc", "#93d8c4", "#5fb0a6"], tail = [C.lagoonl, C.lagoon, C.lagoond, C.lagoondd], d = m === "down" ? 4 : 0, sing = m === "idle";
    p.poly([[8, 59], [13, 47], [24, 42], [48, 42], [60, 48], [65, 59]], (a, b, x, y) => ramp([C.grey, C.greyd, "#33484f", C.nightd], 0.35 + b * 0.35 + rnd(x >> 2, y >> 1) * 0.25, x, y, 0.7));
    // tail first, it goes around the rock and up again
    p.tube([38, 42], [54, 58], [62, 34], 14, 5, (t, k, x, y) => (x + y) % 4 === 0 && (x - y + 80) % 4 < 2 ? C.lagoond : ramp(tail, 0.45 + k * 0.4, x, y, 0.6)).poly([[61, 35], [50, 22], [58, 24], [63, 30], [64, 20], [71, 17], [66, 35]], lit(tail, 0.6)).line(62, 32, 54, 24, C.lagoond).line(65, 31, 69, 20, C.lagoond);
    // hair behind
    p.ell(30, 17 + d, 15, 14, lit(hair, 0.8)); for (const [a, b, c] of [[[18, 16], [8, 34], [14, 50]], [[22, 20], [14, 36], [21, 52]], [[42, 16], [52, 28], [45, 42]], [[17, 12], [3, 22], [6, 38]]]) p.tube([a[0], a[1] + d], b, c, 8, 2, (t, k, x, y) => ramp(hair, 0.45 + k * 0.35 + (Math.floor(t * 9) % 2) * 0.12, x, y, 0.6));
    p.poly([[24, 28 + d], [37, 28 + d], [40, 44], [27, 46]], lit(skin, 0.5)).tube([25, 31 + d], [15, 36], [14, m === "idle" ? 25 : 45], 4, 3, skin[1]).tube([37, 31 + d], [46, 38], [44, m === "idle" ? 30 : 45], 4, 3, skin[2]).poly([[23, 32 + d], [39, 32 + d], [42, 47], [25, 47]], (a, b, x, y) => (x + y) % 4 === 0 && (x - y + 80) % 4 < 2 ? C.lagoond : ramp(tail, 0.4 + a * 0.35, x, y, 0.5)).rect(23, 31 + d, 16, 2, C.lantern).rect(23, 32 + d, 16, 1, C.lanternd).ell(31, 32 + d, 1.6, 1.6, C.white);
    p.ell(30.5, 18 + d, 9.5, 9.5, lit(skin, 0.5)); p.poly([[20, 16 + d], [22, 6 + d], [38, 5 + d], [41, 16 + d], [34, 11 + d], [28, 13 + d]], lit(hair, 0.6));
    if (m === "idle") { p.rect(23, 16, 5, 3, C.ink).rect(33, 16, 5, 3, C.ink).rect(24, 17, 3, 1, C.lagoonl).rect(34, 17, 3, 1, C.lagoonl).line(22, 14, 28, 15, C.coraldd, 1.4).line(39, 14, 33, 15, C.coraldd, 1.4).ell(30.5, 24, 4, 3.6, C.coraldd).ell(30.5, 26, 2.4, 1.4, C.coral); teeth(p, 28, 21, 3, 2, 2, C.white); }
    else { eyesOf(p, [[25.5, 17 + d, 2.8], [35.5, 17 + d, 2.8]], m); p.ell(30.5, 24 + d, 2, m === "hurt" ? 2 : 0.6, C.coraldd); }
    // the other kind of siren sits on the head
    p.rect(24, 4 + d, 13, 2, C.greyd).ell(30.5, 1.5 + d, 4.6, 3, m === "down" ? C.greyd : C.alarm).rect(26, 3 + d, 9, 2, m === "down" ? C.greyd : C.alarmd).px(29, 0 + d, C.white).px(28, 1 + d, "#ffb0b6");
    if (sing) for (const [cx, s] of [[14, -1], [46, 1]]) for (let k = 0; k < 3; k++) for (let i = -8; i <= 8; i++) { const a = i / 8 * 0.75, r = 7 + k * 4.5; p.px((s > 0 ? 38 : 22) + s * Math.cos(a) * (r + 4), 22 + Math.sin(a) * (r + 2), [C.lanternl, C.lantern, C.lanternd][k]); }
    surf(p, 55, { from: 3, to: 68 });
  },
  /** Lends you a row and wants a column back. */
  shark(p, m) {
    const hide = ["#a9cbd6", "#6f9fb3", "#456f8a", "#294a66"], d = m === "down" ? 5 : 0, open = m === "idle" ? 1 : 0;
    p.poly([[58, 58], [64, 40], [55, 30], [66, 33], [71, 22], [71, 42], [69, 58]], lit(hide, 0.6)).poly([[40, 12 + d], [57, 0 + d], [58, 24 + d]], lit(hide, 0.6)).line(42, 11 + d, 56, 1 + d, hide[0]);
    p.poly([[2, 23 + d], [12, 14 + d], [26, 8 + d], [41, 9 + d], [53, 18 + d], [59, 34], [61, 59], [18, 59], [20, 44], [14, 36 + d]], (a, b, x, y) => ramp(hide, 0.36 + a * 0.22 + b * 0.24, x, y, 0.8));
    p.poly([[9, 31 + d], [20, 36 + d], [35, 31 + d], [45, 40], [47, 59], [22, 59], [23, 46], [13, 39 + d]], (a, b, x, y) => ramp([C.white, C.foam, C.foamd, C.foamdd], 0.3 + a * 0.25 + b * 0.3, x, y, 0.6));
    p.poly(open ? [[5, 25], [37, 24], [40, 29], [26, 38], [11, 34]] : [[7, 27 + d], [36, 26 + d], [37, 30 + d], [22, 33 + d], [11, 32 + d]], C.coraldd); if (open) p.poly([[14, 33], [30, 30], [26, 36], [18, 36]], C.rose); teeth(p, 6, 25 + d, 7, 4.4, open ? 4 : 2, C.white); if (open) for (let i = 0; i < 5; i++) p.poly([[13 + i * 4, 35 + Math.sin(i) - i * 0.3], [17 + i * 4, 35 - i * 0.6], [15 + i * 4, 31 - i * 0.4]], C.white); p.rows(26, 25 + d, ["YY", "yy", "yy"], { y: C.lantern, Y: C.lanternl });
    for (let i = 0; i < 3; i++) p.line(47 + i * 3, 24 + d + i, 45 + i * 3, 33 + d + i, hide[3], 1.2); p.px(7, 20 + d, hide[3]).px(8, 20 + d, hide[3]);
    eyesOf(p, [[29, 18 + d, 4]], m, { white: C.lanternl, look: [-1, 0.6] }); if (open) p.line(23, 13, 34, 14, hide[3], 2.2);
    p.poly([[8, 14 + d], [20, 6 + d], [38, 4 + d], [47, 9 + d], [36, 11 + d], [20, 13 + d]], (a, b, x, y) => ramp([C.leafl, C.leaf, C.leafd], 0.4 + a * 0.3 + b * 0.3, x, y, 0.5)).line(24, 5 + d, 46, 9 + d, C.leafdd, 2).line(20, 13 + d, 9, 14 + d, C.leafl);
    p.poly([[25, 41 + d / 2], [34, 45 + d / 2], [44, 40 + d / 2], [42, 47], [34, 46], [27, 48]], C.white).poly([[32, 45], [37, 45], [39, 55], [35, 59], [31, 55]], (a, b, x, y) => (x + y) % 5 < 2 ? C.corald : C.coral);
    p.poly([[1, 42], [13, 39], [14, 55], [2, 57]], C.sandl).poly([[14, 39], [27, 43], [26, 58], [14, 55]], C.white).line(14, 39, 14, 55, C.sandd).poly([[0, 57], [14, 55], [27, 58], [27, 59], [0, 59]], C.corald); for (let i = 0; i < 4; i++) p.line(3, 45 + i * 3, 11, 43.4 + i * 3, i === 2 ? C.coral : C.skydd).line(16, 43.6 + i * 3, 20, 44.6 + i * 3, C.skydd).line(22, 45 + i * 3, 25, 45.8 + i * 3, i % 2 ? C.coral : C.skydd); p.poly([[27, 48], [33, 51], [27, 56], [23, 54]], hide[1]); surf(p, 56, { from: 14 });
  },
  /** Somebody called it once, dot, space, name, and it never went away. */
  ghost(p, m) {
    const sh = ["#f3ecf8", "#cfc0e0", "#9d88ba", "#69558f"], gh = [C.white, "#d5fbf0", C.lagoonl, "#5fd4c4"], d = m === "down" ? 6 : 0;
    p.poly([[13, 38 + d], [59, 38 + d], [62, 50 + d / 2], [60, 57], [55, 52], [50, 58], [44, 52], [37, 59], [30, 52], [24, 58], [18, 52], [12, 57], [10, 50 + d / 2]], (a, b, x, y) => ramp(gh, 0.25 + Math.abs(a) * 0.35 + b * 0.3, x, y, 0.8));
    for (const s of [-1, 1]) { const up = m === "idle" ? 0 : 14; p.tube([X + s * 20, 46 + d], [X + s * 32, 48 + d], [X + s * 30, 32 + up + d / 2], 8, 5, (t, k, x, y) => ramp(gh, 0.35 + t * 0.2 + k * 0.2, x, y, 0.7)); for (const f of [-3, 0, 3]) p.line(X + s * 30 + f, 32 + up + d / 2, X + s * (30 - f * 0.2) + f * 1.4, 26 + up + Math.abs(f) + d / 2, gh[1], 2); }
    for (const P of [[[14, 24], [2, 12], [20, 14]], [[58, 24], [71, 13], [54, 13]], [[24, 13], [18, 1], [32, 7]]]) p.poly(P.map(([x, y]) => [x, y + d]), lit(sh, 0.5));
    p.ell(X, 27 + d, 25, 14, lit(sh, 0.8)).ell(39, 16 + d, 18, 9, lit(sh, 0.8)).ell(42, 8 + d, 11, 5.6, lit(sh, 0.8)).ell(45, 3 + d, 5, 3, lit(sh, 0.6)); for (const [x, y, r, q] of [[39, 18, 19, 8.4], [42, 9.4, 12, 5.4], [45, 4, 6, 3]]) for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI; p.px(x + Math.cos(a) * r, y + d + Math.sin(a) * q, sh[3]); }
    p.ell(34, 31 + d, 18.5, 12, sh[0]).ell(34, 31.6 + d, 17, 10.6, "#1a1230").line(52, 18 + d, 57, 24 + d, sh[3]).line(57, 24 + d, 54, 29 + d, sh[3]).line(57, 24 + d, 61, 25 + d, sh[3]);
    if (m === "idle") p.ell(26, 29, 4.4, 5, C.lagoonl).ell(42, 29, 4.4, 5, C.lagoonl).ell(26, 29, 2.8, 3.4, C.white).ell(42, 29, 2.8, 3.4, C.white).ell(27, 30, 1.2, 1.8, "#1a1230").ell(43, 30, 1.2, 1.8, "#1a1230"); else eyesOf(p, [[26, 30 + d, 4], [42, 30 + d, 4]], m, { line: C.lagoonl });
    if (m === "down") p.rect(30, 38 + d, 8, 1, C.lagoonl); else for (let x = 25; x < 44; x++) p.px(x, 37.5 + ((x >> 1) % 2 ? 1 : -0.6), C.lagoonl).px(x, 38.5 + ((x >> 1) % 2 ? 1 : -0.6), C.lagoon);
  },
  /** 600 volts, no manners. */
  eel(p, m) {
    const sk = ["#c9ec7a", C.leaf, C.leafd, C.leafdd], fin = [C.lanternl, C.lantern, C.lanternd], on = m !== "down", d = on ? 0 : 6, belly = (t, k, x, y) => k > 0.42 ? ramp(fin, 0.2 + (k - 0.4), x, y, 0.4) : ramp(sk, 0.42 - k * 0.42 + (Math.floor(t * 14) % 2) * 0.05, x, y, 0.7);
    p.tube([8, 60], [6, 34], [22, 38], 9, 10, (t, k, x, y) => ramp(sk, 0.45 + k * 0.4, x, y, 0.7)).tube([22, 38], [36, 42], [32, 60], 10, 11, (t, k, x, y) => ramp(sk, 0.45 + k * 0.4, x, y, 0.7)); for (let i = 0; i < 5; i++) p.poly([[8 + i * 4, 38 - i % 2], [12 + i * 4, 37], [9 + i * 4, 32]], fin[1]);
    for (let i = 0; i < 9; i++) { const t = i / 9, u = 1 - t, x = u * u * 54 + 2 * u * t * 78 + t * t * 42, y = (u * u * 60 + 2 * u * t * 16 + t * t * 6) + d; p.poly([[x + 6 - i * 0.6, y], [x + 13 - i, y - 7 - i * 0.3], [x + 3 - i * 0.5, y - 7]], fin[i % 2 ? 1 : 2]); }
    p.tube([52, 62], [74, 14 + d], [34, 15 + d], 19, 14, belly); for (const [x, y] of [[59, 46], [61, 37], [58, 28], [50, 20]]) p.ell(x, y + d, 1.8, 1.8, on ? C.lanternl : C.leafdd);
    // the head
    p.ell(29, 16 + d, 13, 10, lit(sk, 0.8)).ell(17, 18 + d, 10, 6, lit(sk, 0.7)); p.poly(on ? [[7, 20 + d], [30, 20 + d], [31, 24 + d], [22, 31 + d], [12, 29 + d]] : [[8, 21 + d], [28, 21 + d], [26, 24 + d], [12, 24 + d]], C.coraldd); if (on) p.poly([[8, 27], [30, 24], [28, 32], [18, 35], [10, 32]], lit(fin, 0.5)).poly([[11, 25], [28, 23], [25, 29], [14, 29]], C.coraldd); teeth(p, 8, 20 + d, 7, 3.2, on ? 3.4 : 2, C.white); if (on) for (let i = 0; i < 5; i++) p.poly([[12 + i * 3.2, 29], [15 + i * 3.2, 29], [13.5 + i * 3.2, 25.5]], C.white);
    p.px(9, 16 + d, sk[3]).px(10, 16 + d, sk[3]); eyesOf(p, [[27, 12 + d, 4.4]], m, { white: C.lanternl, pupil: "slit", look: [-1, 0] }); if (m === "idle") p.line(20, 7, 32, 10, sk[3], 2);
    if (on) { bolt(p, 5, 1, 1, C.lanternl); bolt(p, 44, 28, -1); bolt(p, 65, 0, -0.8, C.lanternl); bolt(p, 40, 42, 0.7, C.lanternl); } surf(p, 53, { foam: [[8, 54, 6], [33, 54, 6], [54, 54, 10]] });
  },
  /** Fits every lock, asks for no permission, and has not eaten since 1995. */
  skeleton(p, m) {
    const gold = [C.lanternl, C.lantern, C.lanternd, C.lanterndd], bone = [C.white, "#f6ecd4", "#d8c5a3", "#a58d72"], d = m === "down" ? 5 : 0, g = (a, b, x, y) => ramp(gold, 0.45 + a * 0.35 + b * 0.1, x, y, 0.5);
    p.ell(X, 57, 26, 3.4, lit([C.sandl, C.sand, C.sandd], 0.7));
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; p.ell(X + Math.cos(a) * 7, 5 + d + Math.sin(a) * 5, 1.3, 1.3, i > 4 && i < 22 ? gold[2] : gold[1]); }
    for (let i = 0; i < 2; i++) for (const s of [-1, 1]) p.tube([X + s * 3, 36 + i * 5 + d], [X + s * (14 - i * 2), 36 + i * 5 + d], [X + s * (9 - i * 2), 42 + i * 5 + d], 2.8, 1.6, i || s < 0 ? bone[1] : bone[2]);
    p.rect(33, 30 + d, 7, 27 - d, g).rect(31, 33 + d, 11, 3, g).line(34, 37 + d, 34, 55, gold[0]).rect(40, 45 + d * 0.8, 14, 4, g).rect(50, 49 + d * 0.8, 4, 3, g).rect(40, 52 + d * 0.4, 11, 4, g).rect(44, 49 + d * 0.6, 3, 2, g);
    const arm = (s, x, y) => { p.line(X + s * 5, 34 + d, X + s * 17, 38 + d, bone[1], 3).line(X + s * 17, 38 + d, x, y, bone[2], 2.6).ell(X + s * 17, 38 + d, 2.2, 2.2, bone[0]).ell(x, y, 2.4, 2.4, bone[0]); }, hy = m === "idle" ? 0 : 12; arm(-1, 11, 27 + hy); arm(1, 61, 27 + hy);
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; p.px(9 + Math.cos(a) * 5, 21 + hy + Math.sin(a) * 5, C.greyl).px(9 + Math.cos(a) * 4.4, 21 + hy + Math.sin(a) * 4.4, C.grey); } for (const [x, c] of [[3, C.lantern], [8, C.coral], [13, C.lagoon]]) p.rect(x, 25 + hy, 2, 8, c).ell(x + 0.5, 25 + hy, 1.6, 1.6, c).px(x + 2, 30 + hy, c).px(x + 2, 32 + hy, c);
    p.rect(55, 14 + hy, 14, 11, lit([C.corall, C.coral, C.corald], 0.4)).rect(57, 8 + hy, 2, 6, C.greyl).rect(65, 8 + hy, 2, 6, C.grey).rect(58, 7 + hy, 8, 2, C.greyl).ell(61.5, 18 + hy, 1.6, 1.6, C.ink).rect(61, 19 + hy, 2, 3, C.ink);
    p.ell(X, 17 + d, 15, 12.5, lit(bone, 0.7)).rect(27, 26 + d, 19, 7, (a, b, x, y) => ramp(bone, 0.35 + a * 0.3 + b * 0.25, x, y, 0.5)); const k = m === "idle" ? 1 : 0;
    p.ell(29.5, 17 + d, 5, 5, "#2a1a2e").ell(43.5, 17 + d, 5, 5, "#2a1a2e"); if (k) p.ell(30, 17, 2, 2, C.coral).ell(43, 17, 2, 2, C.coral).px(30, 16, C.lanternl).px(43, 16, C.lanternl).line(24, 11, 33, 13, bone[3], 1.6).line(49, 11, 40, 13, bone[3], 1.6); else eyesOf(p, [[29.5, 17 + d, 3.6], [43.5, 17 + d, 3.6]], m, { line: C.coral });
    p.ell(36.5, 23 + d, 1.8, 1.6, "#2a1a2e").poly([[35.6, 23 + d], [38.4, 23 + d], [39.4, 27 + d], [34.6, 27 + d]], "#2a1a2e"); p.rect(28, 29 + d, 17, 1, bone[3]); for (let i = 0; i < 6; i++) p.rect(29 + i * 3, 27 + d, 1, 5, bone[3]);
  },
  /** Free Wi-Fi. Come closer. */
  angler(p, m) {
    const sk = ["#6fb0b8", "#3f7f93", "#275a72", "#173a53", "#0f263c"], d = m === "down" ? 5 : 0, on = m !== "down", wide = m === "idle";
    p.poly([[56, 36 + d], [71, 20 + d], [68, 36 + d], [71, 52 + d], [57, 44 + d]], lit(sk.slice(0, 4), 0.7)).poly([[36, 16 + d], [42, 3 + d], [46, 12 + d], [52, 5 + d], [55, 20 + d]], lit(sk.slice(0, 4), 0.6)).poly([[40, 50], [54, 59], [56, 46]], lit(sk.slice(1), 0.6));
    p.ell(39, 34 + d, 23, 20, lit(sk, 0.9)); p.poly(wide ? [[8, 32], [22, 40], [44, 41], [40, 53], [24, 57], [10, 50]] : [[14, 42 + d], [28, 46 + d], [44, 44 + d], [38, 53], [24, 55], [14, 51]], lit(sk.slice(0, 4), 0.7));
    p.poly(wide ? [[10, 34], [20, 24], [36, 24], [46, 33], [43, 42], [26, 45], [13, 43]] : [[14, 38 + d], [24, 34 + d], [38, 35 + d], [44, 40 + d], [28, 45 + d], [15, 44 + d]], "#4a1430"); if (wide) p.poly([[20, 42], [30, 37], [40, 41], [28, 45]], C.rosed);
    const T = wide ? [[13, 31, 5], [17, 27, 8], [22, 24, 10], [28, 23, 7], [33, 23, 10], [38, 25, 7], [42, 29, 6]] : [[17, 37 + d, 3], [22, 35 + d, 4], [28, 34 + d, 4], [34, 34 + d, 4], [39, 36 + d, 3]]; for (const [x, y, l] of T) p.poly([[x - 1.6, y], [x + 1.9, y], [x + 0.2, y + l]], C.sandl); if (wide) for (const [x, y, l] of [[12, 45, 8], [17, 46, 6], [23, 46, 9], [29, 46, 6], [35, 45, 8], [40, 43, 5]]) p.poly([[x - 1.6, y], [x + 1.9, y], [x + 0.2, y - l]], C.white);
    eyesOf(p, [[32, 17 + d, 4], [45, 20 + d, 3]], m, { white: "#eafcff", look: [-1.2, 0.4], line: C.lagoonl }); if (wide) p.line(27, 11, 36, 14, sk[4], 2); for (const [x, y] of [[54, 28], [57, 34], [52, 38], [56, 41], [49, 47], [50, 30]]) p.px(x, y + d, C.lagoonl).px(x + 1, y + d, C.lagoon);
    p.poly([[48, 40 + d], [60, 46 + d], [50, 50 + d]], sk[1]).line(49, 42 + d, 57, 46 + d, sk[3]).line(49, 46 + d, 55, 47 + d, sk[3]);
    // the bait
    const bx = 9, by = on ? 14 : 24; p.tube([37, 15 + d], [22, -8 + d], [bx + 1, by - 4], 2.6, 1.6, sk[1]); if (on) p.ell(bx, by, 7, 7, (nx, ny, x, y) => (x + y) % 2 && nx * nx + ny * ny > 0.4 ? C.lanternd : null); p.ell(bx, by, 4, 4, on ? (nx, ny, x, y) => ramp([C.white, C.lanternl, C.lantern], Math.hypot(nx, ny), x, y, 0.5) : C.greyd); if (on) p.rows(bx - 3, by - 2, [".eeeee.", "e.....e", "..eee..", ".......", "...e..."], { e: C.woodd });
  },
  /** Looks like calm water. Pulls like a bill. */
  undertow(p, m) {
    const wa = [C.lagoonl, C.lagoon, C.seal, C.sea, C.deep, C.night], d = m === "down" ? 7 : 0, idle = m === "idle";
    for (let y = 14 + d; y < 60; y++) for (let x = 5; x < 68; x++) { const dx = (x - 36) / 27, dy = (y - 39 - d / 2) / (20 - d / 2), r = Math.hypot(dx, dy); if (r > 1) continue; const s = ((Math.atan2(dy, dx) / TAU * 2 + r * 2.6) % 1 + 1) % 1; p.px(x, y, s < 0.1 && r > 0.35 ? C.foam : ramp(wa, 0.98 - r * 0.62 + (s - 0.5) * 0.3, x, y, 0.7)); }
    const hand = s => { const sx = v => X + s * v, top = idle ? 14 : 30 + d; p.tube([sx(23), 50], [sx(37), 40], [sx(29), top + 5], 11, 8, (t, k, x, y) => ramp(wa, 0.35 + k * s * 0.3 + (1 - t) * 0.15, x, y, 0.7)).ell(sx(28), top + 2, 5.4, 4.6, (nx, ny, x, y) => ramp(wa, 0.3 + ny * 0.25, x, y, 0.7)); for (const [a, b] of [[34, 3], [31, -4], [26, -6], [20, -3]]) p.tube([sx(28), top + 1], [sx(a), top + b - 1], [sx(a - 5), top + b + (idle ? 2 : 5)], 3.6, 2, (t, k, x, y) => t > 0.75 ? C.foam : ramp(wa, 0.3 + k * 0.2, x, y, 0.5)); }; hand(-1); hand(1);
    if (idle) p.poly([[22, 30], [33, 35], [31, 39], [24, 37]], C.white).poly([[50, 30], [39, 35], [41, 39], [48, 37]], C.white).ell(29, 36, 1.4, 1.6, C.night).ell(43, 36, 1.4, 1.6, C.night); else eyesOf(p, [[28, 36 + d / 2, 4], [44, 36 + d / 2, 4]], m, { line: C.white });
    if (m === "down") p.rect(31, 48, 11, 1, C.foamd); else p.ell(X, 48, 8, idle ? 5.4 : 3, C.nightd).ell(X, 48.6, 4.4, idle ? 2.6 : 1.2, C.deep).ell(X, 49, 1.8, 1, C.nightd);
    // a very small boat, with somebody in it
    const bx = 27, by = idle ? 6 : 12 + d; p.rows(bx, by, [".........T........", "........wTr.......", ".......wwTrr......", "......wwwTrrr.....", ".....wwwwTrrrr....", ".........T........", "DtttttttttttttttD.", ".DTTTTTTTTTTTTTD..", "..DDDDDDDDDDDDD..."], { T: C.wood, t: C.woodl, D: C.woodd, w: C.white, r: C.coral }).rows(bx + 2, by + 3, ["w.w", "rrr"], { w: C.white, r: C.coral }); for (let i = 0; i < 15; i++) p.px(bx - 1 + i * 1.4, by + 9 + (i % 3 ? 0 : -1), C.foam).px(bx + i * 1.4, by + 10, C.lagoonl);
  },
  /** The last wave. It has collected some information about you. */
  bluescreen(p, m) {
    const b = ["#7cc7ff", "#3b9bf2", "#1677dd", "#0c5cb8", "#0a448c", "#08336b"], d = m === "down" ? 12 : 0, h = m === "hurt" ? 1 : 0, W0 = [[0, 59], [6, 55], [13, 47], [18, 39], [20, 30], [17, 24], [9, 24], [3, 28], [2, 20], [7, 11], [17, 4], [31, 1], [46, 3], [58, 11], [66, 24], [71, 42], [71, 59]].map(([x, y]) => [x, y < 50 ? y + d * (1 - (y - 1) / 50) + (x < 24 ? d * 0.4 : 0) : y]);
    p.poly(W0, (nx, ny, x, y) => { const s = Math.sin((x * 0.9 - y * 0.75) * 0.32 + Math.sin(y * 0.12) * 1.2); return ramp(b, 0.34 + ny * 0.22 + nx * 0.14 + s * 0.07, x, y, 0.8); });
    // foam along the crest, with fingers that reach down
    const crest = [[4, 24, 4.4], [7, 16, 5], [13, 9, 5.4], [21, 5, 5], [30, 3, 4.4], [39, 3, 3.6], [47, 5, 3], [54, 9, 2.4], [60, 15, 1.8]]; for (const [x, y, r] of crest) p.ell(x, y + d * (1 - y / 50) + (x < 24 ? d * 0.4 : 0), r, r * 0.86, lit([C.white, C.white, "#d8eeff", "#a5d3fa"], 0.6)); for (const [x, y, l] of [[2, 28, 6], [6, 27, 9], [11, 25, 7], [16, 24, 9], [21, 13, 7], [28, 9, 6], [35, 8, 5], [43, 8, 4]]) p.tube([x, y - 4 + d], [x + 2, y + l * 0.4 + d], [x - 1, y + l * (m === "down" ? 0.5 : 1) + d], 3.6, 1, (t, k, xx, yy) => t > 0.7 ? "#cfe8ff" : C.white);
    for (let i = 0; i < 16; i++) p.px(rnd(i, 91) * 26, 30 + rnd(i, 92) * 22, C.white); for (const [x, y] of [[3, 6], [10, 1], [1, 12], [62, 6], [67, 14]]) p.px(x, y + d, C.white).px(x + 1, y + d, "#cfe8ff");
    // the face
    const y0 = 21 + d * 0.62, w = C.white; p.rect(31, y0, 5, 5, w).rect(31, y0 + 12, 5, 5, w); if (h) for (let i = 0; i < 60; i++) { const a = i / 60 * TAU; p.ell(48 + Math.cos(a) * 5.5, y0 + 8.5 + Math.sin(a) * 8, 1.6, 1.6, w); } else for (let i = 0; i <= 50; i++) { const a = -1.12 + i / 50 * 2.24; p.ell((d ? 38 : 60) - Math.cos(a) * 15 * (d ? -1 : 1), y0 + 8.4 + Math.sin(a) * 13.5, 1.9, 1.9, w); }
    p.rect(31, 46, 24, 1, "#d8eeff").rect(31, 49, 17, 1, "#d8eeff").rect(31, 52, 9, 1, "#d8eeff"); p.rect(58, 44, 10, 10, w); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x < 3 && y < 3) || (x > 4 && y < 3) || (x < 3 && y > 4) ? !(x % 5 === 1 && y % 5 === 1) : rnd(x, y, 31) > 0.5) p.px(59 + x, 45 + y, b[5]);
    surf(p, 55, { from: 1, to: 70, cols: [b[1], b[2], b[3], b[4]] });
  }
};
export const BOSSES = Object.keys(DRAW);
/** What the missions call them. A name works as well as a key: "The Ledger Shark", "ledger shark" and "shark" are the same monster. */
const NAMES = { flotsam: "The Flotsam", kraken: "The Kraken", siren: "The Siren", shark: "The Ledger Shark", ghost: "The Ghost Shell", eel: "The Electric Eel", skeleton: "The Skeleton Key", angler: "The Angler", undertow: "The Undertow", bluescreen: "The Blue Screen" };
export const bossKey = name => { const n = String(name ?? "").toLowerCase().replace(/[^a-z]/g, ""); return BOSSES.find(k => n === k || n.endsWith(NAMES[k].toLowerCase().replace(/^the|[^a-z]/g, ""))) ?? BOSSES.find(k => n.includes(k)) ?? BOSSES[0]; };
const made = new Map();
/** A monster in a mood. hurt is only shown for a moment after a hit. */
export function boss(name, mood = "idle") {
  const key = bossKey(name), id = `${key} ${mood}`; if (made.has(id)) return made.get(id);
  const p = new Pix(W, H); DRAW[key](p, mood); p.outline(C.ink); made.set(id, p); return p;
}
