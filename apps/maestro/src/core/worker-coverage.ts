// `398`: the one lookup of a containerized worker's task and question coverage, from the moment it starts.
// A Docker worker's start skills run in orchestrator Step 1, before it claims its task, so its session state
// names no task yet. The launcher sets `MAESTRO_WORKER_BRANCH` (`task-NNN`) for every container; this reads
// the task from that variable alone (never from the current git branch, which the worker can switch), and
// coverage as `questionsGoToManager` decides it. Shared by the Step 1 line (`maestro-step1-gates.cjs`) and
// the worker-question hook (`maestro-worker-question-gate.js`), so the two can never disagree.

import fs from "node:fs";
import path from "node:path";

import { questionsGoToManager } from "./epics.js";
import { gateProjectConfig } from "./gate-project.js";
import { isReviewFile } from "./human-review-gate.js";
import { tasksDirFor } from "./tasks.js";
import { isContainerWorker, WORKER_BRANCH_ENV } from "./worker-runtime.js";
import { taskNumber } from "./worktree.js";

type Env = Record<string, string | undefined>;

/**
 * The task file named by the launcher's `MAESTRO_WORKER_BRANCH` (`task-NNN`): the one regular `NNN-*.md` file
 * in the main checkout's tasks folder (review files excluded). No variable, a value of another shape, no match
 * or several matches give null: the task is not established, and nothing is guessed.
 */
export function workerTaskFromBranch(projectRoot: string, env: Env = process.env): string | null {
  const m = /^task-(\d+)$/.exec(String(env[WORKER_BRANCH_ENV] ?? "").trim());
  if (!m) return null;
  const n = m[1] as string;
  const dir = tasksDirFor(projectRoot);
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const matches = names.filter((name) => {
    if (!name.endsWith(".md") || isReviewFile(name) || taskNumber(name) !== n) return false;
    try {
      return fs.lstatSync(path.join(dir, name)).isFile();
    } catch {
      return false;
    }
  });
  return matches.length === 1 ? (matches[0] as string) : null;
}

/**
 * What a worker's questions are, before or after its claim:
 * - `host`: not a container worker; never covered.
 * - `unknown`: a container whose task cannot be established (`workerTaskFromBranch`); today's behaviour.
 * - `refused`: the task is known but the trusted config is refused (`gateProjectConfig`); coverage cannot be
 *   established. A gate denies; a text keeps today's words.
 * - `known`: the task and whether `questionsGoToManager` covers it.
 */
export type WorkerCoverage =
  | { kind: "host" }
  | { kind: "unknown" }
  | { kind: "refused"; task: string; reason: string }
  | { kind: "known"; task: string; covered: boolean };

export function workerCoverage(projectRoot: string, env: Env = process.env): WorkerCoverage {
  if (!isContainerWorker(env)) return { kind: "host" };
  const task = workerTaskFromBranch(projectRoot, env);
  if (!task) return { kind: "unknown" };
  const gate = gateProjectConfig(projectRoot);
  if ("refused" in gate) return { kind: "refused", task, reason: gate.refused };
  const cfg = gate.config as Parameters<typeof questionsGoToManager>[2];
  return { kind: "known", task, covered: questionsGoToManager(projectRoot, task, cfg, true) };
}
