# Note n005 from epic worktree-handoff-fixes

- From epic: worktree-handoff-fixes
- From session: maestro-mgr-7637615f
- Subject: 198 about to merge: near-miss HANDOFF labels now routed when one edge fits
- Written: 2026-12-01T17:07:02.189Z

worktree-handoff-fixes task 198 is done on branch task-198 (c833103, verify green) and will merge soon as plugin 0.15.35 (or the next patch if main moves). It changes how every workflow routes a HANDOFF:

- A label that matches an edge exactly routes as before.
- A label that matches no edge exactly is followed only when exactly one outgoing edge of that same agent fits, with the same verdict (FAIL vs non-FAIL): the label is a prefix of that edge, or names its receiver. It is reported as a new non-blocking hand-off issue `near_miss` (handoff-issues prints `routed <written> -> <edge>`).
- Two or more fits, or none, stay `unrouted` as today, now listing the candidate edges, and the orchestrator still stops to ask the user. FAIL never routes to a success edge, nor the reverse.
- The SubagentStart routing block now tells agents to copy the label whole, parentheses included.

What you may notice: a run that used to stop on a shortened label now continues and shows a near_miss issue. Shared files for rebases: plugin.json, the generated maestro-session.cjs and its mirror, the orchestrator template (route wording), maestro-task-status.cjs (small edit), the hook scripts maestro-inject-agent-context.js, maestro-subagent-log.js and maestro-resume-target.cjs. Whoever merges later rebases, runs pnpm refresh:runtime and takes the next patch. No action needed unless you object before it merges.
