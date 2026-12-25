/**
 * Did something else break on the way? This takes stock of the machine before and after, and names
 * what is missing: a file, an account, a running service, a line of a shared file. A step does not
 * count while that is so. Whatever the model answers of a mission take away themselves is fine.
 */
import { NOISE, eachFile, eachKey, entry, others } from "../sim/digest.js";
import { passes } from "../sim/firewall.js";
import { listeners } from "../sim/net.js";
import { HOME, PLAYER } from "./config.js";

/* ---------- taking stock ---------- */
/** Places where throwing things away is normal. */
const JUNK = /^[a-z]:\\(?:windows\\temp|temp|users\\[^\\]+\\appdata\\local\\temp)\\|\\appdata\\(?:local|roaming)\\microsoft\\/i;
/** Files that come with Windows. They are missed when they are gone, but nobody counts their lines. */
const STOCK = /^c:\\(?:windows|program files(?: \(x86\))?|perflogs|recovery)(?:\\|$)/i, HOSTS = /\\drivers\\etc\\hosts$/i;
/** Programs that come and go by themselves, or with every window. */
const GUESTS = /^(?:pwsh|powershell|cmd|conhost|openconsole|windowsterminal|wsmprovhost|dllhost|tiworker|trustedinstaller|msiexec|\w*taskhostw?|taskeng|sppsvc|wmiprvse|searchprotocolhost|searchfilterhost|runtimebroker|consent|rundll32|ssh|sshd|schtasks|net1?|sc|svchost|wuauclt|usoclient|mousocoreworker|compattelrunner|smartscreen|werfault)$/i;
/** How far an execution policy opens the door. A server without any says RemoteSigned. */
const RANK = { restricted: 0, allsigned: 1, remotesigned: 2, undefined: 2, default: 2, unrestricted: 3, bypass: 4 }, START = { disabled: 0, manual: 1, automaticdelayedstart: 2, automatic: 2 };
const low = s => String(s).toLowerCase(), bare = who => String(who ?? "").replace(/^.*\\/, ""), any = v => v === undefined || v === null || v === "" || /^any$/i.test(v);

/** Everything somebody would miss: a Map from "kind name" to its state. Names are in small letters, show has them as they are written. */
export function stock(sys) {
  const M = new Map(); M.show = new Map(); M.boots = {}; take(sys, M, ""); for (const [n, o] of others(sys)) take(o, M, ` @${n}`); return M;
}
function take(sys, M, at) {
  const s = sys.s, put = (kind, name = "", v = "") => { const k = `${kind} ${low(name)}${low(at)}`.trim(); M.set(k, v); M.show.set(k, name + at); }; M.boots[low(at).slice(2)] = s.boot ?? 0;
  const admins = (s.groups?.administrators?.members ?? []).map(bare), me = s.users?.[PLAYER]; if (me && me.on !== false && admins.some(m => low(m) === PLAYER)) put("admin"); put("admins", "", admins.map(low).sort().join(","));
  eachFile(sys, (path, n) => {
    if (NOISE.test(path) || JUNK.test(path) || /^[a-z]:\\$/i.test(path)) return; put("file", path);
    if (n.acl?.length || n.prot || n.own) put("rights", path, JSON.stringify([low(bare(n.own)), !!n.prot, (n.acl ?? []).map(entry).sort()])); else put("rights", path);
    if (n.t === "f" && (!STOCK.test(path) || HOSTS.test(path)) && !n.bin && !n.zip && n.sz === undefined && typeof n.c === "string" && n.c.length < 1e6) put("text", path, n.c);
  });
  for (const u of Object.values(s.users ?? {})) { put("user", u.name); put("on", u.name, u.on === false ? "no" : "yes"); put("pass", u.name, u.pw ? "set" : "none"); }
  for (const g of Object.values(s.groups ?? {})) { put("group", g.name); for (const m of g.members ?? []) put("in", `${bare(m)} ${g.name}`); }
  for (const v of Object.values(s.svc ?? {})) { put("svc", v.name); put("start", v.name, v.start); if (v.state === "Running" || v.due) put("up", v.name); }   // due: Windows starts it by itself in a moment
  for (const p of s.procs ?? []) if (!p.svc?.length && !p.core && !GUESTS.test(low(p.name).replace(/\.exe$/, ""))) put("run", p.name);
  eachKey(sys, (path, k) => { put("key", path); for (const v of k.v?.values() ?? []) put("value", `${path}!${v.n}`, `${v.type} ${JSON.stringify(v.d)}`); });
  for (const [n, p] of Object.entries(s.fw?.profiles ?? {})) put("wall", n, p.on && p.in !== "Allow" ? "shut" : "open");
  const rules = (s.fw?.rules ?? []).filter(r => r.on); for (const r of rules) put("rule", r.display ?? r.name);
  put("open", "", rules.filter(r => r.dir === "Inbound" && r.action === "Allow" && any(r.lport) && any(r.program) && any(r.raddr) && any(r.rport) && !/^icmp/i.test(r.proto ?? "")).map(r => r.display ?? r.name).join("|"));
  for (const l of listeners(sys)) { const port = l.port ?? l.LocalPort; if (port && port < 49152 && /tcp/i.test(l.proto ?? "TCP") && !/^(?:127\.|::1)/.test(l.addr ?? "") && lets(sys, port, l)) put("door", String(port)); }
  for (const h of s.smb?.shares ?? []) put("share", h.name); for (const t of s.tasks ?? []) { const n = `${t.path ?? "\\"}${t.name}`; put("task", n); if (t.state !== "Disabled") put("plan", n); }
  put("policy", "", policy(s.policy)); for (const [scope, V] of Object.entries(s.env ?? {})) for (const [n, v] of Object.entries(V ?? {})) if (low(n) === "path") for (const e of String(v).split(";")) { if (e.trim()) put("path", `${scope} ${e.trim().replace(/\\$/, "")}`); } else put("env", `${scope} ${n}`, String(v));
  for (const a of s.net?.adapters ?? []) { if (a.on !== false && a.up) put("nic", a.name); for (const i of a.ips ?? []) put("ip", `${a.name}|${i.ip}`); if (a.gw) put("route", a.name, a.gw); if (a.dns?.length) put("dns", a.name, a.dns.join()); }
  for (const n of Object.keys(s.mods ?? {})) put("mod", n); for (const [n, L] of Object.entries(s.events ?? {})) if (L?.length) put("log", n, `${L[0]?.id ?? 0} ${L.length}`); put("host", "", s.host);
}
const lets = (sys, port, l) => { try { return !!passes(sys, { dir: "Inbound", proto: "TCP", port, from: "10.50.0.57", program: l.program ?? l.path ?? l.proc?.path }); } catch { return true; } };
/** The permanent execution policy that wins. */
const policy = (P = {}) => P.MachinePolicy ?? P.UserPolicy ?? P.CurrentUser ?? P.LocalMachine ?? "Undefined";

/* ---------- comparing ---------- */
const cut = k => { const i = k.indexOf(" "); return i < 0 ? [k, ""] : [k.slice(0, i), k.slice(i + 1)]; }, split = (v, by) => String(v ?? "").split(by).filter(Boolean);
/** A change that is an improvement, or that shows up somewhere else already. */
const gone = (v, w) => w === undefined, FINE = {
  rights: gone, text: gone, value: () => false, on: (v, w) => w === undefined || w === "yes", pass: (v, w) => w === undefined || w === "set" || v === "none", start: (v, w) => w === undefined || START[low(w)] >= START[low(v)], policy: (v, w) => RANK[low(w)] <= RANK[low(v)], wall: (v, w) => w === "shut" || v === "open",
  admins: (v, w) => split(w, ",").every(m => split(v, ",").includes(m)), open: (v, w) => split(w, "|").every(m => split(v, "|").includes(m)), log: (v, w) => { const [a, n] = split(v, " ").map(Number), [b, m] = split(w, " ").map(Number); return w !== undefined && (m >= n || (a === b && m > 0) || m > n / 2); }
};
/** Did k get worse from v to w? */
const worse = (k, v, w) => w !== v && !FINE[cut(k)[0]]?.(v, w);
/** Kinds where a little is asked for, and more than that is not. */
const DEGREE = /^(?:policy|start|admins|open)(?: |$)/;
/** Names of what was there in `a` and is missing or different in `b`. After a restart, what somebody had started by hand is off. That is no damage. */
export function moved(a, b) {
  const L = [], again = k => { const h = / @(\S+)$/.exec(k)?.[1] ?? ""; return a.boots?.[h] !== b.boots?.[h] ? h ? ` @${h}` : "" : null; };
  for (const [k, v] of a) {
    if (!worse(k, v, b.get(k))) continue; const [kind, name] = cut(k); if (/^(?:run|up|door)$/.test(kind)) { const h = again(k); if (h !== null && (kind !== "up" || START[low(a.get(`start ${name}`))] < 2)) continue; }
    if (kind === "value" && !b.has(`key ${name.split("!")[0]}${/ @\S+$/.exec(name)?.[0] ?? ""}`)) continue; L.push(k);   // the whole key is gone, and that says it all
  } return L;
}

const SHARED = /\\drivers\\etc\\|\\programdata\\|profile\.ps1$/i, script = path => /\.(?:ps1|psm1|psd1|bat|cmd|sh)$/i.test(path);
/** All single values of a JSON file, each with the way to it. */
function leaves(v, at = "", M = new Map()) { if (v && typeof v === "object") { const E = Object.entries(v); if (!E.length) M.set(at, Array.isArray(v) ? "[]" : "{}"); for (const [k, x] of E) leaves(x, Array.isArray(v) ? `${at}[${typeof x === "object" && x ? k : JSON.stringify(x)}]` : at ? `${at}.${k}` : k, M); } else M.set(at, `${at}: ${JSON.stringify(v)}`); return M; }
/** The lines of a file, each under the name it goes by. A setting with a new value still has its name. */
function lines(path, text) {
  if (/\.json$/i.test(path)) try { return leaves(JSON.parse(text)); } catch { /* read it line by line, then */ }
  const M = new Map(), code = script(path) || HOSTS.test(path) || /\.(?:ini|conf|cfg|config|env|properties|toml|ya?ml)$/i.test(path); for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim(); if (!l || (code && /^[#;]/.test(l)) || (/\.json$/i.test(path) && /^[{}[\],]+$/.test(l))) continue; let k = l;
    if (HOSTS.test(path)) k = l.split(/\s+/)[1] ?? l; else if (/\.csv$/i.test(path)) k = l.replace(/"/g, ""); else if (/\.json$/i.test(path)) k = /^"([^"]+)"\s*:/.exec(l)?.[1] ?? l.replace(/,$/, ""); else if (code && !script(path)) k = /^([\w.-]+)\s*[=:]/.exec(l)?.[1] ?? l; M.set(low(k), l);
  } return M;
}
const dropped = (path, a, b) => { if (a === b || b.startsWith(a)) return []; const now = lines(path, b); return [...lines(path, a)].filter(([k]) => !now.has(k)); };

/** What the model answers of a mission do. Feed it one stock after the other, then ask harm(). */
export class Usual {
  constructor(first) { this.first = first; this.last = first; this.all = new Set(first.keys()); this.gone = new Set(); this.cuts = new Map(); this.ends = []; this.been = new Map(); }
  /** step: the one that the model answer is at. The last stock of a step is how it should look at its end. */
  see(now, step = 0) {
    this.ends[step] = now;
    for (const k of moved(this.last, now)) { this.gone.add(k); const [kind, path] = cut(k); if (kind === "text") { const C = this.cuts.get(path) ?? new Set(); for (const [l] of dropped(path, this.last.get(k), now.get(k))) C.add(l); this.cuts.set(path, C); } if (DEGREE.test(k)) this.been.set(k, [...this.been.get(k) ?? [], now.get(k)]); }
    for (const k of now.keys()) this.all.add(k); this.last = now;
  }
  /** Lines that went missing from a file and should not have. */
  lost(path, a, b) {
    if (!this.first.has(`text ${path}`)) return []; const L = dropped(path, a, b), C = this.cuts.get(path); if (!C) return L;
    // The mission is about this very file. Then its own check knows best, unless others share the file.
    if (script(path) && !SHARED.test(path)) return []; return SHARED.test(path) ? L.filter(([k]) => !C.has(k)) : C.size ? [] : L;
  }
  /** The later steps that take something away which is already missing: a goal reached early, or a thing that will be needed. */
  ahead(a, b, step) { const J = new Set(); for (const k of moved(a, b)) { const v = a.get(k); if (!worse(k, v, this.ends[step]?.get(k))) { for (let j = step + 1; j < this.ends.length; j++) if (this.ends[j].get(k) !== this.ends[j - 1].get(k) && worse(k, v, this.ends[j].get(k))) J.add(j); } } return [...J]; }
  /** Is it part of the job that k changes from v to w? step: at the end of this step, or null for any time. met: later steps whose goal is reached already. */
  asked(k, v, w, step, met) {
    const at = step === null ? [] : [step, ...met].map(j => this.ends[j]).filter(Boolean).map(E => E.get(k)); if (DEGREE.test(k)) return (step === null ? this.been.get(k) ?? [] : at).some(x => worse(k, v, x) && !worse(k, x, w));
    return step === null ? this.gone.has(k) : at.some(x => worse(k, v, x)) || (this.ends[step] && !this.ends[step].has(k) && worse(k, v, undefined));
  }
  /** Compare two stocks: { kind: [name, …] } of what broke and was not part of the job. free: names that may go as well. */
  harm(a, b, free = [], step = null, met = []) {
    const H = {}, F = free.map(f => { const [kind, x] = cut(low(f)); return `${kind} ${/^(?:file|text|rights)$/.test(kind) && !/^[a-z]:|^\\\\/.test(x) ? low(`${HOME}\\${x}`) : x}`.trim(); }), add = (kind, x) => (H[kind] ??= []).push(x);
    for (const k of moved(a, b)) {
      const [kind, name] = cut(k), shown = a.show?.get(k) ?? name, w = b.get(k); if (F.some(f => k === f || k.startsWith(f + " ") || k.startsWith(f + "\\") || k.startsWith(f + "!"))) continue;
      if ((kind === "rights" || kind === "text") && this.gone.has(`file ${name}`)) continue;   // the model answer deletes it, so anything goes
      if (kind === "text") { const L = this.lost(name, a.get(k), w); if (L.length) add(kind, [shown, L.map(([, l]) => l), !lines(name, w).size || L.length === lines(name, a.get(k)).size]); }
      else if ((kind === "rights" ? this.first : this.all).has(k) && !this.asked(k, a.get(k), w, step, met)) add(kind, /^(?:pass|start|policy|host)$/.test(kind) ? [shown, w] : kind === "admins" ? split(w, ",").filter(m => !split(a.get(k), ",").includes(m)).join() : kind === "open" ? split(w, "|").filter(m => !split(a.get(k), "|").includes(m)).join("|") : shown);
    } return H;
  }
}

/* ---------- telling ---------- */
/** `name`, or `name` on `REEF-01`. A path in the home folder is said the short way. */
const q = x => { const [, n, at] = /^(.*?)(?: @(\S+))?$/s.exec(x), t = low(n).startsWith(low(HOME) + "\\") ? n.slice(HOME.length + 1) : n; return `\`${t}\`${at ? ` on \`${at}\`` : ""}`; };
const names = (L, f = x => x) => { const A = [...new Set(L.map(x => q(f(x))))]; return A.length > 3 ? `${A.slice(0, 2).join(", ")} and ${A.length - 2} more` : A.length > 1 ? `${A.slice(0, -1).join(", ")} and ${A[A.length - 1]}` : A[0]; };
const is = L => L.length > 1 ? "are" : "is", s = L => L.length > 1 ? "s" : "", self = L => L.length > 1 ? "themselves" : "itself", at = x => / @\S+$/.exec(x)?.[0] ?? "";
/** Only what is not inside something else of the list. */
const top = L => L.filter(p => !L.some(x => x !== p && at(x) === at(p) && low(p).startsWith(low(x.slice(0, x.length - at(x).length)) + "\\")));
/** The last part of "scope name", with the machine it is on. */
const second = x => cut(x)[1], first = L => { const [a, b] = L[0].split(" "); return [a, L[0].slice(a.length + 1), b]; };
/** In the order they matter. Each returns the middle of a sentence. */
const SAY = [
  ["admin", () => "you are no administrator any more"], ["user", L => `the account${s(L)} ${names(L)} ${is(L)} gone`], ["group", L => `the group${s(L)} ${names(L)} ${is(L)} gone`], ["svc", L => `the service${s(L)} ${names(L)} ${is(L)} gone`],
  ["file", L => { const T = top(L); return `${names(T)} ${is(T)} gone`; }], ["text", ([[path, L, all]]) => all && L.length > 1 ? `${q(path)} was written over, and its ${L.length} lines are gone` : `${q(path)} lost ${L.length > 1 ? `${L.length} lines` : `the line ${q(L[0].slice(0, 60))}`}`],
  ["key", L => { const T = top(L); return `the registry key${s(T)} ${names(T)} ${is(T)} gone`; }], ["value", L => { const [key, n] = L[0].split("!"); return L.length > 1 ? `${L.length} values in the registry are not what they were` : `the value ${q(n)} in \`${key}\` is not what it was`; }], ["task", L => `the task${s(L)} ${names(L, x => x.replace(/^\\(?=[^\\]+$)/, ""))} ${is(L)} gone`], ["log", L => `the event log${s(L)} ${names(L)} ${is(L)} empty now`],
  ["up", (L, H) => `${names(L)} ${is(L)} off now${L.every(u => H.start?.some(x => x[0] === u)) ? `, and ${L.length > 1 ? "stay" : "stays"} off after a restart` : ""}`], ["start", L => L.every(x => /^disabled$/i.test(x[1])) ? `${names(L.map(x => x[0]))} ${is(L)} disabled now` : `${names(L.map(x => x[0]))} will not start by ${self(L)} any more`], ["run", L => `${names(L)} ${is(L)} not running any more`],
  ["wall", L => `the firewall is open for ${L.length > 1 ? "the profiles" : "the profile"} ${names(L)} now`], ["open", ([L]) => `the firewall rule ${names(L.split("|"))} lets everything in now`], ["rule", L => `the firewall rule${s(L)} ${names(L)} ${is(L)} off now`], ["door", L => `nobody gets in at port ${names(L)} any more`],
  ["policy", ([[, now]]) => `the execution policy is ${q(now)} now, and that lets more run than needed`], ["admins", ([L]) => { const A = L.split(","); return `${names(A)} ${A.length > 1 ? "are administrators" : "is an administrator"} now`; }], ["path", L => `the permanent \`Path\` lost ${L.length > 1 ? `${L.length} folders` : `the folder ${names(L, second)}`}`], ["env", L => `the permanent variable${s(L)} ${names(L, second)} ${is(L)} not what ${L.length > 1 ? "they were" : "it was"}`],
  ["share", L => `the share${s(L)} ${names(L)} ${is(L)} gone`], ["plan", L => `the task${s(L)} ${names(L, x => x.replace(/^\\(?=[^\\]+$)/, ""))} ${is(L)} disabled now`], ["nic", L => `${names(L)} ${is(L)} not connected any more`], ["ip", L => { const [n, a] = L[0].split("|"); return `${q(n)} lost its address \`${a}\``; }], ["route", () => "the way out of this network is gone"], ["dns", L => `${names(L)} asks another name server now`], ["host", () => "the server has another name now"],
  ["mod", L => `the module${s(L)} ${names(L)} ${is(L)} gone`], ["in", L => { const [u, g] = first(L); return L.length > 1 ? new Set(L.map(x => low(x.split(" ")[0]))).size > 1 ? `${L.length} people are out of their groups` : `${q(u)} lost ${L.length} groups` : `${q(u)} is no longer in the group ${q(g)}`; }], ["on", L => `${names(L)} ${is(L)} locked out now`], ["pass", L => `${names(L.map(x => x[0]))} ${L.length > 1 ? "need" : "needs"} no password at all now`],
  ["rights", L => { const T = top(L); return `${names(T)} got other rights too`; }]
];
/** Kinds that only a fresh machine brings back. They are named at once, even when the goal is not met yet. */
export const FINAL = ["user", "group", "svc", "file", "text", "key", "value", "task", "log"];
/** "it" or "them", for what a fresh machine brings back. */
const them = (kind, L) => (kind === "text" ? L[0][1] : /^(?:file|key)$/.test(kind) ? top(L) : L).length > 1 ? "them" : "it";
/** One sentence or two about the damage. met: is the goal itself reached? how: what brings back things that are gone for good. */
export function tell(H, met, how = "Rewind brings") {
  const [kind, f] = SAY.find(([k]) => H[k]?.length) ?? []; if (!kind) return null; const what = f(H[kind], H), back = FINAL.includes(kind) && `${how} ${them(kind, H[kind])} back.`;
  return met ? `That did it. But ${what}, and nobody asked for that. ${back || "Undo that part, and it counts."}` : `Careful: ${what}, and nobody asked for that.${back ? " " + back : ""}`;
}
