/** Where every command of the server is written down. The files in sim/cmdlets/ fill it when they are loaded. */

/** Cmdlets by lower-case name. */
export const CMDS = new Map();
/** Aliases that every session starts with: lower-case alias -> cmdlet name. */
export const ALIASES = new Map();
/** Programs (.exe) by lower-case name without the ending. */
export const NATIVE = new Map();

/** Parameters that every cmdlet has. */
export const COMMON = {
  Verbose: "switch alias=vb", Debug: "switch alias=db", ErrorAction: "action alias=ea", WarningAction: "action alias=wa", InformationAction: "action alias=infa", ProgressAction: "action alias=proga",
  ErrorVariable: "string alias=ev", WarningVariable: "string alias=wv", InformationVariable: "string alias=iv", OutVariable: "string alias=ov", OutBuffer: "int alias=ob", PipelineVariable: "string alias=pv"
};
export const RISKY = { WhatIf: "switch alias=wi", Confirm: "switch alias=cf" };

/**
 * One parameter, written in one line: the type first, then what applies.
 *   "string[] 0 pipe prop must alias=PSPath,LP set=Running,Stopped in=ByName"
 *   0        its position           pipe   takes objects from the pipeline     prop   takes a property of the same name from the pipeline
 *   also=    a second position, for a script block that may stand alone or behind something
 *   must     has to be given        rest   takes everything that is left       set=   only these values (Tab knows them)
 *   loose    a must that may still be empty or $null
 *   must=a,b needed in these parameter sets only
 *   in=      the parameter set(s) it belongs to, for the syntax in Get-Help and Get-Command
 */
export function param(name, text) {
  const [type, ...W] = text.split(/\s+/), p = { name, type, pos: null, alias: [], pipe: false, prop: false, must: false, rest: false, loose: false, set: null, in: null, also: null, dyn: false };
  for (const w of W) if (/^\d+$/.test(w)) p.pos = +w; else if (w.startsWith("alias=")) p.alias = w.slice(6).split(","); else if (w.startsWith("set=")) p.set = w.slice(4).split(","); else if (w.startsWith("must=")) p.must = w.slice(5).split(","); else if (w.startsWith("in=")) p.in = w.slice(3).split(","); else if (w.startsWith("also=")) p.also = +w.slice(5); else if (w in p) p[w] = true; else throw new Error(`parameter ${name}: what is "${w}"?`);
  return p;
}

/** Must this parameter be given? set: the parameter set, or null for any of them. */
export const needs = (p, set = null) => Array.isArray(p.must) ? set === null || p.must.includes(set) : !!p.must;

/**
 * Add a cmdlet.
 *   cmdlet("Stop-Thing", {
 *     alias: ["spth"], module: "Microsoft.PowerShell.Management",
 *     syn: "Stops one or more things.",                      // one line for Get-Help and Get-Command
 *     params: { Name: "string[] 0 pipe prop must", Force: "switch" },
 *     about: { Name: "Which things to stop." },              // parameter help
 *     ex: [["Stop-Thing pump", "Stops the pump."]],          // examples for Get-Help
 *     real: ["AsJob"],                                       // real parameters that this server does not have. It says so instead of calling them wrong
 *     risky: true,                                           // has -WhatIf and -Confirm. Ask c.should() before every change
 *     begin(c) {}, async process(c) {}, end(c) {}            // process runs once, or behind a pipe once for every object
 *   });
 *
 * What c can do:
 *   c.p.Name, c.has("Name")      a parameter, already converted (undefined: not given), and whether it was given
 *   c.input, c.piped             the object from the pipe, and whether there is a pipe
 *   await c.out(v)               sends objects on. An array falls apart, { whole: true } keeps it in one piece
 *   c.err(text, { id, cat, target, ex })   an error that lets the command go on. c.fail(text, { … }) ends it
 *   c.warn(t), c.verbose(t), c.debug(t), c.info(t), c.host(t, { nl, fg, bg })   the other streams, and the screen itself
 *   await c.should(target, action)         with risky: false after -WhatIf, and when -Confirm got a no. Ask before every change
 *   await c.call(block, { dollar, args, input, out })   runs a script block and gives back what came out. dollar is $_
 *   await c.sleep(ms), c.now               time passes on the island. Never use the clock of the browser
 *   await c.ask(prompt, { hidden }), await c.choose(title, text, [["&Yes", "help"], ["&No", "help"]], 0)   questions to the player
 *   c.my, c.stop(), c.cols       kept from begin to end. Nothing more is needed from the left. The width of the terminal
 *   c.sys, c.sh, c.path(text)    the machine, the session, and a full path (.. ~ and C:x are solved, nothing is checked)
 */
export function cmdlet(name, d) {
  const params = new Map(Object.entries(d.params ?? {}).map(([k, v]) => [k.toLowerCase(), typeof v === "string" ? param(k, v) : { name: k, alias: [], pos: null, ...v }]));
  const def = { kind: "Cmdlet", name, module: "Microsoft.PowerShell.Utility", syn: "", about: {}, ex: [], real: [], risky: false, ...d, params }; CMDS.set(name.toLowerCase(), def); for (const a of d.alias ?? []) ALIASES.set(a.toLowerCase(), name); return def;
}
/**
 * Add a program. run(c, args) gets the words behind its name as strings and returns the exit code (nothing means 0).
 * c.line(text) prints one line to the pipeline, c.errLine(text) one line to the error stream. For await (const l of c.lines()) reads what is piped in.
 */
export function native(name, d) { const def = { kind: "Application", name: `${name}.exe`, path: `C:\\Windows\\system32\\${name}.exe`, syn: "", ...d }; NATIVE.set(name.toLowerCase(), def); return def; }

/** Things that happen by themselves when time passes: f(sys, ms). */
export const TICKS = [];
export const onTick = f => { TICKS.push(f); };
/** Things that happen when a machine starts, lowest order first: f(sys, say). say(text) prints a line of the boot screen. */
export const BOOTS = [];
export const onBoot = (order, f) => { BOOTS.push({ order, f }); BOOTS.sort((a, b) => a.order - b.order); };
