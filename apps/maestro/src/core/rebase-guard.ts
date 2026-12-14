// `209`: what `maestro-task-status.cjs rebase` checks before it starts and undoes when git fails
// partway. A sandboxed worker could not unlink a `.claude/scripts/**` file; git stopped halfway with
// the worktree switched to the base's files while the command said "Nothing was rebased". Git runner
// injected; `fs`/`path` only (through `landing-guards.ts`), so it rides in the maestro-session bundle.

import fs from "node:fs";
import path from "node:path";
import { pathsChangedBetween, unwritablePaths, type GitRunner } from "./landing-guards.js";

const quote = (s: string) => (/^[A-Za-z0-9_./@:=+-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

/** The literal pathspec git needs for a top-relative repo path, whatever the cwd. */
const literal = (paths: string[]) => paths.map((p) => `:(top,literal)${p}`);

/**
 * The repo paths a rebase of `branch` onto `onto` would rewrite in the checkout: what switching from
 * the branch to `onto` changes, and what replaying the branch's own commits writes back (the files
 * changed between the branch's base and the new base, and between the base and the branch). `[]` when
 * `onto` is already part of the branch (git does nothing then); `null` when git cannot say.
 */
export function pathsRebaseRewrites(git: GitRunner, checkout: string, branch: string, onto: string): string[] | null {
  if (git(checkout, ["merge-base", "--is-ancestor", onto, branch]).ok) return [];
  const base = git(checkout, ["merge-base", branch, onto]);
  if (!base.ok || !base.out.trim()) return null;
  const from = base.out.trim();
  const lists = [pathsChangedBetween(git, checkout, branch, onto), pathsChangedBetween(git, checkout, from, onto)];
  const replayed = pathsChangedBetween(git, checkout, from, branch);
  if (lists.some((l) => l === null) || replayed === null) return null;
  return [...new Set([...(lists as string[][]).flat(), ...replayed])].sort();
}

export type RebaseWriteCheck =
  { ok: true } | { ok: false; blocked: string[]; command: string } | { ok: false; blocked: null; unreadable: true };

/**
 * Whether this process can write every path the rebase would rewrite (`unwritablePaths`: the file
 * itself, or the directory git unlinks it from or creates it in). `top` is the checkout's git top
 * level. When it cannot, nothing has been touched and `command` is what the USER runs with `!`.
 */
export function checkRebaseWritable(
  git: GitRunner,
  checkout: string,
  top: string,
  branch: string,
  onto: string
): RebaseWriteCheck {
  const rewrites = pathsRebaseRewrites(git, checkout, branch, onto);
  if (rewrites === null) return { ok: false, blocked: null, unreadable: true };
  const blocked = unwritablePaths(top, rewrites);
  if (!blocked.length) return { ok: true };
  return { ok: false, blocked, command: `! git -C ${quote(checkout)} rebase ${quote(onto)}` };
}

/** A worktree's state before a rebase: enough to tell afterwards whether git changed anything. */
export interface RebaseSnapshot {
  /** The branch HEAD was on (`refs/heads/...`), or null when detached. */
  headRef: string | null;
  head: string;
  /** Untracked, not ignored repo paths. */
  untracked: string[];
  /** No staged or unstaged change to a tracked file. */
  clean: boolean;
}

function untrackedIn(git: GitRunner, top: string): string[] {
  const r = git(top, ["ls-files", "--others", "--exclude-standard", "--full-name", "-z"]);
  return r.ok ? r.out.split("\0").filter(Boolean) : [];
}

function trackedClean(git: GitRunner, top: string): boolean {
  const r = git(top, ["status", "--porcelain", "--untracked-files=no"]);
  return r.ok && r.out.trim() === "";
}

/** Record the checkout at `top` as it is now. `null` when git cannot name HEAD. */
export function snapshotForRebase(git: GitRunner, top: string): RebaseSnapshot | null {
  const head = git(top, ["rev-parse", "HEAD"]);
  if (!head.ok || !head.out.trim()) return null;
  const ref = git(top, ["symbolic-ref", "-q", "HEAD"]);
  return {
    headRef: ref.ok && ref.out.trim() ? ref.out.trim() : null,
    head: head.out.trim(),
    untracked: untrackedIn(git, top),
    clean: trackedClean(git, top),
  };
}

export interface RebaseRestore {
  /** True when the checkout is exactly as the snapshot recorded it. */
  restored: boolean;
  /** True when git had changed something, so the checkout needed restoring. */
  changed: boolean;
  /** What is still different (empty when `restored`). */
  remaining: string[];
}

/** What differs between the checkout now and the snapshot. */
function differences(git: GitRunner, top: string, before: RebaseSnapshot, rebasing: boolean): string[] {
  const out: string[] = [];
  if (rebasing) out.push("a rebase is still in progress");
  const head = git(top, ["rev-parse", "HEAD"]);
  if (!head.ok || head.out.trim() !== before.head)
    out.push(`HEAD is ${head.out.trim().slice(0, 12) || "unreadable"}, not ${before.head.slice(0, 12)}`);
  const ref = git(top, ["symbolic-ref", "-q", "HEAD"]);
  const nowRef = ref.ok && ref.out.trim() ? ref.out.trim() : null;
  if (nowRef !== before.headRef) out.push(nowRef ? `HEAD is on ${nowRef}` : "HEAD is detached");
  if (!trackedClean(git, top)) {
    const status = git(top, ["status", "--porcelain", "--untracked-files=no"]);
    const files = status.out.split("\n").filter(Boolean);
    out.push(`${files.length} tracked file(s) differ from HEAD (e.g. ${files[0]?.trim()})`);
  }
  const extra = untrackedIn(git, top).filter((rel) => !before.untracked.includes(rel));
  if (extra.length) out.push(`${extra.length} untracked file(s) git left behind (e.g. ${extra[0]})`);
  return out;
}

/**
 * After a rebase that failed for a reason other than a conflict: abort what git left in progress and,
 * if the checkout is no longer as `before` recorded it, put it back (back on the branch, its commit,
 * a clean tracked tree, the untracked files git left behind removed). A checkout that held tracked
 * changes before is never reset: that would discard the user's work, and it is reported instead.
 * `rebasing` says whether git left a rebase in progress.
 */
export function restoreAfterFailedRebase(
  git: GitRunner,
  top: string,
  before: RebaseSnapshot,
  rebasing: boolean
): RebaseRestore {
  if (rebasing) git(top, ["rebase", "--abort"]);
  const stillRebasing = () =>
    ["rebase-merge", "rebase-apply"].some((name) => {
      const r = git(top, ["rev-parse", "--git-path", name]);
      return r.ok && r.out.trim() !== "" && fs.existsSync(path.resolve(top, r.out.trim()));
    });
  let remaining = differences(git, top, before, stillRebasing());
  if (!remaining.length) return { restored: true, changed: rebasing, remaining: [] };
  if (before.clean) {
    if (before.headRef) {
      const branch = before.headRef.replace(/^refs\/heads\//, "");
      const nowRef = git(top, ["symbolic-ref", "-q", "HEAD"]);
      if (!nowRef.ok || nowRef.out.trim() !== before.headRef) git(top, ["switch", "--force", branch]);
    }
    git(top, ["reset", "--hard", "--quiet", before.head, "--"]);
    const extra = untrackedIn(git, top).filter((rel) => !before.untracked.includes(rel));
    if (extra.length) git(top, ["clean", "-f", "-q", "--", ...literal(extra)]);
    remaining = differences(git, top, before, stillRebasing());
  }
  return { restored: remaining.length === 0, changed: true, remaining };
}
