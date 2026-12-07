# Report r114: 257-maestro-update-s-own-scripts-pass-the-approval-guard-from-an-ordinary-session-so-the-update-runs-unattended-apart-from-its-intended-questions.md

- Task: 257-maestro-update-s-own-scripts-pass-the-approval-guard-from-an-ordinary-session-so-the-update-runs-unattended-apart-from-its-intended-questions.md
- Written: 2026-12-07T02:11:09.149Z
- From session: containerized-workers-257

Done report: 257-maestro-update-s-own-scripts-pass-the-approval-guard-from-an-ordinary-session-so-the-update-runs-unattended-apart-from-its-intended-questions.md

Outcome: task 257 implemented and committed on task-257 as fd40f5e055ff19f7adb9e0a73a2d7a6e864912d2.
Verified: full suite (just verify) green on this tree: 310 files, 6075 passed, 14 expected fail, 6 skipped, 0 failed; parity test green after the user ran refresh:runtime for the worktree. Diff since the verified run: commit only (the tree was verified uncommitted with identical content).

What changed: approval-guard.ts exempts maestro-sandbox-allow.cjs and maestro-install.js from the file-reading rule only when the file run is byte-identical to the shipped copy AND resolves to the shipped path (beside the guard, parent, lib, or the installed plugin's scripts folder from installed_plugins.json). Copies/edited files are still judged by text. Epic CLI rule, approve/approval-escalate, recording hook and record writers unchanged. Both denials reproduced first in a test (sandbox-allow refused as 'command', installer as 'recorder'). 21 new tests. Plugin 0.16.29. Docs: maestro-architecture SKILL.md and sub-concepts/hooks.md.

--apply stays the user's: the guard no longer judges it (exemption is by file); what stops it is (1) Claude Code's sandbox always refuses writes to .claude/settings*.json (not asserted in a test, it is Claude Code's behaviour), (2) no excludedCommands entry names the script and settings.json has no allow rule for it (tested), (3) maestro-update and maestro-install skills say never run --apply and show it only as the user's '!' command (tested). A copied/edited script run with --apply is still refused (tested).

maestro-update steps checked from an ordinary session:
- 1 sandbox-allow dry run: runs unattended (fixed)
- 1 herdr opt-in question: asks the user by design
- 1 '! applyCommand': asks the user by design (--apply never run by the session)
- 1 herdr.declineCommand: runs unattended (gitignored record)
- 2 installer: guard passes now; writes .claude/scripts and settings files so it needs the sandbox excludedCommands entry from step 1, else the skill hands a '!' command. Blocked by the sandbox, not the guard.
- 3 render: runs unattended
- 4 agent-forks list/diff: run unattended; update: guard passes, writes .claude/agents (sandbox-protected, relies on the allow entry), choice update/keep/detach asked by design
- 5 stale-refs: runs unattended (reports unconfirmed if settings unreadable)
- 6 herdr line, 7 formatter lines: run unattended (report only)
- 8 workflow-drift: runs unattended
- 9 report: runs unattended

Findings: a project-local guard copy needs installed_plugins.json to name the plugin folder, else it judges both scripts by text (still denies). Not covered: the sandbox's own refusal could not be executed here. Post-mortem: none material (backend HANDOFF line had trailing prose and returned no payload block; scribe found the hooks.md edit claim in the ticket was not yet made).
Suggested ticket changes: none. Merge request follows separately.
