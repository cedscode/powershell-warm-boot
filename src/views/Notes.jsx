/** Field notes: the lessons of everything that is done, in a few lines each. */
import { useState } from "react";
import { PODS, byId } from "../game/missions/index.js";
import { note, notesMarkdown } from "../game/progress.js";
import { Button, Rich, V5 } from "../components/Bits.jsx";
import { Page } from "./Page.jsx";

export function Notes({ p, go }) {
  const [said, say] = useState(""), pods = PODS.map(x => [x, [...x.missions, x.boss].filter(m => m && p.done[m.id])]).filter(([, L]) => L.length);
  const copy = async () => { try { await navigator.clipboard.writeText(notesMarkdown(p)); say("Copied. Paste it into your notes."); } catch { say("The browser blocked copying. Allow the clipboard and try again."); } };
  return <Page title="Field notes" go={go} intro={pods.length ? "One note for every finished mission. The game shows PowerShell 7. A note says so when the old Windows PowerShell 5.1 does something else." : "Empty so far. A note appears here after each mission, never before."} tools={pods.length > 0 && <><span role="status" className="dim">{said}</span><Button kind="ghost" icon="copy" onClick={copy}>Copy all as Markdown</Button></>}>
    {!pods.length && <div className="acts"><Button kind="main" onClick={() => go("")}>Back to the island</Button></div>}
    {pods.map(([pod, L]) => <section key={pod.id} className="notes"><h2>{pod.name}: {pod.topic}</h2><div>{L.map(m => <article key={m.id} className="paper lesson small"><h3>{m.title}</h3><dl>{note(p, byId[m.id]).slice(0, 4).map(([k, v]) => <div key={k}><dt>{k}</dt><dd><Rich text={v} /></dd></div>)}</dl><V5 m={m} /><button type="button" className="again" onClick={() => go(`m/${m.id}`)}>Play it again</button></article>)}</div></section>)}
  </Page>;
}
