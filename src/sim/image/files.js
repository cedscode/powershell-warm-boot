/** What lies on the disks: the data of the island, the home folders, Windows, and the registry. */
import { NATIVE, onTick } from "../core/registry.js";
import { HOME, PLAYER } from "../../game/config.js";
import { regKey, regSet } from "../reg.js";
import { svcOf } from "../services.js";

const at = (d, h = 0, m = 0, s = 0, mo = 5, y = 2026) => Date.UTC(y, mo, d, h, m, s), two = n => String(n).padStart(2, "0"), OLD = at(9, 15, 10, 0, 4), MB = 2 ** 20;
/** Dice that always roll the same, one set for every file. */
const dice = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, pick = (r, L) => L[Math.floor(r() * L.length)], mix = (r, L) => { const A = [...L]; for (let i = A.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [A[i], A[j]] = [A[j], A[i]]; } return A; };
const stamp = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`; };

/* ---------- the load balancer log ---------- */
/** 658 lines: 517 are fine, 66 have a 5xx in field 9. 31 of those come from the load balancer itself (field 10 is "-"), 35 from the servers behind it. 4 clients hung up (460). */
export function albLog() {
  const r = dice(9), rep = (n, v) => Array(n).fill(v), bad = mix(r, [...rep(21, [500, 500]), ...rep(6, [502, 502]), ...rep(8, [503, 503]), ...rep(9, [502, "-"]), ...rep(8, [503, "-"]), ...rep(14, [504, "-"])]), good = mix(r, [...rep(517, [200, 200]), ...rep(14, [301, 301]), ...rep(9, [302, 302]), ...rep(21, [304, 304]), ...rep(3, [400, 400]), ...rep(2, [401, 401]), ...rep(5, [403, 403]), ...rep(17, [404, 404]), ...rep(4, [460, "-"])]);
  /* the trouble starts at 09:05 */
  const from = Date.UTC(2026, 5, 20, 9, 2, 0), L = []; bad.forEach((c, i) => L.push([from + (i < 9 ? r() * 175e3 : 180e3 + r() * 74e3), c])); good.forEach(c => L.push([from + r() * 298e3, c])); L.sort((a, b) => a[0] - b[0]);
  const AGENT = ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", "curl/8.13.0", "ferry-app/3.2 (Android 16)", "weather-station/1.4"], NET = ["203.0.113.", "198.51.100.", "192.0.2."], hex = n => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join("");
  return L.map(([t, [code, back]]) => {
    const ms = Math.floor(t), iso = new Date(ms).toISOString().replace("Z", `${String(Math.floor(r() * 1000)).padStart(3, "0")}Z`), slow = code >= 500, dead = back === "-", target = dead && code !== 460 ? "-" : `${pick(r, ["10.0.1.21", "10.0.2.34"])}:8080`, path = slow ? pick(r, ["/api/tides", "/api/tides", "/api/tides", "/api/status"]) : code === 404 ? pick(r, ["/wp-login.php", "/api/ferry", "/admin", "/favicon.ico"]) : code === 401 || code === 403 ? "/api/messages" : pick(r, ["/", "/", "/api/status", "/api/status", "/api/huts", "/api/tides", "/status.txt", "/files/tide-table.csv"]);
    const T = dead ? ["-1", "-1", "-1"] : ["0.000", (slow ? 4 + r() * 25 : 0.004 + r() * 0.3).toFixed(3), "0.000"], verb = path === "/api/messages" ? "POST" : "GET", size = code === 200 ? 380 + Math.floor(r() * 5200) : code === 304 ? 0 : 150 + Math.floor(r() * 400), arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/island-web/73e2d6bc24d8a067";
    return `http ${iso} app/island-web/50dc6c495c0c9188 ${pick(r, NET)}${10 + Math.floor(r() * 90)}:${32768 + Math.floor(r() * 28000)} ${target} ${T.join(" ")} ${code} ${back} ${90 + Math.floor(r() * 300)} ${size} "${verb} http://www.registrykey.example:80${path} HTTP/1.1" "${pick(r, AGENT)}" - - ${arn} "Root=1-${Math.floor(ms / 1000).toString(16)}-${hex(24)}" "-" "-" 0 ${iso} "forward" "-" "-" "${target}" "${back}" "-" "-"`;
  }).join("\n") + "\n";
}

/* ---------- the radio ---------- */
const TALK = [
  ["INFO", "ch07", "jetty", "Radio check. The boardwalk is dry."], ["INFO", "ch07", "kitchen", "Soup is ready. Count your spoons after lunch."], ["INFO", "ch07", "turbine", "All three turbines are turning."], ["INFO", "ch07", "turbine", "Turbine 3 hums a tune. It is not a good tune."], ["INFO", "ch07", "reef", "Water at 27 degrees. The coral is happy."], ["INFO", "ch07", "reef", "Counted 1204 crabs. Will count again."], ["INFO", "ch07", "lighthouse", "Lamp is clean. Lens is clean. Hands are not."],
  ["INFO", "ch12", "coast", "Weather report: storm from the east, 7 on the scale."], ["INFO", "ch12", "coast", "Radio check. We hear you well."], ["INFO", "ch12", "barnacle", "Position two miles east of the reef. All well."], ["INFO", "ch12", "limpet", "Fishing north of the island. No fish so far."], ["INFO", "ch12", "limpet", "Still no fish."], ["INFO", "ch07", "jetty", "Buck is on the jetty again. No action needed."], ["INFO", "ch07", "kitchen", "Who took the good ladle?"], ["INFO", "ch07", "workshop", "Found the ladle. It is a wrench now."],
  ["WARN", "ch12", "coast", "Storm warning for tonight. Stay inside."], ["WARN", "ch07", "turbine", "Turbine 3 shakes more than usual."], ["WARN", "ch12", "KEY-1", "No answer from the coast. Trying again."], ["WARN", "ch07", "jetty", "Waves over the first step."], ["WARN", "ch07", "KEY-1", "Weak signal from LIGHT-01. The storm sits right between us."], ["ERROR", "ch12", "KEY-1", "Message not sent. The queue is full."], ["ERROR", "ch07", "KEY-1", "Timeout while waiting for REEF-01."]
];
const say = (t, [level, ch, who, text]) => `${stamp(t)} ${level} ${ch} ${who}: ${text}`;
function callsLog() {
  const r = dice(7), L = [], put = (d, h, m, s, ...x) => L.push([at(d, h, m, s), x]); for (let t = at(19, 6, 0, 4); t < at(21, 9, 10); t += 12e4 + r() * 132e4) { const h = new Date(t).getUTCHours(), x = pick(r, h < 5 || h > 21 ? TALK.slice(7, 12).concat(TALK.slice(15)) : TALK); L.push([t, x]); }
  put(19, 22, 40, 51, "WARN", "ch07", "turbine", "Storm is here. Turbine 3 at 5.8 mm/s."); put(19, 22, 41, 6, "ERROR", "ch07", "KEY-1", "[ALARM] Antenna hit by lightning. Going down."); put(19, 22, 42, 7, "INFO", "ch07", "KEY-1", "Relay restarted. Station KEY-1 is listening."); put(19, 22, 43, 30, "WARN", "ch12", "KEY-1", "No answer from the coast. Trying again."); put(19, 23, 12, 44, "ERROR", "ch16", "limpet", "MAYDAY MAYDAY. Engine is dead, we drift towards the reef."); put(19, 23, 13, 2, "INFO", "ch16", "KEY-1", "Limpet, we hear you. Say your position."); put(19, 23, 13, 40, "INFO", "ch16", "limpet", "One mile north of the lighthouse. STORM is pushing us south."); put(19, 23, 14, 15, "INFO", "ch16", "lighthouse", "I see them. Turning the lamp."); put(19, 23, 58, 21, "INFO", "ch16", "limpet", "Engine runs again. Thank you. Still no fish."); put(20, 1, 20, 9, "ERROR", "ch07", "KEY-1", "[ALARM] Water in the cable hut."); put(20, 1, 41, 33, "INFO", "ch07", "workshop", "Pumped it out. It was mostly crabs.");
  put(20, 20, 6, 12, "WARN", "ch12", "KEY-1", "No answer from the coast. Trying again."); put(20, 20, 31, 5, "INFO", "ch12", "coast", "We are back. The STORM took our antenna, too."); put(21, 1, 52, 40, "ERROR", "ch07", "KEY-1", "[ALARM] Main power lost. Running on batteries."); put(21, 1, 53, 2, "ERROR", "ch16", "barnacle", "Mayday, we lost the light of the island. Is anybody there?"); put(21, 1, 53, 48, "INFO", "ch16", "lighthouse", "Barnacle, steer 270. I have a very large torch."); put(21, 3, 20, 14, "INFO", "ch12", "coast", "The next ferry comes in five months. Sorry."); put(21, 6, 10, 3, "INFO", "ch07", "tower", "Storm from the east. Everybody eats inside today."); put(21, 9, 11, 27, "INFO", "ch07", "jetty", "Buck says the new admin is at the keyboard.");
  L.sort((a, b) => a[0] - b[0]); return L.map(([t, x]) => say(t, x)).join("\n") + "\n";
}
function oldCalls(d) { const r = dice(100 + d), L = []; for (let t = at(d, 0, 9, 30); t < at(d + 1); t += 6e5 + r() * 42e5) L.push([t, pick(r, TALK)]); if (d === 17) L.push([at(d, 14, 31, 8), ["ERROR", "ch16", "barnacle", "Mayday, there is a crab on the bridge."]], [at(d, 14, 39, 40), ["INFO", "ch16", "barnacle", "Mayday cancelled. The crab can steer."]]); return L.sort((a, b) => a[0] - b[0]).map(([t, x]) => say(t, x)).join("\n") + "\n"; }
/** While somebody listens (Get-Content -Wait), the radio talks: one line every few seconds, as long as the relay runs. */
onTick((sys, ms) => {
  const s = sys.s, L = s.ears; if (!L?.length || s.role !== "main") return; const f = "C:\\Island\\Radio\\calls.log"; if (!L.some(p => p.toLowerCase() === f.toLowerCase()) || svcOf(sys, "RadioRelay")?.state !== "Running" || !sys.fs.isFile(f)) return;
  s.hush = (s.hush ?? 1500) - ms; while (s.hush <= 0) { s.hush += 3500; sys.fs.append(f, say(s.now, TALK[(s.heard = (s.heard ?? 3) + 5) % TALK.length]) + "\n"); }
});

/* ---------- tables ---------- */
function output() {
  const r = dice(3), L = ["Time,Turbine,MW,RPM,Temp"]; for (let t = at(20); t <= at(21, 9); t += 36e5) for (const n of [1, 2, 3]) { const h = (t - at(20)) / 36e5, off = h === 26 || h === 27, weak = n === 3 && (h === 20 || h === 21 || h >= 28 && h <= 31), mw = off ? 0 : weak ? 7 + r() * 2.9 : [21.2, 20.4, 18.1][n - 1] + (r() - 0.5) * 2.4; L.push(`${stamp(t).slice(0, 16)},${n},${mw.toFixed(1)},${off ? 0 : Math.round(mw * 62 + 90 + r() * 40)},${off ? 31 : Math.round(54 + n * 3 + mw * 0.4 + r() * 5)}`); } return L.join("\n") + "\n";
}
const TURBINES = JSON.stringify({ station: "Registry Key", maxMW: 64, updated: "2026-06-21T09:00:00+08:00", turbines: [{ id: 1, name: "Alma", status: "running", hours: 41208, bearing: { temp: 61, limit: 90 } }, { id: 2, name: "Bruno", status: "running", hours: 38977, bearing: { temp: 64, limit: 90 } }, { id: 3, name: "Coral", status: "shaking", hours: 52310, bearing: { temp: 83, limit: 90 } }], mechanic: { name: "Rafi", channel: 7 } }, null, 2) + "\n";
const FOOD = "Item,Shelf,Count,Unit,Expires\nRice,dry,42,kg,2027-03-01\nBeans,dry,31,can,2027-08-15\nCoconut,dry,118,piece,2026-07-04\nFlour,dry,9,kg,2026-11-20\nSalt,dry,6,kg,2030-01-01\nTea,dry,4,box,2026-12-31\nCoffee,dry,2,kg,2026-10-12\nNoodles,dry,27,bag,2027-01-30\nDried fish,dry,14,kg,2026-06-12\nSea grapes,cold,8,kg,2026-06-24\nMilk,cold,12,litre,2026-06-19\nButter,cold,5,kg,2026-07-18\nEggs,cold,64,piece,2026-06-28\nCheese,cold,3,kg,2026-06-30\nKelp,cold,22,kg,2026-06-23\nMango juice,cold,17,litre,2026-08-02\nLimes,cold,95,piece,2026-06-26\nSoup,cellar,33,can,2028-02-10\nPeaches,cellar,20,can,2028-05-01\nWater,cellar,240,litre,2031-01-01\nOnions,cellar,11,kg,2026-07-09\nPotatoes,cellar,58,kg,2026-07-21\nBirthday cake,cold,1,piece,2026-06-20\nCandles,cellar,75,piece,2035-01-01\n";
const FERRY = "Date,Ship,From,Passengers,Crates,Status\n2026-01-12,Barnacle,Port Harmony,14,62,on time\n2026-01-26,Barnacle,Port Harmony,9,48,on time\n2026-02-09,Limpet,Coral Bay,3,12,late\n2026-02-23,Barnacle,Port Harmony,17,71,on time\n2026-03-09,Barnacle,Port Harmony,11,55,late\n2026-03-23,Pelican,Saltwater,22,104,on time\n2026-04-06,Barnacle,Port Harmony,8,39,cancelled\n2026-04-20,Pelican,Saltwater,19,96,on time\n2026-05-04,Barnacle,Port Harmony,12,58,on time\n2026-05-18,Limpet,Coral Bay,4,9,late\n2026-06-01,Pelican,Saltwater,25,110,on time\n2026-06-15,Barnacle,Port Harmony,31,7,on time\n2026-11-23,Barnacle,Port Harmony,0,0,planned\n";
const CARGO = "Crate;Content;Kg;For\n101;Rice;25;Odette\n102;Coconut oil;18;Odette\n103;Copper wire;64;Rafi\n104;Bearings;112;Rafi\n105;Microscope;9;Kimo\n106;Glass jars;31;Kimo\n107;Radio tubes;4;Bea\n108;Lamp oil;40;Tala\n109;Rubber boots;22;Tala\n110;One very small ladder;2;Buck\n";
const README = `REGISTRY KEY POWER STATION

This server looks after three turbines, one radio and ten huts.

  C:\\Island\\Turbine    what the turbines make, hour by hour
  C:\\Island\\Kitchen    what is left to eat
  C:\\Island\\Harbour    who comes, and when
  C:\\Island\\Radio      everything the radio has heard
  C:\\Island\\Logs       logs, and some very old logs
  C:\\Island\\Web        our page
  C:\\Island\\bin        the programs. Do not move them.

To whoever reads this: the last admin took the last ferry.
If the lights are out, it is your turn now. Start at the jetty.
`;
const RECIPES = { "coconut-soup.txt": "Coconut soup\n3 coconuts\n1 litre of water\n2 limes\nsalt\nCook it until Rafi stops asking.\n", "kelp-stew.txt": "Kelp stew\n2 kg kelp\n1 kg potatoes\n3 onions\nCook it for one hour. Then cook it for another hour.\n", "island-bread.txt": "Island bread\n1 kg flour\n20 g salt\n0.6 litre water\nWait. Bake. Wait again.\n", "storm-tea.txt": "Storm tea\n1 pot of tea\n1 lime\n1 blanket\n" };
const HOSTS = `# Copyright (c) 1993-2009 Microsoft Corp.
#
# This is a sample HOSTS file used by Microsoft TCP/IP for Windows.
#
# This file contains the mappings of IP addresses to host names. Each
# entry should be kept on an individual line. The IP address should
# be placed in the first column followed by the corresponding host name.
# The IP address and the host name should be separated by at least one
# space.
#
# Additionally, comments (such as these) may be inserted on individual
# lines or following the machine name denoted by a '#' symbol.
#
# localhost name resolution is handled within DNS itself.
#	127.0.0.1       localhost
#	::1             localhost
`;
const PUMP = `<#
.SYNOPSIS
Looks at the pumps of the reef.
.PARAMETER Limit
How many litres a minute are enough.
#>
param(
    [int]$Limit = 300
)

$litres = 412
if ($litres -ge $Limit) {
    "The pumps move $litres litres a minute. That is enough."
} else {
    "Only $litres litres a minute. Call Rafi."
}
`;

function data(sys) {
  const fs = sys.fs, put = (p, t, mt = OLD, o = {}) => fs.put(p, t, { ct: Math.min(mt, OLD), mt, at: mt, ...o }), I = "C:\\Island\\";
  put(I + "README.txt", README, at(20, 16, 58)); put(I + "spare-key.txt", "The spare key of the key cabinet hangs behind the tide table.\nPlease do not tell Rafi.\n", at(20, 17, 2), { attr: "AH" });
  put(I + "Turbine\\output.csv", output(), at(21, 9, 0, 3)); put(I + "Turbine\\turbines.json", TURBINES, at(21, 9, 0, 3)); put(I + "Turbine\\manual.txt", "How to look after a turbine\n1. Listen. A happy turbine hums.\n2. Touch the housing. Warm is fine, hot is not.\n3. When it shakes, slow it down before you look for the reason.\n4. Never oil a running bearing. Yes, Rafi, that means you.\n");
  put(I + "Kitchen\\inventory.csv", FOOD, at(20, 19, 30)); put(I + "Kitchen\\menu.txt", "Sunday: coconut soup\nMonday: kelp stew\nTuesday: rice and beans\nWednesday: kelp stew, again\nThursday: soup from a can\nFriday: fish, if there is fish\nSaturday: whatever is left\n", at(20, 19, 41)); for (const [n, t] of Object.entries(RECIPES)) put(I + "Kitchen\\recipes\\" + n, t, at(11, 14, 20, 0, 1));
  put(I + "Harbour\\ferry.csv", FERRY, at(15, 18, 5)); put(I + "Harbour\\cargo.csv", CARGO, at(15, 18, 9)); put(I + "Harbour\\tides.csv", "Time,Metres\n2026-06-15 16:00,1.21\n2026-06-15 16:30,1.34\n2026-06-15 17:00,1.46\n2026-06-15 17:30,1.55\n", at(15, 17, 30));
  put(I + "Radio\\calls.log", callsLog(), at(21, 9, 11, 27)); for (const d of [15, 16, 17, 18]) put(`${I}Radio\\archive\\calls-2026-06-${d}.log`, oldCalls(d), at(d + 1, 0, 0, 5));
  put(I + "Logs\\alb-sample.log", albLog(), at(20, 17, 10, 12)); for (const [y, m, size] of [[2025, 11, 61], [2026, 0, 58], [2026, 1, 47], [2026, 2, 66], [2026, 3, 52], [2026, 4, 49]]) { const mo = `${y}-${two(m + 1)}`; put(`${I}Logs\\turbine-${mo}.log`, `${mo}-01 00:00:02 INFO All three turbines are turning.\n${mo}-01 00:05:02 INFO All three turbines are turning.\n${mo}-01 00:10:02 INFO All three turbines are turning.\n`, at(new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), 23, 55, 2, m, y), { ct: at(1, 0, 0, 2, m, y), sz: Math.round(size * MB * 1.01) + 317 }); }
  const B = []; for (let d = 14; d < 21; d++) { B.push(`2026-06-${two(d)} 02:00:01 INFO Backup started`, `2026-06-${two(d)} 02:03:${two(10 + d)} INFO ${1180 + d * 7} files copied to D:\\Backup`); if (d === 17) B.push(`2026-06-17 02:03:31 WARN C:\\Island\\Kitchen\\menu.txt was open, skipped`); if (d === 19) B.push(`2026-06-19 02:03:33 ERROR D:\\Backup\\island-2026-06-19.zip is damaged`); B.push(`2026-06-${two(d)} 02:04:${two(10 + d)} INFO Backup finished`); } put(I + "Logs\\backup.log", B.join("\n") + "\n", at(20, 2, 4, 30));
  for (const [d, size, menu] of [[7, 11.8, "Sunday: fresh fish\nMonday: fish\nTuesday: soup with fish\nWednesday: soup without fish\n"], [14, 12.4, "Sunday: rice with limes\nMonday: rice with beans\nTuesday: beans with limes\nWednesday: birthday cake, do not tell Bea\n"]]) put(`D:\\Backup\\island-2026-06-${two(d)}.zip`, "PK", at(d, 2, 4, 9), { bin: true, sz: Math.round(size * MB), zip: [{ path: "Kitchen\\menu.txt", c: menu, mt: at(d - 1, 19) }, { path: "Harbour\\ferry.csv", c: FERRY, mt: at(d - 1, 18) }, { path: "Turbine\\turbines.json", c: TURBINES, mt: at(d - 1, 23) }] }); put("D:\\Backup\\README.txt", "Every night at two the backup comes here.\nIf a zip is damaged, take the one before it.\n");
  put(`${HOME}\\Downloads\\pump-check.ps1`, PUMP, at(20, 18, 11), { zone: "https://downloads.registrykey.example/pump-check.ps1" }); put(`${HOME}\\Documents\\todo.txt`, "[ ] find out where the light switch is\n[ ] find out who took the ladle\n[ ] learn PowerShell before Thursday\n", at(20, 18, 20));
  const last = p => { const n = fs.get(p); let t = 0; for (const { path, node } of fs.list(p)) t = Math.max(t, node.t === "d" ? last(path) : node.mt); if (t) n.mt = n.at = t; n.ct = Math.min(n.ct, OLD); return n.mt; }; for (const d of ["Turbine", "Kitchen", "Harbour", "Radio", "Logs"]) last(I + d); last("D:\\Backup");
}
/** The other two machines: a small task each. */
function small(sys, role) {
  const put = (p, t, mt = OLD) => sys.fs.put(p, t, { ct: Math.min(mt, OLD), mt, at: mt }), r = dice(role === "reef" ? 21 : 22), L = []; if (role === "reef") {
    for (let i = 0; i < 24; i++) L.push(`${stamp(at(20, 10) + i * 36e5).slice(0, 16)},${["north", "east", "south", "west"][i % 4]},${(26.4 + r() * 1.6).toFixed(1)},${Math.round(200 + r() * 90)}`); put("C:\\Island\\Reef\\coral.csv", `Time,Side,Temp,Crabs\n${L.join("\n")}\n`, at(21, 9)); put("C:\\Island\\Logs\\pump.log", Array.from({ length: 30 }, (_, i) => `${stamp(at(21, 4, 0, 5) + i * 6e5)} ${i === 17 ? "WARN Only 212 litres a minute. A crab is in the pipe." : `INFO ${395 + Math.round(r() * 12)} litres a minute`}`).join("\n") + "\n", at(21, 8, 50, 5));
  } else { for (let i = 1; i <= 24; i++) L.push(`${i},${i % 7 === 3 ? "dark" : "lit"},${Math.round(400 + r() * 3000)}`); put("C:\\Island\\Lantern\\lamps.csv", `Lamp,State,Hours\n${L.join("\n")}\n`, at(21, 5)); put("C:\\Island\\Logs\\lantern.log", Array.from({ length: 18 }, (_, i) => `${stamp(at(20, 18) + i * 27e5)} INFO The lamp turned ${240 + Math.round(r() * 9)} times`).join("\n") + "\n", at(21, 6, 45)); put("C:\\Island\\Radio\\calls.log", callsLog().split("\n").filter(l => /lighthouse|coast/.test(l)).join("\n") + "\n", at(21, 6)); }
}

/* ---------- Windows itself ---------- */
function windows(sys, role) {
  const fs = sys.fs, dir = (p, o = {}) => { fs.mkdir(p); Object.assign(fs.get(p), { ct: OLD, mt: OLD, at: OLD, ...o }); }, exe = (p, sz) => { if (!fs.has(p)) fs.put(p, "MZ", { bin: true, sz, ct: OLD, mt: OLD }); }, size = n => 24576 + [...n].reduce((a, x) => a * 31 + x.charCodeAt(0) >>> 0, 7) % 90 * 4096;
  for (const d of ["PerfLogs", "Program Files\\Common Files", "Program Files\\WindowsPowerShell\\Modules", "Program Files\\PowerShell\\Modules", "Program Files\\PowerShell\\7\\Modules", "Program Files (x86)\\Common Files", "Windows\\System32\\WindowsPowerShell\\v1.0\\Modules", "Windows\\Temp", "Windows\\System32\\Tasks", "Windows\\System32\\winevt\\Logs"]) dir("C:\\" + d); dir("C:\\ProgramData", { attr: "H" }); dir("C:\\ProgramData\\Microsoft"); dir("C:\\$Recycle.Bin", { attr: "HS" }); dir("C:\\System Volume Information", { attr: "HS" }); dir("C:\\Recovery", { attr: "HS" }); fs.put("C:\\pagefile.sys", "", { sz: 1.375 * 2 ** 30, bin: true, attr: "AHS", ct: OLD, mt: at(18, 21, 37, 20) }); fs.put("C:\\DumpStack.log.tmp", "", { sz: 12288, bin: true, attr: "AHS", ct: OLD, mt: at(18, 21, 37, 20) });
  for (const d of NATIVE.values()) if (/^C:\\Windows\\/i.test(d.path ?? "")) exe(d.path, size(d.name)); for (const n of ["pwsh.exe", "pwsh.dll"]) exe(`C:\\Program Files\\PowerShell\\7\\${n}`, n === "pwsh.exe" ? 301624 : 1245240); exe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", 454656); exe("C:\\Windows\\explorer.exe", 2927968); exe("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", 4201512);
  fs.put("C:\\Windows\\System32\\drivers\\etc\\hosts", HOSTS, { ct: OLD, mt: OLD }); fs.put("C:\\Windows\\Logs\\CBS\\CBS.log", "2026-06-18 21:33:08, Info                  CBS    TI: --- Initializing Trusted Installer ---\n2026-06-18 21:33:09, Info                  CBS    Session: 31260881_2212345678 finalized. Reboot required: yes [HRESULT = 0x00000000 - S_OK]\n", { ct: OLD, mt: at(18, 21, 33, 9), sz: 38 * MB }); fs.put("C:\\Windows\\System32\\license.rtf", "", { sz: 68412, ct: OLD, mt: OLD }); fs.put("C:\\Program Files\\PowerShell\\7\\powershell.config.json", "{\"Microsoft.PowerShell:ExecutionPolicy\":\"RemoteSigned\"}\n", { ct: OLD, mt: OLD });
  for (const u of role === "main" ? [PLAYER, "Administrator", "tala"] : [PLAYER, "Administrator"]) { const h = `C:\\Users\\${u}`, first = u === PLAYER ? at(19, 10, 24, 50) : OLD; for (const d of ["Desktop", "Documents", "Downloads", "Music", "Pictures", "Videos"]) dir(`${h}\\${d}`, { ct: first, mt: first }); dir(`${h}\\AppData`, { attr: "H", ct: first, mt: first }); for (const d of ["Local\\Temp", "Local\\Microsoft\\Windows\\PowerShell", "LocalLow", "Roaming\\Microsoft\\Windows\\PowerShell\\PSReadLine", "Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"]) dir(`${h}\\AppData\\${d}`, { ct: first, mt: first }); fs.put(`${h}\\NTUSER.DAT`, "regf", { bin: true, sz: 1.5 * MB, attr: "AH", ct: first, mt: at(21, 9, 13, 19) }); fs.get(h).ct = first; fs.get(h).mt = first; }
  for (const d of ["Documents", "Downloads", "Music", "Pictures", "Videos"]) dir(`C:\\Users\\Public\\${d}`); dir("C:\\Users\\Public\\Desktop", { attr: "H" }); const top = fs.get("C:\\"); for (const n of top.c.values()) if (n.t === "d" && n.n !== "Island") n.ct = n.mt = OLD;
}

/* ---------- the registry ---------- */
function registry(sys, role) {
  const s = sys.s, set = (key, o) => { regKey(sys, key, { make: true }); for (const [n, v] of Object.entries(o)) { const [d, type] = Array.isArray(v) && /^(String|ExpandString|DWord|QWord|MultiString|Binary)$/.test(v[1] ?? "") ? v : [v]; regSet(sys, key, n, d, type); } }, SW = "HKLM:\\SOFTWARE\\", MS = SW + "Microsoft\\", CC = "HKLM:\\SYSTEM\\CurrentControlSet\\", U = "HKCU:\\Software\\", sec = t => Math.floor(t / 1000);
  s.env = { Machine: { ComSpec: "%SystemRoot%\\system32\\cmd.exe", DriverData: "C:\\Windows\\System32\\Drivers\\DriverData", NUMBER_OF_PROCESSORS: "4", OS: "Windows_NT", Path: "%SystemRoot%\\system32;%SystemRoot%;%SystemRoot%\\System32\\Wbem;%SYSTEMROOT%\\System32\\WindowsPowerShell\\v1.0\\;%SYSTEMROOT%\\System32\\OpenSSH\\;C:\\Program Files\\PowerShell\\7\\", PATHEXT: ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC", POWERSHELL_DISTRIBUTION_CHANNEL: "MSI:Windows Server 2025 Standard", PROCESSOR_ARCHITECTURE: "AMD64", PSModulePath: "%ProgramFiles%\\WindowsPowerShell\\Modules;%SystemRoot%\\system32\\WindowsPowerShell\\v1.0\\Modules", TEMP: "%SystemRoot%\\TEMP", TMP: "%SystemRoot%\\TEMP", USERNAME: "SYSTEM", windir: "%SystemRoot%" }, User: { Path: "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;", TEMP: "%USERPROFILE%\\AppData\\Local\\Temp", TMP: "%USERPROFILE%\\AppData\\Local\\Temp" } }; s.policy.LocalMachine = "RemoteSigned";
  set(MS + "Windows NT\\CurrentVersion", { SystemRoot: "C:\\Windows", ProductName: "Windows Server 2025 Standard", EditionID: "ServerStandard", InstallationType: "Server", CurrentVersion: "6.3", CurrentBuild: "26100", CurrentBuildNumber: "26100", CurrentMajorVersionNumber: 10, CurrentMinorVersionNumber: 0, DisplayVersion: "24H2", UBR: 4351, RegisteredOwner: "Registry Key Power Station", RegisteredOrganization: "", InstallDate: sec(at(2, 9, 12, 0, 1)) }); set(MS + "Windows NT\\CurrentVersion\\Winlogon", { Shell: "explorer.exe", Userinit: "C:\\Windows\\system32\\userinit.exe,", AutoAdminLogon: "0" });
  set(MS + "Windows\\CurrentVersion", { ProgramFilesDir: "C:\\Program Files", CommonFilesDir: "C:\\Program Files\\Common Files", DevicePath: ["%SystemRoot%\\inf", "ExpandString"] }); set(MS + "Windows\\CurrentVersion\\Run", { SecurityHealth: ["%windir%\\system32\\SecurityHealthSystray.exe", "ExpandString"] }); set(MS + "Windows\\CurrentVersion\\RunOnce", {}); set(MS + "Windows\\CurrentVersion\\Policies\\System", { EnableLUA: 1, ConsentPromptBehaviorAdmin: 5, legalnoticecaption: "", legalnoticetext: "", shutdownwithoutlogon: 0 });
  const app = (id, DisplayName, DisplayVersion, Publisher, InstallDate, EstimatedSize) => set(`${MS}Windows\\CurrentVersion\\Uninstall\\${id}`, { DisplayName, DisplayVersion, Publisher, InstallDate, EstimatedSize, UninstallString: `MsiExec.exe /X${id}` }); app("{B3C7F2D0-64A1-4E0B-9F0E-1D5A2C7E6401}", "PowerShell 7-x64", "7.6.0.0", "Microsoft Corporation", "20260619", 296814); app("{2E1F6B0C-0A64-4C1D-8B7A-6400C0DE0001}", "Microsoft Visual C++ 2022 X64 Minimum Runtime - 14.44.35211", "14.44.35211", "Microsoft Corporation", "20260202", 2140); app("{5A9D0E11-64C4-4F7E-A1B2-77E1D0C06402}", "Island Tools", "2.1.0", "Registry Key Power Station", "20260202", 8204); if (role === "main") app("{7C0B4A90-33D2-4A6E-8E64-0B5E55E16403}", "Tide Table Viewer", "1.0.3", "Coral Bay Software", "20251104", 41200); set(`${MS}Windows\\CurrentVersion\\Uninstall\\Microsoft Edge`, { DisplayName: "Microsoft Edge", DisplayVersion: "138.0.3351.55", Publisher: "Microsoft Corporation", InstallDate: "20260618", NoRemove: 1 });
  set(MS + "PowerShell\\1\\ShellIds\\Microsoft.PowerShell", { Path: "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", ExecutionPolicy: "RemoteSigned" }); set(MS + "PowerShellCore\\InstalledVersions\\31ab5147-9a97-4452-8443-d9709f0516e1", { SemanticVersion: "7.6.0", InstallDir: "C:\\Program Files\\PowerShell\\7\\" }); set(SW + "Policies\\Microsoft\\Windows\\WindowsUpdate\\AU", { NoAutoRebootWithLoggedOnUsers: 1, AUOptions: 3 }); set(SW + "Classes", {});
  if (role === "main") { set(SW + "Island", { Station: "KEY-1", MaxMW: 64, StormMode: 0, DataPath: ["%SystemDrive%\\Island", "ExpandString"], Crew: [["Tala", "Rafi", "Odette", "Kimo", "Bea"], "MultiString"] }); set(SW + "Island\\Harbour", { NextFerry: "2026-11-23", Lights: 1 }); set(SW + "Island\\Radio", { Channel: 7, Distress: 16 }); set(SW + "Island\\Turbine", { Count: 3, MaxRpm: 1800, Interval: 5 }); }
  set(CC + "Control\\Terminal Server", { fDenyTSConnections: 0, TSEnabled: 1 }); set(CC + "Control\\Terminal Server\\WinStations\\RDP-Tcp", { PortNumber: 3389, UserAuthentication: 1 }); set(CC + "Control\\ComputerName\\ComputerName", { ComputerName: s.host }); set(CC + "Control\\ComputerName\\ActiveComputerName", { ComputerName: s.host }); set(CC + "Control\\TimeZoneInformation", { TimeZoneKeyName: "Singapore Standard Time", Bias: -480 }); set(CC + "Control\\Session Manager", { BootExecute: [["autocheck autochk *"], "MultiString"] }); set(CC + "Control\\Session Manager\\Environment", {}); set(CC + "Control\\FileSystem", { LongPathsEnabled: 0 }); set(CC + "Control\\Lsa", { LimitBlankPasswordUse: 1, RestrictAnonymous: 0 }); set(CC + "Services", {}); set(CC + "Services\\Tcpip\\Parameters", { Hostname: s.host, Domain: "", DataBasePath: ["%SystemRoot%\\System32\\drivers\\etc", "ExpandString"] });
  set("HKLM:\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0", { ProcessorNameString: s.hw.cpu, Identifier: "Intel64 Family 6 Model 106 Stepping 6", "~MHz": 2900 }); set("HKLM:\\SAM\\SAM", {}); set("HKCU:\\Environment", {}); set("HKCU:\\Control Panel\\International", { LocaleName: "en-US", sShortDate: "M/d/yyyy", sTimeFormat: "h:mm:ss tt" }); set("HKCU:\\Control Panel\\Desktop", { Wallpaper: "C:\\Windows\\web\\wallpaper\\Windows\\img0.jpg", ScreenSaveActive: "1" }); set(U + "Microsoft\\Windows\\CurrentVersion\\Run", {}); set(U + "Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced", { Hidden: 2, HideFileExt: 1, ShowTaskViewButton: 0 }); set("HKU:\\.DEFAULT", {}); for (const [k, v] of Object.entries({ ".ps1": "Microsoft.PowerShellScript.1", ".txt": "txtfilelegacy", ".log": "txtfilelegacy", ".csv": "" })) set(`HKCR:\\${k}`, { "(default)": v });
  const age = (k, t) => { k.t = t; for (const x of k.k.values()) age(x, t); }; for (const h of Object.values(s.reg)) age(h, at(18, 21, 37));
}

export default (sys, role) => { windows(sys, role); if (role === "main") data(sys); else small(sys, role); registry(sys, role); };
