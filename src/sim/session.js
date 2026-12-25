/**
 * A PowerShell that somebody sits in front of.
 *   Shell    one PowerShell process: where it stands, its variables, functions, aliases, environment
 *   Console  what all shells at one screen share: the terminal, the history of typed lines, the jobs
 *   Session  prompt, run, repeat; logins and restarts
 */
import { ALIASES, BOOTS, CMDS, NATIVE } from "./core/registry.js";
import { Hash, ScriptBlock, str } from "./core/objects.js";
import { Exit, Interrupt, Jump, PSError, Reboot, StopUpstream, errorRecord, errorText, isError, place } from "./core/errors.js";
import { Incomplete, SyntaxErr, parse } from "./core/parse.js";
import { Fmt, Out } from "./core/format.js";
import { PLUG, Run, Scope, autoVar, fnDef, pathInfo, profiles } from "./core/eval.js";
import { REAL } from "./real.js";
import { PLAYER } from "../game/config.js";

const low = s => String(s).toLowerCase(), RT = "System.Management.Automation.", plain = s => s.replace(/\x1b\[[\d;?]*[A-Za-z]/g, "");
export const PS_DIR = "C:\\Program Files\\PowerShell\\7", MORE = ">> ";

/** The environment of a process: names ignore case, everything is text. */
export class Env {
  constructor(pairs = []) { this.m = new Map(); for (const [k, v] of pairs) this.set(k, v); }
  get(k) { return this.m.get(low(k))?.[1]; }
  has(k) { return this.m.has(low(k)); }
  set(k, v) { const o = this.m.get(low(k)); this.m.set(low(k), [o ? o[0] : k, String(v)]); return this; }
  delete(k) { return this.m.delete(low(k)); }
  /** [[name, value], …] in alphabetical order */
  entries() { return [...this.m.values()].sort((a, b) => (low(a[0]) < low(b[0]) ? -1 : 1)); }
  copy() { return new Env(this.m.values()); }
}
/** What a new process of this user finds in its environment. */
export function environment(sys, user) {
  const s = sys.s, u = s.users[low(user)], home = u?.home ?? `C:\\Users\\${user}`, M = s.env.Machine ?? {}, U = low(user) === low(PLAYER) ? s.env.User ?? {} : {}, path = [M.Path ?? M.PATH ?? "C:\\Windows\\system32;C:\\Windows;C:\\Windows\\System32\\Wbem;C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\;C:\\Program Files\\PowerShell\\7\\", U.Path ?? U.PATH].filter(Boolean).join(";");
  const e = new Env(Object.entries({ ALLUSERSPROFILE: "C:\\ProgramData", APPDATA: `${home}\\AppData\\Roaming`, CommonProgramFiles: "C:\\Program Files\\Common Files", COMPUTERNAME: s.host, ComSpec: "C:\\Windows\\system32\\cmd.exe", HOMEDRIVE: "C:", HOMEPATH: home.slice(2), LOCALAPPDATA: `${home}\\AppData\\Local`, LOGONSERVER: `\\\\${s.host}`, NUMBER_OF_PROCESSORS: String(s.hw?.cpus ?? 4), OS: "Windows_NT", PATHEXT: ".COM;.EXE;.BAT;.CMD;.VBS;.JS;.WSF;.MSC;.CPL", POWERSHELL_DISTRIBUTION_CHANNEL: "MSI:Windows Server 2025 Standard", PROCESSOR_ARCHITECTURE: "AMD64", ProgramData: "C:\\ProgramData", ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files (x86)", PSModulePath: `${home}\\Documents\\PowerShell\\Modules;C:\\Program Files\\PowerShell\\Modules;c:\\program files\\powershell\\7\\Modules`, PUBLIC: "C:\\Users\\Public", SystemDrive: "C:", SystemRoot: "C:\\Windows", TEMP: `${home}\\AppData\\Local\\Temp`, TMP: `${home}\\AppData\\Local\\Temp`, USERDOMAIN: s.host, USERNAME: u?.name ?? user, USERPROFILE: home, windir: "C:\\Windows" }));
  const fill = v => String(v).replace(/%([^%]+)%/g, (x, n) => e.get(n) ?? x); for (const o of [M, U]) for (const [k, v] of Object.entries(o)) if (!/^(?:path|username|psmodulepath)$/i.test(k)) e.set(k, fill(v)); e.set("Path", fill(path)); return e;
}
const PREFS = { ErrorActionPreference: "Continue", WarningPreference: "Continue", InformationPreference: "SilentlyContinue", VerbosePreference: "SilentlyContinue", DebugPreference: "SilentlyContinue", ProgressPreference: "Continue", ConfirmPreference: "High", WhatIfPreference: false, MaximumHistoryCount: 4096, FormatEnumerationLimit: 4, PSSessionConfigurationName: "PowerShell.7" };

export class Shell {
  constructor(sys, con, { user = PLAYER, elevated = true, remote = null, cwd, env } = {}) {
    const s = sys.s; Object.assign(this, { sys, con, user, elevated, remote, ok: true, lastExit: null, places: [], history: [], modules: new Set(), brought: new Set(), policy: null, firstWord: null, lastWord: null, title: null, fsCwd: null }); this.home = s.users[low(user)]?.home ?? `C:\\Users\\${user}`; this.env = env ?? environment(sys, user);
    this.cwd = cwd ?? (sys.fs.isDir(this.home) ? this.home : "C:\\"); this.pid = s.procs.find(p => p.shell && low(p.user ?? "").endsWith(low(user)))?.pid ?? 4100; this.errors = Object.assign([], { type: "System.Collections.ArrayList" });
    this.scope = new Scope(null, "global"); this.scope.aliases = new Map([...ALIASES].map(([k, to]) => [k, { name: CMDS.get(low(to))?.alias?.find(a => low(a) === k) ?? k, to }])); for (const [k, v] of Object.entries(PREFS)) this.scope.vars.set(low(k), { name: k, value: v }); this.scope.vars.set("psdefaultparametervalues", { name: "PSDefaultParameterValues", value: new Hash() });
  }
  get host() { return this.sys.s.host; }
  get aliases() { return this.scope.aliases; }
  get funcs() { return this.scope.funcs; }
  /** The jobs of this window. The scope is what a shell keeps when it moves to another desk. */
  get jobs() { return this.con.jobs.filter(j => j.scope === this.scope.global); }
  /** A variable of the prompt, or one that the shell itself knows. undefined: there is none. */
  get(name) { const v = this.scope.vars.get(low(name)); return v ? v.none ? null : v.value : autoVar(new Run(this), name); }
  set(name, value) { new Run(this).set(name, value); }
  /** A full path in the file system. Nothing is looked up. */
  abs(text) { let t = String(text).trim().replace(/^["']|["']$/g, ""); const own = this.drives && /^([\w-]+):[\\/]?(.*)$/.exec(t), d = own && this.drives.get(low(own[1])); if (d?.prov === "FileSystem") t = d.root.replace(/\\$/, "") + "\\" + own[2]; if (/^~(?=$|[\\/])/.test(t)) t = this.home + t.slice(1); return this.sys.fs.abs(t, this.fsPlace); }
  /** The folder that programs see, also while the prompt stands in the registry. */
  get fsPlace() { return /^(?:[A-Z]:|\\\\)/i.test(this.cwd) ? this.cwd : this.fsCwd ?? this.home; }
  parse(text) { try { return parse(text); } catch (e) { throw syntax(e, text); } }

  /* ---------- finding commands ---------- */
  /** What a name stands for: { kind, name, def, to }, or null. Order as in real life: alias, function, cmdlet, program. */
  resolve(name, scope = this.scope, depth = 0) {
    const n = String(name).trim(), k = low(n); if (!n) return null; if (/^[\w.]+\\[\w-]+$/.test(n)) { const d = CMDS.get(k.split("\\")[1]); if (d && low(d.module ?? "") === k.split("\\")[0]) return { kind: d.show ?? "Cmdlet", name: d.name, def: d }; }
    const a = scope.alias(k); if (a && depth < 5) { const r = this.resolve(a.to, scope, depth + 1); return { kind: "Alias", name: a.name, to: a.to, def: r?.def ?? null }; }
    const f = scope.func(k); if (f) return { kind: "Function", name: f.name, def: f.def ??= Object.assign(fnDef(f.name, f.sb.ast, f.sb), { module: f.module ?? "" }) }; const d = CMDS.get(k); if (d && this.loadable(d)) return { kind: d.show ?? "Cmdlet", name: d.name, def: d };
    if (/[\\/]/.test(n) || /^[a-z]:/i.test(n)) return this.program(this.abs(n)); const p = this.inPath(k); if (p) return p; const g = CMDS.get("get-" + k); return g && this.loadable(g) ? { kind: "Cmdlet", name: g.name, def: g } : null;
  }
  /** A cmdlet of an optional module exists only when the module is installed. */
  loadable(d) { return !d.needs || !!this.sys.s.mods?.[d.needs] || this.modules.has(low(d.needs)); }
  /** Programs and scripts in the folders of $env:Path */
  inPath(k) {
    const P = (this.env.get("Path") ?? "").split(";").map(x => low(x.trim().replace(/^"|"$/g, "").replace(/\\+$/, ""))).filter(Boolean), stem = k.replace(/\.exe$/, ""), d = NATIVE.get(stem); if (d && !/\.(ps1|cmd|bat)$/.test(k)) { const at = low((d.path ?? "").replace(/\\[^\\]*$/, "")); if (d.always || P.includes(at) && (/^c:\\windows/.test(at) ? this.sys.fs.isDir(at) : this.sys.fs.isFile(d.path))) return { kind: "Application", name: d.name, def: d }; }
    for (const p of P) { if (/^c:\\windows/.test(p) || !this.sys.fs.isDir(p)) continue; for (const x of /\.\w+$/.test(k) ? [k] : [`${k}.ps1`, `${k}.exe`, `${k}.cmd`, `${k}.bat`]) if (this.sys.fs.isFile(`${p}\\${x}`)) return this.program(`${p}\\${x}`); } return null;
  }
  /** A file as a command. */
  program(path) {
    const fs = this.sys.fs, file = [path, `${path}.ps1`, `${path}.exe`, `${path}.cmd`, `${path}.bat`].find(p => fs.isFile(p)); if (!file) { const d = NATIVE.get(low(fs.base(path)).replace(/\.exe$/, "")); return d && low(d.path ?? "").replace(/\.exe$/, "") === low(path).replace(/\.exe$/, "") ? { kind: "Application", name: d.name, def: d } : null; }
    const real = fs.real(file), base = fs.base(real), ext = low(/\.[^.\\]*$/.exec(base)?.[0] ?? ""); if (ext === ".ps1") return { kind: "ExternalScript", name: base, def: { kind: "ExternalScript", name: base, path: real, params: new Map(), simple: true } }; const d = NATIVE.get(low(base).replace(/\.exe$/, "")); if (ext === ".exe" && d) return { kind: "Application", name: d.name, def: d };
    const text = NATIVE.get("notepad"); if (/^\.(txt|log|csv|json|ini|md|conf|config|xml)$/.test(ext) && text) return { kind: "Application", name: base, def: text, args: [real] };
    return { kind: "Application", name: base, def: { kind: "Application", name: base, path: real, run: () => { throw new PSError(ext === ".exe" ? `Program '${base}' failed to run: An error occurred trying to start process '${real}' with working directory '${this.fsPlace}'. The specified executable is not a valid application for this OS platform.` : `This server does not run ${ext || "such"} files.`, { id: "NativeCommandFailed", cat: "ResourceUnavailable", target: base, ex: RT + "ApplicationFailedException" }); } } };
  }
  /** Everything that can be called: [{ kind, name, def, to }] */
  commands() {
    const out = []; for (const a of this.aliases.values()) out.push({ kind: "Alias", name: a.name, to: a.to, def: this.resolve(a.to)?.def ?? null }); for (const f of this.funcs.values()) out.push(this.resolve(f.name) ?? { kind: "Function", name: f.name, def: fnDef(f.name, f.sb.ast, f.sb) }); for (const d of CMDS.values()) if (this.loadable(d)) out.push({ kind: d.show ?? "Cmdlet", name: d.name, def: d });
    const seen = new Set(); for (const [k, d] of NATIVE) { const r = this.inPath(k); if (r && !seen.has(d.name)) { seen.add(d.name); out.push(r); } } for (const p of (this.env.get("Path") ?? "").split(";").filter(p => p && !/^c:\\windows/i.test(p))) for (const { path, node } of this.sys.fs.list(p)) if (/\.ps1$/i.test(node.n)) out.push(this.program(path)); return out;
  }
  /** The error for a name that means nothing here. */
  unknown(typed, run, node) {
    const at = { cmd: typed, ...place(run.src.text, node.s), len: node.e - node.s, file: run.src.file }, k = low(typed), a = this.scope.alias(k); const real = a ? null : REAL.get(k) ?? REAL.get(k.replace(/\.exe$/, "")); if (real) return Object.assign(new PSError(`${real} is a real command, but this server does not have it.`, { id: "NotHere", cat: "NotImplemented", target: typed, ex: RT + "CommandNotFoundException" }), { at });
    const here = [typed, `${typed}.ps1`].find(x => !/[\\/]/.test(x) && this.sys.fs.isFile(this.abs(x)) && /\.(ps1|exe|cmd|bat)$/i.test(x)); if (here) this.con.tip = `\x1b[33;1m[General Feedback]\x1b[0m\n  The command "${typed}" was not found, but does exist in the current location.\n  PowerShell does not load commands from the current location by default\n  (see 'Get-Help about_Command_Precedence').\n\n  If you trust this command, run the following command instead:\n    \x1b[33;1m➤\x1b[0m .\\${here}\n`; else this.con.hooks.notFound?.(typed, this);
    return Object.assign(new PSError(`The term '${a?.to ?? typed}' is not recognized as a name of a cmdlet, function, script file, or executable program.\nCheck the spelling of the name, or if a path was included, verify that the path is correct and try again.`, { id: "CommandNotFoundException", cat: "ObjectNotFound", target: typed, ex: RT + "CommandNotFoundException" }), { at });
  }

  /* ---------- scripts ---------- */
  /** The policy that counts: the first one that is set, from the strictest place down. */
  get execPolicy() { const P = this.sys.s.policy ?? {}; return P.MachinePolicy ?? P.UserPolicy ?? this.policy ?? P.CurrentUser ?? P.LocalMachine ?? "RemoteSigned"; }
  /** May this script run? Throws the error that every beginner meets. */
  async allowed(path, c) {
    const p = low(this.execPolicy), node = this.sys.fs.get(path), url = "https://go.microsoft.com/fwlink/?LinkID=135170", no = why => new PSError(`File ${path} cannot be loaded${why}`, { id: "UnauthorizedAccess", cat: "SecurityError", ex: RT + "PSSecurityException", at: { cmd: c?.typed ?? "" } }), signed = /^# SIG # Begin signature block/m.test(node?.c ?? ""); if (p === "bypass") return;
    if (p === "restricted") throw no(` because running scripts is disabled on this system. For more information, see about_Execution_Policies at ${url}.`); if (!signed && (p === "allsigned" || p === "remotesigned" && node?.zone)) throw no(`. The file ${path} is not digitally signed. You cannot run this script on the current system. For more information about running scripts and setting execution policy, see about_Execution_Policies at ${url}.`);
    if (p === "unrestricted" && node?.zone && c && await c.choose("Security warning", `Run only scripts that you trust. While scripts from the internet can be useful, this script can potentially harm your computer. If you trust this script, use the Unblock-File cmdlet to allow the script to run without this warning message. Do you want to run ${path}?`, [["&Do not run", "Do not run the script."], ["&Run once", "Run the script this time only."], ["&Suspend", "Pause the current pipeline and return to the command prompt."]], 0) !== 1) throw no(" because the user chose not to run it.");
  }
  /** A script file, ready for the binder. */
  script(path) { const text = this.sys.fs.read(path); let ast; try { ast = parse(text); } catch (e) { throw syntax(e, text, path); } ast.src = { text, file: path }; return Object.assign(fnDef(this.sys.fs.base(path), ast, new ScriptBlock(ast, text), "ExternalScript"), { path }); }

  /* ---------- small things ---------- */
  /** The prompt as text. A function called prompt decides, if there is one. */
  async prompt() {
    const at = this.remote ? `[${this.remote}]: ` : "", f = this.scope.func("prompt"); if (!f) return `${at}PS ${this.cwd}> `; const ok = this.ok, last = this.lastExit; let t = ""; try { t = (await new Run(this, { quiet: true, src: f.sb.ast.src ?? { text: "", file: null }, streams: { ...this.con.streams(), 6: (o, x) => { t += x; } }, xray: false }).call(f.sb, { fn: true })).map(x => str(x)).join(""); } catch (e) { if (!(e instanceof PSError)) throw e; t = ""; } this.ok = ok; this.lastExit = last; return at + (t || "PS>");
  }
  /** The same shell again, for something that runs next to it: nothing of its variables or functions comes along. */
  fork() { const s = new Shell(this.sys, this.con, { user: this.user, elevated: this.elevated, cwd: this.fsPlace, env: this.env.copy() }); s.pid = this.pid; s.policy = this.policy; return s; }
  /** What a desk keeps when it moves this shell to another screen. */
  save() { const o = {}; for (const k of ["cwd", "fsCwd", "env", "scope", "errors", "ok", "lastExit", "places", "history", "modules", "brought", "mine", "policy", "title", "user", "elevated", "drives", "trail", "places0"]) if (this[k] !== undefined) o[k] = this[k]; return o; }
  get where() { return pathInfo(this); }
}
/** A parser error with its place, ready to be shown. */
export function syntax(e, text, file = null) { if (!(e instanceof SyntaxErr)) return e; const at = Math.min(e.at, Math.max(0, text.length - (text.endsWith("\n") ? 1 : 0))); return Object.assign(new PSError(e.message, { id: e.id, cat: e.id === "NotHere" ? "NotImplemented" : "ParserError", ex: RT + "ParseException", final: true }), { at: { cmd: "", ...place(text, at), len: e.len, file } }); }

export class Console {
  constructor(io, hooks = {}) { this.io = io; this.hooks = hooks; this.history = []; this.jobs = []; this.screen = null; this.rec = null; this.stack = []; this.scripts = []; this.tip = null; this.lib = {}; }
  /** Text on the screen. kind 2: it belongs to an error. */
  write(text, kind = 1) { if (!text) return; const t = plain(text); if (this.rec) this.rec[kind === 2 ? "err" : "out"] += t; for (const x of this.scripts) x.text += t; this.io.write(text); }
  say(text, kind = 1) { this.flush(); this.write(text, kind); }
  /** Show what a table still holds back. */
  flush() { this.screen?.flush(); }
  streams() { const w = kind => (o, text) => this.say(text, kind); return this.std ??= { 2: w(2), 3: w(1), 4: w(1), 5: w(1), 6: w(1) }; }
  async ask(prompt, o) { this.flush(); const t = plain(prompt); if (this.rec) this.rec.out += t; for (const x of this.scripts) x.text += t; const a = await this.io.readLine(prompt, o); for (const x of this.scripts) x.text += (o?.hidden ? "" : a ?? "") + "\n"; if (this.rec) this.rec.out += "\n"; return a; }
  /** Wait. Time passes on the island too, and jobs go on. */
  async sleep(sys, ms, o = {}) {
    const end = ms === Infinity || ms > 1e9; let r; if (end) r = await this.io.sleep(Infinity, { ...o, poll: async () => { sys.pass(1000); await this.tick(sys); await o.poll?.(); } }); else { r = await this.io.sleep(ms, o); sys.pass(ms); await this.tick(sys); } return r;
  }
  /** Jobs that have something to do now do it. */
  async tick(sys) { await PLUG.turn?.(this, sys); }
}

/** Without these folders Windows does not come back, and this is what stands on the screen then. */
const VITAL = ["C:\\Windows\\System32", "C:\\Windows\\System32\\drivers"], BROKEN = ["", "Recovery", "", "Your PC/Device needs to be repaired", "", "The operating system couldn't be loaded because a required file is missing or contains errors.", "", "File: \\Windows\\system32\\winload.efi", "Error code: 0xc000000f", "", "You'll need to use recovery tools. If you don't have any installation media (like a disc or USB device), contact your PC administrator or PC/Device manufacturer."];
export class Session {
  constructor(sys, io, hooks = {}) { this.sys = sys; this.con = new Console(io, hooks); this.con.session = this; }
  /** Swap in another machine (new mission, rewind, resume). */
  use(sys) { this.sys = sys; this.con.jobs = []; this.con.stack = []; this.con.scripts = []; }
  /** A new PowerShell for this user, with everything their profile sets up. */
  async login(user = PLAYER, { sys = this.sys, profile = true, elevated = true } = {}) {
    const sh = new Shell(sys, this.con, { user, elevated }); if (profile) for (const p of Object.values(profiles(sh))) if (sys.fs.isFile(p)) await this.quietly(sh, `. '${p}'`); return sh;
  }
  /** Run a line that nobody typed: output and errors show, the game does not hear of it. */
  async quietly(sh, line) { const h = this.con.hooks; this.con.hooks = { bug: h.bug }; try { return await this.runSrc(sh, line, undefined, { pass: 0, keep: true }); } finally { this.con.hooks = h; } }
  /** The shell that hears the keyboard: the one behind Enter-PSSession, if there is one. */
  top(sh) { return this.con.stack.at(-1) ?? sh; }

  /** Read a full command, asking for more lines while quotes or blocks are open. */
  async readFull(sh) {
    let src = await this.con.io.readCommand(await sh.prompt(), sh); if (src === null) return null; if (src === false) return { src: "" };
    for (;;) { try { const more = /(?:^|\s)`$/.test(src); if (more) throw new Incomplete("more"); return { src, ast: parse(src) }; } catch (e) { if (!(e instanceof SyntaxErr)) throw e; if (!(e instanceof Incomplete)) return { src, bad: e }; const x = await this.con.io.readCommand(MORE, sh, true); if (x === false) return { src: "" }; if (x === null) return { src, bad: e }; if (x === "" && /\n\s*$/.test(src) && !/^\s*[\s\S]*["'@]\s*$/.test(e.message)) { /* an empty line changes nothing, the block is still open */ } src += "\n" + x; } }
  }
  /** Run one line in a shell and tell the game what happened. Gives back { code, leave, rec }: leave is set when the shell said exit. */
  async runSrc(sh, src, ast, { pass = 4000, keep = false, home = sh } = {}) {
    const con = this.con, old = { rec: con.rec, screen: con.screen }, sys = sh.sys, rec = { line: src, out: "", err: "", ok: true, code: null, sh, objs: [], trace: [], pipes: [] }, began = sys.now; let leave = null, reboot = null; con.rec = rec; con.spins = 0; if (con.io.naps) con.io.naps = 0;
    const screen = con.screen = new Out(t => con.write(t), { cols: con.io.cols, sh, plain: false }), show = v => { const L = v instanceof Fmt ? [].concat(v.src ?? []) : [v]; for (const x of L) if (rec.objs.length < 20000 && x !== null && x !== undefined) rec.objs.push(x); return screen.put(v); };
    const run = new Run(sh, { rec, src: { text: src, file: null }, out: async v => { await show(v); } }), stop = async e => {
      if (e instanceof PSError) { sh.ok = false; run.locate(e, { s: 0, e: src.length }); const r = errorRecord(e, e.at); run.remember(r); con.flush(); con.write(errorText(r) + "\n", 2); } else if (e instanceof Interrupt) { con.flush(); sh.ok = false; rec.stopped = true; } else if (e instanceof Exit) leave = e.code; else if (e instanceof Reboot) reboot = e; else if (!(e instanceof Jump || e instanceof StopUpstream)) { sh.ok = false; con.hooks.bug?.(e, { name: "shell", line: src }); con.flush(); con.write(`\x1b[31;1mThe game tripped over its own feet here. This is a bug in Warm Boot, not a mistake of yours. (${e?.message ?? e})\x1b[0m\n`, 2); }
    };
    for (const x of keep ? [] : con.scripts) x.text += `PS ${sh.cwd}> ${src}\n`;
    try { try { if (ast === undefined) { try { ast = parse(src); } catch (e) { throw syntax(e, src); } } ast.src ??= run.src; if (ast.params || ast.named) await run.with({ xray: true }).call(new ScriptBlock(ast, src), { fn: true, out: run.out }); else await run.block(ast.end); } catch (e) { await stop(e); } try { await screen.end(); } catch (e) { await stop(e); } }
    finally { con.screen = old.screen; }
    const words = src.trim().split(/\s+/); sh.firstWord = words[0] ?? null; sh.lastWord = words.at(-1) ?? null; if (!keep) sh.history.push({ id: (sh.history.at(-1)?.id ?? 0) + 1, line: sh.replay ?? src, start: began, end: sys.now, ok: sh.ok }); delete sh.replay;
    if (con.tip) { con.write("\n" + con.tip); con.tip = null; } rec.ok = sh.ok; rec.code = sh.lastExit; { const i = leave === null ? -1 : con.stack.indexOf(sh); rec.top = i < 0 ? this.top(sh) : con.stack[i - 1] ?? home; } if (!reboot && pass) try { sys.pass(pass); await con.tick(sys); } catch (e) { if (!(e instanceof Reboot)) throw e; reboot = e; }
    rec.boot = !!reboot; try { await con.hooks.after?.(rec); } finally { con.rec = old.rec; } if (reboot) { if (reboot.sys && reboot.sys !== this.sys && reboot.sys.s !== this.sys.s) { this.con.stack = []; } else throw reboot; } return { code: sh.lastExit, leave, rec };
  }
  /** Prompt, run, repeat, until the shell exits. Returns its exit code. */
  async repl(sh) {
    for (;;) {
      const at = this.top(sh), r = await this.readFull(at); if (r === null) return at.lastExit ?? 0; const { src, bad } = r; if (!src.trim()) continue; if (this.con.hooks.hint && /^\s*hint\s*$/i.test(src) && !at.resolve("hint")) { this.con.hooks.hint(); continue; } if (this.con.history.at(-1) !== src) this.con.history.push(src); const x = await this.runSrc(at, src, bad ? undefined : r.ast, { home: sh });
      if (x.leave !== null) { if (at !== sh) { const i = this.con.stack.indexOf(at); if (i >= 0) this.con.stack.splice(i); continue; } return x.leave; }
    }
  }
  /** Off and on again. */
  async coldBoot(kind = "restart", why = "") {
    const { con, sys } = this, s = sys.s, lines = [], say = t => lines.push(t); con.jobs = []; con.stack = []; con.scripts = []; await con.io.effect?.("shutdown", kind); s.procs = []; s.now += 42000; for (const x of sys.all) x.s.now = s.now; s.bootTime = s.now; s.boot = (s.boot ?? 0) + 1; await con.io.effect?.("boot", { kind, why });
    if (VITAL.some(d => !sys.fs.isDir(d))) { s.dead = true; lines.push(...BROKEN); }
    if (!s.dead) for (const { f } of BOOTS) await f(sys, say); for (const t of lines) { con.write(t + "\n"); await con.io.sleep(40, { boot: true }); } const r = { kind, why, lines, dead: !!s.dead }; await con.io.effect?.("booted", r); await con.hooks.booted?.(r); return r;
  }
  /** The console loop: log in, work, survive restarts. Never returns unless the machine is gone for good. */
  async run(sh) {
    for (; ; sh = null) { try { sh ??= await this.login(); await this.repl(sh); await this.con.hooks.leave?.(); this.con.jobs = []; } catch (e) { if (!(e instanceof Reboot)) throw e; const r = await this.coldBoot(e.kind, e.why); if (r.dead) return; } }
  }
}

/** Somebody else runs a line where nobody looks: scheduled tasks, services, pwsh -Command. Gives back { ok, code, out, err, objs }. */
/**
 * write(text, isError): gets everything at once, as it comes.  ask(prompt, o), nap(ms): somebody does look on after all.
 */
export async function runHidden(sys, line, { user = "SYSTEM", cwd, profile = false, con: outer, policy = null, elevated = true, env, write, ask, nap } = {}) {
  let text = ""; const io = { cols: 120, write: t => { text += plain(t); }, readCommand: async () => null, readLine: async () => null, sleep: async () => { io.naps = (io.naps ?? 0) + 1; return io.naps > 500 ? "INT" : undefined; }, edit: async () => 0, page: async t => { text += t; }, live: async () => {}, progress() {}, clear() {}, effect() {} }, s = new Session(sys, io, { bug: outer?.hooks?.bug }); if (ask) io.readLine = ask; if (nap) io.sleep = async ms => { if (ms !== Infinity) { await nap(ms); return undefined; } return "INT"; };
  if (write) { const w = s.con.write.bind(s.con); s.con.write = (t, kind) => { w(t, kind); if (t) write(kind === 2 ? plain(t).replace(/\n$/, "") : plain(t), kind === 2); }; }
  const sh = new Shell(sys, s.con, { user: String(user).split("\\").pop(), elevated, env }); sh.policy = policy; if (cwd && sys.fs.isDir(cwd)) sh.cwd = cwd; if (profile) for (const p of Object.values(profiles(sh))) if (sys.fs.isFile(p)) await s.quietly(sh, `. '${p}'`); let rec = null; s.con.hooks.after = r => { rec = r; }; const x = await s.runSrc(sh, line, undefined, { pass: 0 });
  return { ok: sh.ok, leave: x.leave, code: x.leave ?? (sh.ok ? 0 : sh.lastExit || 1), out: rec?.out ?? text, err: rec?.err ?? "", objs: rec?.objs ?? [], sh };
}
