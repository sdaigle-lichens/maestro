# Manager review brief: task 265

## Goal
Task worktrees get the git-ignored files listed in the main checkout's .worktreeinclude, copied before the commit grant is written, so a per-user guardrail hook finds its script.

## Deviations
None from the ticket's scope. Docker worker needs no separate code (see Decisions).

## Decisions
- Matching is done by git itself (gitignore syntax: globs, **, anchored paths, trailing-slash folders, ! negation); a .worktreeinclude is read only at the repo root. The supported subset is stated in a code comment in worktree-footprint.ts.
- Copy only when a path matches the list AND is git-ignored in the main checkout; tracked, missing, not-ignored and already-present paths are skipped, each named with its reason in the command output. node_modules and .venv are never copied.
- .claude/settings.local.json is merged (keys the worktree lacks are added), never replaced; the grant is written after the copy.
- All three creation places apply it: worker-worktree (via finishPrepare, also on re-run), worktree and freeform-check (via provisionWorktree). A Docker worker's worktree is made on the host by worker-worktree and mounted, so it already gets the copy.
- Plugin patch bump 0.16.38, runtimeVersion matched; lib regenerated.

## Touches
apps/maestro/src/core/worktree-footprint.ts, apps/maestro/src/core/plugin-entries/maestro-session.ts, plugins/maestro/scripts/maestro-task-status.cjs, generated lib maestro-session.cjs and its .claude/scripts mirrors, plugin.json, .claude/maestro.json, new test apps/maestro/test/core/worker-worktree-265.test.ts. Docs are left for @scribe.

## Sibling impact
Overlaps 264 (generated libs, plugin.json) and 222 (worker-worktree): whoever merges second rebases and takes the next patch.

## Questions
- A secrets file listed explicitly in .worktreeinclude is copied into the worktree, so it ends up inside a Docker worker's mount. Acceptable, since the project listed it?
