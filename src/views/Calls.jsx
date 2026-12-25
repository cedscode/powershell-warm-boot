/** The screening call. Somebody on the mainland reads out one line of PowerShell: what does it do? Then the line runs, and is taken apart. only: one line, by its id. */
import { useEffect, useMemo, useRef, useState } from "react";
import { CALL as SIZE } from "../game/again.js";
import { Call, answered, dueCalls, knownCalls, lineById, nextCall } from "../game/calls.js";
import { nextUp, ago } from "../game/progress.js";
import { brief } from "../game/demo.js";
import { play as sound } from "../game/sound.js";
import { C, Pix, ramp, rnd } from "../art/pix.js";
import { Button, Code, Key, Lamps, Rich, locate, plural, usePrefs } from "../components/Bits.jsx";
import { Screen, Twin } from "../components/Book.jsx";
import { Icon, Sprite } from "../components/Sprite.jsx";
import { Page } from "./Page.jsx";
import { Sheet } from "./Win.jsx";

/* ---------- the person on the phone ---------- */
const faces = {};
/** Pat, a pelican with a headset, in an office on the mainland. The windows behind them are still lit. mood: ask (the beak is open), idle, good, bad. */
const pat = (mood = "idle") => faces[mood] ??= (() => {
  const W = 88, H = 68, p = new Pix(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p.px(x, y, ramp([C.duskdd, C.duskd, C.dusk, "#8d4c7c", "#c76472"], y / 52, x, y, 0.9));
  for (const [x, w, h] of [[0, 9, 30], [8, 12, 41], [19, 8, 25], [58, 10, 33], [67, 9, 46], [75, 13, 28]]) { p.rect(x, H - h, w, h, C.duskdd); for (let j = H - h + 3; j < H - 2; j += 4) for (let i = x + 2; i < x + w - 2; i += 3) if (rnd(i, j, 3) > 0.52) p.rect(i, j, 1, 2, rnd(i, j, 5) > 0.7 ? C.lagoonl : C.lantern); }
  const f = new Pix(W, H), white = (nx, ny, x, y) => ramp([C.white, C.foam, C.foamd, C.foamdd], 0.42 + nx * 0.4 + ny * 0.3, x, y, 0.5), open = mood === "ask" ? 3 : 0;
  f.ell(38, 72, 25, 20, white).tube([36, 60], [27, 45], [38, 29], 17, 13, (t, s, x, y) => ramp([C.white, C.foam, C.foamd, C.foamdd], 0.45 + s * 0.4, x, y, 0.5)).ell(39, 23, 11, 10, white);
  f.line(28, 17, 24, 13, C.foam).line(28, 19, 22, 17, C.foam).line(28, 21, 23, 21, C.foamd); // a few feathers that never lie flat
  f.poly([[46, 25], [72, 32 + open], [70, 35 + open], [62, 44 + open * 1.5], [50, 43 + open], [44, 33]], (nx, ny, x, y) => ramp([C.corall, "#f59a6c", C.corald], 0.4 + ny * 0.5, x, y, 0.5)).poly([[46, 19], [58, 23], [76, 29], [76, 33], [72, 32], [46, 28]], (nx, ny, x, y) => ramp([C.lanternl, C.lantern, C.lanternd], 0.45 + ny * 0.5, x, y, 0.5)).line(75, 32, 75, 35, C.lanternd, 1);
  if (open) f.poly([[48, 29], [71, 34], [70, 36], [50, 33]], C.coraldd);
  f.ell(43, 20, 3.2, 3.2, C.white).rect(43, mood === "bad" ? 20 : 19, 2, 3, C.ink); if (mood === "good") f.ell(43, 20, 3.2, 3.2, C.foam).rows(41, 19, [".ee.", "e..e"], { e: C.ink }); if (mood === "bad") f.line(40, 17, 45, 18, C.greyd);
  for (let i = 0; i <= 40; i++) { const a = Math.PI * (1.02 + i / 40 * 0.62); f.px(38 + Math.cos(a) * 12, 23 + Math.sin(a) * 12, C.duskd).px(38 + Math.cos(a) * 11.2, 23 + Math.sin(a) * 11.2, C.duskl); }
  f.ell(31, 25, 4, 4.8, C.duskd).ell(31, 25, 2.6, 3.4, C.lagoon).ell(30.4, 24, 1, 1.4, C.lagoonl).line(32, 30, 40, 36, C.duskd).rect(40, 35, 4, 3, C.ink);
  f.poly([[27, 55], [38, 60], [49, 54], [47, 60], [38, 64], [29, 61]], C.sky).poly([[36, 61], [41, 61], [43, 68], [34, 68]], C.coral).rect(36, 60, 5, 3, C.corald); // the collar and the tie, for the camera only
  return p.stamp(f.outline(C.ink), 0, 0);
})();

/** What came through each part of the pipe. Text goes out of the last one, everything before it is objects. */
const Flow = ({ pipes }) => { const S = pipes?.at(-1)?.stages ?? []; return S.length < 2 ? null : <p className="flow"><b>Through the pipe</b> {S.map((s, i) => <span key={i}><code>{s.name}</code> {s.n}</span>)}</p>; };

/** The answers, with the keys 1 to 4. After the answer only the right one and the one that was picked stay, or all of them when the answers are lines. */
function Answers({ q, onPick }) {
  const over = q.good !== null, lines = q.kind === "pick", L = q.answers.map((text, i) => ({ text, i })).filter(a => !over || lines || a.i === q.right || a.i === q.picked); if (over) L.sort((a, b) => (b.i === q.right) - (a.i === q.right));
  return <ol className={`answers ${over ? "over" : ""} ${lines ? "lines" : ""}`}>{L.map(({ text, i }) => { const good = over && i === q.right, bad = over && i === q.picked && !good, body = <span className="what">{lines ? <Code text={text} /> : <Rich text={text} />}{over && q.no[i] && <small><Rich text={q.no[i]} /></small>}</span>;
    return <li key={i} className={good ? "good" : bad ? "bad" : ""}>{over ? <div>{good || bad ? <Icon name={good ? "check" : "x"} color={good ? C.lagoon : C.corall} /> : <Key>{i + 1}</Key>}{body}{bad && <i className="hide">your answer</i>}</div> : <button type="button" onClick={() => onPick(i)}><Key>{i + 1}</Key>{body}</button>}</li>; })}</ol>;
}
/** The line in pieces. Mouse, finger or Tab: the piece lights up in the line above. */
const Pieces = ({ parts, hot, setHot }) => <section className="pieces"><h3>Piece by piece</h3><ul>{parts.map(([piece, says], i) => <li key={i}><button type="button" className={hot === i ? "on" : ""} aria-label={`${piece}: ${says}`} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(-1)} onFocus={() => setHot(i)} onBlur={() => setHot(-1)} onClick={() => setHot(i)}><code>{piece}</code><span><Rich text={says} /></span></button></li>)}</ul></section>;

/** Everything there is to say about a line: what it prints, its pieces, the trap, and the twin. */
function Apart({ call, q, hot, setHot }) {
  const [R, set] = useState(null), { bash } = usePrefs(); useEffect(() => { let live = true; call.show(100).then(r => live && set(r)); return () => { live = false; }; }, [call, q]); const { lines, more } = brief(R?.out ?? "");
  return <div className="apart"><section className="ran" aria-busy={!R}><h3>On a spare machine</h3>{!R ? <p className="dim">Running it now…</p> : R.out ? <Screen lines={lines} label="What the line prints">{null}</Screen> : <p className="nothing">It prints nothing. When PowerShell says nothing, it went well.</p>}{more > 0 && <p className="dim">and {more} more lines</p>}{R && <Flow pipes={R.pipes} />}</section>
    <Pieces parts={q.parts} hot={hot} setHot={setHot} />{q.trap && <section className="trap"><h3>The trap</h3><p><Rich text={q.trap} /></p></section>}{bash && q.bash && <Twin cmd={q.bash} />}</div>;
}

const GOOD = ["Yes.", "That is it.", "Right.", "Yes, exactly that."], BAD = ["Not this one.", "Close, but no.", "No. Look:", "That one gets many people."];
export function Calls({ only, p, update, go, calm, set }) {
  const [n, setN] = useState(0), call = useMemo(() => { const line = lineById[only]; return new Call(p, line ? { ids: [only] } : {}); }, [n, only]), [, draw] = useState(0), [hot, setHot] = useState(-1), next = useRef(null), top = useRef(null), before = useRef(0); // eslint-disable-line
  const q = call.q, over = q && q.good !== null, marks = useMemo(() => q?.line ? locate(q.line, q.parts.map(x => x[0])) : [], [q, q?.line]); if (!before.current) before.current = { known: knownCalls(p) };
  useEffect(() => { if (call.round.length) sound("ring"); }, [call]);
  const pick = i => { if (!q || over) return; const { good } = call.answer(i); if (!call.practice || !good) update(x => answered(x, q.id, good)); sound(good ? "pass" : "near"); setHot(-1); draw(x => x + 1); };
  const on = () => { if (!over) return; call.next(); setHot(-1); draw(x => x + 1); if (call.done) sound("hangup"); else { sound("click"); top.current?.scrollIntoView({ block: "start" }); } };
  useEffect(() => { if (over) next.current?.focus({ preventScroll: true }); }, [over, q]);
  useEffect(() => { const f = e => { if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || !q || document.querySelector("dialog[open]")) return; if (!over && /^[1-4]$/.test(e.key) && q.answers[e.key - 1]) { e.preventDefault(); pick(e.key - 1); } else if (over && e.key === "Enter" && !/^(?:BUTTON|A|INPUT)$/.test(document.activeElement?.tagName ?? "")) { e.preventDefault(); on(); } }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); });
  if (!call.round.length) { const m = nextUp(p); return <Page title="Screening call" go={go} intro="The phone is quiet. Somebody from the mainland calls when you know a few commands, reads you a line, and wants to hear what it does."><div className="acts">{m && <Button kind="main" onClick={() => go(`m/${m.id}`)}>Next: {m.title}</Button>}<Button onClick={() => go("")}>Back to the island</Button></div></Page>; }
  const size = call.round.length, lit = call.round.map(x => !!x.good), mood = !q ? "good" : !over ? "ask" : q.good ? "good" : "bad", turn = call.i, word = (q?.good ? GOOD : BAD)[turn % 4], more = Math.min(SIZE, dueCalls(p).length), won = knownCalls(p) - before.current.known, wait = nextCall(p);
  const sheet = <Sheet label="The call is over" calm={calm} onEsc={() => go("")} className="hungup"><header><Sprite pix={pat("good")} scale={2} className="mini" title="Pat, the interviewer" /><div><h2>{call.score === size ? "All of them. No notes." : `${call.score} of ${size} lines.`}</h2><p>{call.practice ? "That was practice, so the right ones stay where they were on the calendar." : won > 0 ? `${won === 1 ? "One line" : plural(won, "line")} came back after days, and you still read ${won === 1 ? "it" : "them"}. That counts.` : call.score === size ? "Pat had to look for something to write down." : "The ones that slipped come back tomorrow. That is all that happens."}</p></div></header>
    <ul className="table calls-done">{call.round.map(x => <li key={x.id}><Icon name={x.good ? "check" : "again"} color={x.good ? C.lagoon : C.lantern} /><Code text={x.line ?? ""} /><span className="dim">{p.calls[x.id]?.due > Date.now() ? `back ${ago(p.calls[x.id].due - Date.now())}` : "still due"}</span></li>)}</ul>
    <footer><div className="choices">{more > 0 && !only && <Button kind="main" data-first="" k="Enter" onClick={() => { before.current = { known: knownCalls(p) }; setN(x => x + 1); }}>{plural(more, "more line", "more lines")}</Button>}<Button kind={more && !only ? "plain" : "main"} {...(more && !only ? {} : { "data-first": "", k: "Enter" })} onClick={() => go("")}>Back to the island</Button></div>{!more && wait > 0 && <p>The phone rings again {ago(wait)}.</p>}</footer></Sheet>;
  return <main className="call"><header className="beam"><button type="button" className="btn ghost" onClick={() => go("")}><Icon name="back" /><span>Island</span></button><div className="here"><h1>Screening call</h1><p>{call.done ? "They hung up." : call.practice ? `Practice, line ${turn + 1} of ${size}.` : `Line ${turn + 1} of ${size}.`}</p></div><div className="tools"><button type="button" className="btn ghost square" aria-label={p.settings.sound ? "Turn sound off" : "Turn sound on"} aria-pressed={p.settings.sound} onClick={() => set({ sound: !p.settings.sound })}><Icon name={p.settings.sound ? "sound" : "mute"} /></button></div></header>
    <div className="line" ref={top}><Lamps done={lit} at={call.done ? -1 : turn} />
      <aside className="caller"><Sprite pix={pat(mood)} scale={3} title="Pat, a pelican with a headset" /><p><b>Pat</b> <span>calls from the mainland</span></p></aside>
      {q && <section className="talk" key={turn}><div className="speech" aria-live="polite"><h2>{over ? word : <Rich text={q.ask} />}</h2>{over && <p>{q.good ? q.kind === "pick" ? "This is the line, and this is what it does." : "Now watch it run." : q.picked === -1 ? "Fair. Here is the answer." : "Here is the right one, and yours."}</p>}</div>
        {q.line && <pre className={`one-liner ${over ? "stuck" : ""}`} tabIndex={-1}><Code text={q.line} marks={over ? marks : []} hot={hot} onHot={over ? setHot : undefined} /></pre>}
        <Answers q={q} onPick={pick} />{over ? <><Apart key={q.id} call={call} q={q} hot={hot} setHot={setHot} /><div className="onward"><button ref={next} type="button" className="btn main" onClick={on}><span>{turn + 1 < size ? "Next line" : "Hang up"}</span><Key>Enter</Key></button></div></> : <p className="shrug"><button type="button" className="again" onClick={() => pick(-1)}>I do not know. Show me.</button></p>}</section>}
    </div>{call.done && sheet}</main>;
}
