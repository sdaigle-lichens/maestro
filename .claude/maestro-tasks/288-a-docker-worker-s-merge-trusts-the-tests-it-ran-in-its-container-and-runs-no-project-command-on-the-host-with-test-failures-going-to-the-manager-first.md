# A Docker worker's merge trusts the tests it ran in its container and runs no project command on the host, with test failures going to the manager first

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The user's goal is a manager and worker workflow that runs without them. Today, when the manager merges a Docker worker's task, `merge` runs on the host outside the Bash sandbox and, after the merge commit, runs the project's `verify_command` there through a shell (`verifyMerged`). A `landing.regenerate` conflict runs another project command, and project git hooks fire too. So an unattended merge executes code a worker wrote, on the host. Anything but a green suite also goes straight to the user. Change both. Decided with the user: merges stay automatic; the worker's own test result is trusted; failures go to the manager first.

**1. The worker tests what will be merged.** Before its `Merge request:`, a Docker worker's branch contains the host's current default branch and the project's full verification passes in the container on that exact commit. A command records, per task, the tested commit, the default-branch SHA it contains and the result. That record is the worker's claim: a worker could forge it, and the accepted consequence is broken code on the default branch, never code run on the host by the merge. Say so in the docs. The verification uses the worker's normal launch setup, so the settings of tasks 285, 286 and 287 apply once they land; do not depend on them.

**2. One merge turn at a time.** The manager gives one worker the merge turn together with the host's default-branch SHA; that is how a container, whose view of the default branch can be stale, learns it. The other finished workers wait and do not retest until their turn. Assumed, unverified: that the container can reach that commit's objects and either rebase or merge it into its branch (task 212 was to establish this; use what it recorded). If it cannot, report that before building further.

This replaces task 212's rule that a container is never asked to rebase (and note n014 in its Manager direction): bringing in the default branch during the merge turn, then retesting, becomes the one permitted case. Bringing it in makes a new commit that needs its own commit approval; under `manager_approval` the manager gives it. Keep 212's single merge approval and its merge-plan sequence.

**3. The host merge runs only git.** For a Docker worker's task, `merge` checks the record and then merges with git hooks and fsmonitor off, and without running `verify_command`, `landing.regenerate` or any other project command. It refuses, changes nothing and prints the next step when the record is missing, red or for another commit, or when the default branch moved since the tested SHA in anything but Maestro's bookkeeping. Bookkeeping is exactly: `status.json`, task files and review files under `.claude/maestro-tasks/`, `.claude/epics/**`, `scribe-output/**`, and stamp-only (version and sha) changes of skill frontmatter. Conflicts limited to `scribe-output/**` or `status.json` keep the resolution they have today when it needs no project command; any other conflict goes back to the worker. Whether a task was run by a Docker worker comes from the recorded worker runtime, never from a flag the caller passes. Task 284 will add a project teardown command to this merge and is blocked by this task: say in the landing doc which rule it must follow (a project command run by an unattended merge is not allowed; it is read from the default branch as it was before the merge, or handed to the user).

**4. Changes that would run on the host ask the user.** `merge` computes from git, not from the worker's report, whether the branch changes something that runs in host sessions: `.claude/settings*.json`, `.claude/scripts/**`, `.claude/hooks/**`, other files a registered hook runs, `.claude/skills/**`, `.claude/agents/**`, `.claude/rules/**`, `.claude/maestro.json`, `.mcp.json`, `CLAUDE.md`, a tracked git hooks folder, and plugin source run directly from the checkout. If so it proceeds only with the user's recorded answer for the merge of that commit. In this repository most plugin tasks will hit this; that is intended. Their mirrors still come from the user's refresh step before the commit stop (land-the-task step 5), and the container's test run happens after it.

**5. Failure rules**, in the published manager skill and in the approval code. A merge with a red suite is never approved. A red suite no longer always escalates:

| Failure | Goes to |
| --- | --- |
| the worker's change broke a test | back to the worker, one fix attempt |
| looks temporary (timing, network) | one rerun |
| still red after that fix attempt or rerun | the user |
| already failing on the default branch | the user, with a proposed ticket |
| the fix would weaken or delete a test or change scope | the user |
| a security finding, or any push | the user |

Each fix is a new commit and approvals are tied to one commit, so count attempts per task in command-managed state, not per commit. land-the-task step 6 ('A red suite stops here') must agree: a Docker worker under manager approval reports the failure to the manager and waits.

Host workers' merges keep today's behaviour. This is code (task-status, epic and approval logic, regenerated plugin libs and mirrors), tests, published skill text (land-the-task, maestro-manager, the orchestrator template where it describes a container's landing), docs and a patch bump of the maestro plugin.

## Acceptance criteria

- [ ] Real-git test: merging a Docker worker's task with a valid passing record spawns no project command and fires no git hook on the host (a planted verify_command, landing.regenerate, post-merge hook and fsmonitor each leave no trace), and the merged tree equals the tested tree plus bookkeeping
- [ ] Tests: a missing record, a red record, a record for another commit, and a default branch that moved outside the listed bookkeeping paths are each refused with nothing changed and the next step printed; a default branch that moved only in bookkeeping paths still merges
- [ ] Test: a conflict that would need landing.regenerate goes back to the worker, with the merge undone and nothing run
- [ ] Test: whether the task is a Docker worker's comes from the recorded runtime, and a host worker's merge behaves as before
- [ ] Tests: a branch changing each listed kind of host-run file is refused without the user's recorded answer, even when the worker's report does not mention it, and merges with that answer
- [ ] The manager skill and land-the-task describe the merge turn: one worker at a time, the SHA handed over, the default branch brought in, the full suite rerun; the only permitted container rebase is stated, and no text left by 212 contradicts it
- [ ] Tests: the attempt count survives a new commit; the first worker-caused failure and the first temporary failure do not escalate; the second red suite on the task does; `approve` still refuses any merge whose suite is not green
- [ ] The manager skill, land-the-task step 6 and the approval code carry the same failure rules
- [ ] Docs state that the test record is the worker's claim and what a false one can and cannot do
- [ ] Plugin libs rebuilt, mirrors refreshed (the user runs pnpm refresh:runtime), parity test green, maestro plugin patch bump, just verify green
- [ ] The done report gives the user the steps for one live unattended Docker merge as a host check

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (merge, verifyMerged, runRegenerate) and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-epic.cjs (approve, approval-escalate, attempt count, merge turn)
- apps/maestro/src/core/{manager-approval,epics,verify-command,worktree,landing-guards,landing}.ts and tests
- plugins/maestro/scripts/lib/*.cjs (generated) and mirrors
- plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/skills/land-the-task/SKILL.md (and land-the-task-with-pr if it shares the text), plugins/maestro/templates/maestro/SKILL.md
- .claude/skills/task-queue/sub-concepts/landing.md, .claude/skills/maestro-architecture
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- task 212 (epic multi-epic-coordination) rewrites the same merge sequence and skill text first; 284 builds on this task; every open plugin task shares the version, libs and mirrors: whoever merges later rebases, rebuilds and re-bumps

## Blocked by

- `218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md`
- `256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md`
- `212-landing-a-task-asks-for-one-merge-approval-and-at-most-one-command-with-the-merge-sequence-owned-by-the-land-the-task-skill.md`
