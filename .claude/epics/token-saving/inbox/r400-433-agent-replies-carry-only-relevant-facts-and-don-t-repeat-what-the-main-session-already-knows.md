# Report r400: 433-agent-replies-carry-only-relevant-facts-and-don-t-repeat-what-the-main-session-already-knows.md

- Task: 433-agent-replies-carry-only-relevant-facts-and-don-t-repeat-what-the-main-session-already-knows.md
- Written: 2026-12-29T15:51:02.727Z
- From session: token-saving-433

Outcome: done
Task: 433-agent-replies-carry-only-relevant-facts-and-don-t-repeat-what-the-main-session-already-knows.md
Commit: 58311916f7016c149e04dfebd4fa6d9be14a850b on task-433 (base dcd39dbd)
Verified: vitest, 19 files (parity, reply-facts-433, every file using priorReportSeeds/PRIOR/knownBodies, orchestrator-template-commands, agent-sync, writing-style-415, report-once-428, install): 707 passed, 0 failed; just typecheck ok; just check and just lint ok (reviewer, round 2). Run on the tree that was committed, after the host refresh:runtime. Full verification left to the landing.
Path: backend, manager review (m068, on-track), test, reviewer, scribe (PARTIAL: wording), backend round 2, reviewer re-review, test, scribe. All SUCCESS.
Commit contents: the approved list plus the host refresh output (.claude/scripts/lib report-defaults and report-reconcile mirrors; .claude/maestro.json runtimeVersion 0.16.182 -> 0.16.183).
Growth per agent (bytes vs 430, file + seed; cap 300): backend +7; frontend, mobile, infra +73; test +243; scribe +196; reviewer +296; refactor +285; reviewer--cold-review +296.
Version rule: plugins/maestro changed -> plugin.json patch bump; this branch has 0.16.183 (from 0.16.182 at dcd39dbd). If the default branch moved past that, re-bump in the merge turn.
Host-run files changed: .claude/agents/**, .claude/skills/**, .claude/maestro.json, .claude/scripts/lib/** -> the merge needs the user's recorded answer (host-run-change).
Open: no test for criterion 8 (this request) and none pins the +300 cap (measured above).
Request (criterion 8): on the next task run under this rule, check reply size: the average reply (target 1,000 characters or less), given separately for the text under "not run or failed" + "doubts" and for the rest, and whether any decision-changing doubt in a handoff file is missing from the replies.
Post-mortem: p171 (the reviewer passed criterion-2 wording gaps as doubts, which cost a round 2), p172 (stale .claude/scripts mirrors in the worker; refresh blocked).
Next: please give me the merge turn.
