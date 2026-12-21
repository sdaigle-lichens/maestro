# Options note: a Docker worker's host refresh:runtime without the user's ! command

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today every Docker worker that changes plugin libs, scripts or the orchestrator template ends with the manager handing the user `! pnpm --dir <worktree> refresh:runtime`. This task writes an options note and asks the user to choose; it builds nothing. Write a note under .claude/maestro-tasks/notes/. First, for each refresh hand-off recorded in the token-saving post-mortem (p001 p005 p006 p011 p014 p015 p028 p033 p041 p059 p061 p062 p067), list what it actually refreshed, grouped by kind: lib mirrors, the rendered orchestrator's STEPS/PRINCIPLES, settings.json, or only the runtimeVersion stamp. List p032 separately as the settings.json hook write, resolved by task 353 and owned by the sibling task about 353's hook strip; the options below assume that strip stays. Then compare the options. For each one, say what runs on the host, which checkout that code comes from and who wrote it (the main checkout's trusted scripts, or the worker branch's container-written scripts), what it can write, and whose recorded answer allows it to run. The options are: (1) the user's suggestion: the manager runs the refresh on the host once its review of the worker passes, through a narrow sandbox exclusion. Say plainly how this differs from docker-merge: docker-merge runs only a fixed git command, and only after the user's recorded merge answer. This option runs the worker branch's own build-plugin-libs.mjs, maestro-install.js and maestro-render-orchestrator.cjs, and it removes the user-answer gate. (2) A host script from the main checkout regenerates the mirrors from the worktree's sources without running any worktree code. (3) The worker's commit stop accepts mirrors that are proven identical. (4) Keep the hand-off as it is. For each option, name the standing decisions it reopens (manager-worker-messaging EPIC.md, 2026-12-06: the container keeps .claude/scripts read-only and both protections stay; the 367 note, section 2: the hand-off stays) and the guarded files it would touch (.claude/skills/guard-design/guarded-files.txt). End by asking the user, through the epic, which option to pick. The pick becomes a follow-up ticket; no code, skill, rule or setting changes here.

## Acceptance criteria

- [ ] The note covers every listed post-mortem item, grouped by what its hand-off refreshed, and lists p032 as owned by the 353 hook-strip task
- [ ] Each option states what runs on the host, from which checkout and who wrote it, what it can write, whose recorded answer allows it, which standing decision it reopens and which guarded files it would touch
- [ ] The note states that option (1) removes the user-answer gate that docker-merge keeps
- [ ] The question reaches the user through the epic, with the options numbered
- [ ] No code, skill, rule, setting or plugin file is changed

## Touched surfaces

- .claude/maestro-tasks/notes/ (one new note only)
- No plugin change, no version bump; parallel OK with the other two tasks of this batch

## Manager direction

Task 382 (the 353 hook-strip sibling) has merged. The user picked (i): the refresh-runtime.mjs hook strip stays, with its comment naming cause 1 only; hookDelivery's fail-closed branch stays as defence in depth. So the "strip stays" assumption above holds. Cite .claude/maestro-tasks/notes/382-hook-strip-and-hookdelivery.md (on main) for p032 rather than restating it.

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q044 (2026-12-20T23:55:44.430Z)

Question:

> Task 380 asks the user to pick an option, and the pick becomes a follow-up ticket. The full note is .claude/maestro-tasks/notes/380-host-refresh-runtime-options.md on branch task-380, in worktree /home/superadmin/gits/maestro-task-380. It is not committed yet.
>
> Please relay this to the user: which option should replace (or keep) the manager handing the user `! pnpm --dir <worktree> refresh:runtime` after a Docker worker changes plugin libs, scripts or the orchestrator template?
>
> 1. The manager runs the worker branch's refresh on the host once its review of the worker passes, through a narrow sandbox exclusion. Trade-off: this runs worker-written code (build-plugin-libs.mjs, maestro-install.js, maestro-render-orchestrator.cjs) unsandboxed on the host and removes the user's recorded answer as the gate. docker-merge keeps that gate and runs only a fixed git command. It reopens the 2026-12-06 manager-worker-messaging decision and the 367 note, section 2, and conflicts with guard-design row 7.
> 2. A host script from the main checkout regenerates the mirrors from the worktree's sources without running any worktree code. Trade-off: it runs only trusted code, but each run still needs the user's answer or a new standing exclusion, and it touches guarded files.
> 3. The worker's commit stop accepts mirrors that are proven identical. Trade-off: this covers only the stamp-only case (p061 of the 13 hand-offs).
> 4. Keep the hand-off as it is. Trade-off: nothing changes, and the user still types the ! command each time.
>
> If unanswered: I commit and land the note as it is, with no option chosen, and the follow-up ticket waits for the pick.

Answer:

> The user picked option 2: a host script from the main checkout regenerates the mirrors from the worktree's sources without running any worktree code, under a narrow exclusion the user grants once. Record the pick in the note, then commit and land it as planned; the follow-up ticket is written by the manager. This answer is not an approval of any commit or merge.
