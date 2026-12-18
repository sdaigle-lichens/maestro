# The epic manager sends any manager message to a Docker worker with one epic command, so the approval guard never stops its reply and the user never has to type it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the maestro-manager skill tells the manager to reply to a Docker worker by running herdr pane run <pane> "[manager message] ..." itself. The approval guard reads that quoted text as a shell command whose program word is `[manager`, cannot expand it, and refuses the call every time (observed three times on task 322: the user had to run each reply through a script). Updating the plugin does not fix it, and the guard's refusal is correct and stays. The commands that already work are the ones that type into the pane from inside the epic script (review-verdict, answer, through the shared worker-delivery code).

Build a new maestro-epic.cjs subcommand (for example `send --task <NNN-task.md> --file <message file>`) that delivers a free-form manager message to the task's recorded Docker worker pane through that same shared delivery code. Code, tests, skill text, comments and help text are all in scope, including messages printed by the epic script.

Decisions already made with the user (plan review F1-F8, all agreed):
- The message comes from a file only (`--file`, like `answer`); no inline text form is taught. The manager writes only the content; the command strips a leading `[manager message]` the text may already carry, so the worker never sees the marker twice. Whitespace is folded to one line, as the existing delivery does.
- The worker is addressed by `--task` only (no worker-name lookup).
- Run inside a container, the command refuses and types nothing (as review-verdict delivers only from the host).
- The approval guard lets only an epic's manager run it: add it to the guard's manager-only subcommand check that today covers approve and approval-escalate. This is the one guard change; nothing else in the guard changes.
- Before typing, it refuses the manager's own pane and a pane recorded for another worker, reusing the checks close-worker already makes on a recorded pane.
- Outcomes are never silent: delivered exits 0; a host worker prints that nothing was sent and that this worker is reached by SendMessage; no recorded pane, an invalid pane, a refused pane and an unreachable herdr each print a plain reason naming the worker; every outcome other than delivered exits non-zero.
- Every place that tells the manager to run herdr pane run with a manager message changes: the skill's "Replying to a containerized worker" section (and the lines that point to it), the merge-turn output (merge-turn delivers its own line to a Docker worker, as merge and review-verdict do, or names the new command), and the shared delivery code's NOT-delivered fallback, which becomes a one-line `!` hand-off for the user instead of telling the manager to type the call the guard refuses. The launch and resume `herdr pane run <launch command>` steps stay as they are.
- Developer docs and comments that describe the old reply path are updated (the task-queue skill's epics sub-concept, the comments in the epics and epic-script sources).

The generated plugin libs are rebuilt, plugins/maestro/.claude-plugin/plugin.json gets a patch bump, and the worker hands the user `! pnpm refresh:runtime` (or `pnpm --dir <worktree> refresh:runtime`) once, then runs the parity test.

## Acceptance criteria

- [ ] On the host, for a Docker worker with a recorded pane, the command types exactly one line `[manager message] <text>` into that pane, folded to one line, with no doubled marker when the file already starts with one; a unit test with an injected pane runner proves it.
- [ ] Run inside a container, it refuses and types nothing; a test proves it.
- [ ] The approval guard refuses the command for a session that is not a manager of an epic, the same way it treats approve, and allows it for the manager; a guard test proves both.
- [ ] It refuses, typing nothing, when the recorded pane is the manager's own pane or a pane recorded for another worker; tests prove both.
- [ ] A host worker, no recorded pane, an invalid pane and an unreachable herdr each print a plain outcome naming the worker and exit non-zero; only a delivered message exits 0; tests cover each.
- [ ] The approval guard's judge allows the exact command line the skill prints, with a message file holding `[`, `*` and `/`; a unit test calls the judge on it.
- [ ] No manager instruction in the published skills or in any epic-script output tells the manager to run herdr pane run with a manager message: the skill section, the merge-turn output and the NOT-delivered fallback are changed; the launch and resume steps are unchanged.
- [ ] Apart from the manager-only check, the approval guard is unchanged.
- [ ] The plugin libs are rebuilt, plugin.json gets a patch bump above main's version at the merge turn, the user runs the refresh once, and the parity test passes; the full verification is the landing run.

## Touched surfaces

- plugins/maestro/scripts/maestro-epic.cjs (new subcommand, merge-turn output, help text)
- apps/maestro/src/core/worker-delivery.ts (delivery outcomes, pane checks, fallback text)
- apps/maestro/src/core/approval-guard.ts (manager-only subcommand check only)
- apps/maestro/src/core/epics.ts (comments, possibly helpers)
- generated plugins/maestro/scripts/lib/*.cjs and their .claude/scripts mirrors (via pnpm refresh:runtime)
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/task-queue/sub-concepts/epics.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- new tests under apps/maestro/test/core/
- blocked by 322 (both change approval-guard.ts and the libs); parallel OK with 324 and 325: whichever merges second brings main in, rebuilds the libs, re-bumps the patch and runs the parity test

## Blocked by

- `322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md`
- `327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q058 (2026-12-17T16:17:14.301Z)

Question:

> # Task 326: guard-once-321 fails inside this Docker worker
>
> **What needs deciding:** whether the 4 failures in apps/maestro/test/core/guard-once-321.test.ts block task 326's reviewer step. Our rule is that a known failing test blocks every reviewer step and commit.
>
> **Evidence:**
> - 4 tests fail in guard-once-321 inside this container.
> - @backend and @test each swapped the base commit's maestro-epic.cjs lib back in, and the same 4 tests failed. Task 326's change does not cause them.
> - Neither found the root cause. @test reports that running the same case by hand denies correctly, so the difference is in how the test is set up.
> - The tests check approval-record writes. Task 326 changes the guard only by adding `send` to its manager-only word.
> - Everything else task 326 touches is green: the four new 326 test files (49 tests), 31 guard and delivery test files (1165 passed), and the typecheck. parity.test.ts fails only on the stale .claude/scripts mirrors, until the host refresh.
>
> **What I would otherwise assume:** this is a pre-existing problem in the container, outside 326's scope (it is close to task 322's "full suite green inside a Docker worker"). Task 326 would go on to @reviewer and @scribe with the failure named as pre-existing. The landing's full run on the host (or a follow-up task) would settle it.
>
> **Also for your decision (not in 326's scope):** two existing approval-guard gaps reach `send` and `approve` alike, so both are older than 326:
> - the CLI name held in a shell variable (`C=maestro-epic.cjs; node .claude/scripts/$C send`);
> - a REPL argument string that never names the CLI (`const s='send --task x.md'; run(s)`).
>
> Should these become follow-up tasks?

Answer:

> Answer to q058 (from the user, relayed by the manager):
>
> 1. guard-once-321: the manager ran that test file on the host on main (0e28f7ea): 11 of 11 pass. The 4 failures are container-only and not caused by 326. The user's decision: PAUSE task 326 here. Do not go on to @reviewer or @scribe, and do not commit. Wait for a further manager message before doing anything else.
>
> 2. The two guard gaps (CLI name in a shell variable, REPL string that never names the CLI): no follow-up tasks. They fall under the guard's documented, accepted limit (hiding a name from the guard). Nothing to do for them in 326.

### q059 (2026-12-17T16:20:19.547Z)

Question:

> # Task 326: proposed follow-up task for guard-once-321 in the Docker worker
>
> **The user asked me to propose this follow-up task to you.**
>
> **Proposed ticket:** apps/maestro/test/core/guard-once-321.test.ts passes inside a Docker worker as it does on the host.
>
> **Why:**
> - 4 of its tests fail inside the worker container. On the host at main 0e28f7ea, 11 of 11 pass (your run, q058).
> - The failures are older than 326: they fail the same way with the base commit's lib swapped in.
> - The tests check approval-record writes. @test found that running the same case by hand denies correctly, so the difference is in the test's setup inside the container (environment, HOME, or how the session or approvals are pinned), not in the guard.
> - This sits in the same area as 322 ("full suite green inside a Docker worker"), which did not catch it.
>
> **Why it matters for 326:** a Docker worker's merge turn runs the full suite inside the container (`maestro-task-status.cjs tested --base <sha>`). That run will be red on guard-once-321, and a red suite blocks the merge. 326 can land only if one of these happens:
> - (a) the follow-up lands first, and 326 then gets main in its merge turn; or
> - (b) you have 326's full verification run on the host instead.
>
> **What I need decided:**
> 1. Do you create the follow-up task (with /to-maestro-tasks, in this epic)?
> 2. Should 326 wait for it (a), or land with a host run (b)?
>
> 326 stays paused until you send another message.

Answer:

> Answer to q059 (the user's decision, relayed by the manager):
>
> No follow-up task yet. Worker 325's container ran the full pnpm verify green a few minutes ago, guard-once-321 included, so Docker workers in general pass it. Your launch printed "worktree NOT ready ... no commit grant written" (the .gitignore symlink warning), so your container is the likely odd one out.
>
> Plan: the user stops this session, and the manager relaunches you with --resume, so the worktree prepare runs again. After the relaunch, re-run only apps/maestro/test/core/guard-once-321.test.ts and report the result as a question. A ticket is written only if it still fails. Until the relaunch, stay paused and change nothing.

### q060 (2026-12-17T16:31:33.032Z)

Question:

> # Task 326: guard-once-321 after the relaunch (as asked in q059)
>
> **Result:** the test still fails after the relaunch: 4 failed, 7 passed (11).
>
> Command, run in /Users/samueldaigle/Documents/gits/maestro-task-326/apps/maestro:
> `pnpm exec vitest run test/core/guard-once-321.test.ts` → exit 1.
>
> Failing tests (each is `expected false to be true`: the guard did not deny):
> 1. Docker worker layout: the approval guard: plugin copy stands down, the managed twin denies once (line 169, twinDenied)
> 2. Docker fail-closed: a missing managed file: the plugin approval guard still denies (line 201)
> 3. host layouts: plugin only: the approval guard denies once, the cleanup removes the session once (line 231)
> 4. host layouts: project-local copies only: the approval, channel and cleanup twins each fire once (line 253)
>
> The 7 other tests pass. Every failure is an approval-guard denial that did not happen; the channel and cleanup parts pass.
>
> **Context:**
> - Worktree HEAD is 0e28f7ea, the base commit. 326's work is still uncommitted.
> - `git status --short`:
> ```
> M .claude/skills/task-queue/sub-concepts/epics.md
>  M apps/maestro/src/core/approval-guard.ts
>  M apps/maestro/src/core/epics.ts
>  M apps/maestro/src/core/plugin-entries/maestro-epic.ts
>  M apps/maestro/src/core/worker-delivery.ts
>  M apps/maestro/test/core/manager-blocked-report-304.test.ts
>  M apps/maestro/test/core/merge-turn-297.test.ts
>  M apps/maestro/test/core/worker-delivery-221.test.ts
>  M plugins/maestro/.claude-plugin/plugin.json
>  M plugins/maestro/scripts/lib/maestro-epic.cjs
>  M plugins/maestro/scripts/maestro-epic.cjs
>  M plugins/maestro/skills/maestro-manager/SKILL.md
> ?? apps/maestro/test/core/approval-guard-326.test.ts
> ?? apps/maestro/test/core/manager-send-326.test.ts
> ?? apps/maestro/test/core/manager-send-wording-326.test.ts
> ?? apps/maestro/test/core/send-cli-326.test.ts
> ```
> - Earlier, @backend and @test both ran this file with the base lib swapped in and got the same 4 failures, so 326's change does not cause them.
>
> **What I need decided:** your q059 plan said a ticket is written only if it still fails, and it still fails. Do you write the follow-up ticket? And should 326 resume (@reviewer, then @scribe) or stay paused?
>
> 326 stays paused and changes nothing until you answer.

Answer:

> Answer to q060 (manager):
>
> Not yet a ticket. One fact still points at this worktree: worker 325's container ran the full pnpm verify green twice today (on 5a4e148d and 22308f40, both containing main 0e28f7ea), and that includes guard-once-321. Your earlier check swapped back only the maestro-epic.cjs lib, but your change also touches approval-guard.ts, the plugin's maestro-epic.cjs script and the maestro-manager SKILL.md, and all 4 failures are approval-guard denials.
>
> Do one decisive check, then report it as a question:
> 1. `git -C /Users/samueldaigle/Documents/gits/maestro-task-326 stash push -u -m q060-check` (all of 326's changes, untracked included).
> 2. Re-run only apps/maestro/test/core/guard-once-321.test.ts.
> 3. `git -C /Users/samueldaigle/Documents/gits/maestro-task-326 stash pop`, and confirm git status shows your changes back exactly as before.
>
> If it passes with everything stashed, the failure comes from 326's change: say which part, as far as you can tell, and stay paused. If it still fails with a clean base, say so: the ticket is then written. Do not go on to @reviewer or @scribe yet.

### q061 (2026-12-17T16:37:50.338Z)

Question:

> # Task 326: guard-once-321 on a clean base, with all of 326's changes stashed (q060 check)
>
> **Result: it still fails on a clean base.** 4 failed, 7 passed (11): the same 4 approval-guard denials as before (lines 169, 201, 231, 253, each `expected false to be true`).
>
> **What I ran, in /Users/samueldaigle/Documents/gits/maestro-task-326:**
> 1. `git stash push -u -m q060-check-326-<timestamp>`. It stashed every change, untracked files included, and `git status --short` was then empty, at HEAD 0e28f7ea. Git also printed `Unable to create '.../maestro/.git/packed-refs.lock': Read-only file system` twice, but the stash entry was created (3495e30a).
> 2. In apps/maestro: `pnpm exec vitest run test/core/guard-once-321.test.ts` → exit 1, 4 failed and 7 passed.
> 3. I restored with `git stash apply 3495e30a` instead of a bare `stash pop`, because the stash stack is shared with other sessions. `git status --short` and `git diff --stat` were then identical to before: the 12 modified and 4 untracked files. Then I dropped that entry by its tag. Stash entries still carrying the tag: 0.
>
> **Conclusion:** none of 326's changes cause the failure. It fails on the unchanged base 0e28f7ea inside this container, while worker 325's container passes it. So the difference is in this container or its worktree setup (for example the "worktree NOT ready ... no commit grant written" warning at launch), not in the code.
>
> By your q060 plan, the ticket is now written. 326 stays paused, with its changes back in place, until you say whether it resumes with @reviewer and @scribe.

Answer:

> Answer to q061 (manager):
>
> Thanks, that rules out 326's code. One more cheap check before a ticket, because the host shows a concrete difference: your worktree's .claude/settings.local.json is a 0-byte file (empty, not valid JSON), written when your launch's prepare stopped on the false "symlink" report. Worker 325's worktree, which passed, has no such file at all.
>
> 1. Rename it aside to a free name: `mv /Users/samueldaigle/Documents/gits/maestro-task-326/.claude/settings.local.json /Users/samueldaigle/Documents/gits/maestro-task-326/.claude/settings.local.json.empty-q061`
> 2. Re-run only apps/maestro/test/core/guard-once-321.test.ts.
> 3. Leave the file renamed whatever the result, and report the result as a question.
>
> Stay paused otherwise: no @reviewer or @scribe yet.

### q062 (2026-12-17T16:39:26.662Z)

Question:

> # Task 326: q061 check NOT run, because the file's premise does not hold in this container
>
> **I did not rename the file or run the test.** Inside this container, /Users/samueldaigle/Documents/gits/maestro-task-326/.claude/settings.local.json is not empty:
> - size 8720 bytes, modified Dec 17 16:28 (container clock), around the time of the relaunch you asked for in q059;
> - valid JSON, with the top-level keys env, permissions, enabledMcpjsonServers, disableClaudeAiConnectors, skillOverrides, disableBundledSkills, disableWorkflows, disableArtifact, enabledPlugins, sandbox (enabled, allowUnsandboxedCommands, network, filesystem, excludedCommands), autoCompactWindow and autoMemoryEnabled;
> - `settings.local.json.empty-q061` does not exist.
>
> Renaming it would take away this worktree's sandbox settings, including the excludedCommands this worker's guarded commands rely on. That is more than moving an empty file aside, so I stopped and am asking instead.
>
> **Possible explanations:**
> 1. Your 0-byte observation was made before the relaunch, and the relaunch's prepare has since rewritten the file. The guard-once-321 run after the relaunch (q060) still failed with this 8720-byte file in place.
> 2. The host and the container see different content: a file replaced by rename can show stale content on one side of the mount.
>
> **What I need decided:**
> - Does the file look empty on the host right now (`stat -c %s` or `wc -c` on /Users/samueldaigle/Documents/gits/maestro-task-326/.claude/settings.local.json)?
> - Should I still rename it aside (moving the 8720-byte file) and re-run guard-once-321? Or is the ticket now written?
>
> 326 stays paused, with nothing changed, until you answer.

Answer:

> Answer to q062 (the user's decision, relayed by the manager):
>
> Do not rename the file. On the host it shows as a 0-byte placeholder while your container sees 8720 bytes (most likely the launcher mounts the container's own copy over it), so my q061 premise was wrong. Leave it as it is.
>
> The user decided:
> - A follow-up ticket is being written in this epic for the guard-once-321 failure in workers launched since 324 merged (together with the false "symlink / NOT ready" prepare report).
> - 326 continues now: go on to @reviewer and @scribe, naming the 4 guard-once-321 failures as pre-existing and not caused by 326 (proven on the clean base in q060). Your merge turn will wait until that ticket merges, so your landing run can be green.

### q063 (2026-12-17T16:44:17.106Z)

Question:

> # Task 326: host refresh needed (one time)
>
> Task 326's plugin change is complete: @backend, the manager review, @test, @reviewer and @scribe have all passed. The `.claude/scripts` mirrors of maestro-epic.cjs (the script and lib/maestro-epic.cjs) are stale, and this container cannot write them.
>
> **Please have the user run this once on the host:**
>
> `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-326 refresh:runtime`
>
> Once you tell me it ran, I will re-run the parity test and the tests the change affects. The commit request (with that result) and the merge turn come after that; as you said in q062, the merge turn waits for the guard-once-321 follow-up task to merge.

Answer:

> Answer to q063: the user ran pnpm refresh:runtime for the 326 worktree on the host. Re-run the parity test and the affected tests, then send the commit request. The merge turn still waits for the follow-up task 329 to merge (q062).
