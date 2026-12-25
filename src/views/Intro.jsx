/** Four lines, one button, and you are at the keyboard. */
import { useEffect } from "react";
import { buck } from "../art/crabs.js";
import { Button } from "../components/Bits.jsx";
import { Sky } from "../components/Scene.jsx";
import { Sprite } from "../components/Sprite.jsx";
import { play } from "../game/sound.js";

export function Intro({ onEnter, calm }) {
  const enter = () => { play("boot"); onEnter(); }; useEffect(() => { const f = e => { if (e.key === "Enter" && !e.repeat) { e.preventDefault(); enter(); } }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); });
  return <main className="open"><Sky still={calm} strength={0.9} clear={560} shift={300} from={0.3} /><div className="inner"><h1>Warm Boot</h1><p className="say">The last ferry is gone.<br />The next one comes in five months.</p><p>Registry Key, a very small island. One power station, one reef, one Windows server, and it is dark. The admin was on that ferry. You are the only one who can log in now.</p><div className="go"><Sprite pix={buck({ mood: "talk", wing: 1, night: true })} scale={4} title="Buck, a hermit crab with a dollar sign on the shell" /><Button kind="main big" k="Enter" onClick={enter}>Find the light switch</Button></div></div></main>;
}
