# Report r027: 201-epic-manager-and-worker-commands-fail-clearly-instead-of-crashing-and-a-docker-worker-reports-only-where-the-manager-reads.md

- Task: 201-epic-manager-and-worker-commands-fail-clearly-instead-of-crashing-and-a-docker-worker-reports-only-where-the-manager-reads.md
- Written: 2026-12-01T02:48:20.793Z
- From session: containerized-workers-201

Done report: task 201 (epic manager and worker commands fail clearly, Docker worker reports only where the manager reads).

Outcome: done. Committed on task-201 as bd92a8f (31 files), rebased onto main (a no-op: main still at c69eeef, plugin version 0.15.32, so 0.15.33 is the next patch and is what the commit carries).

Verification on bd92a8f: `just verify` in the worktree exited 0. 237 test files, 4712 tests passed, 14 expected-fail, 5 skipped, 0 failed; lint, check and typecheck pass. Caveat: turbo replayed the test task from its cache ("3 cached, FULL TURBO") for these exact inputs, so the run was not freshly executed by this session. Earlier, a default-timeout run in the sandbox showed 124 real-git tests timing out at 5000ms; the same tests fail identically on unmodified HEAD with timings equal within 2% (test agent's baseline), so that is not caused by this task. 8 worker-code-mode-cli-187 tests failed only where `claude` was not on PATH.

What changed:
1. Sender crash: the cause was not the option parser. `approval-request` passed `ownName()` (a {name, role} object) as the sender. maestro-epic.cjs now uses preferOwn(--from), then the claim's session name, else refuses naming --from (manager decision: keep the strict refusal). epics.ts treats a non-string sender as not passed (senderOrClaim).
2. A containerized worker is told it reports only through the epic inbox and the manager's pane, never SendMessage; the manager skill says to check the inbox when a Docker worker is silent.
3. Merge refusal: a file absent from the branch is never "identical"; a file new in the main checkout gets "commit it" (git add + commit), never restore; every path is quoted separately.
4. add-worker keeps the typed name over a generated one (a custom stored name still wins); show flags a claim/record name mismatch.
5. CODE_GRAPH_AUTO_UPDATE=0 on both worker launch sites (host `claude -n` prefix, Docker `-e`). It overrides a user's own setting for workers only; sessions on the main checkout are untouched.
Tests: 5 new files (epic-sender-201, epic-sender-gaps-201, epic-wording-201, landing-guards-201, worker-auto-update-env-201) plus edited expectations in session-name-hook, epics-cli, worker-model, worker-runtime and the two 194 approval tests (they now pass --from).
Generated libs rebuilt, .claude/scripts mirrors refreshed (parity passes), concept skills task-queue 4.11 and maestro-architecture 1.53 updated.

Findings (reviewer, non-blocking): the generated-name regex is duplicated in maestro-epic.cjs add-worker (a shared exported pattern in session-name.ts would be tidier); the "commit it" hint for a file new in the checkout but also added on the branch does not say whether the content matches the branch's copy.

Suggested ticket changes: consider raising the 5000ms default testTimeout for the real-git test files (not part of 201).

Post-mortem notes: none written. Two process snags: the backend's first handoff line was `HANDOFF: done` (corrected on request), and the commit needed a sandbox grant for the task worktree's git directory (made by another session as the grant trial).

Merge: user approved the merge in this session. One git-ignored file exists only in the worktree: scribe-output/.update-skills.head (not committed, not needed by the branch).
