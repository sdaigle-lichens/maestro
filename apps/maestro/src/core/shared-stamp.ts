// `191`: a file the host rewrites by rename (status.json, an epic's state.json) can stay at its old
// content inside a running Docker container, so a containerized worker that reads it, changes it and
// writes it back would overwrite the host's newer version. Every writer therefore leaves a stamp, an
// empty file named after the content it wrote, in a git-ignored `.stamps/` folder beside the file. A
// new name is always visible in the container, so the stamp list is current even when the file is not.
// In a container, a file whose content matches no stamp is stale and is refused, never rewritten.
//
// Twin: the stamp helpers in plugins/maestro/scripts/lib/maestro-tasks.cjs (hand-written, as that
// file is). The stamp name must stay identical; test/core/shared-stamp-191.test.ts compares them.
//
// `307`: also the one home of `sha256`, the full hex digest the install, the handoff-template sync and
// the report-template sync compare files and recorded hashes with, and (`308`) the agent-fork body
// hash, `hashAgentBody` in agent-fork-record.ts. It lives here because any bundle can carry this
// module: it reaches `fs`/`path`/`crypto`, human-review-gate.ts (no imports) and runtime-helpers.ts
// (`fs`/`path` only), and never `node:sqlite`.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isReviewFile } from "./human-review-gate.js";
import { hasAcceptanceCriteria, writeAtomic } from "./runtime-helpers.js";

export const STAMP_DIR = ".stamps";

/** The hex SHA-256 of `data`. Recorded hashes and seeds are compared against it: never change it. */
export function sha256(data: string | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/** `<file name>.<first 20 hex of sha256 of the text>`. */
export function stampName(file: string, text: string): string {
  return `${path.basename(file)}.${sha256(text).slice(0, 20)}`;
}

function stampsOf(file: string): string[] {
  const prefix = `${path.basename(file)}.`;
  try {
    return fs.readdirSync(path.join(path.dirname(file), STAMP_DIR)).filter((n) => n.startsWith(prefix));
  } catch {
    return [];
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

/** Writes `text` to `file` by rename and leaves its stamp: stamp first, rename, then prune the old ones. */
export function writeStamped(file: string, text: string): void {
  const dir = path.join(path.dirname(file), STAMP_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const ignore = path.join(dir, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  const mine = stampName(file, text);
  fs.writeFileSync(path.join(dir, mine), "");
  writeAtomic(file, text);
  for (const n of stampsOf(file)) if (n !== mine) fs.rmSync(path.join(dir, n), { force: true });
}

/** Stamps a file some other code just wrote (a merge's tracker write), without rewriting it. */
export function stampExisting(file: string): void {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return;
  }
  const dir = path.join(path.dirname(file), STAMP_DIR);
  const mine = stampName(file, text);
  const have = stampsOf(file);
  if (have.length === 1 && have[0] === mine) return; // already current: no write
  fs.mkdirSync(dir, { recursive: true });
  const ignore = path.join(dir, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  fs.writeFileSync(path.join(dir, mine), "");
  for (const n of stampsOf(file)) if (n !== mine) fs.rmSync(path.join(dir, n), { force: true });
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
    // new files and never need it.
    `To run this command, stop this worker and start it again with --resume (a new container sees the current file), ` +
    `or ask the epic manager to run the command on the host.`
  );
}

/** Throws the refusal when this is a container worker and `file` is stale. */
export function assertFreshShared(file: string, what: string, inContainer: boolean): void {
  if (inContainer && !isFreshShared(file)) throw new Error(staleSharedMessage(file, what));
}
