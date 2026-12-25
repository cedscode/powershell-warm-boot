/** F3: what went through the last pipeline. PowerShell passes on objects, not lines of text, and here they can be seen on their way. */
import { useEffect, useRef, useState } from "react";
import { Hash, PSObj, defsOf, getProp, str, typeName } from "../sim/core/objects.js";
import { Code } from "./Bits.jsx";
import { Icon } from "./Sprite.jsx";

/** The short name of a type, the way people say it. */
const short = t => { const n = t.split(".").pop().replace(/`.*$/, ""); return /^Selected\./.test(t) ? `${n}, cut to size` : /^Deserialized\./.test(t) ? `${n}, a copy` : n; };
const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
/** Layout for the screen. After Format-Table there is no data left, and that surprises everybody once. */
const isLayout = s => /^Format-/.test(s.name ?? "") || s.types.some(t => /Internal\.Format/.test(t));
/** The three or four properties that tell most about an object: those that its table shows, or the first ones it has. */
function traits(v) {
  if (v === null || v === undefined) return [["", "$null"]]; if (v instanceof Hash) return Object.entries(v.toObject?.() ?? {}).slice(0, 4).map(([k, x]) => [k, str(x)]);
  if (!(v instanceof PSObj)) return [["", str(v)]]; const cols = defsOf(v).find(d => d.view?.table)?.view.table.map(c => c.prop ?? c.label).filter(Boolean) ?? [], has = n => { try { const x = getProp(v, n); return x === undefined || typeof x === "function" ? null : str(x); } catch { return null; } };
  const best = [...new Set([...["Name", "ProcessName", "DisplayName"].filter(n => cols.includes(n) || v.has(n)).slice(0, 1), ...cols, ...v.names()])], out = []; for (const n of best) { if (out.length === 4) break; const x = has(n); if (x) out.push([n, x]); } return out.length ? out : [["", str(v)]];
}
function Thing({ v }) { return <li title={typeName(v)}>{traits(v).map(([k, x], i) => <span key={i}>{k && <i>{k} </i>}{x.replace(/\s+/g, " ").slice(0, 60)}</span>)}</li>; }

function Stage({ s, before, last }) {
  const lay = isLayout(s), sieve = before && s.n < before.n && s.n > 0 && /^(?:Where|Select)-Object$/.test(s.name ?? "");
  return <li className={s.n ? "" : "dry"}><div className="xray-cmd"><Code text={s.src} /></div>
    <p className="xray-n"><b>{sieve ? `${s.n} of ${before.n}` : s.n}</b> {s.n === 1 && !sieve ? "object" : "objects"}{s.types.length > 0 && !lay && <span title={s.types.join("\n")}>{s.types.slice(0, 2).map(short).join(", ")}{s.types.length > 2 && ` and ${s.types.length - 2} more`}</span>}<em>{last ? "to the screen" : "to the next command"}</em></p>
    {lay ? <p className="xray-why">Layout for the screen. The data ends here, so a Format command always comes last.</p> : s.n === 0 ? <p className="xray-why">{last ? "Nothing came out." : "Nothing came out, so the next command got nothing."}</p> : <ul>{s.sample.slice(0, 3).map((v, i) => <Thing key={i} v={v} />)}{s.n > Math.min(3, s.sample.length) && <li className="more">and {many(s.n - Math.min(3, s.sample.length), "more object").replace("more objects", "more")}</li>}</ul>}</li>;
}

/** rec: the record of the last line that had a pipeline, or null. onClose: back to the terminal. */
export function Xray({ rec, onClose }) {
  const P = rec?.pipes?.filter(p => p.stages.length) ?? [], [at, set] = useState(0), box = useRef(null), i = Math.min(at, P.length - 1), p = P[i]; useEffect(() => { set(Math.max(0, P.length - 1)); }, [rec]); useEffect(() => { box.current?.scrollTo?.({ left: 0 }); }, [rec, i]);
  return <section className="xray" aria-label="X-ray of the last pipeline"><header><Icon name="xray" /><h2>X-ray</h2>{p ? <p>What came out of every part of the pipe</p> : <p>Nothing went through a pipe yet. Run a command, and look here again.</p>}
    {P.length > 1 && <span className="xray-turn"><button type="button" className="btn ghost square" aria-label="Pipeline before this one" disabled={i === 0} onClick={() => set(i - 1)}><Icon name="back" /></button>{i + 1} of {P.length}<button type="button" className="btn ghost square" aria-label="Next pipeline" disabled={i === P.length - 1} onClick={() => set(i + 1)}><Icon name="next" /></button></span>}
    <button type="button" className="btn ghost square" aria-label="Close the X-ray" onClick={onClose}><Icon name="x" /></button></header>
    {p && <ol ref={box} tabIndex={0} aria-label={`${many(p.stages.length, "part")}: ${p.src}`}>{p.stages.map((s, n) => <Stage key={n} s={s} before={p.stages[n - 1]} last={n === p.stages.length - 1} />)}</ol>}</section>;
}
