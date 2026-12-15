// `284`: which of a Docker branch's changed files the project's worktree teardown could run on the host. The merge then
// needs the user's answer, like any other host-run file (`288`).
//
// The command is text, not a shell run, so every way to spell a path is read here: relative, through `{path}`,
// `$MAESTRO_WORKTREE_PATH` or `$PWD`, absolute, quoted, behind another variable or a glob. A path with a slash that
// cannot be resolved matches every file it MIGHT be: a needless question is cheap, a miss runs the branch's code
// unasked. A bare variable or glob matches nothing (`if (unknownOnly(word)) return []`), so
// `echo $MAESTRO_TASK_BRANCH` does not ask. A path that is only the worktree itself (`{path}` as an argument) names
// no file.

import path from "node:path";
import { shellCommands } from "./shell-commands.js";

/** Files a task runner or a shell reads its commands from, wherever they sit. Broad on purpose: a miss is silent. */
const RUNNER_FILES: readonly RegExp[] = [
  /(?:^|\/)\.?justfile$/i,
  /\.just$/i,
  /(?:^|\/)(?:GNU)?makefile$/i,
  /\.mk$/i,
  /(?:^|\/)taskfile(?:\.dist)?\.ya?ml$/i,
  /(?:^|\/)package\.json$/,
  /(?:^|\/)(?:docker-)?compose(?:[._-][^/]*)?\.ya?ml$/i,
  /\.(?:sh|bash|zsh)$/i,
  /(?:^|\/)(?:scripts|bin)\//,
];

/** Absolute folders the command may spell out. */
export interface TeardownPlaces {
  /** The project folder, where the command runs. */
  root?: string;
  /** The git top level the changed paths are relative to. */
  top?: string;
  /** The task's worktree: its top level holds the same files. */
  worktree?: string | null;
}

// Stand-ins put into the text before it is split into words, from Unicode's private range.
const WORKTREE = "\uE001";
const ROOT = "\uE002";
const UNKNOWN = "\uE003";
const SPLIT = /[\s;|&()<>=`{}[\]]+/;
const SPLIT_QUOTES = /[\s;|&()<>=`{}[\]"'\\]+/;
/** The command may change folder, so a relative path does not have to start at the project folder. */
const CHANGES_FOLDER =
  /\b(?:cd|pushd|chdir)\b|(?:^|[\s"'])-C|--(?:cwd|dir|directory|prefix|workdir|working-directory|project-directory)\b/;

/**
 * The paths among `changed` (relative to the git top level) that the teardown `command` could run or read its
 * steps from: task-runner files, shell scripts, anything under `scripts/` or `bin/`, and every file or folder the
 * command names. A file reached only through one of those and kept elsewhere is NOT found.
 */
export function teardownRunFiles(
  command: string,
  changed: readonly string[],
  prefix = "",
  places: TeardownPlaces = {}
): string[] {
  const named = namedPaths(command, prefix.replace(/\/+$/, ""), places);
  return changed.filter((rel) => RUNNER_FILES.some((re) => re.test(rel)) || named.some((re) => re.test(rel)));
}

function namedPaths(command: string, prefix: string, places: TeardownPlaces): RegExp[] {
  const moves = CHANGES_FOLDER.test(command);
  const folders = [
    { abs: places.worktree, rel: "" },
    { abs: places.root, rel: prefix },
    { abs: places.top, rel: "" },
  ].filter((f): f is { abs: string; rel: string } => Boolean(f.abs) && f.abs !== "/");

  /** `rest` read from the folder `base`; one that leaves the repository is read as an absolute path. */
  const from = (base: string, abs: string | null | undefined, rest: string): RegExp[] => {
    const joined = path.posix.join(base, rest);
    return /^\.\.(?:\/|$)/.test(joined)
      ? absolute(path.posix.join(abs ?? "/", rest))
      : [pattern(joined, false)].filter((re) => re !== null);
  };
  /** `rest` at any depth. */
  const anywhere = (rest: string): RegExp[] => [pattern(rest, true)].filter((re) => re !== null);

  const absolute = (word: string): RegExp[] => {
    const full = path.posix.normalize(word);
    const inside = folders.filter((f) => full === f.abs || full.startsWith(`${f.abs}/`));
    if (inside.length) return inside.flatMap((f) => from(f.rel, f.abs, full.slice(f.abs.length)));
    // Another spelling of the same folder (a link), or the end of `$(…)/ops/x`: the whole path at any depth, and
    // each end of it that is specific enough.
    const parts = full.split("/").filter(Boolean);
    const ends = parts
      .map((_, i) => parts.slice(i))
      .filter((end) => (end.length > 1 || /\./.test(end[0] ?? "")) && !end.some(unknownOnly));
    return [
      ...anywhere(full),
      ...ends.flatMap((end) => [...from("", null, end.join("/")), ...from(prefix, null, end.join("/"))]),
    ];
  };

  const read = (raw: string): RegExp[] => {
    let word = raw;
    if (word.startsWith("--")) return [];
    if (word.startsWith("-")) {
      // A value written onto its flag: `-f{path}/x.yml`.
      word = word.slice(2);
      if (!pathLike(word)) return [];
    }
    for (const [mark, base, abs] of [
      [WORKTREE, "", places.worktree],
      [ROOT, prefix, places.root],
    ] as const) {
      const at = word.lastIndexOf(mark);
      if (at === -1) continue;
      const rest = word.slice(at + 1);
      if (rest.startsWith("/")) return parentAfterUnknown(rest) ?? from(base, abs, rest);
      return rest.startsWith(UNKNOWN) ? read(rest) : [];
    }
    const climbed = parentAfterUnknown(word);
    if (climbed) return climbed;
    if (/^[/~]/.test(word)) return absolute(word.replace(/^~[^/]*/, "/"));
    if (word.startsWith(UNKNOWN) && word.includes("/")) {
      const rest = word.slice(word.indexOf("/") + 1);
      return rest.replace(/[/.]/g, "") ? anywhere(rest) : [];
    }
    if (unknownOnly(word)) return [];
    const found = from(prefix, places.root, word);
    if (moves) found.push(...from("", places.top, word), ...(pathLike(word) ? anywhere(word) : []));
    // `python -m ops.teardown`
    if (/^\w+(?:\.\w+)+$/.test(word)) {
      const module = word.split(".").join("/");
      found.push(...from(prefix, null, module), ...(moves ? anywhere(module) : []));
    }
    return found;
  };

  /** A `..` after an unknown part cannot be resolved: only what follows the last `..` is certain. */
  const parentAfterUnknown = (word: string): RegExp[] | null => {
    if (!word.includes(UNKNOWN) || !/(?:^|\/)\.\.(?:\/|$)/.test(word)) return null;
    return anywhere(word.slice(word.lastIndexOf("..") + 2));
  };

  return [...new Set(wordsOf(command, moves))].flatMap(read);
}

const pathLike = (word: string): boolean => /[/.\uE001-\uE003]/.test(word);
const unknownOnly = (part: string): boolean => part.replace(/[\uE003.]/g, "") === "";

/**
 * The words of the command, read three ways because a quote may end a word, sit inside one, or hold another
 * program: as the shell reads them, with the quotes taken out, and with every quote as a break.
 */
function wordsOf(command: string, moves: boolean): string[] {
  const joined = command.replace(/\\\r?\n/g, "");
  const marked = joined
    .replace(/\{path\}|\$MAESTRO_WORKTREE_PATH(?!\w)|\$\{MAESTRO_WORKTREE_PATH\}/g, WORKTREE)
    .replace(/\$PWD(?!\w)|\$\{PWD\}/g, moves ? UNKNOWN : ROOT)
    .replace(/\$\{[^}]*\}|\$\w+|\$[@*#?!-]/g, UNKNOWN)
    .replace(/\{[^{}\s]*(?:,|\.\.)[^{}\s]*\}|\[[^\][\s/"']*\]|[*?]+/g, UNKNOWN);
  // A path inside `${X:-ops/x}`.
  const defaults = [...joined.matchAll(/\$\{\w+([^}]+)\}/g)].flatMap((m) => (m[1] ?? "").split(/[\s:=?+"'-]+/));
  const words = [
    ...shellWords(marked, 3),
    ...marked.replace(/["'\\]/g, "").split(SPLIT),
    ...marked.split(SPLIT_QUOTES),
    ...defaults,
  ];
  const parts = words.flatMap((w) => w.split(/[:,=]/)).filter(pathLike);
  return [...words, ...parts].filter(Boolean);
}

/** The words as the shell reads them; one that holds spaces may be a program (`sh -c '…'`), so it is read again. */
function shellWords(text: string, depth: number): string[] {
  return shellCommands(text)
    .flatMap((c) => [...c.words, ...c.inputs, ...c.heredocs])
    .flatMap((w) => {
      const word = w.replace(/\$/g, UNKNOWN);
      return depth > 0 && /\s/.test(word) ? [word, ...shellWords(word, depth - 1)] : [word];
    });
}

/**
 * Matches the path itself, what is below it, the same name with an extension, and a changed entry ABOVE it (a folder
 * turned into a link, a submodule). `null` for the folder itself.
 */
function pattern(rel: string, atAnyDepth: boolean): RegExp | null {
  const parts = path.posix
    .normalize(rel)
    .split("/")
    .filter((p) => p && p !== "." && p !== "..");
  if (!parts.length) return null;
  const firstUnknown = parts.findIndex((p) => p.includes(UNKNOWN));
  const source = parts.reduceRight((below, part, i) => {
    const text = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\uE003+/g, ".*");
    if (!below) return `${text}(?:$|[/.])`;
    return firstUnknown !== -1 && firstUnknown <= i ? `${text}/${below}` : `${text}(?:$|/${below})`;
  }, "");
  // Ignoring case: on macOS another spelling opens the same file.
  return new RegExp(`${atAnyDepth ? "(?:^|/)" : "^"}${source}`, "i");
}
