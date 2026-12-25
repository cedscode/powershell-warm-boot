/**
 * A terminal nobody is looking at. It feeds a prepared list of answers to the machine.
 * Used to replay finished steps, to try an answer on a copy of the machine, and by the tests.
 *
 * A feed entry is a string (typed at a prompt or as the answer to a question), { edit: (text, sys) => newText } for an editor,
 * or { press: "INT" } for Ctrl+C while something is running.
 */
import { Session } from "./session.js";
import { freshMachine } from "./image.js";
import { Reboot } from "./core/errors.js";

export class Headless {
  constructor(cols = 120) { this.cols = cols; this.rows = 40; this.feed = []; this.text = ""; }
  write(s) { this.text += s; }
  next() { const x = this.feed.shift(); return typeof x === "object" ? this.next() : x ?? null; }
  async readCommand() { this.naps = 0; return this.next(); }
  async readLine(prompt = "") { this.text += prompt; const x = this.next(); this.text += "\n"; return x; }
  async edit(o) {
    const x = typeof this.feed[0] === "object" ? this.feed.shift() : null; if (!x) return 0; const t = typeof x.edit === "function" ? x.edit(o.text, this.machine?.()) : x.edit; if (t === null || t === undefined) return 0; const err = o.save(t); if (err) this.text += err + "\n"; return 0;
  }
  /** Nobody waits here. A command that never ends on its own gets its Ctrl+C after three looks, a loop after 500 naps. */
  async sleep(ms, o = {}) { if (this.feed[0]?.press) return this.feed.shift().press; if ((this.naps = (this.naps ?? 0) + 1) > 500) { this.naps = 0; return "INT"; } if (ms !== Infinity) return undefined; for (let i = 0; i < 3; i++) await o.poll?.(); return "INT"; }
  async page(text) { this.text += text; }
  async live(render) { this.text += (await render("")) + "\n"; }
  progress() {}
  clear() {}
  effect() {}
}

/** Runs lines against a machine and reports what each one did. */
export class Bench {
  constructor(sys, hooks = {}, cols) {
    this.io = new Headless(cols); this.io.machine = () => this.sys; this.log = []; this.bugs = [];
    this.session = new Session(sys, this.io, { bug: (e, c) => this.bugs.push({ e, name: c?.name, line: c?.line }), ...hooks, after: async r => { this.log.push(r); await hooks.after?.(r); } });
  }
  static async fresh(hooks, cols) { const b = new Bench(null, hooks, cols); b.session.use(await freshMachine(b.session.con)); await b.login(); return b; }
  get sys() { return this.session.sys; }
  get con() { return this.session.con; }
  async login(user) { this.sh = await this.session.login(user); return this; }
  /** Type these entries, one after the other. Survives restarts. Returns the record of the last command. */
  async run(...feed) {
    this.io.feed.push(...feed.flat()); this.log = [];
    while (this.io.feed.length) {
      try { const code = await this.session.repl(this.sh); if (!this.io.feed.length) break; this.exit = code; this.sh = await this.session.login(); }
      catch (e) { if (!(e instanceof Reboot)) throw e; const r = await this.session.coldBoot(e.kind, e.why); if (r.dead) { this.io.feed.length = 0; break; } this.sh = await this.session.login(); }
    }
    return this.log[this.log.length - 1];
  }
}
