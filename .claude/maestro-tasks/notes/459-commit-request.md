# Commit request, task 459

Commit on branch task-459, in worktree /Users/samuel-d/Documents/gits/maestro-task-459, on top of b8007565.

## Message
feat(maestro): answer a blocked permission prompt from an other session's page and a worker's tab (459)

A blocked other session or worker shows the Claude Code permission prompt read from its pane,
with Allow once and Deny when the screen ends with a recorded prompt block. New channel
sessions:answer (typed session ref, allow|deny, seen screen; no pane id). With several calls
waiting, only a Bash prompt whose whole command matches exactly one waiting Bash call gets
buttons, on every page. Answer order: target, transcript, uncached pane re-lookup, screen
last, closing-block compare, re-recognise, press. Docker workers press via herdr pane
send-keys (host check q013 passed). Approve, reject and question menus stay manager only.

## Files (staged by path)
M .claude/maestro-tasks/notes/permission-prompt-screen.md
 M .claude/skills/guard-design/SKILL.md
 M .claude/skills/guard-design/guarded-files.txt
 M .claude/skills/workers-and-landing/sub-concepts/manager-page.md
 M apps/maestro/.claude/skills/managers-rail/SKILL.md
 M apps/maestro/src/core/checked-send.ts
 M apps/maestro/src/core/contracts.ts
 M apps/maestro/src/core/herdr-client.ts
 M apps/maestro/src/core/live-sessions.ts
 M apps/maestro/src/core/manager-menu.ts
 M apps/maestro/src/core/manager-page.ts
 M apps/maestro/src/core/session-reply.ts
 M apps/maestro/src/core/worker-conversation.ts
 M apps/maestro/src/main/ipc.ts
 M apps/maestro/src/main/session-logs.ts
 M apps/maestro/src/preload/index.ts
 M apps/maestro/src/renderer/src/components/manager-menu-card.tsx
 M apps/maestro/src/renderer/src/components/worker-chat.tsx
 M apps/maestro/src/renderer/src/dev-stub/session-log.ts
 M apps/maestro/src/renderer/src/routes/session.$id.tsx
 M apps/maestro/src/renderer/src/utils/manager-worker-tabs.ts
 M apps/maestro/src/shared/ipc.ts
?? apps/maestro/src/core/session-prompt.ts
?? apps/maestro/src/renderer/src/components/prompt-card.tsx
?? apps/maestro/src/renderer/src/utils/session-prompt.ts
?? apps/maestro/test/core/manager-several-459.test.ts
?? apps/maestro/test/core/session-prompt-459.test.ts
?? apps/maestro/test/core/session-prompt-worker-459.test.ts
?? apps/maestro/test/renderer/session-prompt-459.test.ts
?? apps/maestro/test/renderer/session-prompt-card-459-dom.test.ts
?? apps/maestro/test/renderer/worker-chat-keys-459-dom.test.ts

## Checks on this tree (write-tree 65bab532)
- `just typecheck`: passed.
- `just affected-tests`: 11750 passed, 0 failed, 21 skipped, in 481 files.
- `just check` and `just lint`: passed (cold reviewer).
- Full verification is left to the landing (the `tested` run in the merge turn).

## Reviews
- Manager review m026: on-track. (The worker first recorded this verdict itself, by mistake.)
- Cold review: passed, 3 rounds.
- Final reviewer: SUCCESS after the duplicate-key fix.

## Deviations (accepted in m026)
- The card unlocks only when the screen changes. While it is locked after a refused press, it shows the reason and says to answer in herdr.
- A Docker worker under Other sessions gets no card.

## Note for the merge
The branch changes `.claude/skills/**` (the guard-design, workers-and-landing and managers-rail skills), so the merge needs the user's recorded answer (host-run-change).
