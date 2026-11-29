// `194`: what the approval guard hook stops. The approval records and the signing key live outside
// the repository; this judges one tool call that would touch them. It is a permission-level guard on
// the host (it reads the call, it does not confine the process), not the isolation a container gives.
//
// `fs`/`path` only, so the bundle runs under bare node and carries no `node:sqlite`.

import fs from "node:fs";
import path from "node:path";

import { shellCommands, type ShellCommand } from "./shell-commands.js";

/**
 * `key` and `recorder`: refused for every session, the manager included (it must never answer for
 * the user). `record` and `command`: refused unless the session is a manager.
 */
export type ApprovalGuardHit = "key" | "recorder" | "record" | "command";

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

type ShellHit = "recorder" | "command" | null;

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

function isInside(target: string, dir: string): boolean {
  const rel = path.relative(dir, target);
  return rel === "" || (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel));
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
    } else if (!arg.startsWith("-") && arg !== "run") script = arg;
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
  return /maestro-epic/.test(code) && /\b(?:approve|approval-escalate)\b/.test(`${code} ${args}`) ? "command" : null;
}

/**
 * Any other language or runner: its inline program (an argument that is text rather than one plain
 * word, wherever the flag or position) and the program fed to it. The shell inside it is not parsed.
 */
function judgeOther(command: ShellCommand, name: string, args: string[], whole: string): ShellHit {
  const isText = (word: string) => /[\s(]/.test(word);
  const first = command.words.findIndex(isText);
  const before = first === -1 ? command.words : command.words.slice(0, first);
  if (READERS.has(name) || before.some((w) => CHECKERS.test(baseName(w)))) return null;
  const sources = [...command.piped, ...command.substituted];
  const code = [
    ...args.filter(isText),
    ...command.heredocs,
    ...sources.flatMap((p) => [...p.words.filter(isText), ...p.heredocs]),
  ].join("\n");
  // `awk` runs another program only through `system()` or a pipe; without them it reads.
  if (/^[gmn]?awk$/.test(name) && !/\bsystem\s*\(|\|/.test(code)) return null;
  return judgeProgram(code, whole);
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
    if (script !== undefined) return RECORDER.test(baseName(script)) ? "recorder" : null;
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
  return call.runs.some((r) => EPIC_CLI.test(baseName(r))) && subcommand(call.args[0]) ? "command" : inline;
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

/** Judge one tool call; null when it touches neither the records nor the key. */
export function approvalGuardHit(
  toolName: unknown,
  toolInput: unknown,
  cwd: string,
  dirs: ApprovalGuardDirs
): ApprovalGuardHit | null {
  const input = (toolInput ?? {}) as { file_path?: unknown; notebook_path?: unknown; command?: unknown };
  if (typeof toolName !== "string") return null;
  if (FILE_TOOLS.has(toolName)) {
    const file = typeof input.file_path === "string" ? input.file_path : input.notebook_path;
    if (typeof file !== "string" || !file) return null;
    const target = realTarget(file, cwd, dirs.home);
    const within = (dir: string) => isInside(target, realTarget(dir, cwd, dirs.home));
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

const GUARD_REASONS: Record<ApprovalGuardHit, string> = {
  key: "the approval signing key is the recording hook's alone: no session reads or writes it",
  recorder:
    "no session, the manager included, runs the recording hook (`maestro-human-review-gate`) or calls the record writers itself: only the user's answer to the question records it. Reading the file is fine",
  record: "only the user's answer, or the epic's manager session, writes an approval record",
  command:
    "only the epic's manager session runs `maestro-epic.cjs approve` or `approval-escalate`; a worker asks with `approval-request`",
};

export function approvalGuardReason(hit: ApprovalGuardHit): string {
  return `Maestro approval guard: ${GUARD_REASONS[hit]}. Do not work around this.`;
}
