// `191`: a file the host rewrites by rename (status.json, an epic's state.json) can stay at its old
// content inside a running Docker container, so a containerized worker that reads it, changes it and
// writes it back would overwrite the host's newer version. Every writer therefore leaves a stamp, a
// file named after the content it wrote (empty before `391`, a copy of that content since), in a git-ignored
// `.stamps/` folder beside the file. A
// new name is always visible in the container, so the stamp list is current even when the file is not.
// In a container, a file whose content matches no stamp is stale and is refused, never rewritten.
//
// Twin: the stamp helpers in plugins/maestro/scripts/lib/maestro-tasks.cjs (hand-written, as that
// file is). The stamp name must stay identical; test/core/shared-stamp-191.test.ts compares them.
//
// `391`: each stamp also carries a copy of the text it names. A stamp is a NEW name, so a running container reads
// its current content even when the stamped file itself still shows the old text; `readCurrentShared` reads that
// copy (only when it hashes to its own name) in place of a stale view, so a container command that writes the
// file back does so from the host's latest text instead of refusing. No copy, several stamps, or a copy that does
// not match its name still refuses (fail closed).
//
// `307`: also the one home of `sha256`, the full hex digest the install, the handoff-template sync and
// the report-template sync compare files and recorded hashes with, and (`308`) the agent-fork body
// hash, `hashAgentBody` in agent-fork-record.ts. It lives here because any bundle can carry this
// module: it reaches `fs`/`path`/`crypto`, human-review-gate.ts (no imports) and runtime-helpers.ts
// (`fs`/`path` only), and never `node:sqlite`.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { openCheckedFile } from "./descriptor-check.js";
import { isReviewFile } from "./human-review-gate.js";
import {
  ensureIgnoredFolderNoFollow,
  inFolder,
  isLinkRefusal,
  readDirNoFollow,
  removeNoFollow,
  withLinkAdvice,
  writeAtomicNoFollow,
  writeFileNoFollow,
  WorktreeLinkRefusal,
} from "./no-follow-fs.js";
import { hasAcceptanceCriteria } from "./runtime-helpers.js";

export const STAMP_DIR = ".stamps";

/** `391`: the largest stamp copy read; a larger stamp is never taken as a copy (fail closed). */
const STAMP_COPY_MAX_BYTES = 16 * 1024 * 1024;

/** The hex SHA-256 of `data`. Recorded hashes and seeds are compared against it: never change it. */
export function sha256(data: string | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/** `<file name>.<first 20 hex of sha256 of the text>`. */
export function stampName(file: string, text: string): string {
  return `${path.basename(file)}.${sha256(text).slice(0, 20)}`;
}

/**
 * `file`'s stamp names. `387`: listed through the confirmed stamp folder, and each name with `file`'s prefix is
 * checked by `lstat` there: a stamp is a regular file with one link (empty before `391`, the copy since), so a symlink, a hard link or anything
 * else under a stamp name is refused (the refusal names it and what to do), never counted as a stamp. A planted
 * link at the current stamp's name would otherwise make a stale file read as fresh, or stop `stampExisting`.
 * No stamp folder is no stamps; any other error reads as none, as before.
 */
function stampsOf(file: string): string[] {
  const root = path.dirname(file);
  const dir = path.join(root, STAMP_DIR);
  const prefix = `${path.basename(file)}.`;
  try {
    return withLinkAdvice(
      () =>
        inFolder(root, dir, (at) => {
          const names = fs.readdirSync(at(".")).filter((n) => n.startsWith(prefix));
          for (const name of names) {
            const st = fs.lstatSync(at(name));
            const where = path.join(dir, name);
            if (st.isSymbolicLink()) throw new WorktreeLinkRefusal(where);
            if (!st.isFile()) throw new WorktreeLinkRefusal(where, "not a regular file");
            if (st.nlink > 1) throw new WorktreeLinkRefusal(where, "a hard link");
          }
          return names;
        }),
      "read"
    );
  } catch (err) {
    if (isLinkRefusal(err)) throw err;
    return []; // no stamp folder, or unreadable: none, as before
  }
}

/**
 * Whether `file` holds what the last stamped writer wrote. True when nothing was ever stamped (an
 * older host version wrote it: nothing to compare against) or the file is absent.
 */
export function isFreshShared(file: string): boolean {
  const stamps = stampsOf(file);
  if (stamps.length === 0) return true;
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return true;
  }
  return stamps.includes(stampName(file, text));
}

// `387`: a container can write the folder of a stamped file (the tracker's, an epic's) through its bind mount,
// and the stamp folder's name is predictable, so every write below goes through the no-follow acts of
// no-follow-fs.ts with the file's own folder as the root: a link (or a hard link) planted as the stamp folder,
// its `.gitignore` or a stamp is refused, never written through, and the file itself is renamed over, never
// written through. Only the folders above the file's folder are trusted.

/** `391`: the stamp `name` of `file` is a single-link regular file of `bytes` bytes (it already carries the copy). */
function stampHolds(file: string, name: string, bytes: number): boolean {
  const root = path.dirname(file);
  try {
    const st = inFolder(root, path.join(root, STAMP_DIR), (at) => fs.lstatSync(at(name), { throwIfNoEntry: false }));
    return !!st && st.isFile() && st.nlink === 1 && st.size === bytes;
  } catch {
    return false;
  }
}

/**
 * Leaves `file`'s stamp `mine`, carrying `text` (`391`), in its stamp folder, then removes its other stamps. All
 * no-follow. A stamp that already carries the text is left as it is: a container never reads half a rewrite.
 */
function putStamp(file: string, mine: string, text: string, before: () => void = () => {}): void {
  const root = path.dirname(file);
  const dir = path.join(root, STAMP_DIR);
  withLinkAdvice(() => {
    ensureIgnoredFolderNoFollow(root, dir);
    if (!stampHolds(file, mine, Buffer.byteLength(text))) writeFileNoFollow(root, path.join(dir, mine), text);
    before();
    const prefix = `${path.basename(file)}.`;
    for (const e of readDirNoFollow(root, dir) ?? [])
      if (e.name.startsWith(prefix) && e.name !== mine) removeNoFollow(root, path.join(dir, e.name));
  });
}

/** Writes `text` to `file` by rename and leaves its stamp: stamp first, rename, then prune the old ones. */
export function writeStamped(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  putStamp(file, stampName(file, text), text, () => writeAtomicNoFollow(path.dirname(file), file, text));
}

/** Stamps a file some other code just wrote (a merge's tracker write), without rewriting it. */
export function stampExisting(file: string): void {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return;
  }
  const mine = stampName(file, text);
  const have = stampsOf(file);
  // already current, copy included: no write. `391`: an older stamp with no copy gets one.
  if (have.length === 1 && have[0] === mine && stampHolds(file, mine, Buffer.byteLength(text))) return;
  putStamp(file, mine, text);
}

/**
 * The task files in a tasks folder: `NNN-*.md` with an `## Acceptance criteria` section. Review files
 * and a worker's side files are not tasks, and a container may write them, so they are never stamped.
 */
export function taskBodyFiles(tasksDir: string): string[] {
  let names: string[];
  try {
    names = fs.readdirSync(tasksDir);
  } catch {
    return [];
  }
  return names
    .filter((n) => /^\d+-.+\.md$/.test(n) && !isReviewFile(n))
    .sort((a, b) => a.localeCompare(b))
    .filter((n) => {
      try {
        return hasAcceptanceCriteria(fs.readFileSync(path.join(tasksDir, n), "utf8"));
      } catch {
        return false;
      }
    })
    .map((n) => path.join(tasksDir, n));
}

/**
 * `200`: stamps every task body as it is now. A task file is edited by hand (a `## Manager direction`
 * the manager adds) as often as by a writer, so no writer can be relied on to stamp it: the host
 * stamps them whenever it writes the tracker, when a git command finishes and when a container is
 * launched. A host-only call; a container never stamps.
 */
export function stampTaskBodies(tasksDir: string): string[] {
  const files = taskBodyFiles(tasksDir);
  for (const f of files) stampExisting(f);
  return files;
}

/** Throws the stale refusal for the first task body that matches no stamp, when this is a container worker. */
export function assertFreshTaskBodies(tasksDir: string, inContainer: boolean): void {
  if (!inContainer) return;
  for (const f of taskBodyFiles(tasksDir)) {
    assertFreshShared(f, `the task file ${path.basename(f)}`, true);
  }
}

/**
 * Stamps the current tracker, every epic's and (`235`) every task scope's state.json and (`200`) every task body. The launcher calls it before a container
 * starts, so a file the host changed without a stamped write (a `git pull`) does not make the new
 * container refuse. Returns the files it stamped.
 */
export function stampSharedFiles(repoRoot: string): string[] {
  const files = [path.join(repoRoot, ".claude", "maestro-tasks", "status.json")];
  for (const folder of ["epics", "managed-tasks"]) {
    const scopes = path.join(repoRoot, ".claude", folder);
    try {
      for (const e of fs.readdirSync(scopes)) files.push(path.join(scopes, e, "state.json"));
    } catch {
      // no such folder
    }
  }
  const done: string[] = [];
  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    stampExisting(f);
    done.push(f);
  }
  done.push(...stampTaskBodies(path.join(repoRoot, ".claude", "maestro-tasks")));
  return done;
}

/** The refusal a containerized command prints when `file` is stale; names the way out. */
export function staleSharedMessage(file: string, what: string): string {
  return (
    `${what} (${file}) is out of date in this container: the host changed it after this container started, ` +
    `and the container still shows the old content. Nothing was written, so the host's version is safe. ` +
    // `386`: this refusal is for a command that writes the shared file; the merge turn and approvals are read from
    // new files and never need it. `391`: nor do `done`, `post-mortem-add` and `approval-request --unreachable`,
    // which read the stamp's copy; this text is left for a stale view with no valid copy.
    `To run this command, stop this worker and start it again with --resume (a new container sees the current file), ` +
    `or ask the epic manager to run the command on the host.`
  );
}

/**
 * `391`: the copy the one stamp of `file` carries, or null. Null for no stamp or several (a write in progress, or
 * a stamp planted beside the host's), a stamp that is not a single-link regular file, one over the size cap, and
 * a copy whose hash does not give the stamp's own name (an older host's empty stamp, a forged or half-written
 * copy). A link at the stamp folder or a stamp throws the 387 link refusal, as `isFreshShared` does.
 */
function stampCopy(file: string): string | null {
  const names = stampsOf(file);
  if (names.length !== 1) return null;
  const name = names[0]!;
  const opened = openCheckedFile(path.join(path.dirname(file), STAMP_DIR, name));
  if (!opened.ok) return null;
  try {
    if (opened.stat.size > STAMP_COPY_MAX_BYTES) return null;
    const text = fs.readFileSync(opened.fd, "utf8");
    return stampName(file, text) === name ? text : null;
  } catch {
    return null;
  } finally {
    fs.closeSync(opened.fd);
  }
}

/**
 * `391`: the text `file` holds as the host last wrote it, or null when it does not exist (or cannot be read).
 * On the host, or in a container whose view matches a stamp, that is the file itself. In a container whose
 * view is stale it is the copy the file's one stamp carries (`stampCopy`); with no valid copy it throws the
 * stale refusal (`staleSharedMessage`), so nothing is written from an old view. A caller that writes the file
 * back reads it through this under the same lock the host writes it under, where one stamp is the rule.
 */
export function readCurrentShared(file: string, what: string, inContainer: boolean): string | null {
  if (inContainer && !isFreshShared(file)) {
    const copy = stampCopy(file);
    if (copy === null) throw new Error(staleSharedMessage(file, what));
    return copy;
  }
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/** Throws the refusal when this is a container worker and `file` is stale. */
export function assertFreshShared(file: string, what: string, inContainer: boolean): void {
  if (inContainer && !isFreshShared(file)) throw new Error(staleSharedMessage(file, what));
}
