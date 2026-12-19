# 376 direction brief (round 1)

## Goal
Shrink the maestro-post-mortem SKILL.md to what an epic worker uses (steps 1-4 and "Inside an epic"). Step 5 and the user-only notes move to a reference file that only a user-run retro reads.

## Deviations
- Workflow switched from Documentation to "Backend - Simple" per q037 (the scribe cannot edit plugins/).
- None from the ticket's scope.

## Decisions
- New reference: `plugins/maestro/skills/maestro-post-mortem/references/explore-fixes.md` (4042 B). It holds all of step 5 (ask, check before proposing, apply on confirm, the Fix: line, the 8-item remediation list) and the four Notes bullets.
- Step 5 stays numbered 5 in SKILL.md as a short pointer: read the reference only when the user asked for /maestro-post-mortem, never in an epic worker's Step 5. The orchestrator's "steps 2 to 4 only (never its step 5)" stays true.
- SKILL.md: 8353 → 5214 bytes.

## Touches
- plugins/maestro/skills/maestro-post-mortem/SKILL.md ("Inside an epic" pointers name the reference)
- plugins/maestro/skills/maestro-post-mortem/references/explore-fixes.md (new)
- plugins/maestro/skills/maestro-manager/references/post-mortem-review.md (step 2 pointer names the reference)
- plugins/maestro/.claude-plugin/plugin.json 0.16.134 → 0.16.135

## Sibling impact
post-mortem-review.md was also edited by 371, which is already in this base. A grep found no other pointer to the skill's step 5.

## Questions
None.

## Verified
On the working tree at HEAD 651b0bf1edacbc0a9fa18ab19673e2dcd0da65ca (uncommitted): 18 pinned test files (508 tests) passed with vitest, including parity, runtime-version-and-payload, orchestrator-template-commands and post-mortem-*. landing-references-link-333.test.ts passed 5 tests, 2 of them new. pnpm --filter maestro check passed. Full verification left to the landing.
Refresh: no lib or script changed, only plugin markdown, plugin.json and one test, and parity is green, so `pnpm refresh:runtime` is not needed.

## Proposed commit (stop: commit)
Files: apps/maestro/test/core/landing-references-link-333.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/skills/maestro-manager/references/post-mortem-review.md, plugins/maestro/skills/maestro-post-mortem/SKILL.md, plugins/maestro/skills/maestro-post-mortem/references/explore-fixes.md

```
docs(maestro-post-mortem): move user-run step 5 and notes to references/explore-fixes.md

Task 376. SKILL.md shrinks from 8353 to 5214 bytes and keeps steps 1-4 and
"Inside an epic". Step 5 is now a pointer that is read only in a user-run retro.
The pointers in "Inside an epic" and in the manager's post-mortem-review.md
name the reference. The plugin is bumped to 0.16.135, and a test pins the
reference link and the read condition.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge plan (stop: merge)
Branch task-376 at e3cdf2d92ef6a6231c2f2932690c24891b4768f8. This is 41f2c3cc merged with the handed base 1b979797; the merge was clean.
`tested --base 1b979797`: `pnpm verify` exited 0 on e3cdf2d9, so the full verification is green on it (log: .claude/logs/verify-20261219T181358.log).
plugin.json is 0.16.135 against 0.16.134 on the base, so the patch bump holds.
The host merges with `--no-ff` via the docker-merge exclusion. No project command runs on the host.
