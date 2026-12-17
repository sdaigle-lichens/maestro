// `221`: the manager's typed message to a containerized worker. deliverToWorker is run against real epic
// files (a real state.json with a recorded worker) and an injected pane runner standing in for
// `herdr pane run`; no herdr and no container are started. The live check is the user's.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, MANAGER_MESSAGE_MARKER } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import {
  deliverToWorker,
  deliveryReport,
  managerMessageLine,
  mergeOutcomeMessage,
  mergeOutcomeNotifiesWorker,
  verdictMessage,
  type PaneRunner,
} from "../../src/core/worker-delivery.js";

const TASK = "001-first.md";
const BODY = "# first\n\n## Acceptance criteria\n\n- it works\n";
const DOCKER = { runtime: "docker", manager_approval: false } as const;
const HOST = { runtime: "host", manager_approval: false } as const;

let tmp: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-221-delivery-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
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

describe("deliverToWorker (221)", () => {
  it("types the marked line into the recorded pane of a docker worker", () => {
    addWorker(root, "e1", "w1", TASK, "wR:p1", DOCKER);
    const { runner, calls } = fakeRunner();

    const r = deliverToWorker(root, TASK, "the verdict is on-track", runner);

    expect(r.status).toBe("delivered");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.pane).toBe("wR:p1");
    expect(calls[0]?.line.startsWith(MANAGER_MESSAGE_MARKER)).toBe(true);
    expect(calls[0]?.line).toContain("the verdict is on-track");
  });

  it("leaves a host worker alone: skipped, and the runner is never called", () => {
    addWorker(root, "e1", "w1", TASK, "wR:p1", HOST);
    const { runner, calls } = fakeRunner();

    expect(deliverToWorker(root, TASK, "hello", runner).status).toBe("skipped");
    expect(calls).toHaveLength(0);
  });

  it("skips a task with no recorded worker, and a task that belongs to no epic", () => {
    const { runner, calls } = fakeRunner();
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "002-second.md"), BODY);

    expect(deliverToWorker(root, TASK, "hello", runner).status).toBe("skipped");
    expect(deliverToWorker(root, "002-second.md", "hello", runner).status).toBe("skipped");
    expect(calls).toHaveLength(0);
  });

  it("a docker worker with no recorded pane is failed/no-pane, and nothing is typed", () => {
    addWorker(root, "e1", "w1", TASK, undefined, DOCKER);
    const { runner, calls } = fakeRunner();

    const r = deliverToWorker(root, TASK, "hello", runner);

    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("no-pane");
    expect(r.detail).toContain("w1");
    expect(r.line.startsWith(MANAGER_MESSAGE_MARKER)).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("a malformed recorded pane is failed/invalid-pane, and nothing is typed", () => {
    addWorker(root, "e1", "w1", TASK, undefined, DOCKER);
    // addWorker refuses a malformed pane, so a hand-edited state.json is what carries one
    const state = path.join(root, ".claude", "epics", "e1", "state.json");
    const data = JSON.parse(fs.readFileSync(state, "utf8")) as { workers: Array<{ pane?: string }> };
    (data.workers[0] as { pane?: string }).pane = "bad pane; rm -rf";
    fs.writeFileSync(state, JSON.stringify(data));
    const { runner, calls } = fakeRunner();

    const r = deliverToWorker(root, TASK, "hello", runner);

    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("invalid-pane");
    expect(calls).toHaveLength(0);
  });

  it("a runner that fails is failed/unreachable with the runner's error in the detail", () => {
    addWorker(root, "e1", "w1", TASK, "wR:p1", DOCKER);
    const { runner } = fakeRunner({ ok: false, error: "herdr socket not found" });

    const r = deliverToWorker(root, TASK, "hello", runner);

    expect(r.status).toBe("failed");
    if (r.status !== "failed") return;
    expect(r.reason).toBe("unreachable");
    expect(r.detail).toContain("wR:p1");
    expect(r.detail).toContain("herdr socket not found");
  });
});

describe("deliveryReport (221)", () => {
  it("is empty for a skipped delivery", () => {
    expect(deliveryReport({ status: "skipped" }, TASK)).toBe("");
  });

  it("names the pane and the line when delivered", () => {
    const line = managerMessageLine("on-track");
    const out = deliveryReport({ status: "delivered", pane: "wR:p1", line }, TASK);

    expect(out).toContain("Delivered");
    expect(out).toContain("wR:p1");
    expect(out).toContain(line);
  });

  it("says NOT delivered, the reason and the line to type by hand when it failed", () => {
    const line = managerMessageLine("on-track");
    const out = deliveryReport({ status: "failed", reason: "unreachable", detail: "herdr is down", line }, TASK);

    expect(out).toContain("NOT delivered");
    expect(out).toContain("herdr is down");
    // `326`: no pane known here, so the line is handed to the user, never a herdr pane run for the manager.
    expect(out).not.toContain("herdr pane run");
    expect(out).toContain(line);
  });
});

describe("the message texts (221)", () => {
  it("managerMessageLine puts the marker first and keeps the text on one line", () => {
    const line = managerMessageLine("two\n  lines   here ");

    expect(line).toBe(`${MANAGER_MESSAGE_MARKER} two lines here`);
  });

  it("verdictMessage names the task and round, the confirm command, and that it is never the user's approval", () => {
    const text = verdictMessage(TASK, "m001", 2, "on-track", "on-track", false);

    expect(text).toContain(TASK);
    expect(text).toContain("round 2");
    expect(text).toContain(`review-verdict --task ${TASK} on-track`);
    expect(text).toContain("never the user's approval");
  });

  it("verdictMessage notes a capped redirect as an escalate", () => {
    const text = verdictMessage(TASK, "m002", 3, "redirect", "escalate", true);

    expect(text).toContain("escalate");
    expect(text).toContain("second redirect");
    expect(text).toContain(`review-verdict --task ${TASK} redirect`);
  });

  it("mergeOutcomeMessage covers merged (with the sha), refused (with the reason) and verify-failed (with the file)", () => {
    const merged = mergeOutcomeMessage(TASK, { kind: "merged", sha: "abc1234" });
    const refused = mergeOutcomeMessage(TASK, { kind: "refused", reason: "a conflict in plugin.json." });
    const failed = mergeOutcomeMessage(TASK, { kind: "verify-failed", file: "test/core/x.test.ts" });

    expect(merged).toContain("merged as abc1234");
    expect(refused).toContain("refused");
    expect(refused).toContain("a conflict in plugin.json.");
    expect(failed).toContain("VERIFY FAILED");
    expect(failed).toContain("test/core/x.test.ts");
  });

  it("238: only a refusal marked workerFixes (or a merge result) notifies the worker, and the paths are in the line", () => {
    const host = { kind: "refused", reason: "the main checkout has uncommitted changes." } as const;
    const fixable = {
      kind: "refused",
      reason: "worktree has uncommitted changes.",
      workerFixes: true,
      paths: ["a.ts", "b.ts"],
    } as const;

    expect(mergeOutcomeNotifiesWorker(host)).toBe(false);
    expect(mergeOutcomeNotifiesWorker(fixable)).toBe(true);
    expect(mergeOutcomeNotifiesWorker({ kind: "merged", sha: "abc1234" })).toBe(true);
    expect(mergeOutcomeNotifiesWorker({ kind: "verify-failed" })).toBe(true);
    expect(mergeOutcomeMessage(TASK, { ...fixable, paths: [...fixable.paths] })).toContain("Paths: a.ts, b.ts.");
  });
});
