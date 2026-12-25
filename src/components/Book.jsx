/** The command book: one card, the shelf with all of them, and the panel that opens it at the desk. */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ALL, PODS, byId, eggById } from "../game/missions/index.js";
import { CARDS, cardById, search, stepCards, unlocked } from "../game/book.js";
import { BLANKS } from "../game/lessons/card.js";
import { brief, demo } from "../game/demo.js";
import { crab } from "../art/crabs.js";
import { C } from "../art/pix.js";
import { ansi } from "../term/ansi.js";
import { Button, Code, File, Key, Rich, Whole, usePrefs } from "./Bits.jsx";
import { Icon, Sprite } from "./Sprite.jsx";

/* ---------- one card ---------- */
/** Words in capitals are blanks: the reader puts in their own. */
const Blanks = ({ text }) => { const words = text.match(BLANKS) ?? []; return text.split(BLANKS).map((x, i) => <Fragment key={i}>{x}{words[i] && <var>{words[i]}</var>}</Fragment>); };
/** The whole command, piece by piece, so that a blank stays a blank when it is glued to something. */
const Shape = ({ card }) => { const words = []; for (const [piece, , glued] of card.parts) piece.split(" ").forEach((x, i) => { if (!words.length || i || !glued) words.push([]); words.at(-1).push(x); }); return words.map((w, i) => <Fragment key={i}>{i > 0 && " "}<span className={/-./.test(w.join("")) ? "keep" : undefined}>{w.map((x, k) => <Blanks key={k} text={x} />)}</span></Fragment>); };
const KEY = /^(?:Enter|Escape|Esc|Tab|Ctrl\+.+|F\d+|left|right|up|down)$/;
/** What somebody types while the command runs. Two spaces lie between two keys. */
const Typed = ({ say }) => <div className="typed">{say.split("  ").map((k, i) => KEY.test(k) ? <Key key={i}>{k}</Key> : <span key={i}>{k}</span>)}</div>;

/** A few lines from a terminal. PowerShell prints tables, and a table that wraps is no table any more: the letters get a little smaller first, and after that it scrolls sideways. */
export function Screen({ lines, children, label }) { const st = {}, cols = Math.max(20, ...lines.map(l => ansi(l).reduce((n, x) => n + x.t.length, 0))); return <div className="screen-shot" style={{ "--cols": cols }} tabIndex={cols > 62 ? 0 : undefined} role={cols > 62 ? "region" : undefined} aria-label={cols > 62 ? label : undefined}>{children}{lines.map((l, i) => <div key={i} className="ln">{ansi(l, st).map((x, n) => <span key={n} className={x.c || undefined}>{x.t}</span>)}</div>)}</div>; }
const bare = text => text.replace(/^(?:[ \t]*\n)+/, "").replace(/\s+$/, "");

const shown = new Map();
/** The example runs on a spare machine. What stands here is what really comes out. */
function Example({ card, i }) {
  const x = card.examples[i], key = `${card.id} ${i}`, [R, set] = useState(shown.get(key)), say = x.feed?.say ?? x.say; useEffect(() => { let live = true; if (!R) demo(card, i).then(r => { shown.set(key, r); if (live) set(r); }, e => { console.error("example:", key, e); if (live) set([{ cmd: x.cmd, out: "" }]); }); return () => { live = false; }; }, [key]); // eslint-disable-line
  return <figure className="demo" aria-busy={!R}><div className="out">{(R ?? [{ cmd: x.cmd, out: "" }]).map((r, k) => { const { lines, more } = brief(bare(r.out)); return <div key={k}><p className="in"><span className="ps">PS&gt; </span><Code text={r.cmd} /></p>{say && r.cmd === x.cmd && <Typed say={say} />}{bare(r.out) && <Screen lines={lines} label="What it prints" />}{more > 0 && <p className="more">and {more} more lines</p>}</div>; })}{!R && <p className="more">running it for you…</p>}</div><figcaption><Rich text={x.says} /></figcaption></figure>;
}
/** The Linux twin. Whoever comes from there reads this line first. */
export const Twin = ({ cmd, says }) => <div className="twin"><b>In bash</b><p><code><Whole text={cmd} /></code>{says && <> <Rich text={says} /></>}</p></div>;
/** The explanation: what it does, its twin, how it is put together, what it looks like, and one thing to remember. all: with every example. */
export function HowTo({ card, all = false }) {
  const { bash } = usePrefs(), shape = !card.list && !card.file && card.parts.length > 1, tall = card.parts.some(([piece]) => piece.length > 21), names = [card.alias ?? []].flat();
  return <div className="howto"><div className="tell"><p className="what"><Rich text={card.what} /></p>{(names.length > 0 || card.full) && <p className="names">{card.full && <span>Long form <code><Whole text={card.full} /></code></span>}{names.length > 0 && <span>{names.length > 1 ? "Short names" : "Short name"} {names.map(n => <code key={n}>{n}</code>)}</span>}</p>}{bash && card.bash && <Twin cmd={card.bash[0]} says={card.bash[1]} />}</div>
    <div className="take">{shape && <pre className="shape"><Shape card={card} /></pre>}{card.file && <div className="shape"><p>Open it with <code>{card.open}</code></p><File text={card.file.replace(/\n$/, "")} /></div>}
      <dl className={`parts ${tall ? "tall" : ""}`}>{card.parts.map(([piece, says], i) => <div key={i}><dt><Whole text={piece} of={Blanks} /></dt><dd><Rich text={says} /></dd></div>)}</dl></div>
    <div className="shows">{card.examples.slice(0, all ? 9 : 1).map((_, i) => <Example key={`${card.id}${i}`} card={card} i={i} />)}{card.care && <p className="care"><b>Keep in mind</b> <span><Rich text={card.care} /></span></p>}{card.v5 && <p className="v5"><b>Windows PowerShell 5.1</b> <span><Rich text={card.v5} /></span></p>}</div></div>;
}

/** Which commands of this step are new? It stays that way until the step changes. */
const useNews = (mission, i, p, again) => { const L = stepCards(mission, i), [news] = useState(() => { const had = unlocked(p); return L.map(c => !again && !had.has(c.id)); }); return [L, news]; };
/** In a fight there is no room for explanations: buttons that open them in the book. Key it by step. */
export function Openers({ mission, i, p, again, teach, onOpen }) {
  const [L, news] = useNews(mission, i, p, again); if (!L.length) return null;
  return <>{(!teach || !news[0]) && <Button icon="book" onClick={() => onOpen(L[0].id)}>Look it up</Button>}{teach && L.map((c, k) => news[k] && <Button key={c.id} icon="book" onClick={() => onOpen(c.id)}>New: <code>{c.name}</code></Button>)}</>;
}
/** The explanations for one step. What is new lies open, what you know waits behind a button. Key it by step. */
export function Lessons({ mission, i, p, again, teach, onLook }) {
  const [L, news] = useNews(mission, i, p, again), lead = teach ? news.indexOf(true) : -1, [on, turn] = useState(lead), [out, setOut] = useState(lead >= 0), pick = k => { turn(on === k ? -1 : k); if (on !== k) onLook?.(); }; if (!L.length) return null;
  if (!out) return <section className="lessons shut" aria-label="Help for this step"><h3>You know this one.</h3><p>You have done it before. Try it from memory first.</p><Button icon="book" onClick={() => { setOut(true); turn(0); onLook?.(); }}>Look it up</Button></section>;
  return <section className="lessons" aria-label="The commands for this step">{L.map((c, k) => <article key={c.id} className={`card ${on === k ? "on" : ""}`}><h3><button type="button" aria-expanded={on === k} onClick={() => pick(k)}><span className="name">{c.name}</span>{news[k] ? <em className="new">new</em> : k > 0 && <em>also useful</em>}<Icon name={on === k ? "less" : "more"} color={C.woodd} scale={1} /></button></h3>{on === k && <HowTo card={c} />}</article>)}</section>;
}

/* ---------- the shelf ---------- */
const State = ({ c, p, open }) => !open ? <Icon name="lock" color={C.s4} /> : eggById[c.id] ? <Sprite pix={crab(c.id, { scarf: !!p.birds[c.id]?.known })} scale={1} /> : <Icon name="book" color={C.lagoon} />;
/** One line: a command, what it does, and whether it is unlocked. */
function Entry({ c, p, on, pick }) { const open = unlocked(p).has(c.id); return <li><button type="button" className={`entry ${open ? "" : "locked"} ${on ? "on" : ""}`} aria-pressed={on} onClick={() => pick(c.id)}><State c={c} p={p} open={open} /><code><Whole text={c.name} /></code><span><Rich text={c.what} /></span>{!open && <i className="hide">locked</i>}</button></li>; }
export const Entries = ({ cards, p, on, pick }) => <ul className="entries">{cards.map(c => <Entry key={c.id} c={c} p={p} on={on === c.id} pick={pick} />)}</ul>;

/** All commands, hut by hut. show: all, open or locked. start: the hut that lies open. ahead: and it comes first. play: shows a way to every mission. */
export function Shelf({ p, on, pick, show = "all", start, ahead, play }) {
  const had = unlocked(p), [wide, setWide] = useState(() => new Set(start ? [start] : [])), flip = id => setWide(S => { const n = new Set(S); if (!n.delete(id)) n.add(id); return n; }), fits = c => show === "all" || had.has(c.id) === (show === "open");
  return (ahead ? [...PODS].sort((a, b) => (b.id === start) - (a.id === start)) : PODS).map(pod => {
    const mine = CARDS.filter(c => c.pod === pod.id), L = mine.filter(fits), open = wide.has(pod.id), n = mine.filter(c => had.has(c.id)).length; if (!L.length) return null;
    return <section key={pod.id} className="bin"><h2><button type="button" aria-expanded={open} onClick={() => flip(pod.id)}><Icon name={open ? "less" : "more"} color={C.sand} scale={1} /><span>{pod.name}<small>{pod.topic}</small></span><span className="meter" aria-hidden="true"><i style={{ width: `${100 * n / mine.length}%` }} /></span><em>{n} of {mine.length}</em></button></h2>
      {open && ALL.filter(m => m.pod === pod.id).map(m => { const M = L.filter(c => c.mission === m.id); return M.length > 0 && <div key={m.id} className="lot"><h3>{m.title}{play && <button type="button" className="again" onClick={() => play(m.id)}>{p.done[m.id] ? "Play it again" : `${m.boss ? "Fight it" : "Play it"}, ${m.mins} min`}</button>}</h3><Entries cards={M} p={p} on={on} pick={pick} /></div>; })}</section>;
  });
}
/** A field to search in. Enter opens the first hit. */
export function Seek({ q, set, onEnter, onEscape, focus }) {
  const ref = useRef(null); useEffect(() => { if (focus) ref.current.focus({ preventScroll: true }); }, [focus]);
  return <label className="seek"><Icon name="find" color={C.sand} /><input ref={ref} type="text" value={q} aria-label="Search the commands" placeholder="copy a folder, disk full, ls -la" autoComplete="off" autoCapitalize="off" spellCheck="false" onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); onEnter?.(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (q) set(""); else onEscape?.(); } }} />{q && <button type="button" onClick={() => { set(""); ref.current.focus(); }}><Icon name="x" color={C.sand} scale={1} /><span className="hide">Clear the search</span></button>}</label>;
}
/** A card that is still locked: what opens it, and a way to look at it anyway. here: the mission that is being played. */
export function Locked({ c, here, onPeek, onPlay }) { const m = byId[c.mission]; return <div className="keyhole"><p>{here === m.id ? `You unlock this one in this ${m.boss ? "fight" : "mission"}.` : <><b>{m.title}</b> unlocks this one{m.boss ? ". It is a boss" : ""}. About {m.mins} minutes.</>}</p><div className="acts">{onPlay && <Button kind="main" onClick={() => onPlay(m.id)}>{m.boss ? "Fight it" : "Play it"}</Button>}<Button kind="paper" onClick={onPeek}>Look at it anyway</Button></div></div>; }

/** The book at the desk, next to the terminal. It takes the place of the paper. card: open it at this one. */
export function LookUp({ p, pod, here, card = null, onClose, onLook }) {
  const [q, setQ] = useState(""), [id, open] = useState(card), [peek, setPeek] = useState(card), hits = useMemo(() => search(q).slice(0, 40), [q]), c = id && cardById[id], locked = c && !unlocked(p).has(id), body = useRef(null);
  const back = () => document.querySelector(".term .field")?.focus({ preventScroll: true }), pick = x => { open(x); onLook?.(); back(); }; useEffect(() => { body.current.scrollTop = 0; }, [id, q]); useEffect(() => { if (card) { onLook?.(); back(); } }, []); // eslint-disable-line
  return <section className="lookup" aria-label="Commands"><header><h2>Commands</h2><Button kind="ghost" k="F2" onClick={onClose}>Close</Button></header>
    <Seek q={q} focus={!card} set={x => { setQ(x); open(null); }} onEnter={() => hits[0] && pick(hits[0].id)} onEscape={onClose} />
    <div className="body" ref={body}>{c ? <><button type="button" className="again" onClick={() => open(null)}>{q ? "Back to the results" : "Back to the list"}</button><article className="card on"><h3 className="name">{c.name}</h3>{locked && peek !== id ? <Locked c={c} here={here} onPeek={() => { setPeek(id); back(); }} /> : <HowTo card={c} all />}</article></> : q.trim() ? hits.length ? <Entries cards={hits} p={p} pick={pick} /> : <p className="none">Nothing found. Try another word, or only one.</p> : <Shelf p={p} pick={pick} start={pod} ahead />}</div></section>;
}
