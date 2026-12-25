/** Errors as PowerShell knows them, and the few exceptions that steer the machine itself. */
import { PSObj, defType, getProp, isNum, str, typeNames } from "./objects.js";

/** Ctrl+C */
export class Interrupt extends Error { constructor() { super("interrupt"); } }
/** The machine restarts or stops: throw new Reboot("restart" | "stop" | "crash"). The session does the rest. */
export class Reboot extends Error { constructor(kind = "restart", why = "") { super("reboot"); this.kind = kind; this.why = why; } }
/** exit n */
export class Exit extends Error { constructor(code) { super("exit"); this.code = code; } }
/** break, continue, return: they travel up until somebody takes them. */
export class Jump { constructor(kind, label = null) { this.kind = kind; this.label = label; } }
/** Select-Object -First has enough. who: the running command that said so. */
export class StopUpstream { constructor(who) { this.who = who; } }

const RT = "System.Management.Automation.RuntimeException", SYS = ["System.SystemException", "System.Exception", "System.Object"], IO = ["System.IO.IOException", ...SYS], ARG = ["System.ArgumentException", ...SYS], PSRT = [RT, ...SYS], SESSION = ["System.Management.Automation.SessionStateException", ...PSRT];
/** What an exception is a kind of, so that `catch [System.IO.IOException]` also takes a FileNotFoundException. */
const BASES = {
  "System.Exception": ["System.Object"], "System.SystemException": SYS.slice(1), [RT]: SYS, "System.IO.IOException": SYS, "System.IO.FileNotFoundException": IO, "System.IO.DirectoryNotFoundException": IO, "System.IO.PathTooLongException": IO, "System.IO.FileLoadException": IO, "System.UnauthorizedAccessException": SYS, "System.ArgumentException": SYS,
  "System.ArgumentNullException": ARG, "System.ArgumentOutOfRangeException": ARG, "System.FormatException": SYS, "System.InvalidOperationException": SYS, "System.NotSupportedException": SYS, "System.ArithmeticException": SYS, "System.DivideByZeroException": ["System.ArithmeticException", ...SYS], "System.OverflowException": ["System.ArithmeticException", ...SYS], "System.InvalidCastException": SYS,
  "System.Management.Automation.ItemNotFoundException": SESSION, "System.Management.Automation.DriveNotFoundException": SESSION, "System.Management.Automation.SessionStateException": PSRT, "System.Management.Automation.CommandNotFoundException": PSRT, "System.Management.Automation.ParameterBindingException": PSRT, "System.Management.Automation.ParseException": PSRT, "System.Management.Automation.PSSecurityException": PSRT,
  "System.Management.Automation.MethodInvocationException": ["System.Management.Automation.MethodException", "System.Management.Automation.ExtendedTypeSystemException", ...PSRT], "System.Management.Automation.PSInvalidCastException": ["System.InvalidCastException", ...SYS], "System.Management.Automation.ActionPreferenceStopException": PSRT, "Microsoft.PowerShell.Commands.WriteErrorException": SYS, "Microsoft.PowerShell.Commands.HttpResponseException": ["System.Net.Http.HttpRequestException", "System.Exception", "System.Object"],
  "System.Net.Http.HttpRequestException": ["System.Exception", "System.Object"], "Microsoft.PowerShell.Commands.ProcessCommandException": SYS, "Microsoft.PowerShell.Commands.ServiceCommandException": SYS, "System.Management.Automation.Remoting.PSRemotingTransportException": ["System.Management.Automation.RuntimeException", ...SYS], "System.Text.Json.JsonException": ["System.Exception", "System.Object"]
};

/** An error on its way. Thrown it ends a statement, and a try block can catch it. */
export class PSError extends Error {
  /** id: FullyQualifiedErrorId. cat: category. by: the command that says it, when it is not the one that runs. target: the object it is about. ex: type of the .NET exception. inner: another PSError. final: also ends the script (throw, -ErrorAction Stop). */
  constructor(message, { id = "RuntimeException", cat = "NotSpecified", target = null, ex = RT, inner = null, final = false, record = null, thrown = false, by = null } = {}) { super(message); Object.assign(this, { id, cat, target, ex, inner, final, record, thrown }); if (by) this.at = { cmd: by }; }
}
export const isError = v => v instanceof PSObj && v.types[0] === ERR;
export const ERR = "System.Management.Automation.ErrorRecord";

function exception(e) {
  const o = new PSObj([e.ex, ...(BASES[e.ex] ?? SYS)], { Message: e.message, InnerException: e.inner ? exception(e.inner) : null, HResult: -2146233087, Source: "System.Management.Automation", StackTrace: null }); if (e.extra) for (const [k, v] of Object.entries(e.extra)) o.add(k, v, "Property"); return o;
}
/**
 * The object in $Error and in $_ of a catch block.
 * at: { cmd: name of the command, line: number, text: the line of the script, col: where in it, len, file }
 */
export function errorRecord(e, at = {}) {
  if (e.record) return e.record; const ex = exception(e), cmd = at.cmd ?? "", target = e.target;
  const info = new PSObj(["System.Management.Automation.ErrorCategoryInfo", "System.Object"], { Category: e.cat, Activity: /CommandNotFound/.test(e.ex) ? "" : cmd, Reason: e.ex.split(".").pop(), TargetName: target === null ? "" : str(target), TargetType: target === null ? "" : (typeNames(target)[0] ?? "").split(".").pop() });
  const inv = new PSObj(["System.Management.Automation.InvocationInfo", "System.Object"], { MyCommand: cmd || null, ScriptLineNumber: at.line ?? 1, OffsetInLine: (at.col ?? 0) + 1, ScriptName: at.file ?? "", Line: at.text ?? "", PositionMessage: at.text ? `At ${at.file ? `${at.file}:${at.line}` : `line:${at.line ?? 1}`} char:${(at.col ?? 0) + 1}\n+ ${at.text}\n+ ${" ".repeat(at.col ?? 0)}${"~".repeat(Math.max(1, at.len ?? 1))}` : "", InvocationName: cmd });
  const r = new PSObj([ERR, "System.Object"], { Exception: ex, TargetObject: target, CategoryInfo: info, FullyQualifiedErrorId: cmd && e.id && !e.id.includes(",") && !e.thrown && /-/.test(cmd) && !/WriteErrorException$/.test(e.id) ? `${e.id},Microsoft.PowerShell.Commands.${cmd.replace("-", "")}Command` : e.id, ErrorDetails: e.details ? new PSObj(["System.Management.Automation.ErrorDetails", "System.Object"], { Message: e.details, RecommendedAction: "" }) : null, InvocationInfo: inv, ScriptStackTrace: `at <ScriptBlock>, ${at.file || "<No file>"}: line ${at.line ?? 1}` });
  r.at = at; r.e = e; e.record = r; return r;
}
defType("System.Management.Automation.ErrorCategoryInfo", { str: o => `${o.get("Category")}: (${o.get("TargetName")}:${o.get("TargetType")}) [${o.get("Activity")}], ${o.get("Reason")}` });
defType(ERR, { str: o => getProp(o.get("ErrorDetails") ?? o.get("Exception"), "Message") });
for (const t of Object.keys(BASES)) defType(t, { base: BASES[t], str: o => `${o.types[0]}: ${o.get("Message")}`, methods: { GetType: ["type GetType()"] }, statics: Object.fromEntries(["new", "from"].map(n => [n, [`${t} new()\n${t} new(string message)\n${t} new(string message, System.Exception innerException)`, a => exception(new PSError(a.length && a[0] !== null ? str(a[0]) : `Exception of type '${t}' was thrown.`, { ex: t, ...(isError(a[1]) || !(a[1] instanceof PSObj) ? {} : { inner: new PSError(str(a[1].get("Message")), { ex: a[1].types[0] }) }) }))]])) });

const R = "\x1b[31;1m", A = "\x1b[36;1m", Z = "\x1b[0m";
/** The way PowerShell 7 prints an error: one line at the prompt, and with the place when it happened in a script. */
export function errorText(r) {
  const e = r.e ?? {}, at = r.at ?? {}, more = r.get("ErrorDetails"), msg = str(getProp(more ?? r.get("Exception"), "Message")), cat = getProp(r.get("CategoryInfo"), "Category"), parse = cat === "ParserError";
  const who = e.thrown ? "Exception" : at.cmd || (cat && cat !== "NotSpecified" ? cat : (e.ex ?? "").split(".").pop() || "Error");
  if (!parse && !at.file && !(at.line > 1)) return `${R}${who}: ${msg}${Z}`;
  const n = String(at.line ?? 1), pad = " ".repeat(Math.max(0, 4 - n.length)), text = (at.text ?? "").replace(/\t/g, " "), a = at.col ?? 0, b = Math.max(1, Math.min(at.len ?? 1, Math.max(1, text.length - a)));
  return `${R}${who}: ${Z}${at.file ? `${at.file}:${n}` : ""}\n${A}Line |${Z}\n${A}${pad}${n} | ${Z}${text.slice(0, a)}${A}${text.slice(a, a + b)}${Z}${text.slice(a + b)}\n${A}     | ${R}${" ".repeat(a)}${"~".repeat(b)}${Z}\n${A}     | ${R}${msg.replace(/\s*\n\s*/g, " ")}${Z}`;
}
/** Where in a source text an offset is: { line, col, text }. */
export function place(src, i) { const up = src.lastIndexOf("\n", Math.max(0, i - 1)) + 1, end = src.indexOf("\n", i); return { line: src.slice(0, i).split("\n").length, col: Math.max(0, i - up), text: src.slice(up, end < 0 ? undefined : end) }; }

/* ---------- errors that many commands share ---------- */
export const noPath = (path, id = "PathNotFound") => new PSError(`Cannot find path '${path}' because it does not exist.`, { id, cat: "ObjectNotFound", target: path, ex: "System.Management.Automation.ItemNotFoundException" });
export const denied = path => new PSError(`Access to the path '${path}' is denied.`, { id: "UnauthorizedAccess", cat: "PermissionDenied", target: path, ex: "System.UnauthorizedAccessException" });
export const badNumber = (v, type) => new PSError(`Cannot convert value "${str(v)}" to type "${type}". Error: "${isNum(v) ? `Value was either too large or too small for an ${type.split(".").pop()}.` : `The input string '${str(v)}' was not in a correct format.`}"`, { id: isNum(v) ? "ConvertToFinalInvalidCastException" : `InvalidCastFromStringTo${/Double|Single/.test(type) ? "DoubleOrSingle" : /Decimal/.test(type) ? "Decimal" : "Integer"}`, cat: "InvalidArgument", ex: "System.Management.Automation.PSInvalidCastException" });
