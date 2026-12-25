/**
 * Runs one mission: prepares the machine, watches every line, decides when a step is done.
 * Knows nothing about the screen, so the tests can play every mission from start to end.
 */
import { Bench } from "../sim/headless.js";
import { NOTHING, Probe, keep, sit, snapshot } from "./checks.js";
import { UAC, closeTo } from "./close.js";
import { HOME, PLAYER } from "./config.js";
import { FINAL, Usual, moved, stock, tell } from "./harm.js";
import { Kit } from "./kit.js";

/** A machine with the scene set and the first `done` steps already carried out. shell: what the next shell takes over. seat: the same as a copy, see checks.js. watch(sys, step): called at the start, after every line, and at the end of every step. */
export async function prepare(mission, done = 0, watch = null) {
  let on = false, at = 0; const b = await Bench.fresh({ after: () => { if (on) watch(b.sys, at); } }); await mission.setup?.(new Kit(b)); Object.assign(b.con, { jobs: [], history: [] });
  await b.login(); if (watch) { on = true; watch(b.sys, 0); } for (at = 0; at < done; at++) { await b.run(...[mission.steps[at].fix].flat()); watch?.(b.sys, at); }
  return { sys: b.sys, shell: b.sh.save(), seat: keep(b.sh), jobs: b.con.jobs, history: b.con.history };
}

const USUAL = new WeakMap();
/** What the model answers of a mission change along the way. Worked out once, and only when something broke. */
export function usual(mission) {
  if (!USUAL.has(mission)) USUAL.set(mission, (async () => { let u = null; await prepare(mission, mission.steps.length, (sys, i) => { const x = stock(sys); if (u) u.see(x, i); else u = new Usual(x); }); return u; })());
  return USUAL.get(mission);
}

/** Tries the known answers of a step on a copy of a machine. "shown": one still works, and it is about what gets printed. "done": it is about what gets changed. null: none works there. */
async function rehearse(step, sys, seat, base) {
  for (const fix of [step.fix, ...step.alt ?? []]) try {
    const b = await sit(sys, seat), r = await b.run(...[fix].flat()); if (await step.check(new Probe(b.sys, r, base, { sys, seat }))) return await step.check(new Probe(b.sys, { ...r, out: "", err: "", objs: [] }, base)) ? "done" : "shown";
  } catch { /* not this one, then */ } return null;
}
const quiet = async (step, p) => { try { return !!await step.check(p); } catch { return false; } };   // asked too early, a check may stumble
const REWIND = /\bRewind\b/, LOOKS = new WeakMap();
/** A fresh login. */
const SEAT = { cwd: HOME, user: PLAYER, con: { jobs: [] } };
/** Is step i about looking at something? Then the folder to look from, otherwise null. Tried once, on the machine that the model answers leave behind. */
function lookout(mission, i) {
  if (!LOOKS.has(mission)) LOOKS.set(mission, []); const L = LOOKS.get(mission);
  return L[i] ??= prepare(mission, mission.boss ? 0 : i).then(async p => await rehearse(mission.steps[i], p.sys, p.seat, snapshot(p.sys)) === "shown" ? p.shell.cwd : null);
}

export class MissionRun {
  /** hooks: pass(index, step, gone), near(text, harm), win(). The wounds of a boss can be closed in any order. gone: nothing was left to look at, so the step counts. */
  constructor(mission, hooks = {}) { this.m = mission; this.hooks = hooks; this.done = mission.steps.map(() => false); this.i = 0; this.tries = 0; this.near = null; this.busy = Promise.resolve(); }
  get step() { return this.m.steps[this.i] ?? null; }
  get won() { return this.done.every(Boolean); }
  /** done: how many steps, or for each of them whether it is finished. Gives what a desk needs to carry on from there. */
  async start(done = 0) {
    const L = Array.isArray(done) ? done : this.m.steps.map((_, i) => i < done), n = L.lastIndexOf(true) + 1, inOrder = L.slice(0, n).every(Boolean);
    const p = await prepare(inOrder ? this.m : { ...this.m, steps: this.m.steps.filter((_, i) => L[i]) }, inOrder ? n : L.filter(Boolean).length);
    this.done = L.slice(); this.i = this.next(); this.sys = p.sys; await this.begin({ ...SEAT, cwd: p.shell.cwd }); this.prev = { sys: p.sys.clone(), seat: p.seat }; return p;
  }
  next() { const i = this.done.indexOf(false); return i < 0 ? this.done.length : i; }
  probe(rec, prev = null) { return new Probe(this.sys, rec, this.base, prev); }
  /** A step begins. sh: the shell that the player sits in. What is true already, nobody has to be told. */
  async begin(sh = SEAT) { this.base = snapshot(this.sys); this.tries = 0; this.near = null; this.had = stock(this.sys); this.hurt = new Set(); this.met = {}; this.told = false; this.cwd = sh.cwd; this.nears = await this.remarks(this.probe({ ...NOTHING, sh })); this.before = await this.later(sh); }
  /** What broke since this step began, as { kind: [name, …] }. A mission or a step can name what may go as well: free. i: the step, or null when they can fall in any order. */
  async harm(p, i) {
    try {
      const now = stock(this.sys); if (!moved(this.had, now).length) return {}; const u = await usual(this.m), met = []; if (i !== null) for (const j of u.ahead(this.had, now, i)) if (await quiet(this.m.steps[j], p)) met.push(j);
      return u.harm(this.had, now, [this.m, ...this.m.steps].flatMap(x => x.free ?? []), i, met);
    } catch (e) { this.hooks.bug?.(e, this.step); return {}; }   // a mistake in here must never hold a player back
  }
  /** step.gone: the number of a later step that takes away what this one asks about. Whoever got that far has found it. */
  async moot(i, p) { const n = this.m.steps[i].gone; return !!n && (this.m.boss ? this.done[n - 1] : await quiet(this.m.steps[n - 1], p)); }
  /** Later steps whose goal is reached by now, no matter which folder you are in. */
  async later(sh = {}) { const S = new Set(), p = this.probe({ ...NOTHING, sh: Object.create(sh, { cwd: { value: this.cwd } }) }); if (!this.m.boss) for (let j = this.i + 1; j < this.m.steps.length; j++) if (await quiet(this.m.steps[j], p)) S.add(j); return S; }
  /** Nobody should look for something that is not there any more. True if an open step asks for just that. */
  async lost(sh) {
    const seat = keep(sh); for (const [i, s] of this.m.steps.entries()) if (this.m.boss ? !this.done[i] && !s.gone : i === this.i) { const cwd = await lookout(this.m, i); if (cwd !== null && !await rehearse(s, this.sys, { ...seat, cwd }, this.base)) return true; } return false;
  }
  /** Is the goal met? Also by an earlier line that only had to wait until the damage was undone. */
  async meets(i, p) { const s = this.m.steps[i], r = this.met[i]; return await this.ok(s, p) || (!!r && r.rec !== p.rec && await this.ok(s, this.probe(r.rec, r.prev))); }
  /** Called after every line, and with null after every restart. One at a time, in order. */
  async after(rec, sys) { this.busy = this.busy.then(() => this.look(rec, sys)).then(() => { if (!this.won) this.prev = { sys: this.sys.clone(), seat: keep(rec?.top ?? rec?.sh) }; }); return this.busy; }
  async look(rec, sys) {
    if (this.won) return; if (sys) this.sys = sys; let p = this.probe(rec, this.prev), hit = false, held = false; const H = await this.harm(p, this.m.boss ? null : this.i), hurt = Object.keys(H).length > 0;
    if (this.m.boss) {
      for (const [i, s] of this.m.steps.entries()) if (!this.done[i] && await this.meets(i, p)) { if (hurt) { held = true; this.met[i] ??= { rec: p.rec, prev: this.prev }; continue; } this.done[i] = hit = true; this.hooks.pass?.(i, s, false); }
      for (const [i, s] of this.m.steps.entries()) if (!this.done[i] && await this.moot(i, p)) { this.done[i] = hit = true; this.hooks.pass?.(i, s, true); } this.i = this.next();
    } else for (let gone = false; this.step && (await this.meets(this.i, p) || (gone = await this.moot(this.i, p))); gone = false) {
      const s = this.step, i = this.i; if (hurt) { held = true; this.met[i] ??= { rec: p.rec, prev: this.prev }; break; } this.done[i] = hit = true; this.i = this.next(); this.hooks.pass?.(i, s, gone);
      p = this.probe({ ...NOTHING, sh: rec?.sh, top: rec?.top });   // one line may finish several steps, but a step about what is printed needs its own
    }
    const sh = rec?.top ?? rec?.sh; if (hit) { if (this.won) this.hooks.win?.(); else await this.begin(sh); return; }
    const last = this.hurt; this.hurt = new Set(FINAL.flatMap(k => (H[k] ?? []).map(x => `${k} ${x}`))); if (held) { this.tries++; this.near = tell(H, true); this.hooks.near?.(this.near, true); return; }
    if (rec ? !rec.line.trim() : !p.booted) return; this.tries++;
    // On a boss, several steps may have something to say. The one that says something new is talking about this line.
    const was = this.nears, now = this.nears = await this.remarks(p), fresh = [...now].find(([i, t]) => was.get(i) !== t)?.[1] ?? null; let own = fresh ?? [...now.values()][0] ?? null; if (!rec) { this.near = own; if (own) this.hooks.near?.(own, false); return; }
    const any = !this.m.boss && this.step ? closeTo(this.step, p, this.cwd) : null; if (any === UAC) own = any;
    const harm = !fresh && own !== UAC && [...this.hurt].some(x => !last.has(x)), blind = !harm && !REWIND.test(own ?? "") && own !== UAC && !(own && this.told) && await this.lost(sh); if (blind && this.m.boss) this.told = true;
    const early = !harm && !blind && !own ? [...await this.later(sh)].find(j => !this.before.has(j)) : undefined; if (early !== undefined) this.before.add(early);   // told once is enough
    this.near = harm ? tell(H, false) : early !== undefined ? `You are ahead of me. That was step ${early + 1}, and step ${this.i + 1} is still open.` : blind ? this.m.boss ? "Something that you still have to show is gone now. Rewind brings it back." : "What this step wants to see is gone now. Rewind brings it back." : own ?? any; this.hooks.near?.(this.near, harm || REWIND.test(this.near ?? ""));
  }
  /** What the open steps say about this moment: number of the step -> sentence. */
  async remarks(p) { const M = new Map(); for (const [i, s] of this.m.steps.entries()) if (s.near && (this.m.boss ? !this.done[i] : i === this.i)) { const t = await Promise.resolve(p).then(s.near).catch(() => null); if (t) M.set(i, t); } return M; }
  async ok(step, p) { try { return !!await step.check(p); } catch (e) { this.hooks.bug?.(e, step); return false; } }
}

/** Build a step. hints: [a question, which command, which parameter]. fix: what a pro would type. o: { alt, near, free, gone, loose }. */
export const step = (goal, hints, fix, why, check, o = {}) => ({ goal, hints, fix, why, check, ...o });
