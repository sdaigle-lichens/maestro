# Report r250: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md

- Task: 385-a-running-docker-worker-can-take-the-merge-turn-the-manager-gives-it-on-the-host-without-a-restart.md
- Written: 2026-12-21T14:53:22.895Z
- From session: token-saving-385

# 385 done report

Outcome: built option A + F1-F6 (q047, the user's pick). A running Docker worker whose state.json view went stale takes the merge turn the host gives it, records `tested`, and the host merge finds that record, with no restart. Restart wording kept until the manager's live check.

Commits on task-385: 9df37e490f092af9426c2ac02a60a045d8e984e6 (the change) and 9bfe8a827e1ff30f09ab93dce6108af70c49dc64 (plugin.json 0.16.142 -> 0.16.143), both under recorded commit approvals.
Run on the tree of 9df37e49 (before commit): just typecheck ok; 16 affected test files 239 passed; merge-turn-stale-385.test.ts 26 passed (19 + 7 round 2); parity 44/44 after the host refresh:runtime; just check and just lint clean (reviewer, before the round-2 tests; the test file passed lint-file). Reviews: manager on-track (m040), reviewer-cold PASS, reviewer SUCCESS (round 2).
full verification left to the landing (the tested run of the merge turn).

## What changed
- New apps/maestro/src/core/merge-turn-files.ts (guarded): .merge-turns/ empty name files <seq>-<task>-<base> and <seq>-<task>-released; seq = max+1 on the host under the state lock; malformed name or tie = no turn; older pruned. .tested/<task>.json read through openCheckedFile with a 64 KiB cap.
- epics.ts: mergeTurnOf reads only the newest turn file on a stale view (state.json otherwise); claimMergeTurn writes the file inside updateState after an ok claim; releaseMergeTurn and finishWorker write tombstones; recordTestRecord writes .tested/<task>.json on a stale view; readTestRecord reads .tested only for a docker-runtime task, branch-tip record first, else later `at`; createEpic/openTaskScope create both folders (.gitignore of *).
- maestro-task-status.cjs `tested`: old stale refusal only when no turn file names the task; trustPlanFor passes the branch tip; hostVerifySkip unchanged (host workers only).
- Launcher creates both folders right after stamping, before the container starts (F6).
- Docs: guard-design (stale-view rule, Limit), task-queue SKILL + landing.md (where tested writes; 383 audit-row correction), maestro-architecture (stale-view writes now include .tested/).

## What a container can forge
- Before: state.json's merge_turn and tested (.claude/epics is a writable bind mount).
- After: the same, plus a .merge-turns/ name (read only by its own stale view; the gate still lets it merge only the handed commit into its OWN worktree branch, and landing still needs the merge approval) and .tested/<task>.json (read only for a docker task, still the worker's claim checked against git). A forged file is quieter: it overwrites nothing in state.json, so the manager sees no rewrite. Host-worker records unchanged (state.json only).

## Live check (host steps, for the manager)
1. Use a project on plugin 0.16.143 (this branch merged and the plugin updated), `pnpm refresh:runtime` run.
2. Launch a Docker worker with maestro-worker-runtime.cjs run (creates .merge-turns/ and .tested/).
3. While it runs, rewrite the epic's state.json on the host (e.g. record a verdict) so the container's view goes stale.
4. `node .claude/scripts/maestro-epic.cjs merge-turn <task> --base <default-branch sha>`; check .claude/epics/<epic>/.merge-turns/ holds <seq>-<task>-<sha>.
5. With no resume, the worker gets its commit approval, runs the handed `git -C <wt> merge <sha>` (passes the gate), runs `tested <task> --base <sha>` (prints "as .tested/<task>.json"), and asks for the merge approval.
6. Confirm the container did not rewrite state.json, then land; the host merge reads the .tested record. Then remove the restart wording (STALE_VIEW, maestro-epic.cjs, containerized-worker.md, docker-workers.md, guard-design).

## Findings (non-blocking, from the reviews)
- Host mkdir/.gitignore write/wx create/prune-unlink in the worker-writable .merge-turns/ and .tested/ act by path and follow links (same exposure as 221's .verdicts/; the prune unlink is new). Candidate follow-up ticket: no-follow writes for all epic side folders.
- A worker can make .merge-turns a plain file (or forge a huge seq) and block merge-turn for the epic: fails closed, same reach as forging state.json.
- readTestRecord with neither record on the tip takes the later `at` (F4 named only the both-on-tip case).
- Acceptance 1's "refused before the change" is shown by the state.json-only stale case, not by running the ada2d831 tree.

## Post-mortem
p074 (test coverage of manager-settled rules: reviewer FAIL loop), p075 (missing HANDOFF line from @test round 2).

## Suggested ticket changes
None to 385. Follow-up suggestion: the no-follow hardening above.
