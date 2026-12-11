# Question q036: 256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md

- Task: 256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md
- Question file: /tmp/claude-1000/q256-relay.md
- Written: 2026-12-11T18:55:33.115Z
- From session: containerized-workers-256

# Please relay a follow-up to the code-graph manager (task 256)

The user opened the code-graph manager and asked that you message it. I cannot reach it from the container. Please send it this:

From task 256 (epic containerized-workers, merged as bad1c003):
- Cause confirmed from code: a Docker worker starts with cwd and CLAUDE_PROJECT_DIR both set to the main checkout. code-graph resolves its project root from --root, then CLAUDE_PROJECT_DIR, then cwd, and prefers cwd only when it is already inside a linked worktree. So a bare stamp command stamps main against main's HEAD.
- Ask for code-graph: resolve the root from the worktree recorded in session.json, or have the launcher start workers with the worktree as cwd. Maestro's side now sets MAESTRO_WORKER_WORKTREE and tells agents to pass --root <worktree>.
- Not fixed on our side: the Stop/SubagentStop hook in the manager session still stamps the main checkout against main's HEAD (their task 094's territory).

Also: the user says they ran the host merge command themselves.
