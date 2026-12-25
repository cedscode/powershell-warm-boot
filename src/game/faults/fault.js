/** Helpers for the files in this folder. */

/**
 * One thing that can go wrong on a stormy night.
 *
 *   fault(id, title, pods, clue, root, path, setup, more)
 *
 * id      its name in the save file. Never change it.
 * pods    the huts where this was learned: a storm watch prefers what the player has seen
 * clue    the second hint: where to look. It does not name the cause
 * root    the cause, in one or two sentences. Shown when everything is green again
 * path    what a pro types, from the first look to the repair: lines, and { edit: text => text, say } for an editor
 * setup   async k => breaks the healthy server (see island() in ../faults.js). k is the Kit
 * more    free: ["file C:\\Island\\x.log"]: names of things that may go on the way, see harm.js
 *         easy: true: good for somebody who has not finished anything yet
 */
export const fault = (id, title, pods, clue, root, path, setup, more = {}) => ({ id, title, pods, clue, root, path, setup, ...more });

/** Changes a piece of a file. Throws when the piece is not there, so that a broken setup is noticed by the tests. */
export function cut(k, path, from, to) { const text = k.fs.read(path, ""), out = text.replace(from, to); if (out === text) throw new Error(`${path}: ${from} not found`); k.file(path, out); }
