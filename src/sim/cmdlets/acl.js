/** Get-Acl, Set-Acl, icacls and takeown. */
import { isWild, str, wild } from "../core/objects.js";
import { PSError } from "../core/errors.js";
import { cmdlet, native } from "../core/registry.js";
import { principal } from "../accounts.js";
import { aclObj, aclOf, allowed, flagsOf, grant, maskOf, protect, putAcl, regAclObj, reset, revoke, rightsLetters, setOwner } from "../acl.js";
import * as providers from "../providers.js";

const M = "Microsoft.PowerShell.Security", REG = /^(HK\w\w:|HKEY_|Registry::|Microsoft\.PowerShell\.Core\\Registry::)/i, OTHER = /^(Env|Alias|Function|Variable|Cert|WSMan):/i;
/** What -Path or -LiteralPath means: full paths. A missing one becomes a red line. */
async function paths(c, id) {
  const lit = c.p.LiteralPath !== undefined, out = []; for (const x of [].concat(c.p.LiteralPath ?? c.p.Path ?? [c.sh.cwd])) {
    const t = str(x).replace(/^Microsoft\.PowerShell\.Core\\FileSystem::/i, ""); if (OTHER.test(t)) { c.err("Cannot perform the operation because it is not supported on the object found in path " + t + ".", { id: "GetAcl_OperationNotSupported", cat: "NotImplemented", target: t }); continue; }
    try { if (providers.resolve && (REG.test(t) || !lit && isWild(t))) { out.push(...await providers.resolve(c, t, { literal: lit })); continue; } } catch (e) { if (!(e instanceof PSError)) throw e; e.id = id; c.err(e); continue; }
    const p = c.path(t); if (!lit && isWild(p)) { const up = c.sys.fs.parent(p), re = wild(c.sys.fs.base(p)); out.push(...c.sys.fs.list(up).filter(n => re.test(n.node.n)).map(n => n.path)); continue; } if (c.sys.fs.has(p)) out.push(c.sys.fs.real(p)); else c.err(`Cannot find path '${p}' because it does not exist.`, { id, cat: "ObjectNotFound", target: null, ex: "System.Management.Automation.ItemNotFoundException" });
  }
  const f = k => c.p[k]?.map(x => wild(str(x))), inc = f("Include"), exc = f("Exclude"); return out.filter(p => { const n = c.sys.fs.base(p); return (!inc || inc.some(r => r.test(n))) && !exc?.some(r => r.test(n)); });
}
/** Everything below a folder in the order of the old programs: by name, and into every folder at once. */
const below = (fs, p) => fs.list(p).sort((a, b) => a.node.n.toLowerCase() < b.node.n.toLowerCase() ? -1 : 1).flatMap(x => [x.path, ...(x.node.t === "d" ? below(fs, x.path) : [])]);
const noRight = (c, p, cmd) => c.err("Attempted to perform an unauthorized operation.", { id: `System.UnauthorizedAccessException,Microsoft.PowerShell.Commands.${cmd}Command`, cat: "PermissionDenied", target: p, ex: "System.UnauthorizedAccessException" });
cmdlet("Get-Acl", {
  module: M, syn: "Shows who may do what with a file, a folder or a registry key.", set: "ByPath",
  params: { Path: "string[] 0 pipe prop in=ByPath", LiteralPath: "string[] prop alias=PSPath,LP in=ByLiteralPath", Audit: "switch", Filter: "string", Include: "string[]", Exclude: "string[]" }, real: ["InputObject", "AllCentralAccessPolicies"],
  about: { Path: "The file or folder. Without it: the folder you are in.", LiteralPath: "The same, taken letter by letter.", Audit: "Shows the audit rules as well.", Filter: "Only names that fit.", Include: "Only these of them.", Exclude: "All but these." },
  ex: [["Get-Acl C:\\Island", "Shows the owner and the rights."], ["(Get-Acl C:\\Island\\Radio).Access", "Shows every rule by itself."], ["Get-Acl C:\\Island | Format-List", "Shows everything."]],
  async process(c) { for (const p of await paths(c, "GetAcl_PathNotFound_Exception")) { if (REG.test(p)) { await c.out(regAclObj(c.sys, p)); continue; } if (c.p.Filter && !wild(c.p.Filter).test(c.sys.fs.base(p))) continue; if (!allowed(c.sys, c.sh, p, "look")) { noRight(c, p, "GetAcl"); continue; } await c.out(aclObj(c.sys, p)); } }
});
cmdlet("Set-Acl", {
  module: M, syn: "Writes rights onto files and folders.", set: "ByPath", risky: true,
  params: { Path: "string[] 0 must prop in=ByPath", LiteralPath: "string[] must prop alias=PSPath,LP in=ByLiteralPath", AclObject: "object 1 must pipe prop", Passthru: "switch", Filter: "string", Include: "string[]", Exclude: "string[]" }, real: ["InputObject", "ClearCentralAccessPolicy", "CentralAccessPolicy"],
  about: { Path: "The file or folder that gets the rights.", LiteralPath: "The same, taken letter by letter.", AclObject: "The rights, from Get-Acl.", Passthru: "Hands the rights on.", Filter: "Only names that fit.", Include: "Only these of them.", Exclude: "All but these." },
  ex: [["$acl = Get-Acl C:\\Island\\Radio\n$acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new('bea', 'Modify', 'Allow'))\nSet-Acl C:\\Island\\Radio $acl", "Reads the rights, adds one and writes them back."], ["Get-Acl C:\\Island\\a.txt | Set-Acl C:\\Island\\b.txt", "Copies the rights of one file to another."]],
  async process(c) {
    const o = c.p.AclObject; if (!o?.sec) c.fail("Cannot bind argument to parameter 'AclObject' because it is not a security descriptor. Get-Acl makes one.", { id: "SetAcl_AclObject", cat: "InvalidArgument", target: o, ex: "System.ArgumentException" }); for (const p of await paths(c, "SetAcl_PathNotFound_Exception")) {
      if (REG.test(p) || o.sec.reg) { c.err("This server cannot change the rights of registry keys.", { id: "NotHere", cat: "NotImplemented", target: p }); continue; } if (c.p.Filter && !wild(c.p.Filter).test(c.sys.fs.base(p))) continue; if (!await c.should(p, "Set-Acl")) continue; if (!allowed(c.sys, c.sh, p, "change")) { noRight(c, p, "SetAcl"); continue; } const was = principal(c.sys, aclOf(c.sys, p).owner)?.sid, want = principal(c.sys, o.sec.owner)?.sid;
      if (want && was !== want && c.sh.elevated === false && want !== principal(c.sys, c.sh.user)?.sid) { c.err("The security identifier is not allowed to be the owner of this object.", { id: "System.InvalidOperationException,Microsoft.PowerShell.Commands.SetAclCommand", cat: "InvalidOperation", target: p, ex: "System.InvalidOperationException" }); continue; } putAcl(c.sys, p, o); if (c.p.Passthru) await c.out(aclObj(c.sys, p));
    }
  }
});

/* ---------- icacls ---------- */
const USAGE = ["", "ICACLS name [/grant[:r] Sid:perm[...]] [/deny Sid:perm [...]]", "       [/remove[:g|:d]] Sid[...]] [/T] [/C] [/Q]", "    shows the rights, gives them, denies them or takes them away.", "", "ICACLS name /setowner user [/T] [/C] [/Q]", "    changes the owner.", "", "ICACLS name /reset [/T] [/C] [/Q]", "    goes back to the rights that come from the folder above.", "", "ICACLS name /inheritance:e|d|r", "    e - switches the rights from above on", "    d - switches them off and copies them", "    r - removes them", "", "    perm is a simple right:", "        N - no access", "        F - full access", "        M - modify access", "        RX - read and execute access", "        R - read-only access", "        W - write-only access", "        D - delete access", "    or a list of special rights in brackets: DE,RC,WDAC,WO,S,GR,GW,GE,GA,RD,WD,AD,REA,WEA,X,DC,RA,WA", "    In front of it, only for folders:", "        (OI) - files in it get the right as well", "        (CI) - folders in it get the right as well", "        (IO) - only what is in it, not the folder itself", "        (NP) - not further than one level", "", "Examples:", "    icacls C:\\Island\\Radio /grant \"bea:(OI)(CI)M\"", "    icacls C:\\Island\\Radio /remove bea"];
const line = x => `${x.who}:${x.inherited ? "(I)" : ""}${x.flags}${x.type === "Deny" ? (x.mask & 2032127) === 2032127 ? "(N)" : `(DENY)(${rightsLetters(x.mask)})` : `(${rightsLetters(x.mask)})`}`;
/** "bea:(OI)(CI)M" -> { who, mask, flags, none }, or null. */
function perm(t) { const m = /^(\*?[^:]+):(.+)$/.exec(t); if (!m) return null; let rest = m[2], flags = "", f; while ((f = /^\((OI|CI|IO|NP|I)\)/i.exec(rest))) { flags += f[0].toUpperCase(); rest = rest.slice(f[0].length); } const r = rest.replace(/^\(|\)$/g, ""); if (/^N$/i.test(r)) return { who: m[1].replace(/^\*/, ""), none: true, mask: 2032127, flags: flagsOf(flags) }; const mask = r && /^[A-Za-z,]+$/.test(r) ? maskOf(r) : null; return mask ? { who: m[1].replace(/^\*/, ""), mask, flags: flagsOf(flags) } : null; }
native("icacls", {
  syn: "Shows and changes the rights of files and folders.",
  run(c, args) {
    const sys = c.sys, fs = sys.fs, name = args[0]; if (!name || name === "/?") { USAGE.forEach(l => c.line(l)); return 0; } const ops = [], o = {}, bad = a => { c.errLine(`Invalid parameter "${a}"`); return 87; };
    for (let i = 1; i < args.length; i++) {
      const a = args[i], k = a.toLowerCase(); if (["/t", "/c", "/q", "/l"].includes(k)) { o[k[1]] = true; continue; } if (/^\/(grant(:r)?|deny|remove(:[gd])?|setowner)$/.test(k)) { const L = []; while (args[i + 1] !== undefined && !/^\/\w/.test(args[i + 1])) L.push(args[++i]); if (!L.length) return bad(a); if (/^\/(grant|deny)/.test(k)) { const P = L.map(perm); if (P.includes(null)) return bad(L[P.indexOf(null)]); ops.push({ k, L: P }); } else ops.push({ k, L: k === "/setowner" ? L.slice(0, 1) : L }); continue; }
      if (/^\/inheritance:[edr]$/.test(k) || k === "/reset") { ops.push({ k }); continue; } if (/^\/(save|restore|findsid|verify|substitute|setintegritylevel)/.test(k)) { c.errLine(`icacls ${a} is real, but this server does not have it.`); return 1; } return bad(a);
    }
    const full = c.path(name); let L = []; if (isWild(name)) { const re = wild(fs.base(full)); L = fs.list(fs.parent(full)).filter(x => re.test(x.node.n)).map(x => x.path); } else if (fs.has(full)) L = [fs.real(full)]; const end = (ok, no, code) => { c.line(`Successfully processed ${ok} files; Failed processing ${no} files`); return code; }; if (!L.length) { c.errLine(`${name}: The system cannot find the ${fs.isDir(fs.parent(full)) ? "file" : "path"} specified.`); return end(0, 1, fs.isDir(fs.parent(full)) ? 2 : 3); }
    if (o.t) L = L.flatMap(p => [p, ...(fs.isDir(p) ? below(fs, p) : [])]); for (const op of ops) for (const x of op.L ?? []) { const w = typeof x === "string" ? x.replace(/^\*/, "") : x.who; if (!principal(sys, w)) { c.errLine(`${w}: No mapping between account names and security IDs was done.`); return end(0, 1, 1332); } }
    let ok = 0, no = 0, code = 0; const shown = p => isWild(name) || o.t ? p : name; for (const p of L) {
      if (!ops.length) { if (!allowed(sys, c.sh, p, "look")) { c.errLine(`${shown(p)}: Access is denied.`); no++; code = 5; if (!o.c) break; continue; } const A = aclOf(sys, p).entries, n = shown(p); A.forEach((x, i) => c.line(`${i ? " ".repeat(n.length) : n} ${line(x)}`)); if (!A.length) c.line(`${n} No permissions are set. All users have full control.`); c.line(); ok++; continue; }
      if (!allowed(sys, c.sh, p, "change")) { c.errLine(`${shown(p)}: Access is denied.`); no++; code = 5; if (!o.c) break; continue; } if (ops.some(x => x.k === "/setowner") && c.sh.elevated === false) { c.errLine(`${shown(p)}: This security ID may not be assigned as the owner of this object.`); no++; code = 1307; if (!o.c) break; continue; }
      const dir = fs.isDir(p); for (const op of ops) { if (op.k === "/reset") reset(sys, p); else if (op.k.startsWith("/inheritance:")) protect(sys, p, !op.k.endsWith("e"), op.k.endsWith("d")); else if (op.k === "/setowner") setOwner(sys, p, op.L[0].replace(/^\*/, "")); else if (op.k.startsWith("/remove")) for (const w of op.L) revoke(sys, p, w.replace(/^\*/, ""), op.k.endsWith(":g") ? "Allow" : op.k.endsWith(":d") ? "Deny" : null); else for (const x of op.L) { if (op.k === "/grant:r") revoke(sys, p, x.who, "Allow"); grant(sys, p, x.who, x.mask, op.k === "/deny" || x.none ? "Deny" : "Allow", dir ? x.flags : ""); } }
      if (!o.q) c.line(`processed file: ${shown(p)}`); ok++;
    } return end(ok, no, code);
  }
});
native("takeown", {
  syn: "Makes you the owner of files and folders.",
  run(c, args) {
    const o = {}; for (let i = 0; i < args.length; i++) { const k = args[i].toLowerCase(); if (k === "/f") o.f = args[++i]; else if (k === "/r") o.r = true; else if (k === "/a") o.a = true; else if (k === "/d") o.d = args[++i]; else if (k === "/?") { c.line("\nTAKEOWN /F filename [/A] [/R [/D prompt]]\n\n    /F   The file or folder.\n    /A   Gives it to the group of the administrators instead of you.\n    /R   Everything in the folder as well.\n    /D   The answer for folders that you may not open: Y or N."); return 0; } else { c.errLine(`ERROR: Invalid argument/option - '${args[i]}'.\nType "TAKEOWN /?" for usage.`); return 1; } }
    if (!o.f) { c.errLine("ERROR: Invalid syntax. Mandatory option '/F' is missing.\nType \"TAKEOWN /?\" for usage."); return 1; } const fs = c.sys.fs, full = c.path(o.f), L = isWild(o.f) ? fs.list(fs.parent(full)).filter(x => wild(fs.base(full)).test(x.node.n)).map(x => x.path) : fs.has(full) ? [fs.real(full)] : []; if (!L.length) { c.errLine("ERROR: The system cannot find the file specified."); return 1; } const all = o.r ? L.flatMap(p => [p, ...(fs.isDir(p) ? below(fs, p) : [])]) : L; let code = 0;
    for (const p of all) { if (c.sh.elevated === false && !allowed(c.sys, c.sh, p, "own")) { c.errLine("ERROR: Access is denied."); code = 1; continue; } setOwner(c.sys, p, o.a ? "Administrators" : c.sh.user); c.line(); c.line(`SUCCESS: The file (or folder): "${p}" now owned by ${o.a ? "the administrators group." : `user "${principal(c.sys, c.sh.user).full}".`}`); } return code;
  }
});
