# Manager review brief: task 325 (round 1)

## Goal
Close p051. On today's code the approval guard reads a trailing whole-component `**` (`dir/**`, bare `**`, `{a,b}/**`) only one level deep. A shell with globstar on recurses, so a script two or more folders down can run unread.

## Deviations
- Reproduction found, so this takes the ticket's fix branch, not the accepted-limits row. The reproduction is `cat dir/** | bash` with `dir/a/b/run.sh` refusable. It is allowed today, both with globstar on in the line (`bash -O globstar -c '…'`, `shopt -s globstar; …`) and with it on only through .bashrc. The same holds for bare `**` and `{dir,other}/**`. As the ticket predicted, `bash dir/**` alone is not the bypass.
- In the judged case the refusal is `command` but does not name the deep file: text fed to a shell through `cat` never names its file (already true for `cat f | bash`). The ticket's "refused, naming it" is met by the refusal itself; the word is named when it is unread.

## Decisions
- `shellExpand` adds one more expansion by real bash with globstar on (`bash --norc --noprofile -c 'shopt -s globstar || exit 3; …'`), only for patterns with a trailing whole-component `**`. Every file it finds is judged within the existing 64-word cap. It never reads `shopt`/`-O` from the call text and has no glob engine of its own (guard-design).
- A bash without globstar (macOS /bin/bash 3.2) or a missing bash makes the word unread (fail closed), like 322's no-zsh rule.
- Unchanged: words without `**`, `**/name`, `a**b`, the more-than-64 rule, and 322's rule and tests.

## Touches
- apps/maestro/src/core/approval-guard.ts (`shellExpand`)
- apps/maestro/test/core/approval-guard-325-trailing-globstar.test.ts (new, zsh-independent through the `setExpanderPaths` seam)
- plugins/maestro/scripts/lib/maestro-epic.cjs (regenerated)
- plugins/maestro/.claude-plugin/plugin.json 0.16.99 → 0.16.100
- To come (scribe): guard-design skill. Close the "Open, not fixed (322)" paragraph and add the row.

## Sibling impact
- 324 overlaps on plugin.json and the libs: whichever merges second brings in main, rebuilds the libs and re-bumps the patch (as the ticket says).
- On macOS hosts with only bash 3.2, a trailing `**` word is now refused as unread wherever a script reached through it would be judged (a false refusal, accepted, fail closed).

## Questions
- None blocking. Is the macOS bash 3.2 fail-closed refusal acceptable, or should a Homebrew bash be preferred when present? (As built: whatever `bash` resolves to.)

## Proposed commit (commit stop)

Base a7e18d8bd623a122b18fa79ff5c7d9d4583b8b89. Files: .claude/maestro.json, .claude/scripts/lib/maestro-epic.cjs, .claude/skills/guard-design/SKILL.md, apps/maestro/src/core/approval-guard.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-epic.cjs, scribe-output/guard-design.ast.json, apps/maestro/test/core/approval-guard-325-trailing-globstar.test.ts.

```
fix(approval-guard): judge a trailing whole-component ** as globstar would (325)

A word ending in a whole-component `**` (dir/**, **, {a,b}/**, or a brace
word that expands to one) is now expanded once more by the real bash with
globstar on, so a script two or more folders down is judged. A bash without
globstar (macOS 3.2) or no bash leaves the word unread (fail closed).
Reproduction: `cat dir/** | bash` with a dirty dir/a/b/run.sh was allowed.

Regenerates the plugin libs and mirrors, bumps maestro to 0.16.100, and
records the closed gap and accepted limits in the guard-design skill.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
