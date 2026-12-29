// `194`: what the approval guard hook stops. The approval records and the signing key live outside
// the repository; this judges one tool call that would touch them. It is a permission-level guard on
// the host (it reads the call, it does not confine the process), not the isolation a container gives.
//
// `fs`/`path`/`child_process` only, so the bundle runs under bare node and carries no `node:sqlite`.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { readJsonSafe } from "./config.js";
import { maestroInstallEntries } from "./installed-plugins.js";
import { confinedReplRefusal, foldRepl, REPL_WRITES, replCannotBeJudged, replStartsProcess } from "./repl-code.js";
import { inlineProgramText, isProgramText, shellCommands, type ShellCommand } from "./shell-commands.js";
import { withinDirectory } from "./read-scope.js";
import { SHELL_NAMES_ALTERNATION, isShellProgram } from "./shell-names.js";
import { isContainerWorker } from "./docker-worker.js";
import { WRITE_TOOLS } from "./write-tools.js";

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

/** The write tools (`write-tools.ts`), judged by their target path. */
const FILE_TOOLS = new Set<string>(WRITE_TOOLS);
/** The tools that run a shell command given as `command`. */
const SHELL_TOOLS = new Set(["Bash", "Monitor"]);

/** The JavaScript runtimes. Separate from the shells on purpose: what they run is judged as a program, not a script. */
const INTERPRETER = /^(?:node|nodejs|bun|deno|tsx|ts-node)(?:\.exe)?$/;
/**
 * `316`: the POSIX-style shells read their script the same ways. `407`: the shared set (shell-names.ts), which
 * added `fish` here; `busybox` stays a wrapper (`WRAPPERS`), so its applet is judged as the program.
 */
const SHELL = { test: (name: string) => isShellProgram(name) };
/** Words that may stand before the program that runs. */
const WRAPPERS = new Set(
  "env command exec nohup nice time timeout stdbuf setsid sudo busybox xargs parallel find npx bunx pnpm npm yarn if then do else elif while until ! {".split(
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
// `326`: `send` types the manager's message into a Docker worker's pane, so it is the manager's alone too.
const MANAGER_SUBCOMMAND = /^(?:approve|approval-escalate|send)$/;

/**
 * `289`: the epic CLI's subcommand word in its arguments. The sandbox exclusions run it pinned,
 * `--project <main> <subcommand> ...`, so the word after the pair is the subcommand; `--project=<main>`
 * likewise. Without that pair it is the first argument.
 */
function epicSubcommandWord(args: readonly string[]): string | undefined {
  if (args[0] === "--project") return args[2];
  if (args[0]?.startsWith("--project=")) return args[1];
  return args[0];
}

// `221`: the epic CLI's manager-only subcommands count as USED only when the word stands as an
// argument right after the CLI's name: within a short stretch of the same statement, with no sentence
// end or blank line between. Prose, a report body or a comment that merely mentions the word, further
// off or in another sentence, is not a use. Built from two pieces so neither is a bare mention.
const EPIC_CLI_PIECE = "maestro-epic(?:\\.c?js|\\.\\*)?";

/** `316`: `key` and `record` come from a shell text read from a file or fed on a shell's input. */
type ShellHit = "recorder" | "command" | "key" | "record" | null;
/** A hit refused for every session, the manager included: judging stops at the first one. */
const refusedForAll = (hit: ShellHit | undefined): boolean => hit === "recorder" || hit === "key";

/**
 * `316`: how far from the command line a shell text was found, which decides which unread scripts refuse.
 * LINE: the call's own text (and its `-c`, `eval` and piped texts): every unread script refuses. FILE: the
 * text of a script file read from disk: a missing script does not refuse (the file may create it, or `cd`
 * first). SECONDARY: a shell found by scanning past an unknown wrapper (`judgeLater`): neither a missing script
 * nor an input with nothing feeding it refuses, since the wrapper may run it elsewhere (`ssh`, `docker exec`).
 */
const LINE = 0;
const FILE = 1;
const SECONDARY = 2;
type Reach = typeof LINE | typeof FILE | typeof SECONDARY;

/** `316`: why a script cannot be read, and the one step that lets the agent go on without the user. */
interface Unread {
  why: string;
  fix: string;
  /**
   * `missing`: the script does not exist yet; `input`: nothing on the line feeds the shell's input; `built`: a
   * shell text built at run time (a `-c`, `eval` or here-string text holding a variable or a substitution, or
   * what a pipeline writes into a shell), the accepted limit "a command built from pieces at run time".
   */
  kind: "missing" | "input" | "built" | "other";
}

/** `316`: the workaround each kind of unread script names in its refusal. */
const FIX = {
  missing:
    "the script does not exist yet; create it in one call and run it in a separate call, naming it by its path from the call's folder (not after a `cd`)",
  pattern: "run the script by its plain path, with no glob, brace, extglob, parenthesis or variable in the word",
  program: "name the program by its plain path, with no glob, brace or parenthesis in the word",
  wrapper:
    "drop the wrapper: run the shell on each script by its plain path, or give `-c` a text that holds no `{}`, replace string or positional parameter",
  input: "write the script to a file in one call and run it as `bash <file>` in a separate call",
  file: "copy the script to a regular file under 1 MB and run that file by its plain path",
  written:
    "the line writes the script before running it; write it in one call and run it in a separate call, naming it by its plain path",
  substituted: "write the script to a file in one call and run it by its plain path (`bash <file>`) in a separate call",
  chdir: "drop `env -C`: run the script by its path from the call's folder",
  decoded: "write the word plainly, in single quotes, with no `$'...'` escape or `$\"...\"`",
  parameter:
    'put the shell text in single quotes so the shell it starts reads the variable itself, or pass the value as an argument (`bash -c \'... "$1"\' _ "$X"`); for `eval`, run the command directly',
  argv: "give the argument list as plain string literals, or run the shell or interpreter on the script by its plain path in its own Bash call",
  envFile: "drop `BASH_ENV`, `ENV` or `ZDOTDIR` from the line, or run that file by its plain path in its own call",
};

/**
 * Does an unread script refuse at this reach? A `built` text refuses only on the call's own line (its `-c`,
 * `eval` and piped texts included, and what a wrapper on it runs), never inside a script file read from disk:
 * there it is the everyday `eval "$(ssh-agent -s)"` or `sh -c "pnpm $c"`, and "run it as a file" is no way out.
 */
const refuses = (kind: Unread["kind"], reach: Reach): boolean => {
  if (kind === "missing") return reach === LINE && lineRunsFirst;
  if (kind === "built") return !readingFiles.length;
  return reach !== SECONDARY || kind === "other";
};
/**
 * `316`: the shell script files being judged, outermost first (`judgeScriptFile`). A refusal for text inside
 * one names the file that holds it, and the script run from the line.
 */
const readingFiles: string[] = [];
/**
 * `316`: whether something on the line being judged (or a line that runs it) may run before a script and
 * create it: a second command that is not only piped into another, or a redirection that writes a file. A
 * missing script on such a line cannot be read now, so it is refused; alone (`bash missing.sh`), it runs
 * nothing and is let through. No list of creating commands: any other command counts.
 */
let lineRunsFirst = false;
function runsFirst(text: string): boolean {
  const commands = shellCommands(text);
  const own = commands.filter((c) => !commands.some((o) => o.piped.includes(c)));
  return own.length > 1 || />/.test(quietOf(text.replace(/'[^']*'|"(?:[^"\\]|\\[\s\S])*"/g, " ")));
}

/**
 * `316`: whether the input of a shell given no input of its own may come from the line: a pipe it reads, or a
 * group, loop or `eval` the line feeds (`while read l; do bash; done < f`, `exec < f`). Without that, its input
 * is the Bash tool's own, which no call can fill, so `bash --version` or a bare `bash -v` runs no script.
 */
let lineFed = false;
function feedsInput(text: string): boolean {
  return shellCommands(text).some((c) => {
    if (c.inputs.length || c.heredocs.length) return true;
    return !!c.pipedIn && baseName(c.words[programAt(c.words)] ?? "") === "eval";
  });
}
/** Whether a command feeds the shell texts it runs: a pipe into it, or an input or here-document of its own. */
const fedCommand = (command: ShellCommand): boolean =>
  !!command.pipedIn || command.inputs.length > 0 || command.heredocs.length > 0;

/**
 * `316`: the files the line being judged writes (a `>` target, or what `cp`, `mv`, `ln`, `install`, `rsync`,
 * `tee`, `dd of=`, `curl -o`, `wget -O` or an in-place `sed`/`perl` writes), as real paths. A script read now
 * and rewritten earlier on the same line is not the one that runs, so it cannot be read (`FIX.written`).
 */
let lineWrites = new Set<string>();
/** The path `file` names, with its folder's links resolved (the file itself may not exist yet). */
function realPathOf(file: string): string {
  const full = scriptPath(file);
  try {
    return fs.realpathSync(full);
  } catch {
    try {
      return path.join(fs.realpathSync(path.dirname(full)), path.basename(full));
    } catch {
      return full;
    }
  }
}
function writeTargets(text: string): string[] {
  const targets: string[] = [];
  for (const command of shellCommands(text)) {
    targets.push(...(command.outputs ?? []).filter((o) => !/^(?:\d+|-)$/.test(o)));
    const at = programAt(command.words);
    const name = baseName(command.words[at] ?? "");
    const args = command.words.slice(at + 1);
    const operands = args.filter((a) => !a.startsWith("-"));
    const valueOf = (flag: RegExp) =>
      args.flatMap((a, k) => (flag.test(a) ? [args[k + 1] ?? ""] : (a.match(/^--[\w-]+=(.*)$/s)?.[1] ?? [])));
    if (/^(?:cp|mv|ln|install|rsync|scp)$/.test(name)) {
      const into = valueOf(/^(?:-t|--target-directory)$/)[0];
      const last = into ?? operands.at(-1);
      if (last === undefined) continue;
      const sources = into === undefined ? operands.slice(0, -1) : operands;
      const folder =
        into !== undefined || (fs.existsSync(scriptPath(last)) && fs.statSync(scriptPath(last)).isDirectory());
      targets.push(...(folder ? sources.map((s) => path.join(last, path.basename(s))) : [last]));
    } else if (name === "tee") targets.push(...operands);
    else if (name === "dd") targets.push(...args.filter((a) => a.startsWith("of=")).map((a) => a.slice(3)));
    else if (name === "curl") targets.push(...valueOf(/^(?:-o|--output)$/));
    else if (name === "wget") targets.push(...valueOf(/^(?:-O|--output-document)$/));
    else if (/^(?:sed|gsed|perl)$/.test(name) && args.some((a) => /^-[A-Za-z]*i|^--in-place/.test(a)))
      targets.push(...operands);
  }
  return targets.filter(Boolean).map(realPathOf);
}

/**
 * `316`: the files a shell started on the line reads before its script because the line names them in its
 * environment: `BASH_ENV=f` and `ENV=f` (an assignment prefix, `env`, `export`), and the startup files under
 * `ZDOTDIR=d`. Collected from every word of the line, since an exported value reaches every later shell.
 */
let lineEnvFiles: string[] = [];
const ZSH_STARTUP = [".zshenv", ".zprofile", ".zshrc", ".zlogin"];
function envFiles(text: string): string[] {
  const files: string[] = [];
  for (const command of shellCommands(text))
    for (const word of command.words) {
      const env = /^(?:BASH_ENV|ENV)=(.*)$/s.exec(word)?.[1];
      if (env) files.push(env);
      const zdot = /^ZDOTDIR=(.*)$/s.exec(word)?.[1];
      if (zdot) files.push(...ZSH_STARTUP.map((f) => `${zdot}/${f}`));
    }
  return files;
}

// 228: a file run through an interpreter is judged where it runs. The guard reads its text at that
// moment (a script written earlier and run later is still caught) and applies the same judgement as to
// an inline program. Known limits, pinned by a test and named in the concept skill: a script that builds
// the command from pieces, and code a test runner executes without the call naming its file, are not seen.
const OTHER_INTERPRETER = /^(?:python[\d.]*|pypy3?|ruby|perl|php|lua|Rscript)(?:\.exe)?$/;
const MAX_SCRIPT_BYTES = 1_000_000;
/** Where relative script names resolve, and the home a ~ stands for: set for the length of one judgement. */
const scriptBase = { cwd: "", home: "", keys: "", approvals: "" };

/**
 * `316`: what a shell would run from `file`: its text; null when nothing runs from it (no such file, a
 * folder) or when the path holds a `$` (an accepted limit: the guard fails open for it); or `unread`, with
 * why, when the file is there but its text cannot be judged (not a regular file, too large, unreadable).
 */
function scriptSource(file: string): { text: string } | { unread: string } | null {
  if (!file || file.includes("$")) return null;
  const abs = scriptPath(file);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return code === "ENOENT" || code === "ENOTDIR" ? null : { unread: `it cannot be read (${code ?? "error"})` };
  }
  if (stat.isDirectory()) return null;
  if (!stat.isFile())
    return { unread: "it is not a regular file, so what it holds when the shell reads it is unknown" };
  if (stat.size > MAX_SCRIPT_BYTES) return { unread: `it is larger than ${MAX_SCRIPT_BYTES} bytes` };
  try {
    return { text: fs.readFileSync(abs, "utf8") };
  } catch (err) {
    return { unread: `it cannot be read (${(err as NodeJS.ErrnoException).code ?? "error"})` };
  }
}

/** A Code Mode snippet that names an interpreter and then a file: `node file.js`, `bash run.sh`, `["python3", "x.py"]`. */
const REPL_RUN =
  // `407`: the shells are the shared set's, so a snippet running `ash run.sh` is judged as `bash run.sh` is.
  new RegExp(
    `\\b(node|nodejs|bun|deno|tsx|ts-node|${SHELL_NAMES_ALTERNATION}|python[\\d.]*|ruby|perl|php)\\b['"\`,\\s[]+(?:-[\\w-]+\\s+)*['"\`]?([^\\s'"\`;|&)\\]]+)`,
    "g"
  );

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

/**
 * The maestro entries of the installed-plugins record: the marketplace each came from and its scripts folder.
 *
 * `331`: the root is DELIBERATELY the guard's home (`~/.claude`, from the hook's `os.homedir()`, the same home its
 * key and approval folders come from), never CLAUDE_CONFIG_DIR as protected-plugin.ts's `recordedInstall` reads.
 * The guard extends trust from this record (a folder it names becomes a trusted place, rule 1 of
 * `isRealShippedScript`), and an environment variable may name any folder, a session-writable one included, so the
 * guard reads only the fixed location. With CLAUDE_CONFIG_DIR set elsewhere it finds no entry here and judges the
 * script by its text: a false refusal, never a false trust (fail closed). `recordedInstall` may follow the variable
 * because it trusts nothing the record names until it has checked no session-writable folder holds the copy.
 */
function installedMaestro(): { marketplace: string; scripts: string }[] {
  return maestroInstallEntries(path.join(scriptBase.home, ".claude")).flatMap((e) =>
    e.installPath === null ? [] : [{ marketplace: e.marketplace, scripts: path.join(e.installPath, "scripts") }]
  );
}

/** The plugin's scripts folders the installed-plugins record names for maestro (user scope or this machine's). */
function installedPluginScripts(): string[] {
  return installedMaestro().map((e) => e.scripts);
}

/**
 * 260: THE TRUST RULE for a shipped script (the epic CLI, its library bundle, the sandbox script, the installer).
 * A file a session can write is never trusted by its name or its location alone. A file run is the plugin's own
 * only when its TEXT is byte-identical to a trusted copy AND it sits in a trusted place:
 *   1. this guard's own folder, its parent or its lib sibling, or the scripts folder of the installed maestro
 *      plugin (the installPath in ~/.claude/plugins/installed_plugins.json, the version cache); or
 *   2. the plugin's scripts folder inside the source folder of a local-directory marketplace (the
 *      known_marketplaces.json entry whose source is a "directory", for the marketplace the plugin was installed
 *      from; the folder maestro-update runs from then). The source folder is an ordinary repository a session
 *      can edit, so it is trusted only against the INSTALLED CACHE copy of the same version: the file must be
 *      byte-identical to the cache's, and every file in its lib folder (the code it loads) must be byte-identical
 *      to the cache's counterpart. The cache copies that count are the recorded install's and the one built for
 *      the source plugin.json's own version (`sourceVersionCache`: a directory marketplace's update builds it but
 *      leaves the record on the old folder); the file and its lib must match the SAME copy. A source copy edited
 *      after the install, or a source ahead of every cache copy, differs and is judged by its text until the
 *      plugin is updated.
 * A same-named copy anywhere else is judged by its text, however identical (its siblings are not checked).
 * What the rule does not cover: files a trusted script reads that are not code it loads (templates, hooks.json).
 */
function sourceScriptFolders(): { source: string; caches: string[] }[] {
  const known = readJsonSafe(path.join(scriptBase.home, ".claude", "plugins", "known_marketplaces.json")) as Record<
    string,
    { source?: { source?: unknown; path?: unknown } } | null
  > | null;
  const out: { source: string; caches: string[] }[] = [];
  for (const e of installedMaestro()) {
    const src = known?.[e.marketplace]?.source;
    if (src?.source !== "directory" || typeof src.path !== "string" || !path.isAbsolute(src.path)) continue;
    const plugin = path.join(src.path, "plugins", "maestro");
    const caches = [e.scripts];
    const sameVersion = sourceVersionCache(plugin, e.scripts);
    if (sameVersion !== null && sameVersion !== e.scripts) caches.push(sameVersion);
    out.push({ source: path.join(plugin, "scripts"), caches });
  }
  return out;
}

/**
 * The cache copy built for the source's OWN version: `<cache>/<version in the source's plugin.json>/scripts`, a
 * sibling of the recorded install's folder. For a directory marketplace Claude Code builds that copy on an
 * update but leaves installed_plugins.json naming the older one, so the record alone would distrust a source
 * that matches its own version's cache. The version is session-writable text, so it only CHOOSES among the cache
 * folders Claude Code built (a plain version name, a folder in the same cache directory); trust is still byte
 * equality with that cache copy, which the session cannot write. Null when there is no usable version.
 */
function sourceVersionCache(plugin: string, recordedScripts: string): string | null {
  const manifest = readJsonSafe(path.join(plugin, ".claude-plugin", "plugin.json")) as { version?: unknown } | null;
  const version = manifest?.version;
  if (typeof version !== "string" || !/^[0-9A-Za-z][0-9A-Za-z.+_-]*$/.test(version) || version.includes(".."))
    return null;
  const versions = path.dirname(path.dirname(recordedScripts));
  return path.join(versions, version, "scripts");
}

/** Is every file of `source/lib` byte-identical to its counterpart in `cache/lib`? (No lib folder: nothing is loaded.) */
function libsMatch(source: string, cache: string): boolean {
  let names: fs.Dirent[];
  try {
    names = fs.readdirSync(path.join(source, "lib"), { withFileTypes: true });
  } catch {
    return true;
  }
  try {
    return names.every(
      (d) =>
        d.isFile() &&
        fs.readFileSync(path.join(source, "lib", d.name), "utf8") ===
          fs.readFileSync(path.join(cache, "lib", d.name), "utf8")
    );
  } catch {
    return false;
  }
}

/**
 * The marketplace source folder rule for the file `at`: "ok" (trusted), "differs" (it sits there but is not the
 * installed copy's bytes), "lib" (it matches but a lib file differs), or null (it is not in a source folder).
 */
function sourceFolderTrust(name: string, text: string, at: string): "ok" | "differs" | "lib" | null {
  const here = realTarget(at, scriptBase.cwd, scriptBase.home);
  let verdict: "differs" | "lib" | null = null;
  for (const { source, caches } of sourceScriptFolders()) {
    // The folder is resolved, the file name is not: a symlink in the folder to a file elsewhere (whose
    // siblings node would load from there) resolves to another path and is not trusted.
    if (path.join(realTarget(source, "/", ""), name) !== here) continue;
    // Trusted when the file AND its lib match one cache copy (the recorded install, or the source's own
    // version); never a mix of two copies.
    for (const cache of caches) {
      let same = false;
      try {
        same = fs.readFileSync(path.join(cache, name), "utf8") === text;
      } catch {
        // no such cache copy
      }
      if (!same) {
        verdict ??= "differs";
        continue;
      }
      if (libsMatch(source, cache)) return "ok";
      verdict = "lib";
    }
  }
  return verdict;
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
 * Is this text the REAL shipped script `name` (the epic CLI, its library bundle, or a 257 script)? Only by the
 * 260 trust rule above: byte-identical to a trusted copy, and (when `at` is given) the file run sits in a
 * trusted place. A file merely named like one is never taken for it: its text is judged like any other script's.
 * (A project copy from an older plugin version differs and is judged: refresh the runtime.)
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
  return at !== undefined && sourceFolderTrust(name, text, at) === "ok";
}

/** 260: why a shipped-named file did not count as the plugin's own (the failed check, named in the refusal). */
function untrustedBecause(name: string, text: string, at: string | undefined): string {
  const places = realScriptPlaces(name);
  const folders = [...new Set([...places.map((p) => path.dirname(p)), ...sourceScriptFolders().map((f) => f.source)])];
  if (at !== undefined) {
    const source = sourceFolderTrust(name, text, at);
    if (source === "lib")
      return `it sits in the local marketplace's source folder and matches the installed plugin's ${name}, but a file in its lib folder differs from the installed plugin's lib`;
    if (source === "differs")
      return `it sits in the local marketplace's source folder but is not byte-identical to the installed plugin's ${name} (edited, or the source is ahead of the installed version: update the plugin)`;
  }
  const same = places.some((p) => {
    try {
      return fs.readFileSync(p, "utf8") === text;
    } catch {
      return false;
    }
  });
  if (at !== undefined && same)
    return `it is byte-identical to the shipped ${name} but sits outside the trusted places (${folders.join(", ")})`;
  return `it is not byte-identical to the shipped ${name} (the copy beside the guard, in the installed plugin's scripts folder, or in the marketplace source folder), and a file named like it is judged by its text`;
}

/** 260: the script a call ran that the guard judged by its text and refused, with the check that failed. */
export interface ScriptRefusal {
  file: string;
  hit: Exclude<ShellHit, null>;
  check: string;
  /** `316`: for a script the guard cannot read, the one step that lets the agent go on without the user. */
  fix?: string;
}
let scriptRefusal: ScriptRefusal | null = null;
export const lastScriptRefusal = (): ScriptRefusal | null => scriptRefusal;

const REFUSED_TEXT: Record<Exclude<ShellHit, null>, string> = {
  recorder: "names the recording hook or a record writer",
  command: "runs the epic CLI's manager-only `approve`, `approval-escalate` or `send`",
  key: "names the approval signing key",
  record: "writes beside the approval records",
};

/** The absolute path a script word names, `~` expanded. */
function scriptPath(file: string): string {
  const expanded = file === "~" || file.startsWith("~/") ? path.join(scriptBase.home, file.slice(1)) : file;
  return path.resolve(scriptBase.cwd, expanded);
}

/**
 * `316`: a word the shell expands by braces or globs before it runs it. The guard does not model that
 * expansion: it hands the word to the real shells (`shellExpand`).
 */
const EXPANDS = /[*?[\]{}]/;
/**
 * `316`: the only characters a pattern handed to a shell may hold. Nothing here substitutes, runs, redirects,
 * quotes or separates a command, so `eval "set -- <pattern>"` can only expand it.
 */
const PATTERN_WORD = /^[\w./~+%@:,=*?[\]{}!^-]+$/;
/**
 * `316`: the characters zsh reads as pattern operators under EXTENDED_GLOB, a user option the guard's `zsh -f`
 * does not set: `^` (negation), `#` (repetition) and `~` past the start (exclusion). Not modelled: refused.
 */
const EXTENDED_GLOB = /[\^#]|.~/;
/** The script each expanding shell runs: for each pattern, its word count, then its words, NUL-separated. */
const EXPAND_SCRIPT = 'for p in "$@"; do eval "set -- $p" || exit 3; printf "%s\\0" "$#" "$@"; done';
/**
 * `316`: the shells that may expand a word on the call's line, with no user rc files (`zsh -f` still reads the
 * system `/etc/zshenv`): the Bash tool's shell may be either (macOS defaults to zsh). zsh runs with `nullglob`,
 * so a pattern it would refuse (`no matches found`) names no file, as zsh then runs nothing. Each is run from
 * `/bin` by its absolute path, so a `bash` earlier on `PATH` is not used; the `PATH` lookup is only the
 * fallback where `/bin` has none.
 */
const EXPANDERS: [string, string[]][] = [
  ["bash", ["--norc", "--noprofile", "-c", EXPAND_SCRIPT, "expand"]],
  ["zsh", ["-f", "-c", `setopt nullglob; ${EXPAND_SCRIPT}`, "expand"]],
];
/**
 * `325`: a whole path component `**` with no `/` after it (`dir/**`, a bare `**`, `{a,b}/**`, `{a/**,b}`).
 * Plain bash and `zsh -f` read it as `*`, one level deep, but bash with `globstar` on reaches every file
 * below, and globstar can be on outside the call's text (a `.bashrc`, the Bash tool's shell snapshot). The
 * line's own `shopt` or `-O` is never read: such a word is always expanded once more, by bash with globstar
 * on (`GLOBSTAR_EXPANDER`), and so is a word whose braces make one (`globstarReach`). A `**` with a `/` after it (a recursive name search) and `a**b` (not a whole component) are not this form.
 */
const TRAILING_GLOBSTAR = /(?:^|[/{,])\*\*(?=$|[},])/;
/**
 * `325`: bash with globstar on. `EXPAND_SCRIPT` exits 3 on a pattern it cannot expand; a bash without globstar
 * (macOS's 3.2) exits 4 instead, and the word is unread.
 */
const GLOBSTAR_EXPANDER: [string, string[]] = [
  "bash",
  ["--norc", "--noprofile", "-c", `shopt -s globstar || exit 4; ${EXPAND_SCRIPT}`, "expand"],
];
/**
 * `325`: brace expansion only, by the real bash (`set -f` turns pathname expansion off). Braces run before
 * globbing, so `d/{*,}*` becomes `d/**`: the words the braces make are what `TRAILING_GLOBSTAR` is tested on.
 */
const BRACE_EXPANDER: [string, string[]] = [
  "bash",
  ["--norc", "--noprofile", "-c", `set -f; ${EXPAND_SCRIPT}`, "expand"],
];
/** Test-only: the path each expanding shell is run from, in place of `expanderPath` (`setExpanderPaths`). */
let expanderOverride: Partial<Record<string, string>> = {};
/** The expanding shell's absolute path in `/bin`, else its name for a `PATH` lookup. */
const expanderPath = (shell: string): string =>
  expanderOverride[shell] ?? (fs.existsSync(`/bin/${shell}`) ? `/bin/${shell}` : shell);
/**
 * Test-only seam: run an expanding shell from another path (a missing one simulates a machine without that
 * shell), so a test of the fail-closed rule does not depend on which shells the machine has. `{}` restores.
 */
export function setExpanderPaths(paths: Partial<Record<"bash" | "zsh", string>>): void {
  expanderOverride = { ...paths };
  expansionCache.clear();
  braceCache.clear();
}
/**
 * `322`: a recursive glob. Only zsh expands `**` recursively by default; bash reads it as `*` unless the
 * line turns `globstar` on (`bash -O globstar -c '…'`, `shopt -s globstar`). Without zsh the guard would see
 * one level of a word a shell can run many levels deep, so it is refused.
 */
const RECURSIVE = /\*\*/;
/** At most this many words come out of one expansion; more is unread. */
const MAX_EXPANSION = 64;
/** The expansions of one judgement, by folder and word: a text is judged several times (each join). */
const expansionCache = new Map<string, { lists: string[][]; unread: Unread | null }>();
/**
 * `328`: the words bash's braces make of each pattern in one judgement (`BRACE_EXPANDER`), by folder, home and
 * pattern; `null` when that run failed. Shared by the trailing-globstar (`325`) and recursive (`322`) tests, so
 * a pattern is brace-expanded at most once per judgement, whichever words it is expanded with.
 */
const braceCache = new Map<string, string[] | null>();

/**
 * `328`: the words the real bash's braces make (`set -f`: no pathname expansion) of each pattern holding `{`
 * and `*`, `null` for a pattern whose run failed (an error status, a timeout, an unclear result). Only the
 * patterns not yet in `braceCache` are run, in one bash call.
 */
function braceWords(patterns: string[]): Map<string, string[] | null> {
  const braced = patterns.filter((p) => p.includes("{") && p.includes("*"));
  const keyOf = (p: string): string => JSON.stringify([scriptBase.cwd, scriptBase.home, p]);
  const todo = braced.filter((p) => !braceCache.has(keyOf(p)));
  if (todo.length) {
    const run = runExpander(BRACE_EXPANDER, todo);
    for (const p of todo) braceCache.set(keyOf(p), "by" in run ? (run.by.get(p) ?? null) : null);
  }
  return new Map(braced.map((p) => [p, braceCache.get(keyOf(p)) ?? null]));
}

/** One expanding shell's words for each pattern, or why it gave none. */
type Expansion = { by: Map<string, string[]> } | { missing: true } | { status: number | null } | { why: string };

/** `316`: runs one expanding shell over `patterns` (argv only, minimal env, the call's folder, 2 s, capped). */
function runExpander([shell, args]: [string, string[]], patterns: string[]): Expansion {
  const run = spawnSync(expanderPath(shell), [...args, ...patterns], {
    cwd: scriptBase.cwd,
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: scriptBase.home, LC_ALL: "C" },
    encoding: "utf8",
    timeout: 2000,
    maxBuffer: 1_000_000,
    stdio: ["ignore", "pipe", "ignore"],
  });
  if ((run.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return { missing: true };
  if (run.error || run.status !== 0) return { status: run.error ? null : run.status };
  const out = run.stdout.split("\0");
  const by = new Map<string, string[]>();
  let at = 0;
  for (const pattern of patterns) {
    const count = Number(out[at]);
    if (!Number.isInteger(count) || count < 0) return { why: `${shell}'s expansion of \`${pattern}\` was unclear` };
    if (count > MAX_EXPANSION) return { why: `\`${pattern}\` names more than ${MAX_EXPANSION} files or words` };
    by.set(pattern, out.slice(at + 1, at + 1 + count));
    at += 1 + count;
  }
  return { by };
}

/**
 * `325`: the first pattern that is, or whose braces make, a whole-component `**` with no `/` after it, or
 * undefined. A pattern with `{` and `*` is brace-expanded by the real bash (`BRACE_EXPANDER`), never by the
 * guard; when that fails, every such pattern counts (fail closed).
 */
function globstarReach(patterns: string[], braces: () => Map<string, string[] | null>): string | undefined {
  const plain = patterns.find((p) => TRAILING_GLOBSTAR.test(p));
  if (plain !== undefined) return plain;
  for (const [pattern, made] of braces())
    if (made === null || made.some((w) => TRAILING_GLOBSTAR.test(w))) return pattern;
  return undefined;
}

/**
 * `322`, `328`: why a pattern may be a recursive glob, or undefined: it holds `**`, or bash's braces make one
 * (`a/{*,}*` is `a/** a/*`), or its braces could not be expanded (fail closed). Read only when
 * zsh is missing; the brace words are `shellExpand`'s, shared with `globstarReach`.
 */
function recursiveReach(patterns: string[], braces: () => Map<string, string[] | null>): string | undefined {
  const plain = patterns.find((p) => RECURSIVE.test(p));
  if (plain !== undefined) return `\`${plain}\` is a recursive glob`;
  for (const [pattern, made] of braces()) {
    if (made === null) return `\`${pattern}\`'s braces could not be expanded, so it may make a recursive glob`;
    const deep = made.find((w) => RECURSIVE.test(w));
    if (deep !== undefined) return `\`${pattern}\` makes \`${deep}\` by its braces, a recursive glob`;
  }
  return undefined;
}

/**
 * `316`: the words `words` become on a shell's line, one list per shell that may expand them, each word with
 * no glob or brace passed through as written. The real shells expand the patterns (`bash --norc --noprofile`
 * and `zsh -f`, in the call's folder, no shell text built from the call): the guard has no expansion engine of
 * its own. Fail closed: a pattern that also holds `$`, a backtick or `(` (a substitution, an extglob, a zsh
 * qualifier) is refused before any shell sees it, as is one holding any character outside `PATTERN_WORD`; so
 * are a spawn failure, a timeout, and more than `MAX_EXPANSION` words. A word holding `$` and no pattern is
 * left as written (an accepted limit). A recursive glob (`RECURSIVE`) with no zsh installed is unread too (`322`).
 */
function shellExpand(words: string[]): { lists: string[][]; unread: Unread | null } {
  const unreadOf = (why: string): { lists: string[][]; unread: Unread } => ({
    lists: [words],
    unread: { why, fix: FIX.pattern, kind: "other" },
  });
  const patterns = [...new Set(words.filter((w) => EXPANDS.test(w) || w.includes("(") || EXTENDED_GLOB.test(w)))];
  if (!patterns.length) return { lists: [words], unread: null };
  const extended = patterns.find((p) => EXTENDED_GLOB.test(p));
  if (extended !== undefined)
    return unreadOf(
      `the word \`${extended}\` holds \`^\`, \`#\` or a \`~\` after its start, a pattern under zsh's EXTENDED_GLOB, which the guard does not model`
    );
  // The folder and the home both change what a pattern names (`~` is the home).
  const key = JSON.stringify([scriptBase.cwd, scriptBase.home, patterns]);
  const cached = expansionCache.get(key);
  if (cached) return cached;
  const odd = patterns.find((p) => !PATTERN_WORD.test(p));
  if (odd !== undefined)
    return unreadOf(
      /[$`(]/.test(odd)
        ? `the word \`${odd}\` holds a substitution, an extglob or a glob qualifier, which the guard never hands to a shell`
        : `the pattern \`${odd}\` holds characters the guard does not hand to a shell to expand`
    );
  const lists: string[][] = [];
  let deep: string | undefined;
  let noGlobstar: string | undefined;
  // `328`: the brace words are computed once, and only when a test needs them.
  let braceMap: Map<string, string[] | null> | undefined;
  const braces = (): Map<string, string[] | null> => (braceMap ??= braceWords(patterns));
  const trailing = globstarReach(patterns, braces);
  const expanders = trailing === undefined ? EXPANDERS : [...EXPANDERS, GLOBSTAR_EXPANDER];
  for (const [index, expander] of expanders.entries()) {
    const shell = expander[0];
    const withGlobstar = index === EXPANDERS.length;
    const run = runExpander(expander, patterns);
    // `325`: no bash, or a bash with no globstar: the levels below a trailing `**` cannot be read.
    if (withGlobstar && ("missing" in run || ("status" in run && run.status === 4))) {
      noGlobstar = "missing" in run ? "no bash is installed" : "this machine's bash has no globstar";
      continue;
    }
    if ("missing" in run) {
      if (shell === "zsh") deep = recursiveReach(patterns, braces);
      continue;
    }
    if ("status" in run)
      return unreadOf(`${shell} could not expand \`${patterns.join(" ")}\` (an error, or past the time limit)`);
    if ("why" in run) return unreadOf(run.why);
    lists.push(words.flatMap((w) => run.by.get(w) ?? [w]));
  }
  if (!lists.length) return unreadOf(`no shell is installed to expand \`${patterns.join(" ")}\``);
  // `322`: the files the other shells found are still judged; the levels below them cannot be.
  const why =
    deep !== undefined
      ? `${deep} and zsh, the shell that expands it at every depth, is not installed`
      : noGlobstar !== undefined
        ? `\`${trailing}\` may reach every depth under bash's globstar, and ${noGlobstar} to expand it so`
        : undefined;
  const unread: Unread | null = why === undefined ? null : { why, fix: FIX.pattern, kind: "other" };
  expansionCache.set(key, { lists, unread });
  return { lists, unread };
}

/**
 * `316`: the files a script word names, read as a shell reads them: the word as written (the parser drops
 * quotes, so it may have been quoted) and every file the shells expand it to. `files` are those with text to
 * judge. `unread` when the expansion cannot be read, a named file cannot be read, or the word is the script
 * `operand` (not an option's value) and names no file yet (`FIX.missing`). A path holding `$` and no pattern
 * names nothing (an accepted limit).
 */
function scriptFiles(word: string, operand: boolean): { files: string[]; texts: string[]; unread: Unread | null } {
  const files: string[] = [];
  const texts: string[] = [];
  let unread: Unread | null = null;
  const { lists, unread: unexpanded } = shellExpand([word]);
  unread = unexpanded;
  for (const file of new Set([word, ...lists.flat()])) {
    const source = scriptSource(file);
    if (source === null) continue;
    if ("unread" in source) unread ??= { why: `\`${file}\`: ${source.unread}`, fix: FIX.file, kind: "other" };
    else {
      files.push(file);
      texts.push(source.text);
    }
  }
  // The script the shell runs: the word itself, or the first word of each shell's expansion (bash keeps a
  // pattern that matches nothing as written).
  const operands = !operand || word.includes("$") ? [] : EXPANDS.test(word) ? lists.map((l) => l[0]) : [word];
  const missing = operands.find((o) => o !== undefined && !fs.existsSync(scriptPath(o)));
  if (missing !== undefined) unread ??= { why: `\`${missing}\` does not exist yet`, fix: FIX.missing, kind: "missing" };
  unread ??= writtenOnLine([word, ...lists.flat()]);
  return { files, texts, unread };
}

/** `316`: a script file the line being judged writes before it runs (`lineWrites`), or null. */
function writtenOnLine(files: string[]): Unread | null {
  if (!lineWrites.size) return null;
  const file = files.find((f) => !f.includes("$") && lineWrites.has(realPathOf(f)));
  return file === undefined
    ? null
    : {
        why: `\`${file}\` is written earlier on the same line, so what runs is not what is on disk now`,
        fix: FIX.written,
        kind: "other",
      };
}

/**
 * `316`: fail closed. A shell runs a script the guard cannot read (`what` names it, `unread` says why and how
 * to go on), so it cannot rule out the recording hook, the key or `approve`: refused for every session, the
 * manager included.
 */
function cannotRead(what: string, unread: Unread): ShellHit {
  const holder = readingFiles.at(-1);
  const outermost = readingFiles[0];
  const where =
    holder === undefined
      ? ""
      : holder === outermost
        ? ` in the script \`${holder}\``
        : ` in the script \`${holder}\` (run from \`${outermost}\`)`;
  scriptRefusal ??= {
    file: `${what}${where}`,
    hit: "recorder",
    check: `the guard cannot read the script a shell runs from it: ${unread.why}`,
    fix: unread.fix,
  };
  return "recorder";
}

/** `2>&1` and `>/dev/null` change no file of ours. */
const quietOf = (text: string) => text.replace(/\d?>&\d|\d?>\s*\/dev\/null/g, " ");

/** A shell text that names the signing key. */
const namesKey = (text: string): boolean => !!scriptBase.keys && names(text, scriptBase.keys, scriptBase.home);
/** A shell text that writes beside the approval records. */
const writesRecord = (text: string): boolean =>
  !!scriptBase.approvals && names(text, scriptBase.approvals, scriptBase.home) && WRITES.test(quietOf(text));

/**
 * `316`: a shell text (the call's command, a script file's text, or text fed on a shell's input), judged in one
 * way: the signing key named, then every command it runs, then a write beside the records.
 */
function judgeShellText(text: string, depth: number, reach: Reach = LINE): ShellHit {
  if (namesKey(text)) return "key";
  return judgeShell(text, text.replace(/\\\n|[\\'"]/g, ""), depth, reach) ?? (writesRecord(text) ? "record" : null);
}

/** Judge a script file as its language: shell text as a command line, any other as a program. */
function judgeScriptFile(file: string, shell: boolean, depth: number, args = "", reach: Reach = LINE): ShellHit {
  if (depth > 4) return null;
  const source = scriptSource(file);
  if (source === null) return null;
  // 316: a shell given a script it cannot read fails closed; another interpreter's file keeps the old verdict.
  if ("unread" in source)
    return shell
      ? cannotRead(`the script \`${scriptPath(file)}\``, { why: source.unread, fix: FIX.file, kind: "other" })
      : null;
  const text = source.text;
  const name = baseName(file);
  const epicNamed = EPIC_CLI.test(name);
  let why: string | null = null;
  if (epicNamed || SHIPPED_SCRIPT.test(name)) {
    if (epicNamed ? isRealShippedScript(CLI_NAME, text) : isRealShippedScript(name, text, file)) return null;
    why = untrustedBecause(epicNamed ? CLI_NAME : name, text, epicNamed ? undefined : file);
  }
  let hit: ShellHit;
  // A script read from disk may create what it runs, or `cd` first: a missing script in it does not refuse.
  if (shell) {
    readingFiles.push(scriptPath(file));
    try {
      hit = judgeShellText(text, depth + 1, reach === SECONDARY ? SECONDARY : FILE);
    } finally {
      readingFiles.pop();
    }
  } else {
    // A comment is documentation, never a run: a script's usage notes may show a command line. Only
    // certain comments are stripped (see withoutComments); any doubt leaves the text whole.
    const code = withoutComments(text, file);
    hit = judgeProgram(code, code.replace(/\\\n|[\\'"]/g, ""), args);
  }
  // 260: the innermost refused script is the one named (a script that runs another is refused for that run).
  if (hit && scriptRefusal === null)
    scriptRefusal = { file: scriptPath(file), hit, check: `${why ? why + "; so " : ""}its text ${REFUSED_TEXT[hit]}` };
  return hit;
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
/** `find`'s actions that run a program on what it finds. */
const FIND_EXEC = /^-(?:exec|execdir|ok|okdir)$/;

/** Where the program of a simple command is: past assignments and wrappers such as `env` or `pnpm exec`. */
function programAt(words: string[]): number {
  let i = 0;
  while (i < words.length && /^[A-Za-z_]\w*=/.test(words[i] as string)) i += 1;
  for (;;) {
    const wrapper = baseName(words[i] ?? "");
    if (!WRAPPERS.has(wrapper)) return i;
    if (wrapper === "find") {
      const exec = words.findIndex((w, j) => j > i && FIND_EXEC.test(w));
      if (exec === -1) return i;
      i = exec + 1;
      continue;
    }
    // A package manager's own flags take values (`--filter app exec node`): look for the interpreter.
    if (PACKAGE_RUNNERS.test(wrapper)) {
      const found = words.findIndex((w, j) => j > i && (INTERPRETER.test(baseName(w)) || SHELL.test(baseName(w))));
      if (found !== -1) return found;
    }
    const takesValue = WRAPPER_VALUE_OPTIONS[wrapper] ?? DEFAULT_VALUE_OPTIONS;
    let next = i + 1;
    while (next < words.length && /^(?:-.*|\w+=.*|\d+[smhd]?|exec|dlx)$/.test(words[next] as string))
      next += takesValue.test(words[next] as string) ? 2 : 1;
    if (next >= words.length) return i;
    i = next;
  }
}

/**
 * The options of a wrapper that take the next word as their value, so the program stands after it. A
 * wrapper not on the list is found by `judgeLater`, which reads past any option grammar.
 */
const DEFAULT_VALUE_OPTIONS = /^-[usgknI]$/;
/** `316`: env's options that take the next word as their value. */
const ENV_VALUE = /^(?:-[i0v]*[uCPS]|--(?:unset|chdir|split-string))$/;
const WRAPPER_VALUE_OPTIONS: Record<string, RegExp> = {
  env: ENV_VALUE,
  xargs: /^(?:-[adEILnPs]|--(?:arg-file|delimiter|max-lines|max-args|max-procs|max-chars|process-slot-var))$/,
  parallel:
    /^(?:-[adjSIELnNPsCX]|--(?:arg-file|jobs|sshlogin|delimiter|colsep|max-args|max-lines|timeout|results|joblog|tagstring|workdir|tmpdir|env|halt|retries|delay|memfree|load|basefile|return|transfer-file))$/,
};

/**
 * `316`: the wrappers that hand the program words of their own, from their input, a list file or what they
 * find (`xargs`, `parallel`, `find -exec`): the guard cannot read those words before they run.
 */
function wordSuppliers(prefix: string[]): { suppliers: string[]; placeholders: string[] } {
  const suppliers: string[] = [];
  const placeholders = new Set<string>();
  for (let i = 0; i < prefix.length; i++) {
    const name = baseName(prefix[i]!);
    if (name === "xargs" || name === "parallel") suppliers.push(name);
    else if (name === "find" && prefix.slice(i).some((w) => FIND_EXEC.test(w))) suppliers.push(name);
  }
  if (suppliers.length) {
    placeholders.add("{}");
    for (let i = 0; i < prefix.length; i++) {
      const word = prefix[i]!;
      // xargs's own replace string: `-I X`, `-IX`, `-i[X]`, `--replace[=X]`.
      if (word === "-I") placeholders.add(prefix[i + 1] ?? "{}");
      else if (/^-I./.test(word)) placeholders.add(word.slice(2));
      else if (/^-i./.test(word)) placeholders.add(word.slice(2));
      else if (word.startsWith("--replace=")) placeholders.add(word.slice("--replace=".length));
    }
  }
  return { suppliers, placeholders: [...placeholders].filter(Boolean) };
}

/** `316`: what a supplied word reaches in a `-c` text: a placeholder, or a positional parameter it fills. */
function suppliedInto(text: string, placeholders: string[], parallel: boolean): boolean {
  if (placeholders.some((p) => text.includes(p))) return true;
  // parallel's own replacement strings: `{.}`, `{/}`, `{//}`, `{/.}`, `{#}`, `{%}`, `{1}`, `{=perl=}`.
  if (parallel && /\{(?:[./#%]+|\d+[./]*|=[\s\S]*=)\}/.test(text)) return true;
  return /\$(?:[0-9@*#]|\{[0-9@*#])/.test(text);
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

// `326`: `send` is manager-only too, so a program text that runs it is judged as the shell form is.
const MANAGER_WORD = "(?<![\\w-])(?:approve|approval-escalate|send)(?![\\w-])";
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
function judgeOther(command: ShellCommand, name: string, args: string[], whole: string, depth: number): ShellHit {
  const first = command.words.findIndex(isProgramText);
  const before = first === -1 ? command.words : command.words.slice(0, first);
  if (READERS.has(name) || before.some((w) => CHECKERS.test(baseName(w)))) return null;
  const code = inlineProgramText(command, args);
  // `awk` runs another program only through `system()` or a pipe; without them it reads.
  if (/^[gmn]?awk$/.test(name) && !/\bsystem\s*\(|\|/.test(code)) return null;
  const inline = judgeProgram(code, whole) ?? judgeProgramShells(code, whole, depth);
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

/** One simple command a shell text runs, with its program found past assignments and wrappers. */
interface ShellRun {
  command: ShellCommand;
  /** The index of the program in `command.words`. */
  at: number;
  program: string;
  /** The program's base name. */
  name: string;
  /** The words after the program. */
  args: string[];
  /** How many shell texts deep (`eval`, `sh -c`, a shell's input) the command was found. */
  depth: number;
}

/** How a check walks shell text: where the two checks that share `shellRuns` differ. */
interface ShellWalk {
  /** The texts a shell run without `-c` reads, each walked on its own, or null to hand the shell command itself to the check. */
  shellInput(command: ShellCommand, args: string[]): string[] | null;
  /** Whether the words of the commands piped or substituted into a command named `name` are walked as shell text too. */
  walkSources?(name: string): boolean;
  /** `316`: hand every shell to the check, `-c` included, so it judges the script the shell runs itself. */
  judgesShells?: boolean;
}

/**
 * `213`: the one shell walker, shared by the approval check (`judgeShell`) and the landing-stop check
 * (`landingShell`). It yields every simple command `text` runs, in order, descending into the shell text
 * a command runs in turn: `eval`'s words, a shell's `-c` text, and the texts a shell reads without `-c`
 * (`walk.shellInput`). Nothing deeper than four nested texts is yielded.
 */
function* shellRuns(text: string, walk: ShellWalk, depth = 0): Generator<ShellRun> {
  if (depth > 4) return;
  for (const parsed of shellCommands(text)) {
    const words = envSplit(parsed.words);
    const command = words === parsed.words ? parsed : { ...parsed, words };
    const at = programAt(command.words);
    const program = command.words[at];
    if (program === undefined) continue;
    const name = baseName(program);
    const args = command.words.slice(at + 1);
    const inner = innerShellTexts(command, name, args, walk);
    if (inner === null) yield { command, at, program, name, args, depth };
    else for (const one of inner) yield* shellRuns(one, walk, depth + 1);
    if (walk.walkSources?.(name))
      for (const source of [...command.piped, ...command.substituted])
        yield* shellRuns(source.words.join(" "), walk, depth + 1);
  }
}

/** The shell texts a command runs in turn (`eval`, a shell), or null when it runs none. */
function innerShellTexts(command: ShellCommand, name: string, args: string[], walk: ShellWalk): string[] | null {
  if (walk.judgesShells) return null;
  if (name === "eval") return [args.join(" ")];
  if (!SHELL.test(name)) return null;
  const flag = args.findIndex((a) => INLINE_CLUSTER.test(a));
  return flag !== -1 ? [args[flag + 1] ?? ""] : walk.shellInput(command, args);
}

/** `316`: the paths that name a process's own standard input. */
const STDIN_PATH = /^(?:\/dev\/stdin|\/dev\/fd\/0|\/proc\/(?:self|\d+)\/fd\/0)$/;
/** `316`: a shell option cluster holding `c` (`-c`, `-ec`, `-ce`): the command text is a word of the line. */
const INLINE_CLUSTER = /^-[A-Za-z]*c[A-Za-z]*$/;

/** What a shell's words say about the script it runs (`316`). */
interface ShellArgs {
  /** Every word that may be the script file: the option values and the first word that is not an option. */
  scripts: string[];
  /** The first word that is not an option when it is certainly the script (no `-s`, no `$` among the options). */
  script: string | null;
  /** Whether the shell may read its script from its input. */
  readsInput: boolean;
  /** Whether `-c` stands among the options: the first word after them is the command text. */
  inline: boolean;
}

/**
 * `316`: read a shell's words the way it would, failing closed where the reading is unsure. A word that does
 * not start with `-` or `+` ends the options and is the script, or with `-s` an argument of the script read
 * from the input; `-` and `--` end the options too. Each `o` or `O` of a cluster (`-o pipefail`, `-eo
 * pipefail`, `+O extglob`) and `--rcfile`/`--init-file` take the next word as their value, but a value is
 * still judged as a file (a miscounted cluster must not hide the script). A word holding `$` among the options
 * may stand for any of them, so the input is read, and every later word may be the script. Only options
 * before the script count: in `bash run.sh -s` the `-s` belongs to the script.
 */
function shellArgs(args: string[]): ShellArgs {
  const scripts: string[] = [];
  let dynamic = false;
  let stdinFlag = false;
  let inline = false;
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "-" || arg === "--") {
      i++;
      break;
    }
    if (arg.includes("$")) {
      dynamic = true;
      scripts.push(arg);
      continue;
    }
    if (!/^[-+]/.test(arg)) break;
    // `316`: the glued spelling reads its file too (`--rcfile=run.sh`).
    const glued = /^--?(?:rcfile|init-file)=(.*)$/s.exec(arg);
    if (glued) {
      scripts.push(glued[1] as string);
      continue;
    }
    let values = 0;
    if (/^--?(?:rcfile|init-file)$/.test(arg)) values = 1;
    else if (/^[-+][A-Za-z]+$/.test(arg)) {
      if (/^-.*s/.test(arg)) stdinFlag = true;
      if (INLINE_CLUSTER.test(arg)) inline = true;
      values = arg.replace(/[^oO]/g, "").length;
    }
    scripts.push(...args.slice(i + 1, i + 1 + values));
    i += values;
  }
  // With `-c` the first word after the options is the command text, not a file: `judgeShellRun` reads it.
  if (inline) return { scripts, script: null, readsInput: false, inline };
  const operand = args[i];
  if (operand !== undefined) scripts.push(operand);
  if (dynamic) scripts.push(...args.slice(i + 1).filter((a) => !/^[-+]/.test(a)));
  return {
    scripts,
    script: operand !== undefined && !stdinFlag && !dynamic ? operand : null,
    readsInput: operand === undefined || stdinFlag || dynamic || STDIN_PATH.test(operand),
    inline,
  };
}

/** The texts a pipeline hands on, and why it cannot be read when that is so (`316`). */
interface Fed {
  texts: string[];
  unread: Unread | null;
}

/** printf's output for a format of plain text, `%s`, `%%` and the `\n`, `\t`, `\\` escapes only; null for any other. */
function printfOutput(args: string[]): string | null {
  const [format = "", ...rest] = args[0] === "--" ? args.slice(1) : args;
  if (format.startsWith("-") || /%(?!%|s)/.test(format.replace(/%%/g, "")) || /\\(?![nt\\])/.test(format)) return null;
  if (rest.some((a) => a.includes("\\"))) return null;
  const pieces = format.split(/(%%|%s)/);
  const specs = pieces.filter((p) => p === "%s").length;
  const unescape = (s: string) =>
    s.replace(/\\([nt\\])/g, (_m, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : "\\"));
  let out = "";
  let k = 0;
  do {
    for (const piece of pieces) out += piece === "%s" ? (rest[k++] ?? "") : piece === "%%" ? "%" : unescape(piece);
  } while (specs > 0 && k < rest.length);
  return out;
}

/**
 * `316`: what the last command of a pipeline writes into the shell after it. Only text the guard can read
 * counts: `echo` and `printf` of literal words, `cat` of readable files or of its own input, a here-document.
 * Any other producer (`base64 -d`, `tr`, `curl`, a subshell) is unread, and so is text holding a variable.
 */
function producerFed(producer: ShellCommand, depth: number): Fed {
  // What a pipeline writes into a shell is built at run time: refused on the line, not inside a script file.
  const unread = (why: string, kind: Unread["kind"] = "built"): Fed => ({
    texts: [],
    unread: { why, fix: FIX.input, kind },
  });
  if (depth > 8) return unread("the pipeline feeding it is too deep to read", "other");
  const at = programAt(producer.words);
  const program = producer.words[at];
  if (program === undefined) return { texts: [], unread: null };
  const name = baseName(program);
  const args = producer.words.slice(at + 1);
  if (args.some((a) => a.includes("$")) || program.includes("$"))
    return unread(`the text \`${name}\` writes into it holds a variable or a substitution`);
  if (name === "echo") {
    const first = args.findIndex((a) => !/^-[neE]+$/.test(a));
    const words = first === -1 ? [] : args.slice(first);
    if (words.some((a) => a.includes("\\"))) return unread("the text `echo` writes into it holds a backslash escape");
    // The shell expands braces and globs in the words before echo writes them (`echo {node,x} | bash`).
    const expanded = shellExpand(words);
    return {
      texts: [...new Set([words.join(" "), ...expanded.lists.map((l) => l.join(" "))])],
      unread: expanded.unread,
    };
  }
  if (name === "printf") {
    const expanded = shellExpand(args);
    const outs = [args, ...expanded.lists].map(printfOutput);
    if (outs.some((o) => o === null))
      return unread("the `printf` format writing into it uses more than `%s` and the `\\n`, `\\t` escapes");
    return { texts: [...new Set(outs as string[])], unread: expanded.unread };
  }
  if (name === "cat") {
    const files = args.filter((a) => a === "-" || !a.startsWith("-"));
    const fed: Fed[] = files.filter((f) => f !== "-").map((f) => scriptFiles(f, true));
    if (!files.length || files.includes("-")) fed.push(shellStdin(producer, depth + 1));
    return { texts: fed.flatMap((f) => f.texts), unread: fed.find((f) => f.unread)?.unread ?? null };
  }
  return unread(`it reads the output of \`${name}\`, which the guard cannot read before it runs`);
}

/**
 * `213`, `316`: the one reader of what a shell given no script reads on its input, for both checks: each
 * here-document, each input file's name, the text words and here-documents of every command piped in, and,
 * with `contents` (the approval check), each input file's text and what the pipeline before it writes
 * (`producerFed`). Each source is judged alone and the sources are joined in both orders, since zsh reads a
 * pipe and a here-string as one script, the pipe first: one ending in a backslash or an open quote cannot
 * swallow the start of the next and hide its command. With `contents`, a command with no input on the line (a
 * subshell or a group piped in, or the input it was started with) is unread; the landing check ignores unread.
 */
function shellStdin(command: ShellCommand, depth = 0, contents = true, unknown = false): Fed {
  const own: string[] = [...command.heredocs];
  const unread: (Unread | null)[] = [];
  // `316`: a here-string the outer shell builds (`bash <<< "$X"`), or an input named by a decoded word.
  if (contents) {
    const decodedInputs = command.inputs.filter((f) => command.decodedWords?.includes(f));
    unread.push(builtText("", command, [...command.heredocs, ...decodedInputs]));
  }
  for (const file of command.inputs) {
    own.push(file);
    if (!contents || STDIN_PATH.test(file)) continue;
    const fed = scriptFiles(file, true);
    own.push(...fed.texts);
    unread.push(fed.unread);
  }
  const fed = command.piped.flatMap((p) => [...p.words.filter((w) => /\s/.test(w)), ...p.heredocs]);
  const producer = command.piped.at(-1);
  if (!contents) {
    // The landing check reads the line's own texts only.
  } else if (producer) {
    const out = producerFed(producer, depth);
    fed.push(...out.texts);
    unread.push(out.unread);
  } else if (!command.heredocs.length && !command.inputs.length && (command.pipedIn || lineFed || unknown))
    // With nothing on the line that may feed it, the shell reads the Bash tool's own input, which no call fills;
    // unless a `$` word (`unknown`) may name the script or the input itself (`bash "$f"`, `bash <(...)`).
    unread.push({
      why: "nothing on the command line shows what feeds its input (a subshell, group or loop fed by the line)",
      fix: FIX.input,
      kind: "input",
    });
  const all = [...own, ...fed];
  return {
    texts: [...new Set([...all, own.join("\n"), all.join("\n"), [...fed, ...own].join("\n")])],
    unread: unread.find((u) => u) ?? null,
  };
}

/** `316`: a shell text (`-c`, `eval`) that a command substitution builds: unread on the line (`built`). */
const substitutedText = (what: string, word: string): { what: string } & Unread => ({
  what,
  why: `\`${word}\` comes from a command substitution, which the guard cannot read before it runs`,
  fix: FIX.substituted,
  kind: "built",
});

/**
 * `316`: why a shell text the outer shell builds before the inner one reads it (`-c`, `eval`, a here-string)
 * cannot be read, or null: a word built by a command substitution, by a parameter expansion (`eval "$X"`,
 * `bash -c "echo $X"`: the value is read as commands) or by `$'...'` escapes (`bash -c $'\x62ash run.sh'`).
 * A text in single quotes (`sh -c 'echo $HOME'`) is read as written, its `$` judged inside it. A substitution
 * or a variable is `built` (refused on the line only); a decoded word is refused everywhere, since what it
 * stands for is known and spelling it so only hides it.
 */
function builtText(what: string, command: ShellCommand, words: string[]): ({ what: string } & Unread) | null {
  for (const word of words) {
    if (command.substitutedWords?.includes(word)) return substitutedText(what, word);
    if (command.decodedWords?.includes(word)) return { what, ...decodedUnread(word) };
    if (command.parameterWords?.includes(word))
      return {
        what,
        why: `\`${word}\` holds a variable the outer shell fills in before the text is read as commands`,
        fix: FIX.parameter,
        kind: "built",
      };
  }
  return null;
}
/** `316`: a word the shell decodes (`$'\x62ash'`, `$"..."`): what it stands for is not read. */
const decodedUnread = (word: string): Unread => ({
  why: `\`${word}\` is a \`$'...'\` or \`$"..."\` word the shell decodes before it runs`,
  fix: FIX.decoded,
  kind: "other",
});

/** The first hit refused for every session, else the first hit. */
const strongest = (hits: ShellHit[]): ShellHit => hits.find(refusedForAll) ?? hits.find((h) => h !== null) ?? null;

/**
 * `316`: judge a shell (or `source`, `.`) by the script it actually runs, however it is handed over: the
 * `-c` text, the script file after any option bundle, the input it reads as its script (a pipe, a
 * here-document, `< file`, `/dev/stdin`, `-s`), a process substitution, or all of them when a `$` word hides
 * which. A script the guard cannot read fails closed (`cannotRead`).
 */
function judgeShellRun(
  command: ShellCommand,
  name: string,
  args: string[],
  whole: string,
  depth: number,
  wrappers: string[],
  reach: Reach
): ShellHit {
  return fedBy(command, () => judgeShellScripts(command, name, args, whole, depth, wrappers, reach));
}

/** A shell or `eval` the line feeds hands that input on to the shells its texts start (`lineFed`). */
function fedBy(command: ShellCommand, judge: () => ShellHit): ShellHit {
  const outer = lineFed;
  lineFed ||= fedCommand(command);
  try {
    return judge();
  } finally {
    lineFed = outer;
  }
}

function judgeShellScripts(
  command: ShellCommand,
  name: string,
  args: string[],
  whole: string,
  depth: number,
  wrappers: string[],
  reach: Reach
): ShellHit {
  const sourced = name === "source" || name === ".";
  if (sourced && !args.length && !wordSuppliers(wrappers).suppliers.length) return null;
  const parsed: ShellArgs = sourced
    ? { scripts: args.slice(0, 1), script: args[0] ?? null, readsInput: STDIN_PATH.test(args[0] ?? ""), inline: false }
    : shellArgs(args);
  const hits: ShellHit[] = [];
  /** What the shell runs that the guard cannot read: refused only when nothing it can read is refused first. */
  const unread: ({ what: string } & Unread)[] = [];
  // The real shells expand braces and globs in a script word (`bash r*.sh`, `bash {run,x}.sh`): each file
  // named is judged, and the script operand must exist now (`scriptFiles`).
  const scripts: string[] = [];
  // `316`: a file the line's environment makes the shell read first (`BASH_ENV=f bash -c ...`).
  if (!sourced)
    for (const file of lineEnvFiles) {
      if (file.includes("$") || /[*?[{]/.test(file))
        unread.push({
          what: `the startup file \`${file}\` ${name} reads`,
          why: "its name holds a variable or a pattern",
          fix: FIX.envFile,
          kind: "other",
        });
      else parsed.scripts.push(file);
    }
  for (const word of parsed.scripts) {
    if (command.decodedWords?.includes(word)) {
      unread.push({ what: `the script word \`${word}\``, ...decodedUnread(word) });
      continue;
    }
    if (STDIN_PATH.test(word)) continue;
    const named = scriptFiles(word, word === parsed.script);
    if (named.unread) unread.push({ what: `the script word \`${word}\``, ...named.unread });
    scripts.push(word, ...named.files);
  }
  if (scripts.some((s) => RECORDER.test(baseName(s)))) return "recorder";
  // A wrapper that hands the shell words of its own (`xargs bash`, `parallel bash ::: f`, `find -exec bash
  // {}`) may hand it its script, and one whose `-c` text holds its placeholder (`xargs -I{} sh -c 'bash {}'`)
  // or a positional parameter it fills (`sh -c 'bash "$1"' _ {}`) runs a word the guard cannot read.
  const { suppliers, placeholders } = wordSuppliers(wrappers);
  // With `-c` only the options and the text count; the words after the text are its parameters.
  const end = args.findIndex((a) => !/^[-+]/.test(a));
  const text = end === -1 ? args : args.slice(0, end + 1);
  if (suppliers.length) {
    const supplied = parsed.inline
      ? text.some((a) => suppliedInto(a, placeholders, suppliers.includes("parallel")))
      : suppliers.some((s) => s !== "find") || args.some((a) => placeholders.some((p) => a.includes(p)));
    if (supplied)
      unread.push({
        what: `the script \`${suppliers[0]}\` hands ${name}`,
        why: `\`${suppliers[0]}\` supplies words of its own (from its input, a list or what it finds) to the script`,
        fix: FIX.wrapper,
        kind: "other",
      });
  }
  // `-c` anywhere: any word may be the command text, so each is judged as one (`bash -c -e '<text>'`).
  if (!sourced && args.some((a) => INLINE_CLUSTER.test(a))) {
    hits.push(...args.map((a) => judgeShell(a, whole, depth + 1, reach)));
    // A command text built by a substitution (`bash -c "$(cat f)"`) is only known once it has run.
    const built = builtText(`the \`-c\` text of ${name}`, command, text);
    if (built) unread.push(built);
  }
  // A script word is judged as a file in every case, since the script on the input can run it (`bash -s
  // <file>` fed `bash "$1"`), and an option's value may be the script when a cluster is miscounted.
  for (const file of new Set(scripts))
    if (scriptSource(file) !== null && !STDIN_PATH.test(file))
      hits.push(judgeScriptFile(file, true, depth, args.join(" "), reach));
  // A process substitution as the script (`bash <(...)`): what it writes is the script.
  if (scripts.some((s) => s.includes("$")))
    for (const sub of command.substituted) {
      const fed = producerFed(sub, depth);
      if (fed.unread) unread.push({ what: `the process substitution given to ${name}`, ...fed.unread });
      hits.push(...fed.texts.map((t) => judgeShellText(t, depth + 1, reach)));
    }
  if (parsed.readsInput) {
    // A `$` word may name the script, unless it is the one process substitution, judged above (`bash <(...)`).
    const dollars = parsed.scripts.filter((s) => s.includes("$"));
    const processSubstitution = dollars.length === 1 && dollars[0] === "$" && command.substituted.length > 0;
    const fed = shellStdin(command, 0, true, dollars.length > 0 && !processSubstitution);
    if (fed.unread) unread.push({ what: `the input ${name} reads as its script`, ...fed.unread });
    hits.push(...fed.texts.map((t) => judgeShellText(t, depth + 1, reach)));
  }
  const hit = strongest(hits);
  const refused = unread.find((u) => refuses(u.kind, reach));
  return hit ?? (refused ? cannotRead(refused.what, refused) : null);
}

/**
 * The approval check hands every shell (and `source`, `.`) to `judgeCommand`, which judges it by the script
 * it runs (`judgeShellRun`). `213`: the piped text was added on purpose, a verdict change that only adds a
 * deny (`echo '<approve>' | bash` was let through while the landing check already caught its commit).
 */
const JUDGE_WALK: ShellWalk = {
  shellInput: () => null,
  judgesShells: true,
};

/** Judge one simple command. `whole` is the entire command line, quoting removed. */
function judgeCommand(run: ShellRun, whole: string, reach: Reach = LINE): ShellHit {
  const { command, at, program, name, args, depth } = run;
  const prefix = command.words.slice(0, at);
  const { suppliers, placeholders } = wordSuppliers(prefix);
  const subcommand = (word: string | undefined) =>
    // A subcommand the shell fills in, or one `xargs`, `parallel` or `find` supplies, cannot be read: refused too.
    word === undefined
      ? suppliers.some((s) => s !== "find")
      : MANAGER_SUBCOMMAND.test(word) || word.includes("$") || placeholders.some((p) => word.includes(p));

  // 316: a program word the shell decodes (`$'\x62ash' run.sh`) may name any program.
  if (command.decodedWords?.includes(program))
    return cannotRead(`the program word \`${program}\``, { ...decodedUnread(program), fix: FIX.program });
  // 316: a program word the shell expands (`/bin/ba?h run.sh`, `{bash,run.sh}`) is judged as each shell
  // expands it, the program and its words then read again.
  if (!program.includes("$") && /[*?[\]{}(]/.test(program) && !/^[[\]{}()!]+$/.test(program)) {
    const { lists, unread } = shellExpand([program]);
    if (unread) return cannotRead(`the program word \`${program}\``, { ...unread, fix: FIX.program });
    return strongest(
      lists.map((list) => {
        const words = [...prefix, ...list, ...args];
        const next = programAt(words);
        const word = words[next];
        if (word === undefined || word === program) return null;
        const again = { ...command, words };
        const one = {
          command: again,
          at: next,
          program: word,
          name: baseName(word),
          args: words.slice(next + 1),
          depth,
        };
        return judgeCommand(one, whole, reach) ?? judgeLater(one, whole);
      })
    );
  }
  // 316: `env -C <folder>` runs the shell or interpreter from another folder than the one its script is read in.
  if (LATER_RUN(name) && envChdir(prefix))
    return cannotRead(`the script ${name} runs`, {
      why: "`env -C` starts it in another folder, where its script word may name another file",
      fix: FIX.chdir,
      kind: "other",
    });
  if (SHELL.test(name) || name === "source" || name === ".")
    return judgeShellRun(command, name, args, whole, depth, prefix, reach);
  if (name === "eval") return judgeEval(command, args, whole, depth, reach);
  // 316: `parallel ::: <command> ...` runs each argument as a command line; `::::` reads them from a file.
  if (/^::::?\+?$/.test(name) && suppliers.includes("parallel")) {
    if (name.startsWith("::::"))
      return cannotRead("the commands `parallel` reads", {
        why: "they come from a list file",
        fix: "drop the wrapper: give the commands with `:::` on the line, or run them directly",
        kind: "other",
      });
    return strongest(args.filter((a) => !/^::::?\+?$/.test(a)).map((a) => judgeShell(a, whole, depth + 1, reach)));
  }
  if (RECORDER.test(name)) return "recorder";
  if (EPIC_CLI.test(name)) return subcommand(epicSubcommandWord(args)) ? "command" : null;
  // A program held in a variable (`"$NODE" script`) is read as an interpreter.
  if (!INTERPRETER.test(name) && !program.includes("$")) return judgeOther(command, name, args, whole, depth);
  // 316: and as a shell (`$X run.sh`, `$X -c "$Y"`), at `SECONDARY` reach: what it would read is judged, but a
  // missing script or an empty input does not refuse, so `"$EDITOR" notes.md` and `exec "$@"` stay allowed.
  if (program.includes("$")) {
    const asShell = judgeShellRun(command, program, args, whole, depth, prefix, SECONDARY);
    if (asShell) return asShell;
  }

  const call = nodeCall(args, command);
  // 316: the real shells expand braces and globs in the script word (`node maestro-epi?.cjs`).
  const expanded = shellExpand(call.runs);
  call.runs = [...new Set([...call.runs, ...expanded.lists.flat()])];
  if (call.runs.some((r) => RECORDER.test(baseName(r)))) return "recorder";
  // 316: a script word the guard cannot expand, or one a wrapper supplies (`find -exec node {}`, `xargs node`).
  const evals = args.some((a) => /^(?:-e|-p|-pe|--eval|--print)(?:=|$)/.test(a));
  const supplied =
    call.runs.some((r) => placeholders.some((p) => r.includes(p))) ||
    (!call.runs.length && !evals && suppliers.some((s) => s !== "find"));
  const decodedRun = call.runs.find((r) => command.decodedWords?.includes(r));
  const unreadScript: Unread | null =
    (decodedRun === undefined ? null : decodedUnread(decodedRun)) ??
    expanded.unread ??
    writtenOnLine(call.runs) ??
    (supplied
      ? { why: `\`${suppliers[0]}\` supplies the script ${name} runs`, fix: FIX.wrapper, kind: "other" }
      : null);
  const inline = judgeProgram(call.code, whole, args.join(" ")) ?? judgeProgramShells(call.code, whole, depth);
  if (inline === "recorder") return inline;
  if (call.runs.some((r) => EPIC_CLI.test(baseName(r))) && subcommand(epicSubcommandWord(call.args))) return "command";
  if (inline) return inline;
  // 228: the script itself, and every preloaded module, are read now and judged like inline code.
  let found: ShellHit = null;
  for (const run of call.runs) {
    const hit = judgeScriptFile(run, false, depth, call.args.join(" "));
    if (hit === "recorder") return hit;
    found ??= hit;
  }
  return found ?? (unreadScript ? cannotRead(`the script ${name} runs`, unreadScript) : null);
}

/**
 * `316`: `eval`'s words, joined, are a shell text and are judged as one. A text a command substitution builds
 * (`eval "$(cat f)"`) is only known once it has run: unread.
 */
function judgeEval(command: ShellCommand, args: string[], whole: string, depth: number, reach: Reach): ShellHit {
  const hit = fedBy(command, () => judgeShell(args.join(" "), whole, depth + 1, reach));
  // `316`: a text built by a substitution, a variable or `$'...'` escapes (`eval "${X}"`) is not read.
  const unread = builtText("the text `eval` runs", command, args);
  return hit ?? (unread && refuses(unread.kind, reach) ? cannotRead(unread.what, unread) : null);
}

/** `316`: whether an `env` among `prefix` changes folder (`-C dir`, `-Cdir`, `--chdir=dir`). */
function envChdir(prefix: string[]): boolean {
  const at = prefix.findIndex((w) => baseName(w) === "env");
  return at !== -1 && prefix.slice(at + 1).some((w) => /^-[i0v]*C|^--chdir(?:=|$)/.test(w));
}

/**
 * `316`: the words `env -S '<text>'` runs: env splits the text into words of its own (`-S'bash run.sh'`,
 * `-iS 'bash run.sh'`, `--split-string=...`), read here as a shell reads a line, so the program after it is
 * found. Other options are kept as written.
 */
function envSplit(words: string[]): string[] {
  const at = words.findIndex((w) => baseName(w) === "env");
  if (at === -1 || at > programAt(words)) return words;
  const out = [...words];
  for (let j = at + 1, rounds = 0; j < out.length && rounds < 32; rounds++) {
    const word = out[j] as string;
    const split = /^(-[i0v]*)S(.*)$/s.exec(word) ?? /^()--split-string(?:=(.*))?$/s.exec(word);
    if (split) {
      const inline = split[2];
      const value = inline !== undefined && inline !== "" ? inline : (out[j + 1] ?? "");
      const parsed = shellCommands(value);
      const pieces = parsed.length === 1 ? parsed[0]!.words : value.split(/\s+/).filter(Boolean);
      const flags = split[1] && split[1] !== "-" ? [split[1]] : [];
      out.splice(j, inline !== undefined && inline !== "" ? 1 : 2, ...flags, ...pieces);
      continue;
    }
    if (ENV_VALUE.test(word)) j += 2;
    else if (/^-/.test(word) || /^[A-Za-z_]\w*=/.test(word)) j += 1;
    else break;
  }
  return out;
}

/**
 * `316`: the shell texts a program text hands a shell (`execSync("bash run.sh")`, `os.system('bash run.sh')`):
 * each string literal holding a line whose program is a shell, an interpreter or the recorder, judged like the
 * call's own line, at `SECONDARY` reach since the code may never run it.
 */
const STRING_LITERAL = /(["'`])((?:\\[\s\S]|(?!\1)[^\\])*?)\1/g;
function judgeProgramShells(code: string, whole: string, depth: number): ShellHit {
  if (depth > 4) return null;
  const hits: ShellHit[] = [];
  const texts = new Set<string>();
  for (const match of code.matchAll(STRING_LITERAL)) {
    const raw = match[2] as string;
    // Read as written and with the language's escapes decoded (`"\x62ash run.sh"`).
    for (const text of [raw, decodeLiteral(raw) ?? raw]) {
      if (!/\s/.test(text)) continue;
      const runs = shellCommands(text).some((c) => LATER_RUN(baseName(c.words[programAt(c.words)] ?? "")));
      if (runs) texts.add(text);
    }
  }
  const lists = argumentLists(code);
  // A list built at run time refuses on the line only; in a script file the literal texts are still judged.
  if ("unread" in lists && refuses(lists.unread.kind, LINE)) return cannotRead(lists.what, lists.unread);
  for (const text of [...texts, ...("unread" in lists ? [] : lists)]) {
    const hit = judgeShell(text, whole, depth + 1, SECONDARY);
    if (refusedForAll(hit)) return hit;
    hits.push(hit);
  }
  return strongest(hits);
}

/** `316`: a JS or Python string literal's text with its escapes decoded; null for one the guard does not decode. */
function decodeLiteral(text: string): string | null {
  if (!text.includes("\\")) return text;
  if (text.includes("\\N{")) return null;
  const simple: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v" };
  try {
    return text.replace(
      /\\(?:x([0-9a-fA-F]{2})|u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|([0-7]{1,3})|\r?\n|([\s\S]))/g,
      (_m, x?: string, braced?: string, u?: string, wide?: string, octal?: string, other?: string) => {
        const hex = x ?? braced ?? u ?? wide;
        if (hex !== undefined) return String.fromCodePoint(parseInt(hex, 16));
        if (octal !== undefined) return String.fromCodePoint(parseInt(octal, 8));
        if (other === undefined) return "";
        return simple[other] ?? other;
      }
    );
  } catch {
    return null;
  }
}

/**
 * `316`: the command lines a program text hands over as an argument list: a call whose first argument names a
 * shell or interpreter and whose second is a list (`execFileSync("bash", ["run.sh"])`, `spawn("/bin/bash",
 * [...])`), and a list whose first element names one (`subprocess.run(["bash", "run.sh"])`). Each becomes a
 * line of single-quoted words. A list with an element that is not a plain literal, or a call that hands such a
 * program a list it does not spell out (`spawn("bash", args)`), cannot be read.
 */
function argumentLists(code: string): string[] | { what: string; unread: Unread } {
  const lines: string[] = [];
  const unread = (program: string) => ({
    what: `the argument list handed to \`${program}\``,
    unread: { why: "it holds a word that is not a plain string literal", fix: FIX.argv, kind: "built" as const },
  });
  const quote = (w: string) => `'${w.replace(/'/g, `'\\''`)}'`;
  for (const match of code.matchAll(STRING_LITERAL)) {
    const program = decodeLiteral(match[2] as string);
    if (program === null || !LATER_RUN(baseName(program))) continue;
    const start = match.index ?? 0;
    const after = code.slice(start + match[0].length);
    if (/\[\s*$/.test(code.slice(0, start))) {
      // The program is a list's first element: read the rest of the list.
      const rest = listWords(after, true);
      if (rest === null) return unread(program);
      lines.push([program, ...rest].map(quote).join(" "));
    } else if (/\(\s*$/.test(code.slice(0, start)) && /^\s*,/.test(after)) {
      // The program is a call's first argument: its second must be a list spelled out, or an options object.
      const second = after.replace(/^\s*,\s*/, "");
      if (second.startsWith("{") || second.startsWith(")")) continue;
      const rest = second.startsWith("[") ? listWords(second.slice(1), false) : null;
      if (rest === null) return unread(program);
      lines.push([program, ...rest].map(quote).join(" "));
    }
  }
  return lines;
}

/** The literal words of a list read from just after its `[` (or after its first element, `afterFirst`); null when one is not a plain literal. */
function listWords(text: string, afterFirst: boolean): string[] | null {
  const words: string[] = [];
  let at = 0;
  const literal = new RegExp(STRING_LITERAL.source, "y");
  for (let first = !afterFirst; ; first = false) {
    at += /^\s*/.exec(text.slice(at))![0].length;
    if (text[at] === "]") return words;
    if (!first) {
      if (text[at] !== ",") return null;
      at += 1;
      at += /^\s*/.exec(text.slice(at))![0].length;
      if (text[at] === "]") return words;
    }
    literal.lastIndex = at;
    const match = literal.exec(text);
    if (!match) return null;
    const word = decodeLiteral(match[2] as string);
    // A template literal with a placeholder is built at run time.
    if (word === null || (match[1] === "`" && word.includes("${"))) return null;
    words.push(word);
    at += match[0].length;
  }
}

/** `316`: what `judgeLater` never reads past: programs that only read their words, or that `judgeCommand` already read in full. */
const READ_IN_FULL = (name: string): boolean =>
  READERS.has(name) ||
  CHECKERS.test(name) ||
  SHELL.test(name) ||
  INTERPRETER.test(name) ||
  OTHER_INTERPRETER.test(name) ||
  RECORDER.test(name) ||
  EPIC_CLI.test(name) ||
  /^(?:source|\.|eval|::::?\+?|[gmn]?awk)$/.test(name);
/** `316`: a later word that may start a run of its own behind a wrapper the guard does not know. */
const LATER_RUN = (name: string): boolean =>
  SHELL.test(name) ||
  INTERPRETER.test(name) ||
  OTHER_INTERPRETER.test(name) ||
  RECORDER.test(name) ||
  EPIC_CLI.test(name) ||
  name === "source" ||
  name === ".";

/**
 * `316`: a shell, interpreter, recorder or the epic CLI behind any wrapper (`ionice -c 3 bash run.sh`, `flock
 * 9 bash run.sh`, `doas bash run.sh`, `firejail bash run.sh`): every later word of a command whose program is
 * not a reader is judged as the start of a run, and every later word holding whitespace as shell text (`flock
 * /tmp/x -c 'bash run.sh'`, `--command=bash run.sh`); an option's `--name=` is read past. Judged at
 * `SECONDARY` reach: the wrapper may run it elsewhere or never, so a missing script and a shell with nothing
 * on its input do not refuse; a positive hit or a script that cannot be read does.
 */
function judgeLater(run: ShellRun, whole: string): ShellHit {
  const { command, at, name, depth } = run;
  if (READ_IN_FULL(name)) return null;
  const hits: ShellHit[] = [];
  for (let j = at + 1; j < command.words.length; j++) {
    const word = command.words[j] as string;
    // A reader or checker behind the wrapper takes the rest as its words (`doas grep bash`, `pnpm exec vitest
    // -t '<name>'`); `awk` reads its own program, judged by `judgeOther`.
    const base = baseName(word);
    if ((READERS.has(base) && base !== "find") || CHECKERS.test(base) || /^[gmn]?awk$/.test(base)) break;
    const value = /^--[\w-]+=/.test(word) ? word.slice(word.indexOf("=") + 1) : word;
    let hit: ShellHit = null;
    if (/\s/.test(value)) hit = judgeShell(value, whole, depth + 1, SECONDARY);
    else if (LATER_RUN(baseName(value))) {
      const words = [...command.words.slice(0, j), value, ...command.words.slice(j + 1)];
      const later = { command: { ...command, words }, at: j, program: value, name: baseName(value), depth };
      hit = judgeCommand({ ...later, args: words.slice(j + 1) }, whole, SECONDARY);
    }
    if (refusedForAll(hit)) return hit;
    hits.push(hit);
  }
  return strongest(hits);
}

/** Does this command line run the recording hook, a record writer, or a manager-only subcommand? */
function judgeShell(text: string, whole: string, depth = 0, reach: Reach = LINE): ShellHit {
  const outer = lineRunsFirst;
  const outerFed = lineFed;
  const outerWrites = lineWrites;
  const outerEnv = lineEnvFiles;
  lineRunsFirst ||= runsFirst(text);
  lineFed ||= feedsInput(text);
  const writes = writeTargets(text);
  if (writes.length) lineWrites = new Set([...outerWrites, ...writes]);
  const env = envFiles(text);
  if (env.length) lineEnvFiles = [...new Set([...outerEnv, ...env])];
  try {
    let found: ShellHit = null;
    for (const run of shellRuns(text, JUDGE_WALK, depth)) {
      const own = judgeCommand(run, whole, reach);
      const hit = refusedForAll(own) ? own : strongest([own, judgeLater(run, whole)]);
      if (refusedForAll(hit)) return hit;
      found ??= hit;
    }
    return found;
  } finally {
    lineRunsFirst = outer;
    lineFed = outerFed;
    lineWrites = outerWrites;
    lineEnvFiles = outerEnv;
  }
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
  return namesKey(input.command) ? "key" : writesRecord(input.command) ? "record" : null;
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
  scriptBase.keys = dirs.keys;
  scriptBase.approvals = dirs.approvals;
  scriptRefusal = null;
  readingFiles.length = 0;
  expansionCache.clear();
  braceCache.clear();
  // 237: the shortcut belongs to a Docker worker only. The runtime flag can only keep the text checks ON (a
  // host never gets the shortcut, whatever its folders look like); it never turns them off by itself.
  if (isContainerWorker() && (toolName === "REPL" || SHELL_TOOLS.has(toolName)) && containerProtections(dirs).holds)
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
  return judgeShellText(input.command, 0);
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

/**
 * A REPL snippet only lands when it starts a process: git named in a data string is not run.
 * `427`: a snippet the channel-only default-deny check admits (`confinedReplRefusal`) reports no stop. It
 * runs only plain code, writes through the file tools and runs literal read-only shell commands, and each
 * of those inner tool calls reaches the hooks by itself, so a git command in the text it writes is data
 * (rule 2: a write is judged by its target path). Any other snippet is judged as before. That allow-list
 * thus also decides when this gate stays quiet: a test pins that nothing it admits starts a process.
 */
function landingInRepl(code: string, into: Set<LandingStop>): void {
  if (!replStartsProcess(code)) return;
  if (confinedReplRefusal(code) === null) return;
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

/**
 * The landing check reads everything a shell given no `-c` may read: its here-documents and input files,
 * and the text words and here-documents piped into it (a script argument is not read). The commands
 * piped or substituted into any command but git are walked as shell text too: `echo $(git commit)`.
 */
const LANDING_WALK: ShellWalk = {
  shellInput: (command) => shellStdin(command, 0, false).texts,
  walkSources: (name) => name !== "git",
};

function landingShell(text: string, into: Set<LandingStop>): void {
  for (const { command, program, name, args } of shellRuns(text, LANDING_WALK)) {
    if (name === "git") gitLanding(args, into);
    else if (INTERPRETER.test(name) || program.includes("$"))
      landingInText(foldRepl(nodeCall(args, command).code, ""), into);
    else if (!READERS.has(name)) landingInText(inlineProgramText(command, args), into);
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
    landingShell(input.command, into);
  return [...into];
}

/**
 * `427`: the line the landing gate adds when it refuses a Code Mode snippet: how to save a file whose text
 * names a commit, and how to test real commits. It never suggests rewording the text. Empty for any other
 * tool, so a shell command's refusal is unchanged.
 */
export function landingRefusalNote(toolName: unknown): string {
  if (toolName !== "REPL") return "";
  return "To save a file whose text contains a git commit or merge command, call tools.Write or tools.Edit in a script that starts no process; to test real commits, put them in a test file and run it with the test command.";
}

const GUARD_REASONS: Record<ApprovalGuardHit, string> = {
  key: "the approval signing key is the recording hook's alone: no session reads or writes it",
  recorder:
    "no session, the manager included, runs the recording hook (`maestro-human-review-gate`) or calls the record writers itself: only the user's answer to the question records it. Reading the file is fine",
  record: "only the user's answer, or the epic's manager session, writes an approval record",
  command:
    "only the epic's manager session runs `maestro-epic.cjs approve`, `approval-escalate` or `send`; a worker asks with `approval-request`",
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

export function approvalGuardReason(hit: ApprovalGuardHit, note = "", refusal: ScriptRefusal | null = null): string {
  // 260: a script judged as text is named with the check that failed, not the generic manager-only line.
  const why =
    refusal && refusal.hit === hit
      ? `the script ${refusal.file} was refused: ${refusal.check}. The guard reads a script an interpreter runs and judges its text; \`maestro-epic.cjs approve\` and \`approval-escalate\` stay the epic manager's, and a worker asks with \`approval-request\``
      : GUARD_REASONS[hit];
  // 316: a script the guard cannot read is no rule against the agent: the refusal names the one step that
  // lets it go on without the user. Its `file` already says what it is (`the \`-c\` text of sh in the script ...`).
  if (refusal?.fix && refusal.hit === hit)
    return `Maestro approval guard: ${refusal.file} was refused: ${refusal.check}. To go on without the user: ${refusal.fix}.${note ? ` ${note}` : ""}`;
  return `Maestro approval guard: ${why}. Do not work around this.${note ? ` ${note}` : ""}`;
}
