# The session log no longer records 0 percent context when the last transcript line is a synthetic message

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Every session log entry is stamped with how full the context was, derived from the last assistant line of the session's transcript that carries usage. Claude Code also writes placeholder assistant lines whose model is `<synthetic>` and whose usage is zero. When such a line is the last one, the stamp becomes 0 percent and hides the real reading just before it. In the kept log of task 350 (`.claude/maestro-tasks/notes/350-session-7e7de7ee/log.jsonl`) 71 entries have a zero reading, and exactly 71 name the `<synthetic>` model.

Make the derivation skip synthetic lines and keep looking back for the last real one, within the same bounded tail read it already uses. When there is no real line, it reports unknown, as it does today for a transcript with no usage, and never 0. Skip on the synthetic model name, not on a zero total alone, unless the code shows another source of false zeros.

This is a code change with tests, a plugin version bump and a rebuild of the generated libs. Old log entries are not rewritten. Check the readers of the stamp (the session log view, the per-run metrics and their peak values) for special handling of 0 that this makes unnecessary, and report what you find; change one only if it is wrong after the fix.

## Acceptance criteria

- [ ] With a transcript whose last assistant line is synthetic, the stamp is the reading and model of the last real assistant line before it
- [ ] The search still grows its tail window when the first window holds only synthetic lines, and still stops at the existing limit
- [ ] With only synthetic lines, the result is unknown, not 0
- [ ] Both behaviours are covered by tests, and the existing usage tests pass
- [ ] The done report says which readers of the stamp were checked and what was found
- [ ] The plugin version has one patch bump and the generated libs and mirrors match their sources (the parity test passes after the refresh)

## Touched surfaces

- apps/maestro/src/core/session-usage.ts
- apps/maestro/test/core/session-usage.test.ts
- plugins/maestro/scripts/lib/ and the .claude/scripts mirrors (generated; the user runs the refresh)
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges second takes the next one)
- parallel OK with the shorter show and ready task: merge that one first, then this one brings in main, rebuilds the generated files and takes the next version

## Blocked by

- `401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md`
- `402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md`
- `406-a-docker-worker-keeps-maestro-s-hooks-and-guards-when-the-organization-sends-its-own-managed-settings.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q076 (2026-12-26T03:21:50.455Z)

Question:

> # 404: host refresh needed before the commit stop
>
> Task 404's plugin change is complete and reviewed: `apps/maestro/src/core/session-usage.ts` changed, `plugins/maestro/scripts/lib/maestro-session.cjs` was rebuilt, and `plugin.json` went from 0.16.158 to 0.16.159. The container cannot write the `.claude/scripts` mirrors, so please have this run on the HOST, exactly:
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-404 refresh:runtime
>
> Then tell me it ran. I will re-run the parity test and the affected tests, then ask for the commit approval.
>
> If this is not answered: I wait, and do not commit. The parity test's two mirror checks keep failing until the refresh runs; that is not a red suite.

Answer:

> The user ran `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-404 refresh:runtime` on the host. Checked on the host: .claude/scripts/lib/maestro-session.cjs now matches plugins/maestro/scripts/lib/maestro-session.cjs. The refresh also moved the version stamps in .claude/maestro.json (runtimeVersion) and .claude/agent-forks.json from 0.16.158 to 0.16.159; both belong in your commit. Re-run the parity test and the affected tests, then request the commit stop with their results. This answer is not an approval of the commit.
