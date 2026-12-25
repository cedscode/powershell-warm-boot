/**
 * How objects look on the screen. Everything in here is synchronous.
 *   Out     takes the objects of one typed line, decides between table, list and text, and writes
 *   Fmt     what Format-Table and its friends send down the pipeline: drawing instructions, no longer the objects themselves
 *   toText  the same for files and for Out-String
 * Measured against the real thing: columns without a width look at all rows first, numbers stand on the right, a table that is too wide loses columns on its right side.
 */
import { Enum, Hash, PSObj, ScriptBlock, Span, TypeRef, defType, defsOf, fmtDate, getProp, isCustom, isNum, isWild, numStr, propsOf, spanStr, str, typeDef, typeName, typeNames, wild } from "./objects.js";
import { PSError, errorText, isError } from "./errors.js";

const ANSI = /\x1b\[[\d;]*m/g, HEAD = "\x1b[32;1m", CALC = "\x1b[32;1;3m", OFF = "\x1b[0m", MORE = "…";
export const bare = s => s.includes("\x1b") ? s.replace(ANSI, "") : s;
const len = s => bare(s).length;
/** The first or the last n visible characters, colours stay whole. */
function cut(s, n, tail = false) {
  if (!s.includes("\x1b")) return tail ? s.slice(s.length - n) : s.slice(0, n); let skip = tail ? len(s) - n : 0, left = n, out = ""; for (const p of s.split(/(\x1b\[[\d;]*m)/)) { if (p[0] === "\x1b") { out += p; continue; } let t = p; if (skip) { const k = Math.min(skip, t.length); t = t.slice(k); skip -= k; } t = t.slice(0, left); left -= t.length; out += t; } return out;
}

/* ---------- values as text ---------- */
const NAMES = [/^name$/i, /^id$/i, /^key$/i, /key$/i, /name$/i, /id$/i];
/** One item inside { … } */
function item(x) {
  if (x === null || x === undefined) return "$null"; if (!(x instanceof PSObj) || isCustom(x) || defsOf(x).some(d => d.str)) return show(x); const L = propsOf(x); for (const r of NAMES) { const p = L.find(p => r.test(p.name)); if (p) return show(p.value); } return str(x);
}
/** The text of a value in a cell of a table or behind the colon of a list. limit: how many items of a list are shown. */
export function show(v, limit = 4) {
  if (v === null || v === undefined) return ""; if (typeof v === "string") return v; if (isNum(v)) return numStr(v); if (v instanceof Date) return fmtDate(v, "G"); if (v instanceof Span) return spanStr(v);
  if (Array.isArray(v) || v instanceof Hash) { const L = Array.isArray(v) ? v.map(x => Array.isArray(x) ? str(x) : item(x)) : v.entries().map(([k, x]) => `[${str(k)}, ${show(x)}]`), n = limit < 0 ? Infinity : limit; return `{${L.slice(0, n).join(", ")}${L.length > n ? MORE : ""}}`; }
  if (isCustom(v) && !defsOf(v).some(d => d.str)) return v.m.size ? `@{${[...v.m.values()].map(p => `${p.name}=${show(getProp(v, p.name))}`).join("; ")}}` : ""; return str(v);
}
/** Which side of its column a value stands on. */
export const side = v => isNum(v) || typeof v === "boolean" || v instanceof Enum ? "right" : "left";
/** Break one line at blanks, so that no piece is longer than n. The blank stays at the end of its line. */
export function wrapWords(line, n) {
  if (len(line) <= n) return [line]; const out = []; let now = "", left = n;
  for (const w of line.match(/[^ \t]*[ \t]?/g) ?? []) { if (!w) continue; if (len(w) > n) { for (const ch of w) { if (!left) { out.push(now); now = ""; left = n; } now += ch; left--; } } else { if (len(w) > left) { out.push(now); now = ""; left = n; } now += w; left -= len(w); } } if (now) out.push(now); return out;
}
const linesOf = t => t.split(/\r\n|\n|\r/);

/* ---------- tables ---------- */
/** One cell, exactly w characters wide. The last column gets no blanks behind it. */
function field(text, w, align, last) {
  let s = /[\r\n]/.test(text) ? linesOf(text)[0] + MORE : text; const n = len(s); if (n > w) { const k = w - 1; if (k > 0) s = align === "right" ? MORE + cut(s, k, true) : cut(s, k) + (s.includes("\x1b") ? OFF : "") + MORE; else s = cut(s, w, align === "right"); return s; } const pad = w - n; if (!pad) return s;
  if (align === "right") return " ".repeat(pad) + s; if (align === "center") { const l = Math.floor(pad / 2); return " ".repeat(l) + s + (last ? "" : " ".repeat(pad - l)); } return last ? s : s + " ".repeat(pad);
}
/** Widths for all columns. W: 0 means "find out". The rest of the screen is shared fairly, and what does not fit falls off on the right (-1). */
export function widths(W, cols) {
  W = W.slice(); const sum = () => { let n = 0, k = 0; for (const w of W) if (w > 0) { n += w; k++; } return n + Math.max(0, k - 1); }, open = W.map((w, i) => w > 0 ? -1 : i).filter(i => i >= 0); for (const i of open) W[i] = 1; let room = cols - sum(); if (open.length) while (room > 0) for (const i of open) { if (!room) break; W[i]++; room--; }
  for (;;) { const over = sum() - cols; if (over <= 0) return W; const i = W.findLastIndex(w => w > 0); if (i < 0) return W; W[i] = W[i] - over < 1 ? -1 : W[i] - over; }
}
class Table {
  /** cols: [{ label, get, width, align, calc }] */
  constructor(cols, o) { this.cols = cols; this.o = o; this.align = cols.map(c => c.align ?? null); this.held = []; this.w = null; }
  /** Does somebody have to look at the rows before the widths are known? */
  get auto() { return this.o.auto ?? (this.o.view ? this.cols.slice(0, -1).some(c => !c.width) : !this.cols[0]?.width); }
  add(row) { this.align = this.align.map((a, i) => a ?? row.sides[i]); if (this.w) this.row(row.cells); else if (this.auto) this.held.push(row.cells); else { this.start(); this.row(row.cells); } }
  /** Text that has nothing to do with the table (a string between two objects). It keeps its place. */
  text(t) { if (this.w || !this.held.length && !this.auto) this.o.write(t); else this.held.push(t); }
  start() {
    const L = this.held.filter(Array.isArray), all = this.o.auto; this.w = widths(this.cols.map((c, i) => this.auto && (all || !this.o.view || !c.width) ? this.o.view && !all && i === this.cols.length - 1 ? 0 : Math.max(len(c.label), 1, ...L.map(r => len(r[i]))) : c.width ?? 0), this.o.cols); this.last = this.w.findLastIndex(w => w > 0);
    if (!this.o.hide) { const H = this.cols.map((c, i) => this.w[i] > 0 ? wrapWords(c.label, this.w[i]).map(x => x.trimEnd()) : [""]), n = Math.max(...H.map(h => h.length)), color = this.o.plain ? (i, t) => t : (i, t) => t.trim() ? `${this.cols[i].calc ? CALC : HEAD}${t}${OFF}` : t; for (let k = 0; k < n; k++) this.line(H.map(h => h[k] ?? ""), color); this.line(this.cols.map((c, i) => "-".repeat(Math.max(0, Math.min(this.w[i], len(c.label))))), color); }
    const H = this.held; this.held = []; for (const x of H) if (Array.isArray(x)) this.row(x); else this.o.write(x);
  }
  line(cells, color) { this.o.write(this.w.map((w, i) => { if (w <= 0) return null; const t = field(cells[i], w, this.align[i] ?? "left", i === this.last); return color ? color(i, t) : t; }).filter(x => x !== null).join(" ").trimEnd() + "\n"); }
  row(cells) { if (!this.o.wrap) return this.line(cells); const L = cells.map((t, i) => this.w[i] > 0 ? linesOf(t).flatMap(x => wrapWords(x, this.w[i])).map(x => x.trimEnd()) : [""]), n = Math.max(...L.map(l => l.length)); for (let k = 0; k < n; k++) this.line(L.map(l => l[k] ?? "")); }
  flush() { if (!this.w && this.held.length) this.start(); }
  end() { if (this.w || this.held.length) { this.flush(); return; } if (this.o.empty) this.start(); }
}
export const tableRow = (cols, o, limit) => { const V = cols.map(c => c.get(o)); return { cells: V.map(v => show(v, limit)), sides: V.map(side) }; };
/** The columns of a view, ready to use. */
export const viewCols = (L, o) => L.map(c => { const v = c.value ?? c.label; return { label: c.label, width: c.width ?? 0, align: c.align ?? "left", get: typeof v === "function" ? v : x => getProp(x, v), calc: c.calc ?? (typeof c.value === "function" || c.value !== undefined && c.value !== c.label) }; });

/* ---------- what fits which object ---------- */
/** What came from another machine says so in a last column. The same columns stay the same list, so that a table goes on. */
const FAR = "Deserialized.", FROM = "PSComputerName", HOSTED = new WeakMap(), hosted = L => HOSTED.get(L) ?? (HOSTED.set(L, [...L, L.some(c => c.label) ? { label: FROM } : FROM]), HOSTED.get(L));
/** The view of a value: the first type that has one. An object that travelled looks like it did at home. */
export function viewOf(v) {
  const far = v instanceof PSObj && !!v.types[0]?.startsWith(FAR), D = far ? v.types.map(t => typeDef(t.slice(FAR.length))).filter(Boolean) : defsOf(v), from = v instanceof PSObj && v.get("PSShowComputerName") === true, own = L => L && from ? hosted(L) : L;
  for (const d of D) if (d.view) return { ...d.view, table: own(d.view.table), type: far ? FAR + d.name : d.name, list0: own(d.view.list ?? d.list) }; for (const d of D) if (d.list) return { type: null, list: own(d.list), list0: own(d.list) }; return null;
}
/** These are printed as they are, whatever stands around them. */
export const isPlain = v => typeof v === "string" || typeof v === "boolean" || isNum(v) || v instanceof Enum || v instanceof ScriptBlock;
/** [{ label, get }] for Format-List */
export const listCols = (names, v) => names.map(n => typeof n === "string" ? { label: n, get: x => getProp(x, n) } : { label: n.label, get: typeof n.value === "function" ? n.value : x => getProp(x, n.value ?? n.label) }).filter(c => v === undefined || c.get(v) !== undefined);
export const allCols = v => propsOf(v).filter(p => !/^PS(ShowComputerName|SourceJobInstanceId)$/.test(p.name) && (p.name !== FROM || v.get?.("PSShowComputerName") !== false)).map(p => ({ label: p.name, get: x => getProp(x, p.name) }));
/** Names and * patterns to columns. A name that the object does not have still gets its (empty) column: keep. */
export function pick(v, names, keep = false) {
  const P = propsOf(v), out = []; for (const n of names) if (isWild(n)) { const r = wild(n); for (const p of P) if (r.test(p.name) && !out.some(c => c.label === p.name)) out.push({ label: p.name, get: x => getProp(x, p.name) }); } else { const p = P.find(p => p.name.toLowerCase() === n.toLowerCase()), found = p || getProp(v, n) !== undefined; if (found || keep) out.push({ label: p?.name ?? n, get: x => getProp(x, n) }); } return out;
}

/* ---------- drawing instructions ---------- */
const NS = "Microsoft.PowerShell.Commands.Internal.Format.", KIND = { start: ["FormatStartData", "033ecb2bc07a4d43b5ef94ed5a35d280"], group: ["GroupStartData", "9e210fe47d09416682b841769c78b8a3"], entry: ["FormatEntryData", "27c87ef9bbda4f709f6b4002fa4af63c"], close: ["GroupEndData", "4ec4f0187cb04f4cb6973460dfe252df"], end: ["FormatEndData", "cf522b78d86c486691226b40aa69e95c"] };
/** kind: start | group | entry | close | end. spec: what to draw. src: the object that an entry was made from. */
export class Fmt extends PSObj {
  constructor(kind, spec = {}, src) { const [name, id] = KIND[kind], first = kind === "start"; super([NS + name, "System.Object"], { ClassId2e4f51ef21dd47e99d3c952918aff9cd: id, ...(first ? { pageHeaderEntry: null, pageFooterEntry: null, autosizeInfo: null, shapeInfo: `${NS}${spec.kind === "list" ? "ListViewHeaderInfo" : spec.kind === "wide" ? "WideViewHeaderInfo" : "TableHeaderInfo"}` } : kind === "entry" ? { formatEntryInfo: `${NS}${spec.values ? "ListViewEntry" : "TableRowEntry"}`, outOfBand: false, writeStream: "None", isHelpObject: false } : {}), ...(first || kind === "group" ? { groupingEntry: null } : {}) }); this.kind = kind; this.spec = spec; this.src = src; }
}
const wrongOrder = v => new PSError(`The object of type "${v.types[0]}" is not valid or not in the correct sequence. This is likely caused by a user-specified "format-*" command which is conflicting with the default formatting.`, { by: "out-lineoutput", id: "ConsoleLineOutputOutOfSequencePacket", cat: "InvalidData", ex: "System.InvalidOperationException", at: { cmd: "out-lineoutput" } });

/* ---------- the screen ---------- */
export class Out {
  /** write(text): where it goes. plain: no colours. */
  constructor(write, { cols = 120, sh = null, plain = false } = {}) { this.raw = write; this.plain = plain; this.width = Math.max(20, cols); this.sh = sh; this.doc = null; this.write = t => { if (t) this.raw(plain ? bare(t) : t); }; }
  get limit() { const n = this.sh?.scope?.vars?.get("formatenumerationlimit")?.value; return isNum(n) ? +n : 4; }
  /** The next object. */
  put(v) {
    if (v === null || v === undefined) return; if (v instanceof Fmt) return this.drawn(v); if (Array.isArray(v)) { for (const x of v) this.put(x); return; } if (isPlain(v)) return this.text(show(v) + "\n"); if (isError(v)) return this.text(errorText(v) + "\n");
    if (v instanceof Hash) { for (const [k, x] of v.entries()) this.put(new PSObj(["System.Collections.DictionaryEntry", "System.ValueType", "System.Object"], { Name: k, Key: k, Value: x })); return; }
    if (this.doc?.given) this.close(); const view = viewOf(v), D = this.doc; if (view?.bare) return this.text(str(view.text(v)) + "\n"); if (!D) return this.open(v, view); if (!D.type || typeNames(v).some(t => t.toLowerCase() === D.type.toLowerCase()) || view?.table && view.table === D.src) return this.entry(v, view);
    const L = view?.text ? null : view?.list0 ? listCols(view.list0, v) : allCols(v); if (view?.text) this.text(`\n${str(view.text(v))}\n\n`); else if (!L.length) this.text(show(v) + "\n"); else this.text(`\n${this.listText(L.map(c => [c.label, show(c.get(v), this.limit)]))}\n`);
  }
  text(t) { if (this.doc?.table) this.doc.table.text(t); else this.write(t); }
  /** The first object decides how all the others look. */
  open(v, view) {
    const P = view?.table || view?.text ? null : propsOf(v); if (!view?.table && !view?.text && !P.length) return this.write((show(v) || (isCustom(v) ? "" : typeName(v))) + "\n"); const asList = !view?.text && (view?.prefer === "list" || view?.prefer !== "table" && !view?.table && (view?.list0 ?? P).length > 4);
    if (view?.text) { this.doc = { kind: "text", type: view.type }; this.write("\n"); } else if (asList) { this.doc = { kind: "list", type: view?.type ?? null }; this.write("\n"); } else { const cols = view?.table ? viewCols(view.table, v) : view?.list0 ? listCols(view.list0) : allCols(v); this.doc = { kind: "table", src: view?.table, type: view?.table ? view.type : null, cols, group: undefined, by: view?.group, view: !!view?.table, wrap: view?.wrap }; } this.entry(v, view);
  }
  entry(v, view) {
    const D = this.doc; if (D.kind === "text") return this.write(str(view.text(v)) + "\n"); if (D.kind === "list") { const L = view?.list0 ? listCols(view.list0, v) : allCols(v); return this.write(this.listText(L.map(c => [c.label, show(c.get(v), this.limit)])) + "\n"); }
    const g = D.by ? str(D.by(v)) : null; if (!D.table || g !== D.group) { this.shut(); D.group = g; if (!D.open) { this.write("\n"); D.open = true; } if (g !== null) this.write(`${g}\n\n`); D.table = this.table(D.cols, { view: D.view, wrap: D.wrap }); } D.table.add(tableRow(D.cols, v, this.limit));
  }
  table(cols, o = {}) { return new Table(cols, { write: this.write, cols: this.width, plain: this.plain, ...o }); }
  /** The end of a table inside a document. */
  shut() { const T = this.doc?.table; if (!T) return; T.end(); this.write("\n"); this.doc.table = null; }
  listText(rows) {
    if (!rows.length) return ""; const n = Math.min(this.width - 8, Math.max(...rows.map(r => len(r[0])))), room = this.width - n - 3; return rows.map(([k, t]) => { const label = (k.length > n ? k.slice(0, n - 1) + MORE : k.padEnd(n)) + " : ", L = linesOf(t).flatMap(x => wrapWords(x, room)); return L.map((x, i) => (i ? " ".repeat(n + 3) + x : (this.plain ? label : HEAD + label + OFF) + x).trimEnd() + "\n").join(""); }).join("");
  }
  /** Objects that Format-Table and friends have already turned into drawings. */
  drawn(f) {
    const D = this.doc, S = f.spec; if (f.kind === "start") { this.close(); this.doc = { ...S, given: true, open: false }; return; } if (!D?.given) throw wrongOrder(f);
    if (f.kind === "group") { if (D.in) throw wrongOrder(f); D.in = true; if (!D.open) { this.write("\n"); D.open = true; } if (S.head) this.write(`${S.head}\n\n`); if (D.kind === "table") D.table = this.table(D.cols, { auto: D.auto, wrap: D.wrap, hide: D.hide, view: D.view, empty: true }); D.cells = []; return; }
    if (f.kind === "entry") { if (!D.in) throw wrongOrder(f); if (D.kind === "table") D.table.add(S); else if (D.kind === "list") this.write(this.listText(S.values) + "\n"); else D.cells.push(S.cell); return; } if (f.kind === "close") { if (!D.in) throw wrongOrder(f); D.in = false; if (D.kind === "table") this.shut(); else if (D.kind === "wide") this.wide(D); return; } if (D.in) throw wrongOrder(f); this.doc = null;
  }
  wide(D) { const L = D.cells, auto = D.auto && Math.max(1, ...L.map(len)), n = D.columns ?? (auto ? Math.max(1, Math.floor((this.width + 1) / (auto + 1))) : 2), W = auto ? Array(n).fill(auto) : widths(Array(n).fill(0), this.width); for (let i = 0; i < L.length; i += n) this.write(L.slice(i, i + n).map((t, k) => field(t, W[k], "left", k === n - 1 || i + k === L.length - 1)).join(" ").trimEnd() + "\n"); this.write("\n"); }
  /** Show what a table still holds back: somebody else wants to write now. */
  flush() { const T = this.doc?.table; if (T) T.flush(); }
  close() { const D = this.doc; if (!D) return; if (D.given) { if (D.kind === "table" && D.table) { D.table.end(); } else if (D.kind === "wide" && D.in) this.wide(D); } else if (D.kind === "table") this.shut(); else if (D.kind === "text") this.write("\n"); this.doc = null; }
  end() { this.close(); }
}
/** Objects as text, the way a file gets them. */
export function toText(objs, { cols = 120, sh = null, plain = true } = {}) { let t = ""; const o = new Out(x => { t += x; }, { cols, sh, plain }); for (const v of objs) o.put(v); o.end(); return t; }

/* ---------- how the simple types look ---------- */
defType("System.DateTime", { view: { text: d => fmtDate(d, "F"), list: ["DisplayHint", "Date", "Day", "DayOfWeek", "DayOfYear", "Hour", "Kind", "Millisecond", "Microsecond", "Nanosecond", "Minute", "Month", "Second", "Ticks", "TimeOfDay", "Year", "DateTime"] } });
defType("System.TimeSpan", { view: { list: ["Days", "Hours", "Minutes", "Seconds", "Milliseconds", "Ticks", "TotalDays", "TotalHours", "TotalMinutes", "TotalSeconds", "TotalMilliseconds"], prefer: "list" } });
defType("System.Collections.DictionaryEntry", { props: { Name: "string", Key: "System.Object", Value: "System.Object" }, list: ["Name", "Value"], view: { table: [{ label: "Name", width: 30 }, { label: "Value" }] }, str: o => `[${str(o.get("Key"))}, ${str(o.get("Value"))}]` });
defType("System.Version", { view: { table: [{ label: "Major", width: 6, align: "left" }, { label: "Minor", width: 6, align: "left" }, { label: "Build", width: 6, align: "left" }, { label: "Revision", width: 8, align: "left" }] } });
defType("System.Management.Automation.SemanticVersion", { view: { table: [{ label: "Major", width: 6, align: "left" }, { label: "Minor", width: 6, align: "left" }, { label: "Patch", width: 6, align: "left" }, { label: "PreReleaseLabel", width: 15 }, { label: "BuildLabel", width: 10 }] } });
defType("System.RuntimeType", { props: { IsPublic: ["bool", () => true], IsSerial: ["bool", () => false], Name: ["string", t => t.name.replace(/^.*\./, "")], FullName: ["string", t => t.name], BaseType: ["type", t => new TypeRef(/^System\.(Int|UInt|Double|Single|Byte|Boolean|DateTime|TimeSpan|Char|Decimal|Guid)/.test(t.name) ? "System.ValueType" : t.name.endsWith("[]") ? "System.Array" : "System.Object")], Namespace: ["string", t => t.name.replace(/\.[^.]*$/, "")] }, view: { table: [{ label: "IsPublic", width: 8 }, { label: "IsSerial", width: 8, calc: false, value: t => /^System\.(Int|String|Double|Object\[\]|Boolean|DateTime)/.test(t.name) }, { label: "Name", width: 40 }, { label: "BaseType", calc: false, value: t => getProp(t, "BaseType")?.name }] } });
for (const t of ["WarningRecord", "VerboseRecord", "DebugRecord"]) defType(`System.Management.Automation.${t}`, { view: { text: o => str(o.get("Message")), bare: true } }); defType("System.Management.Automation.InformationRecord", { view: { text: o => str(o.get("MessageData")), bare: true } });
