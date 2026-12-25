/**
 * What becomes of an object on its way into another process or to another machine: the values arrive, the methods do not.
 * Used by jobs and by remote sessions. On the other side the type has "Deserialized." in front of its name.
 */
import { CUSTOM, Enum, Hash, PSObj, ScriptBlock, Span, TypeRef, isNum, propsOf, str } from "./core/objects.js";
import { PSError, isError } from "./core/errors.js";

const low = s => String(s).toLowerCase(), simple = v => v === null || v === undefined || typeof v !== "object" || isNum(v) || v instanceof Date || v instanceof Span || v instanceof Enum;
/** An object arrives with its properties, and what stands in those properties arrives as text. Lists and hash tables do not count as a level. */
export function wire(v, depth = 1) {
  if (simple(v)) return v ?? null; if (v instanceof ScriptBlock || v instanceof TypeRef) return str(v); if (Array.isArray(v)) return v.map(x => wire(x, depth)); if (v instanceof Hash) return new Hash(v.entries().map(([k, x]) => [k, wire(x, depth)]), v.ordered);
  if (!(v instanceof PSObj) || isError(v)) return v; if (!depth) return str(v); const far = v.types[0].startsWith("Deserialized."), o = new PSObj(far ? v.types.slice() : [...v.types.map(t => `Deserialized.${t}`), ...(v.types.includes(CUSTOM) ? [CUSTOM] : [])]); o.said = str(v);
  for (const p of propsOf(v)) { let x = null; try { x = p.value; } catch (e) { if (!(e instanceof PSError)) throw e; } o.add(p.name, wire(x, depth - 1), p.kind === "Property" ? "Property" : "NoteProperty"); } return o;
}
/** Says where an object comes from. Text and numbers have no place for that. */
export function stamp(v, host, show, id, job = null) { if (v instanceof PSObj && !isError(v)) { v.add("PSComputerName", host).add("RunspaceId", id).add("PSShowComputerName", show); if (job) v.add("PSSourceJobInstanceId", job); } return v; }
/** A number like 5f0c2a9e-…, always the same on the same machine. */
export function guid(sys) { let t = ""; while (t.length < 32) t += sys.rand(65536).toString(16).padStart(4, "0"); return `${t.slice(0, 8)}-${t.slice(8, 12)}-4${t.slice(13, 16)}-a${t.slice(17, 20)}-${t.slice(20)}`; }

/** Every variable in a piece of code, as [{ name, scope }]. */
export function varsIn(node, out = []) { if (!node || typeof node !== "object") return out; if (Array.isArray(node)) { for (const x of node) varsIn(x, out); return out; } if (node instanceof ScriptBlock) return varsIn(node.ast, out); if (node.k === "var") out.push({ name: node.name, scope: node.scope ?? null }); for (const [k, x] of Object.entries(node)) if (k !== "src" && x && typeof x === "object") varsIn(x, out); return out; }
/** The values of all $using: variables in a block, taken now: a function for Run.using. travel: what happens to a value on the way. */
export function carry(run, ast, travel = wire) {
  const M = new Map(); for (const { name, scope } of varsIn(ast)) if (scope === "using" && !M.has(low(name))) { if (!run.has(name)) throw new PSError(`The value of the using variable '$using:${name}' cannot be retrieved because it has not been set in the local session.`, { id: "UsingVariableIsUndefined,Microsoft.PowerShell.Commands.InvokeCommandCommand", cat: "InvalidOperation" }); M.set(low(name), travel(run.get(name))); }
  return name => { if (!M.has(low(name))) throw new PSError(`The value of the using variable '$using:${name}' cannot be retrieved because it has not been set in the local session.`, { id: "UsingVariableIsUndefined", cat: "InvalidOperation" }); return M.get(low(name)); };
}
