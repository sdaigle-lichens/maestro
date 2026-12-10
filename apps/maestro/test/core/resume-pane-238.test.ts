// `238`: a docker worker relaunched with resume in a new herdr tab records the new pane, so a manager
// message sent afterwards (a review verdict) reaches that pane and not the stopped tab's. The launcher reads
// the pane through `launchPane` for a first launch and a resume alike. Real epic files; the pane runner is injected.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, launchPane, readEpicState, recordedWorker } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { deliverToWorker, verdictMessage, type PaneRunner } from "../../src/core/worker-delivery.js";

const TASK = "001-first.md";
const DOCKER = { runtime: "docker" as const, manager_approval: false, approvals_in_manager: false, code_mode: false };

let tmp: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-238-pane-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", TASK),
    "# task\n\n## Acceptance criteria\n\n- it works\n"
  );
  createEpic(root, "e1");
  setTaskEpic(root, [TASK], "e1");
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("launchPane (238)", () => {
  it("takes the --pane flag, else herdr's own pane, and ignores anything that is not a pane id", () => {
    expect(launchPane("1-3", { HERDR_PANE_ID: "1-9" })).toBe("1-3");
    expect(launchPane(undefined, { HERDR_PANE_ID: " 1-9 " })).toBe("1-9");
    expect(launchPane("bad pane;id", { HERDR_PANE_ID: "1-9" })).toBe("1-9");
    expect(launchPane(undefined, {})).toBeUndefined();
    expect(launchPane(undefined, { HERDR_PANE_ID: "no good;" })).toBeUndefined();
  });
});

describe("a resumed docker worker records its new pane (238)", () => {
  it("the launcher's record at a resume replaces the stopped tab's pane, and a verdict is typed into the new pane", () => {
    addWorker(root, "e1", "w1", TASK, "1-2", DOCKER); // first launch, recorded by the manager
    // the resume: a new tab, and the launcher records the pane it runs in
    addWorker(root, "e1", "w1", TASK, launchPane(undefined, { HERDR_PANE_ID: "1-7" }), DOCKER);

    expect(recordedWorker(root, TASK)?.pane).toBe("1-7");
    expect(readEpicState(root, "e1")!.workers).toHaveLength(1);

    const typed: Array<{ pane: string; line: string }> = [];
    const runner: PaneRunner = (pane, line) => {
      typed.push({ pane, line });
      return { ok: true };
    };
    const result = deliverToWorker(root, TASK, verdictMessage(TASK, "m001", 1, "on-track", "on-track", false), runner);

    expect(result.status).toBe("delivered");
    expect(typed).toHaveLength(1);
    expect(typed[0]!.pane).toBe("1-7");
    expect(typed[0]!.line).toContain("review-verdict");
  });

  it("a resume with no pane to read leaves the recorded pane as it was", () => {
    addWorker(root, "e1", "w1", TASK, "1-2", DOCKER);
    addWorker(root, "e1", "w1", TASK, launchPane(undefined, {}), DOCKER);

    expect(recordedWorker(root, TASK)?.pane).toBe("1-2");
  });
});
