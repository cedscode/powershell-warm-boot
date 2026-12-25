/** Runs the example of a card on a spare machine, so that the player sees what really comes out. The machine of the mission is never touched. */
import { Bench } from "../sim/headless.js";
import { eggById } from "./missions/index.js";
import { Kit } from "./kit.js";

const list = x => [x ?? []].flat();
/** How wide the example terminal on a card is. */
export const WIDTH = 62;

/** A clean machine with everything the card needs. */
async function spare(card) { const b = await Bench.fresh(), setup = card.setup ?? eggById[card.on ?? card.id]?.setup; await setup?.(new Kit(b)); b.con.jobs = []; await b.login(); b.io.cols = WIDTH; return b; }

/** Gives [{ cmd, out, code, ok }], one entry per command that is shown. ok: it ran without an error. */
export async function demo(card, i = 0) {
  const x = card.examples[i], b = await spare(card), L = [], { hooks } = b.con, { after } = hooks; if (x.pre) await b.run(...list(x.pre)); let from = b.io.text.length;
  hooks.after = async r => { L.push({ cmd: r.line, out: b.io.text.slice(from), code: r.code, ok: r.ok && !r.err }); from = b.io.text.length; await after?.(r); };
  await b.run(...list(x.first), ...list(x.look), x.cmd, ...list(x.feed), ...list(x.then), ...list(x.look)); if (L.length) L.at(-1).out += b.io.text.slice(from);   // what a restart says comes after the line itself
  return L.map(r => ({ ...r, out: r.out.replace(/^(?:\s*\n)+/, "").trimEnd() }));
}

/** The first lines of an output, and how many more there are. */
export function brief(out, max = 8) { const L = out.split("\n"); return L.length <= max + 1 ? { lines: L, more: 0 } : { lines: L.slice(0, max), more: L.length - max }; }
