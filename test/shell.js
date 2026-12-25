/** One server, one prompt: what a line prints, without colours and without empty lines at both ends. */
import { Bench } from "../src/sim/headless.js";
export const plain = s => s.replace(/\x1b\[[\d;?]*[A-Za-z]/g, "").split("\n").map(l => l.trimEnd()).join("\n");
export async function shell(cols) {
  const b = await Bench.fresh(undefined, cols), say = async (...lines) => { let t = ""; for (const l of lines) { const n = b.io.text.length; await b.run(...[l].flat()); t = b.io.text.slice(n); } if (b.bugs.length) throw b.bugs.shift().e; return plain(t).replace(/^\n+|\n+$/g, ""); }; return Object.assign(say, { b });
}
/** Lines that should print exactly this. [[line, text], …] */
export async function all(assert, table, cols) { const say = await shell(cols), bad = []; for (const [line, want] of table) { const got = await say(line).catch(e => `BUG ${e.stack}`); if (want instanceof RegExp ? !want.test(got) : got !== want) bad.push(`${line}\n--- want\n${want}\n--- got\n${got}`); } assert.equal(bad.join("\n\n"), ""); }
