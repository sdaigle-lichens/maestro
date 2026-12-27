# Commit request — 405 (task-405, on 6ea94f4ff03a8a67675b059d3b62e181bf95c255)

Files to stage, by path:
- scripts/context-report.mjs (new)
- apps/maestro/test/core/context-report-script.test.ts (new)
- justfile (new recipe `context-report`)
- .claude/rules/use-just-commands.md (one line listing the new recipe; @scribe)

Note: this commit changes a file under .claude/rules/. Under manager_approval, a change to rules needs the user's recorded answer, not the manager's alone. The host also treats .claude/rules/** as a host-run file at merge.

Proposed message:
feat(scripts): add a read-only context-report script for session transcripts (405)

scripts/context-report.mjs streams Claude Code transcripts and prints the
starting context size, growth by group, an explicit unattributed amount, the
peak and final size, the request count and any compactions, plus a comparison
by group when given several paths. It prints sizes and names only, writes no
file and uses no network. It runs as `just context-report <transcript.jsonl>...`.
Tests use synthetic fixtures only.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

Verified on the working tree: context-report-script.test.ts 71/71 pass; eslint --max-warnings 0 exit 0 on the script and the test; prettier --check clean; maestro typecheck exit 0. Full verification left to the landing.
No version bump: nothing under plugins/ changed.
