/** Web pages and APIs: who answers behind an address, and what comes back. */
import { answer } from "./apps.js";
import { fmtDate } from "./core/objects.js";
import { reach, trace } from "./net.js";

export const REASON = { 200: "OK", 201: "Created", 204: "No Content", 301: "Moved Permanently", 302: "Found", 304: "Not Modified", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 415: "Unsupported Media Type", 500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout" };
const HTML = "text/html; charset=utf-8", JSN = "application/json; charset=utf-8", TEXT = "text/plain; charset=utf-8", CSV = "text/csv; charset=utf-8", page = (title, body) => `<!DOCTYPE html>\n<html>\n<head><title>${title}</title></head>\n<body>\n<h1>${title}</h1>\n${body}\n</body>\n</html>\n`, json = v => JSON.stringify(v), h = x => x * 36e5;
const link = (href, text) => `<a href="${href}">${text}</a>`;

/* ---------- everybody who is not a full machine ---------- */
const FILES = {
  "tide-check.ps1": `# Tells when the next high tide comes.\n$tides = Invoke-RestMethod http://key-srv01:8080/api/tides?kind=high\n$tides | Select-Object -First 3\n`,
  "pump-check.ps1": `# Looks at the pumps of the station and counts what is running.\n$pumps = Get-Service | Where-Object Status -eq Running\n"$($pumps.Count) services are running."\n`,
  "crane-manual.txt": "HARBOUR CRANE, SHORT MANUAL\n\n1. Look up.\n2. Look down.\n3. Press the green button.\n4. Never stand on the cat.\n",
  "ships.csv": "Ship,Length,Crew,Home\nBarnacle,42,9,Port Harmony\nLimpet,18,3,Coral Bay\nPelican,61,14,Saltwater\n"
};
/** What the pages show: (path, query, request, sys) -> { status, type, body, headers }. */
export const SITES = {
  router: p => p === "/" ? { type: HTML, body: page("Lagoon Router", "<p>Everything that leaves the island goes through here.</p>\n" + link("/status", "Status")) } : p === "/status" ? { type: JSN, body: json({ name: "gw", wan: "up", provider: "Mainland Cable", clients: 9 }) } : null,
  printer: p => p === "/" ? { type: HTML, body: page("Octopus 8 Printer", "<p>Ready. Paper: full. Ink: black, always black.</p>") } : null,
  downloads: p => { const n = p.slice(1); if (p === "/") return { type: HTML, body: page("Island downloads", "<ul>\n" + Object.keys(FILES).map(f => `<li>${link("/" + f, f)}</li>`).join("\n") + "\n</ul>") }; if (p === "/old/tide-check.ps1") return { status: 301, headers: { Location: "/tide-check.ps1" } }; return FILES[n] ? { type: n.endsWith(".csv") ? CSV : TEXT, body: FILES[n] } : null; },
  gallery: p => p === "/" ? { type: HTML, body: page("PowerShell Gallery", "<p>Modules for the island. Find-Module lists them.</p>") } : null,
  weather: (p, q, r, sys) => {
    const t = Math.floor(sys.now / h(1)) * h(1), wind = x => 14 + Math.round(9 * Math.abs(Math.sin(x / h(7)))), sky = x => ["sunny", "cloudy", "rain", "wind from the east"][Math.floor(x / h(5)) % 4], iso = x => fmtDate(new Date(x), "yyyy-MM-ddTHH:mm:ss") + "+08:00";
    if (p === "/") return { type: HTML, body: page("Mainland Weather", `<p>Registry Key: ${sky(t)}, wind ${wind(t)} km/h.</p>\n${link("/api/now", "Now")} ${link("/api/forecast", "Forecast")}`) }; if (p === "/api/now") return { type: JSN, body: json({ place: "Registry Key", time: iso(t), sky: sky(t), temp: 29, wind: wind(t), waves: 1.4 }) };
    if (p === "/api/forecast") return { type: JSN, body: json([1, 2, 3, 4, 5].map(d => ({ day: fmtDate(new Date(t + h(24 * d)), "yyyy-MM-dd"), sky: sky(t + h(24 * d)), temp: 27 + d % 4, wind: wind(t + h(24 * d)) + (d === 3 ? 48 : 0), storm: d === 3 }))) }; return null;
  }
};

/* ---------- asking ---------- */
const TROUBLE = {
  noname: a => `No such host is known. (${a})`, refused: a => `No connection could be made because the target machine actively refused it. (${a})`, noroute: a => `A socket operation was attempted to an unreachable network. (${a})`, blocked: a => `An attempt was made to access a socket in a way forbidden by its access permissions. (${a})`,
  timeout: a => `A connection attempt failed because the connected party did not properly respond after a period of time, or established connection failed because connected host has failed to respond. (${a})`
}; TROUBLE.unreachable = TROUBLE.timeout;
/** "http://a:80/b?c" -> { scheme, host, port, path } or null. */
export function split(url) { const m = /^(https?):\/\/(\[[^\]]+\]|[^/:?#]+)(?::(\d+))?([^?#]*)(\?[^#]*)?/i.exec(String(url).trim()); return m ? { scheme: m[1].toLowerCase(), host: m[2], port: m[3] ? +m[3] : /s$/i.test(m[1]) ? 443 : 80, path: (m[4] || "/") + (m[5] ?? "") } : null; }
/**
 * One request. from: the address of another machine that asks, so the wall decides. -> { status, reason, type, body, headers, url, server } or { err, why }.
 * Behind a port of a full machine the program answers that listens there. Everybody else has a page in SITES.
 */
export function http(sys, { url, method = "GET", body = null, headers = {}, from = null, program = null } = {}) {
  const u = split(url), at = u && `${u.host}:${u.port}`; if (!u) return { err: "Invalid URI: The format of the URI could not be determined.", why: "url" }; const r = reach(sys, { to: u.host, port: u.port, from, program }); if (!r.ok) return { err: TROUBLE[r.why](at), why: r.why, ip: r.ip }; if (!from) trace(sys, r.ip, u.port); const H = Object.fromEntries(Object.entries({ Host: u.port === 80 ? u.host : at, ...headers }).map(([k, v]) => [k, String(v)])); let a = null;
  if (r.door) {
    const m = r.sys, q = m.s.procs.find(p => p.pid === r.door.pid), app = q?.app ?? q?.name; if (u.scheme === "https") return { err: "The SSL connection could not be established, see inner exception.", why: "ssl", ip: r.ip }; if (/^island-(web|api)$/.test(app)) a = answer(m, q, { method, path: u.path, body, headers: H }); else if ([5985, 47001].includes(u.port)) a = { status: 404, type: "text/html; charset=us-ascii", body: "<HTML><HEAD><TITLE>Not Found</TITLE></HEAD>\n<BODY><h2>Not Found</h2>\n<hr><p>HTTP Error 404. The requested resource is not found.</p>\n</BODY></HTML>\n", headers: { Server: "Microsoft-HTTPAPI/2.0" } }; else return { err: "An error occurred while sending the request.", why: "talk", ip: r.ip };
  } else { const s = SITES[r.host?.site]; if (!s) return { err: "An error occurred while sending the request.", why: "talk", ip: r.ip }; const [p, q = ""] = u.path.split("?"), x = /^(GET|HEAD)$/i.test(method) ? s(p, q, { method, body, headers: H }, sys) : { status: 405 }; a = x ?? { status: 404, type: HTML, body: page("404 Not Found", "<p>There is no such page.</p>") }; if (!a.headers?.Server) a = { ...a, headers: { Server: "nginx", ...a.headers } }; }
  const status = a.status ?? 200, text = a.body ?? "", out = { Date: fmtDate(new Date(sys.now - h(8)), "ddd, dd MMM yyyy HH:mm:ss") + " GMT", ...(a.headers ?? {}), ...(a.type ? { "Content-Type": a.type } : {}), "Content-Length": /^HEAD$/i.test(method) && a.headers?.["Content-Length"] || String(new TextEncoder().encode(text).length) };
  return { status, reason: a.reason ?? REASON[status] ?? "", type: a.type ?? "", body: /^HEAD$/i.test(method) ? "" : text, headers: out, url: String(url), ms: r.ms, ip: r.ip };
}
