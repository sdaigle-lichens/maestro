// `374`: the orchestrator's runtime-specific rules, printed by
// `maestro-task-status.cjs runtime <worker|merge>` for the runtime this session runs in
// (`MAESTRO_WORKER_RUNTIME` is `docker`: the containerized worker's text; anything else: the host's),
// instead of being loaded with the orchestrator skill in both runtimes. The project copy prints it, so it
// is refreshed with the template (`/maestro-update`, `pnpm refresh:runtime`), never only by the plugin.
//
// Pure: `renderRuntime` takes the part and whether the session is containerized. The CLI glue is
// `plugin-entries/maestro-stop-instructions.ts` (`runRuntime`).

export const RUNTIME_PARTS = ["worker", "merge"] as const;
export type RuntimePart = (typeof RUNTIME_PARTS)[number];

export function isRuntimePart(part: unknown): part is RuntimePart {
  return typeof part === "string" && (RUNTIME_PARTS as readonly string[]).includes(part);
}

/** The project-copy command that prints a part's rules for this session's runtime. */
export function runtimeCommand(part: RuntimePart): string {
  return `node .claude/scripts/maestro-task-status.cjs runtime ${part}`;
}

/** Step 2 onwards: what only a containerized worker does, read once and kept for the session. */
const DOCKER_WORKER = `Containerized worker (\`MAESTRO_WORKER_RUNTIME\` is \`docker\`): these rules hold for the rest of this session.

**The \`worktree\` and \`freeform-check\` lines.** The printed line has no \`! \`: run it yourself, alone in the call (it adopts your existing worktree).

**Don't trust what you read from the main checkout about the host.** A file the host replaced by rename can still show its old content here. That covers the main checkout's git state (\`git status\`, \`log\`, \`HEAD\`, branch \`main\`) and \`.claude/maestro-tasks/\`, \`status.json\` and task files included. Run your own \`git\` only in your worktree, and wherever you would name \`main\` (a diff, a log, a comparison), even from the worktree, use the commit in \`MAESTRO_WORKER_BASE\` (the host's default-branch commit at launch, which never moves) (unset: ask). Never hand-edit \`status.json\`. When a task file or a status that may be outdated decides what you do next, confirm it with the manager or the user. \`maestro-task-status.cjs\` (\`sync\`, \`done\`, \`mark-merged\`, \`land-result\`) and \`maestro-epic.cjs\` (\`report\`, \`review-request\`, \`note\`, the approval and worker commands) refuse with \`out of date in this container\`, writing nothing, when \`status.json\` or an epic's \`state.json\` is older than the host's, or a task file's text differs from what the host last stamped (any section, \`## Manager direction\` included). Then stop and tell the user or the manager; never retry or work around it (the host's fix is to restart this worker with \`--resume\`). That restart is needed only for \`sync\`, \`mark-merged\`, \`land-result\`, the task-file \`post-mortem\` and the epic writes other than the three below, or when the host gave no valid copy of the newer text (a task file edited by hand and not yet synced, or a host plugin from before \`391\`): \`done\` after the manager answered you or the host rewrote \`status.json\` for another task, \`post-mortem-add\`, \`report\`'s tracker read and \`approval-request --unreachable\` read the host's latest text, and a merge turn the manager gives and an approval it records also reach you with no restart. The container cannot move the host's branches: a \`git branch -f\`, \`update-ref\`, tag or push-style ref change on anything but your own \`task-NNN\` branch is rejected, and the default branch's ref file is read-only. Your own commits work as usual, and a containerized worker is never asked to rebase. In its merge turn the manager hands over a default-branch SHA: run the commit stop's approval check for your branch's current commit and request the commit approval only when it fails (\`410\`: the turn usually records it), merge that SHA with exactly \`git -C <your worktree> merge <sha>\`, run \`maestro-task-status.cjs tested <task> --base <sha>\` for the full suite (a red suite goes to the manager, never retried alone), then ask for the merge approval. A done report's commit must be your own work: a commit already on the default branch (including after you rebased onto, or merged, a newer one) is refused.

**Questions go to the manager too** when \`manager_approval\` was recorded for you at launch, \`MAESTRO_WORKER_RUNTIME\` is \`docker\` and the task is in an epic with a manager: every question that is not an approval stop (a confidence-check or design-check question, a design presented for approval, a HANDOFF label with no route, a \`blocked\` verdict, any other "ask the user") goes to the manager, never to the user in this pane. Before the first one, run \`node .claude/scripts/maestro-task-status.cjs stop question\`. The answer is a teammate's, never the user's approval.

**Step 6, the epic report.** The \`done\` command's output says no message is needed: send nothing and call neither \`SendMessage\` nor \`ListAgents\`.

**In a containerized worker (\`MAESTRO_WORKER_RUNTIME\` is \`docker\`), never run \`pnpm refresh:runtime\` in the container**: land-the-task step 5 says how to get it run on the host. The container has its own \`node_modules\`, so \`verify_command\` and the full verification (\`just verify\`) run inside it; a missing \`just\` or dependencies is a launcher problem to report, never a reason to skip a check. Its image carries the package manager, python3, the pinned test browser and \`worker_image\` in \`.claude/maestro.json\` (\`apt\`: Debian packages; \`rust\`: an exact toolchain, giving cargo; \`node\`: extra node majors such as \`["20"]\`, at \`/opt/node/<major>/bin/node\`, the default node first on PATH, \`"22"\` refused). A missing tool is reported, never worked around; the fix is that setting. **Docker is never available in the container** (the host's Docker socket is not mounted, on purpose). A verification step that needs Docker is neither skipped nor called passing: hand the user (or, under manager approval, the manager, who relays it) the exact command to run on the HOST, in your task worktree (\`! docker ...\` or \`! just <recipe>\` with the absolute path from \`git rev-parse --show-toplevel\`), then wait for the output and relay it as the user's run.`;

/** Step 2 onwards: what only a host session does. */
const HOST_WORKER = `Host session (\`MAESTRO_WORKER_RUNTIME\` is not \`docker\`): this rule holds for the rest of this session.

**A commit on your \`task-NNN\` branch fails because the branch ref cannot be updated** (a host worker under the Linux sandbox: \`couldn't set 'refs/heads/task-NNN'\`, or \`Unable to create '…/refs/heads/task-NNN.lock': Read-only file system\`): the branch did not move. Run \`git switch --detach\` and the same \`git commit\` in one call, then, alone in its call, the \`… maestro-advance-branch.cjs --task NNN --worktree …\` command from \`sandbox.excludedCommands\` in your worktree's \`.claude/settings.local.json\`, copied exactly (none listed: the user commits for you). It fast-forwards only your branch to that commit and puts HEAD back on it. Never move a branch any other way; on a refusal, tell the user.`;

/** Step 8: a containerized worker's merge runs on the host. */
const DOCKER_MERGE = `**Containerized worker (\`MAESTRO_WORKER_RUNTIME\` is \`docker\`): the merge runs on the host.** Never run \`git\` on the main checkout here (its state can be stale); \`merge\` and \`switch-back\` refuse here. Commit pending work (step 1), get the merge approval (the user here, or an \`APPROVED\` record), then run step 2's \`merge\`: it changes nothing and prints the exact host command. In an epic, send the manager a report starting \`Merge request:\` naming the task, the commit and that command, in user style with no background story (\`maestro-epic.cjs report\`, as in Step 6): the epic manager or the user runs it on the host. Outside an epic, give the user the command. Wait for the host's output, relay its \`VERIFY\` line, and never call the task merged before you have it. A refusal, conflict or ignored-file list it prints is resolved as steps 2 and 3 say, in this worktree where it can be (commit, then ask for the merge again).

Steps 1 to 3 below run on the host, never in this container.`;

const HOST_MERGE = `Host session (\`MAESTRO_WORKER_RUNTIME\` is not \`docker\`): Step 8's steps 1 to 3 apply as written.`;

const TEXT: Record<RuntimePart, { docker: string; host: string }> = {
  worker: { docker: DOCKER_WORKER, host: HOST_WORKER },
  merge: { docker: DOCKER_MERGE, host: HOST_MERGE },
};

/** The rules of `part` for a containerized (`docker`) or host session. */
export function renderRuntime(part: RuntimePart, docker: boolean): string {
  return docker ? TEXT[part].docker : TEXT[part].host;
}
