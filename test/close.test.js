/** Near misses: a sensible slip gets a sentence that helps, and something unrelated gets none. */
import test from "node:test";
import assert from "node:assert/strict";
import { outline } from "../src/sim/core/parse.js";
import { Bench } from "../src/sim/headless.js";
import { Probe, keep, snapshot } from "../src/game/checks.js";
import { closeTo, pipelines } from "../src/game/close.js";
import { Kit } from "../src/game/kit.js";
import { ALL } from "../src/game/missions/index.js";
import { pick, play } from "./bench.js";

/** What Buck says to a line when `fix` is the model answer. like: the step compares what came out. */
async function say(fix, typed, { first = [], like = true } = {}) {
  const b = await Bench.fresh(); new Kit(b).file("radio.log", "one\ntwo\nthree\n"); await b.login(); for (const l of first) await b.run(l); const from = b.sh.cwd, base = snapshot(b.sys), prev = { sys: b.sys.clone(), seat: keep(b.sh) }, r = await b.run(...[typed].flat()), p = new Probe(b.sys, r, base, prev); if (like && typeof [fix].flat()[0] === "string" && r.objs.length) await p.like([fix].flat()[0]); return closeTo({ fix }, p, from);
}
const TOP = "Get-Process | Sort-Object CPU -Descending | Select-Object -First 5", RUN = "Get-Service | Where-Object Status -eq Running", LOGS = "Get-ChildItem C:\\Island -Recurse -Filter *.log", DO = { like: false };
const SAYS = [
  [TOP, "ps", "Good so far. More commands belong behind a pipe."], [TOP, "ps | sort CPU -desc", "Good so far. One more command belongs behind a pipe."], [TOP, "ps | sort CPU | select -first 5", "Good so far. `sort` is one parameter short."], [TOP, "ps | sort CPU -desc | select -first 3", "Good so far. Check what stands behind `-First`."], [TOP, "ps | sort WS -desc | select -first 5", "Good so far. Check the words after `sort`."],
  [TOP, "ps | select -first 5", "Good so far. Something is missing in front of `select`."], [TOP, "Get-Service", null], [TOP, "Get-Date", null],
  // signs from other languages
  [RUN, "Get-Service | ? { $_.Status == 'Running' }", "PowerShell has no `==`. Two things are compared with `-eq`."], [RUN, "Get-Service | ? { $_.Status = 'Running' }", "One `=` puts a value in. To compare two things, it is `-eq`."], [RUN, "Get-Service | ? { Status -eq 'Running' }", "Inside the braces, the object is called `$_`. What you ask it for comes after a dot: `$_.Status`."],
  ["Get-Process | Where-Object CPU -gt 10", "ps | ? { $_.CPU > 10 }", "`>` does not compare, it writes into a file. The word for greater than is `-gt`."], [RUN, "Get-Service | ? { $_.Status -eq 'Stopped' }", "Good so far. Check the words after `?`."],
  // parameters and words
  [LOGS, "gci C:\\Island -Recurse", "Right command, one parameter short."], [LOGS, "gci C:\\Island -Recurse -Filter *.txt", "Right command. Check what stands behind `-Filter`."], ["Get-ChildItem C:\\Island", "Get-ChildItem", "Right command. Now tell it what to work on."], ["Get-ChildItem C:\\Island", "Get-ChildItem C:\\Users", "Right command. Check the words after it."], ["Get-ChildItem C:\\Island", "Get-ChildItem C:\\Island -File", "Right command. Look at the parameters again."],
  ["Get-Service Spooler", "Get-Service w32time", "Right command. Check the words after it."], ["Get-Service Spooler", "Get-Service", "Right command. Now tell it what to work on."],
  // doing something, or only looking at it
  ["Remove-Item radio.log", "Remove-Item radio.log -WhatIf", "Right command. With `-WhatIf` it was only a rehearsal, and nothing happened yet.", DO], ["Restart-Service TurbineMonitor", "Get-Service TurbineMonitor", "That only looks at it. What should happen needs another verb than `Get`.", DO], ["Restart-Service TurbineMonitor", "Start-Service TurbineMonitor", "Right thing, other verb. What should happen to it?", DO],
  [["New-Item -ItemType Directory a", "New-Item -ItemType Directory b"], "New-Item -ItemType Directory a", "That is one part of it. There is a little more to do.", DO], [["notepad x.ps1", { edit: () => "a", say: "a" }], "notepad x.ps1", "Right command. What the file says is not it yet.", DO],
  // variables, quotes, dots and brackets
  ["$shells = 7", "7", "Good so far. It went to the screen. This time, keep it in a variable.", DO], ["$shells = 7", "shells = 7", "A variable starts with a dollar sign, also when you fill it: `$shells`.", DO], ["$shells = 7", "$shell = 7", "Good so far. Look at the name of the variable again.", DO], ["$shells = 7", "$shells = 8", "Good so far. That is the right variable. Look at what goes in.", DO],
  ['"Hello $env:USERNAME"', "'Hello $env:USERNAME'", "Single quotes take everything as it stands. Double quotes fill in the variables."], ["(Get-Process pwsh).CPU", "Get-Process pwsh", "That is one part of it. There is a little more to do."], ["(Get-Process pwsh).CPU", "(Get-Process pwsh).Id", "Good so far. Look at what stands behind the dot."],
  ["(Get-Process pwsh).CPU", "Get-Process.CPU", "Brackets around the command make one thing out of its answer. Then a dot can ask it something."], ["'tide'.ToUpper()", "'tide'", "Good so far. Something belongs behind it."], ["'tide'.ToUpper()", "'tide'.ToLower()", "Good so far. Look at what stands behind the dot."],
  // where the output goes
  ["Get-ChildItem | Out-File list.txt", "Get-ChildItem", "Good so far. One more command belongs behind a pipe.", DO], ["Get-Process > ps.txt", "Get-Process", "Good so far. It went to the screen, and not into a file.", DO], ["Get-Process | Sort-Object CPU | Format-Table Name, CPU", "Get-Process | Format-Table Name, CPU | Sort-Object CPU", "`Format-Table` only draws. Behind it there are no objects left, so it belongs at the very end."]
];
for (const [fix, line, says, o] of SAYS) test(`${[fix].flat().map(x => x.say ?? x).join(" ; ")}  <-  ${line}`, async () => assert.equal(await say(fix, line, o), says));

test("a line is read the way a person reads it", async () => {
  const b = await Bench.fresh(); await b.login(); const [[ls, where, out]] = pipelines("gci C:\\Island -r -fi *.log | ? Length -gt 5kb | Out-File 'big ones.txt'", b.sh, b.sh.cwd); assert.deepEqual([ls.name, where.name, out.name], ["Get-ChildItem", "Where-Object", "Out-File"]); assert.equal(ls.P.get("path"), "c:\\island"); assert.equal(where.P.get("filterscript"), "{$_.length -gt 5kb}"); assert.ok([...out.P.values()].includes("big ones.txt"));
  const same = (a, c) => assert.deepEqual(...[a, c].map(l => pipelines(l, b.sh, b.sh.cwd)[0].map(x => [x.name, [...x.P].sort()]))); same("Get-Process | Where-Object CPU -gt 5", "ps | ? { $_.CPU -gt 5 }"); same("Get-Process | ForEach-Object Name", "ps | % { $PSItem.Name }"); same("Get-Content .\\radio.log", "cat -Path 'C:\\Users\\ced\\radio.log'"); same("Get-ChildItem -Path C:\\Island\\ -Filter *.log", "ls C:\\Island -Filter '*.log'");
});

/* ---------- a sensible slip never meets silence ---------- */
/** The words of one command, with quotes, brackets and braces in one piece. */
const words = src => src.match(/(?:'[^']*'|"[^"]*"|\{(?:[^{}]|\{[^{}]*\})*\}|\((?:[^()]|\([^()]*\))*\)|[^\s'"{(]+)+/g) ?? [];
/** The right answer without its last pipe, its last parameter or its last word. */
function slips(fix, sh) {
  if (/[\n;]|^\s*[$([@'"\d]|\b(?:if|foreach|for|while|function|param|try)\b\s*[({]/.test(fix)) return []; const P = outline(fix, sh); if (P.length !== 1) return []; const L = P[0].stages.map(s => s.src.trim()), out = []; if (L.length > 1) out.push(L.slice(0, -1).join(" | "));
  const W = words(L.at(-1)), put = (...drop) => out.push([...L.slice(0, -1), W.filter((_, i) => !drop.includes(i)).join(" ")].join(" | ")), par = W.findLastIndex((w, i) => i && /^-[a-z]\w*$/i.test(w)), free = W.findLastIndex((w, i) => i && !/^-[a-z]|^>|,$/i.test(w) && !/^-[a-z]\w*$|^>|,$/i.test(W[i - 1]) && w !== "|");
  if (par > 0) put(...W[par + 1] && !/^-[a-z]/i.test(W[par + 1]) && !OPS.test(W[par]) ? [par, par + 1] : [par]); if (free > 0 && !W.some(w => OPS.test(w))) put(free); return out;
}
const OPS = /^-[ci]?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|in|notin|split|join|replace|f|and|or|not)$/i, STOP = /^(?:exit|Restart-Computer|Enter-PSSession|ssh|cmd|pwsh|notepad|help)\b/i;
for (const m of ALL) if (!m.boss && pick(m.id)) test(`${m.id} answers every near miss`, async () => {
  const quiet = []; for (const [i, s] of m.steps.entries()) { const fix = [s.fix].flat()[0]; if (typeof fix !== "string" || STOP.test(fix)) continue; const { b } = await play(m, i); for (const line of new Set(slips(fix, b.sh))) { const d = await play(m, i); await d.b.run(line, "", ""); assert.deepEqual(d.bugs, []); if (!d.passed.includes(i) && !d.said.some(x => x.t)) quiet.push(`step ${i + 1}: ${line}`); } } assert.deepEqual(quiet, []);
});
