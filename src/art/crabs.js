/** Hermit crabs: every learned command is one, with a home on its back that nobody else has. And Buck. */
import { C, Pix, hash, lit, mix, ramp } from "./pix.js";

const W = 24, H = 28;
/** Letters for things to wear and carry. */
const M = { r: C.coral, R: C.corald, q: C.corall, y: C.lantern, Y: C.lanternd, z: C.lanternl, a: C.lagoon, A: C.lagoond, b: C.sky, B: C.skyd, v: C.duskl, V: C.dusk, l: C.leaf, L: C.leafd, t: C.woodl, T: C.wood, D: C.woodd, o: C.sand, O: C.sandd, p: C.rosel, P: C.rose, w: C.white, W: C.foamd, g: C.grey, G: C.greyd, e: C.ink };
/** Light, base, dark, line. */
const R = {
  coral: [C.corall, C.coral, C.corald, C.coraldd], lagoon: [C.lagoonl, C.lagoon, C.lagoond, C.lagoondd], lantern: [C.lanternl, C.lantern, C.lanternd, C.lanterndd], dusk: [C.duskll, C.duskl, C.dusk, C.duskd], leaf: [C.leafl, C.leaf, C.leafd, C.leafdd],
  sand: [C.sandl, C.sand, C.sandd, C.sanddd], rose: ["#ffd3d6", C.rosel, C.rose, C.rosed], sky: [C.skyl, C.sky, C.skyd, C.skydd], foam: [C.white, C.foam, C.foamd, C.foamdd], amber: ["#ffc56e", "#f59a3c", "#c2662c", "#6d3020"]
};
const TINTS = ["coral", "lagoon", "lantern", "dusk", "leaf", "sand", "rose", "sky", "foam"], SKINS = ["coral", "coral", "amber", "dusk", "sky", "lagoon", "sand", "rose"];

/* ---------- homes ---------- */
const TURBO = ["....aaaaaaa......", "..aaaaassssss....", ".aaassssssssssd..", ".aassDDDDDDssssd.", "aassDaaassDDsssd.", "aasDaassssssDsssd", "aasDasDDDsssDsssd", "asDaaDaaaDssDsssd", "asDasDasDDsDssssd", "asDassDDDssDssssd", "asDdssssssDDsssdd", "assDddsssDDssssdd", ".ssdDDDDDDsssssdd", ".sssddsssssssddd.", "..sssssssssdddd..", "....ddddddddd...."];
const TOWER = ["aa...............", "aaas.............", ".DDaas...........", ".aDDDaas.........", ".aasDDDaas.......", "..aassDDDaas.....", "..DaaasssDDDas...", "..DDDaassssDDDd..", "..aaDDDassssssdD.", "...aasDDDDssssdd.", "...aaassssDDDDdd.", "...DDaaassssssddd", "...sDDDDaasssssdd", "....sssDDDDDssddd", "....ddsssssDDDdd.", ".....dddsssssdd.."];
const CONCH = ["......a....a.....", "......as...as....", ".a...aas..aas..a.", ".aa..aassaass.as.", ".aas.aassssssaas.", "..aaassssssssssd.", "..aassDDDDDsssdd.", "aaaasDaaassDDssdd", ".aasDaaDDssDssdd.", "..asDaDsaDsDssdd.", "..aasDsDDssDsssdd", "aaasddDsssDDssdd.", ".aassddDDDDssddd.", "..aassddddddddd..", "..aa.sssddddd....", ".aa...ssdd......."];
const DOTS = [".....aaaaaa......", "...aaaaaasssss...", "..aaXXaaassssss..", ".aaaXXaasssXXssd.", ".aaaaaassssXXssd.", "aaaaaasssssssssdd", "aXXaassssssssssdd", "aXXaasXXssssXXsdd", "aaaassXXssssXXddd", "aaassssssssssssdd", "asssssssssssssddd", "sXXssssXXssssdddd", ".XXssssXXsssdddd.", ".sssssssssdddddd.", "..ssssssddddddd..", "....ddddddddd...."];
const shape = (rows, x) => (p, r) => p.rows(1, 5, rows, { a: r[0], s: r[1], d: r[2], D: r[3], X: x?.(r) });
const side = (r, soft = 0.4, k = 0.42) => (nx, ny, x, y) => ramp(r, 0.45 + nx * k, x, y, soft), cu = ["#ffd9a0", "#e39a55", "#a9623a", "#6d3a2c"], clay = [C.corall, "#e07f4f", "#b4553a"];
/** Each home: how it is drawn, where its roof is ([x, y], left out: no room for a hat), and the colours it comes in. */
const HOMES = {
  turbo: { roof: [7, 5], draw: shape(TURBO) }, tower: { draw: shape(TOWER) }, conch: { draw: shape(CONCH) }, dots: { roof: [8, 5], draw: shape(DOTS, r => r === R.foam || r === R.sand ? C.coral : C.white) },
  fan: { roof: [9, 7], draw(p, r) { for (let y = 4; y < 22; y++) for (let x = 0; x < 19; x++) { const dx = x - 9, dy = 22 - y, a = Math.atan2(dx, dy), q = Math.hypot(dx * 1.1, dy), k = (a / 1.35 + 1) * 2.5, f = k - Math.floor(k); if (Math.abs(a) > 1.35 || q > 14 + Math.sin(f * Math.PI) * 2.4) continue; p.px(x, y, f < 0.12 || f > 0.94 ? r[3] : q > 9.4 && q < 10.6 || q > 5 && q < 6 ? r[2] : f < 0.5 ? r[0] : r[1]); } } },
  tiger: { roof: [8, 6], draw(p, r) { const s = r === R.sand || r === R.lantern ? R.coral : r === R.foam ? R.sky : r === R.coral ? R.sand : R.foam; p.ell(9, 13, 8, 7.8, lit(r, 0.4)); for (let y = 4; y < 23; y++) for (let x = 0; x < 20; x++) { if (!p.at(x, y)) continue; const dx = x - 6.5, dy = y - 14, q = Math.hypot(dx, dy); if (q > 2.6 && Math.sin(Math.atan2(dy, dx) * 7 + q * 0.35) > 0.35) p.px(x, y, y > 16 || x > 13 ? s[2] : s[1]); if (Math.abs(q - 2.2) < 0.5) p.px(x, y, r[3]); } } },
  moon: { roof: [8, 6], draw(p, r) { p.ell(9, 13, 8, 7.8, lit(r.slice(0, 3), 0.5)); const x = r === R.lantern || r === R.sand ? C.coral : r === R.foam ? C.lagoon : C.lantern; for (let i = 0; i < 60; i++) { const t = i / 60, y = 8.6 + Math.sin(t * 3) * -3 + t * 4; p.px(1.5 + t * 15.5, y, x).px(1.5 + t * 15.5, y + 1, x); } p.ell(5.5, 15, 3.2, 3.2, r[3]).ell(5.5, 15, 2.2, 2.2, r[1]).ell(5.8, 15.3, 0.9, 0.9, r[3]).px(5, 14, r[0]); } },
  ball: { roof: [8, 6], draw(p) { const seg = [C.white, C.coral, C.white, C.lagoon, C.white, C.lantern], dk = { [C.white]: C.foamd, [C.coral]: C.corald, [C.lagoon]: C.lagoond, [C.lantern]: C.lanternd }; p.ell(9, 13, 8, 7.8, (nx, ny, x, y) => { const c = seg[Math.floor((Math.atan2(y - 9, x - 6) / Math.PI / 2 + 1.04) % 1 * 6) % 6]; return ramp([c, c, dk[c]], 0.5 + nx * 0.3 + ny * 0.45, x, y, 0.4); }).ell(6, 9, 1, 1, C.lanternd); } },
  pine: { draw(p) { p.ell(9, 15, 7.4, 7, (nx, ny, x, y) => (x + y) % 4 === 0 || (x - y + 40) % 4 === 0 ? C.lanterndd : ramp(R.lantern.slice(0, 3), 0.5 + nx * 0.35 + ny * 0.35, x, y, 0.5)).rows(3, 2, ["....l..l.....", ".l..ll.l..l..", ".ll.lllL.ll..", "..llllLLll..l", "l..lLLllL.ll.", ".llLlLLlLLL.."], M); } },
  can: { tints: ["coral", "lagoon", "lantern", "sky"], draw(p, r) { p.rect(3, 7, 13, 15, side([C.white, C.foamd, C.grey, C.greyd])).rect(3, 10, 13, 9, side(r.slice(0, 3))).rect(2, 6, 15, 2, C.foamd).rect(2, 7, 15, 1, C.grey).rect(2, 21, 15, 1, C.greyd).poly([[11, 6], [17, 1], [19, 3], [15, 7]], C.foam).line(12, 6, 18, 2, C.grey).rows(4, 12, [".ww..w", "wwwwww", "wewwww", ".ww..w"], M); } },
  mug: { tints: ["coral", "lagoon", "sky", "dusk"], draw(p, r) { p.rect(1, 9, 5, 9, r[1]).rect(3, 11, 3, 5, null).rect(1, 9, 5, 1, r[0]).rect(5, 5, 12, 17, side([C.white, C.foam, C.foamd])).rect(5, 19, 12, 2, side(r.slice(0, 3))).rect(5, 5, 12, 1, C.white).rows(6, 9, ["r.r", "rrr", ".r."], { r: r[1] }); } },
  pot: { draw(p) { p.poly([[5, 9], [14, 9], [16, 17], [3, 17]], side(clay)).rect(1, 16, 17, 6, side(clay)).rect(1, 16, 17, 1, C.corall).rows(6, 2, ["ll...ll", "lll.lll", ".lLLLl.", "...L...", "...L...", "...L...", "..DDD.."], M); } },
  bowl: { draw(p) { p.ell(9, 14, 8, 7.6, (nx, ny, x, y) => y < 9 ? C.skyl : ramp([C.sky, C.sky, C.skyd], 0.4 + nx * 0.3 + ny * 0.3, x, y, 0.5)).rect(3, 5, 12, 2, C.white).rect(4, 6, 10, 1, C.foamd).rect(3, 9, 13, 1, C.white).rows(3, 13, ["..rr..r", ".rrrrrr", "rerrrr.", ".rrrrrr", "..rr..r"], { r: "#ff9a3d", e: C.ink }); for (const [x, y] of [[3, 11], [2, 12], [2, 13], [11, 11], [12, 10]]) p.px(x, y, C.white); } },
  key: { draw(p) { p.poly([[3, 5], [16, 5], [18, 22], [1, 22]], (nx, ny, x, y) => ramp(["#5b8fd0", "#2f62a8", "#1d3f78"], 0.5 + nx * 0.35 + ny * 0.3, x, y, 0.3)).rect(3, 6, 12, 11, "#6ea3e0").rect(3, 6, 12, 1, C.skyl).rect(3, 6, 1, 11, C.skyl).rows(4, 8, ["ww...", ".ww..", "..ww.", ".ww..", "ww...", "...ww"], M); } },
  brick: { roof: [5, 5], tints: ["lantern", "coral", "sky", "leaf"], draw(p, r) { p.rect(2, 8, 16, 14, (nx, ny, x, y) => ramp(r.slice(0, 3), 0.45 + nx * 0.25 + ny * 0.3, x, y, 0.3)); for (const x of [3, 8, 13]) p.rect(x, 5, 4, 3, r[1]).rect(x, 5, 4, 1, r[0]).px(x + 3, 6, r[2]).px(x + 3, 7, r[2]); p.rect(2, 8, 16, 1, r[0]).rect(2, 21, 16, 1, r[3]); } },
  helm: { draw(p) { p.ell(9, 14, 8, 7.8, lit(cu, 0.5)).ell(6, 13.5, 4, 4, cu[3]).ell(6, 13.5, 3, 3, C.skyd).ell(5.5, 13, 2, 2, C.sky).px(5, 12, C.white).line(6, 10, 6, 17, cu[3]).line(3, 13.5, 9, 13.5, cu[3]).rect(7, 3, 5, 4, cu[1]).rect(7, 3, 5, 1, cu[0]); for (const [x, y] of [[2, 19], [5, 21], [9, 21], [13, 20]]) p.px(x, y, cu[0]); } },
  bulb: { draw(p) { p.ell(8.5, 14, 7.8, 7.6, (nx, ny, x, y) => ramp([C.white, C.lanternl, C.lantern, C.lanternd], 0.15 + Math.hypot(nx, ny) * 0.75, x, y, 0.5)).rows(4, 12, ["d..d..d", "dd.d.dd", ".dd.dd.", "..d.d..", "..d.d.."], { d: C.lanterndd }).poly([[2, 5], [6, 2], [9, 6], [4, 10]], C.grey).line(3, 6, 7, 3, C.foamd).line(4, 8, 8, 5, C.greyd); } },
  coco: { draw(p) { p.ell(9, 14, 8, 7.6, (nx, ny, x, y) => (x * 7 + y * 13) % 11 < 2 ? C.woodd : ramp([C.woodl, C.wood, C.woodd], 0.5 + nx * 0.3 + ny * 0.4, x, y, 0.6)).ell(9, 7.5, 6.4, 1.8, C.white).ell(9, 7.7, 5, 1, C.skyl).line(6, 7, 3, 1, C.rose, 1).line(7, 7, 4, 1, C.rosel, 1).line(12, 7, 13, 3, C.woodl).rows(9, 1, ["..yry..", ".yryry.", "yryryry"], M); } }
};
const KINDS = ["turbo", "turbo", "tower", "tower", "conch", "conch", "dots", "dots", "fan", "fan", "tiger", "tiger", "tiger", "moon", "moon", "ball", "pine", "can", "mug", "pot", "bowl", "key", "brick", "helm", "bulb", "coco"];
/** The home of a crab: the same for the same id. */
const homeOf = id => { const h = hash(id), kind = KINDS[h % KINDS.length], T = HOMES[kind].tints ?? TINTS, tint = T[(h >>> 7) % T.length], S = SKINS.filter(s => s !== tint); return { h, kind, tint, skin: S[(h >>> 11) % S.length] }; };

/* ---------- things ---------- */
/** Things to wear or carry: [name, x, y, rows]. x and y of a hat count from the top of the shell, everything else from the corner of the picture. */
export const WEAR = {
  hat: [
    ["flag", -1, -5, ["Trrr..", "Trrrrr", "Trrr..", "T.....", "T....."]], ["palm", -3, -6, [".ll.ll.", "llLlLll", "l.LTL.l", "...T...", "..T....", "..T...."]], ["flower", -2, -3, [".p.p.", "ppypp", ".ppp.", "..l.."]], ["party", -2, -5, ["..y..", "..r..", ".yyy.", ".rrr.", "yyyyy"]], ["crown", -3, -4, ["y..y..y", "yyzyyyy", "yryayry", "YYYYYYY"]],
    ["umbrella", -4, -5, ["...www...", ".rrwwwrr.", "rrrwwwrrr", "....T....", "....T...."]], ["propeller", -3, -4, ["bbb.bbb", "...y...", "..rrr..", ".rryyr."]], ["candle", -1, -5, [".y.", ".z.", ".w.", ".p.", ".w."]], ["straw", -4, -3, ["...ooo...", "..orrro..", "oooooooOO"]], ["captain", -3, -4, ["..www..", ".wwywww", ".eeeee.", "..eeeee"]],
    ["star", -3, -5, ["...q...", "..qrq..", "qqrrrqq", ".qrrrq.", "..r.r.."]], ["mast", -3, -6, ["...T...", "...Tw..", "...Tww.", "...Twww", "...T...", "...T..."]], ["dish", -3, -5, ["ww...e.", "wWw.g..", "wWWw...", ".wwWw..", "...G..."]], ["chimney", -1, -4, ["WW.", "...", "RRR", ".R."]], ["bird", -3, -4, ["..ww...", "yewww..", "..wwWWg", "..y.y.."]], ["bow", -3, -3, ["pp.pp", "pPpPp", "pp.pp"]]
  ],
  face: [
    ["glasses", 8, 10, [".yyyy.yyyy.", "y....y....y", "y....y....y", "y....y....y", "y....y....y", ".yyyy.yyyy."]], ["shades", 8, 11, ["eeeeeeeeeee", "ewweeeewwee", "eweee.eweee", ".eee...eee."]], ["patch", 7, 10, ["ee........", ".eee......", "..eeeee...", "..eeeee...", "...eee...."]], ["mask", 7, 9, ["y............", "yaaaaaaaaaaa.", "yabbbbbbbbba.", "yabwebbbweba.", "yabeebbbeeba.", ".aaaaaaaaaaa."]], ["monocle", 13, 10, [".yyyy.", "y....y", "y....y", "y....y", "y....y", ".yyyy.", "....y.", "....y."]],
    ["brows", 9, 9, ["ee.....ee", "..ee.ee.."]], ["moustache", 9, 19, [".DD.DD.", "DDDDDDD", "D.....D"]], ["blush", 8, 19, ["pp...pp"]], ["lids", 9, 11, [".bb...bb.", "bbbb.bbbb"]], ["pipe", 13, 19, ["DD..", ".DDD", "..DD"]]
  ],
  hold: [
    ["lantern", 17, 6, ["..eee..", ".e...e.", "..GGG..", ".Gyzy.G", ".GyzyG.", ".GyyyG.", "..GGG..", "...e...", "...e..."]], ["key", 18, 7, [".yyy.", ".y.y.", ".yyy.", "..y..", "..yy.", "..y..", "..yy.", "..y.."]], ["spanner", 18, 6, ["g...g", "gg.gg", ".ggg.", "..g..", "..g..", "..G..", "..G..", "..G..", "..G.."]], ["fish", 17, 9, [".bb..b.", "bbbbbb.", "ebbbbb.", ".BB..b."]], ["balloon", 17, 2, [".rrr..", "rqrrr.", "rqrrr.", "rrrrr.", ".rrr..", "..R...", "..w...", "...w..", "...w..", "..w...", "..w...", "...w..", "...w.."]],
    ["cone", 17, 6, [".pppp.", "pppppp", "pwpppp", "oooooo", ".OoOo.", ".oOoO.", "..oO..", "..Oo..", "...O.."]], ["mug", 17, 8, ["..W..", ".W...", "wwww.", "rrrrw", "rrrr.w", "rrrrw", "RRRR."]], ["letter", 16, 9, ["wwwwwww", "wWwwwWw", "wwWwWww", "wwwrwww", "wwwwwww"]], ["brush", 18, 5, [".rr..", ".rrr.", ".rrr.", ".ggg.", "..t..", "..t..", "..t..", "..t..", "..t..", "..t.."]], ["lens", 17, 5, [".GGGG.", "GbbwbG", "GbwbbG", "GbbbbG", ".GGGG.", "...D..", "...D..", "...D..", "...D.."]],
    ["banana", 17, 7, ["D....", "yy...", "yyy..", ".yyy.", ".Yyyy", "..YYy"]], ["torch", 18, 4, ["..y..", ".yy..", ".yzy.", "yyzyy", ".rzr.", ".DDD.", "..T..", "..T..", "..T..", "..T..", "..T.."]], ["daisy", 18, 5, [".w.w.", "wwyww", ".wyw.", "w.l.w", "..l..", ".ll..", "..ll.", "..l..", "..l..", "..l.."]], ["fork", 18, 5, ["W.W.W", "W.W.W", "WWWWW", "..W..", "..W..", "..W..", "..W..", "..W..", "..W..", "..W.."]], ["lolly", 17, 4, [".rrrr.", "rwwwwr", "rwrrwr", "rwrwwr", "rrrrr.", "..w...", "..w...", "..w...", "..w...", "..w...", "..w..."]], ["bell", 17, 8, ["..e..", ".yyy.", ".zyy.", "zyyyY", "yyyyY", "..Y.."]]
  ]
};
const PEARL = ["..www..", ".wwwpp.", "wwwwwpP", "wwwwppP", "wwwppPv", ".wppPv.", "..PPv.."].map(r => r.replace(/P/g, "k").replace(/p/g, "j").replace(/v/g, "i"));
const PEARLS = { w: C.white, j: "#ffe3df", k: "#e8c3d6", i: "#b59ac9" };

/* ---------- the crab ---------- */
const BODY = ["..........ww...ww.......", ".........weew.weew......", ".........weew.weew......", "..........ww...ww.......", "..........b.....b.c..c..", "..........b.....b.cc.cc.", ".........bbbbbbb..cc.cc.", "........bhhbbbbbb.ccccc.", "........bhbbbbbbb.ccccc.", "..c.c...bpbbbbbpbb.dcd..", "..cccc..bbbbbbbbbbbbd...", "..dccbbbbbbbbbbbbb......", "...dd..BbbbbbbbbB.b.....", "......b.BBBBBBB..b.b....", ".....b.b.b.b.b.b...b....", "....b..b.b.b..b.b.b....."];
/** The other half of a step: the legs change places. */
const STEP = ["......b.BBBBBBB.b.b.....", "......b..b.b.b.b...b....", ".....b..b.b.b..b..b.b..."];
const MOUTHS = [["m.m", ".m."], ["mm.", ""], ["m", "m"], ["mmm", ""], [".m.", "m.m"], ["mmm", ".t."]];
/** One layer on top of another, with a dark line where they meet. */
export function over(p, f, line) { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (!f.at(x, y) && p.at(x, y) && (f.at(x - 1, y) || f.at(x + 1, y) || f.at(x, y - 1) || f.at(x, y + 1))) p.px(x, y, line); return p.stamp(f, 0, 0); }
const made = new Map();
/** A hermit crab, 24 by 28. The same id always looks the same. pearl (or scarf, its old name): still known after 48 hours. hop 1: half a step. */
export function crab(id, { pearl = false, scarf = false, blink = false, hop = 0, plain = false } = {}) {
  const known = pearl || scarf, key = `${id}|${known}|${blink}|${hop}|${plain}`; if (made.has(key)) return made.get(key);
  const { h, kind, tint, skin } = homeOf(id), home = HOMES[kind], r = R[skin], up = hop ? 1 : 0, m = { b: r[1], B: r[2], h: r[0], p: r === R.rose ? C.white : r === R.coral || r === R.amber ? "#ffd0b0" : C.rosel, c: r[1], d: r[2], w: C.white, e: C.ink, m: r[3], t: C.rosel };
  const p = new Pix(W, H), put = ([, x, y, rows], q = p) => q.rows(x, y - up, rows, { ...M, b: rows === WEAR.face[8][3] ? r[1] : M.b }), n = (h >>> 14) % 10;
  home.draw(p, R[tint]); if (up) { p.d.splice(0, W); p.d.push(...new Array(W).fill(null)); }
  if (!plain && home.roof && n < 6) { const hat = WEAR.hat[(h >>> 17) % WEAR.hat.length]; put([0, home.roof[0] + hat[1], home.roof[1] + hat[2] + 1, hat[3]]); }
  const f = new Pix(W, H); if (known) f.rows(17, 7 - up, PEARL, PEARLS); else if (!plain && n > 3) put(WEAR.hold[(h >>> 21) % WEAR.hold.length], f);
  f.rows(0, 11 - up, (blink ? BODY.map((l, i) => i > 3 ? l : l.replace(/[we]/g, i === 2 ? "m" : "b")) : BODY).slice(0, up ? 13 : 16), m); if (up) f.rows(0, 23, STEP, m).rows(8, 22, ["bbbbbbbbb"], m);
  const mouth = MOUTHS[(h >>> 25) % MOUTHS.length], face = !plain && (n % 3 === 0) && WEAR.face[(h >>> 23) % WEAR.face.length]; f.rows(12 - Math.floor(mouth[0].length / 2), 20 - up, mouth, m); if (face && !(blink && /glasses|monocle|lids|mask/.test(face[0]))) put(face, f);
  over(p, f, r[3]).outline(C.ink); if (known) p.px(17, 6 - up, C.white).px(16, 6 - up, C.lanternl).px(18, 6 - up, C.lanternl).px(17, 5 - up, C.lanternl).px(17, 7 - up, C.lanternl); made.set(key, p); return p;
}
/**
 * An empty shell on the sand: a command that nobody has learned yet. stage 0: empty, 1: somebody is in there, 2: here they come.
 * With an id it is the home of that crab, still without its colours.
 */
export function shell(stage = 0, id = null) {
  const key = `shell${stage}|${id}`; if (made.has(key)) return made.get(key); const { kind, skin } = id === null ? { kind: "turbo", skin: "coral" } : homeOf(id), s = R[skin], p = new Pix(W, H), q = new Pix(W, H); HOMES[kind].draw(q, R.foam); q.tone((c, x, y) => mix(c, ramp(["#f3ead6", "#cfc4b4", "#9a93a0"], (y - 6) / 18, x, y, 0.3), 0.72));
  p.stamp(q, 2, 5); p.ell(15, 22, 5, 4.4, "#8b8294").ell(15.4, 22.2, 4, 3.6, C.nightd); const eye = (x, y) => p.rows(x, y, [".ww.", "weew", "weew", ".ww."], M);
  if (stage === 1) p.rect(13, 21, 2, 2, C.white).rect(17, 21, 2, 2, C.white).px(14, 22, C.ink).px(18, 22, C.ink);
  if (stage > 1) { const f = new Pix(W, H); f.rect(11, 21, 9, 5, s[1]).rect(11, 25, 9, 1, s[2]).rect(12, 19, 1, 3, s[1]).rect(18, 19, 1, 3, s[1]).rows(6, 18, ["r..r", "rr.r", "rrrr", ".rrr", "..rr"], { r: s[1] }).rows(20, 18, ["r.r", "r.r", "rrr", "rr.", "r.."], { r: s[1] }).rect(14, 23, 3, 1, s[3]); over(p, f, s[3]); eye(10, 15); eye(16, 15); }
  made.set(key, p.outline(C.ink)); return p;
}

/* ---------- Buck ---------- */
const DOLLAR = ["....$$....", "..$$$$$$..", ".$$$$$$$$.", "$$$....$$$", "$$$.......", ".$$$$$$...", "..$$$$$$$.", ".......$$$", "$$$....$$$", ".$$$$$$$$.", "..$$$$$$..", "....$$....", "....$$....", ".....$...."];
const CLAW = ["..cc...c.", ".hcc..ccc", ".hcc..ccc", "hccc.cccd", "hcccccccd", "hcccccccd", ".ccccccd.", "..cccdd.."], REST = ["..cccc...", ".hccccc..", "hcccccccd", "hcccccccd", "hccc.cccd", ".cc...ccd", ".cc...cd.", "..c...d.."];
/**
 * Buck, 42 by 40, with the $ painted on by hand. mood: idle, talk, happy, think, sleep, ouch. wing (or claw) 1: a claw raised.
 * night: a light outline, for dark backgrounds. carry: the name of a thing from WEAR.hold, or "pearl". Buck carries one thing at a time.
 */
export function buck(o = {}) {
  const { mood = "idle", wing = 0, claw = wing, blink = false, night = false, carry = null } = typeof o === "string" ? { mood: o } : o, key = `buck${mood}${claw}${blink}${night}${carry}`; if (made.has(key)) return made.get(key);
  const p = new Pix(42, 40), r = R.coral, low = mood === "ouch" ? 3 : mood === "sleep" ? 2 : 0, skin = lit(r.slice(0, 3), 0.5), m = { c: r[1], d: r[2], h: r[0], m: r[3], w: C.white, e: C.ink, t: C.rosel, $: "#1f5fae" };
  // The shell: a big whorl with its opening, and a small whorl on top.
  p.ell(15, 17.5, 13, 12.5, lit([C.sandl, C.sandl, C.sand, C.sandd, C.sanddd], 0.7)).ell(24.5, 24, 8, 8.6, C.sandd).ell(25, 24.5, 7, 7.6, "#4a3037"); for (let i = 0; i < 34; i++) { const a = -0.55 + i / 34 * 2.5; p.px(8.5 + Math.cos(a) * 6.2, 7.5 + Math.sin(a) * 5.9, C.sanddd); } p.ell(8, 7.5, 5, 4.6, lit([C.sandl, C.sand, C.sandd], 0.5)).rows(6, 6, [".ddd.", "d...d", "d.d.d", "..dd."], { d: C.sanddd });
  p.rows(4, 12, DOLLAR, m);
  const f = new Pix(42, 40), hand = up => new Pix(42, 40).line(...up, r[1], 3); f.line(19, 34, 15, 38, r[1], 1.6).line(23, 35, 21, 38, r[1], 1.6).line(28, 35, 30, 38, r[1], 1.6).line(32, 33, 36, 38, r[1], 1.6).ell(24.5, 29, 9.5, 7, skin);
  const up = !!claw || mood === "happy" || !!carry, ey = 17 + low; f.rect(19, ey + 3, 2, 8, r[1]).rect(28, ey + 3, 2, 8, r[1]).rect(19, ey + 3, 1, 8, r[0]).rect(28, ey + 3, 1, 8, r[0]);
  for (const x of [20, 29]) { const shut = blink || /sleep|happy|ouch/.test(mood), X = x - 2; f.ell(x - 0.5, ey, 3.9, 3.9, shut ? skin : C.white);
    if (mood === "happy") f.rows(X, ey - 1, [".ee.", "e..e"], m); else if (mood === "ouch") f.rows(X, ey - 1, x < 25 ? ["ee..", "..ee", "ee.."] : ["..ee", "ee..", "..ee"], m); else if (shut) f.rows(X, ey + 1, ["eeee"], m); else { const [dx, dy] = mood === "think" ? [0, -2] : [1, 0]; f.rect(X + dx, ey - 1 + dy, 3, 4, C.ink).px(X + dx, ey - 1 + dy, C.white); } }
  f.rows(22, 29, mood === "talk" || mood === "happy" ? ["mmmmm", "mtttm", ".mmm."] : mood === "think" ? ["", ".mmm"] : mood === "ouch" ? [".m.m.", "m.m.m"] : mood === "sleep" ? ["", ".mm."] : ["m...m", ".mmm."], m).rect(18, 30, 2, 1, C.rosel).rect(29, 30, 2, 1, C.rosel);
  over(p, f, r[3]);
  if (mood === "think") over(p, hand([15, 33, 19, 35]).rows(17, 31, CLAW, m), r[3]); else over(p, mood === "happy" ? hand([16, 31, 10, 31]).rows(3, 25, CLAW, m) : hand([16, 32, 12, 33]).rows(5, 30, REST, m), r[3]);
  if (carry) { const T = WEAR.hold.find(x => x[0] === carry); if (T || carry === "pearl") p.rows((T ? T[1] : 17) + 16, (T ? T[2] : 7) - (T ? 1 : 0), T ? T[3] : PEARL, T ? M : PEARLS); }
  over(p, up ? hand([33, 30, 36, 24]).rows(32, 14, CLAW, m) : hand([33, 31, 36, 32]).rows(32, 30, REST, m), r[3]);
  if (mood === "sleep") p.rows(33, 1, ["bbbbb", "...b.", "..b..", ".b...", "bbbbb"], { b: C.skyl }).rows(28, 8, ["bbb", ".b.", "bbb"], { b: C.sky }); if (mood === "ouch") p.rows(34, 7, [".y.", "yyy", ".y."], M).rows(23, 4, [".y.", "yyy", ".y."], M);
  made.set(key, p.outline(night ? C.n5 : C.ink)); return p;
}
