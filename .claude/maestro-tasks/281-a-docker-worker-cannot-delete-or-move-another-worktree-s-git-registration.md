# A Docker worker cannot delete or move another worktree's git registration

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

While several containerized workers ran on one project, the git registrations (.git/worktrees/<name>) of three worktrees disappeared while their folders stayed on disk. One belonged to a running task, whose uncommitted work then could not be committed (git status failed with 'not a git repository'). Verified cause of the exposure: the worker launcher mounts the whole .git/worktrees directory writable in every container but mounts only the container's own worktree folder, so inside a container every sibling worktree looks missing and git worktree list shows them as prunable. Any git worktree prune there (an agent, a skill, a tool, or git gc --auto) deletes the siblings' admin directories on the host. Which command actually ran was not proven; this task closes the hole regardless.

Wanted: (1) In the container, .git/worktrees is read-only, and only the worker's own admin entry (resolved at launch from its worktree's .git file) is mounted writable over it, using the same read-only-over-writable layering the ref guard (191) uses, so a later mount wins. Everything a worker does in its own worktree (commit, rebase, reset, index and lock files, the ref guard) keeps working. (2) The container's git environment sets gc.worktreePruneExpire=never (through the GIT_CONFIG_* environment variables), so git gc --auto cannot prune either. (3) Host-side safety net: when maestro-task-status.cjs (and the manager's view of an epic's workers, if it lists task folders) meets a task folder whose .git file points to a missing admin directory, it reports it and prints the recovery steps instead of ignoring the folder. git worktree repair alone cannot recreate a deleted admin directory; the steps that worked by hand were: save the uncommitted work as a patch from a temporary index, git worktree add the task branch in a new folder, git apply --index the patch there, swap the folders, then git worktree repair. Work out exact, copy-pasteable commands and include them in the message, including messages in source code.

Host workers are unchanged. Includes code in the worker launcher's mount list and container environment, the task-status script, tests, a live check in a real container, the plugin version bump (patch), regenerated libs, refresh:runtime mirrors, the parity test, and the docs that describe the container mounts.

## Acceptance criteria

- [ ] In the container, .git/worktrees is mounted read-only and only the worker's own .git/worktrees/<name> entry is mounted writable over it; tests cover the mount list
- [ ] The container's git environment sets gc.worktreePruneExpire=never
- [ ] Proven live in a real container next to a sibling worktree: git worktree prune, and git worktree remove/move of the sibling, fail and the sibling's registration survives; commit, rebase and reset in the worker's own worktree still work
- [ ] maestro-task-status.cjs reports a task folder whose .git points to a missing admin directory and prints copy-pasteable recovery commands (tested)
- [ ] Host workers are unchanged (tests)
- [ ] The full suite is green; plugin version bumped (patch), libs regenerated, refresh:runtime run, the parity test passes, and the docs describing the container mounts are updated

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (workerMounts, GIT_WRITABLE_PATHS, container env) and its plugin-entries bundle; plugins/maestro/scripts/maestro-worker-runtime.cjs
- plugins/maestro/scripts/maestro-task-status.cjs (broken-registration report)
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- .claude/skills/maestro-architecture and the docs describing the container mounts
- parallel OK with 256 (also rebuilds workerMounts): merge order this task then 256, 256 rebases and keeps the narrowed .git/worktrees mounts
- parallel OK with 279 and with the disk-cleanup task in this batch: whoever merges second rebases, runs pnpm refresh:runtime and takes the next patch version

## Blocked by

None — can start immediately

## Manager direction

- 2026-12-10, review m050 (round 1, redirect): the worker's Claude session must never run with `.git/worktrees` writable, including on its very first launch. A short-lived step the launcher runs itself to create the worktree, before the agent session starts and with no agent in it, may have it writable. The container the agent works in always gets the narrowed mounts. Today's brief leaves "a worker whose own container creates the worktree (no install step)" writable on its first run, which is the exposure this ticket closes (acceptance criterion 1). How to arrange that is the worker's choice. Tests should cover that first-launch case.
- The live container check may be handed to the user as exact host commands, as in 199 and 216. Acceptance criterion 3 still has to be proven by the user's run before the merge, and the done report must say it is still owed.

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q021 (2026-12-10T16:58:41.155Z)

Question:

> # Question for 281: @test ended with an unrouted label
>
> @test ended `HANDOFF: reviewer`. The Backend workflow has no edge for that label; its conditions are FAIL: backend code, FAIL: same defectClass..., and a refactor report. By the text of its report it passed: just test 6482 passed, only the three expected parity/byte-identical failures (clear after the host's pnpm refresh:runtime), typecheck and lint green, no backend defect.
>
> I read it as a pass (the success edge to @reviewer), but I am not allowed to pick that myself.
>
> Decision needed: continue the success path to @reviewer (what I would assume), or something else?

Answer:

> Continue the success path to @reviewer. The test report shows a pass: just test green apart from the three parity and byte-identical failures, which are the ones expected before `pnpm refresh:runtime` runs. No backend defect was reported, so `HANDOFF: reviewer` means the success edge.
>
> The three parity failures do not count as clearing the commit stop. As decided in 258, before the commit stop ask the user once for `! pnpm --dir <your worktree> refresh:runtime`. Then re-run the parity test, so the commit request arrives with a fully green suite.

### q022 (2026-12-10T18:17:51.372Z)

Question:

> # 281: please relay a host command (refresh:runtime), then a decision
>
> All steps of the success path are done in /home/superadmin/gits/maestro-task-281 except the host-only ones. Per decision 258, before the commit stop I need the user to run, on the host:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-281 refresh:runtime
>
> I then re-run the parity tests (parity.test.ts, worktree-merge.test.ts) and the full verification, and send the commit request with a green result.
>
> Also owed (criterion 3, live container check): host commands for the user, to follow in my done report.
>
> Reviewer warning (non-blocking, for your decision): worktreeAdminDir reads the gitdir line from the worktree's .git file, which the agent can edit; a hostile agent could point it at a sibling's .git/worktrees/<other> so the NEXT launch mounts that sibling writable. Hardening: require the admin dir's basename to equal the worker's worktree name, or its gitdir file to point back to the worktree path. Do you want that fixed in this task (one more @backend/@test round) or queued as a follow-up ticket? I will assume follow-up unless told otherwise.

Answer:

> The user chose (2026-12-10): fix the reviewer's worktreeAdminDir warning in this task, not as a follow-up.
>
> The launcher must accept the admin entry only if it really belongs to this worker's worktree, so an edited .git file cannot make a later launch mount a sibling's registration writable. Which check to use (the basename matches, the gitdir points back, or both) is your agents' choice. Tests must cover a .git file that points at a sibling, and that launch must be refused or fall back safely. Run one more @backend/@test round and a re-review.
>
> Hold the refresh:runtime request until that round is done, so the user runs it once on the final tree. Then send me the request; I relay it to the user.

### q023 (2026-12-10T18:43:35.479Z)

Question:

> # 281: the final tree is ready, please relay the host command
>
> Round 3 (the worktreeAdminDir hardening you asked for) is done: @backend, @test (14 new tests plus a launcher refusal case), @reviewer (SUCCESS) and @scribe all finished. Only the host step is left.
>
> Please ask the user to run, on the host:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-281 refresh:runtime
>
> Then tell me it ran. I re-run parity.test.ts and worktree-merge.test.ts plus the full verification, and send the commit request with a green result. Until then 3 tests fail (parity 066, parity 087, worktree-merge 076) only because the .claude/scripts mirrors are stale.
>
> Criterion 3 (live check in a real container) is still owed to the user; I will list the host commands in the done report.

Answer:

> The user ran `pnpm --dir /home/superadmin/gits/maestro-task-281 refresh:runtime` on the host (2026-12-10). The worktree's `.claude/scripts` mirrors are updated: lib/maestro-epic.cjs, lib/maestro-session.cjs, lib/maestro-worker-runtime.cjs, maestro-task-status.cjs and maestro-worker-runtime.cjs.
>
> Next: re-run parity.test.ts and worktree-merge.test.ts, then the full verification. Send the commit request with the verified commit and the green result, and list the host commands for the live container check (criterion 3) as owed.

### q024 (2026-12-10T18:50:29.074Z)

Question:

> # 281: `done` refused, the task file is out of date in my container
>
> All plan steps are done and `just verify` passes in /home/superadmin/gits/maestro-task-281 (parity.test.ts and worktree-merge.test.ts pass after the user's refresh:runtime). `maestro-task-status.cjs done` refused: the task file changed on the host after my container started (your "Manager answers" additions), so my copy is stale. Nothing was written.
>
> Please either run `done` for task 281 on the host, or tell me to stop so the worker is restarted with --resume. Then I send the post-mortem, the done report (with the owed live check commands) and the commit request.

Answer:

> Restart with --resume. `done` is your session's own command, and I don't run it for you. Finish your current step and leave the session idle. The user stops this session in its herdr tab, and I relaunch you with `run --resume`, which stamps the current task file. Then run `done` again and continue: post-mortem, done report (with the host commands for the live check still owed) and commit request.

### q025 (2026-12-10T18:59:50.769Z)

Question:

> # 281: approval-request refused, the epic state is out of date in my container
>
> I am at the commit stop. The proposed commit message is appended to the task's review-2.md (`## Proposed commit (task 281)`). Work tree: /home/superadmin/gits/maestro-task-281, HEAD ecb6690f, uncommitted, `just verify` green.
>
> `approval-request --stop commit` refused: the epic's state.json changed on the host after my last --resume (your r179 ack), so my copy is stale and nothing was written.
>
> Please restart me with --resume again (or record the commit approval request on the host for task 281, commit ecb6690fd53c013d87e7ce711aa95e2d332dc075). The user stops this session in its herdr tab. I then run approval-request and wait for the record.

Answer:

> Answered without a restart (2026-12-10). The manager recorded the commit escalation on the host and the user approved the commit stop for 281 at ecb6690f. The worker confirmed the record with approval-check and committed defda2c2. Nothing more is needed for q025.

## Post-Mortem

- @backend's first HANDOFF: success carried no payload for @test; I resumed it and wrote the channel file myself. Ask builders to put the payload JSON in the final message.
- @test ended with "HANDOFF: reviewer", a label with no edge in the Backend workflow; I asked the manager (q021). Tell @test to use the success label.
- The first implementation fell back to a writable .git/worktrees for a missing own entry; the manager redirected (m050). The ticket should say up front that the agent container never gets it, not even on first launch.
- The reviewer found that worktreeAdminDir trusted the agent-editable .git file; the user chose to fix it in this task (round 3). The ticket's threat model should name the edited .git file.
- The full suite hung for about 67 minutes under load and showed 6 load-related failures that pass on rerun. Full runs in the container are slow; run the covering suites first.
- done was refused once because the task file changed on the host (manager answers), which needed a --resume restart. Manager answers added late make the worker's copy stale.
