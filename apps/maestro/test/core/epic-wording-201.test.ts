// `201` gap tests (QA): the worker-facing wording. `reportCommandFor` is what `done` prints for a task
// in an epic; a containerized worker must be told its SendMessage never arrives and that it reports
// only through the inbox. The manager skill must say the same for the manager. Real epic tracker files.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { reportCommandFor } from "../../src/core/epics.js";

const TASK = "201-foo.md";
const EPIC = "e201";
const MANAGER_SKILL = path.resolve(__dirname, "../../../../plugins/maestro/skills/maestro-manager/SKILL.md");
const ORCHESTRATOR = path.resolve(__dirname, "../../../../plugins/maestro/templates/maestro/SKILL.md");

let tmp: string;
let root: string;
let savedRuntime: string | undefined;

beforeEach(() => {
  savedRuntime = process.env.MAESTRO_WORKER_RUNTIME;
  delete process.env.MAESTRO_WORKER_RUNTIME;
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-201-wording-")));
  root = path.join(tmp, "proj");
  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  // `done` is what reads this: a task in an epic, and the epic's recorded manager.
  fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK]: { status: "done", epic: EPIC } }));
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({
      created_at: "2026-01-01T00:00:00.000Z",
      manager: { name: "maestro-mgr-abcd1234" },
      workers: [],
      log: [],
    })
  );
});
afterEach(() => {
  if (savedRuntime === undefined) delete process.env.MAESTRO_WORKER_RUNTIME;
  else process.env.MAESTRO_WORKER_RUNTIME = savedRuntime;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("reportCommandFor wording (201 gap)", () => {
  it("a host worker is still told to message the manager", () => {
    const text = reportCommandFor(root, TASK, "claimed-worker") ?? "";
    expect(text).toContain("then message the manager if one is recorded");
    expect(text).not.toContain("SendMessage never reaches");
    expect(text).toContain(`--task "${TASK}" --from "claimed-worker" --file -`);
  });

  it("a containerized worker is told its SendMessage never arrives and that the inbox is the only channel", () => {
    process.env.MAESTRO_WORKER_RUNTIME = "docker";
    const text = reportCommandFor(root, TASK, "claimed-worker") ?? "";
    expect(text).toContain("your SendMessage never reaches it");
    expect(text).toContain("the manager reads only the inbox file");
    expect(text).not.toContain("then message the manager if one is recorded");
    expect(text).toContain(`maestro-epic.cjs report --task "${TASK}"`);
  });

  it("returns null for a task in no epic, so nothing new is printed", () => {
    expect(reportCommandFor(root, "999-none.md", null)).toBeNull();
  });
});

describe("worker-facing instructions for a containerized worker (201 gap)", () => {
  it("the manager skill tells the manager a Docker worker reports only through the inbox, never SendMessage", () => {
    const skill = fs.readFileSync(MANAGER_SKILL, "utf8");
    expect(skill).toMatch(/\*\*What a containerized worker is told\.\*\*/);
    expect(skill).toMatch(/reports only through `maestro-epic\.cjs report` and\s+`approval-request`/);
    expect(skill).toMatch(/a `SendMessage` from it never arrives/);
    expect(skill).toMatch(/check the inbox/);
  });

  it("the orchestrator template keeps the containerized report rule (send nothing, no SendMessage or ListAgents)", () => {
    const tpl = fs.readFileSync(ORCHESTRATOR, "utf8");
    expect(tpl).toMatch(/\*\*Containerized worker:\*\* the command's output says no message is needed/);
    expect(tpl).toMatch(/send nothing and call neither `SendMessage` nor `ListAgents`/);
  });
});
