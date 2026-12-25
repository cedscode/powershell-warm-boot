/** One simulated machine. Everything about it lives in `s`, as plain data, so that it can be copied, compared and thrown away. */
import { TICKS } from "./core/registry.js";
import { FS } from "./fs.js";

const low = s => String(s).toLowerCase();

export class System {
  /** main: the machine that this one belongs to (REEF-01 belongs to KEY-SRV01). They share one clock. */
  constructor(state, main = null) { this.s = state; this.main = main; this.fs = new FS(this); this.kids = new Map(); }
  get host() { return this.s.host; }
  /** The time on the island in ms. Use `date` for something that can be printed. */
  get now() { return this.s.now; }
  set now(v) { this.s.now = v; }
  get date() { return new Date(this.s.now); }
  /** A number from 0 to n-1. The same machine always rolls the same dice, so a replay matches. */
  rand(n) { const s = this.s; s.seed = (Math.imul(s.seed ^ (s.seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return ((s.seed ^ (s.seed >>> 13)) >>> 0) % n; }
  clone() { return new System(structuredClone((this.main ?? this).s)); }
  /** Another machine by name, or this one. null when there is none. */
  on(host) {
    const h = low(host).replace(/\.registrykey\.example$/, ""), top = this.main ?? this; if (["", ".", "localhost", "127.0.0.1", "::1", low(this.s.host)].includes(h)) return this; if (h === low(top.s.host)) return top;
    const k = Object.keys(top.s.remotes ?? {}).find(x => low(x) === h); if (!k) return null; let sys = top.kids.get(k); if (sys?.s !== top.s.remotes[k]) top.kids.set(k, sys = new System(top.s.remotes[k], top)); return sys;
  }
  /** This machine and all others that share its clock. */
  get all() { const top = this.main ?? this; return [top, ...Object.keys(top.s.remotes ?? {}).map(k => top.on(k))]; }
  /** Sets the clock of every machine. Nothing happens in between. For work that runs next to the shell and has a time of its own. */
  clock(t) { for (const x of (this.main ?? this).all) x.s.now = t; }
  /** Time goes by: the clock moves in small steps, and everything that works by itself gets its turn. */
  pass(ms) {
    const top = this.main ?? this; if (!(ms > 0) || !Number.isFinite(ms)) return; const step = ms <= 36e5 ? 3e4 : Math.max(3e4, ms / 240), L = top.all;
    for (let left = ms; left > 0;) { const d = Math.min(step, left); left -= d; top.s.now += d; for (const x of L) { x.s.now = top.s.now; if (!x.s.off) for (const f of TICKS) f(x, d); } }
  }
}
