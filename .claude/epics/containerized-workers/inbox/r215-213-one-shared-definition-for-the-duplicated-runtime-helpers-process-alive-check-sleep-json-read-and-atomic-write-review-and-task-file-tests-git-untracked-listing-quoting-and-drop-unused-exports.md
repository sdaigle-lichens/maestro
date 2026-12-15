# Report r215: 213-one-shared-definition-for-the-duplicated-runtime-helpers-process-alive-check-sleep-json-read-and-atomic-write-review-and-task-file-tests-git-untracked-listing-quoting-and-drop-unused-exports.md

- Task: 213-one-shared-definition-for-the-duplicated-runtime-helpers-process-alive-check-sleep-json-read-and-atomic-write-review-and-task-file-tests-git-untracked-listing-quoting-and-drop-unused-exports.md
- Written: 2026-12-15T12:58:21.371Z
- From session: containerized-workers-213

# Done report: task 213

Commit `6ada784a` on `task-213`. Full verification left to the landing.

## What was run

- On the committed files: typecheck and Prettier pass; parity, runtime-helpers and approval-guard-213 tests, 215 passed, 0 failed.
- Before the last documentation edits: affected set, 100 files, 2237 passed, 0 failed; reviewer SUCCESS, 54 files, 1452 passed, ESLint clean.
- Guard comparison with the base commit: 0 denies lost over 453,912 commands (backend) and 78,608 general-check commands (reviewer). The reviewer did not run the landing check side by side.

## Behaviour changes

- The general approval check also judges what a shell reads from stdin (user decision; adds denies only).
- A worker lock owned by pid 1 counts as dead.
- Session titles work under a `~`-prefixed `CLAUDE_CONFIG_DIR`.

## For the merge turn

- This commit carries plugin 0.16.82 and main is at 0.16.83: after merging main, the version goes above main's and the libs are rebuilt.
- The user must then run `! pnpm --dir /home/superadmin/gits/maestro-task-213 refresh:runtime`.
- The branch changes files the host runs (`.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json`).

## Post-mortem

Items p004, p005, p006 and p007 are recorded, unreviewed.

## Not fixed here: guard gaps older than 213

- `bash -o pipefail <file>` (and `-eo`): the script file is never read. First priority.
- `| bash /dev/stdin`, `| bash $OPTS`, an unquoted `echo ... | bash`, `bash < file` judged by name only, zsh reading a pipe before a here-string.
- Separate cleanup: the hand-written temp-file write in `plugins/maestro/scripts/maestro-validate-tasks.js`.

A follow-up task is to be proposed to the user.
