# Question q010: 346-the-backend-workflow-runs-a-cold-review-of-guard-approval-and-hook-changes-before-tests-are-written.md

- Task: 346-the-backend-workflow-runs-a-cold-review-of-guard-approval-and-hook-changes-before-tests-are-written.md
- Question file: .claude/maestro-tasks/notes/346-q-test-blocked.md
- Written: 2026-12-18T12:55:50.549Z
- From session: token-saving-346

# 346 — @test blocked (environment, not a code defect)

**Blocked agent:** @test.

**What it needs.** It must write `apps/maestro/test/core/guard-diff-check.test.ts` cases that build throwaway git repos with commits, in temp dirs, to test:
- `skip` on an unguarded diff;
- `cold-review` on a guarded diff;
- a staged rename;
- the glob rules.

**What blocked it.** The "Maestro landing gate" hook refuses any REPL script whose text contains the git commit command and asks for a `commit` approval. That is meant for the task's own commit; these are fixture commits in temp repos. The agent did not work around the hook.

**Already done.** Every other test is written and passing, including the fail-closed cases of the diff check, the guard's fork confinement and the workflow config. The only other failure is 2 parity tests waiting for the host's `pnpm refresh:runtime`.

**Decision needed (one of):**
1. The user allows the fixture commits for this test (e.g. adjusts the landing gate, or approves it once), then @test resumes.
2. Accept the coverage gap for now and queue a follow-up task; @test's status becomes success with the gap recorded.

**If unanswered:** I wait; nothing proceeds past @test.

**Separately, to plan ahead:** at the commit stop I will need the host to run `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-346 refresh:runtime`.
