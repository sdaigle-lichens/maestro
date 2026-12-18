// RECONSTRUCTED fixture (task 357). The note .claude/maestro-tasks/notes/p035-task-notification.txt,
// meant to hold a real task-notification copied from post-mortem p035's host session, was missing when
// this task started (checked in the task worktree and the main checkout). This text is rebuilt from the
// shape Claude Code uses for a background agent's notification: the report is the <result> body, and its
// last line ends `HANDOFF: <label></result>` with no newline before the closing tag. The <summary> quotes
// an older HANDOFF line on purpose: it must never be read as the hand-back.

/** A background agent's task-notification whose report ends `HANDOFF: <label></result>`. */
export function p035TaskNotification(taskId: string, label: string, summaryQuote = "HANDOFF: tests failed"): string {
  return [
    "<task-notification>",
    `<task-id>${taskId}</task-id>`,
    "<tool-use-id>toolu_01Hx7cQe2bVd9KmN4rT8sLpA</tool-use-id>",
    "<status>completed</status>",
    `<summary>Agent "Implement the task" completed; an earlier run ended ${summaryQuote}</summary>`,
    "<result>Implemented the change.",
    "",
    "```json",
    '{ "subagent": "backend", "verdict": "SUCCESS" }',
    "```",
    "",
    `HANDOFF: ${label}</result>`,
    "<usage>total_tokens: 81234",
    "tool_uses: 42",
    "duration_ms: 512345</usage>",
    "</task-notification>",
  ].join("\n");
}
