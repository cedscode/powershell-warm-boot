/**
 * `edit`, the small editor of Windows. notepad opens it too. It has no modes: what you type is what you get.
 * The same shape as the nano of Cold Boot: key(name), paste(text), view(rows, cols), text, and exit, which is null while it is open.
 */
const TAB = 4, GAP = /[\s;:,.[\]{}()/\\|!?^&*\-=+'"]/, before = (a, b) => a.r < b.r || (a.r === b.r && a.c < b.c), pad = s => /^[ \t]*/.exec(s)[0];
const wordLeft = (t, i) => { while (i > 0 && GAP.test(t[i - 1])) i--; while (i > 0 && !GAP.test(t[i - 1])) i--; return i; };
const wordRight = (t, i) => { while (i < t.length && !GAP.test(t[i])) i++; while (i < t.length && GAP.test(t[i])) i++; return i; };
/** A line with its tabs as spaces, and the column of every letter (and of the end). */
export function screenLine(s) { let out = ""; const at = []; for (const ch of s) { for (let k = 0; k < ch.length; k++) at.push(out.length + k); out += ch === "\t" ? " ".repeat(TAB - out.length % TAB) : ch; } at.push(out.length); return { out, at }; }

export class Editor {
  /** save(text, { path }) -> an error text, or null. copy(text) and clip() reach the clipboard that the terminal has. */
  constructor({ path = "", text = "", isNew = false, title = "", save = () => null, copy = null, clip = null, note = "" } = {}) {
    this.path = path; this.title = title; this.isNew = isNew; this.save = save; this.oncopy = copy; this.onclip = clip; this.eol = /\r\n/.test(text) ? "\r\n" : "\n"; this.L = text.replace(/\r\n?/g, "\n").split("\n");
    this.r = this.c = this.top = this.left = 0; this.want = null; this.sel = null; this.past = []; this.future = []; this.group = null; this.held = ""; this.seek = null; this.ask = null; this.exit = null; this.bad = false; this.msg = note || (isNew && path ? "New file" : ""); this.saved = this.text;
  }
  get text() { return this.L.join(this.eol); }
  get line() { return this.L[this.r]; }
  get dirty() { return this.text !== this.saved; }
  /** Where the selection starts and ends, or null. */
  get range() { const a = this.sel, b = { r: this.r, c: this.c }; if (!a || (a.r === b.r && a.c === b.c)) return null; return before(a, b) ? [a, b] : [b, a]; }
  get chosen() { const R = this.range; if (!R) return ""; const [a, b] = R; return a.r === b.r ? this.L[a.r].slice(a.c, b.c) : [this.L[a.r].slice(a.c), ...this.L.slice(a.r + 1, b.r), this.L[b.r].slice(0, b.c)].join("\n"); }

  /* ---------- changes ---------- */
  shot() { return { L: this.L.slice(), r: this.r, c: this.c }; }
  /** Remember the text before a change. Letters typed one after the other are one change. */
  mark(kind = null) { if (!kind || kind !== this.group || !this.past.length) { this.past.push(this.shot()); if (this.past.length > 400) this.past.shift(); } this.group = kind; this.future = []; }
  back(from, to) { const x = this[from].pop(); if (!x) { this.msg = from === "past" ? "Nothing left to undo" : "Nothing left to redo"; return; } this[to].push(this.shot()); Object.assign(this, x, { sel: null, group: null }); }
  /** Take away what lies between two places. */
  cut(a, b) { this.L.splice(a.r, b.r - a.r + 1, this.L[a.r].slice(0, a.c) + this.L[b.r].slice(b.c)); this.r = a.r; this.c = a.c; this.sel = null; }
  put(t) { const R = this.range; if (R) this.cut(...R); const P = t.split("\n"), s = this.line, h = s.slice(0, this.c), e = s.slice(this.c), last = P.length - 1; this.L.splice(this.r, 1, ...P.map((x, i) => (i ? "" : h) + x + (i === last ? e : ""))); this.r += last; this.c = (last ? 0 : h.length) + P[last].length; this.sel = null; }
  /** Move whole lines in or out by one step. */
  shift(d) {
    const R = this.range, a = R ? R[0].r : this.r, b = R ? (R[1].c === 0 && R[1].r > R[0].r ? R[1].r - 1 : R[1].r) : this.r, move = p => { if (!p || p.r < a || p.r > b) return; p.c = Math.max(0, p.c + D[p.r - a]); }, D = []; if (d < 0 && !this.L.slice(a, b + 1).some(l => /^[ \t]/.test(l))) return; this.mark();
    for (let r = a; r <= b; r++) { const l = this.L[r], n = d > 0 ? (l.trim() || a === b ? " ".repeat(TAB) + l : l) : l.replace(/^(?: {1,4}|\t)/, ""); D.push(n.length - l.length); this.L[r] = n; } const at = { r: this.r, c: this.c }; if (this.sel) { this.sel = { ...this.sel }; move(this.sel); } move(at); this.c = at.c;
  }
  copy() { const t = this.chosen; if (!t) return false; this.held = t; this.oncopy?.(t); return true; }
  paste(t) { t = String(t ?? "").replace(/\r\n?/g, "\n"); if (!t || this.exit !== null) return; if (this.ask?.k === "name") { this.ask.text += t.split("\n")[0]; return; } if (this.ask) return; if (this.seek) { this.look(this.seek.q + t.split("\n")[0]); return; } this.msg = ""; this.mark(); this.put(t); this.want = null; }

  /* ---------- save and leave ---------- */
  write(quit = false) {
    if (!this.path) { this.ask = { k: "name", text: "", quit }; return; } const e = this.save(this.text, { path: this.path }); this.bad = !!e; if (e) { this.msg = String(e).trim(); return; }
    this.saved = this.text; this.isNew = false; this.group = null; this.msg = `Saved ${this.path.split(/[\\/]/).pop()}`; if (quit) this.exit = 0;
  }
  leave() { if (this.dirty) this.ask = { k: "quit", at: 0 }; else this.exit = 0; }
  /** The question that is open takes the keys. */
  answer(k) {
    const a = this.ask, B = 3; if (k === "Escape" || k === "Ctrl+c") { this.ask = null; return; }
    if (a.k === "name") { if (k === "Enter") { const p = a.text.trim(); if (!p) return; this.ask = null; this.path = p; this.write(a.quit); if (this.bad) this.path = ""; } else if (k === "Backspace") a.text = a.text.slice(0, -1); else if (k === "Ctrl+v") this.paste(this.onclip?.() || this.held); else if ([...k].length === 1) a.text += k; return; }
    const pick = n => { this.ask = null; if (n === 0) this.write(true); else if (n === 1) this.exit = 0; };
    if (k === "ArrowRight" || k === "Tab" || k === "ArrowDown") a.at = (a.at + 1) % B; else if (k === "ArrowLeft" || k === "Shift+Tab" || k === "ArrowUp") a.at = (a.at + B - 1) % B; else if (k === "Enter" || k === " ") pick(a.at); else if (/^[sy]$/i.test(k) || k === "Ctrl+s") pick(0); else if (/^[nd]$/i.test(k)) pick(1); else if (/^c$/i.test(k)) pick(2);
  }

  /* ---------- find ---------- */
  /** All places of the word that is looked for, as [row, column]. */
  hits() { const q = this.seek?.q.toLowerCase(); if (!q) return []; const out = []; this.L.forEach((l, r) => { const low = l.toLowerCase(); for (let c = low.indexOf(q); c >= 0; c = low.indexOf(q, c + q.length)) out.push([r, c]); }); return out; }
  look(q) { const s = this.seek; s.q = q; const H = this.hits(), n = H.findIndex(([r, c]) => r > s.from.r || (r === s.from.r && c >= s.from.c)); this.show(H, n < 0 ? 0 : n); }
  show(H, n) { const s = this.seek, x = H[n]; s.n = H.length; s.at = n; if (!x) { this.sel = null; return; } this.r = x[0]; this.c = x[1] + s.q.length; this.sel = { r: x[0], c: x[1] }; }
  next(d) { const H = this.hits(); if (H.length) this.show(H, (this.seek.at + d + H.length) % H.length); }
  seekKey(k) {
    const s = this.seek; if (k === "Escape" || k === "Ctrl+c") { this.seek = null; return; } if (k === "Enter" || k === "Ctrl+f" || k === "ArrowDown") return this.next(1); if (k === "Shift+Enter" || k === "ArrowUp") return this.next(-1);
    if (k === "Backspace") return this.look(s.q.slice(0, -1)); if (k === "Ctrl+v") return this.paste(this.onclip?.() || this.held); if ([...k].length === 1) return this.look(s.q + k); this.seek = null; this.key(k);
  }

  /* ---------- keys ---------- */
  /** Put the cursor somewhere. sel: and select on the way. */
  go(r, c, sel = false, want = null) { if (sel) this.sel ??= { r: this.r, c: this.c }; else this.sel = null; this.r = Math.max(0, Math.min(this.L.length - 1, r)); this.c = Math.max(0, Math.min(this.line.length, c)); this.want = want; this.group = null; }
  /** A click on row and column of the visible text. */
  click(row, col, sel = false) { if (this.ask) return; this.msg = ""; const r = Math.max(0, Math.min(this.L.length - 1, this.top + row)), { at } = screenLine(this.L[r]); let c = 0; while (c < at.length - 1 && at[c + 1] <= this.left + col) c++; this.go(r, c, sel); }
  scroll(d) { this.top = Math.max(0, Math.min(Math.max(0, this.L.length - 1), this.top + d)); this.free = true; }
  key(k) {
    if (this.exit !== null) return; if (this.ask) return this.answer(k); this.free = false; if (k === "Ctrl+s") { this.msg = ""; this.write(); return; } if (k === "Ctrl+q" || k === "Alt+F4") { this.msg = ""; this.leave(); return; } if (this.seek) return this.seekKey(k); this.msg = ""; this.bad = false;
    const s = this.line, H = Math.max(1, (this.high ?? 20) - 1), sel = /Shift\+/.test(k), m = /(?:Arrow\w+|Home|End|PageUp|PageDown)$/.test(k) ? k.replace("Shift+", "") : k;
    const updown = d => { const x = this.want ?? screenLine(s).at[this.c], r = this.r + d; if (r < 0) return this.go(0, 0, sel, x); if (r >= this.L.length) return this.go(this.L.length - 1, Infinity, sel, x); const { at } = screenLine(this.L[r]); let c = at.findIndex(v => v >= x); if (c < 0) c = at.length - 1; this.go(r, c, sel, x); };
    const erase = (a, b) => { const R = this.range; if (R) { this.mark(); this.cut(...R); } else if (a.r !== b.r || a.c !== b.c) { this.mark(a.r === b.r && Math.abs(a.c - b.c) === 1 ? "erase" : null); this.cut(a, b); } this.want = null; }, here = { r: this.r, c: this.c };
    switch (m) {
      case "Ctrl+z": return this.back("past", "future"); case "Ctrl+y": case "Ctrl+Shift+z": return this.back("future", "past");
      case "Ctrl+a": this.sel = { r: 0, c: 0 }; this.r = this.L.length - 1; this.c = this.line.length; this.want = null; return;
      case "Ctrl+c": if (!this.copy()) this.msg = "Nothing is selected. Hold Shift and use the arrow keys."; return; case "Ctrl+x": if (this.copy()) { this.mark(); this.cut(...this.range); } return;
      case "Ctrl+v": case "Shift+Insert": return this.paste(this.onclip?.() || this.held);
      case "Ctrl+f": { const q = this.chosen; this.seek = { q: "", n: 0, at: 0, from: this.range?.[0] ?? here }; if (q && !q.includes("\n")) this.look(q); return; }
      case "ArrowLeft": { const R = this.range; if (R && !sel) return this.go(R[0].r, R[0].c); return this.c ? this.go(this.r, this.c - 1, sel) : this.r ? this.go(this.r - 1, Infinity, sel) : this.go(0, 0, sel); }
      case "ArrowRight": { const R = this.range; if (R && !sel) return this.go(R[1].r, R[1].c); return this.c < s.length ? this.go(this.r, this.c + 1, sel) : this.r + 1 < this.L.length ? this.go(this.r + 1, 0, sel) : this.go(this.r, this.c, sel); }
      case "Ctrl+ArrowLeft": return this.c ? this.go(this.r, wordLeft(s, this.c), sel) : this.r ? this.go(this.r - 1, Infinity, sel) : undefined; case "Ctrl+ArrowRight": return this.c < s.length ? this.go(this.r, wordRight(s, this.c), sel) : this.r + 1 < this.L.length ? this.go(this.r + 1, 0, sel) : undefined;
      case "ArrowUp": return updown(-1); case "ArrowDown": return updown(1); case "PageUp": this.top = Math.max(0, this.top - H); return updown(-H); case "PageDown": return updown(H);
      case "Home": return this.go(this.r, 0, sel); case "End": return this.go(this.r, Infinity, sel); case "Ctrl+Home": return this.go(0, 0, sel); case "Ctrl+End": return this.go(this.L.length - 1, Infinity, sel);
      case "Enter": case "Shift+Enter": { this.mark(); const R = this.range; if (R) this.cut(...R); this.put(`\n${pad(this.line).slice(0, this.c)}`); this.want = null; return; }
      case "Tab": if (this.range && this.range[0].r !== this.range[1].r) return this.shift(1); this.mark(); this.put(" ".repeat(TAB)); this.want = null; return; case "Shift+Tab": return this.shift(-1);
      case "Backspace": case "Ctrl+h": { const n = this.c && !s.slice(0, this.c).trim() && s[this.c - 1] === " " ? Math.min((this.c - 1) % TAB + 1, / *$/.exec(s.slice(0, this.c))[0].length) : 1; return erase(this.c ? { r: this.r, c: this.c - n } : this.r ? { r: this.r - 1, c: this.L[this.r - 1].length } : here, here); }
      case "Delete": return erase(here, this.c < s.length ? { r: this.r, c: this.c + 1 } : this.r + 1 < this.L.length ? { r: this.r + 1, c: 0 } : here);
      case "Ctrl+Backspace": return erase({ r: this.r, c: wordLeft(s, this.c) }, here); case "Ctrl+Delete": return erase(here, { r: this.r, c: wordRight(s, this.c) }); case "Escape": this.sel = null; return;
    }
    if ([...k].length === 1) { this.mark(this.range || k === " " ? null : "type"); if (k === " ") this.group = "type"; this.put(k); this.want = null; }
  }

  /* ---------- what the page draws ---------- */
  /**
   * rows: the space there is, with the title on top and two lines at the bottom. Every row: n (which line of the file, null below its end), no (the number in front),
   * text, and hl: [from, to, class] for the selection and for what was found. left: how many letters are out of sight on the left side.
   */
  view(rows, cols) {
    const H = Math.max(1, rows - 3), g = Math.max(4, String(this.L.length).length + 2), W = Math.max(10, cols - g), S = screenLine(this.line), x = S.at[this.c]; this.high = H;
    if (!this.free) { if (this.r < this.top) this.top = this.r; if (this.r >= this.top + H) this.top = this.r - H + 1; } this.top = Math.max(0, Math.min(this.top, this.L.length - 1)); if (x < this.left) this.left = Math.max(0, x - 8); if (x > this.left + W - 2) this.left = x - W + 8; if (S.out.length < W - 1 && x < W - 1) this.left = 0;
    const R = this.range, q = this.seek?.q ?? "", hits = q ? this.hits() : [], out = [];
    for (let n = this.top; n < this.top + H; n++) {
      if (n >= this.L.length) { out.push({ n: null, no: "", text: "", hl: [] }); continue; } const { out: t, at } = n === this.r ? S : screenLine(this.L[n]), hl = [], put = (a, b, c) => { a = Math.max(0, a - this.left); b = Math.min(W, b - this.left); if (b > a) hl.push([a, b, c]); };
      for (const [r, c] of hits) if (r === n) put(at[c], at[c + q.length], "find"); if (R && n >= R[0].r && n <= R[1].r) put(n === R[0].r ? at[R[0].c] : 0, n === R[1].r ? at[R[1].c] : t.length + 1, "sel"); out.push({ n, no: String(n + 1), text: t.slice(this.left, this.left + W), hl });
    }
    const s = this.seek, a = this.ask, row = this.r - this.top;
    return {
      title: this.title || this.path || "Untitled", path: this.path, dirty: this.dirty, isNew: this.isNew, rows: out, gutter: g, left: this.left, width: W, cursor: row >= 0 && row < H ? { row, col: x - this.left } : null, place: `Ln ${this.r + 1}, Col ${x + 1}`, bad: this.bad, msg: this.msg,
      find: s && { q: s.q, n: s.n, at: s.n ? s.at + 1 : 0 }, ask: a && (a.k === "name" ? { k: "name", text: a.text, say: "Save as" } : { k: "quit", at: a.at, say: `Save the changes in ${this.path.split(/[\\/]/).pop() || "this file"}?`, buttons: [["Save", "S"], ["Don't save", "N"], ["Cancel", "Esc"]] }),
      keys: a ? a.k === "name" ? [["Enter", "Save"], ["Esc", "Cancel"]] : [["S", "Save"], ["N", "Don't save"], ["Esc", "Cancel"]] : s ? [["Enter", "Next"], ["Shift+Enter", "Previous"], ["Esc", "Close"]] : [["Ctrl+S", "Save"], ["Ctrl+Q", "Quit"], ["Ctrl+F", "Find"], ["Ctrl+Z", "Undo"], ["Shift+arrows", "Select"], ["Ctrl+C", "Copy"], ["Ctrl+V", "Paste"]]
    };
  }
}
