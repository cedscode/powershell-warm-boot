/** Builds the three machines of the island from nothing. The result is kept, and every new game gets a copy of it. */
import "./cmdlets/index.js";
import files from "./image/files.js";
import system from "./image/system.js";
import network from "./image/network.js";
import { HOST, START } from "../game/config.js";
import { System } from "./system.js";
import { dir } from "./fs.js";

const GB = 2 ** 30, key = n => ({ n, k: new Map(), v: new Map(), t: START }), WALL = () => ({ on: true, in: "Block", out: "Allow" });
/** An empty machine: every field is there, nothing is in it. */
export function blank(host, seed = 7) {
  const old = START - 143 * 864e5, S = { size: 60 * GB, used: 21.4 * GB };
  return {
    host, domain: "registrykey.example", now: START, bootTime: START - 6 * 864e5 - 47 * 6e4, boot: 1, seed, os: { caption: "Microsoft Windows Server 2025 Standard", version: "10.0.26100", build: 26100 }, hw: { mem: 16 * GB, cpus: 4, cpu: "Island Silicon Palm 4400 @ 2.90GHz", maker: "Driftwood Computers", model: "Coconut R240", serial: "KEY-0001" },
    drives: { C: { label: "System", ...S, root: dir("", old) }, D: { label: "Data", size: 200 * GB, used: 0.1 * GB, root: dir("", old) } }, procs: [], nextPid: 600, svc: {}, events: { System: [], Application: [], Security: [] }, users: {}, groups: {}, reg: { HKLM: key("HKEY_LOCAL_MACHINE"), HKCU: key("HKEY_CURRENT_USER"), HKU: key("HKEY_USERS"), HKCR: key("HKEY_CLASSES_ROOT") },
    env: { Machine: {}, User: {} }, policy: { MachinePolicy: null, UserPolicy: null, CurrentUser: null, LocalMachine: null }, net: { adapters: [], routes: [], zone: [], world: {} }, fw: { profiles: { Domain: WALL(), Private: WALL(), Public: WALL() }, rules: [] }, smb: { shares: [], maps: [] }, tasks: [], mods: {}, remotes: {}, dead: false
  };
}
let ready = null;
function build() {
  const main = new System(blank(HOST, 7)), roles = [[main, "main"]]; for (const [h, role, n] of [["REEF-01", "reef", 21], ["LIGHT-01", "light", 22]]) { main.s.remotes[h] = blank(h, n); roles.push([main.on(h), role]); }
  for (const f of [files, system, network]) for (const [sys, role] of roles) f(sys, role); for (const x of main.all) x.s.now = main.s.now = START; return main.s;
}
/** A new island. */
export async function freshMachine() { ready ??= build(); return new System(structuredClone(ready)); }
