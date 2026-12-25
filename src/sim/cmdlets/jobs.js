/**
 * Work in the background: Start-Job, Start-ThreadJob, a & at the end of a line, and -AsJob of the remote commands.
 *
 * A job is a PowerShell of its own with a console nobody looks at. It never really runs at the same time as the shell. Whenever time
 * has passed, the console wakes the jobs whose nap is over, one after the other: the clock goes back to that moment, the job works until
 * it sleeps again, and the clock is set right. So the same lines always give the same result.
 */
import { PLUG, Run } from "../core/eval.js";
import { Exit, Interrupt, Jump, PSError, Reboot, StopUpstream, errorRecord, errorText } from "../core/errors.js";
import { ScriptBlock, defType, enumType, isWild, make, str, wild } from "../core/objects.js";
import { cmdlet } from "../core/registry.js";
import { kill, spawn } from "../procs.js";
import { Console, Shell } from "../session.js";
import { carry, guid, stamp, varsIn, wire } from "../wire.js";

const low = s => String(s).toLowerCase(), A = "System.Management.Automation.", CORE = "Microsoft.PowerShell.Core", quote = t => `'${String(t).replace(/'/g, "''")}'`;
export const STATE = enumType(A + "JobState", { NotStarted: 0, Running: 1, Completed: 2, Failed: 3, Stopped: 4, Blocked: 5, Suspended: 6, Disconnected: 7, Suspending: 8, Stopping: 9, AtBreakpoint: 10 });
const OVER = /^(Completed|Failed|Stopped)$/;

/** One line of work. It naps and wakes up by the clock of the island, never by the clock of the browser. */
class Task {
  /** o: { sys, host, delay, bug }. body: async task => … */
  constructor(job, { sys, host = "localhost", delay = 0, bug }, body) {
    Object.assign(this, { job, sys, host, bug, state: "Running", began: sys.now, ended: null, idle: null, quit: false }); this.wait = { until: sys.now + delay, ok: () => { this.live(body); }, no: () => this.end("Stopped") };
    this.con = new Console({ cols: 120, rows: 40, write: t => { if (t) this.put(6, null, t); }, readCommand: async () => null, readLine: () => new Promise((ok, no) => { this.state = "Blocked"; this.wait = { until: Infinity, ok, no }; this.rest(); }), sleep: async () => undefined, edit: async () => 0, page: async t => { this.put(1, t); }, live: async () => {}, progress() {}, clear() {}, effect() {} }, { bug });
    this.streams = Object.fromEntries([2, 3, 4, 5, 6].map(n => [n, (v, text) => this.put(n, v, text)]));
  }
  get over() { return OVER.test(this.state); }
  put(s, v, text = "") { this.job.queue.push({ s, v, text, from: this }); }
  async live(body) {
    let how = "Completed"; try { await body(this); } catch (e) {
      if (e instanceof Interrupt) how = "Stopped"; else if (e instanceof Reboot) { how = "Stopped"; this.boom = e; } else if (e instanceof PSError) { how = "Failed"; const r = errorRecord(e, e.at ?? {}); this.why = r; this.put(2, r, errorText(r) + "\n"); } else if (!(e instanceof Exit || e instanceof Jump || e instanceof StopUpstream)) { how = "Failed"; this.bug?.(e, { name: "job", line: this.job.text }); }
    } this.end(how);
  }
  end(how) { this.state = how; this.ended = this.sys.now; this.wait = null; this.bye?.(); this.rest(); }
  /** Whoever woke this task may go on now. */
  rest() { const r = this.idle; this.idle = null; r?.(); }
  wake(how, x) { return new Promise(r => { this.idle = r; const w = this.wait; this.wait = null; w[how](x); }); }
  async doze(ms) { await new Promise((ok, no) => { if (this.quit) { no(new Interrupt()); return; } this.wait = { until: this.sys.now + Math.max(1, ms), ok, no }; this.rest(); }); await this.con.tick(this.sys); }
  async nap(ms, o) { if (ms < 1e12) return this.doze(ms); for (;;) { await this.doze(1000); await o?.poll?.(); } }
  async stop() { if (this.over) return; this.quit = true; if (this.wait) await this.wake("no", new Interrupt()); }
}

/** What Get-Job shows. queue: what came out and was not received yet, as { s: stream, v, text, from }. */
export class Job {
  constructor(sh, o) { const S = sh.scope.global, n = S.nextJob ??= 1; Object.assign(this, { scope: S, id: n, kids: [], queue: [], near: false, where: "localhost", type: "BackgroundJob", text: "", key: guid(sh.sys), ...o }); this.name ??= `Job${n}`; S.nextJob = n + 1 + (this.near ? 0 : this.hosts ?? 1); sh.con.jobs.push(this); }
  get state() { const L = this.kids.map(k => k.state), has = s => L.includes(s); return this.held ? "NotStarted" : has("Blocked") ? "Blocked" : has("Running") ? "Running" : has("Failed") ? "Failed" : has("Stopped") ? "Stopped" : "Completed"; }
  get over() { return !this.held && this.kids.every(k => k.over); }
  get more() { return !this.over || this.queue.length > 0; }
  get began() { return this.kids[0]?.began ?? null; }
  get ended() { return this.over ? Math.max(...this.kids.map(k => k.ended)) : null; }
  /** When something happens next. */
  get next() { return Math.min(...this.kids.filter(k => !k.over && k.wait).map(k => k.wait.until)); }
  async stop() { if (this.held) { this.held = null; this.kids = [Object.assign(Object.create(Task.prototype), { job: this, state: "Stopped", ended: 0, began: null })]; return; } for (const k of this.kids) await k.stop(); }
}
/** Everybody whose nap is over by now goes on, the one with the earliest alarm first. */
PLUG.turn = async (con, sys, now = sys.now) => {
  const back = sys.now; if (!con.jobs.length) return; try { for (let guard = 0; guard < 1e5; guard++) { for (const j of con.jobs) if (j.held?.()) { j.held = null; j.go(); } const T = con.jobs.flatMap(j => j.kids).filter(k => !k.over && k.wait && k.wait.until <= now).sort((a, b) => a.wait.until - b.wait.until)[0]; if (!T) return; sys.clock(Math.max(T.began, T.wait.until)); await T.wake("ok"); if (T.boom) { const e = T.boom; T.boom = null; throw e; } } } finally { sys.clock(back); }
};

/* ---------- starting ---------- */
/** A new PowerShell for a task. o: { user, elevated, cwd, env, policy, pid, using, src } */
export function newRun(task, { using = null, src, pid, policy = null, remote = null, travel = wire, ...o }) {
  const sh = new Shell(task.sys, task.con, o); if (pid) sh.pid = pid; sh.policy = policy; return new Run(sh, { out: async v => { task.put(1, travel(v)); }, streams: task.streams, nap: (ms, x) => task.nap(ms, x), lap: 500, xray: false, using, ...(src ? { src } : {}) });
}
/** Start-Job and &. sb: what to do. o: { name, text, args, input, init, cwd, near, vars } */
export function background(run, sb, { name, text = sb.text, args = [], input, init, cwd, near = false, vars = [], limit } = {}) {
  const sh = run.sh, travel = near ? x => x : wire, using = carry(run, sb.ast, travel), give = vars.map(([n, v]) => [n, travel(v)]), sent = args.map(x => travel(x)), piped = input?.map(x => travel(x)), job = new Job(sh, { ...(name ? { name } : {}), text, near, ...(near ? { type: "ThreadJob", where: "PowerShell" } : {}) }), bug = sh.con.hooks.bug, env = sh.env.copy(), opts = { user: sh.user, elevated: sh.elevated, cwd: cwd ?? sh.fsPlace, env, policy: sh.policy, using, travel, src: sb.ast.src };
  const go = () => {
    const q = near ? null : spawn(sh.sys, { name: "pwsh", user: sh.user, ppid: sh.pid, cmd: "\"C:\\Program Files\\PowerShell\\7\\pwsh.exe\" -s -NoLogo -NoProfile", load: 0.02 }); const T = new Task(job, { sys: sh.sys, delay: near ? 20 : 1200, bug }, async task => { const r = newRun(task, { ...opts, pid: q?.pid ?? sh.pid }); for (const [n, v] of give) r.set(n, v); if (init) await r.call(init, { out: async () => {} }); await r.call(sb, { args: sent, input: piped, fn: true, out: r.out }); });
    if (q) T.bye = () => { kill(sh.sys, q.pid, { quiet: true, code: 0 }); }; job.kids = [T]; T.key = guid(sh.sys);
  };
  job.go = go; const max = limit ?? sh.scope.global.threads ?? 5; if (near && limit) sh.scope.global.threads = limit; if (near && sh.jobs.filter(j => j !== job && j.near && !j.over && !j.held).length >= max) job.held = () => sh.jobs.filter(j => j.near && !j.over && !j.held).length < max; else go(); return job;
}
/** The & at the end of a line: everything in front of it becomes a job. Its variables go along as copies. */
PLUG.job = async (run, n) => {
  n.p.src ??= run.src; const ast = { k: "script", end: [n.p], src: run.src }, names = new Map(varsIn(n.p).filter(v => v.scope === null && run.scope.find(low(v.name))).map(v => [low(v.name), v.name])), job = background(run, new ScriptBlock(ast, n.text), { text: n.text, vars: [...names.values()].map(x => [x, run.get(x)]) }); await run.out(jobObj(job));
};
/** A command on other machines, as a job with one child for each of them. hosts: [{ sys, host, body, why }] */
export function remoteJob(run, hosts, { name, text }) { const sh = run.sh, job = new Job(sh, { ...(name ? { name } : {}), text, type: "RemoteJob", where: hosts.map(h => h.host).join(","), hosts: hosts.length }); job.kids = hosts.map(h => new Task(job, { sys: h.sys ?? sh.sys, host: h.host, delay: 300, bug: sh.con.hooks.bug }, h.body)); for (const k of job.kids) k.key = guid(sh.sys); return job; }

/* ---------- as objects ---------- */
const J = f => o => f(o.job, o.kid), when = t => t === null || t === undefined ? null : new Date(t), stream = s => J((j, k) => Object.assign(j.queue.filter(e => e.s === s && (!k || e.from === k)).map(e => e.v), { type: A + "PSDataCollection`1[System.Management.Automation.PSObject]" })), info = o => make(A + "JobStateInfo", { State: o.kid ? STATE[o.kid.state] : STATE[o.job.state], Reason: (o.kid ?? o.job.kids[0])?.why?.get("Exception") ?? null });
defType(A + "JobStateInfo", { str: o => str(o.get("State")) });
defType(A + "Job", {
  props: { State: [A + "JobState", J((j, k) => STATE[k ? k.state : j.state])], HasMoreData: ["bool", J((j, k) => k ? !k.over || j.queue.some(e => e.from === k) : j.more)], StatusMessage: ["string", () => ""], Location: ["string", J((j, k) => k ? k.host : j.where)], Command: ["string", J(j => j.text)], JobStateInfo: [A + "JobStateInfo", info], Finished: ["System.Threading.WaitHandle", () => "System.Threading.ManualResetEvent"], InstanceId: ["guid", J((j, k) => k ? k.key : j.key)], Id: ["int", J((j, k) => k ? j.id + 1 + j.kids.indexOf(k) : j.id)], Name: ["string", J((j, k) => k ? `Job${j.id + 1 + j.kids.indexOf(k)}` : j.name)],
    ChildJobs: ["System.Collections.Generic.IList`1[System.Management.Automation.Job]", J((j, k) => k || j.near ? [] : j.kids.map(x => kidObj(j, x)))], PSBeginTime: ["System.Nullable`1[System.DateTime]", J((j, k) => when(k ? k.began : j.began))], PSEndTime: ["System.Nullable`1[System.DateTime]", J((j, k) => when(k ? k.ended : j.ended))], PSJobTypeName: ["string", J((j, k) => k ? "" : j.type)], Output: [A + "PSDataCollection`1[System.Management.Automation.PSObject]", stream(1)], Error: [A + "PSDataCollection`1[System.Management.Automation.ErrorRecord]", stream(2)], Warning: [A + "PSDataCollection`1[System.Management.Automation.WarningRecord]", stream(3)], Information: [A + "PSDataCollection`1[System.Management.Automation.InformationRecord]", stream(6)] },
  methods: { StopJob: ["void StopJob()", async o => { await o.job.stop(); }] }, str: o => o.types[0], view: { table: [{ label: "Id", width: 6 }, { label: "Name", width: 15 }, { label: "PSJobTypeName", width: 15 }, { label: "State", width: 13 }, { label: "HasMoreData", width: 15 }, { label: "Location", width: 20 }, { label: "Command", width: 25 }] }
});
for (const t of ["PSRemotingJob", "PSRemotingChildJob"]) defType(A + t, { base: [A + "Job", "System.Object"] }); const THREAD = "Microsoft.PowerShell.ThreadJob.ThreadJob"; defType(THREAD, { base: [A + "Job2", A + "Job", "System.Object"] });
export const jobObj = j => j.obj ??= Object.assign(make(j.near ? THREAD : A + "PSRemotingJob", {}, { k: "job", id: j.id }), { job: j });
const kidObj = (j, k) => k.obj ??= Object.assign(make(A + "PSRemotingChildJob", {}, { k: "job", id: j.id + 1 + j.kids.indexOf(k) }), { job: j, kid: k });

/* ---------- finding them ---------- */
const noId = n => new PSError(`The command cannot find a job with the job ID ${n}. Verify the value of the Id parameter, and then try the command again.`, { id: "JobWithSpecifiedSessionIdNotFound", cat: "ObjectNotFound", target: n, ex: "System.ArgumentException" }), noName = n => new PSError(`The command cannot find the job because the job name ${n} was not found. Verify the value of the Name parameter, and then try the command again.`, { id: "JobWithSpecifiedNameNotFound", cat: "ObjectNotFound", target: n, ex: "System.ArgumentException" });
/** The jobs that the parameters mean, as objects. Everything that is missing is reported. */
function pick(c) {
  const P = c.p, all = c.sh.jobs, out = [], kids = all.flatMap(j => j.near ? [] : j.kids.map(k => kidObj(j, k))); if (P.Job) for (const o of P.Job) if (o?.job) out.push(o); else c.err(`Cannot bind parameter 'Job'. Cannot convert the "${str(o)}" value to type "${A}Job".`, { cat: "InvalidArgument" });
  for (const n of P.Id ?? []) { const j = all.find(x => x.id === +n), k = kids.find(x => x.ref.id === +n); if (j || k) out.push(j ? jobObj(j) : k); else c.fault(noId(+n)); } for (const n of P.Name ?? []) { const re = wild(n), L = all.filter(j => re.test(j.name)); if (L.length) out.push(...L.map(jobObj)); else if (!isWild(n)) c.fault(noName(n)); }
  for (const g of P.InstanceId ?? []) { const j = all.find(x => x.key === low(str(g))); if (j) out.push(jobObj(j)); else c.err(`The command cannot find a job with the instance identifier ${str(g)}. Verify the value of the InstanceId parameter, and then try the command again.`, { id: "JobWithSpecifiedInstanceIdNotFound", cat: "ObjectNotFound", ex: "System.ArgumentException" }); }
  if (P.State) out.push(...all.filter(j => j.state === P.State.name).map(jobObj)); if (P.Command) out.push(...all.filter(j => P.Command.some(x => wild(x).test(j.text))).map(jobObj)); return out;
}
const BY = { Id: "int[] 0 must prop in=SessionIdParameterSet", Name: "string[] 0 must prop in=NameParameterSet", InstanceId: "guid[] 0 must prop in=InstanceIdParameterSet" }, STATES = `${A}JobState must prop in=StateParameterSet`, JOB = set => `${A}Job[] 0 must pipe prop in=${set}`, SAYS = { Id: "The number of the job, as Get-Job shows it.", Name: "The name of the job. Wildcards are fine.", Job: "The job itself, from a variable or from the pipeline." };
/** Sleep until the next thing happens in one of these jobs. */
async function until(c, L) { const next = Math.min(...L.map(o => (o.kid ? o.kid.wait?.until : o.job.next) ?? Infinity)), now = c.sys.now, ms = Number.isFinite(next) ? Math.min(6e4, Math.max(50, next - now)) : 1000; await c.sleep(ms); await PLUG.turn(c.run.con, c.sys, c.sys.now === now ? now + ms : c.sys.now); }
const done = o => o.kid ? o.kid.over : o.job.over, blocked = o => (o.kid ?? o.job).state === "Blocked";

cmdlet("Get-Job", {
  alias: ["gjb"], module: CORE, syn: "Shows the jobs of this window.", set: "SessionIdParameterSet", params: { Id: "int[] 0 prop in=SessionIdParameterSet", Name: "string[] 0 must prop in=NameParameterSet", InstanceId: "guid[] 0 must prop in=InstanceIdParameterSet", State: STATES, Command: "string[] must in=CommandParameterSet", IncludeChildJob: "switch", ChildJobState: `${A}JobState`, HasMoreData: "bool", Newest: "int", Before: "datetime", After: "datetime" },
  about: { ...SAYS, State: "Only jobs in this state: Running, Completed, Failed, Stopped.", IncludeChildJob: "Also the child jobs. Every background job has one, and it does the real work.", HasMoreData: "Only jobs that still have something to receive." }, ex: [["Get-Job", "All jobs of this window, with their state."], ["Get-Job -State Running", "Only the ones that still work."]], real: ["Filter"],
  async process(c) {
    const P = c.p, any = ["Id", "Name", "InstanceId", "State", "Command"].some(k => c.has(k)); let L = any ? pick(c) : c.sh.jobs.map(jobObj); if (P.HasMoreData !== undefined) L = L.filter(o => o.job.more === P.HasMoreData); if (P.After) L = L.filter(o => o.job.ended > +P.After); if (P.Before) L = L.filter(o => o.job.ended && o.job.ended < +P.Before); L.sort((a, b) => a.ref.id - b.ref.id); if (P.Newest) L = L.slice(-P.Newest);
    for (const o of L) { await c.out(o); if ((P.IncludeChildJob || P.ChildJobState) && !o.kid && !o.job.near) for (const k of o.job.kids) if (!P.ChildJobState || P.ChildJobState.name === k.state) await c.out(kidObj(o.job, k)); }
  }
});
/** What came out of a job so far goes into the pipeline, errors to the errors, colours to the screen. */
async function play(c, o, keep) {
  const seen = c.my.seen ??= new Set(), j = o.job, mine = e => (!o.kid || e.from === o.kid) && !seen.has(e), L = j.queue.filter(mine); if (keep) for (const e of L) seen.add(e); else j.queue = j.queue.filter(e => !mine(e));
  for (const e of L) if (e.s === 1) await c.out(j.near ? e.v : stamp(e.v, e.from.host, j.type === "RemoteJob" && !j.hide, e.from.key, j.key), { whole: true }); else if (e.s === 2 && e.v?.e) c.fault(e.v.e); else c.run.streams[e.s](e.v, e.text);
}
cmdlet("Receive-Job", {
  alias: ["rcjb"], module: CORE, syn: "Fetches what a job has printed so far.", set: "Job", params: { Job: JOB("Job"), ...BY, Keep: "switch", Wait: "switch", AutoRemoveJob: "switch", NoRecurse: "switch", Force: "switch" }, real: ["ComputerName", "Location", "Session", "WriteEvents", "WriteJobInResults"],
  about: { ...SAYS, Keep: "Leave the results in the job, so that you can fetch them again. Without it they are gone after the first time.", Wait: "Wait until the job is done.", AutoRemoveJob: "Remove the job afterwards. Only together with -Wait." }, ex: [["Receive-Job -Id 1", "Prints what job 1 has to say. The second time there is nothing left."], ["Receive-Job -Name backup -Keep", "Prints it and leaves it in the job."]],
  async process(c) {
    const P = c.p; if (P.AutoRemoveJob && !P.Wait) c.fail("The AutoRemoveJob parameter cannot be used without the Wait parameter.", { id: "AutoRemoveJobCannotBeUsedWithoutWait", cat: "InvalidOperation", ex: "System.InvalidOperationException" });
    for (const o of pick(c)) { await play(c, o, P.Keep); if (P.Wait) (c.my.L ??= []).push(o); }
  },
  /** With -Wait all jobs run on together, and whatever one of them says comes out at once. */
  async end(c) {
    const P = c.p, L = c.my.L ?? []; for (;;) { const left = L.filter(o => !done(o) && !blocked(o)); if (!left.length) break; await until(c, left); for (const o of L) await play(c, o, P.Keep); }
    if (P.AutoRemoveJob) c.run.con.jobs = c.run.con.jobs.filter(j => !L.some(o => o.job === j));
  }
});
cmdlet("Wait-Job", {
  alias: ["wjb"], module: CORE, syn: "Waits until jobs are done.", set: "SessionIdParameterSet", params: { Job: JOB("JobParameterSet"), ...BY, State: STATES, Any: "switch", Timeout: "int alias=TimeoutSec", Force: "switch" }, real: ["Filter"], about: { ...SAYS, Any: "Come back as soon as one of them is done.", Timeout: "Wait this many seconds at most. The job goes on anyway." }, ex: [["Wait-Job -Id 1", "The prompt comes back when job 1 is done."], ["Get-Job | Wait-Job", "Waits for all of them."]],
  begin(c) { c.my.L = []; }, process(c) { c.my.L.push(...pick(c)); },
  async end(c) {
    const { L } = c.my, P = c.p, stop = P.Timeout > 0 ? c.sys.now + P.Timeout * 1000 : Infinity, left = () => L.filter(o => !done(o)); if (!L.length) return;
    while (left().length && !(P.Any && left().length < L.length) && c.sys.now < stop) { if (left().every(blocked)) c.fail("The Wait-Job cmdlet cannot finish working, because one or more jobs are blocked waiting for user interaction.  Process interactive job output by using the Receive-Job cmdlet, and then try again.", { id: "BlockedJobsDeadlockWithWaitJob", cat: "DeadlockDetected", ex: "System.ArgumentException" }); await until(c, left().filter(o => !blocked(o))); } for (const o of L) if (done(o)) await c.out(o);
  }
});
cmdlet("Stop-Job", { alias: ["spjb"], module: CORE, syn: "Stops jobs that still run.", set: "SessionIdParameterSet", risky: true, params: { Job: JOB("JobParameterSet"), ...BY, State: STATES, PassThru: "switch" }, real: ["Filter"], about: { ...SAYS, PassThru: "Hand the job on." }, ex: [["Stop-Job -Id 1", "Job 1 stops where it is. What it has printed so far can still be received."]], async process(c) { for (const o of pick(c)) { if (!done(o) && await c.should(`Command: ${o.job.text}, JobId: ${o.job.id}`, "Stop-Job")) await (o.kid ?? o.job).stop(); if (c.p.PassThru) await c.out(o); } } });
cmdlet("Remove-Job", {
  alias: ["rjb"], module: CORE, syn: "Takes jobs off the list, together with their results.", set: "SessionIdParameterSet", risky: true, params: { Job: JOB("JobParameterSet"), ...BY, State: STATES, Command: "string[] in=CommandParameterSet", Force: "switch alias=F" }, real: ["Filter"], about: { ...SAYS, Force: "Also when it still runs. It is stopped first." }, ex: [["Remove-Job -Id 1", "Job 1 is gone, and so is everything that nobody received."], ["Get-Job | Remove-Job", "Clears the list."]],
  async process(c) { for (const o of pick(c)) { const j = o.job; if (!j.over && !c.p.Force) { c.err(`The command cannot remove the job with the job ID ${j.id} because the job is not finished. To remove the job, first stop the job, or use the Force parameter.`, { id: "JobObjectNotFinishedCannotBeRemoved", cat: "InvalidOperation", target: o, ex: "System.ArgumentException" }); continue; } if (!await c.should(`Command: ${j.text}, JobId: ${j.id}`, "Remove-Job")) continue; await j.stop(); c.run.con.jobs = c.run.con.jobs.filter(x => x !== j); } }
});
/** A script file as something that a job can run. */
export function fileBlock(c, path) { const p = c.path(path); if (!c.sys.fs.isFile(p)) c.fail(`Cannot find path '${p}' because it does not exist.`, { id: "PathNotFound", cat: "ObjectNotFound", target: path, ex: A + "ItemNotFoundException" }); if (!/\.ps1$/i.test(p)) c.fail(`The specified file '${str(path)}' must have a '.ps1' extension.`, { id: "CommandNotFound", cat: "InvalidArgument" }); return c.sh.script(p); }
const starter = near => ({
  begin(c) { c.my.in = []; }, process(c) { if (c.piped && c.p.InputObject !== undefined) c.my.in.push(c.p.InputObject); },
  async end(c) {
    const P = c.p; let sb = P.ScriptBlock, text = sb?.text; if (P.FilePath !== undefined) { const f = fileBlock(c, P.FilePath); sb = f.sb ?? c.run.block0(`& ${quote(f.path)} @args`); text = c.sys.fs.read(f.path); } const cwd = P.WorkingDirectory === undefined ? undefined : c.path(P.WorkingDirectory); if (cwd && !c.sys.fs.isDir(cwd)) c.fail(`Cannot find path '${cwd}' because it does not exist.`, { cat: "InvalidArgument" });
    await c.out(jobObj(background(c.run, sb, { name: P.Name, text, args: P.ArgumentList ?? [], input: c.piped ? c.my.in : P.InputObject !== undefined ? [P.InputObject].flat() : undefined, init: P.InitializationScript, cwd, near, limit: P.ThrottleLimit })));
  }
}), WORK = { ScriptBlock: "scriptblock 0 must alias=Command in=ComputerName", FilePath: "string must alias=PSPath in=FilePath", Name: "string prop", InitializationScript: "scriptblock 1", ArgumentList: "object[] alias=Args", InputObject: "object pipe" }, TELL = { ScriptBlock: "What to do, in braces. Variables from outside need `$using:` in front of their name.", FilePath: "Or a script file.", Name: "A name for the job, so that you do not have to remember its number.", ArgumentList: "Values for param() or `$args` in the block.", InitializationScript: "Runs first, for example to load a module." };
cmdlet("Start-Job", { alias: ["sajb"], module: CORE, syn: "Runs commands in the background, in a process of their own.", set: "ComputerName", params: { ...WORK, WorkingDirectory: "string" }, real: ["Credential", "Authentication", "PSVersion", "RunAs32", "LiteralPath", "DefinitionName", "DefinitionPath", "Type"], about: { ...TELL, WorkingDirectory: "The folder in which the job starts." }, ex: [["Start-Job { Get-Date }", "Gives you a job, and the prompt is free again."], ["Start-Job -Name disks -ScriptBlock { Get-PSDrive }", "The same, with a name."]], ...starter(false) });
cmdlet("Start-ThreadJob", { module: "Microsoft.PowerShell.ThreadJob", syn: "Runs commands in the background, in a thread of this process. Much faster to start.", set: "ComputerName", params: { ...WORK, ThrottleLimit: "int" }, real: ["StreamingHost"], about: { ...TELL, ThrottleLimit: "How many thread jobs may work at the same time. 5 unless you say something else." }, ex: [["Start-ThreadJob { Get-Date }", "Like Start-Job, but it starts at once."]], ...starter(true) });
