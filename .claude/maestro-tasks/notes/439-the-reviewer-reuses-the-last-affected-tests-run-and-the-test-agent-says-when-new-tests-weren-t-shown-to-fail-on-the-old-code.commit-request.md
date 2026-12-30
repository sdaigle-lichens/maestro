# Commit request: 439 (round 2, replaces r402)

Task 439, branch task-439, base edb39e41 (uncommitted work). Commit stop.

## Round 2: manager direction applied
The note said the tree id left out untracked files. Fixed: the rule and checklist item 5 now name the tree as the commit plus the `git write-tree` id of a copied index after `git add -A`, which covers untracked files. The wording test pins it: 5 of 13 tests fail on the old text, 13 pass now. @reviewer re-checked only this change: success. @scribe: no doc edits needed.

## Commit message
```
docs(maestro): reviewer reuses the last affected-tests run; test agent names unproven new tests (439)

- use-just-commands rule and review checklist item 5: a complete, passing
  affected-tests run on the tree under review counts, whoever ran it, and is
  not repeated; a failed, INCOMPLETE or older run never counts; the tree is
  named by the commit plus a git write-tree id that covers untracked files
- test agent (plugin and project copy): new tests not shown to fail on the old
  code are named in the reply in one line, with count and reason
- wording test affected-run-wording-439.test.ts
- plugin 0.16.186; runtime refresh of maestro.json and agent-forks.json

Task: 439
```

## Files (staged by path)
- .claude/agent-forks.json
- .claude/agents/test.md
- .claude/maestro.json
- .claude/rules/use-just-commands.md
- .claude/skills/maestro-review-checklist/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/agents/test.md
- apps/maestro/test/core/affected-run-wording-439.test.ts
Not staged: the worker's notes files (review brief, question).

## What ran on this tree
- `just affected-tests` on the final tree (git write-tree ca31765e, untracked test file included; I rechecked the id after @scribe and it is unchanged): exit 0, 13 files, 560 passed, 0 failed (log /tmp/affected-tests-Xb8aTd/affected-tests.log). The size-cap and parity tests are in that selection.
- `just typecheck`, `just lint`, `just check`: passed.
- Full verification left to the landing (the `tested` run in the merge turn).

## Reviewer
In both rounds, @reviewer cited the affected-tests run (8dfdbd42, then ca31765e) and did not repeat it or run the full suite.

## Needs the user
This commit changes agents, skills and rules (.claude/agents/test.md, .claude/skills/maestro-review-checklist/SKILL.md, .claude/rules/use-just-commands.md, plugins/maestro/agents/test.md). Under manager approval, these always need the user's recorded answer.
