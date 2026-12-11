# Landing a task asks for one merge approval and at most one ! command, with the merge sequence owned by the land-the-task skill

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Over the last ~20 tasks, merging a task locally needed the user 5 or 6 times. When `merge` meets a local change it would overwrite, it refuses and prints manual steps (stash, ask again, merge, stash pop), and every sandbox-blocked step hands over its own `!` command. The last step is easy to drop: after the task-203 merge the user's Docker settings in .claude/maestro.json sat in an unpopped stash and were lost from the working tree until the manager re-applied them. Goal: one merge approval and at most one `!` command per landing, and no local change ever lost.

Architecture (the user's direction: most logic in the land-the-task skill, decoupled from the script). The script keeps small guarded primitives. The skill owns the sequence.
- New read-only script command `merge-plan <task>` in the task-status script (the app's landing-guards core, regenerated into the plugin libs). It writes nothing and prints one machine-readable report: READY or NEEDS. It classifies each local change: bookkeeping it auto-commits; identical to the branch (restore); different (set aside); new in this checkout (commit). It names the steps the sandbox would block. Every step carries its exact, already-quoted command. `merge` keeps its guards and still refuses on a dirty tree; its refusal text points to `merge-plan` instead of listing steps itself.
- The land-the-task skill's merge step owns the sequencing: run merge-plan; ask the single merge approval, showing the plan; set aside the differing changes with a named stash; run merge; restore the stash (on a conflict keep the stash, name it and stop); whenever a step would be sandbox-blocked, join every remaining step's command from the plan with && into ONE `!` line for the user, then check the result with merge-plan and git stash list. The skill never composes git arguments itself, only joins the printed commands. A stash made for a merge is always restored or reported by name before the skill ends. A plan that changed after the approval needs a new approval.
- The maestro-manager skill's 'Merging a containerized worker's task' section follows the same land-the-task merge sequence on the host instead of describing its own.
- Rebasing a containerized task onto a newer main (added from the epic post-mortem). **Check first (ticket review, 2026-12-10):** this bullet assumes a container cannot rebase (read-only shared .git), but the orchestrator template now tells a containerized worker "your own commits and rebases work as usual" (Step 1, the containerized-worker bullet), and task 273's worker planned an in-container rebase. Find out which is true on the current launcher and record it in the task notes; then make the template, land-the-task and the manager skill agree with it. If the container can rebase its own branch, keep this bullet's goal (no second commit approval, no rebase stuck halfway) but do not forbid it outright. The rest of this bullet as first written: a container cannot rebase and neither can a sandboxed manager (.git/worktrees is read-only), so in task 210 the manager asked the worker twice, the worker's rebase was left stuck halfway, and the user ran two separate `!` commands. The plan must cover this case: merge-plan reports when the task branch is behind the default branch and whether it merges cleanly (a read-only check such as git merge-tree), and lists the conflicting files. The skill then plans the rebase on the host from the start, never asks the container to rebase, and hands the user at most one `!` command to start the rebase plus one to stage the resolved files and continue it. The manager resolves the conflicts and runs the verification between those two commands. Generated lib or mirror conflicts keep the existing named resolution (refresh:runtime, parity test).
- Readable merge output (added from the epic post-mortem). `merge` runs the verify command and prints its full output, about 200KB, which a session cannot read back easily. merge writes the full verification log to a file it names and prints only the verification summary (test files and tests counts, duration) followed by the VERIFY line.

- Main is clean after a merge and finish-worker (folded in from task 259, ticket review 2026-12-10). After merging task 258 on 2026-12-07, main had five uncommitted files the user had to commit by hand (commit fc88cbf); three come from maestro. (a) `merge` writes the task's landing record into status.json (result merged, sha, time) AFTER its merge commit and never commits it. (b) The task's review brief (`.claude/maestro-tasks/<task>.review.md`, which a Docker worker writes into the main checkout's shared records) is not counted as bookkeeping, so the existing 'chore: bookkeeping before merging <branch>' commit (task 209, landing-guards' bookkeeping paths) skips it; verified on 258. (c) `maestro-epic.cjs finish-worker` writes the worker's finished state into the epic's state.json and never commits it. Wanted: the review brief of any task counts as bookkeeping (the task file itself still does not); once its landing record is written, merge commits the bookkeeping it wrote itself in one separate commit limited to those paths (the existing auto-commit helper is the template); mark-merged does the same for its record; finish-worker commits its own state.json change the same way. Each commit is local, never pushed, limited to its own paths; anything else staged or dirty stays as it was. A commit git refuses (a sandbox that cannot write .git) prints one line naming the uncommitted paths and does not fail the merge or the finish. A refused or undone merge writes no extra commit. A merge that stops SANDBOX-BLOCKED must leave the main checkout as it found it: no untracked copies of the branch's new files (reported 2026-12-07 by task 244's worker); confirm the cause first, and make merge-plan report that state. code-graph's `scribe-output/*.ast.json` written after a merge is code-graph's to fix and stays out of scope.

First, measure: count the approval prompts and `!` hand-offs per merge, group them by cause, and report the before numbers. Only about 10 session folders remain under .claude/maestro_sessions (older logs are deleted when a session ends), so measure from what is left there plus the epics' inboxes, post-mortem notes and the `chore: bookkeeping` / hand-commit history in git; say which landings the numbers cover. If a cause other than overwrite refusals and blocked steps dominates, say so and fix it within the same design.

Includes: real-git tests, rebuilt plugin libs (the user runs `! pnpm refresh:runtime`), skill text for land-the-task and maestro-manager, and a patch bump of the maestro plugin version.

## Acceptance criteria

- [ ] The report gives approvals and ! hand-offs per merge, grouped by cause, from the session logs and records that remain, and names the landings covered
- [ ] Whether a containerized worker can rebase its own branch is recorded, and the template, land-the-task and maestro-manager agree with it
- [ ] A task's review brief counts as bookkeeping, so the pre-merge bookkeeping commit includes a dirty one; a task file itself still does not
- [ ] After a successful merge, the landing record is committed in a separate bookkeeping commit limited to its own paths; mark-merged does the same; finish-worker commits its own state.json change; git status shows no maestro bookkeeping left behind
- [ ] Unrelated staged or dirty files are never included in these commits; nothing is pushed; a refused merge writes no extra commit; a commit git refuses prints one line naming the paths and the merge or finish still succeeds
- [ ] A merge that stops SANDBOX-BLOCKED leaves no untracked copies of the branch's files (cause confirmed first); real-git tests cover each of these cases
- [ ] merge-plan writes nothing and reports READY or NEEDS. Each local change is classified, every step carries its exact command, and sandbox-blocked steps are named. Real-git tests cover a differing file, an identical file, a new file, a bookkeeping file and a blocked path
- [ ] merge keeps all its guards and still refuses on a dirty tree; its refusal points to merge-plan
- [ ] Following the land-the-task skill's sequence, a merge with a locally modified, differing file asks one approval, merges, and restores the change. A real-git test proves the change survives, and that a conflict on restore keeps and names the stash
- [ ] When any step is sandbox-blocked, the skill hands over exactly one ! command covering every remaining step
- [ ] The maestro-manager skill's host merge for a containerized worker uses the same sequence
- [ ] Tests that pinned the old refusal step text are replaced by merge-plan tests
- [ ] For a task branch behind the default branch, merge-plan reports it as behind, says whether it merges cleanly and names the conflicting files. A real-git test covers a clean case and a conflicting one
- [ ] The land-the-task and maestro-manager skill text never asks a containerized worker to rebase. A host rebase with conflicts costs the user at most two `!` commands (start, then stage and continue), with the conflict resolution and the verification between them
- [ ] merge writes the full verification output to a file it names and prints only the summary and the VERIFY line. A test checks the printed output stays short and the log file holds the full output
- [ ] Plugin libs rebuilt, parity test passes after the user's pnpm refresh:runtime, maestro plugin patch bump, just verify green

## Touched surfaces

- apps/maestro/src/core/landing-guards.ts (formatOverwriteRefusal, merge-plan core)
- plugins/maestro/scripts/maestro-task-status.cjs (merge-plan command, merge refusal text)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/skills/land-the-task/SKILL.md (step 9 sequence)
- plugins/maestro/skills/land-the-task-with-pr/SKILL.md (only if it shares the step text)
- plugins/maestro/skills/maestro-manager/SKILL.md (Merging a containerized worker's task)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- apps/maestro/test/core (merge-plan and sequence tests)
- apps/maestro/src/core/verify-command.ts (summary and log file for merge's verification output)
- apps/maestro/src/core/landing.ts and the merge / mark-merged entry (landing record commit, from 259)
- apps/maestro/src/core/plugin-entries/maestro-epic.ts or the epic logic behind finish-worker (state.json commit, from 259)
- .claude/skills/task-queue/sub-concepts/landing.md (if it describes what a merge leaves behind)
- plugins/maestro/templates/maestro/SKILL.md (only if the container-rebase check changes the containerized-worker bullet)
- 210 and 211 are merged; 213 is blocked by this task. Version, libs and mirrors overlap every open plugin task: whoever merges second rebases, rebuilds and takes the next patch

## Blocked by

None — can start immediately

## Manager direction

- Note n012 from containerized-workers reports the same incident: in the 203 merge a pre-merge stash of uncommitted `.claude/maestro.json` edits was never popped. `merge` itself never stashes, so the stash came from a hand-run step around the merge. Include their test: with `.claude/maestro.json` dirty on main, land a task by following the skill's sequence; afterwards the edit is still there, or the run stops and names the stash.
- Note n014 from containerized-workers (code-graph's task 097, 2026-12-07): a Docker worker committed, then rebased onto a sibling's branch and bumped its version in the container, which made a new commit and so a second commit approval (an approval is tied to one exact commit, by design; not changing that). Aim: after a containerized worker's commit approval, nothing in its flow leads it to rebase or bump in the container. Check the worker-facing text this task touches (land-the-task, the orchestrator's landing step, the manager skill) for any path that still does, and make sure an epic merge plan saying "the worker bumps" is not followed by a containerized worker: the rebase and the bump belong to the host merge.
- Note n016 from containerized-workers (2026-12-11): their task 288 is blocked by this one and builds on its container-rebase check. Record the check's result (can a container rebase its own branch on the current launcher, and how you established it) in the task notes, plainly enough for 288 to rely on. Keep this ticket's rule that a containerized worker is never asked to rebase: 288, not this task, adds the one exception (a merge-turn refresh with a full rerun in the container). Also merged since this ticket was written and touching the same files: containerized-workers 218 and 282 (`maestro-task-status.cjs`, version, libs, mirrors); start from current main.
