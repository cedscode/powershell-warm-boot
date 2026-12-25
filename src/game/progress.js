/**
 * What the player has done, as plain data that fits in progress.json.
 * Every function here takes the old progress and returns a new one.
 */
import { ALL, EGGS, PODS, byId, eggById } from "./missions/index.js";
import { BREAKS, GAPS, LOOKED, due, hatch, plan, ripe, round, schedule } from "./again.js";
import { LINES } from "./lines.js";
import { blank, join, tidy } from "./drills.js";

/** wind: the sound of the waves. bash: the cards show the Linux twin of a command. */
export const SETTINGS = { sound: true, volume: 0.5, keys: false, wind: false, motion: "auto", storm: true, teach: true, bash: true, size: 15, nudge: 20 };
export const fresh = () => ({ v: 1, started: null, done: {}, at: {}, birds: {}, reps: {}, calls: {}, nights: [], days: [], tested: [], settings: { ...SETTINGS }, stop: null, skip: null, practice: blank() });

/* ---------- reading a saved file ---------- */
const isObj = x => !!x && typeof x === "object" && !Array.isArray(x), has = (o, k) => typeof k === "string" && Object.hasOwn(o, k), pairs = x => Object.entries(isObj(x) ? x : {});
/** A number that is safe to calculate with. */
const num = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => { const n = typeof x === "number" || typeof x === "string" ? +x : NaN; return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min; };
const levels = (x, n) => (Array.isArray(x) ? x : []).slice(0, n).map(h => Math.round(num(h, 0, LOOKED))), isDay = x => typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x), LINE = new Set(LINES.map(l => l.id));
/** Settings that somebody may turn: what is allowed. */
const RANGE = { volume: [0, 1], size: [8, 40], nudge: [0, 600] };
/** Read any saved file safely. Unknown missions and broken values are dropped, never fatal. */
export function normalize(raw) {
  const p = fresh(); if (!isObj(raw)) return p; for (const k of ["started", "saved"]) if (Number.isFinite(raw[k])) p[k] = raw[k];
  for (const [id, d] of pairs(raw.done)) if (has(byId, id) && isObj(d)) p.done[id] = { at: num(d.at), hints: levels(d.hints, byId[id].steps.length), secs: num(d.secs), ...(d.storm ? { storm: true } : {}) };
  for (const [id, a] of pairs(raw.at)) if (has(byId, id) && isObj(a) && Array.isArray(a.done) && a.done.length === byId[id].steps.length) p.at[id] = { done: a.done.map(Boolean), hints: levels(a.hints, a.done.length), secs: num(a.secs), ...(Array.isArray(a.looks) ? { looks: a.looks.slice(0, a.done.length).map(Boolean) } : {}) };
  for (const [id, d] of Object.entries(p.done)) {
    const r = isObj(raw.reps) && has(raw.reps, id) ? raw.reps[id] : null, G = byId[id].boss ? BREAKS.boss : BREAKS.mission;
    p.reps[id] = isObj(r) && Number.isFinite(r.due) ? { n: Math.round(num(r.n, 0, G.length - 1)), due: r.due, times: num(r.times), ...(num(r.at) && Array.isArray(r.hints) ? { at: num(r.at), best: num(r.best), hints: levels(r.hints, byId[id].steps.length) } : {}) } : plan(id, d.at);
  }
  const card = b => ({ at: num(b.at), n: Math.round(num(b.n, 0, GAPS.length)), due: b.due, miss: num(b.miss), known: !!b.known, ...(num(b.seen) ? { seen: num(b.seen) } : {}) });
  for (const [id, b] of pairs(raw.birds)) if (has(eggById, id) && isObj(b) && Number.isFinite(b.due)) p.birds[id] = card(b);
  for (const [id, c] of pairs(raw.calls)) if (LINE.has(id) && isObj(c) && Number.isFinite(c.due)) p.calls[id] = card(c);
  if (Array.isArray(raw.nights)) p.nights = raw.nights.filter(n => isObj(n) && typeof n.id === "string").map(n => ({ ...n, at: num(n.at), secs: num(n.secs), hints: Math.round(num(n.hints, 0, 3)) })).slice(-200);
  if (Array.isArray(raw.days)) p.days = [...new Set(raw.days.filter(isDay))].sort(); if (Array.isArray(raw.tested)) p.tested = [...new Set(raw.tested.filter(id => PODS.some(x => x.id === id)))];
  if (isObj(raw.settings)) for (const k of Object.keys(SETTINGS)) { const v = raw.settings[k]; if (typeof v === typeof SETTINGS[k]) p.settings[k] = RANGE[k] ? num(v, ...RANGE[k]) : v; }
  if (isObj(raw.stop) && has(byId, raw.stop.mission)) p.stop = { mission: raw.stop.mission, at: num(raw.stop.at) }; if (isDay(raw.skip)) p.skip = raw.skip; p.practice = tidy(raw.practice); return p;
}
/** Of two calendars, keep for every id the entry that was used last. */
const later = (old, now, when) => { const out = { ...old }; for (const [id, z] of Object.entries(now)) { const o = old[id]; out[id] = !o || when(z) >= when(o) ? z : o; } return out; };
/** Two saved copies (file and browser): keep everything either of them has. */
export function merge(a, b) {
  const x = normalize(a), y = normalize(b), [old, now] = (x.saved ?? 0) <= (y.saved ?? 0) ? [x, y] : [y, x], seen = z => z.seen ?? z.at, started = Math.min(old.started ?? Infinity, now.started ?? Infinity), N = new Map([...old.nights, ...now.nights].map(n => [n.at, n]));
  return {
    ...now, practice: join(old.practice, now.practice), done: { ...old.done, ...now.done }, birds: later(old.birds, now.birds, seen), calls: later(old.calls, now.calls, seen), reps: later(old.reps, now.reps, z => z.at ?? 0), days: [...new Set([...old.days, ...now.days])].sort(), tested: [...new Set([...old.tested, ...now.tested])],
    started: Number.isFinite(started) ? started : null, nights: [...N.values()].sort((p, q) => p.at - q.at).slice(-200)
  };
}

/* ---------- days ---------- */
export const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Days on the island only ever go up. */
export function visit(p, now = Date.now()) { const d = dayOf(now), started = p.started ?? now; return p.days.includes(d) && p.started ? p : { ...p, started, days: p.days.includes(d) ? p.days : [...p.days, d].sort() }; }

/* ---------- missions ---------- */
export const isDone = (p, id) => !!p.done[id];
export const podOf = id => PODS.find(x => x.id === id);
export const bossDown = (p, pod) => !!(pod.boss && p.done[pod.boss.id]);
/** Windows of a hut: one per mission, lit when done. */
export const windows = (p, pod) => pod.missions.map(m => isDone(p, m.id));

/** The huts as the picture of the island wants them. A beaten boss lights the whole hut. */
export const podsLit = p => PODS.map(x => { const won = bossDown(p, x); return { key: x.id, name: x.name, topic: x.topic, lit: won ? x.missions.map(() => true) : windows(p, x), won }; });

/** Save how far a mission got, so it can be picked up again. */
export const mark = (p, id, { done, hints, secs, looks }) => ({ ...p, at: { ...p.at, [id]: { done, hints, secs, ...(looks?.some(Boolean) ? { looks } : {}) } }, stop: { mission: id, at: Date.now() } });
export const forget = (p, id) => { const at = { ...p.at }; delete at[id]; return { ...p, at, stop: p.stop?.mission === id ? null : p.stop }; };
/**
 * A mission is finished: light the window, and crabs move into its shells. Beating a boss does it for the whole hut.
 * The first time stays on record. Every other time is one more round, see again.js.
 */
export function finish(p, id, { hints = [], looks = [], secs = 0, storm = false, now = Date.now() } = {}) {
  const m = byId[id], pod = podOf(m.pod), was = p.done[id], q = forget(p, id), all = m.steps.map((_, i) => hints[i] ?? 0);
  if (was) return { p: { ...q, done: storm && !was.storm ? { ...p.done, [id]: { ...was, storm: true } } : p.done, reps: { ...p.reps, [id]: round(id, p.reps[id] ?? plan(id, was.at), { hints: all.map((h, i) => looks[i] ? Math.max(h, LOOKED) : h), secs }, now) } }, hatched: [], again: true, skipped: 0 };
  const skipped = m.boss ? pod.missions.filter(x => !p.done[x.id]) : [], eggs = [...(m.eggs ?? []), ...skipped.flatMap(x => x.eggs ?? [])], birds = { ...p.birds }, hatched = []; for (const e of eggs) if (!birds[e.id]) { birds[e.id] = hatch(now); hatched.push(e.id); }
  return { p: { ...q, birds, done: { ...p.done, [id]: { at: now, hints, secs, ...(storm ? { storm: true } : {}) } }, reps: { ...p.reps, [id]: plan(id, now) }, tested: skipped.length && !p.tested.includes(pod.id) ? [...p.tested, pod.id] : p.tested }, hatched, again: false, skipped: skipped.length };
}
/** A recall answer. */
export const recall = (p, id, good, now = Date.now()) => ({ ...p, birds: { ...p.birds, [id]: schedule(p.birds[id], good, now) } });
export const waiting = (p, now = Date.now()) => due(p.birds, now);
export const known = p => Object.values(p.birds).filter(b => b.known).length;
/** When the next crab has a question, in ms from now, or null without crabs. */
export const nextWake = (p, now = Date.now()) => { const L = Object.values(p.birds).map(b => b.due); return L.length ? Math.max(0, Math.min(...L) - now) : null; };

const open = (p, m) => !p.done[m.id] && !(p.done[podOf(m.pod).boss?.id] && !m.boss);
/** What to do next: carry on with the open one, else the next in walking order after the last one finished. */
export function nextUp(p) {
  if (p.stop && p.at[p.stop.mission] && open(p, byId[p.stop.mission])) return byId[p.stop.mission]; const last = Object.entries(p.done).sort((a, b) => b[1].at - a[1].at)[0]?.[0], i = last ? ALL.findIndex(m => m.id === last) : -1;
  return ALL.slice(i + 1).find(m => open(p, m)) ?? ALL.find(m => open(p, m)) ?? null;
}
/** The mission after this one, for the button at the end. */
export function after(p, id) { const i = ALL.findIndex(m => m.id === id); return ALL.slice(i + 1).find(m => open(p, m)) ?? ALL.find(m => open(p, m) && m.id !== id) ?? null; }

/* ---------- another round ---------- */
/** Finished missions that want another round, the longest waiting first. */
export const back = (p, now = Date.now()) => ripe(p.reps, now);
/** A finished mission that was left in the middle of another round, or null. */
export const openRound = p => { const id = p.stop?.mission; return id && p.done[id] && p.at[id] ? byId[id] : null; };
/** The one round a day that gets the big button: not in the middle of a mission, not after another round today, and not when it was sent away. */
export function warmUp(p, now = Date.now()) { const n = nextUp(p), day = dayOf(now); return n && p.at[n.id]?.done.some(Boolean) || p.skip === day || Object.values(p.reps).some(r => r.at && dayOf(r.at) === day) ? null : byId[back(p, now)[0]] ?? null; }
/** The round for the big button: the one left open, or the one of the day. null means: something new. */
export const roundNow = (p, now = Date.now()) => openRound(p) ?? warmUp(p, now);
/** Not today: something new instead. An open round keeps its steps, it only leaves the big button. */
export const notToday = (p, now = Date.now()) => ({ ...p, skip: dayOf(now), stop: null });
/** The next round, due or not. The one that was longest ago, when nothing is due. */
export const nextRound = (p, now = Date.now()) => openRound(p) ?? byId[back(p, now)[0] ?? Object.keys(p.reps).sort((a, b) => (p.reps[a].at ?? p.done[a].at) - (p.reps[b].at ?? p.done[b].at))[0]] ?? null;
/** The best time so far, in seconds. */
export const best = (p, id) => Math.min(p.reps[id]?.best ?? Infinity, p.done[id].secs);
/** Minutes to plan for another round: no longer than the first one was planned. */
export const roundMins = (p, m) => Math.min(m.mins, Math.max(1, Math.round(best(p, m.id) / 60)));
/** How the latest time went: the help level for each step. */
export const lastHints = (p, id) => p.reps[id]?.hints ?? p.done[id]?.hints ?? [];

/* ---------- the power station ---------- */
/** What the station can make when everything is done and known. */
export const FULL = 64;
/** Megawatts, 0 to FULL. Missions count for 70%, commands still known after two days for 30%. A hut whose boss is beaten counts in full. */
export function power(p) { let n = 0; for (const pod of PODS) n += p.done[pod.boss?.id] ? pod.missions.length + 1 : pod.missions.filter(m => p.done[m.id]).length; return Math.min(FULL, FULL * (0.7 * n / ALL.length + 0.3 * known(p) / EGGS.length)); }
/** The number on the big meter. One digit behind the point, so that every single mission moves it. */
export const megawatts = p => Math.round(power(p) * 10) / 10;

export const addNight = (p, n) => ({ ...p, nights: [...p.nights, n].slice(-200) });
/** Huts the player has worked in, for picking the faults of a storm watch. */
export const podsSeen = p => PODS.filter(x => x.missions.some(m => p.done[m.id]) || p.done[x.boss?.id]).map(x => x.id);

/* ---------- words ---------- */
export const helpWord = hints => { const n = Math.max(0, ...(hints ?? [])); return ["none", "a question", "the command", "the parameter", "the answer", "the command book"][n]; };
export const span = s => s < 50 ? `${Math.max(1, Math.round(s))} s` : s < 3570 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`;
export const ago = ms => { const d = Math.round(ms / 864e5); return ms < 6e4 ? "now" : ms < 36e5 ? `in ${Math.round(ms / 6e4)} min` : ms < 72e6 ? `in ${Math.round(ms / 36e5)} h` : d <= 1 ? "tomorrow" : `in ${d} days`; };
export const since = (t, now = Date.now()) => { const d = Math.round((new Date(dayOf(now)) - new Date(dayOf(t))) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
/** The mission finished last, or null. */
export const lastDone = p => { const id = Object.entries(p.done).sort((a, b) => b[1].at - a[1].at)[0]?.[0]; return id ? byId[id] : null; };
/** One sentence that says "no difference": "The same in 5.1.", "Works the same in Windows PowerShell 5.1.", "Nothing is different." */
const SAME = /^(?:(?:it |this |all of this |everything )?(?:is |works )?(?:exactly )?(?:the )?same\b|(?:there is )?no(?:thing is)? differen(?:ce|t)\b)(?:(?!\b(?:but|except|only|until|unless)\b)[^.:;,]|\d\.\d)*\.?$/i;
/** What is different in Windows PowerShell 5.1: [lead, text], or null when nothing is. */
export const older = m => !m.v5 || SAME.test(m.v5.trim()) ? null : [/\b5\.1\b|Windows PowerShell/.test(m.v5) ? "" : "In Windows PowerShell 5.1: ", m.v5];
/** The five-line lesson, as text. */
export const note = (p, m) => { const n = after(p, m.id); return [["Hook", m.hook], ["Type until automatic", [m.auto].flat().map(x => "`" + x + "`").join(", ")], ["Gotcha", m.gotcha], ["Help level needed", helpWord(lastHints(p, m.id))], ["Next", n ? n.title : "Nothing left. The storm is over."]]; };
export const notesMarkdown = p => { const L = ["# Warm Boot field notes", ""]; for (const pod of PODS) { const M = [...pod.missions, pod.boss].filter(m => m && p.done[m.id]); if (!M.length) continue; L.push(`## ${pod.name}: ${pod.topic}`, ""); for (const m of M) { L.push(`### ${m.title}`, ""); for (const [k, v] of note(p, byId[m.id]).slice(0, 4)) L.push(`- **${k}:** ${v}`); const d = older(m); if (d) L.push(`- ${d[0] ? `**${d[0].trim()}** ` : ""}${d[1]}`); L.push(""); } } return L.join("\n"); };
