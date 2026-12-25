/** The window of `edit` and `notepad`. The text, the cursor and the keys live in sim/edit.js, this file only draws them and passes on the mouse. */
import { useRef } from "react";
import { overlay, plain, slice } from "../term/ansi.js";
import { colourLines } from "../term/color.js";

const Parts = ({ parts }) => parts.map((p, i) => p.c || p.s ? <span key={i} className={p.c || undefined} style={p.s}>{p.t}</span> : p.t);
/** Scripts get the colours of the prompt. Everything else is plain text, and so is a line with tabs, where the colours would land in the wrong place. */
function painted(ed, v) { if (!/\.ps(?:1|m1|d1)$/i.test(v.path) || ed.L.length > 600) return () => null; const all = colourLines(ed.L.join("\n")); return r => { const p = all[r.n] && slice(all[r.n], v.left, v.left + v.width); return p && plain(p) === r.text ? p : null; }; }

/** ed: the Editor. rows, cols: the room in letters. cell: [width, height] of a letter in px. poke: draw again after the mouse did something. */
export function Editor({ ed, rows, cols, cell: [cw, lh], poke }) {
  const v = ed.view(rows, cols), paint = painted(ed, v), body = useRef(null), at = e => { const r = body.current.getBoundingClientRect(); return [Math.max(0, Math.min(v.rows.length - 1, Math.floor((e.clientY - r.top) / lh))), Math.max(0, Math.round((e.clientX - r.left) / cw) - v.gutter)]; };
  const down = e => { if (e.button) return; e.preventDefault(); ed.click(...at(e), e.shiftKey); poke(); const move = m => { ed.click(...at(m), true); poke(); }, up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); }; window.addEventListener("mousemove", move); window.addEventListener("mouseup", up); };
  return <div className="edit">
    <div className="edit-bar"><b>{v.title}</b>{v.dirty && <span>not saved yet</span>}{!v.dirty && v.isNew && <span>new file</span>}</div>
    <div className="edit-body" ref={body} onMouseDown={down} onWheel={e => { ed.scroll(Math.sign(e.deltaY) * 3); poke(); }}>{v.rows.map((r, i) => {
      const here = v.cursor?.row === i && !v.ask, marks = [...r.hl, ...(here && !v.find ? [[v.cursor.col, v.cursor.col + 1, "cur"]] : [])]; return <div key={i} className={`ln ${here ? "here" : ""}`}><span className="edit-no" style={{ width: `${v.gutter}ch` }}>{r.no}</span><Parts parts={overlay(paint(r) ?? (r.text ? [{ t: r.text, c: "" }] : []), marks)} /></div>;
    })}</div>
    <div className={`ln edit-say ${v.bad ? "bad" : ""}`}>{v.find ? <span>Find: {v.find.q}<span className="cur"> </span>{v.find.q && <em> {v.find.n ? `${v.find.at} of ${v.find.n}` : "not in here"}</em>}</span> : <span>{v.msg}</span>}<span>{v.place}</span></div>
    <div className="edit-keys">{v.keys.map(([k, t]) => <span key={k}><kbd>{k}</kbd> {t}</span>)}</div>
    {v.ask && <div className="edit-ask" role="alertdialog" aria-label={v.ask.say}><p>{v.ask.say}{v.ask.k === "name" && <>: {v.ask.text}<span className="cur"> </span></>}</p>{v.ask.buttons && <div>{v.ask.buttons.map(([t, k], i) => <button key={t} type="button" tabIndex={-1} className={i === v.ask.at ? "on" : ""} onMouseDown={e => { e.preventDefault(); e.stopPropagation(); ed.ask.at = i; poke("Enter"); }}>{t} <kbd>{k}</kbd></button>)}</div>}</div>}
  </div>;
}
