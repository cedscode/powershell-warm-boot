/** Format-Table, Format-List, Format-Wide and the commands that end a pipeline: Out-String, Out-Host, Out-Null. */
import { cmdlet } from "../core/registry.js";
import { Hash, PSObj, ScriptBlock, getProp, isNum, str } from "../core/objects.js";
import { Fmt, allCols, isPlain, listCols, pick, show, side, tableRow, toText, viewCols, viewOf } from "../core/format.js";
import { fmtValue, formatOp } from "../core/ops.js";
import { isError } from "../core/errors.js";

const low = s => String(s).toLowerCase(), one = L => L.length > 1 ? L : L[0] ?? null;
/** The keys of @{ Label = …; Expression = … }, also in their short forms. */
function entry(h, c, allowed) {
  const out = {}; for (const [k, v] of h.entries()) { const n = low(str(k)), at = ["label", "name", "expression", "width", "alignment", "formatstring", "depth", "descending", "ascending"].filter(x => x.startsWith(n) || x === "alignment" && n === "align" || x === "formatstring" && n === "format"); const hit = at.find(x => allowed.includes(x)); if (!hit) c.fail(`The ${str(k)} key is not valid.`, { id: "DictionaryKeyIllegal", cat: "InvalidArgument", ex: "System.NotSupportedException" }); out[hit === "name" ? "label" : hit] = v; } return out;
}
/**
 * What a -Property argument means: [{ label, get: async o => value, width, align, calc, star }]
 * Used by Format-*, Select-Object, Sort-Object and Group-Object.
 */
export function columns(c, L, allowed = ["label", "name", "expression", "width", "alignment", "formatstring"]) {
  return [L ?? []].flat(9).map(p => {
    if (p instanceof ScriptBlock) return { label: p.text.trim(), calc: true, get: async o => one(await c.call(p, { dollar: o })) }; if (!(p instanceof Hash)) return { name: str(p), label: str(p), get: async o => getProp(o, str(p)) };
    const e = entry(p, c, allowed), x = e.expression; if (x === undefined && allowed.includes("expression") && !e.label) c.fail("The expression key is missing.", { id: "DictionaryKeyMissing", cat: "InvalidArgument" }); const src = x ?? e.label, format = e.formatstring === undefined ? null : str(e.formatstring), raw = src instanceof ScriptBlock ? async o => one(await c.call(src, { dollar: o })) : async o => getProp(o, str(src));
    return { ...(src instanceof ScriptBlock ? {} : { name: str(src) }), label: e.label === undefined ? src instanceof ScriptBlock ? src.text.trim() : str(src) : str(e.label), named: e.label !== undefined, calc: e.label !== undefined || src instanceof ScriptBlock, width: e.width === undefined ? 0 : +e.width, align: e.alignment === undefined ? null : low(str(e.alignment)), desc: e.descending, asc: e.ascending, get: raw, text: format ? v => v === null || v === undefined ? "" : /\{0/.test(format) ? formatOp(format, [v]) : fmtValue(v, format) : null };
  });
}
/** Names with * become the properties of this object. keep: also names that it does not have. */
const expand = (C, o, keep) => C.flatMap(x => x.calc || !x.name ? [x] : pick(o, [x.name], keep).map(p => ({ ...x, label: p.label, get: async v => p.get(v) })));

const SHARED = { GroupBy: "object", View: "string", InputObject: "object pipe", Force: "switch" }, NOT = ["Expand", "ShowError", "DisplayError", "ExcludeProperty"];
/** The part that all Format commands have in common: start, groups, end. make(o) builds { spec for the start, entry: async o => spec }. */
function formatter(kind, make) {
  return {
    begin(c) { c.my.cols = columns(c, c.p.Property); const g = c.p.GroupBy; c.my.by = g === undefined ? null : columns(c, [g])[0]; if (c.p.View) c.fail(`The view name ${c.p.View} cannot be found.`, { id: "FormatViewNotFound", cat: "ObjectNotFound" }); },
    async process(c) {
      const v = c.p.InputObject; if (v === null || v === undefined) return; if (v instanceof Fmt) return c.out(v); if (Array.isArray(v)) { for (const x of v) await one1(c, x, kind, make); return; }
      if (v instanceof Hash) { for (const [k, x] of v.entries()) await one1(c, new PSObj(["System.Collections.DictionaryEntry", "System.ValueType", "System.Object"], { Name: k, Key: k, Value: x }), kind, make); return; } await one1(c, v, kind, make);
    },
    async end(c) { const M = c.my; if (!M.open) return; await c.out(new Fmt("close")); await c.out(new Fmt("end")); }
  };
}
async function one1(c, v, kind, make) {
  const M = c.my; if (isPlain(v) && !M.cols.length || isError(v) && !c.p.Force) return c.out(v); if (!M.open) { M.how = await make(c, v); if (!M.how) return; M.open = true; await c.out(new Fmt("start", { kind, ...M.how.start })); M.group = undefined; }
  const by = M.by, g = by ? `   ${by.label}: ${show(await by.get(v))}` : M.how.group ? str(M.how.group(v)) : null; if (g !== M.group) { if (M.group !== undefined) await c.out(new Fmt("close")); M.group = g; await c.out(new Fmt("group", { head: g })); } await c.out(new Fmt("entry", await M.how.entry(v), v));
}
const limit = c => { const n = c.sh.get("FormatEnumerationLimit"); return isNum(n) ? +n : 4; };

cmdlet("Format-Table", {
  alias: ["ft"], syn: "Shows objects as a table. It belongs at the very end of a pipeline.",
  params: { Property: "object[] 0", AutoSize: "switch", HideTableHeaders: "switch", RepeatHeader: "switch", Wrap: "switch", ...SHARED }, real: NOT,
  about: { Property: "Which columns, in which order. A hashtable with Label and Expression makes a column of your own.", AutoSize: "Looks at all rows first and makes every column as wide as it needs to be.", Wrap: "Long text goes on in the next line instead of being cut.", GroupBy: "Starts a new table whenever this property changes. Sort by it first.", HideTableHeaders: "Leaves out the names above the columns." },
  ex: [["Get-Service | Format-Table Name, Status", "Two columns only."], ["Get-Process | Format-Table Name, @{ n = 'MB'; e = { $_.WS / 1MB -as [int] } }", "The second column is calculated."]],
  ...formatter("table", async (c, v) => {
    const P = c.p, M = c.my, n = limit(c), o = { wrap: !!P.Wrap, hide: !!P.HideTableHeaders, ...(P.AutoSize ? { auto: true } : {}) }; if (!M.cols.length) { const view = viewOf(v), cols = view?.table ? viewCols(view.table, v) : view?.list0 ? listCols(view.list0) : allCols(v).slice(0, 10); if (!cols.length) return null; return { start: { cols, view: !!view?.table, ...o }, group: M.by ? null : view?.group, entry: async x => tableRow(cols, x, n) }; }
    const cols = expand(M.cols, v, true); if (!cols.length) return null; return { start: { cols, ...o }, entry: async x => { const V = []; for (const k of cols) V.push(await k.get(x)); return { cells: V.map((y, i) => cols[i].text ? cols[i].text(y) : show(y, n)), sides: V.map(side) }; } };
  })
});
cmdlet("Format-List", {
  alias: ["fl"], syn: "Shows every object as a list, one property per line.", params: { Property: "object[] 0", ...SHARED }, real: NOT,
  about: { Property: "Which properties. A * shows all of them, also the hidden ones." }, ex: [["Get-Service Spooler | Format-List *", "Everything there is to know about one service."], ["Get-Process -Id $PID | Format-List Name, Id, Path", "Three properties."]],
  ...formatter("list", async (c, v) => {
    const M = c.my, n = limit(c); if (!M.cols.length) return { start: {}, entry: async x => { const view = viewOf(x); return { values: (view?.list0 ? listCols(view.list0, x) : allCols(x)).map(k => [k.label, show(k.get(x), n)]) }; } };
    return { start: {}, entry: async x => { const V = []; for (const k of expand(M.cols, x, false)) { const y = await k.get(x); V.push([k.label, k.text ? k.text(y) : show(y, n)]); } return { values: V }; } };
  })
});
cmdlet("Format-Wide", {
  alias: ["fw"], syn: "Shows one property of many objects, side by side.", params: { Property: "object 0", AutoSize: "switch", Column: "int", ...SHARED }, real: NOT, about: { Column: "How many columns." },
  ...formatter("wide", async (c, v) => {
    const M = c.my, x = M.cols[0], P = c.p, name = ["Name", "Id", "Key"].find(k => getProp(v, k) !== undefined), first = allCols(v)[0], get = x ? x.get : async o => name ? getProp(o, name) : first?.get(o); if (!x && !name && !first) return null; return { start: { columns: P.Column, auto: !!P.AutoSize }, entry: async o => ({ cell: show(await get(o)) }) };
  })
});

/** Give objects to the screen, and tell the game that somebody has seen them. */
export const print = (c, L) => { c.run.con.say(toText(L, { cols: c.cols, sh: c.sh, plain: false })); for (const v of L) for (const x of v instanceof Fmt ? [].concat(v.src ?? []) : [v]) c.run.rec?.objs.push(x); };
const collect = { begin(c) { c.my.L = []; }, process(c) { const v = c.p.InputObject; if (v !== undefined) c.my.L.push(...(Array.isArray(v) ? v : [v])); } };
cmdlet("Out-String", {
  alias: ["oss"], syn: "Turns objects into the text that you would see on the screen.", params: { Stream: "switch", Width: "int", NoNewline: "switch", InputObject: "object pipe" }, about: { Stream: "One string per line instead of one long string. Good before Select-String.", Width: "How wide the text may be." }, ex: [["Get-Service | Out-String -Stream | Select-String run", "Searches in the table, not in the objects."]], ...collect,
  async end(c) { const t = toText(c.my.L, { cols: c.p.Width ?? c.cols, sh: c.sh, plain: true }); if (c.p.Stream) await c.out(t.replace(/\n$/, "").split("\n")); else await c.out(c.p.NoNewline ? t.replace(/\n/g, "") : t); }
});
cmdlet("Out-Host", { alias: ["oh"], module: "Microsoft.PowerShell.Core", syn: "Shows objects on the screen. Nothing goes on down the pipeline.", params: { Paging: "switch", InputObject: "object pipe" }, about: { Paging: "One page at a time. q leaves." }, ...collect, async end(c) { if (c.p.Paging) { c.run.con.flush(); const t = toText(c.my.L, { cols: c.cols, sh: c.sh, plain: false }); if (c.run.rec) { c.run.rec.out += t.replace(/\x1b\[[\d;]*m/g, ""); for (const v of c.my.L) c.run.rec.objs.push(v); } await c.run.con.io.page(t, "Out-Host"); } else print(c, c.my.L); } });
cmdlet("Out-Default", { module: "Microsoft.PowerShell.Core", syn: "Sends output to where it goes when you say nothing: the screen.", params: { Transcript: "switch", InputObject: "object pipe" }, ...collect, end(c) { print(c, c.my.L); } });
cmdlet("Out-Null", { module: "Microsoft.PowerShell.Core", syn: "Throws the output away.", params: { InputObject: "object pipe" }, ex: [["New-Item logs -ItemType Directory | Out-Null", "Makes the folder and says nothing."]], process() {} });
