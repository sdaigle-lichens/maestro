# Report r231: 316-the-approval-guard-reads-the-script-a-shell-actually-runs-however-that-script-is-handed-to-it-and-the-task-validator-writes-its-tracker-atomically.md

- Task: 316-the-approval-guard-reads-the-script-a-shell-actually-runs-however-that-script-is-handed-to-it-and-the-task-validator-writes-its-tracker-atomically.md
- Written: 2026-12-15T21:34:24.401Z
- From session: containerized-workers-316

Task 316 done (not merged). Commit ce4d53e8 on task-316, based on ece8b53a.

## Outcome
- The approval guard now judges the script a shell actually runs: option bundles before the script, stdin (`/dev/stdin`, `-s`), options held in a variable, unquoted echo piped into a shell, `bash < file` (judged by the file's contents), the zsh pipe before a here-string, startup files (BASH_ENV/ENV/ZDOTDIR, --rcfile/--init-file), and built -c/eval text.
- Script words are expanded by a real shell: /bin/bash --norc --noprofile or /bin/zsh -f, argv only, minimal env, 2 s timeout, at most 64 words.
- What the guard cannot read is refused, and each refusal names a workaround the agent can follow without the user.
- maestro-validate-tasks.js writes its tracker through writeAtomic.
- Plugin bumped one patch to 0.16.90; libs regenerated, mirrors refreshed, guard-design skill updated to v2.9.
- Two pre-existing tests were edited with the user's approval, recorded in the ticket: isolation.test.ts and qa-probes-187-round3.test.ts.

## Checks run on this code (pre-commit tree = ce4d53e8)
- 316 test set (10 files): 522 passed, 4 expected fail, 5 skipped.
- Affected set (79 files): 2751 passed, 13 expected fail, 5 skipped.
- Parity: 44/44.
- Typecheck, lint, Prettier: green.
- @reviewer: SUCCESS.
- Full verification left to the landing (merge turn `tested` run).
- Environment-only failures, not 316's:
  - Docker tests (worker-runtime-cli, worker-herdr-relay-217, resume-launcher-pane-238);
  - sandbox-only tests (epic-doorbell-246-qa needs `ps`; run-script maestro-sandbox-allow).

## Merge-turn notes
- 317 also took plugin 0.16.90. At the merge turn this branch will:
  1. merge main;
  2. rebuild libs and mirrors (user runs `pnpm --dir <worktree> refresh:runtime`);
  3. re-bump the patch;
  4. run parity.
- The branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json), so the merge needs a host-run-change answer.

## Deliberate refusals, each with a workaround
- Create-then-run or pull-then-run on one line.
- A script written on the same line.
- xargs, parallel or find-supplied scripts.
- Unsafe pattern words; more than 64 results; unreadable files.
- On the line itself: `eval "$(ssh-agent -s)"`, `bash -c "echo $USER"`, `bash <<< "$X"`.
- `env -C` before a shell; `spawn("bash", args)`; decoded words.

## Known limits (documented in guard-design)
- Globbed python/ruby scripts; a missing node script; `cd` before the script.
- /etc/zshenv; ssh and docker exec.
- Shell text inside node/python script files; commands built at run time.
- An input-fed script file holding built text.
- The PATH fallback for the expander is untested on this host (reviewer warning).

## Discrepancy
A bare interactive `bash` is allowed when nothing on the line can feed it. The earlier manager note listed it as a deliberate refusal.

## Post-mortem
Items p019, p020, p021, p022 recorded.
