// The files of a checkout git does not hold a copy of, untracked and ignored ones, around a
// regenerate command or a merge (`192`): what is there before, what changed, putting it back, and
// saving the earlier copy of one that stays overwritten.
//
// Every untracked file is covered. An ignored directory is read only while it is small enough to
// copy; `node_modules`, a nested repository and anything over the limits is listed in `unchecked`, so
// a caller never claims more than was looked at.

import fs from "node:fs";
import path from "node:path";
import { isMaestroStatePath } from "./landing-guards.js";
import type { GitRunner } from "./worktree-footprint.js";

export const COPY_LIMITS = {
  fileBytes: 10 * 1024 * 1024,
  totalBytes: 100 * 1024 * 1024,
  ignoredFiles: 5000,
};

export interface FileCopy {
  /** A file's base64 content, a link's target, or nothing. */
  kind: "file" | "link" | "absent";
  data: string;
  mode: number;
}

export interface UserFile extends FileCopy {
  ignored: boolean;
  /** Too large to copy: `data` is its size and time, so a change is seen but cannot be undone. */
  partial: boolean;
}

export interface UserFiles {
  /** By repo path. */
  files: Map<string, UserFile>;
  /** Ignored directories (trailing `/`) and files whose content was not read. */
  unchecked: string[];
}

export function workingCopy(file: string): FileCopy {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(file);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") throw err;
    return { kind: "absent", data: "", mode: 0 };
  }
  if (stat.isSymbolicLink()) return { kind: "link", data: fs.readlinkSync(file), mode: 0 };
  return { kind: "file", data: fs.readFileSync(file).toString("base64"), mode: stat.mode & 0o777 };
}

export function putBack(file: string, copy: FileCopy): void {
  const now = workingCopy(file);
  if (now.kind === copy.kind && now.data === copy.data && now.mode === copy.mode) return;
  if (now.kind !== "absent") fs.rmSync(file, { force: true });
  if (copy.kind === "absent") return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (copy.kind === "link") fs.symlinkSync(copy.data, file);
  else {
    fs.writeFileSync(file, Buffer.from(copy.data, "base64"));
    fs.chmodSync(file, copy.mode);
  }
}

const fingerprint = (stat: fs.Stats): FileCopy => ({
  kind: "file",
  data: `${stat.size}:${stat.mtimeMs}`,
  mode: stat.mode & 0o777,
});

/** Maestro's own state, which its hooks write at any time: never compared, never restored. */
function isOwnState(rel: string, prefix: string): boolean {
  return isMaestroStatePath(rel, prefix) || /(^|\/)\.claude\/(maestro_|maestro-|channels(\/|$))/.test(rel);
}

/**
 * Read the untracked and ignored files of the checkout at `top`. `lockFiles` are project paths left
 * out, like Maestro's own state.
 */
export function snapshotUserFiles(git: GitRunner, top: string, prefix: string, lockFiles: string[]): UserFiles {
  const files = new Map<string, UserFile>();
  const unchecked: string[] = [];
  const locks = new Set(lockFiles.map((f) => `${prefix}${f}`));
  const skip = (rel: string) => locks.has(rel) || isOwnState(rel, prefix);
  const list = (extra: string[]) => {
    const r = git(top, ["ls-files", "--others", "--exclude-standard", "--full-name", "-z", ...extra]);
    return r.ok ? r.out.split("\0").filter(Boolean) : [];
  };
  let bytes = 0;
  const read = (rel: string, stat: fs.Stats, ignored: boolean) => {
    if (!stat.isFile() && !stat.isSymbolicLink()) return;
    const file = path.join(top, rel);
    const fits =
      stat.isSymbolicLink() || (stat.size <= COPY_LIMITS.fileBytes && bytes + stat.size <= COPY_LIMITS.totalBytes);
    try {
      if (fits) {
        bytes += stat.size;
        files.set(rel, { ...workingCopy(file), ignored, partial: false });
        return;
      }
      files.set(rel, { ...fingerprint(stat), ignored, partial: true });
    } catch {
      // unreadable: listed below
    }
    unchecked.push(rel);
  };
  const lstat = (rel: string) => {
    try {
      return fs.lstatSync(path.join(top, rel));
    } catch {
      return null;
    }
  };

  for (const rel of list([])) {
    if (skip(rel.replace(/\/$/, ""))) continue;
    // git lists a nested repository as a directory.
    if (rel.endsWith("/")) unchecked.push(rel);
    else {
      const stat = lstat(rel);
      if (stat) read(rel, stat, false);
    }
  }

  let room = COPY_LIMITS.ignoredFiles;
  /** The files below `dir` (no trailing slash), or `null` when it is not to be read whole. */
  const walk = (dir: string): Array<[string, fs.Stats]> | null => {
    if (path.posix.basename(dir) === "node_modules") return null;
    let names: string[];
    try {
      names = fs.readdirSync(path.join(top, dir));
    } catch {
      return null;
    }
    if (names.includes(".git")) return null;
    const found: Array<[string, fs.Stats]> = [];
    for (const name of names) {
      const rel = `${dir}/${name}`;
      if (skip(rel)) continue;
      const stat = lstat(rel);
      if (!stat) continue;
      if (stat.isDirectory()) {
        const below = walk(rel);
        if (below) found.push(...below);
        else unchecked.push(`${rel}/`);
      } else found.push([rel, stat]);
      if (found.length > room) return null;
    }
    return found;
  };
  for (const entry of list(["--ignored", "--directory"])) {
    const rel = entry.replace(/\/$/, "");
    if (skip(rel)) continue;
    const stat = lstat(rel);
    if (!stat) continue;
    const found: Array<[string, fs.Stats]> | null = stat.isDirectory() ? walk(rel) : [[rel, stat]];
    if (!found || found.length > room) {
      if (stat.isDirectory()) unchecked.push(`${rel}/`);
      else {
        // A file past the limit is not copied, but a change to it is still seen.
        files.set(rel, { ...fingerprint(stat), ignored: true, partial: true });
        unchecked.push(rel);
      }
      continue;
    }
    room -= found.length;
    for (const [file, s] of found) read(file, s, true);
  }
  return { files, unchecked: [...new Set(unchecked)] };
}

/** The files of `before` that are no longer as they were, deleted ones included. */
export function changedUserFiles(top: string, before: UserFiles): string[] {
  return [...before.files]
    .filter(([rel, was]) => {
      const file = path.join(top, rel);
      try {
        const now = was.partial ? fingerprint(fs.lstatSync(file)) : workingCopy(file);
        return now.kind !== was.kind || now.data !== was.data || now.mode !== was.mode;
      } catch {
        return true;
      }
    })
    .map(([rel]) => rel);
}

/** The files of `after` that were not there in `before` (where `before` looked). */
export function addedUserFiles(before: UserFiles, after: UserFiles): string[] {
  const unseen = (rel: string) => before.unchecked.some((u) => u.endsWith("/") && rel.startsWith(u));
  return [...after.files.keys()].filter((rel) => !before.files.has(rel) && !unseen(rel));
}

/**
 * Put the files `rels` back as `before` holds them; one that was added to the index since is taken out
 * of it again. Returns what was put back and what could not be.
 */
export function restoreUserFiles(
  git: GitRunner,
  top: string,
  before: UserFiles,
  rels: readonly string[]
): { restored: string[]; failed: string[] } {
  const restored: string[] = [];
  const failed: string[] = [];
  for (const rel of rels) {
    const copy = before.files.get(rel);
    if (!copy || copy.partial) {
      failed.push(rel);
      continue;
    }
    try {
      const indexed = git(top, ["ls-files", "--error-unmatch", "--", `:(top,literal)${rel}`]).ok;
      if (indexed && !git(top, ["cat-file", "-e", `HEAD:${rel}`]).ok)
        git(top, ["update-index", "--force-remove", "--", rel]);
      putBack(path.join(top, rel), copy);
      restored.push(rel);
    } catch {
      failed.push(rel);
    }
  }
  return { restored, failed };
}

/** Whether `rel`, or a directory it was in, is now a file git tracks. */
function replacedByTracked(git: GitRunner, top: string, rel: string): boolean {
  const parts = rel.split("/");
  return parts.some((_, i) => {
    const at = parts.slice(0, i + 1).join("/");
    // A directory matches the files below it, so a parent counts only once it is no longer one.
    if (i < parts.length - 1) {
      try {
        if (fs.lstatSync(path.join(top, at)).isDirectory()) return false;
      } catch {
        return false;
      }
    }
    return git(top, ["ls-files", "--error-unmatch", "--", `:(top,literal)${at}`]).ok;
  });
}

/**
 * The files of `before` that git itself overwrote or removed: changed, and tracked now or gone
 * because a directory they were in became a tracked file.
 */
export function overwrittenByGitSince(git: GitRunner, top: string, before: UserFiles): string[] {
  return changedUserFiles(top, before).filter((rel) => replacedByTracked(git, top, rel));
}

/** The directories of `before` that were not read and are no longer directories: nothing holds their content. */
export function removedUncheckedDirs(top: string, before: UserFiles): string[] {
  return before.unchecked.filter((entry) => {
    if (!entry.endsWith("/")) return false;
    try {
      return !fs.lstatSync(path.join(top, entry.slice(0, -1))).isDirectory();
    } catch {
      return true;
    }
  });
}

/** Write the `before` copies of `rels` below `dir`. `lost` are those no copy could be written for. */
export function saveUserFiles(
  dir: string,
  before: UserFiles,
  rels: readonly string[]
): { saved: string[]; lost: string[] } {
  const saved: string[] = [];
  const lost: string[] = [];
  for (const rel of rels) {
    const copy = before.files.get(rel);
    try {
      if (!copy || copy.partial) throw new Error("no copy was read");
      const target = path.join(dir, rel);
      if (fs.existsSync(target)) throw new Error("a copy is already there");
      putBack(target, copy);
      saved.push(rel);
    } catch {
      lost.push(rel);
    }
  }
  return { saved, lost };
}
