# Report r139: 361-a-sender-s-later-round-writes-its-own-numbered-message-file-so-an-earlier-round-s-file-is-never-overwritten.md

- Task: 361-a-sender-s-later-round-writes-its-own-numbered-message-file-so-an-earlier-round-s-file-is-never-overwritten.md
- Written: 2026-12-19T01:47:29.237Z
- From session: token-saving-361

# 361 done report

Outcome: done. Message files are named per round (<sender>.<round>.md, round = round_base + loopbacks + 1). Every acceptance criterion's code and tests are in place. Manager direction m022 is applied: the template's fallback raises the loop-back count before it runs resume-target, and two tests pin that order.

Commit: 20191f76797c9ae57226af236c2741d34655ed7a on task-361 (user-approved commit stop, record at 4b146110).
Run on it: just typecheck, just check (Prettier), the affected vitest files (12 files/270 tests, plus render/skill-regions/final-stop/refresh-runtime 4 files/64 tests), and the parity test after the host's refresh:runtime. All green. full verification left to the landing.

p018: stays open. "p018 stays open: a file delivered to a resumed run is in .consumed/ after its stop, whatever its round" in apps/maestro/test/core/channel-rounds-hooks-361.test.ts shows it. Task 360's note line 73 says so.

Version rule for the merge turn: every change under plugins/maestro bumps plugins/maestro/.claude-plugin/plugin.json, patch here. The branch has 0.16.127 (a bump from 0.16.126). If the default branch moved past that, the host re-applies the patch bump on top.

Host-run changes: the branch changes .claude/scripts/**, .claude/skills/**, .claude/maestro.json (runtimeVersion) and plugin source, so the merge needs the user's recorded answer (host-run-change).

Findings / follow-ups:
- The template's fallback line still ends with "recording each step with plan-step" after the new up-front pending call. An orchestrator could count the same loop-back twice, which only skips a round number (harmless under F2). Worth tightening in a follow-up.
- The scribe-lane overwrite and the SubagentStop gap-report move are tested only at the roundFileName/writeStamp level, not end to end. The interactions pane has a type check only.
- The scribe agent's graph reports 1 stale vertex for agents-view after apply.

Post-mortem: p048 (the scribe loop-back asked for a test that already existed), p049 (the scribe lane received reviewer.2.md; check against F3's .1.md rule).

Suggested ticket changes: none.
