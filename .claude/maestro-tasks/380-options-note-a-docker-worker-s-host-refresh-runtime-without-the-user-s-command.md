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
