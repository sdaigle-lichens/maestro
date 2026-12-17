# Question q052: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md

- Task: 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md
- Question file: /tmp/claude-501/q327-repro.md
- Written: 2026-12-17T15:03:58.193Z
- From session: containerized-workers-327

# Task 327: reproducing the sandbox refusal

This worker runs in a Docker container. It has no host Bash sandbox and no ~/.config/maestro/launches, so it cannot reproduce the close-worker refusal "from a sandboxed session" itself.

What I need decided: how should the first acceptance criterion (the confirmed cause, reproduced from a sandboxed session) be met?

What I would otherwise assume: @backend confirms the cause statically (the project's .claude/settings.json sandbox.filesystem.allowRead has no entry for ~/.config/maestro/launches, while merge-trust reads it, and the sandbox denies reads under the home folder). It then hands you or the user one exact host command to run in a sandboxed host session (for example, from the manager pane: node .claude/scripts/maestro-epic.cjs close-worker ... or a plain `ls ~/.config/maestro/launches` in the sandboxed Bash) to confirm the denial before any change, and again after the fix.
