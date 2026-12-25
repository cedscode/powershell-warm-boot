/**
 * The command book: one card for every command (see lessons/card.js), and which of them are unlocked.
 * A card is locked until a step that needs it is done. That is never saved: it follows from the progress.
 */
import { ALL, PODS, eggById } from "./missions/index.js";
import { LESSONS } from "./lessons/index.js";
import { pattern } from "./lessons/card.js";

/** All cards in walking order. mission: the one that teaches it first. */
export const CARDS = ALL.flatMap(m => (LESSONS[m.id]?.cards ?? []).map(c => ({ ...c, mission: m.id, pod: m.pod })));
export const cardById = Object.fromEntries(CARDS.map(c => [c.id, c]));
export const cardsOf = mission => CARDS.filter(c => c.mission === mission);
const STEPS = Object.fromEntries(ALL.map(m => [m.id, (LESSONS[m.id]?.steps ?? []).map(s => s.split(" "))]));
/** The cards for one step. The first one is what the step is about, the others help along. */
export const stepCards = (mission, i) => (STEPS[mission]?.[i] ?? []).map(id => cardById[id]).filter(Boolean);
/** Everything a mission has to give: its own cards, and the ones its steps use. */
const gives = Object.fromEntries(ALL.map(m => [m.id, [...new Set([...STEPS[m.id].flat(), ...cardsOf(m.id).map(c => c.id)])].filter(id => cardById[id])]));

const known = new WeakMap();
/** The ids of all unlocked cards. A beaten boss opens its whole hut. */
export function unlocked(p) {
  if (!known.has(p)) {
    const S = new Set(), add = ids => ids.forEach(id => cardById[id] && S.add(id));
    for (const pod of PODS) for (const m of [...pod.missions, pod.boss]) { if (p.done[m.id] || p.done[pod.boss.id]) add(gives[m.id]); else p.at[m.id]?.done.forEach((d, i) => d && add(STEPS[m.id][i] ?? [])); }
    known.set(p, S);
  } return known.get(p);
}
/** Cards that are open now and were not before. */
export function gained(before, now) { const a = unlocked(before), b = unlocked(now); return b.size === a.size ? [] : CARDS.filter(c => b.has(c.id) && !a.has(c.id)); }
/** Cards that are only open because of this mission. */
export function earned(p, mission) { const { [mission]: d, ...done } = p.done, { [mission]: a, ...at } = p.at; return gained({ ...p, done, at }, p); }
/** Cards that this mission will unlock. */
export const prize = (p, mission) => { const had = unlocked(p); return gives[mission].filter(id => !had.has(id)).map(id => cardById[id]); };

/* ---------- search ---------- */
/**
 * What a Linux person types, and the cards that answer it, the best one first. One line for each: "words: ids".
 * It works next to the twin on the card itself, which can only name one command. The most exact line wins: tail -f before tail.
 */
const LINUX = `
ls: gci gci-force gci-filter | ls -t: sort-desc gci older-than | ls -S: sort-desc folder-size | ls -R: gci-r | ls -a: gci-force gci | ls -A: gci-force gci | ls -l: gci gci-force | ls -la: gci gci-force | ls -lt: sort-desc gci older-than | ll: gci gci-force | la: gci-force | dir: gci | tree: gci-r | stat: gci fl | file: gci gm
cat: gc raw | less: gc help | more: gc help | nl: gc-count | tac: gc-tail | head: gc-head first | tail: gc-tail | tail -f: gc-wait | tail -F: gc-wait | wc: gc-count measure | wc -l: gc-count measure | watch: gc-wait while
pwd: pwd | cd: cd cd-up cd-home cd-back | cd ..: cd-up | cd ~: cd-home | cd -: cd-back | pushd: cd-back | popd: cd-back | mkdir: ni-dir | mkdir -p: ni-dir | touch: ni-file | cp: cp cp-r | cp -r: cp-r | cp -R: cp-r | cp -a: cp-r | rsync: cp-r | scp: cp unc | mv: mv ren | rename: ren | rm: rm rm-r | rm -r: rm-r | rm -rf: rm-r | rm -i: confirm rm | rmdir: rm-r | unlink: rm | shred: rm
man: help help-ex | tldr: help-ex | info: help | apropos: gcm-wild gcm-noun | man -k: gcm-wild gcm-noun | which: gcm-wild alias gcm-module | whereis: gcm-wild ps-path | type: alias gcm-wild gm | compgen: gcm-verb gcm-noun | alias: alias profile | unalias: alias | --help: help | --dry-run: whatif | make -n: whatif | yes: confirm
find: gci-r gci-filter | find -name: gci-filter gci-r | find -iname: gci-filter gci-r | find -mtime: older-than gci-r | find -size: gci-r where mb | find -delete: rm-r older-than whatif | locate: gci-r gci-filter | test: test-path if | test -f: test-path | test -e: test-path | test -d: test-path | [: if test-path | [[: if match test-path
ps: ps ps-cpu | ps aux: ps ps-cpu | ps -ef: ps ps-path | pgrep: ps | pidof: ps | top: ps-cpu ps-ws | htop: ps-cpu ps-ws | free: ps-ws cim-svc | free -h: ps-ws | kill: kill | kill -9: kill | pkill: kill | killall: kill | xkill: kill | lsof: port-owner listen | lsof -i: port-owner listen | nohup: start-process job | exec: start-process | nice: ps-cpu | strace: ps-path
grep: sls where match | grep -i: sls | grep -r: sls-files gci-r | grep -R: sls-files gci-r | grep -v: sls-notmatch | grep -F: sls-simple | grep -l: sls-list | grep -c: sls gc-count | grep -A: sls-context | grep -B: sls-context | grep -C: sls-context | grep -E: sls match | grep -o: match sls | grep -q: sls-list if | egrep: sls match | fgrep: sls-simple | zgrep: sls | rg: sls-files sls | ack: sls-files
awk: split item select foreach-obj | awk '{print $1}': split item select | awk -F: split csv-delim | cut: split select item | cut -d: split item | tr: replace string-methods | sed: replace | sed -i: replace set-content | sed -n: index gc-head sls | paste: join | column: ft | column -t: ft | printf: format-op subexpr | echo: quotes subexpr redirect | echo $?: lastexit | echo $path: path-split env | rev: string-methods | xargs: foreach-obj kill | xargs -p: parallel | parallel: parallel | seq: range foreach | shuf: sort | jq: dive from-json | yq: from-json | basename: gci split | dirname: split
sort: sort sort-desc | sort -r: sort-desc | sort -n: sort cast-int | sort -rn: sort-desc | sort -nr: sort-desc | sort -u: unique | uniq: unique group | uniq -c: group count-codes | bc: measure-sum round | expr: measure-sum round | tee: tee | tee -a: tee append | >: redirect set-content | >>: append redirect | 2>: stderr redirect | 2>&1: stderr redirect | 2>/dev/null: ea stderr | /dev/null: ea redirect | |: chain | <: gc | ?: where where-block | %: foreach-obj | $_: where-block foreach-obj
date: date-format adddays | date -d: adddays older-than | time: timespan | sleep: while | uptime: uptime | who: get-user | w: get-user | last: winevent event-msg | whoami: env get-user | id: get-user group-members | groups: get-group group-members | history: history | !!: history | clear: history cleanup | script: transcript | crontab: task-register task-trigger task-list | crontab -l: task-list | crontab -e: task-register task-action task-trigger | cron: task-register task-trigger task-list | at: task-trigger task-register | systemd-timer: task-trigger
df: psdrive | df -h: psdrive | du: folder-size | du -sh: folder-size | du -h: folder-size mb | mount: psdrive unc | lsblk: psdrive | tar: zip unzip | tar -c: zip | tar -x: unzip | zip: zip | unzip: unzip | gzip: zip | gunzip: unzip
systemctl: svc svc-start svc-restart | systemctl status: svc cim-svc | systemctl start: svc-start | systemctl stop: svc-stop svc-force | systemctl restart: svc-restart svc-force | systemctl reload: svc-restart | systemctl enable: svc-auto | systemctl disable: svc-auto svc-stop | systemctl mask: svc-auto | systemctl --failed: svc-stopped | systemctl list-units: svc svc-stopped | systemctl list-unit-files: svc svc-stopped | systemctl list-dependencies: svc-deps | systemctl list-timers: task-list task-info | systemctl edit: sc-failure cim-svc | systemctl cat: cim-svc | service: svc svc-start | chkconfig: svc-auto | journalctl: winevent event-msg | journalctl -u: filterhash winevent | journalctl -f: gc-wait winevent | journalctl -p: event-level filterhash | dmesg: winevent event-level | syslog: winevent | logger: winevent | reboot: reboot | shutdown: reboot | poweroff: reboot | init: reboot
useradd: new-user | adduser: new-user | userdel: disable-user | usermod: set-user group-add | usermod -aG: group-add | usermod -L: disable-user | passwd: securestring set-user new-user | chage: set-user | getent: get-user get-group group-members | groupadd: new-group | gpasswd: group-add group-remove | gpasswd -d: group-remove | gpasswd -a: group-add | newgrp: group-add | sudo: whatif start-process
chmod: icacls-grant icacls set-acl | chmod +x: execpolicy run-ps1 unblock | chown: owner set-acl | chgrp: owner icacls-grant | getfacl: get-acl icacls | setfacl: icacls-grant set-acl | umask: get-acl | ls -Z: get-acl
export: env env-machine | env: env-list env | printenv: env-list env | set: env-list var | unset: var env | $path: path-split env | /etc/environment: env-machine | /etc: reg-drive reg-get | sysctl: reg-get reg-set | dconf: reg-get reg-set | ~/.bashrc: profile alias | .bashrc: profile | ~/.profile: profile env-machine | source: dot-source | .: dot-source | set -e: ea-stop try | set -euo pipefail: ea-stop | trap: try | exit: exit | exit 1: exit lastexit | $?: lastexit | $1: param | $@: param splat | getopts: param param-typed | read: param | local: function return | function: function | return: return | bash script.sh: run-ps1 | sh: run-ps1 ps1 | ./script.sh: run-ps1 | vim: ps1 | nano: ps1 | #!/bin/bash: ps1 | for: foreach range | for i in: foreach range | while: while | until: while | do: foreach while | done: foreach | case: switch | esac: switch | then: if | fi: if | elif: else | &&: if and | ||: and else | declare -a: array | declare -A: hash | jobs: job-get | bg: job | fg: job-receive | &: job | wait: job-wait
ip: ipconfig new-ip | ip a: ipconfig netadapter | ip addr: ipconfig netadapter | ip addr add: new-ip | ip link: netadapter | ip route: route | ip r: route | route -n: route | ifconfig: ipconfig netadapter | nmcli: new-ip set-dns netadapter | ethtool: netadapter | ping: ping | traceroute: route ping | mtr: ping route | dig: dns | nslookup: dns | host: dns | getent hosts: dns | resolvectl: set-dns dns | /etc/resolv.conf: set-dns dns | nc: tnc | nc -z: tnc | nc -zv: tnc | telnet: tnc | nmap: tnc listen | ss: listen port-owner | ss -t: listen | ss -tlnp: listen port-owner | ss -tulpn: listen port-owner | netstat: listen port-owner | netstat -tulpn: listen port-owner | fuser: port-owner kill
iptables: fw-list fw-new | iptables -L: fw-list | iptables -A: fw-new | iptables -D: fw-remove | ufw: fw-list fw-new fw-profile | ufw allow: fw-new | ufw deny: fw-new fw-off | ufw delete: fw-remove | ufw status: fw-list fw-profile | nft: fw-list fw-new | firewall-cmd: fw-list fw-new | firewall-cmd --list-all: fw-list | firewall-cmd --add-port: fw-new | firewall-cmd --add-service: fw-new | firewall-cmd --remove-port: fw-remove | curl: iwr irm | curl -o: iwr-out | curl -O: iwr-out | curl -I: iwr irm-headers | curl -H: irm-headers | curl -d: irm-post | curl -X: irm-post | wget: iwr-out iwr | httpie: irm | smbclient: smb-list unc | exportfs: smb-list smb-new | /etc/exports: smb-new | showmount: smb-list | mount -t: unc psdrive
ssh: enter-pssession invoke-command | ssh host command: invoke-command | ssh-copy-id: pssession | pssh: fan-out | ansible: fan-out invoke-command | tmux: pssession job | screen: pssession job | dnf: module-install module-find | dnf install: module-install | dnf search: module-find | dnf list: module-list | yum: module-install module-find | apt: module-install module-find | apt install: module-install | apt search: module-find | apt list: module-list | rpm: module-list | rpm -q: module-list | rpm -ql: gcm-module | dpkg: module-list | dpkg -l: module-list | pip: module-install module-find | npm: module-install module-find | logrotate: cleanup older-than | tmpwatch: cleanup older-than | cron.daily: cleanup task-register | hostname: env | uname: psdrive cim-svc | diff: where unique
tasklist: ps | taskkill: kill | net user: get-user new-user | net localgroup: get-group group-add | net share: smb-list | net use: unc psdrive | net start: svc-start | net stop: svc-stop | sc: sc-failure cim-svc | sc query: svc | schtasks: task-list task-register | reg query: reg-get | reg add: reg-set reg-new | regedit: reg-drive reg-get | copy: cp | move: mv | del: rm | tracert: route ping | services.msc: svc | eventvwr: winevent | taskmgr: ps-cpu ps-ws | systeminfo: uptime cim-svc`;
/** [[first word, the other words], ids] for every entry above. */
const TWINS = LINUX.trim().split(/\s*\n\s*/).flatMap(l => l.split(/\s+\|\s+(?=\S)/)).map(e => { const i = e.lastIndexOf(": "); return [e.slice(0, i).split(/\s+/), e.slice(i + 2).split(/\s+/)]; });
/** -la fits into -lah and -al. Everything else has to be the same word. */
const cluster = w => /^-[A-Za-z]+$/.test(w), inside = (small, big) => small === big || cluster(small) && cluster(big) && [...small].every(c => big.includes(c));
/** What the lines above say about a query: card id -> [points, the words of the query that it answers]. */
function twins(text) {
  const W = text.trim().split(/\s+/); if (W[0] === "sudo" && W.length > 1) W.shift(); let best = null;
  for (const [key, ids] of TWINS) { if (key[0] !== W[0] && key[0] !== W[0].toLowerCase()) continue; const used = key.slice(1).map(x => W.slice(1).find(w => inside(x, w) || x.toLowerCase() === w.toLowerCase() && !cluster(x))); if (used.includes(undefined)) continue; const size = key.length + key.slice(1).join("").length / 100; if (!best || size > best.size) best = { size, ids, used: [W[0], ...used].map(plain) }; }
  return new Map(best?.ids.map((id, r) => [id, [170 - 18 * r, best.used]]));
}

const plain = t => String(t ?? "").toLowerCase().replace(/[`"'?!,]/g, "").trim(), tight = t => String(t ?? "").toLowerCase().replace(/\s+/g, "");
/** Words that say nothing about what somebody is looking for. */
const EMPTY = new Set("a an the to of in on at is am are was do does did i me my it its how what which where when with for and or can could want need you your that this there command commands cmdlet cmdlets linux bash powershell windows equivalent please forgot like".split(" "));
const stem = w => w.length > 4 ? w.replace(/(?:ing|ed|es|s|e)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w, words = t => plain(t).split(/[\s/]+/).filter(Boolean);
const list = x => [x ?? []].flat();
/** Everything the search knows about some cards. */
export const indexOf = cards => cards.map(card => {
  const name = plain(card.name), twin = plain(card.bash?.[0]), first = name.split(/\s+/)[0];
  return { card, name, tight: tight(card.name), words: words(card.name), noun: /^[a-z]+-[a-z]+$/.test(first) ? first.split("-") : [], raw: list(card.alias).map(a => a.toLowerCase()), twin, tools: twin.split(/\s+/), what: ` ${plain(card.what)}`, find: ` ${plain(card.find)}`, full: ` ${plain(card.full)}`, rest: ` ${plain([pattern(card), card.care, card.bash?.[1], ...card.parts.map(p => p[1]), ...card.examples.map(e => e.cmd), eggById[card.id]?.ask].join(" "))}` };
});
const INDEX = indexOf(CARDS);
/** How well one word fits a card, from 0 to 60. The start of a word counts more than its middle. */
function fits(x, w) {
  const s = stem(w), starts = (text, a, b) => text.includes(` ${w}`) ? a : text.includes(` ${s}`) ? b : 0; if (x.name === w) return 60; if (x.raw.includes(w)) return 55; if (x.words.includes(w)) return 45;
  if (x.tools[0] === w || x.noun[1] === w) return 40; if (x.name.startsWith(w)) return 30; return starts(x.what, 25, 21) || starts(x.find, 20, 17) || (x.tools.some(t => t && inside(w, t)) ? 18 : 0) || starts(x.full, 16, 15) || (x.name.includes(w) ? 14 : w.length > 3 && (x.what + x.find).includes(w) ? 8 : x.noun[0] === w ? 6 : starts(x.rest, 5, 3));
}
/** Finds cards by name, by their Linux twin, or by what they are for: "Get-ChildItem", "tail -f", "how do I kill a process". The best ones come first. */
export function search(text, index = INDEX) {
  // A whole pipe: what answers each part, taken in turns.
  const parts = String(text ?? "").split(/\s\|\s/).filter(t => t.trim()); if (parts.length > 1 && !index.some(x => x.tight === tight(text))) { const L = parts.map(t => search(t, index).slice(0, 4)), out = new Set(); for (let i = 0; i < 4; i++) for (const l of L) if (l[i]) out.add(l[i]); return [...out]; }
  const typed = String(text ?? "").trim().toLowerCase(), q = plain(text), all = q.split(/\s+/).filter(Boolean), known = w => index.some(x => x.name.includes(w)), linux = twins(String(text ?? "")); if (!typed) return [];
  // A sign like ? or @{} is a name of its own. So is a single word like "where" that says nothing in a longer question.
  const sign = x => x.raw.includes(typed) || x.tight === tight(typed), W = all.filter(w => !EMPTY.has(w) && (!/^\d+$/.test(w) || known(w))), lone = !W.length && all.length < 2;
  const hits = index.map(x => {
    const [bonus, covers] = linux.get(x.card.id) ?? [0, []], L = W.map(w => Math.max(fits(x, w), covers.includes(w) ? 45 : 0)), own = lone ? x.words.includes(q) || x.noun.includes(q) ? 60 : x.name.startsWith(q) && q.length > 1 ? 30 : /[^\w\s]/.test(typed) && x.tight.includes(tight(typed)) ? 40 : 0 : 0;
    const whole = sign(x) ? 200 : x.twin && x.twin === q ? 185 : q && x.name.startsWith(q) || x.name === all.join("-") ? 80 : q.includes(" ") && x.twin.startsWith(q) ? 90 : q.includes(" ") && (x.what + x.find).includes(q) ? 60 : 0;
    return { card: x.card, n: lone ? +!!(own || bonus || whole) : Math.max(L.filter(Boolean).length, sign(x) ? W.length : 0), score: L.reduce((a, b) => a + b, 0) + own + bonus + whole };
  }), most = Math.max(0, ...hits.map(h => h.n)); return most ? hits.filter(h => h.n === most).sort((a, b) => b.score - a.score).map(h => h.card) : [];
}
/** Ids that the Linux words above lead to. For the tests: every one of them has to exist. */
export const TWIN_IDS = [...new Set(TWINS.flatMap(t => t[1]))];
