/**
 * Runs a tree from parse.js.
 *   Scope  the variables and functions of one level
 *   Run    one thread of execution: where its output goes, which scope it sees, whether a try is around it
 *   Ctx    one command at work, the `c` that every cmdlet gets
 * A pipeline pushes: every object runs through all commands before the next one starts, as in real life.
 */

import { CUSTOM, ENUMS, Hash, Num, PSObj, ScriptBlock, TypeRef, cmpStr, defType, eq, flat, fullType, getProp, isCustom, isNum, make, methodOf, numStr, pso, str, truthy, typeDef, typeName, typeNames, wild } from "./objects.js";
import { Exit, Interrupt, Jump, PSError, Reboot, StopUpstream, errorRecord, errorText, isError, place } from "./errors.js";
import { cast, known, version } from "./convert.js";
import { binary, fmtValue, matches, netRegex, unary } from "./ops.js";
import { action, allParams, bindArgs, bindInput, convert, missing } from "./bind.js";
import { toText } from "./format.js";

const low = s => String(s).toLowerCase(), RT = "System.Management.Automation.RuntimeException", none = x => x === undefined || x === null, arrived = o => o instanceof PSObj && o.types[0].startsWith("Deserialized.");
/** Other files hang their part in here, so that nobody has to import in a circle. job(run, text, node): the `&` at the end of a line. */
export const PLUG = {};

/* ---------- scopes ---------- */
export class Scope {
  constructor(parent = null, kind = "function") { this.parent = parent; this.kind = kind; this.vars = new Map(); this.funcs = new Map(); this.aliases = null; }
  find(name) { for (let s = this; s; s = s.parent) { const v = s.vars.get(name); if (v && (s === this || !v.private)) return v; } return null; }
  func(name) { for (let s = this; s; s = s.parent) { const f = s.funcs.get(name); if (f) return f; } return null; }
  alias(name) { for (let s = this; s; s = s.parent) { const a = s.aliases?.get(name); if (a) return a; } return null; }
  get script() { let s = this; while (s.parent && s.kind !== "script") s = s.parent; return s; }
  get global() { let s = this; while (s.parent) s = s.parent; return s; }
}
/** A function or a script as the binder wants to see it. */
export function fnDef(name, ast, sb, kind = "Function") {
  const P = (ast.params ?? []).map(p => ({ ...p, type: /^(switch|switchparameter|system\.management\.automation\.switchparameter)$/i.test(p.type ?? "") ? "switch" : p.type ?? "object", pipe: !!p.pipe, prop: !!p.prop, must: !!p.must, rest: !!p.rest })), full = ast.bind || P.some(p => p.attrs.some(a => low(a.name) === "parameter"));
  return { kind, name, params: new Map(P.map(p => [low(p.name), p])), simple: !full, risky: !!ast.risky, real: [], sb, ast, module: "", syn: "", about: {}, ex: [] };
}

/* ---------- values that the shell itself knows ---------- */
const HOMES = "C:\\Program Files\\PowerShell\\7";
export const profiles = sh => ({ AllUsersAllHosts: `${HOMES}\\profile.ps1`, AllUsersCurrentHost: `${HOMES}\\Microsoft.PowerShell_profile.ps1`, CurrentUserAllHosts: `${sh.home}\\Documents\\PowerShell\\profile.ps1`, CurrentUserCurrentHost: `${sh.home}\\Documents\\PowerShell\\Microsoft.PowerShell_profile.ps1` });
export const PSVER = "7.6.0";
defType("System.Management.Automation.PathInfo", { props: { Drive: "System.Management.Automation.PSDriveInfo", Provider: "System.Management.Automation.ProviderInfo", ProviderPath: "string", Path: "string" }, str: o => o.get("Path"), view: { table: [{ label: "Path" }], prefer: "table" } });
defType("System.Management.Automation.PSMethod", { props: { OverloadDefinitions: "System.Collections.ObjectModel.Collection[string]", Name: "string", Value: "System.Object" }, view: { table: [{ label: "OverloadDefinitions", value: o => [].concat(o.get("OverloadDefinitions") ?? []).join("\n") }], wrap: true, prefer: "table" } });
defType("System.Management.Automation.WarningRecord", { props: { Message: "string" }, str: o => o.get("Message"), view: { text: o => o.get("Message") } }); defType("System.Management.Automation.VerboseRecord", { props: { Message: "string" }, str: o => o.get("Message"), view: { text: o => o.get("Message") } }); defType("System.Management.Automation.DebugRecord", { props: { Message: "string" }, str: o => o.get("Message"), view: { text: o => o.get("Message") } });
defType("System.Management.Automation.InformationRecord", { props: { MessageData: "System.Object", Source: "string", TimeGenerated: "datetime", Tags: "System.Collections.Generic.List[string]", User: "string", Computer: "string" }, str: o => str(o.get("MessageData")), view: { text: o => str(o.get("MessageData")) } });
defType("System.Version", { props: { Major: "int", Minor: "int", Build: "int", Revision: "int" }, str: o => ["Major", "Minor", "Build", "Revision"].map(k => +o.get(k)).filter(n => n >= 0).join(".") }); defType("System.Management.Automation.SemanticVersion", { props: { Major: "int", Minor: "int", Patch: "int", PreReleaseLabel: "string", BuildLabel: "string" }, str: o => ["Major", "Minor", "Patch"].map(k => +o.get(k)).join(".") });
defType("System.Management.Automation.PSScriptCmdlet", { props: { ParameterSetName: "string", MyInvocation: "System.Object" }, methods: { ShouldProcess: ["bool ShouldProcess(string target, string action)", (o, a) => o.ref.should(str(a[0]), a[1] === undefined ? o.ref.name : str(a[1]))], ShouldContinue: ["bool ShouldContinue(string query, string caption)", async (o, a) => await o.ref.choose(str(a[1]), str(a[0]), [["&Yes", ""], ["&No", ""]], 0) === 0], WriteVerbose: ["void WriteVerbose(string text)", (o, a) => { o.ref.verbose(str(a[0])); }], WriteError: ["void WriteError(System.Management.Automation.ErrorRecord errorRecord)", (o, a) => { o.ref.fault(a[0].e); }], ThrowTerminatingError: ["void ThrowTerminatingError(System.Management.Automation.ErrorRecord errorRecord)", (o, a) => { throw a[0].e; }], WriteObject: ["void WriteObject(System.Object sendToPipeline)", (o, a) => o.ref.out(a[0], { whole: true })] } });
/** Where the shell stands, as an object. */
export function pathInfo(sh, path = sh.cwd) { const drive = /^([^:\\]+):/.exec(path)?.[1] ?? "C", reg = /^HK(LM|CU)$/i.test(drive); return make("System.Management.Automation.PathInfo", { Path: path, Drive: drive, Provider: reg ? "Microsoft.PowerShell.Core\\Registry" : /^[A-Z]$/i.test(drive) ? "Microsoft.PowerShell.Core\\FileSystem" : `Microsoft.PowerShell.Core\\${drive[0].toUpperCase()}${drive.slice(1).toLowerCase()}`, ProviderPath: reg ? path.replace(/^HKLM:/i, "HKEY_LOCAL_MACHINE").replace(/^HKCU:/i, "HKEY_CURRENT_USER") : path }, { k: "path", id: path }); }
/** Variables that are calculated when somebody asks for them. */
const AUTO = {
  true: () => true, false: () => false, null: () => null, "?": r => r.sh.ok, "^": r => r.sh.firstWord ?? null, $: r => r.sh.lastWord ?? null, lastexitcode: r => r.sh.lastExit, pid: r => r.sh.pid, home: r => r.sh.home, pwd: r => pathInfo(r.sh), profile: r => profiles(r.sh).CurrentUserCurrentHost, error: r => r.sh.errors, pshome: () => HOMES,
  psversiontable: r => new Hash([["PSVersion", version(PSVER, "System.Management.Automation.SemanticVersion")], ["PSEdition", "Core"], ["GitCommitId", PSVER], ["OS", `Microsoft Windows ${str(r.sys.s.os?.version ?? "10.0.26100")}`], ["Platform", "Win32NT"], ["PSCompatibleVersions", ["1.0", "2.0", "3.0", "4.0", "5.0", "5.1", "6.0", "7.0"].map(v => version(v))], ["PSRemotingProtocolVersion", version("2.4")], ["SerializationVersion", version("1.1.0.1")], ["WSManStackVersion", version("3.0")]], true),
  host: r => make("System.Management.Automation.Internal.Host.InternalHost", { Name: r.sh.remote ? "ServerRemoteHost" : "ConsoleHost", Version: version(PSVER), InstanceId: "6f1b7a52-3c0e-4a4f-9f0e-52a1c0de0007", UI: make("System.Management.Automation.Internal.Host.InternalHostUserInterface", { RawUI: make("System.Management.Automation.Internal.Host.InternalHostRawUserInterface", { WindowTitle: r.sh.title ?? "Warm Boot", ForegroundColor: "Gray", BackgroundColor: "Black" }) }), CurrentCulture: "en-US", CurrentUICulture: "en-US", PrivateData: null, DebuggerEnabled: true, IsRunspacePushed: !!r.sh.remote }),
  iswindows: () => true, islinux: () => false, ismacos: () => false, iscoreclr: () => true, psedition: () => "Core", psculture: () => "en-US", psuiculture: () => "en-US", shellid: () => "Microsoft.PowerShell", nestedpromptlevel: () => 0, stacktrace: () => "",
  psscriptroot: r => r.src.file ? r.src.file.replace(/\\[^\\]*$/, "") : "", pscommandpath: r => r.src.file ?? "", executioncontext: () => make("System.Management.Automation.EngineIntrinsics", {})
};
const FIXED = new Set(["true", "false", "null", "?", "^", "$", "pid", "home", "pshome", "iswindows", "islinux", "ismacos", "iscoreclr", "psversiontable", "host", "error", "shellid", "psculture", "psuiculture", "executioncontext", "psedition"]);
/** The names for Get-Variable and Tab. */
export const autoNames = () => ["?", "^", "$", "args", "Error", "ExecutionContext", "false", "HOME", "Host", "input", "IsCoreCLR", "IsLinux", "IsMacOS", "IsWindows", "LASTEXITCODE", "Matches", "MyInvocation", "NestedPromptLevel", "null", "PID", "PROFILE", "PSBoundParameters", "PSCommandPath", "PSCulture", "PSEdition", "PSHOME", "PSScriptRoot", "PSUICulture", "PSVersionTable", "PWD", "ShellId", "StackTrace", "true"];
export const autoVar = (run, name) => AUTO[low(name)]?.(run);
/** The regular expression match that a script block of -replace gets as $_ */
export const matchObj = m => make("System.Text.RegularExpressions.Match", { Groups: [...m].map((x, i) => make("System.Text.RegularExpressions.Group", { Success: x !== undefined, Name: String(i), Value: x ?? "", Index: m.index, Length: (x ?? "").length })), Success: true, Name: "0", Captures: [m[0]], Index: m.index, Length: m[0].length, Value: m[0] });
defType("System.Text.RegularExpressions.Match", { base: ["System.Text.RegularExpressions.Group", "System.Text.RegularExpressions.Capture", "System.Object"], str: o => o.get("Value") }); defType("System.Text.RegularExpressions.Group", { str: o => o.get("Value") });

/* ---------- one thread of execution ---------- */
export class Run {
  /** out: async object => …   streams: { 2: (record, text) => …, 3, 4, 5, 6 }   rec: the record of this line, or null */
  constructor(sh, o = {}) { this.sh = sh; this.scope = sh.scope; this.src = { text: "", file: null }; this.trying = false; this.deep = false; this.xray = true; this.rec = null; this.out = async () => {}; this.streams = sh.con.streams(sh); this.using = null; this.nap = null; this.lap = 20; Object.assign(this, o); }
  with(o) { return Object.assign(Object.create(this), o); }
  get sys() { return this.sh.sys; }
  get con() { return this.sh.con; }
  get date() { return new Date(this.sys.now); }
  /** Set-StrictMode counts for the scope it was called in and for everything below it. */
  get strict() { for (let s = this.scope; s; s = s.parent) if (s.strict !== undefined) return s.strict; return 0; }

  /* ---------- variables ---------- */
  get(name) { const n = low(name), v = this.scope.find(n === "psitem" ? "_" : n); if (v) return v.none ? undefined : v.value; const f = AUTO[n]; return f ? f(this) : null; }
  has(name) { const n = low(name); return !!this.scope.find(n) || n in AUTO; }
  set(name, value, scope = this.scope, o = {}) {
    const n = low(name); if (n === "null") return; const old = scope.vars.get(n); if (FIXED.has(n) || old?.ro) throw new PSError(`Cannot overwrite variable ${name} because it is read-only or constant.`, { id: "VariableNotWritable", cat: "WriteError", target: name, ex: "System.Management.Automation.SessionStateUnauthorizedAccessException" });
    if (n === "lastexitcode") { this.sh.lastExit = value ?? null; return; } const type = o.type ?? old?.type; if (type) { try { value = cast(value ?? null, type, { now: this.date }); } catch (e) { if (e instanceof PSError) { e.cat = "MetadataError"; if (o.type) e.id = "RuntimeException"; } throw e; } } scope.vars.set(n, { ...old, name: old?.name ?? name, value: value ?? null, none: value === undefined, type, ...o });
  }
  pref(name = "ErrorActionPreference") { const v = this.scope.find(low(name)); return v ? action(v.value) : "continue"; }
  async getVar(n) {
    switch (n.scope) {
      case null: case undefined: { const k = low(n.name), v = this.scope.find(k === "psitem" ? "_" : k); if (v) return v.none ? undefined : v.value; if (AUTO[k]) return AUTO[k](this); if (this.strict) throw new PSError(`The variable '$${n.name}' cannot be retrieved because it has not been set.`, { id: "VariableIsUndefined", cat: "InvalidOperation", target: n.name }); return null; }
      case "env": return this.sh.env.get(n.name) ?? null; case "global": return this.scope.global.vars.get(low(n.name))?.value ?? AUTO[low(n.name)]?.(this) ?? null; case "script": return this.scope.script.vars.get(low(n.name))?.value ?? null; case "local": case "private": return this.scope.vars.get(low(n.name))?.value ?? null;
      case "using": if (!this.using) throw new PSError("A Using variable cannot be retrieved. A Using variable can be used only with Invoke-Command, Start-Job, or ForEach-Object -Parallel, where the script block runs somewhere else.", { id: "UsingWithoutInvokeCommand", cat: "InvalidOperation" }); return this.using(n.name);
      case "function": return this.scope.func(low(n.name))?.sb ?? null; case "variable": return this.get(n.name); case "alias": return this.scope.alias(low(n.name))?.to ?? null;
    } throw new PSError(`Cannot find drive. A drive with the name '${n.scope}' does not exist.`, { id: "DriveNotFound", cat: "ObjectNotFound", target: n.scope, ex: "System.Management.Automation.DriveNotFoundException" });
  }
  /** Write to a variable, a property or an item of a list. type: from [int]$x = … */
  async put(t, v, type = null) {
    switch (t.k) {
      case "cast": if (/\(/.test(t.type)) this.typeRef(t.type, t); return this.put(t.v, v, t.type); case "list": { const L = Array.isArray(v) ? v : [v]; for (let i = 0; i < t.items.length; i++) await this.put(t.items[i], i === t.items.length - 1 && L.length > t.items.length ? L.slice(i) : L[i] ?? null); return; }
      case "var": switch (t.scope) {
        case null: case undefined: return this.set(t.name, v, this.scope, type ? { type } : {}); case "global": return this.set(t.name, v, this.scope.global, type ? { type } : {}); case "script": return this.set(t.name, v, this.scope.script, type ? { type } : {}); case "local": return this.set(t.name, v, this.scope, type ? { type } : {}); case "private": return this.set(t.name, v, this.scope, { private: true, ...(type ? { type } : {}) }); case "variable": return this.set(t.name, v);
        case "env": if (none(v)) this.sh.env.delete(t.name); else this.sh.env.set(t.name, str(v)); return; case "function": { const sb = v instanceof ScriptBlock ? v : this.block0(str(v)); this.scope.global.funcs.set(low(t.name), { name: t.name, sb }); return; }
        case "using": throw new PSError("The assignment expression is not valid. A $using: variable is a copy and cannot be written to.", { id: "InvalidLeftHandSide", cat: "ParserError" });
      } throw new PSError(`Cannot find drive. A drive with the name '${t.scope}' does not exist.`, { id: "DriveNotFound", cat: "ObjectNotFound", target: t.scope });
      case "member": { const o = await this.ev(t.o), n = typeof t.name === "string" ? t.name : str(await this.ev(t.name)); if (o === null || o === undefined) throw new PSError(`The property '${n}' cannot be found on this object. Verify that the property exists and can be set.`, { id: "PropertyNotFound", cat: "InvalidOperation" }); if (Array.isArray(o)) { for (const x of o) setProp(x, n, v); return; } if (t.fixed && /^consolecolor|console$/i.test(o?.name ?? "")) return; try { setProp(o, n, v); } catch (e) { throw isCustom(o) && e?.id === "PropertyNotFound" ? new PSError(`Exception setting "${n}": "${e.message}"`, { id: "ExceptionWhenSetting", ex: "System.Management.Automation.SetValueInvocationException" }) : e; } return; }
      case "index": { const o = await this.ev(t.o), i = await this.ev(t.i); if (o === null || o === undefined) throw new PSError("Cannot index into a null array.", { id: "NullArray", cat: "InvalidOperation" }); if (o instanceof Hash) { o.set(i, v ?? null); return; } if (Array.isArray(o)) { const k = +cast(i, "int"), at = k < 0 ? o.length + k : k; if (at < 0 || at >= o.length) throw new PSError("Index was outside the bounds of the array.", { id: "System.IndexOutOfRangeException", cat: "OperationStopped", ex: "System.IndexOutOfRangeException" }); o[at] = v ?? null; return; } if (o === this.sh.env) return; const m = methodOf(o, "set_Item"); if (m?.fn) { await m.fn(o, [i, v], this.ctx()); return; } throw new PSError(`Unable to index into an object of type "${typeName(o)}".`, { id: "CannotIndex", cat: "InvalidOperation" }); }
    }
  }
  block0(text) { const ast = this.sh.parse(text); ast.src = { text, file: null }; return new ScriptBlock(ast, text); }

  /* ---------- statements ---------- */
  async block(L) { for (const n of L) await this.exec(n); }
  /** One statement. An error in it ends the statement, not the script, unless a try waits for it. */
  async exec(n) {
    try { await this.stmt(n); } catch (e) { if (!(e instanceof PSError)) throw e; this.locate(e, n); this.sh.ok = false; if (e.final || this.trying) throw e; if (this.pref() === "stop") { e.final = true; throw e; } this.report(e); }
  }
  locate(e, n, cmd = "") { if (e instanceof PSError && !e.inner && /PSInvalidCastException$/.test(e.ex)) { e.inner = new PSError(e.message, { ex: e.ex }); e.ex = RT; } if (e instanceof PSError && !e.at?.text) e.at = { cmd: e.at?.cmd ?? cmd, ...place(this.src.text, n.s), len: n.e - n.s, file: this.src.file }; return e; }
  /** Show an error that ended a statement, and keep it in $Error. */
  report(e) { const r = errorRecord(e, e.at), a = this.pref(); if (a === "ignore") return; this.remember(r); if (a !== "silentlycontinue") this.streams[2](r, errorText(r) + "\n"); }
  remember(r) { const L = this.sh.errors; if (L[0] !== r) { L.unshift(r); if (L.length > 256) L.length = 256; } }
  async loop(n) { try { await this.block(n.body); } catch (e) { if (!(e instanceof Jump) || e.kind === "return" || (e.label && e.label !== n.label)) throw e; if (e.kind === "break") return true; } await this.spin(); return false; }
  /** Loops give the screen a chance to breathe, and Ctrl+C a chance to be heard. Time passes too. */
  async spin() { const c = this.con; if ((c.spins = (c.spins ?? 0) + 1) % 1000) return; if (this.nap) { await this.nap(this.lap); return; } this.sys.pass(500); if (await c.io.sleep(0) === "INT") throw new Interrupt(); }
  async stmt(n) {
    switch (n.k) {
      case "pipe": return this.pipe(n); case "assign": await this.assign(n); this.sh.ok = true; return;
      case "chain": for (const { op, p } of n.list) { if (op === "&&" && !this.sh.ok || op === "||" && this.sh.ok) continue; await this.exec(p); } return;
      case "bg": return PLUG.job(this, n);
      case "if": for (const [c, b] of n.clauses) if (truthy(await this.value(c))) return this.block(b); if (n.els) return this.block(n.els); return;
      case "while": while (truthy(await this.value(n.cond))) if (await this.loop(n)) break; return;
      case "do": do if (await this.loop(n)) break; while (truthy(await this.value(n.cond)) !== n.until); return;
      case "for": { const run = async x => { if (x) x.k === "assign" ? await this.assign(x) : await this.with({ out: async () => {} }).stmt(x); }; for (await run(n.init); !n.cond || truthy(await this.value(n.cond)); await run(n.step)) if (await this.loop(n)) break; return; }
      case "foreach": { const v = await this.value(n.of); for (const x of none(v) ? [] : Array.isArray(v) ? [...v] : [v]) { await this.put(n.v, x); if (await this.loop(n)) break; } return; }
      case "switch": return this.choose(n);
      case "func": { const S = n.scope === "global" ? this.scope.global : n.scope === "script" ? this.scope.script : this.scope; n.body.src ??= this.src; S.funcs.set(low(n.name), { name: n.name, sb: new ScriptBlock(n.body, n.text), module: this.module ?? null }); this.sh.ok = true; return; }
      case "try": {
        try { await this.with({ trying: true }).block(n.body); } catch (e) {
          if (!(e instanceof PSError) || !n.catches.length) throw e; this.locate(e, n); const r = errorRecord(e, e.at), T = []; for (let x = r.get("Exception"); x; x = getProp(x, "InnerException")) T.push(...typeNames(x)); T.push(r.types[0]);
          const c = n.catches.find(c => !c.types.length || c.types.some(t => { const f = low(fullType(t)); return T.some(x => low(x) === f || low(x) === "system." + f); })); if (!c) throw e; this.remember(r); const run = this.with({ caught: r }), V = this.scope.vars, old = V.get("_"); V.set("_", { name: "_", value: r }); try { await run.block(c.body); } finally { if (old) V.set("_", old); else V.delete("_"); }
        } finally { if (n.fin) await this.block(n.fin); } return;
      }
      case "throw": {
        const v = n.v ? await this.value(n.v) : this.caught ?? null; if (isError(v)) { const e = v.e ?? new PSError(str(v)); e.final = true; throw e; } if (v instanceof PSObj && typeNames(v).includes("System.Exception")) throw new PSError(str(getProp(v, "Message")), { id: str(getProp(v, "Message")), cat: "OperationStopped", ex: v.types[0], final: true, thrown: true, target: null });
        throw new PSError(n.v ? str(v) : "ScriptHalted", { id: n.v ? str(v) : "ScriptHalted", cat: "OperationStopped", target: v, final: true, thrown: true });
      }
      case "return": if (n.v) await this.emitOf(n.v); throw new Jump("return"); case "exit": { const v = n.v ? await this.value(n.v) : 0; throw new Exit(none(v) ? 0 : +cast(v, "int")); } case "break": case "continue": throw new Jump(n.k, n.to);
    } throw new Error(`statement ${n.k}`);
  }
  async choose(n) {
    const f = n.flags; let v = f.file ? this.sys.fs.read(this.sh.abs(str(await this.ev(f.file)))).replace(/\n$/, "").split("\n") : await this.value(n.of); const test = async (c, x) => { if (c.k === "sb") return truthy(one(await this.call(await this.ev(c), { dollar: x }))); const w = await this.ev(c); if (f.regex) { const m = netRegex(str(w), f.casesensitive ? "" : "i").exec(str(x)); if (m) this.set("Matches", matches(m)); return !!m; } if (f.wildcard) return wild(str(w), f.casesensitive).test(str(x)); return eq(x, w, f.casesensitive); };
    const V = this.scope.vars, old = V.get("_"); try { for (const x of Array.isArray(v) ? v : [v ?? null]) { let hit = false; try { for (const [c, b] of n.cases) if (c && await test(c, x)) { hit = true; V.set("_", { name: "_", value: x }); await this.block(b); } if (!hit) for (const [c, b] of n.cases) if (!c) { V.set("_", { name: "_", value: x }); await this.block(b); } } catch (e) { if (!(e instanceof Jump) || e.kind === "return" || (e.label && e.label !== n.label)) throw e; if (e.kind === "break") return; } } } finally { if (old) V.set("_", old); else V.delete("_"); }
  }
  /** The value of a statement that stands where a value is wanted: after =, in brackets, in a condition. */
  async value(n) { if (n.k === "assign") return this.assign(n); if (n.k === "pipe" && n.stages.length === 1 && n.stages[0].k === "expr" && !n.stages[0].redirs.length) return this.ev(n.stages[0].v); return this.take(n); }
  async take(n) { const L = []; await this.with({ out: async v => { L.push(v); } }).stmt(n); return L.length > 1 ? L : L[0]; }
  async all(body) { const L = []; await this.with({ out: async v => { L.push(v); } }).block(body); return L; }
  async emitOf(n) { return this.emit(await this.value(n)); }
  async emit(v) { if (v === undefined) return; if (Array.isArray(v)) { for (const x of v) await this.out(x === undefined ? null : x); } else await this.out(v); }
  async assign(n) {
    if (n.op === "=") { const v = await this.value(n.v); await this.put(n.target, v); return v; } if (n.op === "??=") { const old = await this.ev(n.target); if (!none(old)) return old; const v = await this.value(n.v); await this.put(n.target, v); return v; }
    const old = await this.ev(n.target), v = await this.value(n.v); let r; try { r = await binary(n.op.slice(0, -1), old ?? null, v ?? null); } catch (e) { throw this.locate(e, n); } if (Array.isArray(old) && old.type === "System.Collections.ArrayList") delete r.type; await this.put(n.target, r); return r;
  }

  /* ---------- expressions ---------- */
  async ev(n) {
    switch (n.k) {
      case "str": return n.v; case "num": return n.v; case "var": return this.getVar(n);
      case "exp": { let s = ""; for (const p of n.parts) s += typeof p === "string" ? p : str(await this.ev(p), this.ofs()); return s; }
      case "list": { const L = []; for (const x of n.items) { const v = await this.ev(x); L.push(v === undefined ? null : v); } return L; }
      case "paren": return this.value(n.v); case "sub": { const L = await this.all(n.body); return L.length > 1 ? L : L[0]; } case "arr": return this.all(n.body);
      case "hash": return this.hash(n); case "sb": n.ast.src ??= this.src; return new ScriptBlock(n.ast, n.text, null);
      case "member": return this.member(n); case "index": return this.index(n); case "call": return this.method(n); case "type": return this.typeRef(n.name, n);
      case "cast": return this.cast(n);
      case "bin": {
        const op = low(n.op); if (op === "-and") return truthy(await this.ev(n.a)) && truthy(await this.ev(n.b)); if (op === "-or") return truthy(await this.ev(n.a)) || truthy(await this.ev(n.b)); const a = await this.ev(n.a), b = await this.ev(n.b);
        try { return await binary(op, a ?? null, b ?? null, { matches: h => this.set("Matches", h), call: async (sb, m) => str(one(await this.call(sb, { dollar: matchObj(m) }))), test: async (sb, x) => truthy(one(await this.call(sb, { dollar: x }))) }); } catch (e) { throw this.locate(e, n); }
      }
      case "un": try { return unary(n.op, await this.ev(n.v) ?? null); } catch (e) { throw this.locate(e, n); }
      case "inc": { const old = await this.ev(n.v) ?? 0; if (!isNum(old)) throw this.locate(new PSError(`The '${n.op}' operator works only on numbers. The operand is a '${typeName(old)}'.`, { id: "OperatorRequiresNumber", cat: "InvalidOperation" }), n); const v = await binary(n.op[0], old, 1); await this.put(n.v, v); return n.pre ? v : old; }
      case "coal": { const a = await this.ev(n.a); return none(a) ? this.ev(n.b) : a; } case "tern": return truthy(await this.ev(n.c)) ? this.ev(n.a) : this.ev(n.b);
      case "splat": throw new PSError(`The splatting operator '@' cannot be used to reference variables in an expression. '@${n.name}' can be used only as an argument to a command. To reference variables in an expression use '$${n.name}'.`, { id: "SplattingNotPermitted", cat: "ParserError" });
    } throw new Error(`expression ${n.k}`);
  }
  ofs() { const v = this.scope.find("ofs"); return v ? str(v.value) : " "; }
  async hash(n, ordered = false) { const h = new Hash([], ordered); for (const [k, v] of n.pairs) { const key = await this.ev(k); if (none(key)) throw this.locate(new PSError("A null key is not allowed in a hash literal.", { id: "InvalidNullKey", cat: "InvalidOperation" }), n); if (h.has(key)) throw this.locate(new PSError(`Duplicate keys '${str(key)}' are not allowed in hash literals.`, { id: "DuplicateKeyInHashLiteral", cat: "ParserError" }), k); h.set(key, await this.value(v) ?? null); } return h; }
  async cast(n) {
    const T = low(n.type); if (T === "ordered") { if (n.v.k !== "hash") throw this.locate(new PSError("The ordered attribute can be specified only on a hash literal node.", { id: "OrderedAttributeOnlyOnHashLiteralNode", cat: "ParserError" }), n); return this.hash(n.v, true); } if (T === "void") { await this.ev(n.v); return undefined; }
    const v = n.v.k === "hash" ? await this.hash(n.v, T === "pscustomobject" || T === "system.management.automation.pscustomobject") : await this.ev(n.v); if (T === "ref") throw this.locate(new PSError("[ref] is real PowerShell, but this server does not have it.", { cat: "NotImplemented" }), n); if (n.type !== "pscustomobject") this.typeRef(n.type, n); if (typeof v === "string" && v.length === 1 && NUMBERS.test(T) && (n.v.k === "cast" && /^(system\.)?char$/i.test(n.v.type) || n.v.k === "index" && this.sh.letter === n.v)) return cast(v.charCodeAt(0), n.type); try { return cast(v ?? null, n.type, { now: this.date }); } catch (e) { throw this.locate(e, n); }
  }
  /** [name] as a value, or an honest error. */
  typeRef(name, n) { if (/\(/.test(name)) throw this.locate(new PSError(`[${name}] in front of a variable is real PowerShell, but this server knows such checks only inside param( ).`, { cat: "NotImplemented" }), n); const T = fullType(name.replace(/\s+/g, "")); if (known(T)) return new TypeRef(typeDef(T)?.name ?? ENUMS.get(low(T))?.type ?? T); throw this.locate(/^(System|Microsoft|Windows)\.\w/i.test(T) || /^(xml|adsi|wmi|wmiclass|adsisearcher|wmisearcher|bigint|cultureinfo|mailaddress|ref)$/i.test(name) ? new PSError(`The type [${name}] may be real, but this server does not have it.`, { id: "TypeNotFound", cat: "NotImplemented" }) : new PSError(`Unable to find type [${name}].`, { id: "TypeNotFound", cat: "InvalidOperation", target: name }), n); }
  async member(n) {
    const o = await this.ev(n.o); if (none(o) && n.soft) return null; if (n.name.k === "num" && o instanceof Hash) return o.get(n.name.v) ?? null; const name = typeof n.name === "string" ? n.name : str(await this.ev(n.name)); if (n.fixed) { if (!(o instanceof TypeRef)) return null; return this.statics(o, name, n); }
    if (n.o.k === "var" && low(n.o.name) === "profile" && !n.o.scope) { const P = profiles(this.sh), k = Object.keys(P).find(x => low(x) === low(name)); if (k) return P[k]; } return this.prop(o, name, n);
  }
  async prop(o, name, n) {
    if (none(o) && this.strict < 2) return /^(count|length)$/i.test(name) ? 0 : null; if (typeof o === "boolean" && low(name) === "ispresent") return o; const own = o instanceof PSObj ? o.m.get(low(name)) : null; if (own?.kind === "ScriptProperty" && own.value instanceof ScriptBlock) return one(await this.call(own.value, { self: o })); if (!own && low(name) === "psobject") return PLUG.inside(o); if (!own && low(name) === "pstypenames") return typeNames(o); let v = none(o) ? undefined : getProp(o, name); if (v instanceof Promise) v = await v; if (v !== undefined) return v;
    if (o instanceof TypeRef) { const s = o.name, i = s.lastIndexOf("."); switch (low(name)) { case "name": return s.slice(i + 1); case "fullname": return s; case "namespace": return s.slice(0, Math.max(0, i)); case "basetype": { const b = typeDef(s)?.base?.[0] ?? (ENUMS.has(low(s)) ? "System.Enum" : /\[\]$/.test(s) ? "System.Array" : /^System\.(Int|UInt|Byte|Double|Single|Decimal|Boolean|Char|DateTime|TimeSpan|Guid)/.test(s) ? "System.ValueType" : s === "System.Object" ? null : "System.Object"); return b ? new TypeRef(b) : null; } case "isenum": return ENUMS.has(low(s)); case "isarray": return /\[\]$/.test(s); case "ispublic": return true; case "isvaluetype": return ENUMS.has(low(s)) || /^System\.(Int|UInt|Byte|Double|Single|Decimal|Boolean|Char|DateTime|TimeSpan|Guid)/.test(s); } }
    if (o instanceof ScriptBlock && low(name) === "ast") return pso({ Extent: `{${o.text}}` }); const m = own?.kind === "ScriptMethod" ? { name, def: `System.Object ${name}();` } : methodOf(Array.isArray(o) && !methodOf(o, name) ? o[0] : o, name) ?? intrinsic(o, name); if (m) return make("System.Management.Automation.PSMethod", { OverloadDefinitions: [].concat(m.def ?? `${name}()`).flatMap(d => String(d).split(/\n|(?<=\)), (?=[\w.[\]]+ \w+\()/)), MemberType: "Method", Name: m.name ?? name, Value: null, TypeNameOfValue: "System.Management.Automation.PSMethod" });
    if (this.strict >= 2) throw this.locate(new PSError(`The property '${name}' cannot be found on this object. Verify that the property exists.`, { id: "PropertyNotFoundStrict", cat: "InvalidOperation" }), n); return null;
  }
  async statics(o, name, n) {
    const E = ENUMS.get(low(o.name)), s = typeDef(o.name)?.statics.get(low(name)); if (E) { const e = E[E.names.find(x => low(x) === low(name))]; if (e) return e; } if (s) return /\(/.test(s.def ?? "") ? make("System.Management.Automation.PSMethod", { OverloadDefinitions: String(s.def).split("\n"), MemberType: "Method", Name: s.name, Value: null }) : s.fn(this.ctx());
    if (this.strict >= 2) throw this.locate(new PSError(`The property '${name}' cannot be found on this object. Verify that the property exists.`, { id: "PropertyNotFoundStrict", cat: "InvalidOperation" }), n); return null;
  }
  async method(n) {
    const o = await this.ev(n.o); if (none(o) && n.soft) return null; const name = typeof n.name === "string" ? n.name : str(await this.ev(n.name)), args = []; for (const a of n.args) args.push(await this.ev(a) ?? null);
    try { return n.fixed ? await this.staticCall(o, name, args) : await this.invoke(o, name, args); } catch (e) { throw this.locate(e, n); }
  }
  /** What a method throws arrives as "Exception calling …", with the real one inside. m: the method. The number of arguments has to fit its text, and so do their types. */
  async guarded(name, args, f, m = null) {
    const P = shapes(m?.def), n = args.length; if (P.length && (P.every(p => p.length < n && !p.open) || P.every(p => p.length - (p.open ? 1 : 0) > n))) throw n <= m.far ? new PSError(`"${name}" with ${n} values is real .NET, but this server does not have that form.`, { cat: "NotImplemented" }) : noWay(name, n);
    try { return await f(); } catch (e) {
      if (!(e instanceof PSError) || e.final || /^(Exception calling|Method invocation failed|Cannot find an overload|Cannot convert argument|You cannot call)/.test(e.message)) throw e;
      if (/PSInvalidCastException$/.test(e.ex)) {
        const i = args.findIndex(a => e.message.startsWith(`Cannot convert value "${str(a)}"`) || e.message.startsWith(`Cannot convert the "${Array.isArray(a) ? typeName(a) : str(a)}"`)), p = P.find(p => p.length === n)?.[i], why = /Error: "([^]*)"$/.exec(e.message)?.[1];
        if (p && /^(string|System\.Object)\b/.test(p)) { if (why) e = new PSError(why, { ex: /^Value was/.test(why) ? "System.OverflowException" : "System.FormatException" }); } else if (p && Array.isArray(args[i])) throw noWay(name, n);
        else if (p) throw new PSError(`Cannot convert argument "${p.split(/\s+/).pop()}", with value: "${str(args[i])}", for "${name}" to type "${/to type "([^"]+)"/.exec(e.message)?.[1]}": "${e.message}"`, { id: "MethodArgumentConversionInvalidCastArgument", ex: "System.Management.Automation.MethodException" });
      }
      throw new PSError(`Exception calling "${name}" with "${args.length}" argument(s): "${e.message}"`, { id: (e.ex ?? RT).split(".").pop(), ex: "System.Management.Automation.MethodInvocationException", inner: e });
    }
  }
  async staticCall(o, name, args) {
    if (!(o instanceof TypeRef)) throw noMethod(o, name); const s = typeDef(o.name)?.statics.get(low(name)); if (s?.fn && (/\(/.test(s.def ?? "(") || low(name) === "new")) return this.guarded(low(name) === "new" ? ".ctor" : s.name, args, () => s.fn(args, this.ctx()), low(name) === "new" ? null : s); const E = ENUMS.get(low(o.name)); if (s && !s.fn) throw notHere(s.name);
    if (low(name) === "new") { if (E) return E.of(0); if (typeDef(o.name) || known(o.name)) { if (o.name === CUSTOM) return pso(); throw new PSError(`Cannot find an overload for "new" and the argument count: "${args.length}".`, { id: "MethodCountCouldNotFindBest", cat: "NotSpecified", ex: "System.Management.Automation.MethodException" }); } }
    if (o.name === "System.String" && low(name) === "isnullorempty") return none(args[0]) || str(args[0]) === ""; throw noMethod(o, name, o.name);
  }
  async invoke(o, name, args) {
    if (none(o)) throw new PSError("You cannot call a method on a null-valued expression.", { id: "InvokeMethodOnNull", cat: "InvalidOperation" }); const k = low(name); if (typeof o === "boolean" && k === "tobool") return o; const own = o instanceof PSObj ? o.m.get(k) : null;
    if (own?.kind === "ScriptMethod" && own.value instanceof ScriptBlock) { const L = await this.call(own.value, { self: o, args, fn: true }); return L.length > 1 ? L : L[0]; } if (own && typeof own.value === "function") return own.value(...args);
    const m = methodOf(o, name); if (m?.fn) return this.guarded(m.name, args, () => m.fn(o, args, this.ctx()), m); const i = intrinsic(o, name); if (i) return this.guarded(i.name, args, () => i.fn(this, o, args)); if (m) throw notHere(m.name);
    if (Array.isArray(o)) { if (!o.some(x => !none(x) && (methodOf(x, name) || intrinsic(x, name)))) throw noMethod(o.length ? o[0] : o, name); const L = []; for (const x of o) { const r = await this.invoke(x, name, args); if (r !== undefined) L.push(r); } return L.length > 1 ? L : L[0]; } throw noMethod(o, name);
  }
  async index(n) {
    const o = await this.ev(n.o); if (none(o)) { if (n.soft) return null; await this.ev(n.i); throw this.locate(new PSError("Cannot index into a null array.", { id: "NullArray", cat: "InvalidOperation" }), n); } const i = await this.ev(n.i); if (none(i) && !(o instanceof Hash)) throw this.locate(new PSError("Index operation failed; the array index evaluated to null.", { id: "NullArrayIndex", cat: "InvalidOperation" }), n);
    if (o instanceof Hash) { if (Array.isArray(i)) return i.map(k => o.get(k) ?? null); const v = o.get(i); return v !== undefined ? v : o.ordered && isNum(i) ? o.entries()[+i < 0 ? o.size + +i : +i]?.[1] ?? null : null; } const m = methodOf(o, "get_Item"); if (m?.fn) { try { return Array.isArray(i) ? await Promise.all(i.map(x => m.fn(o, [x], this.ctx()))) : await m.fn(o, [i], this.ctx()); } catch (e) { throw this.locate(e, n); } }
    if (Array.isArray(o) && o.keyed && typeof i === "string") return o.keyed(i) ?? null; if (typeof o === "string") this.sh.letter = n; const L = Array.isArray(o) ? o : typeof o === "string" ? [...o] : [o], at = x => { let k; try { k = +cast(x, "int"); } catch (e) { throw this.locate(e, n); } return L[k < 0 ? L.length + k : k]; }; if (Array.isArray(i)) return i.map(at).filter(x => x !== undefined); const v = at(i); return v === undefined ? null : v;
  }
  /** For methods that want to know the time, the machine or the screen. */
  ctx() { return new Ctx(this); }

  /* ---------- script blocks ---------- */
  /**
   * Run a script block and collect what comes out of it.
   *   dollar: $_   args: $args and param()   input: $input   out: gets the objects one by one instead   self: $this
   *   isolated: somewhere else, only with $using:   fn: in a scope of its own
   */
  async call(sb, { dollar, args = [], named, input, out, self, isolated, fn, src, here } = {}) {
    if (!(sb instanceof ScriptBlock)) throw new PSError(`This needs a script block, but got "${str(sb)}".`, { cat: "InvalidArgument" }); const L = [], A = sb.ast; out ??= async v => { L.push(v); }; let run = this.with({ out, xray: false, src: src ?? A.src ?? this.src }), ms = 0;
    if (isolated) { const sh = this.sh.fork(), outer = this; run = new Run(sh, { out, streams: this.streams, src: A.src ?? this.src, xray: false, deep: true, rec: this.rec, trying: this.trying, using: x => outer.get(x), nap: async t => { ms += t; if (Number.isFinite(t)) outer.sys.clock(outer.sys.now + t); } }); }
    else if (sb.scope) run = run.with({ scope: new Scope(sb.scope) }); else if (!here && (fn || args.length || A.params || named)) run = run.with({ scope: new Scope(this.scope) });
    const V = run.scope.vars, old = [["_", dollar], ["this", self]].filter(x => x[1] !== undefined).map(([k, v]) => { const o = V.get(k); V.set(k, { name: k, value: v }); return [k, o]; }); if (input !== undefined) V.set("input", { name: "input", value: input });
    try {
      if (A.params || args.length || named) { const def = fnDef("", A, sb), B = bindArgs(def, [...args.map(v => ({ v })), ...Object.entries(named ?? {}).map(([p, v]) => ({ p, v }))], this.date); await run.vet(def, B.p, B.given); await run.arm(def, B); }
      const E = A.end; if (E?.length === 1 && !A.named && E[0].k === "pipe" && E[0].stages.length === 1 && E[0].stages[0].k === "expr" && !E[0].stages[0].redirs.length) { const x = E[0].stages[0].v; try { const v = await run.ev(x); if (x.k !== "inc") await run.emit(v); } catch (e) { if (!(e instanceof PSError)) throw e; run.locate(e, E[0]); if (e.final || run.trying) throw e; if (run.pref() === "stop") { e.final = true; throw e; } run.report(e); } await run.spin(); }
      else try { for (const part of ["begin", "process", "end"]) if (A[part]) await run.block(A[part]); await run.spin(); } catch (e) { if (!(e instanceof Jump) || e.kind !== "return") throw e; }
    } finally { for (const [k, o] of old) if (o) V.set(k, o); else V.delete(k); } if (isolated) L.ms = ms; return L;
  }
  /** [ValidateScript({ … })]: a value has to pass the test that the author of the function wrote. */
  async vet(def, P, given) {
    for (const p of def.params.values()) if (p.test && given.has(low(p.name))) for (const x of [].concat(P[p.name])) {
      const sb = await this.ev(p.test); let why = null; try { const L = await this.call(sb, { dollar: x }); if (!truthy(L.length > 1 ? L : L[0] ?? null)) why = p.says?.replace("{0}", str(x)) ?? `The "${sb.text}" validation script for the argument with value "${str(x)}" did not return a result of True. Determine why the validation script failed, and then try the command again.`; } catch (e) { if (!(e instanceof PSError)) throw e; why = e.message; }
      if (why !== null) throw new PSError(`Cannot validate argument on parameter '${p.name}'. ${why}`, { id: `ParameterArgumentValidationError${def.name ? "," + def.name : ""}`, cat: "InvalidData", ex: "System.Management.Automation.ParameterBindingValidationException" });
    }
  }
  /** Put bound parameters into the scope, with their defaults. */
  async arm(def, B, V = this.scope.vars) {
    const bound = new Hash([], true); for (const p of def.params.values()) { const k = low(p.name); if (B.given.has(k)) { V.set(k, { name: p.name, value: B.p[p.name] ?? null, type: typed(p) }); bound.set(p.name, B.p[p.name] ?? null); } else if (!V.has(k) || V.get(k).bound) { let v; if (p.def) v = await this.ev(p.def); const T = typed(p); V.set(k, { name: p.name, value: null, type: T, bound: true }); if (p.type === "switch") V.get(k).value = v === undefined ? false : truthy(v); else if (T) { try { V.get(k).value = v === undefined || v === null ? /^(System\.(U?Int\d+|Byte|Double|Single|Decimal|Boolean|String))$/.test(fullType(T)) ? cast(null, T) : null : cast(v, T, { now: this.date }); } catch (e) { if (e instanceof PSError) e.message = `Cannot process argument transformation on parameter '${p.name}'. ${e.message}`; throw e; } } else V.get(k).value = v ?? null; } }
    V.set("args", { name: "args", value: B.args }); V.set("psboundparameters", { name: "PSBoundParameters", value: bound });
  }

  /* ---------- pipelines ---------- */
  async pipe(n) {
    const S = n.stages; if (S.length === 1 && S[0].k === "expr" && !S[0].redirs.length) { const v = await this.ev(S[0].v); this.sh.ok = true; if (S[0].v.k !== "inc") await this.emit(v); return; }
    const P = { stages: [], failed: false }, X = this.rec && this.xray && !this.deep ? { src: this.src.text.slice(n.s, n.e), stages: [] } : null; let from = 0;
    try {
      for (let i = 0; i < S.length; i++) { const s = S[i].k === "expr" ? new ExprStage(this, "", S[i]) : await this.command(S[i]); s.pipe = P; s.i = i; s.piped = i > 0; s.last = i === S.length - 1; if (X) { s.x = { src: this.src.text.slice(S[i].s, S[i].e), name: s.def?.name ?? null, n: 0, types: [], sample: [] }; X.stages.push(s.x); } P.stages.push(s); }
      if (X) this.rec.pipes.push(X); for (let i = 0; i < S.length; i++) P.stages[i].next = P.stages[i + 1] ?? null; for (const s of P.stages) await s.wrap(() => s.prepare());
      const step = async (s, f) => { try { await s.wrap(f); } catch (e) { if (e instanceof StopUpstream && e.who.pipe === P) { from = Math.max(from, e.who.i); return; } throw e; } };
      for (const s of P.stages) await step(s, () => s.begin()); if (!from) await step(P.stages[0], () => P.stages[0].once()); for (let i = 0; i < S.length; i++) if (i >= from) await step(P.stages[i], () => P.stages[i].end());
    } catch (e) { if (e instanceof PSError) P.failed = true; throw e; }
    finally { for (const s of P.stages) { try { s.finish(); } catch (e) { if (!(e instanceof PSError)) throw e; P.failed = true; this.report(this.locate(e, n, "Out-File")); } if (s.failed) P.failed = true; } this.sh.ok = !P.failed; }
  }
  /** What stands behind a command name: a stage of the right kind. */
  async command(n) {
    let what, typed; if (n.how) { what = await this.ev(n.name); if (what instanceof ScriptBlock) return new BlockStage(this, n, fnDef("", what.ast, what, "Script"), "", { block: true, dot: n.how === "." }); if (what instanceof PSObj && what.ref?.k === "cmd") what = what.ref.path ?? what.ref.id; if (none(what) || Array.isArray(what)) throw this.locate(new PSError(`The expression after '${n.how}' in a pipeline element produced an object that was not valid. It must result in a command name, a script block, or a CommandInfo object.`, { id: "BadExpression", cat: "InvalidOperation" }), n); typed = str(what); } else typed = n.name.k === "str" ? n.name.v : str(await this.ev(n.name));
    let R = this.sh.resolve(typed, this.scope); if (!R) try { if (await PLUG.bring?.(this, typed)) R = this.sh.resolve(typed, this.scope); } catch (e) { throw this.locate(e, n, typed); } if (!R) { this.trace({ name: typed, typed, p: {}, args: [], ok: false, n: 0 }); throw this.sh.unknown(typed, this, n); } const d = R.def; if (d.kind === "Cmdlet") return new CmdStage(this, n, d, typed); if (d.kind === "Application") return new NativeStage(this, n, d, typed, R.args); return new BlockStage(this, n, d, typed, { dot: n.how === ".", file: d.path ?? null });
  }
  trace(t) { const T = this.rec?.trace; if (T && T.length < 2000) { if (this.deep) t.deep = true; T.push(t); } return t; }
  /** The words behind a command, evaluated. */
  async args(n) {
    const out = [], cut = x => this.src.text.slice(x.s, x.e); for (const a of n.args) {
      if (a.k === "param") { const i = { p: a.name, text: a.text ?? cut(a), node: a }; if (a.v) i.v = await this.argv(a.v); if (a.glued) { i.tail = str(await this.ev(a.glued)); i.p += i.tail; } out.push(i); }
      else if (a.k === "splat") { const v = await this.getVar({ scope: /^(\w+):/.exec(a.name)?.[1]?.toLowerCase() ?? null, name: a.name.replace(/^\w+:/, "") }); if (v instanceof Hash) for (const [k, x] of v.entries()) out.push({ p: str(k), v: x ?? null, text: `-${str(k)}`, splat: true }); else if (Array.isArray(v)) for (const x of v) out.push({ v: x, text: str(x) }); else if (!none(v)) out.push({ v, text: str(v) }); }
      else out.push({ v: await this.argv(a), text: cut(a), node: a });
    } return out;
  }
  /** A number remembers how it was typed: `007` is still "007" for a parameter that wants text. */
  async argv(n) { if (n.k === "num" && n.text !== numStr(n.v)) return Object.assign(new Num(+n.v, n.v instanceof Num ? n.v.type : Number.isInteger(+n.v) ? "Int32" : "Double"), { text: n.text }); if (n.k === "list") { const L = []; for (const x of n.items) L.push(await this.argv(x)); return L; } const v = await this.ev(n); return v === undefined ? null : v; }
}
/** A single character out of a text counts as its code: [int][char]"A" is 65. */
const NUMBERS = /^(system\.)?(u?int(16|32|64)?|u?long|short|byte)$/;
const one = L => L.length > 1 ? L : L[0] ?? null, typed = p => p.type === "object" && !/object/i.test(p.net ?? "") || p.type === "switch" ? undefined : p.type;
const notHere = name => new PSError(`The method ${name} is real, but this server does not have it.`, { id: "NotHere", cat: "NotImplemented", target: name });
const noWay = (name, n) => new PSError(`Cannot find an overload for "${name}" and the argument count: "${n}".`, { id: "MethodCountCouldNotFindBest", ex: "System.Management.Automation.MethodException" });
/** The ways to call a method, from its text: "int IndexOf(char value)\nint IndexOf(char value, int startIndex)" -> [["char value"], ["char value", "int startIndex"]]. open: takes any number of values at the end. */
const SHAPES = new Map(), shapes = def => { let L = SHAPES.get(def); if (!L) SHAPES.set(def, L = String(def ?? "").split(/\n|(?<=\)),\s*/).filter(l => l.includes("(")).map(l => { const s = l.slice(l.indexOf("(") + 1, l.lastIndexOf(")")).trim(), p = s ? s.split(/,\s*(?![^[\]]*\])/).map(x => x.trim()) : []; p.open = /^params\s/i.test(p.at(-1) ?? ""); return p; })); return L; };
const noMethod = (o, name, type) => new PSError(`Method invocation failed because [${type ?? typeName(o)}] does not contain a method named '${name}'.`, { id: "MethodNotFound", cat: "InvalidOperation", target: name });
/** $o.Name = v */
export function setProp(o, name, v) {
  if (o instanceof Hash) { o.set(name, v ?? null); return; } if (o instanceof PSObj) { const own = methodOf(o, "set_" + name); if (own?.fn) { own.fn(o, [v]); return; } const k = low(name), p = o.m.get(k) ?? o.m.get(low(aliasOf(o, name) ?? name)); if (p && p.kind !== "ScriptProperty") { p.value = v ?? null; return; } }
  throw new PSError(getProp(o, name) !== undefined ? `'${name}' is a ReadOnly property.` : `The property '${name}' cannot be found on this object. Verify that the property exists and can be set.`, { id: getProp(o, name) !== undefined ? "PropertyAssignmentException" : "PropertyNotFound", cat: "InvalidOperation" });
}
const aliasOf = (o, name) => { for (const t of typeNames(o)) { const a = typeDef(t)?.alias.get(low(name)); if (a) return a.to; } return null; };
/** Methods that every value has, also when its type was not described. */
function intrinsic(o, name) {
  const F = {
    tostring: ["string ToString()\nstring ToString(string format)", (r, o, a) => a.length && !none(a[0]) ? fmtValue(o, str(a[0])) : str(o)], gettype: ["type GetType()", (r, o) => new TypeRef(arrived(o) ? "System.Management.Automation.PSObject" : typeName(o))], equals: ["bool Equals(System.Object obj)", (r, o, a) => eq(o, a[0], true)], gethashcode: ["int GetHashCode()", (r, o) => [...str(o)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)], compareto: ["int CompareTo(System.Object value)", (r, o, a) => typeof o === "string" ? cmpStr(o, str(a[0]), true) : Math.sign(+o - +a[0])],
    foreach: ["ForEach(expression[, arguments...])", async (r, o, a) => { const out = []; for (const x of flat(o)) if (a[0] instanceof ScriptBlock) out.push(...await r.call(a[0], { dollar: x, args: a.slice(1) })); else if (a[0] instanceof TypeRef) out.push(cast(x, a[0].name)); else { const v = await r.prop(x, str(a[0])); if (v !== null) out.push(v); } return out; }],
    where: ["Where(expression[, mode[, numberToReturn]])", async (r, o, a) => { const mode = low(a[1] ? str(a[1]) : "default"), n = a[2] ? +a[2] : 0, yes = [], no = []; let on = false; for (const x of flat(o)) { const t = truthy(one(await r.call(a[0], { dollar: x }))); if (mode === "skipuntil") { on ||= t; if (on) yes.push(x); } else if (mode === "until") { if (t) break; yes.push(x); } else (t ? yes : no).push(x); if (mode === "first" && yes.length >= (n || 1)) break; } if (mode === "split") return [yes, no]; if (mode === "last") return yes.slice(-(n || 1)); return n ? yes.slice(0, n) : yes; }]
  }; const k = low(name), f = F[k]; if (f) return { name: { tostring: "ToString", gettype: "GetType", equals: "Equals", gethashcode: "GetHashCode", compareto: "CompareTo", foreach: "ForEach", where: "Where" }[k], def: f[0], fn: f[1] };
  if (o instanceof Hash) { const H = { add: ["void Add(System.Object key, System.Object value)", (r, o, a) => { if (o.has(a[0])) throw new PSError(`Item has already been added. Key in dictionary: '${str(a[0])}'  Key being added: '${str(a[0])}'`, { ex: "System.ArgumentException" }); o.set(a[0], a[1] ?? null); }], remove: ["void Remove(System.Object key)", (r, o, a) => { o.delete(a[0]); }], item: ["System.Object Item(System.Object key) {get;set;}", (r, o, a) => o.get(a[0]) ?? null], contains: ["bool Contains(System.Object key)", (r, o, a) => o.has(a[0])], containskey: ["bool ContainsKey(System.Object key)", (r, o, a) => o.has(a[0])], containsvalue: ["bool ContainsValue(System.Object value)", (r, o, a) => o.values().some(v => eq(v, a[0], true))], clear: ["void Clear()", (r, o) => { o.clear(); }], clone: ["System.Object Clone()", (r, o) => o.copy()], getenumerator: ["System.Collections.IDictionaryEnumerator GetEnumerator()", (r, o) => o.entries().map(([Key, Value]) => make("System.Collections.DictionaryEntry", { Name: Key, Key, Value }))] }[k]; if (H) return { name: k === "getenumerator" ? "GetEnumerator" : name, def: H[0], fn: H[1] }; }
  if (Array.isArray(o) && k === "clear") return { name: "Clear", def: "void Clear()", fn: (r, o) => { o.length = 0; } }; if (o instanceof ScriptBlock) { if (k === "invoke") return { name: "Invoke", def: "System.Collections.ObjectModel.Collection[psobject] Invoke(Params System.Object[] args)", fn: (r, o, a) => r.call(o, { args: a, fn: true }) }; if (k === "getnewclosure") return { name: "GetNewClosure", def: "scriptblock GetNewClosure()", fn: (r, o) => { const s = new Scope(r.scope.global); for (const [n, v] of r.scope.vars) s.vars.set(n, { ...v }); return new ScriptBlock(o.ast, o.text, s); } }; } return null;
}
/** Methods for Get-Member that no type describes. */
export const intrinsics = o => [...(arrived(o) ? [] : ["Equals", "GetHashCode"]), "GetType", "ToString", ...(o instanceof Hash ? ["Add", "Clear", "Clone", "Contains", "ContainsKey", "ContainsValue", "GetEnumerator", "Remove"] : [])].map(n => intrinsic(o, n)).filter(Boolean);

/* ---------- a command at work: c ---------- */
const FG = { black: 30, darkred: 31, darkgreen: 32, darkyellow: 33, darkblue: 34, darkmagenta: 35, darkcyan: 36, gray: 37, darkgray: 90, red: 91, green: 92, yellow: 93, blue: 94, magenta: 95, cyan: 96, white: 97 };
const YES = [["&Yes", "Continue with only the next step of the operation."], ["Yes to &All", "Continue with all the steps of the operation."], ["&No", "Skip this operation and proceed with the next operation."], ["No to A&ll", "Skip this operation and all subsequent operations."], ["&Suspend", "Pause the current pipeline and return to the command prompt. Type \"exit\" to resume the pipeline."]];
export class Ctx {
  constructor(run, name = "", node = null) { this.run = run; this.name = name; this.node = node; this.p = {}; this.common = {}; this.given = new Set(); this.my = {}; this.n = 0; this.queue = []; this.failed = false; this.piped = false; this.input = undefined; this.exit = 0; this.next = null; this.files = []; }
  get sh() { return this.run.sh; }
  get sys() { return this.run.sys; }
  get now() { return new Date(this.run.sys.now); }
  get cols() { return this.run.con.io.cols ?? 100; }
  get at() { return this.place ??= this.node ? { cmd: this.name, ...place(this.run.src.text, this.node.s), len: this.node.e - this.node.s, file: this.run.src.file } : { cmd: this.name }; }
  has(name) { return this.given.has(low(name)); }

  /* ---------- output ---------- */
  async out(v, o) { if (this.queue.length) await this.drain(); if (v === undefined) return; if (Array.isArray(v) && !o?.whole) { for (const x of v) await this.send(x === undefined ? null : x); } else await this.send(v); }
  async drain() { const Q = this.queue; this.queue = []; for (const x of Q) await this.send(x); }
  async send(v) {
    if (this.stopped) throw this.stopped; this.n++; const x = this.x; if (x) { x.n++; if (x.sample.length < 5) x.sample.push(v); const t = typeName(v); if (t && !x.types.includes(t)) x.types.push(t); } if (this.keep) this.keep.push(v); if (this.common.PipelineVariable) this.run.set(this.common.PipelineVariable, v);
    try { if (this.sink) await this.sink(v); else if (this.next) await this.next.wrap(() => this.next.feed(v)); else await this.run.out(v); } catch (e) { if (e instanceof StopUpstream && e.who.pipe === this.pipe) this.stopped = e; throw e; }
  }
  /** Nothing more is needed from the commands in front of this one. */
  stop() { throw new StopUpstream(this); }
  /* ---------- the other streams ---------- */
  /** An error that does not stop the command. */
  err(msg, o = {}) { this.fault(msg instanceof PSError ? msg : new PSError(msg, { id: this.name || "Error", ...o })); }
  fault(e) {
    e.at ??= this.at; this.failed = true; const act = this.common.ErrorAction !== undefined ? action(this.common.ErrorAction) : this.run.pref(), v = this.common.ErrorVariable; if (act === "stop") { e.final = true; throw e; } const r = errorRecord(e, e.at); if (v) this.collect(v, r); if (act === "ignore") return; this.run.remember(r); if (act === "silentlycontinue") return; this.run.streams[2](r, errorText(r) + "\n");
  }
  fail(msg, o = {}) { throw msg instanceof PSError ? msg : new PSError(msg, { id: this.name || "Error", ...o }); }
  collect(name, x) { const add = name.startsWith("+"), n = name.replace(/^\+/, ""), k = "$" + low(n); if (!this[k]) { const old = add ? this.run.get(n) : null; this[k] = Object.assign(old === null || old === undefined ? [] : Array.isArray(old) ? [...old] : [old], { type: "System.Collections.ArrayList" }); this.run.set(n, this[k]); } if (x !== undefined) this[k].push(x); }
  say(no, kind, type, pref, act, label, t, on = "\x1b[33;1m") { const a = this.common[act] !== undefined ? act === "Verbose" || act === "Debug" ? this.common[act] ? "continue" : "silentlycontinue" : action(this.common[act]) : this.run.pref(pref); const r = make(type, { Message: t }); if (kind === "warn" && this.common.WarningVariable) this.collect(this.common.WarningVariable, r); if (a === "silentlycontinue" || a === "ignore") return; if (a === "stop") throw new PSError(`The running command stopped because the preference variable "${pref}" or common parameter is set to Stop: ${t}`, { id: "ActionPreferenceStop", cat: "OperationStopped", final: true, ex: "System.Management.Automation.ActionPreferenceStopException" }); this.run.streams[no](r, `${on}${label}: ${t}\x1b[0m\n`); }
  warn(t) { this.say(3, "warn", "System.Management.Automation.WarningRecord", "WarningPreference", "WarningAction", "WARNING", str(t)); }
  verbose(t) { this.say(4, "verbose", "System.Management.Automation.VerboseRecord", "VerbosePreference", "Verbose", "VERBOSE", str(t)); }
  debug(t) { this.say(5, "debug", "System.Management.Automation.DebugRecord", "DebugPreference", "Debug", "DEBUG", str(t)); }
  info(t) { const a = this.common.InformationAction !== undefined ? action(this.common.InformationAction) : this.run.pref("InformationPreference"), r = this.note(t); if (this.common.InformationVariable) this.collect(this.common.InformationVariable, r); if (a === "continue") this.run.streams[6](r, str(t) + "\n"); }
  note(t) { return make("System.Management.Automation.InformationRecord", { MessageData: t, Source: this.name, TimeGenerated: this.now, Tags: [], User: `${this.sys.s.host}\\${this.sh.user}`, Computer: this.sys.s.host }); }
  /** Straight to the screen, like Write-Host. */
  host(text = "", { nl = true, fg, bg } = {}) { const a = FG[low(fg ?? "")], b = FG[low(bg ?? "")], on = `${a ? `\x1b[${a}m` : ""}${b ? `\x1b[${b + 10}m` : ""}`; const r = this.note(str(text)); if (this.common.InformationVariable) this.collect(this.common.InformationVariable, r); this.run.streams[6](r, (on ? on + str(text) + "\x1b[0m" : str(text)) + (nl ? "\n" : "")); }
  /** For programs. These two do not wait: the lines are sent on as soon as the program takes a breath. */
  line(t = "") { for (const l of String(t).replace(/\n$/, "").split("\n")) this.queue.push(l); }
  errLine(t = "") { for (const l of String(t).replace(/\n$/, "").split("\n")) this.run.streams[2](l, l + "\n"); }
  /* ---------- time and questions ---------- */
  async sleep(ms, o) { if (this.queue.length) await this.drain(); if (this.run.nap) { await this.run.nap(ms, o); return; } this.run.con.flush(); if (await this.run.con.sleep(this.sys, ms, o) === "INT") throw new Interrupt(); }
  async ask(prompt = "", o = {}) { if (this.queue.length) await this.drain(); this.run.con.flush(); const x = await this.run.con.ask(prompt, o); if (x === null || x === undefined || x === false) throw new Interrupt(); return x; }
  /** The question with letters. choices: [["&Yes", "help"], …]. Returns the index. */
  async choose(title, message, choices, def = 0) {
    const L = choices.map(([l, help = ""]) => ({ key: (/&(.)/.exec(l)?.[1] ?? l[0]).toUpperCase(), label: l.replace("&", ""), help })), ask = `${L.map((x, i) => i === def ? `\x1b[33;1m[${x.key}] ${x.label}\x1b[0m` : `[${x.key}] ${x.label}`).join("  ")}  [?] Help${def >= 0 ? ` (default is "${L[def].key}")` : ""}: `; this.run.con.flush(); this.run.con.say(`${title ? `\n${title}\n` : ""}${message ? message + "\n" : ""}`);
    for (;;) { const a = low((await this.ask(ask)).trim()); if (!a && def >= 0) return def; const i = L.findIndex(x => low(x.key) === a || low(x.label) === a); if (i >= 0) return i; if (a === "?") this.run.con.say(L.map(x => `${x.key} - ${x.help}`).join("\n") + "\n"); }
  }
  /** May this be changed? Handles -WhatIf and -Confirm. */
  async should(target, act = this.name, { impact } = {}) {
    const what = `Performing the operation "${act}" on target "${target}".`, C = this.common; if (C.WhatIf ?? (C.WhatIf === undefined && truthy(this.run.get("WhatIfPreference")))) { this.run.con.flush(); this.run.streams[6](this.note(`What if: ${what}`), `What if: ${what}\n`); return false; } if (this.all !== undefined) return this.all; this.verbose(what);
    const R = { none: 0, low: 1, medium: 2, high: 3 }, need = R[low(str(this.run.get("ConfirmPreference") ?? "High"))] ?? 3, mine = R[low(impact ?? this.def?.impact ?? "medium")] ?? 2; if (C.Confirm === false || C.Confirm === undefined && (need === 0 || mine < need)) return true;
    const a = await this.choose("Confirm", `Are you sure you want to perform this action?\n${what}`, YES, 0); if (a === 1) this.all = true; if (a === 3) this.all = false; if (a === 4) throw new Interrupt(); return a < 2;
  }
  /* ---------- helpers ---------- */
  call(sb, o) { return this.run.call(sb, o); }
  path(text) { return this.sh.abs(str(text)); }
  /** Errors get their place, and a mistake in the game itself does not look like one of the player. */
  async wrap(f) { try { return await f(); } catch (e) { if (e instanceof PSError) { if (!e.at?.text) e.at = { ...this.at, ...(e.at?.cmd ? { cmd: e.at.cmd } : {}) }; this.failed = true; throw e; } if (e instanceof Jump || e instanceof Exit || e instanceof Interrupt || e instanceof Reboot || e instanceof StopUpstream) throw e; this.failed = true; this.run.con.hooks.bug?.(e, { name: this.name, line: this.run.rec?.line }); throw new PSError(`The game tripped over its own feet here. This is a bug in Warm Boot, not a mistake of yours. (${e?.message ?? e})`, { id: "GameBug", cat: "NotSpecified", at: this.at }); } }
  /** > 2> 2>&1 *> and friends */
  async redirect() {
    const L = this.node?.redirs ?? []; if (!L.length) return; const st = { ...this.run.streams }, run = this.run;
    for (const r of L) { const F = r.from === "*" ? [1, 2, 3, 4, 5, 6] : [+r.from]; if (r.to === 1) { for (const f of F) if (f !== 1) st[f] = o => { this.queue.push(o); }; continue; } const v = await run.ev(r.file); let put = () => {}; if (!none(v)) { const file = { path: this.sh.abs(str(v)), objs: [], add: r.add }; try { const fs = run.sys.fs; fs.check(this.sh.user, file.path, "write"); if (!r.add || !fs.has(file.path)) fs.write(file.path, ""); } catch (e) { if (e instanceof PSError) e.at = { ...this.at, cmd: "Out-File" }; throw e; } this.files.push(file); put = o => { file.objs.push(o); }; } for (const f of F) if (f === 1) this.sink = async v => { put(v); }; else st[f] = put; } this.run = run.with({ streams: st });
  }
  /** The end of a pipeline, also when it broke: files get their text, -OutVariable its objects. */
  finish() {
    for (const f of this.files.splice(0)) { const t = toText(f.objs.map(o => isError(o) ? errorText(o).replace(/\x1b\[[\d;]*m/g, "") : o), { cols: this.cols, sh: this.sh, plain: true }); if (t) this.sys.fs.append(f.path, t.endsWith("\n") ? t : t + "\n"); }
    if (this.t) { this.t.ok = !this.failed; this.t.n = this.n; } const v = this.common.OutVariable; if (v && this.keep) { this.collect(v); for (const x of this.keep) this.collect(v, x); this.keep = null; }
  }
}

/* ---------- the kinds of stages ---------- */
/** Values at the start of a pipeline. */
class ExprStage extends Ctx {
  async prepare() { await this.redirect(); }
  async begin() {}
  async once() { const n = this.node.v, v = await this.run.ev(n); if (n.k === "inc") return; await this.out(v); }
  async end() { if (this.queue.length) await this.drain(); }
}
class CmdStage extends Ctx {
  constructor(run, node, def, typed) { super(run, def.name, node); this.def = def; this.typed = typed; }
  async prepare() {
    const run = this.run, t = this.t = run.trace({ name: this.def.name, typed: this.typed, p: {}, args: [], ok: false, n: 0 }), items = await run.args(this.node), D = run.scope.find("psdefaultparametervalues")?.value; if (D instanceof Hash) for (const [k, v] of D.entries()) { const m = /^(.+):(.+)$/.exec(str(k)); if (m && wild(m[1]).test(this.def.name) && !items.some(i => i.p && low(m[2]).startsWith(low(i.p)))) items.push({ p: m[2], v }); }
    await this.redirect(); if (PLUG.help && items.some(i => i.p === "?")) { const d = this.def; this.def = { ...d, params: new Map(), begin: null, end: null, process: c => PLUG.help(c, d) }; items.length = 0; } const B = this.B = bindArgs(this.def, items, this.now), from = this.def.module; if (from && from !== "Microsoft.PowerShell.Core") { this.sh.modules?.delete("-" + low(from)); this.sh.brought?.add(low(from)); } t.p = B.p; this.p = B.p; this.common = B.common; this.given = B.given; if (B.common.OutVariable) this.keep = []; if (B.common.ErrorVariable) this.collect(B.common.ErrorVariable); if (B.late && !this.piped) throw new PSError(`Cannot evaluate parameter '${B.late[0].p.name}' because its argument is specified as a script block and there is no input. A script block cannot be evaluated without input.`, { id: "ScriptBlockArgumentNoInput", cat: "MetadataError", ex: "System.Management.Automation.ParameterBindingException" }); await this.must();
  }
  /** Ask for mandatory parameters that nobody gave. */
  async must() {
    const M = missing(this.def, this.B, this.piped); if (!M.length) return; if (this.run.quiet) throw new PSError(`Cannot process command because of one or more missing mandatory parameters: ${M.map(p => p.name).join(" ")}.`, { id: "MissingMandatoryParameter", cat: "InvalidArgument", ex: "System.Management.Automation.ParameterBindingException" });
    this.run.con.flush(); this.run.con.say(`\ncmdlet ${this.name} at command pipeline position ${this.i + 1}\nSupply values for the following parameters:\n`); for (const p of M) { let v; if (/\[\]$/.test(p.type)) { v = []; for (let i = 0; ; i++) { const x = await this.ask(`${p.name}[${i}]: `); if (x === "") break; v.push(x); } } else v = await this.ask(`${p.name}: `, { hidden: /securestring/i.test(p.type) }); if (/securestring/i.test(p.type) && PLUG.secure) v = PLUG.secure(v); this.B.p[p.name] = convert(this.def, p, v, this.now); this.B.given.add(low(p.name)); }
  }
  async begin() { await this.def.begin?.(this); }
  async once() { await this.def.process?.(this); }
  async feed(v) { let x; try { x = bindInput(this.def, this.B, v, this.now); for (const { p, sb } of this.B.late ?? []) x.p[p.name] = convert(this.def, p, one(await this.call(sb, { dollar: v })), this.now); } catch (e) { if (!(e instanceof PSError)) throw e; this.fault(e); return; } this.p = x.p; this.given = x.given; this.input = v; await this.def.process?.(this); if (this.queue.length) await this.drain(); }
  async end() { if (this.piped) { this.p = this.B.p; this.given = this.B.given; this.input = undefined; } await this.def.end?.(this); if (this.queue.length) await this.drain(); }
}
/** Functions, scripts and { blocks }. */
class BlockStage extends Ctx {
  constructor(run, node, def, typed, o) { super(run, def.name, node); this.def = def; this.typed = typed; Object.assign(this, o); }
  async prepare() {
    const run = this.run, file = this.file; if (file) { await this.sh.allowed(file, this); this.def = this.sh.script(file); } const t = this.t = this.block ? null : run.trace({ name: this.def.name, typed: this.typed, p: {}, args: [], ok: false, n: 0 }), items = await run.args(this.node); if (t) t.args = items.map(i => i.text); await this.redirect();
    const B = this.B = bindArgs(this.def, items, this.now); await run.vet(this.def, B.p, B.given); if (t) t.p = B.p; this.p = B.p; this.common = B.common; this.given = B.given; if (B.common.OutVariable) this.keep = []; await CmdStage.prototype.must.call(this);
  }
  async begin() {
    const { ast, sb } = this.def, up = this.run, C = this.common, scope = this.dot ? up.scope : new Scope(sb?.scope ?? (this.def.scope || up.scope), this.file ? "script" : "function"), V = scope.vars; this.body = up.with({ scope, out: v => this.out(v, { whole: true }), src: ast.src ?? up.src, deep: this.block ? up.deep : true, xray: false, caught: undefined }); const pre = (n, v) => V.set(low(n), { name: n, value: v });
    if (C.ErrorAction !== undefined) pre("ErrorActionPreference", C.ErrorAction); if (C.Verbose !== undefined) pre("VerbosePreference", C.Verbose ? "Continue" : "SilentlyContinue"); if (C.Debug !== undefined) pre("DebugPreference", C.Debug ? "Continue" : "SilentlyContinue"); if (C.WarningAction !== undefined) pre("WarningPreference", C.WarningAction); if (C.InformationAction !== undefined) pre("InformationPreference", C.InformationAction); if (C.WhatIf !== undefined) pre("WhatIfPreference", C.WhatIf); if (C.Confirm !== undefined) pre("ConfirmPreference", C.Confirm ? "Low" : "None");
    if (!this.dot) { pre("PSCmdlet", this.def.simple ? null : make("System.Management.Automation.PSScriptCmdlet", { ParameterSetName: this.B.set ?? "__AllParameterSets", MyInvocation: null }, this)); pre("MyInvocation", make("System.Management.Automation.InvocationInfo", { MyCommand: pso({ Name: this.def.name || null, CommandType: this.file ? "ExternalScript" : this.block ? "Script" : "Function", Path: this.file ?? null, Definition: sb?.text ?? "" }), InvocationName: this.node?.how ?? this.typed, Line: up.src.text, ScriptName: up.src.file ?? "", BoundParameters: new Hash(Object.entries(this.p)), UnboundArguments: this.B.args, PSScriptRoot: this.file ? this.sys.fs.parent(this.file) : "", PSCommandPath: this.file ?? "" })); }
    if (!this.dot || this.def.params.size) await this.body.arm(this.def, this.B, V); this.seen = []; if (ast.begin) await this.part(ast.begin);
  }
  /** Runs one of the blocks. `return` ends it, `exit` ends the script. */
  async part(L) { try { await this.body.block(L); } catch (e) { if (e instanceof Jump && e.kind === "return") return; if (e instanceof Exit && this.file && !this.dot) { this.sh.lastExit = e.code; this.gone = true; if (e.code) this.failed = true; return; } throw e; } }
  async once() { if (this.gone) return; const A = this.def.ast; if (A.process) { this.body.scope.vars.set("_", { name: "_", value: null }); await this.part(A.process); } }
  async feed(v) {
    if (this.gone) return; const A = this.def.ast; if (!this.def.simple && [...this.def.params.values()].some(p => p.pipe || p.prop)) { let x; try { x = bindInput(this.def, this.B, v, this.now); await this.run.vet(this.def, x.p, new Set([...x.given].filter(k => !this.B.given.has(k)))); } catch (e) { if (!(e instanceof PSError)) throw e; this.fault(e); return; } this.p = x.p; await this.body.arm(this.def, { ...x, args: this.B.args }); } else if (!this.def.simple && A.process) { this.fault(new PSError("The input object cannot be bound to any parameters for the command either because the command does not take pipeline input or the input and its properties do not match any of the parameters that take pipeline input.", { id: "InputObjectNotBound", cat: "InvalidArgument", target: v })); return; }
    if (A.process) { this.body.scope.vars.set("_", { name: "_", value: v }); await this.part(A.process); } else this.seen.push(v);
  }
  async end() { const A = this.def.ast, V = this.body?.scope.vars; if (V && !this.gone) { V.set("input", { name: "input", value: this.seen }); if (this.piped && !A.process && !A.named) { /* $_ stays what it was */ } if (A.end) await this.part(A.end); if (A.clean) await this.part(A.clean); } if (this.queue.length) await this.drain(); }
}
/** Programs. They speak text only: what goes in and what comes out are lines. */
class NativeStage extends Ctx {
  constructor(run, node, def, typed, extra = []) { super(run, def.name, node); this.def = def; this.typed = typed; this.extra = extra; this.got = []; const list = () => this.text ??= this.got.length ? toText(this.got, { cols: this.cols, sh: this.sh, plain: true }).replace(/\n$/, "").split("\n") : []; this.lines = new Proxy(() => {}, { apply: list, get: (t, k) => { const v = list()[k]; return typeof v === "function" ? v.bind(list()) : v; } }); }
  async prepare() { const items = await this.run.args(this.node), W = v => v === null ? [] : Array.isArray(v) ? v.flatMap(W) : [v instanceof Num && v.text !== undefined ? v.text : str(v)]; this.words = [...this.extra, ...items.flatMap(i => i.p !== undefined ? i.v === undefined ? [i.text] : i.splat ? [i.text, ...W(i.v)] : [`-${i.p}:${W(i.v).join(",")}`] : i.node?.k === "list" ? [W(i.v).join(",")] : W(i.v)), ...(this.node.raw ? this.node.raw.split(/\s+/) : [])]; this.t = this.run.trace({ name: this.def.name, typed: this.typed, p: {}, args: this.words, ok: false, n: 0 }); await this.redirect(); }
  async begin() {}
  async once() {}
  async feed(v) { this.got.push(v); }
  async end() { const code = await this.def.run(this, this.words); if (this.queue.length) await this.drain(); this.sh.lastExit = typeof code === "number" ? code : this.exit || 0; this.t.code = this.sh.lastExit; if (this.sh.lastExit) this.failed = true; }
}
export { allParams };
