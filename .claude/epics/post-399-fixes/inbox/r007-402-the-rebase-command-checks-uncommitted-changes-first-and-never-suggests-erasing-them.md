# Report r007: 402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md

- Task: 402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md
- Written: 2026-12-25T18:41:41.023Z

# 402 — interim report (manager q003 follow-up; not the done report, nothing committed)

Status: uncommitted in /Users/samuel-d/Documents/gits/maestro-task-402 (branch task-402, HEAD 9d825df8 = base). No commit; no commit approval requested.

## Tests after the host refresh:runtime (run in the container, worktree)
- parity.test.ts: 44 passed, exit 0.
- Affected tests (rebase-uncommitted-402, landing-209, landing-212, landing-212-qa): 4 files, 68 passed, 1 skipped (pre-existing skip), exit 0.
- pnpm --filter maestro typecheck: exit 0.
- full verification left to the landing.

## git status: only this task's files
- Task code/tests/docs: rebase-guard.ts, plugin-entries/maestro-session.ts, maestro-task-status.cjs, scripts/lib/maestro-session.cjs, plugin.json (0.16.155 -> 0.16.156), new test rebase-uncommitted-402.test.ts, task-queue landing.md, workers-and-landing landing-code.md.
- From the host refresh: .claude/scripts/maestro-task-status.cjs and .claude/scripts/lib/maestro-session.cjs (mirrors); .claude/maestro.json runtimeVersion 0.16.155 -> 0.16.156; .claude/agent-forks.json reviewer--cold-review pluginVersion and acknowledgedFrom.pluginVersion 0.16.155 -> 0.16.156 (version stamps only).
- Nothing else; the stray .claude/channels/402/ the test agent wrote (git-ignored) was moved to the main checkout's channel and removed.

## Plan steps marked done by hand (plan-step), since `next` never settled any report
All five agent steps; the manager review was marked after review-verdict printed on-track (normal).
Each agent really ran: dispatched with the Agent tool (async), each returned a completion notification with a full report.
| Step | Agent / model | Last line of its report |
|---|---|---|
| @backend | maestro:backend, opus | First report: no HANDOFF line. Resumed: "HANDOFF: success" (it said success was inferred: its route list was lost to compaction) |
| @reviewer--cold-review | project reviewer--cold-review, opus | "HANDOFF: success" (verdict SUCCESS) |
| @test | project test, haiku | "HANDOFF: test -> next (task 402 tests added and passing; no backend defect; payload at ...)" (not a workflow label; treated as success) |
| @reviewer | maestro:reviewer, opus | "HANDOFF: success" (verdict SUCCESS) |
| @scribe | project scribe, haiku | "HANDOFF: success" |

## Skills: loaded by the agents themselves (nothing was injected)
Session digest: 0 tool calls and 0 subagents logged, so SubagentStart injected nothing. Per their own skillsTriage:
- @backend: loaded workers-and-landing, plugin-libs-parity, updating-maestro. Yet it spoke of "the route list SubagentStart gave me" lost to compaction: unverified, the log shows no injection.
- @reviewer--cold-review: maestro-review-checklist, guard-design, workers-and-landing, plugin-libs-parity.
- @test: fast-test-suite, plugin-libs-parity, test-maestro-desktop, workers-and-landing.
- @reviewer: maestro-review-checklist only.
- @scribe: no triage reported.
No agent received routes or channel paths: the orchestrator put the paths and the exact labels in the dispatch prompts by hand (reviewer, scribe), which is why @test (no labels given) improvised.

## Post-mortem items recorded
p004 (hooks not firing), p005 (hand-backs without routes), p006 (haiku agents, test count mismatch).

Hold acknowledged: worktree and its uncommitted changes kept as they are; no plan step will be marked by hand, no commit, approval or review requested. Waiting for your message that the hooks are fixed.
