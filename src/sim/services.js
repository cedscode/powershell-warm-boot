/** Services: their states, who needs whom, starting and stopping, and what Windows does when one falls over. */
import { Enum, PSObj, Span, defType, enumType, make, str } from "./core/objects.js";
import { PSError, Reboot } from "./core/errors.js";
import { onTick } from "./core/registry.js";
import { logon, principal } from "./accounts.js";
import { allowed } from "./acl.js";
import { APPS, appOf, prepare } from "./apps.js";
import { SCM, logEvent } from "./events.js";
import { S32, kill, lazy, procOf, spawn } from "./procs.js";

/** What Windows says for each number. */
export const WIN32 = {
  2: "The system cannot find the file specified.", 3: "The system cannot find the path specified.", 5: "Access is denied.", 87: "The parameter is incorrect.", 193: "%1 is not a valid Win32 application.", 1051: "A stop control has been sent to a service that other running services are dependent on.", 1052: "The requested control is not valid for this service.", 1053: "The service did not respond to the start or control request in a timely fashion.", 1056: "An instance of the service is already running.", 1057: "The account name is invalid or does not exist, or the password is invalid for the account name specified.",
  1058: "The service cannot be started, either because it is disabled or because it has no enabled devices associated with it.", 1060: "The specified service does not exist as an installed service.", 1062: "The service has not been started.", 1067: "The process terminated unexpectedly.", 1068: "The dependency service or group failed to start.", 1069: "The service did not start due to a logon failure.", 1072: "The specified service has been marked for deletion.", 1073: "The specified service already exists.", 1075: "The dependency service does not exist or has been marked for deletion.", 1722: "The RPC server is unavailable.", 1077: "No attempts to start the service have been made since the last boot."
};
/** Drivers that services lean on. They are not in Get-Service, but they show up when you ask who needs whom. */
export const DRIVERS = { http: "HTTP Service", tcpip: "TCP/IP Protocol Driver", afd: "Ancillary Function Driver for Winsock", nsiproxy: "NSI Proxy Service Driver", srv2: "Server SMB 2.xxx Driver", mrxsmb20: "SMB 2.0 MiniRedirector", bowser: "Browser", mpsdrv: "Windows Defender Firewall Authorization Driver", wfplwfs: "Microsoft Windows Filtering Platform", mup: "Mup", fileinfo: "File Information FS MiniFilter", rdpdr: "Remote Desktop Device Redirector Driver", wdnisdrv: "Microsoft Defender Antivirus Network Inspection System Driver" };
const START = { auto: "Automatic", automatic: "Automatic", delayed: "AutomaticDelayedStart", automaticdelayedstart: "AutomaticDelayedStart", "delayed-auto": "AutomaticDelayedStart", manual: "Manual", demand: "Manual", disabled: "Disabled" };
export const startOf = t => START[String(t).toLowerCase()] ?? null;
export const isAuto = s => /^Automatic/.test(s.start);

/** A service by its name, or by its display name. */
export const svcOf = (sys, name) => { const S = sys.s.svc, n = String(name instanceof PSObj ? name.ref?.id ?? "" : name).toLowerCase(); return Object.hasOwn(S, n) ? S[n] : Object.values(S).find(s => s.display.toLowerCase() === n) ?? null; };
export const allSvcs = sys => Object.values(sys.s.svc).sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1);
const has = (sys, n) => sys.s.svc[n.toLowerCase()] ?? null;
let ticking = false;                                     // while time passes by itself, nobody waits another 30 seconds inside of it
/** Everybody who needs this service, also through others. The last in the chain comes first, so they can be stopped in this order. */
export function dependents(sys, name, seen = new Set()) { const out = []; for (const s of allSvcs(sys)) if (s.needs.some(n => n.toLowerCase() === name.toLowerCase()) && !seen.has(s.name)) { seen.add(s.name); out.push(...dependents(sys, s.name, seen), s); } return out; }
export const live = s => s.state !== "Stopped";
/** The file behind a BinaryPathName, without quotes and arguments. */
export function exeOf(s) { const t = String(s.exe ?? "").trim(), q = /^"([^"]+)"/.exec(t); if (q) return q[1]; const m = /^(.+?\.(?:exe|ps1|cmd|bat|com))(?=\s|$)/i.exec(t); return m ? m[1] : t.split(/\s+/)[0]; }
/**
 * Install a service. { name, display, desc, start, state, exe, user, needs, stop, recovery, … }. For setups: it counts as a real service program (ok), its file is made when it is missing, and state "Running" gives it a process.
 * What it needs to start can be said here as well: conf (a JSON file), files, folders, port. See apps.js.
 */
export function addSvc(sys, o) {
  const n = o.name, s = sys.s.svc[n.toLowerCase()] = { name: n, display: o.display ?? n, desc: o.desc ?? "", state: "Stopped", start: startOf(o.start ?? "Manual") ?? "Manual", exe: o.exe ?? `C:\\Island\\bin\\${n.toLowerCase()}.exe`, user: o.user ?? "LocalSystem", needs: [...(o.needs ?? [])], pid: 0, exit: o.exit ?? 0, stop: o.stop ?? true, ok: o.ok ?? true, recovery: o.recovery ?? null };
  for (const [k, v] of Object.entries(o)) if (!(k in s) && v !== undefined && k !== "running") s[k] = v; const app = appOf(s); if (app) s.app = app; const f = exeOf(s); if (s.ok && !/^C:\\Windows\\/i.test(f) && sys.fs && /^[a-z]:\\/i.test(f) && !sys.fs.has(f)) sys.fs.put(f, "MZ", { sz: 168448, bin: true });
  if (/^(Running|Paused)$/.test(o.state ?? "")) { const r = launch(sys, s, true); if (!r) s.state = o.state; } return s;
}
/** SYSTEM, LOCAL SERVICE, bea … as it stands at a process. */
export const whoRuns = s => { const u = String(s.user ?? "LocalSystem").replace(/^.*\\/, ""), m = { localsystem: "SYSTEM", system: "SYSTEM", localservice: "LOCAL SERVICE", "local service": "LOCAL SERVICE", networkservice: "NETWORK SERVICE", "network service": "NETWORK SERVICE" }; return m[u.toLowerCase()] ?? u; };

const scm = (sys, eid, level, msg, data) => logEvent(sys, { log: "System", src: SCM, eid, level, msg, data, pid: procOf(sys, "services")?.pid ?? 0 });
const state = (sys, s, word) => scm(sys, 7036, 4, `The ${s.display} service entered the ${word} state.`, [s.display, word]);
const failed = (sys, s, code) => scm(sys, 7000, 2, `The ${s.display} service failed to start due to the following error: \n${WIN32[code]}`, [s.display, `%%${code}`]);
/** Ports that a service opens in a process it shares (svchost), or that Windows itself opens for it (kern: file sharing and remoting listen in "System"). */
const plug = (sys, q, s, L) => { for (const l of L ?? []) q?.listen.push({ proto: "TCP", addr: "0.0.0.0", ...(typeof l === "number" ? { port: l } : l), by: s.name }); };
const unplug = (sys, s) => { for (const q of sys.s.procs) if (q.listen.some(l => l.by === s.name)) q.listen = q.listen.filter(l => l.by !== s.name); };
/** Gives a service its process: a new one, or a place in the svchost it shares with others. quiet: no questions, for images and setups. Returns null or a Win32 number. */
function launch(sys, s, quiet = false) {
  const f = exeOf(s), who = whoRuns(s), host = /\\svchost\.exe$/i.test(f), lsass = /\\lsass\.exe$/i.test(f); let app = {};
  if (!quiet) {
    const p = principal(sys, who); if (!p || p.kind === "User" && !logon(sys, p.short, s.pw ?? null, { type: 5, proc: S32 + "services.exe" }).ok) { scm(sys, 7038, 2, `The ${s.display} service was unable to log on as ${s.user} with the currently configured password due to the following error: \nThe user name or password is incorrect.\n\nTo ensure that the service is configured properly, use the Services snap-in in Microsoft Management Console (MMC).`, [s.display, s.user]); failed(sys, s, 1069); return 1069; }
    if (!/^C:\\Windows\\/i.test(f) && !sys.fs.isFile(f)) { failed(sys, s, 2); return 2; } if (!/^C:\\Windows\\/i.test(f) && !allowed(sys, who, f, "run")) { failed(sys, s, 5); return 5; } if (!/\.exe$/i.test(f)) { failed(sys, s, 193); return 193; }
    if (!s.ok && !s.app && !/^C:\\Windows\\system32\\svchost/i.test(f)) { if (!ticking) sys.pass?.(30000); scm(sys, 7009, 2, `A timeout was reached (30000 milliseconds) while waiting for the ${s.display} service to connect.`, ["30000", s.display]); failed(sys, s, 1053); return 1053; }
  }
  app = prepare(sys, s, who, quiet); if (app.fail) { s.state = "Stopped"; s.pid = 0; fell(sys, s.name); return -1; }
  if (host || lsass) { const grp = lsass ? "lsass" : s.grp ?? s.name, q = lsass ? procOf(sys, "lsass") : sys.s.procs.find(x => x.grp === grp); if (q) { if (!q.svc.includes(s.name)) q.svc.push(s.name); s.pid = q.pid; plug(sys, q, s, s.listen); } else { const q2 = spawn(sys, { name: "svchost", cmd: s.exe, user: who, grp, svc: [s.name], si: 0, ws: s.ws, load: s.load, cpu: s.cpu, handles: s.handles }); s.pid = q2.pid; plug(sys, q2, s, s.listen); } }
  else s.pid = spawn(sys, { path: f, cmd: s.exe, user: who, svc: [s.name], si: 0, ws: s.ws, load: s.load, cpu: s.cpu, listen: s.listen, leak: s.leak, stuck: s.stuck, handles: s.handles, ...app.proc }).pid; plug(sys, procOf(sys, 4), s, s.kern); s.exit = 0; return null;
}
/** Start a service and everything it needs. 0, or the Win32 number. A number below zero: it came up and died again at once. */
export function bringUp(sys, s, seen = new Set()) {
  if (s.state === "Running") return 0; if (s.state !== "Stopped") return 1056; if (s.gone) return 1072; if (s.start === "Disabled") return 1058; seen.add(s.name);
  for (const n of s.needs) { if (DRIVERS[n.toLowerCase()]) continue; const d = has(sys, n); if (!d) { failed(sys, s, 1075); return 1075; } if (d.state === "Running" || seen.has(d.name)) continue; const e = bringUp(sys, d, seen); if (e) { scm(sys, 7001, 2, `The ${s.display} service depends on the ${d.display} service which failed to start because of the following error: \n${WIN32[e] ?? WIN32[1067]}`, [s.display, d.display, `%%${e < 0 ? 1067 : e}`]); s.exit = 1068; return 1068; } }
  const e = launch(sys, s); if (e) { if (e > 0) s.exit = e; return e; } s.state = "Running"; delete s.back; state(sys, s, "running"); if (s.brief) { if (s.pid && !/svchost/i.test(s.exe)) kill(sys, s.pid, { code: 0, quiet: true }); s.state = "Stopped"; s.pid = 0; state(sys, s, "stopped"); } return 0;
}
/** Stop a service. 0 or the Win32 number. force: those who need it go first. -1: it does not answer and hangs in StopPending. */
export function bringDown(sys, s, force = false) {
  if (s.state === "Stopped") return 1062; if (!s.stop) return 1052; const D = dependents(sys, s.name).filter(live); if (D.length && !force) return 1051; for (const d of D) { const e = bringDown(sys, d, true); if (e && e !== 1062) return e; }
  const q = sys.s.procs.find(x => x.pid === s.pid); if (q?.stuck) { s.state = "StopPending"; return -1; } unplug(sys, s); if (q) { q.svc = q.svc.filter(n => n !== s.name); if (!q.svc.length && q.name !== "lsass") kill(sys, q.pid, { code: 0, quiet: true }); } if (s.app && APPS[s.app]) logEvent(sys, { log: "Application", src: s.name, eid: 1001, level: 4, msg: `${s.display} stopped.`, data: [] });
  if (s.name === "EventLog") logEvent(sys, { log: "System", src: "EventLog", eid: 6006, level: 4, msg: "The Event log service was stopped." }); s.state = "Stopped"; s.pid = 0; s.exit = 0; delete s.back; state(sys, s, "stopped"); if (s.gone) delete sys.s.svc[s.name.toLowerCase()]; return 0;
}
/** For setups and other files: null when it worked, otherwise the reason as a sentence. */
export function startSvc(sys, name) { const s = svcOf(sys, name); if (!s) return WIN32[1060]; const e = bringUp(sys, s); return e ? WIN32[e] ?? WIN32[1067] : null; }
/** The process of a service is gone and nobody asked for it. Windows notes it down and does what the recovery settings say. */
export function fell(sys, name) {
  const s = has(sys, name); if (!s) return; const now = sys.now, reset = (s.recovery?.reset ?? 0) * 1000; if (reset && s.fellAt && now - s.fellAt > reset) s.fails = 0; s.fails = (s.fails ?? 0) + 1; s.fellAt = now; s.state = "Stopped"; s.pid = 0; unplug(sys, s); s.exit = 1067; delete s.back; if (s.gone) { delete sys.s.svc[s.name.toLowerCase()]; return; }
  const A = s.recovery?.actions ?? [], a = A[Math.min(s.fails, A.length) - 1], n = `The ${s.display} service terminated unexpectedly.  It has done this ${s.fails} time(s).`; if (!a || a.do === "none") { scm(sys, 7034, 2, n, [s.display, s.fails]); return; }
  scm(sys, 7031, 2, `${n}  The following corrective action will be taken in ${a.ms} milliseconds: ${{ restart: "Restart the service", reboot: "Reboot the machine", run: "Run the configured recovery program" }[a.do]}.`, [s.display, s.fails, a.ms, 1, a.do]); s.back = { at: now + a.ms, do: a.do };
}
onTick(sys => { const was = ticking; ticking = true; try { recover(sys); } finally { ticking = was; } });
function recover(sys) {
  for (let i = 0; i < 12; i++) { const L = Object.values(sys.s.svc).filter(s => s.back && s.back.at <= sys.now); if (!L.length) break; for (const s of L) { const b = s.back; delete s.back; if (b.do === "reboot") throw new Reboot("restart", `the recovery settings of ${s.name}`); if (b.do === "restart" && s.state === "Stopped") { const e = bringUp(sys, s); if (e > 0) scm(sys, 7032, 2, `The Service Control Manager tried to take a corrective action (Restart the service) after the unexpected termination of the ${s.display} service, but this action failed with the following error: \n${WIN32[e]}`, [s.display, `%%${e}`]); } } }
  for (const s of Object.values(sys.s.svc)) if (s.due && s.due <= sys.now) { delete s.due; if (s.state === "Stopped") bringUp(sys, s); } else if (s.dies && s.state === "Running") { const q = sys.s.procs.find(x => x.pid === s.pid); if (q && sys.now - q.start >= s.dies) { if (s.diesMsg) logEvent(sys, { log: "Application", src: s.name, eid: s.diesId ?? 1030, level: 2, msg: s.diesMsg }); kill(sys, q.pid); } }
}
/** After a start of the machine: everything Automatic comes up, the delayed ones a little later. Needed services come first by themselves. */
export function bootSvcs(sys) { for (const s of Object.values(sys.s.svc)) { s.state = "Stopped"; s.pid = 0; s.exit = 1077; s.fails = 0; delete s.back; delete s.due; if (s.gone) delete sys.s.svc[s.name.toLowerCase()]; } for (const s of allSvcs(sys)) if (s.start === "Automatic" || s.atBoot && s.start === "Manual") bringUp(sys, s); else if (s.start === "AutomaticDelayedStart") s.due = sys.now + 20000; }

/**
 * Windows goes down in good order: who wanted it (event 1074), and the end of the event log (6006). Then throw what comes back.
 * kind: "restart" or "stop". by: the user. proc: the program that asked. code: the reason number.
 */
export function goDown(sys, kind, { by = "SYSTEM", proc = "C:\\Program Files\\PowerShell\\7\\pwsh.exe", why = "No title for this reason could be found", code = "0x800000ff", comment = "" } = {}) {
  logEvent(sys, { log: "System", src: "User32", eid: 1074, level: 4, user: by, msg: `The process ${proc} (${sys.s.host}) has initiated the ${kind === "stop" ? "power off" : "restart"} of computer ${sys.s.host} on behalf of user ${principal(sys, by)?.full ?? by} for the following reason: ${why}\n Reason Code: ${code}\n Shutdown Type: ${kind === "stop" ? "power off" : "restart"}\n Comment: ${comment}`, data: [`${proc} (${sys.s.host})`, sys.s.host, why, code, kind === "stop" ? "power off" : "restart", comment, principal(sys, by)?.full ?? by] });
  logEvent(sys, { log: "System", src: "EventLog", eid: 6006, level: 4, msg: "The Event log service was stopped." }); sys.s.down = { kind, t: sys.now }; return new Reboot(kind, comment);
}

/* ---------- as objects ---------- */
const SC = "System.ServiceProcess.ServiceController", SX = "System.Service.ServiceController#", BASE = ["System.ComponentModel.Component", "System.MarshalByRefObject", "System.Object"], EXT = ["StartupType", "BinaryPathName", "DelayedAutoStart", "Description", "UserName"].map(x => SX + x), P = "System.ServiceProcess.";
export const STATUS = enumType(P + "ServiceControllerStatus", { Stopped: 1, StartPending: 2, StopPending: 3, Running: 4, ContinuePending: 5, PausePending: 6, Paused: 7 }), MODE = enumType(P + "ServiceStartMode", { Boot: 0, System: 1, Automatic: 2, Manual: 3, Disabled: 4 }), STARTUP = enumType("Microsoft.PowerShell.Commands.ServiceStartupType", { InvalidValue: -1, Automatic: 2, Manual: 3, Disabled: 4, AutomaticDelayedStart: 10 });
const g = (o, n) => o.get(n), fail = msg => new PSError(msg, { ex: "System.InvalidOperationException" });
export const say = { open: n => `Cannot open '${n}' service on computer '.'.`, start: n => `Cannot start service '${n}' on computer '.'.`, stop: n => `Cannot stop '${n}' service on computer '.'.`, pause: n => `Cannot pause '${n}' service on computer '.'.`, resume: n => `Cannot resume '${n}' service on computer '.'.` };
const act = (what, f) => (o, a, c) => { const s = svcOf(c.sys, o); if (!s) throw fail(`Service '${o.ref?.id}' was not found on computer '.'.`); if (c.sh.elevated === false) throw fail(say.open(s.name)); if (f(c.sys, s, a)) throw fail(say[what](s.name)); };
defType(SC, {
  base: BASE, alias: { Name: "ServiceName", RequiredServices: "ServicesDependedOn" }, str: o => str(g(o, "ServiceName")),
  props: { CanPauseAndContinue: "bool", CanShutdown: "bool", CanStop: "bool", DependentServices: SC + "[]", DisplayName: "string", MachineName: "string", ServiceHandle: "System.Runtime.InteropServices.SafeHandle", ServiceName: "string", ServicesDependedOn: SC + "[]", ServiceType: P + "ServiceType", StartType: P + "ServiceStartMode", Status: P + "ServiceControllerStatus", StartupType: "ServiceStartupType", BinaryPathName: "string", UserName: "string", Description: "string", DelayedAutoStart: "bool" },
  methods: {
    Start: ["void Start(), void Start(string[] args)", act("start", (sys, s) => s.state === "Running" || bringUp(sys, s) > 0)], Stop: ["void Stop(), void Stop(bool stopDependentServices)", act("stop", (sys, s, [all]) => bringDown(sys, s, all !== false))], Pause: ["void Pause()", act("pause", (sys, s) => pause(sys, s))], Continue: ["void Continue()", act("resume", (sys, s) => resume(sys, s))],
    Refresh: ["void Refresh()", (o, a, c) => refresh(c.sys, o)], Close: ["void Close()", () => undefined], Dispose: ["void Dispose(), void IDisposable.Dispose()", () => undefined],
    WaitForStatus: [`void WaitForStatus(${P}ServiceControllerStatus desiredStatus), void WaitForStatus(${P}ServiceControllerStatus desiredStatus, timespan timeout)`, async (o, [want, span], c) => { const n = STATUS.of(want)?.name, ms = span instanceof Span ? span.ms : span === undefined ? Infinity : +span / 1e4, end = c.sys.now + ms; for (;;) { refresh(c.sys, o); if (str(g(o, "Status")) === n) return; if (c.sys.now >= end) throw new PSError("Time out has expired and the operation has not been completed.", { ex: "System.ServiceProcess.TimeoutException" }); await c.sleep(Math.min(500, end - c.sys.now)); } }]
  },
  view: { table: [{ label: "Status", width: 8 }, { label: "Name", width: 18 }, { label: "DisplayName", width: 38 }], list: ["Name", "DisplayName", "Status", "DependentServices", "ServicesDependedOn", "CanPauseAndContinue", "CanShutdown", "CanStop", "ServiceType"], prefer: "table" }
});
defType(EXT[0], { base: [...EXT.slice(1), SC, ...BASE] });
/** Suspend and resume. A number when the service cannot do that. */
export const pause = (sys, s) => { if (!s.pause) return 1052; if (s.state !== "Running") return 1062; s.state = "Paused"; state(sys, s, "paused"); return 0; };
export const resume = (sys, s) => { if (!s.pause) return 1052; if (s.state !== "Paused") return 1062; s.state = "Running"; state(sys, s, "running"); return 0; };
export function refresh(sys, o) { const s = svcOf(sys, o); if (s) for (const [k, v] of svcObj(sys, s).m) o.m.set(k, v); return o; }
const driver = n => make(SC, { CanPauseAndContinue: false, CanShutdown: false, CanStop: true, DisplayName: DRIVERS[n.toLowerCase()] ?? n, DependentServices: [], MachineName: ".", ServiceName: n, ServicesDependedOn: [], StartType: MODE.Manual, ServiceHandle: null, Status: DRIVERS[n.toLowerCase()] ? STATUS.Running : STATUS.Stopped, ServiceType: new Enum(P + "ServiceType", "KernelDriver", 1), Site: null, Container: null }, { k: "svc", id: n });
/** A service as Get-Service hands it out. */
export function svcObj(sys, s) {
  const on = s.state === "Running", o = make(EXT[0], { UserName: s.user, Description: s.desc, DelayedAutoStart: s.start === "AutomaticDelayedStart", BinaryPathName: s.exe, StartupType: STARTUP[s.start] ?? STARTUP.InvalidValue, CanPauseAndContinue: on && !!s.pause, CanShutdown: on && !!s.shut, CanStop: live(s) && s.stop !== false, DisplayName: s.display }, { k: "svc", id: s.name }); for (const n of EXT) o.m.get(n.slice(SX.length).toLowerCase()).kind = "NoteProperty";
  lazy(o, "DependentServices", () => dependents(sys, s.name).map(d => svcObj(sys, d))); const add = (n, v) => { o.m.set(n.toLowerCase(), { name: n, value: v, kind: "Property" }); }; add("MachineName", "."); add("ServiceName", s.name); lazy(o, "ServicesDependedOn", () => needed(sys, s)); add("StartType", MODE[s.start.replace("DelayedStart", "")]); add("ServiceHandle", null); add("Status", STATUS[s.state]); add("ServiceType", s.type ? new Enum(P + "ServiceType", s.type, 272) : /svchost/i.test(s.exe) ? new Enum(P + "ServiceType", "Win32OwnProcess, Win32ShareProcess", 48) : new Enum(P + "ServiceType", "Win32OwnProcess", 16)); add("Site", null); add("Container", null); return o;
}
export const needed = (sys, s) => s.needs.map(n => { const d = has(sys, n); return d ? svcObj(sys, d) : driver(n); });
export { scm };
