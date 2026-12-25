import { test } from "node:test";
import assert from "node:assert/strict";
import { shell } from "./shell.js";

test("a job runs beside the prompt, keeps its results once, and goes away on demand", async () => {
  const say = await shell(); assert.match(await say("Start-Job { Start-Sleep 9; 'fed the cat' }"), /1\s+Job1\s+BackgroundJob\s+Running\s+True\s+localhost/); assert.equal(await say("(Get-Job 1).State"), "Running"); await say("Start-Sleep 9"); assert.equal(await say("(Get-Job 1).State; (Get-Job 1).HasMoreData"), "Completed\nTrue");
  assert.equal(await say("Receive-Job 1 -Keep"), "fed the cat"); assert.equal(await say("Receive-Job 1"), "fed the cat"); assert.equal(await say("Receive-Job 1"), ""); assert.equal(await say("(Get-Job 1).HasMoreData"), "False"); await say("Remove-Job 1"); assert.equal(await say("Get-Job"), "");
});
test("jobs count by two, thread jobs by one, and a job sees only what $using: brings along", async () => {
  const say = await shell(); await say("$n = 4", "$a = Start-Job { $n; $using:n }", "$b = Start-ThreadJob { $using:n * 2 }", "$c = Start-Job -Name last { 1 }"); assert.equal(await say("$a.Id, $b.Id, $c.Id, $c.Name -join ' '"), "1 3 4 last"); assert.equal(await say("$a, $b | Wait-Job | Receive-Job"), "4\n8"); assert.match(await say("Start-Job { $using:nope }"), /The value of the using variable '\$using:nope' cannot be retrieved/);
  assert.equal(await say("$k = $n * 3 &", "$k | Receive-Job -Wait"), "12");
});
test("errors stay in the job until somebody receives it", async () => {
  const say = await shell(); await say("$j = Start-Job { Get-Item C:\\nope; throw 'boom' }", "Start-Sleep 5"); assert.equal(await say("$j.State; $Error.Count"), "Failed\n0"); const t = await say("$j | Receive-Job"); assert.match(t, /Cannot find path 'C:\\nope'/); assert.match(t, /boom/); assert.equal(await say("$Error.Count"), "2");
});
test("stop, force, timeouts and a job that asks a question", async () => {
  const say = await shell(); await say("$j = Start-Job { while ($true) { 'tick'; Start-Sleep 1 } }"); assert.match(await say("$j | Remove-Job"), /because the job is not finished/); assert.equal(await say("$j | Wait-Job -Timeout 3"), ""); await say("Stop-Job $j"); assert.equal(await say("$j.State; @(Receive-Job $j).Count -gt 2"), "Stopped\nTrue"); assert.equal(await say("@(Get-Process pwsh).Count"), "1");
  await say("$k = Start-Job { while ($true) { } }"); assert.equal(await say("$k.State; Remove-Job $k -Force; @(Get-Job).Count"), "Running\n1"); assert.match(await say("Start-Job { Read-Host 'name' } | Wait-Job"), /blocked waiting for user interaction/); assert.match(await say("Wait-Job 99"), /cannot find a job with the job ID 99/); assert.match(await say("Receive-Job 1 -AutoRemoveJob"), /cannot be used without the Wait parameter/);
});
test("results of a job are copies: the values arrive, the methods do not", async () => {
  const say = await shell(); assert.equal(await say("(Start-Job { Get-Service Spooler } | Receive-Job -Wait).GetType().Name"), "PSObject"); assert.match(await say("(Start-Job { Get-Service Spooler } | Receive-Job -Wait).Stop()"), /\[Deserialized\.System\.Service\.ServiceController#StartupType\] does not contain a method named 'Stop'/); assert.match(await say("Start-Job { [pscustomobject]@{ A = 1 } } | Receive-Job -Wait"), /^A\s+: 1\nRunspaceId : [0-9a-f-]{36}$/);
});

test("a command on other machines names where each answer comes from", async () => {
  const say = await shell(); assert.equal(await say("(Invoke-Command REEF-01 { hostname })"), "REEF-01"); assert.equal(await say("Invoke-Command REEF-01, LIGHT-01 { Get-Service WinRM } | Sort-Object PSComputerName | ForEach-Object { \"$($_.PSComputerName) $($_.Status)\" }"), "LIGHT-01 Running\nREEF-01 Running"); assert.equal(await say("$x = 3; Invoke-Command REEF-01 { \"[$x][$using:x]\" }"), "[][3]"); assert.equal(await say("Invoke-Command REEF-01 { param($a) $a * 2 } -ArgumentList 21"), "42");
  const t = await say("Invoke-Command REEF-01, NOWHERE { 'here' }"); assert.match(t, /^here/); assert.match(t, /\[NOWHERE\] Connecting to remote server NOWHERE failed/); assert.equal(await say("Invoke-Command { 1 + 1 }"), "2"); assert.match(await say("Invoke-Command REEF-01 { Get-Item C:\\nope }"), /^Get-Item: Cannot find path 'C:\\nope'/);
});
test("a prompt on another machine, and back", async () => {
  const say = await shell(); await say("$x = 'home'"); await say("Enter-PSSession LIGHT-01"); assert.equal(await say("hostname; $PWD.Path; \"[$x]\""), "LIGHT-01\nC:\\Users\\ced\\Documents\n[]"); assert.match(await say("Enter-PSSession REEF-01"), /cannot use the Enter-PSSession cmdlet to enter another PSSession/); assert.match(await say("Invoke-Command REEF-01 { 1 }"), /Access is denied/); await say("Exit-PSSession"); assert.equal(await say("hostname; $x"), "KEY-SRV01\nhome"); assert.match(await say("Enter-PSSession NOWHERE"), /^Enter-PSSession: Connecting to remote server NOWHERE failed/);
});
test("an open session remembers, and breaks when its machine restarts", async () => {
  const say = await shell(); await say("$s = New-PSSession REEF-01 -Name reef"); await say("Invoke-Command $s { $fish = 12; Set-Location C:\\Island }"); assert.equal(await say("Invoke-Command $s { $fish; $PWD.Path }"), "12\nC:\\Island"); assert.match(await say("Get-PSSession"), /1 reef\s+WSMan\s+REEF-01\s+RemoteMachine\s+Opened\s+PowerShell\.7\s+Available/); assert.equal(await say("@(Invoke-Command REEF-01 { Get-Process wsmprovhost }).Count"), "2");
  await say("Restart-Computer REEF-01 -Force"); assert.equal(await say("$s.State"), "Broken"); assert.match(await say("Invoke-Command $s { 1 }"), /broken/); await say("$s | Remove-PSSession"); assert.equal(await say("@(Get-PSSession).Count"), "0"); await say("Start-Sleep 90"); assert.equal(await say("Invoke-Command REEF-01 { 'back' }"), "back");
});
test("a closed door keeps everybody out: no WinRM, no way in", async () => {
  const say = await shell(); await say("Invoke-Command REEF-01 { Stop-Service WinRM -Force }"); assert.match(await say("Invoke-Command REEF-01 { 1 }"), /Connecting to remote server REEF-01 failed/); assert.match(await say("Test-WSMan REEF-01"), /WSManFault/); assert.match(await say("Test-WSMan LIGHT-01"), /ProductVendor\s+: Microsoft Corporation/);
});
test("the same work on several machines as one job", async () => { const say = await shell(); await say("$j = Invoke-Command REEF-01, LIGHT-01 { hostname } -AsJob"); assert.equal(await say("$j.Location; $j.ChildJobs.Count"), "REEF-01,LIGHT-01\n2"); assert.equal(await say("$j | Wait-Job | Receive-Job | Sort-Object"), "LIGHT-01\nREEF-01"); });
