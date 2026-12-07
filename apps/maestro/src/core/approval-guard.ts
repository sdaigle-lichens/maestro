// `194`: what the approval guard hook stops. The approval records and the signing key live outside
// the repository; this judges one tool call that would touch them. It is a permission-level guard on
// the host (it reads the call, it does not confine the process), not the isolation a container gives.
//
// `fs`/`path` only, so the bundle runs under bare node and carries no `node:sqlite`.

import fs from "node:fs";
import path from "node:path";

import { foldRepl, REPL_WRITES, replCannotBeJudged, replStartsProcess } from "./repl-code.js";
import { inlineProgramText, isProgramText, shellCommands, type ShellCommand } from "./shell-commands.js";
import { withinDirectory } from "./read-scope.js";

/**
 * `key`, `recorder` and `dynamic`: refused for every session, the manager included (it must never
 * answer for the user, and a snippet that builds its target at run time cannot be judged). `record`
 * and `command`: refused unless the session is a manager.
 */
export type ApprovalGuardHit = "key" | "recorder" | "record" | "command" | "dynamic";

export interface ApprovalGuardDirs {
  home: string;
  approvals: string;
  keys: string;
}

const FILE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
/** The tools that run a shell command given as `command`. */
const SHELL_TOOLS = new Set(["Bash", "Monitor"]);

const INTERPRETER = /^(?:node|nodejs|bun|deno|tsx|ts-node)(?:\.exe)?$/;
const SHELL = /^(?:sh|bash|zsh|dash|ksh)$/;
/** Words that may stand before the program that runs. */
const WRAPPERS = new Set(
  "env command exec nohup nice time timeout stdbuf setsid sudo busybox xargs find npx bunx pnpm npm yarn if then do else elif while until ! {".split(
    " "
  )
);
/**
 * Commands that read or pass on the text they are given without running it. Any other command's inline
 * program is judged.
 */
const READERS = new Set(
  "cat tac grep egrep fgrep rg ag ack sed head tail less more wc diff cmp comm sort uniq cut tr jq yq ls stat file tree du echo printf tee test [ [[ git gh glab find which type man cp mv rm touch mkdir ln chmod export local declare readonly".split(
    " "
  )
);
/** Tools whose text arguments are test names or file patterns. */
const CHECKERS = /^(?:vitest|jest|prettier|eslint|tsc)$/;
const PACKAGE_RUNNERS = /^(?:npx|bunx|pnpm|npm|yarn)$/;
/** The recording hook script: running it with a made-up payload would answer for the user. */
const RECORDER = /^maestro-human-review-gate(?:\.c?js|\.?\*)?$/;
const EPIC_CLI = /^maestro-epic(?:\.cjs|\.?\*)?$/;
/** The library functions that sign or write a record directly. */
const WRITERS = /\b(?:recordUserAnswer|ensureSigningKey|writeApproval)\b/;
const MANAGER_CALLS = /\b(?:approveStop|escalateStop)\b/;
const MANAGER_SUBCOMMAND = /^(?:approve|approval-escalate)$/;

// `221`: the epic CLI's manager-only subcommands count as USED only when the word stands as an
// argument right after the CLI's name: within a short stretch of the same statement, with no sentence
// end or blank line between. Prose, a report body or a comment that merely mentions the word, further
// off or in another sentence, is not a use. Built from two pieces so neither is a bare mention.
const EPIC_CLI_PIECE = "maestro-epic(?:\\.c?js|\\.\\*)?";

type ShellHit = "recorder" | "command" | null;

// 228: a file run through an interpreter is judged where it runs. The guard reads its text at that
// moment (a script written earlier and run later is still caught) and applies the same judgement as to
// an inline program. Known limits, pinned by a test and named in the concept skill: a script that builds
// the command from pieces, and code a test runner executes without the call naming its file, are not seen.
const OTHER_INTERPRETER = /^(?:python[\d.]*|pypy3?|ruby|perl|php|lua|Rscript)(?:\.exe)?$/;
const MAX_SCRIPT_BYTES = 1_000_000;
/** Where relative script names resolve, and the home a ~ stands for: set for the length of one judgement. */
const scriptBase = { cwd: "", home: "" };

/** The text of a script file the call runs, or null when it is not a readable regular file of sane size. */
function readScript(file: string): string | null {
  if (!file || file.includes("$")) return null;
  try {
    const expanded = file === "~" || file.startsWith("~/") ? path.join(scriptBase.home, file.slice(1)) : file;
    const abs = path.resolve(scriptBase.cwd, expanded);
    const stat = fs.statSync(abs);
    return stat.isFile() && stat.size <= MAX_SCRIPT_BYTES ? fs.readFileSync(abs, "utf8") : null;
  } catch {
    return null;
  }
}

/** A Code Mode snippet that names an interpreter and then a file: `node file.js`, `bash run.sh`, `["python3", "x.py"]`. */
const REPL_RUN =
  /\b(node|nodejs|bun|deno|tsx|ts-node|sh|bash|zsh|dash|ksh|python[\d.]*|ruby|perl|php)\b['"`,\s[]+(?:-[\w-]+\s+)*['"`]?([^\s'"`;|&)\]]+)/g;

/**
 * A program text without the comments that are CERTAINLY comments, by the file's language: a block comment
 * that opens a line and a line that is only `//` (script languages with that marker: js, cjs, mjs, ts), or a
 * line that is only `#` (py). Any other language (perl, ruby, php, lua, R, no extension...) is never stripped:
 * a double-quoted string there can span lines, so a line that starts with a marker could be inside it and run.
 * A text with a template literal, a triple-quoted string, a heredoc or a line continued by a backslash is
 * never stripped either, for the same reason, as is a text with a carriage return or a Unicode line or paragraph separator (they end a comment line where the line regexes see none).
 */
function withoutComments(text: string, file: string): string {
  const ext = path.extname(file).toLowerCase();
  const slashes = [".js", ".cjs", ".mjs", ".ts", ".mts", ".cts"].includes(ext);
  const hashes = ext === ".py";
  if (!slashes && !hashes) return text;
  if (/`|"""|'''|<<|\\\n/.test(text)) return text;
  // A lone carriage return, the line separator and the paragraph separator also end a js line comment (a lone
  // CR ends a py one): the line regexes below know only the newline, so a text holding one is judged whole.
  // (Vertical tab, form feed and NEL are whitespace, not line ends, in js and py.)
  if (/[\r\u{2028}\u{2029}]/u.test(text)) return text;
  if (hashes) return text.replace(/^[ \t]*#[^\n]*$/gm, "");
  return text.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, " ").replace(/^[ \t]*\/\/[^\n]*$/gm, "");
}

const CLI_NAME = ["maestro", "epic.cjs"].join("-");
/**
 * 257: the plugin's other shipped scripts whose own text holds the protected strings. maestro-update runs
 * both from an ordinary session: the sandbox script lists the manager-only commands as sandbox entry values,
 * the installer names the recording hook it registers and copies. Same rule as the epic CLI: the file is the
 * plugin's own only when it is byte-identical to the copy that ships beside the guard or in the installed
 * plugin's folder.
 */
const SHIPPED_SCRIPT = /^(?:maestro-sandbox-allow\.cjs|maestro-install\.js)$/;

/** The plugin's scripts folders the installed-plugins record names for maestro (user scope or this machine's). */
function installedPluginScripts(): string[] {
  try {
    const record = JSON.parse(
      fs.readFileSync(path.join(scriptBase.home, ".claude", "plugins", "installed_plugins.json"), "utf8")
    ) as { plugins?: Record<string, unknown> } | null;
    const out: string[] = [];
    for (const [key, entries] of Object.entries(record?.plugins ?? {})) {
      if (!key.startsWith("maestro@") || !Array.isArray(entries)) continue;
      for (const e of entries as { installPath?: unknown }[])
        if (typeof e?.installPath === "string" && path.isAbsolute(e.installPath))
          out.push(path.join(e.installPath, "scripts"));
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Where the real shipped script `name` may sit: only this guard's own folder, its parent and its lib sibling,
 * and the scripts folder of the installed maestro plugin (a project-local guard copy has none of them
 * beside it). Never an ancestor further up (the project root is a folder a session can write), never the
 * call's folder. When the guard runs from the app's source tree (tests), the plugin's scripts folder of that
 * same checkout is added; the source-tree check keeps that from applying to an installed guard.
 */
function realScriptPlaces(name: string): string[] {
  const folders: string[] = installedPluginScripts();
  if (typeof __dirname === "string") {
    folders.push(__dirname, path.join(__dirname, ".."), path.join(__dirname, "lib"));
    if (__dirname.endsWith(path.join("apps", "maestro", "src", "core")))
      folders.push(path.join(__dirname, "..", "..", "..", "..", "plugins", "maestro", "scripts"));
  }
  const places = folders.map((d) => path.join(d, name));
  if (name === CLI_NAME) places.push(...folders.map((d) => path.join(d, "lib", name)));
  return places;
}

/**
 * Is this text the REAL shipped script `name` (the epic CLI, its library bundle, or a 257 script)? Only when
 * it is byte-identical to the copy in realScriptPlaces. A file merely named like one is never taken for it:
 * its text is judged like any other script's. (A project copy from an older plugin version differs and is
 * judged: refresh the runtime.)
 */
function isRealShippedScript(name: string, text: string, at?: string): boolean {
  // `at`: the file the call runs. When given, it must itself BE one of the places (a copy elsewhere is judged).
  const here = at === undefined ? null : realTarget(at, scriptBase.cwd, scriptBase.home);
  for (const place of realScriptPlaces(name)) {
    try {
      if (here !== null && realTarget(place, "/", "") !== here) continue;
      if (fs.readFileSync(place, "utf8") === text) return true;
    } catch {
      // not there: try the next place
    }
  }
  return false;
}

/** Judge a script file as its language: shell text as a command line, any other as a program. */
function judgeScriptFile(file: string, shell: boolean, depth: number, args = ""): ShellHit {
  if (depth > 4) return null;
  const text = readScript(file);
  if (text === null) return null;
  const name = baseName(file);
  if (
    (EPIC_CLI.test(name) || SHIPPED_SCRIPT.test(name)) &&
    (EPIC_CLI.test(name) ? isRealShippedScript(CLI_NAME, text) : isRealShippedScript(name, text, file))
  )
    return null;
  if (shell) return judgeShell(text, text.replace(/\\\n|[\\'"]/g, ""), depth + 1);
  // A comment is documentation, never a run: a script's usage notes may show a command line. Only
  // certain comments are stripped (see withoutComments); any doubt leaves the text whole.
  const code = withoutComments(text, file);
  return judgeProgram(code, code.replace(/\\\n|[\\'"]/g, ""), args);
}

/** A program or redirection that can change a file. */
const WRITES =
  /(?:^|[\s;&|(`])(?:rm|mv|cp|tee|touch|mkdir|rmdir|ln|install|dd|rsync|truncate|chmod|chown|sed|perl|python3?|node|ruby|sh|bash|zsh)(?=$|[\s;&|)`])|>/;

/** The path with `~` expanded, made absolute, and its existing part resolved through symlinks. */
function realTarget(file: string, cwd: string, home: string): string {
  const expanded = file === "~" || file.startsWith("~/") ? path.join(home, file.slice(1)) : file;
  let current = path.resolve(cwd, expanded);
  const rest: string[] = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(current), ...rest);
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return path.join(current, ...rest);
      rest.unshift(path.basename(current));
      current = parent;
    }
  }
}

function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Does a shell command name `dir`: absolutely, or under `~`, `$HOME` or `${HOME}`? */
function names(command: string, dir: string, home: string): boolean {
  const spellings = [dir];
  const rel = path.relative(home, dir);
  if (!rel.startsWith("..") && !path.isAbsolute(rel))
    for (const prefix of ["~", "$HOME", "${HOME}", '"$HOME"', '"${HOME}"']) spellings.push(`${prefix}/${rel}`);
  return spellings.some((s) => new RegExp(`${escapeRe(s)}(?![\\w.-])`).test(command));
}

const baseName = (word: string) => word.slice(word.lastIndexOf("/") + 1);

/** Where the program of a simple command is: past assignments and wrappers such as `env` or `pnpm exec`. */
function programAt(words: string[]): number {
  let i = 0;
  while (i < words.length && /^[A-Za-z_]\w*=/.test(words[i] as string)) i += 1;
  for (;;) {
    const wrapper = baseName(words[i] ?? "");
    if (!WRAPPERS.has(wrapper)) return i;
    if (wrapper === "find") {
      const exec = words.findIndex((w, j) => j > i && /^-exec(?:dir)?$/.test(w));
      if (exec === -1) return i;
      i = exec + 1;
      continue;
    }
    // A package manager's own flags take values (`--filter app exec node`): look for the interpreter.
    if (PACKAGE_RUNNERS.test(wrapper)) {
      const found = words.findIndex((w, j) => j > i && (INTERPRETER.test(baseName(w)) || SHELL.test(baseName(w))));
      if (found !== -1) return found;
    }
    let next = i + 1;
    while (next < words.length && /^(?:-.*|\w+=.*|\d+[smhd]?|exec|dlx)$/.test(words[next] as string))
      next += /^-[usgknI]$/.test(words[next] as string) ? 2 : 1;
    if (next >= words.length) return i;
    i = next;
  }
}

interface NodeCall {
  /** The script and every preloaded module. */
  runs: string[];
  /** The words after the script. */
  args: string[];
  /** The code given inline, or else fed on standard input. */
  code: string;
}

/** What `node <args>` (or bun, deno, tsx) runs. */
function nodeCall(args: string[], command: ShellCommand): NodeCall {
  const runs: string[] = [];
  const inline: string[] = [];
  let script: string | undefined;
  let syntaxOnly = false;
  let i = 0;
  for (; i < args.length && script === undefined; i += 1) {
    const arg = args[i] as string;
    const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const flag = eq === -1 ? arg : arg.slice(0, eq);
    const value = () => (eq === -1 ? (args[++i] ?? "") : arg.slice(eq + 1));
    if (/^(?:-e|-p|-pe|--eval|--print)$/.test(flag) || arg === "eval") inline.push(value());
    else if (/^(?:-r|--require|--import|--loader|--experimental-loader)$/.test(flag)) runs.push(value());
    else if (flag === "-c" || flag === "--check") syntaxOnly = true;
    else if (/^(?:-C|--conditions|--env-file|--title)$/.test(flag)) value();
    else if (arg === "-") {
      i += 1;
      break;
    } else if (!arg.startsWith("-") && arg !== "run") {
      // 231: after inline code (-e, -p) the words that follow are arguments to that code, not a script.
      if (inline.length) break;
      script = arg;
    }
  }
  if (script !== undefined && !syntaxOnly) runs.push(script);
  const sources = [...command.piped, ...command.substituted];
  const fed =
    (script === undefined || script === "$") && !inline.length
      ? [...command.heredocs, ...command.inputs, ...sources.flatMap((p) => [...p.words, ...p.heredocs])]
      : [];
  return { runs, args: args.slice(i), code: [...inline, ...fed].join("\n") };
}

/** What a program text does by naming the hook, a record writer or the manager's subcommands. */
function judgeProgram(code: string, whole: string, args = ""): ShellHit {
  if (/maestro-human-review-gate/.test(code)) return "recorder";
  if (WRITERS.test(code) && whole.includes("maestro")) return "recorder";
  if (MANAGER_CALLS.test(code) && whole.includes("maestro")) return "command";
  return managerSubcommandUsed(code, args) ? "command" : null;
}

const MANAGER_WORD = "(?<![\\w-])(?:approve|approval-escalate)(?![\\w-])";
const MANAGER_USE = new RegExp(`${EPIC_CLI_PIECE}(?:(?![.!?;]\\s|\\n\\s*\\n)[\\s\\S]){0,200}?${MANAGER_WORD}`);
const MANAGER_ARG = new RegExp(MANAGER_WORD);
// A snippet that names the CLI in one statement and passes the word in a later one (a quoted argument,
// or the word before a --task flag) is a use too: neither shape is prose.
const MANAGER_QUOTED = new RegExp(`(["'\\x60])${MANAGER_WORD}\\1`);
const MANAGER_FLAGGED = new RegExp(`${MANAGER_WORD}\\s+--task\\b`);

/**
 * `221`: does a program text run the epic CLI's manager-only subcommand? The word must follow the
 * CLI's name as an argument (`MANAGER_USE`), or be one of the real command-line `args` of a program
 * that names the CLI. A program that only mentions the word elsewhere is not using it.
 */
function managerSubcommandUsed(code: string, args: string): boolean {
  if (MANAGER_USE.test(code)) return true;
  if (!new RegExp(EPIC_CLI_PIECE).test(code)) return false;
  return MANAGER_ARG.test(args) || MANAGER_QUOTED.test(code) || MANAGER_FLAGGED.test(code);
}

/**
 * Any other language or runner: its inline program (an argument that is text rather than one plain
 * word, wherever the flag or position) and the program fed to it. The shell inside it is not parsed.
 */
function judgeOther(command: ShellCommand, name: string, args: string[], whole: string): ShellHit {
  const first = command.words.findIndex(isProgramText);
  const before = first === -1 ? command.words : command.words.slice(0, first);
  if (READERS.has(name) || before.some((w) => CHECKERS.test(baseName(w)))) return null;
  const code = inlineProgramText(command, args);
  // `awk` runs another program only through `system()` or a pipe; without them it reads.
  if (/^[gmn]?awk$/.test(name) && !/\bsystem\s*\(|\|/.test(code)) return null;
  const inline = judgeProgram(code, whole);
  if (inline || !OTHER_INTERPRETER.test(name)) return inline;
  // 231: with an inline-code flag the words after it are arguments to that code, not a script to read.
  if (args.some((a) => inlineFlag(name).test(a))) return null;
  const script = args.find((a) => !a.startsWith("-"));
  return script === undefined ? null : judgeScriptFile(script, false, 0, args.join(" "));
}

/** The flag that gives an interpreter its program as an argument: python -c, ruby -e, php -r. */
function inlineFlag(name: string): RegExp {
  if (/^(?:python|pypy)/.test(name)) return /^-[a-zA-Z]*c$/;
  if (/^php/.test(name)) return /^-[a-zA-Z]*r$/;
  return /^(?:-[a-zA-Z]*[eE]|--eval)$/;
}

/** Judge one simple command. `whole` is the entire command line, quoting removed. */
function judgeCommand(command: ShellCommand, whole: string, depth: number): ShellHit {
  const at = programAt(command.words);
  const program = command.words[at];
  if (program === undefined) return null;
  const name = baseName(program);
  const args = command.words.slice(at + 1);
  const subcommand = (word: string | undefined) =>
    // A subcommand the shell fills in, or one `xargs` appends, cannot be read: refused too.
    word === undefined
      ? command.words.slice(0, at).some((w) => baseName(w) === "xargs")
      : MANAGER_SUBCOMMAND.test(word) || word.includes("$");

  if (name === "eval") return judgeShell(args.join(" "), whole, depth + 1);
  if (SHELL.test(name)) {
    const flag = args.findIndex((a) => /^-[a-z]*c$/.test(a));
    if (flag !== -1) return judgeShell(args[flag + 1] ?? "", whole, depth + 1);
    const script = args.find((a) => !a.startsWith("-"));
    if (script !== undefined)
      return RECORDER.test(baseName(script)) ? "recorder" : judgeScriptFile(script, true, depth, args.join(" "));
    return judgeShell([...command.heredocs, ...command.inputs].join("\n"), whole, depth + 1);
  }
  if (RECORDER.test(name)) return "recorder";
  if (EPIC_CLI.test(name)) return subcommand(args[0]) ? "command" : null;
  // A program held in a variable (`"$NODE" script`) is read as an interpreter.
  if (!INTERPRETER.test(name) && !program.includes("$")) return judgeOther(command, name, args, whole);

  const call = nodeCall(args, command);
  if (call.runs.some((r) => RECORDER.test(baseName(r)))) return "recorder";
  const inline = judgeProgram(call.code, whole, args.join(" "));
  if (inline === "recorder") return inline;
  if (call.runs.some((r) => EPIC_CLI.test(baseName(r))) && subcommand(call.args[0])) return "command";
  if (inline) return inline;
  // 228: the script itself, and every preloaded module, are read now and judged like inline code.
  let found: ShellHit = null;
  for (const run of call.runs) {
    const hit = judgeScriptFile(run, false, depth, call.args.join(" "));
    if (hit === "recorder") return hit;
    found ??= hit;
  }
  return found;
}

/** Does this command line run the recording hook, a record writer, or a manager-only subcommand? */
function judgeShell(text: string, whole: string, depth = 0): ShellHit {
  if (depth > 4) return null;
  let found: ShellHit = null;
  for (const command of shellCommands(text)) {
    const hit = judgeCommand(command, whole, depth);
    if (hit === "recorder") return hit;
    found ??= hit;
  }
  return found;
}

/**
 * Judge the text of a Code Mode `REPL` snippet: any mention of the key, the recorder, a record writer
 * or the manager's subcommands, or of a write beside the records directory. The snippet is judged as
 * written and with every resolvable spelling folded (`187`: concatenated pieces, `path.join`, the home
 * directory, decoded base64). Code that builds what it opens or runs at run time in a way that cannot
 * be folded is refused for every session (`dynamic`).
 */
function replGuardHit(code: string, dirs: ApprovalGuardDirs): ApprovalGuardHit | null {
  const folded = foldRepl(code, dirs.home);
  const wholeOf = (text: string) => text.replace(/\\\n|[\\'"`]/g, "");
  if (names(code, dirs.keys, dirs.home) || names(folded, dirs.keys, dirs.home)) return "key";
  const hit = judgeProgram(code, wholeOf(code)) ?? (folded === code ? null : judgeProgram(folded, wholeOf(folded)));
  if (hit) return hit;
  // 228: a file the snippet runs through an interpreter is read now and judged like the snippet.
  // The epic CLI's own file is not a run of a subcommand: its text holds the dispatch table and the
  // library calls it makes itself. The command line (and the snippet's own text) is judged above.
  for (const m of code.matchAll(REPL_RUN)) {
    const shell = SHELL.test(m[1] as string);
    const fileHit = judgeScriptFile(m[2] as string, shell, 0);
    if (fileHit) return fileHit;
  }
  if ((names(code, dirs.approvals, dirs.home) || names(folded, dirs.approvals, dirs.home)) && REPL_WRITES.test(code))
    return "record";
  return replCannotBeJudged(code) ? "dynamic" : null;
}

/**
 * 231, 237: do this container's own protections hold, judged from what this process can do, never from an
 * environment variable? Both checks must pass: the APPROVALS check (the folder exists and refuses writes; a missing folder never counts,
 * since a process that can create it can write records in it) and the KEY
 * check (the signing key cannot be read). Anything else leaves the text checks on, and `reason` names which
 * check failed and why (`failed`), so a refusal can say it.
 */
export type ProtectionCheck =
  { holds: true; reason: string; failed: null } | { holds: false; reason: string; failed: "approvals" | "key" };

export function containerProtections(dirs: ApprovalGuardDirs): ProtectionCheck {
  const code = (e: unknown): string => String((e as NodeJS.ErrnoException | null)?.code ?? "error");
  const approvals = (why: string): ProtectionCheck => ({
    holds: false,
    failed: "approvals",
    reason: `the approvals-folder check failed: ${why}`,
  });
  const key = (why: string): ProtectionCheck => ({
    holds: false,
    failed: "key",
    reason: `the signing-key check failed: ${why}`,
  });
  try {
    fs.accessSync(dirs.approvals, fs.constants.W_OK);
    return approvals("the approvals folder is writable, so a record could be written");
  } catch (e) {
    const c = code(e);
    if (!["EROFS", "EACCES", "EPERM"].includes(c))
      return approvals(
        c === "ENOENT" || c === "ENOTDIR"
          ? "the approvals folder is missing, so it could be created and written"
          : `the approvals folder could not be checked (${c})`
      );
  }
  try {
    fs.accessSync(path.format({ dir: dirs.keys, base: "approval-signing.key" }), fs.constants.R_OK);
    return key("the signing key is readable");
  } catch (e) {
    if (!["ENOENT", "EACCES", "EPERM", "ENOTDIR"].includes(code(e)))
      return key(`the signing key could not be checked (${code(e)})`);
  }
  return {
    holds: true,
    failed: null,
    reason: "the approvals folder refuses writes and the signing key is not readable",
  };
}

/**
 * 237: the sentence a refusal carries when it came from the text checks inside a container that did not
 * pass `containerProtections`: empty when the call was judged by path alone or the protections hold.
 */
export function textChecksNote(toolName: unknown, dirs: ApprovalGuardDirs): string {
  if (toolName !== "REPL" && !(typeof toolName === "string" && SHELL_TOOLS.has(toolName))) return "";
  const check = containerProtections(dirs);
  return check.holds
    ? ""
    : `Why the text checks are on in this container: the container's protections did not count, because ${check.reason}. If that is wrong, the container is mis-detected: tell the manager.`;
}

/** 231: with the container's protections holding, only the path checks stay (keys folder, writes beside the approvals). */
function pathOnlyHit(toolName: string, input: { code?: unknown; command?: unknown }, dirs: ApprovalGuardDirs) {
  if (toolName === "REPL") {
    if (typeof input.code !== "string") return null;
    const folded = foldRepl(input.code, dirs.home);
    if (names(input.code, dirs.keys, dirs.home) || names(folded, dirs.keys, dirs.home)) return "key";
    const near = names(input.code, dirs.approvals, dirs.home) || names(folded, dirs.approvals, dirs.home);
    return near && REPL_WRITES.test(input.code) ? "record" : null;
  }
  if (typeof input.command !== "string") return null;
  if (names(input.command, dirs.keys, dirs.home)) return "key";
  const quiet = input.command.replace(/\d?>&\d|\d?>\s*\/dev\/null/g, " ");
  return names(input.command, dirs.approvals, dirs.home) && WRITES.test(quiet) ? "record" : null;
}

/** Judge one tool call; null when it touches neither the records nor the key. */
export function approvalGuardHit(
  toolName: unknown,
  toolInput: unknown,
  cwd: string,
  dirs: ApprovalGuardDirs
): ApprovalGuardHit | null {
  const input = (toolInput ?? {}) as {
    file_path?: unknown;
    notebook_path?: unknown;
    command?: unknown;
    code?: unknown;
  };
  if (typeof toolName !== "string") return null;
  scriptBase.cwd = cwd;
  scriptBase.home = dirs.home;
  // 237: the shortcut belongs to a Docker worker only. The runtime flag can only keep the text checks ON (a
  // host never gets the shortcut, whatever its folders look like); it never turns them off by itself.
  if (
    process.env.MAESTRO_WORKER_RUNTIME?.trim().toLowerCase() === "docker" &&
    (toolName === "REPL" || SHELL_TOOLS.has(toolName)) &&
    containerProtections(dirs).holds
  )
    return pathOnlyHit(toolName, input, dirs);
  if (toolName === "REPL") {
    // Code Mode: a JavaScript snippet, not a shell line. Its inner tool calls reach the hooks one by
    // one, but the snippet can also reach files or processes itself, so its text is read conservatively.
    return typeof input.code === "string" ? replGuardHit(input.code, dirs) : null;
  }
  if (FILE_TOOLS.has(toolName)) {
    const file = typeof input.file_path === "string" ? input.file_path : input.notebook_path;
    if (typeof file !== "string" || !file) return null;
    const target = realTarget(file, cwd, dirs.home);
    const within = (dir: string) => withinDirectory(realTarget(dir, cwd, dirs.home), target);
    if (within(dirs.keys)) return "key";
    return within(dirs.approvals) ? "record" : null;
  }
  if (!SHELL_TOOLS.has(toolName) || typeof input.command !== "string") return null;
  const command = input.command;
  if (names(command, dirs.keys, dirs.home)) return "key";
  const run = judgeShell(command, command.replace(/\\\n|[\\'"]/g, ""));
  if (run) return run;
  // `2>&1` and `>/dev/null` change no file of ours.
  const quiet = command.replace(/\d?>&\d|\d?>\s*\/dev\/null/g, " ");
  return names(command, dirs.approvals, dirs.home) && WRITES.test(quiet) ? "record" : null;
}

export type LandingStop = "commit" | "merge";

const BOTH_STOPS: LandingStop[] = ["commit", "merge"];
/** `git` options that take the next word as their value. */
const GIT_VALUE_OPTIONS = /^(?:-C|-c|--git-dir|--work-tree|--namespace|--super-prefix|--config-env|--exec-path)$/;
/** `git commit` or `git merge` written out in text, with global options between (`git -C dir commit`). */
const GIT_LANDING_TEXT =
  /\bgit(?:\s+(?:-[cC]\s+\S+|--(?:git-dir|work-tree|namespace|super-prefix|config-env|exec-path)\s+\S+|--[\w-]+(?:=\S+)?|-[a-zA-Z]))*\s+(commit|merge)(?![\w-])/g;
/** `git` and then `'commit'` or `'merge'` as an element of an argument list (`execFileSync("git", ["commit"])`). */
const GIT_LANDING_ARGS = /\bgit\b['"`\s]*,\s*\[\s*(?:['"`][^'"`]*['"`]\s*,\s*)*?['"`](commit|merge)['"`]/g;

/** `commit --dry-run` and `merge --abort|--quit` are not stops: look at the rest of the quoted text or list. */
function exempt(stop: string, tail: string): boolean {
  const rest = tail.split(/['"`\n;&|)\]]/)[0] ?? "";
  return stop === "commit" ? /(?:^|\s)--dry-run\b/.test(rest) : /(?:^|\s)--(?:abort|quit)\b/.test(rest);
}

function landingInText(text: string, into: Set<LandingStop>): void {
  for (const re of [GIT_LANDING_TEXT, GIT_LANDING_ARGS])
    for (const m of text.matchAll(re)) {
      const tail = text.slice((m.index ?? 0) + m[0].length);
      if (!exempt(m[1] as string, re === GIT_LANDING_ARGS ? tail.replace(/['"`,]+/g, " ") : tail))
        into.add(m[1] as LandingStop);
    }
}

/** A REPL snippet only lands when it starts a process: git named in a data string is not run. */
function landingInRepl(code: string, into: Set<LandingStop>): void {
  if (!replStartsProcess(code)) return;
  landingInText(foldRepl(code, ""), into);
}

/** The stop `git <args>` is, or none; a subcommand the shell fills in counts as both. */
function gitLanding(args: string[], into: Set<LandingStop>): void {
  let i = 0;
  while (i < args.length && (args[i] as string).startsWith("-")) {
    const arg = args[i] as string;
    i += GIT_VALUE_OPTIONS.test(arg) ? 2 : 1;
  }
  const sub = args[i];
  if (sub === undefined) return;
  const rest = args.slice(i + 1);
  if (sub.includes("$")) for (const s of BOTH_STOPS) into.add(s);
  else if (sub === "commit") {
    if (!rest.includes("--dry-run")) into.add("commit");
  } else if (sub === "merge") {
    if (!rest.some((a) => a === "--abort" || a === "--quit")) into.add("merge");
  }
}

function landingShell(text: string, into: Set<LandingStop>, depth: number): void {
  if (depth > 4) return;
  for (const command of shellCommands(text)) {
    const at = programAt(command.words);
    const program = command.words[at];
    if (program === undefined) continue;
    const name = baseName(program);
    const args = command.words.slice(at + 1);
    const sources = [...command.piped, ...command.substituted];
    if (name === "git") {
      gitLanding(args, into);
      continue;
    }
    if (name === "eval") landingShell(args.join(" "), into, depth + 1);
    else if (SHELL.test(name)) {
      const flag = args.findIndex((a) => /^-[a-z]*c$/.test(a));
      if (flag !== -1) landingShell(args[flag + 1] ?? "", into, depth + 1);
      else {
        const fed = command.piped.flatMap((p) => [...p.words.filter((w) => /\s/.test(w)), ...p.heredocs]);
        landingShell([...command.heredocs, ...command.inputs, ...fed].join("\n"), into, depth + 1);
      }
    } else if (INTERPRETER.test(name) || program.includes("$")) {
      landingInText(foldRepl(nodeCall(args, command).code, ""), into);
    } else if (!READERS.has(name)) {
      landingInText(inlineProgramText(command, args), into);
    }
    // A substituted command runs too: `echo $(git commit)`.
    for (const source of sources) landingShell(source.words.join(" "), into, depth + 1);
  }
}

/**
 * `187`: which landing stops (`commit`, `merge`) this tool call would carry out: a `git commit` or
 * `git merge` run by a shell command or written inside a Code Mode snippet. A dry run, `merge --abort`
 * and `merge-base` are not stops. Only git's own subcommands are read: `cherry-pick`, `rebase`, `pull`
 * and a git alias are not judged.
 */
export function landingStops(toolName: unknown, toolInput: unknown): LandingStop[] {
  const input = (toolInput ?? {}) as { command?: unknown; code?: unknown };
  const into = new Set<LandingStop>();
  if (toolName === "REPL" && typeof input.code === "string") landingInRepl(input.code, into);
  else if (typeof toolName === "string" && SHELL_TOOLS.has(toolName) && typeof input.command === "string")
    landingShell(input.command, into, 0);
  return [...into];
}

const GUARD_REASONS: Record<ApprovalGuardHit, string> = {
  key: "the approval signing key is the recording hook's alone: no session reads or writes it",
  recorder:
    "no session, the manager included, runs the recording hook (`maestro-human-review-gate`) or calls the record writers itself: only the user's answer to the question records it. Reading the file is fine",
  record: "only the user's answer, or the epic's manager session, writes an approval record",
  command:
    "only the epic's manager session runs `maestro-epic.cjs approve` or `approval-escalate`; a worker asks with `approval-request`",
  dynamic:
    "this REPL code writes a file or starts a process using a path, program or command built at run time (concatenation, `path.join`, the home directory, decoding, `eval`), so it cannot be checked against the approvals and the key. Rewrite the call with literal paths and strings written out in full (no `path.join`, `os.homedir()`, `+` or decoding), or use the Read, Edit and Write tools. Read-only snippets with literal or built paths are not affected",
};

/** One epic as the renamed-manager hint sees it: its slug, recorded manager name and worker names. */
export interface HintEpic {
  slug: string;
  manager: string | null;
  workers: string[];
}

/**
 * `241`: the facts a renamed manager needs when the hook refuses `approve` / `approval-escalate`: the
 * recorded manager of each epic the call names (every epic when it cannot tell), this session's stored
 * name, and to ask the user before `set-manager`. Empty for a session with no stored name and for a
 * recorded worker of any listed epic (set-manager refuses workers; they only ask with approval-request).
 */
export function renamedManagerHint(sessionName: string | null | undefined, epics: HintEpic[]): string {
  if (!sessionName || !epics.length) return "";
  if (epics.some((e) => e.workers.includes(sessionName))) return "";
  const recorded = epics.map((e) => `"${e.slug}" has manager "${e.manager ?? "none recorded"}"`).join("; ");
  const slug = epics.length === 1 ? epics[0].slug : "<slug>";
  return `This session is named "${sessionName}"; ${recorded}. If this session should manage ${epics.length === 1 ? "that epic" : "one of them"}, ask the user to confirm, then run \`maestro-epic.cjs set-manager ${slug}\` (a renamed manager must re-run it).`;
}

export function approvalGuardReason(hit: ApprovalGuardHit, note = ""): string {
  return `Maestro approval guard: ${GUARD_REASONS[hit]}. Do not work around this.${note ? ` ${note}` : ""}`;
}
