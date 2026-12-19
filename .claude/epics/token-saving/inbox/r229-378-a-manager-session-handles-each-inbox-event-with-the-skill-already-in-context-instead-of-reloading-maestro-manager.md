# Report r229: 378-a-manager-session-handles-each-inbox-event-with-the-skill-already-in-context-instead-of-reloading-maestro-manager.md

- Task: 378-a-manager-session-handles-each-inbox-event-with-the-skill-already-in-context-instead-of-reloading-maestro-manager.md
- Written: 2026-12-19T21:47:02.337Z
- From session: token-saving-378

# 378 done report

**Outcome:** done. Commit 4d3ad043e4c978d7c431ff723bb1b4b9e03cf7c2 on task-378 (base 28a1bfb1).
**Run on it:** just typecheck, just lint, just check, affected tests (epic-doorbell-246/247/337, manager-spawn-251-skill, launch-failed-355 no-growth, approval-guard-326, session-name-hook, parity, and every test file reading the manager skill): all green. Full verification left to the landing.

## Criteria
1. Trigger named with the user's transcript evidence: the epic channel MCP instructions ("handle it with the maestro-manager skill", always in the system prompt) plus the skill's own description ("Use when ... a worker session sends a report"), with nothing saying the text stays in context. In the real manager sessions ~23 loads came right after a compaction, 7 right after an inbox event, the rest after a user turn or mid-turn "reloading the spawning rules". maestro-epic.cjs and maestro-task-status.cjs lines ruled out (no load followed them). Evidence: .claude/maestro-tasks/notes/378-trigger-evidence.md.
2. Post-landing check (agreed in m035). After a manager has run on the new plugin version, the user runs: `! python3 /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/notes/378-manager-loads.py` (read-only; report lands next to it as 378-manager-loads-report.txt). Expect one load per session plus at most one per compaction.
3. No channel/event rule lost (cold review, reviewer, and a channel test that checks the rule order).
4. Tests pin the new wording (epic-doorbell-337, manager-spawn-251-skill); launch-failed-355 no-growth passes.

## Change
maestro-epic-channel.cjs instructions; maestro-manager SKILL.md description + "Load this skill once per session" opening (truncated text counts as not in context, per m035); SKILL.md trimmed of restated reasons/examples to stay under the 355 no-growth limit; plugin.json 0.16.138.

## For the merge turn
- Version rule: every change under plugins/maestro/ patch-bumps plugin.json; main is at 0.16.139, so re-bump above main's version after merging the handed SHA.
- pnpm refresh:runtime not needed (no lib or mirrored script changed; parity green).

## Findings
- SKILL.md is 79541 chars vs the 79549 limit: 8 chars of headroom. The sibling Docker/host runtime task edits the same file; whichever merges second must cut as much as it adds.

## Post-mortem (recorded)
p064 (builder missed the 355 size test -> cold FAIL, second round), p065 (first scanner over-matched; its raw host report was later overwritten by a smoke test — summary kept), p066 (8-char headroom).

## Suggested ticket changes
None for 378. Possible follow-up: surface the SKILL.md size budget (355) to builders editing plugin skills.
