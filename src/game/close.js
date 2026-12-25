/**
 * How close was that? Compares what was typed with what a pro would type, and says what is still missing without
 * giving it away. It only runs when a step did NOT pass, so something is off.
 * A sentence that starts with "Right command", "Good so far" or "That is one part" means: the first word was right.
 */
import { outline } from "../sim/core/parse.js";
import { HOME } from "./config.js";

const low = s => String(s ?? "").toLowerCase(), OPS = /^(?:c|i)?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|is|isnot)$/;
/** Parameters that change nothing about the job. */
const CHATTY = new Set(["verbose", "erroraction", "warningaction", "passthru", "autosize", "wrap", "force", "confirm", "outvariable", "errorvariable", "encoding", "literalpath"]);
/** Quoted text says nothing about signs and brackets. */
const unquoted = line => line.replace(/'[^']*'|"(?:[^"`]|`.)*"/g, m => m[0] + m[0]);

/* ---------- reading a line ---------- */
/** A value without its spelling: quotes, spaces, capital letters, .\ in front and \ at the end. */
function tidy(text, at = HOME) {
  let t = String(text).trim(); if (/^\{[\s\S]*\}$/.test(t)) return low(`{${t.slice(1, -1).trim()}}`).replace(/\$psitem\b/g, "$_").replace(/"([^"$`]*)"/g, "'$1'").replace(/\s+/g, " ").replace(/\s*([|;,])\s*/g, "$1");
  t = t.split(/\s*,\s*(?=(?:[^'"]|'[^']*'|"[^"]*")*$)/).map(x => /^(['"])([\s\S]*)\1$/.test(x) && !(x[0] === '"' && /\$/.test(x)) ? x.slice(1, -1) : x).map(x => x.replace(/^(?:~|\$home|\$env:userprofile)(?=\\|\/|$)/i, HOME).replace(/\//g, x.includes("\\") || /^\.{0,2}\/?\w+\//.test(x) ? "\\" : "/").replace(/^\.\\(?=.)/, "").replace(/([^:\\])\\+$/, "$1")).join(",");
  return low(at && low(t).startsWith(low(at) + "\\") ? t.slice(at.length + 1) : t);
}
/** Where the output of a command goes: [">" or ">>", file], or null. */
const target = src => { const m = /(?:^|[^\d&*-])1?(>>?)\s*([^\s&|]+)/.exec(src.replace(/\{[^{}]*\}/g, "{}")); return m && !/^\$null$/i.test(m[2]) ? [m[1], tidy(m[2])] : null; };
/** One command of a pipe, with its parameters under their real names, no matter how they were given: { name, P: Map(name -> value), words, named: Map(name -> as it is written), to }. */
function command(st, sh, at) {
  const d = st.name ? sh?.resolve?.(st.typed)?.def : null, defs = d?.params ? [...d.params.values()] : [], P = new Map(), words = [], named = new Map(), sets = L => L.flatMap(p => p?.in ?? []);
  for (const [k, v] of Object.entries(st.params)) { P.set(low(k), v === true ? "" : tidy(v, at)); named.set(low(k), k); }
  for (const a of st.args) {   // a word without a parameter takes the first free place, but only in a way of calling the command that goes with the rest
    const known = sets([...P.keys()].map(k => defs.find(p => low(p.name) === k))), open = defs.filter(p => p.pos !== undefined && p.pos !== null && !P.has(low(p.name))), fits = open.filter(p => !p.in || !known.length || p.in.some(s => known.includes(s))), free = fits.length ? fits : open;
    const first = Math.min(...free.map(p => p.pos)), L = free.filter(p => p.pos === first), p = L.find(p => /^scriptblock/.test(p.type) === a.startsWith("{")) ?? L[0]; if (p) P.set(low(p.name), tidy(a, at)); else words.push(tidy(a, at));
  }
  // Where-Object CPU -gt 5 and Where-Object { $_.CPU -gt 5 } are the same thing. So are ForEach-Object Name and { $_.Name }.
  if (st.name === "Where-Object" && P.has("property")) { const op = [...P.keys()].find(k => OPS.test(k)), v = P.get("value"); P.set("filterscript", `{$_.${P.get("property")}${op ? ` -${op} ${v === undefined || /^[\d$(]/.test(v) ? v ?? "" : `'${v}'`}` : ""}}`); for (const k of ["property", "value", op]) P.delete(k); } if (st.name === "ForEach-Object" && P.has("membername")) { P.set("process", `{$_.${P.get("membername")}}`); P.delete("membername"); }
  return { name: st.name, typed: st.typed, P, words, named, to: target(st.src) };
}
/** Every pipeline of a line: [[command, command], …]. An expression is a command without a name. */
export const pipelines = (line, sh, at) => outline(line, sh).map(p => p.stages.map(s => command(s, sh, at)));
/** $x = … : [name, the rest], or null. */
const kept = line => { const m = /^\s*(?:\[[\w.[\]]+\]\s*)?\$([\w:]+)\s*=(?!=)\s*([\s\S]*)$/.exec(line); return m && [low(m[1]), m[2]]; };

/* ---------- mistakes that everybody makes ---------- */
/** Habits from Bash and other languages. True no matter what the step is about. */
export function slip(p) {
  const line = p.line, bare = unquoted(line), P = outline(line, p.rec.sh); let m;
  if (/(?<![=!<>])==(?!=)/.test(bare)) return "PowerShell has no `==`. Two things are compared with `-eq`."; if (/!=/.test(bare)) return "PowerShell has no `!=`. The word for not equal is `-ne`.";
  if ((m = /\b(?:if|while)\s*\([^()]*\s([<>])=?\s*[\w$'"]/i.exec(bare) ?? /(?:\bWhere-Object|\bwhere|\?)\s*\{[^{}]*\s([<>])=?\s*[\w$'"]/i.exec(bare))) return m[1] === ">" ? "`>` does not compare, it writes into a file. The word for greater than is `-gt`." : "`<` does not compare. The word for less than is `-lt`.";
  for (const { stages: S } of P) for (const [i, s] of S.entries()) {
    if (s.name === "Where-Object" && s.args.some(a => /^\{[^{}]*\$_(?:\.\w+)+\s*=[^=]/.test(a))) return "One `=` puts a value in. To compare two things, it is `-eq`.";
    if (s.name === "Where-Object" && (m = /^\{\s*([A-Za-z]\w*)\s+-/.exec(s.args[0] ?? "")) && p.err) return `Inside the braces, the object is called \`$_\`. What you ask it for comes after a dot: \`$_.${m[1]}\`.`;
    if (/^Format-(?:Table|List|Wide|Custom)$/.test(s.name ?? "") && S[i + 1]?.name && !/^(?:Out-|more|Set-Clipboard|Tee-Object)/i.test(S[i + 1].name)) return `\`${s.name}\` only draws. Behind it there are no objects left, so it belongs at the very end.`;
  }
  if ((m = /^\s*([A-Za-z]\w*)\s*=\s*\S/.exec(line)) && p.err) return `A variable starts with a dollar sign, also when you fill it: \`$${m[1]}\`.`;
  if (/^\s*[A-Za-z]+-[A-Za-z]+(?:\s[^|()]*)?\.[A-Za-z]+\s*$/.test(line) && !/[\\/]|\.(?:txt|csv|json|log|ps1|psm1|xml|html?|tmp|md|exe|zip|old|bak|ini|conf|dat)\s*$/i.test(line) && p.err) return "Brackets around the command make one thing out of its answer. Then a dot can ask it something.";
  if (/^\s*[A-Za-z]+-[A-Za-z]+\([^()]*,[^()]*\)/.test(bare)) return "Commands take their values with spaces between them, without brackets and commas."; return null;
}

/* ---------- comparing ---------- */
export const UAC = "Right command, but this window may not do that. It needs a PowerShell that runs as administrator.";
const DENIED = /access (?:to the path .* )?is denied|requires elevation|run as administrator|administrator (?:rights|privileges)/i, SHORT = ["", "one parameter", "two parameters"];
const same = (a, b) => low(a.name) === low(b.name) && a.P.size === b.P.size && [...a.P].every(([k, v]) => b.P.get(k) === v) && a.words.join("\n") === b.words.join("\n") && String(a.to) === String(b.to);
/** Do two lines mean the same, apart from their spelling? For lines that leave nothing behind and show nothing. */
export function sameWords(a, b, sh) { const A = pipelines(a, sh), B = pipelines(b, sh); return A.length > 0 && A.length === B.length && A.every((T, i) => T.length === B[i].length && T.every((t, j) => t.name && same(t, B[i][j]))); }
/** got, want: two commands with the same name. k: their place in the pipe. Gives a sentence, or null when there is nothing to say. */
function compare(got, want, k, p, from) {
  const say = (first, later) => k ? `Good so far. ${later.replace("NAME", `\`${got.typed}\``)}` : `Right command${first}`, lack = [...want.P.keys()].filter(n => !got.P.has(n)), odd = [...got.P.keys()].filter(n => !want.P.has(n) && !CHATTY.has(n)), other = [...want.P].filter(([n, v]) => got.P.has(n) && got.P.get(n) !== v).map(x => x[0]);
  if (got.P.has("whatif") && !want.P.has("whatif")) return "Right command. With `-WhatIf` it was only a rehearsal, and nothing happened yet."; if (lack.length && odd.length) return say(". Look at the parameters again.", "Look at the parameters of NAME again.");
  if (lack.length) { const bare = lack.filter(n => !want.named.has(n)); if (bare.length && !got.P.size && !got.words.length) return say(". Now tell it what to work on.", "Now tell NAME what to work on."); if (bare.length === lack.length) return say(". It needs to know a bit more.", "NAME needs to know a bit more."); return say(`, ${SHORT[lack.length] ?? "a few parameters"} short.`, `NAME is ${SHORT[lack.length] ?? "a few parameters"} short.`); }
  if (odd.length) return say(". Look at the parameters again.", "Look at the parameters of NAME again."); if (other.length) return got.named.has(other[0]) ? say(`. Check what stands behind \`-${got.named.get(other[0])}\`.`, `Check what stands behind \`-${got.named.get(other[0])}\`.`) : say(". Check the words after it.", "Check the words after NAME.");
  if (want.words.length && !got.words.length) return say(". Now tell it what to work on.", "Now tell NAME what to work on."); if (got.words.length < want.words.length) return say(". It needs to know a bit more.", "NAME needs to know a bit more."); if (got.words.join("\n") !== want.words.join("\n")) return say(". Check the words after it.", "Check the words after NAME.");
  if (want.to && !got.to) return "Good so far. It went to the screen, and not into a file."; if (String(want.to) !== String(got.to)) return "Good so far. Look at where the output goes."; const at = p.cwd, words = [...want.P.values(), ...want.words].filter(Boolean);
  return at && low(at) !== low(from) && !words.some(w => /^[a-z]:|^\\|^\$/.test(w)) ? `Right command, but you are standing in ${low(at) === low(HOME) ? "your home folder" : `\`${at}\``}.` : null;
}
/** What was different about the things that came out, as a sentence. */
const off = p => p.off ? `${p.off[0].toUpperCase()}${p.off.slice(1)}.` : null;
/** Services are Get, Start, Stop and Set. The thing is right, the verb is not. */
function verb(T, W) {
  const [v, n] = String(T[0]?.name).split("-"), [w, m] = String(W[0]?.name).split("-"); if (!n || !m || low(n) !== low(m) || low(v) === low(w)) return null;
  return low(v) === "get" ? `That only looks at it. What should happen needs another verb than \`Get\`.` : low(w) === "get" ? null : `Right thing, other verb. What should happen to it?`;
}

/** step: { fix }. p: a Probe. from: the folder you were in when the step began. Gives a sentence, or null when there is nothing true to say. */
export function closeTo(step, p, from = HOME) {
  const line = p.line.trim(); if (!line) return null; const no = slip(p); if (no) return no; const sh = p.rec.sh, lines = [step.fix].flat().filter(f => typeof f === "string"), edits = [step.fix].flat().some(f => typeof f === "object"), read = l => pipelines(l, sh, from).filter(P => P.length);
  if (DENIED.test(p.err) && sh?.elevated === false) return UAC; const all = lines.flatMap(read), want = all.filter(P => P[0].name), got = read(line), mine = kept(line), hers = lines.map(kept).find(Boolean);
  if (!got[0]?.[0].name) { const s = expression(lines, line, p, mine, hers); if (s) return s; }
  const fits = (T, W) => T.length === W.length && T.every((t, i) => same(t, W[i])), hit = got.some(T => T[0].name && want.some(W => fits(T, W)));
  if (hit && !p.err) { if (hers && !mine) return "Good so far. It went to the screen. This time, keep it in a variable."; if (hers && mine && hers[0] !== mine[0]) return "Good so far. Look at the name of the variable again."; if (edits) return "Right command. What the file says is not it yet."; if (all.length > 1 || lines.length > 1) return "That is one part of it. There is a little more to do."; }
  for (const W of want) for (const T of got) {
    if (!T[0].name) continue; if (T.length < W.length && T.every((t, i) => same(t, W[i]))) return W.length - T.length === 1 ? "Good so far. One more command belongs behind a pipe." : "Good so far. More commands belong behind a pipe."; if (low(T[0].name) !== low(W[0].name)) continue;
    for (const [i, w] of W.entries()) { const t = T[i]; if (!t) return W.length - T.length === 1 ? "Good so far. One more command belongs behind a pipe." : "Good so far. More commands belong behind a pipe."; if (low(t.name) !== low(w.name)) { const j = W.findIndex((x, n) => n > i && low(x.name) === low(t.name)); return j > 0 && T.length < W.length ? `Good so far. Something is missing in front of \`${t.typed}\`.` : off(p) ? `Good so far. ${off(p)}` : `Good so far. The part behind ${i > 1 ? "the last right" : "the first"} pipe is not it yet.`; } if (!same(t, w)) { const s = compare(t, w, i, p, from); if (s) return s; } }
    const s = compare(T[0], W[0], 0, p, from) ?? (off(p) ? `Good so far. ${off(p)}` : null); if (s) return s;
  }
  for (const W of want) for (const T of got) { const s = verb(T, W); if (s) return s; if (T.length > 1 && T.length === W.length && T[0].name && T.slice(1).every((t, i) => same(t, W[i + 1]))) return "The rest fits. Look at the first command again."; }
  return null;
}
/** Steps about a value, a method or a text: there is no command to compare, only the letters. */
function expression(lines, line, p, mine, hers) {
  const flat = t => low(t).replace(/"([^"$`]*)"/g, "'$1'").replace(/\s+/g, " ").replace(/\s*([(){}[\],;|=+*/])\s*/g, "$1").trim(), L = flat(line), F = lines.map(flat); if (!F.length) return null;
  if (hers && !mine && flat(hers[1]) === L) return "Good so far. It went to the screen. This time, keep it in a variable."; if (hers && mine && hers[0] !== mine[0] && flat(hers[1]) === flat(mine[1])) return "Good so far. Look at the name of the variable again."; if (hers && mine && hers[0] === mine[0]) return "Good so far. That is the right variable. Look at what goes in.";
  if (F.some(f => f.replace(/"/g, "'") === L && /"[^"]*\$/.test(f))) return "Single quotes take everything as it stands. Double quotes fill in the variables."; if (L.length > 2 && F.some(f => f !== L && f.startsWith(L) && !/^\w/.test(f.slice(L.length)))) return "Good so far. Something belongs behind it.";
  if (L.length > 2 && F.length > 1 && F.includes(L)) return "That is one part of it. There is a little more to do."; const dot = /^(.*?)\.(\w+)(\(.*)?$/, a = dot.exec(L), b = F.map(f => dot.exec(f)).find(x => x && a && x[1] === a[1]); return b && a[2] !== b[2] ? "Good so far. Look at what stands behind the dot." : null;
}
