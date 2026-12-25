/** The island. One big button says what to do next. Below it stands what is due today, and next to it the hut you picked. */
import { useEffect, useMemo, useState } from "react";
import { EGGS, PODS } from "../game/missions/index.js";
import { boss as bossPix } from "../art/bosses.js";
import { C, Pix } from "../art/pix.js";
import { Island } from "../components/Scene.jsx";
import { Icon, Sprite } from "../components/Sprite.jsx";
import { Button, Key, Rich, lantern, plural } from "../components/Bits.jsx";
import { FULL, ago, back, best, bossDown, known as sure, lastDone, megawatts, nextRound, nextUp, nextWake, notToday, podOf, podsLit, power, roundMins, roundNow, since, span, waiting, windows } from "../game/progress.js";
import { CARDS, prize, unlocked } from "../game/book.js";
import { dueCalls, openCalls } from "../game/calls.js";
import { ROUND } from "../game/pool.js";
import { play } from "../game/sound.js";
import { Practice } from "../components/Practice.jsx";

export const Saved = ({ sync }) => <span className={`saved ${sync === "error" ? "error" : ""}`}><Icon name="disk" color={sync === "error" ? C.coral : C.s3} />{{ file: "Saved in progress.json", browser: "Saved in this browser only", error: "Could not write progress.json. The browser has a copy.", loading: "Loading" }[sync]}</span>;
/** The monster as a dark shape, until you have met it. */
const shade = key => { const k = bossPix(key); return new Pix(k.w, k.h).stamp(k, 0, 0, { tint: C.nightd }); };

/** The big meter: one bar for every megawatt. */
const Meter = ({ n }) => <div className="meter64" role="img" aria-label={`${n} of ${FULL} megawatts`}>{Array.from({ length: FULL }, (_, i) => <i key={i} className={i < Math.floor(n) ? "on" : i < n ? "half" : ""} />)}</div>;

function HutPanel({ pod, p, next, go }) {
  const lit = windows(p, pod), won = bossDown(p, pod), b = pod.boss, met = won || !!p.at[b.id], face = useMemo(() => met ? bossPix(b.boss, won ? "down" : "idle") : shade(b.boss), [b, met, won]), all = lit.every(Boolean), now = Date.now();
  const word = m => { const d = p.done[m.id], half = p.at[m.id]?.done.filter(Boolean).length; return d ? p.reps[m.id].due <= now ? "wants another round" : p.reps[m.id].times ? `${p.reps[m.id].times + 1} rounds, best ${span(best(p, m.id))}` : `done in ${span(d.secs)}` : half ? `step ${half + 1} of ${m.steps.length}` : next?.id === m.id ? `next, ${m.mins} min` : `${m.mins} min`; };
  return <section className="hut" aria-label={pod.name}><header><h2>{pod.name}</h2><p><b>{pod.topic}.</b> {pod.blurb}</p></header>
    {pod.missions.length > 0 && <ol className="rows">{pod.missions.map((m, i) => <li key={m.id}><button type="button" className={`row ${lit[i] ? "lit" : ""} ${next?.id === m.id ? "next" : ""}`} onClick={() => go(`m/${m.id}`)}><i className="win" /><span className="t">{m.title}</span><span className="m">{word(m)}</span></button></li>)}</ol>}
    <div className={`foe ${won ? "won" : ""}`}><Sprite pix={face} scale={1.5} /><div><h3>{b.title}</h3><p>{p.done[b.id] ? `Beaten in ${span(best(p, b.id))}${p.done[b.id].storm ? ", before the storm" : ""}.${p.reps[b.id].due <= now ? " It is back, and it wants another fight." : ""}` : <Rich text={b.intro} />}</p><Button onClick={() => go(`m/${b.id}`)}>{won ? "Fight again" : pod.missions.length === 0 ? `Face it, about ${b.mins} min` : p.at[b.id] ? "Back to the fight" : all ? `Fight, about ${b.mins} min` : "Know this already? Fight the boss now"}</Button></div></div>
  </section>;
}

/** One line of the list: a lantern that is lit when something is due. */
const Due = ({ lit, title, text, mins, ...rest }) => <li><button type="button" className={`due ${lit ? "lit" : ""}`} {...rest}><Sprite pix={lantern(lit ? "on" : "off")} scale={2} /><span className="two"><strong>{title}</strong><small>{text}</small></span>{mins && <em>{mins}</em>}</button></li>;

export function Home({ p, coach, update, go, calm, sync }) {
  const next = nextUp(p), rerun = roundNow(p), lead = rerun ?? next, had = unlocked(p).size, nPod = next ? PODS.findIndex(x => x.id === next.pod) : -1, [picked, pick] = useState(nPod < 0 ? PODS.length - 1 : nPod), pod = PODS[picked], last = lastDone(p), half = next && p.at[next.id]?.done.filter(Boolean).length, n = megawatts(p);
  const pods = useMemo(() => podsLit(p), [p]), birds = useMemo(() => Object.entries(p.birds).sort((a, b) => b[1].at - a[1].at).slice(0, 22).map(([id, b]) => [id, b.known]), [p.birds]);
  const start = () => { play("click"); go(`m/${lead.id}`); }, other = () => { play("click"); update(q => notToday(q)); go(`m/${next.id}`); };
  useEffect(() => { const f = e => { if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return; if (e.key === "F2") { e.preventDefault(); go("book"); } else if (e.key === "Enter" && lead && (document.activeElement === document.body || !document.activeElement)) { e.preventDefault(); start(); } }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); });
  const nm = next && podOf(next.pod), sub = next && (half ? `${nm.name}, step ${half + 1} of ${next.steps.length}. The finished steps are kept.` : next.boss ? `${nm.name}, the boss. About ${next.mins} min.` : `${nm.name}, mission ${nm.missions.findIndex(m => m.id === next.id) + 1} of ${nm.missions.length}. About ${next.mins} min.`), gift = next ? prize(p, next.id).length : 0, more = gift && !half ? ` Unlocks ${plural(gift, "command")}.` : "";
  const begun = m => p.at[m.id]?.done.filter(Boolean).length ?? 0, old = m => { const at = begun(m); return at ? `Step ${at + 1} of ${m.steps.length}. The finished steps are kept.` : `You finished it ${since(p.done[m.id].at)}. This time from memory, about ${roundMins(p, m)} min.`; };
  // What is due today, and when the rest comes back.
  const now = Date.now(), due = waiting(p), flock = Object.keys(p.birds).length, wake = nextWake(p), ripe = back(p).filter(id => id !== rerun?.id), spare = nextRound(p), lines = dueCalls(p).length, known = openCalls(p).length, asks = Math.min(ROUND, due.length), rings = Math.min(6, lines), waits = [due.length, ripe.length, lines].filter(Boolean).length;
  const again = ripe.length ? p.reps[ripe[0]] && { title: ripe[0], n: ripe.length } : null, first = again && PODS.flatMap(x => [...x.missions, x.boss]).find(m => m.id === again.title);
  return <main className="home">
    <Island pods={pods} next={nPod} birds={birds} warm={power(p) / FULL} picked={picked} onPick={i => { play("click"); pick(i); }} still={calm}>
      <header className="mast"><div className="sail"><h1>Warm Boot</h1><p className="power"><b>{n}</b> of {FULL} MW<span className="day">Day {Math.max(1, p.days.length)} on the island</span></p><Meter n={n} /></div>
        <nav aria-label="More"><button type="button" onClick={() => go("book")}><Icon name="book" />Commands<Key>F2</Key></button><button type="button" onClick={() => go("notes")}><Icon name="page" />Field notes</button><button type="button" onClick={() => go("sandbox")}><Icon name="term" />Sandbox</button><button type="button" onClick={() => go("settings")}><Icon name="gear" />Settings</button></nav></header>
    </Island>
    <div className="shore"><section className="todo" aria-label="What to do">
      {lead ? <button type="button" className="btn main huge" onClick={start}><span className="two"><strong>{rerun ? "Once more" : half ? "Carry on" : "Next"}: {lead.title}</strong><small>{rerun ? old(rerun) : sub + more}</small></span><Key>Enter</Key></button> : <div className="over">{n >= FULL ? <><h2>All the lights are on.</h2><p>Every mission is done. The tide pool, the calls and the storm watch keep it that way.</p></> : <><h2>Every mission is done.</h2><p>{Math.round((FULL - n) * 10) / 10} MW are still missing. They come from the tide pool: a command counts when you still know it two days later, and {EGGS.length - sure(p)} of {EGGS.length} are not there yet.</p></>}</div>}
      {rerun && next && <button type="button" className="btn plain wide" onClick={other}><span className="two"><strong>Something new: {next.title}</strong><small>{sub}{more}</small></span></button>}
      <Practice p={p} coach={coach} go={go} />
      <h2 className="today">{waits ? "Due today" : "Nothing is due today"}</h2>
      <ul className="dues">
        <Due lit={due.length > 0} title="Tide pool" text={!flock ? "Finish a mission first. Then crabs move in, and ask." : due.length ? `${plural(asks, "crab")} ${asks === 1 ? "wants" : "want"} to know if you remember.` : `Nobody has a question. The next one asks ${ago(wake)}.`} mins={flock ? "1 min" : null} onClick={() => go("pool")} disabled={!flock} />
        <Due lit={lines > 0} title="Screening call" text={!known ? "The phone is quiet. It rings when you know a few more commands." : lines ? `${plural(rings, "line")} on the phone. What ${rings === 1 ? "does it" : "do they"} do?` : "Nobody calls today. You can practise anyway."} mins={known ? "3 min" : null} onClick={() => go("calls")} disabled={!known} />
        <Due lit={!!first} title="Once more" text={first ? `${first.title}, from memory.${again.n > 1 ? ` ${again.n - 1} more ${again.n === 2 ? "is" : "are"} waiting.` : ""}` : !spare || spare.id === rerun?.id ? "A finished mission comes back here after three days." : begun(spare) ? `${spare.title}, step ${begun(spare) + 1} of ${spare.steps.length}.` : `${spare.title} comes back ${ago(p.reps[spare.id].due - now)}.`} mins={first ? `${roundMins(p, first)} min` : null} onClick={() => go(`m/${(first ?? spare).id}`)} disabled={!first && (!spare || spare.id === rerun?.id)} />
        <Due lit={false} title="Storm watch" text="Something broke. Find out what, and fix it. Any time." mins="5 min" onClick={() => go("storm")} />
      </ul>
      <p className="last">{had ? `${had} of ${CARDS.length} commands unlocked.` : `${CARDS.length} commands to unlock.`}{last && <> Last time: {last.title}, {since(p.done[last.id].at)}. <Rich text={`Keep typing \`${[last.auto].flat()[0]}\` until your fingers do it alone.`} /></>}</p><Saved sync={sync} />
    </section><HutPanel key={pod.id} pod={pod} p={p} next={next} go={go} /></div>
  </main>;
}
