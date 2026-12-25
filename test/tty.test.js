/** The terminal without a page: keys go in, lines come out. */
import test from "node:test";
import assert from "node:assert/strict";
import { ansi, plain, slice, untab, wrap } from "../src/term/ansi.js";
import { colour, colourLines } from "../src/term/color.js";
import { Tty, keyName, meter, state } from "../src/term/tty.js";

const make = (o = {}) => new Tty({ cols: 80, rows: 20, pace: 0, ...o }), type = (t, s) => { for (const c of s) t.key(c); }, keys = (t, ...k) => k.forEach(x => t.key(x)), shown = t => t.lines.map(l => plain(l.parts));
const shell = (...history) => ({ con: { history } }), open = (t, ...h) => t.readCommand("PS C:\\> ", shell(...h)), look = t => t.look().rows.map(plain);

test("colour codes become classes, and the style goes on into the next write", () => {
  assert.deepEqual(ansi("\x1b[31;1mno\x1b[0m yes").map(p => [p.t, p.c]), [["no", "f1 bold"], [" yes", ""]]); const st = {}; ansi("\x1b[32mgreen", st); assert.equal(ansi("still", st)[0].c, "f2"); assert.equal(ansi("\x1b[38;2;255;0;16mx")[0].s.color, "#ff0010");
  assert.equal(wrap(ansi("abcdef"), 4).length, 2); assert.equal(plain(slice(ansi("\x1b[31mabc\x1b[0mdef"), 2, 4)), "cd"); assert.equal(untab("a\tb"), "a       b");
});
test("a line of PowerShell gets its colours, and nothing gets lost or throws", () => {
  for (const s of ["Get-Process -Name chrome | Where-Object { $_.CPU -gt 100 }", "'open", "((", "", "$a = @{ x = 1 } # note"]) assert.equal(plain(colour(s)), s); assert.equal(colour("Get-Date -Year 2026")[0].c, "ps-command"); assert.equal(colourLines("a\nb").length, 2);
});
test("what is typed goes to the shell, and the line stays on the screen", async () => {
  const t = make(), p = open(t); type(t, "Get-Dat"); keys(t, "e", "Enter"); assert.equal(await p, "Get-Date"); assert.deepEqual(shown(t), ["PS C:\\> Get-Date"]); assert.equal(t.lines[0].kind, "cmd"); assert.equal(t.input, null);
  t.write("one\r\ntwo\nha"); t.write("lf\n"); assert.deepEqual(shown(t).slice(1), ["one", "two", "half"]); t.write("10%\r20%"); assert.equal(plain(t.tail), "20%"); t.write("\x1b[2Jnew"); assert.deepEqual([t.lines.length, plain(t.tail)], [0, "new"]);
});
test("keys that move, delete, undo and select", async () => {
  const t = make(); open(t); type(t, "Get-ChildItem C:\\Logs"); keys(t, "Ctrl+Backspace"); assert.equal(t.input.text, "Get-ChildItem C:\\"); keys(t, "Home", "Delete", "End", "Backspace"); assert.equal(t.input.text, "et-ChildItem C:"); keys(t, "Ctrl+z", "Ctrl+z"); assert.equal(t.input.text, "Get-ChildItem C:\\"); keys(t, "Ctrl+y"); assert.equal(t.input.text, "et-ChildItem C:\\");
  keys(t, "Escape"); assert.equal(t.input.text, ""); type(t, "one two"); keys(t, "Ctrl+Shift+ArrowLeft"); assert.equal(t.input.text.slice(...t.range()), "two"); keys(t, "Ctrl+c"); assert.equal(t.clip, "two"); assert.ok(t.input, "Ctrl+C with a selection only copies"); keys(t, "Ctrl+a", "x"); assert.equal(t.input.text, "x");
});
test("Ctrl+C gives up the line, and stops what is running", async () => {
  const t = make({ pace: 1 }), p = open(t); type(t, "oops"); t.key("Ctrl+c"); assert.equal(await p, false); assert.match(shown(t)[0], /oops\^C$/); const nap = t.sleep(1e6); t.key("Ctrl+c"); assert.equal(await nap, "INT"); assert.equal(await t.sleep(1), undefined); t.key("Ctrl+c"); assert.equal(await t.sleep(0), "INT", "it also counts between two waits");
});
test("what is typed while something runs waits for the next prompt", async () => { const t = make(); type(t, "dir"); t.key("Enter"); assert.equal(await open(t), "dir"); });
test("the history: arrows, F8, Ctrl+R and the grey rest of a line", () => {
  const t = make(); open(t, "Get-Date", "Get-Service bits", "Get-Date", "cd C:\\"); keys(t, "ArrowUp", "ArrowUp"); assert.equal(t.input.text, "Get-Date"); keys(t, "ArrowUp", "ArrowUp"); assert.equal(t.input.text, "Get-Service bits", "a command that was typed twice comes once"); keys(t, "ArrowDown", "ArrowDown", "ArrowDown"); assert.equal(t.input.text, "");
  type(t, "get-s"); assert.equal(t.guess, "ervice bits"); assert.match(look(t)[0], /get-service bits/i); t.key("ArrowRight"); assert.equal(t.input.text.toLowerCase(), "get-service bits"); keys(t, "Escape"); type(t, "cd"); t.key("F8"); assert.equal(t.input.text, "cd C:\\"); keys(t, "Escape", "Ctrl+r"); type(t, "bits"); assert.equal(t.input.text, "Get-Service bits"); assert.match(t.look().status, /bck-i-search: bits_/); type(t, "zz"); assert.match(t.look().status, /^failed/); t.key("Ctrl+g"); assert.equal(t.input.text, "");
  t.predict = false; type(t, "get-s"); assert.equal(t.guess, "", "a recall prompt must not give the answer away");
});
test("an open quote or block goes on in the next line", async () => {
  assert.equal(state("1..3 | ForEach-Object {"), "more"); assert.equal(state("'abc"), "more"); assert.equal(state("Get-Date"), null); assert.equal(state("Get-Date `"), "more"); const t = make(), p = open(t); type(t, "if (1) {"); keys(t, "Enter"); type(t, "2 }"); assert.deepEqual(look(t), ["PS C:\\> if (1) {", ">> 2 }"].map((l, i) => i ? `${l} ` : l)); t.key("Enter"); assert.equal(await p, "if (1) {\n2 }");
  const q = open(t); t.paste("Get-Date\r\nGet-Location\r\n"); assert.equal(t.input.text, "Get-Date\nGet-Location"); t.key("Enter"); assert.equal(await q, "Get-Date\nGet-Location");
});
test("Tab goes through the choices, Ctrl+Space shows them all", () => {
  const all = ["Get-Service", "Get-ScheduledTask", "Get-SmbShare"], t = make({ ask: (sh, text, pos) => ({ from: 0, to: pos, options: all }) }); open(t); type(t, "Get-S"); keys(t, "Tab"); assert.equal(t.input.text, "Get-Service"); keys(t, "Tab", "Tab", "Tab"); assert.equal(t.input.text, "Get-Service"); keys(t, "Shift+Tab"); assert.equal(t.input.text, "Get-SmbShare"); keys(t, "Ctrl+z"); assert.equal(t.input.text, "Get-S");
  keys(t, "Ctrl+Space"); assert.equal(t.grid().n, 3); keys(t, "c"); assert.equal(t.input.text, "Get-ScheduledTask", "typing makes the list shorter"); keys(t, "Escape"); assert.deepEqual([t.input.text, t.input.menu], ["Get-S", null]); keys(t, "Ctrl+Space", "ArrowRight", "Enter"); assert.equal(t.input.text, "Get-ScheduledTask"); assert.ok(t.input, "Enter in the menu does not run the line");
  const files = make({ ask: (sh, text, pos) => ({ from: 3, to: pos, options: [{ text: "'C:\\Program Files'", kind: "folder" }, "C:\\Logs"] }) }); open(files); type(files, "cd C:\\"); keys(files, "Ctrl+Space"); assert.deepEqual(files.grid().rows.flat().map(o => o.label), ["Program Files", "Logs"]); const none = make({ ask: () => { throw new Error("broken"); } }); open(none); none.key("Tab"); assert.equal(none.input.text, "", "a completer that breaks only rings the bell");
});
test("questions: an answer, a secret, and a line break in the prompt", async () => { const t = make(), p = t.readLine("Really?\n[Y] Yes  [N] No: "); type(t, "y"); assert.equal(look(t)[0], "[Y] Yes  [N] No: y "); t.key("Enter"); assert.equal(await p, "y"); assert.equal(shown(t)[0], "Really?"); const q = t.readLine("Password: ", { hidden: true }); type(t, "abc"); assert.equal(look(t)[0].trim(), "Password: ***"); t.key("Enter"); assert.equal(await q, "abc"); assert.ok(!shown(t).join("\n").includes("abc")); });
test("a long text stops after every page", async () => { const t = make({ rows: 5 }), text = Array.from({ length: 12 }, (_, i) => `line ${i}`).join("\n"), p = t.page(text); assert.equal(t.screen.kind, "more"); assert.equal(t.lines.length, 4); t.key("Enter"); assert.equal(t.lines.length, 5); t.key(" "); assert.equal(t.lines.length, 9); t.key("q"); assert.equal(await p, 0); assert.equal(t.screen, null); assert.equal(await t.page("short"), 0); });
test("the editor opens in the window, saves and closes", async () => { const t = make(), kept = []; const p = t.edit({ path: "C:\\a.txt", text: "hi", save: x => { kept.push(x); return null; } }); type(t, "Oh "); keys(t, "Ctrl+s", "Ctrl+q"); assert.equal(await p, 0); assert.deepEqual(kept, ["Oh hi"]); assert.equal(t.screen, null); });
test("a picture that changes goes on until q", async () => { const t = make(); let n = 0; const p = t.live(async () => `tick ${n++}`); await new Promise(r => setTimeout(r, 5)); assert.equal(t.screen.text, "tick 0"); t.key("x"); await new Promise(r => setTimeout(r, 5)); assert.equal(t.screen.text, "tick 1"); t.key("q"); await p; assert.equal(t.screen, null); });
test("progress bars stand one below the other, and go away", () => { const t = make(); t.progress({ id: 1, activity: "Copy", status: "30%", percent: 30 }); t.progress({ id: 2, parent: 1, activity: "File", percent: 50 }); const m = t.meters().map(plain); assert.equal(m.length, 2); assert.match(m[0], /^Copy \[30%/); assert.match(m[1], /^ {2}File \[/); t.progress({ id: 1, done: true }); assert.equal(t.meters().length, 0); assert.ok(plain(meter({ activity: "x".repeat(200), status: "y".repeat(200) }, 80)).length <= 80); });
test("a closed terminal takes nothing any more", async () => { const t = make(); let told = 0; t.subscribe(() => told++); t.stop(); t.write("x"); assert.equal(t.key("a"), false); assert.equal(t.lines.length, 0); await new Promise(r => setTimeout(r, 5)); assert.equal(told, 0); });
test("the names of the keys", () => {
  const e = (key, o = {}) => keyName({ key, getModifierState: () => false, ...o }); assert.equal(e("a"), "a"); assert.equal(e("A", { shiftKey: true }), "A"); assert.equal(e("c", { ctrlKey: true }), "Ctrl+c"); assert.equal(e(" ", { ctrlKey: true }), "Ctrl+Space"); assert.equal(e("Tab", { shiftKey: true }), "Shift+Tab"); assert.equal(e("Shift"), null); assert.equal(e("0", { ctrlKey: true }), null, "the browser keeps its zoom");
  assert.equal(keyName({ key: "|", ctrlKey: true, altKey: true, getModifierState: m => m === "AltGraph" }), "|", "AltGr writes letters"); assert.equal(e("F3"), "F3");
});
