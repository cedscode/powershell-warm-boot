/** Sits down at the terminal and types every mission from start to finish, key by key. */
import test from "node:test";
import assert from "node:assert/strict";
import { step as S } from "../src/game/run.js";
import { ALL, byId } from "../src/game/missions/index.js";
import { Play } from "../src/game/play.js";
import { pick } from "./bench.js";

const wait = ms => new Promise(r => setTimeout(r, ms)), text = (p, n = 14) => p.desk.tty.lines.slice(-n).map(l => l.parts.map(x => x.t).join("")).join("\n");
/** Wait until the terminal wants something: a prompt, a full-screen program, or a running command. */
async function ready(p, { running = false } = {}) { for (let i = 0; i < 2000; i++) { const t = p.desk?.tty; if (t && p.ready && (t.input || t.screen || (running && t.busy))) return t; await wait(i < 40 ? 0 : 3); } throw new Error("the terminal never came back"); }
async function enter(p, x) {
  const t = await ready(p, { running: !!x?.press }); t.pace = 0; if (x?.press) { t.key("Ctrl+c"); await wait(0); return; }
  if (typeof x === "object") { for (let i = 0; i < 400 && !t.screen?.ed; i++) await wait(1); const { ed } = t.screen, next = typeof x.edit === "function" ? x.edit(ed.L.join("\n"), p.desk.sys) : x.edit; t.key("Ctrl+a"); t.key("Delete"); t.paste(next.replace(/\n$/, "")); t.key("Ctrl+s"); t.key("Ctrl+q"); for (let i = 0; i < 400 && t.screen; i++) await wait(1); return; }
  if (x.includes("\n")) t.paste(x); else for (const ch of x) t.key(ch); t.key("Enter"); await wait(0);
}
/** Close whatever a model answer leaves open: a page of help, or a file that is being watched. */
async function tidy(p) { for (let i = 0; i < 900; i++) { const t = await ready(p, { running: true }); if (t.screen && !t.screen.ed) t.key("q"); else if (t.busy && !t.input) { if (!Number.isFinite(t.busy.ms)) t.key("Ctrl+c"); } else return; await wait(1); } }
/** Type these lines and wait until the terminal is quiet again. */
async function type(p, ...L) { for (const x of L) await enter(p, x); await tidy(p); await wait(5); await tidy(p); }
const sit = async (t, m, o = {}) => { const p = new Play(m, { calm: true, ...o }); t.after(() => p.close()); await p.open(); return p; };

for (const m of ALL) if (pick(m.id)) test(`${m.id} ${m.title}: typed on the real terminal`, { timeout: 30000 }, async t => {
  const saves = []; let won = null; const p = await sit(t, m, { onSave: s => saves.push(s), onWin: r => { won = r; } });
  for (const [i, s] of m.steps.entries()) { if (p.done[i]) continue; if (m.boss) p.pick(i); for (const x of [s.fix].flat()) await enter(p, x); await tidy(p); for (let k = 0; k < 60 && !p.done[i]; k++) { await wait(2); await tidy(p); } assert.ok(p.done[i], `step ${i + 1} (${s.goal}) did not pass:\n${text(p)}`); }
  assert.ok(won, "won"); assert.ok(saves.at(-1).done.every(Boolean)); assert.deepEqual(p.desk.bugs, []);
});

const H = ["Where are you?", "One command.", "`Get-Location`"], SHORT = { id: "t-short", title: "Short", mins: 5, from: "tala", scene: "x", hook: "x", gotcha: "x", eggs: [], setup: async () => {}, steps: [S("Print the folder you are in.", H, "Get-Location", "That is your place.", p => p.ran("Get-Location")), S("Show the services.", H, "Get-Service", "These are the services.", p => p.like("Get-Service")), S("Show the radio.", H, "Get-Service RadioRelay", "It relays.", p => p.like("Get-Service RadioRelay"))] };
test("hints open one at a time and end with the answer, and rewind comes back to the same step", async t => {
  const p = await sit(t, SHORT); assert.equal(p.say.kind, "hello"); await type(p, "pwd"); assert.equal(p.i, 1); assert.deepEqual([p.say.kind, p.say.text], ["why", "That is your place."]); for (let i = 0; i < 9; i++) p.hint(); assert.equal(p.hints[1], H.length + 1); await p.rewind(); assert.equal(p.i, 1); assert.equal(p.hints[1], 4); assert.deepEqual(p.done, [true, false, false]); assert.ok((await ready(p)).input);
});
test("the first mission says what to do, and typing makes the greeting go", async t => { const p = await sit(t, byId.a1); assert.match(p.say.text, /Type it into the terminal, and press Enter\.$/); assert.equal(p.typed, false); await type(p, "Get-Date"); assert.equal(p.typed, true); });
test("a tip comes after the error, and `hint` is a hint", async t => {
  const p = await sit(t, SHORT); await type(p, "grep x"); const out = text(p, 30); assert.match(out, /is not recognized/); assert.match(out, /Select-String/); assert.ok(out.search(/is not recognized/) < out.search(/Select-String/)); await type(p, "hint"); assert.equal(p.say.kind, "hint"); assert.equal(p.hints[0], 1);
});
test("near misses are answered, and after three of them there is an offer", async t => {
  const p = await sit(t, SHORT, { saved: { done: [true, false, false], hints: [], looks: [], secs: 40 } }); assert.match(p.say.text, /^Welcome back\./); assert.equal(p.i, 1); await type(p, "Get-Service RadioRelay"); assert.equal(p.say.kind, "near"); for (const x of ["Get-Date", "Get-Random", "Get-Date"]) await type(p, x); assert.equal(p.say.kind, "offer"); assert.equal(p.secs >= 40, true);
});
test("a command that waits for something says so", async t => { const p = await sit(t, SHORT); await enter(p, "Remove-Item"); await wait(30); p.desk.look(Date.now() + 9000); assert.match(text(p), /cannot start without this/); p.desk.tty.key("Ctrl+c"); await tidy(p); p.desk.tty.paste("Get-Date |"); p.desk.tty.key("Enter"); await wait(20); p.desk.look(Date.now() + 9000); assert.match(text(p), /The >> waits for the rest/); });
test("exit is friendly, a restart brings the prompt back, and a wrecked machine is noticed", { timeout: 20000 }, async t => {
  const p = await sit(t, SHORT); await type(p, "exit"); assert.match(text(p), /ferry|Buck|Signed/); await type(p, "Restart-Computer -Force"); for (let i = 0; i < 400 && !p.desk.tty.input; i++) await wait(10); assert.ok(p.desk.tty.input); await type(p, "pwd"); assert.equal(p.i, 1);
  p.desk.sys.s.dead = true; await type(p, "Get-Date"); assert.ok(p.lost); assert.equal(p.say.kind, "lost"); await p.rewind(); assert.ok(!p.lost); assert.equal(p.i, 1); await type(p, "Get-ChildItem C:\\"); assert.match(text(p, 30), /Island/); assert.deepEqual(p.desk.bugs, []);
});
test("the next round is from memory, and a look into the command book counts there", async t => { const p = await sit(t, SHORT, { again: true }); assert.notEqual(p.say.text, ""); p.look(); assert.deepEqual(p.looks, [true, false, false]); const q = await sit(t, SHORT); q.look(); assert.deepEqual(q.looks, [false, false, false]); });
