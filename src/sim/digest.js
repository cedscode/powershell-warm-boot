/**
 * What a machine looks like, as facts: a Map from "kind name" to a text.
 * Two lines did the same thing when they leave the same facts behind.
 *
 * Clocks, logs, process ids and everything else that changes by itself stay out. There is one fact for each single thing,
 * and none for what is empty or usual. So whoever makes an account and also gives it a full name still made the same account.
 *
 *   file PATH       its text, "folder", or its size and text when it only pretends to be large. Paths and names are in small letters
 *   attr PATH       R H S            owner PATH, rights PATH    what was set by hand, not what comes from the folder above
 *   blocked PATH    it came from the internet
 *   service NAME    Running …        start NAME   Automatic …   login, program, needs, recovery, label, about NAME
 *   process NAME    how many of them
 *   user, enabled, fullname, about, password, expires, forever NAME       group NAME       member GROUP USER
 *   key PATH        value PATH!NAME  type and data
 *   env SCOPE NAME  policy SCOPE
 *   adapter, address, gateway, dns, profile NAME …              wall PROFILE      rule NAME
 *   share, access, map, task, task-on, ran, module, drive, host, boot, dead
 *   The other machines come after their name: "REEF-01/service tidegauge".
 */

/* ---------- walking ---------- */
/** Every file and folder of a machine: f(path, node). The drives themselves come too, as C:\ and D:\ . */
export function eachFile(sys, f) {
  const down = (n, path) => { f(path, n); if (n.t === "d") for (const k of n.c.values()) down(k, path.endsWith("\\") ? path + k.n : `${path}\\${k.n}`); };
  for (const [d, x] of Object.entries(sys.s.drives ?? {})) if (x.root) down(x.root, `${d}:\\`);
}
/** Every registry key: f("HKLM:\\SOFTWARE\\Island", key). */
export function eachKey(sys, f) {
  const seen = new Set(), down = (k, path) => { if (seen.has(k)) return; seen.add(k); f(path, k); for (const x of k.k?.values() ?? []) down(x, `${path}\\${x.n}`); };
  for (const [h, k] of Object.entries(sys.s.reg ?? {})) if (k) down(k, `${h}:`);
}
/** The other machines by name, as Systems. */
export const others = sys => Object.keys(sys.s.remotes ?? {}).map(n => [n, sys.on(n)]).filter(x => x[1]);

/* ---------- what is only noise ---------- */
/** Places that Windows writes to all the time. */
export const NOISE = /^[a-z]:\\(?:windows\\(?:logs|prefetch|softwaredistribution|system32\\(?:winevt|logfiles|config|sru|wbem\\repository|spool\\printers))|system volume information|\$recycle\.bin|pagefile\.sys|swapfile\.sys)(?:\\|$)|\\psreadline(?:\\|$)|\\ntuser\.dat/i;
/** Registry values that are a clock, or a copy of something that has a fact of its own. */
const TICKING = /\\(?:shutdowntime|lastboot\w*|lastloggedon\w*|installtime|installdate|lastsuccesstime|dhcp\w*|lease\w*)$/i;
/** The date and time in front of a line of a log. */
const STAMP = /^\[?\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:[.,]\d+)?)?(?:Z|[+-]\d\d:?\d\d)?\]?/gm;

const low = s => String(s).toLowerCase(), text = v => typeof v === "string" ? v : JSON.stringify(v), some = v => v !== undefined && v !== null && v !== "" && v !== false && !(Array.isArray(v) && !v.length);
/** Letters that say something. A is set by every write, N means none. */
const letters = a => [...String(a ?? "").toUpperCase()].filter(c => "RHS".includes(c)).sort().join("");
/** An entry of an access list. Synchronize comes along with everything and says nothing. */
export const entry = e => [low(e.who).replace(/^.*\\/, ""), e.type ?? "Allow", [e.rights].flat().join(",").split(/\s*,\s*/).filter(r => r && r !== "Synchronize").sort().join(","), e.flags ?? ""].join(" ");
/** What a file holds. A zip is its list, not its bytes. */
const inside = n => n.zip ? `zip ${text(n.zip instanceof Map ? [...n.zip.keys()].sort() : Array.isArray(n.zip) ? n.zip.map(e => e.path ?? e.n ?? e.name ?? e).sort() : n.zip)}` : `${n.sz ?? ""}:${typeof n.c === "string" ? n.c : text(n.c ?? "")}`;
const daily = t => t.kind === "Once" ? t.at : t.at === undefined || t.at === null ? null : t.at % 864e5;

/* ---------- the facts ---------- */
export function facts(sys, pre = "", M = new Map()) {
  const s = sys.s, put = (kind, name, v = "") => M.set(`${pre}${kind} ${name}`, text(v)), has = (kind, name, v) => { if (some(v)) put(kind, name, v); }, twice = {};
  /** Things that may exist more than once under the same name get a number. */
  const many = (kind, name, v) => { const k = `${kind} ${name}`, n = twice[k] = (twice[k] ?? 0) + 1; put(kind, n > 1 ? `${name} (${n})` : name, v); };

  eachFile(sys, (path, n) => {
    if (NOISE.test(path)) return; const p = low(path); put("file", p, n.t === "d" ? "folder" : p.endsWith(".log") ? inside(n).replace(STAMP, "(time)") : inside(n));
    has("attr", p, letters(n.attr)); has("owner", p, n.own && low(n.own).replace(/^.*\\/, "")); if (n.acl?.length || n.prot) put("rights", p, [n.prot ? "only" : "", ...(n.acl ?? []).map(entry).sort()].join("; ")); has("blocked", p, n.zone ? "yes" : "");
  });
  for (const [d, x] of Object.entries(s.drives ?? {})) put("drive", low(d), x.label ?? "");

  for (const v of Object.values(s.svc ?? {})) {
    const n = low(v.name); put("service", n, v.state); put("start", n, v.start); has("login", n, v.user); has("program", n, v.exe); has("label", n, v.display); has("about", n, v.desc);
    has("needs", n, [v.needs ?? []].flat().map(low).sort()); if (v.recovery) put("recovery", n, [v.recovery.reset ?? 0, (v.recovery.actions ?? []).map(a => [a.do, a.ms])]);
  }
  const P = {}; for (const p of s.procs ?? []) { const n = low(p.name).replace(/\.exe$/, ""); P[n] = (P[n] ?? 0) + 1; } for (const [n, k] of Object.entries(P)) put("process", n, k);

  for (const u of Object.values(s.users ?? {})) { const n = low(u.name); put("user", n); put("enabled", n, u.on === false ? "no" : "yes"); has("fullname", n, u.full); has("about", n, u.desc); put("password", n, u.pw ?? ""); has("expires", n, u.expires); has("forever", n, u.never); }
  for (const g of Object.values(s.groups ?? {})) { const n = low(g.name); put("group", n); has("about", n, g.desc); for (const m of g.members ?? []) put("member", `${n} ${low(m).replace(/^.*\\/, "")}`); }

  eachKey(sys, (path, k) => { const p = low(path); put("key", p); for (const v of k.v?.values() ?? []) { const id = `${p}!${low(v.n)}`; if (!TICKING.test(id.replace("!", "\\"))) put("value", id, `${v.type} ${text(v.d)}`); } });
  for (const [scope, V] of Object.entries(s.env ?? {})) for (const [n, v] of Object.entries(V ?? {})) put("env", `${low(scope)} ${low(n)}`, v);
  for (const [scope, v] of Object.entries(s.policy ?? {})) has("policy", low(scope), v);

  for (const a of s.net?.adapters ?? []) { const n = low(a.name); put("adapter", n, [a.up ? "up" : "down", a.on === false ? "off" : "on", a.dhcp ? "automatic" : "by hand"]); for (const i of a.ips ?? []) put("address", `${n} ${i.ip}/${i.len}`); has("gateway", n, a.gw); has("dns", n, a.dns); has("profile", n, a.profile); }
  for (const r of s.net?.routes ?? []) many("route", low(r.dst ?? r.to ?? r.prefix ?? text(r)), r.gw ?? r.via ?? "");
  for (const [n, p] of Object.entries(s.fw?.profiles ?? {})) put("wall", low(n), [p.on, p.in, p.out]);
  for (const r of [...s.fw?.rules ?? []].sort((a, b) => a.on === b.on ? 0 : a.on ? -1 : 1)) many("rule", low(r.display ?? r.name), ["on", "dir", "action", "profile", "proto", "lport", "rport", "laddr", "raddr", "program"].map(k => String(r[k] ?? "Any")));

  for (const h of s.smb?.shares ?? []) { const n = low(h.name); put("share", n, low(h.path)); has("about", `share ${n}`, h.desc); has("access", n, (h.access ?? []).map(a => `${low(a.who).replace(/^.*\\/, "")} ${a.type ?? "Allow"} ${a.right}`).sort()); }
  for (const m of s.smb?.maps ?? []) put("map", low(m.local ?? m.remote), low(m.remote));
  for (const t of s.tasks ?? []) {
    const n = low(`${t.path ?? "\\"}${t.name}`); put("task", n, [(t.actions ?? []).map(a => [a.exe, a.args ?? "", a.dir ?? ""]), (t.triggers ?? []).map(g => [g.kind, daily(g), g.every ?? 1, g.days ?? [], g.rep ?? null]), t.level ?? "Limited", low(t.user ?? "")]);
    put("task-on", n, t.state === "Disabled" ? "no" : "yes"); has("about", `task ${n}`, t.desc); if (t.last) put("ran", n, `result ${t.result ?? 0}`);
  }
  for (const [n, m] of Object.entries(s.mods ?? {})) put("module", low(n), m.version ?? "");
  put("host", s.host); has("domain", s.host, s.domain); put("boot", s.host, s.boot ?? 0); if (s.dead) put("dead", s.host);

  if (!pre) for (const [n, o] of others(sys)) facts(o, `${n}/`, M); return M;
}
/** What is different between two machines: the names of these facts. */
export const changed = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k));
