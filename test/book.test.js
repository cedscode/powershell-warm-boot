/** The command book: every command is explained, every example runs, and finishing things unlocks cards. */
import test from "node:test";
import assert from "node:assert/strict";
import { ALL, EGGS, PODS, byId, eggById } from "../src/game/missions/index.js";
import { LESSONS } from "../src/game/lessons/index.js";
import { CARDS, TWIN_IDS, cardById, cardsOf, earned, gained, prize, search, stepCards, unlocked } from "../src/game/book.js";
import { BLANKS, pattern } from "../src/game/lessons/card.js";
import { brief, demo } from "../src/game/demo.js";
import { finish, fresh, mark } from "../src/game/progress.js";
import { Bench } from "../src/sim/headless.js";
import { pick } from "./bench.js";

const CARD = CARDS.filter(c => pick(c.mission));
const norm = s => String(s).replace(/\s+/g, " ").trim().toLowerCase(), lines = x => [x ?? []].flat().filter(y => typeof y === "string"), stepIds = (id, i) => String(LESSONS[id]?.steps?.[i] ?? "").split(" ").filter(Boolean);

test("every recall question has a card with the same name, in the mission that teaches it", () => {
  const twice = L => L.filter((x, i) => L.indexOf(x) !== i); assert.deepEqual(twice(CARDS.map(c => c.id)), [], "an id is used twice"); assert.deepEqual(twice(CARD.map(c => c.name)), [], "a name is used twice"); for (const id of Object.keys(byId)) assert.ok(!cardById[id] && !eggById[id], `${id} is a mission and a command`);
  for (const e of EGGS) { const c = cardById[e.id]; assert.ok(c, `${e.id} has no card`); assert.equal(c.name, e.name, e.id); assert.equal(c.mission, e.mission, e.id); }
});
test("every step has one to three cards, every card is used in its own mission, and every mission and boss brings new ones", () => {
  for (const m of ALL.filter(m => pick(m.id))) {
    const own = cardsOf(m.id), used = new Set(m.steps.flatMap((_, i) => stepIds(m.id, i))), steps = LESSONS[m.id]?.steps ?? []; assert.ok(own.length || m.id === "z-boss", `${m.id} has no card of its own`); assert.equal(steps.length, m.steps.length, `${m.id}: ${steps.length} lines of cards for ${m.steps.length} steps`);
    m.steps.forEach((_, i) => { const L = stepIds(m.id, i); assert.ok(L.length >= 1 && L.length <= 3, `${m.id} step ${i + 1} has ${L.length} cards`); for (const id of L) assert.ok(cardById[id], `${m.id} step ${i + 1} names ${id}, and there is no such card`); }); for (const c of own) assert.ok(used.has(c.id), `${c.id} is never shown in ${m.id}`);
  }
});
test("a card is taught before another mission needs it", () => { const seen = new Set(), early = []; for (const m of ALL) { cardsOf(m.id).forEach(c => seen.add(c.id)); m.steps.forEach((_, i) => { for (const id of stepIds(m.id, i)) if (!seen.has(id)) early.push(`${m.id} step ${i + 1} uses ${id} before ${cardById[id]?.mission} teaches it`); }); } assert.deepEqual(early, []); });

test("cards are short, plain and complete", () => {
  for (const c of CARD) {
    const T = [c.what, c.care ?? "", c.bash?.[1] ?? "", ...c.parts.map(p => p[1]), ...c.examples.map(e => e.says)], at = `${c.id}: `;
    for (const t of [...T, c.name]) { assert.doesNotMatch(t, /[\u2014\u2013]|\p{Extended_Pictographic}/u, at + t); assert.equal((t.match(/`/g) ?? []).length % 2, 0, at + t); assert.doesNotMatch(t, /\s$|^\s|  /, at + t); assert.doesNotMatch(t.replace(/`[^`]*`/g, ""), /\b(?:simply|just|obviously)\b|!/i, at + t); }
    assert.match(c.what, /^[A-Z`].*[.?]$/, at + c.what); assert.ok(c.what.length <= 95, `${at}${c.what.length} letters in the first sentence`); assert.ok((c.care ?? "").length <= 190, `${at}${c.care?.length} letters under "Keep in mind"`); if (c.care) assert.match(c.care, /[.?`]$/, at + c.care); assert.ok(c.name.length <= 26, at + c.name); assert.ok(c.parts.length >= 1 && c.parts.length <= 8, `${at}${c.parts.length} parts`); assert.ok(c.examples.length === 1 || c.examples.length === 2, `${at}${c.examples.length} examples`);
    for (const e of c.examples) assert.match(e.says, /[.?`]$/, at + e.says); for (const [piece, says] of c.parts) { assert.ok(piece && says, at + piece); assert.doesNotMatch(says, /\.$/, at + says); } if (c.file) assert.ok(c.open, `${at}how do you open that file?`); if (!c.list && !c.file) assert.ok(pattern(c).length <= 130, `${at}${pattern(c)}`);
  }
});
test("every card names its twin from bash, or says that there is none", () => { for (const c of CARD) { assert.ok(LESSONS[c.mission].cards.some(x => x.id === c.id && "bash" in x), c.id); if (c.bash === null) continue; assert.ok(Array.isArray(c.bash) && c.bash.length === 2 && c.bash.every(x => typeof x === "string" && x), `${c.id}: bash is ["command", "one sentence"]`); assert.match(c.bash[1], /[.?`]$/, `${c.id}: ${c.bash[1]}`); assert.ok(c.bash[0].length <= 60 && c.bash[1].length <= 170, `${c.id}: ${c.bash[0].length} and ${c.bash[1].length} letters`); } });
test("a short name really leads to that command", async () => {
  const b = await Bench.fresh(), name = x => { const r = b.sh.resolve(x); return r?.def?.name ?? r?.name ?? null; }, wrong = []; for (const c of CARD) for (const a of c.alias) { const [cmd] = a.split(" "), to = name(cmd), main = (c.full ?? c.examples[0].cmd).match(/[A-Za-z]+-[A-Za-z]+/)?.[0] ?? c.name.split(" ")[0]; if (!to || ![c.name, main, c.full, ...c.parts.map(p => p[0]), ...c.examples.map(e => e.cmd)].filter(Boolean).some(t => t.toLowerCase().includes(to.toLowerCase()))) wrong.push(`${c.id}: ${a} is ${to}`); } assert.deepEqual(wrong, []);
});
/** Commands that can only be typed in one way. Everywhere else the example must leave something to think about. */
const ONE_WAY = c => pattern(c).search(BLANKS) < 0 || c.list || !!c.file;
test("an example never gives the answer away", () => {
  const told = []; for (const c of CARD) { if (ONE_WAY(c)) continue; const answers = new Set([...byId[c.mission].steps.flatMap(s => [s.fix, ...s.alt ?? []]), eggById[c.id]?.fix].flatMap(lines).map(norm)); for (const e of c.examples) if (answers.has(norm(e.cmd))) told.push(`${c.id}: ${e.cmd}`); } assert.deepEqual(told, []);
});
for (const m of ALL) if (pick(m.id) && cardsOf(m.id).length) test(`the examples of ${m.id} run as written`, async () => {
  for (const c of cardsOf(m.id)) for (const [i, e] of c.examples.entries()) {
    const R = await demo(c, i), at = `${c.id}: ${e.cmd}`, main = R.find(r => r.cmd === e.cmd); assert.ok(main, `${at} never ran`); assert.equal(main.ok, !e.fails, `${at}\n${main.out}`); if (e.code !== undefined) assert.equal(main.code ?? 0, e.code, at);
    if (!e.fails && !e.quiet) for (const r of R) assert.ok(r.ok, `${at}, around it: ${r.cmd}\n${r.out}`); for (const r of R) assert.doesNotMatch(r.out, /undefined|\[object|tripped over/, at); if (!e.fails) for (const r of R) assert.doesNotMatch(r.out, /is not recognized as a name/, at);
    assert.ok(R.reduce((n, r) => n + brief(r.out).lines.length, 0) <= 26, `${at} fills the screen`);
  }
});

const T0 = Date.UTC(2026, 5, 21, 12);
test("steps unlock their cards, a finished mission all of its cards, a boss its whole chapter", () => {
  let p = fresh(); assert.equal(unlocked(p).size, 0); const [m] = ALL, half = mark(p, m.id, { done: m.steps.map((_, i) => i === 0), hints: [], secs: 5 }); assert.deepEqual([...unlocked(half)], stepCards(m.id, 0).map(c => c.id)); assert.deepEqual(gained(p, half).map(c => c.id), stepCards(m.id, 0).map(c => c.id)); assert.deepEqual(gained(half, half), []);
  const all = prize(p, m.id).map(c => c.id), r = finish(half, m.id, { now: T0 }); assert.deepEqual([...unlocked(r.p)].sort(), [...all].sort()); assert.deepEqual(earned(r.p, m.id).map(c => c.id).sort(), [...all].sort()); assert.equal(prize(r.p, m.id).length, 0); for (const e of m.eggs) assert.ok(all.includes(e.id), e.id);
  const pod = PODS[1], b = finish(p, pod.boss.id, { now: T0 }).p, mine = CARDS.filter(c => c.pod === pod.id); for (const c of mine) assert.ok(unlocked(b).has(c.id), c.id); assert.ok(earned(b, pod.boss.id).length >= mine.length);
  for (const m of ALL) { if (m.id !== "z-boss") assert.ok(prize(p, m.id).length > 0, `${m.id} unlocks nothing`); p = finish(p, m.id, { now: T0 }).p; } assert.equal(unlocked(p).size, CARDS.length);
});
test("another round unlocks nothing and locks nothing", () => { const p = finish(fresh(), "a1", { now: T0 }).p, q = mark(p, "a1", { done: byId.a1.steps.map(() => false), hints: [], secs: 1 }); assert.equal(unlocked(q).size, unlocked(p).size); assert.deepEqual(gained(q, finish(q, "a1", { now: T0 + 5 }).p), []); });
test("commands are found by name, by what they are for, and by their Linux name", () => {
  assert.deepEqual(TWIN_IDS.filter(id => !cardById[id]), [], "the Linux words lead to cards that do not exist"); const top = (q, n) => search(q).slice(0, n).map(c => c.id);
  const first = { "ls -a": "gci-force", "hidden files": "gci-force", "rename a file": "ren", "how do I kill a process": "kill", "count lines": "gc-count", "add user to group": "group-add", "chmod": "icacls-grant", "static ip": "new-ip", "what is my ip": "ipconfig", "tail -f": "gc-wait", grep: "sls", "grep -r": "sls-files", awk: "split", "systemctl restart": "svc-restart", crontab: "task-register" };
  for (const [q, id] of Object.entries(first)) assert.equal(top(q, 1)[0], id, `${q}: ${top(q, 4)}`); const near = { "copy a folder": "cp-r", "disk is full": "psdrive", "delete folder": "rm-r", "open a port in the firewall": "fw-new", "restart service": "svc-restart", "what listens on port 80": "listen", "run every night": "task-trigger" };
  for (const [q, id] of Object.entries(near)) assert.ok(top(q, 4).includes(id), `${q}: ${top(q, 4)}`); for (const q of ["", "   ", "xyzzy", "how do i"]) assert.deepEqual(search(q), [], q); for (const c of CARDS) assert.ok(search(c.name).slice(0, 3).includes(c), `${c.name}: ${search(c.name).slice(0, 4).map(x => x.name)}`);
});
