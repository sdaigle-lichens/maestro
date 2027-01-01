# Commit approval: task 452

Commit on task-452 (current HEAD 530324228c0b011551f0237b146123964f5d41d9, the default-branch commit at launch), staging these files by path:
- All 54 modified files in `git status`, plus the new `plugins/maestro/skills/maestro-manager/references/worker-question.md`. These cover the code text, skills, tests, rules, the rebuilt libs, the `.claude/scripts` mirrors, and plugin.json 0.16.191.
- `.claude/maestro.json` and `.claude/agent-forks.json`: only the 0.16.190 → 0.16.191 stamps the host refresh wrote.

Message: see /tmp/claude-501/452-commit-msg.txt (title: "docs(maestro): one path for the refresh, reviews, version bump and Docker merges (task 452)").

What ran on this tree:
- Manager review on-track (m022).
- Cold review SUCCESS (round 2): the guarded files changed only in wording.
- Test SUCCESS.
- Reviewer SUCCESS (round 3).
- Scribe: no edits were needed.
- `just typecheck`: green.
- `just affected-tests`: 7626 passed, 0 failed, 13 skipped.
- `just lint` and `just check`: ok.
- parity.test.ts: 44/44 after the second host refresh.
- Full verification left to the landing (the `tested` run in the merge turn).

Post-mortem items: p042, p043, p044.

## Proposed commit message

```
docs(maestro): one path for the refresh, reviews, version bump and Docker merges (task 452)

Align the landing and manager instructions: three-case refresh request,
human review via the approval stop, one Docker merge procedure, merge-turn
acknowledgement wording, merge results sent once, the version-only commit
in the merge turn, --resume in the relaunch command, one done report after
the commit, a worker-question reference for the manager, and the
start-the-manager hint in to-maestro-tasks. Text only; no gate changes.
Plugin 0.16.191; libs and .claude/scripts mirrors rebuilt.

Task: 452-the-landing-and-manager-instructions-give-one-path-for-the-refresh-reviews-version-bump-and-docker-merges.md
```

## Changes to settings, rules, scripts and skills (one line each)

- `.claude/maestro.json`: only `runtimeVersion` changes, 0.16.190 → 0.16.191 (stamp written by the host refresh).
- `.claude/agent-forks.json`: only `pluginVersion` changes, 0.16.190 → 0.16.191, on the reviewer--cold-review fork record (stamp written by the host refresh).
- `.claude/rules/plugin-publishing.md`: the refresh is now `pnpm --dir <worktree> refresh:runtime`, run before the review and again only after a plugin-file fix or a generated-file conflict in the merge turn, with three cases for who to ask.
- `.claude/reports/backend.md`: the refresh sentence uses the same command and three cases.
- `.claude/scripts/lib/maestro-epic.cjs`, `maestro-stop-instructions.cjs`, `maestro-worker-runtime.cjs`: mirrors of the rebuilt plugin libs (host refresh).
- `.claude/scripts/maestro-task-status.cjs`: mirror. The generated-lib conflict message now names `pnpm --dir <worktree> refresh:runtime` and the three cases.
- `.claude/skills/maestro-architecture/sub-concepts/epics-and-workers.md`: the runtime refresh timing (before the review) and the three cases.
- `.claude/skills/task-queue/sub-concepts/docker-workers.md`: a human review follows the approval stop and goes to the manager session when an approval setting was recorded; permission prompts stay in the worker's pane. Also the refresh timing and three cases.
- `.claude/skills/task-queue/sub-concepts/task-claims.md`: the conflict fix names `pnpm --dir <worktree> refresh:runtime`.
- `.claude/skills/updating-maestro/SKILL.md`: the refresh is run for your own worktree before the review, with the three cases.
- `.claude/skills/workers-and-landing/SKILL.md`: the done report is sent once for host workers too (REPORT_ONCE), and DOCKER_MERGE is the one Docker merge procedure.
- `apps/maestro/.claude/skills/fast-test-suite/SKILL.md`: the refresh command and the three cases.
- `apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md`: the refresh command, its timing and the three cases.
- `plugins/maestro/scripts/maestro-epic-channel.cjs`: LAUNCH_COMMAND adds `--resume <session name>`.
- `plugins/maestro/scripts/maestro-task-status.cjs`: the same conflict message as its mirror.
- `plugins/maestro/skills/**` (land-the-task, maestro-manager, to-maestro-tasks; 16 files, one of them the new `maestro-manager/references/worker-question.md`): the published wording for items 1–10. These texts are listed in the task file's Touched surfaces.
