/** The operators: + - * / % .. -f -eq -gt -like -match -split -join -replace and their relatives. */
import { Enum, Hash, Num, PSObj, ScriptBlock, Span, TypeRef, cmp, dbl, enumBy, eq, fmtDate, isCustom, isNum, long, numStr, numType, str, toNum, truthy, typeName, wild } from "./objects.js";
import { PSError, badNumber } from "./errors.js";
import { cast, evenRound, isType } from "./convert.js";

/* ---------- regular expressions ---------- */
const RX = new Map();
/** A .NET pattern as a JavaScript one. flags: "" or "i". What JavaScript cannot do is said, not guessed. */
export function netRegex(pattern, flags = "i") {
  const id = flags + "/" + pattern; if (RX.has(id)) return RX.get(id); let p = String(pattern), f = new Set(flags); const lead = /^\(\?([imsnx]+)(?:-([imsnx]+))?\)/.exec(p); if (lead) { for (const c of lead[1]) if ("ims".includes(c)) f.add(c); for (const c of lead[2] ?? "") f.delete(c); p = p.slice(lead[0].length); }
  if (/\(\?>|[*+?}]\+/.test(p.replace(/\\./g, "x").replace(/\[[^\]]*\]/g, "x"))) throw new PSError(`This island's regex engine does not know atomic groups. Real PowerShell does: ${pattern}`, { cat: "NotImplemented" });
  const wrong = (why, at) => new PSError(`Invalid pattern '${pattern}' at offset ${at}. ${why}`, { id: "System.Text.RegularExpressions.RegexParseException", cat: "OperationStopped", ex: "System.Text.RegularExpressions.RegexParseException" });
  for (const m of p.matchAll(/\\(.)/gsu)) if (/[\p{L}_]/u.test(m[1]) && !/[aAbBcdDefGknpPrsStuvwWxzZ]/.test(m[1])) throw wrong(`Unrecognized escape sequence \\${m[1]}.`, m.index + 2 + String(pattern).length - p.length);
  p = p.replace(/\\A/g, "(?<![\\s\\S])").replace(/\\z/g, "(?![\\s\\S])").replace(/\\Z/g, "(?=\\n?(?![\\s\\S]))").replace(/\(\?'(\w+)'/g, "(?<$1>").replace(/\(\?#[^)]*\)/g, "").replace(/\[:(\w+):\]/g, (x, n) => ({ digit: "\\d", alpha: "a-zA-Z", alnum: "a-zA-Z\\d", space: "\\s" }[n] ?? x));
  let r; try { r = new RegExp(p, [...f].join("") + (/\\p\{/i.test(p) ? "u" : "")); } catch (e) {
    const m = String(e.message), n = p.length, why = /Unterminated character class/.test(m) ? `Unterminated [] set.` : /Unterminated group/.test(m) ? "Not enough )'s." : /Unmatched '\)'/.test(m) ? "Too many )'s." : /Nothing to repeat/.test(m) ? "Quantifier '*' following nothing." : /\\ at end/.test(m) ? "Illegal \\ at end of pattern." : "Unrecognized grouping construct.";
    throw wrong(why, /Nothing/.test(m) ? 1 : n);
  } if (RX.size > 400) RX.clear(); RX.set(id, r); return r;
}
/** $1 ${name} $& $$ in a replacement, .NET style. */
function fill(rep, m) { return rep.replace(/\$(?:(\d{1,2})|\{(\w+)\}|([$&`'_]))/g, (x, n, name, c) => { if (n !== undefined) return +n < m.length ? m[+n] ?? "" : x; if (name !== undefined) return /^\d+$/.test(name) ? m[+name] ?? x : m.groups && name in m.groups ? m.groups[name] ?? "" : x; return c === "$" ? "$" : c === "&" ? m[0] : c === "`" ? m.input.slice(0, m.index) : c === "'" ? m.input.slice(m.index + m[0].length) : m.input; }); }
const every = r => new RegExp(r.source, r.flags.includes("g") ? r.flags : r.flags + "g");
/** by: a text with $1 in it, or an async function that gets the match (a script block). */
export async function replaceText(text, pattern, by, flags = "i") {
  const r = every(netRegex(pattern, flags)); if (typeof by === "string") { let out = "", at = 0; for (const m of text.matchAll(r)) { out += text.slice(at, m.index) + fill(by, m); at = m.index + m[0].length; } return out + text.slice(at); }
  let out = "", at = 0; for (const m of text.matchAll(r)) { out += text.slice(at, m.index) + await by(m); at = m.index + m[0].length; } return out + text.slice(at);
}
/** -split with a pattern, a maximum and options. Groups in the pattern show up in the result, as in .NET. */
export function splitText(text, pattern = null, max = 0, flags = "i", simple = false) {
  if (pattern === null) return text.trim().split(/\s+/).filter(Boolean); if (pattern === "") return ["", ...text, ""]; const r = every(simple ? new RegExp(pattern.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"), flags) : netRegex(pattern, flags)), M = [...text.matchAll(r)].filter(m => m[0] !== "" || (m.index > 0 && m.index < text.length)), out = [];
  if (max < 0) { let keep = M.slice(max + 1 || M.length); if (max === -1) keep = []; let at = 0; for (const m of keep) { out.push(text.slice(at, m.index), ...m.slice(1).filter(x => x !== undefined)); at = m.index + m[0].length; } out.push(text.slice(at)); return out; }
  let at = 0; for (const m of M) { if (max > 0 && out.length >= max - 1) break; out.push(text.slice(at, m.index), ...m.slice(1).filter(x => x !== undefined)); at = m.index + m[0].length; } out.push(text.slice(at)); return out;
}
/** $Matches as a hashtable. */
export function matches(m) { const h = new Hash(); const names = m.groups ? Object.keys(m.groups) : [], named = new Set(names.map(n => m.groups[n])); let k = 0; for (let i = 0; i < m.length; i++) { if (m[i] === undefined) continue; if (i && names.length && named.has(m[i])) { k++; if (k <= names.length) continue; } h.set(i, m[i]); } for (const n of names) if (m.groups[n] !== undefined) h.set(n, m.groups[n]); return h; }

/* ---------- numbers as text ---------- */
const group = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
/** toFixed for any number of digits, and without the 1e21 surprise. */
const fixed = (x, d) => { const a = Math.abs(x); return a >= 1e21 ? BigInt(Math.round(a)).toString() + (d ? "." + "0".repeat(d) : "") : a.toFixed(Math.min(d, 100)); };
/** x with d digits behind the point for a format like 0.0: .NET takes 15 digits of it, and half goes up. */
const half = (x, d) => { const [m, e] = x.toExponential(14).split("e"), n = BigInt(m.replace(".", "")), k = 14 - +e - d, s = String(k <= 0 ? n * 10n ** BigInt(-k) : (n + 5n * 10n ** BigInt(k - 1)) / 10n ** BigInt(k)).padStart(d + 1, "0"); return d ? `${s.slice(0, -d)}.${s.slice(-d)}` : s; };
/** A number with a .NET format: N2 D3 X P1 C F2 E3 G, or your own like #,##0.00 */
export function fmtNum(v, f = "") {
  const x = +v; if (!f) return numStr(v); if (!Number.isFinite(x)) return numStr(v); const m = /^([a-z])(\d{0,3})$/i.exec(f), neg = x < 0;
  if (m) {
    const c = m[1], p = m[2] === "" ? null : +m[2]; switch (c.toUpperCase()) {
      case "N": { const [i, d] = fixed(x, p ?? 2).split("."), s = group(i) + (d ? "." + d : ""); return (neg && /[1-9]/.test(s) ? "-" : "") + s; } case "F": { const s = fixed(x, p ?? 2); return (neg && /[1-9]/.test(s) ? "-" : "") + s; }
      case "D": if (!Number.isInteger(x) || v instanceof Num && v.type === "Double") throw new PSError("Error formatting a string: Format specifier was invalid..", { id: "FormatError", cat: "InvalidOperation" }); return (neg ? "-" : "") + String(Math.abs(x)).padStart(p ?? 0, "0");
      case "X": { if (!Number.isInteger(x)) throw new PSError("Error formatting a string: Format specifier was invalid..", { id: "FormatError", cat: "InvalidOperation" }); const h = (neg ? BigInt.asUintN(numType(v) === "Int64" ? 64 : 32, BigInt(x)) : BigInt(x)).toString(16); return (c === "X" ? h.toUpperCase() : h).padStart(p ?? 0, "0"); } case "B": return BigInt(x).toString(2).padStart(p ?? 0, "0");
      case "P": { const [i, d] = fixed(x * 100, p ?? 2).split("."); return `${neg ? "-" : ""}${group(i)}${d ? "." + d : ""}%`; } case "C": { const [i, d] = fixed(x, p ?? 2).split("."); return `${neg ? "-" : ""}$${group(i)}${d ? "." + d : ""}`; }
      case "E": { const [a, e] = Math.abs(x).toExponential(p ?? 6).split("e"); return `${neg ? "-" : ""}${a}${c}${e[0]}${e.slice(1).padStart(3, "0")}`; } case "G": case "R": return p ? numStr(+x.toPrecision(p)) : numStr(v);
    }
    throw new PSError("Error formatting a string: Format specifier was invalid..", { id: "FormatError", cat: "InvalidOperation" });
  }
  const S = f.split(";"), use = S.length > 1 && neg ? S[1] || S[0] : S.length > 2 && x === 0 ? S[2] : S[0], sign = neg && !(S.length > 1 && S[1]) ? "-" : ""; let y = Math.abs(x); const bare = use.replace(/"[^"]*"|'[^']*'|\\./g, ""); if (bare.includes("%")) y *= 100; const tail = /,+(?=\.|$)/.exec(bare.replace(/[^0#,.]/g, "")); if (tail) y /= 1000 ** tail[0].length;
  const core = bare.replace(/[^0#.,]/g, ""), [ci, cd = ""] = core.split("."), minD = (/^[0#]*0/.exec(cd)?.[0] ?? "").length, [i0, d0 = ""] = (Number.isInteger(y) ? fixed : half)(y, cd.length).split("."); let d = d0.slice(0, minD) + d0.slice(minD).replace(/0+$/, ""), i = i0.replace(/^0+/, "").padStart((ci.match(/0/g) ?? []).length, "0"); if (/[0#],+[0#]/.test(ci)) i = group(i);
  let done = false, out = ""; for (let k = 0; k < use.length; k++) { const c = use[k]; if (c === '"' || c === "'") { const e = use.indexOf(c, k + 1); out += use.slice(k + 1, e); k = e; } else if (c === "\\") out += use[++k] ?? ""; else if (/[0#.,]/.test(c)) { if (!done) { out += i + (d ? "." + d : ""); done = true; } } else out += c; } return sign + out;
}
/** One value with a format, as "{0:format}" does it. */
export function fmtValue(v, f = "") {
  if (v === null || v === undefined) return ""; if (!f) return Array.isArray(v) ? typeName(v) : str(v) && v instanceof Date ? fmtDate(v, "G") : str(v); if (isNum(v)) return fmtNum(v, f); if (v instanceof Date) return fmtDate(v, f);
  if (v instanceof Span) { if (/^[cgG]$/.test(f)) return str(v); const a = Math.abs(v.ms), P = { d: Math.floor(a / 864e5), h: Math.floor(a / 36e5) % 24, m: Math.floor(a / 6e4) % 60, s: Math.floor(a / 1e3) % 60 }; return f.replace(/\\(.)|'([^']*)'|d+|h+|m+|s+|f+/g, (x, e, q) => e !== undefined ? e : q !== undefined ? q : x[0] === "f" ? (String(Math.floor(a % 1000)).padStart(3, "0") + "0000").slice(0, x.length) : String(P[x[0]]).padStart(x.length, "0")); }
  if (v instanceof Enum) return /^[dx]$/i.test(f) ? String(v.n) : v.name; return str(v);
}
/** "{0,-10} {1:N2}" -f a, b */
export function formatOp(text, args) {
  const bad = why => { throw new PSError(`Error formatting a string: ${why}.`, { id: "FormatError", cat: "InvalidOperation", ex: "System.FormatException" }); }; let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]; if (c === "}" ) { if (text[i + 1] === "}") { out += "}"; i++; continue; } bad("Input string was not in a correct format. Failure to parse near offset " + i + ". Unexpected closing brace without a corresponding opening brace"); } if (c !== "{") { out += c; continue; } if (text[i + 1] === "{") { out += "{"; i++; continue; }
    const m = /^\{\s*(\d+)\s*(?:,\s*(-?\d+)\s*)?(?::((?:[^{}]|\{\{|\}\})*))?\}/.exec(text.slice(i)); if (!m) bad(`Input string was not in a correct format. Failure to parse near offset ${i + 1}. Expected an ASCII digit`); if (+m[1] >= args.length) bad("Index (zero based) must be greater than or equal to zero and less than the size of the argument list.");
    const s = fmtValue(args[+m[1]], m[3] ?? ""), w = +(m[2] ?? 0); out += w < 0 ? s.padEnd(-w) : s.padStart(w); i += m[0].length - 1;
  } return out;
}

/* ---------- arithmetic ---------- */
const RANK = { Byte: 0, SByte: 0, Int16: 0, UInt16: 0, Int32: 1, UInt32: 2, Int64: 3, UInt64: 3, Single: 5, Decimal: 4, Double: 6 };
const wrap = (r, t) => t === "Double" || t === "Single" || !Number.isFinite(r) ? dbl(r) : whole(r + 0, t), whole = (r, t) => t === "Double" || t === "Single" || !Number.isFinite(r) ? dbl(r) : t === "Decimal" ? new Num(+r.toPrecision(16), "Decimal") : !Number.isInteger(r) ? r : t === "Int64" || t === "UInt32" || t === "UInt64" ? Math.abs(r) > 9.22e18 ? dbl(r) : numType(r) === "Int64" ? r : new Num(r, "Int64") : numType(r) === "Int32" ? r : dbl(r);
const both = (a, b) => { const x = numType(a), y = numType(b); return RANK[x] >= RANK[y] ? RANK[x] < 1 ? "Int32" : x : y; };
/** One side of an operator as a number, null when it can never be one. A text that is no number is an error, and the error names the type of the other side. */
const number = (v, other = null) => { if (isNum(v)) return v; if (v === null) return 0; if (typeof v === "boolean") return +v; if (v instanceof Enum) return v.n; if (typeof v !== "string") return null; const n = toNum(v); if (n === null) throw badNumber(v, isNum(other) ? typeName(other) : "System.Int32"); return n; };
const NAME = { "+": "op_Addition", "-": "op_Subtraction", "*": "op_Multiply", "/": "op_Division", "%": "op_Modulus", band: "op_BitwiseAnd", bor: "op_BitwiseOr", bxor: "op_ExclusiveOr", shl: "op_LeftShift", shr: "op_RightShift" }, METHOD = "System.Management.Automation.MethodException", SPAN = "System.TimeSpan";
const noOp = (a, op) => new PSError(`Method invocation failed because [${isCustom(a) ? "System.Management.Automation.PSObject" : typeName(a)}] does not contain a method named '${op}'.`, { id: "MethodNotFound", cat: "InvalidOperation", target: op });
/** b, the way an operator of .NET wants to have it: a date plus a length of time. */
const wants = (b, op, type) => { try { return cast(b, type); } catch (e) { throw new PSError(`Cannot convert argument "1", with value: "${b instanceof Date ? fmtDate(b, "G") : Array.isArray(b) ? typeName(b) : str(b)}", for "${NAME[op]}" to type "${type}": "${e.message}"`, { id: "MethodArgumentConversionInvalidCastArgument", ex: METHOD }); } };
const span = ms => { if (!Number.isFinite(ms)) throw new PSError("TimeSpan overflowed because the duration is too long.", { id: "System.OverflowException", cat: "OperationStopped", ex: "System.OverflowException" }); return new Span(ms); };

function arith(op, a, b) {
  if (a === null && (op === "+" || op === "*")) return op === "+" ? b : null;
  if (typeof a === "string" && op === "+") return a + str(b); if (Array.isArray(a) && op === "+") return Array.isArray(b) ? [...a, ...b] : [...a, b];
  if (typeof a === "string" && op === "*") { const n = +cast(b, "int"); if (n < 0) throw new PSError("Specified argument was out of the range of valid values. (Parameter 'times')", { id: "System.ArgumentOutOfRangeException", cat: "OperationStopped", ex: "System.ArgumentOutOfRangeException" }); return a.repeat(n); }
  if (Array.isArray(a) && op === "*") { const n = +cast(b, "uint32"), out = []; for (let i = 0; i < n; i++) out.push(...a); return out; }
  if (a instanceof Hash && op === "+") { if (!(b instanceof Hash)) throw new PSError("A hash table can only be added to another hash table.", { id: "AddHashTableToNonHashTable", cat: "InvalidOperation" }); const h = a.copy(); for (const [k, v] of b.entries()) { if (h.has(k)) throw new PSError(`Item has already been added. Key in dictionary: '${str(k)}'  Key being added: '${str(k)}'`, { id: "System.ArgumentException", cat: "OperationStopped", ex: "System.ArgumentException" }); h.set(k, v); } return h; }
  if (a instanceof Date) {
    if (op === "+") return new Date(+a + wants(b, op, SPAN).ms); if (op !== "-") throw noOp(a, NAME[op]); if (b instanceof Date) return new Span(a - b); if (b instanceof Span) return new Date(a - b.ms);
    throw new PSError(b === null || Array.isArray(b) ? 'Cannot find an overload for "op_Subtraction" and the argument count: "2".' : 'Multiple ambiguous overloads found for "op_Subtraction" and the argument count: "2".', { id: "MethodCountCouldNotFindBest", ex: METHOD });
  }
  if (a instanceof Span) { if (op === "%") throw noOp(a, NAME[op]); if (op === "/" && b instanceof Span) return dbl(a.ms / b.ms); const y = wants(b, op, op === "+" || op === "-" ? SPAN : "System.Double"); return span(op === "+" ? a.ms + y.ms : op === "-" ? a.ms - y.ms : op === "*" ? a.ms * +y : a.ms / +y); }
  if (a instanceof Enum && op !== "/" && op !== "%") { const y = typeof b === "string" ? cast(b, a.type).n : number(b); if (y === null) throw noOp(b, NAME[op]); return enumBy(a.type, op === "+" ? a.n + +y : op === "-" ? a.n - +y : a.n * +y); }
  if (typeof a === "boolean" && op === "*") throw b === null || isNum(b) || typeof b === "boolean" ? new PSError(`The operation '[System.Boolean] * [${b === null ? "$null" : typeName(b)}]' is not defined.`, { id: "NotADefinedOperationForType", cat: "InvalidOperation" }) : noOp(b, NAME[op]);
  const x = number(a, b); if (x === null) throw noOp(a, NAME[op]); if (b instanceof Span && (op === "+" || op === "-")) return arith(op, cast(x, SPAN), b); if (b instanceof Date && op === "+") wants(b, op, SPAN);
  const y = number(b, a); if (y === null) throw noOp(b, NAME[op]); const t = both(x, y);
  if (op === "/" || op === "%") { if (+y === 0 && t !== "Double" && t !== "Single") throw new PSError("Attempted to divide by zero.", { id: "RuntimeException", ex: RT, inner: new PSError("Attempted to divide by zero.", { ex: "System.DivideByZeroException" }) }); const r = op === "/" ? +x / +y : +x % +y; return op === "/" && !Number.isInteger(r) && RANK[t] < 4 ? r : wrap(r, t); }
  return wrap(op === "+" ? +x + +y : op === "-" ? +x - +y : +x * +y, t);
}
/** -band -bor -bxor -shl -shr */
function bits(k, a, b) {
  const side = (v, other) => { if (typeof v === "string" && other instanceof Enum) return BigInt(cast(v, other.type).n); const n = number(v, isNum(other) && numType(other) === "Int64" ? other : null); if (n === null) throw noOp(v, NAME[k]); return BigInt(evenRound(+n)); }, x = side(a, b), y = side(b, a), big = isNum(a) && numType(a) === "Int64" || !/^sh/.test(k) && isNum(b) && numType(b) === "Int64";
  const r = k === "band" ? x & y : k === "bor" ? x | y : k === "bxor" ? x ^ y : big ? BigInt.asIntN(64, k === "shl" ? x << (y & 63n) : x >> (y & 63n)) : BigInt.asIntN(32, k === "shl" ? x << (y & 31n) : x >> (y & 31n)); return a instanceof Enum ? enumBy(a.type, Number(r)) : big ? long(Number(r)) : Number(r);
}
const RT = "System.Management.Automation.RuntimeException";
/** 1..5, 5..1, 'a'..'e' */
export function range(a, b) { const one = v => typeof v === "string" && [...v].length === 1 && !/\d/.test(v); if (one(a) && one(b)) { const x = a.charCodeAt(0), y = b.charCodeAt(0); return range(x, y).map(n => String.fromCharCode(n)); } const x = +cast(a, "int"), y = +cast(b, "int"), n = Math.abs(y - x) + 1; if (n > 5e5) throw new PSError(`That range has ${n} numbers. This server gives up at 500000, a real one would only get slow.`, { cat: "LimitsExceeded" }); return Array.from({ length: n }, (_, i) => x <= y ? x + i : x - i); }

/* ---------- comparing ---------- */
const TWO = {
  eq: (a, b, cs) => eq(a, b, cs), ne: (a, b, cs) => !eq(a, b, cs), gt: (a, b, cs) => order(a, b, cs) > 0, ge: (a, b, cs) => order(a, b, cs) >= 0, lt: (a, b, cs) => order(a, b, cs) < 0, le: (a, b, cs) => order(a, b, cs) <= 0,
  like: (a, b, cs) => wild(str(b), cs).test(str(a)), notlike: (a, b, cs) => !wild(str(b), cs).test(str(a)), match: (a, b, cs) => netRegex(rx(b), cs ? "" : "i").test(str(a)), notmatch: (a, b, cs) => !netRegex(rx(b), cs ? "" : "i").test(str(a))
};
const rx = b => b instanceof PSObj && /Regex$/.test(typeName(b)) ? b.get("Pattern") : str(b);
/** Only some kinds of values have an order. The right side turns into the kind of the left one, or -gt is an error. */
function order(a, b, cs) {
  if (a === null || b === null || typeof a === "string" || typeof a === "boolean") return cmp(a, b, cs);
  if (!(isNum(a) || a instanceof Date || a instanceof Span || a instanceof Enum || /^System\.(Version|Guid|Management\.Automation\.SemanticVersion)$/.test(typeName(a)))) throw new PSError(isCustom(a) ? `Cannot compare "${str(a)}" to "${str(b)}" because the objects are not the same type or the object "${str(a)}" does not implement "IComparable".` : `Cannot compare "${a instanceof TypeRef ? a.name : str(a)}" because it is not IComparable.`, { id: isCustom(a) ? "PSObjectCompareTo" : "NotIcomparable", cat: "InvalidOperation" });
  if (isNum(a) ? typeof b === "string" && toNum(b) === null : a instanceof Enum && typeof b === "string") b = isNum(a) ? cast(b, typeName(a)) : cast(b, a.type);
  else if (!(isNum(a) && (isNum(b) || typeof b === "string" || typeof b === "boolean" || b instanceof Enum))) try { b = cast(b, typeName(a)); } catch (e) { throw new PSError(`Could not compare "${str(a)}" to "${str(b)}". Error: "${e.message}"`, { id: "ComparisonFailure", cat: "InvalidOperation" }); }
  return cmp(a, b, cs) ?? 0;
}
/** b as a list, the way -contains and -in look at it. */
const list = v => Array.isArray(v) ? v : [v];

/**
 * a op b, for op like "+", "-gt", "-notlike", "-csplit". Arrays on the left filter.
 * hooks.matches(hash): sets $Matches. hooks.call(scriptblock, match): for -replace with a script block.
 */
export async function binary(op, a, b, hooks = {}) {
  op = op.toLowerCase(); if ("+-*/%".includes(op)) return arith(op, a, b); if (op === "..") return range(a, b); let k = op.replace(/^-/, ""), cs = false;
  switch (k) {
    case "f": return formatOp(str(a), Array.isArray(b) ? b : [b]); case "and": return truthy(a) && truthy(b); case "or": return truthy(a) || truthy(b); case "xor": return truthy(a) !== truthy(b); case "is": return isType(a, b); case "isnot": return !isType(a, b); case "as": try { return cast(a, b?.name ?? str(b)); } catch { return null; } case "join": return list(a).map(x => str(x)).join(str(b));
    case "band": case "bor": case "bxor": case "shl": case "shr": return bits(k, a, b);
  }
  if (/^[ci](eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|split)$/.test(k)) { cs = k[0] === "c"; k = k.slice(1); }
  if (k === "contains") return list(a).some(x => eq(x, b, cs)); if (k === "notcontains") return !list(a).some(x => eq(x, b, cs)); if (k === "in") return list(b).some(x => eq(x, a, cs)); if (k === "notin") return !list(b).some(x => eq(x, a, cs));
  if (k === "replace") { const [p, r = ""] = Array.isArray(b) ? b : [b]; try { netRegex(rx(p), cs ? "" : "i"); } catch (e) { throw e?.cat === "OperationStopped" ? new PSError(`The regular expression pattern ${str(p)} is not valid.`, { id: "InvalidRegularExpression", cat: "InvalidOperation" }) : e; } const one = x => replaceText(x instanceof Date ? fmtDate(x, "G") : str(x), rx(p), r instanceof ScriptBlock ? m => hooks.call(r, m) : str(r), cs ? "" : "i"); if (Array.isArray(b) && b.length > 2) throw new PSError("The -ireplace operator allows only two elements to follow it, not " + b.length + ".", { id: "BadReplaceArgument", cat: "InvalidOperation" }); if (!Array.isArray(a)) return one(a); const out = []; for (const x of a) out.push(await one(x)); return out; }
  if (k === "split") { const [p, n = 0, o = ""] = Array.isArray(b) ? b : [b], out = []; for (const x of list(a)) { if (p instanceof ScriptBlock) { let w = ""; for (const ch of str(x)) if (await hooks.test(p, ch)) { out.push(w); w = ""; } else w += ch; out.push(w); } else out.push(...splitText(str(x), str(p), +n, cs ? "" : "i", /simplematch/i.test(str(o)))); } return out; }
  const f = TWO[k]; if (!f) throw new PSError(`${op} is an operator that this server does not have.`, { cat: "NotImplemented" });
  if (Array.isArray(a)) { const L = a.filter(x => f(x, b, cs)); return /like$/.test(k) ? L.map(x => str(x)) : L; } const r = f(a, b, cs); if (r && k === "match") { const m = netRegex(rx(b), cs ? "" : "i").exec(str(a)); if (m) hooks.matches?.(matches(m)); } return r;
}
/** -x, +x, !x, -bnot x, and -split, -join in front of their value */
export function unary(op, v) {
  switch (op.toLowerCase()) {
    case "!": case "-not": return !truthy(v); case "-": { if (v instanceof Span) return new Span(-v.ms); const n = number(v); if (n === null) throw noOp(v, "op_UnaryNegation"); return arith("-", 0, n); } case "+": { const n = number(v); if (n === null) throw noOp(v, "op_UnaryPlus"); return n; }
    case "-bnot": return v instanceof Enum ? enumBy(v.type, ~v.n) : numType(v) === "Int64" ? long(-v - 1) : ~+cast(v, "int"); case "-split": case "-isplit": case "-csplit": return list(v).flatMap(x => splitText(str(x))); case "-join": return list(v).map(x => str(x)).join("");
  } throw new Error(op);
}
