/** Settings, and the save file. */
import { useRef, useState } from "react";
import { fresh, normalize } from "../game/progress.js";
import { play } from "../game/sound.js";
import { Button, Pick as Choice } from "../components/Bits.jsx";
import { Saved } from "./Home.jsx";
import { Page } from "./Page.jsx";

const Row = ({ label, note, children, id }) => <div className="set"><div><label htmlFor={id}>{label}</label>{note && <p id={`${id}-note`}>{note}</p>}</div><div>{children}</div></div>;
const Toggle = ({ id, on, set }) => <button type="button" id={id} role="switch" aria-checked={on} aria-describedby={`${id}-note`} className="switch" onClick={() => { set(!on); play("click"); }}><i /><span>{on ? "On" : "Off"}</span></button>;
const Pick = ({ set, ...rest }) => <Choice {...rest} set={v => { set(v); play("click"); }} />;

export function Settings({ p, set, update, go, sync }) {
  const s = p.settings, file = useRef(null), [said, say] = useState(""), [sure, ask] = useState(false);
  const save = () => { const a = document.createElement("a"), u = URL.createObjectURL(new Blob([JSON.stringify(p, null, 1)], { type: "application/json" })); a.href = u; a.download = "warm-boot-progress.json"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); say("Saved a copy to your downloads."); };
  const load = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { const raw = JSON.parse(await f.text()); if (raw?.v !== 1 || !raw.settings || !("calls" in raw)) throw new Error("not ours"); update(() => normalize(raw)); say("Loaded."); } catch { say("That file is not a save file of Warm Boot. Nothing was changed."); } };
  return <Page title="Settings" go={go} className="narrow"><section className="sets"><h2>Learning</h2>
    <Row id="s-teach" label="Explain new commands first" note="Shows how a command works before you need it. Off means that you look it up yourself."><Toggle id="s-teach" on={s.teach} set={v => set({ teach: v })} /></Row>
    <Row id="s-bash" label="Show the bash twin" note="Every card also says how you do the same in Linux."><Toggle id="s-bash" on={s.bash} set={v => set({ bash: v })} /></Row>
    <Row id="s-storm" label="Storm clock" note="A soft timer in boss fights. Missing it costs nothing."><Toggle id="s-storm" on={s.storm} set={v => set({ storm: v })} /></Row>
    <Row id="s-nudge" label="Mention save points" note="Says so when a good moment to stop comes by. Never in the middle of a step."><Pick id="s-nudge" label="Mention save points" value={s.nudge} set={v => set({ nudge: v })} options={[[15, "After 15 min"], [20, "20"], [30, "30"], [0, "Never"]]} /></Row></section>
    <section className="sets"><h2>Screen</h2>
      <Row id="s-size" label="Terminal text"><input id="s-size" type="range" min="13" max="22" step="1" value={s.size} onChange={e => set({ size: +e.target.value })} /><code className="sample" style={{ fontSize: s.size }}>PS C:\&gt; ls</code></Row>
      <Row id="s-motion" label="Motion"><Pick id="s-motion" label="Motion" value={s.motion} set={v => set({ motion: v })} options={[["auto", "As Windows says"], ["full", "Full"], ["less", "Less"]]} /></Row></section>
    <section className="sets"><h2>Sound</h2>
      <Row id="s-sound" label="Sound"><Toggle id="s-sound" on={s.sound} set={v => set({ sound: v })} /></Row>
      <Row id="s-vol" label="Volume"><input id="s-vol" type="range" min="0" max="1" step="0.05" value={s.volume} disabled={!s.sound} onChange={e => set({ volume: +e.target.value })} onPointerUp={() => play("pass")} /></Row>
      <Row id="s-keys" label="Key clicks" note="A soft click for every key in the terminal."><Toggle id="s-keys" on={s.keys} set={v => set({ keys: v })} /></Row>
      <Row id="s-wind" label="Waves" note="The sea, all the time, quietly. Some people focus better with it."><Toggle id="s-wind" on={s.wind} set={v => set({ wind: v })} /></Row></section>
    <section className="sets"><h2>Progress</h2><p><Saved sync={sync} /></p><div className="acts"><Button icon="down" onClick={save}>Save a copy</Button><Button onClick={() => file.current.click()}>Load a copy</Button><input ref={file} type="file" accept="application/json,.json" hidden onChange={load} />{sure ? <span className="sure">Delete all progress? This cannot be undone. <Button kind="danger" onClick={() => { update(() => ({ ...fresh(), settings: s })); go(""); }}>Yes, delete it</Button><Button onClick={() => ask(false)}>Keep it</Button></span> : <Button onClick={() => ask(true)}>Start over</Button>}</div><p role="status" className="dim">{said}</p></section></Page>;
}
