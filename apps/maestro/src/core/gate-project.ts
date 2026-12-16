// Which project is a hook payload about? (`190`)
//
// A hook payload's `cwd` is wherever the session currently is: the checkout root, any folder below
// it (`apps/web/`, even one with its own `.claude/`), a task worktree, or a folder below that. A
// hook that builds `<cwd>/.claude/...` finds no session state from a subfolder. Every walk from a
// folder up to its project or checkout lives here. Two lookups sit on top of it, because a gate and
// a writer need different answers:
//
//   - Gates READ (`projectRootCandidates` + `locateSessions`): every ancestor of the payload's `cwd`
//     (and of `CLAUDE_PROJECT_DIR`, which covers a session that moved outside the project), plus the
//     main checkout of any linked worktree among them. Session state is looked up by session id in
//     each, so walking further up than needed costs nothing: another project holds no directory for
//     this session. All records are returned, and unreadable ones are reported.
//   - Writers pick ONE project (`maestroProjectDirs`): only Maestro projects, never looking above the
//     git checkout, so nothing is written into a project the session is not in.
//
// `fs`/`path` only, so it rides the `maestro-session` bundle.

import fs from "node:fs";
import path from "node:path";

import { readWorktreePointer, sessionPathsFor, sessionsRoot, SESSION_WORKTREE_NAME } from "./session-paths.js";
import { gitdirOf, realPathOrResolved } from "./runtime-helpers.js";
import { mainCheckoutRoot } from "./worktree.js";

function ancestorsOf(dir: string): string[] {
  const out: string[] = [];
  let cur = path.resolve(dir);
  for (;;) {
    out.push(cur);
    const parent = path.dirname(cur);
    if (parent === cur) return out;
    cur = parent;
  }
}

/**
 * Every directory that could be the project root for these starting folders, nearest first: each
 * folder and its ancestors (as given, then through symlinks), each followed by the main checkout
 * when it is a linked worktree. Blank and missing entries are skipped.
 */
export function projectRootCandidates(dirs: ReadonlyArray<string | null | undefined>): string[] {
  const out = new Set<string>();
  for (const dir of dirs) {
    if (typeof dir !== "string" || !dir) continue;
    for (const start of [path.resolve(dir), realPathOrResolved(dir)]) {
      for (const ancestor of ancestorsOf(start)) {
        out.add(ancestor);
        out.add(mainCheckoutRoot(ancestor));
      }
    }
  }
  return [...out];
}

/** Does any candidate hold a `.claude/maestro.json`? */
export function hasMaestroProject(candidates: readonly string[]): boolean {
  return candidates.some((c) => fs.existsSync(path.join(c, ".claude", "maestro.json")));
}

/** The nearest folder at or above `dir` that is a git checkout root (`.git` file or folder), or null. */
export function checkoutRootOf(dir: string): string | null {
  return ancestorsOf(dir).find((a) => fs.existsSync(path.join(a, ".git"))) ?? null;
}

/**
 * The project a folder belongs to, never looking above its git checkout: the nearest folder at or
 * above `dir` holding `.claude/maestro.json`, else the checkout root, else null.
 */
export function enclosingProjectRoot(dir: string): string | null {
  for (const ancestor of ancestorsOf(dir)) {
    if (fs.existsSync(path.join(ancestor, ".claude", "maestro.json"))) return ancestor;
    if (fs.existsSync(path.join(ancestor, ".git"))) return ancestor;
  }
  return null;
}

/**
 * What a gate may read as its project's `.claude/maestro.json`: `{ config }` (parsed, or `null` when the
 * trusted file is missing or unparseable, for each caller's own default), or `{ refused }` when the file
 * that would apply cannot be trusted. A gate given `refused` DENIES: reading nothing would turn it off.
 */
export type GateConfig = { config: Record<string, unknown> | null } | { refused: string };

/**
 * `289`: the config a gate trusts for project `root`.
 *
 * - Not in a git checkout at all: the project's own file (nothing else exists to read). Refused when `root`
 *   or a folder above it sits where a Maestro worktree of a real main sits (`<repo>-task-<N>` next to `<repo>`):
 *   a worktree whose worker moved its `.git` file away looks exactly like that.
 * - In a main checkout: the project's own file.
 * - In a Maestro worktree whose main is confirmed (`trustedMainCheckout`): main's file at the same place. The
 *   worktree's own copy is writable by the worker it gates, so it is never read. A main file that cannot say the
 *   approval keys (missing, unreadable, not a version-3 object, a non-boolean key) is refused
 *   (`confirmedWorktreeConfig`), never read as unset.
 * - In any other checkout (a worktree whose main cannot be confirmed, a re-initialised or forged `.git`):
 *   refused, never the checkout's own file.
 */
export function gateProjectConfig(root: string): GateConfig {
  try {
    return gateProjectConfigOf(canonicalPath(root));
  } catch (err) {
    if (err instanceof UncheckablePath)
      return { refused: `${err.path} cannot be checked (${err.code}), so no maestro.json is trusted.` };
    throw err;
  }
}

/**
 * A filesystem error other than "does not exist" while proving where a checkout is. Read as "no `.git` here" or "no
 * `commondir`", it would let a check pass; `gateProjectConfig` turns it into a refusal instead.
 */
class UncheckablePath extends Error {
  constructor(
    readonly path: string,
    readonly code: string
  ) {
    super(`${path} cannot be checked (${code})`);
  }
}

/**
 * `289`: `p`'s real path in the spelling the disk stores (`realpathSync.native`), so a `.CLAUDE` or `repo-TASK-1`
 * spelling of a folder on a case-insensitive volume is compared as the folder it is. Falls back to the resolved
 * path when `p` does not exist; the name comparisons below fold case anyway (`foldName`), for a container's mount of
 * such a volume, which does not canonicalise.
 */
function canonicalPath(p: string): string {
  try {
    return fs.realpathSync.native(path.resolve(p));
  } catch {
    return realPathOrResolved(p);
  }
}

/**
 * `289`: a file name as a case-insensitive, normalisation-insensitive volume compares it, folded further so a name it
 * could treat as `.claude` or `.git` always compares equal: compatibility forms (`NFKD`), combining marks removed, and
 * case folded both ways (`ſ` and the Kelvin sign become `s` and `k`). Folding too much only refuses more.
 */
function foldName(name: string): string {
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase().toLowerCase();
}

function gateProjectConfigOf(realRoot: string): GateConfig {
  const checkout = ancestorsOf(realRoot).find((a) => lstatOrNull(path.join(a, ".git")) !== null) ?? null;
  const main = checkout === null ? null : trustedMainCheckout(checkout);
  if (checkout !== null && main === null)
    return {
      refused: `the main checkout of ${checkout} cannot be confirmed (its .git does not lead back to a main checkout in Maestro's layout), so no maestro.json is trusted.`,
    };
  if (checkout !== null) {
    // A checkout proves where it is only when nothing above it is a worker-writable place it could have been built
    // in: a whole fake `<repo>` + `<repo>-task-N` pair made inside a worktree, or inside main's `.claude`, would
    // otherwise confirm itself.
    const enclosed = enclosedCheckoutRefusal(checkout);
    if (enclosed !== null) return { refused: enclosed };
    const rel = path.relative(checkout, realRoot);
    // Below `.claude` or `.git` sit folders a worker writes (main's `.claude/epics`, `maestro-tasks`, `channels`,
    // `maestro_sessions`, ... are bound read-write into a container worker): no project config is trusted there.
    if (hasStateSegment(rel))
      return {
        refused: `${realRoot} lies inside ${checkout}'s .claude or .git folder, where a worker can write, so no maestro.json there is trusted.`,
      };
    if (main !== checkout) return confirmedWorktreeConfig(main!, rel);
  }
  // Not a git checkout, or a main checkout: the project's own file, unless it lies inside a folder that sits where
  // a Maestro worktree of a real main sits (its `.git` moved away, or a nested `git init` below it).
  const posed = ancestorsOf(realRoot).find((a) => {
    const layoutMain = layoutMainOf(a);
    return layoutMain !== null && isOwnGitFolder(path.join(layoutMain, ".git"));
  });
  return posed === undefined
    ? ownProjectConfig(realRoot)
    : {
        refused: `${posed} sits where a Maestro worktree of ${layoutMainOf(posed)} sits, so its main checkout cannot be confirmed and no maestro.json is trusted.`,
      };
}

/**
 * Does a checkout-relative path pass through a `.claude` or `.git` folder? Compared folded (`foldName`): on a
 * case-insensitive volume `.CLAUDE` is main's `.claude`.
 */
function hasStateSegment(rel: string): boolean {
  return rel.split(path.sep).some((seg) => {
    const folded = foldName(seg);
    return folded === ".claude" || folded === ".git";
  });
}

/**
 * `289`: why a checkout cannot vouch for its own location, or null. Every folder above it is checked: one holding a
 * `.git` that is not a real folder (a linked worktree, or a link) is a worker's workspace, so a checkout built inside
 * it proves nothing; so is one that sits in Maestro's worktree layout next to a real main; and a checkout reached
 * through an enclosing checkout's `.claude` or `.git` folder lies where a worker writes. An enclosing ordinary
 * repository (a home folder under git, say) is allowed.
 */
function enclosedCheckoutRefusal(checkout: string): string | null {
  for (const above of ancestorsOf(path.dirname(checkout))) {
    const layoutMain = layoutMainOf(above);
    if (layoutMain !== null && isOwnGitFolder(path.join(layoutMain, ".git")))
      return `${checkout} lies inside ${above}, which sits where a Maestro worktree of ${layoutMain} sits, so it cannot vouch for its main checkout and no maestro.json is trusted.`;
    const git = lstatOrNull(path.join(above, ".git"));
    if (git === null) continue;
    if (!git.isDirectory())
      return `${checkout} lies inside ${above}, a linked worktree, so it cannot vouch for its main checkout and no maestro.json is trusted.`;
    if (hasStateSegment(path.relative(above, checkout)))
      return `${checkout} lies inside ${above}'s .claude or .git folder, where a worker can write, so no maestro.json is trusted.`;
  }
  return null;
}

/** `lstat`, or null when `p` does not exist; any other error throws `UncheckablePath` (fail closed). */
function lstatOrNull(p: string): fs.Stats | null {
  try {
    return fs.lstatSync(p);
  } catch (err) {
    if (isMissing(err)) return null;
    throw new UncheckablePath(p, (err as NodeJS.ErrnoException | null)?.code ?? "error");
  }
}

/** The approval keys a gate reads from main's file: each must be a boolean when present. */
const GATE_BOOLEAN_KEYS = ["approvals_in_manager", "manager_approval"] as const;

/**
 * `289`: main's `.claude/maestro.json` (at `dir`) for a confirmed worktree, or a refusal. A Maestro worktree's main
 * is a Maestro project, so a file that is missing, unreadable, not a version-3 object, or holds an approval key
 * that is not a boolean is refused: read as unset, each would resolve the route to `ask-here` and let the stop
 * through (the approval keys count only as `true` on version 3).
 */
function confirmedWorktreeConfig(main: string, rel: string): GateConfig {
  const file = path.join(main, rel, ".claude", "maestro.json");
  const refuse = (why: string): GateConfig => ({
    refused: `the main checkout's ${file} ${why}, so this worktree's approval settings cannot be read and the stop is refused.`,
  });
  const read = readOwnConfigText(main, rel);
  if ("missing" in read) return refuse("is missing");
  if ("bad" in read) return refuse(read.bad);
  const text = read.text;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return refuse("is not valid JSON");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return refuse("is not a JSON object");
  const cfg = parsed as Record<string, unknown>;
  if (cfg.version !== 3) return refuse("is not a version 3 Maestro config");
  const bad = GATE_BOOLEAN_KEYS.find((k) => cfg[k] !== undefined && typeof cfg[k] !== "boolean");
  if (bad !== undefined) return refuse(`holds a ${bad} that is not true or false`);
  return { config: cfg };
}

/**
 * A main checkout's or a non-git project's own `.claude/maestro.json` (`realRoot` is already a real path): parsed
 * as an object, else `config: null` (missing or malformed: no Maestro config there). A file or `.claude` folder
 * reached through a link is refused, as for a worktree's main: a link can lead to a file the worker writes.
 */
function ownProjectConfig(realRoot: string): GateConfig {
  const read = readOwnConfigText(realRoot, "");
  if ("bad" in read)
    return {
      refused: `${path.join(realRoot, ".claude", "maestro.json")} ${read.bad}, so no maestro.json is trusted.`,
    };
  if ("missing" in read) return { config: null };
  try {
    const parsed: unknown = JSON.parse(read.text);
    return {
      config:
        parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null,
    };
  } catch {
    return { config: null };
  }
}

/**
 * `289`: the text of `<base>/<rel>/.claude/maestro.json`, read only from the checkout's own files. Every folder from
 * `base` down to `.claude` must be a real folder (not a link), and the file a regular file with one link, opened with
 * `O_NOFOLLOW` and checked on the descriptor it is read from (so the check and the read are the same file).
 * `missing` when a folder or the file does not exist; `bad` (with the reason) for a link, a hard-linked or special
 * file, or a read error.
 */
function readOwnConfigText(base: string, rel: string): { text: string } | { missing: true } | { bad: string } {
  // `base` itself is checked too: a layout main (`<parent>/<repo>`) replaced by a link would lead anywhere.
  let dir = "";
  for (const seg of [base, ...rel.split(path.sep).filter((s) => s !== "" && s !== "."), ".claude"]) {
    dir = dir === "" ? seg : path.join(dir, seg);
    let st: fs.Stats;
    try {
      st = fs.lstatSync(dir);
    } catch (err) {
      if (isMissing(err)) return { missing: true };
      return { bad: `cannot be read (${dir} cannot be checked)` };
    }
    if (st.isSymbolicLink()) return { bad: `is reached through a link (${dir})` };
    if (!st.isDirectory()) return { missing: true };
  }
  const file = path.join(dir, "maestro.json");
  let fd: number;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === "ELOOP" || code === "EMLINK") return { bad: "is a link" };
    if (isMissing(err)) {
      // A dangling link is missing to `open` but still a link.
      try {
        if (fs.lstatSync(file).isSymbolicLink()) return { bad: "is a link" };
      } catch {
        // truly missing
      }
      return { missing: true };
    }
    return { bad: "cannot be read" };
  }
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return { bad: "is not a regular file" };
    if (st.nlink !== 1) return { bad: "is hard-linked to another file" };
    return { text: fs.readFileSync(fd, "utf8") };
  } catch {
    return { bad: "cannot be read" };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * `289`: `root` (a folder holding `.git`) when it is a main checkout, its main checkout when it is a Maestro
 * worktree, else null.
 *
 * Nothing inside a worktree is trusted to say where main is: the worker writes its `.git` file and can make any
 * folder it points to. Main comes from Maestro's fixed layout instead: a folder named `<repo>-task-<N>` or
 * `<repo>-freeform-<id>` has main at `<its parent>/<repo>`. That main counts only when its `.git` is a real
 * folder of its own (no `commondir`), its `worktrees/<name>` is a real folder (not a link), the worktree's `.git`
 * file names exactly that admin folder, and the admin folder's `commondir` leads back to main's `.git`.
 */
function trustedMainCheckout(root: string): string | null {
  const realRoot = canonicalPath(root);
  const st = lstatOrNull(path.join(realRoot, ".git"));
  if (st === null) return null;
  const main = layoutMainOf(realRoot);
  if (st.isDirectory()) {
    // A main checkout, unless it is a linked git folder or sits where a worktree of a real main sits.
    if (lstatOrNull(path.join(realRoot, ".git", "commondir")) !== null) return null;
    return main !== null && isOwnGitFolder(path.join(main, ".git")) ? null : realRoot;
  }
  if (!st.isFile() || main === null) return null;
  const common = path.join(main, ".git");
  if (!isOwnGitFolder(common)) return null;
  const named = gitdirOf(realRoot);
  if (named === null) return null;
  const admin = path.join(common, "worktrees", path.basename(named));
  try {
    if (!fs.lstatSync(admin).isDirectory()) return null;
    if (realPathOrResolved(named) !== realPathOrResolved(admin)) return null;
    const commondir = fs.readFileSync(path.join(admin, "commondir"), "utf8").trim();
    if (!commondir || realPathOrResolved(path.resolve(admin, commondir)) !== realPathOrResolved(common)) return null;
  } catch {
    return null;
  }
  return main;
}

/**
 * `<parent>/<repo>` for a folder named `<repo>-task-<N>` or `<repo>-freeform-<id>` (Maestro's layout), else null.
 * Matched on the folded name (`foldName`): a `repo-TASK-1` spelling is the same folder on a case-insensitive volume,
 * and a match only ever adds a refusal or a check against main's own `.git`.
 */
function layoutMainOf(realRoot: string): string | null {
  // `iu`: Unicode case folding, so `TASK`, `taſk` and a Kelvin-sign `K` match too; `<repo>` keeps its spelling.
  const m = /^(.+)-(?:task-\d+|freeform-[a-z0-9]{1,8})$/iu.exec(path.basename(realRoot).normalize("NFC"));
  return m ? path.join(path.dirname(realRoot), m[1]!) : null;
}

/**
 * A real `.git` folder (not a link) that is its own common folder (no `commondir`). A filesystem error other than
 * "missing" throws `UncheckablePath`: read as false it would skip a refusal.
 */
function isOwnGitFolder(gitDir: string): boolean {
  const st = lstatOrNull(gitDir);
  return st !== null && st.isDirectory() && lstatOrNull(path.join(gitDir, "commondir")) === null;
}

/** Is `<claudeDir>/maestro.json` a file? */
export function hasMaestroConfig(claudeDir: string): boolean {
  try {
    return fs.statSync(path.join(claudeDir, "maestro.json")).isFile();
  } catch {
    return false;
  }
}

/**
 * The Maestro projects a hook may write into for this payload, preferred first: the one enclosing
 * `cwd`, its main checkout when it is a linked worktree, and `projectDirEnv` (`CLAUDE_PROJECT_DIR`).
 */
export function maestroProjectDirs(cwd: string, projectDirEnv?: string): string[] {
  const above = cwd ? enclosingProjectRoot(cwd) : null;
  const maestroAbove = above && hasMaestroConfig(path.join(above, ".claude")) ? above : null;
  return [maestroAbove, maestroAbove ? mainCheckoutRoot(maestroAbove) : null, projectDirEnv || null].filter(
    (dir): dir is string => dir !== null && hasMaestroConfig(path.join(dir, ".claude"))
  );
}

/**
 * The ONE Maestro project a writing hook acts on (`202`): the first of `maestroProjectDirs`, or null
 * when none holds a `.claude/maestro.json`. A hook that builds `<cwd>/.claude/...` finds nothing from
 * a subfolder; every hook that writes session state resolves its root through here instead.
 */
export function hookProjectDir(cwd: string, projectDirEnv?: string): string | null {
  return maestroProjectDirs(cwd, projectDirEnv)[0] ?? null;
}

/** One `session.json` found for a session, and the checkout whose `.claude/` holds it. */
export interface LocatedSession {
  root: string;
  statePath: string;
  state: Record<string, unknown>;
}

export interface SessionLookup {
  sessions: LocatedSession[];
  /** Files that exist but cannot be read as session state, and worktree pointers that lead nowhere. */
  unreadable: string[];
}

function isMissing(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}

/**
 * Every distinct `session.json` session `sessionId` has under the candidates, following worktree
 * pointers. "No file" and "a file that cannot be read" are different answers: the second is listed
 * in `unreadable`, so a gate can tell "not in a run" from "cannot tell".
 */
export function locateSessions(candidates: readonly string[], sessionId: unknown): SessionLookup {
  const sessions: LocatedSession[] = [];
  const unreadable: string[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const claudeDir = path.join(candidate, ".claude");
    const paths = sessionPathsFor(claudeDir, sessionId);
    if (!paths) continue;
    const pointer = path.join(sessionsRoot(claudeDir), paths.id, SESSION_WORKTREE_NAME);
    if (fs.existsSync(pointer) && !readWorktreePointer(claudeDir, paths.id)) unreadable.push(pointer);

    // Deduplicated by real path, reported as reached: the meeting-directory check must still see a
    // symlinked session directory.
    const statePath = paths.state;
    const real = realPathOrResolved(statePath);
    if (seen.has(real)) continue;
    seen.add(real);
    let state: unknown;
    try {
      state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch (err) {
      if (!isMissing(err)) unreadable.push(statePath);
      continue;
    }
    if (!state || typeof state !== "object" || Array.isArray(state)) {
      unreadable.push(statePath);
      continue;
    }
    // <root>/.claude/maestro_sessions/<id>/session.json
    const root = path.resolve(statePath, "../../../..");
    sessions.push({ root, statePath, state: state as Record<string, unknown> });
  }
  return { sessions, unreadable };
}
