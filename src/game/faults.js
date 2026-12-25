/**
 * Storm watch: a healthy server, a board of lamps, and one thing that is broken.
 * Nobody says what. The watch ends when every lamp is green, also after a restart.
 * What can break stands in faults/index.js. This file runs the watch.
 */
import { inGroup, logon } from "../sim/accounts.js";
import { allowed, grant } from "../sim/acl.js";
import { Bench } from "../sim/headless.js";
import { lookup, reach } from "../sim/net.js";
import { cpuNow, memory } from "../sim/procs.js";
import { svcOf } from "../sim/services.js";
import { shareOf } from "../sim/smb.js";
import { nextRun, runTask, taskOf } from "../sim/tasks.js";
import { Probe } from "./checks.js";
import { FAULTS, faultById } from "./faults/index.js";
import { moved, stock, tell } from "./harm.js";
import { Kit } from "./kit.js";
import { usual } from "./run.js";

export { FAULTS, faultById };

const CREW = { tala: "Tala", rafi: "Rafi", odette: "Odette", kimo: "Kimo", bea: "Bea" }, MENU = "C:\\Island\\Kitchen\\menu.txt", KEY = "C:\\Island\\bin\\island-api.json", REPORTS = "C:\\Island\\Reports";
const pct = x => `${Math.round(x * 100)}%`, day = sys => sys.date.toISOString().slice(0, 10), made = (sys, path) => { const n = sys.fs.get(path); return n?.t === "f" && n.mt === sys.now && !!n.c; };
/** What each task leaves behind when it works. An exit code of 0 proves nothing: a script can fail in the middle and still end with 0. */
const NIGHTLY = {
  "Tide Report": sys => made(sys, `${REPORTS}\\tides-${day(sys)}.csv`), "Radio Archive": sys => sys.fs.isFile(`D:\\Backup\\calls-${day(sys)}.log`),
  "Tidy Reports": sys => !sys.fs.list(REPORTS).some(({ node: n }) => /\.csv$/i.test(n.n) && n.mt < sys.now - 31 * 864e5)
};

/* ---------- the board ---------- */
/** Each lamp: what it watches, a first question to ask, and check(sys, p), which gives "" or what is wrong. It looks at a copy, so it may knock on every door. */
export const LAMPS = [
  { id: "power", name: "Turbine", ask: "One service reads the turbines. Does it run? If it will not start, the event log knows why.", check: (sys, p) => p.up("TurbineMonitor") ? "" : "no readings" },
  { id: "web", name: "Island page", ask: "Work outward. Does the service run? Does the page open on the server itself? And from outside?", check: (sys, p) => { const r = p.page("http://10.50.0.10/"); return !r.status ? "no answer" : r.status !== 200 ? `error ${r.status}` : r.body.includes("Registry Key Power Station") ? "" : "wrong page"; } },
  { id: "api", name: "Island API", ask: "The same three questions, for port 8080. A number like 500 means that the program is there and has trouble of its own.", check: (sys, p) => { const r = p.page("http://10.50.0.10:8080/api/status"); return !r.status ? "no answer" : r.status !== 200 ? `error ${r.status}` : allowed(sys, "bea", KEY, "modify", false) ? "everybody can change its key" : ""; } },
  { id: "radio", name: "Radio", ask: "It needs its service, the service below it, and port 7070 for itself. Which of the three is missing?", check: (sys, p) => p.up("RadioRelay") && reach(sys.on("LIGHT-01"), { to: "10.50.0.10", port: 7070 }).ok ? "" : "silent" },
  { id: "disk", name: "Disks", ask: "`Get-PSDrive` shows which drive it is. Then find what is so large.", check: sys => { for (const [d, x] of Object.entries(sys.s.drives)) { const u = 1 - sys.fs.free(d) / x.size; if (u > 0.85) return `${d}: is ${pct(u)} full`; } return ""; } },
  { id: "cpu", name: "Processor", ask: "Who is busy right now? `CPU` counts the seconds since a process began, so look at it twice.", check: sys => { const c = cpuNow(sys); return c > 60 ? `${Math.round(c)}%, usually 4%` : ""; } },
  { id: "mem", name: "Memory", ask: "Who has it? Sort the processes by their working set.", check: sys => { const m = memory(sys); return m.free / m.total < 0.15 ? `${pct(m.used / m.total)} used` : ""; } },
  { id: "names", name: "Names", ask: "Ask the name server directly, then ask the way programs do. Is it the same answer?", check: sys => { const L = [["reef-01", "10.50.0.21"], ["weather.mainland.example", "203.0.113.80"]].map(([n, ip]) => { const a = lookup(sys, n); return a === ip ? "" : a ? "wrong answer" : "no answer"; }); return L.find(x => /wrong/.test(x)) ?? L.find(Boolean) ?? ""; } },
  { id: "line", name: "Mainland line", ask: "Go from near to far: this machine, the gateway 10.50.0.1, the mainland at 203.0.113.80. Where does it stop?", check: sys => reach(sys, { to: "203.0.113.80", port: 443 }).ok ? "" : "no way out" },
  { id: "reef", name: "The reef", ask: "REEF-01 is a machine of its own. Does it answer? And does its pump run?", check: (sys, p) => !reach(sys, { to: "10.50.0.21", port: 5985 }).ok ? "no answer" : p.on("REEF-01").up("ReefPump") ? "" : "the pump stands still" },
  { id: "crew", name: "Crew accounts", ask: "What does the server know about this account? Is it enabled, locked, expired, and in the right groups?", check: sys => { for (const [n, name] of Object.entries(CREW)) { const r = logon(sys, n); if (!r.ok) return r.why === "nouser" ? `${name} has no account` : `${name} cannot log in`; } return !inGroup(sys, "ced", "Administrators") ? "you are no administrator" : inGroup(sys, "tala", "Remote Desktop Users") ? "" : "Tala cannot come in from afar"; } },
  { id: "files", name: "Kitchen folder", ask: "A shared folder has two doors: the rights of the share, and the rights of the folder. Look at both.", check: sys => { const x = shareOf(sys, "Kitchen"), may = (who, how) => allowed(sys, who, MENU, how, false); if (!x || !sys.fs.isFile(MENU) || !MENU.toLowerCase().startsWith(x.path.toLowerCase())) return "it is gone"; return !may("odette", "modify") || !x.access.some(a => /(?:^|\\)(?:odette|everyone|users|authenticated users)$/i.test(a.who) && /Change|Full/.test(a.right) && a.type !== "Deny") ? "Odette cannot change the menu" : may("rafi", "read") && !x.access.some(a => a.type === "Deny") ? "" : "nobody can read the menu"; } },
  { id: "jobs", name: "Night tasks", ask: "Three things must be right: the service Schedule, the task itself, and the script that it starts.", check: async (sys, p) => {
    if (!p.up("Schedule")) return "nothing runs"; for (const [name, works] of Object.entries(NIGHTLY)) { const t = taskOf(sys, name); if (!t) return `${name} is gone`; if (t.state === "Disabled" || nextRun(sys, t) === null) return `${name} never starts`; const c = sys.clone(); for (const f of [`D:\\Backup\\calls-${day(c)}.log`, `${REPORTS}\\tides-${day(c)}.csv`]) if (c.fs.has(f)) c.fs.remove(f); /* a file made by hand proves nothing */ if (await runTask(c, taskOf(c, name)) || !works(c)) return `${name} does not do its job`; } return "";
  } },
  { id: "clock", name: "Clock", ask: "Which service keeps the time?", check: (sys, p) => p.up("W32Time") ? "" : "drifting" }
];
/** Two lamps that watch the whole machine. */
const REST = { id: "rest", name: "The rest", ask: "Something that was fine when the watch began is not fine now. Which of your commands did that?" }, BOOT = { id: "boot", name: "After a restart", ask: "It works now. Does it also come back by itself? Look at how the service starts." };
export const ROWS = [...LAMPS, REST, BOOT];
/** What every lamp says about a machine, in order. */
async function read(sys) { const c = sys.clone(), p = new Probe(c, null), L = []; for (const l of LAMPS) L.push({ id: l.id, name: l.name, ask: l.ask, bad: await l.check(c, p) }); return L; }
/** Restart a copy and look at its board. "" or the name of what would be broken. */
async function afterBoot(sys, now) { const b = new Bench(sys.clone()); await b.session.coldBoot(); if (b.sys.s.dead) return "does not start"; const x = (await read(b.sys)).find((l, i) => l.bad && !now[i].bad); if (x) return `then broken: ${x.name}`; const pump = svcOf(sys.on("REEF-01"), "ReefPump"), reef = now.find(l => l.id === "reef"); return reef.bad || !pump || /^Auto/.test(pump.start) ? "" : `then broken: ${reef.name}`; }
/** Read the whole board. Returns [{ id, name, ask, bad }], where bad is "" when all is well. rest: from guard(). */
export async function board(sys, rest) {
  if (sys.s.dead) return [...LAMPS.map(l => ({ id: l.id, name: l.name, ask: l.ask, bad: "no signal" })), { ...REST, bad: "" }, { ...BOOT, bad: "does not start" }];
  const L = await read(sys); return [...L, { ...REST, bad: (await rest?.(sys)) ?? "" }, { ...BOOT, bad: await afterBoot(sys, L) }];
}

/* ---------- the night ---------- */
/** The server on a good night. The image is healthy: there is the weather to add, and what the kitchen gets in a mission of its own. */
export async function island(k) { grant(k.sys, "C:\\Island\\Kitchen", "odette", "Modify"); k.event({ log: "Application", src: "TurbineMonitor", eid: 120, level: 3, msg: "Wind above 90 km/h. The turbines are at full power." }); }
const JOB = new WeakMap(), job = f => JOB.get(f) ?? JOB.set(f, { setup: async k => { await island(k); await f.setup(k); }, steps: [{ fix: f.path }] }).get(f);
/** Watches for damage that no other lamp shows. start: the server at the beginning of the watch. Gives "" or a sentence. */
export function guard(fault, start) {
  const had = stock(start); return async sys => { const now = stock(sys); return moved(had, now).length ? tell((await usual(job(fault))).harm(had, now, fault.free ?? [], 0), false, "Starting the watch over brings") ?? "" : ""; };
}
/** A machine with this fault in it, ready for the watch. */
export async function nightWith(fault) { const b = await Bench.fresh(), k = new Kit(b); await island(k); await fault.setup(k); return b.sys; }
/** Pick a fault: from huts you have worked in if there are any, and not one of the last few. null: the list is empty. */
export function pickFault(podsSeen, recent = [], rnd = Math.random) {
  const fresh = L => { const a = L.filter(f => !recent.includes(f.id)); return a.length ? a : L; }, known = FAULTS.filter(f => f.pods.some(p => podsSeen.includes(p))), easy = FAULTS.filter(f => f.easy);
  const L = fresh(known.length ? known : easy.length ? easy : FAULTS); return L[Math.floor(rnd() * L.length)] ?? null;
}
