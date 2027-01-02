# Confined reviewer commands

The commands a channel-only reviewer can run through `tools.Bash` in a REPL snippet, and the forms refused.
Source: `apps/maestro/src/core/repl-code.ts` (tables `TOOLS`, `JUST`, `GIT`, `READ`; `sedFits`,
`packageRunFits`, `commandFits`, `shellSegments`, `KEYWORDS`, `confinedReplRefusal`). Pinned by
`apps/maestro/test/core/channel-only-repl-223-round5.test.ts`, `channel-only-repl-223-round7-sweep.test.ts`.

## Admitted

| Group | Forms |
| --- | --- |
| git (read-only) | `status`, `diff` (with a revision and `-- <path>`), `log`, `show` (`show HEAD:path`), `rev-parse`, `branch`, `ls-files`, `ls-tree`, `cat-file`, `blame`, `grep`, `rev-list`, `merge-base`, `stash list`/`show`, `worktree list`, `remote` |
| read | `cat`, `head`, `tail`, `ls`, `wc`, `grep`, `egrep`, `fgrep`, `rg`, `sort`, `uniq`, `find`, `echo`, `diff`, `stat`, `file`, `which`, `cut`, `nl`, `basename`, `dirname`, `realpath`, `uname`, `date`, `du`, `df` |
| sed | `sed -n <range>p` only |
| just | `test`, `lint`, `typecheck`, `check`, `verify`; flags `--list`, `--dry-run`, `--justfile`, `--working-directory` |
| just affected-tests (`457`) | `just affected-tests`, `just affected-tests --list`, `just affected-tests --base <one plain revision>`, alone in its command: no chaining, pipe or redirection, a pipe to `tail` and `2>&1` included (`affectedTestsFits`, `affectedTestsAlone`). Like test and verify, the name is a convention: in another project it runs that project's own recipe |
| package runners | `pnpm`/`npm`/`yarn` with `--filter`, `--dir`/`-C`, a `run` of test, lint, check, typecheck or verify, or `exec` of an allowed tool |
| tools | `vitest`, `eslint`, `prettier`, `tsc`, `turbo` |
| shell | `/dev/null` and `2>&1`-style redirects; `;`, `|`, `&` and newline split segments |

## Refused

- `cd dir && cmd` (`cd` has no template).
- `just lint-file`, `just format-file` (only the recipes above).
- `just affected-tests` with `--range`, a range (`a..b`, `rev^!`), `--base=<rev>`, `--list` and `--base` together, a justfile or folder option, a second recipe, or any chaining, pipe or redirection, even with an allowed command; the same name through `pnpm`, `npm`, `yarn` or `turbo`.
- `git diff --output`, any write-capable git form.
- `sed -i`, `sed` with anything but `-n <range>p`.
- `find -exec`, `node`, `pnpm refresh:runtime`.
- `git write-tree` with a temporary index, and `sha256sum` (`450`): cite the tree ID you were given, and say it was not recomputed.
- Unquoted `\`, `$`, backtick, `(`, `)`, `{`, `}`, `<`, `>`, and `#` at a word start. Single-quote a regex or a `$` pattern.
- Double quotes containing `\`, `$` or a backtick.

## Snippet rules

- Only declared globals are usable: `var` and `globalThis` are refused; use `const`/`let`.
- A regex literal is admitted only after `(,=:[{!&|?;*%<>^~`, at the start, or after an identifier or keyword. After `)` or other punctuation it is refused: put the pattern in a `const` first.
- `tools.Bash` is the only shell route; a refused command is not retried through another tool.
- One inline `tools.Bash({ command: "<literal>" })` per call (`bashRefusal`, repl-code.ts ~719, ~941): a helper or wrapper that builds the call is refused, and so is any value that is not a literal. Keys beyond `command`, `description`, `timeout` are refused.
- `$` is an undeclared global, so it is refused. `tools.Skill` (and a bare `Skill`) is refused; the confined reviewer reads each skill's `SKILL.md` with Read instead (`isSkillToolRefusal`).
