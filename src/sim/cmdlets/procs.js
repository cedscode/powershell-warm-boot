/** Get-Process and its family, tasklist and taskkill. */
import { fmtDate, isWild, str, wild } from "../core/objects.js";
import { Exit, PSError } from "../core/errors.js";
import { cmdlet, native, NATIVE } from "../core/registry.js";
import { askCredential, logon, principal, unsecure } from "../accounts.js";
import { allowed } from "../acl.js";
import { APPS, BIN, TOOLS, asProgram, prepare, tides } from "../apps.js";
import { accountOf, alive, byName, kill, mayKill, procObj, procOf, prog, spawn } from "../procs.js";
import { bringDown, svcOf } from "../services.js";
import { runHidden } from "../session.js";

const M = "Microsoft.PowerShell.Management", PROC = "System.Diagnostics.Process", GONE = "Microsoft.PowerShell.Commands.ProcessCommandException", all = (a, b) => b.every(f => f(a));
const what = q => `${q.name} (${q.pid})`;
/** "Are you sure …?" with Yes to All and No to All, as ShouldContinue asks it. */
export async function sure(c, text, title = "Confirm") { if (c.my.sure !== undefined) return c.my.sure; const i = await c.choose(title, text, [["&Yes", "Continue with only the next step of the operation."], ["Yes to &All", "Continue with all the steps of the operation."], ["&No", "Skip this operation and proceed with the next operation."], ["No to A&ll", "Skip this operation and all subsequent operations."], ["&Suspend", "Pause the current pipeline and return to the command prompt. Type \"exit\" to resume the pipeline."]], 0); if (i === 1) c.my.sure = true; if (i === 3) c.my.sure = false; if (i === 4) throw new PSError("This terminal cannot pause a pipeline. Nothing was changed.", { id: "NotHere", cat: "NotImplemented" }); return i < 2; }
/** The processes that a command means, by -Id, -Name or -InputObject. Whatever is missing becomes a red line. */
function pick(c) {
  const L = c.sys.s.procs, out = []; if (c.p.InputObject) { for (const o of [].concat(c.p.InputObject)) { const q = alive(c.sys, o); if (q) out.push(q); else if (c.name === "Stop-Process" || c.name === "Wait-Process") continue; else c.err(`Cannot find a process with the process identifier ${str(o.ref?.id)}.`, { id: "NoProcessFoundForGivenId", cat: "ObjectNotFound", target: o.ref?.id, ex: GONE }); } return out; }
  if (c.p.Id !== undefined) for (const id of [].concat(c.p.Id)) { const q = L.find(x => x.pid === +id); if (q) out.push(q); else c.err(`Cannot find a process with the process identifier ${str(id)}.`, { id: "NoProcessFoundForGivenId", cat: "ObjectNotFound", target: +id, ex: GONE }); }
  else for (const n of [].concat(c.p.Name ?? "*")) { const t = str(n), re = wild(t), hit = L.filter(q => re.test(q.name)); if (!hit.length && !isWild(t)) c.err(`Cannot find a process with the name "${t}". Verify the process name and call the cmdlet again.`, { id: "NoProcessFoundForGivenName", cat: "ObjectNotFound", target: t, ex: GONE }); out.push(...hit); }
  return [...new Set(out)].sort(byName);
}
cmdlet("Get-Process", {
  alias: ["gps", "ps"], module: M, syn: "Shows the programs that are running on this computer.", set: "Name",
  params: { Name: "string[] 0 prop alias=ProcessName in=Name", Id: "int[] must prop alias=PID in=Id", InputObject: `${PROC}[] must pipe in=InputObject`, IncludeUserName: "switch", FileVersionInfo: "switch alias=FV,FVI" }, real: ["Module"],
  about: { Name: "Names of processes. * and ? work.", Id: "Numbers of processes.", InputObject: "Process objects from another command.", IncludeUserName: "Shows whom each process belongs to. Needs administrator rights.", FileVersionInfo: "Shows the version of the program file instead." },
  ex: [["Get-Process", "Shows every process."], ["Get-Process pwsh, explorer", "Shows two of them."], ["Get-Process | Sort-Object CPU -Descending | Select-Object -First 5", "Shows the five that have used the most processor time."], ["Get-Process -IncludeUserName", "Shows who started what."]],
  async process(c) {
    if (c.p.IncludeUserName && c.sh.elevated === false) c.fail("The 'IncludeUserName' parameter requires elevated user rights. Try running the command again in a session that has been opened with elevated user rights (that is, Run as Administrator).", { id: "IncludeUserNameRequiresElevation", cat: "InvalidOperation", ex: "System.InvalidOperationException" });
    for (const q of pick(c)) { if (!c.p.FileVersionInfo) { await c.out(procObj(c.sys, q, { who: c.p.IncludeUserName, sh: c.sh })); continue; } const o = procObj(c.sys, q, { sh: c.sh }).get("MainModule"); if (o) await c.out(o.get("FileVersionInfo")); else c.err(`Cannot enumerate the file version information of the "${what(q)}" process.`, { id: "CouldNotEnumerateFileVer", cat: "PermissionDenied", target: q.name, ex: GONE }); }
  }
});
/** The window that this prompt lives in goes away. A new one opens. */
function closeMe(c, q) { const { sys, sh } = c, up = procOf(sys, sh.pid)?.ppid; kill(sys, q.pid, { quiet: true }); if (q.pid !== sh.pid) kill(sys, sh.pid, { quiet: true }); const w = procOf(sys, up) ?? spawn(sys, { name: "WindowsTerminal", user: sh.user }); spawn(sys, { name: "pwsh", user: sh.user, ppid: w.pid, shell: true, title: "", cpu: 0.6 }); throw new Exit(-1); }
cmdlet("Stop-Process", {
  alias: ["spps", "kill"], module: M, syn: "Ends one or more running processes.", set: "Id", risky: true,
  params: { Id: "int[] 0 must prop in=Id", Name: "string[] must prop alias=ProcessName in=Name", InputObject: `${PROC}[] 0 must pipe in=InputObject`, PassThru: "switch", Force: "switch" },
  about: { Id: "Numbers of the processes to end.", Name: "Names of the processes to end. * and ? work.", InputObject: "Process objects, usually from Get-Process.", PassThru: "Hands the process object on.", Force: "Does not ask, also when the process belongs to somebody else." },
  ex: [["Stop-Process -Name notepad", "Ends every Notepad."], ["Stop-Process -Id 4242", "Ends one process by its number."], ["Get-Process shell-counter | Stop-Process -PassThru", "Ends it and shows what it was."]],
  async process(c) {
    for (const q of pick(c)) {
      if (!await c.should(what(q))) continue; const o = c.p.PassThru ? procObj(c.sys, q) : null; if (!c.sys.s.procs.includes(q)) { if (o) await c.out(o); continue; } if (q.pid === c.sh.pid || q.name === "WindowsTerminal" && procOf(c.sys, c.sh.pid)?.ppid === q.pid) { c.my.self = q; continue; }
      if (!c.p.Force && q.user.toLowerCase() !== c.sh.user.toLowerCase() && !await sure(c, `Are you sure you want to perform the Stop-Process operation on the following item: ${q.name}(${q.pid})?`)) continue;
      if (!mayKill(c.sh, q)) { c.err(`Cannot stop process "${what(q)}" because of the following error: Access is denied.`, { id: "CouldNotStopProcess", cat: "CloseError", target: procObj(c.sys, q), ex: GONE }); continue; }
      if (q.name === "svchost" && !q.core) for (const n of [...q.svc]) { const s = svcOf(c.sys, n); if (s?.stop && s.state !== "Stopped") bringDown(c.sys, s, true); } kill(c.sys, q.pid); if (o) await c.out(o);
    }
  },
  end(c) { if (c.my.self) closeMe(c, c.my.self); }
});

/* ---------- starting something ---------- */
const DOC = { txt: "notepad", log: "notepad", csv: "notepad", json: "notepad", ini: "notepad", md: "notepad", conf: "notepad", config: "notepad", xml: "notepad", ps1: "notepad", psm1: "notepad", cfg: "notepad", html: "msedge", htm: "msedge", url: "msedge", msc: "mmc", reg: "regedit", bmp: "mspaint", png: "mspaint", jpg: "mspaint" }, SHELLS = /^(pwsh|powershell|cmd)$/i;
const NAP = { ping: 4000, tracert: 9000 }, cannot = (c, why, target) => c.fail(`This command cannot be run due to the error: ${why}`, { id: "InvalidOperationException", cat: "InvalidOperation", target, ex: "System.InvalidOperationException" });
/** Words of a command line, as a program sees them. */
export const words = text => (String(text).match(/(?:[^\s"]+|"[^"]*")+/g) ?? []).map(w => w.replace(/"/g, ""));
const quote = w => `'${String(w).replace(/'/g, "''")}'`;
/** What a program file stands for: { name, path } of a known program, { file } on the disk, { native }, { url } or null. */
function find(c, file, cwd) {
  if (/^(https?:|mailto:|ms-settings:)/i.test(file)) return { url: file, name: "msedge" }; const fs = c.sys.fs, at = /[\\/]|^[a-z]:/i.test(file) ? fs.abs(file, cwd) : null, base = (at ?? file).split("\\").pop(), stem = base.replace(/\.exe$/i, "");
  const known = prog(stem); if (known && (!at || known.path.toLowerCase().replace(/\.exe$/, "") === at.toLowerCase().replace(/\.exe$/, ""))) return { name: known.name, path: known.path, native: NATIVE.has(stem.toLowerCase()) && !known.gui }; if (at && fs.isDir(at)) return { name: "explorer", path: at, folder: true };
  const n = NATIVE.get(stem.toLowerCase()); if (n && !n.own && (!at || (n.path ?? "").toLowerCase().replace(/\.exe$/, "") === at.toLowerCase().replace(/\.exe$/, ""))) return { name: stem.toLowerCase(), path: n.path, native: true }; for (const p of [at ?? fs.abs(file, cwd), ...(at ? [] : (c.sh.env?.get("Path") ?? "").split(";").filter(Boolean).map(d => `${d.replace(/\\$/, "")}\\${file}`))]) for (const x of [p, `${p}.exe`]) if (fs.isFile(x)) return { name: fs.base(x).replace(/\.exe$/i, ""), path: fs.real(x), file: true }; return null;
}
cmdlet("Start-Process", {
  alias: ["saps", "start"], module: M, syn: "Starts a program, or opens a file with its program.", risky: true, impact: "low",
  params: { FilePath: "string 0 must alias=PSPath,Path", ArgumentList: "string[] 1 alias=Args", Credential: "pscredential alias=RunAs", WorkingDirectory: "string", NoNewWindow: "switch alias=nnw", PassThru: "switch", RedirectStandardError: "string alias=RSE", RedirectStandardOutput: "string alias=RSO", Verb: "string", WindowStyle: "System.Diagnostics.ProcessWindowStyle", Wait: "switch" }, real: ["LoadUserProfile", "RedirectStandardInput", "UseNewEnvironment", "Environment"],
  about: { FilePath: "The program or the file.", ArgumentList: "What the program gets behind its name.", Credential: "Runs it as somebody else.", WorkingDirectory: "The folder it starts in.", NoNewWindow: "Keeps the output in this window.", PassThru: "Hands the process object on.", Verb: "RunAs starts it as administrator.", WindowStyle: "Normal, Hidden, Minimized or Maximized.", Wait: "Waits until the program has ended.", RedirectStandardOutput: "A file for the output.", RedirectStandardError: "A file for the error messages." },
  ex: [["Start-Process notepad", "Opens Notepad."], ["Start-Process notepad C:\\Island\\README.txt", "Opens a file in it."], ["$p = Start-Process notepad -PassThru; $p.Id", "Keeps the process, so that you can end it later."], ["Start-Process ping -ArgumentList '10.50.0.1' -NoNewWindow -Wait", "Runs a program right here and waits for it."]],
  async process(c) {
    const { sys, sh, p } = c, cwd = p.WorkingDirectory ? c.path(p.WorkingDirectory) : sh.fsPlace ?? sh.cwd, file = str(p.FilePath).trim(), args = [].concat(p.ArgumentList ?? []).map(str).join(" "), f = find(c, file, cwd), verb = str(p.Verb ?? "").toLowerCase(), W = words(args); if (p.WorkingDirectory && !sys.fs.isDir(cwd)) cannot(c, `An error occurred trying to start process '${file}' with working directory '${cwd}'. The directory name is invalid.`, file);
    if (p.NoNewWindow && p.WindowStyle !== undefined) c.fail("Parameters \"-NoNewWindow\" and \"-WindowStyle\" cannot be specified at the same time.", { id: "InvalidOperationException", cat: "InvalidOperation", ex: "System.InvalidOperationException" }); if (!f) cannot(c, `An error occurred trying to start process '${file}' with working directory '${cwd}'. The system cannot find the file specified.`, file);
    if (verb && !["runas", "open", "edit", "print", "runasuser"].includes(verb)) cannot(c, `An error occurred trying to start process '${file}' with working directory '${cwd}'. No application is associated with the specified file for this operation.`, file); if (!await c.should(f.path ?? file, "Start-Process")) return; let user = sh.user;
    if (p.Credential) { const cr = await askCredential(c, p.Credential), who = principal(sys, str(cr.get("UserName"))), r = logon(sys, who?.short ?? str(cr.get("UserName")), unsecure(cr.get("Password")), { type: 2, proc: "C:\\Windows\\System32\\svchost.exe" }); if (!r.ok) cannot(c, `An error occurred trying to start process '${file}' with working directory '${cwd}'. ${r.text}`, file); user = who.short; }
    if (f.path && f.file && !allowed(sys, user === sh.user ? sh : user, f.path, "run")) cannot(c, `An error occurred trying to start process '${file}' with working directory '${cwd}'. Access is denied.`, file);
    if (verb === "runas" && sh.elevated === false && await c.choose("User Account Control", `Do you want to allow this app to make changes to your device?\n${f.path ?? file}`, [["&Yes", "Start it as administrator."], ["&No", "Do not start it."]], 1) !== 0) cannot(c, `An error occurred trying to start process '${file}' with working directory '${cwd}'. The operation was canceled by the user.`, file);
    const mk = o => spawn(sys, { user, cmd: `"${f.path ?? file}"${args ? " " + args : ""}`, path: f.path, ...o }), ext = /\.([^.\\]+)$/.exec(f.path ?? "")?.[1].toLowerCase(); let q; const text = { out: "", err: "" };
    const script = SHELLS.test(f.name) && /(^|\s)[-/](c|k|command|file|f|encodedcommand|ec)\b/i.test(args) && !/-noexit/i.test(args);
    if (f.url || f.folder) q = f.folder ? procOf(sys, "explorer") ?? mk({ name: "explorer", path: undefined }) : mk({ name: "msedge", path: undefined, title: `${file} - Microsoft Edge` });
    else if (f.native && !f.name.match(/^(notepad|regedit|mmc)$/i) || script) { const r = await runHidden(sys, `& ${quote(f.path ?? f.name)} ${W.map(quote).join(" ")}`, { user, cwd, con: sh.con }); text.out = r.out; text.err = r.err; q = mk({ name: f.name, until: sys.now + (NAP[f.name] ?? 600), code: r.code ?? 0, title: "" }); }
    else if (f.file && ext === "exe") {
      const name = f.name.toLowerCase(), A = asProgram(name); if (APPS[name]) { const s = { name: A.desc.replace(/ /g, ""), display: A.desc, exe: f.path, app: name }, r = prepare(sys, s, user); if (r.fail) { text.err = r.fail.msg + "\n"; q = mk({ name: f.name, until: sys.now + 50, code: 1, title: "" }); } else q = mk({ name: f.name, title: "", ...r.proc }); } else { const { ends, ...x } = A ?? {}; q = mk({ name: f.name, title: "", ...x, ...(ends ? { until: sys.now + ends, code: 0 } : {}) }); }
    } else if (f.file) { const k = DOC[ext ?? ""]; if (!k) cannot(c, `An error occurred trying to start process '${file}' with working directory '${cwd}'. No application is associated with the specified file for this operation.`, file); q = spawn(sys, { name: k, user, cmd: `"${prog(k).path}" ${f.path}`, title: k === "notepad" ? `${sys.fs.base(f.path)} - Notepad` : k === "mmc" ? sys.fs.base(f.path) : `${sys.fs.base(f.path)}` }); }
    else { const doc = f.name === "notepad" && W[0] ? sys.fs.base(sys.fs.abs(W[0], cwd)) : null; q = mk({ name: f.name, title: p.WindowStyle && str(p.WindowStyle) === "Hidden" ? "" : doc ? `${doc} - Notepad` : undefined }); if (SHELLS.test(f.name) && !p.NoNewWindow) c.warn(`${f.name} now runs in a window of its own. This game shows only this terminal, so you cannot type over there. Its process number is ${q.pid}.`); }
    const obj = procObj(sys, q); if (p.RedirectStandardOutput) sys.fs.write(c.path(p.RedirectStandardOutput), text.out, { force: true }); else if (p.NoNewWindow && text.out) c.host(text.out.replace(/\n$/, "")); if (p.RedirectStandardError) sys.fs.write(c.path(p.RedirectStandardError), text.err, { force: true }); else if (p.NoNewWindow && text.err) c.host(text.err.replace(/\n$/, ""));
    if (p.PassThru) await c.out(obj); if (p.Wait) { while (alive(sys, obj)) await c.sleep(Math.min(500, q.until ? Math.max(50, q.until - sys.now) : 500)); }
  }
});
cmdlet("Wait-Process", {
  module: M, syn: "Waits until processes have ended.", set: "Name",
  params: { Name: "string[] 0 must prop alias=ProcessName in=Name", Id: "int[] must prop alias=PID,ProcessId in=Id", InputObject: `${PROC}[] 0 must pipe in=InputObject`, Timeout: "int 1 alias=TimeoutSec", Any: "switch", PassThru: "switch" },
  about: { Name: "Names of the processes.", Id: "Numbers of the processes.", InputObject: "Process objects.", Timeout: "How many seconds to wait at most.", Any: "One of them is enough.", PassThru: "Hands the process objects on." }, ex: [["Wait-Process -Name notepad -Timeout 30", "Waits half a minute at most."]],
  process(c) { for (const q of pick(c)) if (q.pid === c.sh.pid) c.err("This command stopped operation because it cannot wait on itself. Specify another process and Run your command again.", { id: "WaitOnItself", cat: "ObjectNotFound", target: q.pid, ex: GONE }); else if (!q.pid) c.err("This command stopped operation because it cannot wait on 'System Idle' process. Specify another process and Run your command again.", { id: "WaitOnIdleProcess", cat: "ObjectNotFound", target: 0, ex: GONE }); else (c.my.L ??= []).push(q); },
  async end(c) { const L = [...new Set(c.my.L)], O = L.map(q => procObj(c.sys, q)), end = c.p.Timeout === undefined ? Infinity : c.sys.now + c.p.Timeout * 1000, on = () => O.filter(o => alive(c.sys, o)); while (c.p.Any ? on().length === O.length && O.length : on().length) { if (c.sys.now >= end) { for (const o of on()) c.err(`This command stopped operation because process "${o.get("ProcessName")} (${o.get("Id")})" is not stopped in the specified time-out.`, { id: "ProcessNotTerminated", cat: "CloseError", target: o, ex: "System.TimeoutException" }); break; } await c.sleep(Math.min(500, end - c.sys.now)); } if (c.p.PassThru) for (const o of O) await c.out(o); }
});
cmdlet("Debug-Process", { module: M, syn: "Attaches a debugger to a process.", set: "Name", risky: true, params: { Name: "string[] 0 must alias=ProcessName in=Name", Id: "int[] must alias=PID,ProcessId in=Id", InputObject: `${PROC}[] must pipe in=InputObject` }, ex: [["Debug-Process -Name island-web", "Would open a debugger, if this server had one."]], process(c) { for (const q of pick(c)) c.err(`This command cannot be run because the debugger cannot be attached to the process "${what(q)}". Specify another process and Run your command.`, { id: "NoDebuggerFound", cat: "ObjectNotFound", ex: GONE }); } });

/* ---------- tasklist and taskkill ---------- */
const img = q => q.pid === 0 ? "System Idle Process" : /^(System|Registry)$/.test(q.name) && !q.path ? q.name : `${q.name}.exe`, sess = q => q.si ? "Console" : "Services", kb = q => `${Math.round(q.ws / 1024).toLocaleString("en-US")} K`, hms = v => `${Math.floor(v / 3600)}:${String(Math.floor(v / 60) % 60).padStart(2, "0")}:${String(Math.floor(v) % 60).padStart(2, "0")}`;
const FIELD = { STATUS: q => q.stuck ? "NOT RESPONDING" : q.title ? "RUNNING" : "UNKNOWN", IMAGENAME: img, PID: q => q.pid, SESSION: q => q.si, SESSIONNAME: sess, CPUTIME: q => q.cpu, MEMUSAGE: q => Math.round(q.ws / 1024), USERNAME: null, SERVICES: q => q.svc, WINDOWTITLE: q => q.title || "N/A" }, OP = { eq: (a, b) => a === b, ne: (a, b) => a !== b, gt: (a, b) => a > b, lt: (a, b) => a < b, ge: (a, b) => a >= b, le: (a, b) => a <= b };
/** /fi "memusage gt 100000" -> a test, or null when it makes no sense. */
function filter(sys, text) {
  const m = /^\s*(\w+)\s+(eq|ne|gt|lt|ge|le)\s+(.+?)\s*$/i.exec(text ?? ""); if (!m) return null; const k = m[1].toUpperCase(), op = m[2].toLowerCase(), v = m[3], num = /^(PID|SESSION|CPUTIME|MEMUSAGE)$/.test(k); if (!(k in FIELD) || !num && !/^(eq|ne)$/.test(op)) return null; const get = k === "USERNAME" ? q => accountOf(sys, q) : FIELD[k];
  if (num) { const n = k === "CPUTIME" ? v.split(":").reduce((a, x) => a * 60 + +x, 0) : +v; return Number.isNaN(n) ? null : q => OP[op](k === "CPUTIME" ? Math.floor(get(q)) : get(q), n); } const re = wild(v), hit = q => { const x = get(q); return Array.isArray(x) ? x.some(y => re.test(y)) : re.test(x) || k === "USERNAME" && re.test(x.split("\\").pop()); }; return q => op === "eq" ? hit(q) : !hit(q);
}
const wrap = (L, w) => { const out = []; let t = ""; for (const x of L) { if ((t + x).length + 1 > w && t) { out.push(t); t = ""; } t += x + " "; } out.push(t.trimEnd()); return out; };
native("tasklist", {
  syn: "Shows the running processes (the old way).",
  run(c, args) {
    const o = { fo: "table", fi: [] }; for (let i = 0; i < args.length; i++) { const a = args[i].toLowerCase().replace(/^-/, "/"); if (a === "/svc") o.svc = true; else if (a === "/v") o.v = true; else if (a === "/nh") o.nh = true; else if (a === "/fo") o.fo = (args[++i] ?? "").toLowerCase(); else if (a === "/fi") { const f = filter(c.sys, args[++i]); if (!f) { c.errLine("ERROR: The search filter cannot be recognized."); return 1; } o.fi.push(f); } else if (a === "/?") { HELP.tasklist.forEach(l => c.line(l)); return 0; } else if (/^\/(m|s|u|p|apps)$/.test(a)) { c.errLine(`This server does not have tasklist ${args[i]}.`); return 1; } else { c.errLine(`ERROR: Invalid argument/option - '${args[i]}'.\nType "TASKLIST /?" for usage.`); return 1; } }
    if (!/^(table|csv|list)$/.test(o.fo)) { c.errLine("ERROR: Invalid syntax. '/FO' has an invalid value.\nType \"TASKLIST /?\" for usage."); return 1; } const L = c.sys.s.procs.filter(q => all(q, o.fi)); if (!L.length) { c.line("INFO: No tasks are running which match the specified criteria."); return 0; }
    const cols = [["Image Name", 25, img], ["PID", 8, q => String(q.pid), 1], ...(o.svc ? [["Services", 44, q => q.svc.length ? q.svc.map((s, i) => s + (i < q.svc.length - 1 ? "," : "")) : "N/A"]] : [["Session Name", 16, sess], ["Session#", 11, q => String(q.si), 1], ["Mem Usage", 12, kb, 1]]), ...(o.v ? [["Status", 15, q => FIELD.STATUS(q) === "RUNNING" ? "Running" : "Unknown"], ["User Name", 50, q => q.pid ? accountOf(c.sys, q) : "NT AUTHORITY\\SYSTEM"], ["CPU Time", 12, q => hms(q.cpu), 1], ["Window Title", 72, FIELD.WINDOWTITLE]] : [])], val = (x, q) => { const v = x[2](q); return Array.isArray(v) ? v.join(",").replace(/,+/g, ",") : v; };
    if (o.fo === "csv") { if (!o.nh) c.line(cols.map(x => `"${x[0]}"`).join(",")); for (const q of L) c.line(cols.map(x => `"${val(x, q)}"`).join(",")); return 0; } c.line(); if (o.fo === "list") { L.forEach((q, i) => { if (i) c.line(); for (const x of cols) c.line(`${(x[0] + ":").padEnd(14)}${val(x, q)}`); }); return 0; }
    const cell = (t, x) => { const s = String(t).slice(0, x[1]); return x[3] ? s.padStart(x[1]) : s.padEnd(x[1]); }; if (!o.nh) { c.line(cols.map(x => cell(x[0], x)).join(" ")); c.line(cols.map(x => "=".repeat(x[1])).join(" ")); } for (const q of L) { const s = o.svc && q.svc.length ? wrap(cols[2][2](q), 44) : null; if (!s) { c.line(cols.map(x => cell(val(x, q), x)).join(" ")); continue; } s.forEach((t, i) => c.line(`${cell(i ? "" : img(q), cols[0])} ${cell(i ? "" : String(q.pid), cols[1])} ${t.padEnd(44)}`)); } return 0;
  }
});
native("taskkill", {
  syn: "Ends processes (the old way).",
  run(c, args) {
    const o = { pid: [], im: [], fi: [] }; for (let i = 0; i < args.length; i++) { const a = args[i].toLowerCase().replace(/^-/, "/"); if (a === "/f") o.f = true; else if (a === "/t") o.t = true; else if (a === "/pid") o.pid.push(args[++i]); else if (a === "/im") o.im.push(args[++i] ?? ""); else if (a === "/fi") { const f = filter(c.sys, args[++i]); if (!f) { c.errLine("ERROR: The search filter cannot be recognized."); return 1; } o.fi.push(f); } else if (a === "/?") { HELP.taskkill.forEach(l => c.line(l)); return 0; } else if (/^\/(s|u|p)$/.test(a)) { c.errLine(`This server does not have taskkill ${args[i]}.`); return 1; } else { c.errLine(`ERROR: Invalid argument/option - '${args[i]}'.\nType "TASKKILL /?" for usage.`); return 1; } }
    if (!o.pid.length && !o.im.length && !o.fi.length) { c.errLine("ERROR: Invalid syntax. Neither /FI nor /PID nor /IM were specified.\nType \"TASKKILL /?\" for usage."); return 1; } let code = 0; const P = c.sys.s.procs, T = [], miss = x => { c.errLine(`ERROR: The process "${x}" not found.`); code = 128; };
    for (const x of o.pid) { const q = P.find(y => String(y.pid) === x || img(y).toLowerCase() === String(x).toLowerCase()); if (q && all(q, o.fi)) T.push(q); else miss(x); } for (const x of o.im) { const re = wild(x), L = P.filter(q => q.pid > 0 && re.test(img(q)) && all(q, o.fi)); if (L.length) T.push(...L); else miss(x); } if (!o.pid.length && !o.im.length) { const L = P.filter(q => q.pid > 0 && all(q, o.fi)); if (!L.length) c.line("INFO: No tasks running with the specified criteria."); T.push(...L); }
    const mine = procOf(c.sys, c.sh.pid); let self = null; const end = (q, from) => {
      if (!P.includes(q)) return; if (o.t) for (const x of P.filter(y => y.ppid === q.pid && y !== q)) end(x, q); const name = from ? `The process with PID ${q.pid} (child process of PID ${from.pid})` : `The process "${img(q)}" with PID ${q.pid}`, no = why => { c.errLine(`ERROR: ${name} could not be terminated.\nReason: ${why}`); code = 1; };
      if (q.pid <= 4 || /^(csrss|smss|wininit|winlogon|services|lsass)$/.test(q.name)) return no("This is critical system process. Taskkill cannot end this process."); if (!mayKill(c.sh, q)) return no("Access is denied."); if (q === mine || q.pid === mine?.ppid) { self = q; return; } if (!o.f) { if (!q.title || q.stuck) return no("This process can only be terminated forcefully (with /F option)."); c.line(`SUCCESS: Sent termination signal to the process "${img(q)}" with PID ${q.pid}.`); kill(c.sys, q.pid, { code: 0, quiet: true }); return; }
      c.line(`SUCCESS: ${name} has been terminated.`); kill(c.sys, q.pid); }; for (const q of T) end(q); if (self) closeMe(c, self); return code;
  }
});
const HELP = {
  tasklist: ["", "TASKLIST [/V | /SVC] [/FI filter] [/FO format] [/NH]", "", "    /V            Shows more about each task.", "    /SVC          Shows the services in each process.", "    /FI  filter   Shows only tasks that fit, for example /FI \"MEMUSAGE gt 100000\".", "    /FO  format   TABLE, LIST or CSV.", "    /NH           Leaves the column headers out."],
  taskkill: ["", "TASKKILL { [/FI filter] [/PID processid | /IM imagename] } [/T] [/F]", "", "    /PID  processid  The number of the process to end.", "    /IM   imagename  The name of the program, for example notepad.exe. * works.", "    /FI   filter     Only tasks that fit.", "    /F               Ends them the hard way.", "    /T               Ends the processes they started as well."]
};

/* ---------- the programs of the island, typed at the prompt ---------- */
/** They sit in this window until they are done or Ctrl+C stops them. own: Start-Process and the task scheduler start them as a process of their own. */
async function byHand(c, name) {
  const { sys, sh } = c, path = `${BIN}\\${name}.exe`, A = APPS[name]; let x = {}; if (A) { const r = prepare(sys, { name: A.title.replace(/ /g, ""), display: A.title, exe: path, app: name }, sh.user); if (r.fail) { c.errLine(r.fail.msg); return 1; } x = r.proc; } else { const { ends, ...y } = asProgram(name); x = y; }
  const q = spawn(sys, { user: sh.user, name, path, cmd: `"${path}"`, ppid: sh.pid, title: "", ...x }); try {
    if (name === "tide-printer") { c.line(`Tides from ${fmtDate(new Date(sys.now), "dddd, HH:mm")}`); c.line(""); for (const t of tides(sys.now)) { c.line(`${fmtDate(new Date(t.time.replace(/[+-]\d\d:\d\d$/, "Z")), "ddd HH:mm")}   ${t.kind.padEnd(4)}   ${t.metres.toFixed(2)} m`); await c.sleep(TOOLS[name].ends / 8); } return 0; }
    c.line(A ? `${A.title} 2.1.0. ${A.hello(x.conf)}` : "Counting shells."); c.line("Press Ctrl+C to stop."); for (let n = 1; ; n += 3) { await c.sleep(2000); if (!A) c.line(`${n} shells`); }
  } finally { kill(sys, q.pid, { quiet: true }); }
}
for (const name of [...Object.keys(APPS), ...Object.keys(TOOLS)]) native(name, { path: `${BIN}\\${name}.exe`, own: true, syn: `${(APPS[name] ?? TOOLS[name]).title}, a program of the island.`, run: c => byHand(c, name) });
