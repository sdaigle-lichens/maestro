# 381 — manager review brief (round 1)

## Goal
Builders learn the maestro-manager SKILL.md character and word caps before editing it, not at review.

## Deviations
- The optional move of passages from SKILL.md into references/ was not done: there is plenty of headroom (13091 characters, 2211 words). SKILL.md and both fixed bases are unchanged.
- Nothing under plugins/ changed, so there is no plugin version bump.

## Decisions
- Path-scoped rule (not the file-size.md fallback): a fresh subagent that read only SKILL.md was shown the rule and quoted its heading and both test names, none of which were in its prompt. Caveat: the builder's own session saw no reminder on the same read; the cause was not looked into.
- The skill note went into updating-maestro (not maestro-architecture).
- The headroom one-liner reads BASE_SKILL_COMMIT from the test file with a regex. The word base 8bd30a42 is written into the command, as it is in the test.

## Touches
- New: .claude/rules/maestro-manager-size-caps.md (paths: plugins/maestro/skills/maestro-manager/SKILL.md): both caps, their tests, a headroom one-liner, the vitest command
- apps/maestro/test/core/launch-failed-355.test.ts and containerized-merge-wording-189.test.ts: failure messages only (cap, current size, headroom, pointer to the rule)
- .claude/skills/updating-maestro/SKILL.md: a new section on the size caps

## Sibling impact
None on plugins/ or the libs. Parallel 353 is unaffected (no plugin change here).

## Questions
None.


## Commit request (stop: commit, HEAD 1743468b before commit)

Branch task-381. Stage by path only:
- .claude/rules/maestro-manager-size-caps.md (new; a rule change, needs the user's answer)
- .claude/skills/updating-maestro/SKILL.md (a skill change, needs the user's answer)
- scribe-output/updating-maestro.ast.json
- apps/maestro/test/core/launch-failed-355.test.ts
- apps/maestro/test/core/containerized-merge-wording-189.test.ts

Verified: both size tests 19/19 and the typecheck passed on the uncommitted tree (test, reviewer); full verification left to the landing.

Proposed message:
```
docs(rules): path-scoped rule for the maestro-manager SKILL.md size caps (381)

Builders found the two SKILL.md size caps only when the tests failed at
review. A new path-scoped rule (.claude/rules/maestro-manager-size-caps.md)
loads when a session reads the skill file. It names both caps, their tests,
and a headroom one-liner. Both size tests' failure messages now name the cap,
the current size and the headroom. updating-maestro gains a reference section
(stamped 2.34, AST regenerated). SKILL.md, the base commits and plugins/
are unchanged.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Merge-turn commit request (stop: commit, HEAD 60cc4f52)

Merge turn: the branch's current commit is 60cc4f52 (the approved task commit). The merge-turn commit merges the handed default-branch commit f4fd9e0b into task-381, using exactly `git -C /home/superadmin/gits/maestro-task-381 merge f4fd9e0bc22317c4d571eaeb8fba5e1d4c2e3178`, with no rebase. If there is a conflict, it is resolved in the worktree and committed under the same approval. Then `tested --base f4fd9e0b` runs the full suite.


## Merge request (stop: merge, task-381 at 03dcc6b3)

task-381 at 03dcc6b30b90c9dd6df5d423f9aa41a0f0b37b01: the approved task commit 60cc4f52, plus a clean merge of the handed default-branch commit f4fd9e0b (no conflicts).
Verified: `tested --base f4fd9e0b` ran `pnpm verify`, which exited 0 on 03dcc6b3. full verification green on it (log .claude/logs/verify-20261221T162758.log).
Host-run change: .claude/rules/maestro-manager-size-caps.md and .claude/skills/updating-maestro/SKILL.md, so the merge needs the user's recorded answer. Nothing under plugins/ is changed by this task, so there is no version bump.
