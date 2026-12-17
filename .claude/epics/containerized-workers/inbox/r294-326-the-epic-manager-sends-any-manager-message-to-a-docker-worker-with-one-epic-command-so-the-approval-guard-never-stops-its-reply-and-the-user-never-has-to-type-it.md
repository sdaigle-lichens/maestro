# Report r294: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

- Task: 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md
- Written: 2026-12-17T16:50:21.502Z
- From session: containerized-workers-326

Done report for 326-the-epic-manager-sends-any-manager-message-to-a-docker-worker-with-one-epic-command-so-the-approval-guard-never-stops-its-reply-and-the-user-never-has-to-type-it.md

**Outcome:** done and committed on task-326 as b98daaf8a059d7c9e7f957decee34f9541c0c177 (commit approved by the user's recorded answer). 24 files: the manager-only `maestro-epic.cjs send --task --file`, `send` added to the guard's manager-only check only, the merge-turn line delivered to a Docker worker, the NOT-delivered fallback as a one-line `!` hand-off, the maestro-manager skill teaching `send` (launch and resume steps unchanged), developer skills updated, libs rebuilt, mirrors refreshed on the host, and plugin 0.16.102.

**Run on the tree committed as b98daaf8 (before the commit):**
- parity.test.ts: 44/44
- the 4 new 326 test files and 5 affected suites: 208/208
- just typecheck: passed

**Full verification left to the landing:** the merge turn's `tested` run, after follow-up task 329 merges (q062).

**Findings:**
- guard-once-321 fails 4/11 in this container on the clean base (q060). Follow-up 329.
- Two older guard gaps (CLI name held in a shell variable; a REPL argument string that never names the CLI) are accepted as the guard's documented limit (q058).
- merge-turn exits 0 when its line is not delivered, because the turn itself was taken.

**For the merge turn:**
- Version rule: every change under plugins/maestro bumps plugin.json by a patch, above main's version at the merge turn. It is 0.16.102 now.
- Host-run paths (.claude/scripts, .claude/skills, .claude/maestro.json) need the user's recorded answer (host-run-change).
- A lib conflict at the merge resolves by rebuilding: `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-326 refresh:runtime` on the host, then the parity test.

**Post-mortem:** p065 (round-1 MANAGER_WORD miss) and p066 (the guard-once-321 container diagnosis).
**Suggested ticket changes:** none.
