# The test agent owns every test, and one command finds and runs the tests a change affects

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem items 426 p002, 426 p003 and 429 p002; user decision of 2026-12-29. This changes published agent, orchestrator and handoff text (including text in source code), a new repo script with its just recipe, this repo's own rules and agent text, tests, generated files and the plugin version.

**Part 1: who owns tests.** Two rules contradict each other. The published builder agents (backend, frontend, mobile, infra) say they will not add, update or delete tests, because the test agent owns them. The orchestrator skill tells the main session to add to a builder's dispatch prompt that fixing a test its change breaks is its job. In 426 the builder left 23 broken tests to the test agent; in 429 it skipped the failing-first test the ticket asked for. The user's decision: the test agent owns all testing.
- Drop the orchestrator's dispatch wording about broken tests. Keep the rest of that sentence (skills to use, known failures, open doubts).
- The builder lists the tests its change breaks in its handoff payload to the test agent, grouped by reason (old rule, new rule), so the test agent does not adapt a test that caught a real defect. Its reply names the failure with a count only, for example: failed: 23 tests in 4 files, expected from the rule change, listed for @test.
- A failure the builder can't explain is its own defect to fix, never handed over as expected.
- In a workflow with a builder and no test step, the builder fixes the tests it breaks. Find which shipped and project workflows have that shape, and make the builders' boundary text and the orchestrator text agree with this case.
- When a ticket asks for a failing test first, the test agent meets it by showing its new tests fail on the old code.
- Put the new instruction in the handoff payload's shape, not in the reply format: on 2026-12-29 another session measured the rendered orchestrator skill at 14,612 of 14,620 characters and the backend reply format at 2,044 of 2,055. A changed seeded handoff body keeps its previous text in the seed history, so existing installs' rendered copies update.

**Part 2: finding the affected tests.** Agents choose affected tests by hand and miss some. In 426 the builder, the test agent and the reviewer all missed two landing-guards-182 test files, and the full run went red at the landing. Two older cases: containerized-workers p030 (qa-probes-187, qa-probes-187-round3 and the 194 approval tests) and token-saving p118 (run-script.test.ts, where a new test broke a suite rule).
- Add a script of this repo behind a just recipe. It finds the affected tests for the current change, runs them, and prints only counts, failures and a log path. It is not published with the plugin: published agents also serve other projects.
- It selects from three sources: tests that import the changed code, directly or through other modules; tests that contain a message or command text the change adds, edits or removes; and a short fixed list of tests that check the whole suite or the guards. Script names alone are too broad to match on: maestro-task-status is in 144 of 551 test files.
- When it can't work out part of the selection, it says so and never prints a clean result.
- This repo's rules and agents use the recipe for the affected tests before the landing. The affected-test list stays out of replies: count and result there, the exact command in the payload's existing commands_run field.
- It lowers the misses and does not replace the full run at the landing, which stays unchanged.

Assumed, unverified: that 426's change touched the message text the two missed files assert, and that imports would have caught p030. The token saving was not measured.

## Acceptance criteria

- [ ] No published or project text tells a builder to fix or write tests when its workflow has a test step; a search over the agents, the orchestrator template, handoff seeds, messages in source code and project skills shows it
- [ ] The builder's handoff payload to the test agent lists the tests its change breaks, grouped by reason (old rule, new rule), and its reply gives only the count
- [ ] The text says that a failure the builder can't explain is its own defect to fix, never handed over as an expected one
- [ ] In a workflow with a builder and no test step, the builder fixes the tests it breaks, and the builder and orchestrator texts both say so; the done report names the workflows with that shape
- [ ] When a ticket asks for a failing test first, the test agent's text says to show that its new tests fail on the old code
- [ ] A new just recipe finds and runs the affected tests and prints only counts, failures and a log path; tests cover each of the three sources (imports, changed or removed message or command text, the fixed list)
- [ ] When the recipe can't work out part of the selection, it says so and exits non-zero; a test shows it
- [ ] Replayed on 426's change, the recipe selects both landing-guards-182 files that were missed; it is also tried on containerized-workers p030 and token-saving p118, and the done report names any miss it still doesn't catch
- [ ] This repo's rules and agents name the recipe for the affected tests before the landing, and the full run at the landing is unchanged
- [ ] Existing installs get the updated handoff text through the seed history, the size-cap tests pass without raising a cap, the generated copies are rebuilt and the plugin's patch version is bumped

## Touched surfaces

- plugins/maestro/templates/maestro/SKILL.md (size-capped)
- plugins/maestro/agents/backend.md, frontend.md, mobile.md, infra.md, test.md
- apps/maestro/src/core/handoff-seeds.ts (builder-to-test payload and seed history)
- scripts/ (new affected-tests script; this task owns it)
- justfile, .claude/rules/use-just-commands.md
- .claude/agents/test.md, .claude/skills/maestro-review-checklist and other project skills that describe the affected tests
- apps/maestro/test/core/reply-facts-433.test.ts (contains the dropped wording), handoff seed, wording and size-cap tests, new tests for the script
- plugins/maestro/scripts/lib/*.cjs, .claude/scripts mirrors, .claude/skills/maestro/SKILL.md, .claude/maestro.json handoffs (generated)
- plugins/maestro/.claude-plugin/plugin.json (version, patch; whoever merges bumps)
- 437 stopped without a merge (2026-12-29), so this task waits for nothing; a replacement for 437 is ordered after this one

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-29T17:29:18.694Z)

Question:

> # 438: host refresh of the generated runtime copies needed before @reviewer
>
> Blocked: the @reviewer step. 6 known failing tests block it (never approve a red suite).
> - parity.test.ts ×3
> - orchestrator-template-commands
> - refresh-runtime-script
> - reply-facts-433 on the .claude/skills/maestro/SKILL.md copy
>
> Cause: the .claude copies are generated from plugins/maestro, and the change updated plugins/maestro. The container must not run `pnpm refresh:runtime`.
>
> Needed, run on the HOST in the task worktree:
> `! cd /Users/samuel-d/Documents/gits/maestro-task-438 && pnpm refresh:runtime`
>
> Then I rerun `just affected-tests` here and dispatch @reviewer.
>
> Options:
> 1. Host runs the refresh now (my pick).
> 2. Review now and defer the refresh to the landing. Not allowed while the suite is red, so not taken unless told.
>
> Unanswered: I wait. No @reviewer dispatch.

Answer:

> Option 1, done: the user ran refresh:runtime on the host in your worktree. The .claude/scripts copies match plugins/maestro/scripts (cmp), and the .claude/skills/maestro/SKILL.md copy no longer has the dropped wording. Next: rerun the six named tests and just affected-tests. All green: dispatch @reviewer. Anything still red: report it, no @reviewer dispatch. The refresh also changed .claude/agent-forks.json, .claude/maestro.json and the .claude/handoffs copies: keep only changes that belong to 438 or the refresh, and say which in the commit request.
