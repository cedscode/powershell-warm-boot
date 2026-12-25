/**
 * The network: addresses, names, ways, who answers, and which ports are open.
 *
 * `s.net.adapters` belongs to each machine. The names (`zone`) and everybody who is not a full machine (`world`) are kept once, on the main one.
 * A world entry: { name, ping, ms, tcp: [80], drop, site, off, dns }. drop: closed ports do not even say no. site: a page in web.js. dns: knows the names.
 */
import { passes } from "./firewall.js";
import { logEvent } from "./events.js";

const low = x => String(x).toLowerCase(), top = sys => sys.main ?? sys;
export const SUFFIX = "registrykey.example";
export const world = sys => top(sys).s.net.world, zoneOf = sys => top(sys).s.net.zone;

/* ---------- numbers ---------- */
export const isIp = t => /^\d{1,3}(\.\d{1,3}){3}$/.test(t) && String(t).split(".").every(x => +x < 256), isIp6 = t => /^[0-9a-f:]*:[0-9a-f:]*(%\d+)?$/i.test(t);
export const ipNum = ip => String(ip).split(".").reduce((a, x) => a * 256 + +x, 0), dotted = n => [24, 16, 8, 0].map(k => Math.floor(n / 2 ** k) % 256).join(".");
export const maskOf = len => dotted(2 ** 32 - 2 ** (32 - len)), lenOf = mask => { const m = /^(1*)0*$/.exec(ipNum(mask).toString(2).padStart(32, "0")); return isIp(mask) && m ? m[1].length : null; };
export const netOf = (ip, len) => dotted(Math.floor(ipNum(ip) / 2 ** (32 - len)) * 2 ** (32 - len)), inNet = (ip, net, len) => netOf(ip, len) === netOf(net, len);

/* ---------- this machine ---------- */
export const adapters = sys => sys.s.net.adapters, live = a => a.on !== false && a.up !== false;
/** By name or by number. */
export const adapterOf = (sys, x) => adapters(sys).find(a => typeof x === "number" || x instanceof Number ? a.idx === +x : low(a.name) === low(x)) ?? null;
export const addrs = (sys, a = null) => (a ? [a] : adapters(sys)).filter(live).flatMap(x => x.ips ?? []), myIp = sys => addrs(sys)[0]?.ip ?? "127.0.0.1";
/** Windows makes up the end of a link-local address. This one follows from the hardware address, so it never changes. */
export const linkLocal = a => { const h = [...a.mac].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, "0"), k = [...a.mac].reduce((n, c) => (Math.imul(n, 37) + c.charCodeAt(0)) >>> 0, 11).toString(16).padStart(8, "0"); return "fe80::" + [h.slice(0, 4), h.slice(4), k.slice(0, 4), k.slice(4)].map(x => x.replace(/^0+(?=.)/, "")).join(":"); };
/** Every way that leads somewhere: { dst, len, gw (null: right here), idx, src, rm, im, keep }. */
export function routes(sys) {
  const L = [["127.0.0.0", 8], ["127.0.0.1", 32], ["127.255.255.255", 32], ["224.0.0.0", 4], ["255.255.255.255", 32]].map(([dst, len]) => ({ dst, len, gw: null, idx: 1, src: "127.0.0.1", rm: 256, im: 75 }));
  for (const a of adapters(sys).filter(live)) {
    const src = a.ips?.[0]?.ip, o = { gw: null, idx: a.idx, src, rm: 256, im: a.metric ?? 25 }; if (!src) continue; if (a.gw) L.push({ ...o, dst: "0.0.0.0", len: 0, gw: a.gw, keep: !a.dhcp });
    for (const { ip, len } of a.ips) L.push({ ...o, src: ip, dst: netOf(ip, len), len }, { ...o, src: ip, dst: ip, len: 32 }, { ...o, src: ip, dst: dotted(ipNum(netOf(ip, len)) + 2 ** (32 - len) - 1), len: 32 }); L.push({ ...o, dst: "224.0.0.0", len: 4 }, { ...o, dst: "255.255.255.255", len: 32 });
    for (const r of sys.s.net.routes) if (r.idx === a.idx) L.push({ ...o, dst: r.dst.split("/")[0], len: +r.dst.split("/")[1], gw: r.gw === "0.0.0.0" ? null : r.gw, rm: r.metric ?? 256, keep: r.keep !== false, own: r });
  } return L;
}
/** The best way to an address, or null. */
export const wayTo = (sys, ip) => routes(sys).filter(r => inNet(ip, r.dst, r.len)).sort((a, b) => b.len - a.len || a.rm + a.im - b.rm - b.im)[0] ?? null;
/** The full machine behind an address, also when it is switched off. */
export const machineAt = (sys, ip) => /^127\./.test(ip) || ip === "::1" ? sys : sys.all.find(x => addrs(x).some(a => a.ip === ip)) ?? null;
/** All open doors: [{ port, proto, addr, pid, name }], sorted by port. */
export const listeners = sys => sys.s.procs.flatMap(q => (q.listen ?? []).map(l => ({ port: +l.port, proto: l.proto ?? "TCP", addr: l.addr ?? "0.0.0.0", pid: q.pid, name: q.name, by: l.by }))).sort((a, b) => a.port - b.port || a.pid - b.pid);
export const holderOf = (sys, port, proto = "TCP", ip = null) => listeners(sys).find(l => l.port === +port && l.proto === proto && (!ip || ["0.0.0.0", "::", ip].includes(l.addr) || ip === "127.0.0.1" && l.addr === "::1")) ?? null;
/** Doors and talks: what Get-NetTCPConnection shows. */
export function talks(sys) {
  const N = sys.s.net, L = []; for (const l of listeners(sys)) if (l.proto === "TCP") { if (l.addr !== "::") L.push({ la: l.addr, lp: l.port, ra: "0.0.0.0", rp: 0, state: "Listen", pid: l.pid }); if (l.addr === "::" || l.pid === 4 && l.port !== 139 || /^(svchost|lsass|services|wininit|spoolsv)$/.test(l.name)) L.push({ la: "::", lp: l.port, ra: "::", rp: 0, state: "Listen", pid: l.pid }); }
  for (const t of N.talks ?? []) { const l = holderOf(sys, t.lp); if (l && l.name === t.by && addrs(sys).length) L.push({ la: myIp(sys), lp: t.lp, ra: t.ra, rp: t.rp, state: "Established", pid: l.pid }); } N.over = (N.over ?? []).filter(t => t.until > sys.now); for (const t of N.over) L.push({ la: t.la, lp: t.lp, ra: t.ra, rp: t.rp, state: "TimeWait", pid: 0 }); return L;
}
/** A short talk leaves a trace for two minutes. */
export function trace(sys, ra, rp) { const N = sys.s.net; N.port = N.port ? (N.port - 49152 + 7) % 16000 + 49152 : 50212; (N.over ??= []).push({ la: /^127\./.test(ra) ? "127.0.0.1" : myIp(sys), lp: N.port, ra, rp, until: sys.now + 12e4 }); return N.port; }

/* ---------- names ---------- */
const HOSTS = "C:\\Windows\\System32\\drivers\\etc\\hosts", full = n => n.includes(".") ? n : `${n}.${SUFFIX}`;
export const hosts = sys => sys.fs.read(HOSTS, "").split(/\r?\n/).map(l => l.replace(/#.*/, "").trim().split(/\s+/)).filter(([ip, n]) => n && (isIp(ip) || isIp6(ip))).flatMap(([ip, ...L]) => L.map(n => ({ name: low(n), ip })));
export const servers = sys => [...new Set(adapters(sys).filter(live).flatMap(a => a.dns ?? []))];
const back = ip => ip.split(".").reverse().join(".") + ".in-addr.arpa";
/** What the name server itself knows. Follows aliases. */
function book(sys, name, type) {
  const Z = zoneOf(sys), n = low(name), of = (x, t) => Z.filter(r => low(r.name) === x && (t === "ANY" || r.type === t)).map(r => ({ ttl: 3600, ...r })); if (type === "PTR") { const a = Z.find(r => r.type === "A" && back(r.data) === n); return { recs: a ? [{ name: n, type, data: a.name, ttl: a.ttl ?? 3600 }] : [], known: !!a }; }
  const out = of(n, type); if (!out.length && type !== "CNAME") { const c = of(n, "CNAME")[0]; if (c) return { recs: [c, ...book(sys, c.data, type).recs], known: true }; } return { recs: out, known: Z.some(r => low(r.name) === n || low(r.name).endsWith("." + n)) };
}
/**
 * Ask for a name like Windows does: the hosts file, the memory, then the name server.
 * -> { recs, name, err: null | "unknown" | "nodata" | "timeout" | "noserver", server, from: "hosts" | "cache" | "dns" }
 */
export function resolve(sys, name, { type = "A", server = null, only = null } = {}) {
  let n = low(name).replace(/\.$/, ""); const N = sys.s.net, me = low(sys.s.host); if (type === "A" && isIp(n) || type === "PTR") { if (isIp(n)) { n = back(n); type = "PTR"; } } else n = full(n);
  if (!server && type === "A" && only !== "dns") { const h = hosts(sys).filter(x => x.name === low(name) || x.name === n); if (h.length) return { recs: h.map(x => ({ name: x.name, type: "A", data: x.ip, ttl: 86400 })), name: n, err: null, from: "hosts" }; if ([me, `${me}.${SUFFIX}`].includes(low(name)) && addrs(sys).length) return { recs: addrs(sys).map(x => ({ name: low(name) === me ? sys.s.host : n, type: "A", data: x.ip, ttl: 1200 })), name: n, err: null, from: "hosts" }; }
  const key = `${n}|${type}`, old = N.cache?.[key]; if (!server && only !== "dns" && old && old.until > sys.now) return { ...old, name: n, from: "cache" }; if (only === "cache") return { recs: [], name: n, err: "unknown", from: "cache" };
  const S = server ? [server] : servers(sys); if (!S.length) return { recs: [], name: n, err: "noserver" }; const at = S.map(x => isIp(x) ? x : lookup(sys, x)).find(ip => ip && (world(sys)[ip]?.dns && reach(sys, { to: ip, port: 53, proto: "UDP" }).ok)); if (!at) return { recs: [], name: n, err: "timeout", server: S[0], from: "dns" };
  const r = book(sys, n, type), out = { recs: r.recs, err: r.recs.length ? null : r.known ? "nodata" : "unknown", until: sys.now + (r.recs.length ? Math.min(...r.recs.map(x => x.ttl)) * 1000 : 3e5) }; if (!server) { N.cache ??= {}; N.cache[key] = out; } return { ...out, name: n, server: at, from: "dns" };
}
/** A name or an address -> an address, or null. */
export function lookup(sys, name) { const n = low(name).replace(/\.$/, ""); if (isIp(n)) return n; if (["localhost", ".", "", "::1"].includes(n)) return "127.0.0.1"; return resolve(sys, n).recs.find(r => r.type === "A")?.data ?? null; }
/** The full name that belongs to an address, or null. */
export const nameOf = (sys, ip) => /^127\./.test(ip) ? sys.s.host : resolve(sys, ip).recs[0]?.data ?? null;

/* ---------- can I get there? ---------- */
const wall = sys => { const p = adapters(sys).find(live)?.profile ?? "Public"; return sys.s.fw?.profiles?.[p]?.on !== false; };
/**
 * A ping (no port) or a try at a door. from: the address of somebody else who tries it. -> { ok, why, ms, ip, by, src, sys, door, host }
 * why: "noname" the name is unknown, "noroute" no way out, "blocked" the wall of this machine, "unreachable" nobody has this address,
 * "timeout" no answer (often a wall over there), "refused" somebody is there, but this door is closed.
 */
export function reach(sys, { to, port = null, proto = port ? "TCP" : "ICMPv4", from = null, program = null } = {}) {
  const own = ip => /^127\./.test(ip) || addrs(sys).some(a => a.ip === ip), away = !!from && !own(from), n = low(to).replace(/\.$/, ""), ip = !away ? lookup(sys, to) : n === "localhost" || /^127\./.test(n) ? myIp(sys) : isIp(n) ? n : book(sys, full(n), "A").recs.find(r => r.type === "A")?.data ?? null, no = (why, o) => ({ ok: false, why, ms: 0, ip, ...o }); if (!ip) return no("noname");
  if (!away && own(ip)) { if (!port) return { ok: true, ms: 0, ip, src: ip, sys }; const door = holderOf(sys, port, proto, ip); return door ? { ok: true, ms: 0, ip, src: ip, sys, door } : no("refused", { src: ip }); }
  const w = away ? { gw: null, src: from } : wayTo(sys, ip); if (!w) return no("noroute"); const src = w.src, o = { src, by: src }; if (!away && !passes(sys, { dir: "Outbound", proto, port, to: ip, program })) return no("blocked", o); const W = world(sys); if (w.gw) { const g = W[w.gw]; if (!wayTo(sys, w.gw) || wayTo(sys, w.gw).gw || !(g && !g.off) && !machineAt(sys, w.gw)) return no("unreachable", o); if (!g?.router) return no("timeout", o); /* a neighbour, but it hands nothing on */ }
  const m = machineAt(sys, ip), x = W[ip]; if (m) { if (m.s.off || m.s.dead) return no(w.gw ? "timeout" : "unreachable", o); if (!passes(m, { dir: "Inbound", proto, port, from: src })) return no("timeout", { ...o, sys: m }); if (!port) return { ok: true, ms: 0, ip, ...o, sys: m }; const door = holderOf(m, port, proto, ip); return door ? { ok: true, ms: 0, ip, ...o, sys: m, door } : no(wall(m) ? "timeout" : "refused", { ...o, sys: m }); }
  if (!x || x.off) return no(w.gw ? "timeout" : "unreachable", o); if (!port) return x.ping === false ? no("timeout", o) : { ok: true, ms: x.ms ?? 0, ip, ...o, host: x }; return (x.tcp ?? []).includes(+port) || +port === 53 && x.dns ? { ok: true, ms: x.ms ?? 0, ip, ...o, host: x } : no(x.drop || x.ping === false ? "timeout" : "refused", { ...o, host: x });
}
/** Cable in or out, or switched by command: the log hears of it. */
export function link(sys, a, up) { logEvent(sys, { log: "System", src: "e1dexpress", eid: up ? 32 : 27, level: up ? 4 : 3, msg: `${a.desc}\n Network link ${up ? "has been established at 1Gbps full duplex" : "is disconnected"}.`, data: ["", a.desc] }); }
