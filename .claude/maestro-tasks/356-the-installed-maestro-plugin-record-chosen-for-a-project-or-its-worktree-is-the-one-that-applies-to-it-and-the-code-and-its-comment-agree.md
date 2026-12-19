# The installed maestro plugin record chosen for a project or its worktree is the one that applies to it, and the code and its comment agree

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Found by task 353 (epic token-saving, done report r088). The function that picks which maestro install record in Claude Code's installed_plugins.json applies to a project keeps the FIRST record when none is scoped to that project, while its comment says it keeps the last (verified: protected-plugin.ts, recordedInstall and the comment above it). A project- or local-scope record for another folder (for example the main checkout) can therefore be chosen for a task worktree or any other project just because it is listed first. Hook delivery then refuses the plugin form there and the installer writes every Maestro hook into that project's .claude/settings.json; 353 reproduced this in a throwaway HOME and worked around it in this repository only (refresh:runtime strips the hooks). End users with both a user-scope and a project-scope install hit it in their own worktrees.

Step 1: decide which record should apply, from Claude Code's own scope rules for installed plugins (check its documentation; mark anything not confirmed there as assumed) and from every caller of the function (hook delivery, the protected plugin copy, the approval guard's own reading, worker image pinning if it reads the same file). Expected, assumed and unverified: the record scoped to this project wins, a record scoped to another project never applies, and among the rest the user-scope record applies. Step 2: make the code and its comment say the same thing, with unit tests for each order of records (scoped first, scoped last, another project's record first, user record only, none). Do not change the published all-or-nothing hook delivery rule itself. If the right choice is unclear after Step 1, stop and ask the user before changing behaviour. Plugin code: plugin.json patch bump, generated plugin libs regenerated and .claude/scripts mirrors refreshed (pnpm refresh:runtime), parity test.

## Acceptance criteria

- [ ] The done report states which record applies in each case, with the source (Claude Code docs or callers) for each rule
- [ ] The function and its comment agree; a record scoped to another project is never chosen for this project
- [ ] Unit tests cover every record order listed in the description
- [ ] The all-or-nothing hook delivery rule is unchanged
- [ ] plugin.json patch bumped; pnpm refresh:runtime run and the parity test passes; full verification green at the landing

## Touched surfaces

- apps/maestro/src/core/protected-plugin.ts (recordedInstall) and its callers if needed
- tests under apps/maestro/test/core
- generated plugins/maestro/scripts/lib/*.cjs and their .claude/scripts mirrors (shared)
- plugins/maestro/.claude-plugin/plugin.json (version, shared)
- shares plugin.json and libs/mirrors with token-saving tasks 350 and 355: whichever merges later merges main, re-bumps the patch and reruns pnpm refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q040 (2026-12-19T19:50:51.532Z)

Question:

> # 356: please run pnpm refresh:runtime on the host for this worktree
>
> Task 356 changed plugin code: `protected-plugin.ts` and `hook-delivery.ts` (both feed the plugin-entries graph), plugin.json went from 0.16.138 to 0.16.139, and `maestro-epic.cjs` and `maestro-skill-availability.cjs` were regenerated. The `.claude/scripts` mirrors in this worktree are read-only in the container, so they are still stale.
>
> **What I need:** the user runs this one command on the HOST:
>
>     ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-356 refresh:runtime
>
> Plain `pnpm refresh:runtime` would refresh the main checkout instead, so keep the `--dir`.
>
> **Then:** please tell me it has run. I'll rerun the parity test and the affected tests, then send the commit approval request with the green result. Nothing is committed yet.
>
> **If this isn't done:** I can't commit, because the parity test fails on the two stale mirrors: `.claude/scripts/lib/maestro-epic.cjs` and `maestro-skill-availability.cjs`. Nothing else fails: the 6 affected test files pass (115 tests), and so do the type check and lint.
>
> **For the merge later:** this branch also changes `.claude/skills/installing-maestro` and `.claude/skills/updating-maestro`, and after the refresh it will change `.claude/scripts/lib` too. Those are files the host itself runs, so the merge will need the user's recorded answer (`host-run-change`).

Answer:

> ran. The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-356 refresh:runtime. Your worktree now shows the two .claude/scripts/lib mirrors updated, plus the .claude/maestro.json runtimeVersion stamp. Rerun the parity and affected tests, then send the commit approval request.
