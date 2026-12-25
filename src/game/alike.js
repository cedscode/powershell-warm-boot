/**
 * Do two lines show the same? They are compared by the objects that reached the screen, not by the letters.
 * An object is the same when it stands for the same thing: the same process, the same file. Things that stand for
 * nothing (rows of a CSV, groups, numbers) are the same when their values are.
 */
import { Enum, Hash, PSObj, ScriptBlock, Span, TypeRef, defsOf, getProp, isCustom, isNum, propsOf, str, typeDef, typeNames, wild, isWild } from "../sim/core/objects.js";

/** What PowerShell hangs onto an object by itself. Nobody asked for it. */
const EXTRA = /^(?:ps(?:path|parentpath|childname|drive|provider|iscontainer|computername|showcomputername|sourcejobinstanceid|messagedetails)|runspaceid)$/;
/** Never the same twice. */
const FLEETING = /^(?:latency|responsetime|roundtriptime|reply|buffer|instanceid|psbegintime|psendtime|elapsed\w*)$/;
const low = s => String(s).toLowerCase(), MATCH = "microsoft.powershell.commands.matchinfo", is = (v, re) => v instanceof PSObj && re.test(v.types[0]);
export const isMatch = v => v instanceof PSObj && low(v.types[0]) === MATCH;
const isMeasure = v => is(v, /MeasureInfo$/), isGroup = v => is(v, /GroupInfo/);
/** Text, numbers, dates: things without a table of properties. */
export const isFlat = v => !(v instanceof PSObj) && !(v instanceof Hash);

/** What an object stands for, or null. */
export function idOf(v, host = "") { const r = v instanceof PSObj ? v.ref : null; return r && r.k !== undefined && r.id !== undefined ? `${r.k} ${low(r.id)} @${low(r.host ?? host)}` : null; }
/** One value as text that can be compared. 10 digits are enough for a number. */
export function canon(v, deep = 0) {
  if (v === null || v === undefined) return ""; if (typeof v === "string") return v.replace(/\r/g, "").trimEnd(); if (typeof v === "boolean") return v ? "True" : "False"; if (isNum(v)) return String(+(+v).toPrecision(10)); if (v instanceof Enum) return v.name;
  if (v instanceof Date) return Number.isNaN(+v) ? "" : v.toISOString(); if (v instanceof Span) return `${Math.round(v.ms)} ms`; if (v instanceof ScriptBlock) return v.text.trim(); if (v instanceof TypeRef) return v.name; if (deep > 4) return "…";
  if (Array.isArray(v)) return `[${v.map(x => canon(x, deep + 1)).join(", ")}]`; if (v instanceof Hash) return `@{${v.entries().map(([k, x]) => `${low(canon(k))}=${canon(x, deep + 1)}`).sort().join("; ")}}`;
  const id = idOf(v); if (id) return id; if (!isCustom(v) && defsOf(v).some(d => d.str)) return str(v); return `{${names(v).map(n => `${n}=${canon(getProp(v, n), deep + 1)}`).sort().join("; ")}}`;
}
const wanted = n => !EXTRA.test(n) && !FLEETING.test(n);
/** Every property of an object that says something, in small letters. */
const names = v => v instanceof Hash ? v.keys().map(k => low(canon(k))) : propsOf(v).filter(p => p.kind !== "AliasProperty").map(p => low(p.name)).filter(n => wanted(n) && !(isGroup(v) && /^(?:group|values)$/.test(n)));
const bases = v => typeNames(v).map(t => typeDef(t.replace(/^(?:Selected|Deserialized)\./i, ""))).filter(Boolean);
/** The real name of a property: Name of a process is its ProcessName. */
const real = (v, name) => { const n = low(name); for (const d of bases(v)) { const a = d.alias.get(n); if (a) return low(a.to); } return n; };
/** Is it a property that comes with the type? Then its value cannot be wrong, once the object is the right one. */
const plain = (v, n) => bases(v).some(d => d.props.has(n) || d.alias.has(n) || d.script.has(n));

/* ---------- what a line showed ---------- */
const FORMAT = /^format-(?:table|list|wide|custom)$/i, last = (rec, re) => rec.trace.filter(t => !t.deep && re.test(t.name)).pop() ?? null, flat = v => v === undefined || v === null ? [] : [v].flat(3);
const label = h => { for (const k of ["n", "name", "l", "label"]) if (h.has(k)) return str(h.get(k)); const e = expression(h); return e instanceof ScriptBlock ? e.text.trim() : str(e); }, expression = h => h.get("e") ?? h.get("expression") ?? null;
/**
 * The things that a line showed: [{ v, id, cols }]. cols: what was picked, as a Map of real name -> { name, value }, or null when the object came whole.
 * calc(values, block): runs { … } once for each value. It is needed for calculated columns of Format-Table, whose values never become part of an object.
 */
export async function shown(rec, calc, host = "") {
  const L = flat(rec.objs).map(v => ({ v, flat: isFlat(v), id: idOf(v, host), cols: null })), F = last(rec, FORMAT), pick = F?.p?.Property === undefined ? null : flat(F.p.Property), O = L.filter(x => !x.flat); L.all = false;
  for (const x of O) if (x.v instanceof Hash) x.cols = new Map(x.v.entries().map(([k, value]) => [low(canon(k)), { name: canon(k), value }])); else if (isCustom(x.v)) x.cols = new Map([...x.v.m.values()].filter(p => wanted(low(p.name))).map(p => [real(x.v, p.name), { name: p.name, value: getProp(x.v, p.name) }]));
  if (pick) {
    const C = O.map(() => new Map()); for (const w of pick) {
      if (w instanceof Hash || w instanceof ScriptBlock) { const name = w instanceof Hash ? label(w) : w.text.trim(), e = w instanceof Hash ? expression(w) : w, V = e instanceof ScriptBlock ? await calc(O.map(x => x.v), e) : O.map(x => getProp(x.v, str(e))); O.forEach((x, i) => C[i].set(e instanceof ScriptBlock ? low(name) : real(x.v, name), { name, value: V[i] })); }
      else for (const [i, x] of O.entries()) for (const n of isWild(str(w)) ? propsOf(x.v).map(p => p.name).filter(n => wild(str(w)).test(n) && wanted(low(n))) : [str(w)]) C[i].set(real(x.v, n), { name: n, value: getProp(x.v, n) });
    } O.forEach((x, i) => { x.cols = C[i]; });
  }
  const S = pick ?? flat(last(rec, /^select-object$/i)?.p?.Property); L.all = S.some(w => typeof w === "string" && w.trim() === "*"); return L;
}
/** What the last Sort-Object of a line sorted by: functions that give the value, or null when it cannot be seen. */
export function sortedBy(rec) { const s = last(rec, /^sort-object$/i); if (!s) return null; const P = flat(s.p?.Property).map(w => w instanceof Hash ? expression(w) : w); return P.length && P.every(w => typeof w === "string") ? P.map(n => x => { const c = x.cols?.get(real(x.v, n)); return c ? c.value : getProp(x.v, n); }) : null; }

/* ---------- comparing ---------- */
const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"], count = n => WORDS[n] ?? String(n);
const more = n => `${count(n)} more than needed`, less = n => n > 1 ? `${count(n)} are missing` : "one is missing", tick = n => `\`${n}\``, list = L => L.length > 1 ? `the properties ${L.slice(0, -1).map(tick).join(", ")} and ${tick(L[L.length - 1])} are` : `the property ${tick(L[0])} is`;
/** What b has too much and what it lacks: [too much, missing]. */
function apart(a, b) { const M = new Map(); for (const k of a) M.set(k, (M.get(k) ?? 0) + 1); let much = 0; for (const k of b) { const n = M.get(k) ?? 0; if (n) M.set(k, n - 1); else much++; } return [much, [...M.values()].reduce((x, y) => x + y, 0)]; }
const lines = L => { const T = L.flatMap(x => (x.flat ? canon(x.v) : canon(getProp(x.v, "Line"))).split("\n")).map(l => l.trimEnd()); while (T.length && !T[T.length - 1]) T.pop(); return T; };
const wrong = (much, miss) => !miss ? more(much) : !much ? less(miss) : much === miss ? "right number, but not the right ones" : "not the right ones";
/** The numbers a Measure-Object was asked for. Count is always there, so it only counts when it is alone. */
const measured = v => { const N = ["sum", "average", "maximum", "minimum", "standarddeviation", "lines", "words", "characters"].map(n => getProp(v, n)).filter(x => x !== null && x !== undefined); return (N.length ? N : [getProp(v, "Count")]).map(x => canon(x)); };

/**
 * Why b (what the player saw) is not a (what should be seen), as a few words, or null when they are alike. Both come from shown().
 * order: does the order count? by: see sortedBy(), things with the same value may change places. slack: ms between the two clocks.
 */
export function differ(a, b, { order = false, by = null, slack = 0 } = {}) {
  if (!b.length) return "nothing was printed"; const fa = a.every(x => x.flat), fb = b.every(x => x.flat), ma = a.every(x => isMatch(x.v)), mb = b.every(x => isMatch(x.v)), line = (fa || ma) && (fb || mb) && !(ma && mb);
  if (line) {
    if (a.length === b.length && a.every((x, i) => x.v instanceof Date && b[i].v instanceof Date && Math.abs(x.v - b[i].v) <= slack || x.v instanceof Span && b[i].v instanceof Span && Math.abs(x.v.ms - b[i].v.ms) <= slack)) return null;
    const A = lines(a), B = lines(b); if (!B.length) return "nothing was printed"; const [much, miss] = apart(A, B); if (!much && !miss) return order && A.some((l, i) => l !== B[i]) ? "right ones, wrong order" : null; if (A.length === 1 && B.length === 1) return isNum(a[0].v) && !Number.isNaN(Number(B[0])) ? "another number" : a[0].v instanceof Date && b[0].v instanceof Date ? "another time" : "another text"; return wrong(much, miss);
  }
  if (a.length === 1 && b.length === 1) { const [x, y] = [a[0].v, b[0].v]; if (isNum(x) && isMeasure(y) && ["count", ...names(y)].some(n => isNum(getProp(y, n)) && canon(getProp(y, n)) === canon(x))) return null; if (isMeasure(x) && isNum(y)) return measured(x).includes(canon(y)) ? null : "another number"; }
  if (fa) return b.some(x => x.flat) ? "more than the text" : a.length === 1 && isNum(a[0].v) ? "a whole object instead of one number" : "objects instead of text"; if (fb) return b.length === 1 && isNum(b[0].v) ? "only a number" : "text instead of objects";
  const oa = a.filter(x => !x.flat), ob = b.filter(x => !x.flat); if (oa.every(x => x.v instanceof Hash) !== ob.every(x => x.v instanceof Hash)) return oa[0].v instanceof Hash ? "objects instead of a hash table" : "a hash table instead of objects";

  /* which properties count */
  const picked = L => L.every(x => x.cols) ? new Map(L.flatMap(x => [...x.cols].map(([k, c]) => [k, c.name]))) : null, pa = picked(oa), pb = picked(ob), ids = oa.every(x => x.id) && ob.every(x => x.id), bag = oa.every(x => x.cols && isCustom(x.v));
  const value = (x, n) => x.cols?.has(n) ? x.cols.get(n).value : getProp(x.v, n), N = new Set(ma && mb ? ["line", ...matchParts(oa, ob)] : pa && pb ? [...pa.keys()].filter(n => pb.has(n)) : pa ? pa.keys() : pb ? [...pb.keys()].filter(n => oa.some(x => value(x, n) !== undefined)) : [...oa, ...ob].flatMap(x => names(x.v)));
  const gone = pa && pb && !b.all ? [...pa].filter(([n]) => !pb.has(n)).map(x => x[1]) : [], extra = pa && pb && !a.all ? [...pb].filter(([n]) => !pa.has(n)).map(x => x[1]) : [];
  if (!ids && !N.size) return gone.length ? `${list(gone)} missing` : "not the right ones"; const say = (x, n) => canon(value(x, n));

  /* the right things? */
  const key = x => x.flat ? `text ${canon(x.v)}` : ids ? x.id : [...N].map(n => say(x, n)).join("\u0001"), A = a.map(key), B = b.map(key), [much, miss] = apart(A, B);
  if (much || miss) { if (!ids && A.length === B.length && N.size > 1) { const odd = [...N].filter(n => apart(oa.map(x => say(x, n)), ob.map(x => say(x, n)))[0]); if (odd.length === 1) return `the property ${tick((pb ?? pa)?.get(odd[0]) ?? odd[0])} has other values`; } return wrong(much, miss); }
  /* the right properties of them? */
  if (gone.length) return `${list(gone)} missing`; if (extra.length) return `${list(extra)} too much`; if (pa && !pb && !(bag && oa[0].id === ob[0].id && a.all)) return "more properties than needed"; if (a.all && !b.all && !pa) return "not all properties";
  if (ids) for (const n of N) if (!oa.every(x => plain(x.v, n))) { const [d] = apart(oa.map(x => `${x.id} ${say(x, n)}`), ob.map(x => `${x.id} ${say(x, n)}`)); if (d) return `the property ${tick((pb ?? pa)?.get(n) ?? n)} has other values`; }
  /* in the right order? */
  if (order) for (let i = 0; i < A.length; i++) if (A[i] !== B[i] && !(by && by.every(f => { const x = f(a[i]), y = f(b[i]); return x !== undefined && y !== undefined && canon(x) === canon(y); }))) return "right ones, wrong order"; return null;
}
/** What else says that two finds are the same: the lines around them, and the place, when both know it. */
function matchParts(a, b) { const from = L => L.every(x => !/^InputStream$/i.test(str(getProp(x.v, "Path") ?? "InputStream"))), P = []; if (from(a) && from(b)) P.push("path", "linenumber"); if ([...a, ...b].some(x => getProp(x.v, "Context"))) P.push("context"); return P; }
