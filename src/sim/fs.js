/**
 * The files of one machine. Paths ignore upper and lower case but keep the spelling they were made with.
 *   node = { t: "d" | "f", n: name, c: Map(lower name -> node) or text, ct, mt, at: times in ms, attr: "RHSA", own, acl, prot, sz, zone, zip, bin, lf }
 * Lines end with "\n" in here. size() counts them as two bytes, because Windows writes "\r\n" (not for a file with lf: true).
 * Rights are not checked in here: who wants to know asks check().
 */
import { PSError, denied, noPath } from "./core/errors.js";
import { allowed } from "./acl.js";
import * as smb from "./smb.js";

const low = s => s.toLowerCase(), enc = new TextEncoder(), BAD = /[<>:"|?*\u0000-\u001f]/;
const IO = "System.IO.", missingDir = path => new PSError(`Could not find a part of the path '${path}'.`, { id: "GetContentWriterDirectoryNotFoundError", cat: "ObjectNotFound", target: path, ex: IO + "DirectoryNotFoundException" });
export const dir = (n, now, o = {}) => ({ t: "d", n, c: new Map(), ct: now, mt: now, at: now, attr: "", ...o });
/** How many bytes a text takes on the disk. */
export const bytes = (text, lf = false) => { let n = 0; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c > 127) return enc.encode(text).length + (lf ? 0 : text.split("\n").length - 1); if (c === 10 && !lf) n++; } return text.length + n; };
const order = (a, b) => (a.t === "d" ? 0 : 1) - (b.t === "d" ? 0 : 1) || a.n.localeCompare(b.n, "en", { sensitivity: "accent" });

export class FS {
  constructor(sys) { this.sys = sys; }
  /** A full path without . and .., with \ everywhere. Nothing is looked up. */
  abs(path, cwd = "C:\\") {
    let p = String(path).trim().replace(/^(?:Microsoft\.PowerShell\.Core\\)?FileSystem::/i, "").replace(/\//g, "\\"); if (p === "~" || p.startsWith("~\\")) p = (this.sys.home ?? "C:\\Users\\ced") + p.slice(1); let root, rest, m;
    if ((m = /^\\\\([^\\]+)(?:\\([^\\]+))?(.*)$/.exec(p))) { root = `\\\\${m[1]}${m[2] ? "\\" + m[2] : ""}`; rest = m[3]; } else if ((m = /^([a-z]):(\\?)(.*)$/i.exec(p))) { root = m[1].toUpperCase() + ":"; rest = m[2] || low(cwd.slice(0, 2)) !== low(root) ? m[3] : cwd.slice(2) + "\\" + m[3]; }
    else { const c = /^(\\\\[^\\]+\\[^\\]+|[a-z]:)(.*)$/i.exec(cwd) ?? [0, "C:", "\\"]; root = c[1]; rest = p.startsWith("\\") ? p : c[2] + "\\" + p; }
    const L = []; for (const x of rest.split("\\")) if (x === "..") L.pop(); else if (x && x !== ".") L.push(x); return L.length ? `${root}\\${L.join("\\")}` : root.startsWith("\\\\") ? root : root + "\\";
  }
  parent(path) { const i = path.lastIndexOf("\\"), p = path.slice(0, i); return i < 0 || /^[a-z]:\\$/i.test(path) || /^\\\\[^\\]+(\\[^\\]+)?$/.test(path) ? "" : /^[a-z]:$/i.test(p) ? p + "\\" : p; }
  base(path) { return /^[a-z]:\\$/i.test(path) ? path : path.slice(path.lastIndexOf("\\") + 1); }
  /** Which machine and which folder a path means: shares and mapped drives lead somewhere else. */
  via(path) {
    const p = this.abs(path), map = /^[A-Z]:/.test(p) && this.sys.s.smb?.maps?.find(m => low(m.local) === low(p.slice(0, 2))), u = p.startsWith("\\\\") ? p : map ? map.remote + p.slice(2).replace(/\\$/, "") : null; if (!u) return { fs: this, path: p };
    const r = smb.uncOf?.(this.sys, u); if (!r || r.error || !r.sys) return { fs: this, path: p, error: r?.error ?? null, lost: true }; return { fs: r.sys.fs, path: r.path };
  }
  /** Walk to a node. names collects the real spelling. */
  walk(path, names) { const root = this.sys.s.drives?.[path[0].toUpperCase()]?.root; if (!root || !/^[A-Z]:/i.test(path)) return null; let n = root; for (const x of path.slice(3).split("\\")) { if (!x) continue; if (n.t !== "d") return null; n = n.c.get(low(x)); if (!n) return null; names?.push(n.n); } return n; }
  get(path) { const v = this.via(path); return v.lost ? null : v.fs.walk(v.path); }
  /** The path as it is written on the disk. */
  real(path) { const p = this.abs(path); if (p.startsWith("\\\\") || !this.sys.s.drives?.[p[0]]) return p; const L = []; return this.walk(p, L) ? `${p[0]}:\\${L.join("\\")}` : p; }
  has(path) { return !!this.get(path); }
  isDir(path) { return this.get(path)?.t === "d"; }
  isFile(path) { return this.get(path)?.t === "f"; }
  /** The text of a file. fallback: what comes when there is none; without it a missing file is an error. */
  read(path, fallback) { const n = this.get(path); if (n?.t === "f") { n.at = this.sys.now; return n.c; } if (fallback !== undefined) return fallback; if (n) throw denied(this.abs(path)); throw noPath(this.abs(path)); }
  /** The folder a new thing goes into. */
  home(path) { const v = this.via(path); if (v.lost) throw v.error instanceof PSError ? v.error : missingDir(this.abs(path)); const up = v.fs.parent(v.path), d = up ? v.fs.walk(up) : null; if (!d || d.t !== "d") throw missingDir(this.abs(path)); const n = v.fs.base(v.path); if (BAD.test(n)) throw new PSError(`The filename, directory name, or volume label syntax is incorrect. : '${this.abs(path)}'`, { id: "InvalidName", cat: "WriteError", target: path, ex: IO + "IOException" }); return { fs: v.fs, d, n, path: v.path }; }
  /** Write a file. The folder has to exist. o: { force (also over a read-only file), lf, bin, zone, sz, zip, own, attr, ct, mt } */
  write(path, text, o = {}) {
    const { force, ...more } = o, { d, n } = this.home(path), now = this.sys.now, old = d.c.get(low(n)); if (old?.t === "d" || (old?.attr?.includes("R") && !force)) throw denied(this.abs(path));
    if (old) { for (const k of ["sz", "zip", "bin", "lf"]) delete old[k]; Object.assign(old, { c: String(text), mt: now, at: now }, more); if (!old.attr.includes("A")) old.attr += "A"; return old; } const f = { t: "f", n, c: String(text), ct: now, mt: now, at: now, attr: "A", ...more }; d.c.set(low(n), f); d.mt = now; return f;
  }
  /** The same for setups: missing folders are made on the way. */
  put(path, text = "", o = {}) { const up = this.parent(this.abs(path)); if (up) this.mkdir(up); return this.write(path, text, { force: true, ...o }); }
  append(path, text, o = {}) { const n = this.get(path); if (!n) return this.write(path, text, o); if (n.t === "d" || (n.attr?.includes("R") && !o.force)) throw denied(this.abs(path)); n.c += text; n.mt = n.at = this.sys.now; if (n.sz) n.sz += bytes(text); return n; }
  /** Make a folder and everything above it. */
  mkdir(path, o = {}) { const v = this.via(path); if (v.lost) throw v.error instanceof PSError ? v.error : missingDir(this.abs(path)); const p = v.path; let n = v.fs.sys.s.drives?.[p[0].toUpperCase()]?.root; if (!n) throw new PSError(`Cannot find drive. A drive with the name '${p[0]}' does not exist.`, { id: "DriveNotFound", cat: "ObjectNotFound", target: p[0], ex: "System.Management.Automation.DriveNotFoundException" }); for (const x of p.slice(3).split("\\").filter(Boolean)) { let k = n.c.get(low(x)); if (!k) { if (BAD.test(x)) throw new PSError(`The filename, directory name, or volume label syntax is incorrect. : '${p}'`, { cat: "WriteError", ex: IO + "IOException" }); k = dir(x, this.sys.now, o); n.c.set(low(x), k); n.mt = this.sys.now; } else if (k.t !== "d") throw new PSError(`An item with the specified name ${p} already exists.`, { id: "DirectoryExist", cat: "ResourceExists", target: p, ex: IO + "IOException" }); n = k; } return n; }
  /** Take a node away, with everything in it. */
  remove(path) { const v = this.via(path), up = v.lost ? "" : v.fs.parent(v.path), d = up ? v.fs.walk(up) : null; if (!d?.c?.delete?.(low(v.fs.base(v.path)))) return false; d.mt = this.sys.now; return true; }
  /** Give a node a new place and a new name. to: the full new path. */
  move(from, to) { const n = this.get(from); if (!n) throw noPath(this.abs(from)); const t = this.home(to), k = low(t.n); if (t.d.c.has(k) && t.d.c.get(k) !== n) throw new PSError(n.t === "d" ? `Cannot create '${this.abs(to)}' because a file or directory with the same name already exists.` : "Cannot create a file when that file already exists.", { id: "MoveFileInfoItemIOError", cat: "WriteError", target: from, ex: IO + "IOException" }); this.remove(from); n.n = t.n; t.d.c.set(k, n); t.d.mt = this.sys.now; return n; }
  /** Copy a node. A file over a file replaces its text, a folder into a folder adds to it. deep: false copies an empty folder. */
  copy(from, to, { deep = true, force = false } = {}) {
    const n = this.get(from); if (!n) throw noPath(this.abs(from)); const now = this.sys.now; if (n.t === "f") { const { t, n: name, c, ct, at, attr, own, acl, prot, ...rest } = n; return this.write(to, c, { force, ...rest, attr: attr.includes("A") ? attr : attr + "A", ...(this.has(to) ? {} : { ct: now }) }); }
    const kids = [...n.c.values()], d = this.isDir(to) ? this.get(to) : (() => { const h = this.home(to), x = dir(h.n, now); h.d.c.set(low(h.n), x); return x; })(); if (deep) for (const k of kids) if (k !== d) this.copy(`${this.abs(from)}\\${k.n}`, `${this.abs(to)}\\${k.n}`, { deep, force }); return d;
  }
  /** What is in a folder: [{ path, node }], folders first, then by name. */
  list(path) { const n = this.get(path); if (n?.t !== "d") return []; const p = this.abs(path), at = p.endsWith("\\") ? p : p + "\\"; return [...n.c.values()].sort(order).map(node => ({ path: at + node.n, node })); }
  /** Everything below a folder, level by level inside each folder, as Get-ChildItem -Recurse does it. depth: how many levels further down */
  tree(path, depth = Infinity) { const out = [], go = (p, d) => { const L = this.list(p); out.push(...L); if (d > 0) for (const x of L) if (x.node.t === "d") go(x.path, d - 1); }; go(path, depth); return out; }
  size(node) { if (!node) return 0; if (node.t === "d") { let n = 0; for (const k of node.c.values()) n += this.size(k); return n; } return node.sz ?? bytes(node.c, node.lf || node.bin); }
  /** Free bytes on a drive. `used` of the drive stands for all the system files that nobody can see. */
  free(letter) { const d = this.sys.s.drives?.[letter[0].toUpperCase()]; return d ? Math.round(Math.max(0, d.size - (d.used ?? 0) - this.size(d.root))) : 0; }
  /** May this user do that? right: "read" | "write" | "modify" | "full" | "run". Throws "Access … is denied". */
  /** Whoever writes a file that does not exist yet needs the right to do so in its folder. The error names the file all the same. */
  check(user, path, right) { let at = path; if (right === "write" && !this.has(path)) { at = this.parent(path); while (at && !this.has(at)) at = this.parent(at); if (!at) return; } const v = this.via(at); if (!v.lost && !allowed(v.fs.sys, user, v.path, right)) throw denied(this.abs(path)); }
}
