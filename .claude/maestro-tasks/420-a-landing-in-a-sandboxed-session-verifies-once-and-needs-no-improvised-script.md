# A landing in a sandboxed session verifies once and needs no improvised script

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Test changes and a cache setting in this repository, a small code change to how a full verification is recorded, text changes in the published landing skill, tests, a plugin libs rebuild, a patch version bump and the developer skills that describe landing.

The problem: landing task 418 from a sandboxed session on the user's Mac took its context from about 92,000 tokens to about 131,000 at the merge question. The largest avoidable part was the verification: 22 tests in 6 files fail inside Claude Code's sandbox, on the default branch too, so the session had to show they were not its own, then wrote a script for the user to run everything again outside. It wrote another script to commit and rebase, because the sandbox cannot write the repository's worktree folder. The goal is a worker that stays autonomous, with no extra step for the user and no unnecessary full run.

Part 1, the tests that cannot run in the sandbox skip there, and only there.

The 22 tests that failed in 418's sandboxed run (in the advance-branch 218, docker-set-aside 388, herdr-events 363, pinned-image-prune 339, pinned-tools 339 and user-settings-hidden 309 test files) are skipped through one shared helper, each with its reason, on the condition that really breaks it. For 20 of them that is the temporary folder: they build their fixtures under it, and the guards they test refuse anything inside Claude Code's own temporary folder, sandboxed or not. For the other two (a folder made in /var/tmp in docker-set-aside 388, a socket in herdr-events 363) it is the sandbox marker. Skip single tests, never a whole file. Moving the temporary folder into the project was tried while planning and is not a fix: in the sandbox git init fails there, and 107 tests of these files fail instead of 22. All of them run as before in a Docker worker and in a normal run outside the sandbox.

The test setup reads the sandbox marker once for the helper, then removes it from the environment before any test module loads, so no other test changes behaviour. The task runner drops undeclared variables today and does not count the temporary folder in its cache key: declare both conditions, so a green run with skips is never replayed as a complete one.

These tests cover safety rules, and the merge skips its own run after a green record, so the gap must be visible. A run that skipped any of them says so at the end, with the count, also in the short summary the recording command prints on a green run. When the branch changes a path on an explicit list of the code these tests cover, the landing gives the user one line that runs just those 6 files outside the sandbox with the system's own temporary folder, before the merge question, and the report says whether it was run. The list and the line belong to this repository, never to the published plugin.

Part 2, a task in no epic records its verification too.

Today the command that records a full verification refuses a task in no epic, so its landing runs the suite, and the merge runs it again. Record the result for such a task in a small git-ignored file of its own, not in the tracker's tracked state file (the merge rebuilds that file before it reads the record, and a change to it can block switching back to the default branch), and let the merge skip its run under exactly the rule used for an epic's task: a green record, and merged code identical to the recorded commit apart from bookkeeping. Any doubt runs the suite. Everything else about the command stays: the clean checkout, the base check, the refusals in a container. The new record counts only for a task whose merge runs as a host task: a Docker task in no epic is still refused, whatever record exists.

Part 3, one ready git line when the sandbox blocks git.

The landing skill gives the exact form of one line for the user to run with `!`, used only when git is blocked, as it is for a task in a separate worktree: stage exactly the listed files, commit them with the message from a file, then run the installed plugin's pinned rebase command, joined so that each step runs only if the one before it worked. The rebase is left out for a task with a recorded worker, whose branch is never rebased. No script file. In the main checkout, where git works, the session goes on doing it itself after the approval.

The order is: the approval check on the current commit first, stop on a recorded rejection, then the line. When the manager session holds the approval, it is needed first and the line only carries it out. When the user is asked in this session, the session shows the message and the files with the line, and running the line is the approval: no separate question. A version bump or a rebuild after the rebase needs a second commit, so a second line in a separate worktree; the skill says so.

Part 4, a shorter landing skill.

Move what only some landings need (a branch that conflicts, a local file in the way, landed some other way, worktree teardown) into the skill's references, each read only in that case. Section numbers and names stay, because the pull-request landing skill follows sections 0 to 7 by reference. The core goes from 20,327 bytes to at most 12,000 characters. No rule is dropped; if it does not fit, ask with a proposal.

Out of scope: a new landing command, any change to the approval guard, a landing subagent, and extending any of this to Docker workers. The done report says how to measure the next landing, and the user decides from it whether a small Haiku helper is worth a task.

## Acceptance criteria

- [ ] Inside the sandbox the full verification is green on an unchanged default branch, with the sandbox-only skips counted in the output; the worker runs it if its own session is sandboxed, else the done report gives the user the check
- [ ] In a Docker worker, and outside the sandbox with the system's temporary folder, none of these tests is skipped; outside the sandbox with Claude Code's temporary folder the 20 skip and the run is green; tests of the helper cover each case
- [ ] A green result with skips is not replayed from the cache as a complete run, shown by a check on the cache settings for both conditions
- [ ] Each skip names its reason, no whole file and no other test is skipped, and a test shows the sandbox marker is absent inside the tests
- [ ] A green run with skips shows their count in the recording command's short output
- [ ] This repository's instructions list the paths behind the 6 files and give the one line that runs just them outside the sandbox; the user runs that line once and it is green with nothing skipped for the sandbox
- [ ] For a task in no epic the verification is recorded, and the merge skips its own run only when the record is green and the merged code is identical apart from bookkeeping; end-to-end tests on a real temporary repository cover a task in the main checkout (commit, record, switch back, merge prints VERIFY SKIPPED) and one in a worktree, plus a red record, a moved default branch and a missing record
- [ ] A Docker task in no epic with a green record is still refused, with a test
- [ ] Recording and merging for an epic's task, for a host worker and for a Docker worker behave as before
- [ ] The landing skill has the one-line form for blocked git with the plugin's pinned rebase, says when to use it, when to leave the rebase out, and when running it replaces the question, and keeps every other approval rule
- [ ] The landing skill's core is at most 12,000 characters, with a size test that says why; every rule moved is in a named reference, and tests that pin landing wording still guard the same rule
- [ ] The pull-request landing skill still works from sections 0 to 7 by reference
- [ ] The done report gives the exact way to measure the next comparable landing against 418 (about 92,000 to about 131,000 at the merge question): context at both points, number of requests, scripts written, and tokens by type (fresh input, cached input, output) so the cost can be worked out for Opus and for Haiku
- [ ] The developer skills on landing are updated, plugin.json gets one patch bump, the libs are rebuilt, and the parity test passes after the user runs pnpm refresh:runtime

## Touched surfaces

- apps/maestro/test/core/: advance-branch-218, docker-set-aside-388, herdr-events-363, pinned-image-prune-339, pinned-tools-339, user-settings-hidden-309 test files
- apps/maestro/test/helpers/ (new sandbox skip helper, owned by this task)
- turbo.json
- plugins/maestro/scripts/maestro-task-status.cjs (tested, merge)
- apps/maestro/test/setup-isolation.ts
- apps/maestro/src/core/merge-trust.ts, epics.ts (reading and writing the record), verify-command.ts (short output)
- .gitignore handling for the new record file, in this repository and in what the install writes
- plugins/maestro/skills/land-the-task/SKILL.md and references/
- apps/maestro/test/core landing and wording tests
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors (user runs pnpm refresh:runtime)
- .claude/skills/workers-and-landing/ or a .claude/rules file (the 6-file line)
- plugins/maestro/.claude-plugin/plugin.json (version; this task bumps it)

## Blocked by

- `419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q090 (2026-12-28T12:58:37.971Z)

Question:

> # 420: two landing-skill rules shortened, loop back or continue?
>
> Blocked: routing after @reviewer (verdict SUCCESS) to @scribe.
>
> The ticket says "No rule is dropped" for the shorter land-the-task core. The reviewer flagged two non-blocking warnings:
> 1. Step 6 no longer lists which lockfile means which package manager; it now says only "the lockfile's package manager".
> 2. Step 9 no longer says the host `merge` is never a sandbox exclusion; the reviewer says "run as printed" (merge-plan prints the command) still covers it.
>
> Options:
> - A: loop back to @backend to restore both (into the core if it stays <= 12,000 chars, else into a named reference), then re-review, then @scribe.
> - B: accept as is, continue to @scribe; the done report names both.
>
> My pick: A. It is a small change, and the ticket explicitly says no rule is dropped. If unanswered, I assume A.

Answer:

> A: loop back to @backend and restore both rules, then re-review, then @scribe. The ticket says no rule is dropped, and that covers both.
> - Step 9 rule (the host merge is never a sandbox exclusion): it is a prohibition, so keep it in the core, in short form.
> - Step 6 lockfile list: in the core only if it fits, else in a named reference that step 6 points to.
> - The core stays at most 12,000 characters. If both cannot fit that way, ask with a proposal. Do not raise the limit and do not shorten another rule to a point where it loses meaning.
> - The re-review covers these two rules and confirms no other rule of the old text is missing. List in the done report where each moved rule now lives.

### q091 (2026-12-28T13:17:12.042Z)

Question:

> # 420: host refresh needed before the commit stop
>
> Please have the user run this on the host (land-the-task step 5, containerized worker: .claude/scripts is read-only here):
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-420 refresh:runtime
>
> Reply once it has run (with its last lines). I then re-run the parity test and the affected tests, then reach the commit stop.

Answer:

> The user ran the refresh on the host; its last lines were not pasted. Host check: all 49 files of .claude/scripts are identical to the plugin sources. The refresh also changed .claude/maestro.json and .claude/agent-forks.json: confirm each differs only by its version stamp; if not, report it before the commit. Then rerun parity.test.ts and the affected tests, and request the commit approval. This branch changes maestro-task-status.cjs, a path in .claude/rules/sandbox-skipped-tests.md: the manager hands the user the 6-file line before the merge question. State in the merge request that this line is needed.
