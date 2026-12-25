/** Processes: who runs, what it costs, and what happens when somebody ends one. */
import { Enum, Span, dbl, defType, enumType, isNum, long, make, str } from "./core/objects.js";
import { PSError, Reboot } from "./core/errors.js";
import { fmtNum } from "./core/ops.js";
import { onTick } from "./core/registry.js";
import { fullName } from "./accounts.js";
import { logEvent } from "./events.js";
import { fell } from "./services.js";

export const MB = 1048576, WIN = "C:\\Windows\\", S32 = `${WIN}system32\\`;
/** A number from 0 to n-1 from the dice of the machine, always the same for the same machine. */
export const roll = (sys, n) => Math.abs(sys.rand(n) | 0) % n;
/** A property that is worked out when somebody asks for it. Lists of lists never grow without end that way. live: ask again every time. */
export function lazy(o, name, get, live = false) { let v, has = false; o.m.set(name.toLowerCase(), { name, kind: "Property", get value() { if (live && !has) return get() ?? null; if (!has) { v = get() ?? null; has = true; } return v; }, set value(x) { v = x; has = true; } }); return o; }

/* ---------- programs ---------- */
const MS = "Microsoft Corporation", OS = "10.0.26100.1 (WinBuild.160101.0800)", DEF = "C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.26050.5-0\\", APPX = `${WIN}SystemApps\\`;
const p = (path, desc, ws = 9, o = {}) => ({ path, desc, ws, ...o }), PS = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
/** Programs that Windows brings along: path, description, memory in MB. gui: has a window and stays open. title: what stands on the window. */
export const PROG = {
  smss: p(S32 + "smss.exe", "Windows Session Manager", 1.2), csrss: p(S32 + "csrss.exe", "Client Server Runtime Process", 5.6), wininit: p(S32 + "wininit.exe", "Windows Start-Up Application", 6.4), winlogon: p(S32 + "winlogon.exe", "Windows Logon Application", 11.8), services: p(S32 + "services.exe", "Services and Controller app", 10.9), lsass: p(S32 + "lsass.exe", "Local Security Authority Process", 24.5), fontdrvhost: p(S32 + "fontdrvhost.exe", "Usermode Font Driver Host", 4.1), dwm: p(S32 + "dwm.exe", "Desktop Window Manager", 71),
  svchost: p(S32 + "svchost.exe", "Host Process for Windows Services", 12), spoolsv: p(S32 + "spoolsv.exe", "Spooler SubSystem App", 17), msdtc: p(S32 + "msdtc.exe", "Microsoft Distributed Transaction Coordinator Service", 10.4), dllhost: p(S32 + "dllhost.exe", "COM Surrogate", 13.7), WmiPrvSE: p(S32 + "wbem\\wmiprvse.exe", "WMI Provider Host", 21), conhost: p(S32 + "conhost.exe", "Console Window Host", 8.2), sihost: p(S32 + "sihost.exe", "Shell Infrastructure Host", 26), taskhostw: p(S32 + "taskhostw.exe", "Host Process for Windows Tasks", 15), ctfmon: p(S32 + "ctfmon.exe", "CTF Loader", 16), RuntimeBroker: p(S32 + "RuntimeBroker.exe", "Runtime Broker", 28),
  explorer: p(WIN + "explorer.exe", "Windows Explorer", 142, { gui: true }), ShellExperienceHost: p(APPX + "ShellExperienceHost_cw5n1h2txyewy\\ShellExperienceHost.exe", "Windows Shell Experience Host", 58), StartMenuExperienceHost: p(APPX + "Microsoft.Windows.StartMenuExperienceHost_cw5n1h2txyewy\\StartMenuExperienceHost.exe", "Windows Start Experience Host", 74), TextInputHost: p(APPX + "MicrosoftWindows.Client.CBS_cw5n1h2txyewy\\TextInputHost.exe", "TextInputHost", 41), MsMpEng: p(DEF + "MsMpEng.exe", "Antimalware Service Executable", 214, { ver: "4.18.26050.5 (WinBuild.160101.0800)" }), MpDefenderCoreService: p(DEF + "MpDefenderCoreService.exe", "Antimalware Core Service", 23, { ver: "4.18.26050.5 (WinBuild.160101.0800)" }), NisSrv: p(DEF + "NisSrv.exe", "Microsoft Network Realtime Inspection Service", 11.4, { ver: "4.18.26050.5 (WinBuild.160101.0800)" }), SecurityHealthSystray: p(S32 + "SecurityHealthSystray.exe", "Windows Security notification icon", 9.7),
  WindowsTerminal: p("C:\\Program Files\\WindowsApps\\Microsoft.WindowsTerminal_1.23.20211.0_x64__8wekyb3d8bbwe\\WindowsTerminal.exe", "Windows Terminal Host", 96, { gui: true, title: "Administrator: PowerShell", ver: "1.23.20211.0" }), wt: p("C:\\Program Files\\WindowsApps\\Microsoft.WindowsTerminal_1.23.20211.0_x64__8wekyb3d8bbwe\\WindowsTerminal.exe", "Windows Terminal Host", 90, { as: "WindowsTerminal", gui: true, title: "PowerShell", ver: "1.23.20211.0" }), OpenConsole: p("C:\\Program Files\\WindowsApps\\Microsoft.WindowsTerminal_1.23.20211.0_x64__8wekyb3d8bbwe\\OpenConsole.exe", "OpenConsole.exe", 12, { ver: "1.23.20211.0" }), pwsh: p(PS, "pwsh", 118, { gui: true, title: "PowerShell 7 (x64)", ver: "7.6.0.500", product: "PowerShell", pver: "7.6.0 SHA: 5d1f7a0c0e8a4c1f9b7d" }), powershell: p(S32 + "WindowsPowerShell\\v1.0\\powershell.exe", "Windows PowerShell", 71, { gui: true, title: "Windows PowerShell" }), cmd: p(S32 + "cmd.exe", "Windows Command Processor", 5.1, { gui: true, title: S32 + "cmd.exe" }), wsmprovhost: p(S32 + "wsmprovhost.exe", "Host process for WinRM plug-ins", 63),
  notepad: p(S32 + "notepad.exe", "Notepad", 19.4, { gui: true, title: "Untitled - Notepad" }), mspaint: p(S32 + "mspaint.exe", "Paint", 38, { gui: true, title: "Untitled - Paint" }), regedit: p(WIN + "regedit.exe", "Registry Editor", 14, { gui: true, title: "Registry Editor", admin: true }), taskmgr: p(S32 + "Taskmgr.exe", "Task Manager", 44, { gui: true, title: "Task Manager", as: "Taskmgr" }), mmc: p(S32 + "mmc.exe", "Microsoft Management Console", 47, { gui: true, title: "Console1", admin: true }), charmap: p(S32 + "charmap.exe", "Character Map", 13, { gui: true, title: "Character Map" }), msedge: p("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "Microsoft Edge", 133, { gui: true, title: "New tab - Microsoft Edge", ver: "149.0.4022.62" }), iexplore: null
};
const PK = new Map(Object.entries(PROG).filter(([, v]) => v).map(([k, v]) => [k.toLowerCase(), { name: v.as ?? k, ...v }]));
export const prog = name => PK.get(String(name).toLowerCase().replace(/\.exe$/, "")) ?? null;
const baseName = f => String(f ?? "").replace(/^"([^"]*)".*$/, "$1").split(/[\\/]/).pop().replace(/\.exe$/i, "");
/** What the file of a program says about itself. */
export function about(x) {
  const k = prog(x.name); if (!x.path) return { desc: null, company: null, ver: null, product: null, pver: null }; if (x.desc) return { desc: x.desc, company: x.company ?? "Registry Key Power Station", ver: x.ver ?? "1.0.0.0", product: x.product ?? x.desc, pver: x.ver ?? "1.0.0" };
  if (k && k.path.toLowerCase() === x.path.toLowerCase()) return { desc: k.desc, company: MS, ver: k.ver ?? OS, product: k.product ?? (/Edge/.test(k.desc) ? "Microsoft Edge" : "Microsoft® Windows® Operating System"), pver: k.pver ?? (k.ver ?? "10.0.26100.1").split(" ")[0] };
  if (/^C:\\Windows\\/i.test(x.path)) return { desc: x.name, company: MS, ver: OS, product: "Microsoft® Windows® Operating System", pver: "10.0.26100.1" }; if (/^C:\\Island\\/i.test(x.path)) return { desc: x.name.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" "), company: "Registry Key Power Station", ver: "2.1.0.0", product: "Island Tools", pver: "2.1.0" }; return { desc: x.name, company: null, ver: "1.0.0.0", product: x.name, pver: "1.0.0" };
}

/* ---------- start and end ---------- */
export const procOf = (sys, x) => isNum(x) ? sys.s.procs.find(q => q.pid === +x) ?? null : sys.s.procs.find(q => q.name.toLowerCase() === String(x).toLowerCase().replace(/\.exe$/, "")) ?? null;
/** By name (wildcards are the business of the caller), sorted like Get-Process does it. */
export const byName = (a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : a.pid - b.pid;
function nextPid(sys) { const s = sys.s; s.nextPid ??= 4000; do { s.nextPid += 4 * (1 + roll(sys, 30)); if (s.nextPid > 18000) s.nextPid = 2400 + 4 * roll(sys, 60); } while (s.procs.some(q => q.pid === s.nextPid)); return s.nextPid; }
/**
 * Start a process. { name, path, cmd, user, load, ws, … }: everything has a sensible value. For known programs the name is enough.
 * load: how many cores it keeps busy (1 = one whole core). leak: bytes of memory per second that it never gives back. until: a time (ms) when it ends by itself. stuck: does not answer and does not end when asked nicely. again: Windows starts it again when somebody ends it.
 */
export function spawn(sys, o) {
  const s = sys.s, name = o.name ? String(o.name).replace(/\.exe$/i, "") : baseName(o.path ?? o.cmd), k = prog(name), path = o.path !== undefined ? o.path : k?.path ?? `C:\\Island\\bin\\${name}.exe`, ws = Math.round(o.ws ?? (k?.ws ?? 14.6) * MB), handles = o.handles ?? Math.round(90 + ws / MB * 4.6), threads = o.threads ?? Math.max(2, Math.round(3 + ws / MB / 9));
  const user = o.user ?? "SYSTEM", si = o.si ?? (s.users?.[String(user).toLowerCase()] ? 1 : 0), parent = o.ppid ?? (si ? procOf(sys, "explorer") : procOf(sys, "services"))?.pid ?? 4;
  const q = { pid: o.pid ?? nextPid(sys), ppid: parent, name: k?.name ?? name, path, cmd: o.cmd ?? (/ /.test(path ?? "") ? `"${path}"` : path), user, start: o.start ?? sys.now, cpu: o.cpu ?? 0.046875, load: o.load ?? 0, ws, pm: o.pm ?? Math.round(ws * 0.72), npm: o.npm ?? Math.round((handles / 21 + 4) * 1024), handles, threads, si, title: o.title ?? (si ? k?.title : "") ?? "", svc: o.svc ?? [], listen: (o.listen ?? []).map(l => typeof l === "number" ? { port: l, proto: "TCP", addr: "0.0.0.0" } : { proto: "TCP", addr: "0.0.0.0", ...l }), stuck: !!o.stuck, core: !!o.core };
  for (const x of ["shell", "app", "conf", "leak", "until", "code", "desc", "company", "ver", "grp", "out", "again"]) if (o[x] !== undefined) q[x] = o[x]; s.procs.push(q); return q;
}
/**
 * End a process. Services that lived in it fall over, and Windows writes that down. quiet: a clean end, nobody is surprised.
 * A core process takes Windows with it: that throws Reboot("crash").
 */
export function kill(sys, pid, { code = 1, quiet = false } = {}) {
  const s = sys.s, i = s.procs.findIndex(q => q.pid === +pid); if (i < 0) return false; const q = s.procs[i]; if (!quiet && (q.core || q.name === "winlogon" || q.svc?.some(x => /^(dcomlaunch|rpcss|rpceptmapper|lsm)$/i.test(x)))) crash(sys, q);
  s.procs.splice(i, 1); (s.gone ??= []).push({ pid: q.pid, start: q.start, code, t: sys.now }); if (s.gone.length > 60) s.gone.shift(); if (q.again && !quiet) { const { pid: old, start, cpu, ...o } = q; (s.again ??= []).push({ at: sys.now + 1500, o }); } if (!quiet) for (const n of q.svc) fell(sys, n); return true;
}
/** The blue screen. Remembers why, so that the event log can tell it after the restart, and hands over to the session: Reboot("crash"). */
export function crash(sys, q = null) { sys.s.bug = { t: sys.now, name: q ? `${q.name}.exe` : "csrss.exe", stop: "CRITICAL_PROCESS_DIED", code: "0x000000ef" }; throw new Reboot("crash", "CRITICAL_PROCESS_DIED"); }
/** Memory of the machine in bytes. */
export function memory(sys) { const total = sys.s.hw?.mem ?? 16 * 1024 * MB, used = Math.min(total * 0.99, sys.s.procs.reduce((a, q) => a + q.ws, 0) + total * 0.11); return { total, used: Math.round(used), free: Math.round(total - used) }; }
/** How busy the processor is right now, 0 to 100. */
export function cpuNow(sys) { return Math.min(100, Math.round((sys.s.procs.reduce((a, q) => a + (q.load ?? 0), 0) / (sys.s.hw?.cpus ?? 4) * 100 + 0.8) * 10) / 10); }

onTick((sys, ms) => {
  const s = sys.s, n = s.hw?.cpus ?? 4, want = s.procs.reduce((a, q) => a + (q.load ?? 0), 0), share = want > n ? n / want : 1, total = s.hw?.mem ?? 16 * 1024 * MB;
  for (const q of s.procs) { if (q.load) q.cpu += q.load * share * ms / 1000; if (q.leak) { const room = Math.max(0, memory(sys).free - total * 0.03), add = Math.min(room, q.leak * ms / 1000); q.ws += Math.round(add); q.pm += Math.round(add); } }
  const m = memory(sys); if (m.free > total * 0.15) delete s.low; else if (m.free < total * 0.08 && !s.low) { s.low = true; const top = [...s.procs].sort((a, b) => b.pm - a.pm).slice(0, 3); logEvent(sys, { log: "System", src: "Microsoft-Windows-Resource-Exhaustion-Detector", eid: 2004, level: 3, msg: `Windows successfully diagnosed a low virtual memory condition. The following programs consumed the most virtual memory: ${top.map(q => `${q.name}.exe (${q.pid}) consumed ${Math.round(q.pm)} bytes`).join(", ")}.`, data: top.flatMap(q => [q.name + ".exe", q.pid, Math.round(q.pm)]) }); }
  if (s.again?.length) { const L = s.again.filter(x => x.at <= sys.now); s.again = s.again.filter(x => x.at > sys.now); for (const x of L) spawn(sys, x.o); }          // the desktop comes back by itself
  for (const q of s.procs.filter(x => x.until && x.until <= sys.now)) kill(sys, q.pid, { code: q.code ?? 0, quiet: !q.svc.length });
});

/* ---------- as objects ---------- */
export const PROC = "System.Diagnostics.Process", BASE = ["System.ComponentModel.Component", "System.MarshalByRefObject", "System.Object"], D = "System.Diagnostics.";
const PRIO = enumType(D + "ProcessPriorityClass", { Normal: 32, Idle: 64, High: 128, RealTime: 256, BelowNormal: 16384, AboveNormal: 32768 }); enumType(D + "ProcessWindowStyle", { Normal: 0, Hidden: 1, Minimized: 2, Maximized: 3 });
const n2 = v => fmtNum(+(v ?? 0), "N2"), g = (o, n) => o.get(n);
/** The process that an object stands for, if it still runs. A new process with an old number does not count. */
export const alive = (sys, o) => sys.s.procs.find(q => q.pid === +(o.ref?.id ?? -1) && (!o.born || q.start === o.born)) ?? null;
const ended = (sys, o) => (sys.s.gone ?? []).filter(x => x.pid === o.ref.id && x.start === o.born).pop() ?? null;
const noAccess = () => new PSError("Access is denied.", { id: "Win32Exception", ex: "System.ComponentModel.Win32Exception" });
/** May this session end that process? Your own always, others only as administrator, and the protected ones never. */
export const mayKill = (sh, q) => q.pid > 4 && !(q.path && /Windows Defender/i.test(q.path)) && q.name !== "Registry" && (sh.elevated !== false || q.user.toLowerCase() === sh.user.toLowerCase());
defType(PROC, {
  base: BASE, alias: { Name: "ProcessName", SI: "SessionId", Handles: "HandleCount", VM: "VirtualMemorySize64", WS: "WorkingSet64", PM: "PagedMemorySize64", NPM: "NonpagedSystemMemorySize64" },
  script: { Path: ["System.Object", o => o.about?.path ?? null], CommandLine: ["System.Object", o => o.about?.cmd ?? null], Parent: ["System.Object", o => o.up?.() ?? null], Company: ["System.Object", o => o.about?.company ?? null], CPU: ["System.Object", o => { const t = g(o, "TotalProcessorTime"); return t ? dbl(t.ms / 1000) : null; }], FileVersion: ["System.Object", o => o.about?.ver ?? null], ProductVersion: ["System.Object", o => o.about?.pver ?? null], Description: ["System.Object", o => o.about?.desc ?? null], Product: ["System.Object", o => o.about?.product ?? null] },
  props: { BasePriority: "int", ExitCode: "int", ExitTime: "datetime", HasExited: "bool", Id: "int", MachineName: "string", MainModule: D + "ProcessModule", MainWindowHandle: "System.IntPtr", MainWindowTitle: "string", Modules: D + "ProcessModuleCollection", NonpagedSystemMemorySize64: "long", PagedMemorySize64: "long", PeakWorkingSet64: "long", PriorityClass: D + "ProcessPriorityClass", PrivateMemorySize64: "long", PrivilegedProcessorTime: "timespan", ProcessName: "string", Responding: "bool", SessionId: "int", StartTime: "datetime", Threads: D + "ProcessThreadCollection", HandleCount: "int", TotalProcessorTime: "timespan", UserProcessorTime: "timespan", VirtualMemorySize64: "long", WorkingSet: "int", WorkingSet64: "long" },
  str: o => `${PROC} (${str(g(o, "ProcessName"))})`, list: ["Id", "Handles", "CPU", "SI", "Name"],
  methods: {
    Kill: ["void Kill(), void Kill(bool entireProcessTree)", (o, [tree], c) => { const q = alive(c.sys, o); if (!q) return; if (!mayKill(c.sh, q)) throw noAccess(); if (tree) for (const x of c.sys.s.procs.filter(y => y.ppid === q.pid)) kill(c.sys, x.pid); kill(c.sys, q.pid); }],
    WaitForExit: ["void WaitForExit(), bool WaitForExit(int milliseconds)", async (o, [ms], c) => { const end = ms === undefined ? Infinity : c.sys.now + +ms; while (alive(c.sys, o)) { if (c.sys.now >= end) return false; await c.sleep(Math.min(500, end - c.sys.now)); } return ms === undefined ? undefined : true; }],
    CloseMainWindow: ["bool CloseMainWindow()", (o, a, c) => { const q = alive(c.sys, o); if (!q || !q.title || q.stuck) return false; kill(c.sys, q.pid, { code: 0, quiet: true }); return true; }],
    Refresh: ["void Refresh()", (o, a, c) => { const q = alive(c.sys, o); if (q) for (const [k, v] of procObj(c.sys, q).m) o.m.set(k, v); }], Close: ["void Close()", () => undefined], Dispose: ["void Dispose(), void IDisposable.Dispose()", () => undefined], WaitForInputIdle: ["bool WaitForInputIdle(), bool WaitForInputIdle(int milliseconds)", () => true]
  },
  statics: { GetCurrentProcess: [`static ${PROC} GetCurrentProcess()`, (a, c) => { const q = procOf(c.sys, c.sh.pid ?? "pwsh"); return q ? procObj(c.sys, q) : null; }], GetProcessesByName: [`static ${PROC}[] GetProcessesByName(string processName)\n~2`, ([n], c) => c.sys.s.procs.filter(q => q.name.toLowerCase() === str(n).toLowerCase()).map(q => procObj(c.sys, q))], GetProcesses: [`static ${PROC}[] GetProcesses()\n~1`, (a, c) => [...c.sys.s.procs].sort(byName).map(q => procObj(c.sys, q))], GetProcessById: [`static ${PROC} GetProcessById(int processId)\n~2`, ([id], c) => { const q = procOf(c.sys, +id); if (!q) throw new PSError(`Process with an Id of ${str(id)} is not running.`, { ex: "System.ArgumentException" }); return procObj(c.sys, q); }] },
  view: { table: [{ label: "NPM(K)", width: 7, align: "right", value: o => Math.trunc(g(o, "NonpagedSystemMemorySize64") / 1024) }, { label: "PM(M)", width: 8, align: "right", value: o => n2(g(o, "PagedMemorySize64") / MB) }, { label: "WS(M)", width: 10, align: "right", value: o => n2(g(o, "WorkingSet64") / MB) }, { label: "CPU(s)", width: 10, align: "right", value: o => n2((g(o, "TotalProcessorTime")?.ms ?? 0) / 1000) }, { label: "Id", width: 7, align: "right" }, { label: "SI", width: 3, align: "right" }, { label: "ProcessName" }], prefer: "table" }
});
defType(PROC + "#IncludeUserName", { base: [PROC, ...BASE], view: { table: [{ label: "WS(M)", width: 10, align: "right", value: o => n2(g(o, "WorkingSet64") / MB) }, { label: "CPU(s)", width: 8, align: "right", value: o => n2((g(o, "TotalProcessorTime")?.ms ?? 0) / 1000) }, { label: "Id", width: 7, align: "right" }, { label: "UserName", width: 30 }, { label: "ProcessName" }], prefer: "table" } });
defType(D + "ProcessThread", { props: { Id: "int", ThreadState: D + "ThreadState", StartTime: "datetime" }, str: o => str(g(o, "Id")) });
defType(D + "ProcessModule", { props: { ModuleName: "string", FileName: "string", ModuleMemorySize: "int", FileVersionInfo: D + "FileVersionInfo" }, str: o => `System.Diagnostics.ProcessModule (${str(g(o, "ModuleName"))})`, view: { table: [{ label: "Size(K)", width: 10, align: "right", value: o => Math.round(g(o, "ModuleMemorySize") / 1024) }, { label: "ModuleName", width: 50 }, { label: "FileName" }], prefer: "table" } });
defType(D + "FileVersionInfo", { props: { ProductVersion: "string", FileVersion: "string", FileName: "string", CompanyName: "string", FileDescription: "string", ProductName: "string", OriginalFilename: "string" }, str: o => `File:             ${str(g(o, "FileName"))}\nFileDescription:  ${str(g(o, "FileDescription"))}\nProductVersion:   ${str(g(o, "ProductVersion"))}`, view: { table: [{ label: "ProductVersion", width: 16 }, { label: "FileVersion", width: 16 }, { label: "FileName" }], list: ["OriginalFilename", "FileDescription", "ProductName", "Comments", "CompanyName", "FileName", "FileVersion", "ProductVersion"], prefer: "table" } });
export const versionInfo = q => { const a = about(q); return make(D + "FileVersionInfo", { Comments: "", CompanyName: a.company, FileDescription: a.desc, FileName: q.path, FileVersion: a.ver, OriginalFilename: q.path ? q.path.split("\\").pop() : null, ProductName: a.product, ProductVersion: a.pver }, { k: "file", id: q.path }); };
const mod = (name, file, size, q) => make(D + "ProcessModule", { ModuleName: name, FileName: file, ModuleMemorySize: size, FileVersionInfo: q ? versionInfo(q) : null }, { k: "file", id: file });
/** Seconds the way Windows counts them, in steps of 1/64. */
export const tick = v => Math.round(v * 64) / 64;
/** A process as Get-Process hands it out. who: with the name of the user. sh: hides what a session without administrator rights cannot see. */
export function procObj(sys, q, { who = false, sh = null } = {}) {
  const hid = sh && sh.elevated === false && q.user.toLowerCase() !== sh.user.toLowerCase(), a = hid ? {} : about(q), cpu = q.pid === 0 ? null : new Span(tick(q.cpu) * 1000), t = q.pid === 0 ? null : new Date(q.start), user = cpu ? new Span(tick(q.cpu * 0.7) * 1000) : null, o = make(PROC, { SafeHandle: null, Handle: q.pid ? 2048 + q.pid % 900 * 4 : null, BasePriority: q.core ? 13 : 8 }, { k: "proc", id: q.pid });
  o.born = q.start; o.about = { path: hid ? null : q.path ?? null, cmd: hid ? null : q.path ? q.cmd ?? q.path : null, ...a }; o.up = () => { const x = sys.s.procs.find(y => y.pid === q.ppid && y !== q); return x ? procObj(sys, x) : null; };
  const add = (n, v) => { o.m.set(n.toLowerCase(), { name: n, value: v ?? null, kind: "Property" }); };
  lazy(o, "ExitCode", () => ended(sys, o)?.code, true); lazy(o, "HasExited", () => !alive(sys, o), true); add("StartTime", t); lazy(o, "ExitTime", () => { const e = ended(sys, o); return e ? new Date(e.t) : null; }, true); add("Id", q.pid); add("MachineName", "."); lazy(o, "Modules", () => q.path && !hid ? [mod(q.path.split("\\").pop(), q.path, 372736, q), ...[["ntdll.dll", 2514944], ["KERNEL32.DLL", 819200], ["KERNELBASE.dll", 4194304]].map(([n, z]) => mod(n, S32 + n, z))] : null);
  add("NonpagedSystemMemorySize64", long(q.npm)); add("PagedMemorySize64", long(q.pm)); add("PagedSystemMemorySize64", long(Math.round(q.npm * 9.4))); add("PeakPagedMemorySize64", long(Math.round(q.pm * 1.12))); add("PeakVirtualMemorySize64", long(2203318222848 + Math.round(q.ws * 3.4))); add("PeakWorkingSet64", long(Math.round(q.ws * 1.09))); add("PriorityBoostEnabled", true); add("PriorityClass", q.pid <= 4 || hid ? null : PRIO.Normal); add("PrivateMemorySize64", long(q.pm)); add("PrivilegedProcessorTime", cpu ? new Span(cpu.ms - user.ms) : null); add("ProcessName", q.name); add("ProcessorAffinity", q.pid ? 2 ** (sys.s.hw?.cpus ?? 4) - 1 : null); add("SessionId", q.si);
  lazy(o, "Threads", () => Array.from({ length: Math.min(q.threads, 400) }, (_, i) => make(D + "ProcessThread", { BasePriority: 8, CurrentPriority: 9, Id: q.pid + 4 + i * 8, StartTime: t, ThreadState: new Enum(D + "ThreadState", q.load > 0.5 && i === 0 ? "Running" : "Wait", q.load > 0.5 && i === 0 ? 2 : 5) }))); add("HandleCount", q.handles); add("VirtualMemorySize64", long(2203318222848 + Math.round(q.ws * 3))); add("EnableRaisingEvents", false); add("WorkingSet64", long(q.ws)); add("WorkingSet", q.ws); lazy(o, "MainModule", () => q.path && !hid ? mod(q.path.split("\\").pop(), q.path, 372736, q) : null);
  add("TotalProcessorTime", cpu); add("UserProcessorTime", user); add("MainWindowHandle", q.title ? 65536 + q.pid * 2 : 0); add("MainWindowTitle", q.title ?? ""); add("Responding", !q.stuck);
  if (who) { o.types = [PROC + "#IncludeUserName", ...o.types]; o.m.set("username", { name: "UserName", value: q.pid === 0 ? null : accountOf(sys, q), kind: "NoteProperty" }); } return o;
}
/** KEY-SRV01\ced */
export const accountOf = (sys, q) => fullName(sys, q.user);
