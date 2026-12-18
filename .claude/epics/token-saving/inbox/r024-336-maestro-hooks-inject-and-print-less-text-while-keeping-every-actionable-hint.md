# Report r024: 336-maestro-hooks-inject-and-print-less-text-while-keeping-every-actionable-hint.md

- Task: 336-maestro-hooks-inject-and-print-less-text-while-keeping-every-actionable-hint.md
- Written: 2026-12-17T22:54:24.528Z
- From session: token-saving-336

Done: 336-maestro-hooks-inject-and-print-less-text-while-keeping-every-actionable-hint.md

Outcome: success path complete (@backend, manager review on-track m005, @test, @reviewer, @scribe). Commit 03dfded7b2a45cfffb4cd23411e49b83020c457d on task-336 (28 files).

Run on it: after the user's host `pnpm refresh:runtime`, parity.test.ts + 10 affected test files 309/309 passed; just typecheck passed; lint and Prettier passed in the reviewer step. Full verification left to the landing (merge turn `tested`).

Findings:
- Shortened SubagentStart text (worktree/Docker notes, routing block, payload/test-hint headers, skill lists; shared route shape printed once), Step 0, post-mortem, validate-tasks text, and four write-guard denials, each still naming the alternative. Audit with before/after table: .claude/maestro-tasks/notes/336-hook-text-audit.md.
- builder->test handoff seeds shortened; old bodies first in PRIOR_SEEDS (infra/test gets its first entry); tested in hint-text-336.test.ts (store row and untracked project file both upgrade; user-extended body left alone).
- Not cut, per the user's accepted narrowing (q on m005): report seeds (report-defaults) and the approval guard, secret guard and review/question/hand-back gate denials. Listed as not cut in the audit.
- Plugin 0.16.109 -> 0.16.110 (patch). Version rule for the host merge: every plugins/maestro change bumps plugin.json patch, computed from the default branch at merge time.
- The commit touches host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json), so the merge needs the user's recorded answer.
- Reviewer warnings (non-blocking): Docker note no longer lists the writable shared .claude folders; no test for the shared-shape grouping; no negative control for the PRIOR_SEEDS test.

Post-mortem: p012 (reviewer could not load skills: tools.Skill refused in its REPL).

Suggested ticket changes: none for 336; a possible follow-up for report seeds and the uncut denials is the user's call (no ticket decided).
