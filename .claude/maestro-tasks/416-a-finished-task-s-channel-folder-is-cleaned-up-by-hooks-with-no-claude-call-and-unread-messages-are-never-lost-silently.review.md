# 416 manager review, round 1: direction brief

## Goal
Finished and merged task channel folders get cleaned by hooks and existing scripts, with no Claude call. Undelivered messages are never lost silently.

## Deviations
- Leak repro test and the new 416 tests are left to @test (the ticket says the repro comes first). @backend only fixed the existing tests its change broke.
- `.claude/scripts` mirrors are stale until the host runs `! pnpm refresh:runtime`, so parity.test.ts fails 2 checks for now.
- Closed Docker worker pane: the end reason can't be confirmed from the container. Evidence suggests the container is killed with no SessionEnd. Host check: `herdr pane close`, then look for `session_end` in the worker's log.jsonl. A closed host session gives `prompt_input_exit` or `other`, both resumable.

## Decisions
- New `finished-scopes.ts` holds `cleanFinishedScopes`, the one shared function that decides and cleans. Called by both SessionEnd twins and SessionStart (every scope), and by `finish-worker` (its own task).
- Finished means: done, not unmerged, landing merged; or no landing record and idle over 24 h. Keep when there is a PR open, a refused landing, another live or starting session owns the task, or anything can't be read. A container only touches its own task's folder. Symlinks are never followed.
- Sweep ages out loose scope files after 14 days and keeps skill-gap reports.
- New `maestro-task-status.cjs gap-reports [--drop <path>...]` lists or drops them. A one-line notice appears only in `finish-worker`, `boundary <slug> end`, and `done` outside an epic.
- No instruction text was added (orchestrator template, manager skill and references, agents unchanged; character counts recorded).

## Touches
finished-scopes.ts (new), handoff-channels.ts, plugin-entries/maestro-session.ts, lib/maestro-session.cjs (rebuilt), maestro-session-cleanup.{cjs,sh}, maestro-session-heartbeat.js, maestro-epic.cjs, maestro-task-status.cjs, plugin.json 0.16.168 to 0.16.169, two existing test files, maestro-architecture SKILL.md and sub-concepts (channels, hooks, handoff-contract, session-end-reasons).

## Sibling impact
Hook time: 24 ms on the first run over 100 folders, then about 4 ms. maestro-task-status.cjs (5.1k lines) and maestro-epic.cjs grew by about 80 lines in total and were not split.

## Questions
None.

## Commit request

Proposed message: `fix(channels): clean finished task channel folders from hooks, keep unread messages (416)`
Base 0b5f3f2b. It stages the task's own files only: the 33 paths in `git status` of the 416 worktree. That covers the code, the 5 new test files, the rebuilt lib, the refreshed `.claude/scripts` copies, the `pluginVersion` follow-ups in `.claude/agent-forks.json` and `.claude/maestro.json`, plugin.json 0.16.169, and the skill and doc notes.
Verified on this tree: 12 affected test files including parity.test.ts, 296/296 pass after the host refresh. The type check, lint and format were clean at the final review. Full verification left to the landing.
Needs the user, not only the manager: the commit changes skills (`.claude/skills/guard-design`, `maestro-architecture`) and `.claude/maestro.json`.

## Merge request

Merge task-416 at 6e2d4bb5e7cd into the default branch. This is b1b12d04 plus the merge of the handed f07f420a, which had no conflicts.
Verified: `pnpm verify` (tested --base f07f420a) exited 0 on 6e2d4bb5e7cd, recorded GREEN. Full verification green on it. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261227T192306.log
Note: after the merge commit, git printed `Unable to create .../.git/packed-refs.lock: Read-only file system`. The merge itself exited 0 and the tree is clean, so it looks like housekeeping that ran afterwards.
Needs the user: the branch changes files the host runs (`.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json`), so the host-run-change rule applies.
