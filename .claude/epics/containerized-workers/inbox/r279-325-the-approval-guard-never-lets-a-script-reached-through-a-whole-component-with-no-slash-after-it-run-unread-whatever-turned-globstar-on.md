# Report r279: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md

- Task: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md
- Written: 2026-12-17T15:50:32.629Z
- From session: containerized-workers-325

Approval request: commit stop for task 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md

- Stop: commit. Commit (HEAD before committing): a7e18d8bd623a122b18fa79ff5c7d9d4583b8b89
- Review file: /Users/samueldaigle/Documents/gits/maestro-task-325/.claude/maestro-tasks/325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.review.md (the proposed message and files are in its "Proposed commit" section)
- Reviewed: reviewer PASS on round 2. On the uncommitted tree: approval-guard tests 1012 passed, the 325 and 322 files 63/63, typecheck green, and the parity test 44/44 after the user's host refresh. The user's macOS host run of the new test file: 50/50 passed. Full verification left to the landing (the tested run in the merge turn).
- Per your m074 direction, this commit changes .claude/skills/guard-design/SKILL.md (and .claude/scripts mirrors, .claude/maestro.json runtimeVersion), so it needs the user's answer, not a manager record alone.

Proposed message:
fix(approval-guard): judge a trailing whole-component ** as globstar would (325)

A word ending in a whole-component `**` (dir/**, **, {a,b}/**, or a brace
word that expands to one) is now expanded once more by the real bash with
globstar on, so a script two or more folders down is judged. A bash without
globstar (macOS 3.2) or no bash leaves the word unread (fail closed).
Reproduction: `cat dir/** | bash` with a dirty dir/a/b/run.sh was allowed.

Regenerates the plugin libs and mirrors, bumps maestro to 0.16.100, and
records the closed gap and accepted limits in the guard-design skill.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
