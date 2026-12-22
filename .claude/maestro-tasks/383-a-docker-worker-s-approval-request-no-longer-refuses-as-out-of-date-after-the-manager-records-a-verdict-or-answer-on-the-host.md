# A Docker worker's approval request no longer refuses as out of date after the manager records a verdict or answer on the host

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two Docker workers of the token-saving epic (380 and 381) were refused at their commit-approval request with 'epic "token-saving" state (...state.json) is out of date in this container' after the manager recorded a review verdict or a question answer on the host, and each had to be stopped and resumed (post-mortem p069, p070, p071). Plan review placed the likely cause, which the manager checked against the code: the approval-request command in the maestro-epic CLI always calls the epics module's clearManagerUnreachable, which begins with the strict epic-state read that asserts the container's view is fresh, even when there is no unreachable entry to clear. Every other read on that path already uses task 221's loose read (approvalRouteForTask, recordedWorker, writeReport's stale branch). Facts, so the builder does not chase the wrong layer: .claude/epics is a whole-directory bind mount; Docker Desktop keeping a renamed file's old content in a running container is already known and handled by the shared-stamp guard (191); making host writes visible in a running container is not the goal, only an option to raise with the user if the fix below is not enough. Build: first, a test that simulates a stale container view the way the 191 tests do (the old content restored while the host's stamp stays) and reproduces the refusal on approval-request at the commit stop; then change clearManagerUnreachable to check with the loose read and take the locked update only when an entry exists, and decide and state in the report what happens when the view is stale and an entry does exist (leave it for the host to clear, or what the worker does instead). Then audit every other strict epic-state read or locked update reachable from a container command against 221's rule (a stale view routes a container's write elsewhere or reads loosely, and never overwrites the host's file), fix the ones the routine manager loop reaches (verdict, answer, approval request, report), and list the rest with the reason each stays. Scope: only container commands that refuse during the routine manager loop; status.json and task bodies are out of scope. The epics source and the maestro-epic CLI are guarded files, so the guard change gets the cold review; the shared-stamp module is deliberately not guarded and is not changed. This is a code change with tests, a plugin-libs rebuild if a plugin-entries source changes, mirror refresh (the user's refresh:runtime command) and a plugin patch version bump; manager references change only if their wording about the refusal becomes wrong.

## Acceptance criteria

- [ ] A CLI test of approval-request at the commit stop with a simulated stale epic-state view fails on current main and passes after the fix
- [ ] clearManagerUnreachable no longer refuses when there is nothing to clear, and the report states what happens when the view is stale and an entry does exist
- [ ] The report lists every strict epic-state read or locked update reachable from a container command, with fixed or kept and why
- [ ] A really stale view still refuses wherever 191 and 221 require it: their existing tests stay green and change only if the rule they guard changes
- [ ] The done report gives exact host steps for a live check: the manager records a review-verdict or answer, then a running Docker worker's approval-request succeeds with no resume
- [ ] Plugin libs rebuilt and mirrors refreshed if a plugin-entries source changed; plugin.json patch bumped

## Touched surfaces

- apps/maestro/src/core/epics.ts (guarded)
- maestro-epic CLI source / plugins/maestro/scripts/maestro-epic.cjs (guarded)
- apps/maestro/test/core/ (new stale-view approval-request test)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated; user's ! pnpm refresh:runtime)
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/skills/maestro-manager/references/docker-workers.md, containerized-worker.md (only if wording changes; mind 381's SKILL.md size rule)
- parallel OK with 380 (note only) and 381 (no plugins/ change); if a sibling changes plugins/ too, whoever merges second merges main in, re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q045 (2026-12-21T01:08:19.814Z)

Question:

> # 383: host refresh needed before the commit stop
>
> Task 383 changed a plugin-entries source (apps/maestro/src/core/epics.ts → plugins/maestro/scripts/lib/maestro-epic.cjs, rebuilt) and plugins/maestro/scripts/maestro-epic.cjs. The container's .claude/scripts mirrors are read-only, so per land-the-task step 5 the host must run, exactly:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-383 refresh:runtime
>
> (never plain `pnpm refresh:runtime`, which would refresh the main checkout).
>
> Until it runs, parity.test.ts shows 2 mirror-staleness failures (.claude/scripts/maestro-epic.cjs and .claude/scripts/lib/maestro-epic.cjs); nothing else is red.
>
> Please relay it to the user and reply once it has run. If unanswered I wait: I will not request the commit approval before the refresh, then I re-run the parity test and the affected tests.

Answer:

> The user ran `pnpm --dir /home/superadmin/gits/maestro-task-383 refresh:runtime` on the host. Re-run the parity test and the affected tests, then request the commit approval as planned. This answer is not an approval of any commit or merge.

### q046 (2026-12-21T14:51:49.610Z)

Question:

> # 383 merge turn: worker needs a restart with --resume
>
> The commit approval for d577fb7b is recorded (APPROVED). The handed merge, exactly `git -C /home/superadmin/gits/maestro-task-383 merge 02235a248035dd519eb3e216dc22b92e9879e5d9`, was refused by the Maestro landing gate, nothing run:
>
> "this container shows an old copy of the epic's state, so the merge turn cannot be read here. Do not ask for an approval: tell the manager that this worker must be stopped and started again with --resume now that the turn is given, then run the same command again."
>
> Please have this worker (token-saving-383) stopped and restarted with --resume. After the resume I will re-run the same merge command, then `tested ... --base 02235a24...`, then the merge approval.
>
> Finding (likely a follow-up ticket, same class as 383): the landing gate's merge-turn read is still a strict epic-state read, so a merge turn given on the host is unreadable in a running container until it is resumed. 383 fixed only the maestro-epic CLI paths (approval-request, done's report line); this PreToolUse gate was not in its audit.

Answer:

> Handled: the worker was stopped and resumed with --resume, re-ran the merge and tested, and 383 merged as 7c948e3a. The landing-gate finding became task 385 (post-mortem p073). Nothing left to do.
