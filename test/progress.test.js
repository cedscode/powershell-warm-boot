/** The save file: what a finished mission changes, and that no broken file ever stops the game. */
import test from "node:test";
import assert from "node:assert/strict";
import { ALL, EGGS, PODS, byId } from "../src/game/missions/index.js";
import { LINES } from "../src/game/lines.js";
import * as P from "../src/game/progress.js";

const DAY = 864e5, T0 = Date.UTC(2026, 5, 21, 12), copy = x => JSON.parse(JSON.stringify(x)), line = LINES[0].id;

test("a new player starts at the first mission, in the dark", () => { const p = P.fresh(); assert.equal(P.nextUp(p).id, "a1"); assert.equal(P.power(p), 0); assert.equal(P.megawatts(p), 0); assert.equal(P.nextWake(p), null); assert.deepEqual(P.waiting(p), []); assert.equal(p.settings.bash, true); assert.deepEqual(p.calls, {}); });
test("finishing a mission lights a window, fills its shells and moves on", () => {
  const r = P.finish(P.mark(P.fresh(), "a1", { done: [true], hints: [], secs: 3 }), "a1", { hints: [0, 1], secs: 200, now: T0 }); assert.deepEqual(r.hatched, byId.a1.eggs.map(e => e.id)); assert.equal(r.p.at.a1, undefined); assert.equal(r.p.stop, null); assert.equal(P.nextUp(r.p).id, "a2"); assert.ok(P.power(r.p) > 0); assert.deepEqual(P.windows(r.p, PODS[0]).slice(0, 2), [true, false]);
  assert.deepEqual(P.waiting(r.p, T0 + DAY), []); assert.equal(P.waiting(r.p, T0 + 2 * DAY + 1).length, r.hatched.length); assert.equal(P.finish(r.p, "a1", { now: T0 + 5 }).again, true); assert.deepEqual(P.finish(r.p, "a1", { now: T0 + 5 }).hatched, []);
});
test("a command is known when it is remembered after 48 hours, and comes back sooner after a miss", () => {
  let { p } = P.finish(P.fresh(), "a1", { now: T0 }); const id = byId.a1.eggs[0].id; p = P.recall(p, id, true, T0 + 2 * DAY); assert.equal(P.known(p), 1); assert.equal(P.waiting(p, T0 + 3 * DAY).includes(id), false); p = P.recall(p, id, false, T0 + 9 * DAY); assert.equal(p.birds[id].known, true); assert.ok(P.waiting(p, T0 + 10 * DAY + 1).includes(id)); assert.equal(p.birds[id].miss, 1);
});
test("testing out: the boss alone clears the hut and fills all its shells", () => { const r = P.finish(P.fresh(), PODS[1].boss.id, { now: T0 }); assert.equal(r.skipped, PODS[1].missions.length); assert.equal(r.hatched.length, [...PODS[1].missions, PODS[1].boss].flatMap(m => m.eggs ?? []).length); assert.deepEqual(r.p.tested, ["pump"]); assert.equal(P.nextUp(r.p).id, "c1"); assert.deepEqual(P.podsLit(r.p)[1].lit, PODS[1].missions.map(() => true)); });
test("an open mission is picked up again", () => { const p = P.mark(P.finish(P.fresh(), "a1", { now: T0 }).p, "g2", { done: byId.g2.steps.map((_, i) => i === 0), hints: [], secs: 60 }); assert.equal(P.nextUp(p).id, "g2"); assert.equal(P.nextUp(P.forget(p, "g2")).id, "a2"); });
test("every mission brings power back, and everything done and known makes 64 megawatts", () => {
  let p = P.fresh(), was = 0; for (const m of ALL) { p = P.finish(p, m.id, { now: T0 }).p; const n = P.megawatts(p); assert.ok(n > was, `${m.id}: still ${n} MW`); was = n; } assert.ok(was > 40 && was < 50, `${was} MW without anything known`); assert.equal(Object.keys(p.birds).length, EGGS.length);
  for (const e of EGGS) p = P.recall(p, e.id, true, T0 + 3 * DAY); assert.equal(P.megawatts(p), 64); assert.ok(P.power(p) <= P.FULL); assert.equal(P.nextUp(p), null); assert.equal(P.note(p, byId.a1).at(-1)[1], "Nothing left. The storm is over.");
});
test("days only count up", () => { let p = P.visit(P.fresh(), T0); p = P.visit(p, T0 + 1000); assert.equal(p.days.length, 1); p = P.visit(p, T0 + 9 * DAY); assert.equal(p.days.length, 2); });
test("field notes are five lines, with a line about 5.1 only when something is different there", () => {
  const p = P.finish(P.fresh(), "a1", { hints: [0, 3], now: T0 }).p; const n = P.note(p, byId.a1); assert.equal(n.length, 5); assert.equal(n[3][1], "the parameter"); assert.match(P.notesMarkdown(p), /^# Warm Boot field notes\n\n## Jetty: Finding your way\n\n### Power on\n/); assert.equal(P.span(20), "20 s"); assert.equal(P.span(400), "7 min");
  for (const v5 of [undefined, "", "The same in Windows PowerShell 5.1.", "The same in 5.1.", "Same.", "It works the same in 5.1.", "Nothing is different.", "No difference in 5.1."]) assert.equal(P.older({ v5 }), null, v5);
  for (const v5 of ["The same, but slower.", "The same in 5.1, except for `-Tail`.", "The same. Only the colours are missing.", "There is no `-Parallel` in 5.1."]) assert.equal(P.older({ v5 })[1], v5); assert.equal(P.older({ v5: "`-AsHashtable` is missing." })[0], "In Windows PowerShell 5.1: "); assert.equal(P.older({ v5: "In 5.1 it is called `curl`." })[0], "");
});

/* ---------- broken and old files ---------- */
/** Everything the screens ask on the first page. It must work with any save file. */
function look(p) {
  for (const f of [P.nextUp, P.power, P.megawatts, P.known, P.nextWake, P.waiting, P.lastDone, P.podsLit, P.podsSeen, P.back, P.openRound, P.warmUp, P.roundNow, P.nextRound, P.notesMarkdown, P.visit]) f(p); assert.ok(Number.isFinite(P.power(p)) && P.power(p) >= 0 && P.power(p) <= 64);
  for (const id of Object.keys(p.done)) { assert.ok(Number.isFinite(P.best(p, id))); assert.match(P.helpWord(P.lastHints(p, id)), /^[a-z ]+$/); assert.ok(P.roundMins(p, byId[id]) >= 1); const q = P.finish(p, id, { hints: [], secs: 5, now: T0 }).p; assert.ok(Number.isFinite(q.reps[id].due), `${id} never comes back`); }
  for (const [id, b] of Object.entries(p.birds)) assert.ok(Number.isFinite(P.recall(p, id, true, T0).birds[id].due), id); for (const k of Object.keys(P.SETTINGS)) assert.equal(typeof p.settings[k], typeof P.SETTINGS[k], k); assert.deepEqual(P.normalize(copy(p)), p, "reading it twice changes something");
}
/** A game with a bit of everything in it. */
function rich() {
  let p = P.visit(P.fresh(), T0); p = P.finish(p, "a1", { hints: [2], secs: 100, now: T0 }).p; p = P.finish(p, "a2", { secs: 90, now: T0 }).p; p = P.finish(p, "a1", { secs: 60, looks: [true], now: T0 + 4 * DAY }).p; p = P.finish(p, "b-boss", { secs: 400, storm: true, now: T0 }).p; p = P.recall(p, byId.a1.eggs[0].id, true, T0 + 3 * DAY);
  p = P.addNight(p, { id: "full", at: T0, secs: 200, hints: 1 }); p = P.mark(p, "c1", { done: byId.c1.steps.map((_, i) => i === 0), hints: byId.c1.steps.map(() => 0), secs: 12, looks: byId.c1.steps.map((_, i) => i === 1) }); p.stop.at = T0; p.calls = { [line]: { at: T0, n: 1, due: T0 + 2 * DAY, seen: T0, miss: 0, known: false } }; p.skip = "2026-06-21"; p.saved = T0; return p;
}
test("a good file comes back as it was", () => { const p = rich(); assert.deepEqual(P.normalize(copy(p)), p); look(p); });
test("damaged save files never break the game", () => {
  for (const bad of [null, undefined, 5, "x", "", [], true, {}, { done: 7, birds: [1], at: { a1: { done: [1] } }, settings: { volume: "loud" }, days: [3], nights: [null], calls: 9 }, { done: { nope: { at: 1 } }, stop: { mission: "nope" }, calls: { nope: { due: 1 } }, birds: { nope: { due: 1 } } }]) { const p = P.normalize(bad); assert.equal(P.nextUp(p).id, "a1"); assert.equal(p.settings.volume, P.SETTINGS.volume); assert.deepEqual([p.done, p.calls, p.birds, p.stop], [{}, {}, {}, null]); look(p); }
  // Names that every object has are no missions.
  const odd = P.normalize(JSON.parse('{"done":{"constructor":{"at":1},"__proto__":{"at":1},"toString":{"at":1}},"stop":{"mission":"constructor"},"at":{"valueOf":{"done":[]}},"tested":["constructor"]}')); assert.deepEqual([Object.keys(odd.done), odd.stop, odd.at, odd.tested], [[], null, {}, []]);
  const loud = P.normalize({ settings: { volume: 900, size: -4, nudge: 1e99, sound: "yes", bash: false, evil: 1 } }).settings; assert.deepEqual([loud.volume, loud.size, loud.nudge, loud.sound, loud.bash, "evil" in loud], [1, 8, 600, true, false, false]);
});
test("a file that was damaged in any one place still gives a game that works", () => {
  const junk = [null, undefined, "x", "", -1, 1e300, 0.5, [], {}, [null], true, { due: "x" }, [NaN], "2026-06-21"], ways = []; const walk = (v, at) => { if (v && typeof v === "object") for (const k of Object.keys(v)) { ways.push([...at, k]); walk(v[k], [...at, k]); } }; walk(rich(), []); assert.ok(ways.length > 80);
  for (const way of ways) for (const x of junk) { const p = rich(); let o = p; for (const k of way.slice(0, -1)) o = o[k]; o[way.at(-1)] = x; const text = JSON.stringify(p); try { look(P.normalize(JSON.parse(text))); look(P.merge(JSON.parse(text), rich())); look(P.merge(rich(), JSON.parse(text))); } catch (e) { assert.fail(`${way.join(".")} = ${JSON.stringify(x)}: ${e.stack}`); } }
});
test("a file from an older version gets what is new", () => { const { calls, reps, tested, settings, ...old } = copy(rich()); assert.ok(calls && reps && tested && settings); const p = P.normalize(old); assert.deepEqual(p.calls, {}); assert.equal(p.settings.bash, true); assert.equal(p.reps.a1.due, T0 + 3 * DAY); look(p); });
test("two copies are joined without losing anything", () => {
  const a = { ...P.finish(P.fresh(), "a1", { now: T0 }).p, saved: 1, days: ["2026-06-21"] }, b = { ...P.finish(P.fresh(), "b1", { now: T0 }).p, saved: 2, days: ["2026-06-22"] }, m = P.merge(a, b); assert.ok(m.done.a1 && m.done.b1); assert.equal(m.days.length, 2); assert.deepEqual(Object.keys(P.merge(b, a).done).sort(), ["a1", "b1"]);
  const id = byId.a1.eggs[0].id, late = { ...P.recall(a, id, true, T0 + 3 * DAY), saved: 0, calls: { [line]: { at: T0, n: 2, due: T0 + 9 * DAY, seen: T0 + 4 * DAY, miss: 0, known: true } } }, early = { ...a, saved: 5, calls: { [line]: { at: T0, n: 0, due: T0 + DAY, seen: T0, miss: 1, known: false } } };
  for (const x of [P.merge(late, early), P.merge(early, late)]) { assert.equal(x.birds[id].known, true, "the later answer wins, whichever copy was saved last"); assert.equal(x.calls[line].n, 2); look(x); } assert.deepEqual(P.merge(null, late).calls, late.calls); assert.deepEqual(P.merge(late, "broken").birds, late.birds);
  const n = (at, id) => ({ id, at, secs: 1, hints: 0 }), x = P.merge({ ...a, nights: [n(5, "x"), n(9, "y")] }, { ...b, nights: [n(9, "y"), n(7, "z")] }); assert.deepEqual(x.nights.map(z => z.id), ["x", "z", "y"]);
});

/* ---------- sound ---------- */
test("every sound can be played", async () => {
  // A stand-in for the browser that is as strict as the real one: no time in the past, no jump to zero.
  const made = [], ok = (x, what) => assert.ok(Number.isFinite(x) && x >= 0, `${what}: ${x}`), param = () => ({ value: 0, setValueAtTime(v, t) { assert.ok(Number.isFinite(v)); ok(t, "time"); }, linearRampToValueAtTime(v, t) { ok(v, "value"); ok(t, "time"); }, exponentialRampToValueAtTime(v, t) { assert.ok(v > 0, `ramp to ${v}`); ok(t, "time"); } });
  const node = extra => ({ connect: x => x, gain: param(), frequency: param(), Q: param(), start(t = 0) { ok(t, "start"); }, stop(t = 0) { ok(t, "stop"); }, ...extra }); let bad = null;
  globalThis.AudioContext = class { currentTime = 1; sampleRate = 8000; state = "running"; destination = {}; createGain() { return node(); } createDynamicsCompressor() { return node(); } createBiquadFilter() { return node(); } createOscillator() { made.push("tone"); return node(); } createBufferSource() { made.push("noise"); return node(); } createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; } };
  const { play, setSound } = await import("../src/game/sound.js"), was = assert.ok; setSound({ sound: true, volume: 0.5, keys: true, wind: false });
  for (const name of ["key", "enter", "tab", "bell", "click", "pass", "near", "hint", "bad", "win", "unlock", "lamp", "hatch", "hit", "taunt", "down", "off", "boot", "warp", "alarm", "wave", "ring", "hangup"]) { made.length = 0; play(name); was(made.length, `${name} makes no sound`); }
  made.length = 0; for (const name of ["train", "constructor", "", undefined]) play(name); assert.equal(made.length, 0); setSound({ keys: false }); play("key"); assert.equal(made.length, 0); setSound({ wind: true }); assert.ok(made.length); made.length = 0; setSound({ wind: true }); assert.equal(made.length, 0, "one sea is enough"); setSound({ wind: false, sound: false }); play("win"); assert.equal(made.length, 0); assert.equal(bad, null); delete globalThis.AudioContext;
});
