// Bundle entry for plugins/maestro/scripts/lib/maestro-stop-instructions.cjs (`373`).
//
// `maestro-task-status.cjs stop <name> [--full]` prints an orchestrator stop's full instructions the
// first time a run reaches it and one reminder line after that. The text is `stop-instructions.ts`'s
// `renderStop`; this entry reads its context: the session's active task, the task's epic, the approval
// settings RECORDED for the task's worker at launch (`recordedWorker`, never the live maestro.json) and
// `MAESTRO_WORKER_RUNTIME`. It writes nothing itself: the CLI writes the returned session state.

import { epicOfTask, recordedWorker } from "../epics.js";
import { planOf } from "../plan.js";
import {
  isStopName,
  markStopShown,
  renderStop,
  stopShownAt,
  STOP_NAMES,
  type StopContext,
} from "../stop-instructions.js";
import { isRuntimePart, renderRuntime, RUNTIME_PARTS } from "../runtime-instructions.js";
import type { MaestroSession } from "../types.js";
import { isContainerWorker } from "../docker-worker.js";

export {
  STOP_NAMES,
  isStopName,
  renderStop,
  stopCommand,
  stopReminder,
  stopShownAt,
  markStopShown,
  type StopName,
  type StopContext,
} from "../stop-instructions.js";

export {
  RUNTIME_PARTS,
  isRuntimePart,
  renderRuntime,
  runtimeCommand,
  type RuntimePart,
} from "../runtime-instructions.js";

/** The context a stop is rendered for. A tracker or epic state that cannot be read leaves a value unknown. */
export function stopContextFor(
  projectRoot: string,
  task: string | null,
  env: Record<string, string | undefined>
): StopContext {
  const container = isContainerWorker(env);
  let epic: string | null = null;
  let managerApproval: boolean | null = null;
  let approvalsInManager: boolean | null = null;
  if (task) {
    try {
      epic = epicOfTask(projectRoot, task);
      const worker = epic ? recordedWorker(projectRoot, task) : null;
      if (typeof worker?.manager_approval === "boolean") managerApproval = worker.manager_approval;
      if (typeof worker?.approvals_in_manager === "boolean") approvalsInManager = worker.approvals_in_manager;
    } catch {
      // Unknown: every variant is printed.
    }
  }
  return { task, epic, container, managerApproval, approvalsInManager };
}

export type StopRun = { ok: true; output: string; state: MaestroSession | null } | { ok: false; error: string };

/**
 * `stop <name> [--full]`. The full text when this run's plan has not recorded the stop yet, `full` is
 * set, or no plan is recorded (then nothing is recorded either); else the reminder line. `state` is the
 * session state to write back, or null when nothing changed.
 */
export function runStop(input: {
  projectRoot: string;
  state: MaestroSession;
  env: Record<string, string | undefined>;
  name: string | undefined;
  full: boolean;
  nowIso: string;
}): StopRun {
  const { name } = input;
  if (!isStopName(name))
    return {
      ok: false,
      error: `${name ? `"${name}" is not a stop` : "stop needs a name"}: one of ${STOP_NAMES.join(", ")}`,
    };
  const task = typeof input.state.active_task === "string" && input.state.active_task ? input.state.active_task : null;
  const ctx = stopContextFor(input.projectRoot, task, input.env);
  const plan = planOf(input.state);
  // The printed stops count for this task's run only: a new `--task` on a kept plan prints in full again.
  const shownAt = plan && !input.full ? stopShownAt(plan, name, task) : null;
  const output = renderStop(name, ctx, shownAt);
  if (!plan || shownAt) return { ok: true, output, state: null };
  const next = markStopShown(plan, name, input.nowIso, task);
  return { ok: true, output, state: next === plan ? null : { ...input.state, plan: next } };
}

/**
 * `374`: `runtime <worker|merge>`. The rules of that part for this session's runtime, chosen by
 * `MAESTRO_WORKER_RUNTIME` (`docker`: the containerized worker's; anything else: the host's). Stateless:
 * it prints the whole text every time and records nothing.
 */
export function runRuntime(input: {
  env: Record<string, string | undefined>;
  part: string | undefined;
}): { ok: true; output: string } | { ok: false; error: string } {
  const { part } = input;
  if (!isRuntimePart(part))
    return {
      ok: false,
      error: `${part ? `"${part}" is not a runtime part` : "runtime needs a part"}: one of ${RUNTIME_PARTS.join(", ")}`,
    };
  return { ok: true, output: renderRuntime(part, isContainerWorker(input.env)) };
}
