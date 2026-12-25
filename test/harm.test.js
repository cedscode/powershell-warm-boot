/** The damage rule: a step does not count while something else is broken. */
import test from "node:test";
import assert from "node:assert/strict";

import { Bench } from "../src/sim/headless.js";
import { moved, stock, tell } from "../src/game/harm.js";
import { Kit } from "../src/game/kit.js";
import { ALL } from "../src/game/missions/index.js";
import { MissionRun, prepare, step as S } from "../src/game/run.js";
import { pick, play } from "./bench.js";

const H = ["What is it called?", "One command.", "`Get-Help`"], CREW = "10 cans of peas\nNobody knows why.\n";
/** A mission only for this test, so that no chapter can change it. */
const CRATES = {
  id: "t-crates", title: "Crates", mins: 5, from: "odette", scene: "Two crates.", hook: "Done.", gotcha: "None.", eggs: [], setup: async k => { k.file("crate\\coffee.txt", "3 bags\n"); k.file("crate\\peas.txt", CREW); k.file("crate\\rust.txt", "old\n"); }, steps: [
    S("Make a folder `shelf`.", H, "New-Item shelf -ItemType Directory", "", p => p.dir("shelf")), S("Copy `crate\\coffee.txt` into it.", H, "Copy-Item crate\\coffee.txt shelf", "", p => p.has("shelf\\coffee.txt")), S("Show the group Administrators.", H, "Get-LocalGroupMember Administrators", "", p => p.like("Get-LocalGroupMember Administrators")),
    S("Stop the radio.", H, "Stop-Service RadioRelay", "", p => !p.up("RadioRelay")), S("Start the radio again.", H, "Start-Service RadioRelay", "", p => p.up("RadioRelay")), S("Move the peas to the shelf.", H, "Move-Item crate\\peas.txt shelf", "", p => p.has("shelf\\peas.txt") && !p.has("crate\\peas.txt")), S("Throw away what is rusty.", H, "Remove-Item crate\\rust.txt", "", p => !p.has("crate\\rust.txt")), S("Read the list of the peas.", H, "Get-Content shelf\\peas.txt", "", p => p.saw("Nobody knows why."))
  ]
};
/** Sit down at step n. type(line) gives { done, says, harm } for this line. */
async function at(n) { const d = await play(CRATES, n - 1); return async (...feed) => { d.said.length = 0; await d.b.run(...feed); assert.deepEqual(d.bugs, []); const s = d.said.find(x => x.t !== "won"); return { done: d.passed.includes(n - 1), says: s?.t ?? null, harm: !!s?.harm }; }; }

test("a goal that is met on a broken machine waits, and counts once the damage is undone", async () => {
  const type = await at(2); assert.deepEqual(await type("Copy-Item crate\\coffee.txt shelf; Remove-Item crate\\peas.txt"), { done: false, says: "That did it. But `crate\\peas.txt` is gone, and nobody asked for that. Rewind brings it back.", harm: true });
  assert.equal((await type("Set-Content crate\\peas.txt '10 cans of peas', 'Nobody knows why.'")).done, true);
});
test("a step about what is printed also waits, and does not have to be printed again", async () => {
  const type = await at(3), r = await type("Get-LocalGroupMember Administrators; Stop-Service IslandWeb"); assert.equal(r.done, false); assert.equal(r.says, "That did it. But `IslandWeb` is off now, and nobody asked for that. Undo that part, and it counts."); assert.equal((await type("Start-Service IslandWeb")).done, true);
});
test("damage for good is named at once, everything else when the goal is met", async () => {
  assert.deepEqual(await (await at(3))("Remove-LocalUser bea"), { done: false, says: "Careful: the account `bea` is gone, and nobody asked for that. Rewind brings it back.", harm: true }); assert.equal((await (await at(3))("Stop-Service IslandWeb")).harm, false);
});
test("damage is named once, not after every command", async () => { const type = await at(8); assert.match((await type("Remove-Item shelf\\peas.txt")).says, /^Careful: `shelf\\peas\.txt` is gone/); assert.equal((await type("Get-Date")).says, "What this step wants to see is gone now. Rewind brings it back."); });
test("what a later step still needs is missed now, and a goal that is reached early is fine", async () => {
  assert.match((await (await at(1))("New-Item shelf -ItemType Directory; Remove-Item crate\\peas.txt")).says, /`crate\\peas\.txt` is gone/); assert.equal((await (await at(2))("Copy-Item crate\\coffee.txt shelf; Move-Item crate\\peas.txt shelf")).done, true);
});
test("what the model answer puts back has to be back", async () => { const type = await at(5); assert.equal((await type("Start-Service RadioRelay; Set-Service RadioRelay -StartupType Disabled")).done, false); assert.equal((await type("Set-Service RadioRelay -StartupType Automatic")).done, true); });
test("what somebody made themselves may go again, and one more line in a file is no damage", async () => { const type = await at(2); for (const l of ["Copy-Item crate\\coffee.txt crate\\more.txt", "Remove-Item crate\\more.txt", "Add-Content crate\\peas.txt 'and a spoon'"]) assert.equal((await type(l)).harm, false, l); assert.equal((await type("Copy-Item crate\\coffee.txt shelf")).done, true); });

/** What one line breaks on a fresh machine, as the kinds and names in the stock. */
async function breaks(line, setup) { const b = await Bench.fresh(); await setup?.(new Kit(b)); await b.login(); const a = stock(b.sys); await b.run(line); assert.deepEqual(b.bugs, []); return moved(a, stock(b.sys)); }
const I = "C:\\Island";
for (const [line, want] of [
  ["Remove-LocalGroupMember Administrators ced", ["admin", "in ced administrators"]], ["Add-LocalGroupMember Administrators rafi", ["admins"]], ["Set-Service RadioRelay -StartupType Disabled; Stop-Service RadioRelay", ["up radiorelay", "start radiorelay"]], ["Stop-Service TurbineMonitor -Force", ["up turbinemonitor", "up radiorelay"]],
  ["Set-ExecutionPolicy Bypass -Force", ["policy"]], [`Remove-Item ${I}\\Harbour -Recurse -Force`, ["file c:\\island\\harbour"]], [`Set-Content ${I}\\README.txt gone`, ["text c:\\island\\readme.txt"]], [`Rename-Item ${I}\\README.txt read.me`, ["file c:\\island\\readme.txt"]], ["Remove-LocalUser bea", ["user bea"]], ["Disable-LocalUser bea", ["on bea"]],
  [`icacls ${I}\\Radio /grant Everyone:F`, ["rights c:\\island\\radio"]], [`icacls ${I}\\Radio /inheritance:r`, ["rights c:\\island\\radio"]], ["Remove-Item HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run -Recurse", ["key hklm:\\software\\microsoft\\windows\\currentversion\\run"]],
  ["Set-NetFirewallProfile -All -Enabled False", ["wall public"]], ["Disable-NetFirewallRule -Name IslandWeb-In-TCP", ["door 80"]], ["Remove-SmbShare Kitchen -Force", ["share kitchen"]], ["Unregister-ScheduledTask 'Tide Report' -Confirm:$false", ["task \\island\\tide report"]], ["Disable-ScheduledTask 'Tide Report' -TaskPath '\\Island\\'", ["plan \\island\\tide report"]]
]) test(`breaks something: ${line}`, async () => { const got = (await breaks(line)).map(k => k.replace("hkey_local_machine", "hklm:")); for (const w of want) assert.ok(got.some(k => k === w), `${w} is not in ${got.slice(0, 12).join(", ")}`); });
for (const line of ["Get-ChildItem C:\\ -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object", "New-Item x.txt; Remove-Item x.txt", "New-Item C:\\new -ItemType Directory", "New-LocalUser kim -NoPassword; Add-LocalGroupMember Users kim", "Restart-Service RadioRelay", "Restart-Service TurbineMonitor -Force", "Restart-Computer -Force", "Stop-Service TideGauge", "Start-Service TideGauge", "Set-ExecutionPolicy RemoteSigned -Force", "Set-ExecutionPolicy AllSigned -Force", "Start-Process notepad; Stop-Process -Name notepad", "Stop-Service IslandWeb; Start-Service IslandWeb", "$env:Path = ''", "Set-Location C:\\; Clear-Host", "pwsh -Command 'exit 3'", "Copy-Item C:\\Island D:\\copy -Recurse"])
  test(`breaks nothing: ${line}`, async () => assert.deepEqual(await breaks(line), []));

test("one thing is it, several things are them", () => {
  assert.match(tell({ file: ["C:\\a"] }, false), /^Careful: `C:\\a` is gone, .* Rewind brings it back\.$/); assert.match(tell({ file: ["C:\\a", "C:\\b"] }, false), /`C:\\a` and `C:\\b` are gone, .* Rewind brings them back\.$/); assert.match(tell({ file: ["C:\\a", "C:\\a\\x", "C:\\a\\y"] }, true), /^That did it\. But `C:\\a` is gone/, "only the folder is named, not what was in it");
  assert.match(tell({ text: [["C:\\hosts", ["1.2.3.4 a", "1.2.3.5 b"]]] }, false), /lost 2 lines, .* brings them back\.$/); assert.match(tell({ user: ["bea"] }, false, "A fresh machine brings"), /A fresh machine brings it back\.$/); assert.equal(tell({}, true), null); assert.match(tell({ admin: [""] }, false), /^Careful: you are no administrator any more, and nobody asked for that\.$/);
  assert.match(tell({ file: ["C:\\Users\\ced\\crate\\a.txt"] }, false), /`crate\\a\.txt` is gone/, "a path at home is said the short way"); assert.match(tell({ up: ["Spooler @REEF-01"] }, true), /`Spooler` on `REEF-01` is off now/);
});

/* ---------- however bad it gets, no step counts, nothing crashes, and every sentence makes sense ---------- */
const HAVOC = ["Remove-Item C:\\Island, C:\\Users\\ced, D:\\Backup, C:\\ProgramData -Recurse -Force", "Get-Service | Set-Service -StartupType Disabled; Get-Service | Stop-Service -Force; Get-Process | Stop-Process -Force", "Get-LocalUser | Remove-LocalUser; icacls C:\\Island /grant Everyone:F /T; icacls C:\\Users\\ced /reset /T; Remove-Item HKLM:\\SOFTWARE\\* -Recurse -Force"];
for (const m of ALL) if (pick(m.id)) test(`${m.id}: breaking everything never counts`, async () => {
  for (let i = 0; i < m.steps.length; i++) for (const line of process.env.ALL ? HAVOC : [HAVOC[(i + ALL.indexOf(m)) % HAVOC.length]]) {   // in turns, because a run takes a tenth of a second. ALL=1 tries everything
    const where = `${m.id} step ${i + 1}, ${line.slice(0, 40)}`, p = await prepare(m, i), run = new MissionRun(m, { pass: k => assert.fail(`${where}: counts for step ${k + 1}`), near: t => assert.ok(!t || !/undefined|null|NaN|\[object/.test(t), `${where} says: ${t}`), bug: e => assert.fail(`${where}: ${e.stack}`) });
    const b = new Bench(p.sys, { after: r => run.after(r, b.sys), bug: (e, c) => assert.fail(`${where}: ${c?.name}: ${e.stack}`) }); await run.start(i, p); await b.login(); Object.assign(b.sh, p.shell); await b.run(line, "A", "A", "A", "A", "A", "A");
  }
});
