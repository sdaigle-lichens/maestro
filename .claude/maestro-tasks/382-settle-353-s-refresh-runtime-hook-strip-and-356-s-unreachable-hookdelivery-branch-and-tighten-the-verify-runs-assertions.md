# Settle 353's refresh:runtime hook strip and 356's unreachable hookDelivery branch, and tighten the verify-runs assertions

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 353 added a step to scripts/refresh-runtime.mjs that strips Maestro hook registrations from the tracked .claude/settings.json. It found two causes for those hooks being written: (1) hook delivery is all or nothing on purpose, so a branch that adds a hook the installed plugin lacks makes the install write every hook in project form; (2) a worktree matched to the wrong install record, which task 356 fixed. Cause 1 is still there, so while the published all-or-nothing rule stands, nothing else project-side keeps those hooks out. Write a short note with the evidence and ask the user, through the epic, to pick one: (i) keep the strip and update the refresh-runtime.mjs comment that still names cause 2 as live; or (ii) change the published all-or-nothing delivery rule as a plugin change, with a patch bump and the cold review for guarded files. In the same note, say whether hookDelivery's fail-closed branch in hook-delivery.ts (a guarded plugin-entries source) can still be reached after 356, since the install record is now filtered by the same applies-to check, and ask the user to keep it as defence in depth or remove it. Build only what the user picks. If the branch is kept, add a comment saying it is unreachable after 356 and why it is kept; add a test only if the note finds an input that reaches it. A change to hook-delivery.ts or another plugin-entries source rebuilds the plugin libs and their .claude/scripts mirrors and bumps the plugin patch version. Separately, and needing no decision: in apps/maestro/test/core/verify-runs.test.ts, replace the two loose regex assertions on the host and docker rows of the run table (they can pass when they should fail) with the existing validRunCount helper for both rows (post-mortem p060).

## Acceptance criteria

- [ ] The note answers both questions with evidence, names cause 1 explicitly, and asks the user through the epic
- [ ] Only the options the user picked are built
- [ ] If the strip is kept, the refresh-runtime.mjs comment no longer names cause 2 as a live cause
- [ ] If the delivery rule changes, a test shows a refresh in a worktree whose branch adds a hook still leaves no Maestro hooks in the tracked settings.json, the guarded-file change goes through the cold review, and the plugin patch version is bumped
- [ ] If the fail-closed branch is kept, it carries a comment saying it is unreachable after 356 and why it is kept; a test exists only if a reachable input was found
- [ ] verify-runs.test.ts checks the host and docker rows through validRunCount, not the loose regexes

## Touched surfaces

- .claude/maestro-tasks/notes/ (new note)
- scripts/refresh-runtime.mjs and its test (project-side, no bump)
- apps/maestro/test/core/verify-runs.test.ts
- apps/maestro/src/core/hook-delivery.ts (guarded) and, only if the user picks a plugin change, protected-plugin.ts, plugins/maestro/scripts/lib/*.cjs, their .claude/scripts mirrors and plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with the size-cap task; if both change plugins/, whoever merges second merges main in, re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q043 (2026-12-20T22:24:59.290Z)

Question:

> # 382 — two decisions for the user (relay through the epic)
>
> Evidence: .claude/maestro-tasks/notes/382-hook-strip-and-hookdelivery.md on branch task-382; summary in the round-1 brief (m037).
>
> ## Q1 — Maestro hooks in the tracked .claude/settings.json (cause 1: all-or-nothing hook delivery is still live; cause 2 was fixed by 356)
> - (i) Keep the strip in scripts/refresh-runtime.mjs and fix its comment so it names cause 1 only. Project-side, no plugin bump. [default if unanswered]
> - (ii) Change the published all-or-nothing delivery rule (plugin change: hook-delivery.ts / protected-plugin.ts, lib rebuild, mirrors, patch bump, cold review). Trade-off: bigger, guarded change; the missing hook would still land in settings.json unless the strip stays or it gets another target.
>
> ## Q2 — hookDelivery's fail-closed branch (hook-delivery.ts:104-109): unreachable after 356 except by a filesystem race between two identical checks; no test possible
> - Keep it as defence in depth with a comment saying so. Comment-only: generated lib unchanged, no bump; still a guarded-file edit → cold review. [default if unanswered]
> - Remove it. Trade-off: lib rebuild, .claude/scripts mirror refresh (host-run `pnpm refresh:runtime`), plugin patch bump, cold review; loses the guard against the race.

Answer:

> The user answered both questions. Q1: (i) keep the strip in scripts/refresh-runtime.mjs and fix its comment so it names cause 1 only; no plugin change. Q2: keep hookDelivery's fail-closed branch as defence in depth, with a comment saying it is unreachable after 356 except by a filesystem race between the two checks; no test. This answer is not an approval of any commit or merge.
