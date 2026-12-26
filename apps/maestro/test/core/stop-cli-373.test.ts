// 373: `maestro-task-status.cjs stop <name> [--full]` end to end: the project copy the orchestrator runs,
// installed into a temp project and spawned with a pinned HOME and session id. The full body prints on a
// run's first call of a stop and the reminder after it (stops_shown in the session plan); no plan prints
// the full body and writes nothing; the approval variants follow the worker's RECORDED launch settings,
// not the live .claude/maestro.json.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { addWorker } from "../../src/core/epics.js";
import { writeConfig } from "../../src/core/config.js";
import { STOP_NAMES, renderStop } from "../../src/core/stop-instructions.js";
import type { MaestroConfigV3 } from "../../src/core/types.js";
import { pinnedEnv } from "../helpers/env.js";
import { hookProofEnv } from "../helpers/hook-proof.js";
import { fromTemplate } from "../helpers/template.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
vi.setConfig({ testTimeout: 30_000 });

const SESS = "sess-373-stops";
const TASK = "373-stops.md";
const EPIC = "e373";
const WORKER = "w-373";
const SHOWN_RE =
  /^Maestro stop approval: its full instructions were printed earlier in this run \((\S+)\); follow them\. To print them again: node \.claude\/scripts\/maestro-task-status\.cjs stop approval --full\n$/;

const cfg = {
  version: 3,
  agents_available: ["backend", "test", "scribe"],
  skills_available: [],
  workflow_instances: [
    { name: "backend", agent: "backend", loaded_skills: [], referenced_skills: [] },
    { name: "test", agent: "test", loaded_skills: [], referenced_skills: [] },
    { name: "scribe", agent: "scribe", loaded_skills: [], referenced_skills: [] },
  ],
  workflows: [
    {
      name: "feature",
      nodes: [
        { id: "backend", type: "agent", instance: "backend", position: { x: 0, y: 100 } },
        { id: "test", type: "agent", instance: "test", position: { x: 0, y: 200 } },
      ],
      edges: [
        { from: "main-session", to: "backend", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
        { from: "backend", to: "test", kind: "success", sourceHandle: "bottom", targetHandle: "top" },
      ],
    },
    {
      name: "other",
      nodes: [{ id: "scribe", type: "agent", instance: "scribe", position: { x: 0, y: 100 } }],
      edges: [{ from: "main-session", to: "scribe", kind: "success", sourceHandle: "bottom", targetHandle: "top" }],
    },
  ],
  rules: [],
} as unknown as MaestroConfigV3;

let tmp: string;
let home: string;
let root: string;

async function installed(): Promise<string> {
  return fromTemplate("installed-373-stops", path.join(tmp, "repo"), async (r) => {
    execFileSync("git", ["init", "-q"], { cwd: r });
    writeConfig(r, cfg);
    await installRuntime(
      r,
      PLUGIN_ROOT,
      path.join(path.dirname(r), "report-defaults.sqlite"),
      path.join(path.dirname(r), "project-tags.sqlite"),
      path.join(path.dirname(r), "handoff-defaults.sqlite")
    );
  });
}

const sessionFile = () => path.join(root, ".claude", "maestro_sessions", SESS, "session.json");
const readState = () => JSON.parse(fs.readFileSync(sessionFile(), "utf8"));
const writeState = (s: unknown) => {
  fs.mkdirSync(path.dirname(sessionFile()), { recursive: true });
  fs.writeFileSync(sessionFile(), JSON.stringify(s, null, 2));
};

/** A session in a run on TASK, with a plan (at the approval stop) when `withPlan`. */
function startRun(withPlan = true, extra: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = { workflow: "feature", active_task: TASK, ...extra };
  if (withPlan)
    base.plan = {
      workflow: "feature",
      created_at: "2026-12-19T09:00:00.000Z",
      updated_at: "2026-12-19T09:00:00.000Z",
      steps: [
        { label: "@backend", status: "done" },
        { label: "approval", status: "pending" },
      ],
    };
  writeState(base);
}

/** The live project settings (what a new launch would record). */
function liveSettings(over: Record<string, unknown>) {
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ ...cfg, ...over }, null, 2));
}

/** Record the worker's launch settings for TASK in its epic (`null` records no worker). */
function recordWorker(settings: { manager_approval: boolean; approvals_in_manager?: boolean } | null) {
  const stateFile = path.join(root, ".claude", "epics", EPIC, "state.json");
  fs.writeFileSync(
    stateFile,
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: "mgr" }, workers: [], log: [] })
  );
  if (settings) addWorker(root, EPIC, WORKER, TASK, undefined, { runtime: "host", ...settings });
}

function env(extra: NodeJS.ProcessEnv = {}) {
  return pinnedEnv(home, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SESS, ...extra });
}

/** The project copy of the stop command, run as the orchestrator runs it. */
function stop(args: string[], extraEnv: NodeJS.ProcessEnv = {}) {
  const r = runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), "stop", ...args], {
    encoding: "utf8",
    env: env(extraEnv),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-373-stops-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  root = await installed();
  liveSettings({});
  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } }));
  fs.mkdirSync(path.join(root, ".claude", "epics", EPIC), { recursive: true });
  recordWorker({ manager_approval: false, approvals_in_manager: false });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("373: the first stop of a run prints the full body, the next one the reminder", () => {
  it("the first call prints the full body and records the time in the plan", () => {
    startRun();
    const r = stop(["approval"]);
    expect(r.code).toBe(0);
    expect(r.stdout.startsWith("Maestro stop approval: ")).toBe(true);
    expect(r.stdout).toContain("Approval check before every approval stop");
    const at = readState().plan.stops_shown.approval;
    expect(typeof at).toBe("string");
    expect(Number.isNaN(Date.parse(at))).toBe(false);
  });

  it("a second call prints one reminder line naming --full, and the recorded time is unchanged", () => {
    startRun();
    stop(["approval"]);
    const first = readState().plan.stops_shown.approval;
    const r = stop(["approval"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(SHOWN_RE);
    expect(r.stdout).not.toContain("Approval check before every approval stop");
    expect(readState().plan.stops_shown.approval).toBe(first);
    expect(SHOWN_RE.exec(r.stdout)?.[1]).toBe(first);
  });

  it("--full prints the full body again and keeps the first recorded time", () => {
    startRun();
    stop(["approval"]);
    const first = readState().plan.stops_shown.approval;
    const r = stop(["approval", "--full"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Approval check before every approval stop");
    expect(readState().plan.stops_shown.approval).toBe(first);
  });

  it("each stop is remembered on its own: a stop not yet printed is still printed in full", () => {
    startRun();
    stop(["approval"]);
    const blocked = stop(["blocked"]);
    expect(blocked.stdout).toContain("Maestro stop blocked: ");
    expect(readState().plan.stops_shown.approval).toBeDefined();
    expect(readState().plan.stops_shown.blocked).toBeDefined();
    expect(stop(["blocked"]).stdout).toMatch(/^Maestro stop blocked: its full instructions were printed earlier/);
  });

  it.each(STOP_NAMES)("%s: the CLI prints exactly the core's text for the recorded context", (name) => {
    startRun();
    const r = stop([name]);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(
      renderStop(
        name,
        { task: TASK, epic: EPIC, container: false, managerApproval: false, approvalsInManager: false },
        null
      )
    );
  });
});

describe("373: no plan prints the full body every time and writes nothing", () => {
  it("with no plan recorded, each call prints in full and the state file is untouched", () => {
    startRun(false);
    const before = fs.readFileSync(sessionFile(), "utf8");
    const a = stop(["approval"]);
    const b = stop(["approval"]);
    expect(a.stdout).toContain("Approval check before every approval stop");
    expect(b.stdout).toContain("Approval check before every approval stop");
    expect(fs.readFileSync(sessionFile(), "utf8")).toBe(before);
  });
});

describe("373: a bad or missing name", () => {
  it("an unknown name exits 1, names the six stops on stderr and prints nothing", () => {
    startRun();
    const r = stop(["approve"]);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain('"approve" is not a stop');
    for (const n of STOP_NAMES) expect(r.stderr).toContain(n);
  });

  it("no name exits 1 with a message", () => {
    startRun();
    const r = stop([]);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("stop needs a name");
  });
});

describe("373: the approval variants follow the RECORDED launch settings, not maestro.json", () => {
  const APPROVALS_IN_MANAGER_BODY = "the USER answers your `human review`, commit and merge stops";
  const MANAGER_APPROVAL_BODY = "Manager approval (opt-in, containerized workers only)";

  it("recorded off, live on: the manager-session flow is not printed", () => {
    liveSettings({ approvals_in_manager: true, manager_approval: true });
    recordWorker({ manager_approval: false, approvals_in_manager: false });
    startRun();
    const r = stop(["approval"], { MAESTRO_WORKER_RUNTIME: "docker" });
    expect(r.stdout).toContain(
      "Recorded at this worker's launch (never the current .claude/maestro.json): approvals_in_manager off, manager_approval off."
    );
    expect(r.stdout).toContain("`approvals_in_manager` was off at your launch");
    expect(r.stdout).toContain("`manager_approval` was off at your launch");
    expect(r.stdout).not.toContain(APPROVALS_IN_MANAGER_BODY);
    expect(r.stdout).not.toContain(MANAGER_APPROVAL_BODY);
  });

  it("recorded on, live off: the manager-session flow is printed", () => {
    liveSettings({ approvals_in_manager: false, manager_approval: false });
    recordWorker({ manager_approval: false, approvals_in_manager: true });
    startRun();
    const r = stop(["approval"]);
    expect(r.stdout).toContain("approvals_in_manager on, manager_approval off.");
    expect(r.stdout).toContain(APPROVALS_IN_MANAGER_BODY);
  });

  it("recorded containerized manager_approval on, live off: the manager flow is printed", () => {
    liveSettings({ manager_approval: false });
    recordWorker({ manager_approval: true, approvals_in_manager: false });
    startRun();
    const r = stop(["approval"], { MAESTRO_WORKER_RUNTIME: "docker" });
    expect(r.stdout).toContain("`manager_approval` covers you, so the Manager approval flow below applies");
    expect(r.stdout).toContain(MANAGER_APPROVAL_BODY);
  });

  it("the same recorded settings on a host session: manager_approval never applies", () => {
    recordWorker({ manager_approval: true, approvals_in_manager: false });
    startRun();
    const r = stop(["approval"]);
    expect(r.stdout).toContain("`manager_approval` covers containerized workers only");
    expect(r.stdout).not.toContain(MANAGER_APPROVAL_BODY);
  });

  it("no worker recorded for the task: every variant is printed, each labelled not recorded", () => {
    recordWorker(null);
    startRun();
    const r = stop(["approval"], { MAESTRO_WORKER_RUNTIME: "docker" });
    expect(r.stdout).toContain("approvals_in_manager not recorded, manager_approval not recorded.");
    expect(r.stdout).toContain(
      "[Applies only if `approvals_in_manager` was on at your launch. It is not recorded for this task"
    );
    expect(r.stdout).toContain(
      "[Applies only if `manager_approval` was on at your launch. It is not recorded for this task"
    );
    expect(r.stdout).toContain(APPROVALS_IN_MANAGER_BODY);
    expect(r.stdout).toContain(MANAGER_APPROVAL_BODY);
  });

  it("the task in no epic: no recorded worker, the header says no epic known", () => {
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "status.json"), JSON.stringify({}));
    startRun();
    const r = stop(["approval"]);
    expect(r.stdout.split("\n")[0]).toContain("(host session; 373-stops.md, no epic known).");
    expect(r.stdout).toContain("approvals_in_manager not recorded");
  });
});

describe("373: a NEW run re-recorded in the same session prints the full body again", () => {
  it("set-session-workflow to a different workflow rebuilds the plan, so the stop prints in full", () => {
    const set = (wf: string) => {
      const r = runScript(
        [path.join(root, ".claude", "scripts", "maestro-set-session-workflow.cjs"), wf, "--task", TASK],
        {
          encoding: "utf8",
          cwd: root,
          env: env(),
        }
      );
      expect(r.status, r.stdout + r.stderr).toBe(0);
    };
    set("feature");
    expect(stop(["approval"]).stdout).toContain("Approval check before every approval stop");
    expect(stop(["approval"]).stdout).toMatch(SHOWN_RE);
    set("other");
    expect(readState().plan.workflow).toBe("other");
    expect(stop(["approval"]).stdout).toContain("Approval check before every approval stop");
  });

  it("re-recording the SAME workflow keeps the plan and its printed stops: a reminder, by design of the same run", () => {
    const set = () =>
      runScript(
        [path.join(root, ".claude", "scripts", "maestro-set-session-workflow.cjs"), "feature", "--task", TASK],
        {
          encoding: "utf8",
          cwd: root,
          env: env(),
        }
      );
    set();
    stop(["approval"]);
    set();
    expect(stop(["approval"]).stdout).toMatch(SHOWN_RE);
  });

  it("a plan re-recorded with the plan command keeps stops_shown (one run keeps its printed stops)", () => {
    startRun();
    stop(["approval"]);
    const plan = runScript(
      [path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), "plan", "@backend", "approval", "@test"],
      {
        encoding: "utf8",
        cwd: root,
        env: env(),
      }
    );
    expect(plan.status, plan.stdout + plan.stderr).toBe(0);
    expect(readState().plan.stops_shown.approval).toBeDefined();
    expect(stop(["approval"]).stdout).toMatch(SHOWN_RE);
  });
});

describe("373: the approval-check and approval-request outputs repeat the stop command", () => {
  const LAST = "Instructions for this stop: node .claude/scripts/maestro-task-status.cjs stop approval";
  const epic = (args: string[], extraEnv: NodeJS.ProcessEnv = {}) =>
    runScript([path.join(root, ".claude", "scripts", "maestro-epic.cjs"), ...args], {
      encoding: "utf8",
      cwd: root,
      env: env(extraEnv),
    });

  it("approval-check NOT APPROVED ends with the stop command", () => {
    recordWorker({ manager_approval: true, approvals_in_manager: false });
    const r = epic(["approval-check", "--task", TASK, "--stop", "commit", "--commit", "abc1234"], {
      MAESTRO_WORKER_RUNTIME: "docker",
      ...hookProofEnv(root, SESS),
    });
    expect(r.stdout, r.stdout + r.stderr).toContain("NOT APPROVED");
    expect(r.stdout.trimEnd().split("\n").pop()).toBe(LAST);
  });
});

describe("373 round 3: a new --task on the same workflow prints its stops in full again", () => {
  const TASK_A = "373-a.md";
  const TASK_B = "373-b.md";
  const setWorkflow = (wf: string, task?: string) =>
    runScript(
      [
        path.join(root, ".claude", "scripts", "maestro-set-session-workflow.cjs"),
        wf,
        ...(task ? ["--task", task] : []),
      ],
      { encoding: "utf8", cwd: root, env: env() }
    );

  /** Two tasks in the epic, each with its own recorded worker: A approvals_in_manager off, B on. */
  function recordTwo() {
    const tasks = path.join(root, ".claude", "maestro-tasks");
    fs.writeFileSync(
      path.join(tasks, "status.json"),
      JSON.stringify({ [TASK_A]: { status: "ready", epic: EPIC }, [TASK_B]: { status: "ready", epic: EPIC } })
    );
    const stateFile = path.join(root, ".claude", "epics", EPIC, "state.json");
    fs.writeFileSync(
      stateFile,
      JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: "mgr" }, workers: [], log: [] })
    );
    addWorker(root, EPIC, "w-a", TASK_A, undefined, {
      runtime: "host",
      manager_approval: false,
      approvals_in_manager: false,
    });
    addWorker(root, EPIC, "w-b", TASK_B, undefined, {
      runtime: "host",
      manager_approval: false,
      approvals_in_manager: true,
    });
  }

  it("task A prints in full, then task B on the same workflow prints in full with B's recorded mode", () => {
    recordTwo();
    expect(setWorkflow("feature", TASK_A).status).toBe(0);
    const a1 = stop(["approval"]);
    expect(a1.stdout).toContain("approvals_in_manager off");
    expect(a1.stdout).toContain("`approvals_in_manager` was off at your launch");

    expect(setWorkflow("feature", TASK_B).status).toBe(0);
    const b1 = stop(["approval"]);
    expect(b1.stdout.split("\n")[0]).toContain(`(host session; ${TASK_B}, epic ${EPIC}).`);
    expect(b1.stdout).toContain("the USER answers your `human review`, commit and merge stops");
    expect(b1.stdout).not.toContain("Maestro stop approval: its full instructions were printed earlier");
    expect(readState().plan.stops_task).toBe(TASK_B);
    expect(Object.keys(readState().plan.stops_shown)).toEqual(["approval"]);

    // B's second call is the reminder for B's run.
    expect(stop(["approval"]).stdout).toMatch(SHOWN_RE);
  });

  it("the same task re-set (same workflow) keeps the printed stops: a reminder", () => {
    recordTwo();
    setWorkflow("feature", TASK_A);
    stop(["approval"]);
    expect(setWorkflow("feature", TASK_A).status).toBe(0);
    expect(stop(["approval"]).stdout).toMatch(SHOWN_RE);
    expect(readState().plan.stops_task).toBe(TASK_A);
  });

  it("the plan command re-record for the same task keeps stops_task and prints the reminder", () => {
    recordTwo();
    setWorkflow("feature", TASK_A);
    stop(["approval"]);
    const plan = runScript(
      [path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), "plan", "@backend", "approval", "@test"],
      { encoding: "utf8", cwd: root, env: env() }
    );
    expect(plan.status, plan.stdout + plan.stderr).toBe(0);
    expect(readState().plan.stops_task).toBe(TASK_A);
    expect(readState().plan.stops_shown.approval).toBeDefined();
    expect(stop(["approval"]).stdout).toMatch(SHOWN_RE);
  });

  it("--full for another task prints in full and moves the printed stops to that task", () => {
    recordTwo();
    setWorkflow("feature", TASK_A);
    stop(["blocked"]);
    stop(["approval"]);
    setWorkflow("feature", TASK_B);
    const full = stop(["approval", "--full"]);
    expect(full.stdout).toContain("Approval check before every approval stop");
    expect(full.stdout).toContain("the USER answers your");
    expect(readState().plan.stops_task).toBe(TASK_B);
    // Task A's blocked entry is gone with the move: a later blocked for B is printed in full.
    expect(readState().plan.stops_shown.blocked).toBeUndefined();
    expect(stop(["blocked"]).stdout).toContain("Maestro stop blocked: ");
  });

  it("a legacy plan (stops_shown, no stops_task) prints in full for an active task", () => {
    startRun();
    const st = readState();
    st.plan.stops_shown = { approval: "2026-12-19T09:30:00.000Z" };
    writeState(st);
    const r = stop(["approval"]);
    expect(r.stdout).toContain("Approval check before every approval stop");
    expect(readState().plan.stops_task).toBe(TASK);
  });

  it("a legacy plan with no active task prints the reminder (nothing is keyed to a task)", () => {
    startRun(true, { active_task: null });
    const st = readState();
    st.plan.stops_shown = { approval: "2026-12-19T09:30:00.000Z" };
    writeState(st);
    expect(stop(["approval"]).stdout).toMatch(/^Maestro stop approval: its full instructions were printed earlier/);
  });

  it("no active task on both calls: the first is full, the second the reminder", () => {
    startRun(true, { active_task: null });
    const first = stop(["approval"]);
    expect(first.stdout).toContain("(host session; no active task).");
    expect(first.stdout).toContain("Approval check before every approval stop");
    expect(stop(["approval"]).stdout).toMatch(/^Maestro stop approval: its full instructions were printed earlier/);
  });
});
