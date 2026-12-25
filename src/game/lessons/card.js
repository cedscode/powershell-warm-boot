/**
 * One card of the command book.
 *
 *   card(id, name, what, parts, examples, more)
 *
 * id        the id of the recall question for this command, or a name of its own.
 * name      the command as it stands on the card. The long, real one: Get-ChildItem, not gci.
 * what      one plain sentence: what it does.
 * parts     the command piece by piece: [piece, what it means]. A 1 at the end glues a piece to the one before it.
 * examples  [command, what you see, { pre, first, look, then, feed, code }]. They run on a spare machine, see demo.js.
 *             pre    typed before, not shown
 *             first  shown before          then  shown after          look  shown before and after
 *             feed   what the command is told when it asks something, or the text in an editor: { edit, say }
 *             say    the keys as the player reads them, when feed is a list
 *             code   its $LASTEXITCODE, if that is not 0. fails, quiet: a command around it may end with an error
 * more      bash   the Linux twin and one sentence about the difference: ["ls -la", "Bash prints text. This …"]. null: there is none
 *           alias  short names of the same command: ["ls", "dir"]
 *           full   the long form, if the name on the card is a short one
 *           care   one thing to keep in mind
 *           find   other words somebody might look for
 *           list   the parts are keys or lines of their own, not one command
 *           file   the text of a file, and the parts explain its lines
 *           open   the command that opens this file
 *           setup  prepares the spare machine. on: borrow the machine of this recall question
 */
export const card = (id, name, what, parts, examples, more = {}) => ({ id, name, what, parts, examples: examples.map(([cmd, says, o]) => ({ cmd, says, ...o })), bash: null, alias: [], ...more });

/** Words in capitals that the reader has to fill in. */
export const BLANKS = /\b(?:ACCOUNT|ADDRESS|CARD|CODE|COLUMN|COMMAND|COMPUTER|CONDITION|DATE|DAYS|DRIVE|FILE|FOLDER|FORMAT|FUNCTION|GROUP|HOST|ID|KEY|LINE|LIST|MESSAGE|METHOD|MODULE|NAME|NEW|NUMBER|OLD|PATH|PATTERN|PID|PORT|PROPERTY|RIGHTS|SCRIPT|SECONDS|SERVICE|SHARE|SIZE|TARGET|TASK|TEXT|TIME|TYPE|URL|USER|VALUE|VERB|NOUN|WORD)\b/g;
/** The whole command as one line. */
export const pattern = c => c.parts.map(([piece, , glued], i) => (i && !glued ? " " : "") + piece).join("");
