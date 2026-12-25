/** The programs of the island: what each one needs to start, what it writes into the log when it cannot, and what it answers. */
import { fmtDate } from "./core/objects.js";
import { allowed } from "./acl.js";
import { logEvent } from "./events.js";

export const BIN = "C:\\Island\\bin", WEB = "C:\\Island\\Web", POST = "C:\\Island\\Radio\\messages.json";
/**
 * name of the program: { title, conf: the settings it comes with (they stand next to the program: C:\Island\bin\island-web.json), folders: settings that name a folder, files: settings that name a file whose folder has to be there, load, ws }
 * optional: it also runs without a settings file.
 */
export const APPS = {
  "turbine-monitor": { title: "Turbine Monitor", conf: { interval: 5, turbines: 3, maxRpm: 1800, output: "C:\\Island\\Turbine\\output.csv" }, files: ["output"], numbers: { interval: [1, 3600], turbines: [1, 9] }, load: 0.066, ws: 148, handles: 612, hello: c => `Watching ${c.turbines} turbines, every ${c.interval} seconds.` },
  "radio-relay": { title: "Radio Relay", conf: { port: 7070, station: "KEY-1", log: "C:\\Island\\Radio\\calls.log" }, files: ["log"], numbers: { port: [1, 65535] }, load: 0.0021, ws: 41, handles: 287, hello: c => `Station ${c.station} is listening on port ${c.port}.` },
  "tide-gauge": { title: "Tide Gauge", conf: { interval: 60, output: "C:\\Island\\Harbour\\tides.csv" }, files: ["output"], numbers: { interval: [1, 3600] }, load: 0.0008, ws: 22, handles: 164, hello: c => `Measuring every ${c.interval} seconds.` },
  "island-web": { title: "Island Web", conf: { port: 80, root: WEB, index: "index.html" }, folders: ["root"], numbers: { port: [1, 65535] }, load: 0.00062, ws: 63, handles: 418, hello: c => `Serving ${c.root} on port ${c.port}.` },
  "island-api": { title: "Island API", conf: { port: 8080, key: "shell-64" }, numbers: { port: [1, 65535] }, load: 0.00055, ws: 87, handles: 455, hello: c => `Listening on port ${c.port}.` },
  "reef-pump": { title: "Reef Pump", conf: { litres: 400 }, optional: true, numbers: { litres: [1, 9999] }, load: 0.012, ws: 18, handles: 131, hello: c => `Pumping ${c.litres} litres a minute.` },
  "lantern-keeper": { title: "Lantern Keeper", conf: { lanterns: 24 }, optional: true, load: 0.0004, ws: 16, handles: 118, hello: c => `Looking after ${c.lanterns} lanterns.` }
};
/** Programs in C:\Island\bin that are no services. load: how many cores they keep busy. ends: after so many ms they are done. */
export const TOOLS = { "shell-counter": { title: "Shell Counter", load: 0.97, ws: 36 }, "tide-printer": { title: "Tide Printer", load: 0.02, ws: 12, ends: 4000 } };
/** What a program is like when somebody starts it by hand and not as a service. */
export const asProgram = name => { const n = String(name).toLowerCase(), t = TOOLS[n] ?? APPS[n]; return t ? { desc: t.title, company: "Registry Key Power Station", ver: "2.1.0.0", load: t.load, ws: t.ws * 1048576, ...(t.ends ? { ends: t.ends } : {}) } : null; };
const fileOf = s => { const t = String(s.exe ?? "").trim(), q = /^"([^"]+)"/.exec(t); return q ? q[1] : /^(.+?\.exe)(?=\s|$)/i.exec(t)?.[1] ?? t; };
/** Which of the programs a service runs, or null. */
export const appOf = s => { const n = fileOf(s).split("\\").pop().replace(/\.exe$/i, "").toLowerCase(); return Object.hasOwn(APPS, n) ? n : null; };
/** Where the settings of a service stand. */
export const confPath = s => s.conf ?? (appOf(s) ? fileOf(s).replace(/\.exe$/i, ".json") : null);

/** Reads JSON strictly and says where it breaks: { v } or { line, col, why }. */
export function readJson(text) {
  const t = String(text).replace(/^\uFEFF/, ""); let i = 0; const bad = why => { const up = t.slice(0, i); throw { line: up.split("\n").length, col: i - up.lastIndexOf("\n"), why }; }, sp = () => { while (/[ \t\r\n]/.test(t[i] ?? "")) i++; }, seen = () => i >= t.length ? "the file ends too early" : `'${t[i]}' was not expected here`;
  const word = () => { const m = /^"((?:[^"\\\n]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*)"/.exec(t.slice(i)); if (!m) { const e = /^"[^"\n]*\\[^"\\/bfnrtu]/.exec(t.slice(i)); if (e) { i += e[0].length - 2; bad("a single backslash. In JSON a backslash is written twice: C:\\\\Island"); } bad("a text without its closing quote"); } i += m[0].length; return JSON.parse(m[0]); };
  const value = () => {
    sp(); const c = t[i]; if (c === "{") { const o = {}; i++; sp(); if (t[i] === "}") { i++; return o; } for (;;) { sp(); if (t[i] !== "\"") bad(t[i] === "}" ? "a comma too many in front of '}'" : i >= t.length ? "the closing '}' is missing" : `a name in double quotes was expected, not '${t[i]}'`); const k = word(); sp(); if (t[i] !== ":") bad(`a colon is missing after "${k}"`); i++; o[k] = value(); sp(); if (t[i] === ",") { i++; continue; } if (t[i] === "}") { i++; return o; } bad(i >= t.length ? "the closing '}' is missing" : t[i] === "\"" ? "a comma is missing in front of this" : seen()); } }
    if (c === "[") { const L = []; i++; sp(); if (t[i] === "]") { i++; return L; } for (;;) { sp(); if (t[i] === "]") bad("a comma too many in front of ']'"); L.push(value()); sp(); if (t[i] === ",") { i++; continue; } if (t[i] === "]") { i++; return L; } bad(i >= t.length ? "the closing ']' is missing" : "a comma is missing in front of this"); } }
    if (c === "\"") return word(); const m = /^(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)(?![\w.])/.exec(t.slice(i)); if (!m) bad(seen()); i += m[0].length; return JSON.parse(m[0]);
  };
  try { sp(); const v = value(); sp(); if (i < t.length) bad(seen()); return { v }; } catch (e) { if (e?.why) return e; throw e; }
}

/** The process that holds a port, or null. */
export const holder = (sys, port, proto = "TCP") => sys.s.procs.find(p => p.listen.some(l => l.port === +port && l.proto === proto)) ?? null;
/**
 * Everything a program looks at before it runs: { proc } with what its process is like, or { fail: { eid, msg } }. The reason is in the Application log by then.
 * It works for the programs above and for every service that names its needs itself: conf, port, files: [...], folders: [...], broken: "a sentence" (it always fails with this).
 * Event ids: 1000 started, 1001 stopped, 1010 settings missing, 1011 not valid JSON, 1012 a setting is wrong, 1020 port in use, 1021 file or folder missing, 1022 no access, 1013 broken.
 */
export function prepare(sys, s, who = "SYSTEM", quiet = false) {
  const app = s.app ?? appOf(s), A = APPS[app], path = confPath(s), log = (eid, level, msg) => logEvent(sys, { log: "Application", src: s.name, eid, level, msg, data: [msg] }); let c = { ...(A?.conf ?? {}) };
  const no = (eid, msg) => { const m = `${s.display} could not start. ${msg}`; log(eid, 2, m); return { fail: { eid, msg: m } }; };
  if (path && !(A?.optional && !sys.fs.isFile(path))) {
    if (!sys.fs.isFile(path)) { if (!quiet) return no(1010, `The settings file ${path} is missing.`); } else {
      if (!quiet && !allowed(sys, who, path, "read")) return no(1022, `The account ${who} may not read ${path}. Access is denied.`); const r = readJson(sys.fs.read(path, "")); if (r.why) { if (!quiet) return no(1011, `The settings file ${path} is not valid JSON. Line ${r.line}, column ${r.col}: ${r.why}.`); } else if (typeof r.v !== "object" || !r.v || Array.isArray(r.v)) { if (!quiet) return no(1011, `The settings file ${path} should hold one object, in curly brackets.`); } else {
        for (const k of Object.keys(c)) if (!quiet && !A?.optional && k !== "key" && !(k in r.v)) return no(1012, `The setting "${k}" is missing in ${path}.`); c = { ...c, ...r.v }; for (const [k, [a, b]] of Object.entries(A?.numbers ?? {})) if (!quiet && !(Number.isInteger(c[k]) && c[k] >= a && c[k] <= b)) return no(1012, `The setting "${k}" in ${path} has to be a whole number from ${a} to ${b}, but it is ${JSON.stringify(c[k])}.`);
      }
    }
  }
  if (!quiet) {
    if (s.broken) return no(s.brokenId ?? 1013, s.broken); for (const f of [...(A?.folders ?? []).map(k => c[k]), ...(s.folders ?? [])]) { if (!sys.fs.isDir(f)) return no(1021, `The folder ${f} does not exist.`); if (!allowed(sys, who, f, "read")) return no(1022, `The account ${who} may not read the folder ${f}. Access is denied.`); }
    for (const f of (A?.files ?? []).map(k => c[k])) { const up = sys.fs.parent(f); if (!sys.fs.isDir(up)) return no(1021, `The folder ${up} does not exist.`); if (!allowed(sys, who, sys.fs.has(f) ? f : up, "write")) return no(1022, `The account ${who} may not write to ${f}. Access is denied.`); } for (const f of s.files ?? []) { if (!sys.fs.has(f)) return no(1021, `The file ${f} does not exist.`); if (!allowed(sys, who, f, "read")) return no(1022, `The account ${who} may not read ${f}. Access is denied.`); }
  }
  const port = c.port ?? s.port, h = port ? holder(sys, port) : null; if (h && !quiet) return no(1020, `Port ${port} is already in use by ${h.name} (process ${h.pid}). Stop that program, or choose another port${path ? ` in ${path}` : ""}.`);
  if (A && !quiet) log(1000, 4, `${A.title} 2.1.0 started. ${A.hello(c)}`); if (!A) return { proc: port ? { listen: [port], conf: { port } } : {} };
  return { proc: { app, conf: c, load: s.load ?? A.load, ws: s.ws ?? A.ws * 1048576, handles: A.handles, desc: A.title, company: "Registry Key Power Station", ver: "2.1.0.0", ...(port ? { listen: [port] } : {}) } };
}

/* ---------- what the web programs answer ---------- */
const TYPE = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", txt: "text/plain; charset=utf-8", log: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", json: "application/json; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", xml: "application/xml; charset=utf-8", ps1: "text/plain; charset=utf-8", png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", ico: "image/x-icon", zip: "application/zip", exe: "application/octet-stream" };
const WORD = { 200: "OK", 201: "Created", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 415: "Unsupported Media Type", 500: "Internal Server Error" };
/** The ten huts, as the API knows them. The megawatts add up to 64. */
export const HUTS = [["Jetty", 3, null], ["Pump House", 8, null], ["Radio Hut", 4, "bea"], ["Harbour Office", 3, "odette"], ["Workshop", 7, null], ["Turbine Hall", 12, "rafi"], ["Key Cabinet", 2, "tala"], ["Cable Hut", 5, null], ["Lighthouse", 9, "kimo"], ["Storm Wall", 11, null]].map(([name, megawatts, keeper], i) => ({ id: i + 1, name, megawatts, keeper }));
const iso = t => fmtDate(new Date(t), "yyyy-MM-ddTHH:mm:sszzz");
/** The next eight high and low waters. Always the same for the same time. */
export function tides(now) { const H = 6.21 * 36e5, first = Date.UTC(2026, 5, 21, 3, 32), n = Math.ceil((now - first) / H); return Array.from({ length: 8 }, (_, i) => { const k = n + i, high = ((k % 2) + 2) % 2 === 0; return { time: iso(first + k * H), kind: high ? "high" : "low", metres: Math.round((high ? 1.72 + 0.14 * Math.sin(k * 0.45) : 0.41 + 0.11 * Math.cos(k * 0.45)) * 100) / 100 }; }); }
const page = (status, text) => ({ status, type: TYPE.html, body: `<!DOCTYPE html>\n<html>\n<head><title>${status} ${WORD[status]}</title></head>\n<body>\n<h1>${status} ${WORD[status]}</h1>\n<p>${text}</p>\n</body>\n</html>\n` });
const owner = (sys, proc) => proc.user ?? "SYSTEM";

function web(sys, proc, { method, path }) {
  if (!/^(GET|HEAD)$/.test(method)) return page(405, "This server only shows pages."); const c = proc.conf ?? APPS["island-web"].conf; let rel; try { rel = decodeURIComponent(path.split("?")[0]); } catch { return page(400, "That address makes no sense."); }
  const parts = []; for (const x of rel.split(/[\\/]/)) if (x === "..") parts.pop(); else if (x && x !== ".") parts.push(x); let f = [c.root, ...parts].join("\\"); if (!sys.fs.isDir(c.root)) return page(500, "The folder with the pages is gone."); if (sys.fs.isDir(f)) { if (!sys.fs.isFile(`${f}\\${c.index}`)) return page(sys.fs.isDir(f) && parts.length === 0 || !allowed(sys, owner(sys, proc), f, "read") ? 403 : 404, parts.length ? "There is no page here." : `There is no ${c.index} in this folder, and the server does not list files.`); f += `\\${c.index}`; }
  if (!sys.fs.isFile(f)) return page(404, `There is no ${parts.join("/")} on this island.`); if (!allowed(sys, owner(sys, proc), f, "read")) return page(403, "The web server may not read this file."); return { status: 200, type: TYPE[f.split(".").pop().toLowerCase()] ?? "application/octet-stream", body: sys.fs.read(f, "") };
}
const json = (status, v) => ({ status, type: TYPE.json, body: JSON.stringify(v) });
/** Messages that came in over POST /api/messages. They stand in a file, so they survive a restart. */
export const messages = sys => { const r = sys.fs.isFile(POST) ? readJson(sys.fs.read(POST, "[]") || "[]") : { v: [] }; return Array.isArray(r.v) ? r.v : []; };
function api(sys, proc, { method, path, body, headers }) {
  const [p, q = ""] = path.split("?"), at = p.toLowerCase().replace(/(.)\/+$/, "$1"), H = Object.fromEntries(Object.entries(headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)])), c = proc.conf ?? {}, arg = Object.fromEntries(q.split("&").filter(Boolean).map(x => x.split("=").map(y => { try { return decodeURIComponent(y); } catch { return y; } }))), get = /^(GET|HEAD)$/.test(method), only = () => json(405, { error: `${method} does not work here.` });
  if (at === "/" || at === "/api") return get ? json(200, { name: "Island API", version: "2.1.0", paths: ["/api/status", "/api/huts", "/api/tides", "/api/messages", "/api/log"] }) : only();
  if (at === "/api/status") { const m = sys.s.svc?.turbinemonitor; return get ? json(200, { station: "Registry Key", status: m?.state === "Running" ? "ok" : "warning", turbineMonitor: (m?.state ?? "missing").toLowerCase(), turbines: 3, demandMegawatts: 64, storm: true, time: iso(sys.now), version: "2.1.0" }) : only(); }
  if (at === "/api/huts") return get ? json(200, arg.name ? HUTS.filter(h => h.name.toLowerCase().includes(arg.name.toLowerCase())) : HUTS) : only(); const one = /^\/api\/huts\/(\d+)$/.exec(at); if (one) { const h = HUTS[+one[1] - 1]; return !get ? only() : h ? json(200, h) : json(404, { error: `There is no hut ${one[1]}.` }); }
  if (at === "/api/tides") return get ? json(200, tides(sys.now).filter(t => !arg.kind || t.kind === arg.kind.toLowerCase())) : only();
  if (at === "/api/log") return !get ? only() : H["x-island-key"] !== c.key ? json(401, { error: "This needs the header X-Island-Key with the right key." }) : json(200, [{ day: "2026-06-18", entry: "Updates installed. One restart." }, { day: "2026-06-19", entry: "Wind from the east. Turbine 3 shakes a little." }, { day: "2026-06-20", entry: "Last ferry left at 17:40. The admin was on it." }]);
  if (at === "/api/messages") {
    if (get) return json(200, messages(sys)); if (method !== "POST") return only(); if (!/json/i.test(H["content-type"] ?? "")) return json(415, { error: "Please send application/json.", got: H["content-type"] ?? "nothing" }); const r = readJson(body ?? ""); if (r.why || !r.v || typeof r.v !== "object" || Array.isArray(r.v)) return json(400, { error: `The body is not a JSON object${r.why ? `: ${r.why}` : ""}.` });
    const low = Object.fromEntries(Object.entries(r.v).map(([k, v]) => [k.toLowerCase(), v])); if (!low.text) return json(400, { error: "A message needs a \"text\"." }); const L = messages(sys), m = { id: L.reduce((a, x) => Math.max(a, x.id ?? 0), 0) + 1, from: String(low.from ?? "unknown"), text: String(low.text), time: iso(sys.now) }; sys.fs.put(POST, JSON.stringify([...L, m], null, 2) + "\n"); return json(201, m);
  }
  return json(404, { error: "There is nothing here.", path: p });
}
/** One request to a web program of the island: { method, path, body, headers } -> { status, type, body, headers }. */
export function answer(sys, proc, { method = "GET", path = "/", body = null, headers = {} } = {}) {
  const m = method.toUpperCase(), app = proc.app ?? proc.name, r = app === "island-api" ? api(sys, proc, { method: m, path, body, headers }) : app === "island-web" ? web(sys, proc, { method: m, path }) : page(404, "Nobody is home."); const text = m === "HEAD" ? "" : r.body;
  return { status: r.status, reason: WORD[r.status] ?? "", type: r.type, body: text, headers: { Date: fmtDate(new Date(sys.now - 8 * 36e5), "r"), Server: `${APPS[app]?.title.replace(" ", "") ?? "Island"}/2.1.0`, "Content-Type": r.type, "Content-Length": String(new TextEncoder().encode(r.body).length), ...(r.headers ?? {}) } };
}
