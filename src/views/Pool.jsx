/** The tide pool: six crabs, six one-line questions, about a minute. only: one command, or a mission whose commands are practised. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EGGS, byId, eggById } from "../game/missions/index.js";
import { cardById } from "../game/book.js";
import { Quiz, ROUND, machineFor } from "../game/pool.js";
import { ago, known, recall, waiting } from "../game/progress.js";
import { cardOf, drillById, noteDrill, openToday, openWeekly } from "../game/practice.js";
import { Desk } from "../game/desk.js";
import { play as sound } from "../game/sound.js";
import { crab } from "../art/crabs.js";
import { Button, plural } from "../components/Bits.jsx";
import { HowTo } from "../components/Book.jsx";
import { Sprite } from "../components/Sprite.jsx";
import { Terminal } from "../components/Terminal.jsx";
import { Buck, Sign, Work } from "../components/Work.jsx";
import { Page } from "./Page.jsx";
import { Sheet } from "./Win.jsx";

const DAY = 864e5, shuffle = L => L.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const first = egg => { const f = [egg.fix].flat()[0]; return String(f?.say ?? f).trim().split(/[\s(]/).filter(Boolean)[0]; };

/** One question on its own fresh machine. onEnd("good" | "helped" | "miss"). Whoever typed the right first word gets no hint about it. */
function Question({ egg, pearl, calm, size, onEnd, page }) {
  const [desk, setDesk] = useState(null), [level, setLevel] = useState(0), [right, setRight] = useState(false), [tries, setTries] = useState(0), [oops, setOops] = useState(null), [near, setNear] = useState(null), [has, setHas] = useState(false), [fresh, setFresh] = useState(0), lvl = useRef(0), over = useRef(false), word = useRef(false);
  useEffect(() => {
    let live = true, d = null, said = null, line = Promise.resolve(); setDesk(null); setOops(null); setNear(null); (async () => {
      const before = await machineFor(egg); if (!live) return; const quiz = new Quiz(egg, before), look = async (rec, sys) => { if (over.current || !live) return; const v = await quiz.after(rec, sys); if (over.current || !live) return; setOops(v.oops); setNear(v.near); if (/^(?:Right command|Good so far|That is one part)/.test(v.near)) { word.current = true; setHas(true); } if (v.good) { over.current = true; sound("pass"); setRight(true); setTimeout(() => live && onEnd(lvl.current === 0 ? "good" : lvl.current === 1 ? "helped" : "miss"), calm ? 700 : 1100); } else if (rec?.line?.trim()) { setTries(n => n + 1); if (v.near || (v.oops && v.oops !== said)) sound("near"); } said = v.oops; }; d = new Desk({ after: (rec, sys) => line = line.then(() => look(rec, sys)), hint: () => ask() }, { calm }); await d.open({ sys: before.clone() }); if (live) setDesk(d); else d.close();
    })(); return () => { live = false; d?.close(); };
  }, [egg, fresh]); // eslint-disable-line
  const ask = useCallback(() => { if (over.current) return; lvl.current = word.current ? 2 : Math.min(2, lvl.current + 1); setLevel(lvl.current); sound("hint"); }, []), many = egg.lines > 1 ? ` It takes ${egg.lines} commands.` : "", card = cardById[cardOf(egg)];
  const say = right ? { kind: "why", text: level === 2 ? "Now it is back in your fingers. It will ask again tomorrow." : level === 1 ? "Yes. With a nudge, so it will ask again soon." : "Yes." } : oops ? { kind: "harm", text: oops } : near ? { kind: "near", text: near } : level === 2 ? { kind: "hello", text: "No harm done. This is what it wanted:" } : level === 1 ? { kind: "hello", text: `It starts with \`${first(egg)}\`.` } : tries >= 2 ? { kind: "offer", text: has ? "Not that one. Shall I show you?" : "Not that one. Want the first word?" } : { kind: "hello", text: `From memory, if you can.${many}` };
  return page({ desk, ask, right, buck: <Buck say={say} mood={right ? "happy" : oops ? "ouch" : near || tries >= 2 ? "think" : "idle"} fix={level === 2 && !right ? egg.fix : null} level={level} more={!right && level < 2} labels={[has ? "I forgot" : "The first word", "I forgot"]} onHint={ask} actions={oops && !right ? <Button icon="rewind" onClick={() => setFresh(n => n + 1)}>Fresh machine</Button> : null} />, side: level === 2 && !right && card ? <section className="lessons"><article className="card on"><h3 className="name">{card.name}</h3><HowTo card={card} /></article></section> : null, pix: crab(cardOf(egg), { scarf: pearl, hop: right ? 1 : 0 }), term: desk ? <Terminal desk={desk} onHint={ask} size={size} still={right} quiz label="Terminal" /> : <div className="term empty">Filling the pool…</div> });
}

/** One command on the calendar: right, with the first word, or looked up. */
const answer = (q, id, r) => r === "helped" ? { ...q, birds: { ...q.birds, [id]: { ...q.birds[id], due: Date.now() + 2 * DAY, seen: Date.now() } } } : recall(q, id, r === "good");
export function Pool({ only, p, coach: now, update, go, calm, sit, set }) {
  const coach = useRef(now).current; // a new plan waits until this round is over
  const [round, setRound] = useState(0), snap = useRef(p); const plan = only === "today" || only === "week", { list: asked, practice } = useMemo(() => { const q = round ? p : snap.current, due = waiting(q), all = Object.keys(q.birds); if (plan) { const L = only === "today" ? openToday(q) : openWeekly(q), whole = (only === "today" ? q.practice.today : q.practice.weekly).map(x => x.id); return { list: (L.length ? L : whole).filter(id => drillById(id, coach)), practice: false }; } if (only && eggById[only]) return { list: [only], practice: !due.includes(only) }; const m = byId[only]; if (m) { const mine = EGGS.filter(e => m.eggs?.length ? e.mission === m.id : e.pod === m.pod).map(e => e.id).filter(id => q.birds[id]), late = mine.filter(id => due.includes(id)); return { list: shuffle(late.length ? late : mine).slice(0, ROUND), practice: !late.length }; } return due.length ? { list: due.slice(0, ROUND), practice: false } : { list: shuffle(all).slice(0, ROUND), practice: true }; }, [round]); // eslint-disable-line
  const [k, setK] = useState(0), [res, setRes] = useState([]), pearls = useRef(known(p)), [extra, setExtra] = useState([]), list = [...asked, ...extra], egg = drillById(list[k], coach), done = k >= list.length;
  const end = r => { const id = list[k], first = list.indexOf(id) === k, again = plan && r !== "good" && list.filter(x => x === id).length < 3; if (again) setExtra(L => [...L, id]); update(q => { const n = noteDrill(q, id, r), late = q.birds[id]?.due <= Date.now(); return !q.birds[id] || !first || (practice || (plan && !late)) && r !== "miss" ? n : answer(n, id, r); }); setRes(L => [...L, r]); setK(n => n + 1); if (k + 1 >= list.length && !again) sound("win"); };
  if (!list.length) return <Page title="Tide pool" go={go} intro="Nobody lives here yet. Crabs move in when you finish a mission, one for every command. After two days they start to ask."><div className="acts"><Button kind="main" onClick={() => go("")}>Back to the island</Button></div></Page>;
  const rows = [...new Set(list)], how = id => res[list.indexOf(id)], good = rows.filter(id => how(id) === "good").length, more = waiting(p).length, won = known(p) - pearls.current, on = more > 0 && !only, desk = { go, sit, p, set, guard: false };
  if (!done) return <Question key={`${round}-${k}`} egg={egg} pearl={!!p.birds[egg.id]?.known} calm={calm} size={p.settings.size} onEnd={end} page={x => <Work {...desk} title="Tide pool" state={plan ? `${only === "today" ? "Practice for today" : "Practice of the week"}. ${k + 1} of ${list.length}.` : practice ? "Practice. Nothing is due." : `Question ${k + 1} of ${list.length}.`} desk={x.desk} onHint={x.ask} lamps={{ done: list.map((_, i) => i < k || (i === k && x.right)), at: k }} goal={<Sign pix={x.pix} scale={3} name="A crab" head={<b>{x.right ? "That is it" : "A crab wants to know"}</b>} text={egg.ask} turn={k} tone="wet" />} side={x.side} buck={x.buck}>{x.term}</Work>} />;
  return <><Work {...desk} title="Tide pool" state="Done."><div className="term empty" /></Work>
    <Sheet label="Tide pool done" calm={calm} onEsc={() => go("")}><header><div><h2>{good === rows.length ? "All of them, from memory." : `${good} of ${rows.length} from memory.`}</h2><p>{plan ? good === rows.length ? "Typed without help, every one." : "The ones that slipped came back until you typed them alone, or three times. They stay on your list longer." : practice ? res.includes("miss") ? "That was practice. What you looked up comes back tomorrow, the rest stays where it was." : "That was practice, so nothing moved on the calendar." : won > 0 ? `${won === 1 ? "One crab" : plural(won, "crab")} got a pearl: remembered after two days, so it counts as known.` : "The ones that slipped come back sooner. That is all that happens."}</p></div></header>
      <ul className="table">{rows.map(id => <li key={id}><Sprite pix={crab(cardOf(drillById(id, coach)), { scarf: !!p.birds[id]?.known })} scale={2} /><code>{drillById(id, coach).name}</code><span>{{ good: "remembered", helped: "with the first word", miss: "looked it up" }[how(id)]}</span><span className="dim">{!p.birds[id] || plan || practice && how(id) !== "miss" ? "" : `asks again ${ago(p.birds[id].due - Date.now())}`}</span></li>)}</ul>
      <footer><div className="choices">{on && <Button kind="main" data-first="" k="Enter" onClick={() => { pearls.current = known(p); setK(0); setRes([]); setRound(n => n + 1); }}>{Math.min(ROUND, more)} more, 1 min</Button>}<Button kind={on ? "plain" : "main"} {...(on ? {} : { "data-first": "", k: "Enter" })} onClick={() => go("")}>Back to the island</Button></div></footer></Sheet></>;
}
