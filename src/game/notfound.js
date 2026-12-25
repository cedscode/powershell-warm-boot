/** A friendly line under "is not recognized": what a word from Bash is called here, and what somebody probably meant. Plain text, without backticks. */
import { near } from "../sim/cmdlets/help.js";

/** "words that people type": what to say about them. The first words are Bash, and then come things that this island does not have. */
const HABIT = {
  "grep egrep fgrep zgrep rg ag ack": "grep is called Select-String here: Select-String error radio.log",
  "awk gawk mawk": "Here a pipe carries objects, so nobody has to cut lines into fields: | Select-Object Name, Id. For real text: ($line -split ' ')[0]",
  "sed perl": "To replace something in a text: (Get-Content notes.txt) -replace 'old', 'new'",
  head: "The first lines of a file: Get-Content radio.log -TotalCount 10. The first objects of a pipe: | Select-Object -First 10",
  tail: "The last lines of a file: Get-Content radio.log -Tail 10. With -Wait it keeps following, like tail -f.",
  cut: "Objects have names for their parts: | Select-Object Name. Text can be split: ($line -split ',')[0]",
  tr: "Text can do that by itself: $text.ToUpper(), or $text -replace 'a', 'b'",
  wc: "Count lines with (Get-Content radio.log).Count, and objects with | Measure-Object",
  uniq: "Without doubles: | Sort-Object -Unique. To count them: | Group-Object",
  "xargs parallel": "No need for it: a command takes what comes out of the pipe. For everything else there is | ForEach-Object { $_ }",
  touch: "This makes an empty file: New-Item notes.txt",
  "less most pg": "One page at a time: Get-Content radio.log | more",
  "which whereis whence": "Get-Command tells you what a name stands for: Get-Command ls",
  "ll la l lsd exa eza": "Get-ChildItem, or gci for short. With -Force it shows hidden files, too.",
  "bat tac": "Get-Content shows a file, and cat is another name for it.",
  "find locate mlocate plocate fd": "Get-ChildItem looks in all folders below: Get-ChildItem -Recurse -Filter *.log",
  "stat file": "Everything about a file: Get-Item radio.log | Format-List *",
  "basename dirname": "Split-Path radio\\today.log -Leaf gives the name, -Parent the folder.",
  "realpath readlink": "Resolve-Path notes.txt gives the full path.",
  ln: "New-Item -ItemType SymbolicLink -Path NEW -Target OLD",
  "md5sum sha1sum sha256sum sha512sum cksum": "Get-FileHash radio.log",
  "zip unzip gzip gunzip bzip2 xz 7z rar unrar": "Compress-Archive packs a zip file, Expand-Archive unpacks it.",
  "rsync scp": "Copy-Item with -Recurse copies a whole folder, also to another machine.",
  "chmod chown chgrp getfacl setfacl umask": "Windows keeps a list of rights for every file. icacls notes.txt shows it, and so does Get-Acl notes.txt.",
  "du ncdu": "Add the sizes up: Get-ChildItem -Recurse -File | Measure-Object Length -Sum",
  "df lsblk blkid fdisk parted": "Get-PSDrive shows how full the drives are.",
  "top htop btop atop glances": "The busiest first: Get-Process | Sort-Object CPU -Descending | Select-Object -First 10",
  "free vmstat": "Who uses the memory: Get-Process | Sort-Object WS -Descending | Select-Object -First 10",
  "pgrep pidof": "Get-Process takes a name: Get-Process pwsh",
  "pkill killall xkill": "Stop-Process takes a name: Stop-Process -Name crabcam",
  "nohup disown setsid screen tmux byobu": "Start-Job { Get-Process } works in the background, and Get-Job shows how it is going.",
  "systemctl chkconfig rc-service initctl": "Services: Get-Service shows them. Start-Service, Stop-Service and Restart-Service do the rest.",
  "journalctl dmesg syslog logger": "Windows writes an event log: Get-WinEvent -LogName System -MaxEvents 20",
  "crontab at atq anacron": "Here they are called scheduled tasks: Get-ScheduledTask lists them, Register-ScheduledTask makes a new one.",
  "reboot": "Restart-Computer. Everything that is not saved is gone then.", "poweroff halt": "Stop-Computer. But who switches it on again?",
  "sudo doas su": "No need for it: this window runs as administrator already.",
  "useradd adduser": "New-LocalUser makes an account.", "userdel deluser": "Remove-LocalUser takes an account away. Disable-LocalUser only locks it.", "usermod": "Set-LocalUser changes an account. Add-LocalGroupMember puts it into a group.", "passwd chage": "Set-LocalUser has a parameter -Password.",
  "groupadd addgroup": "New-LocalGroup makes a group.", "gpasswd groupdel groupmod": "Add-LocalGroupMember and Remove-LocalGroupMember decide who is in a group.", "id groups": "whoami /groups shows your own groups. Get-LocalGroupMember Administrators shows who is in one.", "getent finger who w last lastlog": "Get-LocalUser lists the accounts, and when they were here last.",
  "ip ifconfig iwconfig": "Get-NetIPAddress shows the addresses. The old ipconfig works, too.", "nmcli ethtool": "Get-NetAdapter shows the network cards.", "ss lsof fuser": "Who listens on which port: Get-NetTCPConnection -State Listen",
  "dig host resolvectl": "Resolve-DnsName reef-01 asks the name server.", "nc ncat netcat telnet nmap": "Is a port open? Test-NetConnection reef-01 -Port 80", "traceroute mtr": "Test-NetConnection reef-01 -TraceRoute",
  "curl wget httpie http": "Invoke-WebRequest fetches a page. Invoke-RestMethod turns JSON into objects right away.", "iptables ip6tables nft ufw firewall-cmd": "Get-NetFirewallRule lists the rules of the firewall, New-NetFirewallRule makes a new one.",
  export: "A variable for programs: $env:TIDE = 'high'", unset: "Remove-Item Env:TIDE takes a variable away.", "env printenv declare typeset": "Get-ChildItem Env: lists the environment, Get-Variable everything else.", unalias: "Remove-Alias takes a short name away again.",
  source: "A dot and a space in front of the script: . .\\tools.ps1", "bash sh zsh dash ksh fish": "This is PowerShell. A script ends with .ps1 here, and starts with .\\ in front of its name.", "man2html info apropos whatis tldr": "Get-Help explains a command, and Get-Command *word* finds one.",
  "vi vim nvim nano emacs ed micro joe pico gedit code": "The editor here is notepad: notepad notes.txt",
  "uname lsb_release hostnamectl neofetch fastfetch": "$PSVersionTable tells about PowerShell, Get-ComputerInfo about the machine.", "timedatectl hwclock ntpdate chronyc": "Get-Date shows the time. The service that keeps it right is called W32Time.",
  "seq": "Two dots count: 1..5", "bc expr let dc": "No need for it, PowerShell calculates by itself: 2 + 3", printf: "The operator -f fills in a pattern: '{0:N2} MW' -f 12.345", read: "Read-Host asks a question: $name = Read-Host 'Name'",
  "test [ [[": "Is a file there? Test-Path notes.txt. For everything else: if ($a -eq $b) { 'yes' }", "then fi do done esac elif": "Blocks stand in braces here: if (Test-Path notes.txt) { 'yes' } else { 'no' }", "jq yq": "Get-Content tides.json | ConvertFrom-Json turns the text into objects.",
  watch: "A loop does that: while ($true) { Get-Date; Start-Sleep 2 }. Ctrl+C ends it.", "timeout": "Start-Sleep 5 waits five seconds.", "strace ltrace gdb": "Not here. Get-WinEvent tells what went wrong most of the time.",
  "logout quit bye": "exit closes the window. In theory.", "apt apt-get aptitude dnf yum rpm dpkg pacman zypper brew snap flatpak apk": "Modules for PowerShell come with Install-Module. Everything else comes with the ferry, in five months.", "winget choco scoop": "Not on this server. Modules for PowerShell come with Install-Module.",
  git: "No git out here. The tide keeps its own history.", "docker podman kubectl helm": "No containers on this island. Only the ones on the pier.", "terraform ansible puppet chef": "They describe a server and let a machine do it. Tonight the machine is you.", "python python3 node npm ruby java go php gcc make pip cargo": "Not on this server. PowerShell is here, on every Windows.", "linux ubuntu": "Two huts down the beach. This one is Windows.",
  "cmd.exe command.com": "This window can do everything that one could."
};
const SAY = new Map(Object.entries(HABIT).flatMap(([names, line]) => names.split(" ").map(n => [n, line])));
/** Verbs from everyday life, and what PowerShell says instead. */
const VERBS = { create: "New", make: "New", add: "New", delete: "Remove", del: "Remove", erase: "Remove", uninstall: "Remove", show: "Get", list: "Get", display: "Get", view: "Get", read: "Get", see: "Get", check: "Get", kill: "Stop", end: "Stop", terminate: "Stop", begin: "Start", launch: "Start", run: "Start", open: "Start", execute: "Invoke", call: "Invoke", change: "Set", edit: "Set", modify: "Set", write: "Set", update: "Set", search: "Select", find: "Get", filter: "Where", lock: "Disable", unlock: "Enable", reboot: "Restart", reload: "Restart" };
/** Of two names that are equally close, the one people type all day comes first. */
const DAILY = "ls cd cat cp mv rm pwd ps gci gc sl where select sort dir echo get-childitem get-content set-location get-location get-process stop-process start-process get-service start-service stop-service restart-service select-object where-object sort-object foreach-object measure-object group-object format-table format-list select-string get-command get-help get-member new-item copy-item move-item remove-item rename-item set-content add-content get-winevent test-path get-date get-history".split(" ");
const low = s => String(s).toLowerCase(), bare = n => n.replace(/\.exe$/i, "");

/** The command whose name is closest to this one: at most max letters are different. */
function guess(k, sh, max) {
  const all = new Map([...sh.commands().map(c => bare(c.name)), "exit"].map(n => [low(n), n]));
  return [...all].filter(([l]) => l.length > 1).map(([l, n]) => ({ d: near(k, l), l, n })).filter(x => x.d <= max).sort((a, b) => a.d - b.d || DAILY.includes(b.l) - DAILY.includes(a.l) || Math.abs(a.l.length - k.length) - Math.abs(b.l.length - k.length))[0]?.n ?? null;
}

/** One sentence about a name that means nothing here, or null. sh: the shell it was typed in. */
export function suggest(name, sh) {
  const typed = String(name), k = low(typed); if (k === "sudo" && sh.elevated === false) return "There is no sudo here. A PowerShell that was opened as administrator may do everything."; if (SAY.has(k)) return SAY.get(k); if (k === "ps>" || k === "$") return "That is the prompt. Type only what comes after it.";
  const is = n => { const r = sh.resolve(n); return r ? bare(r.name) : null; }, here = /^[a-z]{2,}:/i.test(typed) ? null : sh.sys.fs.get(sh.abs(typed)), word = /\s/.test(typed) ? `'${typed}'` : typed; if (here) return here.t === "d" ? `${word} is a folder, not a command. Get-ChildItem ${word} shows what is in it, cd ${word} takes you there.` : `${word} is a file, not a command. Get-Content ${word} shows what is in it.`;
  const stuck = /^([a-z]+(?:-[a-z]+)?)(-[a-z]+|\.\.|~)$/i.exec(typed); if (stuck && is(stuck[1]) && (stuck[1].includes("-") || !/^-[A-Z]|^-.{5}/.test(stuck[2]))) return `Mind the space: ${stuck[1]} ${stuck[2]}`;
  const pair = /^([a-z]+)-([a-z]+)$/i.exec(typed); if (pair) {
    const [, v, n] = pair, verbs = [...new Set([v, VERBS[low(v)]].filter(Boolean))], nouns = [n, n.replace(/ies$/i, "y"), n.replace(/(ss|x|sh|ch)es$/i, "$1"), n.replace(/s$/i, "")]; for (const a of verbs) for (const b of nouns) { const x = is(`${a}-${b}`); if (x) return low(b) !== low(n) && low(a) === low(v) ? `Names of commands never have an s for many: ${x}` : `PowerShell says it with another verb: ${x}`; }
    const typo = guess(k, sh, 2); if (typo) return `Did you mean ${typo}?`; const also = sh.commands().map(c => bare(c.name)).filter(x => nouns.some(b => low(x).endsWith(`-${low(b)}`))); if (also.length) return `There is no ${typed}. With that thing you can do this: ${also.slice(0, 5).join(", ")}`;
  }
  const best = guess(k, sh, k.length < 4 ? 1 : k.length < 9 ? 2 : 3); return best ? `Did you mean ${best}?` : null;
}
