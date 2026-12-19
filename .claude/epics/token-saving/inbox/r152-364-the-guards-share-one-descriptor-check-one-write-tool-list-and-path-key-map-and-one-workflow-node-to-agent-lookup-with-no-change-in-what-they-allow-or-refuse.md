# Report r152: 364-the-guards-share-one-descriptor-check-one-write-tool-list-and-path-key-map-and-one-workflow-node-to-agent-lookup-with-no-change-in-what-they-allow-or-refuse.md

- Task: 364-the-guards-share-one-descriptor-check-one-write-tool-list-and-path-key-map-and-one-workflow-node-to-agent-lookup-with-no-change-in-what-they-allow-or-refuse.md
- Written: 2026-12-19T14:39:44.446Z
- From session: token-saving-364

# Task 364 done report

**Outcome:** done. Commit af81a16d8c17f8bc54d983b1b2681b73b34a81cc on task-364 (on base 640912b4).

**Run on it:** just typecheck exit 0; vitest on 12 affected files incl. parity.test.ts (after the host's refresh:runtime): 326 passed. Reviewers also ran 22 affected guard/routing files (562 passed apart from the then-stale parity mirrors). Full verification left to the landing.

**Findings**
- (a) descriptor-check.ts openCheckedFile shared by manager-menu withSafeReviewFd and report-reconcile readProjectTextFile; refusals unchanged (tests per site: symlink, hard link, non-regular, swapped parent for manager-menu).
- (b) write-tools.ts (no imports): WRITE_TOOLS and WRITE_TOOL_PATH_KEYS, no other copy under apps/maestro/src/core.
- (c) bookkeeping lists: comments only.
- (d) nodeById/nodeInstance/nodeAgent exported from success-path.ts, used by handoff-routes and handback-judge; label falls back to node.instance; plan.ts untouched.
- No bundle gained a require (4 rebuilt libs compared with 640912b4). plugin.json 0.16.127 -> 0.16.128 (version rule: every plugins/ change bumps the patch; re-apply on the host base in the merge turn if another task bumped it).
- Accepted behaviour difference (manager, m023): on malformed config only, an instance with no name no longer matches an agent node with no instance.
- Cold review (reviewer-cold) and @reviewer: SUCCESS, no blocking findings.

**Proposed guarded-files.txt lines (user adds; .claude/skills/guard-design/guarded-files.txt):**
- apps/maestro/src/core/descriptor-check.ts
- apps/maestro/src/core/write-tools.ts

**Host-run paths in the branch:** .claude/scripts/lib mirrors, .claude/skills (guard-design, maestro-architecture), .claude/maestro.json (runtimeVersion) — the merge needs the user's recorded answer for those.

**Post-mortem:** clean session, nothing recorded.

**Suggested ticket changes:** none; task 351 can build on the lookup in success-path.ts.
