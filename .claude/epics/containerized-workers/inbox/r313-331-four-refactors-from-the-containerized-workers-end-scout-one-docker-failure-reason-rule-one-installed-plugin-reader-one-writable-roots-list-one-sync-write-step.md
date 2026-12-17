# Report r313: 331-four-refactors-from-the-containerized-workers-end-scout-one-docker-failure-reason-rule-one-installed-plugin-reader-one-writable-roots-list-one-sync-write-step.md

- Task: 331-four-refactors-from-the-containerized-workers-end-scout-one-docker-failure-reason-rule-one-installed-plugin-reader-one-writable-roots-list-one-sync-write-step.md
- Written: 2026-12-17T19:08:51.511Z
- From session: containerized-workers-331

Done: task 331 (331-four-refactors-from-the-containerized-workers-end-scout-one-docker-failure-reason-rule-one-installed-plugin-reader-one-writable-roots-list-one-sync-write-step.md)

Outcome: all six items implemented, tested, reviewed and documented. No scout claim was found wrong; nothing was skipped.

Commit: 1d9f8c691f050e1fe07ec9231774a6506b8add5c on task-331 (base 61f4bb84).
What was run on it: after the host refresh:runtime, the parity test and the 6 changed/new test files (7 files, 136/136 passed). Before that, @test ran 104 affected files (3724 passed) and @reviewer ran 51 files (1499 passed); the only failures were the 2 parity stale-copy checks, which the refresh fixed. Typecheck, lint and prettier clean. Full verification left to the landing (the tested run in the merge turn).

Rules and decisions the ticket asked for:
- Docker failure reason (dockerFailureReason, docker-reason.ts): drop docker's "See 'docker … --help'." usage-hint lines, then take the last line containing "error", else the last line, else "exit <status>". Why: docker and compose print warnings and progress first and the error they stop on last, and the CLI then adds a usage hint, so neither the first line nor the plain last line reliably names the error. Side effect: an empty stderr now gives "exit <N>" instead of an empty reason.
- Installed-plugins root: the two roots stay, on purpose, with a comment at both readers. approval-guard reads only ~/.claude because it trusts the folder the record names, and CLAUDE_CONFIG_DIR could point at a folder a session can write (fails closed: a false refusal, never a false trust). protected-plugin follows CLAUDE_CONFIG_DIR because it checks that no writable folder holds the copy. Only the parsing is shared (maestroInstallEntries); manager-channels also reads through it.

Version rule for the merge turn: every change under plugins/maestro/ bumps plugins/maestro/.claude-plugin/plugin.json by a PATCH, computed from the default branch's version at merge time. This branch has 0.16.106 -> 0.16.107.

Findings and reviewer warnings (none block):
- git worktree prune (the finish-worker fix) also clears every other stale entry whose folder is gone, because git has no per-entry prune; no test covers a second stale entry.
- recordedInstall no longer accepts a bare "maestro" key (it fails closed; Claude Code never writes one).
- installedMaestroMarketplace now treats a scope that isn't text as user scope (not security code).
- protectedPluginCopy now also counts /tmp/claude-<uid> and resolves the parent folder's real path, so it refuses more, never less.
- The code-graph apply step reported 24 graph entries across three concepts that no longer match anything; they were left in place (code-graph enrich prune would remove them).

Host-run change: the branch touches .claude/scripts/** (refreshed mirrors), .claude/skills/** (concept skills) and .claude/maestro.json (runtimeVersion only).

Post-mortem: none recorded (clean session).
Suggested ticket changes: none.
