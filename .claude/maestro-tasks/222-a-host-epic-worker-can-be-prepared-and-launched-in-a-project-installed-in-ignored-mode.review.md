# Task 222 — direction brief (round 1)

## Goal

Finish the ignored-mode worker-worktree follow-ups task 244 left open: no symlink back into the main
checkout, a dangling-link warning repeated on every run, a decision on agent-forks.json and
concept-skills.json, one launch path (worker-worktree) in the manager skill and `ready`, and the
Docker path checked. Tracked mode is unchanged.

## Deviations

- Item 4 (live session end to end): not run in the sandbox. It has no `claude` binary and no Docker
  daemon. Exact host steps for the user are in `.claude/maestro-tasks/notes/222-ignored-mode-worker-notes.md`.
- Item 6 (Docker): no failure found in the code, so nothing there changed. A test runs the
  container's prepare step; no real container was run.
- Not handled: a project folder below the git top level (links are re-pointed relative to the
  project folder only).

## Decisions

- Symlink into the main checkout: **re-pointed** at the same place in the worktree (absolute stays
  absolute, relative stays relative); a re-run repairs a link an earlier prepare copied as is; links
  outside the repo are left alone. Not copying the target (could pull large trees or secrets), not
  refusing (the target usually exists in the worktree, so the worker keeps running).
- Dangling link: `NOT copied` printed on every prepare run until the target exists; never `is ready`
  without it.
- agent-forks.json and concept-skills.json: **not copied**, a worker does not need them (read only by
  /maestro-update, the app, and a silent-when-missing session-start notice). No queue or epic record
  is copied (tested).
- Launch path: in ignored mode `ready` and the maestro-manager skill (step 4.0) name the prepared
  worktree as the only launch path; tracked output unchanged.

## Touches

- apps/maestro/src/core/worktree-footprint.ts, apps/maestro/src/core/epics.ts
- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (0.16.61 → 0.16.62), .claude/maestro.json runtimeVersion
- generated libs maestro-session.cjs, maestro-epic.cjs
- tests: worker-worktree-222.test.ts (new), worker-worktree-244.test.ts (updated)

## Sibling impact

Version and libs overlap every open plugin task (whoever merges second rebases and rebuilds). The
task-queue skill's 244 notes on links and re-runs are now out of date (scribe step).

## Questions

- Is leaving item 4 as host steps for the user (not a recorded live run) acceptable for this ticket?
