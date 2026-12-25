/** The screening call: which lines are asked and when, and what is written about them. Every line really runs. */
import test from "node:test";
import assert from "node:assert/strict";
import { ALL } from "../src/game/missions/index.js";
import { CALL, GAPS } from "../src/game/again.js";
import { cardById, unlocked } from "../src/game/book.js";
import { Call, LINES, answered, demo, dueCalls, knownCalls, lineById, nextCall, openCalls } from "../src/game/calls.js";
import { finish, fresh } from "../src/game/progress.js";

const DAY = 864e5, T0 = Date.UTC(2026, 5, 21, 4), everything = () => ALL.reduce((p, m) => finish(p, m.id, { now: T0 }).p, fresh()), first = () => 0;
const needs = l => [l.need ?? []].flat(), unknown = id => !cardById[id], even = t => (t.match(/`/g) ?? []).length % 2 === 0;

test("a line is asked only when all its commands are unlocked", () => {
  assert.deepEqual(openCalls(fresh()), []); assert.equal(nextCall(fresh()), null); const p = everything(), had = unlocked(p); assert.deepEqual(openCalls(p), LINES.filter(l => needs(l).every(id => had.has(id)))); for (const l of LINES) assert.ok(needs(l).length, `${l.id} needs no card`);
});
test("what is due comes first, the longest waiting on top, and then the new ones", () => {
  let p = everything(); const L = openCalls(p); if (L.length < 3) return; const [a, b, c] = L; assert.deepEqual(dueCalls(p, T0).map(l => l.id), L.map(l => l.id)); assert.equal(nextCall(p, T0), 0);
  p = answered(answered(p, b.id, true, T0), a.id, true, T0 + 1000); assert.ok(!dueCalls(p, T0 + DAY).some(l => l === a || l === b)); assert.equal(dueCalls(p, T0 + 3 * DAY)[0].id, b.id); assert.equal(dueCalls(p, T0 + 3 * DAY)[1].id, a.id); assert.equal(dueCalls(p, T0 + 3 * DAY)[2].id, c.id);
});
test("a right answer comes back in 2, 5, 12, 30 and 75 days, a wrong one tomorrow, and practice moves nothing", () => {
  let p = everything(), t = T0; const { id } = LINES[0]; for (const gap of [...GAPS, GAPS.at(-1)]) { p = answered(p, id, true, t); assert.equal(p.calls[id].due, t + gap * DAY); const same = answered(p, id, true, t + 1000); assert.equal(same, p); t = p.calls[id].due; } assert.equal(knownCalls(p), 1); p = answered(p, id, false, t); assert.equal(p.calls[id].due, t + DAY); assert.equal(knownCalls(p), 1);
});
test("a call: at most six lines, four answers each, and only the first answer counts", () => {
  const p = everything(), call = new Call(p, { now: T0, rnd: first }); assert.ok(call.round.length <= CALL && call.round.length === Math.min(CALL, openCalls(p).length)); assert.equal(call.practice, false); const start = call.round.length;
  for (let n = 0; !call.done; n++) { const { q } = call, l = lineById[q.id]; assert.equal(q.answers.length, 4); assert.equal(q.answers[q.right], l.right); if (l.kind === "pick") assert.equal(q.line, null, "the line is the answer, so it is not told"); const good = n % 2 === 0; assert.equal(call.answer(good ? q.right : (q.right + 1) % 4).good, good); assert.equal(call.answer(q.right).good, good, "the first answer counts"); assert.ok(q.line); call.next(); }
  assert.equal(call.score, Math.ceil(start / 2)); assert.equal(call.q, null); assert.equal(call.answer(0).good, false); assert.equal(call.next(), null);
});
test("when nothing is due it is practice, with what comes back soonest", () => { let p = everything(); for (const l of openCalls(p)) p = answered(p, l.id, true, T0); const call = new Call(p, { now: T0 + DAY }); assert.equal(call.practice, true); assert.ok(call.round.length > 0); assert.equal(new Call(fresh()).round.length, 0); assert.deepEqual(new Call(fresh(), { ids: [LINES[0].id, "nope"] }).round.map(q => q.id), [LINES[0].id]); });
test("a line that cannot run says so and never throws", async () => { const r = await demo({ line: "Get-Date", setup: () => { throw new Error("no wind"); } }); assert.equal(r.ok, false); assert.match(r.out, /no wind/); const call = new Call(everything(), { now: T0 }); assert.equal(call.show(), call.show(), "it runs only once"); });

test("every line is complete and true", async () => {
  assert.equal(new Set(LINES.map(l => l.id)).size, LINES.length, "an id is used twice");
  for (const l of LINES) {
    const at = `${l.id}: `, pick = l.kind === "pick", line = l.line ?? l.right; assert.deepEqual(needs(l).filter(unknown), [], `${at}there is no such card`); assert.equal(l.wrong?.length, 3, `${at}three wrong answers`); assert.equal(new Set([l.right, ...l.wrong]).size, 4, `${at}an answer is there twice`); if (pick) assert.equal(l.no?.length, 3, `${at}why is each wrong line wrong?`); else assert.ok(l.line, `${at}no line`);
    for (const t of [l.ask, l.trap, ...(pick ? l.no : [l.right, ...l.wrong]), ...l.parts.map(p => p[1])].filter(Boolean)) { assert.doesNotMatch(t, /[\u2014\u2013]|\p{Extended_Pictographic}/u, at + t); assert.ok(even(t), at + t); assert.doesNotMatch(t.replace(/`[^`]*`/g, ""), /\b(?:simply|just|obviously)\b|!/i, at + t); } assert.ok(l.trap && l.parts.length >= 2, `${at}parts and a trap`);
    // Pieces stand in the order of the line. … leaves something out, and brackets around the whole thing come when it is time to explain them.
    let from = 0; for (const [piece] of l.parts) { const free = piece.startsWith("("), W = piece.replace(/^\(\s*\)/, "").split("\u2026").map(x => x.trim()).filter(Boolean); let i = free ? 0 : from; for (const [n, w] of W.entries()) { i = line.indexOf(w, i); assert.ok(i >= 0, `${at}"${piece}" is not in the line, or not at this place`); if (!n && !free) from = i; } }
    const r = await demo(l); assert.deepEqual(r.bugs, [], at); assert.ok(r.ok || l.fails, `${at}${r.err}`); assert.ok(r.out.trim() || l.quiet, `${at}prints nothing`);
  }
});
