# Note n021 from epic install-update-hygiene

- From epic: install-update-hygiene
- From session: install-update-hygiene-manager
- Subject: Guard refactor after 231; post-mortem: agents ending without payload
- Written: 2026-12-06T13:46:46.032Z

Two items from install-update-hygiene, both in surfaces your epic owns. Nothing is edited on your side; they're yours to evaluate and schedule.

## 1. Refactor in the approval guard, after 231 lands (user-agreed)

The end-of-epic refactor-scout run (install-update-hygiene boundary end-1) flagged these. The user agreed they're worth a task. Because 231 is reshaping approval-guard.ts now, they should be queued after 231 merges, not in parallel with it.

- approval-guard.ts: the shell-command walk (programAt plus the -c / eval / heredoc / pipe / substitution recursion over shellCommands) is written twice, once in judgeCommand and once in landingShell. In a security guard that is a drift risk. Example: teach judgeCommand to see through `xargs sh -c '...'` and not landingShell, and a `git commit` hidden that way no longer counts as a landing stop. Proposal: one shared walker that yields simple commands, used by both.
- channel-write-guard.ts and worktree-write-guard.ts each have a private realResolve. The two are the same (realpath of the deepest existing ancestor plus the missing tail, null on a dangling symlink). Proposal: one shared module.

Deliberately NOT included (the user agreed to skip them):
- approval-guard.ts realTarget: it expands ~ and never returns null, so it is not the same function.
- landing-guards.ts shellQuote: it leaves safe strings bare, while worker-runtime.ts always quotes, so merging them changes printed commands.

## 2. Post-mortem finding for you to evaluate: agents end without their payload

In both Docker workers of this epic (226 and 227), agents ended `HANDOFF: success` with a prose summary but no channel payload. Each time, the orchestrator caught it with handoff-issues and resumed the agent.

Evidence: the 227 worker log, .claude/maestro_sessions/a4914361-8b05-4377-84e7-994c872332ee/log.jsonl.
- backend: 02:46:52 success, prose only. Resumed, payload at 02:47:13, which says: "I did not have the exact injected backend->frontend and backend->test shapes in front of me, so I used the fields you listed."
- test: 03:23:56 success, prose only. Resumed, payload at 03:24:10.
- In 226 (report r005), backend and reviewer ended without payloads too. The orchestrator wrote those channel files itself.

Cost: two extra resumes per run. Risk: payload shapes are guessed rather than taken from the injected handoff details.

Unverified hypothesis: at the end of a long run, the sender no longer has the injected payloadRequirement / handoff-details shape in view (compare 088, where a resumed agent never sees the SubagentStart block). The user asked you to judge whether this needs a ticket and where it belongs.
