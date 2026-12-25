/**
 * The colours PSReadLine gives to a line while it is typed. The input line, the finished lines, the book and the screening call use them.
 * The classes are ps-command, ps-parameter, ps-string, ps-variable, ps-number, ps-operator, ps-keyword, ps-type, ps-member, ps-comment and ps-argument, see term.css.
 */
import { tokens } from "../sim/core/parse.js";
import { lines } from "./ansi.js";

const seen = new Map();
/** PowerShell text -> [{ t: "text", c: "class" }]. Never throws: what cannot be read keeps the normal colour. */
export function colour(text) {
  const src = String(text ?? ""), had = seen.get(src); if (had) return had; const out = []; let at = 0, T = []; try { T = tokens(src); } catch { /* a line without colours is still a line */ }
  for (const k of T) { if (k.start < at || k.end <= k.start) continue; if (k.start > at) out.push({ t: src.slice(at, k.start), c: "" }); out.push({ t: src.slice(k.start, k.end), c: `ps-${k.type}` }); at = k.end; }
  if (at < src.length) out.push({ t: src.slice(at), c: "" }); if (seen.size > 400) seen.clear(); seen.set(src, out); return out;
}
/** The same for a text with several lines: one list of parts for every line. */
export const colourLines = text => lines(colour(text));
