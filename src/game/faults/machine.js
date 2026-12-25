/** Storm watch: processor, memory, disks, the clock and the tasks of the night. */
import { cut, fault } from "./fault.js";

const GB = 2 ** 30, SCRIPT = "C:\\Island\\Scripts\\radio-archive.ps1", CAM = "D:\\Reefcam";

export default [
  fault("hog", "The busy guest", ["turbine"], "Sort the processes by `CPU`, the highest first. One of them belongs neither to Windows nor to the station.",
    "Kimo had let the server paint a coral reef, with every grain of sand. It took all the processors. Work like that belongs on another machine.",
    ["Get-Process | Sort-Object CPU -Descending | Select-Object -First 5 Name, Id, CPU", "Stop-Process -Name coral-render -Force"],
    k => { k.proc({ name: "coral-render", user: "kimo", path: "C:\\Users\\kimo\\coral-render.exe", load: 3.8, cpu: 61240, ws: 412 * 2 ** 20, start: k.ago({ hours: 4, mins: 30 }) }); }, { easy: true, free: ["process coral-render"] }),
  fault("greedy", "It never lets go", ["turbine"], "Sort the processes by `WorkingSet64`, the highest first. The one on top is needed, so ending it for good is no answer.",
    "The API kept every answer that it ever gave. That is a memory leak. A restart of the service gives the memory back. The real repair is a better program.",
    ["Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 5 Name, Id, @{ Name = 'GB'; Expression = { [math]::Round($_.WorkingSet64 / 1GB, 1) } }", "Restart-Service IslandApi"],
    k => { const p = k.s.procs.find(x => x.name === "island-api"); p.ws = Math.round(11.7 * GB); p.pm = Math.round(11.9 * GB); p.leak = 210000; }),
  fault("full", "No room", ["pump", "radio"], "Take all files below `C:\\Island` with `Get-ChildItem -Recurse -File`, and sort them by `Length`.",
    "Somebody had switched on a debug log to find a mistake, and nobody switched it off again. It had grown to 31 GB.",
    ["Get-PSDrive C", "Get-ChildItem C:\\Island -Recurse -File | Sort-Object Length -Descending | Select-Object -First 5 FullName, Length", "Remove-Item C:\\Island\\Logs\\turbine-debug.log"],
    k => { k.big("C:\\Island\\Logs\\turbine-debug.log", 31.2 * GB, { mt: k.ago({ mins: 2 }) }); }, { easy: true }),
  fault("pictures", "Every picture ever", ["radio", "harbour"], "This time it is drive D. One folder holds nearly everything, and somebody left a note in it. Not all of it may go.",
    "Kimo's camera packs a zip every second day, and nothing ever threw one away. Only the last 30 days are needed.",
    ["Get-PSDrive D", `Get-ChildItem ${CAM} | Sort-Object LastWriteTime | Select-Object Name, LastWriteTime, Length`, `Get-Content ${CAM}\\README.txt`, `Get-ChildItem ${CAM}\\*.zip | Where-Object LastWriteTime -lt (Get-Date).AddDays(-30) | Remove-Item`],
    k => {
      k.file(`${CAM}\\README.txt`, "The camera on the reef puts a zip here every second day.\nThe last 30 days are needed for the coral count.\nOlder ones may go. Ask nobody, delete them. Kimo\n", { mt: k.ago({ days: 50 }) });
      for (let i = 0; i < 25; i++) { const mt = k.ago({ days: 2 * i, hours: 7 }); k.big(`${CAM}\\reef-${new Date(mt).toISOString().slice(0, 10)}.zip`, (7.3 + (i * 7 % 5) / 20) * GB, { mt }); }
    }),
  fault("clock", "Half a repair", ["turbine"], "Which service is called Windows Time? Look at its `Status`, and do not stop there.",
    "The time service was stopped, and its start type was Manual. To start it is half of the repair: after the next restart it would have been asleep again.",
    ["Get-Service W32Time | Select-Object Name, Status, StartType", "Set-Service W32Time -StartupType Automatic", "Start-Service W32Time"],
    k => k.ps("Stop-Service W32Time", "Set-Service W32Time -StartupType Manual")),
  fault("fine", "It says that it is fine", ["workshop", "lighthouse"], "The task runs every night, and its last result is a 0. Do not believe it. Run its script by hand and read what comes.",
    "The script copied the radio log to `D:\\Backups`, and the folder is called `D:\\Backup`. An error in the middle does not stop a script, so the task still reported a 0.",
    [SCRIPT, `edit ${SCRIPT}`, { edit: t => t.replace("Backups", "Backup"), say: "write Backup where Backups stands, then Ctrl+S and Ctrl+Q" }, SCRIPT],
    k => cut(k, SCRIPT, "D:\\Backup\\", "D:\\Backups\\"))
];
