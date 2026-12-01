# Report r012: 198-route-a-handoff-whose-label-is-close-to-but-not-exactly-one-of-the-workflow-s-edges.md

- Task: 198-route-a-handoff-whose-label-is-close-to-but-not-exactly-one-of-the-workflow-s-edges.md
- Written: 2026-12-01T17:06:46.533Z
- From session: worktree-handoff-fixes-198

# Report: task 198 (route a near-miss HANDOFF label)

**Outcome:** done and committed on branch task-198, not merged. Commit c833103 (rebased onto main be0cc30).

**Verified:** `just verify` (lint, check, typecheck, test) on c833103 in the worktree: exit 0. Full suite green: 240 files, 4773 passed, 14 expected fail, 5 skipped. parity.test.ts 44 passed; handoff-route-198.test.ts 31 passed.

**What changed:**
- New pure rule `resolveHandoffRoute` (core/handoff-route.ts): exact match first; else a same-verdict (FAIL vs non-FAIL) near-miss among the sender's own outgoing edges, matched by prefix or by naming the edge's receiver; exactly one fit is followed and reported as a new non-blocking `near_miss` issue (label written and edge chosen); two or more fits or none stays `unrouted`, now listing the candidate edges. `success` is never a target.
- checkPayload, expectedLoopbackPayloads and maestro-resume-target judge the resolved edge; handoff-issues prints `routed <written> -> <edge>`; the orchestrator template wording follows a near_miss and still stops on unrouted.
- Cause of the 197 label (inferred; the transcript was not available): the SubagentStart block listed `FAIL: backend code (a test exposes a defect)` but never said to copy it whole, and `FAIL: backend code` is also the stem of the reviewer's edge. The block now says to copy the label whole, parentheses included.
- plugin.json 0.15.34 -> 0.15.35; libs and .claude/scripts mirrors regenerated with refresh:runtime; concept-skill notes updated (handoff-contract, hooks, architecture index, plugin-libs-parity).

**Findings (non-blocking):**
- The task text names `FAIL: a simple backend code fix found while testing` as the test -> backend edge; in this repo's maestro.json that is the reviewer's edge in the Tests workflow. The test agent's Backend edge is `FAIL: backend code (a test exposes a defect)`; the 197 test covers that and asserts the reviewer's `FAIL: backend code (style, ...)` edge is not a candidate.
- A label `blocked` is never a near-miss on the stop check (checkRoute tests it first), but the resume-target path could match an edge whose label starts with `blocked`. Documented, untested, only for an unusual workflow.
- Untested: the SubagentStart copy-whole wording, and the SubagentStop write of near_miss edge/candidates into session.json (the handoff-issues reader was probed by hand).
- The graph refresh (code-graph extract/apply and skills stamp) for the maestro-architecture skill was not run from the worktree; the next scribe run can do it.

**Sibling impact / merge:** changes routing for every workflow. plugin.json, the generated libs, the orchestrator template and maestro-task-status.cjs (small, local edit) overlap with containerized-workers' 204 (running); merge 198 first if possible, whoever lands later rebases, runs pnpm refresh:runtime and takes the next patch. Other epics' managers need a note before merge. 200 waits for 198.

**Post-mortem notes:** none; clean session. The sandbox blocked git add, commit and rebase in the worktree (index.lock, rebase-merge under .git/worktrees), so the user ran those by hand.

**Suggested ticket changes:** correct the label in the 198 task text (reviewer edge, not the test agent's).
