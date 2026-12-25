/** A plain page with a way back. */
import { Icon } from "../components/Sprite.jsx";

export function Page({ title, intro, go, children, tools, className = "" }) { return <main className={`page ${className}`}><header className="beam"><button type="button" className="btn ghost" onClick={() => go("")}><Icon name="back" /><span>Island</span></button><div className="here"><h1>{title}</h1></div><div className="tools">{tools}</div></header><div className="sheetless">{intro && <p className="intro">{intro}</p>}{children}</div></main>; }
