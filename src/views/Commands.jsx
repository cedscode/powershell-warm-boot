/** The command book. Unlocked commands can be looked up any time, locked ones say what opens them. */
import { useEffect, useMemo, useRef, useState } from "react";
import { byId, eggById } from "../game/missions/index.js";
import { CARDS, cardById, prize, search, unlocked } from "../game/book.js";
import { ago, known, nextUp } from "../game/progress.js";
import { crab, shell } from "../art/crabs.js";
import { C } from "../art/pix.js";
import { Button, Pick } from "../components/Bits.jsx";
import { Entries, HowTo, Locked, Seek, Shelf } from "../components/Book.jsx";
import { Icon, Sprite } from "../components/Sprite.jsx";
import { Page } from "./Page.jsx";

const ASK = ["copy a folder", "disk is full", "who uses a port", "run something every night"];

/** The card on the right: how it works, where it was learned, and how well it sits. */
function Detail({ c, p, go }) {
  const open = unlocked(p).has(c.id), [peek, setPeek] = useState(false), b = p.birds[c.id], e = eggById[c.id], m = byId[c.mission], now = Date.now();
  return <article className="card on detail"><header>{open && e ? <Sprite pix={crab(c.id, { scarf: !!b?.known })} scale={2} /> : !open && e ? <Sprite pix={shell(0, c.id)} scale={2} /> : <Icon name={open ? "book" : "lock"} color={C.woodd} scale={2} />}<div><h2 className="name">{c.name}</h2><p>{open ? `Unlocked in ${m.title}.` : "Still locked."}{b ? ` ${b.due <= now ? "Its crab has a question for you." : `Its crab asks you ${ago(b.due - now)}.`}${b.miss ? ` Slipped ${b.miss === 1 ? "once" : `${b.miss} times`}.` : ""}` : ""}</p></div></header>
    {!open && !peek ? <Locked c={c} onPeek={() => setPeek(true)} onPlay={id => go(`m/${id}`)} /> : <><HowTo card={c} all />{b && <div className="acts"><Button kind="main" onClick={() => go(`pool/${c.id}`)}>Try it now, from memory</Button></div>}</>}</article>;
}

export function Commands({ p, go, arg }) {
  const had = unlocked(p), next = nextUp(p), first = cardById[arg], [q, setQ] = useState(""), [show, setShow] = useState("all"), [id, setId] = useState(first?.id ?? null), hits = useMemo(() => search(q), [q]), side = useRef(null), field = useRef(null);
  const pick = x => { setId(x); history.replaceState(null, "", `#/book/${x}`); if (matchMedia("(max-width: 1020px)").matches) setTimeout(() => side.current?.scrollIntoView({ block: "start" })); };
  // Opened at a card: show where it stands in the list.
  useEffect(() => { if (first && matchMedia("(min-width: 1021px)").matches) document.querySelector(".shelf .entry.on")?.scrollIntoView({ block: "center" }); }, []); // eslint-disable-line
  // Typing anywhere searches, and F2 closes the book again.
  useEffect(() => { const f = e => { if (e.ctrlKey || e.altKey || e.metaKey) return; if (e.key === "F2") { e.preventDefault(); go(""); return; } if (e.key.length !== 1 || e.key === " " || /^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) return; field.current?.querySelector("input")?.focus(); }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, [go]);
  const n = had.size, pearls = known(p), found = hits.filter(c => show === "all" || had.has(c.id) === (show === "open")), start = first?.pod ?? next?.pod;
  return <Page title="Commands" go={go} intro={n ? `${n} of ${CARDS.length} unlocked. Every mission and every boss unlocks more.${pearls ? ` You still knew ${pearls} of them after two days. Their crabs carry a pearl.` : ""}` : `${CARDS.length} commands, all locked. ${next ? `The first mission unlocks ${prize(p, next.id).length} of them.` : ""}`}>
    <div className="book"><div className="shelf"><div className="look" ref={field}><Seek q={q} set={setQ} onEnter={() => found[0] && pick(found[0].id)} /><Pick label="Which commands" value={show} set={setShow} options={[["all", "All"], ["open", "Unlocked"], ["locked", "Locked"]]} /></div>
      {q.trim() ? found.length ? <Entries cards={found} p={p} on={id} pick={pick} /> : <p className="none">{hits.length ? `Nothing here, but ${hits.length} among the ${show === "open" ? "locked" : "unlocked"} ones.` : "Nothing found. Try another word, or only one."}</p>
        : show === "open" && !n ? <p className="none">Nothing yet. Finish the first step of a mission, and its command moves in here.</p> : show === "locked" && n === CARDS.length ? <p className="none">No locks left. You have them all.</p> : <Shelf key={show} p={p} on={id} pick={pick} show={show} start={start} play={x => go(`m/${x}`)} />}</div>
      <div className="desc" ref={side}>{id ? <Detail key={id} c={cardById[id]} p={p} go={go} /> : <div className="blank"><h2>What do you want to do?</h2><p>Pick a command, or type what you need in your own words. A Linux command works too.</p><div className="acts">{ASK.map(t => <Button key={t} icon="find" onClick={() => setQ(t)}>{t}</Button>)}</div></div>}</div></div>
  </Page>;
}
