// `221`: a manager's verdict is also a file (`.verdicts/<id>-<task>.json`) beside state.json, so a
// containerized worker whose view of state.json is behind the host's can still learn it, and it never
// rewrites state.json. The host path writes both; the container path only confirms. Real epic files,
// nothing mocked. The stale view is built the way a container shows it: the stamps describe the host's
// newer content while state.json still holds the old text.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addWorker, createEpic, readEpicState, recordReviewVerdict, writeReviewRequest } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";

const BODY = "# task\n\n## Acceptance criteria\n\n- it works\n";

let tmp: string;
let root: string;

const tasksDir = () => path.join(root, ".claude", "maestro-tasks");
const epicDir = () => path.join(root, ".claude", "epics", "e1");
const stateFile = () => path.join(epicDir(), "state.json");
const verdictsDir = () => path.join(epicDir(), ".verdicts");

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-221-verdict-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(tasksDir(), { recursive: true });
  createEpic(root, "e1");
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A task in epic e1 whose worker has asked for a manager review (round 1 unless `round` says more). */
function requested(task: string, round = 1) {
  const stem = task.replace(/\.md$/, "");
  if (!fs.existsSync(path.join(tasksDir(), task))) {
    fs.writeFileSync(path.join(tasksDir(), task), BODY);
    setTaskEpic(root, [task], "e1");
  }
  const review = round === 1 ? `${stem}.review.md` : `${stem}.review-${round}.md`;
  fs.writeFileSync(path.join(tasksDir(), review), "summary\n");
  return writeReviewRequest(root, task, path.join(".claude", "maestro-tasks", review));
}

const verdictFile = (id: string, task: string) => path.join(verdictsDir(), `${id}-${task.replace(/\.md$/, "")}.json`);

describe("recording a verdict on the host (221)", () => {
  it.each(["on-track", "redirect", "escalate"] as const)(
    "%s is in state.json and in a .verdicts file, with a .gitignore of a star",
    (verdict) => {
      const task = `00${verdict.length}-t.md`;
      const req = requested(task);
      expect(req).not.toBeNull();

      const r = recordReviewVerdict(root, task, verdict);

      expect(r.already).toBe(false);
      expect(r.effective).toBe(verdict);
      expect(readEpicState(root, "e1")?.log.some((e) => e.kind === "verdict" && e.id === r.id)).toBe(true);
      const file = JSON.parse(fs.readFileSync(verdictFile(r.id, task), "utf8")) as Record<string, unknown>;
      expect(file).toMatchObject({ kind: "verdict", id: r.id, task, verdict, effective: verdict });
      expect(fs.readFileSync(path.join(verdictsDir(), ".gitignore"), "utf8")).toContain("*");
    }
  );

  it("a second redirect on the ticket is recorded as escalate, capped, in the file too", () => {
    const task = "010-twice.md";
    requested(task, 1);
    expect(recordReviewVerdict(root, task, "redirect").effective).toBe("redirect");
    const second = requested(task, 2);
    expect(second?.round).toBe(2);

    const r = recordReviewVerdict(root, task, "redirect");

    expect(r.capped).toBe(true);
    expect(r.effective).toBe("escalate");
    const file = JSON.parse(fs.readFileSync(verdictFile(r.id, task), "utf8")) as Record<string, unknown>;
    expect(file).toMatchObject({ verdict: "redirect", effective: "escalate", capped: true });
  });

  it("running it again reports already and keeps the recorded verdict", () => {
    const task = "011-again.md";
    requested(task);
    const first = recordReviewVerdict(root, task, "on-track");

    const again = recordReviewVerdict(root, task, "escalate");

    expect(again.already).toBe(true);
    expect(again.id).toBe(first.id);
    expect(again.effective).toBe("on-track");
    expect(fs.readdirSync(verdictsDir()).filter((n) => n.endsWith(".json"))).toHaveLength(1);
  });
});

describe("recording a verdict in a container whose state.json is stale (221)", () => {
  /** The host's state.json as it was before `change`, put back while the stamps describe the newer text. */
  function staleAfter(change: () => void): string {
    const before = fs.readFileSync(stateFile(), "utf8");
    change();
    fs.writeFileSync(stateFile(), before);
    return before;
  }

  it("confirms the verdict from the file the host wrote, and leaves state.json byte-identical", () => {
    const task = "020-stale.md";
    requested(task);
    const before = staleAfter(() => recordReviewVerdict(root, task, "on-track"));
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    const r = recordReviewVerdict(root, task, "on-track");

    expect(r.already).toBe(true);
    expect(r.effective).toBe("on-track");
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(before);
  });

  it("reads a redirect the manager recorded, whatever verdict the worker types", () => {
    const task = "021-redirect.md";
    requested(task);
    staleAfter(() => recordReviewVerdict(root, task, "redirect"));
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    const r = recordReviewVerdict(root, task, "on-track");

    expect(r.effective).toBe("redirect");
    expect(r.already).toBe(true);
  });

  it("with no verdict file it throws the wait message and writes nothing", () => {
    const task = "022-none.md";
    requested(task);
    // the host changes state.json after the request (a worker is recorded), the container still shows the old text
    const before = staleAfter(() =>
      addWorker(root, "e1", "w9", task, "wR:p9", { runtime: "docker", manager_approval: false })
    );
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    expect(() => recordReviewVerdict(root, task, "on-track")).toThrow("[manager message]");

    expect(fs.readFileSync(stateFile(), "utf8")).toBe(before);
    expect(fs.existsSync(verdictsDir())).toBe(false);
  });
});
