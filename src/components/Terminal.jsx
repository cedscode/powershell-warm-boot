/** The PowerShell window on the page: draws what the Tty holds, and hands it the keys. */
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { C, Pix, rnd } from "../art/pix.js";
import { SETTINGS } from "../game/progress.js";
import { ansi } from "../term/ansi.js";
import { keyName } from "../term/tty.js";
import { Editor } from "./Editor.jsx";
import { letterSize } from "./fit.js";
import { Icon, Sprite } from "./Sprite.jsx";
import { Words } from "./Words.jsx";

const Parts = ({ parts }) => parts.map((p, i) => p.c || p.s ? <span key={i} className={p.c || undefined} style={p.s}>{p.t}</span> : p.t);
const Line = memo(function Line({ l }) { return <div className={`ln ${l.kind}`}><Parts parts={l.parts} /></div>; });

/** The command that is being typed, and below it what Ctrl+R looks for or what Ctrl+Space found. */
function Prompt({ tty, on }) {
  const { rows, status } = tty.look(), g = tty.grid();
  return <><div className={`typing ${on ? "" : "away"}`}>{rows.map((r, i) => <div key={i} className="ln now"><Parts parts={r} /></div>)}</div>{status && <div className="ln recall">{status}</div>}
    {g && <div className="menu" role="listbox" aria-label={`${g.n} choices`}>{g.above > 0 && <div className="ln dim">{g.above} more above</div>}{g.rows.map((R, i) => <div key={i} className="ln">{R.map((o, k) => <span key={k} role="option" aria-selected={o.on} className={`k-${o.kind ?? "any"} ${o.on ? "on" : ""}`} style={{ width: `${g.width}ch` }}>{o.label}</span>)}</div>)}{g.below > 0 && <div className="ln dim">{g.below} more below</div>}{g.hint && <div className="ln tip">{g.hint}</div>}</div>}</>;
}
const Live = ({ S }) => <div className="live"><div>{String(S.text).replace(/\n$/, "").split("\n").map((l, i) => <div key={i} className="ln"><Parts parts={ansi(l)} /></div>)}</div><div className="ln foot">{S.hint}</div></div>;
/** What the keys do right now, in the bar of the window. */
function tip(tty) {
  const { screen: S, input: i, busy } = tty; if (S) return S.kind === "more" ? "Space: next page. Enter: next line. Q: stop" : S.kind === "live" ? "Q: back to the prompt" : ""; if (!i) return busy ? "Working. Ctrl+C stops it" : "";
  if (i.search) return "Ctrl+R: older. Enter: run it. Esc: keep it"; if (i.menu) return "Arrows: choose. Enter: take it. Esc: never mind"; if (i.kind !== "command") return i.hidden ? "What you type stays secret. Enter sends it" : "Enter sends your answer"; return i.cont ? "This is not finished yet. Ctrl+C starts over" : "Tab completes. Ctrl+Space shows all";
}

/* ---------- effects ---------- */
/** A code that nobody has ever scanned. */
let code = null; const qr = () => { if (code) return code; const p = new Pix(21, 21).rect(0, 0, 21, 21, C.white); for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) if (rnd(x, y, 7) > 0.5) p.px(x, y, "#0b63b8"); for (const [x, y] of [[0, 0], [14, 0], [0, 14]]) p.rect(x - 1, y - 1, 9, 9, C.white).rect(x, y, 7, 7, "#0b63b8").rect(x + 1, y + 1, 5, 5, C.white).rect(x + 2, y + 2, 3, 3, "#0b63b8"); return code = p; };
/** The screen that everybody knows. Ours counts faster than the real one. */
function Blue({ why }) {
  const [n, set] = useState(0); useEffect(() => { const t = setInterval(() => set(x => Math.min(100, x + 5 + Math.round(Math.random() * 14))), 180); return () => clearInterval(t); }, []);
  return <div className="fx blue" role="alert"><b>:(</b><p>The server ran into a problem and has to restart. Buck is writing down what happened, and then it comes back by itself.</p><p>{n}% complete</p><div><Sprite pix={qr()} scale={4} /><p>Stop code: {why || "CRITICAL_PROCESS_DIED"}<br />Do not scan the picture. It is a fish.</p></div></div>;
}
const POST = ["BUCKTECH ISLAND SERVER", "", "memory check ....... all still there", "disk check ......... a little sandy", "tide check ......... going out", "", "Warm boot. No need to blow on anything."];
/** desk.fx: { name, data }, for as long as it lasts. Names that nobody knows show nothing. */
function Fx({ fx }) {
  if (!fx) return null; const d = fx.data, kind = typeof d === "string" ? d : d?.kind; if (/^(?:blue|bluescreen|crash)$/.test(fx.name) || (/^(?:off|shutdown)$/.test(fx.name) && kind === "crash")) return <Blue why={d?.why ?? d?.stop} />;
  if (/^(?:off|shutdown)$/.test(fx.name)) return <div className="fx off"><i /></div>; if (/^(?:post|boot)$/.test(fx.name)) return <div className="fx post">{POST.map((l, i) => <div key={i} style={{ animationDelay: `${i * 70}ms` }}>{l || "\u00a0"}</div>)}</div>; return /^(?:warp|rewind)$/.test(fx.name) ? <div className="fx warp" /> : null;
}

/**
 * desk: from game/desk.js. onHint: F1. size: font size in px. still: true while a window covers the terminal, so keys go there. quiz: from memory, so the explanations under the prompt suggest nothing.
 */
export function Terminal({ desk, onHint, size = 15, still = false, quiz = false, label = "Terminal", children }) {
  const { tty } = desk; useSyncExternalStore(tty.subscribe, () => tty.v); const box = useRef(null), field = useRef(null), probe = useRef(null), stick = useRef(true), sized = useRef(""), [on, setOn] = useState(false), [dim, setDim] = useState({ rows: tty.rows, cols: tty.cols, cell: [9, 21] }), [fs, setFs] = useState(size);
  const focus = useCallback(() => field.current?.focus({ preventScroll: true }), []);
  useEffect(() => { tty.hooks.copy ??= t => { navigator.clipboard?.writeText(t).catch(() => {}); }; }, [tty]);
  useLayoutEffect(() => {
    const measure = () => {
      const b = box.current, p = probe.current; if (!b || !p) return; const r = p.getBoundingClientRect(), cw = r.width / 50, lh = r.height, room = b.clientWidth - 28; if (!cw) return;
      const now = parseFloat(getComputedStyle(p).fontSize), key = `${room} ${size}`, want = letterSize({ room, letter: cw, now, size, usual: SETTINGS.size, fresh: sized.current !== key }); sized.current = key; if (want !== now && want !== fs) { setFs(want); return; }
      const cols = Math.max(40, Math.floor(room / cw)), rows = Math.max(8, Math.floor((b.clientHeight - 20) / lh)); if (cols !== tty.cols || rows !== tty.rows) { tty.cols = cols; tty.rows = rows; tty.touch(); } setDim(d => d.rows === rows && d.cols === cols && d.cell[0] === cw && d.cell[1] === lh ? d : { rows, cols, cell: [cw, lh] });
    };
    measure(); const o = new ResizeObserver(measure); o.observe(box.current); document.fonts?.ready.then(measure); return () => o.disconnect();
  }, [tty, size, fs]);
  const S = tty.screen, full = S && S.kind !== "more"; useLayoutEffect(() => { const b = box.current; if (b && stick.current && !full) b.scrollTop = b.scrollHeight; });
  useEffect(() => { if (!still) focus(); }, [still, focus, desk]);
  // Typing anywhere on the page types here, so losing the focus never costs anything.
  useEffect(() => {
    if (still) return; const f = e => { const a = document.activeElement, k = keyName(e); if (!k || e.defaultPrevented || a === field.current || /^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName ?? "") || document.querySelector("dialog[open]")) return; if ([...k].length !== 1 || (k === " " && a && a !== document.body)) return; e.preventDefault(); focus(); stick.current = true; tty.key(k); };
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  }, [still, tty, focus]);
  // The keyboard of a phone sends no names of keys. It says what it wants to do to the text instead.
  useEffect(() => { const b = field.current, f = e => { const k = { deleteContentBackward: "Backspace", deleteWordBackward: "Ctrl+Backspace", insertLineBreak: "Enter", insertParagraph: "Enter" }[e.inputType]; if (!k) return; e.preventDefault(); tty.key(k); }; b.addEventListener("beforeinput", f); return () => b.removeEventListener("beforeinput", f); }, [tty]);
  const down = e => {
    const k = keyName(e); if (!k) return; if (k === "F1") { e.preventDefault(); onHint?.(); return; } if (/F\d+$/.test(k) && !/^(?:Shift\+)?F8$/.test(k)) return;
    // Shift+Tab goes back through the choices. Without any it leaves the terminal, so that nobody gets stuck in here. Ctrl+V comes back as a paste.
    if (k === "Shift+Tab" && !full && !tty.input?.tab && !tty.input?.menu) return; if (k === "Ctrl+v" || k === "Shift+Insert" || k === "Ctrl+Insert") return; if (k === "Ctrl+c" && String(getSelection()).length) return;
    if (!full && !tty.input?.menu && !(S && k === "PageDown") && (k === "PageUp" || k === "PageDown")) { e.preventDefault(); const b = box.current; b.scrollTop += (k === "PageUp" ? -0.9 : 0.9) * b.clientHeight; return; }
    e.preventDefault(); stick.current = true; tty.key(k);
  };
  const say = tip(tty), bars = full ? [] : tty.meters();
  return <section className={`term ${on ? "on" : ""} ${desk.fx ? "busy" : ""}`} style={{ "--fs": `${fs}px`, "--cols": dim.cols }} aria-label={label} onMouseUp={() => { if (!String(getSelection()).length) focus(); }}>
    <div className="term-bar"><Icon name="term" /><span>{tty.title || "Administrator: PowerShell"}</span><small>{say}</small></div>
    <div className="scroll" ref={box} onScroll={e => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 24; }}>
      <span className="probe" ref={probe} aria-hidden="true">{"M".repeat(50)}</span>
      {full ? S.kind === "edit" ? <Editor ed={S.ed} rows={dim.rows} cols={dim.cols} cell={dim.cell} poke={k => k ? tty.key(k) : tty.touch()} /> : <Live S={S} />
        : <div className="text" role="log" aria-live="off">{tty.lines.map(l => <Line key={l.id} l={l} />)}{S ? <div className="ln more"><span className="rev">-- More --</span> {S.pct}%</div> : tty.input ? <Prompt tty={tty} on={on} /> : <div className="ln now"><Parts parts={tty.tail} />{!desk.fx && <span className="cur wait"> </span>}</div>}{bars.map((b, i) => <div key={i} className="ln"><Parts parts={b} /></div>)}</div>}
    </div>
    {!full && <Words tty={tty} v={tty.v} quiz={quiz} />}
    <textarea ref={field} className="field" aria-label={`${label}. Type commands here. Shift+Tab leaves.`} autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck="false" rows="1" onFocus={() => setOn(true)} onBlur={() => setOn(false)} onKeyDown={down}
      onInput={e => { if (e.nativeEvent.isComposing) return; const t = e.currentTarget.value; e.currentTarget.value = ""; for (const ch of t) tty.key(ch === "\n" ? "Enter" : ch); }} onCompositionEnd={e => { const t = e.currentTarget.value; e.currentTarget.value = ""; for (const ch of t) tty.key(ch); }} onPaste={e => { e.preventDefault(); stick.current = true; tty.paste(e.clipboardData.getData("text")); }} />
    <Fx fx={desk.fx} />{children}
  </section>;
}
