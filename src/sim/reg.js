/** The registry of one machine. A key is { n: name, k: Map(lower -> key), v: Map(lower -> { n, type, d }), t: last write }. */
import { PSError } from "./core/errors.js";
import { long } from "./core/objects.js";

const low = s => String(s).toLowerCase(), HIVES = { hklm: "HKLM", hkey_local_machine: "HKLM", hkcu: "HKCU", hkey_current_user: "HKCU", hku: "HKU", hkey_users: "HKU", hkcr: "HKCR", hkey_classes_root: "HKCR" };
export const LONG = { HKLM: "HKEY_LOCAL_MACHINE", HKCU: "HKEY_CURRENT_USER", HKU: "HKEY_USERS", HKCR: "HKEY_CLASSES_ROOT" };
/** HKLM:\SOFTWARE\X, HKLM\SOFTWARE\X and Registry::HKEY_LOCAL_MACHINE\SOFTWARE\X are the same place: { hive, keys, short, long }, or null. */
export function regPath(path) {
  const m = /^([^:\\]+):?\\?(.*)$/.exec(String(path).replace(/^(?:microsoft\.powershell\.core\\)?registry::/i, "").replace(/\//g, "\\")), hive = m && HIVES[low(m[1])]; if (!hive) return null; const L = []; for (const x of m[2].split("\\")) if (x === "..") L.pop(); else if (x && x !== ".") L.push(x); return { hive, keys: L, short: `${hive}:\\${L.join("\\")}`, long: [LONG[hive], ...L].join("\\") };
}
/** These keys are the permanent environment. They are the same thing as sys.s.env, seen from another side. */
const LIVE = { "HKCU\\environment": "User", "HKLM\\system\\currentcontrolset\\control\\session manager\\environment": "Machine" }, liveOf = P => LIVE[[P.hive, ...P.keys.map(low)].join("\\")];
/** The key at a path, or null. make: create what is missing. */
export function regKey(sys, path, { make = false } = {}) {
  const P = regPath(path); let k = P && sys.s.reg?.[P.hive]; if (!k) return null; for (const n of P.keys) { let x = k.k.get(low(n)); if (!x) { if (!make) return null; x = { n, k: new Map(), v: new Map(), t: sys.now }; k.k.set(low(n), x); k.t = sys.now; } k = x; }
  const e = liveOf(P); if (e) k.v = new Map(Object.entries(sys.s.env[e] ?? {}).map(([n, d]) => [low(n), { n, type: /%/.test(d) || low(n) === "path" ? "ExpandString" : "String", d }])); return k;
}
/** The path with the spelling of the registry itself. */
export function regReal(sys, path) { const P = regPath(path); let k = P && sys.s.reg?.[P.hive]; if (!k) return null; const L = []; for (const n of P.keys) { k = k.k.get(low(n)); if (!k) return null; L.push(k.n); } return regPath(`${P.hive}:\\${L.join("\\")}`); }
/** A stored value the way PowerShell hands it out. */
export function regValue(sys, v) { if (!v) return undefined; if (v.type === "ExpandString") return String(v.d).replace(/%([^%]+)%/g, (x, n) => ({ systemroot: "C:\\Windows", windir: "C:\\Windows", programfiles: "C:\\Program Files", userprofile: "C:\\Users\\ced", systemdrive: "C:" })[low(n)] ?? x); if (v.type === "QWord") return long(v.d); return Array.isArray(v.d) ? [...v.d] : v.d; }
/** undefined when the key or the value does not exist. "(default)" is the value without a name. */
export const regGet = (sys, path, name) => regValue(sys, regKey(sys, path)?.v.get(low(name === "(default)" ? "" : name)));
export function regSet(sys, path, name, value, type) {
  const k = regKey(sys, path, { make: true }), n = name === "(default)" ? "" : name; if (!k) return false; const old = k.v.get(low(n)), T = type ?? old?.type ?? (Array.isArray(value) ? "MultiString" : typeof value === "number" || value instanceof Number ? "DWord" : "String"); let d = value;
  if (T === "DWord" || T === "QWord") { d = typeof value === "string" && /^0x[0-9a-f]+$/i.test(value) ? parseInt(value, 16) : Number(value === "" || value === null ? 0 : value); if (!Number.isFinite(d) || !Number.isInteger(d) || T === "DWord" && (d > 4294967295 || d < -2147483648)) throw new PSError("The type of the value object did not match the specified RegistryValueKind or the object could not be properly converted.", { id: "System.ArgumentException", cat: "InvalidArgument", ex: "System.ArgumentException" }); if (T === "DWord") d |= 0; } else if (T === "MultiString") d = [].concat(value ?? []).map(String); else if (T === "Binary") d = [].concat(value ?? []).map(Number); else d = Array.isArray(value) ? value.join(" ") : String(value ?? "");
  k.v.set(low(n), { n: old?.n ?? n, type: T, d }); k.t = sys.now; const e = liveOf(regPath(path)); if (e) sys.s.env[e] = Object.fromEntries([...k.v.values()].map(v => [v.n, v.d])); return true;
}
/** Take away one value, or the whole key when no name is given. */
export function regDel(sys, path, name) {
  const P = regPath(path); if (name === undefined || name === null) { if (!P?.keys.length) return false; const up = regKey(sys, `${P.hive}:\\${P.keys.slice(0, -1).join("\\")}`); if (!up?.k.delete(low(P.keys.at(-1)))) return false; up.t = sys.now; return true; }
  const k = regKey(sys, path); if (!k?.v.delete(low(name === "(default)" ? "" : name))) return false; k.t = sys.now; const e = liveOf(P); if (e) sys.s.env[e] = Object.fromEntries([...k.v.values()].map(v => [v.n, v.d])); return true;
}
