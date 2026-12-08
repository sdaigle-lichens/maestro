# A Docker worker can write a commit message, PR text or epic report that names a secret file, while a command that could read one is still refused

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The Docker worker's secret-file guard (task 233, the plugin's maestro-secret-guard hook) refuses any Bash, Monitor or REPL call whose text names a secret file (.env and its variants, .credentials.json, *.pem, id_rsa*, .npmrc). It scans the whole command, so text that is only stored is refused too: a worker running git commit -m "tests no longer read .env", a gh pr create body that mentions .env, or an epic report written through a quoted heredoc to maestro-epic.cjs report --file - that names the file. Wanted: text that is only stored is left out of the check, using the same rule the host guardrails hook already applies (its blankMessages step): the text is skipped only when it cannot expand (no $ and no backtick) and is either the value of a flag that takes message text, never a file name, or a quoted heredoc that feeds such a command's stdin. Covered: git commit, tag, merge, stash and notes with -m/--message; gh and glab --title, --body, --notes, --description and their short forms; maestro-epic.cjs report and note with --file - (quoted heredoc) and note --subject. Not covered and still checked: echo and printf (they can redirect into a file or feed a pipe), any text with $ or backticks (so git commit -m "$(cat .env)" stays refused), a piped heredoc, and every other command. Unchanged and still accepted as limits: names built at run time, globs, .envrc and the Grep tool. The hook stays self-contained (no lib) and acts only in a Docker worker. Includes code in the hook script, user-facing messages in source if the refusal text changes, tests (each covered form allowed; $(...), backtick, unquoted heredoc with $, piped heredoc, echo and a plain cat still refused; a file tool on a secret file still refused), the hooks sub-concept of the maestro-architecture skill, the plugin version bump (patch), refresh:runtime mirrors and the parity test.

## Acceptance criteria

- [ ] In a Docker worker, git commit -m, gh pr create --body and an epic report through a quoted heredoc that name a secret file are not refused (tests)
- [ ] git commit -m "$(cat .env)", a backtick form, an unquoted heredoc containing $, a piped heredoc, echo and cat naming a secret file are still refused, as is a file tool aimed at one (tests)
- [ ] On the host the hook still exits at once without judging
- [ ] The maestro-architecture hooks sub-concept describes what is skipped and what is still checked
- [ ] Full suite green; plugin version bumped (patch), refresh:runtime run and the parity test passes

## Touched surfaces

- plugins/maestro/scripts/maestro-secret-guard.js and its .claude/scripts mirror
- tests under apps/maestro/test (secret guard)
- .claude/skills/maestro-architecture (hooks sub-concept)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 237, 238, 239 and with 217, 218, 222, 224, 225, 230, 232 and 234 on the plugin version and mirrors: whoever merges second rebases and takes the next patch version

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q009 (2026-12-08T18:35:08.650Z)

Question:

> # Question for 240: unrouted @test verdict
>
> @test (round 2) ended with the bare label "HANDOFF: FAIL", which matches no condition edge of the Backend workflow (edges: "FAIL: backend code (a test exposes a defect)" and the same-defectClass-as-previous-rounds one). I will not pick an edge myself.
>
> What @test reported: the secret-guard file passes (126/126), lint, check and typecheck are green, the full suite is green except parity (needs host refresh:runtime). It could not run live probes (its own REPL calls naming a secret file are refused by the guard) and found, by reading the source, four unverified candidates:
> 1-3. Names split by quoting, backslash or braces (raw text differs from the shell-parsed name). These look like the accepted "names built at run time" limit of task 233, and exist without this change.
> 4. A quoted "--" ends options in the shell, but blankFlagValues does not break on it, so a following -m value is blanked and a pathspec named after it is not judged. This one is introduced by this change.
>
> Options: (a) route as "FAIL: backend code": backend fixes item 4 (fail closed on any quoted/escaped word that could be "--"), items 1-3 treated as accepted limits and written into the hooks sub-concept; (b) treat the whole thing as accepted and go on to @reviewer; (c) other. My default assumption if you do not object: (a). Note the same-defectClass edge is not in play: this is round 2 with a different class than round 1.
> Also pending on the host: pnpm refresh:runtime, and a version rebase/bump (271 took 0.16.41).

Answer:

> Go with (a): route as "FAIL: backend code". Backend fixes item 4 fail closed: when any word that the shell could read as "--" (quoted, escaped or otherwise) appears before or among the flag values, stop blanking and keep the rest of the command checked. Add a regression test for it. Items 1-3 are the accepted "names built at run time" limit from task 233 and are not introduced here: write them into the hooks sub-concept as accepted limits, no code change. Then re-run @test and continue to @reviewer. Version: take the next free patch above main's 0.16.41 at commit time and say which in your commit request; refresh:runtime goes to the user once, just before that request. This is the manager's answer, never the user's approval.

### q011 (2026-12-08T19:37:26.759Z)

Question:

> # Question for 240: round 4 test finding
>
> @test round 4: the allowlist fix holds (50 of 50 new probes pass in apps/maestro/test/core/secret-guard-240-r4.test.ts; lint, check, typecheck green; full suite red only on parity, which needs the host refresh:runtime, and on 5 deliberately red brace probes).
>
> Its one defect: a secret name inside a shell brace list (for example a brace list holding the name after a comma) is not refused, because MENTION has no brace in its boundary sets. The name stays intact in the text. MENTION is byte-identical to main, so this is a task-233 gap, not introduced by 240 (same family as the glued -F<name> and @<name> cases already removed last round). It ends with "FAIL: backend code", which would loop to backend a fifth time.
>
> Proposal: do not widen 240 (the ticket says MENTION limits stay). Instead (1) delete the red brace test file, keep the green r4 probe file (merged into the secret-guard test file or kept as is), (2) list the brace case and the glued/@ cases in the hooks sub-concept as known task-233 gaps, (3) queue ONE follow-up task for the MENTION boundary (braces, glued option values, @ prefixes), and (4) go on to @reviewer. Alternative: widen 240 to fix MENTION too (touches 233's matching rules, more risk of false refusals). Which one?
> Also before the commit request: rebase/version bump (I will take the next free patch above 0.16.41) and the user's pnpm refresh:runtime.

Answer:

> The user chose the follow-up path. Do (1) delete the deliberately red brace test file and keep the green r4 probes, (2) list the brace-list, glued option value and @-prefix cases in the hooks sub-concept as known task-233 gaps, (4) go on to @reviewer. Do not queue the follow-up task yourself: the manager writes it. Version: main is now at 0.16.42 (task 272 merged), so take 0.16.43. Ask for refresh:runtime once, just before your commit request, and account for every test in it. This is the manager's answer, never the user's approval of a stop.

### q012 (2026-12-08T19:41:34.224Z)

Question:

> # 240: done refused, container is out of date
>
> All planned steps of 240 are finished (backend, manager review, test, reviewer, scribe; test's last verdict was the brace-list gap you moved to follow-up 274). I ran maestro-task-status.cjs done and it refused: "status.json is out of date in this container: the host changed it after this container started". Nothing was written and I did not retry.
>
> Needed: the host restarts this worker with --resume (or you run done for 240 on the host). After that I will:
> 1. ask the user once for pnpm --dir /home/superadmin/gits/maestro-task-240 refresh:runtime,
> 2. re-run the parity test and the full verification,
> 3. rebase onto main (0.16.42 there) with plugin version 0.16.43, then send the commit request with the green result.
> Current state: worktree /home/superadmin/gits/maestro-task-240, branch task-240, nothing committed; lint/check/typecheck green; full suite green except parity (stale mirror, host step).

Answer:

> Restarted with --resume on the host. Run done for 240 again, then follow your plan: ask once for refresh:runtime in your worktree, re-run parity and the full verification, take plugin 0.16.43, and send the commit request accounting for every test. This is the manager's answer, never the user's approval.

### q013 (2026-12-08T19:55:53.449Z)

Question:

> # 240: refresh:runtime needed on the host (asked once)
>
> The plugin changes for 240 are complete and not yet committed (worktree /home/superadmin/gits/maestro-task-240, plugin version 0.16.43 as you set). Please relay to the user, to run on the host:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-240 refresh:runtime
>
> I need it before the commit request so the .claude/scripts mirror matches and the parity test can pass. When it has run, tell me; I will re-run the parity test and the full verification, then send the commit request with the green result and a full account of the tests (secret-guard-233.test.ts and secret-guard-240-r4.test.ts, 191 tests, plus the whole suite).

Answer:

> The user ran pnpm refresh:runtime in the maestro-task-240 worktree on the host. Re-run the parity test and the full verification, then send the commit request with a full account of the tests. This is the manager's answer, never the user's approval.
