# Question q006: 442-the-manager-page-has-a-tab-for-each-ongoing-worker-showing-its-chat.md

- Task: 442-the-manager-page-has-a-tab-for-each-ongoing-worker-showing-its-chat.md
- Question file: .claude/maestro-tasks/notes/442-the-manager-page-has-a-tab-for-each-ongoing-worker-showing-its-chat.question.md
- Written: 2026-12-30T03:55:03.224Z
- From session: manager-sidebar-442

# 442: two cold-review doubts (no blocker found)

Blocked: nothing yet. @test is running in parallel. An answer that needs a code change loops back to @backend before @reviewer.

1. A worker's first prompt is sent by the launcher without the "[manager message]" prefix, so it passes isUserReply and shows as the user's message in the worker tab. Manager direction: "only a proven human message as the user's". Options:
   a) Label the first launcher prompt as unattributed or "launch prompt", never the user's. This is a small core change in worker-conversation / manager-absorbed, plus tests.
   b) Keep it as the user's, since the user approved the launch, and name it as a known limit.
   My pick: a. If unanswered, I assume a.

2. A worker's recorded pane comes from epic state, which workers can write. If a worker records the manager's own pane, its tab shows the manager's chat. This is display only, nothing can be sent, and the shared-pane check already covers other workers. Options:
   a) Also refuse a pane that is the manager's own pane (one more refusal plus a test).
   b) Name it as a known limit.
   My pick: a, because it is cheap. If unanswered, I assume a.
