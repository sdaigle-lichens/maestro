// `283`: the one user setting a Docker worker's launch carries from the host: the user-scope `statusLine`.
// The launcher passes it on in the launch-time `--settings`, so an edit takes effect at the next launch with
// no image rebuild. `fs`/`path` only, and nothing here throws: a status line never stops a launch.

import fs from "node:fs";
import path from "node:path";

/** Claude Code's `statusLine` object, kept as written: `type`, `command` and any other key. */
export type StatusLineSetting = Record<string, unknown> & { type: "command"; command: string };

export interface HostStatusLineInput {
  /** The host user's home: `<home>/.claude/settings.json` is the user-scope file. */
  home: string;
  /**
   * The main checkout. The worker's claude starts there, so its `.claude/settings.json` and
   * `.claude/settings.local.json` are the project settings the container gets (the launcher's filtered
   * copies only drop the hooks and the read block), never the task worktree's.
   */
  repoRoot: string;
  /** The task worktree, mounted at its own path like the repository, or null. */
  worktreePath?: string | null;
}

export interface HostStatusLine {
  /** The user's object to put in the launch-time settings, or null when none is carried. */
  statusLine: StatusLineSetting | null;
  /** One line for the launcher to print, or null. */
  notice: string | null;
}

const PROJECT_SETTINGS = [".claude/settings.json", ".claude/settings.local.json"];

type SettingsRead = { state: "read"; settings: Record<string, unknown> } | { state: "absent" | "unreadable" };

function readSettings(file: string): SettingsRead {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? { state: "read", settings: parsed as Record<string, unknown> }
      : { state: "unreadable" };
  } catch (err) {
    return { state: (err as NodeJS.ErrnoException).code === "ENOENT" ? "absent" : "unreadable" };
  }
}

function isStatusLine(value: unknown): value is StatusLineSetting {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const { type, command } = value as Record<string, unknown>;
  return type === "command" && typeof command === "string" && command.trim() !== "";
}

/**
 * The host user's `statusLine` for a Docker worker's launch-time settings. Those outrank the project's
 * files, so it is carried only when neither project file has a `statusLine` key (any value counts), and not
 * when one of them cannot be read: it might set one.
 */
export function hostStatusLine(input: HostStatusLineInput): HostStatusLine {
  const user = readSettings(path.join(input.home, ".claude", "settings.json"));
  const statusLine = user.state === "read" ? user.settings.statusLine : undefined;
  if (!isStatusLine(statusLine)) return { statusLine: null, notice: null };
  for (const rel of PROJECT_SETTINGS) {
    const project = readSettings(path.join(input.repoRoot, rel));
    if (project.state === "unreadable")
      return { statusLine: null, notice: `your status line is not shown in the container: cannot read ${rel}` };
    if (project.state === "read" && "statusLine" in project.settings) return { statusLine: null, notice: null };
  }
  const mounted = [input.repoRoot, ...(input.worktreePath ? [input.worktreePath] : [])];
  const missing = hostHomePathsIn(statusLine.command, input.home, mounted);
  return {
    statusLine,
    notice: missing.length
      ? `your status line command names ${missing.join(", ")}, under your home folder: not available in the container (the status line is still passed on)`
      : null,
  };
}

/** A path's first character after `<home>/`: none of these, so `${PWD/#$HOME/~}` or `s|$HOME/|~/|` is no path. */
const PATH_START = "[^\\s\"'`;|&<>(){}\\[\\]\\\\$*?~#%^,:/!@+=]";
/** An unquoted path: up to whitespace (an escaped space is kept), a quote, an operator or a `:`. */
const PATH_BODY = "(?:\\\\ |\\$\\{\\w+\\}|[^\\s\"'`;|&<>(){}\\\\:])*";
/** The rest of a path that is quoted as a whole, where spaces belong to it. */
const QUOTED_BODY = "[^\"'`;|&<>:\\n]*";

/**
 * The paths under the host's `home` that a shell command names, as written and without repeats: `~/x` at the
 * start of a word, `$HOME/x`, `${HOME}/x`, `"$HOME"/x` and `<home>/x`. An absolute path inside one of
 * `mounted` is left out: the container has it at the same place (`~` and `$HOME` are another folder there).
 */
export function hostHomePathsIn(command: string, home: string, mounted: readonly string[] = []): string[] {
  const root = home.replace(/\/+$/, "");
  const literal = root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const starts = [
    "(?<![^\\s\"'`=:;|&<>(])~",
    // Not after `/`, `#`, `%` or `^`: there it is the pattern of a substitution, not a path.
    '(?<![/#%^])\\$(?:HOME|\\{HOME\\})"?',
    ...(root ? [`(?<![\\w.~/}#%^-])${literal}`] : []),
  ];
  const found = new Set<string>();
  for (const m of command.matchAll(new RegExp(`(?:${starts.join("|")})/+${PATH_START}${PATH_BODY}`, "g"))) {
    let named = m[0];
    const before = command.slice(0, m.index);
    const quote = /["']$/.exec(before)?.[0];
    // A quoted word is one path, unless it is a whole command (`sh -c '~/x --short'`).
    if (quote && !/\s-\w*c\s+["']$/.test(before)) {
      const rest = command.slice(m.index + named.length);
      named += new RegExp(`^${QUOTED_BODY}(?=${quote})`).exec(rest)?.[0] ?? "";
    }
    named = named.replace(/"/g, "");
    if (root && named.startsWith(`${root}/`)) {
      const real = path.normalize(named.replace(/\\ /g, " "));
      if (mounted.some((dir) => real === dir || real.startsWith(`${dir}/`))) continue;
    }
    found.add(named);
  }
  return [...found];
}
