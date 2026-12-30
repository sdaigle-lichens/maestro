# The reviewer reuses the last affected-tests run, and the test agent says when new tests weren't shown to fail on the old code

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up to 438, from its reply check; user decision of 2026-12-29. This changes this repo's own rules and agent text, one line of the published test agent, a wording test, generated copies and the plugin version. It changes no guard, no script and no orchestrator template.

**Why.** In 438 the worker reran the affected tests on the final code after a host refresh, and they passed. The reviewer still ran the full suite. This repo's review checklist (item 5) accepts only a run listed in the test agent's handoff payload, and that one was older and had failures; the reviewer's command guard also refuses the recipe. Separately, the test agent's payload said its new tests were not shown to fail on the old code, but its reply did not.

**Part 1, this project only: one run, reused.**
- This repo's just-commands rule, which the main session reads, says: when the code changed after the test agent's affected-tests run, or that run failed or was incomplete, the main session runs the recipe once on the final code before the review, and gives the reviewer the command, the result and the tree it ran on. When the test agent's run is still good, nothing is run again.
- The review checklist says: a complete, passing run on the tree under review counts, whoever ran it (the payload or the dispatch prompt). The reviewer cites it and runs neither those tests nor the full suite again. A failed, incomplete or older run never counts. With no usable run, the reviewer falls back to what it can run, as today.
- The published reviewer already allows citing another agent's run on the same tree, so it needs no change.
- The recipe exists only in this repo: no file shipped with the plugin names it, and the orchestrator template stays as it is.

**Part 2, every project: an unproven test is said in the reply.**
- The published test agent, and this project's own copy of it, say: if new tests were not shown to fail on the old code, the reply says so in one line under not run or failed, with the count and the reason. The detail stays in the payload's existing negative_control field.
- It applies to new tests, not to existing tests adapted to a new rule. It asks for no extra test run; the existing rule for a ticket that asks for a failing test first is unchanged. The line names no command or tool.

Assumed, unverified: that the reviewer will cite the run instead of repeating it, and that the passing run was not in its prompt in 438. The next task run shows it. Letting the reviewer's guard accept the recipe was considered and not chosen: it changes a security file shipped to every user for a command only this repo has.

## Acceptance criteria

- [ ] This repo's just-commands rule and review checklist agree on which affected-tests run counts: complete, passing and on the tree under review, whoever ran it
- [ ] Both texts make clear that a failed, INCOMPLETE or older run never counts, and that a run that still counts is not repeated
- [ ] The published test agent and this project's copy both say that new tests not shown to fail on the old code are named in the reply in one line, with the count and the reason, and that this asks for no extra run; a test checks both files
- [ ] The orchestrator template is unchanged and no file under plugins/ names the affected-tests recipe; a test or a search in the done report shows it
- [ ] The reviewer's command guard and the full run at the landing are unchanged
- [ ] The size-cap tests pass without raising a cap, the generated copies are refreshed and the plugin's patch version is bumped
- [ ] The done report quotes the full dispatch prompt sent to @reviewer, and says whether the reviewer cited the affected-tests run or repeated it

## Touched surfaces

- .claude/rules/use-just-commands.md
- .claude/skills/maestro-review-checklist/SKILL.md (item 5)
- plugins/maestro/agents/test.md
- .claude/agents/test.md (this project's copy)
- apps/maestro/test/core/builder-tests-438.test.ts or a new wording test
- plugins/maestro/.claude-plugin/plugin.json (version, patch; whoever merges bumps)
- generated copies written by the runtime refresh (.claude/maestro.json, .claude/agent-forks.json)
- 437 is on hold and also bumps the plugin version: parallel OK, whoever merges second rebases

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q100 (2026-12-29T18:32:31.689Z)

Question:

> # 439: host runtime refresh before review
>
> Blocked: generated copies (.claude/maestro.json, .claude/agent-forks.json) are not refreshed. `pnpm refresh:runtime` cannot run in this container. You asked for it before the commit request.
>
> Request: run on the host, in the worktree:
> `cd /Users/samuel-d/Documents/gits/maestro-task-439 && pnpm refresh:runtime`
> Expected writes: .claude/maestro.json, .claude/agent-forks.json (plugin 0.16.186, test agent fork hash).
>
> State: @backend done, manager review on-track (m069), @test done (wording test written; affected tests 13 files, 560 passed, 0 failed, on edb39e41 plus uncommitted changes). Next: @reviewer.
>
> My plan once the refresh is done: if it rewrites only generated copies, I rerun `just affected-tests` once on the final tree, give @reviewer the command, the result and the tree id, then continue to @scribe.
> If unanswered: I wait. I won't start @reviewer on a tree the refresh will still change.

Answer:

> The host refresh:runtime ran in this worktree. Your plan is right: check with git status that only generated copies changed, rerun the affected tests once on the final tree, give @reviewer the command, the result and the tree id, then @scribe. If @scribe changes a file those tests cover, that run no longer counts. The commit request file goes in .claude/maestro-tasks/notes/ of the main checkout.
