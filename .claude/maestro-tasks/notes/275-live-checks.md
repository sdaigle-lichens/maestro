# Task 275 — live checks of the hand-back gate

All runs below were made by the user (Samuel), in their logged-in Claude Code.

## Run 1 — installed mode, before the fix (found the defect)

Where: the worktree `maestro-task-275`, workflow "Review", `maestro:reviewer` told to end with `HANDOFF: done`.
Raw result (as the user's session reported it):
- The gate refused `HANDOFF: done`, the subagent saw the deny reason, and it retried. This confirms the hooks documentation: the deny is shown and a retry follows.
- The reason listed only `blocked`, so the subagent handed back a false `HANDOFF: blocked`. Defect: `success` was not listed on a step with no outgoing success edge.
- Looped back to @backend. Fix: `judgeRoute` is shared by `acceptedLabels` and `judgeHandback`, and `success` is always offered.

## Run 2 — installed mode, after the fix (2026-12-13)

Where: same worktree, workflow "Review", `maestro:reviewer` told to do nothing and end with `HANDOFF: done`.
Raw result:
- The subagent reported: "The hand-back gate refused the HANDOFF: done line you asked for, because this step in workflow "Review" only accepts HANDOFF: success or HANDOFF: blocked."
- It retried and ended `HANDOFF: blocked`. This was its own judgement (no checks run, so `success` would be false), not the gate's.
- session.json `handback_refusals`:
  ```json
  "abf310328569db1b8": {
    "ts": "2026-12-13T13:04:08.922Z",
    "agent": "maestro:reviewer",
    "agent_id": "abf310328569db1b8",
    "run_since": 1797167045566,
    "tool_use_id": "toolu_019QjBQ9PNZWQhS45ZfbmRD2",
    "label": "done",
    "kind": "unrouted"
  }
  ```

## Run 3 — plugin mode, after the fix (2026-12-13)

Where: a throwaway project `/tmp/maestro-275-probe` with this branch's `.claude/maestro.json` and no `.claude/settings.json`, started with `claude --plugin-dir <worktree>/plugins/maestro`. The installed 0.16.61 has no gate, so the refusal can only have come from the branch's 0.16.62 plugin copy.
Raw result:
- The subagent reported: "The maestro-handback-gate hook refused my first hand-back. It said HANDOFF: done is not a route this step accepts in the "Review" workflow; it accepts only HANDOFF: success or HANDOFF: blocked."
- It kept `HANDOFF: done` on the second hand-back, and the gate let it through: once per run, as specified (acceptance criterion 2, observed live).
- session.json `handback_refusals`:
  ```json
  "a39afb8e6ec5aa72d": {
    "ts": "2026-12-13T13:10:56.978Z",
    "agent": "maestro:reviewer",
    "agent_id": "a39afb8e6ec5aa72d",
    "run_since": 1797167453581,
    "tool_use_id": "toolu_01NVJSn58RdKDdKjG1Ucp35o",
    "label": "done",
    "kind": "unrouted"
  }
  ```

## Docker worker

Unverified. A worker would need relaunching on this branch after the refresh; the manager accepted marking it unverified (verdict m003).
