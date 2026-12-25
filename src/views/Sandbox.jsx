/** A server with nothing to fix. */
import { useEffect, useState } from "react";
import { Desk } from "../game/desk.js";
import { play as sound } from "../game/sound.js";
import { Code } from "../components/Bits.jsx";
import { Terminal } from "../components/Terminal.jsx";
import { Buck, Work } from "../components/Work.jsx";
import { Icon } from "../components/Sprite.jsx";

const TRY = [["Get-Command -Noun Service", "Everything you can do with a service."], ["Get-Date | Get-Member", "What is inside an object. Works behind every command."], ["Get-Process | Sort-Object CPU -Descending | Select-Object -First 5", "Then press F3 and see what went through the pipe."], ["Get-ChildItem C:\\Island -Recurse", "The whole island in one list."], ["Restart-Computer", "Turn it off and on again."], ["Remove-Item C:\\Windows -Recurse -Force", "The end of a server. Restart it, and see what is left. Only ever here, on a fake one."]];
export function Sandbox({ p, go, calm, sit, set }) {
  const [desk, setDesk] = useState(null), [n, setN] = useState(0), [gone, setGone] = useState(false); useEffect(() => { let live = true; setGone(false); const d = new Desk({ booted: r => { if (live && r.dead) setGone(true); }, hint: () => d.tty.note("Nothing to solve here. Try: Get-ChildItem C:\\Island, or Get-Command") }, { calm }); setDesk(null); d.open().then(() => { if (live) setDesk(d); }); return () => { live = false; d.close(); }; }, [n, calm]);
  return <Work title="Sandbox" state="Nobody is watching." go={go} sit={sit} p={p} set={set} guard={false} book={{}} desk={desk} tools={<button type="button" className="btn ghost" onClick={() => { sound("warp"); setN(n + 1); }}><Icon name="rewind" /><span>Fresh server</span></button>}
    side={<article className="card on tries"><h3 className="name">Break something</h3><p>A complete server, all yours. Nothing here counts. Fresh server throws it away and brings a new one.</p><dl>{TRY.map(([c, t]) => <div key={c}><dt><Code text={c} /></dt><dd>{t}</dd></div>)}</dl></article>} buck={<Buck say={gone ? { kind: "lost", text: "I heard that. It was a server until a moment ago. `Fresh server` at the top brings a new one." } : { kind: "hello", text: "I will be in my shell, not looking." }} mood={gone ? "ouch" : "sleep"} more={false} />}>
    {desk ? <Terminal desk={desk} size={p.settings.size} label="Sandbox terminal" /> : <div className="term empty">Unboxing a server…</div>}</Work>;
}
