/** Spaced recall. An answer is right when it does to the machine what the reference answer does, or shows the same things, and breaks nothing else. */
import { isNum } from "../sim/core/objects.js";
import { changed, facts } from "../sim/digest.js";
import { Bench } from "../sim/headless.js";
import { canon } from "./alike.js";
import { Probe, keep, sit, snapshot } from "./checks.js";
import { closeTo, sameWords } from "./close.js";
import { moved, stock, tell } from "./harm.js";
import { Kit } from "./kit.js";
import { usual } from "./run.js";

export { GAPS, ROUND, due, hatch, schedule } from "./again.js";

/** The machine that a question is asked on. */
export async function machineFor(egg) { const b = await Bench.fresh(); await egg.setup?.(new Kit(b)); return b.sys; }

const low = s => String(s ?? "").toLowerCase(), kind = v => isNum(v) ? "number" : typeof v === "string" ? "text" : "", body = t => t.trim().replace(/\s+/g, " ").replace(/"([^"$`]*)"/g, "'$1'");
/** What a window knows, as facts: where it stands, its variables, functions, aliases and environment. */
function mind(sh) {
  const s = sh.save(), M = new Map([["place", low(s.cwd)], ["machine", sh.host], ["user", low(s.user)]]);
  for (const [k, v] of s.scope.vars) M.set(`variable ${k}`, `${kind(v.value)} ${canon(v.value)}`); for (const [k, f] of s.scope.funcs) M.set(`function ${k}`, body(f.sb.text ?? "")); for (const [k, a] of s.scope.aliases) M.set(`alias ${k}`, low(sh.resolve(a.to)?.def?.name ?? a.to));
  for (const [k, v] of s.env.entries()) M.set(`env ${low(k)}`, v); for (const m of s.modules) M.set(`module ${low(m)}`, ""); return M;
}
const JOB = new WeakMap(), job = egg => JOB.get(egg) ?? JOB.set(egg, { setup: egg.setup, steps: [{ fix: egg.fix }] }).get(egg);

/** One question while it is open. It remembers the way so far, so a wrong try does not spoil the right one after it. */
export class Quiz {
  /** before: the machine as it was when the question was asked. */
  constructor(egg, before) { this.egg = egg; this.start = before; this.past = [before]; this.seat = null; this.met = false; this.refs = new Map(); this.had = stock(before); }
  /** Judge the last command. good: that counts. oops: a sentence about something that broke on the way, or null. near: how close a wrong try was, or null. */
  async after(rec, sys) {
    const p = new Probe(sys, rec, snapshot(this.start), { sys: this.past.at(-1), seat: this.seat }), now = stock(sys), met = this.met || await this.matches(p), H = moved(this.had, now).length ? (await usual(job(this.egg))).harm(this.had, now, this.egg.free ?? [], met ? 0 : null) : {}, hurt = Object.keys(H).length > 0;
    this.met = met && hurt;   // it counts as soon as the damage is undone
    this.past.push(sys.clone()); if (this.past.length > 4) this.past.splice(1, 1); this.seat = keep(p.sh); return { good: met && !hurt, oops: hurt ? tell(H, met, "A fresh machine brings") : null, near: met || hurt ? null : closeTo(this.egg, p) };
  }
  /** The reference answer, given in a new window on a copy of this machine: { rec, was, goal, from, to }, the facts before and after, of the machine and of the window. */
  async ref(sys) {
    if (!this.refs.has(sys)) { const b = await sit(sys), was = facts(b.sys), from = mind(b.sh), rec = await b.run(...[this.egg.fix].flat()); this.refs.set(sys, { rec, was, goal: facts(b.sys), from, to: mind(rec.top) }); if (this.refs.size > 6) this.refs.delete([...this.refs.keys()][1]); }
    return this.refs.get(sys);
  }
  async matches(p) {
    if (this.egg.same) try { return !!await this.egg.same(p); } catch { return false; }
    const { rec, was, goal, from, to } = await this.ref(this.start), now = facts(p.sys);
    if (!changed(was, goal).length) {
      const quiet = [...facts(this.past.at(-1))].every(([k, v]) => now.get(k) === v);   // whoever only looks changes nothing
      if (rec.objs.length || rec.out.trim()) return quiet && await p.like(this.egg.fix) && (!p.err || !!p.want.err);   // a question about what is shown
      const D = changed(from, to), mine = p.sh ? mind(p.sh) : new Map(); return quiet && (D.length ? D.every(k => mine.get(k) === to.get(k))   // about this window: a variable, a folder, an alias
        : !p.err && typeof this.egg.fix === "string" && sameWords(p.line, this.egg.fix, p.sh));   // nothing to see afterwards, like a service that was started again
    }
    for (const sys of new Set([this.start, ...this.past])) {   // about what is done: seen from the start, or from a later point
      const { was, goal } = await this.ref(sys), D = changed(was, goal); if (D.length && D.every(k => now.get(k) === goal.get(k)) && [...goal].every(([k, v]) => !k.startsWith("process ") || +(now.get(k) ?? 0) >= +v)) return true;
    } return false;
  }
}
/** Play typed answers on a copy. Used by the tests. */
export async function attempt(egg, feed) { const before = await machineFor(egg), b = await sit(before), quiz = new Quiz(egg, before); let good = false; b.con.hooks.after = async r => { good = (await quiz.after(r, b.sys)).good; }; await b.run(...[feed].flat()); return good; }
