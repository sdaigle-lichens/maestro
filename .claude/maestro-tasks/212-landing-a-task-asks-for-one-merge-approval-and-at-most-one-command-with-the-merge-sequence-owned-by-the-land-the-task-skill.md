# Landing a task asks for one merge approval and at most one ! command, with the merge sequence owned by the land-the-task skill

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Over the last ~20 tasks, merging a task locally needed the user 5 or 6 times. When `merge` meets a local change it would overwrite, it refuses and prints manual steps (stash, ask again, merge, stash pop), and every sandbox-blocked step hands over its own `!` command. The last step is easy to drop: after the task-203 merge the user's Docker settings in .claude/maestro.json sat in an unpopped stash and were lost from the working tree until the manager re-applied them. Goal: one merge approval and at most one `!` command per landing, and no local change ever lost.

Architecture (the user's direction: most logic in the land-the-task skill, decoupled from the script). The script keeps small guarded primitives. The skill owns the sequence.
- New read-only script command `merge-plan <task>` in the task-status script (the app's landing-guards core, regenerated into the plugin libs). It writes nothing and prints one machine-readable report: READY or NEEDS. It classifies each local change: bookkeeping it auto-commits; identical to the branch (restore); different (set aside); new in this checkout (commit). It names the steps the sandbox would block. Every step carries its exact, already-quoted command. `merge` keeps its guards and still refuses on a dirty tree; its refusal text points to `merge-plan` instead of listing steps itself.
- The land-the-task skill's merge step owns the sequencing: run merge-plan; ask the single merge approval, showing the plan; set aside the differing changes with a named stash; run merge; restore the stash (on a conflict keep the stash, name it and stop); whenever a step would be sandbox-blocked, join every remaining step's command from the plan with && into ONE `!` line for the user, then check the result with merge-plan and git stash list. The skill never composes git arguments itself, only joins the printed commands. A stash made for a merge is always restored or reported by name before the skill ends. A plan that changed after the approval needs a new approval.
- The maestro-manager skill's 'Merging a containerized worker's task' section follows the same land-the-task merge sequence on the host instead of describing its own.
- Rebasing a containerized task onto a newer main (added from the epic post-mortem). A container cannot rebase (read-only shared .git) and neither can a sandboxed manager (.git/worktrees is read-only), so in task 210 the manager asked the worker twice, the worker's rebase was left stuck halfway, and the user ran two separate `!` commands. The plan must cover this case: merge-plan reports when the task branch is behind the default branch and whether it merges cleanly (a read-only check such as git merge-tree), and lists the conflicting files. The skill then plans the rebase on the host from the start, never asks the container to rebase, and hands the user at most one `!` command to start the rebase plus one to stage the resolved files and continue it. The manager resolves the conflicts and runs the verification between those two commands. Generated lib or mirror conflicts keep the existing named resolution (refresh:runtime, parity test).
- Readable merge output (added from the epic post-mortem). `merge` runs the verify command and prints its full output, about 200KB, which a session cannot read back easily. merge writes the full verification log to a file it names and prints only the verification summary (test files and tests counts, duration) followed by the VERIFY line.

First, measure: count the approval prompts and `!` hand-offs per merge in the session logs (.claude/maestro_sessions/*/log.jsonl) of the last ~20 landed tasks, group them by cause, and report the before numbers. If a cause other than overwrite refusals and blocked steps dominates, say so and fix it within the same design.

Includes: real-git tests, rebuilt plugin libs (the user runs `! pnpm refresh:runtime`), skill text for land-the-task and maestro-manager, and a patch bump of the maestro plugin version.

## Acceptance criteria

- [ ] The report gives approvals and ! hand-offs per merge, grouped by cause, from the last ~20 landings' session logs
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
- blocked by 210 (same landing script, libs, manager skill and plugin.json); parallel OK with 211: merge order 210, then 211 and this task in merge order, the later one rebases, rebuilds the libs and takes the next patch

## Blocked by

- `210-an-epic-s-end-boundary-scopes-the-epic-s-own-merged-code-and-mark-merged-cleans-up-a-pr-task-s-worktree-and-branch.md`

## Manager direction

- Note n012 from containerized-workers reports the same incident: in the 203 merge a pre-merge stash of uncommitted `.claude/maestro.json` edits was never popped. `merge` itself never stashes, so the stash came from a hand-run step around the merge. Include their test: with `.claude/maestro.json` dirty on main, land a task by following the skill's sequence; afterwards the edit is still there, or the run stops and names the stash.
- Note n014 from containerized-workers (code-graph's task 097, 2026-12-07): a Docker worker committed, then rebased onto a sibling's branch and bumped its version in the container, which made a new commit and so a second commit approval (an approval is tied to one exact commit, by design; not changing that). Aim: after a containerized worker's commit approval, nothing in its flow leads it to rebase or bump in the container. Check the worker-facing text this task touches (land-the-task, the orchestrator's landing step, the manager skill) for any path that still does, and make sure an epic merge plan saying "the worker bumps" is not followed by a containerized worker: the rebase and the bump belong to the host merge.
