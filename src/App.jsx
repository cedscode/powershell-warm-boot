/** Loads the save file, keeps the clock, and picks the screen from the address (#/m/a1, #/pool, ...). */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { byId } from "./game/missions/index.js";
import { setSound } from "./game/sound.js";
import { planned } from "./game/practice.js";
import { useCoach, useProgress } from "./game/store.js";
import { visit } from "./game/progress.js";
import { Prefs } from "./components/Bits.jsx";
import { Calls } from "./views/Calls.jsx";
import { Commands } from "./views/Commands.jsx";
import { Home } from "./views/Home.jsx";
import { Intro } from "./views/Intro.jsx";
import { Mission } from "./views/Mission.jsx";
import { Notes } from "./views/Notes.jsx";
import { Pool } from "./views/Pool.jsx";
import { Sandbox } from "./views/Sandbox.jsx";
import { Settings } from "./views/Settings.jsx";
import { Storm } from "./views/Storm.jsx";

const read = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
function useRoute() { const [r, set] = useState(read); useEffect(() => { const f = () => { set(read()); window.scrollTo(0, 0); }; window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []); const go = useCallback(to => { const h = `#/${to ?? ""}`; if (location.hash !== h) location.hash = h; }, []); return [r, go]; }
/** Less motion: from the setting, or from the system when the setting is "auto". */
function useCalm(motion) { const q = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)"), []), [sys, set] = useState(q.matches); useEffect(() => { const f = e => set(e.matches); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, [q]); return motion === "less" || (motion !== "full" && sys); }
/** Minutes at the desk in one sitting. A break of 15 minutes starts a new one. */
function useSitting() {
  const start = useRef(Date.now()), last = useRef(Date.now()), [min, set] = useState(0);
  useEffect(() => { const seen = () => { const n = Date.now(); if (n - last.current > 9e5) start.current = n; last.current = n; }, t = setInterval(() => set(Math.floor((last.current - start.current) / 6e4)), 5000); for (const e of ["keydown", "pointerdown"]) window.addEventListener(e, seen, true); return () => { clearInterval(t); for (const e of ["keydown", "pointerdown"]) window.removeEventListener(e, seen, true); }; }, []); return min;
}
const NAMES = { pool: "Tide pool", storm: "Storm watch", calls: "Screening call", book: "Commands", notes: "Field notes", sandbox: "Sandbox", settings: "Settings" };

export default function App() {
  const { p, sync, update } = useProgress(), coach = useCoach(), [[view = "", arg], go] = useRoute(), calm = useCalm(p?.settings.motion), sit = useSitting(), started = !!p?.started, name = (view === "m" ? byId[arg]?.title : NAMES[view]) ?? "";
  useEffect(() => { if (p) setSound(p.settings); }, [p?.settings]); useEffect(() => { document.documentElement.dataset.motion = calm ? "less" : "full"; }, [calm]); useEffect(() => { document.title = started && name ? `${name} - Warm Boot` : "Warm Boot"; }, [name, started]);
  useEffect(() => { if (started) update(q => visit(q)); }, [started]); // one more day on the island, if it is a new day
  useEffect(() => { if (coach && started && planned(p, coach) !== p) update(q => planned(q, coach)); }, [p, coach, started]); // practice for a new day, after a mission, or from Claude
  if (!p || !coach) return <main className="dark">Looking for the light switch…</main>;
  if (!started) return <Intro calm={calm} onEnter={() => { update(q => visit(q)); go("m/a1"); }} />;
  const at = { p, coach, update, go, calm, sit, sync, set: s => update(q => ({ ...q, settings: { ...q.settings, ...s } })) };
  const screen = () => {
    if (view === "m" && byId[arg]) return <Mission key={arg} id={arg} {...at} />;
    if (view === "pool") return <Pool key={arg ?? "due"} only={arg} {...at} />;
    if (view === "storm") return <Storm {...at} />;
    if (view === "calls") return <Calls key={arg ?? "due"} only={arg} {...at} />;
    if (view === "sandbox") return <Sandbox {...at} />;
    if (view === "book") return <Commands key={arg} arg={arg} {...at} />;
    if (view === "notes") return <Notes {...at} />;
    if (view === "settings") return <Settings {...at} />;
    return <Home {...at} />;
  };
  return <Prefs.Provider value={p.settings}>{screen()}</Prefs.Provider>;
}
