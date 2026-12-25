/** Storm watch: cards, routes, names, the firewall and the machine next door. */
import { fault } from "./fault.js";

const HOSTS = "C:\\Windows\\System32\\drivers\\etc\\hosts";

export default [
  fault("silence", "All at once", ["cable"], "When everything is silent at once, look for the thing that all of it needs. Begin at the very bottom, with `Get-NetAdapter`.",
    "The network card was disabled. Without a card there is no address, and without an address nobody finds this server.",
    ["Get-NetAdapter", "Enable-NetAdapter Ethernet"], k => k.ps("Disable-NetAdapter Ethernet -Confirm:$false"), { easy: true }),
  fault("gateway", "The wrong door", ["cable"], "The island answers, the mainland does not. Over which address does this server send everything that is far away?",
    "The default route went to 10.50.0.2. That is the name server. It answers a ping, but it hands nothing on. The way out is 10.50.0.1.",
    ["Test-Connection 203.0.113.80 -Count 1", "Get-NetRoute 0.0.0.0/0 | Select-Object DestinationPrefix, NextHop", "Remove-NetRoute 0.0.0.0/0 -Confirm:$false", "New-NetRoute 0.0.0.0/0 -InterfaceAlias Ethernet -NextHop 10.50.0.1"],
    k => k.ps("Remove-NetRoute 0.0.0.0/0 -Confirm:$false", "New-NetRoute 0.0.0.0/0 -InterfaceAlias Ethernet -NextHop 10.50.0.2")),
  fault("nobody", "Asking a wall", ["cable"], "Addresses work, names do not. Whom does this server ask when it needs a name?",
    "The card had 10.50.0.20 as its name server, and nobody lives there. Every name was a question without an answer.",
    ["Resolve-DnsName reef-01", "Get-DnsClientServerAddress -InterfaceAlias Ethernet", "Set-DnsClientServerAddress -InterfaceAlias Ethernet -ServerAddresses 10.50.0.2"],
    k => k.ps("Set-DnsClientServerAddress -InterfaceAlias Ethernet -ServerAddresses 10.50.0.20")),
  fault("liar", "The older answer", ["cable"], "The name server tells the truth. But Windows reads something else before it asks a name server.",
    "For a test, somebody had written a line for `weather.mainland.example` into the `hosts` file. What stands there wins against every name server.",
    ["Resolve-DnsName weather.mainland.example | Select-Object Name, IPAddress", `Get-Content ${HOSTS}`, `(Get-Content ${HOSTS}) | Where-Object { $_ -notmatch 'weather' } | Set-Content ${HOSTS}`],
    k => k.ps(`Add-Content ${HOSTS} "10.50.0.77\`tweather.mainland.example"`)),
  fault("wall", "The door from outside", ["cable"], "On the server itself the page opens. From outside it does not. What stands between the two?",
    "The firewall rule for the page was switched off. What no rule allows, the firewall keeps out.",
    ["(Invoke-WebRequest http://localhost).StatusCode", "Get-NetFirewallRule -DisplayName Island* | Select-Object DisplayName, Enabled, Action", "Enable-NetFirewallRule -DisplayName 'Island Web (HTTP-In)'"],
    k => k.ps("Disable-NetFirewallRule -DisplayName 'Island Web (HTTP-In)'")),
  fault("lockdown", "A no beats a yes", ["cable"], "The rule that lets people in is there, and it is on. Is there another rule that disagrees?",
    "Somebody had blocked the ports 8000 to 8999 because of the storm. When one rule allows and another one blocks, the block wins.",
    ["Get-NetFirewallRule -DisplayName Island* | Select-Object DisplayName, Enabled, Action", "Get-NetFirewallRule -Direction Inbound -Action Block -Enabled True | Select-Object DisplayName", "Remove-NetFirewallRule -DisplayName 'Storm lockdown'"],
    k => k.ps("New-NetFirewallRule -DisplayName 'Storm lockdown' -Direction Inbound -Protocol TCP -LocalPort 8000-8999 -Action Block | Out-Null")),
  fault("pump", "The machine next door", ["lighthouse"], "REEF-01 is alive. `Invoke-Command REEF-01 { ... }` lets you look at its services without leaving your chair.",
    "On REEF-01 the service ReefPump was stopped and disabled. Corals need water that moves, so this could not wait for the morning.",
    ["Invoke-Command REEF-01 { Get-Service ReefPump | Select-Object Name, Status, StartType }", "Invoke-Command REEF-01 { Set-Service ReefPump -StartupType Automatic; Start-Service ReefPump }"],
    k => k.ps("Invoke-Command REEF-01 { Stop-Service ReefPump; Set-Service ReefPump -StartupType Disabled }"))
];
