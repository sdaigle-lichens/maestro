/**
 * `212`: `merge-plan <task>`, the read-only report that owns the merge sequence's facts. It classifies
 * every local change in the main checkout the way `merge` will meet it, says whether the branch is
 * behind the default branch and merges cleanly, and prints each step with its exact, already-quoted
 * command, so the land-the-task skill never composes a git argument itself. Writes nothing.
 *
 * Classification of a local change: bookkeeping (the merge commits it itself), identical to the
 * branch's copy (restore it, the merge brings the same content back), different (set it aside in a
 * named stash, restored after the merge), new in this checkout (commit it; restoring would delete it).
 * Core code: git is injected, no process is spawned here.
 */
import fs from "node:fs";
import path from "node:path";
import {
  bookkeepingChanges,
  compareWithBranch,
  defaultBranch,
  dirtyTrackedPaths,
  isBookkeepingPath,
  overwrittenByMerge,
  pathsChangedBetween,
  unwritablePaths,
  type GitRunner,
  type OverwrittenPath,
} from "./landing-guards.js";
import { shellQuoteIfNeeded } from "./runtime-helpers.js";

export type PlanStepKind =
  "restore" | "remove-copy" | "set-aside" | "commit" | "merge" | "restore-stash" | "rebase-start" | "rebase-continue";

export interface PlanStep {
  kind: PlanStepKind;
  /** The exact command to run (no leading `!`); one shell command line. */
  command: string;
  /** True when this process cannot write what the step writes (the sandbox): the user runs it with `!`. */
  blocked: boolean;
  /** False for a step that needs a person's work before it (the rebase pair). Such a step is never joined. */
  joinable: boolean;
  paths: string[];
}

export interface PlanChange {
  kind: "bookkeeping" | "restore" | "set-aside" | "commit" | "remove-copy" | "choose";
  rel: string;
  why: string;
}

export interface BehindReport {
  base: string;
  /** Commits on the default branch the task branch lacks. */
  behind: number;
  /** `clean`, `conflicts` (see `conflicts`) or `unknown` (git too old, or it could not say). */
  merges: "clean" | "conflicts" | "unknown";
  conflicts: string[];
}

export interface MergePlan {
  verdict: "READY" | "NEEDS";
  task: string;
  branch: string;
  into: string | null;
  changes: PlanChange[];
  behind: BehindReport | null;
  blockers: string[];
  notes: string[];
  stash: string | null;
  steps: PlanStep[];
}

export interface PlanInput {
  git: GitRunner;
  /** Runs `merge-tree`, which writes objects: a runner whose object directory is a scratch one. Falls back to `git`. */
  scratch?: GitRunner;
  top: string;
  branch: string;
  task: string;
  trackerRel: string;
  prefix: string;
  /** Paths the merge itself handles (never-commit and auto-commit paths), no step needed. */
  handled: (rel: string) => boolean;
  /** Untracked files in the checkout that the branch also has (`identical`: byte for byte). */
  collisions: { rel: string; identical: boolean }[];
  /** The task's worktree, null when the branch has none. */
  worktree: string | null;
  /** `<this script> <sub>` as one shell command. */
  command: (sub: string) => string;
  /** Reasons the merge would refuse that no step fixes. */
  blockers: string[];
  /** `297`: a Docker worker's task. Its conflicts go back to it in its merge turn; the host never rebases it. */
  docker?: boolean;
  /**
   * `315`: the task's recorded host worker in an epic. It takes the merge turn as a Docker worker does: its
   * conflict goes back to it, and the plan prints no rebase step.
   */
  hostWorker?: boolean;
  /**
   * `330`: a Docker worker's task's merge step, the sandbox-excluded `docker-merge` instead of the host-only
   * `merge`, so the manager's sandboxed session never runs the merge itself (it cannot read the user's recorded
   * answers under the home folder). `exempt`: the exclusion is in effect, so the manager runs `command` as it
   * is, on its own (`SEPARATE`); otherwise `command` is for the user's `!` line (`SANDBOX-BLOCKED`). Used only
   * when `docker` is set. `388`: when exempt, the set-aside paths are appended as `--set-aside <path>...` and the
   * plan prints no separate set-aside or restore-stash step: that one command stashes, merges and restores.
   */
  dockerMerge?: { command: string; exempt: boolean };
}

/** The name of the stash a merge's set-aside changes go in, so the skill can find it and report it. */
export function mergeStashName(branch: string): string {
  return `maestro-merge-${branch}`;
}

/** `388`: a `--grep-reflog` pattern matching only the stash named exactly `stash` (subject "On <branch>: <name>"), not a longer name it is the start of. */
function stashReflogPattern(stash: string): string {
  return `: ${stash.replace(/[.*[\]^$\\]/g, "\\$&")}$`;
}

function gitDirWritable(git: GitRunner, top: string): boolean {
  const r = git(top, ["rev-parse", "--absolute-git-dir"]);
  if (!r.ok || !r.out.trim()) return true;
  try {
    fs.accessSync(r.out.trim(), fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function behindReport(input: PlanInput, base: string | null): BehindReport | null {
  if (!base) return null;
  const { git, top, branch } = input;
  const count = git(top, ["rev-list", "--count", `${branch}..${base}`, "--"]);
  if (!count.ok) return null;
  const behind = Number.parseInt(count.out.trim(), 10) || 0;
  if (behind === 0) return { base, behind, merges: "clean", conflicts: [] };
  const run = input.scratch ?? git;
  const tree = run(top, ["merge-tree", "--write-tree", "--name-only", "--no-messages", base, branch]);
  const lines = tree.out.split("\n").map((l) => l.trim());
  // Exit 0: clean. Exit 1: conflicts, named after the tree id. Anything else: git could not say.
  if (tree.ok) return { base, behind, merges: "clean", conflicts: [] };
  if (!/^[0-9a-f]{40,64}$/.test(lines[0] ?? "")) return { base, behind, merges: "unknown", conflicts: [] };
  const conflicts = lines.slice(1).filter((l) => l !== "" && l !== input.trackerRel);
  return { base, behind, merges: conflicts.length ? "conflicts" : "clean", conflicts };
}

/** Plan landing `input.branch`. Pure reads: no file, index, ref or object of the checkout changes. */
export function planMerge(input: PlanInput): MergePlan {
  const { git, top, branch, task, trackerRel, prefix } = input;
  const at = `git -C ${shellQuoteIfNeeded(top)}`;
  const into = defaultBranch(git, top);
  const q = (rels: string[]) => rels.map(shellQuoteIfNeeded).join(" ");

  const overlap = overwrittenByMerge(git, top, branch, [trackerRel]) ?? [];
  const overlapRels = new Set(overlap.map((o) => o.rel));
  // A bookkeeping path the branch also changes is NOT the merge's to commit: the merge refuses on it.
  // A path the branch also adds, untracked here, is the same: the merge does not commit the local copy.
  const collided = new Set(input.collisions.map((c) => c.rel));
  const bookkeeping = bookkeepingChanges(git, top, prefix, trackerRel).filter(
    (rel) => !input.handled(rel) && !overlapRels.has(rel) && !collided.has(rel)
  );
  const dirty = (dirtyTrackedPaths(git, top) ?? []).filter((rel) => !overlapRels.has(rel) && rel !== trackerRel);
  const entries: OverwrittenPath[] = [...overlap, ...compareWithBranch(git, top, branch, dirty)].filter(
    (e) => !input.handled(e.rel) && (overlapRels.has(e.rel) || !isBookkeepingPath(e.rel, prefix, trackerRel))
  );

  const changes: PlanChange[] = bookkeeping.map((rel) => ({
    kind: "bookkeeping",
    rel,
    why: "the merge commits it itself, on its own",
  }));
  const blockers = [...input.blockers];
  const restore: string[] = [];
  const aside: string[] = [];
  const fresh: string[] = [];
  const remove: string[] = [];
  for (const e of entries) {
    if (e.inHead === false) {
      fresh.push(e.rel);
      changes.push({
        kind: "commit",
        rel: e.rel,
        why: "new in this checkout (not in HEAD): restoring it would delete it",
      });
    } else if (e.matchesBranch && e.onBranch !== false) {
      restore.push(e.rel);
      changes.push({ kind: "restore", rel: e.rel, why: `identical to ${branch}'s copy` });
    } else {
      aside.push(e.rel);
      changes.push({
        kind: "set-aside",
        rel: e.rel,
        why:
          e.onBranch === false
            ? `${branch} has no copy of it (a change of its own)`
            : `different from ${branch}'s copy`,
      });
    }
  }
  for (const c of input.collisions.filter((x) => !input.handled(x.rel))) {
    if (c.identical) {
      remove.push(c.rel);
      changes.push({ kind: "remove-copy", rel: c.rel, why: `untracked, identical to ${branch}'s copy` });
    } else {
      // A stash cannot give an untracked file back over the branch's own copy of that path, so no
      // set-aside and restore pair is planned: the user picks which copy stays.
      const abs = shellQuoteIfNeeded(path.join(top, c.rel));
      const kept = shellQuoteIfNeeded(path.join(top, `${c.rel}.local`));
      changes.push({ kind: "choose", rel: c.rel, why: `untracked, different from ${branch}'s copy; both cannot stay` });
      blockers.push(
        `${c.rel} is untracked here and ${branch} adds a different copy: choose. To keep ${branch}'s copy: mv -n ${abs} ${kept} (then plan again; yours stays beside it). To keep yours: commit it on ${branch} first, then plan again.`
      );
    }
  }

  const gitOk = gitDirWritable(git, top);
  const blockedOf = (rels: string[]): boolean => !gitOk || unwritablePaths(top, rels).length > 0;
  const stash = aside.length ? mergeStashName(branch) : null;
  const steps: PlanStep[] = [];
  const add = (kind: PlanStepKind, command: string, paths: string[], blocked: boolean, joinable = true) =>
    steps.push({ kind, command, paths, blocked, joinable });

  if (restore.length)
    add("restore", `${at} restore --source=HEAD --staged --worktree -- ${q(restore)}`, restore, blockedOf(restore));
  if (remove.length)
    add(
      "remove-copy",
      `rm -- ${remove.map((r) => shellQuoteIfNeeded(path.join(top, r))).join(" ")}`,
      remove,
      blockedOf(remove)
    );
  const behind = behindReport(input, into);
  // `330`: an exempt Docker merge is the manager's own command, run after the `!` line of the steps before it.
  const ownMerge = Boolean(input.docker && input.dockerMerge?.exempt);
  // `388`: it also sets aside and restores, in the same exempt command (`--set-aside <path>...`), so no sandboxed git
  // step runs between them: a sandboxed `git stash push` can leave the `.git/config.lock` placeholder behind.
  const foldAside = Boolean(stash && ownMerge && !(behind && behind.merges === "conflicts"));
  if (stash && !foldAside) {
    add("set-aside", `${at} stash push -m ${shellQuoteIfNeeded(stash)} -- ${q(aside)}`, aside, blockedOf(aside));
  }
  if (fresh.length)
    add(
      "commit",
      `${at} add -- ${q(fresh)} && ${at} commit -m ${shellQuoteIfNeeded(`add files before merging ${branch}`)} -- ${q(fresh)}`,
      fresh,
      blockedOf(fresh)
    );

  const notes: string[] = [];
  const mergeBase = git(top, ["merge-base", "HEAD", branch]).out.trim();
  const written = mergeBase ? (pathsChangedBetween(git, top, mergeBase, branch) ?? []) : [];

  if (behind && behind.merges === "conflicts") {
    notes.push(
      `${branch} is ${behind.behind} commit(s) behind ${behind.base} and does NOT merge cleanly: ${behind.conflicts.length} conflicting file(s). ` +
        (input.docker
          ? "This is a Docker worker's task: do not rebase it on the host, which would rewrite the approved and tested commits. Give the worker the merge turn (merge-turn) with the default branch's current commit: it merges that commit, resolves the files and runs tested. Run merge-plan again after that."
          : input.hostWorker
            ? "This is a host worker's task: do not rebase it on the host. Give the worker the merge turn (merge-turn) with the default branch's current commit: it merges that commit in its worktree, resolves the files, moves its branch with its advance-branch command and runs tested. Run merge-plan again after that."
            : "The host runs the two rebase steps below, resolving the files between them. Run merge-plan again after the rebase.")
    );
    if (input.docker || input.hostWorker) {
      // No step: the worker resolves it in its merge turn.
    } else if (input.worktree) {
      add("rebase-start", input.command(`rebase ${shellQuoteIfNeeded(task)}`), [], false, false);
      add(
        "rebase-continue",
        `git -C ${shellQuoteIfNeeded(input.worktree)} add -- ${q(behind.conflicts)} && git -C ${shellQuoteIfNeeded(input.worktree)} -c core.editor=true rebase --continue`,
        behind.conflicts,
        false,
        false
      );
    } else {
      blockers.push(`${branch} conflicts with ${behind.base} and has no worktree to rebase in`);
    }
  } else {
    if (input.docker && input.dockerMerge) {
      const command = foldAside ? `${input.dockerMerge.command} --set-aside ${q(aside)}` : input.dockerMerge.command;
      add("merge", command, foldAside ? [...written, ...aside] : written, !ownMerge, !ownMerge);
      notes.push(
        ownMerge
          ? "This is a Docker worker's task: its merge is the docker-merge sandbox exclusion. Run that step yourself, as printed, after any `!` line of the steps before it; never as a `!` line, never the host merge." +
              (foldAside
                ? ` It sets aside the changes into stash ${stash}, merges and restores them, in that one command: run no git step of your own around it.`
                : "")
          : "This is a Docker worker's task: its merge is the docker-merge exclusion, which is not in effect in this project, so it is part of the user's `!` line. /maestro-update writes the exclusion."
      );
    } else add("merge", input.command(`merge ${shellQuoteIfNeeded(task)}`), written, blockedOf(written));
    // `330`: after an exempt Docker merge (the manager's own command) the stash restore is separate too.
    if (stash && !foldAside)
      add(
        "restore-stash",
        `${at} stash pop "$(${at} stash list --format=%gd --grep-reflog=${shellQuoteIfNeeded(stashReflogPattern(stash))} | head -1)"`,
        aside,
        blockedOf(aside),
        !ownMerge
      );
  }

  const ready =
    !blockers.length && !(behind && behind.merges === "conflicts") && steps.every((s) => s.kind === "merge");
  return {
    verdict: ready ? "READY" : "NEEDS",
    task,
    branch,
    into,
    changes,
    behind,
    blockers,
    notes,
    stash,
    steps,
  };
}

/**
 * The report, one fact per line, so a script or the skill can read it without parsing prose:
 * `MERGE-PLAN READY|NEEDS ...`, then `BOOKKEEPING|RESTORE|SET-ASIDE|COMMIT|REMOVE-COPY <path> -- <why>`,
 * `BEHIND <n> <base> merges=clean|conflicts|unknown`, `CONFLICT <path>`, `BLOCKER <text>`, `NOTE <text>`,
 * `STASH <name>`, and `STEP <n> <kind>[ SANDBOX-BLOCKED][ SEPARATE]: <command>`. Joining the commands of the
 * steps that are not `SEPARATE` with ` && ` is the one `!` line the skill hands over.
 */
export function formatMergePlan(plan: MergePlan): string {
  const lines = [`MERGE-PLAN ${plan.verdict} task=${plan.task} branch=${plan.branch} into=${plan.into ?? "unknown"}`];
  const word: Record<PlanChange["kind"], string> = {
    bookkeeping: "BOOKKEEPING",
    restore: "RESTORE",
    "set-aside": "SET-ASIDE",
    commit: "COMMIT",
    "remove-copy": "REMOVE-COPY",
    choose: "CHOOSE",
  };
  for (const c of plan.changes) lines.push(`${word[c.kind]} ${c.rel} -- ${c.why}`);
  if (plan.behind) lines.push(`BEHIND ${plan.behind.behind} ${plan.behind.base} merges=${plan.behind.merges}`);
  for (const c of plan.behind?.conflicts ?? []) lines.push(`CONFLICT ${c}`);
  if (plan.stash) lines.push(`STASH ${plan.stash}`);
  for (const b of plan.blockers) lines.push(`BLOCKER ${b}`);
  for (const n of plan.notes) lines.push(`NOTE ${n}`);
  plan.steps.forEach((s, i) =>
    lines.push(
      `STEP ${i + 1} ${s.kind}${s.blocked ? " SANDBOX-BLOCKED" : ""}${s.joinable ? "" : " SEPARATE"}: ${s.command}`
    )
  );
  return `${lines.join("\n")}\n`;
}
