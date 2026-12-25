/** Conversions: [int]"5", [datetime]"2026-06-21", and everything a parameter does to its value. */
import { CUSTOM, ENUMS, Enum, Hash, Num, PSObj, ScriptBlock, Span, TypeRef, dbl, fmtDate, fromTicks, fullType, isCustom, isNum, long, make, notDate, notSpan, numStr, numType, parseDate, parseSpan, pso, str, toNum, truthy, typeDef, typeName, typeNames } from "./objects.js";
import { PSError, badNumber } from "./errors.js";
import { netRegex } from "./ops.js";

const RANGE = { "System.Byte": [0, 255], "System.SByte": [-128, 127], "System.Int16": [-32768, 32767], "System.UInt16": [0, 65535], "System.Int32": [-2147483648, 2147483647], "System.UInt32": [0, 4294967295], "System.Int64": [-9223372036854775808, 9223372036854775807], "System.UInt64": [0, 18446744073709551615] };
/** Half goes to the even neighbour, like in .NET: 2.5 -> 2, 3.5 -> 4. */
export const evenRound = x => { const f = Math.floor(x), d = x - f; return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f; };
const wrong = (text, id = "InvalidCastParseTargetInvocation") => new PSError(text, { id, cat: "InvalidArgument", ex: "System.Management.Automation.PSInvalidCastException" });
/** Values of this kind never turn into that type. */
const no = (v, type) => v === null ? wrong(`Cannot convert null to type "${type}".`, "nullToObjectInvalidCast") : wrong(`Cannot convert the "${Array.isArray(v) ? typeName(v) : v instanceof TypeRef ? v.name : str(v)}" value of type "${typeName(v)}" to type "${type}".`, "ConvertToFinalInvalidCastException");
/** The text or the number does not fit, and .NET says why. */
const unfit = (v, type, why, id) => wrong(`Cannot convert value "${v instanceof Date ? fmtDate(v, "G") : str(v)}" to type "${type}". Error: "${why}"`, id);
/** Dates and true/false have a way to other types, but not to this one. whole: name the types with their namespace. */
const never = (v, type, whole) => unfit(v, type, `Invalid cast from '${typeName(v).slice(whole ? 0 : 7)}' to '${type.slice(whole ? 0 : 7)}'.`, "InvalidCastIConvertible");

/** A whole number with the right type on it. */
const typed = (r, type) => { const t = type.slice(7); return t === "Int32" || numType(r) === t ? r : t === "Int64" ? long(r) : new Num(r, t); };
function whole(v, type) {
  if (v === null || typeof v === "boolean") return typed(+v, type); if (v instanceof Enum) return typed(v.n, type); if (v instanceof Date) throw never(v, type); if (!isNum(v) && typeof v !== "string") throw no(v, type);
  const [a, b] = RANGE[type]; let n = isNum(v) ? +v : toNum(v, true); if (n === null) throw badNumber(v, type); if (a < 0 && typeof v === "string" && /^\s*0x/i.test(v) && +n > b && +n <= 2 * b + 1) n = +n + 2 * a;
  const r = evenRound(+n), t = type.slice(7); if (r < a || r > b || Number.isNaN(r)) throw unfit(v, type, `Value was either too large or too small for ${{ Byte: "an unsigned byte", SByte: "a signed byte" }[t] ?? (t[0] === "U" ? "a " : "an ") + t}.`, isNum(v) ? "InvalidCastIConvertible" : "InvalidCastFromStringToInteger"); return typed(r, type);
}
function broken(v, type) {
  const of = n => type === "System.Decimal" ? new Num(+n, "Decimal") : type === "System.Single" ? new Num(+Math.fround(+n).toPrecision(7), "Single") : dbl(n); if (v === null || typeof v === "boolean") return of(+v); if (v instanceof Enum) return of(v.n); if (v instanceof Date) throw never(v, type); if (!isNum(v) && typeof v !== "string") throw no(v, type);
  const n = isNum(v) ? +v : /^\s*[+-]?(∞|infinity)\s*$/i.test(v) ? v.includes("-") ? -Infinity : Infinity : toNum(v, true); if (n === null) throw badNumber(v, type); return of(n);
}

/** A version as an object: 7.6.0 */
export function version(s, type = "System.Version") { const [major = 0, minor = 0, build = -1, revision = -1] = String(s).split(/[.-]/).map(Number); return make(type, type.endsWith("SemanticVersion") ? { Major: major, Minor: minor, Patch: build < 0 ? 0 : build, PreReleaseLabel: null, BuildLabel: null } : { Major: major, Minor: minor, Build: build, Revision: revision }); }

/**
 * Turn a value into a type. type: a short or a full name, "int[]" as well. Throws a PSError with the real text.
 * now: for a time without a date.
 */
export function cast(v, type, { now = null } = {}) {
  const T = /^System\./.test(type) ? type : fullType(type); if (/\[\]$/.test(T)) { if (v === null) return null; const of = T.slice(0, -2), L = Array.isArray(v) ? v : [v]; if (of === "System.Object") return L; if (of === "System.Char" && typeof v === "string") return [...v].map(c => cast(c, of)); if (of === "System.Byte" && typeof v === "string") throw badNumber(v, of); const out = L.map(x => cast(x, of, { now })); return Object.assign(out, { type: `${of}[]` }); }
  if (RANGE[T]) return whole(v, T);
  switch (T) {
    case "System.Object": case "System.Management.Automation.PSObject": return v;
    case "System.String": return Array.isArray(v) ? v.map(x => str(x)).join(" ") : str(v);
    case "System.Double": case "System.Decimal": case "System.Single": return broken(v, T);
    case "System.Boolean": return truthy(v);
    case "System.Management.Automation.SwitchParameter": if (v === null || typeof v === "boolean") return v === true; throw no(v, T);
    case "System.Char": { if (v !== null && typeof v !== "string" && !isNum(v)) throw no(v, T); const s = isNum(v) ? String.fromCharCode(+v) : str(v); if ([...s].length !== 1) throw unfit(s, T, "String must be exactly one character long."); return s; }
    case "System.DateTime": { if (v instanceof Date) return v; if (typeof v === "boolean") throw never(v, T); if (isNum(v) && Number.isInteger(+v)) return fromTicks(+v); if (!isNum(v) && typeof v !== "string") throw no(v, T); const s = str(v), d = parseDate(s, now); if (!d) throw unfit(s, T, notDate(s), "InvalidCastParseTargetInvocationWithFormatProvider"); return d; }
    case "System.TimeSpan": { if (v instanceof Span) return v; if (typeof v === "boolean" || v instanceof Date) throw never(v, T, true); if (isNum(v) && Number.isInteger(+v)) return new Span(+v / 1e4); if (!isNum(v) && typeof v !== "string") throw no(v, T); const t = str(v), s = parseSpan(t); if (!s) throw unfit(t, T, notSpan(t), "InvalidCastParseTargetInvocationWithFormatProvider"); return s; }
    case "System.Array": return v === null ? null : Array.isArray(v) ? v : [v];
    case "System.Collections.Hashtable": case "System.Collections.IDictionary": if (v instanceof Hash || v === null) return v; throw no(v, "System.Collections.Hashtable");
    case "System.Collections.Specialized.OrderedDictionary": if (v instanceof Hash) return new Hash([...v.m.values()], true); throw no(v, T);
    case CUSTOM: if (v instanceof Hash) { const o = pso(); for (const [k, x] of v.ordered ? v.entries() : v.entries()) o.add(str(k), x); return o; } return v;
    case "System.Management.Automation.ScriptBlock": if (v instanceof ScriptBlock) return v; if (v === null) return null; throw no(v, T);
    case "System.Type": case "System.RuntimeType": if (v instanceof TypeRef) return v; { const n = fullType(str(v)); if (known(n)) return new TypeRef(n); throw no(v, "System.Type"); }
    case "System.Version": case "System.Management.Automation.SemanticVersion": { if (v === null || v instanceof PSObj && /Version$/.test(typeName(v))) return v; if (!isNum(v) && typeof v !== "string") throw no(v, T); const s = str(v), odd = s.split(".").find(x => !/^\s*\d+\s*$/.test(x)); if (!/^[^.]+(\.[^.]+){1,3}$/.test(s)) throw unfit(s, "System.Version", "Version string portion was too short or too long."); if (odd !== undefined) throw unfit(s, "System.Version", `The input string '${odd}' was not in a correct format.`); return version(s, T); }
    case "System.Uri": if (v instanceof PSObj) return v; return uri(str(v));
    case "System.Net.IPAddress": { if (v === null || v instanceof PSObj && typeName(v) === T) return v; if (!isNum(v) && typeof v !== "string") throw no(v, T); const s = str(v), ok = /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split(".").every(x => +x < 256) || /^[0-9a-f:]+$/i.test(s) && s.includes(":"); if (!ok) throw unfit(s, T, "An invalid IP address was specified."); return make("System.Net.IPAddress", { AddressFamily: s.includes(":") ? "InterNetworkV6" : "InterNetwork", IPAddressToString: s }); }
    case "System.Guid": { if (v instanceof PSObj && typeName(v) === T) return v; if (typeof v !== "string") throw no(v, T); const s = v.trim().replace(/[{}]/g, "").toLowerCase(); if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)) throw unfit(v, T, "Unrecognized Guid format."); return make("System.Guid", { Guid: s }); }
    case "System.Text.RegularExpressions.Regex": if (v instanceof PSObj) return v; try { netRegex(str(v)); } catch (e) { throw e?.cat === "OperationStopped" ? unfit(v, T, e.message, "InvalidCastFromStringToRegex") : e; } return make(T, { Pattern: str(v), Options: "None" });
    case "System.Void": return undefined;
  }
  const E = ENUMS.get(T.toLowerCase()); if (E) { if (v instanceof Enum && v.type === E.type) return v; const e = v === null ? null : E.of(v instanceof Enum ? v.name : v); if (e) return e; const s = str(v), near = E.names.filter(n => n.toLowerCase().startsWith(s.toLowerCase()));
    if (v === null || /^[+-]?\d+$/.test(s)) throw wrong(`Cannot convert ${v === null ? "null" : `value "${s}"`} to type "${E.type}" due to enumeration values that are not valid. Specify one of the following enumeration values and try again. The possible enumeration values are "${E.names.join(",")}".`, v === null ? "nullToEnumInvalidCast" : isNum(v) ? "UndefinedIntegerToEnum" : "EnumParseUndefined");
    throw unfit(s, E.type, near.length ? `The identifier name ${s} cannot be processed because it is either too similar or identical to the following enumerator names: ${near.join(", ")}. Use a more specific identifier name.` : `Unable to match the identifier name ${s} to a valid enumerator name. Specify one of the following enumerator names and try again:\n${E.names.join(", ")}`, "SubstringDisambiguationEnumParseThrewAnException"); }
  if (typeNames(v).some(t => t.toLowerCase() === T.toLowerCase())) return v; const def = typeDef(T); if (def) { const f = def.statics.get("from"); if (f?.fn) return f.fn([v]); if (v === null) return null; if (v instanceof Hash && def.statics.get("new")) { const o = def.statics.get("new").fn([]); for (const [k, x] of v.entries()) o.set(str(k), x); return o; } if (/^System\.Collections\.(ArrayList$|Generic\.)/.test(def.name) && def.statics.get("new") && (Array.isArray(v) || /Generic/.test(def.name))) return def.statics.get("new").fn([Array.isArray(v) ? v : [v]]); throw no(v, def.name); }
  throw new PSError(`Unable to find type [${type}].`, { id: "TypeNotFound", cat: "InvalidOperation" });
}
export function uri(s) { const m = /^([a-z][a-z0-9+.-]*):\/\/([^/:?#]*)(?::(\d+))?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(s); return make("System.Uri", m ? { AbsolutePath: m[4] || "/", AbsoluteUri: s, Host: m[2], Port: +(m[3] ?? { http: 80, https: 443, ftp: 21 }[m[1].toLowerCase()] ?? -1), Scheme: m[1].toLowerCase(), Query: m[5] ?? "", Fragment: m[6] ?? "", OriginalString: s, IsAbsoluteUri: true } : { OriginalString: s, IsAbsoluteUri: false }); }

/** Does a type of this name exist? For [name] and -is. */
export const known = n => /^System\.(Object|String|Boolean|Char|Byte|SByte|Int16|UInt16|Int32|UInt32|Int64|UInt64|Double|Single|Decimal|DateTime|TimeSpan|ValueType|Array|Type|Version|Guid|Uri|Void|Math|Convert|Environment|Console|Net\.IPAddress|Text\.RegularExpressions\.Regex|Collections\.Hashtable|Collections\.IDictionary|Collections\.Specialized\.OrderedDictionary|Management\.Automation\.(PSObject|PSCustomObject|ScriptBlock|SwitchParameter))$/i.test(n) || /\[\]$/.test(n) && known(n.slice(0, -2)) || !!typeDef(n) || ENUMS.has(n.toLowerCase());
/** -is */
export function isType(v, type) {
  if (v === null) return false; const T = (type instanceof TypeRef ? type.name : fullType(str(type))).toLowerCase(); if (T === "system.object") return true; if (T === CUSTOM.toLowerCase()) return isCustom(v) || v instanceof PSObj; if (T === "system.management.automation.psobject") return v instanceof PSObj; if (T === "system.collections.idictionary") return v instanceof Hash; if (T === "system.valuetype") return isNum(v) || typeof v === "boolean" || v instanceof Date || v instanceof Span || v instanceof Enum;
  return typeNames(v).some(t => t.toLowerCase() === T);
}
