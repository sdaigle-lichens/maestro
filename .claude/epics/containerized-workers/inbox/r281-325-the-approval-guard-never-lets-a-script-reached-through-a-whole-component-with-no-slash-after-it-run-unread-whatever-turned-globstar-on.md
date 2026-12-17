# Report r281: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md

- Task: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md
- Written: 2026-12-17T15:51:53.697Z
- From session: containerized-workers-325

Done report: task 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md

Outcome: done, committed on task-325 as 9d5afb032f2a3f7d98cf64b6dafe86e884388284 (9d5afb03). Not merged; waiting for my merge turn (after 327).

Reproduction (on base a7e18d8b, before the fix): `cat dir/** | bash` with a refusable script at dir/a/b/run.sh was ALLOWED (verdict null) when globstar was on, set by the call (`bash -O globstar -c 'cat dir/** | bash'`, `shopt -s globstar; cat dir/** | bash`) or outside it (.bashrc, shell snapshot). The same held for bare `**` and `{dir,other}/**`. Plain bash and zsh -f read a trailing `**` as `*`, so the guard saw only dir/a. `bash dir/**` alone is not the bypass (it runs the folder). The new test file failed 11 to 13 cases on the old code.

Fix (apps/maestro/src/core/approval-guard.ts, shellExpand): a pattern with a trailing whole-component `**` is expanded once more by the real bash with globstar on (`--norc --noprofile`, patterns as arguments only), and every file it reaches is judged within the 64-word cap. Brace words that produce `**` (`d/{*,}*`, a round-1 reviewer FAIL) are caught by having bash expand the braces with set -f first. If bash has no globstar (exit 4) or is missing, the word is unread (fail closed); exit 3 (eval failure) gives a generic unread reason. Nothing is read from shopt or -O in the call text, and there is no glob or brace engine of its own. Unchanged: words without `**`, `**/name`, `a**b`, more than 64 words, and task 322's rule and tests.

Run on this commit's tree (uncommitted, identical content):
- approval-guard*.test.ts, 25 files: 1012 passed, 3 skipped
- the 325 and 322 test files: 63/63
- just typecheck, pnpm --filter maestro check, and lint: green
- parity.test.ts after the user's host refresh: 44/44
- the user's macOS host run of approval-guard-325-trailing-globstar.test.ts (real zsh, bash 3.2): 50/50 passed
Full verification left to the landing (the tested run in my merge turn).

Libs rebuilt with just plugin-libs; .claude/scripts mirror and maestro.json runtimeVersion from the user's refresh; plugin.json 0.16.99 -> 0.16.100. Version rule for the merge turn: every change under plugins/maestro/ patch-bumps plugin.json. Main now has 324 merged, so at my merge I re-bump the patch above main's version and rebuild the libs (the parity test, then a refresh by the user).

Docs: guard-design skill v2.15. The "Open, not fixed (322)" paragraph is closed, row 35 added, and accepted limits added for: the false refusal on a bash-3.2-only macOS host (your m074 direction, no Homebrew bash by name); a deep script judged through `cat | bash` is refused without naming the file; with no bash, a pattern with `{` and `*` is unread.

Findings and suggested ticket: task 322's RECURSIVE no-zsh rule has the same brace gap (`bash {*,}*/run.sh` with no zsh is not refused as recursive). Left unchanged per 325's criteria; it needs its own ticket.

Post-mortem items: p057 (the round-1 trigger read the word as written; a brace bypass was caught by the reviewer), p058 (the 322 brace gap above, high).
