// The condition label on a manager_review node's loop-back edge to the agent that produced the
// work. One constant read by the seed (core, also bundled into the plugin) and the workflow
// canvas (renderer) so a fresh install and an app-added node cannot drift apart.
export const MANAGER_DIRECTION_CHANGE_LABEL = "manager requested direction change";

/**
 * `176`: what a manager's line typed into a worker's pane starts with (`worker-delivery.ts`, `326`'s
 * `send` included). Pane input looks exactly like text the user typed, so the worker recognizes a
 * manager's message by this marker and never counts it as the user's approval. Kept here, in a module
 * that imports nothing, so the stop instructions can name it without carrying the epic code.
 */
export const MANAGER_MESSAGE_MARKER = "[manager message]";

/** `462`: the words the manager's verdict line starts with after the marker (`verdictMessage`). */
export const MANAGER_VERDICT_LINE_HEAD = "Manager review verdict for";

/**
 * `462`: how the typed verdict line for `task` starts in a worker's pane. A container worker waits for
 * this line, never for any other manager message, then confirms the verdict with `review-verdict`.
 */
export function managerVerdictLineStart(task: string): string {
  return `${MANAGER_MESSAGE_MARKER} ${MANAGER_VERDICT_LINE_HEAD} ${task}`;
}
