# Question q100: 439-the-reviewer-reuses-the-last-affected-tests-run-and-the-test-agent-says-when-new-tests-weren-t-shown-to-fail-on-the-old-code.md

- Task: 439-the-reviewer-reuses-the-last-affected-tests-run-and-the-test-agent-says-when-new-tests-weren-t-shown-to-fail-on-the-old-code.md
- Question file: /Users/samuel-d/Documents/gits/maestro-task-439/.claude/maestro-tasks/notes/439-the-reviewer-reuses-the-last-affected-tests-run-and-the-test-agent-says-when-new-tests-weren-t-shown-to-fail-on-the-old-code.question.md
- Written: 2026-12-29T18:31:59.703Z
- From session: token-saving-439

# 439: host runtime refresh before review

Blocked: generated copies (.claude/maestro.json, .claude/agent-forks.json) are not refreshed. `pnpm refresh:runtime` cannot run in this container. You asked for it before the commit request.

Request: run on the host, in the worktree:
`cd /Users/samuel-d/Documents/gits/maestro-task-439 && pnpm refresh:runtime`
Expected writes: .claude/maestro.json, .claude/agent-forks.json (plugin 0.16.186, test agent fork hash).

State: @backend done, manager review on-track (m069), @test done (wording test written; affected tests 13 files, 560 passed, 0 failed, on edb39e41 plus uncommitted changes). Next: @reviewer.

My plan once the refresh is done: if it rewrites only generated copies, I rerun `just affected-tests` once on the final tree, give @reviewer the command, the result and the tree id, then continue to @scribe.
If unanswered: I wait. I won't start @reviewer on a tree the refresh will still change.
