/** Plays every mission: each step is open before its answer and done after it, for the model answer and every alternative. And the rules for what is written in a mission. */
import test from "node:test";
import assert from "node:assert/strict";
import { ALL, EGGS, PODS, byId } from "../src/game/missions/index.js";
import { LESSONS } from "../src/game/lessons/index.js";
import { attempt } from "../src/game/pool.js";
import { pick, play, tail, words } from "./bench.js";

/** What every mission has to teach, from the contract. A mission may bring one or two cards more. */
const SYLLABUS = {
  a1: "gci gc verb-noun gci-force alias", a2: "pwd cd cd-up cd-home cd-back", a3: "ni-dir ni-file cp cp-r mv ren rm rm-r", a4: "gcm-noun gcm-verb gcm-wild help help-ex", a5: "whatif confirm gci-r gci-filter test-path",
  b1: "ps gm select dot fl", b2: "where where-block ops like and", b3: "sort sort-desc first measure measure-sum", b4: "group foreach-obj expand unique calc", b5: "chain ft ft-last",
  c1: "var gc-head gc-tail gc-count gc-wait index", c2: "sls sls-files sls-context sls-notmatch sls-simple sls-list", c3: "split item count-codes gc-where", c4: "match replace join string-methods format-op", c5: "redirect append set-content ea tee",
  d1: "import-csv export-csv cast-int csv-delim", d2: "from-json to-json raw dive json-set", d3: "hash hash-get array pso ordered", d4: "date-format adddays older-than timespan", d5: "folder-size mb round psdrive zip unzip",
  e1: "if else quotes subexpr", e2: "foreach range plusplus while switch", e3: "ps1 run-ps1 execpolicy param param-typed unblock", e4: "exit lastexit stderr try ea-stop throw", e5: "function return pipe-in dot-source splat",
  f1: "ps-cpu ps-ws kill start-process ps-path", f2: "svc svc-start svc-stop svc-restart svc-auto svc-stopped", f3: "svc-deps svc-force cim-svc", f4: "winevent filterhash event-level event-msg", f5: "new-service remove-service sc-failure reboot",
  g1: "new-user securestring get-user set-user disable-user", g2: "get-group group-add group-members group-remove new-group", g3: "get-acl icacls icacls-grant set-acl owner", g4: "reg-drive reg-get reg-set reg-new reg-del", g5: "env env-list env-machine path-split run-key",
  h1: "ipconfig netadapter ping route", h2: "dns tnc listen port-owner", h3: "fw-list fw-new fw-off fw-remove fw-profile", h4: "iwr iwr-out irm irm-post irm-headers", h5: "new-ip set-dns smb-list smb-new unc",
  i1: "task-action task-trigger task-register task-list task-info task-run", i2: "job job-get job-receive job-wait parallel", i3: "enter-pssession invoke-command pssession using fan-out", i4: "module-list module-import module-find module-install gcm-module", i5: "profile transcript history uptime cleanup"
};
const NOTHING = "$null";

/* ---------- playing ---------- */
for (const m of ALL.filter(m => pick(m.id))) {
  test(`${m.id} ${m.title}: model answers`, async () => {
    const { b, run, passed, said, bugs } = await play(m, 0);
    for (const [i, s] of m.steps.entries()) {
      if (s.loose && passed.includes(i)) continue; await b.run(NOTHING); assert.ok(!passed.includes(i), `step ${i + 1} is done before its answer: ${s.goal}`); b.io.text = ""; const n = said.length;
      await b.run(...[s.fix].flat()); assert.deepEqual(bugs, [], "simulator or check error"); assert.ok(passed.includes(i), `step ${i + 1} not accepted: ${s.goal}\nBuck: ${said.at(-1)?.t}\n--- terminal ---\n${tail(b)}`);
      assert.ok(!said.slice(n).some(x => x.harm), `step ${i + 1}: the model answer breaks something: ${said.at(-1)?.t}`); if (!m.boss && !m.steps[i + 1]?.loose) assert.equal(run.i, i + 1, `step ${i + 1} also finished later steps`);
    }
    assert.ok(run.won);
  });
  for (const [i, s] of m.steps.entries()) for (const alt of s.alt ?? []) test(`${m.id} step ${i + 1} also accepts: ${words(alt)}`, async () => {
    const { b, passed, said, bugs } = await play(m, i); await b.run(...[alt].flat()); assert.deepEqual(bugs, []); assert.ok(passed.includes(i), `not accepted: ${s.goal}\nBuck: ${said.at(-1)?.t}\n--- terminal ---\n${tail(b)}`);
  });
}
for (const e of EGGS.filter(e => pick(e.mission))) test(`recall ${e.id}: ${e.ask}`, async () => {
  assert.ok(await attempt(e, e.fix), "model answer refused"); for (const a of e.alt ?? []) assert.ok(await attempt(e, a), `refused: ${words(a)}`); assert.ok(!await attempt(e, NOTHING), "accepts doing nothing"); if (!/^gci/.test(e.id)) assert.ok(!await attempt(e, "Get-ChildItem"), "accepts a plain Get-ChildItem");
});

/* ---------- writing ---------- */
const even = t => (t.match(/`/g) ?? []).length % 2 === 0, code = t => t.replace(/`[^`]*`/g, "``");
/** Rules for every sentence: plain words, whole backticks, nothing that shouts. */
export function plain(t, at, { loud = false } = {}) {
  assert.ok(typeof t === "string" && t.trim() === t && t, `${at}: empty, or spaces around it: "${t}"`); assert.doesNotMatch(t, /[\u2014\u2013]|\p{Extended_Pictographic}/u, `${at}: ${t}`); assert.ok(even(t), `${at}: unbalanced backticks in ${t}`); assert.doesNotMatch(code(t), /\b(?:simply|just|obviously)\b/i, `${at}: ${t}`); assert.doesNotMatch(t, / {2}/, `${at}: two spaces in ${t}`); if (!loud) assert.ok(!code(t).includes("!"), `${at}: no need to shout: ${t}`);
}
test("every id is used once", () => {
  const ids = [...ALL.map(m => m.id)]; assert.equal(new Set(ids).size, ids.length); const eggs = EGGS.map(e => e.id); assert.equal(new Set(eggs).size, eggs.length, `twice: ${eggs.filter((x, i) => eggs.indexOf(x) !== i)}`); assert.equal(PODS.length, 10);
  assert.deepEqual(ALL.filter(m => !m.boss).map(m => m.id), Object.keys(SYLLABUS)); for (const pod of PODS) assert.ok(byId[pod.boss.id], pod.id);
});
for (const m of ALL.filter(m => pick(m.id))) test(`${m.id} ${m.title}: everything is there, in plain words`, () => {
  for (const k of ["title", "mins", "from", "scene", "hook", "auto", "gotcha", "v5"]) assert.ok(m[k], `${m.id} lacks ${k}`); assert.ok(m.mins >= 4 && m.mins <= 12, `${m.mins} minutes`); assert.ok(["tala", "rafi", "odette", "kimo", "bea"].includes(m.from), m.from); for (const k of ["title", "hook", "gotcha", "v5"]) plain(m[k], k); plain(m.scene, "scene", { loud: true }); assert.match(m.hook, /[.?]$/, "hook");
  const [min, max] = m.boss ? [6, 8] : [4, 6]; assert.ok(m.steps.length >= min && m.steps.length <= max, `${m.steps.length} steps`); if (m.boss) { assert.ok(m.intro && !m.eggs?.length, "a boss has an intro and no recall questions"); assert.equal(m.taunts?.length, 4, "four taunts"); plain(m.intro, "intro"); for (const t of m.taunts) { plain(t, "taunt", { loud: true }); assert.equal(code(t), code(t).toUpperCase(), t); } } else assert.ok(m.eggs?.length >= 2 && m.eggs.length <= 4, `${m.eggs?.length} recall questions`);
  for (const [i, s] of m.steps.entries()) {
    const at = `step ${i + 1}`; assert.equal(s.hints?.length, 3, `${at}: three hints`); assert.ok(s.why && s.fix && typeof s.check === "function", at); for (const t of [s.goal, s.why, ...s.hints]) { plain(t, at); assert.match(t, /[.?:`]$/, `${at}: ${t}`); } assert.match(s.hints[0], /\?/, `${at}: the first hint asks something`); assert.match(s.hints[2], /`/, `${at}: the third hint shows the line`);
    for (const f of [s.fix, ...s.alt ?? []].flat(2)) assert.ok(typeof f === "string" || f.press || typeof f.edit === "function" && f.say, `${at}: an editor answer needs a "say"`); assert.ok(s.gone === undefined || s.gone !== i + 1 && m.steps[s.gone - 1], `${at}: gone names no other step`);
  }
  for (const e of m.eggs ?? []) { plain(e.ask, `recall ${e.id}`); assert.match(e.ask, /[.?]$/, e.ask); assert.ok(e.fix && e.name, e.id); const first = [e.fix].flat()[0]; if (typeof first === "string") assert.ok(!e.ask.toLowerCase().includes(first.trim().split(/\s/)[0].toLowerCase()) || !/-/.test(first.split(/\s/)[0]), `recall ${e.id} names its command`); }
});
for (const m of ALL.filter(m => SYLLABUS[m.id] && pick(m.id))) test(`${m.id} teaches what the syllabus promises`, () => { const own = (LESSONS[m.id]?.cards ?? []).map(c => c.id), L = SYLLABUS[m.id].split(" "); assert.deepEqual(L.filter(id => !own.includes(id)), [], "cards are missing"); assert.ok(own.length <= L.length + 2, `${own.length - L.length} cards more than planned`); });
