# Report r384: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md

- Task: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md
- Written: 2026-12-28T14:53:14.562Z
- From session: token-saving-422

# 422 round 5 (r383): tests on the uncommitted fix

The tree is the uncommitted fix on top of merge commit 00432836 (main 31dab24d merged into e0788709).

## Search
`git grep -lE "SKILL\.md|plugins/maestro/skills|maestro-epic-channel|to-maestro-tasks" -- apps/maestro/test` found 101 files: 99 under test/core and 2 under test/renderer. That covers every test that reads a plugin SKILL.md or the channel instructions, or names to-maestro-tasks.

## Run
`pnpm --filter maestro exec vitest run --reporter=json <the 101 files>` (in apps/maestro) exited 0.
- 97 test files ran.
- 2,248 tests: **2,242 passed, 0 failed, 6 skipped**.
- These files are among them: plan-reviewer-157, plugin-skill-descriptions-422, skill-choice-check-422, epic-doorbell-337, epic-doorbell-246, maestro-manager-core-412, manager-spawn-251-skill and parity.
- 4 matched files did not run because they are not test files (helpers or fixtures): apps/maestro/test/core/fixtures/legacy/maestro-install.cjs, apps/maestro/test/core/fixtures/legacy/maestro-render-orchestrator.cjs, apps/maestro/test/core/fixtures/legacy/maestro-skill-regions.cjs, apps/maestro/test/core/maestro-manager-size-bases.json.

Earlier on the same tree:
- The backend's sweep: 135 files, all passed.
- The test step: 134 passed in 8 files, then 55 passed in 3 files after its new test.
- The reviewer: 388 passed in 14 files.
- Type check: passed. Format check (Prettier): clean.

## The new to-maestro-tasks description (155 characters, previously 164)
`Turns a plan, spec or idea into Maestro tasks and epics. Use to create Maestro tasks, plan or expand an epic, or explain, show or visualize a plan or task.`

## Total
- The descriptions the model can start total 2,381 characters, under the 2,400 limit (it was 2,390 before the fix).
- The longest is 241 characters (maestro-manager), under the 300 limit.

The full suite is left to the landing: `tested --base 31dab24d` after the commit.
