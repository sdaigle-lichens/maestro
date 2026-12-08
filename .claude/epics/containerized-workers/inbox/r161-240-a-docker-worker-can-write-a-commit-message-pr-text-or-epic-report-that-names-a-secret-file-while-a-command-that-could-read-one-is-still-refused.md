# Report r161: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md

- Task: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md
- Written: 2026-12-08T20:04:12.356Z
- From session: containerized-workers-240

Approval request: commit, task 240, on top of 3cdf092c8be84ad7c587bbc7a87406be3d9252c2 (task-240 worktree /home/superadmin/gits/maestro-task-240). Review file: /home/superadmin/gits/maestro/.claude/maestro-tasks/240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.review.md (round 1 direction brief; this report carries the verification).

## Verified
- refresh:runtime ran on the host (mirror .claude/scripts/maestro-secret-guard.cjs and .claude/maestro.json runtimeVersion 0.16.43 are in the diff). Parity test: 44 of 44 pass.
- Full verification (just verify: lint, check, typecheck, test): all green. Tests: 325 files passed; 6340 passed, 14 expected fail, 6 skipped, 0 failed.
- Secret-guard tests: secret-guard-233.test.ts (extended) and secret-guard-240-r4.test.ts (new, 50 allowlist probes), 191 tests, all pass. The deliberately red brace probe file was deleted per q011.
- Reviewer: SUCCESS. Test rounds 1-4 found and fixed: -Fm cluster, words after --, backslash-newline, quoted/expanded -- (now an allowlist of plain words, fail closed). Brace lists, glued option values and @-prefixed names are 233 gaps listed in hooks.md and left to follow-up 274.

## Proposed commit (one, on task-240)
feat(plugin): secret-file guard skips text that is only stored in a Docker worker

Files: plugins/maestro/scripts/maestro-secret-guard.js, plugins/maestro/.claude-plugin/plugin.json (0.16.43; main is 0.16.42), .claude/scripts/maestro-secret-guard.cjs, .claude/maestro.json (runtimeVersion), apps/maestro/test/core/secret-guard-233.test.ts, apps/maestro/test/core/secret-guard-240-r4.test.ts, .claude/skills/maestro-architecture/sub-concepts/hooks.md, .claude/skills/guard-design/SKILL.md.
Rebase skipped (container; the host merge integrates main). Nothing is pushed.
