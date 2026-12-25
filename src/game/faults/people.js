/** Storm watch: accounts, rights and shares. */
import { fault } from "./fault.js";

const KITCHEN = "C:\\Island\\Kitchen";

export default [
  fault("off", "Switched off", ["keys"], "`Get-LocalUser` shows everybody in one table. Compare the five people of the crew.",
    "Somebody had cleaned up old accounts and caught the wrong one. Kimo was out on the reef for two weeks, and in the meantime the account was disabled.",
    ["Get-LocalUser | Select-Object Name, Enabled, LastLogon", "Enable-LocalUser kimo"], k => { k.sys.s.users.kimo.last = k.ago({ days: 15, hours: 1 }); return k.ps("Disable-LocalUser kimo"); }, { easy: true }),
  fault("lastday", "The last day", ["keys"], "The account is enabled, and that is not the whole story. Look at everything it has, with `Select-Object *`.",
    "The account had an end date: the day when the ferry should have brought somebody new. Rafi is still here, and the account had expired on time.",
    ["Get-LocalUser rafi | Select-Object Name, Enabled, AccountExpires", "Set-LocalUser rafi -AccountNeverExpires"], k => k.ps("Set-LocalUser rafi -AccountExpires '2026-06-20 18:00'")),
  fault("deny", "One no", ["keys"], "Look at the rights of the folder with `icacls`. How often does Odette stand there, and is every line a yes?",
    "Next to the line that allowed Odette to write stood a line that denied it. A deny wins, so one more yes would not have helped. The no has to go.",
    [`icacls ${KITCHEN}`, `icacls ${KITCHEN} /remove:d odette`], k => k.ps(`icacls ${KITCHEN} /deny 'odette:(OI)(CI)(W)'`)),
  fault("doors", "The first of two doors", ["cable"], "The rights of the folder are fine. The share has a list of its own.",
    "On the share Odette could only read. Over the network both lists count, and the stricter one wins.",
    ["Get-SmbShareAccess Kitchen", "Grant-SmbShareAccess Kitchen -AccountName odette -AccessRight Change -Force"],
    k => k.ps("Revoke-SmbShareAccess Kitchen -AccountName odette -Force", "Grant-SmbShareAccess Kitchen -AccountName odette -AccessRight Read -Force"))
];
