// `250`, end to end: the REAL plugin hook (plugins/maestro/scripts/maestro-worker-question-gate.js) runs as a
// child process against a throwaway project, with a containerized worker recorded under manager_approval
// (or not). Covers the refusal text, the approval stops it leaves to the review gate, a host worker, an
// uncovered worker, the user fallback, a session outside a run, and that a failure allows the question.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { addWorker, createEpic, markManagerUnreachable, type WorkerLaunchSettings } from "../../src/core/epics.js";
import { escalationMarker } from "../../src/core/manager-approval.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.resolve(here, "../../../../plugins/maestro/scripts/maestro-worker-question-gate.js");
const SID = "sess-250-hook";
const TASK = "250-hook.md";
const BODY = "# hook\n\n## Acceptance criteria\n\n- it works\n";
const PLAIN = { questions: [{ question: "Which column order?", options: [{ label: "Old" }, { label: "New" }] }] };
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: true, approvals_in_manager: false };

let tmp: string;
let root: string;

/** A Maestro run on TASK (the session's state names the task and its plan), a manager, and the worker. */
function setup(opts: { worker?: WorkerLaunchSettings | null; plan?: unknown } = {}) {
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  createEpic(root, "e1", { manager: "boss" });
  setTaskEpic(root, [TASK], "e1");
  if (opts.worker !== null) addWorker(root, "e1", "w-box", TASK, undefined, opts.worker ?? DOCKER);
  const sess = sessionPathsFor(path.join(root, ".claude"), SID)!;
  fs.mkdirSync(sess.dir, { recursive: true });
  fs.writeFileSync(sess.state, JSON.stringify({ active_task: TASK, ...(opts.plan ? { plan: opts.plan } : {}) }));
}

function hook(input: unknown, env: Record<string, string> = { MAESTRO_WORKER_RUNTIME: "docker" }) {
  const r = runScript([HOOK], {
    input: typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf8",
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SID, ...env }),
  });
  expect(r.status).toBe(0);
  return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
}

const askInput = (tool_input: unknown = PLAIN, extra: Record<string, unknown> = {}) => ({
  cwd: root,
  session_id: SID,
  hook_event_name: "PreToolUse",
  tool_name: "AskUserQuestion",
  tool_input,
  ...extra,
});

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-250-hook-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(root, { recursive: true });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("a covered containerized worker's non-approval question (250)", () => {
  it("is refused, and (`338`) the hook files it for the manager and names the answer-check to run", () => {
    setup();
    const out = hook(askInput());

    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toContain("already filed for the manager as q001");
    expect(out?.permissionDecisionReason).toContain(`answer-check --task ${TASK} --id q001`);
    expect(out?.permissionDecisionReason).not.toContain(`question --task ${TASK} --file`);
  });

  it("is allowed while the workflow's current plan step is a human review stop", () => {
    setup({ plan: { steps: [{ label: "human review", status: "pending" }] } });
    expect(hook(askInput())).toBeNull();
  });

  it("is allowed when it is a commit prompt, a merge prompt or a marked escalation", () => {
    setup();
    const commit = {
      questions: [{ question: "Commit with this message?", options: [{ label: "Yes" }, { label: "No" }] }],
    };
    const merge = {
      questions: [{ question: "Merge 250-hook.md into main?", options: [{ label: "Yes" }, { label: "No" }] }],
    };
    const marked = {
      questions: [
        {
          question: `${escalationMarker(TASK, "commit")} Commit the work?`,
          options: [{ label: "Approve" }, { label: "Reject" }],
        },
      ],
    };
    for (const tool_input of [commit, merge, marked]) expect(hook(askInput(tool_input))).toBeNull();
  });

  it("is allowed once the manager is unreachable and the user was escalated to", () => {
    setup();
    markManagerUnreachable(root, "e1", TASK, true);
    expect(hook(askInput())).toBeNull();
  });
});

describe("the questions the hook leaves alone (250)", () => {
  it("a worker that manager_approval does not cover keeps asking the user", () => {
    setup({ worker: { ...DOCKER, manager_approval: false } });
    expect(hook(askInput())).toBeNull();
  });

  it("a host session keeps asking the user, even for a worker recorded under manager_approval", () => {
    setup();
    expect(hook(askInput(), { MAESTRO_WORKER_RUNTIME: "" })).toBeNull();
  });

  it("another tool is never refused", () => {
    setup();
    expect(hook(askInput(PLAIN, { tool_name: "Bash", tool_input: { command: "ls" } }))).toBeNull();
  });

  it("a session outside a Maestro run is never refused", () => {
    setup();
    const sess = sessionPathsFor(path.join(root, ".claude"), SID)!;
    fs.writeFileSync(sess.state, JSON.stringify({}));
    expect(hook(askInput())).toBeNull();
  });

  it("a payload that is not JSON fails open: the question is allowed", () => {
    setup();
    expect(hook("not json")).toBeNull();
  });
});
