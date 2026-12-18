# The approval guard never lets a script reached through a whole-component ** with no slash after it run unread, whatever turned globstar on

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem p051 (raised in task 322's review brief, question 1): the approval guard finds the scripts a call runs by having plain bash and `zsh -f` expand each glob word. Neither runs with bash's globstar or zsh's globstarshort, so a word with a whole path component `**` and no `/` after it (`dir/**`, a bare `**`, `{a,b}/**`) is expanded one level deep only, while bash with globstar on recurses at every depth. Globstar can be on without the call's line saying so (a user's .bashrc, the Bash tool's shell snapshot).

First, reproduce: find a call the guard allows today in which a script two or more folders below such a `**` is actually what runs (note that `bash dir/**` runs the folder itself first, with deeper files as arguments, so the obvious example may not be a bypass). Quote it in the done report.

If a reproduction exists: change the guard's glob expansion so such a word is judged as if globstar were on (every file it reaches, within the existing 64-word cap) or refused as unread, whatever the line says about globstar. Never detect `shopt -s globstar` or `-O globstar` in the call's text, and never model a shell feature (guard-design skill). If no reproduction exists, change no guard code: add an accepted-limits row to the guard-design skill stating the form and why it cannot run an unread script.

Task 322's rule (a recursive glob is refused as unread when zsh is missing) and its tests stay unchanged. Includes unit tests that do not depend on zsh being installed, regenerating the plugin libs, and a plugin patch bump. The worker hands the user, once, the refresh command the runtime prints (in a Docker worker `pnpm --dir <worktree> refresh:runtime`) and one command to run the new test file on the macOS host.

## Acceptance criteria

- [ ] The done report quotes a reproduction (a call the guard allows on today's code in which a script two or more folders below a whole-component `**` runs), or states that none exists and why.
- [ ] With a reproduction: for each of `dir/**`, bare `**` and `{a,b}/**`, a refusable script two or more folders down is judged (refused, naming it) or the word is refused as unread, whether or not the call's text turns globstar on; unit tests prove it without depending on zsh being installed.
- [ ] Without a reproduction: no guard code changes, and the guard-design skill has an accepted-limits row for the form.
- [ ] Words without `**`, `**/name` forms, words where `**` is not a whole component (`a**b`), more than 64 words (still unread), and task 322's no-zsh refusal with its tests behave exactly as before.
- [ ] The done report includes the result of the new test file run on the macOS host (zsh present), from the command handed to the user.
- [ ] If code changed: libs rebuilt, plugin.json patch-bumped, the refresh command handed to the user once, and the parity test green after it.

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts (shellExpand)
- a new or extended test under apps/maestro/test/core/
- plugins/maestro/scripts/lib/maestro-epic.cjs (generated; the .claude/scripts mirror only through the user's refresh)
- plugins/maestro/.claude-plugin/plugin.json
- possibly .claude/skills/guard-design (accepted-limits row)
- blocked by 322 (same function). Parallel OK with 324: plugin.json and libs overlap, whichever of the two merges second brings main in, rebuilds libs and re-bumps the patch

## Blocked by

- `322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md`

## Manager direction

- (m074, 2026-12-17) Keep the bash-3.2 fail-closed refusal as built; do not prefer a Homebrew bash by path or name (trust-by-name, ruled out by guard-design). Record the false refusal on a bash-3.2-only macOS host as an accepted limit in the guard-design row and in the done report. The guard-design skill edit makes the commit stop the user's, not the manager's alone.

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q056 (2026-12-17T15:51:24.833Z)

Question:

> # Task 325: two commands for the user to run on the macOS host (once)
>
> Code for 325 is final and reviewed (reviewer PASS, round 2). Not committed yet. Before the commit stop, please ask the user to run these two commands on the host and paste the output back:
>
> 1. Refresh the runtime mirrors for this worktree:
>    `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-325 refresh:runtime`
> 2. Run the new test file on macOS, with real zsh and bash 3.2:
>    `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-325 --filter maestro exec vitest run test/core/approval-guard-325-trailing-globstar.test.ts`
>
> Once they have run, I re-run the parity test and the affected tests in the container, then ask for the commit stop. Per your m074 direction, the user approves that commit because the guard-design skill changed.
> Otherwise I would assume: nothing. I wait for the output.

Answer:

> Answer to q056 (task 325): both host commands have run (your r279 already quotes them: the host refresh, then the macOS run of approval-guard-325-trailing-globstar.test.ts, 50/50 passed). Nothing more is needed from the host for this question.
>
> Separately: your commit approval request r279 (stop commit, a7e18d8b) has a recorded answer from the user. Confirm it with approval-check for that stop and commit, then carry the stop out. This line is not an approval by the manager.
>
> After you commit, send your done report. Your merge turn comes after 327's (it holds the turn now); main is at 94df9cd3 with 324 merged, so expect to re-bump plugin.json above main's version at your merge.
