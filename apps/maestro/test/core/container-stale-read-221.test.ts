// `221`: the stale guard (191, 200) is unchanged, and a containerized worker whose state.json is behind
// the host's still learns a verdict from the new `.verdicts/` file and files a report as a NEW inbox
// file, never rewriting state.json. The stale view is built the way a container shows it: the host
// replaced the file by rename (stamp and content moved on) while the container still shows the old text.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  createEpic,
  recordReviewVerdict,
  unacknowledgedReports,
  writeReport,
  writeReviewRequest,
} from "../../src/core/epics.js";
import { assertFreshShared, writeStamped } from "../../src/core/shared-stamp.js";
import { setTaskEpic } from "../../src/core/tasks.js";

const TASK = "001-first.md";
const BODY = "# first\n\n## Acceptance criteria\n\n- it works\n";
const STALE = "out of date in this container";

let tmp: string;
let root: string;

const tasksDir = () => path.join(root, ".claude", "maestro-tasks");
const epicDir = () => path.join(root, ".claude", "epics", "e1");
const stateFile = () => path.join(epicDir(), "state.json");

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-221-stale-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(tasksDir(), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(), TASK), BODY);
  createEpic(root, "e1");
  setTaskEpic(root, [TASK], "e1");
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("the stale guard is unchanged (221)", () => {
  it("refuses a container write after a host rename, and allows the host", () => {
    const seen = fs.readFileSync(stateFile(), "utf8");
    writeStamped(stateFile(), seen.replace(/\}\s*$/, `, "hostNote": 1 }\n`)); // the host's rename
    fs.writeFileSync(stateFile(), seen); // the container still shows the old content

    expect(() => assertFreshShared(stateFile(), "the epic state", true)).toThrow(STALE);
    expect(() => assertFreshShared(stateFile(), "the epic state", false)).not.toThrow();
  });

  it("a container writing through the app's own state writer is refused the same way", () => {
    const seen = fs.readFileSync(stateFile(), "utf8");
    writeStamped(stateFile(), seen.replace(/\}\s*$/, `, "hostNote": 1 }\n`));
    fs.writeFileSync(stateFile(), seen);
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    // a command that must rewrite state.json (a verdict the worker would record itself) refuses, it does not overwrite
    expect(() => writeReviewRequest(root, TASK, "no-such-review-file.md")).toThrow();
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(seen);
  });
});

describe("a container with a stale state.json (221)", () => {
  function requestThenStale() {
    const review = path.join(".claude", "maestro-tasks", "001-first.review.md");
    fs.writeFileSync(path.join(root, review), "summary\n");
    writeReviewRequest(root, TASK, review);
    const before = fs.readFileSync(stateFile(), "utf8");
    const verdict = recordReviewVerdict(root, TASK, "on-track"); // the host: state.json and a .verdicts file
    fs.writeFileSync(stateFile(), before); // the container still shows the state from before the verdict
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");
    return { before, verdict };
  }

  it("learns the verdict from the new file, not from state.json", () => {
    const { before, verdict } = requestThenStale();
    const shown = JSON.parse(before) as { log: Array<{ kind: string }> };
    expect(shown.log.filter((e) => e.kind === "verdict")).toHaveLength(0); // state.json, as the container sees it, knows no verdict

    const seen = recordReviewVerdict(root, TASK, "escalate");

    expect(seen.id).toBe(verdict.id);
    expect(seen.effective).toBe("on-track");
    expect(seen.already).toBe(true);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(before);
  });

  it("the manager's inbox no longer lists a request the .verdicts file settles", () => {
    const { before } = requestThenStale();
    // the older state.json still lists the request with no verdict; the file beside it settles it
    expect((JSON.parse(before) as { log: Array<{ kind: string }> }).log.some((e) => e.kind === "review")).toBe(true);

    const waiting = unacknowledgedReports(JSON.parse(before), epicDir());

    expect(waiting.filter((e) => e.kind === "review")).toHaveLength(0);
  });

  it("writeReport adds only a new inbox file and leaves state.json byte-identical", () => {
    const { before } = requestThenStale();
    const inboxBefore = fs.readdirSync(path.join(epicDir(), "inbox"));

    const written = writeReport(root, TASK, "Outcome: interim\n\nwork continues", "w1");

    expect(written).not.toBeNull();
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(before);
    const inboxAfter = fs.readdirSync(path.join(epicDir(), "inbox"));
    const added = inboxAfter.filter((n) => !inboxBefore.includes(n));
    expect(added).toHaveLength(1);
    expect(fs.readFileSync(path.join(epicDir(), "inbox", added[0] as string), "utf8")).toContain("work continues");
  });

  it("the manager still lists that report, though no log entry names it", () => {
    requestThenStale();
    writeReport(root, TASK, "Outcome: interim\n\nwork continues", "w1");
    const state = JSON.parse(fs.readFileSync(stateFile(), "utf8"));

    const waiting = unacknowledgedReports(state, epicDir());

    expect(waiting.filter((e) => e.kind === "report")).toHaveLength(1);
  });
});
