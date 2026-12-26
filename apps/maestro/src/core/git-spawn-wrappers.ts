// `408`: what a program that runs another program (`env`, `nice`, `timeout`, `xargs`, `find`, `flock`, ...) starts,
// read for the pinned-run git planner (protected-plugin.ts) in both its forms: the words of a shell string and an
// argument list. The planner hands it one command whose program is such a wrapper; it scans every later word, as
// the approval guard's `judgeLater` does behind a wrapper, and never models a wrapper's options (guard-design:
// a per-wrapper option table is a rejected approach):
//
// - every shell word found is judged as the same shell named directly: its `-c` script is read (through the
//   planner's own reader, `judge.text`), and a shell that is the last word or followed only by options is a
//   shell reading its script from stdin, refused;
// - every later word holding whitespace is text a program may run as a command (`watch '...'`, `script -c
//   '...'`, `flock f -c '...'`, `parallel '...'`, an option's `--name=...` value): read the same way. An
//   option with text attached to it (`-S'...'`, `-qc'...'`) cannot be split without a per-option table: refused;
// - `env -S` (`-S'...'` attached, `-iS`, `--split-string[=]`) is split into words and read with the words
//   after it as one command (`judge.command`);
// - an option of `env` (`-i`, `-u`, `-C`, ...) and an `exec` option group holding `c` empty or change the
//   environment, so before a shell or git they are refused: the pin only sets variables on the call. `sudo` and
//   `doas` are refused when what they run holds git. `env`'s refusal of `PATH=` and `GIT_*=` holds at every
//   `env` of a chain;
// - a setter (`eval`, `unset`, `.`, `printf -v`, ...) is refused when it is the program a wrapper runs, its
//   first word that is not an option, along a chain of wrappers (`command eval`, `time -p unset`);
// - `parallel` with nothing after it that can be a command (only options or numbers, or `:::` first) runs
//   commands from its input: refused;
// - a shell behind `docker`/`podman` `exec`/`run` (`compose` included) runs in a container and is left
//   alone, only when `exec` or `run` is the word right after `docker`/`podman` (or after their `compose`), and
//   never behind `find`, where those words can be folders;
// - `command -v <word>` and `command -V <word>`, exactly, only look a name up.
//
// A scan cannot tell `find . -name bash` or `xargs grep bash` from `env bash`: both are refused as a shell
// reading stdin, an accepted false refusal (guard-design row 44). Imports nothing but the shared shell names, so
// it rides every bundle the planner rides; the planner imports it, never the other way round.

import path from "node:path";

import { isShellProgram } from "./shell-names.js";

/** The programs (not shells) that run a later argument as a command. `flock` since `408`. */
export const WRAPPER_NAMES: readonly string[] = [
  ...["env", "xargs", "nice", "nohup", "timeout", "time", "stdbuf", "sudo", "doas", "command", "exec", "script"],
  ...["ionice", "taskset", "setsid", "chronic", "unbuffer", "find", "parallel", "watch", "flock"],
];
const WRAPPERS = new Set(WRAPPER_NAMES);
/** The wrappers that can run a shell builtin, so a setter they run acts in the shell itself. */
const BUILTIN_RUNNERS = new Set(["command", "exec", "time"]);

/** Builtins that set variables or run text as code: a pinned run refuses any shell string using one. */
export const SH_SETTERS: ReadonlySet<string> = new Set([
  "read",
  "readarray",
  "mapfile",
  "eval",
  "source",
  ".",
  "alias",
  "declare",
  "typeset",
  "local",
  "export",
  "readonly",
  "unset",
  "let",
  "set",
  "trap",
  "function",
  "builtin",
  "enable",
  "hash",
]);

/** One word as the planner read it: its literal text, and whether part of it is only known at run time. */
export interface WrapWord {
  text: string;
  dynamic: boolean;
}

/** The planner's reading of a text or a command: the git commands in it, or the planner's own refusal. */
export type WrapRead<R> = { git: string[][] } | { inner: R };

/** What a wrapper scan found: the git commands its shells and texts run, its own refusal, or the planner's. */
export type WrapResult<R> = { git: string[][] } | { why: string } | { inner: R };

export interface WrapJudges<T extends WrapWord, R> {
  /** A shell text: a `-c` script, or a word a program runs as a command. */
  text(text: string): WrapRead<R>;
  /** `env -S`'s text split into words, followed by the words after it, as one command. */
  command(text: string, after: readonly T[]): WrapRead<R>;
}

const GIT = /^git(?:\.exe|\.cmd)?$/i;
const SHELL_C = /^-[a-zA-Z]*c[a-zA-Z]*$/;
const nameOf = (w: WrapWord): string => path.basename(w.text);
const isOption = (w: WrapWord): boolean => w.text.startsWith("-");

/** The reason a setter is the program at `words[at]` (`eval`, `printf -v`), or null. */
export function setterAt(words: readonly WrapWord[], at: number): string | null {
  const w = words[at];
  if (!w || w.dynamic) return null;
  const name = nameOf(w);
  if (SH_SETTERS.has(name)) return `\`${name}\``;
  if (name === "printf" && words.slice(at + 1).some((x) => !x.dynamic && /^-[a-zA-Z]*v/.test(x.text)))
    return "`printf -v`";
  return null;
}

/** Is `name` a program (not a shell) that runs a later argument as a command? */
export function isWrapper(name: string): boolean {
  return WRAPPERS.has(name);
}

/**
 * `408`: what the command `words` (`words[0]` a wrapper, `isWrapper`) runs, read as the planner reads a shell
 * named directly. Returns the git commands every shell script and command text in it holds (the caller reads a
 * git word itself, with its own rules), a refusal of its own (`why`, to complete `a shell command with ...`),
 * or the planner's refusal of a text it read (`inner`).
 */
export function wrappedRuns<T extends WrapWord, R>(words: readonly T[], judge: WrapJudges<T, R>): WrapResult<R> {
  const git: string[][] = [];
  // `command -v <word>` / `command -V <word>` look a name up and start nothing.
  if (nameOf(words[0]!) === "command" && words.length === 3 && /^-[vV]$/.test(words[1]!.text)) return { git };
  // A setter as the program a builtin-running wrapper (`command`, `exec`, `time`) runs: its first word that is not
  // an option, followed along a chain of wrappers (`nice command eval`). Never any later word (`timeout 60 eslint
  // .`), and never behind another wrapper, whose first word can be a folder (`find . -exec ...`).
  // `chain`: the positions a program in the wrapper chain sits at (`command exec -c` runs the `exec` builtin).
  const chain = new Set<number>([0]);
  for (let k = 0; ;) {
    let m = k + 1;
    while (m < words.length && isOption(words[m]!)) m++;
    if (m >= words.length) break;
    const setter = BUILTIN_RUNNERS.has(nameOf(words[k]!)) ? setterAt(words, m) : null;
    if (setter) return { why: `${setter} behind \`${nameOf(words[k]!)}\`` };
    if (words[m]!.dynamic || !WRAPPERS.has(nameOf(words[m]!))) break;
    k = m;
    chain.add(m);
  }
  let drop: { at: number; what: string } | null = null; // an env or exec option that empties the environment
  let sudo: { at: number; what: string } | null = null;
  let behindFind = false;
  let gitSeen = false;
  const consumed = new Set<number>();
  const keep = (read: WrapRead<R>, what: string): WrapResult<R> | null => {
    if ("inner" in read) return read;
    if (read.git.length && drop)
      return { why: `\`${drop.what}\` before git (it may drop the git folder this run sets)` };
    if (read.git.length && sudo) return { why: `\`${sudo.what}\` running git (${what})` };
    git.push(...read.git);
    return null;
  };
  for (let j = 0; j < words.length; j++) {
    if (consumed.has(j)) continue;
    const w = words[j]!;
    if (j > 0 && /\s/.test(w.text)) {
      // Text a program may run as a command (`watch '...'`, `--command=...`); an option with text attached is unread.
      let text = w.text;
      if (/^--[\w-]+=/.test(text)) text = text.slice(text.indexOf("=") + 1);
      else if (text.startsWith("-"))
        return {
          why: `an option with a command attached (\`${text.split(/\s/)[0]} ...\`): give the command as its own word`,
        };
      const stop = keep(judge.text(text), "a command text");
      if (stop) return stop;
      continue;
    }
    const name = w.dynamic ? "" : nameOf(w);
    if (name === "find") behindFind = true;
    if (name === "sudo" || name === "doas") sudo ??= { at: j, what: name };
    // `exec` takes `-c` only as a program of the wrapper chain (`exec -c`, `command exec -c`), never as a word
    // another program reads (`kubectl exec -c ctr`). Its options are not modelled (`exec -a x -c`): any word holding
    // a `c` option group between it and the first git or shell counts. Once a group holding `a` is seen, the word
    // after it may be its value (`exec -a bash -c git status`), so where the program starts is unknown and every
    // later word counts, the shell's own `-c` included (`408`).
    if (name === "exec" && chain.has(j)) {
      let valued = false;
      for (let f = j + 1; f < words.length; f++) {
        const x = words[f]!;
        if (!valued && !x.dynamic && (GIT.test(nameOf(x)) || isShellProgram(nameOf(x)))) break;
        if (!x.dynamic && SHELL_C.test(x.text)) drop ??= { at: j, what: `exec ${x.text}` };
        if (!x.dynamic && /^-[a-zA-Z]*a[a-zA-Z]*$/.test(x.text)) valued = true;
      }
    }
    if (name === "env") {
      for (let f = j + 1; f < words.length; f++) {
        const t = words[f]!.text;
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) {
          if (/^(?:GIT_|PATH=)/i.test(t))
            return { why: `\`${t.split("=")[0]}=\` after \`env\` (it would change which git runs or where)` };
          continue;
        }
        if (t === "--" || !t.startsWith("-")) break;
        const long = /^--split-string(?:=([\s\S]*))?$/.exec(t);
        const short = long ? null : /^-([A-RT-Za-z0-9]*)S([\s\S]*)$/.exec(t);
        if (!long && !short) {
          drop ??= { at: j, what: `env ${t}` };
          continue;
        }
        if (short?.[1])
          return { why: `\`env ${t.split(/\s/)[0]}\` (an option that changes the environment, with \`-S\`)` };
        const attached = long ? long[1] : short![2];
        const textAt = attached ? f : f + 1;
        const text = attached || words[f + 1]?.text;
        if (text === undefined || (!attached && words[f + 1]!.dynamic))
          return { why: "`env -S` with no text it can read" };
        const stop = keep(judge.command(text, words.slice(textAt + 1)), "`env -S`");
        if (stop) return stop;
        return drop ? { why: `\`${drop.what}\` before \`env -S\`` } : { git };
      }
    }
    if (name === "parallel") {
      let f = j + 1;
      while (f < words.length && (isOption(words[f]!) || /^\d+$/.test(words[f]!.text))) f++;
      if (f >= words.length || /^::::?\+?$/.test(words[f]!.text))
        return { why: "`parallel` taking its commands from its input" };
    }
    if (j === 0 || w.dynamic) continue;
    if ((name === "docker" || name === "podman") && !behindFind) {
      // A shell after `docker exec`/`run` (or `docker compose exec`/`run`) runs in a container.
      const sub = words[j + 1]?.text === "compose" ? words[j + 2] : words[j + 1];
      if (sub && !sub.dynamic && (sub.text === "exec" || sub.text === "run")) break;
    }
    if (GIT.test(name)) {
      if (drop) return { why: `\`${drop.what}\` before git (it may drop the git folder this run sets)` };
      if (sudo) return { why: `\`${sudo.what}\` running git` };
      // The planner's git rule reads the first git's words. A program that runs several commands (`find -exec
      // ... \; -exec ...`, `watch` joining its words) may run a later git or shell: the scan goes on, every later
      // shell is read, and a second git refuses (`408`).
      if (gitSeen) return { why: `a second git behind \`${nameOf(words[0]!)}\`` };
      gitSeen = true;
      continue;
    }
    if (!isShellProgram(name)) continue;
    if (drop) return { why: `\`${drop.what}\` before \`${name}\` (it may drop the git folder this run sets)` };
    const c = words.findIndex((x, k) => k > j && !x.dynamic && SHELL_C.test(x.text));
    if (c < 0) {
      if (words.slice(j + 1).every(isOption)) return { why: `\`${name}\` reading its script from stdin` };
      continue; // a script file runs as the argument-list form does (pinned)
    }
    const at = words[c + 1]?.text === "--" ? c + 2 : c + 1;
    const script = words[at];
    if (!script || script.dynamic) return { why: `\`${name} -c\` with a script built at run time` };
    consumed.add(at);
    const stop = keep(judge.text(script.text), `\`${name} -c\``);
    if (stop) return stop;
  }
  return { git };
}
