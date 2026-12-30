// `213`: the one definition of small runtime helpers that several modules used to carry their own copy
// of (a process probe, a blocking sleep, an atomic write, path resolution, shell quoting, a worktree's
// `gitdir` line, a task's file stem, the task-body heading test).
//
// `fs`/`path`/`crypto` only: no `child_process`, no `node:sqlite`, no project import, so every plugin bundle can
// carry it and no import cycle can run through it.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// ── processes ───────────────────────────────────────────────────────────────────────────────────

/**
 * True while `pid` exists. EPERM (it exists, owned by someone else) counts as alive; only ESRCH means
 * gone. A pid of 1 or less is never alive: 0 and negatives would probe a process group, and 1 is init
 * (launchd on macOS, docker-init in a worker container, which runs with `--init`), never a Maestro
 * session or worker. A heartbeat or lock owner orphaned to pid 1 therefore counts as gone.
 */
export function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Block the thread for `ms` milliseconds (for a lock wait in a synchronous script). */
export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// ── files ───────────────────────────────────────────────────────────────────────────────────────

/**
 * Write `text` to `file` through a temp file in the same folder and a rename, creating the folder first.
 * A failed write or rename leaves `file` as it was and removes the temp file (`319`), then rethrows.
 */
export function writeAtomic(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`; // `451`: unique to this write
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // Nothing more to undo: the original error is the one to report.
    }
    throw err;
  }
}

/** `realpath` of `p`, or `path.resolve(p)` when it does not exist or cannot be resolved. */
export function realPathOrResolved(p: string): string {
  try {
    return fs.realpathSync(path.resolve(p));
  } catch {
    return path.resolve(p);
  }
}

/**
 * The write guards' resolver: `p` through symlinks even when its tail does not exist yet (the realpath
 * of the deepest existing ancestor plus the rest). A dangling symlink or an unreadable ancestor answers
 * null: its target is unknowable, so a write there can never be proven to stay inside a lane. Unlike
 * `realPathOrResolved`, it never falls back to the unresolved path.
 */
export function realResolve(p: string): string | null {
  let cur = path.resolve(p);
  const tail: string[] = [];
  for (;;) {
    let exists = true;
    try {
      fs.lstatSync(cur);
    } catch {
      exists = false;
    }
    if (exists) {
      try {
        return path.join(fs.realpathSync(cur), ...tail);
      } catch {
        return null;
      }
    }
    const parent = path.dirname(cur);
    if (parent === cur) return path.join(cur, ...tail);
    tail.unshift(path.basename(cur));
    cur = parent;
  }
}

// ── git worktrees ───────────────────────────────────────────────────────────────────────────────

/**
 * The admin folder a linked worktree's `.git` FILE names (`gitdir: <path>`), resolved against the
 * checkout. Null when `.git` is missing, a folder (a main checkout), unreadable or has no `gitdir` line.
 * The file is writable by whoever works in the checkout: a caller that trusts the answer checks it.
 */
export function gitdirOf(checkout: string): string | null {
  const gitEntry = path.join(checkout, ".git");
  try {
    if (!fs.statSync(gitEntry).isFile()) return null;
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(gitEntry, "utf8"));
    return m ? path.resolve(checkout, m[1] as string) : null;
  } catch {
    return null;
  }
}

// ── tasks ───────────────────────────────────────────────────────────────────────────────────────

/** A task file's stem: `.../213-name.md` gives `213-name`. */
export function taskStem(task: string): string {
  return path.basename(task).replace(/\.md$/, "");
}

/** Whether a task file's text has the `## Acceptance criteria` heading that makes it a task body. */
export function hasAcceptanceCriteria(text: string): boolean {
  return /^##\s+Acceptance criteria/im.test(text);
}

// ── shell quoting ───────────────────────────────────────────────────────────────────────────────

/** POSIX single-quote a value, always: for generated commands whose shape a reader relies on. */
export function shellQuoteAlways(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** A value bare when it holds only safe characters, else single-quoted: for `!` commands a user reads. */
export function shellQuoteIfNeeded(value: string): string {
  return /^[A-Za-z0-9_./@:=+-]+$/.test(value) ? value : shellQuoteAlways(value);
}
