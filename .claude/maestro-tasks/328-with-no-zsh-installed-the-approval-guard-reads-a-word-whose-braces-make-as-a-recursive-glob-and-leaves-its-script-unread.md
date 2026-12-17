# With no zsh installed, the approval guard reads a word whose braces make ** as a recursive glob and leaves its script unread

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 322's rule leaves a recursive glob unread when zsh is missing, because plain bash reads `**` as `*` (one level). It tests each pattern as written, so a word whose braces produce `**` (`bash {*,}*/run.sh`, `d/{*,}*/x`) escapes it: bash expands it one level and the guard judges only the files at that level. Docker workers have no zsh, so this epic's own workers are exposed (post-mortem p058, found by task 325).

Apply the recursive test also to the words the real bash makes from each pattern holding `{` and `*` (task 325's brace expansion: bash with `set -f`, already used by its trailing-globstar check). Compute those brace-made words once per judgement and reuse them for both the trailing-globstar test (325) and the recursive test: no second bash brace run, and a correct expansion-cache key. When the brace run fails (an error status, a timeout, an unclear result), every braced pattern counts as recursive (fail closed), but only on the zsh-missing path; with zsh present nothing changes, since zsh expands every depth. Words without braces behave exactly as before. The guard keeps no glob or brace engine of its own.

This is a code change in the approval guard with new zsh-independent tests, a rebuild of the generated plugin libs, a patch version bump of the maestro plugin, a host refresh of the runtime mirrors handed to the user, and a note in the developer guard-design skill recording the closed gap.

Tests make only the brace run fail, or count brace runs, with a small wrapper script set as bash through the guard's existing test seam (setExpanderPaths): it runs the real bash, except that it fails (or logs) when its `-c` argument starts with `set -f`.

## Acceptance criteria

- [ ] With zsh missing (setExpanderPaths pointing zsh at a missing path), `bash {*,}*/run.sh` and `cat d/{*,}*/x | bash` leave the script unread, and the reason names the recursive glob and the missing zsh.
- [ ] With zsh missing, bash working for ordinary expansion, and only the brace run failing (a wrapper set as bash through setExpanderPaths that exits non-zero when its `-c` argument starts with `set -f` and otherwise runs the real bash), a braced pattern with `*` is unread and the reason names the recursive glob.
- [ ] With zsh present, the same words behave as after task 325 (no new refusal); with zsh missing, a braced word that makes no `**` (such as `{a,b}*/run.sh`) is judged as before.
- [ ] The same kind of wrapper logs each run whose `-c` argument starts with `set -f`: a word that both the trailing-globstar and the recursive checks look at causes exactly one brace run per judgement.
- [ ] The existing 316, 322 and 325 approval-guard tests stay green; every new test is zsh-independent (through setExpanderPaths), so a Docker worker and a host give the same result.
- [ ] plugins/maestro/.claude-plugin/plugin.json is patch-bumped above main's version at the merge; the plugin libs are rebuilt; the worker hands the user `! pnpm refresh:runtime` once; the parity test is green. The full verification is the one run at the landing.

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts (shellExpand, globstarReach)
- apps/maestro/test/core/approval-guard-*.test.ts
- .claude/skills/guard-design/SKILL.md
- plugins/maestro/scripts/lib/*.cjs (generated) and their .claude/scripts mirrors
- .claude/maestro.json (runtimeVersion, from the host refresh)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 326 (also approval-guard.ts, libs, mirrors, plugin.json): whichever of the two merges second brings main in, rebuilds the libs, re-bumps the patch and runs the parity test

## Blocked by

- `325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md`
