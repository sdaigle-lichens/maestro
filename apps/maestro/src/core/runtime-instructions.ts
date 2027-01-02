// `374`: the orchestrator's runtime-specific rules, printed by
// `maestro-task-status.cjs runtime <part>` for the runtime this session runs in
// (`MAESTRO_WORKER_RUNTIME` is `docker`: the containerized worker's text; anything else: the host's),
// instead of being loaded with the orchestrator skill in both runtimes. `419`: the parts also hold the
// procedures of the late steps and special cases (freeform, routing, post-mortem, report, merge), so the
// template keeps only each step's trigger, first command and hard rules. The project copy prints it, so it
// is refreshed with the template (`/maestro-update`, `pnpm refresh:runtime`), never only by the plugin.
//
// Pure: `renderRuntime` takes the part and whether the session is containerized. The CLI glue is
// `plugin-entries/maestro-stop-instructions.ts` (`runRuntime`).

export const RUNTIME_PARTS = ["worker", "freeform", "routing", "post-mortem", "report", "merge"] as const;
export type RuntimePart = (typeof RUNTIME_PARTS)[number];

export function isRuntimePart(part: unknown): part is RuntimePart {
  return typeof part === "string" && (RUNTIME_PARTS as readonly string[]).includes(part);
}

/** The project-copy command that prints a part's rules for this session's runtime. */
export function runtimeCommand(part: RuntimePart): string {
  return `node .claude/scripts/maestro-task-status.cjs runtime ${part}`;
}

/** Shared by both worker texts (`419`, moved from Step 3). */
const VERIFY = `**Which checks run before the landing.** The type check and the affected tests are the ones the project's rules name. A ticket criterion "the full verification is green" is met by the landing run.`;

/** Step 2 onwards: what only a containerized worker does, read once and kept for the session. */
const DOCKER_WORKER = `Containerized worker (\`MAESTRO_WORKER_RUNTIME\` is \`docker\`): these rules hold for the rest of this session.

**The \`worktree\` and \`freeform-check\` lines.** The printed line has no \`! \`: run it yourself, alone in the call (it adopts your existing worktree).

**Don't trust what you read from the main checkout about the host.** A file the host replaced by rename can still show its old content here. That covers the main checkout's git state (\`git status\`, \`log\`, \`HEAD\`, branch \`main\`) and \`.claude/maestro-tasks/\`, \`status.json\` and task files included. Run your own \`git\` only in your worktree, and wherever you would name \`main\` (a diff, a log, a comparison), even from the worktree, use the commit in \`MAESTRO_WORKER_BASE\` (the host's default-branch commit at launch, which never moves) (unset: ask). Never hand-edit \`status.json\`. When a task file or a status that may be outdated decides what you do next, confirm it with the manager or the user. \`maestro-task-status.cjs\` (\`sync\`, \`done\`, \`mark-merged\`, \`land-result\`) and \`maestro-epic.cjs\` (\`report\`, \`review-request\`, \`note\`, the approval and worker commands) refuse with \`out of date in this container\`, writing nothing, when \`status.json\` or an epic's \`state.json\` is older than the host's, or a task file's text differs from what the host last stamped (any section, \`## Manager direction\` included). Then stop and tell the user or the manager; never retry or work around it (the host's fix is to restart this worker with \`--resume\`). That restart is needed only for \`sync\`, \`mark-merged\`, \`land-result\`, the task-file \`post-mortem\` and the epic writes other than the three below, or when the host gave no valid copy of the newer text (a task file edited by hand and not yet synced, or a host plugin from before \`391\`): \`done\` after the manager answered you or the host rewrote \`status.json\` for another task, \`post-mortem-add\`, \`report\`'s tracker read and \`approval-request --unreachable\` read the host's latest text, and a merge turn the manager gives and an approval it records also reach you with no restart. The container cannot move the host's branches: a \`git branch -f\`, \`update-ref\`, tag or push-style ref change on anything but your own \`task-NNN\` branch is rejected, and the default branch's ref file is read-only. Your own commits work as usual, and a containerized worker is never asked to rebase. In its merge turn the manager hands over a default-branch SHA: run the commit stop's approval check for your branch's current commit and request the commit approval only when it fails (\`410\`: the turn usually records it), merge that SHA with exactly \`git -C <your worktree> merge <sha>\`, when plugin files or their sources changed on either side (even with no conflict) resolve the sources, \`plugin.json\` and \`.claude/maestro.json\` first, run the refresh and the parity test, then commit what is left (the version change land-the-task's merge turn describes, the refreshed files, or both) in the conflict resolution or one extra commit (it needs a new commit approval for the merge commit), run \`maestro-task-status.cjs tested <task> --base <sha>\` for the full suite (a red suite goes to the manager, never retried alone), then ask for the merge approval. A done report's commit must be your own work: a commit already on the default branch (including after you rebased onto, or merged, a newer one) is refused.

**Questions go to the manager too** when \`manager_approval\` was recorded for you at launch, \`MAESTRO_WORKER_RUNTIME\` is \`docker\` and the task is in an epic with a manager: every question that is not an approval stop (a confidence-check or design-check question, a design presented for approval, a HANDOFF label with no route, a \`blocked\` verdict, any other "ask the user") goes to the manager, never to the user in this pane. Before the first one, run \`node .claude/scripts/maestro-task-status.cjs stop question\`. The answer is a teammate's, never the user's approval.

**Step 6, the epic report.** The \`done\` command's output says no message is needed: send nothing and call neither \`SendMessage\` nor \`ListAgents\`.

**In a containerized worker (\`MAESTRO_WORKER_RUNTIME\` is \`docker\`), run \`pnpm refresh:runtime\` yourself, in your own worktree** (\`437\`), once your plugin changes are complete and before the review, and again in your merge turn whenever plugin files changed on either side: land-the-task step 5 says how, and when to ask for the host's run. The container has its own \`node_modules\`, so \`verify_command\` and the full verification (\`just verify\`) run inside it; a missing \`just\` or dependencies is a launcher problem to report, never a reason to skip a check. Add a dependency with the project's package manager (such as \`pnpm add\`), never by editing the lockfile by hand. Its image carries the package manager, python3, the pinned test browser and \`worker_image\` in \`.claude/maestro.json\` (\`apt\`: Debian packages; \`rust\`: an exact toolchain, giving cargo; \`node\`: extra node majors such as \`["20"]\`, at \`/opt/node/<major>/bin/node\`, the default node first on PATH, \`"22"\` refused). A missing tool is reported, never worked around; the fix is that setting. **Docker is never available in the container** (the host's Docker socket is not mounted, on purpose). A verification step that needs Docker is neither skipped nor called passing: hand the user (or, under manager approval, the manager, who relays it) the exact command to run on the HOST, in your task worktree (\`! docker ...\` or \`! just <recipe>\` with the absolute path from \`git rev-parse --show-toplevel\`), then wait for the output and relay it as the user's run.

${VERIFY}`;

/** Step 2 onwards: what only a host session does. */
const HOST_WORKER = `Host session (\`MAESTRO_WORKER_RUNTIME\` is not \`docker\`): this rule holds for the rest of this session.

**A commit on your \`task-NNN\` branch fails because the branch ref cannot be updated** (a host worker under the Linux sandbox: \`couldn't set 'refs/heads/task-NNN'\`, or \`Unable to create '…/refs/heads/task-NNN.lock': Read-only file system\`): the branch did not move. Run \`git switch --detach\` and the same \`git commit\` in one call, then, alone in its call, the \`… maestro-advance-branch.cjs --task NNN --worktree …\` command from \`sandbox.excludedCommands\` in your worktree's \`.claude/settings.local.json\`, copied exactly (none listed: the user commits for you). It fast-forwards only your branch to that commit and puts HEAD back on it. Never move a branch any other way; on a refusal, tell the user.

${VERIFY}`;

/** Step 8: a containerized worker's merge runs on the host. */
const DOCKER_MERGE = `**Containerized worker (\`MAESTRO_WORKER_RUNTIME\` is \`docker\`): the merge runs on the host.** Never run \`git\` on the main checkout here (its state can be stale); \`merge\` and \`switch-back\` refuse here. One procedure: in an epic, do your merge turn first (land-the-task's merge turn: commit approval, merge of the handed commit, the install the turn prints when the merge changed the lockfile, \`tested\`, merge approval), then send the manager a report starting \`Merge request:\` naming the task and the commit, in user style with no background story (\`maestro-epic.cjs report\`, as in Step 6). The manager runs the docker-merge step that \`merge-plan\` prints, and the merge types its outcome to you as a \`[manager message]\` line: wait for it and never call the task merged before you have it. A task outside an epic: link it to an epic first, as the refusal prints, then follow the same procedure. A fallback a command prints (a \`!\` line for an older plugin, a stash apply command) still applies as printed. A refusal, conflict or ignored-file list the merge reports is resolved as steps 2 and 3 say, in this worktree where it can be (commit, then ask for the merge again).

Steps 1 to 3 below run on the host, never in this container.`;

const HOST_MERGE = `Host session (\`MAESTRO_WORKER_RUNTIME\` is not \`docker\`): Step 8's steps 1 to 3 apply as written.`;

/** Step 2, a request with no task file (`419`, moved from the template). */
const FREEFORM = `Freeform request (Step 2, no task file).

**A freeform request (no task file)** runs the command \`node .claude/scripts/maestro-task-status.cjs excluded freeform-check\` prints, alone in its call with nothing chained or prefixed (a printed \`! \` line is the user's to run: hand it over and wait), and follows its output: every run gets its own worktree \`freeform-<id>\`, handled exactly like a task worktree (absolute path in every dispatch prompt, Step 8 to merge). Only a lone host run where no worktree can be made stays in the main checkout, as the output says{{CONTAINER}}.`;

/** Step 3, the action lines and the plan by hand (`419`, moved from the template). */
const ROUTING = `Routing rules (Step 3), for the rest of this run.

**The plan.** \`maestro-set-session-workflow.cjs\` records it from the workflow's success path and prints it; without \`TaskCreate\` never track it from memory. A step added by hand: \`node .claude/scripts/maestro-task-status.cjs plan "<step>" "<step>" ...\` (exact labels in order, review stops included; never \`mark-task-done\`: \`done\` is that step, and \`plan\` refuses it). Re-recording keeps each matching step's status (done or skipped) and reopens a finished review stop when an unfinished step now runs before it that did not before (a new, ambiguous or moved step). On a loop-back, \`node .claude/scripts/maestro-task-status.cjs plan-step "<label looped back to>" pending\`: it resets every later step except a \`manager review\` already passed (a loop-back from a test or reviewer step never reopens it; if you reset a TaskCreate list by hand, keep the passed manager review completed too). A build step reopened by a loop-back may be marked \`plan-step "<label>" skipped\` when the fix changed nothing it uses (\`453\`); when unsure, resume it; a test, review, cold review, manager or human stop is never skipped this way.

**After each subagent returns, act on the ONE action line its reply brought.** A hook settles the reply (marks the plan step, applies a loop-back) and prints the line; never route from memory:
- \`NEXT: Task @x\` → a fresh \`Task\`. \`NEXT: SendMessage <agent_id> (resume @x) — deliver: <file>, ...\` → resume that \`agent_id\` (never by name), naming every \`deliver:\` path and telling it to Read each first (never read them yourself), every \`superseded: <file> (by round n)\` path as an earlier round to Read only if the newer one refers to it, and every \`write: <file>\` path as the file it writes its payload to for the route it takes; a refused \`SendMessage\`: a cold \`Task\`, silently. \`NEXT: Skill /x — then plan-step ...\` → run it inline, then that \`plan-step\`. \`NEXT: done — ...\` → Step 4.
- \`STOP: <manager review|human review> (round N) — ...\` → run that stop (above), then its \`plan-step\`, and act on the action line that \`plan-step\` prints last (\`395\`: a \`RUN:\` line after the manager review is the cold-review check). A \`; skips: <labels>\` tail names unfinished steps the route passed over: tell the user in one line, and mark one \`plan-step "<label>" skipped\` only when the route makes it moot.
- \`RUN: <command> — then take the edge it names ...\` → run it from the working folder; follow the named edge when it prints the named output, otherwise the \`NEXT\` step it names.
- \`WAIT: ...\` → another agent is still running: start nothing for its step. \`ASK: ...\` → run \`handoff-issues\` and handle each problem as below. \`NO PLAN: ...\` → run the command it names, then \`next\`.

**Listed broken tests (\`453\`).** In a workflow whose test step comes later, a cold review or human review before that step may go on when every failing test is one the builder listed, with its reason, in the \`brokenTests\` of its handoff to the test agent. A failing test not listed, or without a reason, blocks as before, and after the test step (final review, commit, merge, final report) every failing test blocks. The review file lists them as expected failures, never as green; the run is reported not green, and the approval gates are unchanged. Before the cold review, write \`.claude/maestro-tasks/<active_task without .md>.broken-tests.md\` holding only the builder's \`brokenTests\` list and its test run (command, result, tree), and give the cold reviewer that path, never the builder's test payload. After a cold review fix (\`457\`) the list may have changed: before the cold re-review, write that file again from the \`brokenTests\` and test run of the builder's newest test payload (the builder writes that payload again in the fix run); the test agent reads the same newest payload at its step.

**A reviewer's reply (\`453\`).** A \`SUCCESS\` whose doubts state a confirmed defect of the change is not a pass: resume the same reviewer once to give the verdict that fits.

**A skill step needing the previous payload.** Nothing delivers the previous payload to it: if it needs one, \`Read\` \`.claude/channels/<scope>/<its downstream receiver>/<upstream agent>.*.md\` (\`<scope>\`: \`task-<NNN>\` for the active task, else \`session-<first 8 chars of the session id>\`) and **leave the file in place** (only \`SubagentStart\` retires one).

If the hook didn't run, run \`node .claude/scripts/maestro-task-status.cjs next\`: it settles the log and prints the action line.`;

/** Step 5 (`419`, moved from the template). */
const POST_MORTEM = `Step 5, the post mortem.

Write each problem as the bullets below, in user style (the user reads them), to a scratch file and append them with \`node .claude/scripts/maestro-task-status.cjs post-mortem --file <bullets.md>\`, which adds the \`## Post-Mortem\` heading{{CONTAINER}}. \`/maestro-post-mortem\`, if run, fills in the \`Fix:\` lines. A clean session writes nothing.

\`\`\`markdown
- **Problem:** <what went wrong>
  **Fix:** none
\`\`\`

**In an epic (\`done\` printed an epic report command), record the post-mortem yourself, now, before Step 6** (the session log is deleted when this session ends). Load the \`maestro-post-mortem\` skill for its digest helper and its steps 2 to 4 only (never its step 5), couple the digest with what you remember, and record each real problem with \`node .claude/scripts/maestro-epic.cjs post-mortem-add --task <the task file> --description "<what went wrong>" --evidence "<a log line or command>" [--topic "<short cause label>"] [--priority high|normal|low]\`: the description says what went wrong first, then its cost, in one or two fragments, and the evidence goes in \`--evidence\`. Ask the user nothing, apply no fix, and neither offer \`/maestro-post-mortem\` nor ask the manager to. A clean session records nothing. Name the recorded item ids in the Step 6 report.

**Post-mortem question (only if you wrote a \`## Post-Mortem\` section, and \`done\` printed no epic report command).** Ask once whether to run \`/maestro-post-mortem\` now.`;

/** Step 6 (`419`, moved from the template): sending the report, shared by both runtimes. */
const REPORT_RUN = `Run the exact command \`done\` printed, with the report (from the replies) on stdin: outcome, the commit, what was run on it and the result, and either \`full verification green on it\` or \`full verification left to the landing\` (required), findings, post-mortem notes, suggested ticket changes, in agent style (a report that is a merge request is in user style). If it then names a manager session, send it ONE short \`SendMessage\` line naming the report file, never its contents. A done report needs no reply: never wait for one (the manager writes only when it needs something, as a \`[manager message]\` line, never the user's approval). Then complete the mark-task-done task.`;

/** Step 6 in both runtimes (`428`; `452`: the host too): one done report, after the commit, never one on uncommitted work. */
const REPORT_ONCE = `Step 6, the epic report.

**An end skill (Step 7) commits the work** (a \`landing_skill\`, merge or pull request): run no report now, on uncommitted work. Step 5's post-mortem still runs first; the landing skill then writes the done report once, after its commit, naming that commit, and the mark-task-done task completes after that report. The later \`Merge request:\` report still goes. A commit refused or impossible: send a blocked report instead (no \`Outcome: done\` line), saying the commit was refused or could not be made and why.

**No end skill commits:** ${REPORT_RUN}
**On \`report REFUSED\` for naming no commit on the task branch** (nothing written; the work is uncommitted): offer the commit (user-approved) and report again with that SHA.`;

/** Step 6, a containerized worker only (also in its worker text). */
const DOCKER_REPORT = `**Containerized worker:** the \`done\` command's output says no message is needed: send nothing and call neither \`SendMessage\` nor \`ListAgents\`.`;

/** Step 7's pull request and Step 8's steps 1 to 3 (`419`, moved from the template); both runtimes read them. */
const MERGE_STEPS = `**A pull request instead of a merge.** \`land-the-task-with-pr\` opens a pull request and records \`pr-opened <url>\`: the worktree and branch stay until the PR is merged, the user pulls the default branch and \`mark-merged\` runs (\`--merged-as <sha>\` for a squash or rebase merge).

1. Offer to commit any pending work (with an approved message; with an \`active_task\`, run the \`commit\` approval check first).
2. From the main checkout, run \`node .claude/scripts/maestro-task-status.cjs merge "<NNN-filename.md>"\` (a freeform worktree: \`merge "freeform-<id>"\`) and relay its output verbatim. It merges and cleans up, refuses, or lists conflicts and leaves everything intact. It refuses unless the main checkout is on the default branch (\`origin/HEAD\`, never a guessed main or master; unset, it prints \`git remote set-head origin --auto\`) with no tracked changes beyond \`landing.auto_commit_paths\` (committed as a separate \`chore:\` commit) and \`landing.never_commit_paths\` (kept, never committed). It waits a bounded time for \`landing.lock_files\`, rebuilds a conflict confined to \`landing.regenerate\` paths (long timeout, 600000 ms) and records \`merged\` or \`refused\`. A task merged by hand: \`mark-merged "<NNN-filename.md>"\`; with an open pull request (\`land-result ... pr-opened\`) it refuses until the PR head is on the local default branch, or takes \`--merged-as <sha>\` naming the landed commit. After a merge it prints \`VERIFY PASSED\`, \`VERIFY FAILED\`, \`VERIFY NOT CONFIGURED\`, or \`VERIFY SKIPPED\` naming the commit the same code was recorded green on: relay it and never call an unverified merge passing. With no landing skill this is the task's one full run: do not run it yourself first. A task committed on its branch in the main checkout merges the same way after \`maestro-task-status.cjs switch-back\`.
   **On a \`REFUSED\` listing ignored paths that exist only in the worktree** (removing it would delete them; \`done\` prints this list earlier but does not refuse), relay the list and the user's three exits: commit them (\`git add -f <path>\` in the worktree, then a user-approved commit), delete them, or waive with \`merge "<NNN-filename.md>" --accept-ignored\` (only when the user says losing them is intended). Never pass \`--accept-ignored\`, \`git add -f\` or delete on your own.
3. **On \`SANDBOX-BLOCKED\`**, or "unable to unlink ... Operation not permitted", don't retry: give the user the exact \`! ...\` command it printed. Never resolve a conflict, push or open a pull request unasked.`;

const TEXT: Record<RuntimePart, { docker: string; host: string }> = {
  worker: { docker: DOCKER_WORKER, host: HOST_WORKER },
  freeform: {
    docker: FREEFORM.replace("{{CONTAINER}}", "; a worker container never does"),
    host: FREEFORM.replace("{{CONTAINER}}", ""),
  },
  routing: { docker: ROUTING, host: ROUTING },
  "post-mortem": {
    docker: POST_MORTEM.replace(
      "{{CONTAINER}}",
      " (never `Edit` the task file in a container: it would then be refused as out of date)"
    ),
    host: POST_MORTEM.replace("{{CONTAINER}}", ""),
  },
  report: { docker: `${REPORT_ONCE}\n\n${DOCKER_REPORT}`, host: REPORT_ONCE },
  merge: { docker: `${DOCKER_MERGE}\n\n${MERGE_STEPS}`, host: `${HOST_MERGE}\n\n${MERGE_STEPS}` },
};

/** The rules of `part` for a containerized (`docker`) or host session. */
export function renderRuntime(part: RuntimePart, docker: boolean): string {
  return docker ? TEXT[part].docker : TEXT[part].host;
}
