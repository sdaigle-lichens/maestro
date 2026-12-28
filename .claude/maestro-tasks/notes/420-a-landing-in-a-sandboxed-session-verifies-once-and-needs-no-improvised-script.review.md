# 420 direction brief, round 1

## Goal
A sandboxed landing verifies once, with no script improvised for the user: tests that can't run in the sandbox skip there with a count shown, a task in no epic records its verification, blocked git gets one ready `!` line, and the landing skill core is shorter.

## Deviations
- To keep the existing wording tests unchanged, a few exact phrases stay in the landing skill core instead of moving to references. Core is 11,914 characters (limit 12,000).
- Skip count is printed by a new vitest reporter (`SANDBOX SKIPS <n>`), which `summarizeVerifyOutput` keeps in the short output.
- Sections 0–9 keep their names (the PR landing skill uses sections 0–7).

## Decisions
- One helper, `apps/maestro/test/helpers/sandbox-skip.ts`, skips per test: 20 tests on the temporary folder (under /tmp/claude*), 2 on the `SANDBOX_RUNTIME` marker. The setup reads the marker once, then deletes it.
- `turbo.json` test task declares `SANDBOX_RUNTIME` and `TMPDIR`.
- A task in no epic records to the git-ignored `.claude/maestro-tasks/tested/<task>.json` (new `lone-test-record.ts`); the merge skips its run under the same rule as for an epic task. A Docker task in no epic is still refused. The installers ignore the folder; the uninstallers remove it.
- The covered paths and the 6-file line are in the repo rule `.claude/rules/sandbox-skipped-tests.md` (not in the plugin).
- Plugin 0.16.173 → 0.16.174; libs rebuilt; `maestro-epic.cjs` adds 4 exports, removes none.

## Touches
6 test files in apps/maestro/test/core; test/helpers (sandbox-skip, reporter); setup-isolation.ts; turbo.json; merge-trust.ts, epics.ts, verify-command.ts, lone-test-record.ts; install/uninstall .gitignore handling; maestro-task-status.cjs; land-the-task SKILL.md + 7 new references; plugin.json; scripts/lib.

## Sibling impact
Generated libs and the `.claude/scripts` mirrors change: the parity test stays red until the user runs `! pnpm refresh:runtime` on the host. Epic-task and worker record/merge paths are meant to stay as before.

## Questions
None. The sandbox full run can't happen in this Docker worker; the done report will hand the user that check.
