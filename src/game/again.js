/**
 * When things come back, so that the fingers learn them too. The first round is taught. Every round
 * after that is from memory, with longer and longer breaks. This file only knows the calendar:
 * whole missions and bosses, single commands (see pool.js) and one-liners (see calls.js).
 */
import { byId } from "./missions/index.js";

const DAY = 864e5;
/* ---------- missions and bosses ---------- */
/** Days until the next round, by how often it went well. */
export const BREAKS = { mission: [3, 8, 21, 60, 120], boss: [7, 21, 60, 120] };
/** So much has to come from memory, and after a round with more help than that it comes back in SOON days. */
export const SOLID = 0.75, SOON = 2;
/** A help level next to the four of Buck (see progress.js): the step was looked up in the command book. */
export const LOOKED = 5;
const breaks = id => byId[id].boss ? BREAKS.boss : BREAKS.mission;

/** Steps that came from memory. One question from Buck is fine, the name of the command is not. */
export const alone = hints => hints.filter(h => h < 2).length;
export const solid = hints => alone(hints) >= SOLID * hints.length;
/** After the first time. */
export const plan = (id, at) => ({ n: 0, due: at + breaks(id)[0] * DAY, times: 0 });
/** After another round. Ahead of its time it is practice: a good one moves nothing, a hard one brings it back sooner. */
export function round(id, rep, { hints, secs }, now = Date.now()) {
  const good = solid(hints), ripe = rep.due <= now, G = breaks(id), n = !good ? 0 : ripe ? Math.min(rep.n + 1, G.length - 1) : rep.n;
  return { n, due: good ? ripe ? now + G[n] * DAY : rep.due : Math.min(ripe ? Infinity : rep.due, now + SOON * DAY), times: rep.times + 1, at: now, best: Math.min(rep.best ?? Infinity, secs), hints };
}
/** Missions that want another round, the longest waiting first. */
export const ripe = (reps, now = Date.now()) => Object.entries(reps).filter(([, r]) => r.due <= now).sort((a, b) => a[1].due - b[1].due).map(([id]) => id);

/* ---------- single commands: the tide pool ---------- */
/** Days until the next look, by how often it was remembered. The first one is the 48-hour test. */
export const GAPS = [2, 5, 12, 30, 75];
/** Questions in one visit: about a minute. */
export const ROUND = 6;
/** Late enough to be the test after two days, also when somebody plays a little earlier than last time. */
const TWO_DAYS = 1.8 * DAY;
/** A new command. The first question comes after two days. */
export const hatch = (now = Date.now()) => ({ at: now, n: 0, due: now + GAPS[0] * DAY, miss: 0, known: false });
/** After an answer: move the crab along, or bring it back sooner. */
export function schedule(bird, good, now = Date.now()) {
  const n = bird?.n ?? 0, stage = good ? Math.min(n + 1, GAPS.length) : 0;
  return { ...bird, n: stage, due: now + (good ? GAPS[Math.min(stage, GAPS.length - 1)] : 1) * DAY, seen: now, miss: (bird?.miss ?? 0) + (good ? 0 : 1), known: bird?.known || (good && now - (bird?.at ?? now) >= TWO_DAYS) || false };
}
/** Whoever wants to be asked, most overdue first. Works for the birds and for the calls of a save file. */
export const due = (birds, now = Date.now()) => Object.entries(birds).filter(([, b]) => b.due <= now).sort((a, b) => a[1].due - b[1].due).map(([id]) => id);

/* ---------- one-liners: the screening call ---------- */
/** Lines in one call: about three minutes. */
export const CALL = 6;
/**
 * After an answer on the phone. The first question is the first look, so the 2 days come after the first right answer.
 * Ahead of its time a right answer is practice and moves nothing. A wrong one always brings it back tomorrow.
 */
export function rung(call, good, now = Date.now()) {
  if (call && good && call.due > now) return call; const n = good ? Math.min((call?.n ?? 0) + 1, GAPS.length) : 0, at = call?.at ?? now;
  return { at, n, due: now + (good ? GAPS[n - 1] : 1) * DAY, seen: now, miss: (call?.miss ?? 0) + (good ? 0 : 1), known: call?.known || (good && now - at >= TWO_DAYS) || false };
}
