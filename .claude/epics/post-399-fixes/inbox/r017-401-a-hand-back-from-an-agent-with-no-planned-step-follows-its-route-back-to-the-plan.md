# Report r017: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md

- Task: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md
- Written: 2026-12-26T02:07:32.313Z
- From session: post-399-fixes-401

# 401 final done report

Merged as a97f042ed9c3 (manager's merge outcome), from task-401 at 39a3b6b6ab6d9df7dce49114de78205121e3dda4.

- Task commit 51aa3e2a: the off-plan workflow agent is now routed back into the plan.
- Merge commit 39a3b6b6 brought in main at 64388bbc0003b6d8eec8cfdffdda2132899a382a:
  - scribe-output/maestro-architecture.ast.json was regenerated with code-graph extract, not hand-merged;
  - plugin.json is 0.16.157;
  - it includes the host refresh's version stamps (.claude/maestro.json, .claude/agent-forks.json).
- Run on 39a3b6b6: parity 44/44; `tested --base 64388bbc` ran `pnpm verify` and gave VERIFY PASSED, recorded GREEN. Full verification green on it.
- Approvals used, all recorded: commit at 9d825df8, commit at 51aa3e2a (covering the merge commit), merge at 39a3b6b6.
- Post-mortem: p010–p013, recorded earlier.
- Open non-blocking findings from the cold review:
  - WAIT may name a run started before the target was set.
  - A later route silently replaces an existing target.
- Task 402 can start now.
