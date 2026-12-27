# TaskCreate validation

`maestro-validate-tasks.js`, a `PostToolUse` hook on `TaskCreate`, compares the tasks the orchestrator creates with the selected
workflow's success path. It is **advisory and never blocks**. Work outside the workflow (running `/code-graph:scribe`, for
instance) trips it; that is expected, not a bug.

A task's step label comes from `metadata.maestro_step`, else a heuristic match of subject/description against the node labels.

- **mismatch**: the label is not a node in the workflow. A task that resolves to no label is silently ignored, and the synthetic
  `mark-task-done` step is accepted and skipped.
- **skipped step**: the step is on the success path but an earlier one has no task yet.

It does nothing without `maestro.json`, a resolvable session or a recorded active workflow, or when the project owns its own
registered copy (`projectOwnsHook`, see `installing-maestro`'s hook-arbitration).

State is `.claude/maestro_sessions/<session_id>/tasks.json`, removed at that session's `SessionEnd`. **Per session, never a shared
path** (`064`): a shared one let one session's `TaskCreate` suppress another's warning. Writes need no lock because `TaskCreate`
only comes from the main orchestrator session, never from parallel subagents.
