/** Recall questions: the right answer counts, whatever was typed before it, and breaking something does not. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { EGGS, PODS, eggById } from "../src/game/missions/index.js";
import { sit } from "../src/game/checks.js";
import { Quiz, machineFor } from "../src/game/pool.js";
import { pick } from "./bench.js";

const COLS = +(process.env.COLS ?? 72);   // not the width of the other tests
/** Sit down at a question. type(line, …answers) gives { good, oops }, and type.near is what was said about a wrong try. */
async function ask(egg) { const before = await machineFor(egg), b = await sit(before, null, COLS), q = new Quiz(egg, before); let v = null; b.con.hooks.after = async r => { v = await q.after(r, b.sys); }; const type = async (...feed) => { await b.run(...feed); const { near, ...rest } = v; type.near = near; return rest; }; return type; }
const Q = (fix, more = {}) => ({ id: "x", name: "x", ask: "x", fix, ...more }), YES = { good: true, oops: null }, NO = { good: false, oops: null };
/** Type lines one after the other: the answers, and what was said about each of them. */
async function talk(egg, ...L) { const type = await ask(egg), out = []; for (const l of L) { const v = await type(...[l].flat()); out.push(v.good ? "good" : v.oops ?? type.near); } return out; }

for (const e of EGGS) if (pick(e.mission)) test(`recall ${e.id}: other commands first do no harm`, async () => {
  const type = await ask(e); for (const x of ["New-Item zzz.txt -Value x", "$zzz = 5", "Get-Date -Format yyyy", "Get-Content nope.txt"]) assert.deepEqual(await type(x), NO, x); const L = [e.fix].flat(), apart = L.every(x => typeof x === "string" && x), reply = x => /^[yna]$/i.test(x); let r = null; for (const x of apart ? L.reduce((G, x) => { if (reply(x) && G.length) G.at(-1).push(x); else G.push([x]); return G; }, []) : [L]) { r = await type(...x); if (r.good) break; } assert.deepEqual(r, YES);
});
test("a question about what is shown takes every line that shows the same", async () => {
  const top = Q("Get-Process | Sort-Object CPU -Descending | Select-Object -First 5"); assert.deepEqual(await talk(top, "ps | sort CPU -desc | select -f 5"), ["good"]); assert.deepEqual(await talk(top, "gps | sort { $_.CPU } -Descending | select -First 5 | ft Name, CPU"), ["good"]);
  assert.deepEqual(await talk(top, "ps | sort CPU | select -Last 5", "ps", "ps | sort CPU -Descending | select -First 4"), ["Good so far. `sort` is one parameter short.", "Good so far. More commands belong behind a pipe.", "Good so far. Check what stands behind `-First`."]); assert.deepEqual(await talk(Q("foreach ($s in 1..3) { $s * 2 }"), "foreach ($x in 1..3) { $x * 2 }"), ["good"], "the name of a loop variable is a matter of taste");
});
test("it does not count when the answer also changes something", async () => { const file = "C:\\Island\\README.txt", type = await ask(Q(`Get-Content ${file}`)); assert.equal((await type(`Get-Content ${file}; Set-Content ${file} gone`)).good, false); });
test("a question about something that is done looks at the machine, also after a wrong try", async () => {
  assert.deepEqual(await talk(Q("New-Item shells -ItemType Directory"), "New-Item shells", "Remove-Item shells", "mkdir shells"), ["Right command, one parameter short.", "Right thing, other verb. What should happen to it?", "good"]); assert.deepEqual(await talk(Q("Stop-Service RadioRelay"), "Stop-Service TideGauge", "Stop-Service RadioRelay"), ["Right command. Check the words after it.", "good"]);
  assert.deepEqual(await talk(Q("Restart-Service RadioRelay"), "Get-Service RadioRelay", "Restart-Service RadioRelay"), ["That only looks at it. What should happen needs another verb than `Get`.", "good"], "nothing is different afterwards, so the words decide");
});
test("a question about this window: a variable, a folder, the environment, an alias, a function", async () => {
  for (const [fix, ...L] of [["$shells = 7", "$shells = 8", "$shells = 3 + 4"], ["Set-Location C:\\Island\\Web", "Get-ChildItem C:\\Island\\Web", "cd C:\\Island\\Web"], ["$env:TIDE = 'high'", "$env:TIDE = 'low'", "$env:tide = \"high\""], ["Set-Alias ll Get-ChildItem", "Set-Alias l Get-ChildItem", "Set-Alias ll gci"], ["function tide { 'high' }", "function tide { 'low' }", "function tide {\n  \"high\"\n}"]]) { const out = await talk(Q(fix), ...L); assert.notEqual(out[0], "good", `${L[0]} for ${fix}`); assert.equal(out.at(-1), "good", `${L[1]} for ${fix}`); }
});
test("breaking something on the way is named, and it counts as soon as the damage is undone", async () => {
  const out = await talk(Q("Stop-Service RadioRelay"), "Stop-Service TurbineMonitor -Force", "Start-Service TurbineMonitor"); assert.match(out[0], /^Careful: `TurbineMonitor` is off now, and nobody asked for that\./); assert.equal(out[1], "good");
  assert.match((await talk(Q("Get-Content C:\\Island\\README.txt"), "Remove-Item C:\\Island\\README.txt"))[0], /is gone, and nobody asked for that\. A fresh machine brings it back\.$/);
});
test("looking around is no wrong try, and same() has the last word", async () => { assert.deepEqual(await talk(Q("Get-Service Spooler"), "Get-ChildItem", "Get-Date"), [null, null]); assert.deepEqual(await talk(Q("Get-Date", { same: p => p.ran("Get-Random") }), "Get-Date", "Get-Random"), [null, "good"]); });

/* ---------- test/answers/<chapter>.json, "recall": { right: { id: [answer] }, wrong: { … } } ---------- */
for (const pod of PODS) { const file = new URL(`./answers/${pod.id}.json`, import.meta.url), SHEET = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).recall ?? {} : {}; for (const [kind, want] of [["wrong", false], ["right", true]]) for (const [id, L] of Object.entries(SHEET[kind] ?? {})) if (pick(eggById[id]?.mission ?? id)) test(`recall ${id}: ${want ? "other ways to say it count" : "wrong answers do not count"}`, async () => { assert.ok(eggById[id], "no such question"); for (const x of L) assert.equal((await talk(eggById[id], ...[x].flat(1))).includes("good"), want, JSON.stringify(x)); }); }
