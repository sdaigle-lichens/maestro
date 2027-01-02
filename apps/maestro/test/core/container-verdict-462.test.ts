import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  addWorker,
  containerVerdictRefusal,
  createEpic,
  readEpicState,
  recordReviewVerdict,
  reviewDeliveryWords,
  reviewHistory,
  writeReviewRequest,
  type WorkerLaunchSettings,
} from "../../src/core/epics.js";
import { managerVerdictLineStart, MANAGER_VERDICT_LINE_HEAD } from "../../src/core/manager-review-label.js";
import { renderStop, type StopContext } from "../../src/core/stop-instructions.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

// `462`: a container only CONFIRMS a manager review verdict, whatever the age of its view. The real installed
// maestro-epic.cjs runs as a child process (container = MAESTRO_WORKER_RUNTIME=docker, host = unset); the
// host side records in-process. A stale view is the container's state.json put back to what it saw
// (goStale, the way containerized-gaps-191 builds it). Nothing the container does may change the epic folder.

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.resolve(here, "../../../../plugins/maestro/scripts");
const EPIC_CLI = path.join(SCRIPTS, "maestro-epic.cjs");
const TASK = "462-verdict.md";
const EPIC = "e1";
const WORKER = "w-box";
const WPANE = "wR:p1";
const NOTE = "Cover the empty case first.";
const BODY = "# verdict\n\n## Acceptance criteria\n\n- it works\n";
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: true, approvals_in_manager: false };
const VERDICT_LINE = managerVerdictLineStart(TASK);

let tmp: string;
let root: string;
let home: string;
let savedRuntime: string | undefined;

const tasksDir = () => path.join(root, ".claude", "maestro-tasks");
const epicDir = () => path.join(root, ".claude", "epics", EPIC);
const stateFile = () => path.join(epicDir(), "state.json");

beforeEach(() => {
  savedRuntime = process.env.MAESTRO_WORKER_RUNTIME;
  delete process.env.MAESTRO_WORKER_RUNTIME; // the in-process host calls are never a container's
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-462-verdict-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "proj");
  fs.mkdirSync(tasksDir(), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(), TASK), BODY);
  createEpic(root, EPIC, { manager: "boss" });
  setTaskEpic(root, [TASK], EPIC);
});

afterEach(() => {
  if (savedRuntime === undefined) delete process.env.MAESTRO_WORKER_RUNTIME;
  else process.env.MAESTRO_WORKER_RUNTIME = savedRuntime;
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A review file for round n (name pattern of the review gate: <task>.review.md, then .review-N.md). */
function brief(round: number): string {
  const name = round <= 1 ? "462-verdict.review.md" : `462-verdict.review-${round}.md`;
  const file = path.join(tasksDir(), name);
  fs.writeFileSync(file, "## Goal\n\nx\n");
  return file;
}

/** The host's request for round n, written in-process (the manager's side). */
function request(round: number) {
  const r = writeReviewRequest(root, TASK, brief(round), "worker-1");
  expect(r).not.toBeNull();
  return r!;
}

/** The host's verdict, recorded in-process (the manager's side; no pane is typed from here). */
function hostVerdict(verdict: "on-track" | "redirect" | "escalate", note?: string) {
  return recordReviewVerdict(root, TASK, verdict, undefined, note === undefined ? {} : { note });
}

function noteFile(text: string = NOTE): string {
  const f = path.join(tmp, `note-${Math.random().toString(36).slice(2)}.md`);
  fs.writeFileSync(f, text);
  return f;
}

/** A fake herdr on PATH that logs its argv: what the host's CLI types into a pane, and what a container types. */
function fakeHerdr() {
  const bin = path.join(tmp, "bin");
  const log = path.join(tmp, "herdr.log");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "herdr"), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n`, { mode: 0o755 });
  return {
    PATH: `${bin}${path.delimiter}${process.env.PATH ?? ""}`,
    typed: () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8") : ""),
  };
}

function epic(args: string[], opts: { container: boolean; env?: Record<string, string> }) {
  const r = runScript([EPIC_CLI, ...args], {
    encoding: "utf8",
    env: pinnedEnv(home, {
      CLAUDE_PROJECT_DIR: root,
      MAESTRO_WORKER_RUNTIME: opts.container ? "docker" : "host",
      ...(opts.env ?? {}),
    }),
  });
  return {
    code: r.status ?? -1,
    stdout: r.stdout ?? "",
    stderr: r.stderr ?? "",
    out: `${r.stdout ?? ""}${r.stderr ?? ""}`,
  };
}
const container = (args: string[], env?: Record<string, string>) => epic(args, { container: true, env });
const host = (args: string[], env?: Record<string, string>) => epic(args, { container: false, env });

/** Every file under the epic's folder (state.json, the inbox, .verdicts/), by path. */
function epicSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out[path.relative(root, p)] = fs.readFileSync(p, "utf8");
    }
  };
  if (fs.existsSync(epicDir())) walk(epicDir());
  return out;
}

/** The view a container sees: state.json replaced back to `seen` after `change` ran as the host. */
function goStale(change: () => void): void {
  const seen = fs.readFileSync(stateFile(), "utf8");
  change();
  expect(fs.readFileSync(stateFile(), "utf8")).not.toBe(seen);
  fs.writeFileSync(stateFile(), seen);
}

const STALE_VIEW = "out of date in this container";

describe("462: a container refuses while no verdict is recorded for its latest request (fresh view)", () => {
  beforeEach(() => {
    request(1);
  });

  it.each([
    ["on-track", false],
    ["on-track", true],
    ["redirect", false],
    ["redirect", true],
    ["escalate", false],
    ["escalate", true],
  ] as const)("review-verdict %s (note: %s) exits 1 and writes nothing", (verdict, withNote) => {
    const h = fakeHerdr();
    const before = epicSnapshot();
    const args = ["review-verdict", "--task", TASK, verdict, ...(withNote ? ["--note", noteFile()] : [])];
    const r = container(args, { PATH: h.PATH });

    expect(r.code).not.toBe(0);
    expect(r.out).not.toContain(STALE_VIEW); // the view really is fresh: the refusal is the verdict rule
    expect(r.out).toContain("no verdict is recorded yet for its manager review m001 (round 1)");
    expect(r.out).toContain(VERDICT_LINE);
    expect(epicSnapshot()).toEqual(before);
    expect(fs.existsSync(path.join(epicDir(), ".verdicts"))).toBe(false);
    expect(h.typed()).toBe("");
  });
});

describe("462: a container refuses when the epic holds no review request", () => {
  it("no request at all: refused, nothing written", () => {
    const before = epicSnapshot();
    const r = container(["review-verdict", "--task", TASK, "on-track"]);
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("it has no manager review request in epic");
    expect(r.out).toContain(VERDICT_LINE);
    expect(epicSnapshot()).toEqual(before);
  });
});

describe("462: a container refuses on a stale view too, and writes nothing", () => {
  it("the host's request the container has not seen yet: refused, nothing written", () => {
    goStale(() => request(1));
    const before = epicSnapshot();
    const r = container(["review-verdict", "--task", TASK, "redirect", "--note", noteFile()]);
    expect(r.code).not.toBe(0);
    expect(r.out).toContain(VERDICT_LINE);
    expect(r.out).not.toContain("was already recorded");
    expect(epicSnapshot()).toEqual(before);
  });
});

describe("462: a host verdict is confirmed by the container, with a fresh and a stale view", () => {
  beforeEach(() => {
    request(1);
  });

  it("fresh view: the container gets the host's verdict and note back, and types nothing", () => {
    hostVerdict("redirect", NOTE);
    const h = fakeHerdr();
    const before = epicSnapshot();
    const r = container(["review-verdict", "--task", TASK, "redirect"], { PATH: h.PATH });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("was already recorded: redirect");
    expect(r.stdout).toContain(`Manager's note: ${NOTE}`);
    expect(r.stdout).not.toContain("You passed");
    expect(epicSnapshot()).toEqual(before);
    expect(h.typed()).toBe("");
  });

  it("stale view: the verdict is read from the .verdicts/ file, the note too, and nothing is written", () => {
    goStale(() => hostVerdict("redirect", NOTE));
    const before = epicSnapshot();
    const r = container(["review-verdict", "--task", TASK, "redirect"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("was already recorded: redirect");
    expect(r.stdout).toContain(`Manager's note: ${NOTE}`);
    expect(epicSnapshot()).toEqual(before);
  });

  it("fresh view, a different verdict passed: the recorded one is returned and the mismatch is reported", () => {
    hostVerdict("redirect", NOTE);
    const r = container(["review-verdict", "--task", TASK, "on-track"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(
      "You passed on-track, which differs from the verdict the manager recorded (redirect): the recorded verdict counts, act on redirect."
    );
    expect(r.stdout).toContain("was already recorded: redirect");
    expect(r.stdout).toContain(`Manager's note: ${NOTE}`);
  });

  it("stale view, a different verdict passed: the same mismatch line", () => {
    goStale(() => hostVerdict("escalate", NOTE));
    const r = container(["review-verdict", "--task", TASK, "redirect", "--note", noteFile("ignored")]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("You passed redirect, which differs from the verdict the manager recorded (escalate)");
    expect(r.stdout).toContain("was already recorded: escalate");
  });

  it("a capped redirect confirmed with redirect: escalate, and no mismatch line (the raw verdict is what counts)", () => {
    hostVerdict("redirect", NOTE); // round 1: the first redirect is recorded
    request(2);
    const capped = hostVerdict("redirect", NOTE); // round 2: the cap turns it into an escalation
    expect(capped.effective).toBe("escalate");
    expect(capped.verdict).toBe("redirect");
    const r = container(["review-verdict", "--task", TASK, "redirect"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("was already recorded: escalate");
    expect(r.stdout).not.toContain("You passed");
    expect(r.stdout).not.toContain("differs");
  });
});

describe("462: a verdict on an earlier round never confirms a later round's open request", () => {
  it("round 1 has a host verdict, round 2 is open: the container is refused and writes nothing", () => {
    request(1);
    hostVerdict("on-track");
    const r2 = request(2);
    const before = epicSnapshot();
    const r = container(["review-verdict", "--task", TASK, "on-track"]);
    expect(r.code).not.toBe(0);
    expect(r.out).toContain(`${r2.id} (round 2)`);
    expect(r.stdout).not.toContain("was already recorded");
    expect(epicSnapshot()).toEqual(before);
    expect(reviewHistory(readEpicState(root, EPIC)!, TASK).open?.id).toBe(r2.id);
  });
});

describe("462: the wording the manager's typed line and the container texts share", () => {
  it("the typed verdict line starts with managerVerdictLineStart(task), which the container waits for", () => {
    request(1);
    // a worker pane for the docker worker, so the host's CLI types the line into it
    addWorker(root, EPIC, WORKER, TASK, undefined, DOCKER);
    const f = path.join(epicDir(), "state.json");
    const data = JSON.parse(fs.readFileSync(f, "utf8")) as { workers: { pane?: string }[] };
    data.workers[0]!.pane = WPANE;
    fs.writeFileSync(f, JSON.stringify(data));
    const h = fakeHerdr();
    const r = host(["review-verdict", "--task", TASK, "on-track"], { PATH: h.PATH });
    expect(r.code).toBe(0);
    const typed = h.typed();
    expect(typed).toContain(`pane run ${WPANE} ${VERDICT_LINE}`);
    expect(typed).toContain(MANAGER_VERDICT_LINE_HEAD);
  });

  it("the refusal names the line the manager types", () => {
    expect(containerVerdictRefusal(TASK, "x.")).toContain(VERDICT_LINE);
  });

  it("the container branch of reviewDeliveryWords names the line the manager types", () => {
    const words = reviewDeliveryWords(
      { id: "m001", epic: EPIC, round: 1, task: TASK, file: "f.review.md", manager: "boss" },
      true
    );
    expect(words).toContain(VERDICT_LINE);
  });

  it("CONTAINER_REQUEST and CONTAINER_VERDICT (the container manager-review stop) name the line, with the task's placeholder", () => {
    const ctx: StopContext = {
      task: TASK,
      epic: EPIC,
      container: true,
      managerApproval: null,
      approvalsInManager: null,
    };
    const stop = renderStop("manager-review", ctx, null);
    const placeholder = managerVerdictLineStart("<active_task>");
    expect(stop).toContain(placeholder);
    expect(stop.split(placeholder).length - 1).toBeGreaterThanOrEqual(2);
    expect(stop).toContain("never records one");
  });
});

describe("462: the manager's Docker launch reference names the commit rule before the launch command", () => {
  const DOCKER_DOC = path.resolve(
    here,
    "../../../../plugins/maestro/skills/maestro-manager/references/docker-workers.md"
  );

  it("the task file must be committed on the default branch, stated before the run command", () => {
    const text = fs.readFileSync(DOCKER_DOC, "utf8");
    const heading = text.indexOf("## Launching a Docker worker");
    const rule = text.indexOf("the task file must be committed on the default branch");
    const launch = text.indexOf("maestro-worker-runtime.cjs run", heading);
    expect(heading).toBeGreaterThan(-1);
    expect(rule).toBeGreaterThan(heading);
    expect(launch).toBeGreaterThan(-1);
    expect(rule).toBeLessThan(launch);
  });
});
