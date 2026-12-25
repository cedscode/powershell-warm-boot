/**
 * Other machines: Invoke-Command, Enter-PSSession, and sessions that stay open.
 * The way over there is WinRM on port 5985. Everything that can close it on this island (service, firewall, cable, a machine that is off) closes it here, too.
 */
import { Run, Scope } from "../core/eval.js";
import { Exit, Jump, PSError, Reboot, StopUpstream, errorRecord, errorText } from "../core/errors.js";
import { defType, enumType, isWild, make, str, wild } from "../core/objects.js";
import { cmdlet } from "../core/registry.js";
import { askCredential, inGroup, logon, unsecure } from "../accounts.js";
import { logEvent } from "../events.js";
import { myIp, reach } from "../net.js";
import { kill, spawn } from "../procs.js";
import { startSvc, svcOf } from "../services.js";
import { Shell } from "../session.js";
import { carry, guid, stamp, wire } from "../wire.js";
import { fileBlock, jobObj, newRun, remoteJob } from "./jobs.js";

const low = s => String(s).toLowerCase(), RUNSPACE = "System.Management.Automation.Runspaces.", CORE = "Microsoft.PowerShell.Core", PORT = 5985, HELP = "For more information, see the about_Remote_Troubleshooting Help topic.";
const WHY = {
  silent: "WinRM cannot complete the operation. Verify that the specified computer name is valid, that the computer is accessible over the network, and that a firewall exception for the WinRM service is enabled and allows access from this computer. By default, the WinRM firewall exception for public profiles limits access to remote computers within the same local subnet. ",
  refused: "The client cannot connect to the destination specified in the request. Verify that the service on the destination is running and is accepting requests. Consult the logs and documentation for the WS-Management service running on the destination, most commonly IIS or WinRM. If the destination is the WinRM service, run the following command on the destination to analyze and configure the WinRM service: \"winrm quickconfig\". ",
  denied: "Access is denied. ", login: "The user name or password is incorrect. "
};
/** Knock at the door of a machine. cred: somebody else's name and password. -> { sys, user } or { why, ms } */
function knock(c, name, cred = null, port = PORT) {
  const r = reach(c.sys, { to: name, port }); if (!r.ok || !r.sys || r.door && r.door.by !== undefined && !/winrm/i.test(r.door.by)) return { why: r.why === "refused" ? WHY.refused : WHY.silent, ms: r.why === "refused" ? 1500 : 6000 }; const sys = r.sys, user = cred ? str(cred.get("UserName")).split("\\").pop() : c.sh.user;
  if (c.sh.remote && sys !== c.sys && !cred) return { why: WHY.denied, ms: 400 };   // the second hop: the other machine does not hand your login on
  const l = logon(sys, user, cred ? unsecure(cred.get("Password")) : null, { type: 3, from: myIp(c.sys), proc: "-" }); if (!l.ok) return { why: cred ? WHY.login : WHY.denied, ms: 800 }; if (!["Administrators", "Remote Management Users"].some(g => inGroup(sys, user, g))) return { why: WHY.denied, ms: 400 }; return { sys, user: l.user.name };
}
const lost = (name, why, own) => new PSError(`${own ? "" : `[${name}] `}Connecting to remote server ${name} failed with the following error message : ${why}${HELP}`, { id: own ? "CreateRemoteRunspaceFailed" : why === WHY.denied ? "AccessDenied,PSSessionStateBroken" : "WinRMOperationTimeout,PSSessionStateBroken", cat: own ? "InvalidArgument" : "OpenError", target: name, ex: "System.Management.Automation.Remoting.PSRemotingTransportException" });
const report = (c, name, why) => { const e = lost(name, why); e.at = { cmd: "" }; c.fault(e); };
/** A PowerShell on another machine. The prompt shows the name as it was typed. */
function open(sys, con, user, name) {
  const home = sys.s.users[low(user)]?.home ?? `C:\\Users\\${user}`, docs = `${home}\\Documents`, sh = new Shell(sys, con, { user, elevated: inGroup(sys, user, "Administrators"), remote: name, ...(sys.fs.isDir(docs) ? { cwd: docs } : {}) }), q = spawn(sys, { name: "wsmprovhost", path: "C:\\Windows\\system32\\wsmprovhost.exe", cmd: "C:\\Windows\\system32\\wsmprovhost.exe -Embedding", user, si: 0, ws: 88 });
  sh.pid = q.pid; sh.boot = sys.s.boot; logEvent(sys, { log: "Microsoft-Windows-WinRM/Operational", src: "Microsoft-Windows-WinRM", eid: 91, level: 4, user: "NETWORK SERVICE", msg: "Creating WSMan shell on server with ResourceUri: http://schemas.microsoft.com/powershell/PowerShell.7" }); return sh;
}
const close = sh => { if (sh && sh.sys.s.boot === sh.boot) kill(sh.sys, sh.pid, { quiet: true, code: 0 }); };
/** Is the machine still there, and still the one from before its last restart? */
const whole = sh => !sh.sys.s.off && sh.sys.s.boot === sh.boot && sh.sys.s.procs.some(q => q.pid === sh.pid);

/* ---------- sessions that stay open ---------- */
const OPENED = enumType(RUNSPACE + "RunspaceState", { BeforeOpen: 0, Opening: 1, Opened: 2, Closed: 3, Closing: 4, Broken: 5 }), FREE = enumType(RUNSPACE + "RunspaceAvailability", { None: 0, Available: 1, AvailableForNestedCommand: 2, Busy: 3 }), KIND = enumType(RUNSPACE + "TargetMachineType", { RemoteMachine: 0, VirtualMachine: 1, Container: 2 });
class Far {
  constructor(sh, o) { const S = sh.scope.global; Object.assign(this, { id: S.nextFar = (S.nextFar ?? 0) + 1, key: guid(sh.sys), gone: false, ...o }); this.name ??= `Runspace${this.id}`; this.shells = new Map([[this.sh.sys.s, this.sh]]); }
  get state() { return this.gone ? "Closed" : whole(this.sh) ? "Opened" : "Broken"; }
  /** The shell over there. A copy of the island (when an answer is tried out) gets a copy of the shell. */
  on(c) {
    const sys = c.sys.on(this.sh.sys.s.host); let s = this.shells.get(sys?.s); if (!s) { s = new Shell(sys, c.run.con, { user: this.sh.user, elevated: this.sh.elevated, remote: this.host, cwd: this.sh.cwd, env: this.sh.env.copy() }); s.pid = this.sh.pid; s.boot = this.sh.boot; const G = s.scope = new Scope(null, "global"), O = this.sh.scope; G.aliases = new Map(O.aliases); G.vars = new Map([...O.vars].map(([k, v]) => [k, { ...v }])); G.funcs = new Map(O.funcs); if (this.shells.size > 40) this.shells = new Map([[this.sh.sys.s, this.sh]]); this.shells.set(sys.s, s); } s.con = c.run.con; return s;
  }
}
const F = f => o => f(o.far), SES = RUNSPACE + "PSSession";
defType(SES, {
  props: { State: [RUNSPACE + "RunspaceState", F(f => OPENED[f.state])], IdleTimeout: ["int", F(() => 7200000)], DisconnectedOn: ["System.Nullable`1[System.DateTime]", () => null], ExpiresOn: ["System.Nullable`1[System.DateTime]", () => null], ComputerType: [RUNSPACE + "TargetMachineType", () => KIND.RemoteMachine], ComputerName: ["string", F(f => f.host)], ContainerId: ["string", () => null], VMName: ["string", () => null], VMId: ["System.Nullable`1[System.Guid]", () => null], ConfigurationName: ["string", () => "PowerShell.7"], InstanceId: ["guid", F(f => f.key)], Id: ["int", F(f => f.id)], Name: ["string", F(f => f.name)], Availability: [RUNSPACE + "RunspaceAvailability", F(f => FREE[f.state === "Opened" ? "Available" : "None"])], Transport: ["string", () => "WSMan"] },
  str: o => `[PSSession]${o.far.name}`, view: { table: [{ label: "Id", width: 3, align: "right" }, { label: "Name", width: 15 }, { label: "Transport", width: 9 }, { label: "ComputerName", width: 15 }, { label: "ComputerType", width: 15 }, { label: "State", width: 13 }, { label: "ConfigurationName", width: 20 }, { label: "Availability", width: 13, align: "right" }] }
});
export const farObj = f => f.obj ??= Object.assign(make(SES, {}, { k: "session", id: f.id, host: f.sh.sys.s.host }), { far: f });
/** The open sessions of a window. */
export const sessionsOf = sh => sh.scope.global.fars ??= [];

/* ---------- running something over there ---------- */
/** One block on one machine. put(s, v, text): gets everything, in order. nap: how it waits. */
async function there(c, sh, sb, { host, key, using, args, input, show, put, nap }) {   // in the global scope over there: what a block sets in a session is still there for the next one
  const run = new Run(sh, { out: async v => { await put(1, stamp(wire(v), host, show, key), ""); }, streams: Object.fromEntries([2, 3, 4, 5, 6].map(n => [n, (v, text) => put(n, v, text)])), src: sb.ast.src ?? c.run.src, xray: false, deep: true, rec: c.run.rec, using, nap });
  try { await run.call(sb, { args, input, here: true, out: run.out }); } catch (e) { if (e instanceof PSError) { const r = errorRecord(e, e.at ?? {}); await put(2, r, errorText(r) + "\n"); } else if (e instanceof Reboot && e.sys && e.sys !== sh.sys.main) return; else if (!(e instanceof Exit || e instanceof Jump || e instanceof StopUpstream)) throw e; }
}
const show = async (c, { s, v, text }) => { if (s === 1) await c.out(v, { whole: true }); else if (s === 2 && v?.e) c.fault(v.e); else c.run.streams[s](v, text); };
/** The same block on all targets at once: whoever is ready first comes first, and the slowest one says how long it takes. */
async function fan(c, T, sb, o) {
  const using = carry(c.run, sb.ast), args = (o.args ?? []).map(x => wire(x)), input = o.input?.map(x => wire(x)), all = []; let left = T.length;
  for (const t of T) {
    const temp = t.far ? null : open(t.sys, c.run.con, t.user, t.host), sh = temp ?? t.far.on(c), key = t.far?.key ?? guid(c.sys), L = []; let ms = 250 + c.sys.rand(120); const one = left === 1 && !all.length;
    try { await there(c, sh, sb, { host: t.host, key, using, args, input, show: !o.hide, put: one ? (s, v, text) => show(c, { s, v, text }) : (s, v, text) => { L.push({ s, v, text, ms }); }, nap: one ? (t, x) => c.sleep(t, x) : async (t, x) => { if (t < 1e12) ms += t; else await c.sleep(t, x); } }); } finally { close(temp); } all.push({ L, ms }); left--; if (one) await c.sleep(ms);
  }
  let now = 0; for (const { L, ms } of all.sort((a, b) => a.ms - b.ms)) { if (all.length > 1 && ms > now) { await c.sleep(ms - now); now = ms; } for (const e of L) await show(c, e); }
}
/** Who is meant by -Session, -Id or -Name. */
const named = (c, { Id, Name, InstanceId, ComputerName }) => { const L = sessionsOf(c.sh), out = []; for (const n of Id ?? []) { const f = L.find(x => x.id === +n); if (f) out.push(f); else c.err(`The specified remote session with ID ${n} was not found.`, { id: "RemoteRunspaceNotAvailableForSpecifiedSessionId", cat: "ObjectNotFound", target: n }); } for (const n of Name ?? []) { const H = L.filter(x => wild(n).test(x.name)); if (H.length) out.push(...H); else if (!isWild(n)) c.err(`The specified Name ${n} was not found.`, { id: "RemoteRunspaceNotAvailableForSpecifiedName", cat: "ObjectNotFound", target: n }); } for (const g of InstanceId ?? []) out.push(...L.filter(x => x.key === low(str(g)))); for (const n of ComputerName ?? []) out.push(...L.filter(x => wild(str(n)).test(x.host))); return out; };
const broken = f => new PSError(f.state === "Closed" ? `The runspace state is not valid for this operation: the session ${f.name} is closed.` : `The remote session ${f.name} to ${f.host} is broken. The computer was restarted or cannot be reached any more. Make a new session.`, { id: "InvalidRunspaceState,PSSessionStateBroken", cat: "OpenError", target: f.host, ex: RUNSPACE + "InvalidRunspaceStateException" });

const LOGIN = { Credential: "object", ConfigurationName: "string", Port: "int" }, SHUT = ["UseSSL", "Authentication", "CertificateThumbprint", "SessionOption", "ApplicationName", "AllowRedirection", "ConnectionUri", "HostName", "UserName", "KeyFilePath", "SSHTransport", "SSHConnection", "Subsystem", "Options", "ContainerId", "VMId", "VMName", "RunAsAdministrator", "EnableNetworkAccess", "InDisconnectedSession"];
cmdlet("Invoke-Command", {
  alias: ["icm"], module: CORE, syn: "Runs commands on other machines, or a script block right here.", set: "InProcess",
  params: { ComputerName: "string[] 0 alias=Cn in=ComputerName,FilePathComputerName", Session: `${SES}[] 0 in=Session,FilePathRunspace`, ScriptBlock: "scriptblock 0 also=1 must alias=Command in=InProcess,ComputerName,Session", FilePath: "string must alias=PSPath in=FilePathComputerName,FilePathRunspace", ArgumentList: "object[] alias=Args", InputObject: "object pipe", ...LOGIN, AsJob: "switch in=ComputerName,Session,FilePathComputerName,FilePathRunspace", JobName: "string in=ComputerName,Session,FilePathComputerName,FilePathRunspace", HideComputerName: "switch alias=HCN in=ComputerName,Session,FilePathComputerName,FilePathRunspace", ThrottleLimit: "int", NoNewScope: "switch in=InProcess" },
  about: { ComputerName: "One machine or several, with commas. They all work at the same time.", Session: "Or sessions that are already open, from New-PSSession.", ScriptBlock: "What to do over there, in braces. Your own variables need `$using:` in front of their name.", FilePath: "Or a script from this machine. It runs over there.", ArgumentList: "Values for param() or `$args` in the block.", AsJob: "Do it in the background and give me a job.", HideComputerName: "Do not show where each result comes from." },
  ex: [["Invoke-Command -ComputerName LIGHT-01 -ScriptBlock { Get-Date }", "The clock of the other machine."], ["Invoke-Command -ComputerName REEF-01, LIGHT-01 { hostname }", "Both answer, whoever is faster comes first."]], real: SHUT, begin(c) { c.my.in = []; }, process(c) { if (c.piped && c.p.InputObject !== undefined) c.my.in.push(c.p.InputObject); },
  async end(c) {
    const P = c.p; let sb = P.ScriptBlock, text = sb?.text; if (P.FilePath !== undefined) { const f = fileBlock(c, P.FilePath); sb = f.sb; text = c.sys.fs.read(f.path); } const args = P.ArgumentList ?? [], input = c.piped ? c.my.in : P.InputObject !== undefined ? [P.InputObject].flat() : undefined;
    if (!P.ComputerName && !P.Session) { await c.call(sb, { args, input, fn: !P.NoNewScope, out: v => c.out(v, { whole: true }) }); return; }
    if (!P.Session && c.sh.elevated === false && P.ComputerName.some(n => /^(localhost|\.)$/i.test(n))) c.fail(lost("localhost", WHY.denied)); const cred = P.Credential === undefined ? null : await askCredential(c, P.Credential), T = [];
    for (const f of P.Session ?? []) { const x = f?.far; if (x && x.state !== "Opened") { const e = broken(x); e.at = { cmd: "" }; c.fault(e); continue; } if (x) T.push({ far: x, host: x.host, sys: x.sh.sys }); } if (P.AsJob) {
      const using = carry(c.run, sb.ast), A = args.map(x => wire(x)), hosts = [...T, ...(P.ComputerName ?? []).map(host => ({ host, ...knock(c, host, cred, P.Port) }))].map(t => ({ host: t.host, sys: t.sys, body: async task => { if (t.why) { await task.nap(t.ms); const e = lost(t.host, t.why); e.at = { cmd: "" }; throw e; } const sh = t.far ? t.far.on(c) : open(t.sys, task.con, t.user, t.host); sh.con = task.con; const r = newRun(task, { user: sh.user, using, src: sb.ast.src }); r.sh = sh; r.scope = sh.scope; try { await r.call(sb, { args: A, here: true, out: r.out }); } finally { if (!t.far) close(sh); } } })), job = remoteJob(c.run, hosts, { name: P.JobName, text }); job.hide = !!P.HideComputerName; await c.out(jobObj(job)); return;
    }
    let slow = 0; const bad = []; for (const n of P.ComputerName ?? []) { const host = str(n), k = knock(c, host, cred, P.Port); if (k.sys) T.push({ host, sys: k.sys, user: k.user }); else { bad.push([host, k.why]); slow = Math.max(slow, k.ms); } }
    if (T.length) await fan(c, T, sb, { args, input, hide: P.HideComputerName }); if (bad.length) { await c.sleep(slow); for (const [h, w] of bad) report(c, h, w); }
  }
});

/* ---------- going there ---------- */
const enter = (c, sh) => { c.run.con.stack.push(sh); };
cmdlet("Enter-PSSession", {
  alias: ["etsn"], module: CORE, syn: "Opens a prompt on another machine.", set: "ComputerName", params: { ComputerName: "string 0 must prop alias=Cn in=ComputerName", Session: `${SES} 0 pipe prop in=Session`, Id: "int 0 prop in=Id", Name: "string prop in=Name", ...LOGIN }, real: SHUT, about: { ComputerName: "The machine you want to work on.", Session: "Or a session that is already open.", Credential: "Go as somebody else." }, ex: [["Enter-PSSession LIGHT-01", "The prompt now starts with [LIGHT-01]. `exit` brings you back."]],
  async process(c) {
    const P = c.p; if (c.sh.remote) c.fail("You are currently in a Windows PowerShell PSSession and cannot use the Enter-PSSession cmdlet to enter another PSSession.", { id: "RemoteHostDoesNotSupportPushRunspace", cat: "InvalidArgument", target: P.ComputerName ?? null, ex: "System.ArgumentException" });
    let far = P.Session?.far ?? null; if (P.Id !== undefined || P.Name !== undefined) { [far] = named(c, { Id: P.Id !== undefined ? [P.Id] : null, Name: P.Name !== undefined ? [P.Name] : null }); if (!far) return; } if (far) { if (far.state !== "Opened") c.fail(broken(far)); enter(c, far.on(c)); return; }
    const host = str(P.ComputerName), k = knock(c, host, P.Credential === undefined ? null : await askCredential(c, P.Credential), P.Port); if (!k.sys) { await c.sleep(k.ms); c.fail(lost(host, k.why, true)); } await c.sleep(400); const sh = open(k.sys, c.run.con, k.user, host); sh.temp = true; enter(c, sh);
  }
});
cmdlet("Exit-PSSession", { alias: ["exsn"], module: CORE, syn: "Leaves the other machine and brings you back.", ex: [["Exit-PSSession", "The same as `exit`."]], process(c) { if (c.sh.remote) throw new Exit(0); } });
cmdlet("New-PSSession", {
  alias: ["nsn"], module: CORE, syn: "Opens a session on another machine and keeps it open.", set: "ComputerName", params: { ComputerName: "string[] 0 prop alias=Cn", Name: "string[]", ThrottleLimit: "int", ...LOGIN }, real: ["Session", ...SHUT], about: { ComputerName: "One machine or several.", Name: "A name for the session." }, ex: [["$s = New-PSSession LIGHT-01", "Keep it in a variable. Whatever you set in this session is still there the next time."]],
  async process(c) {
    const P = c.p, cred = P.Credential === undefined ? null : await askCredential(c, P.Credential), H = P.ComputerName ?? ["localhost"]; if (c.sh.elevated === false && H.some(n => /^(localhost|\.)$/i.test(str(n)))) c.fail(lost("localhost", WHY.denied));
    for (const [i, n] of H.entries()) { const host = str(n), k = knock(c, host, cred, P.Port); if (!k.sys) { await c.sleep(k.ms); report(c, host, k.why); continue; } await c.sleep(300); const f = new Far(c.sh, { host, sh: open(k.sys, c.run.con, k.user, host), ...(P.Name?.[i] ? { name: P.Name[i] } : {}) }); sessionsOf(c.sh).push(f); await c.out(farObj(f)); }
  }
});
cmdlet("Get-PSSession", { alias: ["gsn"], module: CORE, syn: "Shows the open sessions.", set: "Name", params: { ComputerName: "string[] 0 prop alias=Cn in=ComputerName", Name: "string[] prop in=Name", Id: "int[] 0 prop in=Id", InstanceId: "guid[] in=InstanceId", State: "string" }, real: SHUT, about: { ComputerName: "Only sessions on these machines." }, ex: [["Get-PSSession", "All sessions of this window."]], async process(c) { const any = ["ComputerName", "Name", "Id", "InstanceId"].some(k => c.has(k)); for (const f of any ? named(c, c.p) : sessionsOf(c.sh)) if (!c.p.State || low(c.p.State) === low(f.state)) await c.out(farObj(f)); } });
cmdlet("Remove-PSSession", { alias: ["rsn"], module: CORE, syn: "Closes sessions.", set: "Id", risky: true, params: { Session: `${SES}[] 0 must pipe prop in=Session`, Id: "int[] 0 must prop in=Id", Name: "string[] must prop in=Name", InstanceId: "guid[] must in=InstanceId", ComputerName: "string[] must prop alias=Cn in=ComputerName" }, real: ["ContainerId", "VMId", "VMName"], about: { Session: "The sessions, from a variable or from the pipeline." }, ex: [["Get-PSSession | Remove-PSSession", "Closes all of them."]], async process(c) { for (const f of [...(c.p.Session ?? []).map(o => o?.far).filter(Boolean), ...named(c, c.p)]) if (await c.should(f.name, "Remove-PSSession")) { close(f.sh); f.gone = true; const S = c.sh.scope.global; S.fars = sessionsOf(c.sh).filter(x => x !== f); } } });

/* ---------- is the door open? ---------- */
defType("Microsoft.WSMan.Management.WsManIdentity", { view: { list: ["wsmid", "ProtocolVersion", "ProductVendor", "ProductVersion"], prefer: "list" } });
cmdlet("Test-WSMan", {
  module: "Microsoft.WSMan.Management", syn: "Asks a machine whether it takes remote commands.", params: { ComputerName: "string 0 pipe alias=cn", ...LOGIN }, real: ["Authentication", "UseSSL", "CertificateThumbprint", "ApplicationName"], about: { ComputerName: "Which machine. Leave it out for this one." }, ex: [["Test-WSMan LIGHT-01", "Four lines mean yes. An error message means no."]],
  async process(c) { const host = c.p.ComputerName ? str(c.p.ComputerName) : "localhost", r = reach(c.sys, { to: host, port: PORT }); await c.sleep(200); if (!r.ok || !r.sys) { const w = r.why === "refused" ? WHY.refused : WHY.silent; c.err(`<f:WSManFault xmlns:f="http://schemas.microsoft.com/wbem/wsman/1/wsmanfault" Code="${r.why === "refused" ? 2150858770 : 2150859046}" Machine="${c.sys.s.host}"><f:Message>${w.trim()}</f:Message></f:WSManFault>`, { id: "WsManError", cat: "InvalidOperation", target: host, ex: "System.InvalidOperationException" }); return; } await c.out(make("Microsoft.WSMan.Management.WsManIdentity", { wsmid: "http://schemas.dmtf.org/wbem/wsman/identity/1/wsmanidentity.xsd", ProtocolVersion: "http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd", ProductVendor: "Microsoft Corporation", ProductVersion: "OS: 0.0.0 SP: 0.0 Stack: 3.0" })); }
});
const low5 = c => { if (c.sh.elevated === false) c.fail(`Access is denied. To run this cmdlet, start PowerShell with the "Run as administrator" option.`, { id: "AccessDenied", cat: "PermissionDenied", ex: "System.InvalidOperationException" }); }, rules = sys => sys.s.fw.rules.filter(r => /Windows Remote Management/i.test(r.group ?? "") || /^Windows Remote Management/i.test(r.display));
cmdlet("Enable-PSRemoting", {
  module: CORE, syn: "Opens this machine for remote commands: starts WinRM and opens the firewall for it.", risky: true, params: { Force: "switch", SkipNetworkProfileCheck: "switch" }, about: { Force: "Do not ask." }, ex: [["Enable-PSRemoting -Force", "On a Windows Server this is on from the beginning."]],
  async process(c) { low5(c); if (!await c.should(c.sys.s.host, "Enable-PSRemoting")) return; const s = svcOf(c.sys, "WinRM"); if (s) { s.start = "Automatic"; if (s.state !== "Running") startSvc(c.sys, "WinRM"); } for (const r of rules(c.sys)) r.on = true; await c.sleep(1500); c.warn("PowerShell remoting has been enabled only for PowerShell 6+ configurations and does not affect Windows PowerShell remoting configurations. Run this cmdlet in Windows PowerShell to affect all PowerShell remoting configurations."); }
});
