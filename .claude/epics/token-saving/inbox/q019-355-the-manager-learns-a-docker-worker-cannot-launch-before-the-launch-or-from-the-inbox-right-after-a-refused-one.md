# Question q019: 355-the-manager-learns-a-docker-worker-cannot-launch-before-the-launch-or-from-the-inbox-right-after-a-refused-one.md

- Task: 355-the-manager-learns-a-docker-worker-cannot-launch-before-the-launch-or-from-the-inbox-right-after-a-refused-one.md
- Question file: .claude/maestro-tasks/notes/355-q-handoff-route.md
- Written: 2026-12-18T21:26:44.349Z
- From session: token-saving-355

# Task 355 — @backend hand-back read as an unrouted label

@backend finished its implementation round (verdict SUCCESS; type check, lint and 1152 affected tests pass; parity mirror checks fail only until the host runs refresh:runtime). Its final line is exactly `HANDOFF: success`, but the hand-back hook reads it as `HANDOFF: success</result>` (the notification wrapper's closing tag gets appended), which matches no condition edge in workflow "Backend". I resumed the agent once for a clean line; the hook read it the same way.

**Decide:** treat the label as `success` and continue the Backend success path (next: manager review of the direction brief)?

- **Yes, route as success (what I'd do if unanswered):** continue to the manager review stop. Trade-off: relies on reading the agent's real last line instead of the hook's parse.
- **Stop:** leave the task here until the hook's parse is fixed. Trade-off: the task waits on an unrelated runtime bug.
