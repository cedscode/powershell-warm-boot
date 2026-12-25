/** Buck's island: ten huts on a boardwalk over a lagoon, the evening sky behind them, a storm far out and the beach in front. Pure pictures; what moves is in components/Scene.jsx. */
import { C, Pix, grain, mix, ramp, rnd } from "./pix.js";

/** Width of a hut, height of its picture, and height of the strip in front: boardwalk, water, beach. */
export const PITCH = 40, HUT_H = 96, SHORE = 38;
/** Rows of the strip: where the water begins, and where the sand does. */
export const WATER = 11, SAND = 25;
/** The boards the huts stand on, and the sea behind them, counted from the ground up. */
const G = HUT_H - 6, SEA = 27;

/* ---------- the huts ---------- */
const WOOD = [C.woodl, C.wood, C.woodd, C.wooddd], FOAM = [C.white, C.foam, C.foamd, C.foamdd], REEF = [C.corall, C.coral, C.corald, C.coraldd], TIN = [C.greyl, C.grey, C.greyd, "#34495a"], STRAW = [C.sandl, C.sand, C.sandd, C.sanddd], GREEN = [C.leafl, C.leaf, C.leafd, C.leafdd], TEAL = [C.lagoonl, C.lagoon, C.lagoond, C.lagoondd], PLUM = [C.duskll, C.duskl, C.dusk, C.duskd], BLUE = [C.sky, C.skyd, C.skydd, "#1f4664"], GOLD = [C.lanternl, C.lantern, C.lanternd, C.lanterndd];
/** Boards: lying (one line every `step` rows) or standing. */
const boards = (c, step = 4, up = false) => (a, b, x, y) => (up ? x : y) % step === 0 ? c[3] : ramp(c, 0.38 + a * 0.2 + b * 0.14, x, y, 0.5);
const flat = (c, v = 0.42) => (a, b, x, y) => ramp(c, v + a * 0.24 + b * 0.2, x, y, 0.5);
const round = c => (a, b, x, y) => ramp(c, 0.42 + a * 0.42 + b * 0.05, x, y, 0.5);
/** Palm leaves on a roof: strokes that hang down, with a ragged edge. */
function thatch(p, x0, x1, y0, y1, in0, in1) {
  for (let y = y0; y <= y1; y++) { const t = (y - y0) / (y1 - y0), l = x0 + in0 * (1 - t), r = x1 - in1 * (1 - t); for (let x = Math.round(l); x <= r; x++) p.px(x, y, ramp(STRAW, 0.24 + t * 0.4 + (rnd(x, y >> 2, 5) - 0.5) * 0.5 + (x - x0) / (x1 - x0) * 0.18, x, y, 0.4)); }
  for (let x = x0; x <= x1; x++) if (rnd(x, 3, 5) > 0.35) p.px(x, y1 + 1, STRAW[2 + (x & 1)]);
}
const door = (p, x, y, w, h, c = WOOD) => p.rect(x - 1, y - 1, w + 2, h + 1, c[3]).rect(x, y, w, h, boards(c, 3, true)).px(x + w - 2, y + (h >> 1), C.lanternl);

/** Every hut draws itself. The ground is at y = G. lights: where the five windows are, in the order the missions light them. */
const HUT = {
  // where the boats tie up and everything has a price tag
  jetty: {
    lights: [[7, 61, 3, 4], [13, 62, 3, 4], [19, 62, 3, 4], [25, 62, 3, 4], [31, 61, 3, 4]],
    draw(p) {
      p.rect(36, 34, 1, 22, C.woodd).poly([[37, 34], [37, 41], [29, 37.6]], C.coral); p.rect(6, 56, 28, 16, "#2a1c22").rect(6, 56, 2, 34, C.woodd).rect(32, 56, 2, 34, C.woodd);
      for (let i = 0; i < 4; i++) p.rect(10 + i * 6, 68 - (i % 2), 3, 5, [C.lagoon, C.coral, C.lantern, C.leaf][i]).px(10 + i * 6, 68 - (i % 2), C.white);
      p.rect(4, 72, 32, 18, boards(WOOD)).rect(3, 71, 34, 2, C.woodl); p.ell(20, 81, 6, 6, (a, b) => Math.abs(Math.abs(a) - Math.abs(b)) > 0.42 ? C.coral : C.white).ell(20, 81, 2.7, 2.7, C.wooddd);
      p.poly([[3, 60], [8, 47], [32, 47], [37, 60]], (a, b, x, y) => { const k = Math.floor((x - 20) / (4.4 + (y - 47) * 0.12) + 20.5) % 2; return ramp(k ? REEF : FOAM, 0.22 + (b + 1) * 0.16 + a * 0.1, x, y, 0.4); }); for (let i = 0; i < 8; i++) p.ell(5 + i * 4.3, 60, 1.8, 1.6, i % 2 ? C.corald : C.foamd);
      p.rect(12, 40, 16, 7, C.skydd).rect(12, 40, 16, 1, C.sky).rows(14, 42, [".#..#..#..#.", "#.##.##.##.#"], { "#": C.foam });
    }
  },
  // lagoon in, drinking water out
  pump: {
    lights: [[4, 70, 4, 5], [11, 70, 4, 5], [21, 76, 3, 4], [26, 76, 3, 4], [31, 76, 3, 4]],
    draw(p) {
      p.tube([28, 50], [28, 38], [12, 41], 4, 4, (t, k, x, y) => ramp(TIN, 0.4 + k * 0.35, x, y, 0.4)).rect(10, 41, 4, 20, round(TIN)); p.rect(18, 50, 19, 40, round(BLUE)).ell(27, 50, 9, 3, (a, b, x, y) => ramp(BLUE, 0.16 + a * 0.2, x, y, 0.4));
      for (const y of [58, 72, 85]) { p.rect(18, y, 19, 2, round([C.sky, C.skydd, "#1f4664", "#16334c"])); for (let i = 0; i < 4; i++) p.px(20 + i * 5, y, C.white); }
      p.ell(27, 65.5, 4.6, 4.6, C.greyd).ell(27, 65.5, 3.6, 3.6, C.white).line(27, 65.5, 29, 63.5, C.corald).px(27, 63, C.greyd).px(25, 65, C.greyd).px(30, 66, C.greyd);
      p.rect(2, 65, 16, 25, (a, b, x, y) => y % 4 === 0 || (x + (y >> 2) * 3) % 6 === 0 ? REEF[3] : ramp(REEF, 0.55 + a * 0.15 + b * 0.15, x, y, 0.4)); p.poly([[0, 66], [3, 58], [17, 58], [20, 66]], (a, b, x, y) => x % 3 === 0 ? TIN[2] : ramp(TIN, 0.25 + b * 0.25, x, y, 0.4)); door(p, 7, 79, 6, 11);
      p.ell(12, 49, 5, 5, C.corald).ell(12, 49, 3.2, 3.2, null).line(8, 49, 16, 49, C.coral).line(12, 45, 12, 53, C.coral).ell(12, 49, 1.3, 1.3, C.lantern);
    }
  },
  // files as streams, and every station from here to the horizon
  radio: {
    lights: [[8, 68, 4, 5], [18, 66, 4, 5], [28, 68, 4, 5], [8, 79, 4, 5], [28, 79, 4, 5]],
    draw(p) {
      for (let y = 13; y < 56; y++) { const w = 0.6 + (y - 13) / 43 * 3.4; p.px(28 - w, y, C.greyl).px(28 + w, y, C.grey); if (y % 6 === 0) p.line(28 - w, y, 28 + w, y, C.greyd); if (y % 6 === 3) p.px(28, y, C.greyd); } p.rect(24, 22, 9, 1, C.greyl).rect(25, 28, 7, 1, C.greyl).ell(28, 12, 1.4, 1.4, C.corald);
      p.rect(12, 44, 3, 8, C.greyd).ell(12, 40, 8.4, 8.4, flat(FOAM, 0.3)).ell(12.4, 40.4, 6.6, 6.6, (a, b, x, y) => ramp([C.foamdd, C.foamd, C.foam], 0.5 + a * 0.3 + b * 0.35, x, y, 0.6)).line(7, 36, 12, 40, C.greyd).line(17, 36, 12, 40, C.greyd).line(12, 46, 12, 40, C.greyd).ell(12, 40, 1.4, 1.4, C.coral);
      p.rect(5, 62, 30, 28, boards(GREEN)); door(p, 17, 78, 6, 12, STRAW); thatch(p, 1, 38, 50, 63, 11, 11); p.rect(5, 88, 30, 2, C.woodd);
    }
  },
  // lists, forms and one clock that everybody argues with
  harbour: {
    lights: [[7, 64, 4, 6], [18, 64, 4, 6], [29, 64, 4, 6], [7, 78, 5, 6], [28, 78, 5, 6]],
    draw(p) {
      p.rect(20, 18, 1, 8, C.greyl).poly([[21, 18], [21, 23], [28, 20.6]], C.lagoon); p.rect(14, 35, 12, 15, boards(FOAM)).poly([[11, 36], [20, 25], [29, 36]], flat(REEF, 0.4)); p.ell(20, 42, 4.4, 4.4, C.woodd).ell(20, 42, 3.4, 3.4, C.sandl).line(20, 42, 20, 40, C.ink).line(20, 42, 22, 43, C.ink);
      p.rect(3, 60, 34, 30, boards(FOAM)); p.poly([[0, 61], [7, 49], [33, 49], [40, 61]], (a, b, x, y) => (y % 3 === 0 && (x + y) % 2) ? REEF[3] : ramp(REEF, 0.36 + b * 0.2 + a * 0.14, x, y, 0.5)).rect(0, 60, 40, 1, REEF[3]); door(p, 17, 77, 6, 13, TEAL); p.rect(15, 74, 10, 1, C.woodd).rect(3, 88, 34, 2, C.foamdd);
    }
  },
  // where objects get sorted, filtered and occasionally hit with a hammer
  workshop: {
    lights: [[5, 66, 4, 5], [12, 66, 4, 5], [18, 66, 4, 5], [24, 66, 4, 5], [31, 66, 4, 5]],
    draw(p) {
      p.rect(31, 40, 5, 20, (a, b, x, y) => y % 3 === 0 ? REEF[3] : ramp(REEF, 0.5 + a * 0.3, x, y, 0.4)).rect(30, 39, 7, 2, C.coraldd); for (let i = 0; i < 3; i++) p.poly([[3 + i * 11, 63], [3 + i * 11, 51], [15 + i * 11, 63]], (a, b, x, y) => ramp(TIN, 0.3 + b * 0.3, x, y, 0.5)).line(3 + i * 11, 51, 15 + i * 11, 62, C.white).rect(3 + i * 11, 53, 2, 9, C.skydd);
      p.rect(3, 62, 34, 28, (a, b, x, y) => x % 3 === 0 ? BLUE[3] : ramp(BLUE, 0.42 + a * 0.2 + b * 0.18, x, y, 0.5)).rect(2, 61, 36, 2, C.greyl); p.rect(9, 75, 22, 15, C.ink).rect(10, 76, 20, 14, (a, b, x, y) => y % 3 === 0 ? C.sanddd : ramp(STRAW, 0.55 + b * 0.25, x, y, 0.4));
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; p.rect(Math.round(20 + Math.cos(a) * 6.4) - 1, Math.round(82 + Math.sin(a) * 6.4) - 1, 3, 3, C.lanternd); } p.ell(20, 82, 5.6, 5.6, flat(GOLD, 0.4)).ell(20, 82, 2.2, 2.2, C.woodd);
    }
  },
  // everything that runs, and a few things that should not
  turbine: {
    lights: [[4, 82, 4, 5], [11, 82, 4, 5], [18, 82, 4, 5], [25, 82, 4, 5], [32, 82, 4, 5]],
    draw(p) {
      p.rect(17, 41, 6, 7, round(TIN)).rect(16, 40, 8, 2, C.greyl); p.ell(20, 65, 18.4, 20, (a, b, x, y) => Math.abs(Math.hypot(a, b) - 0.86) < 0.05 ? TEAL[3] : ramp(TEAL, 0.5 + a * 0.2 + b * 0.35, x, y, 0.7)).rect(1, 65, 38, 25, flat(TEAL, 0.58)).rect(1, 78, 38, 1, TEAL[3]).rect(1, 88, 38, 2, C.lagoondd);
      p.ell(20, 64, 12, 12, C.greyl).ell(20, 64, 10.8, 10.8, C.greyd).ell(20, 64, 9.8, 9.8, "#0b1c2a"); for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; p.px(20 + Math.cos(a) * 11.4, 64 + Math.sin(a) * 11.4, C.white); }
    }
  },
  // tall, narrow, and it wants to know who you are
  keys: {
    lights: [[10, 44, 3, 5], [28, 44, 3, 5], [10, 62, 3, 5], [28, 62, 3, 5], [18, 78, 4, 6]],
    draw(p) {
      p.rect(0, 74, 9, 16, boards(PLUM)).poly([[0, 75], [0, 70], [8, 70], [10, 75]], PLUM[2]).rect(32, 74, 8, 16, boards(PLUM)).poly([[31, 75], [33, 70], [40, 70], [40, 75]], PLUM[2]).rect(2, 79, 4, 4, C.nightd).rect(35, 79, 3, 4, C.nightd);
      p.rect(7, 38, 27, 52, (a, b, x, y) => ramp(PLUM, 0.42 + a * 0.26 + b * 0.1, x, y, 0.5)).rect(5, 35, 31, 3, C.duskl).rect(5, 35, 31, 1, C.duskll).poly([[5, 36], [20.5, 25], [36, 36]], flat(PLUM, 0.5)).ell(20.5, 32, 2, 2, C.lantern).rect(7, 86, 27, 4, C.duskd).rect(8, 40, 7, 34, C.duskd).rect(9, 41, 5, 32, C.dusk).rect(26, 40, 7, 34, C.duskd).rect(27, 41, 5, 32, C.dusk);
      p.ell(20.5, 48, 5, 5, flat(GOLD, 0.35)).ell(20.5, 48, 2.4, 2.4, C.duskdd).rect(19, 53, 3, 19, flat(GOLD, 0.4)).rect(22, 64, 4, 2, C.lanternd).rect(22, 68, 3, 3, C.lanternd).rect(19, 53, 1, 19, C.lanternl);
    }
  },
  // the thick wire to everywhere else
  cable: {
    lights: [[20, 66, 4, 5], [27, 66, 4, 5], [34, 66, 3, 5], [21, 78, 4, 5], [27, 78, 3, 5]],
    draw(p) {
      p.line(0, 41, 16, 48, C.ink).line(16, 48, 24, 48, C.ink).line(24, 48, 40, 43, C.ink).line(0, 46, 24, 50, C.ink); for (const x of [15, 24, 33]) p.rect(x, 47, 2, 10, C.woodd).rect(x - 1, 48, 4, 2, C.white).rect(x - 1, 51, 4, 2, C.foamd).px(x, 46, C.coral).px(x + 1, 46, C.coral);
      p.rect(12, 60, 27, 30, boards(WOOD)).poly([[8, 62], [12, 55], [40, 57], [40, 63]], (a, b, x, y) => x % 4 === 0 ? TEAL[3] : ramp(TEAL, 0.55 + b * 0.25, x, y, 0.5)); door(p, 33, 77, 5, 13, TEAL);
      p.ell(10, 78, 10, 11.6, flat(WOOD, 0.4)).ell(10, 78, 8, 9.4, (a, b, x, y) => { const r = Math.hypot(a, b) * 5; return r % 1 < 0.35 ? C.ink : ramp([C.lagoonl, C.lagoon, C.lagoond], 0.45 + a * 0.3 + b * 0.3, x, y, 0.4); }).ell(10, 78, 2.8, 3.2, C.woodl).ell(10, 78, 1, 1.2, C.ink); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; p.px(10 + Math.cos(a) * 9, 78 + Math.sin(a) * 10.5, C.sandl); } p.line(18, 84, 22, 89, C.lagoon, 1.6).line(22, 89, 31, 89, C.lagoon);
    }
  },
  // so that ships miss the island on purpose
  lighthouse: {
    lights: [[18, 79, 4, 6], [18, 68, 4, 5], [18, 57, 4, 5], [18, 47, 4, 4], [32, 79, 4, 5]],
    draw(p) {
      p.poly([[10, 91], [14, 42], [26, 42], [30, 91]], (a, b, x, y) => ramp(Math.floor((y - 42 + 2) / 10) % 2 ? REEF : FOAM, 0.38 + (x - 20) / (6 + (y - 42) * 0.08) * 0.34, x, y, 0.5)).rect(10, 40, 21, 2, C.greyd).rect(11, 38, 19, 1, C.greyl); for (let i = 0; i < 7; i++) p.px(11 + i * 3, 39, C.greyl);
      p.rect(15, 30, 11, 9, "#1a2c3a").rect(15, 30, 1, 9, C.greyl).rect(25, 30, 1, 9, C.greyd).rect(20, 30, 1, 9, C.greyd).ell(20, 29.5, 6.4, 4, (a, b, x, y) => b > 0.3 ? null : ramp(REEF, 0.45 + a * 0.3 + b * 0.2, x, y, 0.4)).rect(14, 29, 13, 1, C.coraldd).rect(20, 23, 1, 3, C.greyl);
      p.rect(28, 74, 12, 16, boards(FOAM)).poly([[26, 75], [31, 67], [40, 67], [40, 75]], flat(REEF, 0.45));
    },
    after(p, on) { if (!on) return; p.rect(16, 31, 9, 8, (a, b, x, y) => ramp([C.white, C.lanternl, C.lantern], Math.hypot(a, b) * 0.7, x, y, 0.5)).rect(20, 31, 1, 8, C.lanternd); }
  },
  // the last wall before the sea
  storm: {
    lights: [], slits: [[7, 57, 5, 2], [28, 57, 5, 2]],
    draw(p) {
      const wallOf = ["#8a97a8", "#62707f", "#43505f", "#2c3744"]; p.rect(0, 66, 40, 24, (a, b, x, y) => (y - 66) % 8 === 0 || (x + ((y - 66) >> 3) * 6) % 12 === 0 ? wallOf[3] : ramp(wallOf, 0.5 + b * 0.25, x, y, 0.6)); for (let i = 0; i < 5; i++) p.rect(i * 9 - 1, 62, 5, 5, flat(wallOf, 0.4));
      p.poly([[3, 91], [6, 48], [34, 48], [37, 91]], (a, b, x, y) => ramp(wallOf, 0.42 + a * 0.3 + b * 0.12, x, y, 0.6)).rect(4, 46, 32, 3, wallOf[0]).rect(4, 48, 32, 1, wallOf[3]); for (let i = 0; i < 4; i++) p.rect(5 + i * 9, 42, 4, 4, flat(wallOf, 0.35));
      p.rect(5, 56, 9, 4, C.ink).rect(26, 56, 9, 4, C.ink); p.rect(11, 66, 18, 24, C.ink).rect(12, 67, 16, 23, (a, b, x, y) => ramp(TIN, 0.5 + a * 0.25 + b * 0.2, x, y, 0.5)); for (let y = 67; y < 72; y++) for (let x = 12; x < 28; x++) p.px(x, y, (x + y) % 8 < 4 ? C.lantern : C.ink); p.rect(19, 72, 2, 18, C.ink).ell(20, 80, 3, 3, C.greyd).ell(20, 80, 1.4, 1.4, C.greyl);
      for (const [x, y] of [[4, 88], [10, 88], [1, 85], [7, 85], [30, 88], [36, 88], [33, 85], [38, 84]]) p.ell(x, y, 3.4, 2, (a, b, i, j) => ramp(STRAW, 0.6 + b * 0.35, i, j, 0.4)); p.rect(19, 36, 2, 6, C.greyd).ell(20, 35, 2.6, 2.6, C.corald).px(19, 34, C.corall);
    }
  }
};
/** Things that move or glow, in the picture of the hut. */
export const POINTS = { radio: { blink: [28, 11] }, workshop: { smoke: [33, 38] }, turbine: { rotor: [20, 64, 8.6] }, lighthouse: { beam: [20, 34] }, storm: { siren: [20, 35] } };
export const lightsOf = key => HUT[key]?.lights ?? [];

const pane = (p, [x, y, w, h], on) => { p.rect(x - 1, y - 1, w + 2, h + 2, on ? C.lanterndd : C.ink).rect(x, y, w, h, on ? (a, b, i, j) => ramp([C.lanternl, C.lantern, C.lanternd], 0.3 + b * 0.3 + Math.abs(a) * 0.12, i, j, 0.4) : C.nightd); if (on) p.px(x, y, C.white); else p.px(x, y, C.deepl); };
/** Coloured lights from gable to gable, for a hut whose monster is gone. */
function garland(p, x0, y0, x1, y1, sag) { for (let i = 0; i <= 40; i++) { const t = i / 40, x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag); p.px(x, y, C.wooddd); } for (let i = 0; i < 9; i++) { const t = (i + 0.5) / 9, x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag); p.rect(x, y + 1, 2, 2, [C.lanternl, C.corall, C.lagoonl][i % 3]).px(x + 1, y + 2, [C.lantern, C.coral, C.lagoon][i % 3]); } }
const LINE = { jetty: [2, 63, 37, 63, 3], pump: [1, 63, 37, 53, 0], radio: [2, 62, 37, 62, 4], harbour: [1, 61, 38, 61, 2], workshop: [2, 62, 37, 62, 2], turbine: [2, 74, 37, 74, 4], keys: [5, 36, 35, 36, 4], cable: [9, 60, 39, 61, 3], lighthouse: [11, 42, 29, 42, 3], storm: [4, 50, 35, 50, 3] };

const huts = new Map();
/** One hut. lit: list of true/false, one per mission. won: the monster is gone, and the whole hut is lit up. The dark is mixed in at the end, so a hut looks the same at night, only darker. */
export function hutPix(key, { lit = [], won = false } = {}) {
  const id = `${key} ${lit.map(Number).join("")} ${won}`, had = huts.get(id); if (had) return had; const h = HUT[key] ?? HUT.jetty, p = new Pix(PITCH, HUT_H), n = lit.filter(Boolean).length, dark = won ? 0 : n ? 0.44 - 0.22 * n / lit.length : 0.6;
  h.draw(p); p.tone((c, x, y) => mix(mix(c, C.night, dark), C.duskdd, won ? 0 : 0.12 + 0.1 * (y / HUT_H)));
  const L = lit.map((on, i) => h.lights[i] && [h.lights[i], on]).filter(Boolean); if (h.slits && won) L.push(...h.slits.map(s => [s, true]));
  // every window that is on throws some light on the wall around it
  const near = L.filter(l => l[1]).map(([[x, y, w, b]]) => [x + w / 2, y + b / 2]); if (near.length) p.tone((c, x, y) => { let v = 0; for (const [a, b] of near) v = Math.max(v, 1 - Math.hypot(x - a + 0.5, (y - b) * 0.9 - 1) / 9); return v > 0 && grain(x, y) < v * 1.1 ? mix(c, C.lantern, 0.3) : c; });
  for (const [r, on] of L) pane(p, r, on); h.after?.(p, n > 0 || won); if (won) garland(p, ...LINE[key]);
  p.outline(C.ink); huts.set(id, p); return p;
}

/* ---------- the evening ---------- */
const NIGHT = ["#050f1a", "#071826", "#0a2032", "#0f2a40", "#19324e", "#28355a", "#3b3560", "#53365f", "#6b3a5a"], DUSK = ["#0b2438", "#12344d", "#1d4663", "#355177", "#5d5488", "#8c5388", "#c05b7a", "#ee765f", "#ffb562", "#ffdf98"];
const at = (list, t) => { const k = Math.max(0, Math.min(list.length - 1, t * (list.length - 1))), i = Math.floor(k); return mix(list[i], list[Math.min(list.length - 1, i + 1)], k - i); };
const bands = warm => Array.from({ length: 13 }, (_, i) => mix(at(NIGHT, i / 12), at(DUSK, i / 12), 0.12 + 0.88 * warm));
/** Where the sea begins. deep: how much of it is seen behind the huts. */
export const horizon = (h, deep = SEA) => h - SHORE - deep;
/** Sky and sea. warm 0..1: how much of the island has power, and how kind the evening is. clear, from, mid: a column that stays free of stars, see Sky. */
export function skyPix(w, h, warm = 0, { clear = 0, from = 0, mid = w / 2, sea = SEA, foot = SHORE } = {}) {
  const p = new Pix(w, h), line = h - foot - sea, B = bands(warm), sun = Math.round(w * 0.36);
  for (let y = 0; y < line; y++) for (let x = 0; x < w; x++) { const v = Math.pow(y / line, 1.5) - Math.min(0.2, Math.abs(x - sun) / w * 0.3) * (y / line); p.px(x, y, ramp(B, Math.max(0, v), x, y, 0.9)); }
  const n = w * line / (150 + 170 * warm); for (let i = 0; i < n; i++) { const x = Math.floor(rnd(i, 11) * w), y = Math.floor(Math.pow(rnd(i, 12), 1.5) * line * 0.78), b = rnd(i, 13); if (y >= from && Math.abs(x - mid) < clear) continue; p.px(x, y, b > 0.9 ? C.white : b > 0.6 ? "#7fa3b8" : "#3d5f7c"); if (b > 0.97) p.px(x - 1, y, "#3d5f7c").px(x + 1, y, "#3d5f7c").px(x, y - 1, "#3d5f7c").px(x, y + 1, "#3d5f7c"); }
  // long thin clouds, lit from below
  for (let i = 0; i < w / 46; i++) { const x = rnd(i, 21) * w, y = line * (0.5 + rnd(i, 22) * 0.42), l = 16 + rnd(i, 23) * 34; if (y >= from && Math.abs(x - mid) < clear + l) continue; for (let k = 0; k < 3; k++) p.rect(Math.round(x + k * 5 - l / 2), Math.round(y) + k, Math.round(l - k * 9), 1, mix(k ? "#4a3a66" : "#6a4a78", k ? C.coral : C.dusk, warm * (k ? 0.75 : 0.5))); }
  const S = ["#12405a", "#0e3550", "#0b2b44", "#082338"].map((c, i) => mix(c, ["#c9708a", "#6d6a94", "#3b7f92", "#1f6478"][i], warm * 0.8)); for (let y = line; y < h; y++) for (let x = 0; x < w; x++) p.px(x, y, ramp(S, (y - line) / (sea + 4), x, y, 0.9));
  // the glow lies on the water as a road of short strokes
  for (let y = line; y < line + sea + 6; y++) for (let k = 0; k < 7; k++) { const d = y - line, r = rnd(k, y, 31), x = sun + (rnd(k, y, 32) - 0.5) * (14 + d * 2.4), l = 1 + r * (3 + d * 0.16); if (r > 0.35) p.rect(Math.round(x), y, Math.round(l), 1, mix("#53487a", r > 0.7 ? "#ffdf98" : C.coral, 0.15 + warm * 0.85)); }
  for (let i = 0; i < w * sea / 90; i++) { const y = line + 1 + Math.floor(rnd(i, 33) * sea); p.rect(Math.floor(rnd(i, 34) * w), y, 2 + rnd(i, 35) * 5, 1, mix("#1d5570", "#ff9f7a", warm * 0.35)); }
  p.rect(0, line, w, 1, mix("#2b4a68", "#ffc27a", warm)); return p;
}
/** The storm on the horizon. It is what the island has to be ready for, and it backs off a little with every hut that works. x: where its middle is. */
export function rainPix(w, h, warm = 0, { sea = SEA, foot = SHORE, x = w - 44 } = {}) {
  const p = new Pix(w, h), line = h - foot - sea, k = 1 - warm * 0.55, cols = ["#5d5a86", "#443f6c", "#2f2c54", "#201f40", "#161730"].map((c, i) => mix(c, i ? "#3b2c56" : "#d0708a", warm * 0.55)), top = line - 46 * k;
  for (let i = 0; i < 70 * k; i++) { const u = rnd(i, 51) - 0.5, y = line - 10 - rnd(i, 52) * 6; for (let j = 0; j < 9 + rnd(i, 53) * 9; j++) if ((j + i) % 3) p.px(x + u * 82 * k - j * 0.35, y + j, cols[i % 2 ? 1 : 0]); }
  for (const [dx, dy, rx, ry] of [[-40, 30, 16, 7], [40, 30, 18, 7], [-22, 22, 20, 11], [24, 21, 20, 12], [0, 14, 22, 14], [-12, 8, 14, 9], [14, 7, 15, 9], [0, 33, 44, 6], [30, 3, 20, 4], [-28, 4, 18, 3.4]]) p.ell(x + dx * k, top + dy * k, rx * k, ry * k, (a, b, i, j) => ramp(cols, 0.4 + b * 0.36 + a * 0.12 + (rnd(i >> 2, j >> 2, 54) - 0.5) * 0.1, i, j, 0.8)); return p.tone((c, i, j) => j >= line ? null : c);
}
/** A palm. x, y: its foot. lean: where the wind has pushed it over the years. */
export function palm(p, x, y, tall, lean, r = 13, cols = ["#3f8f52", "#22633f", "#123f33", "#0b2b29"], bark = ["#a5764a", "#6d4532", "#3c2822"]) {
  const tx = x + lean, ty = y - tall; p.tube([x, y], [x + lean * 0.15, y - tall * 0.55], [tx, ty], r / 4.4, r / 7, (t, k, i, j) => Math.floor(t * tall / 3) % 2 && k > -0.4 ? bark[2] : ramp(bark, 0.45 + k * 0.4, i, j, 0.4));
  for (const [ax, ay, s] of [[-1, 0.42, 0], [1, 0.42, 1], [-0.95, -0.16, 0], [0.98, -0.12, 1], [-0.55, -0.55, 0], [0.6, -0.52, 1], [-0.5, 0.8, 1], [0.52, 0.82, 1]]) { const ex = tx + ax * r, ey = ty + ay * r * 0.8, bx = tx + ax * r * 0.55, by = ty - r * 0.42 + ay * r * 0.2; for (let i = 0; i <= 24; i++) { const t = i / 24, u = 1 - t, qx = u * u * tx + 2 * u * t * bx + t * t * ex, qy = u * u * ty + 2 * u * t * by + t * t * ey, l = Math.sin(Math.min(1, t * 1.15) * Math.PI) * r * 0.26 + 0.6; for (let q = 0; q <= l; q++) p.px(qx + (ax > 0 ? -1 : 1) * q * 0.25, qy + q, q < 1 ? cols[0] : (i + s) % 3 === 0 && q > l * 0.5 ? null : ramp(cols, 0.4 + q / l * 0.5 + s * 0.1, Math.round(qx), Math.round(qy + q), 0.6)); } }
  if (r > 9) p.ell(tx - 1, ty + 2, 1.5, 1.5, "#7a4a30").ell(tx + 2, ty + 2.4, 1.5, 1.5, "#5a3626"); return p;
}
/** Islets on the horizon, and palms behind the boardwalk. */
export function palmsPix(w, h, warm = 0, { sea = SEA, foot = SHORE, near = true } = {}) {
  const p = new Pix(w, h), line = h - foot - sea, far = ["#24405c", "#1a3049", "#122339"].map(c => mix(c, "#4a3a66", warm * 0.6));
  for (const [f, r, k] of [[0.11, 26, 5], [0.28, 13, 3], [0.55, 20, 4], [0.72, 10, 2]]) { const x = w * f; p.ell(x, line + 1, r, k, (a, b, i, j) => j > line ? null : ramp(far, 0.4 + b * 0.4 + a * 0.2, i, j, 0.6)); for (let i = 0; i < 3; i++) palm(p, x - r * 0.4 + i * r * 0.4, line - k * 0.6, 6 + i % 2 * 3 + r / 6, i - 1, 4 + r / 12, far, far); p.rect(Math.round(x - r), line + 1, r * 2, 1, mix("#2b5a72", C.lantern, warm * 0.4)); }
  if (near) { const lo = ["#3f8f52", "#22633f", "#123f33", "#0b2b29"].map(c => mix(c, C.night, 0.42 - warm * 0.3)), y = h - foot + 4; for (const [x, t, l, r] of [[9, 47, 9, 17], [27, 32, -8, 13], [w - 10, 52, -9, 18], [w - 30, 34, 6, 13]]) palm(p, x, y, t, l, r, lo); } return p;
}
/** The strip in front: boardwalk on stilts, the lagoon under it, and the beach. */
export function shorePix(w, h = SHORE + 3, warm = 0) {
  const p = new Pix(w, h), o = h - SHORE, W0 = WATER + o, S0 = SAND + o, dim = c => mix(c, C.night, 0.46 - warm * 0.3), wa = ["#06202f", "#0b3648", "#115264", "#1a7480", "#2aa39f"].map((c, i) => mix(c, [C.deep, C.sea, C.seal, "#37b8ac", C.lagoonl][i], warm * 0.55));
  for (let y = W0 - 4; y < h; y++) for (let x = 0; x < w; x++) p.px(x, y, ramp(wa, 0.06 + (y - W0 + 1) / (SAND - WATER) * 0.72, x, y, 0.9));
  for (let i = 0; i < w / 4; i++) p.rect(Math.floor(rnd(i, 61) * w), W0 + 2 + Math.floor(rnd(i, 62) * (SAND - WATER - 2)), 2 + rnd(i, 63) * 6, 1, wa[rnd(i, 64) > 0.5 ? 4 : 1]);
  // stilts and their crooked twins in the water
  for (let x = 6; x < w; x += 20) { p.rect(x, W0 - 3, 3, 9, (a, b, i, j) => ramp([C.wood, C.woodd, C.wooddd].map(dim), 0.5 + a * 0.4 + b * 0.3, i, j, 0.4)); for (let k = 0; k < 5; k++) p.rect(x + (k % 2 ? 1 : -1), W0 + 6 + k, 3 - (k >> 1), 1, wa[0]); p.rect(x - 2, W0 + 5, 7, 1, wa[4]); }
  // the boards, seen a little from above
  const deck = [C.woodl, C.wood, C.woodd, C.wooddd].map(dim); for (let y = 0; y < o + 5; y++) for (let x = 0; x < w; x++) p.px(x, y, (x + (y < o + 2 ? 0 : 5)) % 10 === 0 || y === o + 1 ? deck[3] : ramp(deck, 0.16 + (o + 5 - y) / (o + 5) * 0.4 + (rnd(x >> 3, y, 65) - 0.5) * 0.16, x, y, 0.6)); p.rect(0, o + 5, w, 3, (a, b, x, y) => (x + 5) % 20 < 1 ? C.wooddd : ramp(deck, 0.62 + b * 0.24, x, y, 0.5)).rect(0, o + 5, w, 1, deck[0]).rect(0, o + 8, w, 1, "#06131d");
  return beach(p, S0, warm, wa[4]);
}
/** Sand from row y0 down, with a line of foam where the water ends. */
export const edge = x => Math.round(Math.sin(x / 27) * 1.3 + Math.sin(x / 8.7 + 1) * 0.6);
function beach(p, y0, warm, wet) {
  const { w, h } = p, dim = c => mix(c, C.night, 0.46 - warm * 0.3), sa = [C.sandl, C.sand, C.sandd, "#a87d57", C.sanddd].map((c, i) => mix(c, "#2a2b46", 0.5 - warm * 0.36 + i * 0.02));
  for (let x = 0; x < w; x++) { const e = y0 + edge(x); p.px(x, e - 2, wet).px(x, e - 1, mix(C.foam, C.night, 0.3 - warm * 0.2)); for (let y = e; y < h; y++) p.px(x, y, y === e ? sa[4] : ramp(sa, 0.3 + (y - e) / (h - e) * 0.5, x, y, 0.9)); }
  for (let i = 0; i < w / 7; i++) { const x = Math.floor(rnd(i, 71) * w), y = y0 + 4 + Math.floor(rnd(i, 72) * (h - y0 - 6)); if (rnd(i, 73) > 0.86) p.rows(x, y, [".#.", "###", ".#."], { "#": dim(C.coral) }); else if (rnd(i, 73) > 0.74) p.rows(x, y, [".##.", "#oo#"], { "#": dim(C.foam), o: dim(C.corall) }); else p.rect(x, y, 2 + rnd(i, 74) * 5, 1, sa[rnd(i, 75) > 0.5 ? 0 : 3]); } return p;
}
/** Only the beach, for the screens that have a sky and no island. */
export const beachPix = (w, h, warm = 0) => beach(new Pix(w, h), 3, warm, "#1a7480");
/** A lantern on a post, between two huts. */
const posts = new Map();
export function postPix(on) {
  if (posts.has(on)) return posts.get(on); const p = new Pix(7, 19), dim = c => on ? c : mix(c, C.night, 0.5); p.rect(3, 8, 1, 11, dim(C.wood)).rect(2, 17, 3, 2, dim(C.woodd)).rect(2, 1, 3, 1, dim(C.greyd)).rect(1, 2, 5, 5, on ? (a, b, x, y) => ramp([C.white, C.lanternl, C.lantern], Math.hypot(a, b) * 0.8, x, y, 0.4) : "#142c3d").rect(1, 7, 5, 1, dim(C.greyd)).px(3, 0, dim(C.greyl)).outline(C.ink); posts.set(on, p); return p;
}
/** The sea of a fight: a black evening, high waves, and room for something big in the middle. */
export function arenaPix(w, h = 72) {
  const p = new Pix(w, h), line = h - 22, B = ["#120d26", "#1c1436", "#2a1c4b", "#3e2860", "#5b3470", "#84436f"], cl = ["#5b4684", "#3d2d62", "#281d45", "#1a1331"], S = ["#2a7282", "#1b4f68", "#123750", "#0c2439"];
  for (let y = 0; y < line; y++) for (let x = 0; x < w; x++) p.px(x, y, ramp(B, Math.pow(y / line, 1.3) - Math.abs(x - w / 2) / w * 0.35, x, y, 0.9));
  for (let i = 0; i < w / 5; i++) { const x = rnd(i, 81) * w, y = rnd(i, 82) * 13 - 2, r = 7 + rnd(i, 83) * 10; p.ell(x, y, r * 1.5, r * 0.55, (a, b, m, n) => ramp(cl, 0.62 - b * 0.35, m, n, 0.8)); }
  for (let y = line; y < h; y++) for (let x = 0; x < w; x++) p.px(x, y, ramp(S, (y - line) / 22 * 0.9 + 0.08, x, y, 0.9)); for (let i = 0; i < w / 3; i++) p.rect(Math.floor(rnd(i, 84) * w), line + 1 + Math.floor(rnd(i, 85) * 19), 2 + rnd(i, 86) * 6, 1, S[0]);
  p.rect(0, line, w, 1, "#a8587a"); return p;
}
