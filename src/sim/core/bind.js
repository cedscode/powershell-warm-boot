/** From the words behind a command to the values of its parameters: prefixes, positions, conversions, pipeline input. */
import { COMMON, RISKY, needs, param } from "./registry.js";
import { ENUMS, Enum, Num, PSObj, ScriptBlock, enumType, fullType, getProp, isNum, numType, str, truthy, typeNames } from "./objects.js";
import { PSError } from "./errors.js";
import { cast } from "./convert.js";
import { netRegex } from "./ops.js";

/** What to do with an error: -ErrorAction and $ErrorActionPreference. */
export const ACTION = enumType("System.Management.Automation.ActionPreference", { SilentlyContinue: 0, Stop: 1, Continue: 2, Inquire: 3, Ignore: 4, Suspend: 5, Break: 6 });
const extra = o => Object.entries(o).map(([k, v]) => Object.assign(param(k, v), { common: true })), COMMONS = extra(COMMON), RISKS = extra(RISKY);
const BIND = "System.Management.Automation.ParameterBindingException", bad = (msg, id, more) => new PSError(msg, { id, cat: "InvalidArgument", ex: BIND, ...more });
const low = s => s.toLowerCase(), NO_SET = "Parameter set cannot be resolved using the specified named parameters. One or more parameters issued cannot be used together or an insufficient number of parameters were provided.";
/** The .NET name behind the short type of a parameter. */
const net = p => p.net ??= p.type === "action" ? ACTION.type : p.type ? fullType(p.type.split(" ")[0]) : "System.Object";
export const typeOfParam = net;
/** All parameters of a command, the common ones at the end. */
export const allParams = def => [...(def.params?.values() ?? []), ...(def.simple ? [] : [...(def.risky ? RISKS : []), ...COMMONS])];

/** The parameter that `-typed` means. Prefixes are fine as long as only one fits. dyn: a parameter that a drive adds, like -File. It gives way to the ones of the command itself. */
export function findParam(def, typed) {
  const t = low(typed), all = allParams(def), hit = all.find(p => low(p.name) === t) ?? all.find(p => p.alias?.some(a => low(a) === t)); if (hit) return hit; const real = def.real ?? [], r = real.find(x => low(x) === t); if (r) return { real: r };
  const starts = p => low(p.name).startsWith(t) || p.alias?.some(a => low(a).startsWith(t)), firm = all.filter(p => !p.common && !p.dyn && starts(p)), own = [...(firm.length ? firm : all.filter(p => !p.common && starts(p))), ...real.filter(x => low(x).startsWith(t)).map(x => ({ name: x, real: x }))], L = own.length ? own : all.filter(starts);
  if (L.length > 1) throw bad(`Parameter cannot be processed because the parameter name '${typed}' is ambiguous. Possible matches include: ${[...L, ...(own.length ? all.filter(p => p.common && starts(p)) : [])].map(p => "-" + p.name).join(" ")}.`, "AmbiguousParameter", { target: typed }); return L[0] ?? null;
}

/** Is v already of this type? Then no conversion is needed, and the pipeline prefers this parameter. */
export function fits(v, T) {
  if (T === "System.Object" || T === "System.Management.Automation.PSObject") return true; if (v === null || v === undefined) return false; const m = /^(.*)\[\]$/.exec(T); if (m) return Array.isArray(v) ? v.every(x => fits(x, m[1])) : fits(v, m[1]);
  if (T === "System.String") return typeof v === "string"; if (T === "System.Array") return Array.isArray(v); if (isNum(v)) return T === `System.${numType(v)}`; return typeNames(v).some(t => low(t) === low(T));
}
const one = (p, v, T, now, def) => {
  if (v instanceof Num && v.text !== undefined && T === "System.String") return v.text; if (T === "System.String" && Array.isArray(v) && def.kind !== "Cmdlet") { if (def.simple) return v.map(x => str(x)).join(" "); throw new PSError("Cannot convert value to type System.String."); }
  if (T === "System.Boolean" && typeof v !== "boolean") { if (isNum(v)) return truthy(v); throw new PSError(`Cannot convert value "${typeNames(v)[0] ?? ""}" to type "System.Boolean". Boolean parameters accept only Boolean values and numbers, such as $True, $False, 1 or 0.`); }
  if (T === "System.String" && Array.isArray(v)) throw new PSError(`Cannot convert 'System.Object[]' to the type 'System.String' required by parameter '${p.name}'. Specified method is not supported.`, { id: "CannotConvertArgument", whole: true }); const E = v !== null && typeof v !== "object" && ENUMS.get(low(T)); if (E) { const n = E.of(v); if (n) return n; const L = E.names.filter(x => low(x).startsWith(low(str(v)))); if (L.length === 1) return E[L[0]]; } return cast(v, T, { now });
};
/** One value for one parameter, converted and checked. def: the command, for the wording. */
export function convert(def, p, v, now) {
  const T = net(p), list = /\[\]$/.test(T), script = def.kind !== "Cmdlet"; let r;
  if (p.type === "switch") { if (typeof v === "boolean") return v; if (isNum(v)) return truthy(v); throw bad(`Cannot convert value "${str(v)}" to type "System.Management.Automation.SwitchParameter". Boolean parameters accept only Boolean values and numbers, such as $True, $False, 1 or 0.`.replace(/^/, `Cannot bind parameter '${p.name}'. `), "CannotConvertArgumentNoMessage"); }
  if (p.must && !p.loose && !/^System\.Object/.test(T)) { const E = (why, id) => bad(`Cannot bind argument to parameter '${p.name}' because it is ${why}.`, `ParameterArgumentValidationError${id}NotAllowed`, { cat: "InvalidData" }); if (v === null) throw E("null", "Null"); if (v === "" && /String/.test(T)) throw E("an empty string", "EmptyString"); if (Array.isArray(v)) { if (!v.length) throw E("an empty array", "EmptyArray"); if (v.some(x => x === null)) throw E("null", "Null"); if (/String/.test(T) && v.some(x => x === "")) throw E("an empty string", "EmptyString"); } }
  try { if (v === null && T !== "System.Boolean") r = list || /^System\.(Object|String|Management|Collections|Array)/.test(T) ? (T === "System.String" ? "" : null) : cast(v, T, { now }); else if (list && T !== "System.Object[]") { const of = T.slice(0, -2); r = (Array.isArray(v) ? v : [v]).map(x => one(p, x, of, now, def)); } else if (list) r = Array.isArray(v) ? v : [v]; else r = one(p, v, T, now, def); }
  catch (e) { if (!(e instanceof PSError)) throw e; const m = /^Cannot convert 'System/.test(e.message) && !script ? e.message : script ? `Cannot process argument transformation on parameter '${p.name}'. ${e.message}` : `Cannot bind parameter '${p.name}'. ${e.message}`; throw bad(m, script ? "ParameterArgumentTransformationError" : /^Cannot convert 'System/.test(e.message) ? "CannotConvertArgument" : "CannotConvertArgumentNoMessage", script ? { cat: "InvalidData" } : {}); }
  return check(def, p, r);
}
function check(def, p, v) {
  const no = why => bad(`Cannot validate argument on parameter '${p.name}'. ${why}`, "ParameterArgumentValidationError", { cat: "InvalidData" }), each = f => { for (const x of Array.isArray(v) ? v : [v]) f(x); };
  if (p.set) { const canon = x => p.set.find(s => low(s) === low(str(x))); each(x => { if (x !== null && !canon(x)) throw no(`The argument "${str(x)}" does not belong to the set "${p.set.join(",")}" specified by the ValidateSet attribute. Supply an argument that is in the set and then try the command again.`); }); if (def.kind === "Cmdlet" && v !== null) v = Array.isArray(v) ? v.map(canon) : typeof v === "string" ? canon(v) : v; }
  if (p.range) each(x => { if (+x > +p.range[1]) throw no(`The ${str(x)} argument is greater than the maximum allowed range of ${str(p.range[1])}. Supply an argument that is less than or equal to ${str(p.range[1])} and then try the command again.`); if (+x < +p.range[0]) throw no(`The ${str(x)} argument is less than the minimum allowed range of ${str(p.range[0])}. Supply an argument that is greater than or equal to ${str(p.range[0])} and then try the command again.`); });
  if (p.full && p.full !== "validatenotnull" && (v === null || v === "" || (Array.isArray(v) && (!v.length || v.some(x => x === null || x === ""))))) throw no("The argument is null or empty. Provide an argument that is not null or empty, and then try the command again."); if (p.full && v === null) throw no("The argument is null. Provide a valid value for the argument, and then try running the command again.");
  if (p.pattern) each(x => { if (!netRegex(p.pattern, "i").test(str(x))) throw no(`The argument "${str(x)}" does not match the "${p.pattern}" pattern. Supply an argument that matches "${p.pattern}" and try the command again.`); });
  if (p.len) each(x => { const n = str(x).length; if (n < p.len[0]) throw no(`The character length (${n}) of the argument is too short. Specify an argument with a length that is greater than or equal to "${p.len[0]}", and then try the command again.`); if (n > p.len[1]) throw no(`The character length of the ${n} argument is too long. Shorten the character length of the argument so it is fewer than or equal to "${p.len[1]}" characters, and then try the command again.`); });
  if (p.count) { if (!Array.isArray(v)) throw no("The ValidateCount attribute cannot be applied to a non-array parameter. Either remove the attribute from the parameter or make the parameter an array parameter."); const n = v.length; if (n < p.count[0] || n > p.count[1]) throw no(`The parameter requires at least ${p.count[0]} value(s) and no more than ${p.count[1]} value(s) - ${n} value(s) were provided.`); } return v;
}

/** The names of all parameter sets of a command. */
const setsOf = def => def.sets ??= [...new Set([...(def.params?.values() ?? [])].flatMap(p => p.in ?? []))];
const inSet = (p, S) => !p.in || !S.length || p.in.some(x => S.includes(x));
const narrow = (def, S, p) => { if (!p.in) return S; const n = S.filter(x => p.in.includes(x)); if (!n.length) throw bad(NO_SET, "AmbiguousParameterSet"); return n; };

/**
 * What was typed. items: { p: "Name", v, text } for a parameter (v: only when it was glued on with a colon or came from a splat), { v, text } for a value.
 * The result: p (values by real name), common (-ErrorAction and friends), given (lower-case names), args (what is left for a simple function), sets (still possible).
 */
export const bindArgs = (def, items, now = null) => named(def, () => bindAll(def, items, now));
/** Errors about the parameters of a function carry its name: ParameterArgumentValidationError,Get-Tide */
const named = (def, f) => { try { return f(); } catch (e) { if (e instanceof PSError && def.kind !== "Cmdlet" && def.name && !e.id.includes(",")) e.id += `,${def.name}`; throw e; } };
function bindAll(def, items, now) {
  const B = { p: {}, common: {}, given: new Set(), args: [], sets: setsOf(def).slice() }, vals = [];
  const put = (p, a) => { if (B.given.has(low(p.name))) throw bad(`Cannot bind parameter because parameter '${p.name}' is specified more than once. To provide multiple values to parameters that can accept multiple values, use the array syntax. For example, "-parameter value1,value2,value3".`, "ParameterAlreadyBound"); B.given.add(low(p.name)); if (a.v instanceof ScriptBlock && (p.pipe || p.prop) && !/ScriptBlock|System\.Object|PSObject/.test(net(p))) { (B.late ??= []).push({ p, sb: a.v }); B.sets = narrow(def, B.sets, p); return; } const v = convert(def, p, a.v, now); if (p.common) B.common[p.name] = v; else { B.sets = narrow(def, B.sets, p); B.p[p.name] = v; } };
  for (let i = 0; i < items.length; i++) {
    const a = items[i]; if (a.p === undefined) { vals.push(a); continue; } const p = findParam(def, a.p);
    if (!p) { if (def.simple) { const next = items[i + 1]; if (a.v !== undefined) vals.push({ v: `-${a.p}:`, loose: true }, { v: a.v, loose: true }); else { vals.push({ v: a.text ?? "-" + a.p, loose: true }); if (next && next.p === undefined) { vals.push({ ...next, loose: true }); i++; } } continue; } throw bad(`A parameter cannot be found that matches parameter name '${a.p}'.`, "NamedParameterNotFound", { target: a.p, at: a }); }
    if (p.real) throw new PSError(`-${p.real} is a real parameter of ${def.name}, but this server does not have it.`, { id: "NotHere", cat: "NotImplemented" });
    if (a.v !== undefined) put(p, a); else if (p.type === "switch") put(p, { v: true }); else { const next = items[i + 1]; if (!next || next.p !== undefined) throw bad(`Missing an argument for parameter '${p.name}'. Specify a parameter of type '${net(p)}' and try again.`, "MissingArgument", { at: a }); put(p, next); i++; }
  }
  const own = [...(def.params?.values() ?? [])], fixed = own.some(p => p.pos !== null && p.pos !== undefined), P = own.filter(p => !(fixed || def.kind === "Cmdlet") ? p.type !== "switch" : p.pos !== null && p.pos !== undefined).flatMap((p, i) => { const at = fixed || def.kind === "Cmdlet" ? p.pos : i; return [{ p, at }, ...(p.also ? [{ p, at: p.also }] : [])]; }), spots = [...new Set(P.map(x => x.at))].sort((a, b) => a - b); let k = 0;
  const pick = (M, v) => { const L = M.length < 2 ? M : M.filter(p => !ENUMS.has(low(net(p))) || ENUMS.get(low(net(p))).of(v)); return L.length < 2 ? L[0] : v instanceof ScriptBlock ? L.find(p => /ScriptBlock/.test(net(p))) ?? L[0] : L.find(p => !/^System\.Object/.test(net(p)) && fits(v, net(p))) ?? L.find(p => !/ScriptBlock/.test(net(p))) ?? L[0]; };
  for (let i = 0; i < vals.length; i++) {
    const a = vals[i]; let p = null; if (!a.loose) while (k < spots.length && !p) { const L = P.filter(x => x.at === spots[k] && !B.given.has(low(x.p.name)) && inSet(x.p, B.sets)).map(x => x.p); p = pick(L, a.v) ?? null; k++; }
    p ??= pick(own.filter(x => x.rest && !B.given.has(low(x.name)) && inSet(x, B.sets)), a.v) ?? null; if (!p) { if (def.simple) { B.args.push(...(a.flat ? a.v : [a.v])); continue; } throw bad(`A positional parameter cannot be found that accepts argument '${str(a.v)}'.`, "PositionalParameterNotFound", { target: a.v }); }
    if (p.rest) { const T = net(p), mine = [], other = []; for (const x of vals.slice(i)) (/ScriptBlock/.test(T) && !(x.v instanceof ScriptBlock) || /Object/.test(T) && x.v instanceof ScriptBlock && own.some(y => y !== p && y.rest && /ScriptBlock/.test(net(y))) ? other : mine).push(x); if (mine.length === 1) put(p, mine[0]); else put(p, { v: mine.flatMap(x => Array.isArray(x.v) && !/Object/.test(T) ? x.v : [x.v]) }); vals.splice(i + 1, vals.length, ...other); } else put(p, a);
  }
  return B;
}

/** The parameter set that will be used, and the mandatory parameters that nobody gave. from: can the pipeline still bring them? */
export function missing(def, B, piped) {
  const own = [...(def.params?.values() ?? [])], M = s => own.filter(p => needs(p, s) && !B.given.has(low(p.name)) && (!p.in || s === null || p.in.includes(s)) && !(piped && (p.pipe || p.prop))); if (!B.sets.length) return M(null);
  const eats = x => own.some(p => p.pipe && (!p.in || p.in.includes(x))) && !M(x).length;
  const s = B.sets.includes(def.set) && !(piped && M(def.set).length && B.sets.some(eats)) ? def.set : B.sets.find(x => !M(x).length) ?? B.sets[0]; B.set = s; return M(s);
}

/** One object from the pipeline. Gives back { p, given } for this object, or throws: that costs only this object. */
export const bindInput = (def, B, v, now = null) => named(def, () => bindOne(def, B, v, now));
function bindOne(def, B, v, now) {
  const own = [...def.params.values()], open = p => !B.given.has(low(p.name)), out = { p: { ...B.p }, given: new Set(B.given) }; let S = B.sets, any = false; const put = (p, x) => { out.p[p.name] = convert(def, p, x, now); out.given.add(low(p.name)); if (p.in) S = S.filter(s => p.in.includes(s)); any = true; };
  const pipe = own.filter(p => p.pipe && open(p)), prop = own.filter(p => p.prop && open(p)); if (!pipe.length && !prop.length) throw lost(v);
  const T = pipe.filter(p => inSet(p, S) && fits(v, net(p))).sort((a, b) => /^System\.Object/.test(net(a)) - /^System\.Object/.test(net(b)))[0]; if (T) put(T, v);
  if (v instanceof PSObj) for (const p of prop) { if (out.given.has(low(p.name)) || !inSet(p, S)) continue; for (const n of [p.name, ...p.alias]) { const x = getProp(v, n); if (x !== undefined && !(/^(count|length)$/i.test(n) && !v.has(n))) { try { put(p, x); } catch (e) { if (!T) throw e; } break; } } }
  if (!any) { let why = null; for (const p of pipe) if (inSet(p, S)) { try { put(p, v); break; } catch (e) { if (!(e instanceof PSError)) throw e; why = e; } } if (!any) throw why && pipe.length === 1 ? why : lost(v); }
  const M = own.filter(p => needs(p, S.length === 1 ? S[0] : null) && !out.given.has(low(p.name)) && (!p.in || S.length === 1 && p.in.includes(S[0]))); if (M.length) throw bad(`The input object cannot be bound because it did not contain the information required to bind all mandatory parameters:  ${M.map(p => p.name).join(" ")}`, "InputObjectMissingMandatory", { target: v }); out.set = S.length === 1 ? S[0] : B.set; return out;
}
const lost = v => bad("The input object cannot be bound to any parameters for the command either because the command does not take pipeline input or the input and its properties do not match any of the parameters that take pipeline input.", "InputObjectNotBound", { target: v });

/** -ErrorAction as a word: "stop", "silentlycontinue" … */
export const action = v => v instanceof Enum ? low(v.name) : v === null || v === undefined ? "continue" : low((ACTION.of(v) ?? { name: str(v) }).name);
