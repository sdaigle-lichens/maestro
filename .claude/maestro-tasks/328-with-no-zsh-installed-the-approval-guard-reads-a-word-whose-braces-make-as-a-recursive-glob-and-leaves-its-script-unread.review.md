# Task 328 — manager review (direction), round 1

## Goal
With zsh missing, a word whose braces make `**` (`bash {*,}*/run.sh`, `cat d/{*,}*/x | bash`) leaves its script unread, and the reason names the recursive glob and the missing zsh.

## Deviations
- The expansion-cache key now includes the home folder: a `~` pattern depends on it, and the old key left it out. The ticket asks for "a correct expansion-cache key", so this is within scope.
- The brace-run timeout path has no test of its own (it would add a 2 s wait to the suite). It shares the refusal path of the error status, which is tested.

## Decisions
- A new `braceWords` helper runs task 325's `set -f` bash once per judgement, only over the braced patterns not seen yet, and only when needed. Its results go in `braceCache`, emptied at the start of each judgement and by `setExpanderPaths`.
- `globstarReach` (trailing globstar) and a new `recursiveReach` (zsh-missing recursive test) share that lookup, so there is one brace run per judgement.
- Brace run fails (error, timeout, unclear output): with zsh missing, every braced pattern holding `*` is refused. With zsh present nothing changes. Words without braces are unchanged. No glob or brace engine of its own.

## Touches
- apps/maestro/src/core/approval-guard.ts (shellExpand, globstarReach, new braceWords / recursiveReach / braceCache)
- apps/maestro/test/core/approval-guard-328-braced-recursive-glob.test.ts (new, 25 tests, zsh-independent through setExpanderPaths, with failing and logging bash wrappers)
- plugins/maestro/scripts/lib/maestro-epic.cjs (rebuilt)
- plugins/maestro/.claude-plugin/plugin.json 0.16.102 → 0.16.103
- Still to come: the guard-design skill note (@scribe); `pnpm refresh:runtime` on the host for the mirrors

## Sibling impact
Task 326 also touches approval-guard.ts, the libs, the mirrors and plugin.json. As the ticket says, whichever merges second brings main in, rebuilds the libs, re-bumps the patch and runs the parity test.

## Questions
None.


## Proposed commit (commit stop)

Base commit: f87612d2c14b945d224351ee977c568670216ed6 (task-328). Files staged by path:
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/skills/guard-design/SKILL.md
- apps/maestro/src/core/approval-guard.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- scribe-output/guard-design.ast.json
- apps/maestro/test/core/approval-guard-328-braced-recursive-glob.test.ts

Message:

```
fix(approval-guard): with no zsh, a word whose braces make ** is judged recursive (task 328)

With zsh missing, plain bash reads ** as one level, so a word whose braces
produce ** (bash {*,}*/run.sh, d/{*,}*/x) escaped task 322's recursive test.
The guard now applies that test to the words bash's braces make, too.

- braceWords/braceCache: one shared set -f bash run per judgement, used by
  both the trailing-globstar (325) and the recursive (322) checks
- a failed brace run makes every braced pattern holding * unread, on the
  zsh-missing path only; nothing changes with zsh present
- the expansion-cache key now includes the home folder
- new zsh-independent tests (approval-guard-328-braced-recursive-glob)
- plugin libs rebuilt and mirrored; maestro plugin 0.16.102 -> 0.16.103
- guard-design skill: bypass row 36 and a "Closed by 328" note

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Verified after the host refresh (f87612d2c14b945d224351ee977c568670216ed6 plus uncommitted work): the type check and lint pass; the parity test plus the approval-guard 316, 322, 325 and 328 tests pass, 12 files, 492 passed, 3 skipped. Full verification left to the landing (the merge turn's `tested` run).
