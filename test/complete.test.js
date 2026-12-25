import { test } from "node:test";
import assert from "node:assert/strict";
import { Bench } from "../src/sim/headless.js";
import { OUT, complete } from "../src/sim/core/complete.js";
import { typeNames } from "../src/sim/core/objects.js";

const b = await Bench.fresh(); await b.run("$p = Get-Process", "$h = @{ Name = 1; Size = 2 }", "$s = 'abc'"); const tab = t => { const r = complete(b.sh, t, t.length); return r.options.map(o => t.slice(0, r.from) + o.text + t.slice(r.to)); }, first = t => tab(t)[0];

test("Tab finishes commands, parameters and the values that belong to them", () => {
  for (const [typed, want] of [["Get-Chi", "Get-ChildItem"], ["ls -Rec", "ls -Recurse"], ["Get-Service Spo", "Get-Service Spooler"], ["Get-Service -Name Win*, Spo", "Get-Service -Name Win*, Spooler"], ["Get-Item x -ErrorAction Si", "Get-Item x -ErrorAction SilentlyContinue"], ["Set-ExecutionPolicy Rem", "Set-ExecutionPolicy RemoteSigned"], ["New-Item x -ItemType D", "New-Item x -ItemType Directory"], ["Get-WinEvent -LogName Sec", "Get-WinEvent -LogName Security"], ["$x -li", "$x -like"], ["Get-Process | Where-Object CPU -g", "Get-Process | Where-Object CPU -GT"], ["ipconf", "ipconfig.exe"], ["$x = Get-Dat", "$x = Get-Date"], ["if (Get-Dat", "if (Get-Date"], ["foreach ($f in Get-Chi", "foreach ($f in Get-ChildItem"], ["1; Get-Dat", "1; Get-Date"], ["Get-Help about_Pip", "Get-Help about_Pipelines"], ["Get-LocalUser ta", "Get-LocalUser tala"]]) assert.equal(first(typed), want);
  assert.deepEqual(tab("Get-Process -Id 1 -I"), ["Get-Process -Id 1 -InputObject", "Get-Process -Id 1 -IncludeUserName", "Get-Process -Id 1 -InformationAction", "Get-Process -Id 1 -InformationVariable"]);
});
test("Tab knows files, folders and the registry, and puts quotes where they belong", () => {
  for (const [typed, want] of [["Get-Content C:\\Isl", "Get-Content C:\\Island"], ["cd 'C:\\Prog", "cd 'C:\\Program Files'"], ["cd C:\\Prog", "cd 'C:\\Program Files'"], [".\\Down", ".\\Downloads"], ["Get-Content Down", "Get-Content .\\Downloads"], ["cd HKLM:\\SOFTWARE\\Isl", "cd HKLM:\\SOFTWARE\\Island"], ["C:\\Prog", "& 'C:\\Program Files'"]]) assert.equal(first(typed), want); assert.deepEqual(tab("cd C:\\Island\\READ"), []); assert.deepEqual(tab("Get-Content C:\\Island\\READ"), ["Get-Content C:\\Island\\README.txt"]);
});
test("Tab knows variables, members, and what comes down the pipeline", () => {
  for (const [typed, want] of [["$env:Pat", "$env:Path"], ["$h.Si", "$h.Size"], ["$s.ToUp", "$s.ToUpper("], ["$p[0].PriorityC", "$p[0].PriorityClass"], ["(Get-Date).Ye", "(Get-Date).Year"], ["[Math]::Ro", "[Math]::Round("], ["[datet", "[datetime"], ["Get-Process | Sort-Object CP", "Get-Process | Sort-Object CPU"], ["Get-Process | Where-Object { $_.CP", "Get-Process | Where-Object { $_.CPU"], ["Get-Service | Where-Object Status -eq Running | Select-Object Name, StartT", "Get-Service | Where-Object Status -eq Running | Select-Object Name, StartType"], ["Get-ChildItem | ForEach-Object { $_.FullN", "Get-ChildItem | ForEach-Object { $_.FullName"], ["\"you are $env:USERNA", "\"you are $env:USERNAME"]]) assert.equal(first(typed), want); assert.deepEqual(tab("# Get-Chi"), []); assert.deepEqual(tab(""), []);
});
test("the types that Tab expects from a command are the ones it hands on", async () => {
  const arg = { "get-content": "C:\\Island\\README.txt", "select-string": "island C:\\Island\\README.txt", "start-job": "{ 1 }", "get-item": "C:\\Island", "get-localgroupmember": "Administrators", "get-winevent": "System -MaxEvents 1", "get-module": "-ListAvailable", "get-command": "Get-Item" }, wrong = []; await b.run("Start-ThreadJob { 1 }"); for (const [k, T] of Object.entries(OUT)) { const r = await b.run(`${/^(measure|group)-/.test(k) ? "1 | " : ""}${k} ${arg[k] ?? ""}`), t = typeNames(r.objs[0]); if (!r.objs.length || ![T].flat().some(x => t.includes(x))) wrong.push(`${k}: ${t[0]}`); } assert.deepEqual(wrong, []);
});
test("Tab never breaks, wherever the cursor stands", () => {
  const L = ["Get-Process | Where-Object { $_.CPU -gt 10 } | Format-Table Id, @{n='x'; e={ $_.WS / 1MB }} -AutoSize", "foreach ($f in Get-ChildItem *.log) { if ($f.Length -gt 5) { \"$($f.Name): $($f.Length)\" } } # done", "$x = [math]::Round((Get-Item C:\\Island).Length / 1KB, 2); 'it''s' + \"a `\"b`\" $x\""]; for (const l of L) for (let i = 0; i <= l.length; i++) { const r = complete(b.sh, l, i); assert.ok(r.from <= i && r.to >= r.from, l.slice(0, i)); }
});
