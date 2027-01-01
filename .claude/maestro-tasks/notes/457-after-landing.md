# Task 457: after the landing

## Live check: hand-back gate in a Docker worker

The gate already refused a wrong label on a Docker worker's layout; no fix was needed. The test runs the real script on that layout. It does not prove that Claude Code calls the hook in a container.

In the first Docker worker started after the landing:
1. Have a workflow subagent end its hand-back once with `HANDOFF: done`.
2. Expected: the `SubagentHandback` call is denied, and the denial lists the accepted labels.
3. Expected: `handback_refusals` appears in that worktree's `.claude/maestro_sessions/<id>/session.json`.

If either is missing, the hook does not run in the container: open a task.

## pnpm 12.10.1, `pnpm store path`

- No variable, or `npm_config_store_dir` alone: `/Users/samuel-d/Documents/gits/.pnpm-store/v11` (the default; the old name is ignored).
- Both variables set to `/pnpm-store`: `/pnpm-store/v11`.

## Follow-up work, not queued yet

- Host worker's merge turn: `advance-branch --worktree` prints the path unquoted. With a space or a quote in it, the command breaks and does not match the spelling in `sandbox.excludedCommands`. Left out of 457, whose ticket keeps the host turn unchanged.
- After a late hand-back, `next` prints `NEXT: SendMessage <id>` without the `deliver:` part, so the resumed agent is not told about its payload. Only `maestro-resume-target.cjs` calls `stampLateHandback`; `next` in `maestro-task-status.cjs` does not. Older than 457; the route and label are right.
- A receiver newly started after a late hand-back gets its payload as a path, not inline as on time.
- Wording only: when the resume check runs before `handoff-issues`, a late missing payload reads "The loop-back to ..." with no verdict and no "routed X -> Y". It still blocks and names the file.
- Desktop log view, late hand-back: the interim stop's own line still says there was no hand-back, and the run card keeps the interim text as its output.
- `session-state-451-cli-4.test.ts`: its helper once ended a clean run with an unhandled `write EPIPE` (it writes to a child that may have exited). Not changed by 457.
- After `handoff-issues` clears a missing payload, `next` advances even if the file was never written (late and on time; not introduced by 457).
- A literal `HANDOFF: success` with no verdict still routes as success (late and on time; not introduced by 457).
- Same command as the first point, path with `@`, `+`, `=`, `:` or `,`: the exclusion is quoted, the printed text is not.
