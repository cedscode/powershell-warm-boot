/** Tools that several tests share. ONLY=a,b1 runs some chapters or missions, COLS=60 makes the terminal narrow. */
import { MissionRun } from "../src/game/run.js";
import { Bench } from "../src/sim/headless.js";

const ONLY = process.env.ONLY?.split(",");
export const pick = id => !ONLY || ONLY.some(o => id === o || id.startsWith(o));

/** Sit down at a mission whose first steps are done. said: every sentence that came back. passed: the steps that were finished here. */
export async function play(m, done = 0, { cols = +(process.env.COLS ?? 100) } = {}) {
  const bugs = [], passed = [], said = [], run = new MissionRun(m, { pass: i => passed.push(i), near: (t, harm) => said.push({ t, harm }), win: () => said.push({ t: "won" }), bug: e => bugs.push(e.stack) }), p = await run.start(done);
  const b = new Bench(p.sys, { after: r => run.after(r, b.sys), booted: () => run.after(null, b.sys), bug: (e, c) => bugs.push(`${c?.name}: ${e.stack}`) }, cols);
  await b.login(); Object.assign(b.sh, p.shell); Object.assign(b.con, { jobs: p.jobs, history: p.history }); return { b, run, passed, said, bugs, last: () => said.at(-1) ?? { t: null } };
}
/** What stands on the screen, without colours. */
export const tail = (b, n = 900) => b.io.text.replace(/\x1b\[[\d;?]*[A-Za-z]/g, "").slice(-n);
/** An answer as one line, for the name of a test. */
export const words = a => [a].flat().map(x => typeof x === "string" ? x : x.say ?? x.press ?? "(edit)").join(" ; ").replace(/\n/g, "\\n");
