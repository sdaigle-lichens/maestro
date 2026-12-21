# Manager review, round 1: 389

## Goal
Published test-to-reviewer template asks for a test per builder consumers row (and listed behaviour) or 'untested: <reason>', with no reviewer verdict; only this repo's test agent gets the "untested row is a reviewer FAIL unless the reviewer runs it" rule.

## Deviations
- Added a `builder_behaviors` field to the template with the same test-or-reason rule (the ticket names "listed behaviour" only for the agent text).
- The published `plugins/maestro/agents/test.md` is left unchanged on purpose: the FAIL rule is this repo's only.

## Decisions
- Old body kept as TEST_TO_REVIEWER_V7, first in PRIOR_SEEDS["test/reviewer"], so unedited installed copies (project and global default) upgrade; edited copies stay.
- Project fork `.claude/agents/test.md` gains a section worded to match maestro-review-checklist item 2; it now reads as customized against its template (the ticket names this file).
- plugin.json 0.16.143 → 0.16.144 (patch). Plugin libs rebuilt (maestro-session.cjs, maestro-handoff-defaults.cjs).

## Touches
apps/maestro/src/core/handoff-seeds.ts; .claude/handoffs/test/reviewer.md; .claude/agents/test.md; plugins/maestro/.claude-plugin/plugin.json; plugins/maestro/scripts/lib/{maestro-session,maestro-handoff-defaults}.cjs; tests handoffs, test-hints-155, test-known-gaps (index shift) and new test-reviewer-389.test.ts.

## Sibling impact
Rebuilt libs leave this repo's .claude/scripts/lib mirrors stale: parity.test.ts fails until the host runs `pnpm refresh:runtime` at the landing (a containerized worker may not). Other seeds untouched.

## Questions
None.

## Commit request (stop: commit, HEAD 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3)

Files (staged by path): claude/agents/test.md, .claude/handoffs/test/reviewer.md, .claude/maestro.json, .claude/scripts/lib/maestro-handoff-defaults.cjs, .claude/scripts/lib/maestro-session.cjs, .claude/skills/maestro-architecture/sub-concepts/channels.md, apps/maestro/.claude/skills/global-stores/sub-concepts/handoff-defaults.md, apps/maestro/src/core/handoff-seeds.ts, apps/maestro/test/core/handoffs.test.ts, apps/maestro/test/core/test-hints-155.test.ts, apps/maestro/test/core/test-known-gaps.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-handoff-defaults.cjs, plugins/maestro/scripts/lib/maestro-session.cjs, apps/maestro/test/core/test-reviewer-389-artifacts.test.ts, apps/maestro/test/core/test-reviewer-389.test.ts

Verified on the tree: just typecheck ok; just check ok; lint exit 0; vitest 7 files 196/196 (parity 44/44 after the host refresh). full verification left to the landing.

Proposed message:
```
feat(maestro): test step tests every builder consumers row or says why (389)

The published test-to-reviewer handoff seed now asks for a test for each
builder consumers row and listed behaviour, or 'untested: <reason>', and
claims no reviewer verdict. The previous body moves to PRIOR_SEEDS so
unedited installed copies update. This repo's test agent gains the rule
that an untested row is a reviewer FAIL unless the reviewer runs it,
matching maestro-review-checklist. plugin.json 0.16.144; libs and
.claude/scripts mirrors refreshed (host pnpm refresh:runtime).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge turn: commit request (stop: commit, HEAD 9a1f030e40f8ed7612212efbad7317ed6b7696da)

Branch task-389 at 9a1f030e (the commit approved at 2f4a5ddf, now made). Next, under this approval: `git -C /home/superadmin/gits/maestro-task-389 merge 2f4a5ddf0841c875062ce2dbfc710c5bbf85a9a3` (the handed commit is already the branch's base, so this is expected to be a no-op), then `tested --base 2f4a5ddf...`, then the merge approval.

Update: the manager's newer merge-turn message hands over cc973dad522a0309173c17b7f0a9a3ca63dfe11e (superseding 2f4a5ddf). Under the commit approval for 9a1f030e40f8ed7612212efbad7317ed6b7696da I will run `git -C /home/superadmin/gits/maestro-task-389 merge cc973dad522a0309173c17b7f0a9a3ca63dfe11e`, then `tested --base cc973dad...`.

## Merge request (stop: merge, commit 83334ac65130bb60b07fe76a0fb960774b4b83f8)

task-389 at 83334ac6 = 9a1f030e (approved commit) + merge of handed base cc973dad (clean; only .claude/epics/token-saving/EPIC.md came in).
Full verification: `tested --base cc973dad` ran `pnpm verify` in the container: VERIFY PASSED, exit 0, 7m13s, log /home/superadmin/gits/maestro/.claude/logs/verify-20261221T185338.log; recorded GREEN for 83334ac6. full verification green on it.
Version rule: plugin.json 0.16.144 (patch bump); cc973dad carries no newer plugin version. If 386 merges first, this re-bumps.
Host-run files changed (needs the user's recorded answer): .claude/maestro.json, .claude/agents/test.md, .claude/scripts/lib/maestro-{session,handoff-defaults}.cjs, .claude/skills/maestro-architecture/sub-concepts/channels.md.
Host-side merge command: printed by `maestro-task-status.cjs merge "389-the-test-step-tests-every-change-the-builder-lists-or-says-why-a-row-is-untested.md"` (excluded merge), run in the host session after approval.
