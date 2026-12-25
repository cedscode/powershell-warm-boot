/**
 * The screening call: an interviewer reads out a one-liner. What does it do? Four answers, one is right.
 * After the answer the line really runs, on a spare machine. The lines themselves are in lines.js.
 */
import { Bench } from "../sim/headless.js";
import { CALL, rung } from "./again.js";
import { unlocked } from "./book.js";
import { Kit } from "./kit.js";
import { LINES } from "./lines.js";

export { LINES };
export const lineById = Object.fromEntries(LINES.map(l => [l.id, l]));
const ASK = { read: "What does this line do?", pick: "Which line do you type?" };

/** Lines that may be asked: every card they need is unlocked. In walking order, as [{ id, line, … }]. */
export function openCalls(p) { const had = unlocked(p); return LINES.filter(l => [l.need ?? []].flat().every(id => had.has(id))); }
/** Lines that want to be asked now: first those whose time has come, the longest waiting first, then the new ones. */
export function dueCalls(p, now = Date.now()) {
  const L = openCalls(p); return [...L.filter(l => p.calls[l.id]?.due <= now).sort((a, b) => p.calls[a.id].due - p.calls[b.id].due), ...L.filter(l => !p.calls[l.id])];
}
/** Lines that were right two days or more after the first time. */
export const knownCalls = p => LINES.filter(l => p.calls[l.id]?.known).length;
/** When the phone rings again, in ms from now. 0: now. null: there is nothing to ask yet. */
export const nextCall = (p, now = Date.now()) => { const L = openCalls(p).map(l => p.calls[l.id]?.due ?? now); return L.length ? Math.max(0, Math.min(...L) - now) : null; };
/** An answer. Right: it comes back after 2, 5, 12, 30, then 75 days. Wrong: tomorrow. Right ahead of its time is practice and moves nothing. */
export function answered(p, id, good, now = Date.now()) { const was = p.calls[id], next = rung(was, good, now); return next === was ? p : { ...p, calls: { ...p.calls, [id]: next } }; }

/** A list in another order. */
function shuffle(L, rnd) { const A = L.slice(); for (let i = A.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(rnd() * (i + 1))); [A[i], A[j]] = [A[j], A[i]]; } return A; }
/** One question, with its four answers shuffled. For "pick" the line itself is the answer, so `line` stays empty until the answer is given. */
function question(l, rnd) {
  const kind = l.kind === "pick" ? "pick" : "read", A = shuffle([{ text: l.right, no: null }, ...l.wrong.map((text, i) => ({ text, no: l.no?.[i] ?? null }))], rnd);
  return { id: l.id, kind, line: kind === "pick" ? null : l.line, ask: l.ask ?? ASK[kind], answers: A.map(a => a.text), right: A.findIndex(a => a.text === l.right), parts: l.parts ?? [], trap: l.trap ?? null, bash: l.bash ?? null, no: A.map(a => a.no), picked: null, good: null };
}

export class Call {
  /**
   * p: the progress. ids: these lines and no others, open or not (ids or the lines themselves). rnd: gives 0..1, so a test can fix the order of the answers.
   * Without ids: what is due, then what is new. When there is neither, it is practice with the lines that come back soonest.
   */
  constructor(p, { ids, size = CALL, now = Date.now(), rnd = Math.random } = {}) {
    const want = ids?.map(x => lineById[x?.id ?? x]).filter(Boolean), due = want ?? dueCalls(p, now), L = due.length || want ? due : openCalls(p).sort((a, b) => p.calls[a.id].due - p.calls[b.id].due);
    /** Practice: nothing is due. Right answers move nothing then. */
    this.practice = L.length > 0 && L.every(l => p.calls[l.id]?.due > now); this.round = L.slice(0, size).map(l => question(l, rnd)); this.i = 0; this.shown = new Map();
  }
  /** The open question, or null when the call is over. */
  get q() { return this.round[this.i] ?? null; }
  get done() { return this.i >= this.round.length; }
  /** How many were right so far. */
  get score() { return this.round.filter(q => q.good).length; }
  /** Answer the open question with number n. Only the first answer counts. The view saves it with answered(). */
  answer(n) { const q = this.q; if (!q) return { good: false }; if (q.good === null) { q.picked = n; q.good = n === q.right; q.line ??= lineById[q.id].line ?? lineById[q.id].right; } return { good: q.good }; }
  next() { if (!this.done) this.i++; return this.q; }
  /** Runs the line of the open question on a spare machine: what is printed, and what went through the pipe (for the X-ray). Never throws. */
  show(cols = 100) { const q = this.q; if (!q) return Promise.resolve(null); if (!this.shown.has(q.id)) this.shown.set(q.id, demo(lineById[q.id], cols)); return this.shown.get(q.id); }
}
/** One line on a fresh machine: { line, out, pipes, objs, err, ok, sys }. */
export async function demo(l, cols = 100) {
  const line = l.line ?? l.right; try {
    const b = await Bench.fresh(); await l.setup?.(new Kit(b)); b.con.jobs = []; await b.login(); b.io.cols = cols; if (l.first) await b.run(...[l.first].flat()); b.io.text = "";
    const r = await b.run(line, ...[l.feed ?? []].flat()); return { line, out: b.io.text.replace(/\s+$/, ""), pipes: r?.pipes ?? [], objs: r?.objs ?? [], err: r?.err ?? "", ok: !!r?.ok, sys: b.sys, bugs: b.bugs };
  } catch (e) { return { line, out: `This line did not run: ${e?.message ?? e}`, pipes: [], objs: [], err: String(e?.message ?? e), ok: false, sys: null, bugs: [{ e }] }; }
}
