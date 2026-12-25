/**
 * Kit: what a mission uses to set its scene. Everything that has no helper here goes through `await k.ps("line")`.
 * Relative paths count from the home folder of the player. A file, a service or a user that exists already is changed, not doubled.
 */
import { addGroup, addUser, join } from "../sim/accounts.js";
import { logEvent } from "../sim/events.js";
import { addRule } from "../sim/firewall.js";
import { spawn } from "../sim/procs.js";
import { regKey, regSet } from "../sim/reg.js";
import { addSvc } from "../sim/services.js";
import { addTask } from "../sim/tasks.js";
import { HOME, PLAYER } from "./config.js";

const low = s => String(s).toLowerCase();
/** Whoever says when a file was changed means that it was made then, too. */
const aged = o => o.mt === undefined ? o : { ct: o.mt, at: o.mt, ...o };

export class Kit {
  /** bench: a terminal nobody looks at. sys: one of its machines. */
  constructor(bench, sys = bench.sys) { this.b = bench; this.sys = sys; }
  get s() { return this.sys.s; }
  get fs() { return this.sys.fs; }
  abs(path) { return this.fs.abs(path, HOME); }
  /** The same helpers for another machine of the island. */
  on(host) { const sys = this.b.sys.on(host); if (!sys) throw new Error(`there is no machine called ${host}`); return new Kit(this.b, sys); }
  /** A moment in the past, in ms. */
  ago({ days = 0, hours = 0, mins = 0 } = {}) { return this.sys.now - ((days * 24 + hours) * 60 + mins) * 6e4; }

  /* ---------- files ---------- */
  /** Write a file, with every folder on the way. o: { mt: k.ago({ days: 3 }), attr: "R", zone: true, … }, see sim/fs.js. */
  file(path, text = "", o = {}) { return this.fs.put(this.abs(path), text, aged(o)); }
  dir(path, o = {}) { const n = this.fs.mkdir(this.abs(path)); return Object.assign(n, aged(o)); }
  /** A file that only pretends to be this large. o.text: what is in it. */
  big(path, bytes, { text = "", ...o } = {}) { return this.file(path, text, { sz: Math.round(bytes), ...o }); }
  /** Take a file or a folder away, if it is there. */
  zap(path) { return this.fs.remove(this.abs(path)); }

  /* ---------- the rest of the machine ---------- */
  /** { name, display, desc, start, state, exe, user, needs, recovery, … }, see sim/services.js. */
  svc(o) { return addSvc(this.sys, o); }
  /** { name, user, load, ws, cpu, title, start, … }, see sim/procs.js. */
  proc(o) { return spawn(this.sys, o); }
  /** { name, full, desc, on, pw, last, groups, … }, see sim/accounts.js. */
  user(o) { return addUser(this.sys, o); }
  group(name, desc) { return addGroup(this.sys, name, desc); }
  join(user, group) { return join(this.sys, user, group); }
  /** Put a value into the registry. Without a name it only makes the key. */
  reg(key, name, value, type) { return name === undefined ? regKey(this.sys, key, { make: true }) : regSet(this.sys, key, name, value, type); }
  /** A permanent variable. scope: "User" or "Machine". Without a value it goes away. */
  env(name, value, scope = "User") {
    const V = this.s.env[scope]; if (!V) throw new Error(`there is no scope ${scope}`); const old = Object.keys(V).find(k => low(k) === low(name)); if (value === undefined || value === null) delete V[old]; else V[old ?? name] = String(value);
  }
  /** { log, src, eid, level, msg, data, t: k.ago({ hours: 2 }) }, see sim/events.js. */
  event(o) { return logEvent(this.sys, o); }
  task(o) { return addTask(this.sys, o); }
  rule(o) { return addRule(this.sys, o); }
  /** { name, path, desc, access: [{ who, right, type }] }. The folder is made when it is missing. */
  share(o) {
    const L = this.s.smb.shares, i = L.findIndex(x => low(x.name) === low(o.name)), x = { desc: "", special: false, access: [{ who: "Everyone", right: "Read", type: "Allow" }], ...L[i], ...o }; this.dir(x.path); if (i < 0) L.push(x); else L[i] = x; return x;
  }
  /** Run lines quietly as an administrator, one after the other in one shell. The clock stands still meanwhile. Throws when a line fails, so that the tests notice a broken setup. */
  async ps(...lines) {
    const S = this.b.session, { con } = S, sh = await S.login(PLAYER, { sys: this.sys, profile: false }), hooks = con.hooks; if (this.fs.isDir(HOME)) sh.cwd = HOME; let rec; con.hooks = { bug: hooks.bug, after: r => { rec = r; } };
    try { for (const line of lines) { await S.runSrc(sh, line, undefined, { pass: 0, keep: true }); if (!rec.ok || rec.err) throw new Error(`setup failed: ${line}\n${rec.out}${rec.err}`); } } finally { con.hooks = hooks; con.stack = []; } return rec;
  }
}
