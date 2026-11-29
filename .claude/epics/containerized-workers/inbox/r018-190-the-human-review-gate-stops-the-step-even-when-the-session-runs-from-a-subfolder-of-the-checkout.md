# Report r018: 190-the-human-review-gate-stops-the-step-even-when-the-session-runs-from-a-subfolder-of-the-checkout.md

- Task: 190-the-human-review-gate-stops-the-step-even-when-the-session-runs-from-a-subfolder-of-the-checkout.md
- Written: 2026-11-29T00:01:48.970Z
- From session: maestro-0a22f26e

## Outcome

Task 190 is done and committed on `task-190`; not merged yet. Commits: `4ff5480` (fix), `48c28e5` (tests and docs). Plugin 0.15.23.

The human-review gate, channel write guard and step0 resolve the project from any folder in a checkout or task worktree, and the gate asks when it cannot tell whether a stop applies.

## Verified

Commit `48c28e5` (on main `5656455`): `just verify` green. Lint, check, typecheck and tests: 195 test files, 3783 passed, 5 skipped, 0 failed.

## Directions (m012)

- One project-root walk now lives in `gate-project.ts`; `session-name.ts` and `hook-arbitration.ts` use it. Two record lookups remain: gates search all ancestors and read every record, while the name hook stays inside the cwd's repository to pick one project to write into. Merging them would let one write above a nested repository or the other miss a stop.
- Rebased onto 185, re-bumped, libs rebuilt, mirrors refreshed, parity green.

## Known costs

- A run with a workflow but no plan yet makes AskUserQuestion ask.
- A finished plan from an earlier request in the same session still allows until a new plan is recorded.
- A broken lib in a Maestro project asks even outside a run.
- Once a session's worktree is removed, its dangling pointer would make the gate ask (by code reading).
- A session outside the project with no CLAUDE_PROJECT_DIR pointing into it is allowed.
- "ask" in bypass-permissions or container sessions was not verified live.
- The channel guard keeps its earlier policy on unreadable state.
- From a subfolder both plugin and project copies of the gate can run (by code reading).
- The pre-fix failure was reproduced by the builder and by a standalone script against the old hook; the reviewer did not re-run it.

## Suggested follow-up tickets

- Payload-cwd assumption remains in session-log, session-heartbeat, enable-task-routing, session-cleanup, and also `maestro-subagent-log.js` and `maestro-validate-tasks.js` (the last two were not on the m012 list; subagent-log carries the handoff warnings). step1-gates and step4-gate use CLAUDE_PROJECT_DIR with a process.cwd() fallback.
- Full-suite 5s timeouts under parallel load.
- `maestro-architecture/sub-concepts/hooks.md` has no PreToolUse row for the review gate.

## Post-mortem notes

- Suite timeouts under load delayed review (up to 30 failures in one run, passing in isolation).
- `@test` ended once with no HANDOFF line and once with an unroutable suffix, likely prompted by the orchestrator's resume message.
- The orchestrator dispatched `maestro:test` instead of the project's forked `test` agent; `test-maestro-desktop` did not resolve in the second test round.
- 185 merged mid-run, forcing a rebase, lookup unification and a second test round, with user-run git commands.
