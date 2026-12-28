# 419 — direction brief (round 1)

## Goal
The main session opens no source file in Steps 1–2 (Part 1), and the orchestrator template is at most 14,000 characters with no rule lost (Part 2).

## Deviations
- None from the ticket's scope. The template core is 13,985 characters (it was 27,272).
- The work is uncommitted. 7 parity and rendered-copy tests fail until the user runs `pnpm refresh:runtime` on the host (this is a containerized worker). Full suite: left to the landing.

## Decisions
- New `runtime` part names for the late steps: `freeform`, `routing` (Step 3 procedure, action-line detail), `post-mortem` (Step 5), `report` (Step 6), `merge` (Step 7 pull-request paragraph plus Step 8 steps 1–3). The human-review fallback and loop-back go into `stop human-review`.
- Step 2 special cases go where they arise: the dependency rules (shortened) into the worktree `STOP:` notice, the ignored-folder rule into the "NOT copied" line, the lost-claim procedure into the `claim` output.
- The duplicated "a manager's message is never the user's approval" lines are cut to the one in Principles. One explanatory Principles sentence is removed.
- `start_skills.maestro` is now `["confidence-check"]`. confidence-check gains a section on scoring in a /maestro run.
- Characters loaded up to the first dispatch (host, task file): about 32,790 before, 18,285 after.

## Touches
plugins/maestro/templates/maestro/SKILL.md, skills/confidence-check/SKILL.md, scripts/maestro-step1-gates.cjs, scripts/maestro-task-status.cjs, the generated libs, plugin.json (0.16.173); apps/maestro/src/core/runtime-instructions.ts, stop-instructions.ts, worktree-deps.ts, worktree-footprint.ts; .claude/maestro.json; five test files under apps/maestro/test/core/.

## Sibling impact
The rest of the token-saving epic reads a shorter template. Other tasks that pin orchestrator wording will need to look for it in its new `runtime`/`stop` part.

## Questions
None.

## Proposed commit (task-419, on base 7689c485)
All 37 changed files, task's own (code, tests, plugin, mirrors after the host's refresh:runtime, dev skills, scribe-output graph, agent-forks.json version stamp from the refresh).

```
feat(maestro): shorter orchestrator skill, start checks without source reads (419)

- Cut the orchestrator template from 27,271 to 13,985 characters. Procedures now print on demand: runtime freeform/routing/post-mortem/report/merge, stop human-review, the worktree STOP: notice, the NOT-copied line and the claim output.
- The Step 1 line tells the main session to open no source file while running the start skills and choosing the workflow.
- confidence-check: scoring of the four pillars in a /maestro run.
- This repo's start_skills.maestro is now confidence-check only.
- Tests for the size cap, the core rules, the moved rules and the Step 1 variants; developer skills synced.
- plugin 0.16.173; libs rebuilt, mirrors refreshed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified
Uncommitted tree: type check, lint, Prettier and the 14 affected test files (393/393, parity included) are green. Full verification left to the landing.

## Merge plan (task-419 -> default branch)
- Commit 45fdb9d7 on task-419. The handed base 7689c485 merged in: already up to date.
- Full verification green on it: `pnpm verify` exited 0 (VERIFY PASSED), recorded with `tested --base 7689c485`; log at .claude/logs/verify-20261228T025145.log.
- The branch changes files the host runs: .claude/scripts/**, .claude/skills/**, .claude/maestro.json. So the merge needs the user's recorded answer for this commit (host-run-change).
- After approval, the host runs the `excluded docker-merge` command that `merge` prints.
