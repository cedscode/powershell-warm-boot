/** A mission, or a boss. The first time it explains every new command. After that it comes back from memory. */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { byId } from "../game/missions/index.js";
import { after, best, finish, mark, podOf, span } from "../game/progress.js";
import { gained } from "../game/book.js";
import { Play } from "../game/play.js";
import { play as sound } from "../game/sound.js";
import { portrait } from "../art/crew.js";
import { C } from "../art/pix.js";
import { Button, Rich, who } from "../components/Bits.jsx";
import { Lessons, Openers } from "../components/Book.jsx";
import { Arena } from "../components/Scene.jsx";
import { Icon } from "../components/Sprite.jsx";
import { Terminal } from "../components/Terminal.jsx";
import { Buck, Sign, Work } from "../components/Work.jsx";
import { Win } from "./Win.jsx";

/** Back at the desk after a break: say where things stood. */
function useReturn(play) {
  useEffect(() => { let left = 0; const f = () => { if (document.hidden) { left = Date.now(); return; } if (!left || Date.now() - left < 12e4 || play.won) return; left = 0; const h = play.desk?.history ?? [], n = play.m.steps.length; play.speak({ kind: "hello", text: `Welcome back. You were on step ${play.i + 1} of ${n}.${h.length ? ` The last thing you typed was \`${h[h.length - 1].replace(/`/g, "").slice(0, 60)}\`` : ""}` }, "happy"); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [play]);
}

/** Who asks, and what for. The story stands there until the first step is done, and behind a button after that. */
function Task({ m, play }) {
  const [name, role] = who(m.from), first = !play.done.some(Boolean) && !(m.boss && play.typed), [open, setOpen] = useState(false), s = play.step, pix = portrait(m.from);
  if (play.won) return <Sign pix={pix} name={name} head={<b>{name}</b>} text={m.boss ? "That was the last one." : "That was the last step."} turn="end" />;
  return <Sign pix={pix} name={name} turn={play.i} text={s?.goal} head={<><b>{name}</b>{first ? <span>{role}</span> : <button type="button" className="again" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Fold the message away" : "Read the message again"}</button>}</>}>{(first || open) && <p className="scene"><Rich text={m.scene} /></p>}</Sign>;
}
/** The monster, its health, and everything that is broken. Any order. */
function Foe({ m, play, calm, storm }) {
  const left = play.left, begun = play.typed || play.done.some(Boolean), on = useRef(null); useEffect(() => { if (begun && matchMedia("(min-width: 1021px)").matches) on.current?.scrollIntoView({ block: "nearest" }); }, [play.i, left, begun]);
  return <article className="foe-side"><Arena boss={m.boss} hit={play.hit} down={play.won} storm={storm ? Math.min(1, play.secs / (m.mins * 60)) : 0} still={calm} /><div className="hp" role="img" aria-label={`Health: ${left} of ${m.steps.length}`}>{m.steps.map((_, i) => <i key={i} className={i < left ? "full" : ""} />)}</div><p className="taunt"><Rich text={play.taunt ?? m.intro} /></p>
    <ol className="wounds" aria-label="What is broken. Any order.">{m.steps.map((s, i) => <li key={i} ref={i === play.i ? on : null}><button type="button" title={i === play.i ? undefined : s.goal.replace(/`/g, "")} className={`${play.done[i] ? "done" : ""} ${i === play.i && !play.done[i] ? "on" : ""}`} disabled={play.done[i]} aria-pressed={i === play.i} onClick={() => { sound("click"); play.pick(i); }}><i>{play.done[i] && <Icon name="check" color={C.ink} scale={1} />}</i><span><Rich text={s.goal} /></span></button></li>)}</ol></article>;
}

export function Mission({ id, p, update, go, calm, sit, set }) {
  const m = byId[id], pod = podOf(m.pod), [end, setEnd] = useState(null), [stay, setStay] = useState(false), [round, setRound] = useState(0), [got, setGot] = useState([]), [ask, setAsk] = useState(null), nudged = useRef(0), now = useRef(p); now.current = p;
  const play = useMemo(() => new Play(m, { saved: round ? null : now.current.at[id], calm, again: !!now.current.done[id], teach: now.current.settings.teach, onSave: s => update(q => { const r = mark(q, id, s), L = gained(q, r); setGot(L); if (L.length) setTimeout(() => sound("unlock"), 420); return r; }) }), [id, round]); // eslint-disable-line
  useSyncExternalStore(play.subscribe, () => play.v); useReturn(play);
  const storm = p.settings.storm, wait = m.boss && storm ? Math.max(0, Math.ceil((m.mins * 60 - play.secs) / 60)) : null; play.onWin = r => { let out; update(q => (out = finish(q, id, { ...r, storm: !!(m.boss && storm && r.secs <= m.mins * 60) })).p); setTimeout(() => { sound(m.boss ? "down" : "win"); setEnd({ ...r, ...out }); }, calm ? 500 : m.boss ? 1700 : 1000); };
  useEffect(() => { play.open(); return () => play.close(); }, [play]);
  const hint = useCallback(() => play.hint(), [play]), lvl = play.hints[play.i] ?? 0, s = play.step, over = play.won, H = s && !over ? s.hints.slice(0, Math.min(lvl, s.hints.length)) : [], save = !over && !m.boss && p.settings.nudge > 0 && sit >= p.settings.nudge && play.say.kind === "why" && sit - nudged.current >= 10;
  const next = after(p, id), again = () => { setEnd(null); setStay(false); setRound(n => n + 1); }, k = pod.missions.findIndex(x => x.id === id) + 1, fast = p.done[id] ? best(p, id) : null, stop = () => { nudged.current = sit; go(""); }, n = m.steps.length;
  const step = `${round} ${play.i}`, lesson = { mission: id, i: play.i, p: play.again ? p : mark(p, id, { done: play.done }), again: play.again, teach: p.settings.teach };
  const state = m.boss ? `${pod.name}. ${over ? "Beaten." : `${play.left} to go, any order.`}${wait === null || over ? "" : wait > 0 ? ` Storm in ${wait} min.` : " The storm is here. It is only loud."}` : `${play.again ? `Once more, from memory.${fast ? ` Best time ${span(fast)}.` : ""}` : `${pod.name}, mission ${k} of ${pod.missions.length}.`} ${over ? "Done." : `Step ${play.i + 1} of ${n}.`}`;
  return <><Work title={m.title} state={state} go={go} sit={sit} p={p} set={set} tone={m.boss ? "fight" : ""} desk={play.desk} onHint={hint} lamps={{ done: play.done, at: play.i }}
    tools={<button type="button" className={`btn ghost ${play.lost ? "loud" : ""}`} onClick={() => play.rewind()} disabled={!play.ready || over} title="Puts the machine back to the start of this step"><Icon name="rewind" color={play.lost ? C.ink : undefined} /><span>Rewind step</span></button>}
    book={{ pod: pod.id, here: id, ask, turn: `${round} ${play.done.filter(Boolean).length} ${play.i}`, onLook: () => play.look() }}
    goal={<Task key={round} m={m} play={play} />}
    side={m.boss ? <Foe m={m} play={play} calm={calm} storm={storm} /> : s && !over && !(play.again || !p.settings.teach) ? <Lessons key={step} {...lesson} onLook={() => play.look()} /> : null}
    buck={<Buck got={got} say={play.say} mood={play.mood} hints={H} fix={lvl > (s?.hints.length ?? 9) && !over ? s.fix : null} level={lvl} more={!over && !!s && !play.lost && lvl <= s.hints.length} onHint={hint} actions={<>{(play.lost || (play.say.kind === "harm" && !over)) && <Button kind={play.lost ? "main" : "plain"} icon="rewind" onClick={() => play.rewind()}>Rewind</Button>}{s && !over && (m.boss || play.again || !p.settings.teach) && <Openers key={step} {...lesson} onOpen={card => setAsk({ card })} />}{save && <span className="savepoint">{sit} minutes at the desk. This is a save point. <Button onClick={stop}>Stop here</Button></span>}</>} />}>
    {play.desk ? <Terminal desk={play.desk} onHint={hint} size={p.settings.size} still={!!end} quiz={play.again || !!m.boss} label={`Terminal on ${play.desk.sys?.host ?? "the server"}`} /> : <div className="term empty">Waking the machine…</div>}
    {stay && <div className="overbar"><span>{m.title}: done. The machine is yours.</span>{next && <Button kind="main" onClick={() => go(`m/${next.id}`)}>Next: {next.title}</Button>}<Button onClick={() => go("")}>Island</Button></div>}</Work>
    {end && <Win m={m} pod={pod} r={end} p={p} sit={sit} go={go} calm={calm} onStay={() => { setEnd(null); setStay(true); }} onAgain={again} />}</>;
}
