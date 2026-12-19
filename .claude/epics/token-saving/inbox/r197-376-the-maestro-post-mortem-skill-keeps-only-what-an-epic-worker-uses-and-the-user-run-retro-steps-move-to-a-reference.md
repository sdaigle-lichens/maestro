# Report r197: 376-the-maestro-post-mortem-skill-keeps-only-what-an-epic-worker-uses-and-the-user-run-retro-steps-move-to-a-reference.md

- Task: 376-the-maestro-post-mortem-skill-keeps-only-what-an-epic-worker-uses-and-the-user-run-retro-steps-move-to-a-reference.md
- Written: 2026-12-19T18:09:00.752Z
- From session: token-saving-376

Outcome: 376 done. The maestro-post-mortem skill now keeps only what an epic worker uses. Step 5 and the user-only Notes moved to plugins/maestro/skills/maestro-post-mortem/references/explore-fixes.md.

Commit: 41f2c3cc on task-376.
Run on it: 18 pinned vitest files (508 tests) passed, among them parity, runtime-version-and-payload, orchestrator-template-commands and post-mortem-*. landing-references-link-333.test.ts passed 5 tests (2 new). pnpm --filter maestro check passed. Full verification left to the landing.

Findings:
- SKILL.md 8353 -> 5214 bytes; the reference is 4042 bytes.
- Step 5 stays numbered and is now a pointer, read only in a user-run /maestro-post-mortem. The orchestrator's "steps 2 to 4 only (never its step 5)" stays true.
- Pointers updated: the skill's "Inside an epic" and maestro-manager/references/post-mortem-review.md step 2 both name references/explore-fixes.md.
- Moved: all of step 5 (ask which snags to fix, check before proposing, apply on confirm with the Fix: line update, the 8-item remediation list, leave unpicked snags) and the 4 Notes bullets (the log is ephemeral, per-session logs, the helper is read-only, postmortems.log).
- plugin.json 0.16.134 -> 0.16.135 (patch). Version rule for the merge turn: every change under plugins/maestro/ bumps plugin.json by patch, computed from the default branch.
- No lib or script changed, so refresh:runtime is not needed; parity is green.

Post-mortem: p055 (a plugin skill-text change was routed to the Documentation workflow, and the scribe cannot edit plugins/; same as 370 / p051).
Suggested ticket changes: none.
