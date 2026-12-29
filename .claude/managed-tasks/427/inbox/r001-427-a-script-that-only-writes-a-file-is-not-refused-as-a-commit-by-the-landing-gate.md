# Report r001: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md

- Task: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md
- Written: 2026-12-28T23:59:04.012Z
- From session: task-427

Task 427 done (uncommitted, worktree task-427 on f52371a; commit at landing).
Outcome: the landing gate reports no stop for a script confinedReplRefusal admits (tools.Write/Edit with commit text). A refused script's message names tools.Write, tools.Edit and the test-file route. Plugin libs rebuilt; plugin.json 0.16.178. Docs: guard-design/sub-concepts/landing-snippets.md, guard-design SKILL.md, hooks.md.
Tests: landing-write-only-427.test.ts, landing-write-only-hook-427.test.ts, helpers/landing-worker-427.ts (written by the host agent, q001 option B).
Run in the container on the uncommitted tree: just typecheck ok; the two 427 files 91/91; landing-212 + qa 137 pass (1 skipped); approval-guard/channel-only-223/repl-guard 1613 pass; prettier clean. parity.test.ts 2 fail (stale .claude/scripts mirrors, need host pnpm refresh:runtime). ESLint not run.
full verification left to the landing.
Findings: criterion 7 pin verified by reading only (mutation refused by a guard). landing-212 (330) failed only on the host copy and passes here; cause unproven. 428 overlaps on plugin.json and the libs: whoever merges second bumps and rebuilds. 19 unhandled skill-gap reports wait for a scribe; one is the maestro-review-checklist gap.
Post-mortem: p002 (high: guard fix blocks its own tests in the worker), p003, p004, p005.
