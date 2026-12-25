/** Portraits of the people of the island, 30 by 28. They are hermit crabs with jobs, and each of them lives in something else. */
import { C, Pix, lit, ramp, wall } from "./pix.js";
import { over } from "./crabs.js";

const W = 30, H = 28, side = (r, k = 0.42) => (nx, ny, x, y) => ramp(r, 0.46 + nx * k, x, y, 0.4), layer = () => new Pix(W, H);
const PINCER = [".c..c.", "hc..cc", "hcc.cc", "hccccd", "hccccd", ".cccd.", "..dd.."];
/**
 * The crab in front of its home. r: light, base, dark, line. Eyes: lid 0 open, 1 half, 2 wide. look: where to. mouth: smile, flat, grin, open, smirk.
 * hold(p) draws what the right claw carries, before the claw. brow: colour of the brows, tilt: how stern.
 */
function crabby(home, r, { lid = 0, look = [0, 0], mouth = "smile", brow = null, tilt = 0, hold = null, wear = null, x: X = 14, up = 13, arms = "up" } = {}) {
  const p = layer(), f = layer(), m = { c: r[1], h: r[0], d: r[2] }; home(p);
  f.ell(X, 24, 9.5, 6.8, lit(r.slice(0, 3), 0.5)); for (const x of [X - 4, X + 4]) f.rect(x - 1, 14, 2, 6, r[1]).rect(x - 1, 14, 1, 6, r[0]);
  for (const [x, s] of [[X - 4, 1], [X + 4, -1]]) { f.ell(x - 0.5, 12, 3.5, 3.5, C.white).rect(x - 1 + look[0], 11 + look[1], 2, 3, C.ink); if (lid === 1) f.ell(x - 0.5, 10.4, 3.5, 2, r[1]).rect(x - 4, 12, 7, 1, r[3]); if (brow) f.line(x - 3, 8 - tilt * s, x + 2, 8 + tilt * s, brow, 1.5); }
  const l = r[3]; if (mouth === "smile") f.rect(X - 3, 22, 1, 1, l).rect(X - 2, 23, 4, 1, l).rect(X + 2, 22, 1, 1, l); else if (mouth === "flat") f.rect(X - 3, 23, 6, 1, l); else if (mouth === "grin") f.rect(X - 4, 21, 8, 1, l).rect(X - 3, 22, 6, 1, C.white).px(X, 22, l).rect(X - 3, 23, 6, 1, l); else if (mouth === "open") f.rect(X - 2, 21, 4, 1, l).rect(X - 2, 22, 4, 2, C.rosel).rect(X - 2, 24, 4, 1, l).px(X - 3, 22, l).px(X - 3, 23, l).px(X + 2, 22, l).px(X + 2, 23, l); else f.rect(X - 2, 23, 4, 1, l).rect(X + 2, 22, 1, 1, l);
  f.rect(X - 7, 21, 2, 1, C.rosel).rect(X + 5, 21, 2, 1, C.rosel); over(p, f, r[3]); wear?.(p, X);
  hold?.(p); if (arms === "crossed") { over(p, layer().line(X + 8, 25, X + 1, 26, r[1], 3).rows(X - 6, 24, ["hcccc", "cc...", "ccccc"], m), r[3]); return over(p, layer().line(X - 9, 26, X, 25, r[1], 3).rows(X + 1, 23, ["cccc.", "...cc", "ccccd"], m), r[3]); }
  over(p, layer().line(X + 7, 25, 26, up + 7, r[1], 2.6).rows(23, up, PINCER, m), r[3]); return over(p, layer().line(X - 7, 26, 4, 25, r[1], 2.6).rows(1, 20, PINCER, m), r[3]);
}
const RED = [C.corall, C.coral, C.corald, C.coraldd], WINE = ["#d9707a", "#b2455c", "#7f2d49", "#4f1d35"], ORANGE = ["#ffc56e", "#f59a3c", "#c2662c", "#6d3020"], ROSE = ["#ffd3d6", C.rosel, C.rose, C.rosed], TEAL = [C.lagoonl, C.lagoon, C.lagoond, C.lagoondd], SKY = [C.skyl, C.sky, C.skyd, C.skydd];
const made = {};
const DRAW = {
  /** Chief Tala. A crown of a conch, the cap of the last ferry captain, and an opinion about you. */
  Tala: () => crabby(p => { const c = [C.sandl, C.sand, C.sandd, C.sanddd]; for (const P of [[[0, 0], [8, 8], [4, 13]], [[0, 11], [7, 13], [4, 20]], [[29, 0], [21, 8], [25, 13]], [[30, 11], [22, 13], [25, 20]]]) p.poly(P, lit(c, 0.4)); p.ell(14, 14.5, 10, 9.5, lit(c, 0.6)).line(1, 1, 6, 9, C.sandl).line(28, 1, 23, 9, C.sandd); }, WINE, { lid: 1, look: [0, 1], mouth: "flat", arms: "crossed", wear: p => p.rows(6, 1, ["...wwwwwwwww...", ".wwwwwwwwwwwww.", "wwwwwwyyywwwwww", "WwwwwwyyywwwwwW", ".bbbbbyyybbbbb.", ".bbbbbbbbbbbbb.", "eeeeeeeeeeeeeee", ".eeeeeeeeeeeee."], { w: C.white, W: C.foamd, b: C.skydd, y: C.lantern, e: C.ink }) }),
  /** Rafi. Lives in a tin can, wears a hard hat, and has just repaired something. It will need another repair. */
  Rafi: () => crabby(p => { p.rect(2, 8, 15, 18, side([C.white, C.foamd, C.grey, C.greyd])).rect(2, 12, 15, 11, side([C.lagoonl, C.lagoon, C.lagoond])).rect(1, 7, 17, 2, C.grey).rect(1, 7, 17, 1, C.foam).poly([[2, 7], [0, 0], [4, 0], [8, 7]], C.foamd).line(1, 1, 4, 7, C.white); }, ORANGE, { x: 15, mouth: "grin", look: [0, 0], up: 12, hold: p => p.line(26, 6, 26, 15, C.grey, 2).rows(23, 0, ["gg...g", "g...gg", "gg.ggg", "gggggg", ".ggggG", "..gGG."], { g: C.greyl, G: C.grey }), wear: p => p.rows(8, 1, [".....yyyy.....", "...yyyYYyyy...", "..zyyyYYyyyy..", ".zyyyyYYyyyyy.", ".zyyyyYYyyyyY.", "YYYYYYYYYYYYYY", "..DDDDDDDDDD.."], { y: C.lantern, Y: C.lanternd, z: C.lanternl, D: C.lanterndd }) }),
  /** Odette. A cooking pot with a lid, a tall hat, a ladle. Has counted you already. */
  Odette: () => crabby(p => { p.rect(1, 12, 24, 14, side([C.skyl, C.sky, C.skyd, C.skydd])).rect(0, 15, 2, 5, C.skydd).rect(0, 11, 26, 2, C.skydd).rect(0, 11, 26, 1, C.sky); }, ROSE, { mouth: "smirk", look: [1, 0], up: 14, brow: C.rosed, hold: p => p.line(26, 5, 26, 18, C.greyl, 1.5).ell(26, 4, 3.2, 2.6, C.grey).ell(25.6, 3.4, 2.2, 1.4, C.lantern), wear: p => p.rows(5, 0, ["...wwww.wwwww.....", ".wwwwwwwwwwwwwww..", "wwwwWwwwwwWwwwwww.", "wwwwWwwwwwWwwwwwW.", ".wwwwwwwwwwwwwwW..", "..wwwwwwwwwwwwW...", "..WWWWWWWWWWWWW..."], { w: C.white, W: C.foamd }) }),
  /** Dr. Kimo. A flask with a piece of reef in it, round glasses, a pencil, and eleven years of water temperatures. */
  Kimo: () => crabby(p => { p.poly([[9, 6], [17, 6], [26, 27], [1, 27]], C.foamd).poly([[10, 6], [16, 6], [24, 27], [3, 27]], (nx, ny, x, y) => y < 13 ? "#dff4f0" : ramp([C.leafl, "#6fce8a", C.leaf], 0.4 + nx * 0.4, x, y, 0.5)).rect(9, 1, 9, 6, C.foam).rect(8, 0, 11, 2, C.white).rect(16, 2, 1, 5, C.foamd).line(6, 26, 6, 18, C.rose, 1.6).line(6, 21, 3, 18, C.rose, 1.4).line(6, 23, 9, 20, C.rose, 1.4); }, TEAL, { mouth: "flat", look: [0, 0], up: 15, hold: p => p.line(26, 5, 26, 17, C.lantern, 2).rect(25, 3, 2, 2, C.rosel).line(26, 15, 26, 17, C.woodd, 2), wear: (p, X) => { for (const x of [X - 9, X]) { p.rect(x + 1, 7, 8, 1, C.woodd).rect(x + 1, 16, 8, 1, C.woodd).rect(x, 8, 1, 8, C.woodd).rect(x + 9, 8, 1, 8, C.woodd); } } }),
  /** Bea. Lives in a radio, with the headphones on, and is about to ask something. */
  Bea: () => crabby(p => { p.line(3, 8, 1, 0, C.greyl).rect(0, 0, 2, 2, C.coral).rect(1, 8, 26, 18, wall([C.lanternl, C.lantern, C.lanternd], 0.4)).rect(1, 8, 26, 1, C.lanternl); for (let i = 0; i < 5; i++) p.rect(2, 11 + i * 2, 5, 1, C.lanterndd); p.ell(24, 12, 2, 2, C.coral); }, SKY, { mouth: "open", look: [0, -1], up: 17, wear: (p, X) => { for (let i = 0; i <= 40; i++) { const a = Math.PI + i / 40 * Math.PI; p.ell(X - 0.5 + Math.cos(a) * 9.5, 10 + Math.sin(a) * 8, 0.8, 0.8, C.duskd); } p.rect(X - 12, 8, 4, 8, C.duskl).rect(X - 12, 8, 1, 8, C.duskll).rect(X + 7, 8, 4, 8, C.dusk).line(X - 10, 16, X - 7, 20, C.duskd, 1.4).rect(X - 7, 19, 3, 2, C.ink); } }),
  /** Buck, up close. */
  Buck: () => crabby(p => { p.ell(10.5, 14, 10, 10.5, lit([C.sandl, C.sandl, C.sand, C.sandd, C.sanddd], 0.7)).ell(5, 5, 4.4, 4, lit([C.sandl, C.sand, C.sandd], 0.5)).rows(3, 3, [".dd.", "d..d", "d.d.", ".d.."], { d: C.sanddd }).line(9, 1, 9, 6, C.sanddd).line(9, 7, 5, 10, C.sanddd).rows(2, 11, ["...$$..", ".$$$$$.", "$$..$$$", "$$.....", ".$$$$..", "...$$$$", ".....$$", "$$$..$$", ".$$$$$.", "...$$..", "...$..."], { $: "#1f5fae" }); }, RED, { x: 18, look: [1, 0], up: 16 }),
  /** The radio itself, for messages without a person. */
  Radio: () => { const p = layer(); p.rect(4, 9, 22, 16, lit([C.woodl, C.wood, C.woodd], 0.5)).rect(6, 12, 10, 10, C.ink); for (let i = 0; i < 5; i++) p.rect(7, 13 + i * 2, 8, 1, C.sandd); p.rect(18, 11, 6, 4, C.lantern).rect(18, 11, 6, 1, C.lanternl).rect(20, 11, 1, 4, C.corald).ell(21, 19.5, 2.4, 2.4, C.coral).px(20, 18, C.corall).rect(6, 25, 3, 1, C.woodd).rect(21, 25, 3, 1, C.woodd).line(8, 8, 3, 1, C.greyl).rect(2, 0, 2, 2, C.coral); return p; }
};
export const crewKey = from => { const n = String(from).toLowerCase().match(/tala|rafi|odette|kimo|\bbea\b|buck/)?.[0]; return n ? n[0].toUpperCase() + n.slice(1) : "Radio"; };
/** A portrait for whoever is talking. */
export function portrait(from) { const k = crewKey(from); return made[k] ??= DRAW[k]().outline(C.ink); }
