/** The living pictures: the island on the home screen, the arena of a monster, and the sky behind the big messages. Drawn on small canvases, a few times a second. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { boss as bossPix } from "../art/bosses.js";
import { buck, crab } from "../art/crabs.js";
import { HUT_H, PITCH, POINTS, SAND, SHORE, WATER, arenaPix, beachPix, edge, horizon, hutPix, lightsOf, palmsPix, postPix, rainPix, shorePix, skyPix } from "../art/island.js";
import { C, Pix, canvasOf, hash, mix, rnd } from "../art/pix.js";
import { beside } from "./fit.js";
import { snap, useDpr } from "./Sprite.jsx";

/** Somebody asked for less motion, in the settings of the game. */
const calm = () => document.documentElement.dataset.motion === "less";
/** Calls draw(ctx, t) about `fps` times a second, as long as somebody can see it: not in a hidden tab, not when it is scrolled away. still = one picture only. */
export function useLoop(ref, draw, { fps = 12, still = false } = {}) {
  const f = useRef(draw); f.current = draw;
  useEffect(() => {
    const cv = ref.current, g = cv?.getContext("2d"); if (!g) return; let timer = 0, seen = true; const once = () => f.current(g, performance.now() / 1000), stop = () => { clearInterval(timer); timer = 0; };
    const go = () => { const run = seen && !document.hidden && !still; if (!run) stop(); else if (!timer) timer = setInterval(() => calm() || once(), 1000 / fps); }; once(); go();
    const eye = typeof IntersectionObserver === "function" ? new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; go(); }) : null; eye?.observe(cv); document.addEventListener("visibilitychange", go); return () => { stop(); eye?.disconnect(); document.removeEventListener("visibilitychange", go); };
  }, [ref, fps, still]);
  // Whatever React changed has to be in the picture at once, moving or not.
  useLayoutEffect(() => { const g = ref.current?.getContext("2d"); if (g) f.current(g, performance.now() / 1000); });
}
/** Width of an element, in CSS px. */
export function useWidth(ref) { const [w, set] = useState(0); useLayoutEffect(() => { const m = () => set(ref.current?.clientWidth ?? 0); m(); const o = new ResizeObserver(m); o.observe(ref.current); return () => o.disconnect(); }, [ref]); return w; }
function useHeight() { const [h, set] = useState(() => window.innerHeight); useEffect(() => { const f = () => set(window.innerHeight); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []); return h; }

/* ---------- small moving things ---------- */
const dot = (g, x, y, w, h, c, a = 1) => { g.globalAlpha = a; g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); g.globalAlpha = 1; };
/** Short strokes of light that come and go on the water. */
function glints(g, w, y, h, t, c, n) { for (let i = 0; i < n; i++) { const a = Math.sin(t * (0.5 + rnd(i, 95)) + i * 2.1); if (a > 0.2) dot(g, (rnd(i, 91) * w + t * (0.6 + rnd(i, 92) * 1.6)) % w, y + rnd(i, 93) * h, 2 + Math.floor(rnd(i, 94) * 4), 1, c, 0.25 + a * 0.45); } }
/** Every lit window and every lantern stands in the water a second time, in pieces. */
function mirrors(g, lights, y, t) { for (const [x, c] of lights) for (let r = 0; r < 6; r++) dot(g, x + Math.sin(t * 1.4 + r * 1.9 + x) * 1.3 - (r % 2), y + 1 + r * 2, 2 + r % 3, 1, c, 0.62 * (1 - r / 7)); }
/** Lights that drift about in the warm air. */
function flies(g, w, y, h, t, n, clear = 0, mid = w / 2) { for (let i = 0; i < n; i++) { const a = Math.sin(t * (0.6 + rnd(i, 96) * 0.5) + i * 1.7), x = rnd(i, 97) * w + Math.sin(t * 0.31 + i) * 9; if (a <= 0 || (clear && Math.abs(x - mid) < clear)) continue; const v = y + rnd(i, 98) * h + Math.sin(t * 0.47 + i * 2.3) * 5; dot(g, x, v, 1, 1, C.lanternl, a); if (a > 0.7) { dot(g, x - 1, v, 3, 1, C.lantern, 0.3); dot(g, x, v - 1, 1, 3, C.lantern, 0.3); } } }
/** Smoke, a turning rotor, a lamp on a mast, the beam of the lighthouse. Only where somebody has power. */
function works(g, key, x, y, t, live, still) {
  const q = POINTS[key]; if (!q) return; const { smoke, rotor, blink, beam } = q;
  if (rotor) { const [cx, cy, r] = rotor, a = live && !still ? t * 0.9 : 0.5; for (let k = 0; k < 4; k++) for (let i = 1; i <= r; i++) { const v = a + k * Math.PI / 2 + i * 0.05, wide = i > 2 ? 2 : 1; dot(g, x + cx + Math.cos(v) * i, y + cy + Math.sin(v) * i, wide, wide, live ? (k % 2 ? C.lagoonl : C.foam) : "#35566a"); } dot(g, x + cx - 1, y + cy - 1, 3, 3, live ? C.lantern : "#35566a"); }
  if (!live) return;
  if (smoke && !still) for (let k = 0; k < 5; k++) { const a = (t * 0.22 + k / 5) % 1, r = 1 + Math.floor(a * 4); dot(g, x + smoke[0] + a * 11 + Math.sin(t * 0.8 + k * 2) * 1.5, y + smoke[1] - a * 24, r, r, C.foamdd, 0.42 * (1 - a)); }
  if (blink && (still || t % 2.6 < 1.3)) dot(g, x + blink[0], y + blink[1], 2, 2, "#ffd0c4");
  if (beam) { const c = still ? 0.8 : Math.cos(t * 0.42), far = Math.abs(c) * 74, d = Math.sign(c); for (let i = 5; i < far; i += 2) { const h = 2 + i * 0.13; dot(g, x + beam[0] + d * i, y + beam[1] - h / 2, 2, Math.round(h), C.lanternl, 0.26 * (1 - i / far) * Math.abs(c)); } }
}

/** A crab that lives on the beach and goes for walks. */
class Walker {
  constructor(id, w) { const h = hash(id) % 9973, s = rnd(h, 11, 3); this.id = id; this.x = 4 + rnd(h, 23, 5) * (w - 32); this.y = s; this.dir = s > 0.5 ? 1 : -1; this.wait = s * 90; this.go = 0; }
  step(w) { if (this.wait > 0) { this.wait--; if (this.wait <= 0) { this.go = 16 + Math.random() * 50; this.dir = this.x < 24 ? 1 : this.x > w - 52 ? -1 : Math.random() > 0.5 ? 1 : -1; } return; } this.x += this.dir * 0.5; if (--this.go <= 0 || this.x < 2 || this.x > w - 26) { this.wait = 40 + Math.random() * 180; this.x = Math.max(2, Math.min(w - 26, this.x)); } }
  get pix() { return crab(this.id, { scarf: this.pearl, hop: this.go > 0 && this.wait <= 0 && Math.floor(this.go / 3) % 2 ? 1 : 0 }); }
}

/** The line of light around the hut that is meant. */
function ringOf(pix) { const g = new Pix(PITCH + 2, HUT_H + 2).stamp(pix, 1, 1), r = new Pix(PITCH + 2, HUT_H + 2); for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (!g.at(x, y) && (g.at(x - 1, y) || g.at(x + 1, y) || g.at(x, y - 1) || g.at(x, y + 1))) r.px(x, y, C.lantern); return r; }

/**
 * pods: [{ key, name, topic, lit: [bool], won }]. next: index of the hut with the next mission, where Buck waits.
 * birds: [[id, pearl]], the commands that already moved in. warm: 0..1, how much power the island has. onPick(i) when a hut is chosen.
 */
export function Island({ pods, next, birds, warm, picked, onPick, still = false, tall = 0.46, children }) {
  const box = useRef(null), cv = useRef(null), dpr = useDpr(), width = useWidth(box), vh = useHeight(), [hot, setHot] = useState(-1), tone = Math.round(Math.max(0, Math.min(1, warm)) * 16) / 16;
  // The biggest whole-pixel scale that shows every hut. In a narrow window it would get too small to enjoy: then the row is wider than the window, and pans.
  const row = pods.length * PITCH + 6, least = Math.max(1, Math.round(1.6 * dpr)), fit = Math.floor(beside(width, window.innerWidth) * dpr / row), pans = width > 0 && fit < least, s = (pans ? least : Math.max(1, fit)) / dpr, W = Math.max(1, pans ? row + 28 : Math.ceil(width / s)), H = Math.max(126, Math.min(176, Math.round(vh * tall * (pans ? 0.7 : 1) / s))), ground = H - SHORE, x0 = Math.round((W - pods.length * PITCH) / 2), top = ground - HUT_H + 6, sky = horizon(H);
  const L = useMemo(() => { if (!width) return null; const rain = rainPix(W, H, tone); return { back: canvasOf(skyPix(W, H, tone).stamp(rain, 0, 0)), flash: canvasOf(rain.tone(c => mix(c, "#ffe6c8", 0.4))), front: canvasOf(palmsPix(W, H, tone).stamp(shorePix(W, SHORE + 3, tone), 0, ground - 3)) }; }, [W, H, tone, width, ground]);
  const P = useMemo(() => pods.map(p => { const pix = hutPix(p.key, p); return { pix: canvasOf(pix), ring: canvasOf(ringOf(pix)), live: p.won || p.lit.some(Boolean) }; }), [pods]);
  const lamps = pods.length + 1, on = i => tone * lamps > i, lights = useMemo(() => [...pods.flatMap((p, i) => { const seen = new Set(); return lightsOf(p.key).flatMap(([x, , w], k) => { const at = x0 + i * PITCH + x + (w >> 1); return p.lit[k] && !seen.has(at) ? (seen.add(at), [[at, k % 3 ? C.lantern : C.lanternl]]) : []; }); }), ...Array.from({ length: lamps }, (_, i) => on(i) ? [[x0 + i * PITCH - 1, C.lanternl]] : []).flat()], [pods, x0, tone]);
  // Too many crabs hide the sea. A few dozen come out for a walk, the others mind the shells.
  const flock = useRef([]); useMemo(() => { if (!width) return; const had = new Map(flock.current.map(b => [b.id, b])), most = Math.round(W / 13), few = birds.length > most ? birds.filter((_, i) => Math.floor(i * most / birds.length) !== Math.floor((i - 1) * most / birds.length)) : birds; flock.current = few.map(([id, pearl]) => { const b = had.get(id) ?? new Walker(id, W); b.pearl = pearl; b.x = Math.min(b.x, W - 26); return b; }); }, [birds, W, width]);
  useLoop(cv, (g, t) => {
    if (!L) return; if (still) t = 3; g.imageSmoothingEnabled = false; g.drawImage(L.back, 0, 0); const q = t % 13; if (!still && (q < 0.17 || (q > 0.34 && q < 0.5))) { g.globalAlpha = 0.6; g.drawImage(L.flash, 0, 0); g.globalAlpha = 1; }
    glints(g, W, sky + 2, ground - sky - 6, t, tone > 0.5 ? "#ffc58a" : "#5d8fa6", Math.round(W / 9)); g.drawImage(L.front, 0, 0); glints(g, W, ground + WATER + 1, SAND - WATER - 5, t, C.lagoonl, Math.round(W / 8)); mirrors(g, lights, ground + WATER, t);
    for (let x = 0; x < W; x += 4) dot(g, x, ground + SAND - 1 + edge(x) + Math.sin(t * 0.7 + x / 23) * 1.4, 4, 1, C.foam, 0.4);
    pods.forEach((p, i) => { const x = x0 + i * PITCH; g.drawImage(P[i].pix, x, top); if (i === hot || i === picked) g.drawImage(P[i].ring, x - 1, top - 1); works(g, p.key, x, top, t, P[i].live, still); if (p.key === "storm" && i === next && (still || t % 2 < 1)) dot(g, x + POINTS.storm.siren[0] - 2, top + POINTS.storm.siren[1] - 2, 5, 4, "#ffb09a", 0.8); });
    for (let i = 0; i < lamps; i++) { const x = x0 + i * PITCH - 4; if (on(i)) { const a = 0.13 + (still ? 0 : Math.sin(t * 2.1 + i * 1.9) * 0.03); dot(g, x - 2, ground - 16, 11, 11, C.lantern, a); dot(g, x - 4, ground - 14, 15, 7, C.lantern, a); } g.drawImage(canvasOf(postPix(on(i))), x, ground - 15); }
    const items = flock.current.map(b => { if (!still && !calm()) b.step(W); const y = ground - 1 + b.y * 6; return { y: y + 28, d: () => g.drawImage(canvasOf(b.pix), Math.round(b.x), Math.round(y)) }; });
    if (next >= 0) items.push({ y: ground + 31, d: () => g.drawImage(canvasOf(buck({ mood: "idle", blink: !still && t % 5 < 0.15 })), x0 + next * PITCH - 1, ground - 9) });
    items.sort((a, b) => a.y - b.y).forEach(i => i.d()); if (!still) flies(g, W, ground - 46, 76, t, Math.round(tone * W / 15));
  }, { still, fps: 12 });
  const pan = useRef(null), eye = picked >= 0 ? picked : (pods.length - 1) / 2; useEffect(() => { if (pans) pan.current.scrollLeft = (x0 + (eye + 0.5) * PITCH) * s - width / 2; }, [pans, eye, x0, s, width]);
  const say = p => `${p.name}: ${p.topic}. ${p.lit.length ? `${p.lit.filter(Boolean).length} of ${p.lit.length} missions done` : "The last monster waits here"}${p.won ? ", monster beaten" : ""}`;
  return <div className="scene-island" ref={box}>{children}<div className="scene-pan" ref={pan}><div className="scene-view" style={{ width: pans ? W * s : "100%", height: H * s }}><canvas ref={cv} width={W} height={H} style={{ width: W * s, height: H * s }} aria-hidden="true" />{width > 0 && <div className={`scene-doors ${PITCH * s < 104 ? "tight" : ""}`} style={{ "--room": `${x0 * s}px` }}>{pods.map((p, i) => <button key={p.key} type="button" className={i === picked ? "on" : ""} style={{ left: (x0 + i * PITCH) * s, width: PITCH * s, top: (ground - 46) * s, height: (46 + SHORE) * s }} aria-pressed={i === picked} aria-label={say(p)} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(-1)} onFocus={() => setHot(i)} onBlur={() => setHot(-1)} onClick={() => onPick(i)}><span>{p.name}</span></button>)}</div>}</div></div></div>;
}

/** Rain across the arena. */
const rain = (g, w, h, t, n) => { for (let i = 0; i < n; i++) { const v = 60 + rnd(i, 101) * 50, y = (rnd(i, 102) * h + t * v) % h, x = ((rnd(i, 103) * w - t * v * 0.3) % w + w) % w; dot(g, x, y, 1, 3, "#8fb4d8", 0.35); } };
/** The monster. hit counts up with every hit; storm 0..1 brings more rain. The sea only moves when something happens: whoever types here does not need a second thing to look at. */
export function Arena({ boss, hit, down, storm = 0, still = false }) {
  const box = useRef(null), cv = useRef(null), dpr = useDpr(), width = useWidth(box), vh = useHeight(), s = snap(vh < 820 ? 2 : Math.max(2, Math.min(3, beside(width, box.current?.closest(".foe-side")?.offsetWidth ?? window.innerWidth) / 112)), dpr), W = Math.max(90, Math.ceil(width / s)), H = 72, since = useRef(-9), was = useRef(hit), [live, setLive] = useState(false);
  useEffect(() => { if (hit === was.current) return; was.current = hit; since.current = performance.now() / 1000; setLive(true); const t = setTimeout(() => setLive(false), 2600); return () => clearTimeout(t); }, [hit]); useEffect(() => { since.current = -9; }, [boss]);
  const back = useMemo(() => canvasOf(arenaPix(W, H)), [W]), white = useMemo(() => canvasOf(new Pix(72, 60).stamp(bossPix(boss, "hurt"), 0, 0, { tint: "#fff4dc" })), [boss]);
  useLoop(cv, (g, t) => {
    const a = t - since.current, hurt = a < 0.75, move = live && !still && !calm(), x = Math.round((W - 72) / 2) + (move && hurt ? Math.round(Math.sin(t * 60) * 2.4 * (1 - a / 0.75)) : 0), y = H - 63 + (down ? Math.min(3, Math.round(Math.max(0, a) * 4)) : move ? Math.round(Math.sin(t * 2.4)) : 0);
    g.imageSmoothingEnabled = false; g.drawImage(back, 0, 0); g.drawImage(move && a < 0.12 ? white : canvasOf(bossPix(boss, down ? "down" : hurt ? "hurt" : "idle")), x, y);
    // the nearest waves run in front of the monster
    const at = move ? t : 2; for (let i = -1; i < W / 3; i++) { const v = H - 4 + Math.round(Math.sin(i * 0.55 + at * 2.2) * 1.4 + Math.sin(i * 0.21 - at) * 1.2); dot(g, i * 3, v, 3, H - v, "#0f3047"); dot(g, i * 3, v, 3, 1, i % 4 ? "#2a7282" : "#9ad9d2"); }
    if (move && hurt) for (let i = 0; i < 14; i++) { const v = rnd(i, hit, 9) * 6.28, r = a * (30 + rnd(i, hit, 10) * 60); dot(g, x + 36 + Math.cos(v) * r, y + 28 + Math.sin(v) * r * 0.7, 2, 2, i % 3 ? C.lantern : C.white); } rain(g, W, H, at, Math.round(8 + storm * 90));
  }, { still: still || !live, fps: 20 });
  return <div className="arena-box" ref={box}><canvas ref={cv} width={W} height={H} style={{ width: W * s, height: H * s }} aria-hidden="true" /></div>;
}

const FLOAT = [".aaa.", "aabbb", "abbbb", ".bbb.", "..c.."];
let float = null; const paper = () => float ??= new Pix(5, 5).rows(0, 0, FLOAT, { a: C.lanternl, b: C.lantern, c: C.coral });
/**
 * The sky over the beach, behind the win and intro screens, with paper lanterns that climb up at both sides. strength: how many of them.
 * clear: width in CSS px of the column that holds text; it stays free of stars and lanterns. from: where that column starts, as a share of the height. shift: how far left of the middle it stands, in px, when there is room.
 */
export function Sky({ still = false, strength = 1, warm = 0, clear = 0, from = 0, shift = 0 }) {
  const box = useRef(null), cv = useRef(null), dpr = useDpr(), width = useWidth(box), vh = useHeight(), s = snap(3, dpr), W = Math.max(1, Math.ceil(width / s)), H = Math.max(1, Math.ceil(vh / s)), free = Math.ceil(clear / 2 / s), low = Math.round(from * H), mid = Math.max(Math.min(free, W / 2), W / 2 - shift / s), tone = Math.round(Math.max(0, Math.min(1, warm)) * 4) / 16, foot = 16, sea = Math.min(24, Math.round(H * 0.12));
  // The text on it is light, so the evening stays dark, however much power there is.
  const L = useMemo(() => width ? canvasOf(skyPix(W, H, tone, { clear: free, from: low, mid, sea, foot }).stamp(palmsPix(W, H, tone, { sea, foot }), 0, 0).stamp(beachPix(W, foot + 3, tone * 0.6), 0, H - foot - 3)) : null, [W, H, tone, width, free, low, mid, sea]);
  useLoop(cv, (g, t) => {
    if (!L) return; if (still) t = 40; g.imageSmoothingEnabled = false; g.drawImage(L, 0, 0); glints(g, W, H - foot - sea + 1, sea - 3, t, "#6fb7c4", Math.round(W / 9)); const n = Math.round(strength * Math.max(4, W / 34));
    for (let i = 0; i < n; i++) { const v = 2.2 + rnd(i, 111) * 2.6, up = H - foot - sea + 8, y = up - (rnd(i, 112) * up + t * v) % up, x = rnd(i, 113) * W + Math.sin(t * 0.24 + i * 2) * 5; if (y >= low && Math.abs(x - mid) < free + 4) continue; const a = Math.min(1, (up - y) / 18, y / 22); for (const [u, v, k] of [[-3, 0, 11], [-2, -2, 9], [0, -3, 5]]) dot(g, x + u, y + v, k, 5 - 2 * v, C.lantern, 0.07 * a); g.globalAlpha = Math.max(0, a); g.drawImage(canvasOf(paper()), Math.round(x), Math.round(y)); g.globalAlpha = 1; }
    if (!still) flies(g, W, H - foot - 40, 44, t, Math.round(strength * W / 24), free, mid);
  }, { still, fps: 12 });
  return <div className="scene-sky" ref={box} aria-hidden="true"><canvas ref={cv} width={W} height={H} style={{ width: W * s, height: H * s }} /></div>;
}
