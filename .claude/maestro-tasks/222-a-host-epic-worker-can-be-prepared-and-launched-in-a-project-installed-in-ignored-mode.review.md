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

## Proposed commit (task-222, on 58bc5d0a; rebase onto main and bump to 0.16.63 follow as a second commit)

Files (16): .claude/maestro.json, .claude/scripts/lib/maestro-{epic,session}.cjs,
.claude/skills/task-queue/sub-concepts/{epics,task-claims}.md, .claude/skills/workers-and-landing/SKILL.md,
apps/maestro/src/core/{epics,worktree-footprint}.ts, apps/maestro/test/core/worker-worktree-{222,244}.test.ts,
plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-{epic,session}.cjs,
plugins/maestro/skills/maestro-manager/SKILL.md, scribe-output/{task-queue,workers-and-landing}.ast.json

Message:

    fix(worker): ignored-mode worker worktree re-points links into main and repeats the NOT copied warning (222)

    A .claude link that points into the main checkout is re-pointed at the worktree, a dangling one
    is reported on every prepare run, agent-forks.json and concept-skills.json stay uncopied (no
    worker reads them), and ready plus the maestro-manager skill name worker-worktree as the only
    ignored-mode launch path. Adds the 1 MiB ls-files test. Live session left as host steps.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

Checked on the uncommitted tree: typecheck, lint, worker-worktree 222/244 tests (39/39), parity 44/44
after refresh:runtime. Full verification left to the landing.

## Proposed commit 2: version bump after the rebase (task-222, on 1cd260d1)

task-222 was rebased twice onto main (now containing 291, 239 and 280); 280 took 0.16.64, so this
task takes 0.16.65. Concept graphs (scribe-output/*.ast.json) were resolved by taking main's copy and
re-running extract + apply. Libs rebuilt with no drift.

Files (2): plugins/maestro/.claude-plugin/plugin.json, .claude/maestro.json (runtimeVersion)

Message:

    chore(maestro): bump plugin to 0.16.65 after the rebase (222)

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

Checked on the tree: typecheck pass; parity and worker-worktree 222/244 tests 83/83 pass. Full
verification: recorded green on d3edf422 (before the second rebase); it runs again on the new tip
before the merge (left to the landing).

## Merge plan (task-222 at bab6da56 into main)

- Full verification: `tested --base 78358b0f` on bab6da56, run by the user on the host: VERIFY PASSED.
  Full verification green on it.
- merge-plan: MERGE-PLAN READY, BEHIND 2 main merges=clean, no local change set aside (the manager's
  maestro.json and orchestrator SKILL.md changes are not touched).
- One step: `maestro-task-status.cjs merge 222-...md` (SANDBOX-BLOCKED here, so the user runs it with
  `!`): merges with --no-ff, commits the bookkeeping files itself, removes the worktree, deletes the
  branch, records the landing; skips the verify run when the merged code is identical to bab6da56.

## Questions

- Is leaving item 4 as host steps for the user (not a recorded live run) acceptable for this ticket?
