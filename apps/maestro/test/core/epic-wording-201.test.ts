// `201` gap tests (QA): the worker-facing wording. `reportCommandFor` is what `done` prints for a task
// in an epic; a containerized worker must be told its SendMessage never arrives and that it reports
// only through the inbox. The manager skill must say the same for the manager. Real epic tracker files.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { reportCommandFor } from "../../src/core/epics.js";
import { renderRuntime } from "../../src/core/runtime-instructions.js";

const TASK = "201-foo.md";
const EPIC = "e201";
const MANAGER_SKILL = path.resolve(__dirname, "../../../../plugins/maestro/skills/maestro-manager/SKILL.md");
const MANAGER_REF = (f: string) =>
  path.resolve(__dirname, "../../../../plugins/maestro/skills/maestro-manager/references", f);
const MANAGER_REPORTS = MANAGER_REF("reports.md");
const MANAGER_SPAWNING = MANAGER_REF("spawning.md");
const MANAGER_REVIEW = MANAGER_REF("manager-review.md");
// 374: the Docker worker passages moved to the manager's containerized-worker reference.
const MANAGER_CONTAINER = path.resolve(
  __dirname,
  "../../../../plugins/maestro/skills/maestro-manager/references/containerized-worker.md"
);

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
    const skill = fs.readFileSync(MANAGER_SKILL, "utf8") + fs.readFileSync(MANAGER_CONTAINER, "utf8");
    expect(skill).toMatch(/\*\*What a containerized worker is told\.\*\*/);
    expect(skill).toMatch(/reports only through `maestro-epic\.cjs report` and\s+`approval-request`/);
    expect(skill).toMatch(/a `SendMessage` from it never arrives/);
    expect(skill).toMatch(/check the inbox/);
  });

  // 374: the rule prints from `maestro-task-status.cjs runtime worker` in a containerized worker only.
  it("the containerized worker's runtime text keeps the report rule (send nothing, no SendMessage or ListAgents)", () => {
    const tpl = renderRuntime("worker", true);
    expect(tpl).toMatch(/\*\*Step 6, the epic report\.\*\* The `done` command's output says no message is needed/);
    expect(tpl).toMatch(/send nothing and call neither `SendMessage` nor `ListAgents`/);
  });
});

describe("settled-decisions wording (370)", () => {
  const TO_TASKS_EPICS = path.resolve(
    __dirname,
    "../../../../plugins/maestro/skills/to-maestro-tasks/references/epics.md"
  );

  it("the manager skill has a Settled decisions rule: when a line or row moves, what stays, the pointer form", () => {
    // 412: the settled-decisions rule moved to references/reports.md.
    const skill = fs.readFileSync(MANAGER_REPORTS, "utf8");
    expect(skill).toMatch(/## Settled decisions/);
    expect(skill).toMatch(/every task a decision line or merge-plan row\s+names has merged/);
    expect(skill).toMatch(/\.claude\/epics\/<slug>\/EPIC-decisions\.md/);
    expect(skill).toMatch(/leaving a pointer in `EPIC\.md` \(`- 361 scribe lane:\s+see EPIC-decisions\.md`\)/);
    expect(skill).toMatch(/Mixed lines stay\./);
    expect(skill).toMatch(/standing\s+rules \(quality bar, Hold, Version, Shared files\) and unmerged rows/);
  });

  it("the merge plan holds one row per unmerged task; a remaining row citing a moved task is not stale", () => {
    // 412: the merge plan moved to references/spawning.md.
    const skill = fs.readFileSync(MANAGER_SPAWNING, "utf8");
    expect(skill).toMatch(/one row\s+per task not merged yet \(merged rows: `EPIC-decisions\.md`\)/);
    expect(skill).toMatch(/a remaining row citing a moved task\s+is not\s+stale/);
    expect(skill).toMatch(
      /Order each overlap \(`blockedBy` edge or merge order\), run the \*\*Epic boundaries\*\* \(epic-boundaries\.md\) start step,\s+then spawn in the table's order\./
    );
  });

  it("the reading rules name EPIC-decisions.md for moved points (Answer from what you have, direction review)", () => {
    // 412: the direction review moved to references/manager-review.md.
    const skill = fs.readFileSync(MANAGER_REVIEW, "utf8");
    expect(skill).toMatch(/\(`EPIC-decisions\.md` for moved\s+points\)/);
    expect(skill).toMatch(/decisions \(`EPIC-decisions\.md` for moved points\)/);
  });

  it("to-maestro-tasks reads EPIC-decisions.md alongside EPIC.md when expanding an epic", () => {
    const ref = fs.readFileSync(TO_TASKS_EPICS, "utf8");
    expect(ref).toMatch(/Read the epic's `EPIC\.md` \(and `EPIC-decisions\.md`, for settled decisions\)/);
  });
});
