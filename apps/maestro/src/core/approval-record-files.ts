// `386`: approval records and pending escalations as NEW numbered files, so a running Docker worker whose view of a
// renamed-over file is stale (the host replaces a file by rename, and a container can keep showing the old content)
// still reads the host's latest record. Directory listings are fresh in a container (`385`); a replaced file's
// content is not.
//
// - `<keyDir>/<stop>/<seq>-<commit>.json` (`<seq>-nocommit.json` when the commit is not a hex SHA) holds one record's
//   text; `<seq>-tombstone` (empty) is a delete. Pending escalations use `<keyDir>/<stop>.escalation/` the same way.
// - Written on the host only, under a lock beside the folder. `seq` is max+1 of the numbered names present, never a
//   clock; older names are pruned on each write. A record appears under its final name in one rename, never part-written.
// - Readers trust only the newest numbered name. A tie at the newest seq, a name outside the grammar, a link, a file
//   with more than one link or over the size cap is `bad`; the caller reads it as not approved. Never an older file.
//
// fs/path only (plus the shared descriptor check); never imports manager-approval.ts.

import fs from "node:fs";
import path from "node:path";

import { openCheckedFile } from "./descriptor-check.js";
import { sleepSync } from "./runtime-helpers.js";

const SEQ_WIDTH = 12;
/** `<seq>-<commit>.json`: the commit is a lower-case SHA, or `nocommit` for a record whose commit is not one. */
const RECORD_NAME = /^(\d{1,15})-([0-9a-f]{7,64}|nocommit)\.json$/;
const TOMBSTONE_NAME = /^(\d{1,15})-tombstone$/;
/** Any name the store numbers: a name starting `<digits>-` counts toward seq, whatever follows. */
const NUMBERED = /^(\d{1,15})-/;
/** A record is a few hundred bytes; anything larger is not one. */
const RECORD_MAX_BYTES = 64 * 1024;
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 10_000;

/** The newest numbered file in a record folder. */
export type NewestRecord =
  | { kind: "none" }
  | { kind: "tombstone"; seq: number }
  | { kind: "record"; seq: number; slot: string; text: string }
  | { kind: "bad"; why: string };

/**
 * True inside a Docker worker: the same rule as `isContainerWorker` (worker-runtime.ts), which this module cannot
 * import (worker-runtime imports manager-approval, which imports this).
 */
export function isContainerView(env: Record<string, string | undefined> = process.env): boolean {
  return env.MAESTRO_WORKER_RUNTIME?.trim().toLowerCase() === "docker";
}

/** The commit part of a record's name: its lower-case SHA, or `nocommit`. */
export function commitSlot(commit: unknown): string {
  const c = typeof commit === "string" ? commit.trim().toLowerCase() : "";
  return /^[0-9a-f]{7,64}$/.test(c) ? c : "nocommit";
}

/**
 * The newest numbered file in `folder`: `none` for no folder or no numbered name, else that one name only. Anything
 * that is not a plain record or tombstone under the grammar is `bad`, never a reason to look at an older name.
 */
export function newestRecordFile(folder: string): NewestRecord {
  try {
    if (!fs.lstatSync(folder).isDirectory()) return { kind: "bad", why: "the record folder is not a folder" };
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ENOENT"
      ? { kind: "none" }
      : { kind: "bad", why: "the record folder cannot be read" };
  }
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch {
    return { kind: "bad", why: "the record folder cannot be listed" };
  }
  let newest: { seq: number; name: string } | null = null;
  let tie = false;
  for (const name of names) {
    const m = NUMBERED.exec(name);
    if (!m) continue;
    const seq = Number(m[1]);
    if (!newest || seq > newest.seq) {
      newest = { seq, name };
      tie = false;
    } else if (seq === newest.seq) tie = true;
  }
  if (!newest) return { kind: "none" };
  // Two names with the newest seq cannot both come from the host, which numbers under its lock: fail closed.
  if (tie) return { kind: "bad", why: "two record files share the newest number" };
  const file = path.join(folder, newest.name);
  if (TOMBSTONE_NAME.test(newest.name)) {
    try {
      if (!fs.lstatSync(file).isFile()) return { kind: "bad", why: "the newest record file is not a file" };
    } catch {
      return { kind: "bad", why: "the newest record file cannot be read" };
    }
    return { kind: "tombstone", seq: newest.seq };
  }
  const m = RECORD_NAME.exec(newest.name);
  if (!m) return { kind: "bad", why: `the newest record file's name "${newest.name}" is not a record name` };
  const opened = openCheckedFile(file);
  if (!opened.ok) return { kind: "bad", why: "the newest record file is not one plain file" };
  try {
    if (opened.stat.size > RECORD_MAX_BYTES) return { kind: "bad", why: "the newest record file is too large" };
    return { kind: "record", seq: newest.seq, slot: m[2]!, text: fs.readFileSync(opened.fd, "utf8") };
  } catch {
    return { kind: "bad", why: "the newest record file cannot be read" };
  } finally {
    fs.closeSync(opened.fd);
  }
}

/** Runs `fn` holding `<folder>.lock` (a directory with an owner token; a lock older than 30 s is broken). */
function withRecordLock<T>(folder: string, fn: () => T): T {
  const lock = `${folder}.lock`;
  const owner = path.join(lock, "owner");
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const start = Date.now();
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  for (;;) {
    try {
      fs.mkdirSync(lock);
      fs.writeFileSync(owner, token);
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) fs.rmSync(lock, { recursive: true, force: true });
      } catch {
        // released between our mkdir and this stat: retry
      }
      if (Date.now() - start > LOCK_WAIT_MS)
        throw new Error(`the approval record is locked by another writer (${lock})`);
      sleepSync(15);
    }
  }
  try {
    return fn();
  } finally {
    let mine = false;
    try {
      mine = fs.readFileSync(owner, "utf8") === token;
    } catch {
      // broken as stale and released by its next holder: nothing of ours to remove
    }
    if (mine) fs.rmSync(lock, { recursive: true, force: true });
  }
}

/**
 * Host only: writes the next numbered file in `folder`, `<seq>-<slot>.json` holding `text`, or a `<seq>-tombstone`
 * when `text` is null, then prunes every older numbered name. Returns the written file.
 */
export function writeRecordFile(folder: string, text: string | null, commit?: unknown): string {
  return withRecordLock(folder, () => {
    fs.mkdirSync(folder, { recursive: true });
    let max = 0;
    for (const n of fs.readdirSync(folder)) {
      const m = NUMBERED.exec(n);
      if (m) max = Math.max(max, Number(m[1]));
    }
    const seq = max + 1;
    const stem = String(seq).padStart(SEQ_WIDTH, "0");
    const name = text === null ? `${stem}-tombstone` : `${stem}-${commitSlot(commit)}.json`;
    const file = path.join(folder, name);
    if (text === null) fs.writeFileSync(file, "", { flag: "wx" });
    else {
      // Written aside, then renamed in: a reader never sees the final name part-written. Under the lock the
      // name is new (max+1), so nothing is replaced.
      const tmp = path.join(folder, `.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`);
      fs.writeFileSync(tmp, text, { flag: "wx" });
      if (fs.existsSync(file)) {
        fs.rmSync(tmp, { force: true });
        throw new Error(`approval record ${file} already exists`);
      }
      fs.renameSync(tmp, file);
    }
    for (const n of fs.readdirSync(folder)) {
      const m = NUMBERED.exec(n);
      if (m && Number(m[1]) < seq) fs.rmSync(path.join(folder, n), { recursive: true, force: true });
    }
    return file;
  });
}

/** Host only: a tombstone, written only when the newest file is not one already (nothing to delete otherwise). */
export function writeRecordTombstone(folder: string): void {
  const newest = newestRecordFile(folder);
  if (newest.kind === "none" || newest.kind === "tombstone") return;
  writeRecordFile(folder, null);
}
