// `310` / `387`: the descriptor-based no-follow file acts. Moved out of worktree-footprint.ts (`387`), which
// re-exports the names it had, so the worktree prepare (`310`) and the host's writes into an epic's or task
// scope's worker-writable folders (`387`: the stamp folder, `.verdicts`, `.answers`, `.merge-turns`, the
// inbox, the state lock) use one method.
//
// `root` is the folder the acts stay inside (a worktree, an epic folder, a task scope folder, or the folder of a
// stamped file). Every act refuses a symlink at the path or at any folder between `root` and it, so nothing is
// written through a link to a place outside `root`, also a link swapped in after the check (the race note above
// `procFd` says how, and where that is narrowed, not closed). A refusal names the link. A link at the path that
// is only REPLACED (re-pointed, renamed over, never written through) is not refused: removing a link changes
// nothing at its target. Only the folders ABOVE `root` are trusted: `root` itself is never resolved.
//
// `fs`/`path`/`crypto` only, so any bundle can carry it.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/** A write (or read) refused because a symlink sits at `link` (the path or a folder above it). */
export class WorktreeLinkRefusal extends Error {
  readonly link: string;
  /** What sits at `link` ("a symlink", "a hard link", "not a regular file"). */
  readonly what: string;
  constructor(link: string, what = "a symlink") {
    super(`${link} is ${what}, so nothing was written through it`);
    this.name = "WorktreeLinkRefusal";
    this.link = link;
    this.what = what;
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
export function procFd(): boolean {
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

export const errCode = (err: unknown): string | undefined => (err as NodeJS.ErrnoException)?.code;

/**
 * Remove the file or link at `p` itself, absent being no error. `317`: `unlink`, not `fs.rmSync`: the
 * macOS host's Node refused a link to a folder with `rmSync` ("Path is a directory"), so a link prepare
 * meant to re-point was left pointing into the main checkout. `unlink` never follows a link.
 */
export function unlinkEntry(p: string): void {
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
  // `418`: `linkOnTheWay` starts below `root`, so a root that is itself a link is refused here, as Linux does.
  if (fs.lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink()) throw new WorktreeLinkRefusal(root);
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
export function inFolder<T>(
  root: string,
  dir: string,
  act: (at: (name: string) => string, recheck: () => void) => T
): T {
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
    inFolder(root, cur, (at, recheck) => {
      recheck();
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
 * exist. A symlink at the file or above it, or a hard link, is refused, so nothing outside is read. A named
 * pipe is refused too: `O_NONBLOCK` keeps its open from waiting for a writer (`418`).
 */
export function readFileNoFollow(root: string, file: string): string | null {
  let fd: number;
  try {
    fd = openConfirmed(root, file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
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
export function symlinkNoFollow(root: string, text: string, dest: string): void {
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

// `429`: a session's state folder copied between the main checkout and a worktree (`worktree`, `freeform-check`, and
// the copy back before a worktree is removed). Both sides are folders a session can write, and the commands can run
// outside the sandbox, so the source is read no-follow too: a link there is never read, so the content of a file the
// session cannot read never lands in a folder it can.

/** An entry of the source folder `copyStateTreeNoFollow` left out, never read: its path and what sits there. */
export interface SkippedEntry {
  path: string;
  what: string;
}

/** The bytes and mode of the regular single-link file `file` below `root`, read through a confirmed descriptor. */
function readRegularNoFollow(root: string, file: string): { data: Buffer; mode: number } {
  const fd = openConfirmed(root, file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
  try {
    return { data: fs.readFileSync(fd), mode: fs.fstatSync(fd).mode & 0o7777 };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Copy the folder `src` below `srcRoot` into `dest` below `destRoot`, with every file and nested folder, keeping
 * each file's mode; a file already at the destination is overwritten (written through a confirmed descriptor, never
 * through a link). Top-level names in `skip` are left out. Returns the entries left out unread: a symlink, a hard
 * link or anything not a regular file or folder in the source. A symlink at `src` or `dest` or at a folder between
 * either and its root, or a link (or hard link) at a destination file, is refused with `WorktreeLinkRefusal`
 * before anything is written through it; files already copied stay. Absent `src` copies nothing and still makes
 * `dest`.
 */
export function copyStateTreeNoFollow(
  srcRoot: string,
  src: string,
  destRoot: string,
  dest: string,
  skip: ReadonlySet<string> = new Set()
): SkippedEntry[] {
  const skipped: SkippedEntry[] = [];
  copyStateEntries(srcRoot, src, destRoot, dest, skip, skipped);
  return skipped;
}

function copyStateEntries(
  srcRoot: string,
  src: string,
  destRoot: string,
  dest: string,
  skip: ReadonlySet<string>,
  skipped: SkippedEntry[]
): void {
  const entries = readDirNoFollow(srcRoot, src);
  mkdirNoFollow(destRoot, dest);
  for (const entry of entries ?? []) {
    if (skip.has(entry.name)) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    // A folder swapped for a link after the listing is refused by `readDirNoFollow` on the next level.
    if (entry.isDirectory()) copyStateEntries(srcRoot, from, destRoot, to, new Set(), skipped);
    else if (entry.isFile()) {
      let read: { data: Buffer; mode: number };
      try {
        read = readRegularNoFollow(srcRoot, from);
      } catch (err) {
        // The file itself is a link, a hard link or no regular file (swapped after the listing): left out. A
        // refusal of a folder above it is not the file's and stops the copy.
        if (isLinkRefusal(err) && err.link === from) {
          skipped.push({ path: from, what: err.what });
          continue;
        }
        throw err;
      }
      writeFileNoFollow(destRoot, to, read.data, read.mode);
    } else skipped.push({ path: from, what: entry.isSymbolicLink() ? "a symlink" : "not a regular file" });
  }
}

// `387`: the acts the host's writes into an epic's or task scope's folders need besides the ones above. A
// worker container can write those folders through its bind mount, so each act goes through the same
// confirmed folder descriptor. `root` is the epic or task scope folder (or a stamped file's folder).

/**
 * Create `file` below `root` holding `data`, creating its folders; never overwrites. Anything already at the
 * path (a file, or a link, which is never followed) throws `EEXIST`, as `writeFileSync`'s `wx` flag did.
 */
export function createFileNoFollow(root: string, file: string, data: string | Buffer): void {
  writeConfirmed(root, file, data, undefined, true);
}

/**
 * Write `data` to `file` below `root` by rename, as `writeAtomic` does: a temp file with a name unique to this write
 * (`451`: pid plus random, so two writes of one process or two processes never share it) is created new (`O_EXCL`,
 * no-follow) inside the confirmed folder, written, then renamed over `file` through the same folder. A link at
 * `file` is replaced, never written through. The temp file is removed when anything fails.
 */
export function writeAtomicNoFollow(root: string, file: string, data: string | Buffer): void {
  mkdirNoFollow(root, path.dirname(file));
  replaceFileNoFollow(root, file, data);
}

/**
 * `writeAtomicNoFollow` without creating any folder (`451`): the folder of `file` must exist, so a session folder
 * the sweep deleted fails `ENOENT` here instead of coming back.
 */
export function replaceFileNoFollow(root: string, file: string, data: string | Buffer): void {
  const name = path.basename(file);
  const tmp = `${name}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  inFolder(root, path.dirname(file), (at, recheck) => {
    const fd = fs.openSync(
      at(tmp),
      fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW ?? 0),
      0o666
    );
    try {
      try {
        fs.writeFileSync(fd, data);
      } finally {
        fs.closeSync(fd);
      }
      recheck();
      fs.renameSync(at(tmp), at(name));
    } catch (err) {
      unlinkEntry(at(tmp));
      throw err;
    }
  });
}

/** Unlink the file or link `file` below `root` inside its confirmed folder; absent is no error. Never follows. */
export function unlinkNoFollow(root: string, file: string): void {
  try {
    inFolder(root, path.dirname(file), (at) => unlinkEntry(at(path.basename(file))));
  } catch (err) {
    if (errCode(err) !== "ENOENT") throw err;
  }
}

/** The entries of the folder `dir` below `root`, listed through a confirmed descriptor; null when it does not exist. */
export function readDirNoFollow(root: string, dir: string): fs.Dirent[] | null {
  try {
    return inFolder(root, dir, (at) => fs.readdirSync(at("."), { withFileTypes: true }));
  } catch (err) {
    if (errCode(err) === "ENOENT") return null;
    throw err;
  }
}

// `416` / `418`: the acts of the channel cleanups (`finished-scopes.ts`, `sweep` and `acknowledgeGaps` in
// `handoff-channels.ts`; guard-design row 45). Each confirms its folder again right before it acts, which is
// what refuses a swapped folder where the act goes by path (macOS). They throw on a refusal or a failed act;
// the caller decides whether that stops its run.

/** A regular file of a listed folder. */
export interface ListedFile {
  name: string;
  mtimeMs: number;
}

/** The regular files (links and other entries left out) of the folder `dir` below `root`; [] when it does not exist. */
export function listFilesNoFollow(root: string, dir: string): ListedFile[] {
  try {
    return inFolder(root, dir, (at, recheck) => {
      const files: ListedFile[] = [];
      for (const d of fs.readdirSync(at("."), { withFileTypes: true })) {
        if (!d.isFile()) continue;
        const st = fs.lstatSync(at(d.name), { throwIfNoEntry: false });
        if (st?.isFile()) files.push({ name: d.name, mtimeMs: st.mtimeMs });
      }
      recheck();
      return files;
    });
  } catch (err) {
    if (errCode(err) === "ENOENT") return [];
    throw err;
  }
}

/**
 * Unlink the regular file `file` below `root` when `when` (given its fresh stat) allows it. A link or any
 * other entry is left alone. Returns whether it was removed.
 */
export function unlinkFileNoFollow(root: string, file: string, when?: (st: fs.Stats) => boolean): boolean {
  const name = path.basename(file);
  return inFolder(root, path.dirname(file), (at, recheck) => {
    const st = fs.lstatSync(at(name));
    if (!st.isFile() || (when && !when(st))) return false;
    recheck();
    fs.unlinkSync(at(name));
    return true;
  });
}

/**
 * Remove the EMPTY folder `dir` below `root` when `when` (given its fresh stat) allows it; one that is not
 * empty throws, and rmdir never follows a link. Returns whether it was removed.
 */
export function rmdirNoFollow(root: string, dir: string, when?: (st: fs.Stats) => boolean): boolean {
  const name = path.basename(dir);
  return inFolder(root, path.dirname(dir), (at, recheck) => {
    const st = fs.lstatSync(at(name));
    if (!st.isDirectory() || (when && !when(st))) return false;
    recheck();
    fs.rmdirSync(at(name));
    return true;
  });
}

/**
 * Move the regular file `from` to `to`, both below `root`, creating the target's folders: a rename from one
 * confirmed folder into another. A file or link already at `to` is replaced, never written through.
 */
export function moveFileNoFollow(root: string, from: string, to: string): void {
  mkdirNoFollow(root, path.dirname(to));
  inFolder(root, path.dirname(from), (atFrom, recheckFrom) =>
    inFolder(root, path.dirname(to), (atTo, recheckTo) => {
      if (!fs.lstatSync(atFrom(path.basename(from))).isFile())
        throw new WorktreeLinkRefusal(from, "not a regular file");
      recheckFrom();
      recheckTo();
      fs.renameSync(atFrom(path.basename(from)), atTo(path.basename(to)));
    })
  );
}

/**
 * Make the folder `dir` below `root` (no-follow) and give it a `.gitignore` of `*` when it has no regular one.
 * A link or a hard link at the `.gitignore` is refused, never written through.
 */
export function ensureIgnoredFolderNoFollow(root: string, dir: string): void {
  mkdirNoFollow(root, dir);
  const present = inFolder(root, dir, (at) => fs.lstatSync(at(".gitignore"), { throwIfNoEntry: false }));
  if (present?.isFile() && present.nlink === 1) return;
  writeFileNoFollow(root, path.join(dir, ".gitignore"), "*\n");
}

/**
 * Run `act` and give a link refusal from it the full refusal text: the path, what sits there, that nothing was
 * written (or read) through it, and what to do. Any other error passes through unchanged.
 */
export function withLinkAdvice<T>(act: () => T, verb: "written" | "read" = "written"): T {
  try {
    return act();
  } catch (err) {
    if (isLinkRefusal(err)) {
      const what = (err as WorktreeLinkRefusal).what ?? "a symlink";
      err.message =
        `${err.link} is ${what}, so nothing was ${verb} through it. A worker may have planted it: remove ${err.link} ` +
        "(it is not Maestro's), then run the command again";
    }
    throw err;
  }
}
