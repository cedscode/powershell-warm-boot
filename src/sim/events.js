/** The event logs. Whatever really happens on the machine leaves a line in here, and Get-WinEvent reads it. */
import { defType, isNum, make, str } from "./core/objects.js";
import { principal, sidObj } from "./accounts.js";

export const SCM = "Service Control Manager", AUDIT = "Microsoft-Windows-Security-Auditing";
export const LEVEL = { 0: "Information", 1: "Critical", 2: "Error", 3: "Warning", 4: "Information", 5: "Verbose" };
const NUM = { critical: 1, error: 2, warning: 3, information: 4, info: 4, verbose: 5, audit: 0, "audit success": 0, "audit failure": 0 };
const OPS = "Microsoft-Windows-", file = n => `%SystemRoot%\\System32\\Winevt\\Logs\\${n.replace(/\//g, "%4")}.evtx`;
/** The logs of this server. c: a classic one, comes first in lists. mb: how large it may get. */
export const LOGS = {
  "Windows PowerShell": { c: true, mb: 15 }, System: { c: true, mb: 20 }, Security: { c: true, mb: 128 }, "Key Management Service": { c: true, mb: 20 }, "Internet Explorer": { c: true, mb: 0.5 }, HardwareEvents: { c: true, mb: 20 }, Application: { c: true, mb: 20 },
  ForwardedEvents: { mb: 20, off: true }, [`${OPS}Backup`]: { mb: 1 }, [`${OPS}Dhcp-Client/Admin`]: { mb: 1 }, [`${OPS}DNS-Client/Operational`]: { mb: 1, off: true }, [`${OPS}GroupPolicy/Operational`]: { mb: 4 }, [`${OPS}NetworkProfile/Operational`]: { mb: 1 }, [`${OPS}PowerShell/Operational`]: { mb: 15 }, [`${OPS}SmbClient/Connectivity`]: { mb: 8 }, [`${OPS}SMBServer/Operational`]: { mb: 8 },
  [`${OPS}TaskScheduler/Operational`]: { mb: 10 }, [`${OPS}TerminalServices-LocalSessionManager/Operational`]: { mb: 1 }, [`${OPS}Time-Service/Operational`]: { mb: 1 }, [`${OPS}Windows Defender/Operational`]: { mb: 16 }, [`${OPS}Windows Firewall With Advanced Security/Firewall`]: { mb: 1 }, [`${OPS}WindowsUpdateClient/Operational`]: { mb: 1 }, [`${OPS}WinRM/Operational`]: { mb: 1 }, [`${OPS}WMI-Activity/Operational`]: { mb: 1 },
  "PowerShellCore/Operational": { mb: 15 }, Setup: { mb: 1 }
};
/** Where a source writes when nobody says it. */
const HOMES = [[/^(Service Control Manager|EventLog|User32|Microsoft-Windows-(Kernel|DNS-Client|Time-Service|DistributedCOM|WindowsUpdateClient|NDIS|Ntfs|WHEA|Winlogon|UserModePowerService|HttpService|FilterManager|DHCP)|Tcpip|disk|Ntfs|volsnap|e1i|b06)/i, "System"], [/Security-Auditing|^Microsoft-Windows-Eventlog$/i, "Security"]];
const TASK = { 4608: [12288, "Security State Change"], 4616: [12288, "Security State Change"], 4624: [12544, "Logon"], 4625: [12544, "Logon"], 4634: [12545, "Logoff"], 4647: [12545, "Logoff"], 4648: [12544, "Logon"], 4672: [12548, "Special Logon"], 4688: [13312, "Process Creation"], 1102: [104, "Log clear"], 4731: [13826, "Security Group Management"], 4732: [13826, "Security Group Management"], 4733: [13826, "Security Group Management"], 4734: [13826, "Security Group Management"], 4735: [13826, "Security Group Management"], 4798: [13824, "User Account Management"], 4799: [13826, "Security Group Management"] };
const GUID = { [SCM]: "555908d1-a6d7-4695-8e1e-26931d2012f4", [AUDIT]: "54849625-5478-4994-a5ba-3e3b0328c30d", "Microsoft-Windows-Kernel-General": "a68ca8b7-004f-d7b6-a698-07e2de0f1f5d", "Microsoft-Windows-Kernel-Power": "331c3b3a-2005-44c2-ac5e-77220c37d6b4", User32: "b0aa8734-56f7-41cc-b2f4-de228e98b946", "Microsoft-Windows-DistributedCOM": "1b562e86-b7aa-4131-badc-b6f3a001407e", "Microsoft-Windows-DNS-Client": "1c95126e-7eea-49a9-a3fe-a378b03ddb4d", "Microsoft-Windows-WindowsUpdateClient": "945a8954-c147-4acd-923f-40c45405a658", "Microsoft-Windows-Time-Service": "06edcfeb-0fd1-4e53-acca-a6f8bbf81bcb" };

/** The real name of a log on this machine, or null. */
export const logName = (sys, name) => { const n = String(name).toLowerCase(); return Object.keys(LOGS).find(k => k.toLowerCase() === n) ?? Object.keys(sys.s.events ?? {}).find(k => k.toLowerCase() === n) ?? null; };
export const logNames = sys => [...new Set([...Object.keys(LOGS), ...Object.keys(sys.s.events ?? {})])];
export const entries = (sys, log) => sys.s.events?.[log] ?? [];

/**
 * Write an event. { log, src, eid, level, msg, data, user, pid, kw, t }
 * log: without it the source decides (Application for programs). level: 1 to 5, or "Error", "Warning", "Information". In Security: ok false for a failure audit.
 * data: what Get-WinEvent shows as Properties. t: another time than now; the event is put in the right place.
 */
export function logEvent(sys, o) {
  const s = sys.s, src = o.src ?? "Application", want = o.log ?? HOMES.find(([re]) => re.test(src))?.[1] ?? "Application", log = logName(sys, want) ?? want, L = (s.events[log] ??= []), t = +(o.t ?? sys.now);
  if (o.t === undefined && s.svc?.eventlog && s.svc.eventlog.state === "Stopped" && !o.force) return null;            // nobody is there to write it down
  const level = typeof o.level === "string" ? NUM[o.level.toLowerCase()] ?? 4 : o.level ?? (log === "Security" ? 0 : 4), kw = o.kw ?? (log === "Security" ? `Audit ${o.ok === false || /failure/i.test(String(o.level)) ? "Failure" : "Success"}` : LOGS[log]?.c && !/^Microsoft-Windows-/.test(src) ? "Classic" : "");
  let at = L.length; while (at > 0 && L[at - 1].t > t) at--; const id = at ? L[at - 1].id + 1 : L[0]?.id ?? s.nextEvent?.[log] ?? 1; for (let i = at; i < L.length; i++) L[i].id++;
  const e = { id, log, t, src, eid: +(o.eid ?? 1000), level, msg: String(o.msg ?? ""), data: (o.data ?? []).map(x => isNum(x) ? +x : String(x ?? "")), user: o.user ?? null, pid: o.pid ?? null, kw }; L.splice(at, 0, e); if (L.length > 5000) L.splice(0, L.length - 5000); return e;
}

/* ---------- as objects ---------- */
const EV = "System.Diagnostics.Eventing.Reader.EventLogRecord", R = "System.Diagnostics.Eventing.Reader.";
const esc = s => str(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const iso = t => new Date(t - 8 * 36e5).toISOString().replace("Z", "0000Z");
function xml(o) {
  const g = n => str(o.get(n)), data = (o.get("Properties") ?? []).map(p => `<Data>${esc(p.get("Value"))}</Data>`).join("");
  return `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='${esc(g("ProviderName"))}'/><EventID>${g("Id")}</EventID><Version>${g("Version")}</Version><Level>${g("Level")}</Level><Task>${g("Task")}</Task><Opcode>0</Opcode><Keywords>0x${o.kw ?? "80000000000000"}</Keywords><TimeCreated SystemTime='${iso(+o.get("TimeCreated"))}'/><EventRecordID>${g("RecordId")}</EventRecordID><Correlation/><Execution ProcessID='${g("ProcessId") || 0}' ThreadID='${g("ThreadId") || 0}'/><Channel>${esc(g("LogName"))}</Channel><Computer>${esc(g("MachineName"))}</Computer><Security/></System><EventData>${data}</EventData></Event>`;
}
defType(R + "EventProperty", { props: { Value: "System.Object" } });
defType(R + "EventBookmark", {});
defType(EV, {
  base: [R + "EventRecord", "System.Object"], list: ["TimeCreated", "ProviderName", "Id", "Message"],
  props: { Id: "int", Version: "System.Nullable[byte]", Qualifiers: "System.Nullable[int]", Level: "System.Nullable[byte]", Task: "System.Nullable[int]", Opcode: "System.Nullable[int16]", Keywords: "System.Nullable[long]", RecordId: "System.Nullable[long]", ProviderName: "string", ProviderId: "System.Nullable[guid]", LogName: "string", ProcessId: "System.Nullable[int]", ThreadId: "System.Nullable[int]", MachineName: "string", UserId: "System.Security.Principal.SecurityIdentifier", TimeCreated: "System.Nullable[datetime]", ActivityId: "System.Nullable[guid]", RelatedActivityId: "System.Nullable[guid]", ContainerLog: "string", MatchedQueryIds: "System.Collections.Generic.IEnumerable[int]", Bookmark: R + "EventBookmark", LevelDisplayName: "string", OpcodeDisplayName: "string", TaskDisplayName: "string", KeywordsDisplayNames: "System.Collections.Generic.IEnumerable[string]", Properties: `System.Collections.Generic.IList[${R}EventProperty]` },
  methods: { Dispose: ["void Dispose(), void IDisposable.Dispose()", () => undefined], FormatDescription: ["string FormatDescription(), string FormatDescription(System.Collections.Generic.IEnumerable[System.Object] values)", o => o.get("Message")], ToXml: ["string ToXml()", xml] },
  view: { group: o => `   ProviderName: ${str(o.get("ProviderName"))}`, table: [{ label: "TimeCreated", width: 26, align: "left" }, { label: "Id", width: 8, align: "right" }, { label: "LevelDisplayName", width: 16 }, { label: "Message" }], prefer: "table" }
});
/** One entry of a log as Get-WinEvent hands it out. */
export function eventObj(sys, e) {
  const audit = e.log === "Security", [task, name] = TASK[e.eid] ?? (audit ? [13824, "User Account Management"] : [0, ""]), fail = /Failure/.test(e.kw), who = e.user ? principal(sys, e.user) : null;
  const o = make(EV, {
    Message: e.msg, Id: e.eid, Version: 0, Qualifiers: audit ? null : e.src === SCM ? 16384 : 0, Level: e.level, Task: task, Opcode: 0, Keywords: audit ? fail ? "-9218868437227405312" : "-9214364837600034816" : e.kw === "Classic" ? "36028797018963968" : "-9223372036854775808", RecordId: e.id, ProviderName: e.src, ProviderId: GUID[e.src] ? make("System.Guid", { Guid: GUID[e.src] }) : null, LogName: e.log, ProcessId: e.pid ?? (audit ? 0 : null), ThreadId: e.pid ? e.pid + 340 : null, MachineName: sys.s.host,
    UserId: who?.sid ? sidObj(who.sid) : null, TimeCreated: new Date(e.t), ActivityId: null, RelatedActivityId: null, ContainerLog: e.log, MatchedQueryIds: [], Bookmark: make(R + "EventBookmark", {}), LevelDisplayName: LEVEL[e.level] ?? "Information", OpcodeDisplayName: audit ? "Info" : null, TaskDisplayName: name || null, KeywordsDisplayNames: e.kw ? [e.kw] : [], Properties: (e.data ?? []).map(Value => make(R + "EventProperty", { Value }))
  }, { k: "event", id: e.id, log: e.log }); o.m.get("message").kind = "NoteProperty"; o.kw = audit ? fail ? "8010000000000000" : "8020000000000000" : "80000000000000"; return o;
}

const CFG = R + "EventLogConfiguration";
defType(CFG, {
  list: ["LogName", "MaximumSizeInBytes", "RecordCount", "LogMode"],
  props: { LogName: "string", LogType: R + "EventLogType", LogIsolation: R + "EventLogIsolation", IsEnabled: "bool", IsClassicLog: "bool", SecurityDescriptor: "string", LogFilePath: "string", MaximumSizeInBytes: "long", LogMode: R + "EventLogMode", OwningProviderName: "string", ProviderNames: "System.Collections.Generic.IEnumerable[string]" },
  view: { table: [{ label: "LogMode", width: 9 }, { label: "MaximumSizeInBytes", width: 18, align: "right" }, { label: "RecordCount", width: 11, align: "right" }, { label: "LogName" }], prefer: "table" }
});
export function logObj(sys, name) {
  const d = LOGS[name] ?? { mb: 1 }, L = entries(sys, name), size = Math.max(69632, 69632 + Math.ceil(L.length / 70) * 65536);
  return make(CFG, { FileSize: size, IsLogFull: false, LastAccessTime: L.length ? new Date(L[L.length - 1].t) : null, LastWriteTime: L.length ? new Date(L[L.length - 1].t) : null, OldestRecordNumber: L[0]?.id ?? null, RecordCount: L.length, LogName: name, LogType: d.c || /Admin$|^Setup$/.test(name) ? "Administrative" : "Operational", LogIsolation: name === "Security" ? "Custom" : d.c ? "Application" : "System", IsEnabled: !d.off, IsClassicLog: !!d.c, SecurityDescriptor: "O:BAG:SYD:(A;;0xf0007;;;SY)(A;;0x7;;;BA)(A;;0x1;;;S-1-5-32-573)", LogFilePath: file(name), MaximumSizeInBytes: Math.round(d.mb * 1048576), LogMode: "Circular", OwningProviderName: null, ProviderNames: [...new Set(L.map(e => e.src))].sort() }, { k: "log", id: name });
}
const PROV = R + "ProviderMetadata"; defType(PROV, { list: ["Name", "LogLinks", "Opcodes", "Tasks"], props: { Name: "string", Id: "guid", LogLinks: `System.Collections.Generic.IList[${R}EventLogLink]` }, view: { list: ["Name", "LogLinks", "Opcodes", "Tasks"], prefer: "list" } });
/** Every source that has written something here: name -> logs. */
export function providers(sys) { const M = new Map([[SCM, new Set(["System"])], ["EventLog", new Set(["System"])], ["User32", new Set(["System"])], [AUDIT, new Set(["Security"])], ["Application Error", new Set(["Application"])], ["MsiInstaller", new Set(["Application"])], ["Microsoft-Windows-PowerShell", new Set(["Microsoft-Windows-PowerShell/Operational"])], ["PowerShellCore", new Set(["PowerShellCore/Operational"])]]); for (const [log, L] of Object.entries(sys.s.events ?? {})) for (const e of L) (M.get(e.src) ?? M.set(e.src, new Set()).get(e.src)).add(log); for (const v of Object.values(sys.s.svc ?? {})) if (v.app && !M.has(v.name)) M.set(v.name, new Set(["Application"])); return M; }
export const providerObj = (name, logs) => make(PROV, { Name: name, Id: GUID[name] ? make("System.Guid", { Guid: GUID[name] }) : null, MessageFilePath: null, HelpLink: null, DisplayName: name, LogLinks: [...logs], Levels: [], Opcodes: [], Keywords: [], Tasks: [], Events: [] }, { k: "provider", id: name });
