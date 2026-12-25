/**
 * The Task Scheduler: things that happen at a time, also when nobody is looking.
 *
 * A task: { path: "\\", name, state, desc, author, actions: [{ exe, args, dir }], triggers: [{ kind, at, every, days, rep: { every, for }, until, off }],
 *   user, logon: "Interactive" | "Password" | "Service", level, set: {}, made, last, result, next, pid }.
 * kind: Once, Daily, Weekly, AtStartup, AtLogOn. at, until, last, next: times in ms. every: days or weeks. result: the number of Get-ScheduledTaskInfo.
 */
import { Span, defType, enumType, fmtDate, isNum, make, parseDate, str } from "./core/objects.js";
import { NATIVE, onBoot, onTick } from "./core/registry.js";
import { fullName, inGroup, principal, userOf } from "./accounts.js";
import { logEvent } from "./events.js";
import { kill, procOf, prog, spawn } from "./procs.js";
import { runHidden } from "./session.js";
import { PLAYER } from "../game/config.js";
import { svcOf } from "./services.js";

const low = x => String(x).toLowerCase(), DAY = 864e5, LOG = "Microsoft-Windows-TaskScheduler/Operational", SRC = "Microsoft-Windows-TaskScheduler", PWSH = "C:\\Program Files\\PowerShell\\7\\pwsh.exe", PS5 = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
export const NEVER = 267011, RUNNING = 267009, STOPPED = 267014, NOFILE = 2147942402, BADLOGON = 2147943726, NOTHERE = 2147946720, DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const uri = t => `${t.path.replace(/\\*$/, "\\")}${t.name}`, taskOf = (sys, name) => sys.s.tasks.find(t => low(uri(t)) === low(name)) ?? sys.s.tasks.find(t => low(t.name) === low(name)) ?? null;
const guid = sys => { const s = sys.s, n = s.taskN = (s.taskN ?? 0) + 1, x = k => (Math.imul(n * 2654435761 ^ k, 1597334677) >>> 0).toString(16).padStart(8, "0"); return `{${x(1)}-${x(2).slice(0, 4)}-4${x(3).slice(0, 3)}-a${x(4).slice(0, 3)}-${x(5)}${x(6).slice(0, 4)}}`; };
const note = (sys, eid, msg, t, level = 4, data = []) => logEvent(sys, { log: LOG, src: SRC, eid, level, msg, data: [uri(t), ...data], user: "SYSTEM" });

/* ---------- when ---------- */
const start = x => { const d = new Date(x); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
/** The first moment after `from` when this trigger fires, or null. */
export function fires(g, from) {
  if (g.off || g.on === false || !isNum(g.at) && !(g.at > 0)) return null; const at = +g.at, end = g.until ?? Infinity, rep = g.rep?.every ? g.rep : null, inside = base => { if (base > from) return base; if (!rep) return null; const k = base + (Math.floor((from - base) / rep.every) + 1) * rep.every; return !rep.for || k < base + rep.for ? k : null; }; let hit = null;
  if (g.kind === "Once") hit = inside(at); else if (g.kind === "Daily") { const n = Math.max(1, g.every ?? 1) * DAY, k = Math.max(0, Math.floor((from - at) / n)); hit = inside(at + k * n) ?? at + (k + 1) * n; }
  else if (g.kind === "Weekly") { const D = (g.days?.length ? g.days : [DAYS[new Date(at).getUTCDay()]]).map(d => typeof d === "string" ? DAYS.findIndex(x => low(x) === low(d)) : +d), w0 = start(at) - new Date(at).getUTCDay() * DAY, clock = at - start(at); for (let i = Math.max(0, Math.floor((from - at) / DAY) - 1); i < 420 && hit === null; i++) { const day = start(at) + i * DAY; if (D.includes(new Date(day).getUTCDay()) && Math.floor((day - w0) / (7 * DAY)) % Math.max(1, g.every ?? 1) === 0 && day + clock >= at) hit = inside(day + clock); } }
  return hit !== null && hit <= end ? hit : null;
}
/** When does the task run next by itself? ms or null. */
export const nextRun = (sys, t, from = sys.now) => { if (t.state === "Disabled") return null; const L = (t.triggers ?? []).map(g => fires(g, from)).filter(x => x !== null); return L.length ? Math.min(...L) : null; };
/** "06:00" or a date as text -> ms, today or tomorrow. */
export const clock = (sys, v) => { if (v instanceof Date) return +v; if (isNum(v)) return +v; const m = /^(\d{1,2}):(\d\d)$/.exec(String(v)); if (m) { const x = start(sys.now) + +m[1] * 36e5 + +m[2] * 6e4; return x; } return +parseDate(String(v), sys.date); };

/* ---------- the list ---------- */
/** Splits "pwsh.exe -File x.ps1" into program and the rest. */
export const cut = line => { const m = /^\s*("[^"]+"|\S+)\s*(.*)$/s.exec(line ?? "") ?? [0, "", ""]; return { exe: m[1].replace(/"/g, ""), args: m[2] }; };
/** Add a task (or replace one of the same name). Short forms are fine: { name, run: "pwsh.exe -File C:\\x.ps1", at: "06:00" } runs every day at six. */
export function addTask(sys, { run = null, at = null, by = null, ...o } = {}) {
  const user = o.user ?? "SYSTEM", p = principal(sys, user), t = { path: "\\", name: "Task", state: "Ready", desc: "", author: fullName(sys, by ?? "Administrator"), level: "Limited", logon: !p || p.kind !== "User" ? "Service" : "Interactive", set: {}, made: sys.now, last: null, result: NEVER, ...o, user: p?.kind === "User" ? p.short : p?.full ?? user };
  t.path = `\\${t.path.replace(/^\\+|\\+$/g, "")}\\`.replace(/^\\\\$/, "\\"); t.actions = (o.actions ?? (run ? [cut(run)] : [])).map(a => typeof a === "string" ? cut(a) : { args: "", ...a }); t.triggers = (o.triggers ?? (at !== null ? [{ kind: "Daily", at }] : [])).map(g => ({ kind: "Daily", ...g, ...(g.at !== undefined && g.at !== null ? { at: clock(sys, g.at) } : {}) }));
  const L = sys.s.tasks, i = L.findIndex(x => low(uri(x)) === low(uri(t))); if (i < 0) L.push(t); else L[i] = t; t.next = nextRun(sys, t); if (by) note(sys, 106, `User "${fullName(sys, by)}"  registered Task Scheduler task "${uri(t)}"`, t, 4, [fullName(sys, by)]); return t;
}
export function dropTask(sys, t, by) { sys.s.tasks = sys.s.tasks.filter(x => x !== t); note(sys, 141, `User "${fullName(sys, by)}"  deleted Task Scheduler task "${uri(t)}"`, t, 4, [fullName(sys, by)]); }
export function touched(sys, t, by, off = null) { t.next = nextRun(sys, t); note(sys, off ? 142 : 140, `User "${fullName(sys, by)}"  ${off ? "disabled" : "updated"} Task Scheduler task "${uri(t)}"`, t, 4, [fullName(sys, by)]); }

/* ---------- running ---------- */
const spell = w => `'${w.replace(/'/g, "''")}'`, words = t => [...String(t ?? "").matchAll(/"((?:[^"\\]|\\.)*)"|(\S+)/g)].map(m => m[1] ?? m[2]);
/** Is somebody signed in at the screen or over Remote Desktop? */
export const here = (sys, name) => sys.s.procs.some(q => q.si > 0 && low(q.user.split("\\").pop()) === low(name));
/** What pwsh.exe does with its arguments -> { line, o } for runHidden, or { code } when it gives up at once. */
function shell(sys, args, dir) {
  const W = words(args), o = { profile: true }; for (let i = 0; i < W.length; i++) {
    const k = low(W[i]).replace(/^[-/]+/, ""), is = (full, min) => k.length >= min && full.startsWith(k) && /^[-/]/.test(W[i]); if (is("noprofile", 3)) o.profile = false; else if (is("noninteractive", 4) || is("nologo", 3) || is("noexit", 3) || k === "login" || k === "mta" || k === "sta") continue; else if (is("executionpolicy", 2) || k === "ep") o.policy = W[++i]; else if (is("windowstyle", 1) || is("workingdirectory", 2) || is("configurationname", 6)) i++;
    else if (is("command", 1)) return { line: /^[^"]*-c\w*\s+"/i.test(args) && W.length === i + 2 ? W[i + 1] : W.slice(i + 1).join(" "), o }; else if (is("file", 1) || !/^-/.test(W[i])) { const f = sys.fs.abs(/^[-/]/.test(W[i]) ? W[++i] ?? "" : W[i], dir); if (!sys.fs.isFile(f) || !/\.ps1$/i.test(f)) return { code: 64 }; return { line: `& ${spell(f)} ${W.slice(i + 1).map(w => /^-\w/.test(w) ? w : spell(w)).join(" ")}`, o, file: true }; } else return { code: 64 };
  } return { code: 0 };
}
/** One action. -> { code } or { pid } for something that keeps running. */
async function act(sys, t, a, up) {
  const env = x => String(x ?? "").replace(/%(\w+)%/g, (y, n) => ({ systemroot: "C:\\Windows", windir: "C:\\Windows", programfiles: "C:\\Program Files", systemdrive: "C:" })[low(n)] ?? sys.s.env.Machine[Object.keys(sys.s.env.Machine).find(k => low(k) === low(n))] ?? y), exe = env(a.exe).replace(/"/g, ""), dir = a.dir && sys.fs.isDir(env(a.dir)) ? sys.fs.abs(env(a.dir)) : "C:\\Windows\\System32", stem = low(exe.split("\\").pop()).replace(/\.exe$/, ""), args = env(a.args), o = { user: t.user, cwd: dir, elevated: up };
  if (/^(pwsh|powershell)$/.test(stem) && (!exe.includes("\\") || [low(PWSH), low(PS5)].includes(low(exe).replace(/(\.exe)?$/, ".exe")))) { const s = shell(sys, args, dir), path = stem === "pwsh" ? PWSH : PS5; if (!s.line) return { path, code: s.code }; const q = spawn(sys, { name: stem, cmd: `"${path}" ${args}`, user: t.user, si: 0, title: "" }), r = await runHidden(sys, s.line, { ...o, ...s.o }); kill(sys, q.pid, { quiet: true }); return { path, pid0: q.pid, code: s.file && r.ok ? 0 : r.code ?? 0, text: r.out + r.err }; }
  const file = sys.fs.abs(exe, dir), known = exe.includes("\\") ? null : prog(stem) ?? null, real = known?.path ?? (sys.fs.isFile(file) ? file : sys.fs.isFile(`${file}.exe`) ? `${file}.exe` : null), nat = NATIVE.get(stem); if (nat && !nat.own && (!exe.includes("\\") || low(nat.path ?? "").replace(/\.exe$/, "") === low(file).replace(/\.exe$/, "")) && !prog(stem)?.gui) { const r = await runHidden(sys, `& ${spell(stem + ".exe")} ${words(args).map(spell).join(" ")}`, o); return { path: nat.path ?? exe, code: r.code ?? 0, text: r.out + r.err }; }
  if (!real && !prog(stem)) return { code: NOFILE, missing: true }; if (real && /\.(ps1|txt|log|csv|json)$/i.test(real)) return { path: real, pid: spawn(sys, { name: "notepad", cmd: `"C:\\Windows\\System32\\notepad.exe" "${real}"`, user: t.user, si: 0, title: "" }).pid };
  const q = spawn(sys, { ...(prog(stem) ? { name: prog(stem).name } : {}), ...(real ? { path: real } : {}), cmd: `"${real ?? exe}" ${args}`.trim(), user: t.user, si: 0, title: "", ...(a.load ? { load: a.load } : {}) }); return { path: q.path ?? exe, pid: q.pid };
}
const did = (sys, t, code, inst, path) => note(sys, 201, `Task Scheduler successfully completed task "${uri(t)}" , instance "${inst}" , action "${path}" with return code ${code ? 2147942400 + (code & 65535) : 0}.`, t, 4, [inst, path, code]);
function end(sys, t, code, inst) { t.result = code; delete t.pid; delete t.inst; if (t.state === "Running") t.state = "Ready"; note(sys, 102, `Task Scheduler successfully finished "${inst}" instance of the "${uri(t)}" task for user "${fullName(sys, t.user)}".`, t, 4, [inst]); return code; }
/**
 * Run a task now. why: "user" (Start-ScheduledTask), "time", "boot", "logon". -> its result number.
 * The line runs hidden, as the account of the task: what it prints is lost, only the number stays.
 */
export async function runTask(sys, t, { why = "user", by = "SYSTEM" } = {}) {
  const u = userOf(sys, t.user), who = fullName(sys, t.user), inst = guid(sys), name = uri(t); if (t.state === "Disabled") return 267010; if (t.state === "Running" && (t.set?.many ?? "IgnoreNew") === "IgnoreNew") { note(sys, 322, `Task Scheduler did not launch task "${name}"  because instance "${t.inst ?? inst}"  of the same task is already running.`, t, 3, [inst]); return t.result; }
  t.last = sys.now; t.next = nextRun(sys, t); if (u && (u.on === false || u.locked || t.logon === "Password" && t.pw !== undefined && t.pw !== u.pw) || !principal(sys, t.user)) { const n = !principal(sys, t.user) ? 2147943732 : u.on === false ? 2147943731 : BADLOGON; t.result = n; note(sys, 101, `Task Scheduler failed to start "${name}" task for user "${who}". Additional Data: Error Value: ${n}.`, t, 2, [who, n]); return n; }
  if (u && (t.logon ?? "Interactive") === "Interactive" && !here(sys, u.name)) { t.result = NOTHERE; note(sys, 332, `Task Scheduler did not launch task "${name}"  because user "${who}"  was not logged on when the launching conditions were met. User Action: Ensure user is logged on or change the task definition to allow launching when user is logged off.`, t, 3, [who]); return NOTHERE; }
  note(sys, { user: 110, time: 107, boot: 118, logon: 119 }[why] ?? 110, why === "time" ? `Task Scheduler launched "${inst}" instance of task "${name}" due to a time trigger condition.` : why === "boot" ? `Task Scheduler launched "${inst}"  instance of task "${name}" due to system startup.` : why === "logon" ? `Task Scheduler launched "${inst}"  instance of task "${name}" due to user "${who}" logon.` : `Task Scheduler launched "${inst}"  instance of task "${name}"  for user "${by}" .`, t, 4, [inst]);
  note(sys, 100, `Task Scheduler started "${inst}" instance of the "${name}" task for user "${who}".`, t, 4, [who, inst]); t.state = "Running"; t.inst = inst; t.result = RUNNING; let code = 0; const up = !u || t.level === "Highest" && inGroup(sys, t.user, "Administrators");
  for (const a of t.actions) {
    const r = await act(sys, t, a, up); if (r.missing) { note(sys, 101, `Task Scheduler failed to start "${name}" task for user "${who}". Additional Data: Error Value: ${NOFILE}.`, t, 2, [who, NOFILE]); note(sys, 203, `Task Scheduler failed to launch action "${a.exe}" in instance "${inst}" of task "${name}". Additional Data: Error Value: ${NOFILE}.`, t, 2, [inst, a.exe, NOFILE]); t.state = t.state === "Running" ? "Ready" : t.state; delete t.inst; return t.result = NOFILE; }
    note(sys, 129, `Task Scheduler launch task "${name}" , instance "${r.path}"  with process ID ${r.pid ?? r.pid0 ?? 0}.`, t, 4, [r.path]); note(sys, 200, `Task Scheduler launched action "${r.path}" in instance "${inst}" of task "${name}".`, t, 4, [r.path, inst]); if (r.pid) { t.pid = r.pid; return RUNNING; } did(sys, t, code = r.code >>> 0, inst, r.path);
  }
  return end(sys, t, code, inst);
}
export function stopTask(sys, t, by) { if (t.state !== "Running") return; const inst = t.inst; if (t.pid) kill(sys, t.pid, { quiet: true }); t.state = "Ready"; t.result = STOPPED; delete t.pid; delete t.inst; note(sys, 330, `Task Scheduler stopped instance "${inst}" of task "${uri(t)}"  as request by user "${fullName(sys, by)}" .`, t, 4, [inst]); note(sys, 111, `Task Scheduler terminated "${inst}"  instance of the "${uri(t)}"  task.`, t, 4, [inst]); }

/* ---------- time ---------- */
let line = Promise.resolve();
/** Tasks run one after the other in the background. This waits until all that is due has run. */
export const settle = () => line;
const later = f => { line = line.then(f, f); return line; };
onTick(sys => {
  const L = sys.s.tasks; if (!L?.length) return; for (const t of L) if (t.pid && !procOf(sys, t.pid)) { const g = (sys.s.gone ?? []).find(q => q.pid === t.pid); did(sys, t, (g?.code ?? 0) >>> 0, t.inst, prog(t.actions[0]?.exe ?? "")?.path ?? t.actions[0]?.exe); end(sys, t, (g?.code ?? 0) >>> 0, t.inst); }
  if (svcOf(sys, "Schedule")?.state !== "Running") return; for (const t of L) { if (t.state === "Disabled") continue; if (t.next === undefined) t.next = nextRun(sys, t); if (t.next === null || t.next > sys.now) continue; t.next = nextRun(sys, t); later(() => runTask(sys, t, { why: "time" })); }
});
onBoot(60, async sys => { for (const t of sys.s.tasks ?? []) { if (t.state === "Running") { t.state = "Ready"; t.result = STOPPED; } delete t.pid; delete t.inst; if (t.state === "Disabled") continue; const missed = t.next && t.next < sys.now; t.next = nextRun(sys, t); if (missed) t.missed = (t.missed ?? 0) + 1; if (t.triggers.some(g => g.kind === "AtStartup" && g.on !== false) || missed && t.set?.late) await runTask(sys, t, { why: "boot" }); } });
/** Somebody signs in at the screen. */
export async function atLogon(sys, user) { for (const t of sys.s.tasks ?? []) if (t.state !== "Disabled" && t.triggers.some(g => g.kind === "AtLogOn" && g.on !== false && (!g.user || low(String(g.user).split("\\").pop()) === low(user)))) await runTask(sys, t, { why: "logon" }); }

/** After a restart you sign in again, so what waits for that starts now. */
onBoot(95, sys => sys.main ? undefined : atLogon(sys, PLAYER));

/* ---------- as objects ---------- */
const CI = "Microsoft.Management.Infrastructure.CimInstance", NS = "Root/Microsoft/Windows/TaskScheduler/", T = n => `${CI}#${NS}MSFT_${n}`, def = (n, o) => defType(T(n), { base: [`${CI}#MSFT_${n}`, CI, "System.Object"], str: () => `MSFT_${n}`, ...o }), G = "Microsoft.PowerShell.Cmdletization.GeneratedTypes.ScheduledTask.";
export const STATE = enumType(G + "StateEnum", { Unknown: 0, Disabled: 1, Queued: 2, Ready: 3, Running: 4 }), LEVEL = enumType(G + "RunLevelEnum", { Limited: 0, Highest: 1 }), LOGON = enumType(G + "LogonTypeEnum", { None: 0, Password: 1, S4U: 2, Interactive: 3, Group: 4, ServiceAccount: 5, InteractiveOrPassword: 6 }), MANY = enumType(G + "MultipleInstancesEnum", { Parallel: 0, Queue: 1, IgnoreNew: 2 });
for (const n of ["TaskExecAction", "TaskDailyTrigger", "TaskWeeklyTrigger", "TaskTimeTrigger", "TaskBootTrigger", "TaskLogonTrigger", "TaskPrincipal2", "TaskSettings3", "TaskRepetitionPattern"]) def(n, {}); def("ScheduledTask", { alias: {}, str: o => `MSFT_ScheduledTask (TaskName = "${str(o.get("TaskName"))}", TaskPath = "${str(o.get("TaskPath"))}")`, view: { table: [{ label: "TaskPath", width: 46 }, { label: "TaskName", width: 33 }, { label: "State", width: 10 }], prefer: "table" } }); def("TaskDynamicInfo", { view: { list: ["LastRunTime", "LastTaskResult", "NextRunTime", "NumberOfMissedRuns", "TaskName", "TaskPath", "PSComputerName"], prefer: "list" } });
/** 90000 ms -> "PT1M30S", and back. */
export const iso = ms => { if (!ms) return ""; let s = Math.round(ms / 1000); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); s %= 60; return `P${d ? d + "D" : ""}${h || m || s ? `T${h ? h + "H" : ""}${m ? m + "M" : ""}${s ? s + "S" : ""}` : ""}`; }, unIso = t => { if (t instanceof Span) return t.ms; const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(str(t ?? "")); return m ? ((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0)) * 1000 : 0; };
const edge = t => t ? fmtDate(new Date(t), "yyyy-MM-ddTHH:mm:ss") + "+08:00" : "", unEdge = t => { const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/.exec(str(t ?? "")); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };
export const actionObj = a => make(T("TaskExecAction"), { Id: null, Arguments: a.args || null, Execute: a.exe, WorkingDirectory: a.dir || null, PSComputerName: null }, { k: "action", id: a.exe }), actionOf = o => ({ exe: str(o.get("Execute") ?? ""), args: str(o.get("Arguments") ?? ""), ...(o.get("WorkingDirectory") ? { dir: str(o.get("WorkingDirectory")) } : {}) });
const KIND = { Once: "TaskTimeTrigger", Daily: "TaskDailyTrigger", Weekly: "TaskWeeklyTrigger", AtStartup: "TaskBootTrigger", AtLogOn: "TaskLogonTrigger" }, repObj = r => make(T("TaskRepetitionPattern"), { Duration: r?.for ? iso(r.for) : null, Interval: r?.every ? iso(r.every) : null, StopAtDurationEnd: false, PSComputerName: null });
export const triggerObj = g => make(T(KIND[g.kind] ?? KIND.Once), { Enabled: !(g.off || g.on === false), EndBoundary: edge(g.until) || null, ExecutionTimeLimit: null, Id: null, Repetition: repObj(g.rep), StartBoundary: edge(g.at) || null, ...(g.kind === "Daily" ? { DaysInterval: g.every ?? 1 } : {}), ...(g.kind === "Weekly" ? { DaysOfWeek: (g.days ?? []).reduce((n, d) => n | 1 << DAYS.findIndex(x => low(x) === low(d)), 0), WeeksInterval: g.every ?? 1 } : {}), ...(g.kind === "AtStartup" || g.kind === "AtLogOn" ? { Delay: null } : { RandomDelay: null }), ...(g.kind === "AtLogOn" ? { UserId: g.user ?? null } : {}), PSComputerName: null }, { k: "trigger", id: g.kind });
export function triggerOf(o) { const n = o.types[0].replace(/^.*MSFT_/, ""), kind = Object.keys(KIND).find(k => KIND[k] === n) ?? "Once", R = o.get("Repetition"), every = unIso(R?.get?.("Interval")), dur = unIso(R?.get?.("Duration")), at = unEdge(o.get("StartBoundary")), until = unEdge(o.get("EndBoundary")), step = o.get("DaysInterval") ?? o.get("WeeksInterval"), bits = +(o.get("DaysOfWeek") ?? 0); return { kind, ...(at ? { at } : {}), ...(until ? { until } : {}), ...(step && +step !== 1 ? { every: +step } : {}), ...(kind === "Weekly" ? { days: DAYS.filter((d, i) => bits & 1 << i) } : {}), ...(every ? { rep: { every, ...(dur ? { for: dur } : {}) } } : {}), ...(o.get("UserId") ? { user: str(o.get("UserId")) } : {}), ...(o.get("Enabled") === false ? { on: false } : {}) }; }
export const whoObj = t => make(T("TaskPrincipal2"), { DisplayName: null, GroupId: t.group ?? null, Id: "Author", LogonType: LOGON[{ Service: "ServiceAccount" }[t.logon] ?? t.logon ?? "Interactive"] ?? LOGON.Interactive, RunLevel: LEVEL[t.level ?? "Limited"], UserId: t.group ? null : t.user, ProcessTokenSidType: "Default", RequiredPrivilege: null, PSComputerName: null }, { k: "taskuser", id: t.user }), whoOf = (sys, o) => { const u = str(o.get("UserId") ?? o.get("GroupId") ?? ""), l = str(o.get("LogonType") ?? ""); return { user: u, level: str(o.get("RunLevel") ?? "Limited"), logon: l === "ServiceAccount" ? "Service" : l || "Interactive", ...(o.get("GroupId") ? { group: u } : {}) }; };
export const setObj = s => make(T("TaskSettings3"), { AllowDemandStart: s.demand !== false, AllowHardTerminate: true, Compatibility: "Vista", DeleteExpiredTaskAfter: null, DisallowStartIfOnBatteries: s.battery !== true, Enabled: s.enabled !== false, ExecutionTimeLimit: s.limit === undefined ? "PT72H" : iso(s.limit) || "PT0S", Hidden: !!s.hidden, IdleSettings: "MSFT_TaskIdleSettings", MultipleInstances: MANY[s.many ?? "IgnoreNew"], NetworkSettings: "MSFT_TaskNetworkSettings", Priority: 7, RestartCount: s.again ?? 0, RestartInterval: s.gap ? iso(s.gap) : null, RunOnlyIfIdle: false, RunOnlyIfNetworkAvailable: !!s.net, StartWhenAvailable: !!s.late, StopIfGoingOnBatteries: s.battery !== true, WakeToRun: !!s.wake, DisallowStartOnRemoteAppSession: false, UseUnifiedSchedulingEngine: false, MaintenanceSettings: null, volatile: false, PSComputerName: null }, { k: "taskset", id: "set" });
export const setOf = o => { const y = n => o.get(n) === true || low(str(o.get(n) ?? "")) === "true", s = {}; if (y("StartWhenAvailable")) s.late = true; if (y("Hidden")) s.hidden = true; if (y("WakeToRun")) s.wake = true; if (y("RunOnlyIfNetworkAvailable")) s.net = true; if (!y("DisallowStartIfOnBatteries")) s.battery = true; if (!y("Enabled")) s.enabled = false; const m = str(o.get("MultipleInstances") ?? "IgnoreNew"); if (m !== "IgnoreNew") s.many = m; const l = unIso(o.get("ExecutionTimeLimit")); if (l !== 72 * 36e5) s.limit = l; if (+o.get("RestartCount")) { s.again = +o.get("RestartCount"); s.gap = unIso(o.get("RestartInterval")); } return s; };
export const taskObj = (sys, t) => make(T("ScheduledTask"), { State: STATE[t.state] ?? STATE.Unknown, Actions: t.actions.map(actionObj), Author: t.author ?? null, Date: t.made ? edge(t.made).slice(0, 19) : null, Description: t.desc || null, Documentation: null, Principal: whoObj(t), SecurityDescriptor: null, Settings: setObj({ ...t.set, ...(t.state === "Disabled" ? { enabled: false } : {}) }), Source: null, TaskName: t.name, TaskPath: t.path, Triggers: t.triggers.map(triggerObj), URI: uri(t), Version: null, PSComputerName: null }, { k: "task", id: uri(t) });
export const infoObj = (sys, t) => make(T("TaskDynamicInfo"), { LastRunTime: t.last ? new Date(t.last) : new Date(Date.UTC(1999, 10, 30)), LastTaskResult: t.result ?? NEVER, NextRunTime: t.next === null || t.next === undefined ? nextRun(sys, t) === null ? null : new Date(nextRun(sys, t)) : new Date(t.next), NumberOfMissedRuns: t.missed ?? 0, TaskName: t.name, TaskPath: t.path, PSComputerName: null }, { k: "taskinfo", id: uri(t) });
