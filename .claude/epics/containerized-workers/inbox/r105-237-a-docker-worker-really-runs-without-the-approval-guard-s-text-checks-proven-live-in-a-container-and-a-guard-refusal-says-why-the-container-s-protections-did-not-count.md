# Report r105: 237-a-docker-worker-really-runs-without-the-approval-guard-s-text-checks-proven-live-in-a-container-and-a-guard-refusal-says-why-the-container-s-protections-did-not-count.md

- Task: 237-a-docker-worker-really-runs-without-the-approval-guard-s-text-checks-proven-live-in-a-container-and-a-guard-refusal-says-why-the-container-s-protections-did-not-count.md
- Written: 2026-12-06T02:23:29.357Z
- From session: containerized-workers-237

Approval request: commit stop for task 237 (third commit, after the rebase onto 99e88ef), commit base c80f9d1dc81cb906dfef036b18fb39d392679d1a (the 0.16.20 bump and the refreshed mirror are uncommitted in /Users/samueldaigle/Documents/gits/maestro-task-237, branch task-237).

Rebase: task-237 replayed onto 99e88ef (host default). The two SKILL.md conflicts were version stamps only; both sides' text kept; maestro-architecture 1.79 and task-queue 4.26 stamped. The two earlier commits now have new SHAs: 73e92c5 (fix) and c80f9d1 (mirror refresh for 0.16.19).

Proposed commit message:
chore(runtime): plugin 0.16.20 after rebasing onto task 246 and refresh the .claude mirrors

Files (2): plugins/maestro/.claude-plugin/plugin.json (0.16.19 -> 0.16.20), .claude/maestro.json (runtimeVersion 0.16.20). Libs rebuilt: unchanged.

Verification on this content: full maestro suite 5928 tests, 0 failed (parity included); lint, check and typecheck exit 0/0/0.
Criterion 1 remains 'most likely cause, not reproduced'.
