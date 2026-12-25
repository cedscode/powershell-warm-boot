/** Storm watch: services and the programs behind them. */
import { cut, fault } from "./fault.js";

const BIN = "C:\\Island\\bin", WEB = `${BIN}\\island-web.json`, API = `${BIN}\\island-api.json`, RADIO = `${BIN}\\radio-relay.json`, TURBINE = `${BIN}\\turbine-monitor.json`;
/** What a program wrote into the Application log. */
const log = name => `Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = '${name}' } -MaxEvents 3 | Format-List TimeCreated, Message`;
/** Start a service that cannot start: it stays down, and the event log knows the reason, like after a restart in the night. */
const fails = (k, name) => k.ps(`try { Start-Service ${name} -ErrorAction Stop } catch { $null }`);

export default [
  fault("asleep", "Nobody switched it on", ["turbine"], "`Get-Service IslandWeb | Select-Object Name, Status, StartType`. Two of the three words should be different.",
    "Somebody had stopped the web service and disabled it. A disabled service cannot be started, not even by hand, and no restart brings it back.",
    ["Get-Service IslandWeb | Select-Object Name, Status, StartType", "Set-Service IslandWeb -StartupType Automatic", "Start-Service IslandWeb"],
    k => k.ps("Stop-Service IslandWeb", "Set-Service IslandWeb -StartupType Disabled"), { easy: true }),
  fault("comma", "One small sign", ["turbine"], "It will not start, and the Application log says why. Ask for the events of `IslandWeb`. The message even has a line and a column.",
    "A comma was missing in `island-web.json`. The program could not read its settings, so it gave up.",
    ["Start-Service IslandWeb", log("IslandWeb"), `edit ${WEB}`, { edit: t => t.replace(/("port": 80)(?!,)/, "$1,"), say: "put a comma after 80, then Ctrl+S and Ctrl+Q" }, "Start-Service IslandWeb"],
    async k => { cut(k, WEB, '"port": 80,', '"port": 80'); await k.ps("Stop-Service IslandWeb"); await fails(k, "IslandWeb"); }),
  fault("squatter", "Somebody sits on the port", ["turbine", "cable"], "The program is fine, and its settings are too. Read what `IslandApi` wrote into the Application log when it tried to start.",
    "Kimo had tried out a camera program and given it port 8080. One port belongs to one program, so the API could not have it.",
    ["Start-Service IslandApi", log("IslandApi"), "Get-Process -Id (Get-NetTCPConnection -LocalPort 8080 -State Listen).OwningProcess", "Stop-Process -Name coral-camera -Force", "Start-Service IslandApi"],
    async k => { await k.ps("Stop-Service IslandApi"); k.proc({ name: "coral-camera", user: "kimo", path: "C:\\Users\\kimo\\coral-camera.exe", load: 0.01, cpu: 31, start: k.ago({ hours: 3 }), listen: [8080] }); await fails(k, "IslandApi"); }, { free: ["process coral-camera"] }),
  fault("moved", "The room that moved", ["turbine"], "Two lamps, one cause. What does `RadioRelay` miss when it starts? Then read the names in `C:\\Island`.",
    "Somebody had tidied up and given `C:\\Island\\Radio` a new name. The service looked for its folder and did not find it, and neither did the night task that copies the radio log.",
    [log("RadioRelay"), "Get-ChildItem C:\\Island", "Rename-Item C:\\Island\\Radio-old Radio", "Start-Service RadioRelay"],
    async k => { await k.ps("Stop-Service RadioRelay", "Rename-Item C:\\Island\\Radio Radio-old"); await fails(k, "RadioRelay"); }),
  fault("chain", "The one below", ["turbine"], "Two lamps, one cause. `Get-Service RadioRelay -RequiredServices` shows who has to run first. What does that one say in the Application log?",
    "In `turbine-monitor.json` the interval was a word, and the program wants a number. TurbineMonitor could not start, and the radio waits for TurbineMonitor.",
    ["Get-Service RadioRelay -RequiredServices", log("TurbineMonitor"), `edit ${TURBINE}`, { edit: t => t.replace('"fast"', "5"), say: "write 5 where \"fast\" stands, then Ctrl+S and Ctrl+Q" }, "Start-Service RadioRelay"],
    async k => { cut(k, TURBINE, '"interval": 5', '"interval": "fast"'); await k.ps("Stop-Service TurbineMonitor -Force"); await fails(k, "RadioRelay"); }),
  fault("drawer", "The locked drawer", ["keys"], "The Application log of `IslandApi` names a file and an account. `icacls` shows who may read what.",
    "The key of the API stands in its settings, so somebody had locked the file away: only `ced` could open it. The service runs as SYSTEM, and it stood in front of a locked drawer.",
    [log("IslandApi"), `icacls ${API}`, `icacls ${API} /grant 'SYSTEM:R'`, "Start-Service IslandApi"],
    async k => { await k.ps("Stop-Service IslandApi", `icacls ${API} /inheritance:r /grant:r 'ced:F'`); await fails(k, "IslandApi"); }),
  fault("channel", "The wrong channel", ["cable"], "The service runs, and its log has no complaint. So on which port does it listen? And on which port does the island call?",
    "After a test the relay still listened on port 7071. It was running, and nobody could hear it: the island calls on 7070.",
    ["Get-Service RadioRelay", "Get-NetTCPConnection -OwningProcess (Get-Process radio-relay).Id -State Listen", `edit ${RADIO}`, { edit: t => t.replace("7071", "7070"), say: "write 7070 where 7071 stands, then Ctrl+S and Ctrl+Q" }, "Restart-Service RadioRelay"],
    async k => { cut(k, RADIO, "7070", "7071"); await k.ps("Restart-Service RadioRelay"); })
];
