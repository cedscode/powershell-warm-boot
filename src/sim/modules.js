/**
 * Modules: what came with PowerShell, what somebody installed, and what the gallery has.
 *
 * `s.mods` holds the installed ones: { TideTools: { version, path, desc, from, names: [], scope: "CurrentUser" | "AllUsers", when, repo } }.
 * `s.repo` = { trusted, off }: the settings of the one gallery that this server knows. The commands themselves are in cmdlets/modules.js.
 */
import { CMDS } from "./core/registry.js";
import { reach } from "./net.js";

const low = x => String(x).toLowerCase(), day = (y, m, d) => Date.UTC(y, m - 1, d, 8, 30);
export const REPO = { name: "PSGallery", url: "https://www.powershellgallery.com/api/v2", publish: "https://www.powershellgallery.com/api/v2/package/", scripts: "https://www.powershellgallery.com/api/v2/items/psscript", site: "www.powershellgallery.com" };
/** Everything that Find-Module can find. Newest version first. pre: only with -AllowPrerelease. */
export const GALLERY = [
  { name: "BigLetters", versions: ["3.0.1", "2.4.0"], author: "Saltwater Print Shop", when: day(2026, 3, 2), tags: ["text", "banner", "fun"], loads: 48210, names: ["Write-BigText"], desc: "Writes a short text in very big letters. Good for signs, bad for secrets." },
  { name: "FolderScale", versions: ["1.2.0", "1.1.0"], author: "Harbour Tools", when: day(2026, 1, 17), tags: ["disk", "folder", "size"], loads: 91544, names: ["Get-FolderSize"], desc: "Weighs folders. Shows which one fills the drive." },
  { name: "HermitCrab", versions: ["0.9.2"], author: "A crab", when: day(2025, 11, 5), tags: ["fun", "crab"], loads: 317, names: ["Get-HermitCrab"], desc: "A crab for your prompt. It is looking for a bigger shell." },
  { name: "LogBook", versions: ["1.4.2", "1.4.0", "1.0.0"], author: "Harbour Tools", when: day(2026, 4, 21), tags: ["log", "logging", "text"], loads: 230118, names: ["Read-LogBook", "Write-LogBook"], desc: "Writes lines with time and level into a log file and reads them back as objects." },
  { name: "PortLight", versions: ["1.0.4", "1.0.1"], author: "Lighthouse Club", when: day(2025, 9, 30), tags: ["network", "port", "test"], loads: 15872, names: ["Test-PortLight"], desc: "Tries many ports on many machines at once and shows which ones are open." },
  { name: "TideTools", versions: ["2.1.0", "2.0.0", "1.6.3"], author: "Mainland Harbour Office", when: day(2026, 5, 14), tags: ["tide", "sea", "island"], loads: 5120, names: ["Get-NextTide", "Get-Tide"], desc: "Calculates high and low tides for Registry Key, without asking a server." }
];
/** Modules that belong to PowerShell or to Windows: version, kind. What is missing here is a "Manifest 1.0.0.0". */
const KIND = { "Microsoft.PowerShell.PSResourceGet": ["1.2.0", "Binary"], PackageManagement: ["1.4.8.1", "Script"], PowerShellGet: ["2.2.5", "Script"], PSReadLine: ["2.4.5", "Script"], ThreadJob: ["2.2.0", "Binary"], "Microsoft.PowerShell.ThreadJob": ["2.2.0", "Binary"], SmbShare: ["2.0.0.0", "Manifest"], NetSecurity: ["2.0.0.0", "Manifest"], NetAdapter: ["2.0.0.0", "Manifest"] };
export const PS7 = "C:\\Program Files\\PowerShell\\7\\Modules", WIN = "C:\\Windows\\system32\\WindowsPowerShell\\v1.0\\Modules", SHARED = "C:\\Program Files\\PowerShell\\Modules";
const IN7 = /^(Microsoft\.PowerShell\.(?!LocalAccounts)|Microsoft\.WSMan|CimCmdlets|PackageManagement|PowerShellGet|PSDiagnostics|PSReadLine|ThreadJob)/i;
/** The modules that are always there: [{ name, version, type, dir, path, names }]. */
export function builtIn() {
  const by = new Map(); for (const d of CMDS.values()) if (d.module && !d.needs && d.module !== "Microsoft.PowerShell.Core") { if (!by.has(d.module)) by.set(d.module, []); by.get(d.module).push(d.name); }
  return [...by].map(([name, L]) => { const [version, type] = KIND[name] ?? [/^(Microsoft\.(PowerShell|WSMan)|CimCmdlets)/.test(name) ? "7.0.0.0" : "1.0.0.0", "Manifest"], dir = IN7.test(name) ? PS7 : WIN; return { name, version, type, dir, path: `${dir}\\${name}\\${name}.psd1`, names: L.sort((a, b) => low(a) < low(b) ? -1 : 1), own: true, desc: "" }; }).sort((a, b) => low(a.name) < low(b.name) ? -1 : 1);
}
export const inGallery = name => GALLERY.find(m => low(m.name) === low(name)) ?? null;
/** Does the gallery answer? It is a web server on the mainland, so it needs the cable, the name server and a way out. */
export const online = sys => !sys.s.repo?.off && reach(sys, { to: REPO.site, port: 443 }).ok;
export const trusted = sys => !!sys.s.repo?.trusted;
/** "2.1.0" against "2.0" -> 1, 0 or -1 */
export const newer = (a, b) => { const A = String(a).split(/[.-]/), B = String(b).split(/[.-]/); for (let i = 0; i < Math.max(A.length, B.length); i++) { const d = (parseInt(A[i] ?? 0) || 0) - (parseInt(B[i] ?? 0) || 0); if (d) return d > 0 ? 1 : -1; } return 0; };
export const modOf = (sys, name) => Object.entries(sys.s.mods ?? {}).find(([k]) => low(k) === low(name))?.[1] ?? null, nameIn = (sys, name) => Object.keys(sys.s.mods ?? {}).find(k => low(k) === low(name)) ?? null;
/** Put a module of the gallery onto this machine, with its files. home: the profile folder of whoever installs it. */
export function installMod(sys, m, version, { scope = "CurrentUser", home = "C:\\Users\\ced" } = {}) {
  const base = scope === "AllUsers" ? SHARED : `${home}\\Documents\\PowerShell\\Modules`, path = `${base}\\${m.name}\\${version}`, fs = sys.fs; fs.mkdir(path);
  fs.write(`${path}\\${m.name}.psd1`, `@{\n    RootModule = '${m.name}.psm1'\n    ModuleVersion = '${version}'\n    Author = '${m.author}'\n    Description = '${m.desc}'\n    FunctionsToExport = ${m.names.map(n => `'${n}'`).join(", ")}\n    PrivateData = @{ PSData = @{ Tags = ${m.tags.map(n => `'${n}'`).join(", ")} } }\n}\n`);
  fs.write(`${path}\\${m.name}.psm1`, `# ${m.name} ${version}\n# The server knows these functions by itself, so there is nothing to read here.\n# ${m.names.join(", ")}\n`); const s = sys.s; s.mods ??= {}; return s.mods[m.name] = { version, path, desc: m.desc, from: REPO.name, names: [...m.names], scope, when: sys.now, author: m.author };
}
export function dropMod(sys, name) { const k = nameIn(sys, name), m = k && sys.s.mods[k]; if (!m) return; delete sys.s.mods[k]; const fs = sys.fs; if (fs.isDir(m.path)) fs.remove(m.path, { recurse: true, force: true }); const up = fs.parent(m.path); if (fs.isDir(up) && !fs.list(up).length) fs.remove(up, { recurse: true, force: true }); }
