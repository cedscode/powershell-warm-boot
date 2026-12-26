/** The words under the prompt: everything that the course teaches is explained, and nothing is touched. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { explain } from "../src/game/explain.js";
import { ALL } from "../src/game/missions/index.js";
import { Bench } from "../src/sim/headless.js";

const flat = x => [x].flat(5).map(y => y?.say ?? y).filter(y => typeof y === "string");
const answers = [...new Set(ALL.flatMap(m => m.steps.flatMap(s => flat(s.fix))))], said = (sh, l, before) => explain(l, sh, before).words.map(w => [w.w, w.says]);
/** Every fourth letter, and another start for every line: together that is every place where a word can stop. */
const steps = l => Array.from({ length: Math.ceil(Math.min(l.length, 90) / 4) }, (_, k) => k * 4 + 1 + l.length % 4);
/** Not commands: answers to a question, and sentences about what to write in the editor. */
const REPLY = /^(?:[A-Za-z]|yes|no|[A-Z][\w-]*\d+)$|Ctrl\+|(?:^| )(?:the|above|behind|instead of|inside|around|in front of) |^below|^(?:ConvertTo-Knots|Get-NextTide)/;

test("every word of every model answer has a meaning", async () => {
  const b = await Bench.fresh(), bad = []; for (const l of answers) if (!REPLY.test(l)) for (const w of explain(`${l} `, b.sh).words) if (!w.says || /undefined|\[object|NaN/.test(w.says)) bad.push(`${w.w}   in   ${l}`); assert.deepEqual(bad, []);
});
test("typing letter by letter never fails, and never changes the server", async () => {
  const b = await Bench.fresh(), look = () => JSON.stringify([b.sys.s, b.sh.cwd, b.io.text, b.sh.env], (k, v) => v instanceof Map ? [...v] : typeof v === "function" ? undefined : v), was = look(); assert.ok(was.length > 1000);
  for (const l of answers) for (const i of steps(l)) explain(l.slice(0, i), b.sh); assert.ok(look() === was, "the server is not the same any more"); assert.deepEqual(b.bugs, []);
});
test("short names say what they stand for", async () => { const { sh } = await Bench.fresh(); assert.match(said(sh, "gsv ")[0][1], /^Short for Get-Service\./); assert.match(said(sh, "Get-ChildItem -Rec ")[1][1], /^short for -Recurse: /); });
test("a value is looked up on the server", async () => { const { sh } = await Bench.fresh(); assert.deepEqual(said(sh, "Get-Service TurbineMonitor ")[1], ["TurbineMonitor", "the service Turbine Monitor"]); assert.equal(said(sh, "Get-ChildItem C:\\Island ")[1][1], "a folder"); assert.equal(said(sh, "Get-Service Nope ")[1][1], "no service has this name"); });
test("an unfinished word shows what it can become", async () => { const { sh } = await Bench.fresh(), r = explain("Get-Ser", sh); assert.equal(r.words[0].open, true); assert.equal(r.could[0].w, "Get-Service"); });
test("a word that nobody knows is not guessed", async () => { const { sh } = await Bench.fresh(), r = explain("Get-Treasure ", sh); assert.equal(r.words[0].says, null); assert.equal(r.words[0].open, false); });
test("a command over several lines goes on where it was", async () => { const { sh } = await Bench.fresh(); assert.deepEqual(said(sh, "Select-Object -First 3", "Get-Process |\n").map(w => w[0]), ["Select-Object", "-First", "3"]); });
