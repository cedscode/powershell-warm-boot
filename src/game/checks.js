/**
 * Probe: what a step of a mission can ask about the machine and about the last line.
 * Steps look at the result, not at the keystrokes, so every way that gets there counts.
 * Relative paths count from the home folder of the player.
 */
import { inGroup } from "../sim/accounts.js";
import { Run, Scope } from "../sim/core/eval.js";
import { Enum, Hash, getProp, isCustom, str, wild } from "../sim/core/objects.js";
import { outline } from "../sim/core/parse.js";
import { eachFile, others } from "../sim/digest.js";
import { passes } from "../sim/firewall.js";
import { Bench } from "../sim/headless.js";
import { regGet, regKey } from "../sim/reg.js";
import { svcOf } from "../sim/services.js";
import { lookup, machineAt } from "../sim/net.js";
import { http, split } from "../sim/web.js";
import { differ, isFlat, shown, sortedBy } from "./alike.js";
import { HOME, PLAYER } from "./config.js";

const low = s => String(s ?? "").toLowerCase(), bare = name => low(name).replace(/\.exe$/, "");
/** The laptop of somebody from the crew: this is how the server looks from outside. */
export const LAPTOP = "10.50.0.57";
/** The record of a line that did nothing. */
export const NOTHING = { line: "", out: "", err: "", ok: true, code: null, objs: [], trace: [], pipes: [] };

/** What the machines look like when a step begins: how often they were started, and the text of every file. */
export function snapshot(sys) {
  const look = s => { const files = new Map(); eachFile(s, (path, n) => { if (n.t === "f") files.set(low(path), typeof n.c === "string" ? n.c : ""); }); return { boot: s.s.boot ?? 0, files, on: {} }; }, S = look(sys); for (const [n, o] of others(sys)) S.on[low(n)] = look(o); return S;
}

/* ---------- a second desk ---------- */
/** A copy of a value. Lists, hash tables and home-made objects can be changed in place, so they are copied all the way down. */
function twin(v, M) {
  if (Array.isArray(v)) { if (!M.has(v)) { const L = Object.assign([], v); M.set(v, L); v.forEach((x, i) => { L[i] = twin(x, M); }); } return M.get(v); }
  if (v instanceof Hash) { if (!M.has(v)) { const h = new Hash([], v.ordered); M.set(v, h); for (const [k, [n, x]] of v.m) h.m.set(k, [n, twin(x, M)]); } return M.get(v); }
  if (isCustom(v)) { if (!M.has(v)) { const o = v.copy(); M.set(v, o); for (const p of o.m.values()) p.value = twin(p.value, M); } return M.get(v); } return v;
}
/** The same for everything a shell knows. */
function again(s) {
  const M = new Map(), S = new Scope(null, "global"); S.aliases = new Map(s.scope.aliases); for (const [k, f] of s.scope.funcs) S.funcs.set(k, { ...f }); for (const [k, v] of s.scope.vars) S.vars.set(k, { ...v, value: twin(v.value, M) });
  return { ...s, scope: S, env: s.env.copy(), errors: Object.assign(s.errors.slice(), { type: s.errors.type }), places: s.places.slice(), history: s.history.slice(), modules: new Set(s.modules), brought: new Set(s.brought), ...(s.drives ? { drives: new Map(s.drives) } : {}) };
}
/** What a shell knows, as a copy: its place, its variables, functions, aliases and environment. Whatever happens to the shell later does not reach it. */
export const keep = sh => sh?.save ? again({ ...sh.save(), host: sh.sys.host, drives: sh.drives }) : null;
/** A copy of the machine with somebody in front of it. seat: from keep(), so that they know what the player knows; it can be used many times. Without it they open a new window. */
export async function sit(sys, seat = null, cols = 100) {
  const b = new Bench(sys.clone(), {}, cols), { host, ...state } = seat ? again(seat) : {}; b.sh = await b.session.login(seat?.user ?? PLAYER, { sys: host && b.sys.on(host) || b.sys, elevated: seat?.elevated ?? true, profile: !seat }); return Object.assign(b, { sh: Object.assign(b.sh, state) });
}
/** Works out { … } for each value in turn, for the calculated columns of a table. */
const calc = b => async (values, block) => { const out = []; for (const v of values) { let L = []; try { L = await new Run(b.sh, { xray: false }).call(block, { dollar: v }); } catch { /* an empty cell, then */ } out.push(L.length > 1 ? L : L[0] ?? null); } return out; };

/** Parameters that every command has, with their short names. */
const COMMON = [["WhatIf", "wi"], ["Confirm", "cf"], ["ErrorAction", "ea"], ["ErrorVariable", "ev"], ["OutVariable", "ov"], ["WarningAction", "wa"], ["Verbose", "vb"], ["Debug", "db"], ["PipelineVariable", "pv"]];
/** A value as the checks want it: a plain number, a word instead of an enumeration. */
const easy = v => v instanceof Number ? +v : v instanceof Enum ? v.name : Array.isArray(v) ? v.map(easy) : v;
/** Did a command get this? test: a function over its parameters, or a list of names that have to be there. A program has words instead of parameters. */
function got(t, test, common) {
  if (!test) return true; const all = { ...common(t), ...t.p }; if (typeof test === "function") return !!test(Object.fromEntries(Object.entries(all).map(([k, v]) => [k, easy(v)])), t); const P = new Map(Object.entries(all).map(([k, v]) => [low(k), v]));
  return [test].flat().every(n => P.has(low(n)) ? P.get(low(n)) !== false : t.args.some(a => low(a) === low(n)));
}

export class Probe {
  /** rec: the record of the last line, or null. base: from snapshot(). prev: { sys, seat } from the moment before that line. */
  constructor(sys, rec, base = null, prev = null) { this.sys = sys; this.rec = rec ?? NOTHING; this.base = base; this.prev = prev; this.off = null; }
  get s() { return this.sys.s; }
  get fs() { return this.sys.fs; }

  /* ---------- the last line ---------- */
  get line() { return this.rec.line; }
  get out() { return this.rec.out; }
  get err() { return this.rec.err; }
  /** How wide the terminal is. Some lists look different in another one. */
  get cols() { return this.rec.sh?.con?.io?.cols ?? 100; }
  /** What was printed, as objects, before it was formatted. Text comes as strings. */
  get objs() { return this.rec.objs.flat(3).map(easy); }
  saw(...xs) { return xs.every(x => x instanceof RegExp ? new RegExp(x.source, x.flags.replace(/[gy]/g, "")).test(this.out) : this.out.includes(x)); }
  typed(re) { return re.test(this.line.trim()); }
  /** -WhatIf, -Confirm, -ErrorAction and the others that every command has are not in the trace. They are read from the typed line. */
  common(t) { const full = n => COMMON.find(([k, a]) => low(n) === a) ?? COMMON.find(([k]) => low(k).startsWith(low(n))) ?? [n]; return Object.fromEntries(outline(this.line, this.sh).flatMap(p => p.stages).filter(s => s.name && bare(s.name) === bare(t.name)).flatMap(s => Object.entries(s.params).map(([k, v]) => [full(k)[0], v]))); }
  tried(name, test) { const N = [name].flat().map(bare); return this.rec.trace.some(t => N.includes(bare(t.name)) && got(t, test, x => this.common(x))); }
  ran(name, test) { const N = [name].flat().map(bare); return this.rec.trace.some(t => t.ok && N.includes(bare(t.name)) && got(t, test, x => this.common(x))); }
  /** A property of everything printed, as text. What was printed as plain text stands for itself. */
  names(prop) { return this.rec.objs.flat(3).map(o => str(isFlat(o) ? o : getProp(o, prop))); }
  /** A property of the only object that was printed. undefined: there were none, or several. */
  one(prop) { const L = this.rec.objs.flat(3); return L.length === 1 ? easy(isFlat(L[0]) ? L[0] : getProp(L[0], prop)) : undefined; }
  only(prop, list, { order = false } = {}) { const A = this.names(prop).map(low), B = list.map(x => low(str(x))); if (!order) { A.sort(); B.sort(); } return A.length === B.length && A.every((x, i) => x === B[i]); }
  /**
   * Did the same come out as from this line? The line runs on a copy: first on the machine as it was before the player typed, then as it is now.
   * order: does the order count? It does when the line sorts. The reason for a "no" stays in p.off, and what the line did in p.want.
   */
  async like(line, { order } = {}) {
    const mine = this.rec.objs.length || !this.out.trim() ? this.rec : { ...this.rec, objs: this.out.trimEnd().split("\n") }; let why = null; this.off = "nothing was printed"; if (!mine.objs.length) return false;   // Write-Host leaves no objects, only letters
    for (const { sys, seat } of [this.prev ?? {}, { sys: this.sys, seat: keep(this.sh) }]) {
      if (!sys) continue; const b = await sit(sys, seat, this.cols), want = this.want = await b.run(...[line].flat()); if (!want?.objs.length) continue; const host = mine.sh?.host ?? sys.host, by = sortedBy(want);
      const off = differ(await shown(want, calc(b), host), await shown(mine, calc(b), host), { order: order ?? want.trace.some(t => !t.deep && t.name === "Sort-Object"), by, slack: 6e4 }); if (!off) { this.off = null; return true; } why ??= off;
    } this.off = why; return false;
  }

  /* ---------- where the player is ---------- */
  /** The shell that hears the keyboard: the other machine, after Enter-PSSession. */
  get sh() { return this.rec.top ?? this.rec.sh ?? null; }
  get cwd() { return this.sh?.cwd ?? null; }
  get who() { return this.sh?.user ?? null; }
  get host() { return this.sh?.host ?? this.sys.host; }
  /** A variable of the prompt. undefined: there is none. */
  var(name) { return easy(this.sh?.get?.(name)); }

  /* ---------- files ---------- */
  abs(path) { return this.fs.abs(path, HOME); }
  has(path) { return this.fs.has(this.abs(path)); }
  dir(path) { return this.fs.isDir(this.abs(path)); }
  text(path) { const n = this.fs.get(this.abs(path)); return n?.t === "f" ? n.c : ""; }
  lines(path) { return this.text(path).split("\n").filter(l => l.trim()); }
  /** Everything below a folder, as { path, node }. */
  under(path) { return this.fs.tree(this.abs(path)); }
  /** The text that this file had when the step began. */
  old(path) { return this.base?.files.get(low(this.abs(path))) ?? ""; }
  /** Every line that this file had when the step began is still in it. */
  kept(path) { const L = new Set(this.lines(path).map(l => l.trim())); return this.old(path).split("\n").every(l => !l.trim() || L.has(l.trim())); }

  /* ---------- the rest of the machine ---------- */
  svc(name) { return svcOf(this.sys, name) ?? null; }
  up(name) { return this.svc(name)?.state === "Running"; }
  procs(name) { const re = wild(bare(name)); return this.s.procs.filter(p => re.test(bare(p.name))); }
  user(name) { return this.s.users[low(name)] ?? null; }
  group(name) { return this.s.groups[low(name)] ?? null; }
  member(user, group) { return !!this.user(user) && inGroup(this.sys, user, group); }
  /** A value of the registry, undefined when there is none. Without a name: is the key there? */
  reg(key, name) { return name === undefined ? !!regKey(this.sys, key) : easy(regGet(this.sys, key, name)); }
  /** scope "User" or "Machine": the permanent variable. Without a scope: what this window sees. */
  env(name, scope) { const V = this.s.env[scope]; return V ? Object.entries(V).find(([k]) => low(k) === low(name))?.[1] : this.sh?.env?.get(name); }
  task(name) { return this.s.tasks.find(t => [t.name, `${t.path ?? "\\"}${t.name}`].some(n => low(n) === low(name))) ?? null; }
  rule(name) { return this.s.fw.rules.find(r => [r.display, r.name].some(n => low(n) === low(name))) ?? null; }
  /** Does the firewall let this port in, for somebody from the crew? */
  lets(port, proto = "TCP") { return !!passes(this.sys, { dir: "Inbound", proto, port, from: LAPTOP }); }
  /**
   * Fetch a page the way a laptop of the crew does it: { status, body, … }. status 0: no answer, and why. localhost is the server itself, so there is no wall in between.
   * It is asked on a copy, because the programs write down every visitor.
   */
  page(url, from = LAPTOP) {
    const sys = this.spare ??= this.sys.clone(), u = split(url), ip = u && lookup(sys, u.host), m = ip && !/^127\./.test(ip) ? machineAt(sys, ip) : null, none = why => ({ status: 0, body: "", why });
    if (m && !passes(m, { dir: "Inbound", proto: "TCP", port: u.port, from })) return none("timeout"); const r = http(sys, { url, from }); return r.err ? none(r.why ?? r.err) : r;
  }
  /** The same questions about another machine. */
  on(host) { const sys = this.sys.on(host); return sys && new Probe(sys, this.rec, this.base?.on[low(host)] ?? null); }
  /** Was the machine restarted since the step began? */
  get booted() { return (this.s.boot ?? 0) > (this.base?.boot ?? Infinity); }

  /** Try lines on a copy of the machine, with everything this window knows. The real one does not notice. With { fresh: true } in front: in a new window. */
  async try(...feed) {
    const fresh = !!feed[0]?.fresh && !!feed.shift(); let b = null, r = null; try { b = await sit(this.sys, fresh ? null : keep(this.sh), this.cols); r = await b.run(...feed); } catch { /* nobody can sit down there any more */ }
    const rec = r ?? { ...NOTHING, ok: false }, sys = b?.sys ?? this.sys; return { ...rec, sys, probe: new Probe(sys, rec, this.base) };
  }
}
