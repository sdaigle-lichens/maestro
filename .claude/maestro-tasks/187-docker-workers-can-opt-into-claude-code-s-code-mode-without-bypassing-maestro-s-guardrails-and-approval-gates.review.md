# Manager review brief: task 187 (Code Mode opt-in for Docker workers)

Round 2. Direction check only; the test and reviewer steps own the commit and suite result. Round 1 was on-track (m015).

## Goal

Containerized workers can opt into Claude Code's Code Mode through a new `worker_code_mode` setting (default off), without bypassing the guardrails or approval gates.

## Deviations

- SCOPE GROWTH, user-approved after @test failed: (a) REPL evasion hardening and (b) a new `git commit` / `git merge` gate. The task did not ask for (b); it exists because @test found no hook judges commit/merge on Bash, so "gates fire for REPL either way" had nothing to match.
- (a) New `core/repl-code.ts`, shared by the approval guard and the channel write guard, resolves concatenated literals, `path.join`, `os.homedir()`/`process.env.HOME` and base64/hex before judging, and denies as `dynamic` (every session) when fs or process use meets code it cannot resolve. Heuristic, not isolation; Docker is the real isolation. The 9 evasion cases are real passing tests now.
- (b) `maestro-approval-guard.js` denies `git commit`/`git merge` on Bash, Monitor and REPL until `approval-check` reports APPROVED for that stop and commit. It reuses the existing approval record (no new format). Exempt: `--dry-run`, `merge --abort`, `merge-base`, read-only git. A check error returns "ask", not deny.
- Gate applies only where a record settles the stop (`manager-judges`, `ask-manager`). NOT gated: the `ask-here` route, tasks with no epic, `cherry-pick`, `rebase`, `pull`, `am`, `revert`, `commit-tree`, git aliases.
- Finding (2), Code Mode with the `claude setup-token` token, stays UNVERIFIED. The live trial is task 199, which runs after 187 merges; it must check: the token works, no confirmation prompt appears, the model id resolves.
- Finding (4): only `claude-fable-5-2` is inferred.
- Side effect: the probe wrote two consent keys and a trust entry into the user's real `~/.claude.json`. Reported to the user.
- plugin.json stays 0.15.31 (one patch bump for the whole branch).

## Decisions

- Findings (1) and (3) verified from a real session, as in round 1. REPL matchers are kept project-wide.
- The commit/merge gate is built on the existing approval-check machinery rather than a new hook model.

## Touches

- new: `core/repl-code.ts`, `test/core/landing-gate-187.test.ts`
- changed: `approval-guard.ts`, `channel-write-guard.ts`, `maestro-approval-guard.js`, `lib/maestro-epic.cjs`, `lib/maestro-session.cjs`, `plugins/maestro/skills/land-the-task/SKILL.md`, `repl-guard-187.test.ts`, `worker-code-mode-187.test.ts`

## Sibling impact

- Every project's installed approval guard now denies `git commit`/`git merge` without an approval record on epic tasks routed to a manager. Other workers' land-the-task flows depend on getting the record first (the skill documents it). `maestro-update` reaches existing projects.

## Questions

- Is gating commit/merge here acceptable, or should it be split into its own task and 187 ship with REPL parity only?
