/* The small rules of the language that people meet every day. Each line was run in a real Windows PowerShell 5.1, too. Where the two differ, version 7 is right: the word in front of an error, some texts of .NET, and an hour times 3. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, shell } from "./shell.js";

test("nothing: $null swallows output, has a count of 0, and is smaller than 0 but larger than -1", async () => {
  await all(assert, [
    ["$null = 1..3; 'quiet'", "quiet"], ["$null = Get-Service; 'quiet'", "quiet"], ["$first, $null = 'a','b'; $first", "a"], ["$null", ""],
    ["(Get-ChildItem C:\\Windows\\*.xyz).Count", "0"], ["if ((Get-Service nope*).Count -eq 0) { 'none' }", "none"], ["$null.Length", "0"], ["(1,$null,2 | Select-Object).Count", "2"],
    ["0 -gt $null; $null -lt 0; $null -lt -1; $null -eq 0", "True\nTrue\nFalse\nFalse"], ["$null + 5; $null + 'a'; 5 + $null", "5\na\n5"], ["($null * 5) -eq $null", "True"],
  ]);
});
test("-join and -split in front take one thing, unless there are brackets", async () => {
  await all(assert, [["-join 'a','b'", "a\nb"], ["-join ('a','b')", "ab"], ["-split 'a b','c d'", "a\nb\nc d"], ["(-split ' a  b ').Count", "2"], ["[string] -join (1,2)", "12"], ["[int] -5", "-5"], ["[int]-'5' + 1", "-4"], ["'5' + 3; 3 + '5'; '5' * 3", "53\n8\n555"], ["3 + '1KB'; 3 + '1,000'", "1027\n1003"]]);
});
test("a value that does not fit says what it is and what was wanted", async () => {
  await all(assert, [
    ["[int]'x'", `InvalidArgument: Cannot convert value "x" to type "System.Int32". Error: "The input string 'x' was not in a correct format."`], ["[int]@(1,2)", `InvalidArgument: Cannot convert the "System.Object[]" value of type "System.Object[]" to type "System.Int32".`],
    ["[int]'1KB'", /Cannot convert value "1KB" to type "System\.Int32"/], ["[byte]300", /Value was either too large or too small for an unsigned byte\./], ["[datetime]$null", 'InvalidArgument: Cannot convert null to type "System.DateTime".'],
    ["[datetime]'abc'", /The string 'abc' was not recognized as a valid DateTime\. There is an unknown word starting at index '0'\./], ["[timespan]'25:00'", /at least one of the numeric components is out of range/], ["([timespan]'100:20:30').ToString()", "100.20:30:00"],
    ["[regex]'('", /Invalid pattern '\(' at offset 1\. Not enough \)'s\./], ["1,2 | ForEach-Object { 10 / ($_ - 1) }", /Attempted to divide by zero\.[^]*10$/], ["$Error[0].Exception.GetType().Name", "RuntimeException"],
    ["try { [int]'x' } catch { $_.Exception.InnerException.GetType().Name }", "PSInvalidCastException"], ["0xFFFFFFFF; [long]'0xFFFFFFFF'", "-1\n4294967295"],
  ]);
});
test("calculating with dates needs a length of time", async () => {
  await all(assert, [
    ["(Get-Date) - 7", 'MethodException: Multiple ambiguous overloads found for "op_Subtraction" and the argument count: "2".'], ["(Get-Date) - $null", 'MethodException: Cannot find an overload for "op_Subtraction" and the argument count: "2".'],
    ["(Get-Date) + 'abc'", /Cannot convert argument "1", with value: "abc", for "op_Addition" to type "System\.TimeSpan"/], ["(([datetime]'2026-06-21') - ([datetime]'2026-06-14')).Days", "7"], ["(([datetime]'2026-06-21') - (New-TimeSpan -Days 7)).ToString('yyyy-MM-dd')", "2026-06-14"],
    ["((New-TimeSpan -Hours 1) * 3).TotalHours", "3"], ["(Get-Date).AddDays(-7) -lt (Get-Date)", "True"],
  ]);
});
test("names of an enumeration: the beginning is enough, several go together, and -band picks one", async () => {
  await all(assert, [
    ["[DayOfWeek]'Mon'; [DayOfWeek]'Monday' + 1", "Monday\nTuesday"], ["[DayOfWeek]'T'", /too similar or identical to the following enumerator names: Tuesday, Thursday\./], ["[DayOfWeek]9", /The possible enumeration values are "Sunday,Monday,/],
    ["[IO.FileAttributes]'Hidden, System'; [IO.FileAttributes]3; [system.int32]'5'", "Hidden, System\nReadOnly, Hidden\n5"], ["([IO.FileAttributes]'Hidden, System') -band 'Hidden'", "Hidden"], ["if ((Get-Item C:\\Windows).Attributes -band 'Directory') { 'a folder' }", "a folder"], ["(Get-Item C:\\Windows).Attributes.HasFlag([IO.FileAttributes]::Hidden)", "False"],
  ]);
});
test("larger than and smaller than work only for things that have an order", async () => {
  await all(assert, [
    ["(Get-Process -Id $PID) -gt 5", 'InvalidOperation: Cannot compare "System.Diagnostics.Process (pwsh)" because it is not IComparable.'], ["[pscustomobject]@{ a = 1 } -gt 5", /because the objects are not the same type or the object "@\{a=1\}" does not implement "IComparable"\./], ["5 -gt 'abc'", /Cannot convert value "abc" to type "System\.Int32"/],
    ["'10' -gt 9; 10 -gt '9'", "False\nTrue"], ["$PSVersionTable.PSVersion -ge '7.0'; $PSVersionTable.PSVersion -eq '5.1'", "True\nFalse"], ["(3,'b',$null,1 | Sort-Object).Count", "3"],
  ]);
});
test("a wrong operator names the thing that cannot do it", async () => {
  await all(assert, [
    ["5 + @(1,2)", "InvalidOperation: Method invocation failed because [System.Object[]] does not contain a method named 'op_Addition'."], ["@{ a = 1 } + 5", /A hash table can only be added to another hash table\./], ["$true * 3", "InvalidOperation: The operation '[System.Boolean] * [System.Int32]' is not defined."], ["$true + 1", "2"],
    ["1,2 + 3 -join ' '", "1 2 3"], ["(1,2) * 2 -join ' '", "1 2 1 2"], ["'ab' * 0 -eq ''", "True"], ["[long]1 -shl 33", "8589934592"],
  ]);
});
test("methods: how many values, and of what kind", async () => {
  await all(assert, [
    ["'abc'.Substring()", 'MethodException: Cannot find an overload for "Substring" and the argument count: "0".'], ["'abc'.Substring('x')", /Cannot convert argument "startIndex", with value: "x", for "Substring" to type "System\.Int32"/], ["(1,2,3).Contains('2'); (1,2,3).Contains(2); 1,2,3 -contains '2'", "False\nTrue\nTrue"], ["(1,2,3).ToString()", "System.Object[]"],
    ["[math]::Round(2.5); [math]::Round(3.5); [math]::Round(2.345, 2)", "2\n4\n2.35"], ["'{0:0.0}' -f 7.35; '{0:N2}' -f 1234.5", "7.4\n1,234.50"], ["\"$([pscustomobject]@{ a = 1,2 })\"", "@{a=System.Object[]}"], ["$list = [System.Collections.Generic.List[string]]@('a'); $list.Add('b'); $list.Count", "2"], ["$s = 'abc'; $s[0] = 'x'", /Unable to index into an object of type/],
  ]);
});
test("parameters: checks run, and what does not fit goes to $args", async () => {
  const say = await shell(); await say("function big { param([ValidateScript({ $_ -gt 1 })]$n = 0) \"n=$n\" }", "function told { param([ValidateScript({ if ($_ -gt 1) { $true } else { throw 'too small' } })]$n) \"n=$n\" }", "function loose { param($n) \"n=$n args=$args\" }", "function force { param([switch]$Force) $Force.IsPresent }", "function lamp { param([bool]$on) $on }");
  assert.equal(await say("big 5; big"), "n=5\nn=0"); assert.match(await say("big 0"), /^big: Cannot validate argument on parameter 'n'\. The " \$_ -gt 1 " validation script for the argument with value "0" did not return a result of True\./); assert.match(await say("told 0"), /Cannot validate argument on parameter 'n'\. too small/);
  assert.equal(await say("loose -m 5 6"), "n=6 args=-m 5"); assert.equal(await say("force; force -Force"), "False\nTrue"); assert.match(await say("lamp 'no'"), /Boolean parameters accept only Boolean values and numbers, such as \$True, \$False, 1 or 0\./); assert.equal(await say("lamp 1"), "True");
});
test("methods: more than one form", async () => {
  await all(assert, [
    ["[int]::Parse('ff', 'HexNumber'); [enum]::Parse([DayOfWeek], 'monday', $true)", "255\nMonday"], ["[enum]::Parse([DayOfWeek], 'mon')", /Exception calling "Parse" with "2" argument\(s\): "Requested value 'mon' was not found\."/], ["'abcabc'.IndexOf('c', 3); 'abcabc'.IndexOf('c', 3, 2)", "5\n-1"],
    ["'Abc'.StartsWith('a', $true, $null); 'Abc'.StartsWith('a')", "True\nFalse"], ["[array]::IndexOf(@(1,2,1), 1, 1)", "2"], ["[convert]::ToDouble('1.5', [cultureinfo]::InvariantCulture)", "1.5"], ["(New-TimeSpan -Minutes 90).ToString('hh\\:mm')", "01:30"],
  ]);
});
/* These change something or live only on the island, so they were not run anywhere else. */
test("methods on files and processes", async () => {
  await all(assert, [
    ["(Get-Item C:\\Island\\Logs).GetFiles('*.log').Count -eq @(Get-ChildItem C:\\Island\\Logs -File -Filter *.log).Count", "True"], ["[IO.Directory]::GetFiles('C:\\Island', '*.log', 'AllDirectories').Count -eq @(Get-ChildItem C:\\Island -Recurse -File -Filter *.log).Count", "True"],
    ["[IO.File]::WriteAllText(\"$HOME\\a.txt\", 'one'); [IO.File]::WriteAllText(\"$HOME\\b.txt\", 'two'); [IO.File]::Copy(\"$HOME\\a.txt\", \"$HOME\\b.txt\")", /The file 'C:\\Users\\ced\\b\.txt' already exists\./], ["[IO.File]::Copy(\"$HOME\\a.txt\", \"$HOME\\b.txt\", $true); Get-Content ~\\b.txt", "one"],
    ["Start-Process notepad; (Get-Process notepad).Kill(); (Get-Process notepad*).Count", "0"], ["[Console]::WriteLine('{0} of {1}', 1, 2)", "1 of 2"], ["'abc'.LastIndexOf('c', 2, 1)", 'NotImplemented: "LastIndexOf" with 3 values is real .NET, but this server does not have that form.'], ["[ValidateSet('a','b')]$i = 'c'", /knows such checks only inside param\( \)\./],
  ]);
});
