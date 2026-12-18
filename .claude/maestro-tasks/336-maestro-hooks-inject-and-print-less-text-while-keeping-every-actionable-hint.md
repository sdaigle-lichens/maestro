# Maestro hooks inject and print less text while keeping every actionable hint

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Shrink the text the maestro plugin's hooks put into sessions: what SubagentStart adds to every subagent (handoff seeds, report defaults, skill lists), the Step 0 and to-maestro-tasks routing text, the post-mortem context, the task validation messages, SessionStart and UserPromptSubmit output, and the guards' denial messages. A denial keeps the hint that tells the model what to do instead. Audit first and report each text's size and how often it fires. Code changes in the TypeScript sources and the hand-written hook scripts, their tests, a lib rebuild; then pnpm refresh:runtime (a sandboxed worker hands the user '! pnpm refresh:runtime') and the parity test. When a default handoff or report seed changes, check how existing projects' saved copies of the old text are recognised (PRIOR_SEEDS / priorReportSeeds; assumed, unverified) so they upgrade to the shorter text. Plugin version bump (patch).

## Acceptance criteria

- [ ] The report has a before/after table of each hook text: size in characters and when it fires, sorted by size times frequency
- [ ] Every guard denial still names what to do instead; the report lists each cut message with its before and after
- [ ] A project holding an old default handoff or report seed gets the new shorter text, with a test
- [ ] Tests, lint and typecheck of the changed code pass, and the parity test passes after pnpm refresh:runtime
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped (patch)

## Touched surfaces

- apps/maestro/src/core (handoff-seeds, report-defaults, guard messages, plugin-entries) and their tests
- plugins/maestro/scripts/*.js hook scripts
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors: shared with 278 and 333; parallel OK, the later merge rebases and reruns pnpm refresh:runtime
- Starts after 331 lands (331 edits approval-guard.ts and the seed sync code)
- plugins/maestro/.claude-plugin/plugin.json (version, shared)

## Blocked by

- `331-four-refactors-from-the-containerized-workers-end-scout-one-docker-failure-reason-rule-one-installed-plugin-reader-one-writable-roots-list-one-sync-write-step.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q004 (2026-12-17T22:52:00.309Z)

Question:

> # Task 336: host refresh needed before the commit stop
>
> All success-path steps (@backend, manager review, @test, @reviewer, @scribe) passed. The plugin change is complete.
>
> Please ask the user to run on the HOST, exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-336 refresh:runtime
>
> Why: .claude/scripts is read-only in this container; parity.test.ts fails only on the two .claude/scripts mirror tests (six stale copies) until the refresh runs. Afterwards I re-run the parity test and the affected tests, then send the commit request.
>
> Reply once it has run (or with its output if it failed).

Answer:

> The user ran on the host: pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-336 refresh:runtime (reported done, no error). Re-run the parity test and the affected tests, then send your commit request.
