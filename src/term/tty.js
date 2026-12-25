/**
 * The terminal behind the glass. It keeps the text on the screen, edits the command line the way PSReadLine does on Windows,
 * and runs what wants the keys for itself: the editor, "-- More --", and pictures that change. It knows nothing about React.
 *
 * The simulator calls it as `io`: write, readCommand, readLine, sleep, page, live, edit, progress, clear, effect.
 * The page calls key(name) and paste(text), draws look(), grid(), meters() and screen, and draws again when `v` changes.
 */
import { complete } from "../sim/core/complete.js";
import { parse, Incomplete } from "../sim/core/parse.js";
import { Editor } from "../sim/edit.js";
import { ansi, lines, overlay, untab, width } from "./ansi.js";
import { colour } from "./color.js";

const MAX = 2400, never = () => new Promise(() => {}), raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : null;
/** What PSReadLine does not count as part of a word. That is why Ctrl+Left stops in the middle of Get-ChildItem. */
const GAP = /[\s;:,.[\]{}()/\\|!?^&*\-=+'"\u2013\u2014\u2015]/;
const wordLeft = (t, i) => { while (i > 0 && GAP.test(t[i - 1])) i--; while (i > 0 && !GAP.test(t[i - 1])) i--; return i; };
const wordNext = (t, i) => { while (i < t.length && !GAP.test(t[i])) i++; while (i < t.length && GAP.test(t[i])) i++; return i; };
const wordEnd = (t, i) => { while (i < t.length && GAP.test(t[i])) i++; while (i < t.length && !GAP.test(t[i])) i++; return i; };
/** The last word of a command, with its quotes: what Alt+. brings. */
const lastWord = line => { const L = line.match(/(?:"(?:[^"`]|`[\s\S]|"")*"|'(?:[^']|'')*'|[^\s"'|;])+/g) ?? [], w = L.at(-1) ?? "", open = s => (s.match(/[({]/g) ?? []).length - (s.match(/[)}]/g) ?? []).length; let t = w; while (/[)}]$/.test(t) && open(t) < 0) t = t.slice(0, -1); return t; };
/** null: a complete command. "more": something is still open. "bad": it can never become right. */
export function state(text) { if (/(?:^|\s)`$/.test(text)) return "more"; try { parse(text); return null; } catch (e) { return e instanceof Incomplete ? "more" : "bad"; } }
/** The last piece of a path, without quotes: what a menu shows of it. */
const tail = t => { const x = t.replace(/^(?:& )?["']|["']$/g, ""); return x.split("\\").pop() || x; };
let ids = 0;

/** One line of Write-Progress as PowerShell 7 draws it: Activity [Status      12s]. The bright part of the box is what is done. */
export function meter({ activity = "", status = "", percent = -1, secs = -1 }, cols, indent = 0) {
  const max = Math.min(120, cols), act = activity.length > max / 2 ? `${activity.slice(0, Math.floor(max / 2))}\u2026` : activity, left = secs >= 0 ? `${Math.round(secs)}s` : "", w = Math.max(4, max - act.length - indent - 4), room = Math.max(0, w - left.length - 1), said = status.length > room ? `${status.slice(0, Math.max(0, room - 1))}\u2026` : status;
  const box = (said.padEnd(room) + left).slice(0, w - 1), n = percent >= 0 && percent < 100 ? Math.min(box.length, Math.floor(percent * w / 100)) : box.length;
  return [{ t: `${" ".repeat(indent)}${act} [`, c: "f3 bold" }, { t: box.slice(0, n), c: "g11 bold rev" }, { t: box.slice(n), c: "f3 bold" }, { t: "]", c: "f3 bold" }].filter(p => p.t);
}

export class Tty {
  /**
   * hooks: effect(name, data) may return a promise; sound(name); typed() on every key at a prompt; copy(text) for the clipboard; bug(error).
   * predict: show the rest of an older command in grey. Turn it off (tty.predict = false) when a command is asked from memory.
   * ask: what can stand here? (sh, text, pos) -> { options, from, to }, see sim/core/complete.js.
   */
  constructor({ cols = 100, rows = 30, pace = 1, predict = true, hooks = {}, ask = complete } = {}) {
    Object.assign(this, { cols, rows, pace, predict, hooks, ask, lines: [], tail: [], style: {}, input: null, screen: null, busy: null, ahead: [], bars: new Map(), block: "", clip: "", title: "", sh: null, intr: false, dead: false, v: 0 }); this.subs = new Set();
    this.subscribe = f => { this.subs.add(f); return () => this.subs.delete(f); };
  }
  /** Tell the page to draw again, once per frame at most. */
  touch() {
    if (this.due || this.dead) return; this.due = true; const go = () => { if (!this.due) return; this.due = false; this.v++; for (const f of this.subs) f(); };
    if (raf) { raf(go); setTimeout(go, 50); } else setTimeout(go, 0);
  }
  /** Close the terminal. Anything still waiting is dropped. */
  stop() { this.dead = true; this.busy?.clear?.(); this.screen?.clear?.(); this.input = this.busy = this.screen = null; this.bars.clear(); this.subs.clear(); }
  bell() { this.hooks.sound?.("bell"); return true; }
  copy(text) { this.clip = text; this.hooks.copy?.(text); }

  /* ---------- output ---------- */
  push(parts, kind = "") { this.lines.push({ id: ++ids, parts, kind }); if (this.lines.length > MAX) this.lines.splice(0, this.lines.length - MAX); }
  write(text) {
    if (this.dead || !text) return; let s = String(text).replace(/\r\n/g, "\n"); if (s.includes("\x07")) { this.hooks.sound?.("bell"); s = s.replace(/(\x1b\][^\x07\x1b]*\x07)|\x07/g, "$1"); }
    const wipe = s.lastIndexOf("\x1b[2J"); if (wipe >= 0) { this.clear(); s = s.slice(wipe + 4); }
    s.split("\n").forEach((l, i) => { if (i) { this.push(this.tail); this.tail = []; } const cr = l.lastIndexOf("\r"); if (cr >= 0 && cr < l.length - 1) { this.tail = []; l = l.slice(cr + 1); } l = l.replace(/\r/g, "").replace(/[^\n]\x08/g, ""); if (l) for (const p of ansi(l, this.style)) this.tail.push({ ...p, t: untab(p.t, width(this.tail)) }); });
    this.touch(); return true;
  }
  /** A line that is not from the machine: Buck, or the game. */
  note(text, kind = "note") { if (this.dead) return; if (this.tail.length) { this.push(this.tail); this.tail = []; } this.push([{ t: text, c: "" }], kind); this.touch(); }
  clear() { this.lines = []; this.tail = []; this.style = {}; this.touch(); }
  async effect(name, data) { if (this.dead) return never(); return this.hooks.effect?.(name, data); }
  /** Write-Progress: { id, parent, activity, status, percent, secs, op, done }. done takes this bar away, null takes all of them. */
  progress(p) {
    if (this.dead) return; const drop = id => { this.bars.delete(id); for (const [k, b] of this.bars) if (b.parent === id) drop(k); };
    if (!p) this.bars.clear(); else if (p.done) drop(p.id ?? 0); else this.bars.set(p.id ?? 0, { ...p, parent: p.parent ?? -1 }); this.touch();
  }
  /** The bars as lines of parts. A bar that belongs to another one stands below it, two letters further in. */
  meters() { const L = [...this.bars], out = [], put = ([id, b], n) => { out.push(meter(b, this.cols, n)); for (const x of L) if (x[1].parent === id && x[0] !== id) put(x, n + 2); }; for (const x of L) if (!this.bars.has(x[1].parent)) put(x, 0); return out; }

  /* ---------- input ---------- */
  readCommand(prompt, sh, cont = false) { this.sh = sh; return this.open({ kind: "command", prompt, sh, cont, history: sh?.con?.history ?? [], before: cont ? this.block : "" }); }
  readLine(prompt = "", { hidden = false } = {}) { return this.open({ kind: "line", prompt, hidden, history: [], before: "" }); }
  open(o) {
    if (this.dead) return never(); this.intr = false; this.bars.clear();
    return new Promise(resolve => {
      const cut = o.prompt.lastIndexOf("\n"); if (cut >= 0) this.write(o.prompt.slice(0, cut + 1)); const head = [...this.tail, ...ansi(o.prompt.slice(cut + 1)).map(p => ({ ...p, c: `${p.c} ${o.kind === "command" ? "ps" : ""}`.trim() }))]; this.tail = [];
      this.input = { ...o, head, text: "", pos: 0, sel: null, past: [], future: [], at: null, walk: false, stash: null, search: null, tab: null, menu: null, seek: null, dot: null, resolve }; this.touch(); for (const k of this.ahead.splice(0)) k.paste ? this.paste(k.paste) : this.key(k);
    });
  }
  /** The text of the line in colour, row by row, with the prompt or >> in front. */
  typed(i) { const T = i.hidden ? [[{ t: "*".repeat(i.text.length), c: "" }]] : i.kind === "command" ? lines(colour(i.before + i.text)).slice(i.before.split("\n").length - 1) : [[{ t: i.text, c: "" }]]; return T.map((r, n) => [...(n ? [{ t: ">> ", c: "ps" }] : i.head), ...r].filter(p => p.t)); }
  /** Leave the prompt. The line stays on the screen the way it was typed. */
  finish(value, { mark = "", hold = false } = {}) {
    const i = this.input, R = this.typed(i), kind = i.kind === "command" ? "cmd" : ""; this.input = null; if (mark) R.at(-1).push({ t: mark, c: "int" }); this.block = typeof value === "string" ? `${i.before}${value}\n` : ""; if (hold) this.tail = R.pop(); for (const r of R) this.push(r, kind); this.touch(); i.resolve(value);
  }
  paste(t) {
    if (this.dead || !t) return; t = t.replace(/\r\n?/g, "\n"); const S = this.screen; if (S) { if (S.ed) { S.ed.paste(t); this.touch(); } return; }
    if (!this.input) { this.ahead.push({ paste: t }); return; } const i = this.input; if (i.search) i.search = null; i.menu = i.tab = i.seek = i.dot = null; this.put(i.kind === "command" ? t.replace(/\n+$/, "").replace(/\t/g, "    ") : t.split("\n")[0]); i.cont = !!i.before || i.text.includes("\n"); this.touch();
  }

  /* ---------- changing the line ---------- */
  /** What is selected, as [from, to]. */
  range() { const { sel, pos } = this.input; return sel === null ? [pos, pos] : [Math.min(sel, pos), Math.max(sel, pos)]; }
  /** Remember the line as it is now, for Ctrl+Z. */
  keep() { const i = this.input; i.past.push({ text: i.text, pos: i.pos }); if (i.past.length > 500) i.past.shift(); i.future = []; }
  set(text, pos = text.length) { const i = this.input; if (text !== i.text) this.keep(); i.text = text; i.pos = pos; i.sel = null; return true; }
  put(t) { const [a, b] = this.range(), x = this.input.text; return this.set(x.slice(0, a) + t + x.slice(b), a + t.length); }
  /** Another line takes the place of this one. Escape empties it. */
  load(text, pos = text.length) { Object.assign(this.input, { text, pos, sel: null, past: text ? [{ text: "", pos: 0 }] : [], future: [] }); return true; }
  step(from, to) { const i = this.input, x = i[from].pop(); if (!x) return this.bell(); i[to].push({ text: i.text, pos: i.pos }); i.text = x.text; i.pos = x.pos; i.sel = null; return true; }
  /** The rest of the newest older command that starts like this one. */
  get guess() {
    const i = this.input, t = i?.text; if (!this.predict || !t || i.kind !== "command" || i.cont || i.search || i.menu || t.includes("\n")) return ""; const low = t.toLowerCase();
    for (let n = i.history.length - 1; n >= 0; n--) { const h = i.history[n]; if (h.length > t.length && h.toLowerCase().startsWith(low) && !h.includes("\n")) return h.slice(t.length); } return "";
  }

  /* ---------- keys ---------- */
  /** One key press, by name: "a", "Enter", "Ctrl+c", "Shift+Tab", "ArrowUp". Returns true when it was used. */
  key(k) {
    if (this.dead) return false; if (this.screen) { this.screen.key(k); this.touch(); return true; }
    if (!this.input) { if (k === "Ctrl+c") { this.ahead = []; if (this.busy) this.busy.end("INT"); else this.intr = true; } else if (k !== "Ctrl+z" && this.ahead.length < 400) this.ahead.push(k); return true; }
    const i = this.input, used = i.search ? this.searchKey(k) : i.menu ? this.menuKey(k) : this.edit1(k); i.cont = !!i.before || i.text.includes("\n"); this.touch(); return used;
  }
  edit1(k) {
    const i = this.input, t = i.text, end = t.length, cmd = i.kind === "command", sel = /Shift\+(?:Arrow(?:Left|Right)|Home|End)$/.test(k);
    const go = p => { i.sel = sel ? i.sel ?? i.pos : null; i.pos = p; if (i.sel === p) i.sel = null; return true; }, del = (a, b) => { if (i.sel !== null) [a, b] = this.range(); if (a < 0 || a >= b) return this.bell(); this.hooks.typed?.(); return this.set(t.slice(0, a) + t.slice(b), a); };
    if (!/Tab$/.test(k)) i.tab = null; if (!/F8$/.test(k)) i.seek = null; if (k !== "Alt+.") i.dot = null; const walk = i.walk; i.walk = false;
    switch (sel ? k.replace("Shift+", "") : k) {
      case "Enter": if (cmd && state(i.before + t) === "more") { i.sel = null; return this.put("\n"); } this.hooks.sound?.("enter"); this.finish(t); return true;
      case "Shift+Enter": return cmd ? this.put("\n") : true;
      case "Escape": while (i.past.length) this.step("past", "future"); if (i.text) this.load(""); i.at = null; return true;
      case "Ctrl+c": if (i.sel !== null) { this.copy(t.slice(...this.range())); i.sel = null; } else this.finish(false, cmd ? { mark: "^C" } : {}); return true;
      case "Ctrl+x": if (i.sel === null) return this.bell(); this.copy(t.slice(...this.range())); return del();
      case "Ctrl+v": case "Shift+Insert": this.paste(this.clip); return true;
      case "Ctrl+z": return this.step("past", "future"); case "Ctrl+y": case "Ctrl+Shift+z": return this.step("future", "past");
      case "Ctrl+a": if (!end) return true; i.sel = 0; i.pos = end; return true;
      case "ArrowLeft": return go(Math.max(0, i.pos - 1)); case "ArrowRight": return i.pos === end && !sel ? this.accept() : go(Math.min(end, i.pos + 1));
      case "Ctrl+ArrowLeft": return go(wordLeft(t, i.pos)); case "Ctrl+ArrowRight": return go(wordNext(t, i.pos));
      case "Home": { const a = i.pos ? t.lastIndexOf("\n", i.pos - 1) + 1 : 0; return go(i.pos === a ? 0 : a); }
      case "End": { if (i.pos === end && !sel) return this.accept(); const b = t.indexOf("\n", i.pos); return go(b < 0 || b === i.pos ? end : b); }
      case "Backspace": case "Ctrl+h": return del(i.pos - 1, i.pos); case "Delete": return del(i.pos, Math.min(end, i.pos + 1));
      case "Ctrl+Backspace": case "Ctrl+w": return del(wordLeft(t, i.pos), i.pos); case "Ctrl+Delete": case "Alt+d": return del(i.pos, wordEnd(t, i.pos));
      case "Ctrl+Home": i.sel = null; return del(0, i.pos); case "Ctrl+End": i.sel = null; return del(i.pos, end);
      case "Ctrl+l": this.lines = []; return true;
    }
    if (cmd) switch (k) {
      case "ArrowUp": case "ArrowDown": { const d = k === "ArrowUp" ? -1 : 1; if (!walk && t.includes("\n") && this.hop(d)) return true; return this.recall(d); }
      case "F8": case "Shift+F8": return this.seek(k === "F8" ? -1 : 1);
      case "Ctrl+r": case "Ctrl+s": i.sel = i.at = null; this.park(); i.search = { q: "", dir: k === "Ctrl+r" ? -1 : 1, at: k === "Ctrl+r" ? i.history.length : -1, bad: false }; return true;
      case "Tab": return this.cycle(1); case "Shift+Tab": return this.cycle(-1); case "Ctrl+Space": return this.openMenu();
      case "Alt+.": {
        const H = i.history, d = i.dot ?? { n: H.length, len: 0 }; let n = d.n - 1, w = ""; while (n >= 0 && !(w = lastWord(H[n]))) n--; if (!w) return this.bell(); if (!i.dot) this.keep();
        i.text = t.slice(0, i.pos - d.len) + w + t.slice(i.pos); i.pos += w.length - d.len; i.sel = null; i.dot = { n, len: w.length }; return true;
      }
    }
    if ([...k].length === 1) { this.put(k); this.hooks.typed?.(); return true; } return false;
  }
  accept() { const g = this.guess; this.input.sel = null; return g ? this.set(this.input.text + g) : true; }
  /** Up and down between the lines of one command. False on the first and on the last one. */
  hop(d) { const i = this.input, L = i.text.split("\n"), B = i.text.slice(0, i.pos).split("\n"), to = B.length - 1 + d; if (to < 0 || to >= L.length) return false; i.pos = L.slice(0, to).reduce((n, l) => n + l.length + 1, 0) + Math.min(B.at(-1).length, L[to].length); i.sel = null; return true; }
  /** The next command of the history that fits, or -1. A command that was typed more than once counts where it stands last. */
  find(at, d, fits = () => true) { const H = this.input.history; for (let n = at + d; n >= 0 && n < H.length; n += d) if (H.lastIndexOf(H[n]) === n && fits(H[n])) return n; return -1; }
  /** What you were typing waits at the bottom of the history. */
  park() { const i = this.input; if (i.at === null) i.stash = { text: i.text, pos: i.pos, past: i.past, future: i.future }; }
  unpark() { Object.assign(this.input, this.input.stash, { at: null, sel: null }); return true; }
  /** Older and newer commands. */
  recall(d) {
    const i = this.input, H = i.history, at = i.at ?? H.length, n = this.find(at, d); if (n < 0 && (d < 0 || i.at === null)) return this.bell(); this.park();
    if (n < 0) this.unpark(); else { this.load(H[n]); i.at = n; } i.walk = true; return true;
  }
  /** F8: older commands that start with what stands before the cursor. */
  seek(d) {
    const i = this.input, H = i.history; if (!i.seek) { i.at = null; i.seek = { q: i.text.slice(0, i.pos), at: H.length }; } const s = i.seek, low = s.q.toLowerCase(), n = this.find(s.at, d, h => h.toLowerCase().startsWith(low));
    if (n >= 0) { this.park(); s.at = n; this.load(H[n], s.q ? s.q.length : undefined); i.at = n; return true; } if (d < 0 || i.at === null) return this.bell(); s.at = H.length; return this.unpark();
  }
  /** Ctrl+R and Ctrl+S: every letter looks again. The line shows what was found. */
  searchKey(k) {
    const i = this.input, s = i.search, H = i.history, far = s.dir < 0 ? H.length : -1, look = (at, q) => { s.q = q; const low = q.toLowerCase(), n = q ? this.find(Math.max(-1, Math.min(H.length, at)), s.dir, h => h.toLowerCase().includes(low)) : -1; s.bad = !!q && n < 0; if (n >= 0) { s.at = n; i.at = n; this.load(H[n], H[n].toLowerCase().indexOf(low)); } else if (s.bad) this.bell(); return true; };
    if (k === "Ctrl+r" || k === "Ctrl+s") { s.dir = k === "Ctrl+r" ? -1 : 1; return look(s.at, s.q); } if (k === "Ctrl+g") { i.search = null; return this.unpark(); }
    if (k === "Backspace" || k === "Ctrl+h") { if (!s.q) return this.bell(); if (s.q.length === 1) this.unpark(); s.at = far; return look(far, s.q.slice(0, -1)); }
    if ([...k].length === 1) { this.hooks.typed?.(); return look(s.at - s.dir, s.q + k); } i.search = null; if (s.q && !s.bad && k !== "Enter") i.pos += s.q.length; return k === "Escape" ? true : this.edit1(k);
  }

  /* ---------- Tab and the menu ---------- */
  /** What can stand here? null when there is nothing. A choice is a text, or { text, label, kind, hint, back }: the label is what the menu shows, back says how far the cursor steps back, into quotes for example. */
  choices() {
    const i = this.input, n = i.before.length; let r = null; try { r = this.ask(i.sh, i.before + i.text, n + i.pos); } catch (e) { this.hooks.bug?.(e); } if (!r?.options?.length) return null;
    const from = (r.from ?? n + i.pos) - n, to = (r.to ?? n + i.pos) - n, options = r.options.map(o => typeof o === "string" ? { text: o, label: tail(o) } : { ...o, label: o.label ?? tail(o.text) });
    return { options, from, to, stem: r.stem ?? tail(i.text.slice(from, i.pos)), base: { text: i.text, pos: i.pos }, at: 0 };
  }
  place(s) { const i = this.input, o = s.options[s.at], t = s.base.text; i.text = t.slice(0, s.from) + o.text + t.slice(s.to); i.pos = s.from + o.text.length - (o.back ?? 0); i.sel = null; return true; }
  /** Tab puts the next choice on the line, Shift+Tab the one before. */
  cycle(d) {
    const i = this.input; let s = i.tab; if (!s) { s = this.choices(); if (!s) return this.bell(); this.keep(); s.at = d > 0 ? 0 : s.options.length - 1; i.tab = s; } else if (s.options.length < 2) return this.bell(); else s.at = (s.at + d + s.options.length) % s.options.length;
    this.hooks.sound?.("tab"); return this.place(s);
  }
  /** Ctrl+Space shows all choices at once. */
  openMenu() { const i = this.input, s = this.choices(); if (!s) return this.bell(); this.keep(); this.hooks.sound?.("tab"); if (s.options.length > 1) i.menu = { ...s, all: s.options, typed: "", top: 0 }; return this.place(s); }
  menuKey(k) {
    const i = this.input, m = i.menu, n = m.options.length, high = this.grid().high, to = x => { m.at = Math.max(0, Math.min(n - 1, x)); return this.place(m); }, shut = () => { i.menu = null; return true; }, back = () => { const x = i.past.pop(); i.text = x.text; i.pos = x.pos; return shut(); };
    const fit = q => { const L = m.all.filter(o => o.label.toLowerCase().startsWith((m.stem + q).toLowerCase())); if (!L.length) return false; Object.assign(m, { typed: q, options: L, at: 0, top: 0 }); return this.place(m); };
    switch (k) {
      case "Tab": case "Ctrl+Space": return to((m.at + 1) % n); case "Shift+Tab": return to((m.at - 1 + n) % n); case "ArrowDown": return to(m.at + 1); case "ArrowUp": return to(m.at - 1); case "ArrowRight": return to(m.at + high); case "ArrowLeft": return to(m.at - high);
      case "PageDown": return to(m.at - m.at % high + high - 1); case "PageUp": return to(m.at - m.at % high); case "Home": return to(0); case "End": return to(n - 1);
      case "Enter": return shut(); case "Escape": case "Ctrl+g": return back(); case "Backspace": return m.typed ? fit(m.typed.slice(0, -1)) : back();
    }
    if ([...k].length === 1 && k !== " " && fit(m.typed + k)) { this.hooks.typed?.(); return true; } const done = m.options[m.at]; shut(); return k === "\\" && done.kind === "folder" ? true : this.edit1(k);
  }
  /** The menu in columns, read from top to bottom: rows of { label, on, kind }, how many rows a column has, and the hint for the one that is on. */
  grid(room = Math.max(3, Math.min(10, this.rows - 6))) {
    const m = this.input?.menu; if (!m) return null; const n = m.options.length, w = Math.min(this.cols, Math.max(...m.options.map(o => o.label.length)) + 2), across = Math.max(1, Math.floor(this.cols / w)), high = Math.ceil(n / across), row = m.at % high, rows = [];
    m.top = Math.max(0, Math.min(m.top, high - room, row), row - room + 1); for (let r = m.top; r < Math.min(high, m.top + room); r++) { const R = []; for (let c = 0; c < across; c++) { const x = c * high + r, o = m.options[x]; if (o) R.push({ label: o.label.length > w - 1 ? `${o.label.slice(0, w - 2)}\u2026` : o.label, on: x === m.at, kind: o.kind }); } rows.push(R); }
    return { rows, width: w, high, above: m.top, below: Math.max(0, high - m.top - room), at: m.at, n, hint: m.options[m.at].hint ?? "" };
  }

  /* ---------- what the page draws ---------- */
  /** The line that is being typed: rows of parts, with the cursor, the selection and the prediction in them. status: the line below it while Ctrl+R is searching. */
  look() {
    const i = this.input; if (!i) return null; const R = this.typed(i), s = i.search, hw = width(i.head), text = i.text, rows = text.split("\n"), marks = rows.map(() => []); let at = 0;
    const [a, b] = this.range(), hit = s?.q ? text.toLowerCase().indexOf(s.q.toLowerCase()) : -1;
    rows.forEach((l, r) => {
      const w = r ? 3 : hw, put = (x, y, c, tail = 0) => { const from = Math.max(x, at), to = Math.min(y, at + l.length + tail); if (to > from) marks[r].push([w + from - at, w + to - at, c]); };
      if (b > a) put(a, b, "sel", r < rows.length - 1 ? 1 : 0); if (hit >= 0) put(hit, hit + s.q.length, "find"); if (i.pos >= at && i.pos <= at + l.length) marks[r].push([w + i.pos - at, w + i.pos - at + 1, "cur"]); at += l.length + 1;
    });
    const g = this.guess, L = R.length - 1; if (g) R[L] = [...R[L], { t: g, c: "ghost" }]; if (i.kind === "command" && text && !s && state(i.before + text) === "bad") { const h = i.head.findLastIndex(p => p.t.includes(">")); if (h >= 0) { const p = i.head[h], x = p.t.lastIndexOf(">"), from = width(i.head.slice(0, h)) + x; marks[0].push([from, from + 1, "wrong"]); } }
    return { rows: R.map((r, n) => overlay(r, marks[n] ?? [])), status: s ? `${s.bad ? "failed-" : ""}${s.dir < 0 ? "bck" : "fwd"}-i-search: ${s.q}_` : "" };
  }

  /* ---------- waiting ---------- */
  /** Wait, unless Ctrl+C ("INT") comes first. poll runs once a second meanwhile. */
  sleep(ms, { poll } = {}) {
    if (this.dead) return never(); if (this.intr) { this.intr = false; return Promise.resolve("INT"); } if (ms <= 0) return new Promise(r => setTimeout(() => { if (this.dead) return; const x = this.intr; this.intr = false; r(x ? "INT" : undefined); }, 0));
    return new Promise((res, rej) => {
      let t, p, over = false; const job = { ms: ms * this.pace, clear: () => { over = true; clearTimeout(t); clearTimeout(p); }, end: v => { if (over) return; job.clear(); if (this.busy === job) this.busy = null; this.touch(); res(v); } }; this.busy = job; this.touch();
      if (Number.isFinite(ms)) t = setTimeout(() => job.end(undefined), ms * this.pace); const tick = async () => { try { await poll(); } catch (e) { if (!over) { job.clear(); this.busy = null; rej(e); } return; } if (!over) p = setTimeout(tick, 1000); }; if (poll) p = setTimeout(tick, 1000);
    });
  }

  /* ---------- programs that take the keys ---------- */
  show(S) { if (this.dead) return never(); return new Promise(res => { S.close = v => { S.clear?.(); if (this.screen === S) this.screen = null; this.touch(); res(v); }; this.screen = S; this.touch(); for (const k of this.ahead.splice(0)) k.paste ? this.paste(k.paste) : this.key(k); }); }
  /** edit and notepad. { path, text, isNew, title, save(text) -> error or null } */
  edit(o) { const T = this, ed = new Editor({ ...o, copy: t => T.copy(t), clip: () => T.clip }); return this.show({ kind: "edit", ed, title: o.title ?? o.path, key(k) { ed.key(k); if (ed.exit !== null) this.close(ed.exit); } }); }
  /** more, which also shows the pages of help: one window full of text, then it waits. Space goes on, Enter shows one line more, q ends it. What was shown stays. */
  page(text, title = "") {
    if (this.dead) return never(); const T = this, L = String(text).replace(/\r/g, "").replace(/\n$/, "").split("\n"); let n = 0;
    const print = room => { for (let used = 0; n < L.length;) { const h = Math.max(1, Math.ceil(width(ansi(untab(L[n]))) / T.cols)); if (used && used + h > room) break; T.write(`${L[n++]}\n`); used += h; if (used >= room) break; } }, full = () => Math.max(1, T.rows - 1);
    print(full()); if (n >= L.length) return Promise.resolve(0);
    return this.show({ kind: "more", title, get pct() { return Math.round(n / L.length * 100); }, key(k) { if (k === " " || k === "PageDown") print(full()); else if (k === "Enter" || k === "ArrowDown") print(1); else if (/^(?:q|Escape|Ctrl\+c)$/i.test(k)) { this.close(/c$/i.test(k) ? "INT" : 0); return; } else { T.bell(); return; } if (n >= L.length) this.close(0); } });
  }
  /** A picture that changes. render(key) gives the next one, or null to end. */
  async live(render, { title = "", hint = "q quit" } = {}) {
    const first = await render(); if (first === null || this.dead) return; let t, queue = Promise.resolve(), over = false; const T = this;
    const S = { kind: "live", title, hint, text: first, clear() { over = true; clearTimeout(t); }, key(k) { if (/^(?:q|Q|Ctrl\+c|Escape)$/.test(k)) { this.close(0); return; } draw(k); } };
    const draw = k => { queue = queue.then(async () => { if (over) return; const x = await render(k); if (over) return; if (x === null) S.close(0); else { S.text = x; T.touch(); } }).catch(e => { S.close(0); T.hooks.bug?.(e); }); return queue; };
    const loop = () => { t = setTimeout(async () => { await draw(); if (!over) loop(); }, 1000); }; loop(); return this.show(S);
  }
}

/** The name of a key press, or null when the browser should have it. */
export function keyName(e) {
  const k = e.key; if (!k || k === "Dead" || k === "Process" || k === "Unidentified" || e.isComposing || e.metaKey) return null; if (/^(?:Shift|Control|Alt|Meta|AltGraph|CapsLock|NumLock|ScrollLock|ContextMenu|OS)$/.test(k)) return null;
  const gr = e.getModifierState?.("AltGraph"), ctrl = e.ctrlKey && !gr, alt = e.altKey && !gr, shift = e.shiftKey, one = [...k].length === 1, low = k === " " ? "Space" : one ? k.toLowerCase() : k; if (ctrl && alt) return null;
  if (/^F\d+$/.test(k)) return `${ctrl ? "Ctrl+" : ""}${alt ? "Alt+" : ""}${shift ? "Shift+" : ""}${k}`;
  if (ctrl) { if (/^[=+\-0-9]$/.test(k)) return null; if (!shift) return `Ctrl+${low}`; return one ? low === "z" ? "Ctrl+Shift+z" : null : `Ctrl+Shift+${k}`; }
  if (alt) return `Alt+${low}`; return shift && /^(?:Tab|Enter|Arrow\w+|Home|End|Insert|PageUp|PageDown)$/.test(k) ? `Shift+${k}` : k;
}
