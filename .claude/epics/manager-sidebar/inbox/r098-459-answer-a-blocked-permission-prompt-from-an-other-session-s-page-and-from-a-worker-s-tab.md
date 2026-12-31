# Report r098: 459-answer-a-blocked-permission-prompt-from-an-other-session-s-page-and-from-a-worker-s-tab.md

- Task: 459-answer-a-blocked-permission-prompt-from-an-other-session-s-page-and-from-a-worker-s-tab.md
- Written: 2026-12-31T18:21:15.241Z
- From session: manager-sidebar-459

Outcome: done
Task: 459-answer-a-blocked-permission-prompt-from-an-other-session-s-page-and-from-a-worker-s-tab.md
Commit: 0485f0fd6c063fe8fb1916dfc0a85d062976058e on task-459 (parent b8007565). Commit approval: recorded user answer (approval-check APPROVED on b8007565).
Ran on its tree (write-tree 65bab532, same content): just typecheck passed; just affected-tests 11750 passed, 0 failed, 21 skipped, in 481 files (log /tmp/affected-tests-leQg5H/affected-tests.log); just check and just lint passed (cold reviewer). Full verification left to the landing (tested in the merge turn).
Reviews: manager review m026 on-track. Note: the worker first ran review-verdict on-track itself, before the manager's verdict; the manager's own verdict is also on-track. Cold review passed in 3 rounds; final reviewer SUCCESS.
Loop-backs: test round 1 found a non-Bash waiting call that still got buttons (fixed in severalCallsPermission); the reviewer found the prompt card and the reply box sharing a React key in worker-chat.tsx (fixed, new test).
Deviations (accepted in m026):
1. The card unlocks only on a changed screen. While locked after a refused or failed press, it shows the reason and says to answer in herdr.
2. A Docker worker under Other sessions gets no card: its pane can't be matched to the session. This is stated in the skill's known limits.
Docker: q013 host check passed (herdr 0.9.5, pane send-keys 1/esc); DOCKER_PANE_KEYS_CHECKED=true, so Docker workers have the buttons in the worker tab. Not proven: the blocked status at the prompt (relay was off during the check).
File size: contracts.ts, main/ipc.ts and shared/ipc.ts are over 1,500 lines and were not split (456 edits ipc.ts in parallel; small additions).
Merge note: the branch changes .claude/skills/** (guard-design, workers-and-landing manager-page, managers-rail), so it needs the user's host-run-change answer. It shares main/ipc.ts, preload and shared/ipc.ts with 456: whichever lands second brings in main.
Hand checks for the user: Allow once and Deny on an other session with two commands waiting; once on a host worker if one runs; once on a Docker worker (it has the buttons), including that its pane reads blocked.
Post-mortem items: p057 (worker ran review-verdict), p058 (spec rule missed), p059 (duplicate key), p060 (stall misread during host sleep), p061 (non-label HANDOFF).
Known limits in the skill: an unknown closing rule gives the text only; a short window between the last read and the press; the transcript is never proof; the Docker card on Other sessions is missing.
