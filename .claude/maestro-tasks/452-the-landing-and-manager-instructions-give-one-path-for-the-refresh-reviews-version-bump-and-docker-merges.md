# The landing and manager instructions give one path for the refresh, reviews, version bump and Docker merges

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Published skill text, instruction text in source code (messages included), small code changes in two printed commands, wording tests, this repo's rules and skills, rebuilt plugin libs and a plugin version bump (patch). No approval, check or guard changes: every item removes a contradiction or a call that changes nothing. Before changing a passage, open the code it describes and confirm what it does today.

Goal: the user controls every worker from the manager session. An audit on 2026-12-30 found old and new instructions side by side.

(1) Refresh. Every text found by searching for 'refresh:runtime' that says who to ask gives three cases: a worker whose questions go to its manager files it as a question to the manager; any other worker in an epic with a manager reports it to the manager first; no epic, or no reachable manager: ask the user. Always with the exact command for its own worktree (pnpm --dir <worktree> refresh:runtime). Timing, decided by the user: once the plugin changes are complete, before the review, and again only if a later fix changes plugin files or the merge turn conflicts in generated plugin files. Published text stays project-agnostic: it speaks of a command only the host can run and names the refresh only where it already does. Task 437, on hold, would remove the need for this command: do not start any of it, and add no refresh inside the container.

(2) Human review. The manager-review stop tells a containerized worker that a human review 'still asks the user in this pane' (stop-instructions.ts, CONTAINER_REQUEST). It must say to follow the approval stop, which already sends it to the manager session when approvals_in_manager or manager_approval was recorded at launch. The [manager message] line itself is still never the user's approval. The spawning and docker-workers references that send the user to the worker's tab for reviews say the same: permission prompts appear in the worker's tab, reviews and approvals in the manager session when either setting is on.

(3) Docker merge. One procedure on both sides: in an epic the worker does the merge turn first (commit approval, merge of the handed commit, tested, merge approval), then sends a 'Merge request:' naming the task and the commit; the manager runs the docker-merge step that merge-plan prints. Remove the older text where the worker runs 'merge' only to print an 'excluded merge' command and the manager runs it and hands the user a '!' line (manager containerized-worker.md, land-the-task containerized-worker.md, DOCKER_MERGE in runtime-instructions.ts). A Docker task outside an epic cannot be merged that way (merge and tested both refuse, having nowhere to record its run): say to link it to an epic first, as the refusal already prints, then follow the one procedure. Fallbacks that the commands themselves print stay (the '!' lines for an older plugin, the stash apply commands after a restore conflict).

(4) Merge turn. Three texts say acknowledging the done report starts the turn; the ack command only records the acknowledgement. Say the acknowledgement makes the task eligible, and add one action to the report loop: for a Docker worker's done report that leaves the full verification to the landing, read merging.md and give the turn with the pinned approve --merge-turn, unless another task holds it or a small fix is uncommitted. Keep the exact-form rule for approve and approval-escalate: the three places that show approval-escalate in its plain form name the pinned form.

(5) Merge results sent once. For a Docker worker, merge and the merge turn already type their own line into the worker's pane, and a refusal caused by the host is deliberately not sent. merging.md tells the manager to send both again. Say: a host worker only; for a Docker worker send nothing unless the command prints that it was not delivered.

(6) Version bump. A containerized worker is told never to bump, but the project's own verification can require the bump, so its tested run would fail and no merge request could follow. New rule, in project-agnostic words: when the project requires a version bump for the changed files, the worker makes it in its own commit; after merging the handed commit in its merge turn, if the version is not higher than the handed commit's, it adds one commit with only the version change, before tested. If that merge conflicts anyway, set the version in the conflict resolution instead, with no extra commit. The extra commit is NOT covered by the approval the turn gave: that record is for the earlier commit, so the worker files a new approval-request --stop commit for the merge commit, after running the affected tests on it, and names that run. Whoever does this never picks a version from the container's own view of the default branch, only from the handed commit. Align merging.md, the land-the-task container table, the wording 'whoever merges bumps' in spawning.md, the manager's SKILL.md row that forbids asking a container to bump, and the text of mergeTurnSteps in merge-turn-gate.ts, which is typed into the worker's pane and goes straight from the merge to tested (its text only, never its decision logic). The plan review read the gate as accepting this commit under a new approval; prove it with a test, and if it does not hold, stop and ask rather than change the gate.

(7) Relaunch command. The command watch_epic prints when the doorbell is off (LAUNCH_COMMAND in maestro-epic-channel.cjs) starts a new conversation. Add --resume with the session name, as opening.md already does.

(8) Calls that change nothing. A host worker whose end skill will commit the work sends no epic report before that commit (today it is always refused), as the Docker text already says. Under manager_approval, outside the merge turn, land-the-task runs approval-request directly instead of approval-check first. The check list before the landing no longer names verify_command, which is the full suite in many projects: only the type check and affected tests the project's rules name.

(9) Smaller reads for the manager. Move the parts of the manager's containerized-worker.md about a worker's question and about replying to it into their own small reference with its event-table row, so a question does not load the merge and container text (about 19 KB). Limit the pre-launch read of docker-workers.md to its launch section. Add the missing launch-failed row to the event table. Follow .claude/rules/maestro-manager-size-caps.md and update every pointer to a moved section, those in code included.

(10) After planning a single epic, to-maestro-tasks tells the user to open one session per ready task by hand. Say to start the manager, which spawns them; hand-opened sessions stay only for a run without a manager.

## Acceptance criteria

- [ ] Every text found by searching for 'refresh:runtime' that says who to ask gives the three cases, the exact command for the worker's worktree, and the timing: before the review, again only if a later fix changes plugin files or the merge turn conflicts in generated plugin files
- [ ] No text sends a containerized worker's human review to its own pane when approvals_in_manager or manager_approval was recorded and the manager is reachable; the wording tests cover the manager-review stop
- [ ] The Docker merge is described the same way for the worker and the manager: no 'excluded merge' step, and no '!' line for the user when merge-plan prints a runnable docker-merge; the fallbacks the commands print stay; a Docker task outside an epic is told to link to one first
- [ ] No text says an acknowledgement starts a merge turn, and the report loop names the action that gives it; merge results and merge turns are sent by hand only to a host worker or after a printed delivery failure
- [ ] The bump rule is the same in every text that mentions it, the typed merge-turn steps and the manager's SKILL.md included, lets a containerized worker's tested run pass a project check that requires a bump, and changes no gate; a test shows the extra version commit is refused under the turn's own approval and accepted under a new one
- [ ] The relaunch command watch_epic prints resumes the session by name, with its test updated
- [ ] A host worker with an end skill sends one done report, after the commit; the wording tests cover it
- [ ] A worker's question reaches the manager without the merge text being needed, launch-failed has its event-table row, the size caps hold and no pointer names a section that moved
- [ ] The done report lists every approval, check and user-only stop named in the changed texts before and after, and none is lost
- [ ] The full verification passes at the landing (parity needs one host refresh first)

## Touched surfaces

- apps/maestro/src/core/runtime-instructions.ts, stop-instructions.ts (CONTAINER_REQUEST only), report-defaults.ts if it says who to ask; worker-runtime.ts messages
- apps/maestro/src/core/merge-turn-gate.ts (text of mergeTurnSteps only; guarded: cold review) and its tests (merge-turn-297, merge-turn-handover-410)
- plugins/maestro/scripts/maestro-epic-channel.cjs, maestro-task-status.cjs (conflict message only; guarded: cold review)
- plugins/maestro/skills/maestro-manager/SKILL.md and references (containerized-worker, docker-workers, merging, reports, approvals, spawning, one new reference for a worker's question)
- plugins/maestro/skills/land-the-task/SKILL.md and references (containerized-worker, branch-conflicts, host-merge-turn, approval-request)
- plugins/maestro/skills/to-maestro-tasks/references/epics.md
- .claude/rules/plugin-publishing.md; .claude/skills (updating-maestro, maestro-architecture, task-queue, workers-and-landing); apps/maestro/.claude/skills (plugin-libs-parity, fast-test-suite); .claude/reports/backend.md (refresh sentence)
- generated: plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with the session-file task (task 1 of this batch; shared: maestro-task-status.cjs in different parts, the maestro-architecture skill, generated files, version): whichever lands second merges the first and rebuilds the generated files
- parallel OK with 448, 449 and 450 (shared: the workers-and-landing skill, generated files, version): the later one brings in main

## Blocked by

- `447-a-sandboxed-manager-removes-a-merged-host-worker-s-worktree-and-branch-itself-with-the-exempt-finish-worker.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q009 (2026-12-31T01:23:41.730Z)

Question:

> # 452: second host refresh needed
>
> Blocked: parity.test.ts 066 and 087 fail. The cold-review fix (round 2) rebuilt 3 plugin libs and changed merge-turn-gate.ts and land-the-task/references/host-merge-turn.md, so the .claude/scripts mirrors (maestro-epic.cjs and others) are out of date. That is the "a later fix changes plugin files" case from your m022 note.
> Ask: have the user run on the host, once: `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-452 refresh:runtime`
> Meanwhile: the cold re-review runs now; it doesn't depend on the refresh. After your reply I rerun parity.test.ts before the @test step.
> Other results: just typecheck green; just affected-tests 7622 passed, 2 failed (the parity tests above), 13 skipped; full verification left to the landing.
> If unanswered: I wait before @test.

Answer:

> The user ran the second refresh:runtime for your worktree on the host. Checked: the 31 mirrored scripts in .claude/scripts match the plugin copies. Rerun parity.test.ts; if 066 and 087 pass, go on to the reviewer step. If either still fails, file a question with its output. If a later fix changes plugin files again, finish all fixes first, then ask for one refresh.
