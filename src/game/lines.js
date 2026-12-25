/**
 * The one-liners of the screening call. An interviewer reads one out: what does it do?
 *
 *   { id, line, need, ask, right, wrong: [three], parts: [[piece, meaning], …], trap, bash, setup }
 *
 * id      its name in the save file. Never change it, or the answer so far is forgotten.
 * line    the line itself. For kind "pick" it is not needed: `right` is the line.
 * need    ids of the cards that have to be unlocked before this line is asked
 * ask     what the interviewer says
 * right   the one true answer. wrong: three answers that sound right to somebody who guesses
 * parts   the line piece by piece: [piece, what it does]
 * trap    what most people get wrong here
 * bash    the same in Linux, or null
 * setup   k => prepares the spare machine on which the line really runs. feed: what it is told when it asks something
 * fails   the line ends with an error, and that is the point. quiet: it prints nothing, and that is right
 * kind    "pick": the interviewer says what they want, and the answers are lines. no: why each wrong one is wrong, in the order of `wrong`
 */
const RADIO = "C:\\Island\\Radio\\calls.log", STOCK = "C:\\Island\\Kitchen\\inventory.csv", ARCHIVE = "C:\\Island\\Radio\\archive", LOGS = "C:\\Island\\Logs", MENU = "C:\\Island\\Kitchen\\menu.txt";

export const LINES = [
  /* ---------- Jetty ---------- */
  {
    id: "gci-ls", need: ["gci", "alias"], line: "Get-ChildItem",
    ask: "An easy one to begin with. What does it do?", right: "It lists the files and folders in the folder where I am. It is `ls`.",
    wrong: ["It lists the child processes of this window.", "It shows the text inside a file.", "It makes a new folder below this one."],
    parts: [["Get-", "show me something, and change nothing"], ["ChildItem", "whatever lies inside this folder"]],
    trap: "The name makes people nervous. `gci`, `dir` and `ls` are only short names for it. Say \"that is ls\" and go on.", bash: "ls -l"
  },
  {
    id: "alias-who", need: ["alias"], line: "Get-Alias gci, gc, ps",
    ask: "I found these three in an old script. What does this line tell me about them?", right: "The full names of the three commands.",
    wrong: ["It gives me three new short names.", "It runs the three commands one after the other.", "It shows the help of the three commands."],
    parts: [["Get-Alias", "what does this short name stand for?"], ["gci, gc, ps", "these three"]],
    trap: "On Linux `ls`, `cat`, `ps` and `sort` are the real Linux programs, even inside PowerShell. In a script write the full names.", bash: "type ll"
  },
  {
    id: "recurse-logs", kind: "pick", need: ["gci-r", "gci-filter"], ask: "Find every file with the ending `.log` below `C:\\Island`, in all folders. Which line do you type?",
    right: "Get-ChildItem C:\\Island -Recurse -Filter *.log",
    wrong: ["Get-ChildItem C:\\Island -Filter *.log", "Get-Content C:\\Island -Recurse *.log", "Find-File C:\\Island *.log"],
    no: ["Without `-Recurse` it looks only into this one folder.", "`Get-Content` reads files. It does not look for them.", "There is no such command. `Get-ChildItem` is `ls` and `find` in one."],
    parts: [["Get-ChildItem C:\\Island", "list what is in this folder"], ["-Recurse", "and in all folders below"], ["-Filter *.log", "only names that end with .log"]],
    trap: "`-Filter` looks at the name of the file, not at its text. For the text there is `Select-String`.", bash: "find /island -name '*.log'"
  },
  {
    id: "whatif-del", need: ["whatif", "rm-r"], line: "Remove-Item C:\\Island\\Logs -Recurse -WhatIf",
    ask: "I am about to press Enter on this. Do you stop me?", right: "No. It only says what it would delete, and nothing is deleted.",
    wrong: ["Yes. The folder and everything in it would be gone.", "No. It asks before every single file.", "No. It goes into the recycle bin, so I can get it back."],
    parts: [["Remove-Item C:\\Island\\Logs", "delete this folder"], ["-Recurse", "with everything in it"], ["-WhatIf", "but only tell me, do not do it"]],
    trap: "`-WhatIf` tells, `-Confirm` asks. And a file that `Remove-Item` has deleted is not in the recycle bin.", bash: null
  },
  /* ---------- Pump House ---------- */
  {
    id: "gm-what", need: ["gm"], line: "Get-Process | Get-Member",
    ask: "You have a command that you have never seen. Why do you put this second part behind it?", right: "To see what its objects have: every property and method, with the type.",
    wrong: ["To see which users belong to it.", "To see how much memory it needs.", "To see which other commands belong to it."],
    parts: [["Get-Process", "gives objects, not text"], ["| Get-Member", "what can I ask these objects?"]],
    trap: "This is the first thing to type when you do not know a property name. In Linux you would read the manual instead.", bash: null
  },
  {
    id: "mem-five", need: ["sort-desc", "first"], line: "Get-Process | Sort-Object WS -Descending | Select-Object -First 5",
    ask: "What do these five have in common?", right: "They hold more memory than all other processes.",
    wrong: ["They have used more CPU time than all others.", "They are the first five Windows services.", "They were started last."],
    parts: [["Get-Process", "all processes, as objects"], ["Sort-Object WS -Descending", "by memory, the largest first"], ["Select-Object -First 5", "and only the top five"]],
    trap: "`WS` is the working set: the memory in use right now, in bytes. It has nothing to do with Windows Services.", bash: "ps aux --sort=-rss | head -6"
  },
  {
    id: "count-files", need: ["gci-r", "gc-count"], line: "(Get-ChildItem C:\\Island -Recurse -File).Count",
    ask: "What number do I get?", right: "How many files there are in the folder and in all folders below it.",
    wrong: ["How many files and folders there are, all together.", "How large all the files are together, in bytes.", "How many files lie in the folder itself, without the folders below."],
    parts: [["Get-ChildItem C:\\Island", "list the folder"], ["-Recurse", "and everything below"], ["-File", "files only, no folders"], ["( ).Count", "take it all together, and count"]],
    trap: "The brackets are needed: first the whole list, then its `Count`. It works with every command that gives more than one thing.", bash: "find /island -type f | wc -l"
  },
  {
    id: "names-only", kind: "pick", need: ["expand"], ask: "I need the names of all processes as plain text, one on each line and no heading. Another program will read them.",
    right: "Get-Process | Select-Object -ExpandProperty Name",
    wrong: ["Get-Process | Select-Object Name", "Get-Process | Format-Table Name", "Get-Process | Get-Member Name"],
    no: ["That gives objects with one property, and the heading `Name` comes along.", "That is a table for the eyes. It has a heading, too, and behind it there are no processes any more.", "That tells you what `Name` is. It does not show a single name."],
    parts: [["Get-Process", "all processes"], ["Select-Object -ExpandProperty Name", "unpack the name, and throw the rest away"]],
    trap: "`(Get-Process).Name` does the same and is shorter. Know both, because people write both.", bash: "ps -eo comm="
  },
  {
    id: "format-too-early", need: ["ft-last"], line: "Get-Process | Format-Table Name, CPU | Sort-Object CPU",
    ask: "This gives me an error. What is wrong with it?", right: "`Format-Table` stands too early. Behind it there are no processes any more, only pieces of a table.",
    wrong: ["`Sort-Object` cannot sort numbers.", "`Name, CPU` has to stand in quotes.", "`CPU` is not a property of a process."],
    parts: [["Get-Process", "all processes, as objects"], ["Format-Table Name, CPU", "turns them into a table for the eyes"], ["Sort-Object CPU", "finds nothing left to sort"]],
    trap: "Filter first, sort second, format last. Always.", bash: null, fails: true
  },
  {
    id: "top-five", need: ["chain"], line: "Get-Process | Where-Object CPU -gt 100 | Sort-Object CPU -Descending | Select-Object -First 5 ProcessName, Id, CPU",
    ask: "I read this line to you. What does it show me?", right: "The five processes that have used the most CPU time since they started, if that is more than 100 seconds.",
    wrong: ["The five processes that use more than 100% of the CPU right now.", "The first five processes, sorted by name, that use more than 100 MB.", "All processes over 100, and it stops the five busiest ones."],
    parts: [["Get-Process", "all processes, as objects"], ["Where-Object CPU -gt 100", "only those with more than 100 seconds of CPU time"], ["Sort-Object CPU -Descending", "the largest number first"], ["Select-Object -First 5 ProcessName, Id, CPU", "the first five, and only these three columns"]],
    trap: "`CPU` is seconds of CPU time since the process started. It is not percent, and it says nothing about right now.", bash: "ps -eo comm,pid,cputimes --sort=-cputimes | awk '$3 > 100' | head -5"
  },
  /* ---------- Radio Hut ---------- */
  {
    id: "set-variable", kind: "pick", need: ["var"], ask: "Put the number 5 into a variable with the name x. Which line do you type?",
    right: "$x = 5", wrong: ["x=5", "$x -eq 5", "$x == 5"],
    no: ["That is Bash. PowerShell looks for a program with the name `x=5`.", "That is a question: is `$x` equal to 5? The answer is True or False, and nothing is stored.", "There is no `==` in PowerShell. To compare you write `-eq`."],
    parts: [["$x", "the variable, always with its dollar sign"], ["= 5", "gets this value"]],
    trap: "In Bash the dollar sign is only for reading. Here it belongs to the name, for writing as well. Blanks around `=` are fine.", bash: "x=5", quiet: true
  },
  {
    id: "tail-wait", need: ["gc-wait"], line: `Get-Content ${RADIO} -Tail 20 -Wait`,
    ask: "I type this, and my prompt does not come back. Is it broken?", right: "No. It shows the last 20 lines and stays there for new ones, until I press Ctrl+C.",
    wrong: ["Yes. It waits for a file that does not exist.", "No. It waits 20 seconds and then shows the file.", "No. It is a large file, and it takes a while to read it."],
    parts: [["Get-Content", "read a file"], [RADIO, "this one"], ["-Tail 20", "begin with the last 20 lines"], ["-Wait", "and stay for whatever comes"]],
    trap: "Without `-Tail` it would print the whole file first.", bash: "tail -n 20 -f calls.log", feed: [{ press: "INT" }], fails: true
  },
  {
    id: "save-five", kind: "pick", need: ["gc-tail", "redirect"], ask: "Write the last 20 lines of `calls.log` into `last.txt`. Which line do you type?",
    right: "Get-Content C:\\Island\\Radio\\calls.log -Tail 20 > last.txt",
    wrong: ["Get-Content C:\\Island\\Radio\\calls.log -Tail 20 -gt last.txt", "Get-Content C:\\Island\\Radio\\calls.log | Select-Object -First 20 > last.txt", "$last.txt = Get-Content C:\\Island\\Radio\\calls.log -Tail 20"],
    no: ["`-gt` compares two values. It never writes a file.", "`-First` takes the top of the file, and the news is at the bottom.", "`$` makes a variable. Nothing reaches the disk."],
    parts: [["Get-Content C:\\Island\\Radio\\calls.log", "read the file"], ["-Tail 20", "only the last 20 lines"], ["> last.txt", "and into a file. An old last.txt is gone after that"]],
    trap: "`>` writes a file, `-gt` compares. In Bash you never had to think about that.", bash: "tail -n 20 /island/radio/calls.log > last.txt", quiet: true
  },
  {
    id: "errors-in-log", need: ["sls", "gc-count"], line: "(Select-String -Path C:\\Island\\Radio\\calls.log -Pattern 'storm').Count",
    ask: "What number do I get?", right: "How many lines of the log contain the word storm, in upper or lower case.",
    wrong: ["How many lines the whole log has.", "How many times the exact word storm is in there, lower case only.", "The number of the first line with the word storm."],
    parts: [["Select-String", "search in text, like `grep`"], ["-Path C:\\Island\\Radio\\calls.log", "in this file"], ["-Pattern 'storm'", "for this pattern"], ["( ).Count", "take all the hits together, and count them"]],
    trap: "`Select-String` ignores upper and lower case. `grep` does not.", bash: "grep -ic storm /island/radio/calls.log"
  },
  {
    id: "grep-many", need: ["sls-files"], line: `Select-String -Path ${ARCHIVE}\\*.log -Pattern 'mayday'`,
    ask: "Where does this look, and what does it print?", right: "Into every .log file of that folder. It prints each line that has the word, with file name and line number.",
    wrong: ["At the names of the files. It prints every file with that word in its name.", "Into every .log file on the disk. It prints only the names of the files.", "Into the newest .log file. It prints the whole file if the word is in there."],
    parts: [["Select-String", "search in text, like `grep`"], ["-Path", "in these files"], ["\\*.log", "all that end with .log, but only in this folder"], ["-Pattern 'mayday'", "for this word"]],
    trap: "`Select-String` has no `-Recurse`. For the folders below: `Get-ChildItem -Recurse -Filter *.log | Select-String mayday`.", bash: "grep -in mayday /island/radio/archive/*.log",
    setup: k => k.file(`${ARCHIVE}\\calls-2026-06-14.log`, "2026-06-14 03:11:52 WARN ch16 Pelican: Mayday, we have lost the rudder.\n2026-06-14 03:12:20 INFO ch16 KEY-1: Mayday received, we are coming.\n2026-06-14 03:58:03 INFO ch16 Pelican: Rudder found. It was behind us.\n", { mt: k.ago({ days: 6 }) })
  },
  {
    id: "status-codes", need: ["count-codes"], line: `Get-Content ${LOGS}\\alb-sample.log | ForEach-Object { ($_ -split ' ')[8] } | Group-Object | Sort-Object Count -Descending`,
    ask: "The log of a load balancer. What does this line count?", right: "How often each HTTP status code was sent, the most common one on top.",
    wrong: ["How many lines have the status code 8.", "How many requests came from each address.", "How many words each line has."],
    parts: [["Get-Content", "the log, line by line"], ["ForEach-Object {", "for each line"], ["$_ -split ' '", "cut it at every blank"], ["[8]", "take piece number 8, the ninth one"], ["Group-Object", "put equal ones together and count them"], ["Sort-Object Count -Descending", "the most common one first"]],
    trap: "PowerShell counts from 0, `awk` counts from 1. So `[8]` here is `$9` there.", bash: "awk '{print $9}' alb.log | sort | uniq -c | sort -rn"
  },
  {
    id: "sed-i", need: ["gc-replace"], line: `(Get-Content ${MENU}) -replace 'kelp', 'fish' | Set-Content ${MENU}`,
    ask: "What happens to the file? And why the brackets?", right: "Every kelp becomes fish. The brackets read the file to its end first, so that it is free when it is written.",
    wrong: ["Nothing. It only prints the new text, and the brackets make a copy.", "Only the first kelp becomes fish. The brackets hold the first line.", "Every kelp becomes fish. The brackets are only for the eyes."],
    parts: [["Get-Content", "read all lines"], ["-replace 'kelp', 'fish'", "change the text in each of them"], ["Set-Content", "and write them all back"]],
    trap: "Without the brackets the file is still open when `Set-Content` wants to write. And the first word is a regex: a dot stands for any character.", bash: "sed -i 's/kelp/fish/g' menu.txt", quiet: true
  },
  /* ---------- Harbour Office ---------- */
  {
    id: "csv-int", need: ["cast-int"], line: `Import-Csv ${STOCK} | Where-Object { [int]$_.Count -lt 5 }`,
    ask: "Why is there an [int] in this line?", right: "Because everything from a CSV file is text, and as text 42 is smaller than 5.",
    wrong: ["Because it rounds the numbers: 4.9 becomes 5.", "Because it leaves out the rows without a number.", "It is not needed. It only makes the line faster."],
    parts: [["Import-Csv", "each row becomes an object"], ["Where-Object {", "keep the rows for which this is true"], ["[int]$_.Count", "the count, as a number"], ["-lt 5", "is less than 5"]],
    trap: "The left side decides. `$_.Count -lt 5` compares text, `[int]$_.Count -lt 5` compares numbers.", bash: "awk -F, '$3 < 5' inventory.csv"
  },
  {
    id: "from-json", need: ["raw", "from-json"], line: "Get-Content C:\\Island\\Turbine\\turbines.json -Raw | ConvertFrom-Json",
    ask: "What do I have in my hands after this?", right: "An object. I can ask for its parts with a dot, like `.turbines`.",
    wrong: ["The same text, but nicely indented.", "A new JSON file.", "A list with the lines of the file."],
    parts: [["Get-Content", "read the file"], ["-Raw", "as one piece of text, not line by line"], ["ConvertFrom-Json", "and make an object of it"]],
    trap: "From means: from JSON to an object. `ConvertTo-Json` is the way back.", bash: "jq . turbines.json"
  },
  {
    id: "older-pick", kind: "pick", need: ["older-than"], ask: `Show me the files in the archive that have not been changed for three days. Which line do you type?`,
    right: `Get-ChildItem ${ARCHIVE} | Where-Object LastWriteTime -lt (Get-Date).AddDays(-3)`,
    wrong: [`Get-ChildItem ${ARCHIVE} | Where-Object LastWriteTime -gt (Get-Date).AddDays(-3)`, `Get-ChildItem ${ARCHIVE} | Where-Object LastWriteTime -gt 3`, `Get-ChildItem ${ARCHIVE} | Where-Object LastWriteTime -lt (Get-Date).AddDays(3)`],
    no: ["`-gt` means later than that day. These are the new files.", "3 is not a day. You have to work out the day: today, minus three.", "That day is in the future, so every file on the disk is older."],
    parts: [["Get-ChildItem", "take the files"], ["Where-Object LastWriteTime", "whose last change"], ["-lt", "was before"], ["(Get-Date).AddDays(-3)", "this moment, three days ago"]],
    trap: "Dates are numbers on a line, and older means smaller. That is why it is `-lt`.", bash: "find archive -type f -mtime +3"
  },
  {
    id: "own-column", need: ["calc", "round"], line: "Get-PSDrive C | Select-Object Name, @{ n = 'FreeGB'; e = { [math]::Round($_.Free / 1GB, 1) } }",
    ask: "What is this part in the curly braces with the @ in front?", right: "A column that I make myself. `n` is its name, `e` is how to work it out.",
    wrong: ["A filter. It keeps only drives with free space.", "A variable. The result is stored in `$FreeGB`.", "A loop. It runs once for every gigabyte."],
    parts: [["Get-PSDrive C", "the drive, with its free space in bytes"], ["Select-Object Name,", "show the name and"], ["@{ n = 'FreeGB'", "a new column with this name"], ["e = {", "with this value:"], ["[math]::Round(", "a number, rounded"], ["$_.Free / 1GB", "the free bytes as gigabytes"]],
    trap: "`1GB` is a number that PowerShell knows: 1073741824. There are `1KB`, `1MB` and `1TB`, too.", bash: "df -h / | awk '{print $1, $4}'"
  },
  {
    id: "folder-mb", need: ["folder-size", "mb"], line: "(Get-ChildItem C:\\Island -Recurse -File | Measure-Object Length -Sum).Sum / 1MB",
    ask: "A disk is filling up. What does this number tell me?", right: "How large all files in that folder are together, in megabytes.",
    wrong: ["How many files there are in that folder, in millions.", "How large the largest file in there is, in megabytes.", "How much space is left on that drive, in megabytes."],
    parts: [["Get-ChildItem C:\\Island -Recurse -File", "all files, also in the folders below"], ["Measure-Object Length -Sum", "add up their sizes"], [".Sum", "take the sum out of the answer"], ["/ 1MB", "from bytes to megabytes"]],
    trap: "The size of a file is its `Length`, not `Size`. A folder has no `Length`, that is why you have to add up.", bash: "du -sm /island"
  },
  /* ---------- Workshop ---------- */
  {
    id: "loop-three", need: ["foreach", "range", "quotes"], line: "foreach ($n in 1..3) { \"Turbine $n\" }",
    ask: "How many lines does this print, and what do they say?", right: "Three: Turbine 1, Turbine 2, Turbine 3.",
    wrong: ["Three times `Turbine $n`, because it stands in quotes.", "One: Turbine 1..3.", "Four, because counting starts with 0."],
    parts: [["foreach ($n in", "take one after the other and call it `$n`"], ["1..3", "from the numbers 1, 2, 3"], ["{ \"Turbine $n\" }", "and print this"]],
    trap: "Double quotes put the value in. With single quotes it would print `$n` three times, like in Bash.", bash: "for n in {1..3}; do echo \"Turbine $n\"; done"
  },
  {
    id: "policy", need: ["execpolicy"], line: "Get-ExecutionPolicy",
    ask: "A script refuses to start, and you type this first. Why?", right: "To see which scripts this machine allows to run, for example `RemoteSigned`.",
    wrong: ["To see whether the script has a mistake in it.", "To see which users may start the script.", "To see when the script runs the next time."],
    parts: [["Get-", "show me something, and change nothing"], ["ExecutionPolicy", "the rule about which scripts may run"]],
    trap: "`RemoteSigned`: my own scripts run, downloaded ones need a signature. It is a seat belt and not a lock. On Linux the answer is always `Unrestricted`.", bash: null
  },
  {
    id: "exit-code", need: ["lastexit", "ping"], line: "ping -n 1 REEF-01 > $null; $LASTEXITCODE",
    ask: "Which answer do I hope for?", right: "0. The program went well.",
    wrong: ["1. One machine has answered.", "True. The program went well.", "200, like from a web server."],
    parts: [["ping -n 1 REEF-01", "knock once"], ["> $null", "throw the text away"], ["$LASTEXITCODE", "and show the number that the program has left behind"]],
    trap: "`$?` in PowerShell is only True or False. The number that Bash has in `$?` is `$LASTEXITCODE` here.", bash: "ping -c 1 reef-01 > /dev/null; echo $?"
  },
  {
    id: "try-stop", need: ["try", "ea-stop"], line: "try { Get-Content C:\\nope.txt -ErrorAction Stop } catch { 'The file is not there.' }",
    ask: "What would happen without the `-ErrorAction Stop`?", right: "The red error would appear, and `catch` would not run.",
    wrong: ["Nothing would change. It is the default.", "The window would close.", "It would try again until the file is there."],
    parts: [["try {", "try this"], ["Get-Content C:\\nope.txt", "read a file that is not there"], ["-ErrorAction Stop", "and make every error a serious one"], ["catch {", "when a serious one comes, do this"]],
    trap: "Most errors of cmdlets are printed, and the script goes on. `catch` only sees those that stop it.", bash: "cat /nope.txt 2>/dev/null || echo 'The file is not there.'"
  },
  /* ---------- Turbine Hall ---------- */
  {
    id: "running-services", kind: "pick", need: ["svc", "where"], ask: "Show me all services that run. Which line do you type?",
    right: "Get-Service | Where-Object Status -eq 'Running'",
    wrong: ["Get-Service | Where-Object Status = 'Running'", "Get-Service | Select-Object Running", "Get-Service -Status Running"],
    no: ["`=` puts a value into something. To compare you need `-eq`.", "`Select-Object` chooses columns. For rows you need `Where-Object`.", "It sounds right, but `Get-Service` has no `-Status`. You filter behind the pipe."],
    parts: [["Get-Service", "all services, as objects"], ["Where-Object Status", "keep those whose status"], ["-eq 'Running'", "is Running"]],
    trap: "`-eq`, not `=` and not `==`. And it does not care about upper and lower case.", bash: "systemctl list-units --type=service --state=running"
  },
  {
    id: "stopped-auto", need: ["svc-stopped"], line: "Get-Service | Where-Object { $_.StartType -eq 'Automatic' -and $_.Status -ne 'Running' }",
    ask: "I run this first on every server that somebody complains about. Why?", right: "It lists the services that should have started by themselves and are not running.",
    wrong: ["It lists all services that are running.", "It starts every automatic service that is stopped.", "It lists the services that somebody switched off for good."],
    parts: [["Get-Service", "all services, as objects"], ["Where-Object {", "keep those for which the block says True"], ["$_.StartType -eq 'Automatic'", "this one should start with the server"], ["-and", "both have to be true"], ["$_.Status -ne 'Running'", "but it does not run"]],
    trap: "It only shows them. Nothing gets started: for that you need `| Start-Service`.", bash: "systemctl --failed"
  },
  {
    id: "count-status", need: ["group", "svc"], line: "Get-Service | Group-Object Status",
    ask: "How many lines does this print, about?", right: "Two or three: one for each status, with the number of services in it.",
    wrong: ["One for each service, sorted by status.", "One: the number of all services.", "One for each user who has started a service."],
    parts: [["Get-Service", "all services, as objects"], ["Group-Object Status", "one heap for each status, and count them"]],
    trap: "`Group-Object` counts, `Sort-Object` only changes the order. With `Sort-Object` you would still see every service.", bash: "systemctl list-units --all --plain | awk '{print $4}' | sort | uniq -c"
  },
  {
    id: "stop-whatif", need: ["svc-stop", "whatif"], line: "Stop-Service -Name Spooler -WhatIf",
    ask: "The printer service is running. How is it after this line?", right: "Still running. The line only says what it would do.",
    wrong: ["Stopped, until the next restart.", "Stopped, and it does not start again.", "Paused, until I say yes."],
    parts: [["Stop-Service", "stop"], ["-Name Spooler", "this service"], ["-WhatIf", "but only tell me, do not do it"]],
    trap: "Almost every command that changes something has `-WhatIf`. Name it in an interview: it shows that you think before you press Enter.", bash: null
  },
  {
    id: "kill-id", kind: "pick", need: ["kill"], ask: "The process with the number 4712 hangs. End it. Which line do you type?",
    right: "Stop-Process -Id 4712", wrong: ["Stop-Service 4712", "Remove-Process 4712", "Get-Process -Id 4712 -Stop"],
    no: ["A service is not a process, and it has a name, not a number.", "There is no such command. The verb is `Stop`.", "`Get-` never changes anything, and there is no `-Stop`."],
    parts: [["Stop-Process", "end a process at once"], ["-Id 4712", "the one with this number"]],
    trap: "It is always the hard way, like `kill -9`. If it belongs to a service, take `Stop-Service` or `Restart-Service`.", bash: "kill -9 4712", quiet: true,
    setup: k => k.proc({ name: "shell-counter", pid: 4712, user: "ced", load: 0.9, cpu: 880, start: k.ago({ mins: 20 }) })
  },
  {
    id: "event-errors", need: ["filterhash", "event-level"], line: "Get-WinEvent -FilterHashtable @{ LogName = 'System'; Level = 2; StartTime = (Get-Date).AddDays(-1) }",
    ask: "What do I get with this?", right: "All errors in the system log from the last 24 hours.",
    wrong: ["The two newest entries of the system log.", "All warnings since this server was started.", "Everything in the system log that is older than a day."],
    parts: [["Get-WinEvent", "read the event log"], ["-FilterHashtable @{", "only what fits all of this"], ["LogName = 'System'", "from the system log"], ["Level = 2", "errors only"], ["StartTime = (Get-Date).AddDays(-1)", "not older than one day"]],
    trap: "Level 1 is critical, 2 is an error, 3 a warning, 4 information. The small number is the bad one.", bash: "journalctl -p err --since '24 hours ago'",
    setup: k => { for (const [mins, name, n] of [[610, "Radio Relay", 1], [95, "Tide Gauge", 1], [31, "Radio Relay", 2]]) k.event({ log: "System", src: "Service Control Manager", eid: 7034, level: 2, t: k.ago({ mins }), msg: `The ${name} service terminated unexpectedly.  It has done this ${n} time(s).` }); }
  },
  /* ---------- Key Cabinet ---------- */
  {
    id: "admins", need: ["group-members"], line: "Get-LocalGroupMember Administrators",
    ask: "I type this on my first day on every server. What am I looking for?", right: "Accounts that have all rights here and should not have them.",
    wrong: ["Administrators who are signed in right now.", "The passwords of the administrators.", "All groups in which I am a member myself."],
    parts: [["Get-LocalGroupMember", "who is in this group?"], ["Administrators", "the group that may do everything"]],
    trap: "`Get-LocalGroup` shows the groups, `Get-LocalGroupMember` the people in one of them. And `Get-Member` is something else altogether.", bash: "getent group sudo"
  },
  {
    id: "acl-read", need: ["get-acl"], line: "(Get-Acl C:\\Island).Access | Select-Object IdentityReference, FileSystemRights",
    ask: "Somebody gets \"access denied\". What does this line show me?", right: "Which users and groups have which rights on that folder.",
    wrong: ["Who has opened the folder in the last few days.", "Which programs are using the folder right now.", "Who made the folder, and when."],
    parts: [["Get-Acl C:\\Island", "the list of rights of this folder"], [").Access", "its lines"], ["Select-Object IdentityReference,", "who"], ["FileSystemRights", "and what they may do"]],
    trap: "Windows has no `rwx` for owner, group and others. It has a list, as long as you like, and a Deny in it beats an Allow.", bash: "getfacl /island"
  },
  {
    id: "env-path", kind: "pick", need: ["env"], ask: "Show me the environment variable Path. Which line do you type?",
    right: "$env:Path", wrong: ["$PATH", "%PATH%", "Get-Path"],
    no: ["That is Bash. Here `$PATH` is a variable of your own, and it is empty.", "That is the old Command Prompt. PowerShell does not know it.", "There is no such command."],
    parts: [["$env:", "from the environment"], ["Path", "the variable with this name"]],
    trap: "The folders stand between semicolons, not colons, because every Windows path has a colon in it.", bash: "echo $PATH"
  },
  /* ---------- Cable Hut ---------- */
  {
    id: "port-open", need: ["tnc"], line: "Test-NetConnection REEF-01 -Port 5985",
    ask: "What does this test, and which line of the answer matters?", right: "Whether I can reach that port on the other machine. `TcpTestSucceeded` is the answer.",
    wrong: ["Whether the other machine is switched on. `RemoteAddress` is the answer.", "How fast the connection is. `SourceAddress` is the answer.", "Whether something listens on that port on my own machine. `RemotePort` is the answer."],
    parts: [["Test-NetConnection", "try to connect"], ["REEF-01", "to this machine"], ["-Port 5985", "on this port"]],
    trap: "A ping alone proves little. The machine can answer while the port is closed, and the other way round.", bash: "nc -zv reef-01 5985"
  },
  {
    id: "who-listens", need: ["port-owner"], line: "Get-Process -Id (Get-NetTCPConnection -LocalPort 80 -State Listen).OwningProcess",
    ask: "The web server will not start, because its port is taken. How does this line help?", right: "It names the program that listens on port 80.",
    wrong: ["It ends the program on port 80.", "It shows the process with the number 80.", "It shows all machines that are connected to port 80."],
    parts: [["Get-Process -Id", "show the process with this number"], ["Get-NetTCPConnection -LocalPort 80", "look at port 80"], ["-State Listen", "who waits for calls there?"], [".OwningProcess", "take the number of its process"]],
    trap: "The part in the brackets runs first. Read such a line from the inside out.", bash: "ss -ltnp 'sport = :80'"
  },
  {
    id: "irm-or-iwr", need: ["irm", "iwr"], line: "Invoke-RestMethod http://localhost:8080/api/tides",
    ask: "Why do I take this for an API, and not `Invoke-WebRequest`?", right: "Because it turns the JSON into objects. The other one gives me the whole answer, with status and headers.",
    wrong: ["Because the other one works only with a browser window.", "Because it is the only one that can use a port.", "Because it saves the answer in a file."],
    parts: [["Invoke-RestMethod", "ask, and unpack the JSON"], ["http://localhost:8080/api/tides", "at this address"]],
    trap: "When you need the status code, take `Invoke-WebRequest`. When you need the data, take this one.", bash: "curl -s http://localhost:8080/api/tides | jq ."
  },
  /* ---------- Lighthouse ---------- */
  {
    id: "remote-two", need: ["fan-out"], line: "Invoke-Command REEF-01, LIGHT-01 { Get-Service W32Time }",
    ask: "Where does the part in the braces run?", right: "On both machines, at the same time. The answers come back to me.",
    wrong: ["Here. It asks the two machines one after the other.", "On the first machine, and that one asks the second.", "Here. The two names only appear in the heading."],
    parts: [["Invoke-Command", "let other machines do something"], ["REEF-01, LIGHT-01", "these two"], ["{ Get-Service W32Time }", "and this is what they do"]],
    trap: "Over there nobody knows my variables. In the braces I have to write `$using:name`.", bash: "for h in reef light; do ssh $h systemctl status chronyd; done"
  },
  {
    id: "parallel-time", need: ["parallel"], line: "1..5 | ForEach-Object -Parallel { Start-Sleep 2; $_ }",
    ask: "How long do I wait for this, about?", right: "About two seconds, because all five sleep at the same time.",
    wrong: ["Ten seconds, two for each number.", "One second, because the work is divided.", "Not at all. It runs in the background."],
    parts: [["1..5", "five numbers"], ["ForEach-Object -Parallel {", "for each one, all at once"], ["Start-Sleep 2", "wait two seconds"], ["$_", "and print the number"]],
    trap: "Five is the default limit. With ten numbers it takes four seconds, unless you raise `-ThrottleLimit`. Version 5.1 does not have `-Parallel`.", bash: "seq 5 | xargs -P 5 -I{} sh -c 'sleep 2; echo {}'"
  },
  {
    id: "task-trouble", need: ["task-info"], line: "Get-ScheduledTask -TaskPath \\Island\\ | Get-ScheduledTaskInfo | Where-Object LastTaskResult -ne 0",
    ask: "The nightly jobs. What am I looking for with this?", right: "Tasks whose last run went wrong, or that have never run.",
    wrong: ["Tasks that run at this moment.", "Tasks that are switched off.", "Tasks that ran more than once."],
    parts: [["Get-ScheduledTask -TaskPath \\Island\\", "the planned tasks in this folder"], ["Get-ScheduledTaskInfo", "when did they run, and how did it end?"], ["Where-Object LastTaskResult -ne 0", "keep those that did not end with 0"]],
    trap: "A task that fails tells nobody. 267011 means that it has never run, so that one is no reason to panic.", bash: "systemctl list-units --state=failed"
  },
  {
    id: "nightly-clean", need: ["cleanup"], line: "Get-ChildItem C:\\Windows\\Temp -Recurse -File | Where-Object LastWriteTime -lt (Get-Date).AddDays(-30) | Remove-Item",
    ask: "This runs every night on one of our servers. What does it do?", right: "It deletes the files in there that nobody has changed for 30 days.",
    wrong: ["It deletes the files in there that are newer than 30 days.", "It empties the whole folder every 30 days.", "It deletes the 30 oldest files in there."],
    parts: [["Get-ChildItem C:\\Windows\\Temp -Recurse -File", "all files in there, also in the folders below"], ["Where-Object LastWriteTime", "whose last change"], ["-lt (Get-Date).AddDays(-30)", "is more than 30 days ago"], ["Remove-Item", "delete them"]],
    trap: "Before you let it loose, put `-WhatIf` at the end and read the list.", bash: "find /tmp -type f -mtime +30 -delete", quiet: true
  }
];
