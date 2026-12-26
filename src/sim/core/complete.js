/**
 * The Tab key: what can stand at this place?
 *
 *   complete(sh, text, pos) -> { options: [{ text, label, kind, hint }], from, to }     the options replace text.slice(from, to)
 *
 * It only looks, it never runs anything. Like the real one it knows commands, parameters, the values some of them take, files, registry keys,
 * variables, and the members of what comes down the pipeline.
 */

import { allParams, findParam, typeOfParam } from "./bind.js";
import { ENUMS, FULL, Hash, PSObj, flat, getProp, isWild, make, typeDef, typeName, wild } from "./objects.js";
import { PSError } from "./errors.js";
import { itemAt, kidsOf, locate, varList } from "../providers.js";
import { allSvcs } from "../services.js";
import { logNames, providers } from "../events.js";
import { ABOUT } from "../cmdlets/help.js";
import { membersOf } from "../cmdlets/objects.js";

const low = s => String(s).toLowerCase(), none = v => v === null || v === undefined, abc = (a, b) => low(a) < low(b) ? -1 : low(a) > low(b) ? 1 : 0, uniq = L => [...new Map(L.map(x => [low(x), x])).values()].sort(abc);
const NOTHING = { options: [], from: 0, to: 0 }, OPS = { eq: "equal", ne: "not equal", gt: "greater than", ge: "greater or equal", lt: "less than", le: "less or equal", like: "fits a pattern with *", notlike: "does not fit the pattern", match: "fits a regular expression", notmatch: "does not fit the regular expression", contains: "the list has this value", notcontains: "the list does not have it", in: "the value is in the list", notin: "the value is not in the list", replace: "replaces text", split: "cuts text into pieces", join: "makes one text of a list", and: "both", or: "one of them", not: "the opposite", is: "is of this type", isnot: "is not of this type", as: "turn into this type", f: "puts values into a text", ceq: "equal, capital letters count", cne: "not equal, capital letters count", clike: "like, capital letters count", cmatch: "match, capital letters count", band: "bits in both", bor: "bits in one of them", bxor: "bits in only one", shl: "bits to the left", shr: "bits to the right", xor: "exactly one of them" };

/* ---------- where are we? ---------- */
/** Reads the text up to the cursor. -> { S: open brackets from the outside to the inside, w: the word at the cursor or null, quote }. Every level has stages, and a stage is a list of words. */
function scan(t) {
  const S = [{ open: "", stages: [[]] }], top = () => S.at(-1), row = () => top().stages.at(-1); let w = null, q = "", i = 0; const shut = () => { if (w) { w.t = t.slice(w.s, i); row().push(w); w = null; } }, fresh = () => { shut(); top().stages = [[]]; };
  const push = open => { w ??= { s: i }; S.push({ open, w, stages: [[]] }); w = null; }, pop = () => { shut(); const x = S.length > 1 ? S.pop() : null; if (x) { w = x.w; w.in = x; } };
  for (; i < t.length; i++) {
    const ch = t[i], nx = t[i + 1]; if (q) { if (ch === "`" && q === '"') { i++; continue; } if (ch === q) { if (nx === q) i++; else q = ""; } continue; } if (ch === "`") { w ??= { s: i }; i++; continue; }
    if (ch === "'" || ch === '"') { w ??= { s: i }; q = ch; continue; } if (ch === "#" && !w) { const n = t.indexOf("\n", i); if (n < 0) return null; i = n - 1; continue; }
    if (/[ \t]/.test(ch)) { if (w && t[i - 1] === ",") { while (/[ \t]/.test(t[i + 1] ?? "")) i++; continue; } shut(); continue; }
    if (ch === "{" || ch === "(") { const w0 = w; push(w0 && /[@$]$/.test(t.slice(w0.s, i)) && t.slice(w0.s, i).length === 1 ? t[i - 1] + ch : ch); continue; } if (ch === "}" || ch === ")") { pop(); continue; }
    if (ch === "|" && nx === "|" || ch === "&" && nx === "&") { fresh(); i++; continue; } if (ch === "|") { shut(); top().stages.push([]); continue; } if (ch === ";" || ch === "\n") { fresh(); continue; } if (ch === "&" && !w) continue;
    if (ch === "=" && !/[<>]/.test(t[i - 1] ?? "")) { const L = row(), v = w ? t.slice(w.s, i) : L.length === 1 ? L[0].t : ""; if (/^(?:\[[\w.\[\]]+\])*\$[\w:.]+[+\-*/]?$/.test(v) || top().open === "@{" || top().open === "@(") { w = null; top().stages = [[]]; continue; } } w ??= { s: i };
  }
  return { S, w, q };
}
const bare = t => t.replace(/^(['"])(.*)\1$/s, "$2");
/** The command of a stage, and the parameter that the next word belongs to. */
function owner(sh, words) {
  const name = bare(words[0]?.t ?? ""); if (!name || /^[$(\[@"']/.test(words[0].t) && !/^['"]/.test(words[0].t)) return null; const r = sh.resolve(name), def = r?.def; if (!def) return { name, def: null, used: new Set(), rest: words.slice(1).map(w => w.t) }; if (def.native || r.kind === "Application") return { name: def.name, def: null, native: def, used: new Set(), rest: words.slice(1).map(w => w.t) };
  const used = new Set(); let at = 0, p = null; for (const w of words.slice(1)) { if (p) { used.add(low(p.name)); p = null; continue; } const m = /^-([a-z?]\w*)(:?)(.*)$/is.exec(w.t); if (!m) { at++; continue; } let x = null; try { x = findParam(def, m[1]); } catch (e) { if (!(e instanceof PSError)) throw e; } if (!x || !x.name || !x.type && x.real) continue; used.add(low(x.name)); if (x.type !== "switch" && !m[3]) p = x; }
  if (!p) { const L = allParams(def).filter(x => x.pos !== undefined && x.pos !== null && !used.has(low(x.name))).sort((a, b) => a.pos - b.pos), P = [...new Set(L.map(x => x.pos))]; p = L.find(x => x.pos === P[at] && !/^scriptblock/i.test(x.type ?? "")) ?? L.find(x => x.pos === P[at] || x.rest) ?? null; } return { name: def.name, def, used, param: p, rest: words.slice(1).map(w => w.t) };
}

/* ---------- what comes down the pipeline ---------- */
const OUT = { "get-process": "System.Diagnostics.Process", "get-service": "System.Service.ServiceController#StartupType", "get-childitem": ["System.IO.FileInfo", "System.IO.DirectoryInfo"], "get-item": ["System.IO.FileInfo", "System.IO.DirectoryInfo"], "get-localuser": "Microsoft.PowerShell.Commands.LocalUser", "get-localgroup": "Microsoft.PowerShell.Commands.LocalGroup", "get-localgroupmember": "Microsoft.PowerShell.Commands.LocalPrincipal", "get-winevent": "System.Diagnostics.Eventing.Reader.EventLogRecord", "get-date": "System.DateTime", "get-command": "System.Management.Automation.CmdletInfo", "get-alias": "System.Management.Automation.AliasInfo", "get-history": "Microsoft.PowerShell.Commands.HistoryInfo", "get-job": "System.Management.Automation.Job", "start-job": "System.Management.Automation.Job", "get-content": "System.String", "select-string": "Microsoft.PowerShell.Commands.MatchInfo", "measure-object": "Microsoft.PowerShell.Commands.GenericMeasureInfo", "group-object": "Microsoft.PowerShell.Commands.GroupInfo", "get-psdrive": "System.Management.Automation.PSDriveInfo", "get-module": "System.Management.Automation.PSModuleInfo", "get-nettcpconnection": "Microsoft.Management.Infrastructure.CimInstance#ROOT/StandardCimv2/MSFT_NetTCPConnection", "get-netipaddress": "Microsoft.Management.Infrastructure.CimInstance#ROOT/StandardCimv2/MSFT_NetIPAddress", "get-netfirewallrule": "Microsoft.Management.Infrastructure.CimInstance#root/standardcimv2/MSFT_NetFirewallRule", "get-scheduledtask": "Microsoft.Management.Infrastructure.CimInstance#Root/Microsoft/Windows/TaskScheduler/MSFT_ScheduledTask" };
export { OPS, OUT };
const SAME = /^(Where-Object|Sort-Object|Tee-Object|Get-Unique|Start-Service|Stop-Service|Restart-Service)$/i;
const sample = T => T === "System.String" ? "" : T === "System.DateTime" ? new Date(0) : make(T, {}), named = v => membersOf(v).filter(m => m.MemberType && !/^Event/.test(String(m.MemberType)));
/** The members of what a stage hands on: [{ Name, MemberType, Definition }]. */
function flows(sh, stage, before) {
  const words = stage[0]; if (!words?.length) return []; const first = words[0].t; if (/^\$/.test(first)) return members(sh, first, null) ?? []; const o = owner(sh, words); if (!o) return []; const k = low(o.name);
  if (SAME.test(o.name) || k === "select-object" && !o.used.has("property") && !o.used.has("expandproperty") && !o.rest.some(w => !/^-/.test(w) && !/^\d+$/.test(w))) return before(); if (k === "import-csv" || k === "foreach-object") return []; const T = OUT[k]; if (!T) return []; const seen = new Map(); for (const t of flat(T)) if (/^System\.(String|DateTime)$/.test(t) || typeDef(t)) for (const m of named(sample(t))) seen.set(low(m.Name), m); return [...seen.values()];
}
const upTo = (sh, ctx, n) => n < 0 ? [] : flows(sh, [ctx.stages[n]], () => upTo(sh, ctx, n - 1));
/** What $_ is here: the nearest braces that stand behind a pipe. */
function itemOf(sh, S) { for (let i = S.length - 1; i > 0; i--) if (S[i].open === "{" || S[i].open === "@{") { const up = S[i - 1], n = up.stages.length - 1; if (n > 0) return upTo(sh, up, n - 1); } return []; }
/** Members of an expression like $x.Name or (Get-Process)[0]. null: no idea. */
function members(sh, base, S, inner) {
  let m = /^\$(\w+)((?:\.\w+|\[-?\d+\])*)$/.exec(base); if (m && /^(_|psitem)$/i.test(m[1])) return S && !m[2] ? itemOf(sh, S) : null;
  if (m) { let v; try { v = sh.get(m[1]); for (const s of m[2].match(/\w+|\[-?\d+\]/g) ?? []) { if (none(v)) return null; v = s[0] === "[" ? flat(v).at(+s.slice(1, -1)) : getProp(v, s); } } catch { return null; } if (none(v)) return null; const L = named(v); if (v instanceof Hash) return [...v.entries().map(([k]) => ({ Name: String(k), MemberType: "Property", Definition: "key" })), ...L]; if (Array.isArray(v) && !none(v[0]) && v[0] instanceof PSObj) return [...named(v[0]), ...L]; return L; }
  if (/^(['"]).*\1$/s.test(base)) return named(""); if (/^\(/.test(base) && inner) return upTo(sh, inner, inner.stages.length - 1); return null;
}

/* ---------- lists of values ---------- */
const HELPERS = sh => sh.commands().filter(r => r.kind !== "Application" && !r.def?.hide).map(r => r.name), users = sh => Object.values(sh.sys.s.users ?? {}).map(u => u.name), props = f => f.filter(m => !/Method/.test(String(m.MemberType))).map(m => ({ text: m.Name, hint: String(m.Definition), kind: "property" }));
/** Values by the noun of the command and the name of the parameter. */
const VALUES = [
  [/-Service$/i, /^Name$/i, sh => allSvcs(sh.sys).map(s => ({ text: s.name, hint: `${s.display} (${s.state})` }))], [/-Service$/i, /^DisplayName$/i, sh => allSvcs(sh.sys).map(s => s.display)], [/-Process$/i, /^(Name|ProcessName)$/i, sh => sh.sys.s.procs.map(p => p.name)], [/-Process$/i, /^Id$/i, sh => sh.sys.s.procs.map(p => ({ text: String(p.pid), hint: p.name }))],
  [/^Get-Help$/i, /^Name$/i, sh => [...HELPERS(sh), ...Object.keys(ABOUT).map(k => `about_${k}`)]], [/^Get-Command$/i, /^Name$/i, HELPERS], [/^Get-Alias$/i, /^Name$/i, sh => [...sh.aliases.values()].map(a => ({ text: a.name, hint: a.to }))], [/-Alias$/i, /^(Definition|Value)$/i, sh => HELPERS(sh)], [/-Module$/i, /^Name$/i, sh => Object.keys(sh.sys.s.mods ?? {})], [/^Get-Command$/i, /^Module$/i, sh => Object.keys(sh.sys.s.mods ?? {})],
  [/^Get-WinEvent$/i, /^(LogName|ListLog)$/i, sh => logNames(sh.sys)], [/^Get-WinEvent$/i, /^ProviderName$/i, sh => { const P = providers(sh.sys); return P instanceof Map ? [...P.keys()] : []; }], [/-LocalUser$/i, /^Name$/i, users], [/-LocalGroup(Member)?$/i, /^(Name|Group)$/i, sh => Object.values(sh.sys.s.groups ?? {}).map(g => g.name)], [/-LocalGroupMember$/i, /^Member$/i, users],
  [/-ScheduledTask(Info)?$/i, /^TaskName$/i, sh => (sh.sys.s.tasks ?? []).map(t => t.name)], [/-Job$/i, /^Name$/i, sh => sh.jobs.map(j => j.name)], [/-Job$/i, /^Id$/i, sh => sh.jobs.map(j => ({ text: String(j.id), hint: `${j.name}: ${j.text}` }))], [/-Variable$/i, /^Name$/i, sh => varList(sh).map(v => v.name)], [/^New-Item$/i, /^(ItemType|Type)$/i, () => ["Directory", "File", "HardLink", "Junction", "SymbolicLink"]],
  [/^(Get|New)-ItemProperty|^Set-ItemProperty/i, /^(PropertyType|Type)$/i, () => ["Binary", "DWord", "ExpandString", "MultiString", "QWord", "String", "Unknown"]], [/^Get-(Verb|Command)$/i, /^Verb$/i, sh => HELPERS(sh).filter(n => /-/.test(n)).map(n => n.split("-")[0])], [/^Get-Command$/i, /^Noun$/i, sh => HELPERS(sh).filter(n => /-/.test(n)).map(n => n.split("-")[1])], [/^New-Object$/i, /^TypeName$/i, () => Object.values(FULL)]
];
const BY_PROP = { "where-object": /^property$/i, "sort-object": /^property$/i, "select-object": /^(property|expandproperty|excludeproperty)$/i, "group-object": /^property$/i, "measure-object": /^property$/i, "format-table": /^(property|groupby)$/i, "format-list": /^(property|groupby)$/i, "format-wide": /^property$/i, "foreach-object": /^membername$/i, "convertto-html": /^property$/i, "get-member": /^name$/i };

const quote = (t, q = "") => q || /[\s()'&;,{}$@`#|]/.test(t) || /^[-\[]/.test(t) ? q === '"' ? `"${t}"` : `'${t.replace(/'/g, "''")}'` : t, fit = (L, stem) => { const re = isWild(stem) ? wild(stem + "*") : null; return L.map(o => typeof o === "string" ? { text: o } : o).filter(o => re ? re.test(o.text) : low(o.text).startsWith(low(stem))); };
/** Files, folders, registry keys and everything else that has a path. */
function paths(sh, word, q, boxes) {
  const t = q ? word.slice(1) : word, cut = /^\w+:$/.test(t) ? t.length : Math.max(t.lastIndexOf("\\"), t.lastIndexOf("/")) + 1, dir = t.slice(0, cut), leaf = t.slice(cut); let L; try { const it = itemAt(sh, locate(sh, dir || ".")); if (!it) return []; L = kidsOf(sh, it, false); } catch (e) { if (!(e instanceof PSError)) throw e; return []; }
  const lead = /^\w+:$/.test(dir) ? dir + "\\" : dir || ".\\"; return fit(L.filter(k => !boxes || k.box).map(k => ({ text: k.name, box: k.box, hint: k.path })), leaf).map(k => ({ text: quote(lead.replace(/\//g, "\\") + k.text, q), label: k.text, kind: k.box ? "folder" : "file", hint: k.hint }));
}
const about = (d, p) => { const a = p.about ?? d.about?.[p.name] ?? ""; return `[${low(p.type ?? "") === "switch" ? "switch" : p.type ?? "Object"}] ${p.name}${a ? `. ${a}` : ""}`; };

/** What fits at the cursor. */
export function complete(sh, text, pos) {
  const left = text.slice(0, pos), X = scan(left); if (!X) return NOTHING; const { S, w, q } = X, ctx = S.at(-1), words = ctx.stages.at(-1).slice(), from = w ? w.s : pos, word = left.slice(from); if (ctx.open === "(" && low(words[1]?.t ?? "") === "in") words.splice(0, 2); while (/^(return|throw|exit|trap)$/i.test(words[0]?.t ?? "")) words.shift(); const give = (options, at = from) => options.length ? { options, from: at, to: pos } : { options: [], from: at, to: pos }; let m;
  /* a variable, also inside "text" */
  if (q !== "'" && (m = /(?:^|[^`\w$])([$@])(\{?)((?:\w+:)?)(\w*)$/.exec(left)) && (m[1] === "$" ? pos - m[0].length >= from - 1 || q : w && word[0] === "@")) {
    const at = pos - m[2].length - m[3].length - m[4].length - 1, scope = low(m[3].slice(0, -1)); if (scope === "env") return give(fit(sh.env.entries().map(([n, v]) => ({ text: n, hint: String(v) })), m[4]).sort((a, b) => abc(a.text, b.text)).map(o => ({ ...o, text: `$${/^\w+$/.test(o.text) ? `env:${o.text}` : `{env:${o.text}}`}`, label: o.text, kind: "variable" })), at);
    const V = fit(varList(sh).filter(v => /^[\w?$^]+$/.test(v.name)).map(v => ({ text: v.name, hint: `[${typeName(v.value) || "null"}] $${v.name}` })), m[4]), more = !m[3] && low("env:").startsWith(low(m[4])) && m[4] ? [{ text: "env:", hint: "Environment variables: $env:Path" }] : []; return give([...V, ...more].map(o => ({ ...o, text: `${m[1]}${m[3]}${o.text}`, label: o.text, kind: "variable" })), at);
  }
  /* a member: $_.Na  (Get-Date).Ye  [Math]::Ro */
  if (!q && (m = /^\[([\w.]+)\]::(\w*)$/.exec(word))) { const T = typeDef(FULL[low(m[1])] ?? m[1]) ?? typeDef(`System.${m[1]}`); if (T) return give(fit([...T.statics.values()].filter(s => s.name !== "from").map(s => ({ text: /\(/.test(s.def ?? "") ? `${s.name}(` : s.name, label: s.name, kind: "method", hint: String(s.def ?? "").split("\n")[0] })).concat((ENUMS.get(low(T.name))?.names ?? []).map(n => ({ text: n }))), m[2]).sort((a, b) => abc(a.text, b.text)), pos - m[2].length); return NOTHING; }
  if (!q && w && (m = /^([$("'][\s\S]*)\.(\w*)$/.exec(word)) && !/^\$\w+:/.test(word)) { const L = members(sh, m[1], S, w.in); if (L) { const meth = x => /Method/.test(String(x.MemberType)); return give(fit([...L.filter(x => !meth(x)).sort((a, b) => abc(a.Name, b.Name)), ...L.filter(meth).sort((a, b) => abc(a.Name, b.Name))].map(x => ({ text: meth(x) ? `${x.Name}(` : x.Name, label: x.Name, kind: meth(x) ? "method" : "property", hint: String(x.Definition).split("\n")[0] })), m[2]), pos - m[2].length); } }
  if (!q && (m = /^\[([\w.]*)$/.exec(word))) return give(fit(uniq(Object.keys(FULL)).map(n => ({ text: n, hint: FULL[n] })), m[1]).map(o => ({ ...o, text: `[${o.text}`, label: o.text, kind: "type" })));
  /* the name of a command */
  if (!words.length) {
    if (ctx.open === "@{" && !/=/.test(left.slice((ctx.w?.s ?? 0)))) return NOTHING; if (/[\\/]|^\.|^~|^\w+:/.test(word) || q) return give(paths(sh, word, q).map(o => ({ ...o, text: /^['"]/.test(o.text) && !/&\s*$/.test(left.slice(0, from)) ? `& ${o.text}` : o.text }))); if (!word) return NOTHING;
    const L = sh.commands().filter(r => !r.def?.hide), seen = new Map(); for (const r of L) { const t = r.kind === "Application" && !/\.\w+$/.test(r.name) ? `${r.name}.exe` : r.name; if (!seen.has(low(t))) seen.set(low(t), { text: t, kind: "command", hint: r.kind === "Alias" ? `Alias for ${r.to}` : r.kind === "Application" ? r.def?.syn ?? r.path ?? "" : r.def?.syn ?? "" }); } return give(fit([...seen.values()], word).sort((a, b) => abc(a.text, b.text)));
  }
  const o = owner(sh, words);
  /* a parameter, or an operator behind a value */
  if (!q && (m = /^-([a-z]\w*)?$/i.exec(word))) {
    const s = m[1] ?? ""; if (!o) return give(fit(Object.keys(OPS).map(k => ({ text: k, hint: OPS[k] })), s).sort((a, b) => abc(a.text, b.text)).map(x => ({ ...x, text: `-${x.text}`, label: `-${x.text}`, kind: "operator" }))); if (!o.def) return NOTHING;
    const P = allParams(o.def).filter(p => !o.used.has(low(p.name)) && !p.hidden), H = P.map(p => ({ text: p.name, hint: about(o.def, p) })); return give(fit(H, s).map(x => ({ ...x, text: `-${x.text}`, label: x.text, kind: "parameter" })));
  }
  /* the value of a parameter */
  if (!o || !o.def) { if (!o && !/[\\/]/.test(word)) return NOTHING; return give(paths(sh, word, q)); } let p = o.param, v = word, at = from; if (!q && (m = /^-(\w+):([\s\S]*)$/.exec(word))) { try { p = findParam(o.def, m[1]); } catch { return NOTHING; } v = m[2]; at = pos - v.length; }
  const c = q ? -1 : v.lastIndexOf(","); if (c >= 0) { const rest = v.slice(c + 1); v = rest.trimStart(); at = pos - v.length; } const open = q || (/^['"]/.test(v) ? v[0] : ""), stem = open ? v.slice(1) : v, k = low(o.name), done = L => give(L.map(x => ({ ...x, text: quote(x.text, open), label: x.label ?? x.text, kind: x.kind ?? "value" })), at);
  if (p) {
    if (BY_PROP[k]?.test(p.name)) { const n = ctx.stages.length - 1; return done(fit(n > 0 ? uniq(props(upTo(sh, ctx, n - 1)).map(x => x.text)).map(t => props(upTo(sh, ctx, n - 1)).find(x => low(x.text) === low(t))) : [], stem)); }
    const E = p.set ?? ENUMS.get(low(typeOfParam(p).replace(/\[\]$/, "")))?.names; if (E) return done(fit(uniq(E), stem)); if (p.type === "bool") return give(fit(["$true", "$false"], v), at); const h = VALUES.find(([n, a]) => n.test(o.name) && a.test(p.name)); if (h) { const L = h[2](sh).map(x => typeof x === "string" ? { text: x } : x); return done(fit(uniq(L.map(x => x.text)).map(t => L.find(x => low(x.text) === low(t))), stem)); }
    if (k === "get-help" && /^parameter$/i.test(p.name) || p.type === "switch") return NOTHING; if (/^(int|long|double|datetime|timespan|scriptblock|hashtable)(\[\])?/i.test(p.type ?? "")) return NOTHING;
  }
  return give(paths(sh, v, open, /^(Set|Push)-Location$/i.test(o.name)), at);
}
