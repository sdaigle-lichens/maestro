// `297`: the one merge the landing gate judges as a COMMIT stop. In its merge turn (`288`) a Docker worker
// brings the default-branch commit its manager handed over into its own task branch. That makes a commit
// on the task branch, so the commit approval for the branch's current commit covers it. Every other
// merge stays a merge stop.
//
// `315`: a host worker takes the same turn. Under the Linux sandbox it cannot move refs/heads/task-NNN, so
// it merges on a HEAD detached at its branch's tip and then moves the branch with the `218` advance-branch
// helper (a fast-forward: the merge commit sits on top of the old tip). The gate accepts that detached
// HEAD for a host worker only. A host worker's approvals stay the user's: the route never lets the
// manager judge them (`approvalRoute`), and nothing here changes the route.
//
// Two pure halves, as the guard-design skill asks:
// - `parseHandedMerge` accepts ONE exact command text and nothing else. It matches the raw text instead of
//   using the shell parser, which keeps variables and globs unresolved and drops redirections.
// - `decideHandedMerge` compares plain facts. A fact that could not be read is null, and null never passes.
//
// `judgeHandedMerge` reads the facts through the caller's git runner; no process is started here.
//
// Limit: the epic's state is writable by the worker, so a forged turn can name another commit. That lets
// the worker merge that commit into its OWN task branch, which its commit approval already lets it
// fill with anything. It never reaches the merge stop: landing still needs the merge record.

import fs from "node:fs";
import path from "node:path";
import { mainCheckoutRoot, worktreeBranchFor, worktreePathFor } from "./worktree.js";
import type { GitRead } from "./manager-approval.js";
import type { MergeTurnInstall } from "./worker-runtime.js";

/** A merge command in the one accepted form: the folder after `-C`, and the full commit id. */
export interface HandedMerge {
  dir: string;
  sha: string;
}

const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

// An absolute folder written with no character a shell expands: bare, or inside one pair of quotes.
const FOLDER = String.raw`(?:(\/[A-Za-z0-9_.\/@+,-]*)|'(\/[^'\n\r]*)'|"(\/[^"$\x60\\!\n\r]*)")`;
const HARMLESS = String.raw`(?:[ \t]+--no-(?:ff|edit))*`;
const HANDED_MERGE = new RegExp(
  String.raw`^[ \t\n]*git[ \t]+-C[ \t]+${FOLDER}[ \t]+merge${HARMLESS}[ \t]+([0-9a-f]{40}|[0-9a-f]{64})${HARMLESS}[ \t\n]*$`
);

/**
 * `git -C <absolute folder> merge <full commit id>`, alone in a Bash call, with at most `--no-ff` and
 * `--no-edit`. Null for anything else: another tool, option, spelling or a second command.
 */
export function parseHandedMerge(toolName: unknown, toolInput: unknown): HandedMerge | null {
  if (toolName !== "Bash") return null;
  const command = (toolInput as { command?: unknown } | null | undefined)?.command;
  const m = typeof command === "string" ? HANDED_MERGE.exec(command) : null;
  if (!m) return null;
  return { dir: (m[1] ?? m[2] ?? m[3]) as string, sha: m[4] as string };
}

/** What is known about the call. A null was not readable, or is not there; it never passes. */
export interface HandedMergeFacts {
  containerWorker: boolean;
  /** `315`: the session is the recorded, unfinished host worker of the task (never a container). */
  hostWorker?: boolean;
  /** The session's active task file. */
  task: string;
  /** The epic's merge turn as its state names it. */
  turn: { task: unknown; base: unknown } | null;
  /** True when this container shows an older epic state than the host's, so `turn` may be the old one. */
  staleView: boolean;
  command: HandedMerge | null;
  /** Real path of the command's folder. */
  dir: string | null;
  /** Real path of the task's own worktree. */
  worktree: string | null;
  /** Real path of the main checkout, which must never be that worktree. */
  mainCheckout: string | null;
  /** The folder's git directory and the repository's shared one: the same for a main checkout. */
  gitDirs: string[] | null;
  /** Real path of the work tree git would use from the command's folder. */
  topLevel: string | null;
  /** The full ref HEAD is on in that folder; null when detached. */
  headRef: string | null;
  /** `315`: the commit HEAD is at in that folder. */
  headCommit?: string | null;
  /** `315`: the commit the task branch points at. */
  branchTip?: string | null;
  /** The commit git resolves the id to: the id itself, unless it names a tag, a ref or nothing. */
  commitId: string | null;
  /** The repository's `refs/replace/` refs, one per line; empty when it has none. */
  replaceRefs: string | null;
  /** The names of every git setting in force in that folder. */
  configKeys: string[] | null;
}

/**
 * The stop this merge needs. `because` says why a container's call is not the allowed one, so the refusal
 * can name the form that is; null when the call has nothing to do with a merge turn.
 */
export interface HandedMergeVerdict {
  stop: "commit" | "merge";
  because: string | null;
}

const NO_TURN = "the epic's state does not give this task the merge turn";

// `386`: a stale view reads the turn from the turn files (`385`), which a restart does not change, so --resume is
// named only for the one case it fixes: a host plugin older than the turn files.
const STALE_VIEW =
  "this container shows an old copy of the epic's state, and the host's merge-turn files give this task no turn for that commit. " +
  "Do not ask for an approval: ask the manager for the merge turn and run the same command again once it is given. " +
  "Only if the manager says the turn is already given (its host Maestro plugin is older than 0.16.143, which writes no turn files) " +
  "must the host's plugin be updated and this worker stopped and started again with --resume";

/** Settings that add options, another strategy or a default merge driver to a plain `git merge`. */
function changesMerge(key: string, branch: string): boolean {
  const k = key.toLowerCase();
  return k === `branch.${branch}.mergeoptions`.toLowerCase() || k === "pull.twohead" || k === "merge.default";
}

export function decideHandedMerge(facts: HandedMergeFacts): HandedMergeVerdict {
  const branch = worktreeBranchFor(facts.task);
  const mergeStop = (because: string | null): HandedMergeVerdict => ({ stop: "merge", because });
  const host = !facts.containerWorker && facts.hostWorker === true;
  if ((!facts.containerWorker && !host) || !branch) return mergeStop(null);
  const missed = facts.staleView ? STALE_VIEW : null;
  if (!facts.turn || facts.turn.task !== path.basename(facts.task))
    return mergeStop(facts.command ? (missed ?? NO_TURN) : null);
  const { base } = facts.turn;
  if (typeof base !== "string" || !FULL_SHA.test(base))
    return mergeStop("the merge turn does not name a full commit id");
  if (!facts.command) return mergeStop("the call is not that one command");
  if (facts.command.sha !== base) return mergeStop(missed ?? "it names another commit than the one handed over");
  if (!facts.worktree || facts.dir !== facts.worktree || facts.topLevel !== facts.worktree)
    return mergeStop("its folder is not this task's own worktree");
  // A worktree path linked to the main checkout, or a `.git` file pointed at its git directory.
  const [gitDir, commonDir] = facts.gitDirs ?? [];
  if (!facts.mainCheckout || facts.worktree === facts.mainCheckout || !gitDir || !commonDir || gitDir === commonDir)
    return mergeStop("its folder is the main checkout, not a worktree of its own");
  // A host worker merges on a HEAD detached at its branch's tip: it cannot move the branch from the sandbox.
  const detachedAtTip =
    host && facts.headRef === null && !!facts.headCommit && !!facts.branchTip && facts.headCommit === facts.branchTip;
  if (facts.headRef !== `refs/heads/${branch}` && !detachedAtTip)
    return mergeStop(
      host ? `that worktree is neither on ${branch} nor detached at its tip` : `that worktree is not on ${branch}`
    );
  if (facts.commitId !== base) return mergeStop("the handed id is not a commit in this repository");
  if (facts.replaceRefs !== "")
    return mergeStop("the repository has replacement objects (refs/replace), so the id may not name its real content");
  if (!facts.configKeys) return mergeStop("the git settings could not be read");
  const changing = facts.configKeys.find((k) => changesMerge(k, branch));
  if (changing) return mergeStop(`the git setting ${changing} changes what a plain merge does`);
  return { stop: "commit", because: null };
}

/**
 * The one command, as every merge-turn text prints it. A folder with both a single quote and a character
 * that expands in double quotes has no accepted form; it is still printed as valid shell.
 */
export function handedMergeCommand(worktree: string, base: string): string {
  return `git -C ${handedMergeFolder(worktree)} merge ${base}`;
}

/** The worktree folder as the accepted command spells it. */
function handedMergeFolder(worktree: string): string {
  let folder = `'${worktree.replaceAll("'", String.raw`'\''`)}'`;
  if (/^[A-Za-z0-9_./@+,-]+$/.test(worktree)) folder = worktree;
  else if (worktree.includes("'") && !/["$`\\!]/.test(worktree)) folder = `"${worktree}"`;
  return folder;
}

/**
 * The worker's steps in its merge turn, in the one order every text gives: commit approval, merge of the
 * handed commit, `tested`, merge approval. `410`: a Docker worker first runs the approval check for the commit
 * stop and requests the approval only when the check fails, since the manager's hand-over may have recorded it.
 * `315`: a host worker merges on a HEAD detached at its branch's tip, then moves the branch with the `218`
 * advance-branch command its prepare step granted, before `tested`. `452`: when the project requires a version
 * bump, a version that is not higher than the handed commit's gets one version-only commit before `tested`, under
 * a new commit approval for the merge commit (the turn's approval does not cover it). A host worker makes it on the
 * still-detached HEAD, before advance-branch: its sandbox cannot update its branch once HEAD is back on it.
 * `437`: a Docker worker's version step also holds the refresh: when plugin files or their sources changed on either
 * side it resolves sources, `plugin.json` and `.claude/maestro.json`, runs the generation step and the parity test, and
 * what is left (the version change, the refreshed files, or both) goes in the resolution or one extra commit. The step
 * keeps its place, so the numbering is unchanged; the host text is unchanged.
 * `457`: with `install` (`mergeTurnInstall`) a Docker worker installs from a lockfile the merge changed, right after
 * the merge, since its container's packages are its own. A host worker's turn never holds that step. Text only.
 */
export function mergeTurnSteps(
  task: string,
  worktree: string,
  base: string,
  host = false,
  install: MergeTurnInstall | null = null
): string {
  const name = path.basename(task);
  const versionStep = (approval: string) =>
    "if the project requires a version bump for your changed files and your version is not higher than the handed commit's " +
    "(read it from the handed commit, never from this checkout's view of the default branch), add one commit with only the version change; " +
    "when the merge conflicted, set the version in the conflict resolution instead, with no extra commit. " +
    `That extra commit is not covered by this turn's approval: run the tests your change affects on the merge commit, then ${approval} for the merge commit, naming that run, and commit only once it is approved`;
  const dockerCommitStep = (approval: string) =>
    "when plugin files or their sources changed on either side, even with no conflict, resolve the sources, plugin.json and .claude/maestro.json first, " +
    "then run the project's generation step (in Maestro's own repository: pnpm refresh:runtime, which says when it needs the host) and its parity test; " +
    "if the project requires a version bump for your changed files and your version is not higher than the handed commit's " +
    "(read it from the handed commit, never from this checkout's view of the default branch), set the next one. " +
    "What is left to commit (the version change, the refreshed files, or both) goes in the conflict resolution when the merge conflicted, with no extra commit; " +
    "otherwise in one extra commit holding only those changes, and with nothing left, no commit. " +
    `That extra commit is not covered by this turn's approval: run the tests your change affects on the merge commit, then ${approval} for the merge commit, naming that run, and commit only once it is approved`;
  if (host) {
    const num = worktreeBranchFor(task)?.replace(/^task-/, "") ?? "NNN";
    return (
      "(1) get the commit approval for your branch's current commit (git rev-parse HEAD in your worktree); " +
      `(2) detach HEAD at that commit: git -C ${handedMergeFolder(worktree)} switch --detach; ` +
      `(3) merge the handed commit, never rebase, with exactly this command, alone in the call: ${handedMergeCommand(worktree, base)} ` +
      "(on a conflict, resolve it in your worktree and run git commit: the same commit approval covers it, so ask for nothing new); " +
      `(4) on the still-detached HEAD, ${versionStep("ask for a new commit approval")}; ` +
      "(5) move your branch to that last commit with the advance-branch command your worktree's sandbox.excludedCommands lists, " +
      `exactly as listed and alone in the call (node <installed plugin>/scripts/maestro-advance-branch.cjs --task ${num} --worktree ${worktree}); ` +
      `(6) run the project's full suite: node .claude/scripts/maestro-task-status.cjs tested ${name} --base ${base}; ` +
      "(7) when it is green, ask for the merge approval for the new commit."
    );
  }
  const steps = [
    "run the approval check for the commit stop of your branch's current commit (git rev-parse HEAD in your worktree): " +
      `node .claude/scripts/maestro-epic.cjs approval-check --task "${name}" --stop "commit" --commit <sha>; ` +
      "only when it fails, request the commit approval and wait for it",
    `merge the handed commit, never rebase, with exactly this command, alone in the call: ${handedMergeCommand(worktree, base)} ` +
      "(on a conflict, resolve it in your worktree and run git commit: the same commit approval covers it, so ask for nothing new)",
    dockerCommitStep(
      `file node .claude/scripts/maestro-epic.cjs approval-request --task "${name}" --stop "commit" --commit <merge commit> --file <report>`
    ),
    `run the project's full suite: node .claude/scripts/maestro-task-status.cjs tested ${name} --base ${base}`,
    "when it is green, ask for the merge approval for the new commit",
  ];
  // HEAD~1 is the merge commit's first parent: the branch as it was before the merge.
  if (install)
    steps.splice(
      2,
      0,
      `when the merge changed the lockfile (git -C ${handedMergeFolder(worktree)} diff --name-only HEAD~1 HEAD -- ${install.lockfile} prints its name), ` +
        `install from it into your container's own packages, before any other commit or test run: ${install.command}; when it prints nothing, skip this step`
    );
  return `${steps.map((step, i) => `(${i + 1}) ${step}`).join("; ")}.`;
}

function realOrNull(p: string | null): string | null {
  try {
    return p ? fs.realpathSync(p) : null;
  } catch {
    return null;
  }
}

/**
 * Reads the facts and decides. `hint` is added to a refusal: for a merge stop, the form that needs only the
 * commit stop; for the commit stop, the commit to approve and what to run after. `relaunch` is true when no
 * approval would help (the container's view is old), so the hint replaces the request for one.
 */
export function judgeHandedMerge(input: {
  toolName: unknown;
  toolInput: unknown;
  root: string;
  task: string;
  containerWorker: boolean;
  /** `315`: the session is the task's recorded host worker. Absent (an older hook) counts as false. */
  hostWorker?: boolean;
  turn: { task: unknown; base: unknown } | null;
  staleView: boolean;
  git: GitRead;
}): { stop: "commit" | "merge"; hint: string; relaunch: boolean } {
  const { task, containerWorker, turn, staleView, git } = input;
  const hostWorker = !containerWorker && input.hostWorker === true;
  const branch = worktreeBranchFor(task);
  const command = parseHandedMerge(input.toolName, input.toolInput);
  const main = mainCheckoutRoot(input.root);
  const worktreePath = worktreePathFor(main, path.basename(task));
  const dir = realOrNull(command?.dir ?? null);
  // git runs only in the task's own worktree: another folder is refused without asking it anything.
  const worktree = realOrNull(worktreePath);
  const here = (containerWorker || hostWorker) && dir && dir === worktree ? dir : null;
  const verdict = decideHandedMerge({
    containerWorker,
    hostWorker,
    task,
    turn,
    staleView,
    command,
    dir,
    worktree,
    mainCheckout: realOrNull(main),
    gitDirs: here
      ? (git(here, ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"])?.split("\n") ?? null)
      : null,
    topLevel: here ? realOrNull(git(here, ["rev-parse", "--show-toplevel"])) : null,
    headRef: here ? git(here, ["symbolic-ref", "--quiet", "HEAD"]) : null,
    headCommit: here && hostWorker ? git(here, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]) : null,
    branchTip:
      here && hostWorker && branch
        ? git(here, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`])
        : null,
    commitId: here && command ? git(here, ["rev-parse", "--verify", "--quiet", `${command.sha}^{commit}`]) : null,
    replaceRefs: here ? git(here, ["for-each-ref", "--format=%(refname)", "refs/replace/"]) : null,
    configKeys: here ? (git(here, ["config", "--list", "--name-only"])?.split("\n") ?? null) : null,
  });
  if (verdict.stop === "commit") {
    const head = here ? git(here, ["rev-parse", "HEAD"]) : null;
    return {
      stop: "commit",
      hint:
        `This is the merge of your merge turn: it needs the commit approval for your branch's current commit${head ? ` (${head})` : ""}. Once that is recorded, run the same command again.` +
        (hostWorker
          ? " Then move your branch to the merge commit with your worktree's advance-branch command, alone in its call."
          : ""),
      relaunch: false,
    };
  }
  if (!verdict.because) return { stop: verdict.stop, hint: "", relaunch: false };
  if (verdict.because === STALE_VIEW)
    return { stop: verdict.stop, hint: `Nothing was run: ${STALE_VIEW}.`, relaunch: true };
  const why = `This call needs the merge stop because ${verdict.because}.`;
  const holds = verdict.because !== NO_TURN && typeof turn?.base === "string" && FULL_SHA.test(turn.base);
  const form =
    holds && worktreePath
      ? ` In your merge turn the handed commit needs only the commit approval for your branch's current commit, with exactly this command, alone in a Bash call: \`${handedMergeCommand(worktreePath, turn.base as string)}\` (only --no-ff and --no-edit may be added)${hostWorker ? ", run on your branch or on a HEAD detached at its tip" : ""}. Never rebase.`
      : "";
  return { stop: verdict.stop, hint: why + form, relaunch: false };
}
