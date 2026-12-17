// What a task worktree holds that git does not (`163`).
//
// A worktree is a fresh checkout: only tracked files travel into it. Two gaps follow, and this module
// owns both, project-agnostically (it names no package manager, test runner, language or file type):
//
//   1. Ignored files that exist ONLY in the worktree (a fixture a `.gitignore` rule keeps out of the
//      commit) pass every step there and are lost with the worktree. `ignoredOnlyInWorktree` lists
//      them so `merge` can stop and the user can commit, delete or waive them.
//   2. Git-excluded `.claude` directories that live below the repo root in the main checkout
//      (`apps/web/.claude`) do not exist in a new worktree. `provisionExcludedDirs` COPIES them in.
//
// The git runner is INJECTED as `(cwd, args) => { ok, out }`: a core module on the app's preview
// path may not import `child_process`, so the caller (the `maestro-task-status.cjs` CLI) owns the
// spawn. `fs`/`path` only, so it rides in the maestro-session bundle (no `node:sqlite`).

import fs from "node:fs";
import path from "node:path";

/** The injected git runner: run `git <args>` in `cwd`; `out` is its stdout. */
export type GitRunner = (cwd: string, args: string[]) => { ok: boolean; out: string };

/** Maestro's own per-session bookkeeping, never user content: never listed as "would be lost". */
const BOOKKEEPING = [".claude/maestro_sessions", ".claude/channels", ".claude/maestro.json"];

/**
 * `331`: operating-system junk files (Finder's `.DS_Store`, Windows Explorer's `Thumbs.db` and `desktop.ini`),
 * which the OS writes into any folder and nothing in a project depends on. A FILE entry with exactly one of these
 * names (its last path component, case as written) is never listed as "would be lost". A wholly ignored folder
 * (`dir/`) is still listed whatever it holds.
 */
export const OS_JUNK_FILES: readonly string[] = [".DS_Store", "Thumbs.db", "desktop.ini"];

const isOsJunk = (rel: string): boolean => !rel.endsWith("/") && OS_JUNK_FILES.includes(rel.split("/").pop() ?? "");

const isBookkeeping = (rel: string): boolean =>
  BOOKKEEPING.some((b) => rel === b || rel === `${b}/` || rel.startsWith(`${b}/`));

/** Ignored paths under `cwd`, wholly ignored directories collapsed to one `dir/` entry. */
function ignoredPaths(git: GitRunner, cwd: string): string[] {
  const r = git(cwd, ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"]);
  if (!r.ok) return [];
  return r.out.split("\0").filter((p) => p !== "");
}

/**
 * Ignored paths present in the worktree and ABSENT from the main checkout, wholly ignored
 * directories collapsed to one entry. An entry present in both checkouts is environment (installed
 * or generated state the worktree shares the shape of), not something the commit would lose.
 */
export function ignoredOnlyInWorktree(git: GitRunner, mainRoot: string, wtPath: string): string[] {
  const out: string[] = [];
  for (const rel of ignoredPaths(git, wtPath)) {
    if (isBookkeeping(rel)) continue;
    if (isOsJunk(rel)) continue;
    // 231: a dependency folder (node_modules at any depth) is environment, not something a commit would lose.
    if (rel.split("/").includes("node_modules")) continue;
    if (fs.existsSync(path.join(mainRoot, rel))) continue;
    out.push(rel);
  }
  return out;
}

/**
 * The first `limit` of `items`, then how many were left out. `inline` joins them with ", " and ends
 * ", and K more"; `lines` puts each on its own "  "-indented line and ends "  ... and K more".
 * Nothing is appended when the list fits.
 */
function shortenList(items: string[], limit: number, style: "inline" | "lines"): string {
  const rest = items.length - limit;
  if (style === "inline") {
    const shown = items.slice(0, limit).join(", ");
    return rest > 0 ? `${shown}, and ${rest} more` : shown;
  }
  const shown = items.slice(0, limit).map((p) => `  ${p}`);
  if (rest > 0) shown.push(`  ... and ${rest} more`);
  return shown.join("\n");
}

/** The notice for a non-empty `list`: what is at risk and the three ways out. Empty for none. */
export function formatIgnoredNotice(list: string[], wtPath: string): string {
  if (list.length === 0) return "";
  const shown = shortenList(list, 20, "lines");
  return (
    `Maestro tasks: ${list.length} ignored path(s) exist ONLY in the worktree ${wtPath}. Git ignores them, so the ` +
    `commit does not carry them: whatever depended on them passed here but will not on the merged branch, and they ` +
    `are deleted with the worktree.\n${shown}\n` +
    "Pick one for each:\n" +
    "  1. commit them: `git add -f <path>` in the worktree, then commit (the user approves the commit);\n" +
    "  2. delete them if nothing needs them;\n" +
    "  3. waive the check with `merge <task> --accept-ignored` if losing them is intended.\n"
  );
}

// `310`: `worker-worktree` runs outside the sandbox (a plugin exclusion), on a worktree a worker may
// already have changed. Every write, removal or re-pointing it makes inside the worktree goes through
// these helpers, which refuse a symlink at the path or at any folder between the worktree and it, so
// nothing is written through a link to a place outside the worktree, also a link swapped in after the
// check (the race note above `procFd` says how, and where that is narrowed, not closed). A refusal names the link; the
// caller reports the worktree NOT ready. A link at the path that is only REPLACED (re-pointed, never
// written through) is not refused: removing a link changes nothing at its target.

/** A write the prepare step refused because a symlink sits at `link` (the path or a folder above it). */
export class WorktreeLinkRefusal extends Error {
  readonly link: string;
  constructor(link: string, what = "a symlink") {
    super(`${link} is ${what}, so nothing was written through it`);
    this.name = "WorktreeLinkRefusal";
    this.link = link;
  }
}

/** Is `err` a `WorktreeLinkRefusal`? By name, so it holds across bundle copies. */
export function isLinkRefusal(err: unknown): err is WorktreeLinkRefusal {
  return !!err && typeof err === "object" && (err as Error).name === "WorktreeLinkRefusal";
}

/**
 * The first symlink at or above `target`, strictly below `root` (the worktree), or null when there is
 * none. A `target` outside `root` is returned as is: nothing outside the worktree is written. The walk
 * stops at the first missing component (everything below it does not exist yet).
 */
export function linkOnTheWay(root: string, target: string): string | null {
  const rel = path.relative(root, target);
  if (rel === "") return null;
  if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return target;
  let cur = root;
  for (const part of rel.split(path.sep)) {
    cur = path.join(cur, part);
    let st: fs.Stats;
    try {
      st = fs.lstatSync(cur);
    } catch {
      return null;
    }
    if (st.isSymbolicLink()) return cur;
  }
  return null;
}

function refuseLinkOnTheWay(root: string, target: string): void {
  const link = linkOnTheWay(root, target);
  if (link) throw new WorktreeLinkRefusal(link);
}

// The parent-folder race. A check of each folder, then an act by path, leaves a window: a live worker can
// rename `<wt>/.claude` and put a link there between the two, and O_NOFOLLOW guards only the last
// component. So every act below runs inside `inFolder`: the folder is opened (no-follow) as a file
// descriptor, the descriptor is confirmed to be that folder inside the worktree, and the act then names
// its entry through `/proc/self/fd/<fd>/<name>`, which the kernel resolves through the open folder, never
// through the path again. A file is opened the same way, confirmed (`confirmFd`, a single link, a regular
// file), and only then truncated, written or read. A folder copy (`copyTreeNoFollow`) and a removal
// (`removeNoFollow`) go one entry at a time through the same confirmed folders, never by a recursive
// call that walks by path. The worktree folder itself is never resolved (`rootReal`), so a swap of it is
// caught too; only the folders ABOVE the worktree are trusted. Without `/proc/self/fd` (macOS) the confirmation
// compares the descriptor with a fresh no-follow walk, but the act still goes by path: there the race is
// narrowed, not closed (an accepted limit, recorded in guard-design).

/** `/proc/self/fd` resolves through an open descriptor (Linux); computed once. */
let procFdCache: boolean | undefined;
function procFd(): boolean {
  if (procFdCache === undefined) {
    try {
      procFdCache = process.platform === "linux" && fs.statSync("/proc/self/fd").isDirectory();
    } catch {
      procFdCache = false;
    }
  }
  return procFdCache;
}

/**
 * The worktree's expected real path: its parent's real path plus its own name. The worktree folder itself
 * is never resolved, so a worktree folder swapped for a link fails the descriptor check instead of
 * becoming the expected path.
 */
function rootReal(root: string): string {
  return path.join(fs.realpathSync(path.dirname(root)), path.basename(root));
}

/** Test seam: called inside `inFolder` after the folder is confirmed and before the act. */
let afterFolderCheck: ((dir: string) => void) | null = null;
export function setAfterFolderCheckForTests(hook: ((dir: string) => void) | null): void {
  afterFolderCheck = hook;
}

const errCode = (err: unknown): string | undefined => (err as NodeJS.ErrnoException)?.code;

/**
 * Remove the file or link at `p` itself, absent being no error. `317`: `unlink`, not `fs.rmSync`: the
 * macOS host's Node refused a link to a folder with `rmSync` ("Path is a directory"), so a link prepare
 * meant to re-point was left pointing into the main checkout. `unlink` never follows a link.
 */
function unlinkEntry(p: string): void {
  try {
    fs.unlinkSync(p);
  } catch (err) {
    if (errCode(err) !== "ENOENT") throw err;
  }
}

/** Refuse unless `fd` is open on `p` itself, inside the worktree `root`, reached through no link. */
function confirmFd(root: string, p: string, fd: number): void {
  if (procFd()) {
    let actual: string | null = null;
    try {
      actual = fs.readlinkSync(`/proc/self/fd/${fd}`);
    } catch {
      // unreadable: refused below
    }
    if (actual !== path.join(rootReal(root), path.relative(root, p))) throw new WorktreeLinkRefusal(p);
    return;
  }
  refuseLinkOnTheWay(root, p);
  const open = fs.fstatSync(fd);
  const now = fs.lstatSync(p);
  if (open.dev !== now.dev || open.ino !== now.ino) throw new WorktreeLinkRefusal(p);
}

/**
 * Refuse unless the file `fd` (opened no-follow as `at(name)` inside its confirmed folder) is still that
 * folder's entry `name`, and the folder is still where it was confirmed. `329`: on Linux the file is NOT
 * confirmed by its own `/proc/self/fd` path: Docker Desktop's macOS file sharing (virtiofs under `fakeowner`)
 * names a file just CREATED through the bind mount by its backing path (`/run/host_virtiofs/...`), so every
 * new file a Docker prepare made was refused as "a symlink" and the worktree reported NOT ready. Instead the
 * pinned folder is confirmed again (`recheck`: a folder renamed away after its first check, so the file now
 * sits outside the worktree, is refused as before) and the entry's identity (device and inode, read with
 * `lstat` through the pinned folder) must be the descriptor's.
 */
function confirmEntryFd(
  root: string,
  file: string,
  fd: number,
  open: fs.Stats,
  at: (name: string) => string,
  recheck: () => void
): void {
  if (!procFd()) return confirmFd(root, file, fd);
  recheck();
  const now = fs.lstatSync(at(path.basename(file)), { throwIfNoEntry: false });
  if (!now || !now.isFile() || now.dev !== open.dev || now.ino !== open.ino) throw new WorktreeLinkRefusal(file);
}

/**
 * Run `act` with the folder `dir` (the worktree or a folder below it) open and confirmed; `at(name)` is
 * the path of its entry `name` through the open folder. A link at `dir` or above it is refused.
 */
function inFolder<T>(root: string, dir: string, act: (at: (name: string) => string, recheck: () => void) => T): T {
  refuseLinkOnTheWay(root, dir);
  let fd: number;
  try {
    fd = fs.openSync(dir, fs.constants.O_RDONLY | (fs.constants.O_DIRECTORY ?? 0) | (fs.constants.O_NOFOLLOW ?? 0));
  } catch (err) {
    // O_DIRECTORY on a link fails ENOTDIR; the worktree folder itself is not part of `linkOnTheWay`.
    const isLink = () =>
      linkOnTheWay(root, dir) !== null || fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink();
    if (errCode(err) === "ELOOP" || (errCode(err) === "ENOTDIR" && isLink())) throw new WorktreeLinkRefusal(dir);
    throw err;
  }
  try {
    confirmFd(root, dir, fd);
    if (afterFolderCheck) afterFolderCheck(dir);
    const pinned = fd;
    return act(procFd() ? (name) => `/proc/self/fd/${pinned}/${name}` : (name) => path.join(dir, name), () =>
      confirmFd(root, dir, pinned)
    );
  } finally {
    fs.closeSync(fd);
  }
}

/** Open `file` (below `root`) through its confirmed folder: a regular file with one link, or a refusal. */
function openConfirmed(root: string, file: string, flags: number): number {
  return inFolder(root, path.dirname(file), (at, recheck) => {
    let fd: number;
    try {
      fd = fs.openSync(at(path.basename(file)), flags | (fs.constants.O_NOFOLLOW ?? 0), 0o644);
    } catch (err) {
      if (errCode(err) === "ELOOP") throw new WorktreeLinkRefusal(file);
      throw err;
    }
    try {
      const st = fs.fstatSync(fd);
      // A hard link would let the write (or read) reach a file outside the worktree just as a symlink does.
      if (!st.isFile()) throw new WorktreeLinkRefusal(file, "not a regular file");
      if (st.nlink > 1) throw new WorktreeLinkRefusal(file, "a hard link");
      confirmEntryFd(root, file, fd, st, at, recheck);
      return fd;
    } catch (err) {
      fs.closeSync(fd);
      throw err;
    }
  });
}

/** `mkdir -p` of `dir` below `root`, one folder at a time inside its confirmed parent, refusing a symlink. */
export function mkdirNoFollow(root: string, dir: string): void {
  refuseLinkOnTheWay(root, dir);
  const rel = path.relative(root, dir);
  if (rel === "") return;
  let cur = root;
  for (const part of rel.split(path.sep)) {
    inFolder(root, cur, (at) => {
      try {
        fs.mkdirSync(at(part));
      } catch (err) {
        if (errCode(err) !== "EEXIST") throw err;
      }
    });
    cur = path.join(cur, part);
    const st = fs.lstatSync(cur);
    if (st.isSymbolicLink()) throw new WorktreeLinkRefusal(cur);
    if (!st.isDirectory()) throw new Error(`${cur} is not a folder`);
  }
}

/**
 * Write `data` to `file` below `root`, creating its folders; refuses a symlink (or a hard link) at the file
 * or a symlink at any folder above it, also one swapped in after the check (see the race note above).
 * Opened without truncating, confirmed, and only then truncated and written. `mode`, when given, is set
 * on the file (a copy keeps its source's mode).
 */
export function writeFileNoFollow(root: string, file: string, data: string | Buffer, mode?: number): void {
  writeConfirmed(root, file, data, mode, false);
}

/** Write through a confirmed descriptor; `onlyNew` creates the file or throws EEXIST, never overwriting. */
function writeConfirmed(root: string, file: string, data: string | Buffer, mode: number | undefined, onlyNew: boolean) {
  mkdirNoFollow(root, path.dirname(file));
  const fd = openConfirmed(
    root,
    file,
    fs.constants.O_WRONLY | fs.constants.O_CREAT | (onlyNew ? fs.constants.O_EXCL : 0)
  );
  try {
    fs.ftruncateSync(fd, 0);
    fs.writeFileSync(fd, data);
    if (mode !== undefined) fs.fchmodSync(fd, mode);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Read `file` below `root` through the same confirmed descriptor; null when it (or its folder) does not
 * exist. A symlink at the file or above it, or a hard link, is refused, so nothing outside is read.
 */
export function readFileNoFollow(root: string, file: string): string | null {
  let fd: number;
  try {
    fd = openConfirmed(root, file, fs.constants.O_RDONLY);
  } catch (err) {
    if (errCode(err) === "ENOENT") return null;
    throw err;
  }
  try {
    return fs.readFileSync(fd, "utf8");
  } finally {
    fs.closeSync(fd);
  }
}

/** Copy the regular file `src` (outside the worktree) to `dest` below `root`, keeping its mode. */
export function copyFileNoFollow(root: string, src: string, dest: string): void {
  const data = fs.readFileSync(src);
  writeFileNoFollow(root, dest, data, fs.statSync(src).mode & 0o7777);
}

/** Create the link `dest` (text `text`) below `root`, inside its confirmed folder. */
function symlinkNoFollow(root: string, text: string, dest: string): void {
  mkdirNoFollow(root, path.dirname(dest));
  inFolder(root, path.dirname(dest), (at) => fs.symlinkSync(text, at(path.basename(dest))));
}

/**
 * Remove `p` below `root`, a folder with its contents, one entry at a time inside its confirmed folder: a
 * link is unlinked, never followed, and each folder is listed and emptied only through a descriptor
 * opened (no-follow) and confirmed on it, so a folder swapped for a link mid-removal is refused, and
 * nothing in the link's target is deleted. Absent is not an error.
 */
export function removeNoFollow(root: string, p: string): void {
  try {
    removeEntry(root, p);
  } catch (err) {
    if (errCode(err) !== "ENOENT") throw err;
  }
}

function removeEntry(root: string, p: string): void {
  const name = path.basename(p);
  inFolder(root, path.dirname(p), (at) => {
    let st: fs.Stats;
    try {
      st = fs.lstatSync(at(name));
    } catch (err) {
      if (errCode(err) === "ENOENT") return;
      throw err;
    }
    if (!st.isDirectory()) {
      unlinkEntry(at(name));
      return;
    }
    removeContents(root, p);
    // rmdir never follows a link: a link swapped in here fails ENOTDIR, then is unlinked as a link.
    try {
      fs.rmdirSync(at(name));
    } catch (err) {
      if (errCode(err) === "ENOTDIR") fs.unlinkSync(at(name));
      else if (errCode(err) !== "ENOENT") throw err;
    }
  });
}

/** Empty the folder `dir` below `root` through a confirmed descriptor on it (see `removeNoFollow`). */
function removeContents(root: string, dir: string): void {
  inFolder(root, dir, (at) => {
    for (const child of fs.readdirSync(at("."))) removeNoFollow(root, path.join(dir, child));
  });
}

/**
 * Copy `src` (main's file, folder or link) to `dest` below `root` without following a link in the worktree:
 * folders through `mkdirNoFollow`, files through a confirmed descriptor, links with their text as is.
 * Every entry is created inside a folder opened and confirmed at that moment, so a folder swapped for a
 * link mid-copy is refused rather than written into. What already exists is left as is (never
 * overwritten). Sockets, fifos and devices are skipped.
 */
export function copyTreeNoFollow(root: string, src: string, dest: string): void {
  const st = fs.lstatSync(src);
  if (st.isSymbolicLink()) {
    try {
      symlinkNoFollow(root, fs.readlinkSync(src), dest);
    } catch (err) {
      if (errCode(err) !== "EEXIST") throw err;
    }
  } else if (st.isDirectory()) {
    mkdirNoFollow(root, dest);
    for (const child of fs.readdirSync(src)) copyTreeNoFollow(root, path.join(src, child), path.join(dest, child));
  } else if (st.isFile()) {
    try {
      writeConfirmed(root, dest, fs.readFileSync(src), st.mode & 0o7777, true);
    } catch (err) {
      if (errCode(err) !== "EEXIST") throw err;
    }
  }
}

/** Is `rel` inside (or is) a `.claude` directory nested BELOW the repo root, not the root's own? */
function nestedClaudeEntry(rel: string): boolean {
  const parts = rel.replace(/\/$/, "").split("/");
  return parts.length > 1 && parts.slice(1).includes(".claude");
}

/**
 * Copy every git-excluded entry that sits in a `.claude` directory below the repo root of the main
 * checkout (`apps/web/.claude`) into the same place in the worktree. A COPY, never a symlink: a
 * `dir/` ignore rule does not match a symlink, so a link would show up as untracked. A link INSIDE a
 * copied folder that points into the main checkout is re-pointed at the worktree (`222`). After copying,
 * `git status` in the worktree must not list any copy as untracked; one that does (no ignore rule
 * covers it there) is removed again and goes into `warned`, so nothing is left to clean by hand.
 */
export function provisionExcludedDirs(git: GitRunner, mainRoot: string, wtPath: string): ExcludedProvision {
  const copied: string[] = [];
  const warned: string[] = [];
  const refused: string[] = [];
  const result = (): ExcludedProvision => (refused.length ? { copied, warned, refused } : { copied, warned });
  const candidates = ignoredPaths(git, mainRoot).filter((rel) => nestedClaudeEntry(rel));
  const done: string[] = [];
  for (const rel of candidates) {
    const clean = rel.replace(/\/$/, "");
    const src = path.join(mainRoot, clean);
    const dest = path.join(wtPath, clean);
    if (done.some((d) => clean === d || clean.startsWith(`${d}/`))) continue;
    // Tracked content already there (or any link, even a dangling one): never overwritten.
    if (pathPresent(dest)) {
      // `310`: a link main does not have there, at the folder or inside it, is refused, never kept.
      for (const link of plantedLinksUnder(dest, src, mainRoot, wtPath))
        if (!refused.includes(link)) refused.push(link);
      done.push(clean);
      continue;
    }
    try {
      // `310`: the folders above the copy are made without following a link.
      mkdirNoFollow(wtPath, path.dirname(dest));
      // `222`: links keep their text, then any that points into the main checkout is re-pointed.
      // `310`: every entry is created inside a confirmed folder (`copyTreeNoFollow`), never by a path a
      // live worker could have swapped for a link; what exists is never overwritten.
      copyTreeNoFollow(wtPath, src, dest);
      repointLinksUnder(dest, mainRoot, wtPath);
      done.push(clean);
      copied.push(clean);
    } catch (err) {
      if (isLinkRefusal(err)) {
        refused.push(err.link);
        continue;
      }
      warned.push(clean);
      try {
        removeNoFollow(wtPath, dest);
      } catch {
        // nothing more to do
      }
    }
  }
  if (copied.length === 0) return result();

  const status = git(wtPath, ["status", "--porcelain", "--untracked-files=all", "-z"]);
  const untracked = status.ok
    ? status.out
        .split("\0")
        .filter((l) => l.startsWith("?? "))
        .map((l) => l.slice(3))
    : [];
  for (const entry of [...copied]) {
    if (!untracked.some((u) => u === entry || u.startsWith(`${entry}/`))) continue;
    copied.splice(copied.indexOf(entry), 1);
    try {
      removeNoFollow(wtPath, path.join(wtPath, entry));
    } catch (err) {
      if (isLinkRefusal(err)) {
        refused.push(err.link);
        continue;
      }
      // reported below anyway
    }
    warned.push(entry);
  }
  return result();
}

/** What `provisionExcludedDirs` did. `refused` (only when non-empty): links it would not write through (`310`). */
export interface ExcludedProvision {
  copied: string[];
  warned: string[];
  refused?: string[];
}

/** Is `rel` (below `root`) a file that exists, is untracked and that git ignores (`244`)? */
export function isIgnoredFile(git: GitRunner, root: string, rel: string): boolean {
  // `check-ignore` never reports a tracked file, and it matches a path that does not exist.
  return fs.existsSync(path.join(root, rel)) && git(root, ["check-ignore", "-q", "--", rel]).ok;
}

/**
 * What a session STARTED in a worktree loads or runs from the project's own `.claude/` (`244`). Never
 * the queue, the epics, the channels or the session state: those are read from the main checkout.
 */
const SESSION_RUNTIME_ENTRIES = [
  "scripts",
  "skills",
  "agents",
  "commands",
  "rules",
  "hooks",
  "handoffs",
  "reports",
  "output-styles",
  "settings.json",
  "CLAUDE.md",
];

export interface IgnoredTaskProvision {
  /** `not-ignored`: nothing to do, the worktree gets the task file from git. `present`: already there. */
  task: "copied" | "present" | "not-ignored" | "failed";
  /** How many ignored `.claude` runtime files were copied. */
  runtime: number;
  /** Runtime files that could not be copied (unwritable, untracked in the worktree, or a link left dangling). */
  warned: string[];
  /** Git could not list the runtime files, so none were copied: the worktree must not be used. */
  unlisted?: true;
  /** `310`: symlinks in the worktree a copy would have been written through (only when non-empty). */
  refused?: string[];
}

/** Installed dependencies inside a copied folder (a skill's own tooling): never listed, never copied. */
const NEVER_COPIED_DIRS = ["node_modules", ".venv"];

/** A dot-env file holds secrets, so it stays in the main checkout; its committed-style templates do not. */
function isSecretEnvFile(name: string): boolean {
  return /^\.env(\..*)?$|\.env$/.test(name) && !/\.(example|sample|template|dist)$/.test(name);
}

/** Is anything at `p`? Unlike `existsSync`, true for a link whose target is missing. */
function pathPresent(p: string): boolean {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/** Is `p` the folder `base` or inside it? */
function isWithin(p: string, base: string): boolean {
  return p === base || p.startsWith(base.endsWith(path.sep) ? base : `${base}${path.sep}`);
}

/**
 * `222`: the text a link placed at `linkPath` in the worktree gets, for link text `text` copied from the
 * main checkout. A link that would resolve into the main checkout (an absolute one, or a relative one that
 * climbs out of the worktree into it) is RE-POINTED at the same place in the worktree, keeping its form
 * (absolute stays absolute, relative stays relative), so a worker's edit through it never reaches main.
 * Anything else (a relative link inside the checkout, an absolute one outside the repository) is kept.
 */
export function worktreeLinkText(text: string, linkPath: string, mainRoot: string, wtPath: string): string {
  const resolved = path.resolve(path.dirname(linkPath), text);
  if (isWithin(resolved, wtPath)) return text;
  let real = mainRoot;
  try {
    real = fs.realpathSync(mainRoot);
  } catch {
    // the given path is the only one
  }
  for (const base of new Set([path.resolve(mainRoot), real])) {
    if (!isWithin(resolved, base)) continue;
    const target = path.join(wtPath, path.relative(base, resolved));
    return path.isAbsolute(text) ? target : path.relative(path.dirname(linkPath), target) || ".";
  }
  return text;
}

/**
 * `222`: re-point the link at `linkPath` (in the worktree) when it points into the main checkout. Returns
 * whether it was rewritten. Not a link, or one already pointing elsewhere: left alone.
 */
function repointLink(linkPath: string, mainRoot: string, wtPath: string): boolean {
  try {
    if (!fs.lstatSync(linkPath).isSymbolicLink()) return false;
    const text = fs.readlinkSync(linkPath);
    const next = worktreeLinkText(text, linkPath, mainRoot, wtPath);
    if (next === text) return false;
    // `310`: the link itself is replaced inside its confirmed folder, never followed; a link at a folder
    // above it (also one swapped in after the check) is refused.
    const name = path.basename(linkPath);
    inFolder(wtPath, path.dirname(linkPath), (at) => {
      unlinkEntry(at(name));
      fs.symlinkSync(next, at(name));
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * `310`: is the link at `dest` (in the worktree) one a prepare run placed for the main checkout's `src`?
 * Only when `src` is itself a link and `dest` holds its text as copied (before `222`) or as re-pointed.
 * Anything else at a copy path that is a link was planted, so prepare refuses it. Not a link: false.
 */
export function plantedLinkAt(dest: string, src: string, mainRoot: string, wtPath: string): boolean {
  let destText: string;
  try {
    if (!fs.lstatSync(dest).isSymbolicLink()) return false;
    destText = fs.readlinkSync(dest);
  } catch {
    return false;
  }
  try {
    if (!fs.lstatSync(src).isSymbolicLink()) return true;
    const srcText = fs.readlinkSync(src);
    return destText !== srcText && destText !== worktreeLinkText(srcText, dest, mainRoot, wtPath);
  } catch {
    return true;
  }
}

/**
 * `310`: every planted link (`plantedLinkAt`) at `dest` or anywhere below it, walking without following
 * a link; `src` is the main checkout's path `dest` was copied from. The one check every copy path that is
 * already present goes through, so a link a worker planted inside a copied folder is found on a re-run.
 */
export function plantedLinksUnder(dest: string, src: string, mainRoot: string, wtPath: string): string[] {
  let st: fs.Stats;
  try {
    st = fs.lstatSync(dest);
  } catch {
    return [];
  }
  if (st.isSymbolicLink()) return plantedLinkAt(dest, src, mainRoot, wtPath) ? [dest] : [];
  if (!st.isDirectory()) return [];
  let names: string[];
  try {
    names = fs.readdirSync(dest);
  } catch {
    return [];
  }
  return names.flatMap((n) => plantedLinksUnder(path.join(dest, n), path.join(src, n), mainRoot, wtPath));
}

/** `222`: re-point every link below `dir` (not following links) that points into the main checkout. */
function repointLinksUnder(dir: string, mainRoot: string, wtPath: string): void {
  let entries: fs.Dirent[];
  try {
    if (fs.lstatSync(dir).isSymbolicLink()) {
      repointLink(dir, mainRoot, wtPath);
      return;
    }
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) repointLink(p, mainRoot, wtPath);
    else if (e.isDirectory()) repointLinksUnder(p, mainRoot, wtPath);
  }
}

/**
 * Copy `rel` from `mainRoot` to `wtPath` unless it is there. A copy git would not ignore is removed.
 * `310`: a symlink at a folder above the copy is refused (pushed to `refused`, nothing written or removed).
 * A link AT the path that an earlier prepare left is accepted: it is only re-pointed, never written through;
 * any other link at the path is refused (`plantedLinkAt`).
 */
function copyIgnored(
  git: GitRunner,
  mainRoot: string,
  wtPath: string,
  rel: string,
  refused: string[]
): "copied" | "present" | "failed" | "refused" {
  const dest = path.join(wtPath, rel);
  const link = linkOnTheWay(wtPath, path.dirname(dest));
  if (link) {
    if (!refused.includes(link)) refused.push(link);
    return "refused";
  }
  if (pathPresent(dest)) {
    // `310`: a link prepare did not place (other text than main's link, or main has no link there) is refused.
    const planted = plantedLinksUnder(dest, path.join(mainRoot, rel), mainRoot, wtPath);
    if (planted.length) {
      for (const link of planted) if (!refused.includes(link)) refused.push(link);
      return "refused";
    }
    // Never overwritten, except a link an earlier prepare copied as is into the main checkout (`222`).
    repointLink(dest, mainRoot, wtPath);
    return "present";
  }
  try {
    const src = path.join(mainRoot, rel);
    // A link keeps its own text: `cpSync` rewrites a relative one into a path into the MAIN checkout,
    // and refuses one that points at a folder. `222`: one that points into the main checkout is
    // re-pointed at the same place in the worktree instead.
    if (fs.lstatSync(src).isSymbolicLink())
      symlinkNoFollow(wtPath, worktreeLinkText(fs.readlinkSync(src), dest, mainRoot, wtPath), dest);
    else copyFileNoFollow(wtPath, src, dest);
    if (git(wtPath, ["check-ignore", "-q", "--", rel]).ok) return "copied";
  } catch (err) {
    if (isLinkRefusal(err)) {
      if (!refused.includes(err.link)) refused.push(err.link);
      return "refused";
    }
    // removed below
  }
  try {
    removeNoFollow(wtPath, dest);
  } catch {
    // reported as failed anyway
  }
  return "failed";
}

/**
 * `244`: a project installed in ignored mode keeps `.claude/` out of git, so a new worktree has neither
 * the task file nor the scripts, skills and settings a worker's session needs. When git ignores the task
 * file `taskRel`, copy it and those runtime files into the same places in the worktree. Ignored there
 * too, so no commit, bookkeeping commit or merge ever sees them.
 *
 * `222`: a link into the main checkout is re-pointed at the same place in the worktree (also one an
 * earlier run copied as is), never copied as is and never replaced by a copy of its target. A link that
 * leads nowhere in the worktree is in `warned` on every run, not only the first. `agent-forks.json` and
 * `concept-skills.json` are deliberately not runtime entries: a worker session never needs them (the
 * fork record is read only by the update review and Step 0's informational notice, the concept list only
 * by the stale-reference suggestion), and both stay with the main checkout.
 */
export function provisionIgnoredTask(
  git: GitRunner,
  mainRoot: string,
  wtPath: string,
  taskRel: string
): IgnoredTaskProvision {
  if (!isIgnoredFile(git, mainRoot, taskRel)) return { task: "not-ignored", runtime: 0, warned: [] };
  const refused: string[] = [];
  const taskCopy = copyIgnored(git, mainRoot, wtPath, taskRel, refused);
  const task = taskCopy === "refused" ? "failed" : taskCopy;
  let runtime = 0;
  const warned: string[] = [];
  const withRefused = (r: IgnoredTaskProvision): IgnoredTaskProvision => (refused.length ? { ...r, refused } : r);
  const specs = [
    ...SESSION_RUNTIME_ENTRIES.map((e) => `.claude/${e}`),
    // Excluded in git itself, so a skill's dependencies cannot overflow the runner's output buffer.
    ...NEVER_COPIED_DIRS.map((d) => `:(exclude,glob)**/${d}/**`),
  ];
  const listed = git(mainRoot, ["ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--", ...specs]);
  if (!listed.ok) return withRefused({ task, runtime, warned, unlisted: true });
  const copied: string[] = [];
  const kept: string[] = [];
  for (const rel of listed.out.split("\0").filter((p) => p !== "")) {
    const parts = rel.split("/");
    if (parts.some((p) => NEVER_COPIED_DIRS.includes(p)) || isSecretEnvFile(parts[parts.length - 1])) continue;
    const result = copyIgnored(git, mainRoot, wtPath, rel, refused);
    if (result === "copied") copied.push(rel);
    else if (result === "present") kept.push(rel);
    else if (result === "failed") warned.push(rel);
  }
  runtime = copied.length;
  // A link whose target is not part of the checkout or the copy leads nowhere here. `222`: checked for
  // the links an earlier run left too, so a re-run repeats the warning until the cause is gone.
  for (const rel of [...copied, ...kept]) {
    if (!fs.existsSync(path.join(wtPath, rel)) && fs.existsSync(path.join(mainRoot, rel))) warned.push(rel);
  }
  return withRefused({ task, runtime, warned });
}

/** What `provisionIgnoredTask` did, for the CLI to print; empty when it copied nothing. */
export function formatIgnoredTaskProvision(r: IgnoredTaskProvision, taskRel: string): string {
  const lines: string[] = [];
  if (r.task === "copied") {
    lines.push(
      `Maestro tasks: copied the ignored task file ${taskRel} into the worktree (git ignores it, so it never reaches a commit; the main checkout's copy stays the record).`
    );
  }
  if (r.runtime) {
    lines.push(
      `Maestro tasks: copied ${r.runtime} ignored .claude file(s) (scripts, skills, settings) the worker's session needs. Edits to them in the worktree are not kept.`
    );
  }
  if (r.warned.length) {
    lines.push(
      `Maestro tasks: NOT copied (could not be written, git would not ignore the copy, or a link's target is not in the worktree): ${shortenList(r.warned, 20, "inline")}. ` +
        "The worker runs without them; tell the user before launching."
    );
  }
  return lines.length ? `${lines.join("\n")}\n` : "";
}

/** What `provisionExcludedDirs` did, for the CLI to print; empty when it did nothing. */
export function formatExcludedProvision(r: { copied: string[]; warned: string[] }): string {
  const lines: string[] = [];
  if (r.copied.length) {
    lines.push(
      `Maestro tasks: copied git-excluded director${r.copied.length === 1 ? "y" : "ies"} from the main checkout into the worktree (ignored there too, so they never reach a commit): ${r.copied.join(", ")}.`
    );
  }
  if (r.warned.length) {
    lines.push(
      `Maestro tasks: NOT copied (the copy would show up as untracked in the worktree, or could not be written): ${r.warned.join(", ")}. ` +
        "Agents in the worktree run without them; tell the user."
    );
  }
  return lines.length ? `${lines.join("\n")}\n` : "";
}

// `265`: the project's `.worktreeinclude` (Claude Code's list of git-ignored files to copy into a new
// worktree). Supported subset: the file at the main checkout's root, read with gitignore syntax BY GIT
// ITSELF (`ls-files --exclude-from`), so globs, `**`, anchored `/paths`, trailing-slash folders and
// `!` negation all work as in a .gitignore. Not supported: a `.worktreeinclude` anywhere but the root,
// and `core.excludesFile`/`info/exclude` rules inside it (it is its own pattern list). A path is copied
// only when it is ALSO git-ignored in the main checkout; a tracked path is never copied (git already put
// it in the worktree), nothing in the worktree is overwritten, and `.claude/settings.local.json` is
// MERGED (keys the worktree lacks are added; its own keys and list entries are kept). Dependency
// folders (node_modules, .venv) are never copied, whatever the list says. Every matching tracked file is
// named in the output as skipped; a `..` entry and a symlink pointing outside the repo are skipped with a reason.

/** The file name, at the main checkout's root. */
export const WORKTREE_INCLUDE_FILE = ".worktreeinclude";

const SETTINGS_LOCAL_REL = ".claude/settings.local.json";

export interface WorktreeIncludeProvision {
  /** Files copied into the worktree (repo-relative), plus `settings.local.json` when it was merged. */
  copied: string[];
  /** Listed paths that were not copied, each with the reason. */
  skipped: { path: string; reason: string }[];
  /** `310`: symlinks in the worktree a copy or the settings merge would have been written through (only when non-empty). */
  refused?: string[];
}

/** Add to `dst` every key of `src` it lacks; objects merge, lists gain missing entries. True when `dst` changed. */
function mergeMissing(dst: Record<string, unknown>, src: Record<string, unknown>): boolean {
  let changed = false;
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  for (const [k, v] of Object.entries(src)) {
    const cur = dst[k];
    if (!(k in dst)) {
      dst[k] = v;
      changed = true;
    } else if (Array.isArray(cur) && Array.isArray(v)) {
      const extra = v.filter((x) => !cur.some((y) => same(x, y)));
      if (extra.length) {
        dst[k] = [...cur, ...extra];
        changed = true;
      }
    } else if (isObj(cur) && isObj(v)) {
      if (mergeMissing(cur, v)) changed = true;
    }
  }
  return changed;
}

/**
 * Merge the main checkout's settings.local.json into the worktree's. Returns how, or a skip reason.
 * `310`: a symlink at the worktree's file or at its `.claude` folder is refused before it is read or written.
 */
function mergeSettingsLocal(mainRoot: string, wtPath: string): "merged" | "copied" | { refused: string } | string {
  const dest = path.join(wtPath, SETTINGS_LOCAL_REL);
  const link = linkOnTheWay(wtPath, dest);
  if (link) return { refused: link };
  let main: unknown;
  try {
    main = JSON.parse(fs.readFileSync(path.join(mainRoot, SETTINGS_LOCAL_REL), "utf8"));
  } catch {
    return "not readable JSON in the main checkout, left alone";
  }
  if (!main || typeof main !== "object" || Array.isArray(main))
    return "not a JSON object in the main checkout, left alone";
  let text: string | null;
  try {
    // `310`: read through the same confirmed descriptor a write uses, so a swapped `.claude` is not read.
    text = readFileNoFollow(wtPath, dest);
  } catch (e) {
    return isLinkRefusal(e) ? { refused: e.link } : "the worktree's copy is not readable JSON, left alone";
  }
  if (text === null) {
    try {
      writeFileNoFollow(wtPath, dest, `${JSON.stringify(main, null, 2)}\n`);
      return "copied";
    } catch (e) {
      return isLinkRefusal(e) ? { refused: e.link } : "could not be written";
    }
  }
  let current: unknown;
  try {
    current = JSON.parse(text);
  } catch {
    return "the worktree's copy is not readable JSON, left alone";
  }
  if (!current || typeof current !== "object" || Array.isArray(current))
    return "the worktree's copy is not a JSON object, left alone";
  try {
    if (mergeMissing(current as Record<string, unknown>, main as Record<string, unknown>))
      writeFileNoFollow(wtPath, dest, `${JSON.stringify(current, null, 2)}\n`);
    return "merged";
  } catch (e) {
    return isLinkRefusal(e) ? { refused: e.link } : "could not be written";
  }
}

/** Untracked files in `root` (repo-relative) selected by `extra` ls-files options, dependency folders excluded. */
function listUntracked(git: GitRunner, root: string, extra: string[]): string[] | null {
  const r = git(root, [
    "ls-files",
    "--others",
    ...extra,
    "-z",
    "--",
    ...NEVER_COPIED_DIRS.map((d) => `:(exclude,glob)**/${d}/**`),
  ]);
  return r.ok ? r.out.split("\0").filter((x) => x !== "") : null;
}

/** Tracked files (repo-relative) matched by the include list, dependency folders excluded; null when git fails. */
function listTracked(git: GitRunner, root: string, listFile: string): string[] | null {
  const r = git(root, [
    "ls-files",
    "--cached",
    "--ignored",
    `--exclude-from=${listFile}`,
    "-z",
    "--",
    ...NEVER_COPIED_DIRS.map((d) => `:(exclude,glob)**/${d}/**`),
  ]);
  return r.ok ? r.out.split("\0").filter((x) => x !== "") : null;
}

/** Is `rel` a symlink whose target lies outside `root`? */
function linkLeavesRepo(root: string, rel: string): boolean {
  try {
    const src = path.join(root, rel);
    if (!fs.lstatSync(src).isSymbolicLink()) return false;
    const target = path.resolve(path.dirname(src), fs.readlinkSync(src));
    const inside = path.relative(root, target);
    return inside === ".." || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside);
  } catch {
    return false;
  }
}

/**
 * Copy the git-ignored files that the main checkout's `.worktreeinclude` lists into the new worktree
 * (see the subset note above). Does nothing, and reports nothing, when the project has no such file.
 */
export function provisionWorktreeInclude(git: GitRunner, mainRoot: string, wtPath: string): WorktreeIncludeProvision {
  const result: WorktreeIncludeProvision = { copied: [], skipped: [] };
  const refused: string[] = [];
  const listFile = path.join(mainRoot, WORKTREE_INCLUDE_FILE);
  let text: string;
  try {
    text = fs.readFileSync(listFile, "utf8");
  } catch {
    return result;
  }
  const skip = (p: string, reason: string): void => {
    if (!result.skipped.some((s) => s.path === p)) result.skipped.push({ path: p, reason });
  };
  const matched = listUntracked(git, mainRoot, ["--ignored", `--exclude-from=${listFile}`]);
  const ignored = listUntracked(git, mainRoot, ["--ignored", "--exclude-standard"]);
  if (matched === null || ignored === null) {
    skip(WORKTREE_INCLUDE_FILE, "git could not list the files, so nothing was copied");
    return result;
  }
  // Tracked files the list matches: never copied (git put them in the worktree), each named.
  const trackedMatches = listTracked(git, mainRoot, listFile);
  for (const rel of trackedMatches ?? []) skip(rel, "tracked: git already puts it in the worktree");
  const ignoredSet = new Set(ignored);
  const toCopy = matched.filter((rel) => ignoredSet.has(rel));
  for (const rel of matched) if (!ignoredSet.has(rel)) skip(rel, "listed, but git does not ignore it");

  // Literal entries (no glob characters) that name nothing copyable: say why, per entry.
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("!") || /[*?[\\]/.test(line)) continue;
    const rel = line.replace(/^\/+/, "").replace(/\/+$/, "");
    if (!rel) continue;
    // A path leaving the repository is never copied; say so instead of dropping it silently.
    if (rel.split("/").includes("..")) skip(line, "contains .., outside the repository, ignored");
    else if (!pathPresent(path.join(mainRoot, rel))) skip(rel, "missing in the main checkout");
  }

  for (const rel of toCopy) {
    if (linkLeavesRepo(mainRoot, rel)) {
      skip(rel, "symlink pointing outside the repository, not copied");
      continue;
    }
    if (rel === SETTINGS_LOCAL_REL) {
      const how = mergeSettingsLocal(mainRoot, wtPath);
      if (how === "merged" || how === "copied") result.copied.push(`${rel} (${how})`);
      else if (typeof how === "object") {
        if (!refused.includes(how.refused)) refused.push(how.refused);
        skip(rel, `${how.refused} is a symlink, not written through`);
      } else skip(rel, how);
      continue;
    }
    const how = copyIgnored(git, mainRoot, wtPath, rel, refused);
    if (how === "copied") result.copied.push(rel);
    else if (how === "present") skip(rel, "already in the worktree, not overwritten");
    else if (how === "refused") skip(rel, "a symlink in the worktree is on its path, not written through");
    else skip(rel, "could not be written, or the worktree's git would not ignore the copy");
  }
  if (refused.length) result.refused = refused;
  return result;
}

/** What `provisionWorktreeInclude` did, for the CLI to print; empty when the project lists nothing. */
export function formatWorktreeInclude(r: WorktreeIncludeProvision): string {
  const lines: string[] = [];
  if (r.copied.length) {
    lines.push(
      `Maestro tasks: copied ${r.copied.length} git-ignored path(s) listed in ${WORKTREE_INCLUDE_FILE} into the worktree: ${shortenList(r.copied, 40, "inline")}.`
    );
  }
  if (r.skipped.length) {
    const skipped = r.skipped.map((s) => `${s.path} (${s.reason})`);
    lines.push(`Maestro tasks: ${WORKTREE_INCLUDE_FILE} paths NOT copied: ${shortenList(skipped, 40, "inline")}.`);
  }
  return lines.length ? `${lines.join("\n")}\n` : "";
}
