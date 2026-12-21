// `385`: the merge turn and the `tested` record as NEW files beside an epic's state.json, so a running
// Docker worker whose view of state.json is stale (the host replaced it by rename, which a container can keep
// showing as the old content) still learns the turn the host gave it and can record its suite run.
//
// - `.merge-turns/<seq>-<task>-<base>` and `.merge-turns/<seq>-<task>-released`: empty files whose NAME is
//   the data, like the 191 stamps. Written only on the host, under the epic's state lock, by claimMergeTurn
//   (a turn), releaseMergeTurn and finishWorker (a tombstone). `seq` is max+1 of the names present, never a
//   clock, and the newest valid name is the only one read. Older names are pruned on each write.
// - `.tested/<task>.json`: a stale container's test record, one per task, read by the host only for a task
//   whose recorded worker runtime is docker.
//
// Only the container-side gate (`mergeTurnOf` on a stale view) and `tested` read the turn files; host
// commands keep reading state.json. fs/path only; never imports epics.ts.

import fs from "node:fs";
import path from "node:path";

import { openCheckedFile } from "./descriptor-check.js";
import {
  createFileNoFollow,
  ensureIgnoredFolderNoFollow,
  readDirNoFollow,
  unlinkNoFollow,
  withLinkAdvice,
} from "./no-follow-fs.js";
import { parseTestRecord, type TestRecord } from "./merge-trust.js";

export const MERGE_TURNS_DIR = ".merge-turns";
export const TESTED_DIR = ".tested";

/** A task file name a turn or tested file may carry: short enough that `<seq>-<task>-<64 hex>` fits 255 bytes. */
const TASK_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,169}$/;
/** `<seq>-<task>-<base|released>`. The base holds no dash, so the last dash splits it from the task. */
const TURN_FILE = /^(\d{1,15})-([A-Za-z0-9][A-Za-z0-9._-]{0,169})-(released|[0-9a-f]{7,64})$/;
const SEQ_WIDTH = 12;
/** A test record is a few hundred bytes; anything larger is not one. */
const TESTED_MAX_BYTES = 64 * 1024;

/** A turn read from the files: the task and the handed base, or a tombstone (`base: null`). */
interface TurnName {
  seq: number;
  task: string;
  base: string | null;
  name: string;
}

function validTask(task: string): boolean {
  return TASK_NAME.test(task) && task !== "." && task !== "..";
}

/**
 * `.merge-turns/` and `.tested/`, each with a `.gitignore` of `*`. Made on the host before a container starts.
 * `387`: no-follow, with the scope folder as the root: a link planted as either folder or its `.gitignore` is
 * refused, never written through.
 */
export function ensureTurnRecordDirs(scopeDir: string): void {
  fs.mkdirSync(scopeDir, { recursive: true });
  withLinkAdvice(() => {
    for (const sub of [MERGE_TURNS_DIR, TESTED_DIR]) ensureIgnoredFolderNoFollow(scopeDir, path.join(scopeDir, sub));
  });
}

/**
 * `385`: `ensureTurnRecordDirs` for every epic and task scope that has a state.json. The launcher runs it
 * beside `stampSharedFiles`, before a container starts. Best effort per scope.
 */
export function ensureScopeTurnDirs(repoRoot: string): void {
  for (const folder of ["epics", "managed-tasks"]) {
    const scopes = path.join(repoRoot, ".claude", folder);
    let names: string[];
    try {
      names = fs.readdirSync(scopes);
    } catch {
      continue;
    }
    for (const name of names) {
      const dir = path.join(scopes, name);
      try {
        if (fs.lstatSync(path.join(dir, "state.json")).isFile()) ensureTurnRecordDirs(dir);
      } catch {
        // no state, or not writable: claimMergeTurn and recordTestRecord make the folders too
      }
    }
  }
}

/** The valid turn names in `.merge-turns/` (regular files only), newest first. A malformed name is ignored. */
function turnNames(scopeDir: string): TurnName[] {
  let entries: fs.Dirent[];
  try {
    // `387`: listed through a confirmed descriptor; a linked folder is refused, read here as no turn (fail closed).
    entries = readDirNoFollow(scopeDir, path.join(scopeDir, MERGE_TURNS_DIR)) ?? [];
  } catch {
    return [];
  }
  const out: TurnName[] = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const m = TURN_FILE.exec(e.name);
    if (!m || !validTask(m[2]!)) continue;
    out.push({ seq: Number(m[1]), task: m[2]!, base: m[3] === "released" ? null : m[3]!, name: e.name });
  }
  return out.sort((a, b) => b.seq - a.seq);
}

/**
 * The newest valid turn name, or null. Two names with the newest seq cannot both come from the host (it
 * allocates under the state lock), so a tie is read as no turn: fail closed.
 */
function newestTurnName(scopeDir: string): TurnName | null {
  const names = turnNames(scopeDir);
  if (!names.length) return null;
  if (names.length > 1 && names[1]!.seq === names[0]!.seq) return null;
  return names[0]!;
}

/**
 * The merge turn the files say is held: the newest valid file's task and base, with the file's time as
 * `at`. Null for no file, a tombstone, or a tie. The caller compares task and commit; this never falls
 * back to state.json.
 */
export function newestTurnFromFiles(scopeDir: string): { task: string; base: string; at: string } | null {
  const newest = newestTurnName(scopeDir);
  if (!newest || newest.base === null) return null;
  let at = "";
  try {
    at = fs.lstatSync(path.join(scopeDir, MERGE_TURNS_DIR, newest.name)).mtime.toISOString();
  } catch {
    return null;
  }
  return { task: newest.task, base: newest.base, at };
}

/**
 * Writes `<seq>-<task>-<tail>` with seq = max+1 of every numbered name present, then prunes the older ones.
 * `387`: the list, the create (exclusive) and each prune unlink go through the confirmed `.merge-turns` folder.
 */
function writeTurnName(scopeDir: string, task: string, tail: string): void {
  ensureTurnRecordDirs(scopeDir);
  const folder = path.join(scopeDir, MERGE_TURNS_DIR);
  withLinkAdvice(() => {
    let max = 0;
    for (const e of readDirNoFollow(scopeDir, folder) ?? []) {
      const m = /^(\d{1,15})-/.exec(e.name);
      if (m) max = Math.max(max, Number(m[1]));
    }
    const seq = max + 1;
    const name = `${String(seq).padStart(SEQ_WIDTH, "0")}-${task}-${tail}`;
    createFileNoFollow(scopeDir, path.join(folder, name), "");
    for (const old of turnNames(scopeDir)) {
      if (old.seq >= seq) continue;
      try {
        unlinkNoFollow(scopeDir, path.join(folder, old.name));
      } catch {
        // gone, or not removable: an older name is never read while a newer one exists
      }
    }
  });
}

/**
 * Host only, under the state lock, after claimMergeTurn's claim is ok: the turn as a new file. A task or
 * base outside the name grammar writes nothing, so a stale container sees no turn (fails closed).
 */
export function writeTurnFile(scopeDir: string, task: string, base: string): void {
  const sha = base.toLowerCase();
  if (!validTask(task) || !/^[0-9a-f]{7,64}$/.test(sha)) return;
  writeTurnName(scopeDir, task, sha);
}

/**
 * Host only, under the state lock: ends `task`'s turn in the files (`--release`, `finish-worker`). Written
 * only when the newest file is a live turn of this task; otherwise the files already show no turn for it.
 */
export function writeTurnTombstone(scopeDir: string, task: string): void {
  const newest = newestTurnName(scopeDir);
  if (!newest || newest.base === null || newest.task !== task) return;
  writeTurnName(scopeDir, task, "released");
}

/** A stale container's test record: `.tested/<task>.json`, `{task, commit, base, result, at}`, by rename. */
export function writeTestedFile(scopeDir: string, task: string, record: TestRecord): void {
  if (!validTask(task)) throw new Error(`"${task}" is not a task file name`);
  const folder = path.join(scopeDir, TESTED_DIR);
  fs.mkdirSync(folder, { recursive: true });
  const ignore = path.join(folder, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  const file = path.join(folder, `${task}.json`);
  const tmp = path.join(folder, `.${task}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, `${JSON.stringify({ task, ...record }, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

/**
 * The test record a container wrote as a file for `task`, or null. The folder must not be a link, the file
 * is opened no-follow as one regular single-link file under a size cap, its `task` must name this task,
 * and the rest must parse as a TestRecord. Anything else is null, never an error.
 */
export function readTestedFile(scopeDir: string, task: string): TestRecord | null {
  if (!validTask(task)) return null;
  const folder = path.join(scopeDir, TESTED_DIR);
  try {
    if (!fs.lstatSync(folder).isDirectory()) return null;
  } catch {
    return null;
  }
  const opened = openCheckedFile(path.join(folder, `${task}.json`));
  if (!opened.ok) return null;
  try {
    if (opened.stat.size > TESTED_MAX_BYTES) return null;
    const data = JSON.parse(fs.readFileSync(opened.fd, "utf8")) as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || data.task !== task) return null;
    const { task: _task, ...rest } = data;
    return parseTestRecord(rest);
  } catch {
    return null;
  } finally {
    fs.closeSync(opened.fd);
  }
}
