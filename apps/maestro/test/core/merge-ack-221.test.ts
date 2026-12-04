// `221`: once the host has acted on a worker's merge request (merged, refused or failed verification),
// the request report is acknowledged so the manager's `reports` does not list it again. Only the
// merge-request report is acknowledged; any other report of the task keeps waiting. Real epic files.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  acknowledgeMergeRequestReports,
  createEpic,
  readEpicState,
  unacknowledgedReports,
  writeReport,
} from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";

const TASK = "001-first.md";
const LOOSE = "002-loose.md";
const BODY = "# task\n\n## Acceptance criteria\n\n- it works\n";

let tmp: string;
let root: string;

const epicDir = () => path.join(root, ".claude", "epics", "e1");
const stateFile = () => path.join(epicDir(), "state.json");

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-221-ack-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", LOOSE), BODY);
  createEpic(root, "e1");
  setTaskEpic(root, [TASK], "e1");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const waiting = () => {
  const state = readEpicState(root, "e1");
  return state ? unacknowledgedReports(state, epicDir()).map((e) => e.id) : [];
};

describe("acknowledgeMergeRequestReports (221)", () => {
  it("acknowledges the merge-request report and returns its id; a plain interim report stays waiting", () => {
    const merge = writeReport(root, TASK, "Merge request: task 001, commit abc1234.", "w1");
    const interim = writeReport(root, TASK, "Outcome: interim\n\nstill working", "w1");
    expect(waiting()).toEqual([merge?.id, interim?.id]);

    const done = acknowledgeMergeRequestReports(root, TASK, "manager");

    expect(done).toEqual([merge?.id]);
    expect(waiting()).toEqual([interim?.id]);
  });

  it("acknowledges every merge-request report of the task (a re-sent request)", () => {
    const first = writeReport(root, TASK, "Merge request: task 001, commit abc1234.", "w1");
    const second = writeReport(root, TASK, "Merge request: task 001, commit def5678.", "w1");

    const done = acknowledgeMergeRequestReports(root, TASK);

    expect(done).toEqual([first?.id, second?.id]);
    expect(waiting()).toEqual([]);
  });

  it("with none waiting it returns an empty list and leaves state.json byte-identical", () => {
    writeReport(root, TASK, "Outcome: interim\n\nstill working", "w1");
    const before = fs.readFileSync(stateFile(), "utf8");

    expect(acknowledgeMergeRequestReports(root, TASK)).toEqual([]);

    expect(fs.readFileSync(stateFile(), "utf8")).toBe(before);
  });

  it("a second call after the first finds nothing and changes nothing", () => {
    writeReport(root, TASK, "Merge request: task 001, commit abc1234.", "w1");
    acknowledgeMergeRequestReports(root, TASK);
    const before = fs.readFileSync(stateFile(), "utf8");

    expect(acknowledgeMergeRequestReports(root, TASK)).toEqual([]);

    expect(fs.readFileSync(stateFile(), "utf8")).toBe(before);
  });

  it("a task in no epic returns an empty list", () => {
    expect(acknowledgeMergeRequestReports(root, LOOSE)).toEqual([]);
  });
});
