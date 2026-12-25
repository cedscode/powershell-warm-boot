/** The report for the study page: what was played, what is known, and what comes next. */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL, EGGS, PODS, byId } from "../src/game/missions/index.js";
import { LOOKED } from "../src/game/again.js";
import { CARDS, prize, stepCards } from "../src/game/book.js";
import { LINES, answered, openCalls } from "../src/game/calls.js";
import { FAULTS } from "../src/game/faults/index.js";
import * as P from "../src/game/progress.js";
import { isKnown, lastAnswer, nextStep, report, topics } from "../src/game/report.js";

const DAY = 864e5, T0 = new Date(2026, 5, 1, 20).getTime(), root = fileURLToPath(new URL("..", import.meta.url)), T = id => byId[id].title, first = PODS[0], per = first.missions.length + 1; // 1 June 2026, 20:00 local time
/** The tide pool saves an answer that needed the first word like this. */
const nudged = (p, id, now) => ({ ...p, birds: { ...p.birds, [id]: { ...p.birds[id], due: now + 2 * DAY, seen: now } } });
const part = (text, title) => { const L = text.split("\n"), i = L.findIndex(l => l.startsWith(`## ${title}`)), j = L.findIndex((l, k) => k > i && l === ""); assert.ok(i >= 0, title); return L.slice(i + 1, j < 0 ? undefined : j); };
const rowOf = (text, topic) => part(text, "Table rows").find(l => l.startsWith(`| ${topic} |`)), about = m => `${m.title}, about ${m.mins} minutes`;
const [e1, e2, e3] = ["a1", "a2", "a3"].flatMap(id => byId[id].eggs).map(e => EGGS.find(x => x.id === e.id)), pool = n => `the tide pool, about 1 minute: ${n === 1 ? "1 command wants" : `${n} commands want`} to know if you remember`;

test("nothing played yet: everything is at zero and the first mission is next", () => {
  const r = report(null, { now: T0 }); assert.deepEqual(part(r, "Totals"), [`<b>0 of ${ALL.length} done. 0 of ${PODS.length} bosses beaten. 0 of ${FAULTS.length} storm watches fixed. 0 of ${CARDS.length} commands unlocked. 0 of ${EGGS.length} known from memory. 0 of ${LINES.length} one-liners known by ear. 0 of 64 MW.</b>`]);
  assert.deepEqual(part(r, "Next"), [`<b>Next:</b> ${about(byId.a1)}.`]); assert.equal(part(r, "Table rows").length, PODS.length); assert.ok(part(r, "Table rows").every(l => l.includes("| Not started | 0 of "))); assert.deepEqual([part(r, "Finished tasks"), part(r, "Finished challenges"), part(r, "Check lines")], [["(none)"], ["(none)"], ["(none)"]]); assert.match(r, /has not been played/);
  assert.deepEqual(part(r, "Command counts"), PODS.map(t => `${t.topic}: 0 unlocked, ${CARDS.filter(c => c.pod === t.id).length} locked`));
});
test("finished missions: ticks, counts, hints and the line for the day", () => {
  let p = P.finish(P.fresh(), "a1", { hints: [0, 4, 1], secs: 250, now: T0 }).p; p = P.finish(p, "a2", { hints: [], secs: 300, now: T0 + 6e5 }).p; const r = report(p, { now: T0 + DAY }), n = byId.a1.steps.length, open = prize(P.fresh(), "a1").length + prize(P.fresh(), "a2").length;
  assert.deepEqual(part(r, "Finished tasks"), [`- [x] ${T("a1")} (1 Jun 2026, hints on 2 of ${n} steps)`, `- [x] ${T("a2")} (1 Jun 2026, no hints)`]); assert.equal(part(r, "Task counts")[0], `${first.topic}: 2 of ${per - 1}`); assert.match(rowOf(r, first.topic), new RegExp(`\\| Learning \\| 2 of ${per} \\| - \\| 0 of \\d+ \\| - \\|$`), "a first time says nothing about memory");
  assert.ok(part(r, "Totals")[0].includes(` ${open} of ${CARDS.length} commands unlocked`)); assert.equal(part(r, "Command counts")[0], `${first.topic}: ${open} unlocked, ${CARDS.filter(c => c.pod === first.id).length - open} locked`); assert.deepEqual(part(r, "Check lines"), [`- <date start="2026-06-01" />: finished 2 missions (${T("a1")}, ${T("a2")}).`]);
  const f = part(r, "Facts").join("\n"); assert.ok(f.includes(`step 2, "${byId.a1.steps[1].goal}": the answer`)); assert.ok(f.includes(`step 3, "${byId.a1.steps[2].goal}": a question`)); assert.ok(f.includes("every new command is explained")); assert.ok(!report({ ...p, settings: { ...p.settings, teach: false } }, { now: T0 + DAY }).includes("is explained"));
});
test("another round: what came from memory, what did not, and the line for that day", () => {
  const n = byId.a1.steps.length, m = byId.a2.steps.length, card = stepCards("a1", 1)[0], hints = byId.a1.steps.map((_, i) => i === 1 ? 4 : i === 2 ? 1 : 0), looks = byId.a1.steps.map((_, i) => i === 3), t = T0 + 4 * DAY; let p = P.finish(P.fresh(), "a1", { hints: [0, 2], secs: 250, now: T0 }).p; p = P.finish(p, "a1", { hints, looks, secs: 100, now: t }).p; const r = report(p, { now: t, since: "2026-06-05" });
  assert.deepEqual(part(r, "Finished tasks"), [`- [x] ${T("a1")} (1 Jun 2026, hints on 1 of ${n} steps; again 5 Jun 2026, ${n - 2} of ${n} steps from memory)`]); assert.ok(rowOf(r, first.topic).includes(`| 1 of ${per} | ${n - 2} of ${n} steps |`)); assert.ok(rowOf(r, first.topic).includes(`<code>${card.name.replaceAll("|", "\\|")}</code>`));
  assert.deepEqual(part(r, "Check lines"), [`- <date start="2026-06-05" />: played ${T("a1")} once more, ${n - 2} of ${n} steps from memory.`]); const f = part(r, "Facts").join("\n"); assert.ok(f.includes("round 2, best time 2 min")); assert.ok(f.includes(`step 2, "${byId.a1.steps[1].goal}": the answer`)); assert.ok(f.includes(`step 4, "${byId.a1.steps[3].goal}": the command book`)); assert.ok(!f.includes("step 3,"), "one question is fine"); assert.ok(!f.includes(`Finished ${T("a1")}`)); assert.equal(LOOKED, 5);
  p = P.finish(P.finish(p, "a2", { now: t }).p, "a2", { now: t + 6e5 }).p; assert.equal(part(report(p, { now: t, since: "2026-06-05" }), "Check lines")[0], `- <date start="2026-06-05" />: finished ${T("a2")}; played 2 missions (${T("a1")}, ${T("a2")}) once more, ${n - 2 + m} of ${n + m} steps from memory.`);
});
test("only a right answer from memory counts as known", () => {
  let p = P.fresh(); for (const id of ["a1", "a2", "a3"]) p = P.finish(p, id, { now: T0 }).p; const later = T0 + 2.1 * DAY; assert.equal(lastAnswer(p.birds[e1.id]), null); p = P.recall(p, e1.id, true, later); p = nudged(p, e2.id, later); p = P.recall(p, e3.id, false, later);
  assert.deepEqual([e1, e2, e3].map(e => lastAnswer(p.birds[e.id])), ["right", "first word", "looked up"]); assert.deepEqual([e1, e2, e3].map(e => isKnown(p.birds[e.id])), [true, false, false]); const r = report(p, { now: later }); assert.match(rowOf(r, first.topic), /\| 1 of \d+ \|/); for (const e of [e2, e3]) assert.ok(rowOf(r, first.topic).includes(`<code>${e.name.replaceAll("|", "\\|")}</code>`), e.name);
  assert.equal(part(r, "Check lines")[0], '- <date start="2026-06-03" />: remembered 1 of 3 commands.'); p = nudged(p, e1.id, later + 5 * DAY); assert.equal(isKnown(p.birds[e1.id]), false, "it needed the first word"); p = P.recall(p, e1.id, true, later + 7 * DAY); assert.equal(isKnown(p.birds[e1.id]), true);
  let t = T0; p = P.finish(P.fresh(), "a1", { now: T0 }).p; for (let i = 0; i < 8; i++) { t = p.birds[e1.id].due + 1; p = P.recall(p, e1.id, true, t); assert.equal(lastAnswer(p.birds[e1.id]), "right", `answer ${i + 1}`); assert.ok(isKnown(p.birds[e1.id])); } assert.equal(lastAnswer(P.recall(p, e1.id, false, t + DAY).birds[e1.id]), "looked up");
});
test("the tide pool still saves an answer with help the way the report reads it", () => { assert.match(readFileSync(path.join(root, "src/views/Pool.jsx"), "utf8"), /r === "helped" \? \{ \.\.\.q, birds: \{ \.\.\.q\.birds, \[id\]: \{ \.\.\.q\.birds\[id\], due: Date\.now\(\) \+ 2 \* DAY, seen: Date\.now\(\) \} \} \}/); });
test("a beaten boss ticks the missions before it, but says that they were skipped", () => {
  const r = report(P.finish(P.fresh(), "a-boss", { hints: [0], secs: 700, now: T0 }).p, { now: T0 }); assert.deepEqual(part(r, "Finished challenges"), [`- [x] ${T("a-boss")} (1 Jun 2026, no hints)`]); const tasks = part(r, "Finished tasks"); assert.equal(tasks.length, per - 1); assert.ok(tasks.every(l => l.endsWith("(skipped, boss beaten)")));
  assert.match(rowOf(r, first.topic), new RegExp(`\\| Played through \\| ${per} of ${per} \\|`)); assert.equal(part(r, "Task counts")[0], `${first.topic}: ${per - 1} of ${per - 1}`); assert.match(part(r, "Command counts")[0], /: \d+ unlocked, 0 locked$/, "a beaten boss unlocks its whole chapter"); assert.ok(part(r, "Check lines")[0].endsWith(`: beat ${T("a-boss")}.`));
});
test("a topic is known at 80% of its commands, and Everything when all the others are", () => {
  let p = P.fresh(); for (const m of ALL) p = P.finish(p, m.id, { now: T0 }).p; assert.ok(topics(p).every(t => t.level === "Played through")); const eggs = EGGS.filter(e => e.pod === first.id), need = Math.ceil(0.8 * eggs.length), later = T0 + 3 * DAY;
  for (const e of eggs.slice(0, need - 1)) p = P.recall(p, e.id, true, later); assert.equal(topics(p)[0].level, "Played through"); p = P.recall(p, eggs[need - 1].id, true, later); assert.equal(topics(p)[0].level, "Known"); assert.equal(topics(p).at(-1).level, "Played through"); for (const e of EGGS) p = P.recall(p, e.id, true, later); assert.ok(topics(p).every(t => t.level === "Known"));
  assert.match(nextStep(p, later), /once more, from memory, about \d+ minutes?/); assert.match(nextStep({ ...p, skip: P.dayOf(later) }, later), /storm watch, about 5 minutes|screening call/);
});
test("the next step: a waiting tide pool first, and a started mission goes on where it stopped", () => {
  let p = P.finish(P.fresh(), "a1", { now: T0 }).p; const n = byId.a1.steps.length, m = byId.a2.steps.length, eggs = byId.a1.eggs.length, calls = openCalls(p).length > 0; if (!calls) { assert.equal(nextStep(p, T0), `<b>Next:</b> ${about(byId.a2)}.`); assert.equal(nextStep(p, T0 + 2.5 * DAY), `<b>Next:</b> ${pool(eggs)}. After that: ${about(byId.a2)}.`); }
  const three = nextStep(p, T0 + 3 * DAY); assert.ok(three.indexOf("the tide pool") > 0 && three.indexOf(`${T("a1")} once more, from memory`) > three.indexOf("the tide pool") && three.indexOf(about(byId.a2)) > three.indexOf("once more"), three);
  const open = P.mark(p, "a1", { done: byId.a1.steps.map((_, i) => i < 2), hints: [], secs: 9 }); assert.ok(nextStep(open, T0).includes(`${T("a1")} once more from step 3 of ${n}, from memory`)); p = P.mark(p, "a2", { done: byId.a2.steps.map((_, i) => i < m - 1), hints: [], secs: 9 }); assert.match(nextStep(p, T0), new RegExp(`${T("a2")} from step ${m} of ${m}, about \\d+ minutes?`));
});
test("one-liners count when they were right two days later, too", () => { let p = P.fresh(); for (const m of ALL) p = P.finish(p, m.id, { now: T0 }).p; const L = openCalls(p); assert.equal(L.length, LINES.length, "every line can be asked in the end"); p = answered(answered(p, L[0].id, true, T0), L[1].id, false, T0); assert.match(part(report(p, { now: T0 }), "Screening calls")[0], new RegExp(`^${L.length} of ${LINES.length} lines unlocked, 2 asked, 1 right the last time, 0 known`)); p = answered(p, L[0].id, true, T0 + 2 * DAY); assert.match(part(report(p, { now: T0 + 2 * DAY }), "Totals")[0], new RegExp(` 1 of ${LINES.length} one-liners known by ear\\.`)); });
test("storm watches: each broken machine counts once", () => {
  let p = P.finish(P.fresh(), "a1", { now: T0 }).p; const [a, b] = FAULTS; for (const [i, f] of [a, a, b].entries()) p = P.addNight(p, { id: f.id, at: T0 + DAY + i * 6e5, secs: 300, hints: i }); const r = report(p, { now: T0 + 2 * DAY, since: "2026-06-02" }); assert.ok(part(r, "Totals")[0].includes(` 2 of ${FAULTS.length} storm watches fixed. `)); assert.deepEqual(part(r, "Check lines"), ['- <date start="2026-06-02" />: fixed 3 storm watches.']); assert.ok(part(r, "Facts").includes(`- Fixed the storm watch "${b.title}" in 5 min: a clue.`));
});
test("with a day, the details start on that day and the page lines stay complete", () => { let p = P.finish(P.fresh(), "a1", { now: T0 }).p; p = P.finish(p, "a2", { now: T0 + 2 * DAY }).p; const r = report(p, { now: T0 + 3 * DAY, since: "2026-06-03" }); assert.deepEqual(part(r, "Check lines"), [`- <date start="2026-06-03" />: finished ${T("a2")}.`]); assert.equal(part(r, "Finished tasks").length, 2); assert.ok(!part(r, "Facts").some(l => l.includes(`Finished ${T("a1")}`))); });
test("every table row keeps its six cells, whatever the commands are called", () => {
  let p = P.fresh(); for (const m of ALL) p = P.finish(p, m.id, { now: T0 }).p; const ids = PODS.map(x => EGGS.filter(e => e.pod === x.id)), longest = Math.max(...ids.map(L => L.length)); for (let shift = 0; shift < longest; shift++) { let q = p; for (const L of ids) for (const e of L.slice(shift, shift + 4)) q = P.recall(q, e.id, false, T0 + 3 * DAY); for (const l of part(report(q, { now: T0 + 3 * DAY }), "Table rows")) assert.equal(l.replaceAll("\\|", "").split("|").length, 8, l); }
});
test("the command reads and never writes, and stops on a save file it cannot read", () => {
  const dir = mkdtempSync(path.join(root, "test", ".save-")), file = path.join(dir, "progress.json"), run = (...args) => spawnSync(process.execPath, [path.join(root, "report.js"), ...args], { env: { ...process.env, PROGRESS_FILE: file }, encoding: "utf8" }); try {
    assert.ok(run().stdout.includes(`0 of ${ALL.length} done`)); const text = JSON.stringify(P.finish(P.fresh(), "a1", { now: T0 }).p); writeFileSync(file, text); const was = statSync(file).mtimeMs, r = run("2026-06-01"); assert.equal(r.status, 0, r.stderr); assert.ok(r.stdout.includes(`1 of ${ALL.length} done`)); assert.equal(readFileSync(file, "utf8"), text); assert.equal(statSync(file).mtimeMs, was);
    for (const bad of [text.slice(0, 90), "", "[]", "null"]) { writeFileSync(file, bad); const x = run(); assert.equal(x.status, 1, bad); assert.equal(x.stdout, ""); assert.match(x.stderr, /save file is there/); } writeFileSync(file, text); for (const day of ["yesterday", "2026-13-45"]) { const x = run(day); assert.equal(x.status, 1); assert.equal(x.stdout, ""); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
