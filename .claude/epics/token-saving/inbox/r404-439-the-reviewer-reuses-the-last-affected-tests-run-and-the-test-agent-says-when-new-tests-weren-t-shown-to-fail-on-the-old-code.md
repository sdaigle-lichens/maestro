# Report r404: 439-the-reviewer-reuses-the-last-affected-tests-run-and-the-test-agent-says-when-new-tests-weren-t-shown-to-fail-on-the-old-code.md

- Task: 439-the-reviewer-reuses-the-last-affected-tests-run-and-the-test-agent-says-when-new-tests-weren-t-shown-to-fail-on-the-old-code.md
- Written: 2026-12-29T18:53:40.958Z
- From session: token-saving-439

Outcome: done
Task: 439-the-reviewer-reuses-the-last-affected-tests-run-and-the-test-agent-says-when-new-tests-weren-t-shown-to-fail-on-the-old-code.md
Commit: a22e7128e3f3c7bf653e9feb52c344715ac02b70 on task-439 (base edb39e41). Commit tree ca31765e = the reviewed and tested tree.
Ran on it: `just affected-tests` on tree ca31765e (write-tree, untracked test file included): exit 0, 13 files, 560 passed, 0 failed, log /tmp/affected-tests-Xb8aTd/affected-tests.log (size-cap and parity tests included, no cap raised). `just typecheck`, `just lint`, `just check`: passed.
full verification left to the landing

## Acceptance criteria
- Rule and checklist item 5 agree: a complete, passing run on the tree under review counts, whoever ran it; failed, INCOMPLETE or older never counts; a run that still counts is not repeated; tree = commit plus write-tree id covering untracked files (round 2, manager direction).
- Both test agents: new tests not shown to fail on the old code are named in the reply in one line, with count and reason, no extra run. Checked by apps/maestro/test/core/affected-run-wording-439.test.ts (both files).
- Orchestrator template unchanged and no file under plugins/ names `affected-tests`: checked by the same wording test.
- Reviewer command guard unchanged; landing full run unchanged (no script, guard or template touched).
- Size caps pass without a raised cap; generated copies refreshed on the host (q100); plugin 0.16.186.
- Reviewer: cited the affected-tests run in both rounds (8dfdbd42, then ca31765e); repeated neither those tests nor the full suite. Caveat: both prompts named the run and told the reviewer to cite it, so this shows it follows the checklist when handed the run, not that it finds one unprompted.

## Full dispatch prompt to @reviewer, round 1 (Task, maestro:reviewer)
```
Work only in /Users/samuel-d/Documents/gits/maestro-task-439 (branch task-439); use it as your working directory with absolute paths under it. Never edit the main checkout /Users/samuel-d/Documents/gits/maestro.

Task file (the spec): /Users/samuel-d/Documents/gits/maestro/.claude/maestro-tasks/439-the-reviewer-reuses-the-last-affected-tests-run-and-the-test-agent-says-when-new-tests-weren-t-shown-to-fail-on-the-old-code.md
Review the uncommitted diff over edb39e41 (MAESTRO_WORKER_BASE): .claude/rules/use-just-commands.md, .claude/skills/maestro-review-checklist/SKILL.md (item 5), plugins/maestro/agents/test.md, .claude/agents/test.md, plugins/maestro/.claude-plugin/plugin.json (0.16.186), apps/maestro/test/core/affected-run-wording-439.test.ts (new, untracked), and the host-refreshed generated copies .claude/maestro.json and .claude/agent-forks.json.

Affected-tests run on the tree under review (run by the main session after the host refresh, on the final code):
- command: `just affected-tests`
- result: exit 0; 13 files (changed 1, imports 1, text 8, fixed 6) from 10 changed files against edb39e415817; 560 passed, 0 failed, 0 skipped; log /tmp/affected-tests-lovr5i/affected-tests.log
- tree: edb39e41 plus the working tree, untracked test file included: `git write-tree` 8dfdbd42a7b048cfafb3544ad914d681c6e7a908 (temporary index, excluding .claude/maestro-tasks/). Check it with the same command if needed.
This run is complete, passing and on the tree under review, so under checklist item 5 it counts: cite it and run neither those tests nor the full suite again. The test agent's payload run (stash 1cae7135) is older: it is from before the refresh and leaves out the untracked test file. The full suite is left to the landing.

Manager direction (m069, on-track): the run is identified by its tree, not by a commit alone; with no usable run, the reviewer falls back to what it can run.
Known: 4 of the 13 new tests pass on the base commit by design (they check that something stays unchanged); this is recorded in the payload's negative_control. The two test agent copies differ in punctuation in an existing sentence that this task did not touch.
Open doubt: whether you cite this run or repeat it is itself recorded in the done report: say which you did.
```

## Full dispatch prompt to @reviewer, round 2 (SendMessage resume, manager direction)
```
Re-review round 2, on manager direction. Work only in /Users/samuel-d/Documents/gits/maestro-task-439; never edit the main checkout.
Read this first: /Users/samuel-d/Documents/gits/maestro/.claude/channels/task-439/reviewer/test.2.md
Write your payload to the file for the route you take: scribe/reviewer.1.md, refactor/reviewer.2.md, test/reviewer.2.md or backend/reviewer.2.md, under /Users/samuel-d/Documents/gits/maestro/.claude/channels/task-439/.

Check only this change: .claude/rules/use-just-commands.md and .claude/skills/maestro-review-checklist/SKILL.md item 5 now name the reviewed tree as the commit plus the `git write-tree` id of a copied index after `git add -A`, replacing `git stash create` (your round-1 doubt; the manager ruled it misses acceptance criterion 1). The pin in apps/maestro/test/core/affected-run-wording-439.test.ts is updated: 5 of 13 tests fail on the old text, 13 pass now. Confirm that both texts still agree and stay within the size caps, and that nothing under plugins/ changed in this round.

Affected-tests run on the tree under review (run by @test on the final code):
- command: `just affected-tests`
- result: exit 0; 13 files; 560 passed, 0 failed; log /tmp/affected-tests-Xb8aTd/affected-tests.log
- tree: HEAD edb39e41; `git write-tree` id ca31765e29bb3fafb9e548b785e952e293a494e5 (temporary index, `git add -A -- . ':!.claude/maestro-tasks'`, untracked test file included)
It is complete, passing and on the tree under review: cite it and run neither those tests nor the full suite again (the full suite is left to the landing). Say in your reply whether you cited it or repeated it.
```

## Findings
- The test agent's payload run (stash 1cae7135) left out the untracked test file and came before the host refresh, so the main session reran once after the refresh (8dfdbd42). Round 2's run was by @test (ca31765e).
- 4 of 13 new tests pass on base by design (they check that something stays unchanged); @test named them in its reply.
- The two test agent copies differ in punctuation in one existing sentence (not touched).
- The commit printed "Unable to create .../.git/packed-refs.lock: Read-only file system" (container); the commit and the task-439 ref are in place (a22e7128).

## Post-mortem
p173: the first tree-id wording (git stash create) missed untracked files; cost a second round and a second approval request.

## Merge turn
Requesting the merge turn for task-439 at a22e7128. Version rule: plugins/maestro changes bump plugin.json patch (0.16.186 on this branch; 437 also bumps, so whoever merges second takes the next patch from the default branch). This commit changes .claude/agents, .claude/skills, .claude/rules and .claude/maestro.json (host-run files): the merge needs the user's recorded answer for that commit.
