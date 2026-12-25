/** Small shared pieces. */
import { Fragment, createContext, useContext } from "react";
import { older } from "../game/progress.js";
import { C, Pix } from "../art/pix.js";
import { colour } from "../term/color.js";
import { Icon, Sprite } from "./Sprite.jsx";

/** The settings, for everything that is drawn far away from the screens. */
export const Prefs = createContext({ bash: true });
export const usePrefs = () => useContext(Prefs);

/* ---------- text ---------- */
/** A long path may break after a backslash, and nowhere else. */
const path = t => t.length < 14 ? t : t.split(/(?<=[\w~.:$*][\\/])(?=\.?\w)/).map((x, i) => i ? <Fragment key={i}><wbr />{x}</Fragment> : x);
/** Get-ChildItem, -Recurse and C:\Island move to the next line in one piece. A browser would break them at the dash, and that teaches the wrong spelling. */
const WORD = /(\S*[\\/]\S+|\S*-[A-Za-z]\S*)/;
const soft = t => t.split(WORD).map((x, i) => i % 2 ? <span key={i} className="keep">{path(x)}</span> : x);
/** Text with `commands` in backticks. The comma or full stop after a command stays with its last word. */
export const Rich = ({ text }) => String(text ?? "").split(/(`[^`]+`[.,:;!?)]*)/).map((x, i) => {
  const [, code, end] = x.match(/^`([^`]+)`(.*)$/) ?? []; if (!code) return <Fragment key={i}>{soft(x)}</Fragment>; if (!end) return <code key={i}>{soft(code)}</code>;
  const at = code.lastIndexOf(" ") + 1; return <Fragment key={i}>{at > 0 && <code className="head">{soft(code.slice(0, at))}</code>}<span className="keep"><code className={at ? "tail" : undefined}>{path(code.slice(at))}</code>{end}</span></Fragment>;
});
/** A command as plain text, with its words in one piece. of: draws the pieces. */
export const Whole = ({ text, of: Of }) => { const inner = x => Of ? <Of text={x} /> : x; return text.split(WORD).map((x, i) => i % 2 ? <span key={i} className="keep">{inner(x)}</span> : <Fragment key={i}>{inner(x)}</Fragment>); };

/** Cut coloured pieces [{ t, c }] at the places in `at`, so that a mark can start and end in the middle of one. Gives [{ t, c, from }]. */
export function cut(parts, at) {
  const out = []; let n = 0; for (const { t, c } of parts) { const end = n + t.length, S = [n, ...at.filter(x => x > n && x < end), end]; for (let i = 0; i < S.length - 1; i++) out.push({ t: t.slice(S[i] - n, S[i + 1] - n), c, from: S[i] }); n = end; } return out;
}
/** The words of a line: where each one starts, so that a line only breaks between them. */
const words = text => [...text.matchAll(/\S+/g)].map(m => [m.index, m.index + m[0].length]);
/**
 * Where the pieces of an explanation stand in the line: for every piece a list of [from, to].
 * A piece can lie inside another one, and it can leave something out: "Where-Object { … }" or "( ).Count".
 */
export function locate(line, pieces) {
  let last = 0; return pieces.map(piece => {
    for (const start of [last, 0]) {
      const at = line.indexOf(piece, start); if (at >= 0) { last = at + 1; return [[at, at + piece.length]]; }
      let n = start; const R = []; for (const w of piece.split(/[\s…]+/).filter(Boolean)) { const k = line.indexOf(w, n); if (k < 0) { R.length = 0; break; } R.push([k, n = k + w.length]); } if (R.length) { last = R[0][0] + 1; return R; }
    } return [];
  });
}
/** A line of PowerShell in the colours of the terminal. marks: from locate(). hot: the one that stands out. onHot(i): the mouse is on mark i, or on none (-1). */
export function Code({ text, marks = [], hot = -1, onHot }) {
  const W = words(text), P = cut(colour(text), [...new Set([...W.flat(), ...marks.flat(2)])].sort((a, b) => a - b)), out = [];
  const inside = (m, x) => m.find(([a, b]) => x >= a && x < b), of = x => marks.reduce((best, m, i) => { const r = inside(m, x); return r && (best < 0 || r[1] - r[0] < size(marks[best], x)) ? i : best; }, -1), size = (m, x) => { const r = inside(m, x); return r[1] - r[0]; };
  const cls = (x, more = "") => [more, marks.length && inside(marks[hot] ?? [], x) && "hot", onHot && of(x) >= 0 && "mark"].filter(Boolean).join(" ") || undefined; let end = 0;
  for (const [a, b] of W) {
    if (a > end) out.push(<span key={`s${a}`} className={end && inside(marks[hot] ?? [], a - 1) && inside(marks[hot], a) ? "hot" : undefined}>{text.slice(end, a)}</span>);
    out.push(<span key={a} className="word">{P.filter(p => p.from >= a && p.from < b).map(p => <span key={p.from} className={cls(p.from, p.c)} onMouseEnter={onHot ? () => onHot(of(p.from)) : undefined}>{p.t}</span>)}</span>); end = b;
  }
  return <span className={`code ${hot >= 0 && marks[hot]?.length ? "lit" : ""}`} onMouseLeave={onHot ? () => onHot(-1) : undefined}>{out}{text.slice(end)}</span>;
}

/** What to type, as lines a person can read. Editor steps carry their own description. */
export const fixLines = fix => [fix].flat().map(f => typeof f === "string" ? f : f.say ?? (f.press === "INT" ? "Ctrl+C" : "")).filter(Boolean);
/** The text of a file, line by line with numbers, so that a line that wraps still reads as one line. */
export const File = ({ text }) => <pre className="file">{text.split("\n").map((l, i) => <span key={i}>{l ? <Code text={l} /> : " "}</span>)}</pre>;
export const Fix = ({ fix }) => <div className="fix">{[fix].flat().map((f, i) => {
  const [l] = fixLines(f); if (!l) return null; if (typeof f === "string") return <pre key={i}><Code text={l} /></pre>; if (/^Ctrl/.test(l)) return <p key={i}><Key>{l}</Key></p>;
  const at = l.lastIndexOf("\n\n"); if (at < 0) return <p key={i}><Rich text={l} /></p>; return <div key={i}><File text={l.slice(0, at)} /><p><Rich text={l.slice(at + 2).replace(/^t/, "T")} /></p></div>;
})}</div>;

/* ---------- controls ---------- */
export const Key = ({ children }) => <kbd className="keycap">{children}</kbd>;
export function Button({ kind = "plain", icon, children, k, className = "", ...rest }) { return <button type="button" className={`btn ${kind} ${className}`} {...rest}>{icon && <Icon name={icon} color={/main|paper/.test(kind) ? C.ink : C.foam} />}<span>{children}</span>{k && <Key>{k}</Key>}</button>; }
/** A row of choices, one of them on. The arrow keys move between them. */
export const Pick = ({ id, label, value, set, options }) => {
  const move = e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = options.findIndex(([v]) => v === value), n = (i + d + options.length) % options.length; set(options[n][0]); e.currentTarget.children[n].focus(); };
  return <div className="picks" role="radiogroup" id={id} aria-label={label} onKeyDown={move}>{options.map(([v, t], i) => <button key={v} type="button" role="radio" aria-checked={v === value} tabIndex={v === value || (i === 0 && !options.some(([x]) => x === value)) ? 0 : -1} onClick={() => set(v)}>{t}</button>)}</div>;
};

/* ---------- lanterns ---------- */
const LAMP = ["...www...", "..w...w..", "..WWWWW..", ".Wa.b.aW.", "Wa.bcb.aW", "Wa.bcb.aW", "Wa.bcb.aW", ".Wa.b.aW.", "..WWWWW..", "...www..."], lamps = {};
/** One lantern, 11 by 12 dots. state: on, off or now. */
export const lantern = state => lamps[state] ??= (() => {
  const on = state !== "off", p = new Pix(11, 12), glass = on ? C.lantern : "#1c3a46"; p.ell(5, 6, 3, 2.4, glass);
  return p.rows(1, 1, LAMP, { w: C.woodd, W: on ? C.wood : C.woodd, a: on ? C.lanternd : "#142c37", b: on ? C.lanternl : "#2a4d59", c: on ? C.white : "#1c3a46" }).outline(C.ink);
})();
/** One lantern for every step: lit when it is done. The one that swings is the step you are at. */
export const Lamps = ({ done, at, scale = 2 }) => <span className="lamps" role="img" aria-label={`${done.filter(Boolean).length} of ${done.length} done`}>{done.map((d, i) => <i key={i} className={d ? "on" : i === at ? "now" : ""}><Sprite pix={lantern(d ? "on" : "off")} scale={scale} /></i>)}</span>;

/** The line about Windows PowerShell 5.1, only where something differs. */
export const V5 = ({ m }) => { const d = older(m); return d && <p className="v5">{d[0] && <b>{d[0]}</b>}<Rich text={d[1]} /></p>; };
export const PEOPLE = { tala: ["Chief Tala", "runs the station"], rafi: ["Rafi", "turbine mechanic"], odette: ["Odette", "cook and quartermaster"], kimo: ["Dr. Kimo", "reef scientist"], bea: ["Bea", "apprentice on the radio"] };
export const who = from => PEOPLE[String(from).toLowerCase()] ?? [from, "on the radio"];
export const plural = (n, w, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;
