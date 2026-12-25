/**
 * The values that travel through a pipeline, and what PowerShell knows about each of them.
 * There is no machine and no screen in here.
 *
 *   $null            null                       number   JS number: whole = Int32/Int64, with a fraction = Double
 *   $true, $false    boolean                             Num: a number whose type cannot be seen (5.0, [long]5, [decimal]5)
 *   string           string                     array    JS array
 *   @{}, [ordered]   Hash                       date     JS Date. Its UTC fields are the local time of the island
 *   timespan         Span                       enum     Enum: a name and a number (Running = 4)
 *   { ... }          ScriptBlock                [int]    TypeRef
 *   everything else  PSObj: type names and properties
 */

/* ---------- numbers ---------- */
/** A number that carries its type. It calculates and prints like a normal one, but typeof says "object": ask isNum(). */
export class Num extends Number { constructor(v, type = "Double") { super(v); this.type = type; } }
export const isNum = v => typeof v === "number" || v instanceof Number;
export const dbl = v => Number.isInteger(+v) ? new Num(+v, "Double") : +v;
export const long = v => new Num(Math.trunc(+v), "Int64");
export const numType = v => v instanceof Num ? v.type : v instanceof Number ? numType(+v) : Number.isInteger(v) ? v <= 2147483647 && v >= -2147483648 ? "Int32" : Math.abs(v) < 9.2e18 ? "Int64" : "Double" : "Double";

/* ---------- small classes ---------- */
/** One value of an enumeration. Compares with its name and with its number, sorts by its number. */
export class Enum { constructor(type, name, n) { this.type = type; this.name = name; this.n = n; } toString() { return this.name; } valueOf() { return this.n; } }
/** enumType("System.ServiceProcess.ServiceControllerStatus", { Stopped: 1, Running: 4 }) -> { Stopped, Running, of(nameOrNumber), names, type } */
export function enumType(type, names) {
  const E = { type, names: Object.keys(names) }; for (const [k, n] of Object.entries(names)) E[k] = new Enum(type, k, n);
  const L = E.names.map(k => E[k]), flags = L.length > 2 && L.every(e => (e.n & (e.n - 1)) === 0) && L.some(e => e.n > 3);
  const at = n => { const e = L.find(e => e.n === n); if (e || !flags) return e ?? null; const M = L.filter(e => e.n && (n & e.n) === e.n).sort((a, b) => a.n - b.n); return M.reduce((s, e) => s | e.n, 0) === n ? new Enum(type, M.map(e => e.name).join(", ") || "0", n) : null; };
  const word = t => { const k = t.toLowerCase(), M = E.names.filter(x => x.toLowerCase().startsWith(k)), e = M.find(x => x.length === k.length) ?? (M.length === 1 ? M[0] : null); return e ? E[e] : /^[+-]?\d+$/.test(t) ? at(+t) : null; };
  E.of = x => { if (x instanceof Enum) return x; if (isNum(x)) return at(+x); const P = (Array.isArray(x) ? x.map(String) : String(x).split(",")).map(t => word(t.trim())); if (P.includes(null) || !P.length) return null; return P.length === 1 ? P[0] : enumBy(type, P.reduce((s, e) => s | e.n, 0)); }; ENUMS.set(type.toLowerCase(), E); return E;
}
/** The value of an enumeration that has this number. A number without a name shows up as a number, like in .NET. */
export const enumBy = (type, n) => ENUMS.get(type.toLowerCase())?.of(n) ?? new Enum(type, String(n), n);
export const ENUMS = new Map();
/** A length of time in milliseconds. */
export class Span { constructor(ms) { this.ms = +ms; } }
/** @{} and [ordered]@{}. Keys ignore case. A plain hashtable does not keep the order of its keys, [ordered] does. */
export class Hash {
  constructor(pairs = [], ordered = false) { this.m = new Map(); this.ordered = ordered; for (const [k, v] of pairs instanceof Map || Array.isArray(pairs) ? pairs : Object.entries(pairs)) this.set(k, v); }
  static key(k) { return typeof k === "string" ? "s" + k.toLowerCase() : isNum(k) ? "n" + +k : k instanceof Enum ? "e" + k.name : k; }
  get(k) { return this.m.get(Hash.key(k))?.[1]; }
  has(k) { return this.m.has(Hash.key(k)); }
  set(k, v) { const id = Hash.key(k), old = this.m.get(id); this.m.set(id, [old ? old[0] : k, v]); return this; }
  delete(k) { return this.m.delete(Hash.key(k)); }
  clear() { this.m.clear(); }
  get size() { return this.m.size; }
  /** [[key, value], …] in the order PowerShell would show them. */
  entries() { const L = [...this.m.values()]; if (this.ordered) return L; const h = k => { let n = 5381; for (const c of String(k).toLowerCase()) n = (Math.imul(n, 33) ^ c.charCodeAt(0)) >>> 0; return n; }; return L.map(e => [h(e[0]), e]).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
  keys() { return this.entries().map(e => e[0]); }
  values() { return this.entries().map(e => e[1]); }
  [Symbol.iterator]() { return this.entries()[Symbol.iterator](); }
  copy() { return new Hash([...this.m.values()], this.ordered); }
}
/** { ... } ast: from parse.js. text: what stands between the braces. scope: set by GetNewClosure and by functions of a module. */
export class ScriptBlock { constructor(ast, text, scope = null) { this.ast = ast; this.text = text; this.scope = scope; } }
/** A type as a value: [int], [math]. name is the full .NET name. */
export class TypeRef { constructor(name) { this.name = name; } }

/* ---------- objects ---------- */
/**
 * An object with properties. types: full names, the most exact one first.
 * ref: whatever a cmdlet wants to find again later (a pid, a service name, a path). It is never shown.
 */
export class PSObj {
  /* said: the text that it had before it travelled, see wire.js */
  constructor(types, props = {}, ref) { this.types = types; this.m = new Map(); this.ref = ref; for (const [k, v] of props instanceof Map ? props : Object.entries(props)) this.m.set(k.toLowerCase(), { name: k, value: v === undefined ? null : v, kind: "Property" }); }
  /** Own property, or undefined. For alias and calculated properties of the type use getProp(). */
  get(name) { return this.m.get(String(name).toLowerCase())?.value; }
  has(name) { return this.m.has(String(name).toLowerCase()); }
  set(name, value) { const p = this.m.get(name.toLowerCase()); if (p) p.value = value; else this.m.set(name.toLowerCase(), { name, value, kind: "NoteProperty" }); return this; }
  add(name, value, kind = "NoteProperty") { this.m.set(name.toLowerCase(), { name, value, kind }); return this; }
  delete(name) { return this.m.delete(name.toLowerCase()); }
  names() { return [...this.m.values()].map(p => p.name); }
  copy() { const o = new PSObj(this.types.slice(), {}, this.ref); for (const [k, p] of this.m) o.m.set(k, { ...p }); if (this.said !== undefined) o.said = this.said; return o; }
}
export const CUSTOM = "System.Management.Automation.PSCustomObject";
/** [pscustomobject]@{ ... } */
export function pso(props = {}, type) { const o = new PSObj([...(type ? [type] : []), CUSTOM, "System.Object"], props); for (const p of o.m.values()) p.kind = "NoteProperty"; return o; }
/** An object of a type that was described with defType(). */
export const make = (type, props, ref) => new PSObj([type, ...baseOf(type)], props, ref);
export const isCustom = v => v instanceof PSObj && v.types.includes(CUSTOM);

/* ---------- what is known about types ---------- */
const TYPES = new Map();
const baseOf = type => TYPES.get(type.toLowerCase())?.base ?? ["System.Object"];
const low = o => new Map(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), { name: k, ...v }]));
/**
 * Describe a .NET type. All parts are optional, and a second call adds to the first.
 *
 *   defType("System.Diagnostics.Process", {
 *     base:    ["System.ComponentModel.Component", "System.Object"],
 *     props:   { Id: "int", StartTime: "datetime", Length: ["int", v => v.length] },   // type for Get-Member, and a getter when the object does not carry the value itself
 *     alias:   { Name: "ProcessName", WS: "WorkingSet64" },                            // AliasProperty
 *     script:  { CPU: ["System.Object", o => …] },                                     // ScriptProperty: calculated
 *     methods: { Kill: ["void Kill()", (self, args, c) => …] },                        // c: the context of the running command, may be async. One line per form. "\n~4" at the end: the real one takes up to 4 values, this server does not
 *     statics: { Now: ["datetime", c => …], Round: ["double Round(double value, int digits)", (args, c) => …] },   // [type]::Name. A definition with brackets makes it a method
 *     str:     o => "text",                // "$object"
 *     list:    ["Id", "Handles", "CPU"],   // what Format-List shows without *
 *     view:    { … }                       // how it looks on the screen, see format.js
 *   })
 */
export function defType(name, d) {
  const id = name.toLowerCase(), t = TYPES.get(id) ?? { name, base: ["System.Object"], props: new Map(), alias: new Map(), script: new Map(), methods: new Map(), statics: new Map() };
  const text = d => { const m = typeof d === "string" ? /\n~(\d+)$/.exec(d) : null; return m ? { def: d.slice(0, m.index), far: +m[1] } : { def: d }; };
  const pair = o => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, Array.isArray(v) ? { ...text(v[0]), fn: v[1] } : text(v)]));
  if (d.base) t.base = d.base; for (const k of ["props", "script", "methods", "statics"]) for (const [n, v] of low(pair(d[k]))) t[k].set(n, v);
  for (const [k, v] of Object.entries(d.alias ?? {})) t.alias.set(k.toLowerCase(), { name: k, to: v }); for (const k of ["str", "list", "view", "short"]) if (d[k] !== undefined) t[k] = d[k]; TYPES.set(id, t); return t;
}
export const typeDef = name => TYPES.get(String(name).toLowerCase()) ?? null;

const VAL = ["System.ValueType", "System.Object"];
/** Full type names of any value, the most exact one first. */
export function typeNames(v) {
  if (v === null || v === undefined) return []; if (v instanceof PSObj) return v.types;
  if (typeof v === "string") return ["System.String", "System.Object"]; if (typeof v === "boolean") return ["System.Boolean", ...VAL]; if (isNum(v)) return [`System.${numType(v)}`, ...VAL];
  if (Array.isArray(v)) return [v.type ?? "System.Object[]", "System.Array", "System.Object"]; if (v instanceof Hash) return [v.ordered ? "System.Collections.Specialized.OrderedDictionary" : "System.Collections.Hashtable", "System.Object"];
  if (v instanceof Date) return ["System.DateTime", ...VAL]; if (v instanceof Span) return ["System.TimeSpan", ...VAL]; if (v instanceof Enum) return [v.type, "System.Enum", ...VAL];
  if (v instanceof ScriptBlock) return ["System.Management.Automation.ScriptBlock", "System.Object"]; if (v instanceof TypeRef) return ["System.RuntimeType", "System.Reflection.TypeInfo", "System.Type", "System.Reflection.MemberInfo", "System.Object"]; return ["System.Object"];
}
export const typeName = v => typeNames(v)[0] ?? "";
/** The descriptions that apply to a value, the most exact one first. */
export const defsOf = v => typeNames(v).map(typeDef).filter(Boolean);
const find = (v, part, name) => { for (const d of defsOf(v)) { const x = d[part].get(name); if (x) return x; } return null; };
export const methodOf = (v, name) => find(v, "methods", String(name).toLowerCase());

/** The value of a property. undefined: there is no such property. An array hands the question to its members. */
export function getProp(v, name) {
  if (v === null || v === undefined) return undefined; const n = String(name).toLowerCase(); if (v instanceof Enum && n === "value__") return v.n;
  if (v instanceof PSObj && v.m.has(n)) { const p = v.m.get(n); return p.kind === "ScriptProperty" && typeof p.value === "function" ? p.value(v) : p.value; }
  if (v instanceof Hash) { if (v.has(name)) return v.get(name); if (n === "count") return v.size; if (n === "keys") return v.keys(); if (n === "values") return v.values(); if (n === "isreadonly" || n === "isfixedsize" || n === "issynchronized") return false; }
  const a = find(v, "alias", n); if (a) return getProp(v, a.to); const s = find(v, "script", n); if (s?.fn) return s.fn(v); const p = find(v, "props", n); if (p?.fn) return p.fn(v);
  if (Array.isArray(v)) { if (n === "count" || n === "length") return v.length; const out = []; let any = false; for (const x of v) { const y = getProp(x, name); if (y !== undefined) { any = true; if (Array.isArray(y)) out.push(...y); else out.push(y); } } return any ? out.length === 1 ? out[0] : out : undefined; }
  if (n === "count" || n === "length") return 1; return undefined;
}
/** Every property as { name, value, kind, def }, in the order `Format-List *` shows them. */
export function propsOf(v) {
  if (v === null || v === undefined) return []; const out = [], seen = new Set(), put = (name, kind, def, get) => { const id = name.toLowerCase(); if (!seen.has(id)) { seen.add(id); out.push({ name, kind, def, get value() { return get(); } }); } };
  if (!isCustom(v)) for (const d of defsOf(v)) { for (const a of d.alias.values()) put(a.name, "AliasProperty", a.to, () => getProp(v, a.to) ?? null); for (const s of d.script.values()) put(s.name, "ScriptProperty", s.def, () => s.fn ? s.fn(v) : getProp(v, s.name) ?? null); }
  if (v instanceof PSObj) for (const p of v.m.values()) put(p.name, p.kind, find(v, "props", p.name.toLowerCase())?.def, () => getProp(v, p.name));
  for (const d of defsOf(v)) for (const p of d.props.values()) if (p.fn) put(p.name, "Property", p.def, () => p.fn(v)); return out;
}

/* ---------- text ---------- */
const two = n => String(n).padStart(2, "0");
/** A number the way .NET prints it. */
export function numStr(v) { if (v?.exact) return v.exact; const x = +v; if (Number.isNaN(x)) return "NaN"; if (x === Infinity) return "∞"; if (x === -Infinity) return "-∞"; const big = Math.abs(x) >= 1e15 && numType(v) === "Double" || x !== 0 && Math.abs(x) < 1e-4, s = Object.is(x, -0) ? "-0" : big ? x.toExponential() : String(x), m = /^(-?[\d.]+)e([+-])(\d+)$/.exec(s); if (m) return `${m[1]}E${m[2]}${m[3].padStart(2, "0")}`; return s; }
/** 1.02:03:04.5000000, the usual text of a TimeSpan. */
export function spanStr(s) { let ms = Math.abs(s.ms); const d = Math.floor(ms / 864e5); ms -= d * 864e5; const h = Math.floor(ms / 36e5); ms -= h * 36e5; const m = Math.floor(ms / 6e4); ms -= m * 6e4; const sec = Math.floor(ms / 1000), f = Math.round((ms - sec * 1000) * 1e4); return `${s.ms < 0 ? "-" : ""}${d ? d + "." : ""}${two(h)}:${two(m)}:${two(sec)}${f ? "." + String(f).padStart(7, "0") : ""}`; }
/** A value as text, as in "$value". ofs: what stands between the items of an array. */
export function str(v, ofs = " ") {
  if (v === null || v === undefined) return ""; if (typeof v === "string") return v; if (typeof v === "boolean") return v ? "True" : "False"; if (isNum(v)) return Math.abs(+v) === Infinity ? +v > 0 ? "Infinity" : "-Infinity" : numStr(v);
  if (Array.isArray(v)) return v.map(x => str(x, ofs)).join(ofs); if (v instanceof Date) return `${two(v.getUTCMonth() + 1)}/${two(v.getUTCDate())}/${v.getUTCFullYear()} ${two(v.getUTCHours())}:${two(v.getUTCMinutes())}:${two(v.getUTCSeconds())}`;
  if (v instanceof Span) return spanStr(v); if (v instanceof Enum) return v.name; if (v instanceof ScriptBlock) return v.text; if (v instanceof TypeRef) return SHORT[v.name] ?? v.name;
  if (v.said !== undefined) return v.said; for (const d of defsOf(v)) if (d.str) return d.str(v); if (isCustom(v)) return v.m.size ? `@{${[...v.m.values()].map(p => { const x = getProp(v, p.name); return `${p.name}=${Array.isArray(x) ? typeName(x) : isCustom(x) ? "" : str(x, ofs)}`; }).join("; ")}}` : ""; return typeName(v);
}
/** Short names of types, as in [int], and back. */
export const FULL = { valuetype: "System.ValueType",
  int: "System.Int32", int32: "System.Int32", long: "System.Int64", int64: "System.Int64", short: "System.Int16", uint: "System.UInt32", uint32: "System.UInt32", ulong: "System.UInt64", uint64: "System.UInt64", byte: "System.Byte", double: "System.Double", float: "System.Single", single: "System.Single", decimal: "System.Decimal",
  string: "System.String", char: "System.Char", bool: "System.Boolean", switch: "System.Management.Automation.SwitchParameter", datetime: "System.DateTime", timespan: "System.TimeSpan", array: "System.Array", object: "System.Object", psobject: "System.Management.Automation.PSObject", pscustomobject: CUSTOM,
  hashtable: "System.Collections.Hashtable", ordered: "System.Collections.Specialized.OrderedDictionary", scriptblock: "System.Management.Automation.ScriptBlock", regex: "System.Text.RegularExpressions.Regex", version: "System.Version", guid: "System.Guid", uri: "System.Uri", ipaddress: "System.Net.IPAddress", xml: "System.Xml.XmlDocument", math: "System.Math", convert: "System.Convert",
  type: "System.Type", void: "System.Void", securestring: "System.Security.SecureString", pscredential: "System.Management.Automation.PSCredential", bigint: "System.Numerics.BigInteger", environment: "System.Environment", console: "System.Console", cultureinfo: "System.Globalization.CultureInfo", mailaddress: "System.Net.Mail.MailAddress", adsi: "System.DirectoryServices.DirectoryEntry", wmi: "System.Management.ManagementObject", ciminstance: "Microsoft.Management.Infrastructure.CimInstance", psmoduleinfo: "System.Management.Automation.PSModuleInfo", errorrecord: "System.Management.Automation.ErrorRecord"
};
export const SHORT = Object.fromEntries(Object.entries(FULL).filter(([k]) => !/^(int32|int64|uint32|uint64|single|math|convert|environment|console|errorrecord|psmoduleinfo)$/.test(k)).map(([k, v]) => [v, k]));
/** "int[]" or "Math" or "System.IO.FileInfo" -> the full name. */
/** The full name of a type. Like the real one, it also looks for System.Name. */
export function fullType(n) { const s = n.trim(), m = /^(.*)\[\]$/.exec(s); if (m) return fullType(m[1]) + "[]"; const k = s.toLowerCase(); if (FULL[k]) return FULL[k]; return typeDef(s)?.name ?? typeDef("System." + s)?.name ?? ENUMS.get(k)?.type ?? ENUMS.get("system." + k)?.type ?? s; }

/* ---------- true, equal, before ---------- */
export function truthy(v) { if (v === null || v === undefined) return false; if (typeof v === "boolean") return v; if (typeof v === "string") return v.length > 0; if (isNum(v)) return +v !== 0; if (v instanceof Enum) return v.n !== 0; if (Array.isArray(v)) return v.length === 0 ? false : v.length === 1 ? truthy(v[0]) : true; return true; }
/** Text to number, or null when it is not one. Knows 0x1F, 1KB and blanks around it. */
export function toNum(s, plain = false) {
  const t = String(s).trim(); if (t === "") return 0; let m = /^([+-]?)0x([0-9a-f]+)$/i.exec(t); if (m) { const w = m[2].length, n = parseInt(m[2], 16), low = !plain && (w === 8 && n > 0x7fffffff ? n - 2 ** 32 : w === 16 && n >= 2 ** 63 ? long(Number(BigInt.asIntN(64, BigInt("0x" + m[2])))) : null); return (m[1] === "-" ? -1 : 1) * (low || n); }
  m = /^([+-]?(?:\d[\d,]*\.?\d*|\.\d+)(?:e[+-]?\d+)?)(d|l)?(kb|mb|gb|tb|pb)?$/i.exec(t); if (!m || plain && (m[2] || m[3])) return null;
  const n = +m[1].replace(/,/g, "") * ({ kb: 2 ** 10, mb: 2 ** 20, gb: 2 ** 30, tb: 2 ** 40, pb: 2 ** 50 }[m[3]?.toLowerCase()] ?? 1); return m[2]?.toLowerCase() === "l" ? long(n) : m[2] ? new Num(n, "Decimal") : /[.e]/i.test(m[1]) ? dbl(n) : n;
}
const coll = { a: new Intl.Collator("en", { sensitivity: "accent" }), v: new Intl.Collator("en", { sensitivity: "variant" }) };
export const cmpStr = (a, b, cs = false) => Math.sign(cs ? coll.v.compare(a, b) : coll.a.compare(a, b));
/** Turn b into the kind of thing that a is. undefined: that does not work. */
function like(a, b) {
  if (typeof a === "string") return str(b); if (isNum(a)) { if (isNum(b)) return +b; if (typeof b === "boolean") return +b; if (b === null) return 0; if (b instanceof Enum) return b.n; const n = typeof b === "string" ? toNum(b) : null; return n === null ? undefined : +n; }
  if (typeof a === "boolean") return truthy(b); if (a instanceof Date) return b instanceof Date ? b : isNum(b) ? fromTicks(+b) : (typeof b === "string" ? parseDate(b) : null) ?? undefined; if (a instanceof Span) return b instanceof Span ? b : isNum(b) ? new Span(+b / 1e4) : (typeof b === "string" && parseSpan(b)) || undefined;
  if (a instanceof Enum) { if (b instanceof Enum) return b.n; if (isNum(b)) return +b; return ENUMS.get(a.type.toLowerCase())?.of(str(b))?.n ?? (str(b).toLowerCase() === a.name.toLowerCase() ? a.n : undefined); } return b;
}
/** Two versions, as [major, minor, …], or null. */
const ver = v => v instanceof PSObj && /Version$/.test(v.types[0]) ? ["Major", "Minor", "Build", "Revision", "Patch"].map(k => +(v.get(k) ?? -1)) : null;
/** The order of two values, as -lt and Sort-Object see it: -1, 0, 1. null when they cannot be compared. */
export function cmp(a, b, cs = false) {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : isNum(b) && +b < 0 ? 1 : -1; if (b === null || b === undefined) return isNum(a) && +a < 0 ? -1 : 1;
  if (a instanceof PSObj && ver(a)) { const x = ver(a), y = ver(b) ?? str(b).split(".").map(Number); if (y.some(Number.isNaN)) return null; for (let i = 0; i < x.length; i++) { const d = x[i] - (y[i] ?? -1); if (d) return Math.sign(d); } return 0; }
  const c = like(a, b); if (c === undefined) return null; if (typeof a === "string") return cmpStr(a, c, cs); if (isNum(a) || typeof a === "boolean") return Math.sign(+a - +c); if (a instanceof Date) return Math.sign(a - c); if (a instanceof Span) return Math.sign(a.ms - c.ms); if (a instanceof Enum) return Math.sign(a.n - c); return a === b ? 0 : cmpStr(str(a), str(b), cs);
}
/** -eq between two single values. */
export function eq(a, b, cs = false) {
  if (a === null || a === undefined) return b === null || b === undefined; if (b === null || b === undefined) return false; if (typeof a === "string") { const t = str(b); return cs ? a === t : a.toLowerCase() === t.toLowerCase(); }
  if (a instanceof PSObj) { if (a === b) return true; if (ver(a)) return cmp(a, b) === 0; return !(b instanceof PSObj) || defsOf(a).some(d => d.str) ? str(a).toLowerCase() === str(b).toLowerCase() : false; } if (a instanceof TypeRef) return b instanceof TypeRef && a.name === b.name; if (a instanceof Hash || a instanceof ScriptBlock || Array.isArray(a)) return a === b;
  return cmp(a, b, cs) === 0;
}
/** * ? [a-z] as a regular expression. */
export function wild(pattern, cs = false) { let r = ""; for (let i = 0; i < pattern.length; i++) { const c = pattern[i]; if (c === "`" && i + 1 < pattern.length) r += pattern[++i].replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"); else if (c === "*") r += "[\\s\\S]*"; else if (c === "?") r += "[\\s\\S]"; else if (c === "[") { const j = pattern.indexOf("]", i + 2); if (j < 0) { r += "\\["; continue; } r += `[${pattern.slice(i + 1, j).replace(/\\/g, "\\\\")}]`; i = j; } else r += c.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"); } return new RegExp(`^${r}$`, cs ? "" : "i"); }
export const isWild = s => /[*?[]/.test(s);
/** What a value becomes when it is sent down a pipeline: arrays fall apart, everything else stays in one piece. */
export const flat = v => v === undefined ? [] : Array.isArray(v) ? v : [v];

/* ---------- dates ---------- */
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Hours between the island and UTC. */
export const ZONE = 8;
const STD = { d: "M/d/yyyy", D: "dddd, MMMM d, yyyy", t: "h:mm tt", T: "h:mm:ss tt", g: "M/d/yyyy h:mm tt", G: "M/d/yyyy h:mm:ss tt", f: "dddd, MMMM d, yyyy h:mm tt", F: "dddd, MMMM d, yyyy h:mm:ss tt", s: "yyyy-MM-ddTHH:mm:ss", u: "yyyy-MM-dd HH:mm:ssZ", m: "MMMM d", M: "MMMM d", y: "MMMM yyyy", Y: "MMMM yyyy", o: "yyyy-MM-ddTHH:mm:ss.fffffffK", O: "yyyy-MM-ddTHH:mm:ss.fffffffK", r: "ddd, dd MMM yyyy HH:mm:ss 'GMT'", R: "ddd, dd MMM yyyy HH:mm:ss 'GMT'" };
/** A date with a .NET format: "yyyy-MM-dd", "d", "HH:mm" … */
export function fmtDate(d, f = "G") {
  f = f.length === 1 ? STD[f] ?? f : f.replace(/^%/, ""); const Y = d.getUTCFullYear(), M = d.getUTCMonth(), D = d.getUTCDate(), h = d.getUTCHours(), z = `${ZONE < 0 ? "-" : "+"}${two(Math.abs(ZONE))}`;
  return f.replace(/'([^']*)'|"([^"]*)"|\\(.)|y+|M+|d+|H+|h+|m+|s+|f+|F+|t+|z+|K/g, (x, q, q2, e) => {
    if (q !== undefined) return q; if (q2 !== undefined) return q2; if (e !== undefined) return e; const n = x.length; switch (x[0]) {
      case "y": return n <= 2 ? n === 1 ? String(Y % 100) : two(Y % 100) : String(Y).padStart(n, "0"); case "M": return n === 1 ? String(M + 1) : n === 2 ? two(M + 1) : n === 3 ? MONTHS[M].slice(0, 3) : MONTHS[M]; case "d": return n === 1 ? String(D) : n === 2 ? two(D) : n === 3 ? DAYS[d.getUTCDay()].slice(0, 3) : DAYS[d.getUTCDay()];
      case "H": return n === 1 ? String(h) : two(h); case "h": return n === 1 ? String(h % 12 || 12) : two(h % 12 || 12); case "m": return n === 1 ? String(d.getUTCMinutes()) : two(d.getUTCMinutes()); case "s": return n === 1 ? String(d.getUTCSeconds()) : two(d.getUTCSeconds());
      case "f": return (String(d.getUTCMilliseconds()).padStart(3, "0") + "0000").slice(0, n); case "F": return (String(d.getUTCMilliseconds()).padStart(3, "0") + "0000").slice(0, n).replace(/0+$/, ""); case "t": return n === 1 ? (h < 12 ? "A" : "P") : h < 12 ? "AM" : "PM"; case "K": return d.kind === "Utc" ? "Z" : d.kind === "Unspecified" ? "" : `${z}:00`; case "z": return n === 1 ? `${ZONE < 0 ? "-" : "+"}${Math.abs(ZONE)}` : n === 2 ? z : `${z}:00`; default: return `${z}:00`;
    }
  });
}
/** Text to date, or null. Month first, as on this server (en-US). now: for a time without a date. */
export function parseDate(s, now = null) {
  const t = String(s).trim(); let m, Y, M, D, rest = ""; if (!t) return null;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]+(.*))?$/.exec(t))) [Y, M, D, rest] = [+m[1], +m[2], +m[3], m[4]]; else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:[T ,]+(.*))?$/.exec(t))) [Y, M, D, rest] = [m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2], m[4]];
  else if ((m = /^(?:[A-Za-z]+,?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?(?:,?\s+(\d{1,2}:.*))?$/.exec(t)) && mon(m[1])) [Y, M, D, rest] = [m[3] ? +m[3] : (now ?? new Date(0)).getUTCFullYear(), mon(m[1]), +m[2], m[4]]; else if ((m = /^(?:[A-Za-z]+,?\s+)?(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s,-]+(\d{4})(?:\s+(.*))?$/.exec(t)) && mon(m[2])) [Y, M, D, rest] = [+m[3], mon(m[2]), +m[1], m[4]];
  else if (/^\d{1,2}(:\d\d){1,2}(\.\d+)?\s*([ap]m)?$/i.test(t) || /^\d{1,2}\s*[ap]m$/i.test(t)) { const b = now ?? new Date(0); [Y, M, D, rest] = [b.getUTCFullYear(), b.getUTCMonth() + 1, b.getUTCDate(), t]; } else return null;
  let H = 0, i = 0, S = 0, ms = 0, off = null; if (rest) { m = /^(\d{1,2})(?::(\d\d))?(?::(\d\d)(?:\.(\d{1,7}))?)?\s*([ap]m)?\s*(Z|GMT|UTC|[+-]\d\d:?\d\d)?$/i.exec(rest.trim()); if (!m) return null; H = +m[1]; i = +(m[2] ?? 0); S = +(m[3] ?? 0); ms = m[4] ? Math.floor(+`0.${m[4]}` * 1000) : 0; if (m[5]) H = H % 12 + (/p/i.test(m[5]) ? 12 : 0); if (m[6]) off = /^[+-]/.test(m[6]) ? (m[6][0] === "-" ? -1 : 1) * (+m[6].slice(1, 3) * 60 + +m[6].slice(-2)) : 0; }
  if (M < 1 || M > 12 || D < 1 || D > new Date(Date.UTC(Y, M, 0)).getUTCDate() || H > 23 || i > 59 || S > 59) return null; return Object.assign(new Date(Date.UTC(Y, M - 1, D, H, i, S, ms) + (off === null ? 0 : ZONE * 36e5 - off * 6e4)), { kind: off === null ? "Unspecified" : "Local" });
}
const mon = w => { const i = MONTHS.findIndex(x => x.toLowerCase().startsWith(w.toLowerCase().slice(0, 3)) && x.toLowerCase().startsWith(w.toLowerCase())); return i + 1; };
/** The date that lies this many ticks (0.0001 ms) behind the year 1. */
export const fromTicks = n => new Date(n / 1e4 - 62135596800000);
const WORD = /^(am?|pm?|t|z|gmt|utc|ad|(mon|tues?|wed(nes)?|thu(rs)?|fri|satur|sat|sun)(day)?|jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(tember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/i;
/** What .NET says about a text that is no date. */
export const notDate = s => { const m = [...s.matchAll(/[A-Za-z]+/g)].find(m => !WORD.test(m[0])); return m ? `The string '${s}' was not recognized as a valid DateTime. There is an unknown word starting at index '${m.index}'.` : `String '${s}' was not recognized as a valid DateTime.`; };
/** … and about a text that is no length of time. */
export const notSpan = s => parseSpan(s) === false ? `The TimeSpan string '${s}' could not be parsed because at least one of the numeric components is out of range or contains too many digits.` : `String '${s}' was not recognized as a valid TimeSpan.`;
/** "1.02:03:04" or "2:30" or "5" (days) to a Span. null: that is no time. false: a part of it is too large, like in 25:00. */
export function parseSpan(s) {
  const m = /^(-?)(?:(\d+)\.(?=\d+:))?(\d+)(?::(\d+))?(?::(\d+))?(?::(\d+))?(?:\.(\d{1,7}))?$/.exec(String(s).trim()); if (!m) return null; let d = +(m[2] ?? 0), L = m.slice(3, 7).filter(x => x !== undefined).map(Number);
  if (L.length < 3 && m[7] || L.length === 4 && m[2]) return null; if (L.length === 1 || L.length === 4) [d, ...L] = L; else if (L.length === 3 && L[0] > 23 && !m[2]) [d, ...L] = L;
  const [H = 0, M = 0, S = 0] = L; return d > 10675199 || H > 23 || M > 59 || S > 59 ? false : new Span((m[1] ? -1 : 1) * (d * 864e5 + H * 36e5 + M * 6e4 + S * 1000 + (m[7] ? +`0.${m[7]}` * 1000 : 0)));
}
