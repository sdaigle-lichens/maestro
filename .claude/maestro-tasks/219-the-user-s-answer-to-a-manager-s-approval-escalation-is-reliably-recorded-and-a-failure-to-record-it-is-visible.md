# The user's answer to a manager's approval escalation is reliably recorded, and a failure to record it is visible

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When an epic manager escalates a worker's stop to the user (approval-escalate, then an AskUserQuestion carrying the approval-escalation marker), the user's Approve or Reject answer must be written as the signed user approval record that the worker's approval-check reads. It must never fail silently.

Observed (containerized-workers, task 216, commit stop, 2026-12-02): the manager ran approval-escalate --reason suite-not-green for the commit stop at e84b315c35aac8d37c90729f84bc4566c951b949, then asked the printed question exactly, with the marker, options Approve and Reject and no answers. The user picked Approve. The worker's approval-check then printed NOT APPROVED (missing), and the manager's own approval-check for the same task, stop and commit printed the same. A second escalation and question for the same stop failed the same way, so it reproduces every time. The fallback approval-request --unreachable is refused for a worker under manager_approval, so the user had to commit by hand on the host.

Verified: the recording runs in the human-review gate hook on PostToolUse(AskUserQuestion), through the plugin script and its project mirror. It returns early in several places and swallows every error in a catch, so no reason is ever shown. Already ruled out: the manager session's stored name (maestro-mgr-c1a9c94e) matches the epic's recorded manager, and the question carried the marker. Unverified candidates to check first: the shape of Claude Code's AskUserQuestion tool_response on the PostToolUse event in current Claude Code versions (the answer parser may not find the answer text); the worker's launch-time manager_approval and approvals_in_manager values as read by the recording path (the worker's own guidance said the user answers in the manager session); whether the project-local copy and the plugin copy both stand down (hook arbitration) for the PostToolUse registration; and the record writer itself (keys, approvals folder).

Fix the root cause, and make a failure visible: when an escalation question was answered but no record could be written, the hook says so in the manager session (for example as additional context or a system message naming the reason), so the manager tells the user and offers the worker-pane fallback instead of telling the worker an answer is recorded. Also update the maestro-manager skill: after asking, the manager confirms with approval-check before replying to the worker, and only then says an answer is recorded.

Also: tests that feed the hook the real current PostToolUse payload shape (captured from Claude Code, with a fixture) and assert the record is written and approval-check accepts it, plus a test of each early return's visible message; a plugin version bump (patch); regenerated libs and .claude/scripts mirrors; the maestro-architecture skill updated where it describes the recording.

## Acceptance criteria

- [ ] The cause of the 216 failure is named, confirmed against the real PostToolUse payload Claude Code sends
- [ ] An Approve or Reject answer to a marked escalation question in the manager session writes the signed user record, and the worker's approval-check accepts it for that exact task, stop and commit
- [ ] Every case where an answered escalation is not recorded tells the manager session why, and nothing is reported as recorded when it is not
- [ ] The maestro-manager skill has the manager confirm with approval-check before telling the worker an answer is recorded, and fall back to the worker's pane (approval-request --unreachable) when it is missing
- [ ] No session can write or forge a user record through the fix; the approval guard's protections are unchanged
- [ ] Tests use a captured current payload fixture; the full suite is green; the plugin version is bumped (patch), libs regenerated, parity passes

## Touched surfaces

- plugins/maestro/scripts/maestro-human-review-gate.js and its .claude/scripts mirror
- apps/maestro/src/core/manager-approval.ts, plugin-entries and generated plugins/maestro/scripts/lib/*.cjs, .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/skills/maestro-manager/SKILL.md, .claude/skills/maestro-architecture
- tests under apps/maestro/test
- version and libs overlap 217, 218, 213 and multi-epic-coordination 212: merges after 216; whoever merges second rebases and rebuilds

## Blocked by

- `216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md`

## Manager direction

m026 (round 1), on-track, with three points:

1. **Removing the config gate on the recording path is acceptable on one condition:** a user record is still written only for a stop that has a pending escalation created by `approval-escalate` for that exact task, stop and commit. `approval-escalate` must itself refuse a task whose worker has no manager route (neither manager_approval nor approvals_in_manager recorded at launch). If that does not hold, keep a gate equivalent to it. A likely explanation for the 216 failure is exactly this gate disagreeing with the route (on the host, approval-check named the approvals-in-manager route, while the worker named manager_approval). Say in the done report whether that is the cause you found.
2. **The fallback must work for a manager-approval worker.** In the 216 incident `approval-request --unreachable` was refused for a worker under manager_approval ("only the manager's record settles the stop"), so the skill's fallback was a dead end and the user had to commit and merge by hand. The skill's fallback must name a path that works for both routes. Choosing that path is yours; the user must never be left with only a hand commit.
3. **The root cause stays open until confirmed live.** No payload could be captured in the container, so the visible failure message is how it gets confirmed. The done report gives exact steps for the manager and the user to run one live escalation after the merge (escalate, answer, `approval-check`) and to read the message if it fails.
