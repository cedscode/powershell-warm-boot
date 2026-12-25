/** Storm watch: a healthy board, every fault lights a lamp, and the way of a pro puts it out. */
import test from "node:test";
import assert from "node:assert/strict";
import { CMDS } from "../src/sim/core/registry.js";
import { Bench } from "../src/sim/headless.js";
import { sit } from "../src/game/checks.js";
import { FAULTS, ROWS, board, guard, island, nightWith, pickFault } from "../src/game/faults.js";
import { Kit } from "../src/game/kit.js";
import { PODS } from "../src/game/missions/index.js";

/** The report of the night asks a web page, so its lamp can only be right when there is a command for that. */
const web = CMDS.has("invoke-restmethod"), red = L => L.filter(l => l.bad && (web || l.id !== "jobs" || !/Tide Report/.test(l.bad))).map(l => `${l.id}: ${l.bad}`);
/** A night with this fault: type(line) gives the lamps that are red then. */
async function night(f) { const sys = await nightWith(f), rest = guard(f, sys), bugs = [], b = await sit(sys); b.con.hooks.bug = e => bugs.push(e.stack); return { b, bugs, now: async () => red(await board(b.sys, rest)), type: async (...L) => { await b.run(...L); return red(await board(b.sys, rest)); } }; }

test("a good night: every lamp is green, and looking at them changes nothing", async () => { const b = await Bench.fresh(); await island(new Kit(b)); const was = JSON.stringify(Object.values(b.sys.s.events).map(L => L.length)); assert.deepEqual(red(await board(b.sys)), []); assert.equal(JSON.stringify(Object.values(b.sys.s.events).map(L => L.length)), was); assert.deepEqual((await board(b.sys)).map(l => l.id), ROWS.map(l => l.id)); });

/* ---------- the list ---------- */
for (const f of FAULTS) test(`storm watch ${f.id}: ${f.title}`, async () => {
  const n = await night(f), before = await n.now(); assert.ok(before.length, "no lamp is red"); const after = await n.type(...f.path); assert.deepEqual(n.bugs, []); assert.deepEqual(after, [], `still red after the path. Before: ${before.join(", ")}\n${n.b.io.text.slice(-900)}`); if (process.env.SHOW) console.log(f.id.padEnd(10), before.join(" | "));
});
test("every fault is told in plain words", () => {
  assert.equal(new Set(FAULTS.map(f => f.id)).size, FAULTS.length, "an id is used twice"); for (const f of FAULTS) { assert.ok(f.pods.length && f.pods.every(p => PODS.some(x => x.id === p)), `${f.id}: ${f.pods}`); assert.ok(f.path.length, f.id); for (const t of [f.title, f.clue, f.root]) { assert.ok(t, f.id); assert.doesNotMatch(t, /[\u2014\u2013]|\p{Extended_Pictographic}/u, t); assert.equal((t.match(/`/g) ?? []).length % 2, 0, t); assert.doesNotMatch(t.replace(/`[^`]*`/g, ""), /\b(?:simply|just|obviously)\b/i, t); } }
});

/* ---------- the board itself, with faults that are only made for this test ---------- */
const F = (setup, path = [], more = {}) => ({ id: "x", title: "x", pods: ["turbine"], clue: "x", root: "x", path, setup, ...more });
for (const [name, setup, lamps, ...path] of [
  ["a service that nobody switched on", k => k.ps("Stop-Service IslandWeb", "Set-Service IslandWeb -StartupType Disabled"), ["web"], "Set-Service IslandWeb -StartupType Automatic", "Start-Service IslandWeb"], ["a service that others need", k => k.ps("Stop-Service TurbineMonitor -Force"), ["power", "radio"], "Start-Service RadioRelay"],
  ["a huge file", k => { k.big("C:\\Island\\Logs\\debug.log", 34 * 2 ** 30); }, ["disk"], "Remove-Item C:\\Island\\Logs\\debug.log"], ["a busy guest", k => { k.proc({ name: "primes", load: 3.8, user: "rafi" }); }, ["cpu"], "Stop-Process -Name primes -Force"], ["a hungry program", k => { k.proc({ name: "crabcam", ws: 11.6 * 2 ** 30, user: "bea" }); }, ["mem"], "Stop-Process -Name crabcam -Force"],
  ["an account that is off", k => k.ps("Disable-LocalUser rafi"), ["crew"], "Enable-LocalUser rafi"], ["a group without its member", k => k.ps("Remove-LocalGroupMember 'Remote Desktop Users' tala"), ["crew"], "Add-LocalGroupMember 'Remote Desktop Users' tala"], ["a closed kitchen", k => k.ps("icacls C:\\Island\\Kitchen /remove odette"), ["files"], "icacls C:\\Island\\Kitchen /grant 'odette:(OI)(CI)M'"], ["a clock that stands still", k => k.ps("Stop-Service W32Time", "Set-Service W32Time -StartupType Disabled"), ["clock"], "Set-Service W32Time -StartupType Automatic", "Start-Service W32Time"]
]) test(`the board notices ${name}`, async () => { const f = F(setup, path, { free: ["file C:\\Island\\Logs\\debug.log", "process primes", "process crabcam"] }), n = await night(f); assert.deepEqual((await n.now()).map(x => x.split(":")[0]).filter(id => id !== "boot"), lamps); assert.deepEqual(await n.type(...path), [], n.b.io.text.slice(-400)); assert.deepEqual(n.bugs, []); });
for (const [name, broken, lamp] of [["a closed port", s => { s.fw.rules.find(r => r.name === "IslandWeb-In-TCP").on = false; }, "web"], ["a wrong name server", s => { s.net.adapters[0].dns = ["10.50.0.99"]; }, "names"], ["a gateway that is not there", s => { s.net.adapters[0].gw = "10.50.0.254"; }, "line"], ["a reef that does not answer", s => { s.remotes["REEF-01"].off = true; }, "reef"], ["night tasks that nobody starts", s => { s.svc.schedule.state = "Stopped"; }, "jobs"]]) test(`the board notices ${name}`, async () => { const n = await night(F(k => broken(k.sys.s))); assert.ok((await n.now()).some(x => x.startsWith(`${lamp}:`)), (await n.now()).join(" | ")); });
test("a repair that a restart would undo leaves the last lamp red", async () => { const n = await night(F(k => k.ps("Stop-Service IslandWeb", "Set-Service IslandWeb -StartupType Disabled"), ["Set-Service IslandWeb -StartupType Automatic", "Start-Service IslandWeb"])); assert.deepEqual(await n.type("Set-Service IslandWeb -StartupType Manual", "Start-Service IslandWeb"), ["boot: then broken: Island page"]); assert.deepEqual(await n.type("Set-Service IslandWeb -StartupType Automatic"), []); });
test("damage that no lamp watches lights the lamp for the rest", async () => { const n = await night(F(k => k.ps("Stop-Service IslandWeb"), ["Start-Service IslandWeb"])); const L = await n.type("Start-Service IslandWeb", "Remove-Item C:\\Island\\Harbour -Recurse -Force"); assert.equal(L.length, 1); assert.match(L[0], /^rest: Careful: `C:\\Island\\Harbour` is gone, and nobody asked for that\. Starting the watch over brings it back\.$/); });
test("a machine that is gone for good still has a board", async () => { const b = await Bench.fresh(); b.sys.s.dead = true; const B = await board(b.sys); assert.deepEqual(B.map(l => l.id), ROWS.map(l => l.id)); assert.equal(B.at(-1).bad, "does not start"); });
test("faults come from huts you know, and do not repeat at once", () => {
  if (!FAULTS.length) { assert.equal(pickFault(["turbine"], []), null); return; } const pods = new Set(FAULTS.flatMap(f => f.pods)); for (const pod of pods) { const mine = FAULTS.filter(f => f.pods.includes(pod)), recent = mine.slice(1).map(f => f.id); for (let i = 0; i < 20; i++) { const f = pickFault([pod], recent, () => i / 20); assert.equal(f.id, mine[0].id); } } assert.ok(pickFault([], [])); assert.ok(FAULTS.some(f => f.easy), "somebody new needs an easy one");
});
