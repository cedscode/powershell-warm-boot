# Warm Boot

You are the new admin on Registry Key, a tiny tropical island with one power station and one Windows server. The last ferry is gone and the storm season begins. The crew brings you problems, and you solve them by typing real PowerShell. Every command is explained before you need it.

The server is simulated in the browser. Nothing you type there touches your own computer.

This is the warm sibling of Cold Boot, the Linux game.

## Start

```powershell
npm run dev
```

It opens at http://localhost:5179. Ctrl+C in the terminal stops it.

On a fresh copy of the folder, run `npm install` once first.

## What is in it

- **10 huts, 45 missions, 10 bosses.** The first five huts are what interviews ask about: finding your way, the pipeline, text and logs, data, scripts. Then Windows administration: processes and services, users and rights and the registry, network and web, scheduled tasks and remoting. The last hut is one night with everything at once. About 8 and a half hours in total, around ten minutes per mission.
- **Commands.** 249 cards, each with a short explanation: what it does, what every piece of it means, an example with its real output, and what the same thing is called in bash. They start locked, and every step you finish unlocks the ones it used. You can search them by name, by the Linux name, or by what they are for ("disk full").
- **Once more.** A finished mission comes back after 3 days, a boss after 7, this time without explanations. When a round goes well, the next break gets longer. When you needed a lot of help, it comes back in 2 days.
- **Tide pool.** 161 short questions, six at a time, about a minute. A command you used comes back two days later. If you still know it, it counts as known. If you forgot it, its explanation opens right there.
- **Screening call.** 42 one-liners on the phone. What does this line do, which one is right, what is the trap? It is the kind of question a recruiter asks, for example why `CPU` in `Get-Process` is not a percentage.
- **Storm watch.** 24 things that break. Nobody tells you what is wrong. The watch ends when all 16 lamps are green, also after a restart.
- **Sandbox.** A whole server for you alone. Nothing there counts.
- **Field notes.** A few lines after each mission, ready to copy into your notes.

The server behaves like Windows Server 2025 with PowerShell 7.6. The notes say where the old Windows PowerShell 5.1 differs.

## While you play

- **Any way that works counts.** The game looks at the server, not at which command you typed. `ls` is as good as `Get-ChildItem`.
- **Breaking something else does not count.** If a file, an account or a service got lost on the way, Buck names it. Repair it, or press "Rewind step".
- **Forgot a command?** F2 opens the command book next to the terminal. The first time you play a mission, looking something up is free. In a round from memory it counts as help.
- **What does this word do?** While you type, the panel under the prompt explains every word: the command, each parameter, each value. An unfinished word shows what it can become, except in rounds from memory, in boss fights and in the storm.
- **Stuck?** F1 asks Buck, the hermit crab. The help comes in four levels: a question, the tool, the option, the answer.
- **What went through the pipe?** F3 shows the X-ray: every command of your last line, and which objects came out of it.
- **Not in the mood for a round?** "Something new" on the island takes you to the next mission instead. The round waits until tomorrow.
- **You know most of it already?** Settings, "Explain new commands first", off. Or go straight for the boss of a hut: beating it finishes the whole hut.
- **The terminal looks frozen?** Ctrl+C stops a running command. `q` leaves a page with `-- More --`.
- **Scripts.** `edit NAME.ps1` opens a small editor. Ctrl+S saves, Ctrl+Q leaves.

In the terminal, Tab completes, Ctrl+Space shows all choices, and Ctrl+R searches your older lines, as in a real PowerShell window.

## Your progress

It is saved in `progress.json` in this folder, with a second copy in the browser. To begin again from zero: Settings, then "Start over".

`npm run report` prints where you stand: what is finished and unlocked, which commands you still knew two days later, how your rounds from memory went, and what to look at again. It only reads the save file.

`npm run status` says in a few lines whether you are comfortable: the four core topics (marked "core") have to be known, which means finished and still right two days later. The other topics are a bonus.

`npm run check` updates a study page in small steps: it remembers what the page said last time (`page.json`, only on your computer) and prints just the lines that changed.

The home screen has practice for today and for this week. The game picks it from what needed hints or was looked up. `npm run coach` prints the weak spots in a few lines, and `npm run coach -- set` reads a plan with a note, commands to focus on and extra tasks (`plan.json`, only on your computer). The format is at the top of `coach.js`.

Your name on the server is `PLAYER` in `src/game/config.js`.

## Folders

| Folder | What it holds |
|---|---|
| `src/sim` | The simulated server: files, users, services, disks, network, registry, tasks |
| `src/sim/core` | The PowerShell language: reading a line, running it, objects, tables, errors |
| `src/sim/cmdlets` | The commands, one file per topic |
| `src/sim/image` | What is on the three machines when the game starts |
| `src/game` | Checks, hints, rounds, Tide pool, Screening call, Storm watch, progress, report |
| `src/game/missions` | The missions, one file per hut |
| `src/game/lessons` | The command cards, one file per hut |
| `src/term` | The terminal itself |
| `src/art` | Pixel art, drawn by code |
| `src/components`, `src/views` | The screens (React) |
| `test` | Tests |

Some names in the code are older than the island: a hut is a `pod`, a crab is an `egg` until it moves in and a `bird` after that.

## Add a mission

Missions live in `src/game/missions/`, one file per hut. Add an entry to the `missions` list of a hut. A step looks like this:

```js
S("What should be true afterwards.",
  ["A question?", "The tool, `Start-Service`.", "The exact line: `Start-Service TideGauge`"],
  "Start-Service TideGauge",          // the command that solves it, or a list of them
  "One sentence on why it matters.",
  p => p.up("TideGauge"),             // looks at the server, not at what was typed
  {
    alt: ["Set-Service TideGauge -Status Running"],              // other lines that must count
    near: p => p.typed(/tide/i) && "What to say when it is almost right."
  })
```

`src/game/checks.js` lists everything that `p` can look at.

Then give the mission its explanations in the file with the same name in `src/game/lessons/`. Every step names the cards it uses:

```js
a7: {
  cards: [
    card("gci-name", "Get-ChildItem -Name", "Shows only the names.",
      [["Get-ChildItem", "show what is in"], ["FOLDER", "this folder"], ["-Name", "only the names"]],   // piece by piece
      [["Get-ChildItem C:\\Island -Name", "No table, only names."]],                                    // examples: they really run
      { bash: ["ls", "The same."], find: "short list" })
  ],
  steps: ["gci-name", "gci-name gc"]                                   // the cards for step 1 and for step 2
}
```

`src/game/lessons/card.js` lists every field. Words in capitals, such as `FOLDER`, are what the player has to fill in.

Two more fields of a step, for the rare case:

- `free` names what this step may take away. Anything else that goes missing stops the step.
- `gone: 3` says that step 3 takes away what this step asks about. Whoever did step 3 first gets this one as well.

Then run the tests. They play every mission with its own solution, run every example, and fail if a step cannot be won or has no explanation.

## Add a command

Write it into one of the files in `src/sim/cmdlets/`:

```js
cmdlet("Get-Tideline", {
  syn: "Shows how high the water stands.",                           // for Get-Help
  params: { Place: "string[] 0 pipe", Metres: "switch" },            // type, position, takes the pipe
  about: { Place: "The name of the place.", Metres: "In metres instead of feet." },
  ex: [["Get-Tideline Jetty -Metres", "The water at the jetty."]],
  async process(c) {
    for (const name of c.p.Place ?? ["Jetty"])
      await c.out(make("Island.Tide", { Place: name, Height: c.p.Metres ? 1.2 : 3.9 }));
  }
});
```

Binding, the pipeline, Tab, `Get-Help` and the table come by themselves. `src/sim/core/registry.js` explains the parameter line and everything that `c` can do. List the real parameters that you leave out in `real: [...]`. The server then says that it does not have them, instead of calling a real parameter wrong.

A real command that is missing altogether belongs in `src/sim/real.js`. Words from bash that people type out of habit get a sentence in `src/game/notfound.js`.

## Tests

```powershell
npm test
```

All of them take a few minutes. Only one hut (the letter is the first one of the mission id):

```powershell
$env:ONLY = "g"; node --test test/missions.test.js test/answers.test.js; $env:ONLY = $null
```

The files in `test/answers` list answers that must count and wrong ones that must not, per step and per question. If the game ever judges you unfairly, add your line there first.

## What the server cannot do

- It is PowerShell 7.6. The old `powershell.exe` 5.1 is not on it.
- Not every parameter of every command is there. A missing one says so by name. A real command that is missing says that, too.
- `netsh` knows only the firewall (`advfirewall`), `reg` cannot export, `schtasks` has no monthly and no event triggers.
- Rights on registry keys can be read, but not changed.
- `Set-TimeZone` works only inside UTC+8.
- .NET is there only as far as one-liners need it: text, dates, numbers, files, a few network calls. `[xml]` and `[ref]` are missing.
- Checks such as `[ValidateRange(1,5)]` work inside `param( )`, but not in front of a plain variable.
- One letter of a text, like `'abc'[0]`, is a short text here. In the real one it is a `[char]`.
