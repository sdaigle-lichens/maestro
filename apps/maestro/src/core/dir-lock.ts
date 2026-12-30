// A short lock folder next to the state it guards, shared by the epic state (`epics.ts`, `171`/`387`) and a
// session's `session.json` (`session-state.ts`, `451`). Taken by an exclusive `mkdir`; the holder then writes an owner
// file inside it (a token, its pid, host, pid namespace and process start time) and releases the lock only while
// that token is still its own.
//
// Only a DEAD holder's lock is broken (`451`): a live holder keeps it however long it holds (a slow copy of a
// session folder included). A holder on this host and in this pid namespace is judged by its pid (gone, or reused by
// a process started at another time: dead). A holder that cannot be judged from here (another host or container,
// another pid namespace) counts as alive until its lock is `unjudgedMs` old (10 minutes by default). A lock with no
// readable owner (its holder died between the `mkdir` and the owner write, a lock left by an older copy, a planted
// owner link or hard link) is broken once it is `staleMs` old. A breaker renames the lock aside before removing it and
// checks it moved the lock it judged, so it never removes a lock a new holder took meanwhile. A waiter waits at most
// `waitMs`, then `DirLockBusyError` is thrown and nothing ran: it never takes a held lock.
//
// Every act goes through the lock's parent folder, confirmed no-follow below `root` (`no-follow-fs.ts`), and through a
// descriptor of the lock folder opened no-follow inside it: the lock folder itself is never confirmed by its own path.
// `451`: Docker Desktop's file sharing can name a folder just created through a bind mount by its backing path, so a
// held or new lock confirmed by path read as "a symlink" and a command failed instead of waiting. A link planted as the
// lock folder is never written, read or emptied through: it reads as a held lock until `staleMs`, then is unlinked. The
// lock folder's parent must exist: nothing here creates it (a session's folder deleted by the sweep stays deleted).
//
// `fs`/`path`/`os`/`crypto` only, so any bundle can carry it.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { errCode, inFolder, procFd, removeNoFollow, withLinkAdvice } from "./no-follow-fs.js";
import { sleepSync } from "./runtime-helpers.js";

/** The lock could not be taken within the wait: another writer holds it. Nothing ran. */
export class DirLockBusyError extends Error {
  readonly lock: string;
  constructor(lock: string, what: string) {
    super(`${what} is locked by another writer (${lock}); nothing was written. Run the command again.`);
    this.name = "DirLockBusyError";
    this.lock = lock;
  }
}

/** Is `err` a `DirLockBusyError`? By name, so it holds across bundle copies. */
export function isDirLockBusy(err: unknown): err is DirLockBusyError {
  return !!err && typeof err === "object" && (err as Error).name === "DirLockBusyError";
}

/** A holder that cannot be judged from here counts as alive until its lock is this old. */
export const DIR_LOCK_UNJUDGED_MS = 10 * 60_000;

export interface DirLockOptions {
  /** How long to wait for a held lock before giving up. */
  waitMs: number;
  /** A lock with no readable owner (a holder that died before writing it, a planted entry) older than this is broken. */
  staleMs: number;
  /** A holder that cannot be judged from here (another host, container or pid namespace) counts as alive until then. */
  unjudgedMs?: number;
  /** What the lock guards, for the busy error ("epic", "session state <file>"). */
  what: string;
  /** Poll interval while waiting. */
  pollMs?: number;
}

/** A held lock: `release()` removes it while its owner token is still this holder's. */
export interface HeldDirLock {
  lock: string;
  release(): void;
}

interface Owner {
  token: string;
  pid: number;
  host: string;
  pidns: string;
  start: string;
}

const OWNER = "owner";
const NOFOLLOW = fs.constants.O_NOFOLLOW ?? 0;

/** A process's start time on Linux (`/proc/<pid>/stat` field 22), or "" when it cannot be read. */
function processStart(pid: number): string {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    return stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19] ?? "";
  } catch {
    return "";
  }
}

let selfCache: Omit<Owner, "token"> | undefined;
function self(): Omit<Owner, "token"> {
  if (!selfCache) {
    let pidns = "";
    try {
      pidns = fs.readlinkSync("/proc/self/ns/pid");
    } catch {
      // no /proc (macOS): one pid namespace
    }
    selfCache = { pid: process.pid, host: os.hostname(), pidns, start: processStart(process.pid) };
  }
  return selfCache;
}

/** Whether the owner's process still runs: "unknown" when it is on another host, container or pid namespace. */
function holderState(owner: Owner): "alive" | "dead" | "unknown" {
  const me = self();
  if (owner.host !== me.host || owner.pidns !== me.pidns) return "unknown";
  try {
    process.kill(owner.pid, 0);
  } catch (err) {
    if (errCode(err) === "ESRCH") return "dead";
    // EPERM: it runs, as another user
  }
  if (owner.start && me.start) {
    const now = processStart(owner.pid);
    if (now && now !== owner.start) return "dead"; // the pid was reused
  }
  return "alive";
}

function parseOwner(text: string): Owner | null {
  try {
    const o = JSON.parse(text) as Partial<Owner>;
    if (
      o &&
      typeof o.token === "string" &&
      typeof o.pid === "number" &&
      Number.isInteger(o.pid) &&
      o.pid > 0 &&
      typeof o.host === "string" &&
      typeof o.pidns === "string" &&
      typeof o.start === "string"
    )
      return o as Owner;
  } catch {
    // not an owner this code wrote (an older copy's plain token, a planted file)
  }
  return null;
}

interface LockView {
  /** Nothing at the lock's name. */
  gone?: true;
  /** Something other than a folder (a planted link or file) sits at the lock's name. */
  foreign?: true;
  owner: Owner | null;
  ageMs: number;
}

/**
 * Run `fn` with the lock folder `lock` opened no-follow through its confirmed parent: `p(name)` names an entry inside it
 * through that descriptor (Linux) or by path (macOS, the narrowed race `no-follow-fs` accepts). `undefined` when
 * nothing is at the lock's name, or it changed between the open and the check; `foreign` when it is no folder.
 */
function inLockDir<T>(
  root: string,
  lock: string,
  fn: (p: (name: string) => string, st: fs.Stats, at: (name: string) => string) => T
): T | undefined | "foreign" {
  const name = path.basename(lock);
  return inFolder(root, path.dirname(lock), (at) => {
    let dfd: number;
    try {
      dfd = fs.openSync(at(name), fs.constants.O_RDONLY | (fs.constants.O_DIRECTORY ?? 0) | NOFOLLOW);
    } catch (err) {
      if (errCode(err) === "ENOENT") return undefined;
      if (errCode(err) === "ELOOP" || errCode(err) === "ENOTDIR") return "foreign";
      throw err;
    }
    try {
      const st = fs.fstatSync(dfd);
      const now = fs.lstatSync(at(name), { throwIfNoEntry: false });
      if (!now || now.dev !== st.dev || now.ino !== st.ino) return undefined;
      return fn(procFd() ? (n) => `/proc/self/fd/${dfd}/${n}` : (n) => path.join(lock, n), st, at);
    } finally {
      fs.closeSync(dfd);
    }
  });
}

/** The owner file read no-follow (a regular file with one link), or null. */
function readOwnerAt(file: string): Owner | null {
  let fd: number;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | NOFOLLOW | (fs.constants.O_NONBLOCK ?? 0));
  } catch {
    return null;
  }
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || st.size > 4096) return null;
    return parseOwner(fs.readFileSync(fd, "utf8"));
  } finally {
    fs.closeSync(fd);
  }
}

/** What is at the lock's name now. */
function viewLock(root: string, lock: string): LockView {
  const seen = inLockDir(root, lock, (p, st) => ({ owner: readOwnerAt(p(OWNER)), ageMs: Date.now() - st.mtimeMs }));
  if (seen === undefined) {
    // gone, or replaced between the open and the check: look again on the next round
    return fs.lstatSync(lock, { throwIfNoEntry: false })
      ? { owner: null, ageMs: 0 }
      : { gone: true, owner: null, ageMs: 0 };
  }
  if (seen === "foreign") {
    const st = fs.lstatSync(lock, { throwIfNoEntry: false });
    return st ? { foreign: true, owner: null, ageMs: Date.now() - st.mtimeMs } : { gone: true, owner: null, ageMs: 0 };
  }
  return seen;
}

/** Whether the lock seen is a dead holder's (see the header). */
function isDead(seen: LockView, opts: DirLockOptions): boolean {
  if (seen.gone) return false;
  if (!seen.owner) return seen.ageMs > opts.staleMs;
  const state = holderState(seen.owner);
  if (state === "dead") return true;
  if (state === "alive") return false;
  return seen.ageMs > (opts.unjudgedMs ?? DIR_LOCK_UNJUDGED_MS);
}

/** Remove the lock folder (or the planted entry) at `lock`: its plain entries, then the folder, never following a link. */
function removeLockEntry(root: string, lock: string): void {
  const done = inLockDir(root, lock, (p, _st, at) => {
    for (const entry of fs.readdirSync(p("."), { withFileTypes: true })) {
      if (entry.isDirectory()) removeNoFollow(root, path.join(lock, entry.name));
      else fs.unlinkSync(p(entry.name));
    }
    try {
      fs.rmdirSync(at(path.basename(lock)));
    } catch (err) {
      if (errCode(err) !== "ENOENT") throw err;
    }
    return true;
  });
  if (done === "foreign")
    inFolder(root, path.dirname(lock), (at) => {
      try {
        fs.unlinkSync(at(path.basename(lock)));
      } catch (err) {
        if (errCode(err) !== "ENOENT") throw err;
      }
    });
}

/**
 * Break the lock judged dead as `seen`: rename it aside, check the renamed one is still the one judged (same owner
 * token, or still no owner), and only then remove it. A lock a new holder took between the judgement and the rename is
 * put back.
 */
function breakLock(root: string, lock: string, seen: LockView): void {
  const dir = path.dirname(lock);
  const aside = path.join(dir, `${path.basename(lock)}.broken-${process.pid}-${crypto.randomBytes(4).toString("hex")}`);
  const moved = inFolder(root, dir, (at) => {
    try {
      fs.renameSync(at(path.basename(lock)), at(path.basename(aside)));
      return true;
    } catch (err) {
      if (errCode(err) === "ENOENT") return false;
      throw err;
    }
  });
  if (!moved) return;
  const now = viewLock(root, aside);
  const same = !!now.foreign === !!seen.foreign && (now.owner?.token ?? null) === (seen.owner?.token ?? null);
  if (!same) {
    inFolder(root, dir, (at) => {
      try {
        fs.renameSync(at(path.basename(aside)), at(path.basename(lock)));
      } catch {
        // a newer lock took the name meanwhile: the one moved aside is removed below like a dead one
      }
    });
    if (fs.lstatSync(aside, { throwIfNoEntry: false }) === undefined) return;
  }
  removeLockEntry(root, aside);
}

/** `mkdir` of the folder `dir` below `root`, failing `EEXIST` when anything (a link included) is there. */
function mkdirExclusiveNoFollow(root: string, dir: string): void {
  withLinkAdvice(() => inFolder(root, path.dirname(dir), (at) => fs.mkdirSync(at(path.basename(dir)))));
}

/** Take the lock folder `lock` (below `root`; its parent must exist), waiting at most `opts.waitMs`. */
export function acquireDirLock(root: string, lock: string, opts: DirLockOptions): HeldDirLock {
  const owner: Owner = { token: crypto.randomBytes(12).toString("hex"), ...self() };
  const start = Date.now();
  for (;;) {
    let made = false;
    try {
      mkdirExclusiveNoFollow(root, lock);
      made = true;
    } catch (err) {
      if (errCode(err) !== "EEXIST") throw err;
    }
    if (made) {
      let written: boolean | undefined | "foreign";
      try {
        written = inLockDir(root, lock, (p) => {
          const fd = fs.openSync(
            p(OWNER),
            fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | NOFOLLOW,
            0o644
          );
          try {
            fs.writeFileSync(fd, JSON.stringify(owner));
          } finally {
            fs.closeSync(fd);
          }
          return true;
        });
      } catch (err) {
        try {
          removeLockEntry(root, lock); // never leave a lock folder this writer made without its owner
        } catch {
          // left for the next writer to break once it is stale
        }
        throw err;
      }
      if (written === true) break;
      // the folder made was replaced before its owner was written: try again
    } else {
      const seen = viewLock(root, lock);
      if (isDead(seen, opts)) {
        try {
          breakLock(root, lock, seen);
        } catch {
          // another writer broke or released it first: try again
        }
      }
    }
    if (Date.now() - start > opts.waitMs) throw new DirLockBusyError(lock, opts.what);
    sleepSync(opts.pollMs ?? 15);
  }
  return {
    lock,
    release() {
      try {
        if (viewLock(root, lock).owner?.token === owner.token) removeLockEntry(root, lock);
      } catch {
        // the lock is gone, or not ours: nothing to remove
      }
    },
  };
}

/** Run `fn` while holding the lock folder `lock` below `root` (see `acquireDirLock`). */
export function withDirLock<T>(root: string, lock: string, opts: DirLockOptions, fn: () => T): T {
  const held = acquireDirLock(root, lock, opts);
  try {
    return fn();
  } finally {
    held.release();
  }
}
