/** The desk every kind of work happens at. The terminal stands in the middle: the goal above it, Buck below it, and the paper with the explanation on the right. */
import { useCallback, useEffect, useRef, useState } from "react";
import { buck } from "../art/crabs.js";
import { C } from "../art/pix.js";
import { Button, Fix, Key, Lamps, Rich } from "./Bits.jsx";
import { LookUp } from "./Book.jsx";
import { Icon, Sprite } from "./Sprite.jsx";
import { Xray } from "./Xray.jsx";

/** Back to the keyboard of the terminal. */
export const toTerm = () => document.querySelector(".term .field")?.focus({ preventScroll: true });
/** The last line that sent objects through a pipeline. It listens at the desk, next to whoever is playing there. */
function useRec(desk) {
  const [rec, set] = useState(null); useEffect(() => { set(null); if (!desk) return; const h = desk.hooks, had = h.after, mine = h.after = (r, ...more) => { if (r?.pipes?.length) set(r); return had?.(r, ...more); }; return () => { if (h.after === mine) h.after = had; }; }, [desk]); return rec;
}

/**
 * goal: the sign above the terminal. side: the column on the right with the explanation, the monster or the board. Without it the terminal gets the whole width. buck: what stands below.
 * lamps: { done, at }, one lantern for every step. desk: from game/desk.js, for the X-ray. onHint: F1, from anywhere on the page.
 * book: { pod, here, turn, ask, onLook } for a desk with the command book, which takes the place of the side column. ask: { card } opens it at that card, a new turn closes it.
 */
export function Work({ title, state, go, sit, p, set, tools, lamps = null, goal, side = null, buck: crab, desk = null, book = null, onHint, children, tone = "", guard = true }) {
  const [look, setLook] = useState(false), [ray, setRay] = useState(false), rec = useRec(desk), has = !!book, shut = useCallback(() => { setLook(false); toTerm(); }, []), dark = useCallback(() => { setRay(false); toTerm(); }, []);
  useEffect(() => { setLook(false); }, [book?.turn]); useEffect(() => { if (book?.ask) setLook(book.ask); }, [book?.ask]);
  // F2 opens and closes the book, F3 the X-ray. Whoever has a use for these keys takes them first.
  useEffect(() => {
    const f = e => { if (!/^F[123]$/.test(e.key) || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || document.querySelector("dialog[open]")) return; e.preventDefault(); if (e.key === "F1") onHint?.(); else if (e.key === "F2") { if (look) shut(); else if (has) setLook(true); } else if (desk) { if (ray) dark(); else setRay(true); } };
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  }, [has, look, shut, ray, dark, desk, onHint]);
  // Ctrl+W closes a browser tab, and fingers that know bash will press it. Ask first.
  useEffect(() => { if (!guard) return; const f = e => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, [guard]);
  const s = p.settings, open = !!look && has;
  return <main className={`work ${tone}`}><header className="beam"><button type="button" className="btn ghost" onClick={() => go("")}><Icon name="back" /><span>Island</span></button><div className="here"><h1>{title}</h1><p>{state}</p></div>
    <div className="tools">{tools}{has && <button type="button" className={`btn ghost ${open ? "on" : ""}`} aria-expanded={open} onClick={() => open ? shut() : setLook(true)}><Icon name="book" /><span>Commands</span><Key>F2</Key></button>}{desk && <button type="button" className={`btn ghost ${ray ? "on" : ""}`} aria-expanded={ray} title="What went through the pipe" onClick={() => ray ? dark() : setRay(true)}><Icon name="xray" /><span>X-ray</span><Key>F3</Key></button>}
      {sit > 0 && <span className="sit" title="Time at the desk in this sitting"><Icon name="clock" color={C.sand} />{sit} min</span>}<button type="button" className="btn ghost square" aria-label={s.sound ? "Turn sound off" : "Turn sound on"} aria-pressed={s.sound} onClick={() => set({ sound: !s.sound })}><Icon name={s.sound ? "sound" : "mute"} /></button></div></header>
    <div className={`desk ${side || open ? "sided" : ""} ${open ? "reading" : ""} ${goal ? "" : "bare"}`}>{lamps && <Lamps {...lamps} />}{goal}
      {(side || open) && <aside className="side">{open && <LookUp card={look.card} p={p} pod={book.pod} here={book.here} onClose={shut} onLook={book.onLook} />}{side && <div className="pile" hidden={open}>{side}</div>}</aside>}
      <div className="stage">{children}</div>{ray && desk && <div className="ray"><Xray rec={rec} onClose={dark} /></div>}{crab}</div></main>;
}

/** The sign above the terminal. pix: who asks. text: what to do now. turn: a new one is printed again. head: the small line above it. */
export const Sign = ({ pix, name, head, text, turn, children, scale = 2.5, tone = "" }) => <section className={`sign ${tone}`} aria-label="What to do now">{pix && <div className="face"><Sprite pix={pix} scale={scale} title={name} /></div>}<div className="ask">{head && <div className="asker">{head}</div>}{children}<h2 key={turn} aria-live="polite"><Rich text={text} /></h2></div></section>;

/** What the next hint is about. */
const ASK = ["Ask Buck", "Which command?", "Which parameter?", "Show me the answer"], LEAD = { near: "Close. " };
/**
 * Buck, and what Buck says. say: { kind, text, n }. hints: list of the hints opened so far.
 * fix: shown when the last level is open. more: can another hint be opened? got: cards that were unlocked by the last step.
 */
export function Buck({ say, mood, hints = [], fix = null, level = 0, more = true, onHint, labels = ASK, actions, got = [] }) {
  // In a small window a new hint could open below the edge, and a reaction above it. Bring them into view.
  const end = useRef(null), box = useRef(null); useEffect(() => { if (level > 0) end.current?.scrollIntoView({ block: "nearest" }); }, [level]);
  useEffect(() => { if (/^(?:near|harm|lost|offer)$/.test(say.kind)) box.current?.scrollIntoView({ block: "nearest" }); }, [say.kind, say.text]);
  const lead = say.kind === "why" && say.n > 1 ? `${say.n} steps at once${say.moot ? ": there is nothing left to look for" : ""}. ` : LEAD[say.kind] ?? "";
  return <section className={`buck k-${say.kind}`} aria-label="Buck"><Sprite pix={buck({ mood, wing: mood === "happy" ? 1 : 0, night: true })} scale={2} title="Buck, a hermit crab with a dollar sign on the shell" />
    <div className="says" aria-live="polite">{say.kind !== "hint" && <p className="line" key={`${say.kind} ${say.text}`} ref={box}>{say.kind === "why" && <Icon name="check" color={C.lagoon} />}<span>{lead}<Rich text={say.text} /></span></p>}{say.kind === "why" && got.length > 0 && <p className="got"><Icon name="open" color={C.lantern} /><span>Unlocked: {got.map(c => <code key={c.id}>{c.name}</code>)}</span></p>}
      {hints.length > 0 && <ol className="hints">{hints.map((h, i) => <li key={i}><span><Rich text={h} /></span></li>)}</ol>}{fix && <div className="answer"><Fix fix={fix} /><p>Type it yourself. Fingers remember.</p></div>}<i ref={end} /></div>
    {(more || actions) && <div className="asks">{more && <Button k="F1" onClick={onHint}>{labels[Math.min(level, labels.length - 1)]}</Button>}{more && labels.length > 1 && <span className="deep" role="img" aria-label={`Help so far: ${level} of ${labels.length}`}>{labels.map((_, i) => <i key={i} className={i < level ? "on" : ""} />)}</span>}{actions}</div>}</section>;
}
