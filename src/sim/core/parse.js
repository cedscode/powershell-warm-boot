/**
 * PowerShell text to a tree. There are two ways to read a word: in an expression `a` is a mistake, behind a command it is the text "a".
 * So the parser reads the letters itself and always knows in which of the two it is.
 *
 * Every node has k (its kind), s and e (from where to where in the text).
 */
import { dbl, long, toNum } from "./objects.js";

export class SyntaxErr extends Error { constructor(msg, at = 0, len = 1, id = "UnexpectedToken") { super(msg); this.at = at; this.len = Math.max(1, len); this.id = id; } }
/** Not wrong, only not finished: a quote or a brace is still open. The prompt asks for more with >> */
export class Incomplete extends SyntaxErr {}

const NAME = /^(?:(\w+):(?!:))?([\p{L}\p{N}_?]+)/u, NUMBER = /^(?:0x[0-9a-f]+|(?:\d+(?:\.(?!\.)\d*)?|\.\d+)(?:e[+-]?\d+)?)(?:u?[lsy]|d)?(?:[kmgtp]b)?/i, STOP = /[\s;|&(){},<>]/;
const OPS = /-(?:[ci]?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|split)|join|isnot|is|as|and|or|xor|band|bor|bxor|shl|shr|f)(?![\p{L}\p{N}_-])/iuy;
const LEVEL = { and: 1, or: 1, xor: 1, band: 2, bor: 2, bxor: 2, "+": 4, "-": 4, "*": 5, "/": 5, "%": 5, f: 6, "..": 7 }, level = op => LEVEL[op.toLowerCase()] ?? LEVEL[op.slice(1).toLowerCase()] ?? 3;
const KEY = new Set("if while for foreach do switch function filter try throw return exit break continue trap class enum using data workflow configuration".split(" "));
const NOTHERE = { trap: "`trap`", class: "`class`", enum: "`enum`", using: "`using`", data: "`data`", workflow: "`workflow`", configuration: "`configuration`" };
const ESC = { 0: "\0", a: "\x07", b: "\b", e: "\x1b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v" };
const str = (v, s, e, bare = false) => ({ k: "str", v, bare, s, e });

class Parser {
  constructor(src, toks = null) { this.s = src.replace(/[\u201c\u201d\u201e]/g, '"').replace(/[\u2018\u2019\u201a\u201b]/g, "'").replace(/(^|[\s(])[\u2013\u2014\u2015](?=[A-Za-z])/g, "$1-"); this.i = 0; this.T = toks; }
  get c() { return this.s[this.i]; }
  get end() { return this.i >= this.s.length; }
  tok(type, start, end = this.i) { const t = { type, start, end }; this.T?.push(t); return t; }
  bad(msg, at = this.i, len = 1, id) { throw new SyntaxErr(msg, at, len, id); }
  more(msg, at = Math.max(0, this.s.length - 1), id) { throw new Incomplete(msg, at, 1, id); }
  at(x) { return this.s.startsWith(x, this.i); }
  test(re) { re.lastIndex = this.i; return re.sticky ? re.exec(this.s) : re.exec(this.s.slice(this.i, this.i + 400)); }
  /** Blanks, comments, and a backtick at the end of a line. */
  ws() {
    for (;;) { const c = this.c; if (c === " " || c === "\t" || c === "\u00a0") this.i++; else if (c === "`" && /[\r\n]/.test(this.s[this.i + 1] ?? "")) this.i += this.s[this.i + 1] === "\r" ? 3 : 2; else if (c === "<" && this.s[this.i + 1] === "#") { const a = this.i, j = this.s.indexOf("#>", a + 2); if (j < 0) this.more("The terminator '#>' is missing from the multiline comment.", a, "MissingTerminatorMultiLineComment"); this.i = j + 2; this.tok("comment", a); } else if (c === "#") { const a = this.i, j = this.s.indexOf("\n", a); this.i = j < 0 ? this.s.length : j; this.tok("comment", a); } else return; }
  }
  nl() { for (;;) { this.ws(); if (this.c === "\n" || this.c === "\r") this.i++; else return; } }
  sep() { for (;;) { this.nl(); if (this.c === ";") this.i++; else return; } }
  /** The word here, if it is a keyword of its own. */
  word() { const m = /^[a-z]+(?![\w\-.\\/:])/i.exec(this.s.slice(this.i, this.i + 16)); return m ? m[0].toLowerCase() : null; }
  take(word) { const a = this.i; this.i += word.length; this.tok("keyword", a); }
  need(c, msg, id) { this.nl(); if (this.end) this.more(msg, undefined, id); if (this.c !== c) this.bad(msg, this.i, 1, id); this.i++; }

  /* ---------- statements ---------- */
  /** Statements up to `close`, which stays unread. */
  list(close, open = 0) {
    const L = []; for (;;) {
      this.sep(); if (this.end) { if (close) this.more(close === "}" ? "Missing closing '}' in statement block or type definition." : "Missing closing ')' in expression.", open, close === "}" ? "MissingEndCurlyBrace" : "MissingEndParenthesisInExpression"); return L; }
      if (this.c === close) return L; if (this.c === "}" || this.c === ")") this.bad(`Unexpected token '${this.c}' in expression or statement.`);
      L.push(this.statement()); this.ws(); if (!this.end && !/[\r\n;]/.test(this.c) && this.c !== close) this.strange();
    }
  }
  /** Something that has no business here. */
  strange() { const w = /^(?:[^\s;|(){}]+|.)/.exec(this.s.slice(this.i))[0]; this.bad(`Unexpected token '${w}' in expression or statement.`, this.i, w.length); }
  statement() {
    const a = this.i, L = /^:(\w+)\s+(?=(?:foreach|for|while|do|switch)\b)/i.exec(this.s.slice(a, a + 60)); if (L) this.i += L[0].length; const w = this.word();
    if (w && KEY.has(w) && !(w === "foreach" && !/^foreach\s*(\(|-)/i.test(this.s.slice(this.i, this.i + 40)))) { const n = this.keyword(w, a); n.label = L?.[1]?.toLowerCase() ?? null; n.s = a; n.e = this.i; return n; } return this.pipeline();
  }
  cond(what) { this.nl(); if (this.end) this.more(`Missing '(' after '${what}' in ${what} statement.`, undefined, `MissingOpenParenthesisIn${what[0].toUpperCase()}${what.slice(1)}Statement`); if (this.c !== "(") this.bad(`Missing '(' after '${what}' in ${what} statement.`, this.i, 1, "MissingOpenParenthesisInIfStatement"); const o = this.i++; this.nl(); if (this.c === ")") this.bad(`Missing condition in ${what} statement after '${what} ('.`, this.i, 1, "IfStatementMissingCondition"); const p = this.pipeline(); this.need(")", `Missing closing ')' after expression in '${what}' statement.`, "MissingEndParenthesisAfterStatement"); void o; return p; }
  block(after) { this.nl(); if (this.end) this.more(`Missing statement block after ${after}.`, undefined, "MissingStatementBlock"); if (this.c !== "{") this.bad(`Missing statement block after ${after}.`, this.i, 1, "MissingStatementBlock"); const o = this.i++, L = this.list("}", o); this.i++; return L; }
  keyword(w) {
    if (NOTHERE[w]) this.bad(`${NOTHERE[w]} is real PowerShell, but this server does not have it.`, this.i, w.length, "NotHere"); this.take(w);
    switch (w) {
      case "if": {
        const C = [[this.cond("if"), this.block("if ( condition )")]]; let els = null; for (;;) { const back = this.i, n = this.T?.length; this.nl(); const x = this.word(); if (x === "elseif") { this.take(x); C.push([this.cond("elseif"), this.block("elseif ( condition )")]); } else if (x === "else") { this.take(x); els = this.block("else"); break; } else { this.i = back; if (this.T) this.T.length = n; break; } } return { k: "if", clauses: C, els };
      }
      case "while": return { k: "while", cond: this.cond("while"), body: this.block("while") };
      case "do": { const body = this.block("do"); this.nl(); const x = this.word(); if (this.end) this.more("The Do statement is missing a While or Until keyword.", undefined, "MissingWhileOrUntilInDoWhile"); if (x !== "while" && x !== "until") this.bad("The Do statement is missing a While or Until keyword.", this.i, 1, "MissingWhileOrUntilInDoWhile"); this.take(x); return { k: "do", body, cond: this.cond(x), until: x === "until" }; }
      case "for": { this.need("(", "Missing opening '(' after keyword 'for'.", "MissingOpenParenthesisAfterKeyword"); const part = c => { this.nl(); if (this.c === c) { this.i++; return null; } const p = this.pipeline(); this.nl(); if (this.end) this.more("Missing ')' in for statement."); if (this.c !== c) this.bad(`Missing '${c}' in 'for' statement.`); this.i++; return p; }; return { k: "for", init: part(";"), cond: part(";"), step: part(")"), body: this.block("for") }; }
      case "foreach": { this.ws(); if (this.c === "-") this.bad("`foreach -parallel` is only for workflows, and those ended with version 5.1. Use `ForEach-Object -Parallel`.", this.i, 1, "NotHere"); this.need("(", "Missing opening '(' after keyword 'foreach'.", "MissingOpenParenthesisAfterKeyword"); this.nl(); if (this.c !== "$") { if (this.end) this.more("Missing variable name after foreach."); this.bad("Missing variable name after foreach.", this.i, 1, "MissingVariableNameAfterForeach"); } const v = this.variable(); this.nl(); if (this.end) this.more("Missing 'in' after variable in foreach loop."); if (this.word() !== "in") this.bad("Missing 'in' after variable in foreach loop.", this.i, 1, "MissingInInForeach"); this.take("in"); this.nl(); const of = this.pipeline(); this.need(")", "Missing closing ')' after expression in 'foreach' statement.", "MissingEndParenthesisAfterStatement"); return { k: "foreach", v, of, body: this.block("foreach") }; }
      case "switch": {
        const f = {}; for (;;) { this.ws(); const m = /^-([a-z]+)/i.exec(this.s.slice(this.i, this.i + 20)); if (!m) break; const n = ["regex", "wildcard", "exact", "casesensitive", "file", "parallel"].find(x => x.startsWith(m[1].toLowerCase())); if (!n) this.bad(`Unexpected token '${m[0]}' in expression or statement.`, this.i, m[0].length); const a = this.i; this.i += m[0].length; this.tok("parameter", a); f[n] = true; if (n === "file") { this.ws(); f.file = this.arg(); } }
        const of = f.file ? null : this.cond("switch"); this.nl(); if (this.end) this.more("Missing '{' in switch statement."); if (this.c !== "{") this.bad("Missing '{' in switch statement.", this.i, 1, "MissingCurlyBraceInSwitchStatement"); const o = this.i++, C = []; for (;;) { this.sep(); if (this.end) this.more("Missing closing '}' in statement block or type definition.", o); if (this.c === "}") { this.i++; break; } const def = this.word() === "default"; if (def) { this.take("default"); C.push([null, this.block("default")]); } else { const t = this.c === "{" ? this.scriptblock() : this.arg(); C.push([t, this.block("switch clause")]); } } return { k: "switch", flags: f, of, cases: C };
      }
      case "function": case "filter": { this.ws(); const a = this.i, m = /^[^\s({;|&"'$]+/.exec(this.s.slice(a, a + 120)); if (!m) { if (this.end) this.more(`Missing name after ${w} keyword.`); this.bad(`Missing name after ${w} keyword.`, a, 1, "MissingNameAfterKeyword"); } this.i += m[0].length; this.tok("command", a); this.ws(); let params = null; if (this.c === "(") params = this.params(); this.nl(); if (this.end) this.more("Missing function body in function declaration."); if (this.c !== "{") this.bad("Missing function body in function declaration.", this.i, 1, "MissingFunctionBody"); const b = this.scriptblock(); if (params) b.ast.params = params; if (w === "filter") { b.ast.process = b.ast.end; b.ast.end = null; b.ast.named = true; } return { k: "func", name: m[0].replace(/^(?:global|script|local|private):/i, ""), scope: /^(\w+):/.exec(m[0])?.[1]?.toLowerCase() ?? null, body: b.ast, text: b.text }; }
      case "try": { const n = { k: "try", body: this.block("try"), catches: [], fin: null }; for (;;) { const back = this.i, T = this.T?.length; this.nl(); const x = this.word(); if (x === "catch") { this.take(x); const types = []; for (;;) { this.nl(); if (this.c === ",") { this.i++; continue; } if (this.c !== "[") break; types.push(this.typeName()); } n.catches.push({ types, body: this.block("catch") }); } else if (x === "finally") { this.take(x); n.fin = this.block("finally"); break; } else { this.i = back; if (this.T) this.T.length = T; break; } } if (!n.catches.length && !n.fin) { this.nl(); if (this.end) this.more("The Try statement is missing its Catch or Finally block.", undefined, "MissingCatchOrFinally"); this.bad("The Try statement is missing its Catch or Finally block.", this.i, 1, "MissingCatchOrFinally"); } return n; }
      case "throw": case "return": case "exit": { this.ws(); return { k: w, v: this.end || /[\r\n;})]/.test(this.c) ? null : this.pipeline() }; }
      case "break": case "continue": { this.ws(); const m = /^\w+/.exec(this.s.slice(this.i, this.i + 40)); if (m) this.i += m[0].length; return { k: w, to: m?.[0].toLowerCase() ?? null }; }
    }
  }

  /* ---------- pipelines ---------- */
  pipeline() {
    const a = this.i; let left = this.pipe(); const L = [{ op: null, p: left }]; for (;;) { const back = this.i; this.ws(); const op = this.at("&&") ? "&&" : this.at("||") ? "||" : null; if (!op) { this.i = back; break; } this.i += 2; this.tok("operator", this.i - 2); this.nl(); if (this.end) this.more(`An expression was expected after '${op}'.`); L.push({ op, p: this.pipe() }); }
    if (L.length > 1) left = { k: "chain", list: L, s: a, e: this.i }; const back = this.i; this.ws(); if (this.c === "&" && this.s[this.i + 1] !== "&") { this.i++; return { k: "bg", p: left, text: this.s.slice(a, this.i - 1).trim(), s: a, e: this.i }; } this.i = back; return left;
  }
  pipe() {
    this.ws(); const a = this.i, first = this.element(true); this.ws(); const eq = first.k === "expr" ? /^(?:\?\?=|[-+*/%]?=)/.exec(this.s.slice(this.i, this.i + 3)) : null;
    if (eq) { const t = first.v, ok = n => ["var", "member", "index"].includes(n.k) || (n.k === "cast" && ok(n.v)) || (n.k === "list" && n.items.every(ok)); if (!ok(t)) this.bad("The assignment expression is not valid. The input to an assignment operator must be an object that is able to accept assignments, such as a variable or a property.", t.s, t.e - t.s, "InvalidLeftHandSide"); this.i += eq[0].length; this.tok("operator", this.i - eq[0].length); this.nl(); if (this.end) this.more(`You must provide a value expression following the '${eq[0]}' operator.`, undefined, "ExpectedValueExpression"); const v = this.statement(); return { k: "assign", target: t, op: eq[0], v, s: a, e: this.i }; }
    const S = [first]; for (;;) {
      const back = this.i, T = this.T?.length; this.ws(); let bar = this.c === "|" && this.s[this.i + 1] !== "|"; if (!bar && /[\r\n]/.test(this.c ?? "")) { this.nl(); bar = this.c === "|" && this.s[this.i + 1] !== "|"; } if (!bar) { this.i = back; if (this.T) this.T.length = T; break; }
      const at = this.i++; this.tok("operator", at); this.nl(); if (this.end) this.more("An empty pipe element is not allowed.", at, "EmptyPipeElement"); if (/[|;)}]/.test(this.c) || this.at("&&")) this.bad("An empty pipe element is not allowed.", at, 1, "EmptyPipeElement"); S.push(this.element(false));
    }
    return { k: "pipe", stages: S, s: a, e: S[S.length - 1].e };
  }
  /** Does an expression start here, or a command? */
  value() { const c = this.c, d = this.s[this.i + 1] ?? ""; if (c === undefined) return false; if (/["'($[{,!+]/.test(c)) return true; if (c === "@") return /[({"']/.test(d); if (c === "-") return /[\d$(."'+@[-]/.test(d) || /^-\s+[\d$("'@[]/.test(this.s.slice(this.i, this.i + 40)) || /^-(?:b?not|[ci]?split|join)(?!\w)/i.test(this.s.slice(this.i, this.i + 8)); const m = NUMBER.exec(this.s.slice(this.i, this.i + 60)); return !!m && !/[\p{L}\p{N}_\\-]/u.test(this.s[this.i + m[0].length] ?? ""); }
  element(first) {
    this.ws(); const a = this.i; if (this.end) this.more("An expression was expected."); if (this.value()) { if (!first) this.bad("Expressions are only allowed as the first element of a pipeline.", a, Math.max(1, (/^[^|;\n]*/.exec(this.s.slice(a))?.[0] ?? "").trimEnd().length), "ExpressionsMustBeFirstInPipeline"); const v = this.expr(), n = { k: "expr", v, redirs: [], s: a, e: this.i }; for (;;) { const back = this.i; this.ws(); const r = this.redir(); if (!r) { this.i = back; break; } n.redirs.push(r); n.e = this.i; } return n; } return this.command();
  }
  redir() {
    const m = /^(\*|[1-6])?(>>|>)(?:&([12]))?/.exec(this.s.slice(this.i, this.i + 6)); if (!m) { if (this.c === "<") this.bad("The '<' operator is reserved for future use.", this.i, 1, "RedirectionNotSupported"); return null; } const a = this.i; this.i += m[0].length; this.tok("operator", a); const from = m[1] ?? "1"; if (m[3]) { if (m[3] === "2") this.bad(`The '${m[0]}' operator is reserved for future use.`, a, m[0].length); return { from, to: 1, s: a, e: this.i }; }
    this.ws(); if (this.end) this.more("Missing file specification after redirection operator.", undefined, "MissingFileSpecification"); if (/[\r\n;|)}]/.test(this.c)) this.bad("Missing file specification after redirection operator.", this.i, 1, "MissingFileSpecification"); return { from, file: this.arg(), add: m[2] === ">>", s: a, e: this.i };
  }
  command() {
    const a = this.i; let how = null; if (this.c === "&" || (this.c === "." && /[\s"'$({]/.test(this.s[a + 1] ?? ""))) { how = this.c; this.i++; this.tok("operator", a); this.ws(); if (this.end) this.more(`The expression after '${how}' in a pipeline element produced an object that was not valid.`); } else if (/[\p{P}\p{S}]/u.test(this.c) && /^[)\]}>]/.test(this.c)) this.strange();
    const at = this.i, name = how ? this.arg() : this.generic("command"), n = { k: "cmd", how, name, args: [], redirs: [], s: a, e: this.i }; if (this.i === at) this.strange(); if (how && name.k === "str") this.tok("command", at);
    for (;;) {
      const back = this.i; this.ws(); const c = this.c; if (this.end || /[\r\n;|)}&]/.test(c)) { this.i = back; break; } const r = this.redir(); if (r) { n.redirs.push(r); n.e = this.i; continue; } if (c === ",") this.bad("Missing argument in parameter list.", this.i, 1, "MissingArgument"); if (this.at("--%") && /\s|$/.test(this.s[this.i + 3] ?? "")) { const j = /[\r\n|]|$/.exec(this.s.slice(this.i)).index; n.raw = this.s.slice(this.i + 3, this.i + j).trim(); this.i += j; n.e = this.i; break; }
      const m = /^-[A-Za-z_?][^\s:;|&(){}<>,.[\]"'`$]*/.exec(this.s.slice(this.i, this.i + 80));
      if (m) { const s = this.i; this.i += m[0].length; const p = { k: "param", name: m[0].slice(1), v: null, s, e: this.i }; if (this.c === ":") { this.i++; this.tok("parameter", s); const gap = /\s/.test(this.c ?? ""); this.ws(); if (!this.end && !/[\r\n;|)}]/.test(this.c)) p.v = this.args1(); p.colon = true; p.gap = gap; } else { this.tok("parameter", s); if (/["'`$.[\]]/.test(this.c ?? "")) { const g = this.generic("argument", true); p.glued = g; } } p.e = this.i; p.text = this.s.slice(s, p.e); n.args.push(p); } else n.args.push(this.args1()); n.e = this.i;
    } return n;
  }
  /** One argument, or several with commas between them. */
  args1() { const a = this.i, L = [this.arg()]; for (;;) { const back = this.i; this.ws(); if (this.c !== ",") { this.i = back; break; } this.i++; this.nl(); if (this.end) this.more("Missing expression after ','.", undefined, "MissingExpressionAfterToken"); if (/[;|)}]/.test(this.c)) this.bad("Missing expression after ','.", this.i, 1, "MissingExpressionAfterToken"); L.push(this.arg()); } return L.length === 1 ? L[0] : { k: "list", items: L, s: a, e: this.i }; }
  /** One word behind a command. */
  arg() {
    const a = this.i, c = this.c, d = this.s[a + 1] ?? "", T = this.T?.length, glued = () => !this.end && !STOP.test(this.c); if (this.end) this.more("Missing argument in parameter list.");
    if (c === "{") return this.scriptblock(); if (c === "(") return this.postfix(this.primary()); if (c === "@") { if (/[({"']/.test(d)) return this.postfix(this.primary()); const m = /^@([\p{L}\p{N}_:]+)/u.exec(this.s.slice(a, a + 60)); if (m) { this.i += m[0].length; this.tok("variable", a); return { k: "splat", name: m[1], s: a, e: this.i }; } }
    if (c === '"' || c === "'") return this.postfix(this.primary()); if (c === "$" && /[\p{L}\p{N}_({?$^]/u.test(d)) { const n = this.postfix(this.primary()); if (!glued()) return n; this.i = a; if (this.T) this.T.length = T; }
    return this.generic("argument");
  }
  /** A word without quotes. It may have quotes, variables and escapes inside. */
  generic(type, rest = false) {
    const a = this.i, t = this.tok(type, a), P = []; let b = ""; const add = x => { if (typeof x === "string") b += x; else { if (b) P.push(b); b = ""; P.push(x); } };
    while (!this.end) { const c = this.c; if (STOP.test(c)) break; if (c === '"') { const s = this.dq(); if (s.k === "str") add(s.v); else for (const p of s.parts) add(p); } else if (c === "'") add(this.sq().v); else if (c === "`") { const d = this.s[this.i + 1]; if (d === undefined) break; if (/[\r\n]/.test(d)) break; add(ESC[d] ?? d); this.i += 2; } else if (c === "$" && /[\p{L}\p{N}_({?$^]/u.test(this.s[this.i + 1] ?? "")) add(this.inside()); else { b += c; this.i++; } }
    t.end = this.i; const raw = this.s.slice(a, this.i); if (P.length) { if (b) P.push(b); return { k: "exp", parts: P, bare: true, s: a, e: this.i }; } if (!rest && type === "argument") { const m = /^[+-]?/.exec(raw)[0], x = NUMBER.exec(raw.slice(m.length)); if (x && x[0].length === raw.length - m.length) { t.type = "number"; return { k: "num", v: this.num(raw), text: raw, s: a, e: this.i }; } } return str(b, a, this.i, true);
  }
  num(t) { const n = toNum(t), m = /^[+-]?\d+l$/i.test(t); if (n === null) { const k = toNum(t.replace(/(?:u?[lsy])$/i, ""), true) ?? 0; return /l$/i.test(t) ? long(k) : k; } return m ? long(n) : /[.]|\de/i.test(t) && !/^[+-]?0x/i.test(t) && !/[kmgtp]b$/i.test(t) && typeof n === "number" && Number.isInteger(n) ? dbl(n) : n; }

  /* ---------- expressions ---------- */
  expr(comma = true) {
    const a = this.i; let n = this.bin(0, comma); const back = this.i; this.ws(); if (this.at("??") && this.s[this.i + 2] !== "=") { this.i += 2; this.tok("operator", this.i - 2); this.nl(); if (this.end) this.more("You must provide a value expression following the '??' operator."); const b = this.expr(comma); return { k: "coal", a: n, b, s: a, e: this.i }; }
    if (this.c === "?" && this.s[this.i + 1] !== "." && this.s[this.i + 1] !== "[" && this.s[this.i + 1] !== "?") { this.i++; this.tok("operator", this.i - 1); this.nl(); const x = this.expr(comma); this.nl(); if (this.end) this.more("The ':' is missing in a ternary expression."); if (this.c !== ":") this.bad("Missing ':' in the ternary expression.", this.i, 1, "MissingColonInTernaryExpression"); this.i++; this.tok("operator", this.i - 1); this.nl(); const y = this.expr(comma); n = { k: "tern", c: n, a: x, b: y, s: a, e: this.i }; } else this.i = back; return n;
  }
  op() { OPS.lastIndex = this.i; const m = OPS.exec(this.s); if (m) return m[0]; const c = this.c, d = this.s[this.i + 1]; if (c === "." && d === ".") return ".."; if (c && "+-*/%".includes(c) && d !== "=" && !(c === d && (c === "+" || c === "-"))) return c === "-" && /[\p{L}]/u.test(d ?? "") ? null : c; return null; }
  bin(min, comma) { const a = this.i; let n = this.comma(comma); for (;;) { const back = this.i; this.ws(); const at = this.i, op = this.op(), l = op ? level(op) : -1; if (!op || l < min) { if (!op && /^-\p{L}/u.test(this.s.slice(this.i, this.i + 2))) { const w = /^-[\p{L}\p{N}_-]+/u.exec(this.s.slice(this.i))[0]; this.bad(`Unexpected token '${w}' in expression or statement.`, this.i, w.length); } this.i = back; return n; } this.i += op.length; this.tok("operator", at); this.nl(); if (this.end) this.more(`You must provide a value expression following the '${op}' operator.`, at + op.length, "ExpectedValueExpression"); if (!/^(?:[$"'@({[\d+!,]|\.\d|-(?!\p{L})|-(?:b?not|[ci]?split|join)(?![\p{L}\p{N}_-]))/iu.test(this.s.slice(this.i, this.i + 9))) this.bad(`You must provide a value expression following the '${op}' operator.`, at + op.length, 1, "ExpectedValueExpression"); const b = this.bin(l + 1, comma); n = { k: "bin", op, a: n, b, s: a, e: this.i }; } }
  comma(on) { this.ws(); const a = this.i; if (on && this.c === ",") { this.i++; this.nl(); const v = this.unary(); return { k: "list", items: [v], s: a, e: this.i }; } const first = this.unary(); if (!on) return first; const L = [first]; for (;;) { const back = this.i; this.ws(); if (this.c !== ",") { this.i = back; break; } this.i++; this.nl(); if (this.end) this.more("Missing expression after ','.", undefined, "MissingExpressionAfterToken"); if (/[;|)}\]]/.test(this.c)) this.bad("Missing expression after ','.", this.i, 1, "MissingExpressionAfterToken"); L.push(this.unary()); } return L.length === 1 ? first : { k: "list", items: L, s: a, e: this.i }; }
  unary() {
    this.ws(); const a = this.i, m = /^(?:!|\+\+|--|[+-](?![\p{L}])|-(?:b?not|[ci]?split|join)(?![\p{L}\p{N}_-]))/iu.exec(this.s.slice(a, a + 10));
    if (m) { const op = m[0], num = (op === "-" || op === "+") && NUMBER.exec(this.s.slice(a + 1, a + 60)); if (num && !/\p{L}/u.test(this.s[a + 1 + num[0].length] ?? "")) { this.i += 1 + num[0].length; this.tok("number", a); return this.postfix({ k: "num", v: this.num(this.s.slice(a, this.i)), text: this.s.slice(a, this.i), s: a, e: this.i }); } this.i += op.length; this.tok("operator", a); this.nl(); if (this.end) this.more(`Missing expression after unary operator '${op}'.`, a, "MissingExpressionAfterOperator"); const v = this.unary(); return op === "++" || op === "--" ? { k: "inc", op, v, pre: true, s: a, e: this.i } : { k: "un", op, v, s: a, e: this.i }; }
    if (this.c === "[") { const t = this.typeName(); if (this.at("::")) return this.postfix({ k: "type", name: t, s: a, e: this.i }); const back = this.i; this.ws(); if (/^(?:["'($[@{\d!]|\.\d|[+-](?![\p{L}=])|-(?:b?not|[ci]?split|join)(?![\p{L}\p{N}_-]))/iu.test(this.s.slice(this.i, this.i + 10))) { const v = this.unary(); return { k: "cast", type: t, v, s: a, e: this.i }; } this.i = back; return this.postfix({ k: "type", name: t, s: a, e: this.i }); }
    return this.postfix(this.primary());
  }
  typeName() { const a = this.i++; let depth = 1; while (depth) { if (this.end) this.more("Missing ] at end of type token.", a, "EndSquareBracketExpectedAtEndOfType"); const c = this.s[this.i++]; if (c === "[") depth++; else if (c === "]") depth--; else if (/[\r\n;{}|]/.test(c)) this.bad("Missing ] at end of type token.", this.i - 1, 1, "EndSquareBracketExpectedAtEndOfType"); } this.tok("type", a); const n = this.s.slice(a + 1, this.i - 1).trim(); if (!n) this.bad("Missing type name after '['.", a, 1, "MissingTypename"); return n; }
  primary() {
    const a = this.i, c = this.c, d = this.s[a + 1]; if (this.end) this.more("An expression was expected."); switch (c) {
      case '"': return this.dq(); case "'": return this.sq(); case "{": return this.scriptblock();
      case "(": { this.i++; this.nl(); if (this.c === ")") this.bad("An expression was expected after '('.", this.i, 1, "ExpectedExpression"); const v = this.statement(); this.need(")", "Missing closing ')' in expression.", "MissingEndParenthesisInExpression"); return { k: "paren", v, s: a, e: this.i }; }
      case "$": if (d === "(") { this.i += 2; const L = this.list(")", a); this.i++; return { k: "sub", body: L, s: a, e: this.i }; } return this.variable();
      case "@": if (d === "(") { this.i += 2; const L = this.list(")", a); this.i++; return { k: "arr", body: L, s: a, e: this.i }; } if (d === "{") return this.hash(); if (d === '"' || d === "'") return this.here(); this.bad(`The splatting operator '@' cannot be used to reference variables in an expression. '@${NAME.exec(this.s.slice(a + 1))?.[2] ?? ""}' can be used only as an argument to a command.`, a, 1, "SplattingNotPermitted"); break;
    }
    const m = NUMBER.exec(this.s.slice(a, a + 60)); if (m && !/[\p{L}_]/u.test(this.s[a + m[0].length] ?? "")) { this.i += m[0].length; this.tok("number", a); return { k: "num", v: this.num(m[0]), text: m[0], s: a, e: this.i }; } this.strange();
  }
  variable() {
    const a = this.i, r = this.s.slice(a + 1, a + 200); if (r[0] === "{") { const j = this.s.indexOf("}", a); if (j < 0) this.more("Incomplete variable reference token.", a, "IncompleteDollarSubexpressionReference"); const t = this.s.slice(a + 2, j).replace(/`(.)/g, "$1"), m = /^(\w+):(.*)$/s.exec(t); this.i = j + 1; this.tok("variable", a); return { k: "var", scope: m && m[1].length > 1 ? m[1].toLowerCase() : null, name: m && m[1].length > 1 ? m[2] : t, braced: true, s: a, e: this.i }; }
    const x = /^[$^]/.exec(r) ?? (/^\?(?![\p{L}\p{N}_])/u.exec(r)); if (x) { this.i += 2; this.tok("variable", a); return { k: "var", scope: null, name: x[0], s: a, e: this.i }; } const m = NAME.exec(r); if (!m) this.strange(); this.i += 1 + m[0].length; this.tok("variable", a); return { k: "var", scope: m[1]?.toLowerCase() ?? null, name: m[2], s: a, e: this.i };
  }
  /** .Name .Method(…) ::Static [index] ++ right behind a value. */
  postfix(n) {
    for (;;) {
      const a = this.i, c = this.c, soft = c === "?" && (this.s[a + 1] === "." || this.s[a + 1] === "[") && n.k !== "num"; if (soft) this.i++; const x = this.c, fixed = this.at("::");
      if (fixed || (x === "." && this.s[this.i + 1] !== "." && (n.k === "num" ? /[\p{L}_"'$({]/u : /[\p{L}\d_"'$({]/u).test(this.s[this.i + 1] ?? ""))) {
        this.i += fixed ? 2 : 1; const s = this.i, ch = this.c; let name; if (ch === "$") name = this.variable(); else if (ch === "(") name = this.primary(); else if (ch === '"' || ch === "'") name = this.primary(); else if (/^\d+(?![\p{L}\p{N}_])/u.test(this.s.slice(s, s + 40))) { const d = /^\d+/.exec(this.s.slice(s, s + 40))[0]; this.i += d.length; this.tok("number", s); name = { k: "num", v: this.num(d), text: d, s, e: this.i }; } else { const m = /^[\p{L}\p{N}_]+/u.exec(this.s.slice(s, s + 120)); if (!m) { if (this.end) this.more("Missing property name after reference operator.", undefined, "MissingPropertyName"); this.bad("Missing property name after reference operator.", s, 1, "MissingPropertyName"); } this.i += m[0].length; this.tok("member", s); name = m[0]; }
        if (this.c === "(") { const o = this.i++, args = []; for (;;) { this.nl(); if (this.end) this.more("Missing ')' in method call.", o, "MissingEndParenthesisInMethodCall"); if (this.c === ")") { this.i++; break; } if (args.length) { if (this.c !== ",") this.bad("Missing ')' in method call.", this.i, 1, "MissingEndParenthesisInMethodCall"); this.i++; this.nl(); if (this.end) this.more("Missing expression after ','."); } args.push(this.expr(false)); } n = { k: "call", o: n, name, args, fixed, soft, s: n.s, e: this.i }; } else if (this.c === "{" && !fixed && typeof name === "string" && /^(?:where|foreach)$/i.test(name)) n = { k: "call", o: n, name, args: [this.scriptblock()], fixed, soft, s: n.s, e: this.i }; else n = { k: "member", o: n, name, fixed, soft, s: n.s, e: this.i }; continue;
      }
      if (x === "[") { const o = this.i++; this.nl(); if (this.end) this.more("Array index expression is missing or not valid.", o); if (this.c === "]") this.bad("Array index expression is missing or not valid.", o, 2, "MissingArrayIndexExpression"); const i = this.expr(); this.nl(); if (this.end) this.more("Missing ']' after array index expression.", o, "MissingEndSquareBracket"); if (this.c !== "]") this.bad("Missing ']' after array index expression.", this.i, 1, "MissingEndSquareBracket"); this.i++; n = { k: "index", o: n, i, soft, s: n.s, e: this.i }; continue; }
      if ((this.at("++") || this.at("--")) && ["var", "member", "index"].includes(n.k)) { const op = this.s.slice(this.i, this.i + 2); this.i += 2; this.tok("operator", this.i - 2); return { k: "inc", op, v: n, pre: false, s: n.s, e: this.i }; } this.i = a; return n;
    }
  }

  /* ---------- text ---------- */
  sq() { const a = this.i, t = this.tok("string", a, this.s.length); let j = a + 1, v = ""; for (;;) { const k = this.s.indexOf("'", j); if (k < 0) this.more("The string is missing the terminator: '.", a, "TerminatorExpectedAtEndOfString"); v += this.s.slice(j, k); if (this.s[k + 1] === "'") { v += "'"; j = k + 2; } else { this.i = k + 1; break; } } t.end = this.i; return str(v, a, this.i); }
  dq() { const a = this.i, t = this.tok("string", a, this.s.length); this.i++; const P = this.parts(() => { if (this.end) this.more('The string is missing the terminator: ".', a, "TerminatorExpectedAtEndOfString"); if (this.c !== '"') return false; if (this.s[this.i + 1] === '"') { this.i++; return false; } return true; }); this.i++; t.end = this.i; return P.every(p => typeof p === "string") ? str(P.join(""), a, this.i) : { k: "exp", parts: P, s: a, e: this.i }; }
  /** The inside of a double-quoted text up to where done() says so. */
  parts(done) { const P = []; let b = ""; while (!done()) { const c = this.c; if (c === "`") { const d = this.s[this.i + 1] ?? "", u = d === "u" && /^`u\{([0-9a-f]{1,6})\}/i.exec(this.s.slice(this.i, this.i + 12)); if (u) { b += String.fromCodePoint(parseInt(u[1], 16)); this.i += u[0].length; } else { b += ESC[d] ?? d; this.i += 2; } } else if (c === "$" && /[\p{L}\p{N}_({?$^]/u.test(this.s[this.i + 1] ?? "")) { if (b) P.push(b); b = ""; P.push(this.inside()); } else { b += c; this.i++; } } if (b || !P.length) P.push(b); return P; }
  /** $name, ${name} or $( ) inside a text. */
  inside() { const a = this.i; if (this.s[a + 1] === "(" || this.s[a + 1] === "{") return this.primary(); const r = this.s.slice(a + 1, a + 200), m = /^(?:[$^]|(?:(\w+):)?[\p{L}\p{N}_?]*)/u.exec(r)[0]; if (/^\w+:$/.test(m) && !/^\w+::/.test(r)) this.bad("Variable reference is not valid. ':' was not followed by a valid variable name character. Consider using ${} to delimit the name.", a, m.length + 1, "InvalidVariableReferenceWithDrive"); return this.variable(); }
  here() {
    const a = this.i, q = this.s[a + 1], h = /^[ \t]*(?:\r?\n)/.exec(this.s.slice(a + 2)), t = this.tok("string", a, this.s.length); if (!h) { if (/^[ \t]*$/.test(this.s.slice(a + 2))) this.more(`The string is missing the terminator: ${q}@.`, a, "TerminatorExpectedAtEndOfString"); this.bad("No characters are allowed after a here-string header but before the end of the line.", a + 2, 1, "UnexpectedCharactersAfterHereStringHeader"); }
    const from = a + 2 + h[0].length, x = new RegExp(`(^|\\n)${q}@`, "g"); x.lastIndex = Math.max(0, from - 1); const m = x.exec(this.s); if (!m) this.more(`The string is missing the terminator: ${q}@.`, a, "TerminatorExpectedAtEndOfString"); const to = m.index + m[1].length - (m[1] ? 1 : 0), end = Math.max(from, to), stop = m.index + m[0].length; if (q === "'") { this.i = stop; t.end = stop; return str(this.s.slice(from, end).replace(/\r/g, ""), a, stop); }
    this.i = from; const P = this.parts(() => this.i >= end); this.i = stop; t.end = stop; return P.every(p => typeof p === "string") ? str(P.join("").replace(/\r/g, ""), a, stop) : { k: "exp", parts: P, s: a, e: stop };
  }
  hash() {
    const a = this.i; this.i += 2; const L = []; for (;;) {
      this.sep(); if (this.end) this.more("The hash literal was incomplete.", a, "MissingEndCurlyBrace"); if (this.c === "}") { this.i++; break; } let key; const at = this.i; if (/["'($\d@-]/.test(this.c)) key = this.postfix(this.primary()); else { const m = /^[\p{L}\p{N}_]+/u.exec(this.s.slice(at, at + 100)); if (!m) this.bad("Missing key before '=' in hash literal.", at, 1, "MissingKeyInHashLiteral"); this.i += m[0].length; this.tok("member", at); key = str(m[0], at, this.i, true); }
      this.ws(); if (this.end) this.more("Missing '=' operator after key in hash literal.", at, "MissingEqualsInHashLiteral"); if (this.c !== "=") this.bad("Missing '=' operator after key in hash literal.", this.i, 1, "MissingEqualsInHashLiteral"); this.i++; this.tok("operator", this.i - 1); this.nl(); if (this.end) this.more("Missing statement after '=' in hash literal."); if (/[;}]/.test(this.c)) this.bad("Missing statement after '=' in hash literal.", this.i, 1, "MissingStatementInHashLiteral"); const v = this.statement(); L.push([key, v]); this.ws(); if (!this.end && !/[\r\n;}]/.test(this.c)) this.bad("The hash literal was incomplete.", this.i, 1, "IncompleteHashLiteral");
    } return { k: "hash", pairs: L, s: a, e: this.i };
  }

  /* ---------- script blocks ---------- */
  scriptblock() { const a = this.i++, ast = this.body("}", a); this.i++; return { k: "sb", ast, text: this.s.slice(a + 1, this.i - 1), s: a, e: this.i }; }
  /** What can stand in a script file or between braces: param(), begin, process, end, or plain statements. */
  body(close = null, open = 0) {
    const B = { k: "body", params: null, begin: null, process: null, end: null, named: false, bind: false }; this.sep(); const back = this.i, T = this.T?.length; let at = false; while (/^\[\s*[\w.]+\s*\(/.test(this.s.slice(this.i, this.i + 60))) { const x = this.attribute(); if (/^cmdletbinding$/i.test(x.name)) { at = true; B.risky = x.named.supportsshouldprocess !== undefined; } this.nl(); }
    if (this.word() === "param" && /^param\s*\(/i.test(this.s.slice(this.i, this.i + 60))) { this.take("param"); this.ws(); B.params = this.params(); B.bind = at; this.sep(); } else { this.i = back; if (this.T) this.T.length = T; }
    const w = this.word(), next = () => /^\w+\s*\{/.test(this.s.slice(this.i, this.i + 40)); if (["begin", "process", "end", "clean", "dynamicparam"].includes(w) && next()) { B.named = true; for (;;) { this.sep(); const x = this.word(); if (!["begin", "process", "end", "clean", "dynamicparam"].includes(x) || !next()) break; this.take(x); this.ws(); const o = this.i++, L = this.list("}", o); this.i++; B[x] = L; } this.sep(); if (close ? this.c !== close : !this.end) { if (this.end) this.more("Missing closing '}' in statement block or type definition.", open, "MissingEndCurlyBrace"); this.strange(); } return B; }
    B.end = this.list(close, open); return B;
  }
  attribute() { const m = /^\[\s*([\w.]+)\s*\(/.exec(this.s.slice(this.i)), a = this.i, o = { name: m[1].replace(/^System\.Management\.Automation\.|Attribute$/g, ""), args: [], named: {} }; this.i += m[0].length; this.tok("type", a); for (;;) { this.nl(); if (this.end) this.more("Missing ')' in attribute."); if (this.c === ")") { this.i++; break; } if (this.c === ",") { this.i++; continue; } const n = /^([A-Za-z]\w*)\s*(=(?!=))?/.exec(this.s.slice(this.i, this.i + 60)); if (n) { this.i += n[0].length; o.named[n[1].toLowerCase()] = n[2] ? (this.nl(), this.expr(false)) : { k: "var", name: "true", scope: null }; } else o.args.push(this.expr(false)); } this.nl(); if (this.c !== "]") this.bad("Missing closing ']' in attribute.", this.i, 1, "EndSquareBracketExpectedAtEndOfAttribute"); this.i++; return o; }
  params() {
    const open = this.i++, L = []; for (;;) {
      this.nl(); if (this.end) this.more("Missing ')' in function parameter list.", open, "MissingEndParenthesisInFunctionParameterList"); if (this.c === ")") { this.i++; return L; } if (L.length) { if (this.c !== ",") this.bad("Missing ')' in function parameter list.", this.i, 1, "MissingEndParenthesisInFunctionParameterList"); this.i++; this.nl(); }
      const p = { name: null, type: null, def: null, alias: [], pos: null, attrs: [], s: this.i }; for (;;) { this.nl(); if (this.c !== "[") break; if (/^\[\s*[\w.]+\s*\(/.test(this.s.slice(this.i, this.i + 60))) p.attrs.push(this.attribute()); else p.type = this.typeName(); } if (this.end) this.more("Missing ')' in function parameter list.", open); if (this.c !== "$") this.bad("Missing expression after ',' in parameter list.", this.i, 1, "MissingExpressionAfterToken"); p.name = this.variable().name;
      for (const x of p.attrs) { const N = x.named, lit = n => n?.k === "str" || n?.k === "num" ? n.v : n?.k === "un" && n.v?.k === "num" ? -n.v.v : n?.k === "var" ? n.name !== "false" : null; switch (x.name.toLowerCase()) { case "parameter": if (N.mandatory) p.must = lit(N.mandatory); if (N.position) p.pos = +lit(N.position); if (N.valuefrompipeline) p.pipe = lit(N.valuefrompipeline); if (N.valuefrompipelinebypropertyname) p.prop = lit(N.valuefrompipelinebypropertyname); if (N.valuefromremainingarguments) p.rest = lit(N.valuefromremainingarguments); if (N.helpmessage) p.help = lit(N.helpmessage); if (N.parametersetname) p.in = [lit(N.parametersetname)]; break; case "alias": p.alias.push(...x.args.map(lit)); break; case "validateset": p.set = x.args.flatMap(n => n.k === "list" ? n.items : [n]).map(n => String(lit(n))); break; case "validaterange": p.range = x.args.map(lit); break; case "validatenotnullorempty": case "validatenotnull": case "validatenotnullorwhitespace": p.full = x.name.toLowerCase(); break; case "validatepattern": p.pattern = lit(x.args[0]); break; case "validatescript": p.test = x.args[0]; p.says = N.errormessage ? lit(N.errormessage) : null; break; case "validatelength": p.len = x.args.map(lit); break; case "validatecount": p.count = x.args.map(lit); break; case "allownull": case "allowemptystring": case "allowemptycollection": p.loose = true; break; } }
      this.ws(); if (this.c === "=") { this.i++; this.tok("operator", this.i - 1); this.nl(); p.def = this.expr(false); } p.e = this.i; L.push(p);
    }
  }
}

/** A line or a script file as a tree: { k: "body", params, begin, process, end }. Throws SyntaxErr or Incomplete. */
export function parse(src) { const p = new Parser(src), b = p.body(); p.sep(); if (!p.end) p.strange(); return b; }

/* ---------- looking without running ---------- */
/** The coloured pieces of a text, in order and without overlaps. Never throws. */
export function tokens(src) {
  const T = [], p = new Parser(src, T); try { p.body(); } catch { /* the pieces up to here are good enough */ }
  const paint = new Array(src.length).fill(null); let last = 0; for (const t of T) { for (let i = t.start; i < Math.min(t.end, src.length); i++) paint[i] = t.type; last = Math.max(last, t.end); }
  for (const m of src.slice(last).matchAll(/"[^"]*"?|'[^']*'?|\$[\w:?]+|(?<=\s|^)-\w+|(?<=[|;{(]\s*)[\w-]+|\d+(?:\.\d+)?|[^\s"'$]+/g)) { const type = /^["']/.test(m[0]) ? "string" : m[0][0] === "$" ? "variable" : /^-\w/.test(m[0]) ? "parameter" : /^\d/.test(m[0]) ? "number" : /^[A-Za-z]/.test(m[0]) && /[|;{(]\s*$/.test(src.slice(0, last + m.index)) ? "command" : "argument"; for (let i = 0; i < m[0].length; i++) paint[last + m.index + i] ??= type; }
  const out = []; for (let i = 0; i < src.length;) { const t = paint[i]; let j = i + 1; while (j < src.length && paint[j] === t) j++; if (t) out.push({ type: t, start: i, end: j }); i = j; } return out;
}
const walk = (n, f) => { if (!n || typeof n !== "object") return; if (Array.isArray(n)) { for (const x of n) walk(x, f); return; } if (n.k) f(n); for (const k in n) if (k !== "redirs" || n.k === "cmd") if (typeof n[k] === "object") walk(n[k], f); };
/** Every pipeline of a text with its commands: names, parameters, arguments as they were typed. Never throws; a broken line gives an empty list. */
export function outline(src, sh = null) {
  let ast; try { ast = parse(src); } catch { return []; } const cut = n => src.slice(n.s, n.e), out = [];
  walk(ast, n => {
    if (n.k !== "pipe") return; out.push({ src: cut(n), stages: n.stages.map(c => {
      if (c.k !== "cmd") return { typed: null, name: null, params: {}, args: [], src: cut(c) }; const typed = c.name.k === "str" ? c.name.v : cut(c.name), r = sh?.resolve?.(typed) ?? null, def = r?.def, name = def?.name ?? r?.name ?? typed, P = {}, A = [];
      for (let i = 0; i < c.args.length; i++) { const a = c.args[i]; if (a.k !== "param") { A.push(cut(a)); continue; } const low = a.name.toLowerCase(), L = def?.params ? [...def.params.values()] : [], p = L.find(x => x.name.toLowerCase() === low || x.alias.some(y => y.toLowerCase() === low)) ?? (L.filter(x => x.name.toLowerCase().startsWith(low)).length === 1 ? L.find(x => x.name.toLowerCase().startsWith(low)) : null), key = p?.name ?? a.name; if (a.v) P[key] = cut(a.v); else if (p ? p.type === "switch" : !c.args[i + 1] || c.args[i + 1].k === "param") P[key] = true; else if (c.args[i + 1] && c.args[i + 1].k !== "param") P[key] = cut(c.args[++i]); else P[key] = true; }
      return { typed, name, params: P, args: A, src: cut(c) };
    }) });
  }); return out;
}
