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
