/**
 * Other answers than the model answers: right ones that must count, and wrong ones that must not.
 * test/answers/<chapter id>.json holds them per step: { "right": { "a1.2": [answer, …] }, "wrong": { … } }. An answer is a line, or a list of lines typed one after the other.
 * A line that is asked something back is a list itself: [["Remove-Item x", "Y"], "Get-ChildItem"]. ONLY=a,b runs some chapters.
 * The window here is narrow (COLS=60), so tables that are cut at its edge must not turn a right answer into a wrong one.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { PODS, byId } from "../src/game/missions/index.js";
import { pick, play, tail } from "./bench.js";

/** Type an answer at the start of a step: a line, or a list of everything that is typed, answers to questions included. */
async function answer(m, i, lines) { const d = await play(m, i, { cols: +(process.env.COLS ?? 60) }); await d.b.run(...[lines].flat()); assert.deepEqual(d.bugs, []); return d; }

for (const pod of PODS) {
  const file = new URL(`./answers/${pod.id}.json`, import.meta.url); if (!existsSync(file)) { if (pick(pod.boss.id)) test(`${pod.id} has other answers`, () => assert.fail(`test/answers/${pod.id}.json is missing`)); continue; }
  const A = JSON.parse(readFileSync(file, "utf8")), mine = [...pod.missions, pod.boss];
  for (const [kind, good] of [["right", true], ["wrong", false]]) for (const [k, L] of Object.entries(A[kind] ?? {})) {
    const [id, n] = k.split("."), m = byId[id], i = n - 1; if (!pick(id)) continue;
    test(`${k} ${good ? "counts" : "does not count"}: ${L.length} answers`, async () => {
      assert.ok(m?.steps[i] && mine.some(x => x.id === id), "no such step in this chapter"); for (const x of L) { const { b, passed, said } = await answer(m, i, x), line = JSON.stringify(x); assert.equal(passed.includes(i), good, `${line}\nBuck: ${said.at(-1)?.t ?? "(no sentence)"}\n--- terminal ---\n${tail(b, 500)}`); for (const { t } of said) assert.ok(!/undefined|null\b(?!`)|NaN|\[object/.test(t ?? ""), `${line} says: ${t}`); }
    });
  }
  for (const m of mine.filter(m => pick(m.id))) test(`${m.id}: every step has a wrong answer that is refused`, () => { assert.deepEqual(m.steps.map((_, i) => `${m.id}.${i + 1}`).filter(k => !A.wrong?.[k]?.length), []); });
}
