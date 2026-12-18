// `326`: the manager's free-form message to a Docker worker, `maestro-epic.cjs send`, judged in-process.
// sendToWorker runs against real epic files (a state.json with recorded workers) and an injected pane
// runner standing in for `herdr pane run`; no herdr and no container are started. The env passed in is
// explicit, so the test never reads the developer's own HERDR_PANE_ID or MAESTRO_WORKER_RUNTIME.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, MANAGER_MESSAGE_MARKER } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import {
  managerMessageLine,
  sendReport,
  sendToWorker,
  withoutManagerMarker,
  type PaneRunner,
} from "../../src/core/worker-delivery.js";

const TASK = "001-first.md";
const OTHER_TASK = "002-second.md";
const BODY = "# first\n\n## Acceptance criteria\n\n- it works\n";
const DOCKER = { runtime: "docker", manager_approval: false } as const;
const HOST = { runtime: "host", manager_approval: false } as const;
const PANE = "wR:p1";
const NO_ENV: Record<string, string | undefined> = {};

let tmp: string;
let root: string;
let state: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-326-send-")));
  root = path.join(tmp, "proj");
  state = path.join(root, ".claude", "epics", "e1", "state.json");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", OTHER_TASK), BODY);
  createEpic(root, "e1");
  setTaskEpic(root, [TASK], "e1");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A runner that records what it was asked to type and answers with `result`. */
function fakeRunner(result: { ok: boolean; error?: string } = { ok: true }) {
  const calls: Array<{ pane: string; line: string }> = [];
  const runner: PaneRunner = (pane, line) => {
    calls.push({ pane, line });
    return result;
  };
  return { runner, calls };
}

/** Hand-edits the first worker's pane in state.json (addWorker refuses a malformed one). */
function setPane(pane: string | undefined) {
  const data = JSON.parse(fs.readFileSync(state, "utf8")) as { workers: Array<{ pane?: string }> };
  if (pane === undefined) delete data.workers[0]!.pane;
  else data.workers[0]!.pane = pane;
  fs.writeFileSync(state, JSON.stringify(data));
}

describe("withoutManagerMarker: the marker grammar (326)", () => {
  it.each([
    ["[manager message] hi", "hi"],
    ["  [Manager Message] [manager message] hi", "hi"],
    ["\n[MANAGER MESSAGE]\thi there", "hi there"],
    ["[manager message][manager message]hi", "hi"],
  ])("a leading marker (any case, repeated, after whitespace) is stripped: %j", (text, want) => {
    expect(withoutManagerMarker(text)).toBe(want);
  });

  it.each(["hi [manager message] x", "[manager msg] hi", "[manager-message] hi", "manager message hi"])(
    "a marker that is not at the start, or spelled differently, stays: %j",
    (text) => {
      expect(withoutManagerMarker(text)).toBe(text);
    }
  );
});

describe("sendToWorker delivers one folded, marked line (326)", () => {
  it("types exactly one '[manager message] <text>' line into the recorded pane of a docker worker", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner();

    const r = sendToWorker(root, TASK, "verdict is on-track\n", runner, NO_ENV);

    expect(r).toEqual({ status: "delivered", worker: "w1", pane: PANE, line: "[manager message] verdict is on-track" });
    expect(calls).toEqual([{ pane: PANE, line: "[manager message] verdict is on-track" }]);
  });

  it("never doubles the marker when the text already starts with one, in any case", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner();

    sendToWorker(root, TASK, "  [Manager Message] [manager message] ack r003", runner, NO_ENV);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.line).toBe(`${MANAGER_MESSAGE_MARKER} ack r003`);
    expect(calls[0]!.line.match(/\[manager message\]/gi)).toHaveLength(1);
  });

  it("folds newlines, tabs and runs of whitespace into single spaces: the pane gets one line", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner();

    sendToWorker(root, TASK, "first line\n\n  second\tline\r\n   third", runner, NO_ENV);

    expect(calls[0]!.line).toBe("[manager message] first line second line third");
    expect(calls[0]!.line).not.toMatch(/[\r\n]/);
  });

  it("keeps [, * and / intact in the text", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner();

    sendToWorker(root, TASK, "[x] * /a/b [manager message] c", runner, NO_ENV);

    expect(calls[0]!.line).toBe("[manager message] [x] * /a/b [manager message] c");
  });
  it("the one-line form is the same whether or not the marker was given", () => {
    expect(managerMessageLine("a b")).toBe(managerMessageLine(withoutManagerMarker("[manager message] a b")));
  });
});

describe("sendToWorker refuses and types nothing (326)", () => {
  it("refuses inside a container and never calls the runner", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner();

    const r = sendToWorker(root, TASK, "hello", runner, { MAESTRO_WORKER_RUNTIME: "docker" });

    expect(r).toMatchObject({ status: "not-sent", reason: "in-container" });
    expect(calls).toHaveLength(0);
  });

  it("refuses a message that is only the marker (empty), and types nothing", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner();

    expect(sendToWorker(root, TASK, "  [manager message]  \n", runner, NO_ENV)).toMatchObject({
      status: "not-sent",
      reason: "empty",
    });
    expect(calls).toHaveLength(0);
  });

  it("a task with no recorded worker is no-worker, and nothing is typed", () => {
    const { runner, calls } = fakeRunner();
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "003-third.md"), BODY);

    expect(sendToWorker(root, "003-third.md", "hello", runner, NO_ENV)).toMatchObject({
      status: "not-sent",
      reason: "no-worker",
    });
    expect(calls).toHaveLength(0);
  });

  it("a worker that already finished is no-worker, and nothing is typed", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const data = JSON.parse(fs.readFileSync(state, "utf8")) as { workers: Array<{ finished_at?: string }> };
    data.workers[0]!.finished_at = "2026-01-01T00:00:00.000Z";
    fs.writeFileSync(state, JSON.stringify(data));
    const { runner, calls } = fakeRunner();

    expect(sendToWorker(root, TASK, "hello", runner, NO_ENV)).toMatchObject({
      status: "not-sent",
      reason: "no-worker",
    });
    expect(calls).toHaveLength(0);
  });

  it("a host worker is host-worker, the runner is never called, and the report says SendMessage", () => {
    addWorker(root, "e1", "w1", TASK, PANE, HOST);
    const { runner, calls } = fakeRunner();

    const r = sendToWorker(root, TASK, "hello", runner, NO_ENV);

    expect(r).toMatchObject({ status: "not-sent", reason: "host-worker", worker: "w1" });
    expect(calls).toHaveLength(0);
    const out = sendReport(r, TASK);
    expect(out).toContain('worker "w1"');
    expect(out).toContain("SendMessage");
    expect(out).toContain("Nothing was typed.");
  });

  it("a docker worker with no recorded pane is no-pane, names the worker, and types nothing", () => {
    addWorker(root, "e1", "w1", TASK, undefined, DOCKER);
    const { runner, calls } = fakeRunner();

    const r = sendToWorker(root, TASK, "hello", runner, NO_ENV);

    expect(r).toMatchObject({ status: "not-sent", reason: "no-pane", worker: "w1" });
    expect(calls).toHaveLength(0);
    expect(sendReport(r, TASK)).toContain('worker "w1"');
  });

  it("a malformed recorded pane is invalid-pane, and nothing is typed", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    setPane("bad pane; rm -rf");
    const { runner, calls } = fakeRunner();

    const r = sendToWorker(root, TASK, "hello", runner, NO_ENV);

    expect(r).toMatchObject({ status: "not-sent", reason: "invalid-pane", worker: "w1" });
    expect(calls).toHaveLength(0);
  });

  it("the manager's own pane (HERDR_PANE_ID) is own-pane, and nothing is typed", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner();

    const r = sendToWorker(root, TASK, "hello", runner, { HERDR_PANE_ID: PANE });

    expect(r).toMatchObject({ status: "not-sent", reason: "own-pane" });
    expect(calls).toHaveLength(0);
  });

  it("a pane recorded for another unfinished worker is shared-pane, and nothing is typed", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    addWorker(root, "e1", "w2", OTHER_TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner();

    const r = sendToWorker(root, TASK, "hello", runner, NO_ENV);

    expect(r).toMatchObject({ status: "not-sent", reason: "shared-pane", worker: "w1" });
    expect(calls).toHaveLength(0);
  });

  it("an unreachable herdr is unreachable, names the worker, and the report hands the user one ! line", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner, calls } = fakeRunner({ ok: false, error: "herdr socket not found" });

    const r = sendToWorker(root, TASK, "hello there", runner, NO_ENV);

    expect(calls).toHaveLength(1);
    expect(r).toMatchObject({ status: "not-sent", reason: "unreachable", worker: "w1", pane: PANE });
    const out = sendReport(r, TASK);
    expect(out).toContain('worker "w1"');
    expect(out).toContain("herdr socket not found");
    expect(out).toContain("Nothing was typed.");
    expect(out).toContain(`! herdr pane run '${PANE}' `);
    expect(out.split("\n").some((l) => /^herdr pane run /.test(l))).toBe(false);
  });
});

describe("sendReport: only delivered is a success (326)", () => {
  it("a delivered result says so, names the worker and the pane", () => {
    addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
    const { runner } = fakeRunner();
    const r = sendToWorker(root, TASK, "hi", runner, NO_ENV);

    const out = sendReport(r, TASK);
    expect(r.status).toBe("delivered");
    expect(out).toContain('Delivered to worker "w1"');
    expect(out).toContain(`pane ${PANE}`);
  });

  it("every not-sent reason prints a line that names the outcome (never silent)", () => {
    const out = sendReport(
      { status: "not-sent", reason: "no-worker", detail: "no unfinished worker is recorded for 001-first.md" },
      TASK
    );
    expect(out).toContain("NOT sent");
    expect(out).toContain("Nothing was typed.");
  });
});
