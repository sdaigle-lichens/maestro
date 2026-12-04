// `191`: the gaps containerized-commands-191.test.ts left open. A containerized worker whose tracker AND
// epic state are both stale must refuse (and write neither file); `report`, `add-worker`,
// `review-verdict` and `approval-check` must refuse on a stale file rather than act on it; and the
// task-status commands that merge or switch branches must refuse in a container without touching the
// tracker. The scripts run for real (node, real files), with MAESTRO_WORKER_RUNTIME=docker for the
// container and no env for the host. The stale view is built the way a Docker Desktop container sees a
// host file replaced by rename (see shared-stamp-191.test.ts).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { createEpic } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.resolve(here, "../../../../plugins/maestro/scripts");
const requireCjs = createRequire(import.meta.url);
const tasksLib = requireCjs(path.join(scripts, "lib", "maestro-tasks.cjs")) as {
  markDone: (root: string, file: string, opts?: { unmerged?: boolean }) => unknown;
  statusPath: (root: string) => string;
};

const TASK = "001-first.md";
const OTHER = "002-second.md";
const BODY = "# first\n\n## Acceptance criteria\n\n- it works\n";
const STALE = "out of date in this container";

let tmp: string;
let home: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-191-gaps-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", OTHER), BODY);
  tasksLib.markDone(root, TASK); // creates status.json via the lib's own writer
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const statusFile = () => tasksLib.statusPath(root);
const stateFile = (slug = "e1") => path.join(root, ".claude", "epics", slug, "state.json");

/** Runs `change` as the host would, then puts the file back to what the container still shows. */
function goStale(file: string, change: () => void): string {
  const seen = fs.readFileSync(file, "utf8");
  change();
  const host = fs.readFileSync(file, "utf8");
  expect(host).not.toBe(seen);
  fs.writeFileSync(file, seen);
  return host;
}

function run(script: string, args: string[], container: boolean, input?: string) {
  const res = spawnSync("node", [path.join(scripts, script), ...args], {
    encoding: "utf8",
    input,
    env: pinnedEnv(home, {
      CLAUDE_PROJECT_DIR: root,
      ...(container ? { MAESTRO_WORKER_RUNTIME: "docker" } : {}),
    }),
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

/** A body file outside the project, so it is never read as a task file. */
function bodyFile(text: string): string {
  const p = path.join(tmp, `body-${Math.random().toString(36).slice(2)}.md`);
  fs.writeFileSync(p, text);
  return p;
}

describe("a containerized worker whose tracker AND epic state are both stale (191)", () => {
  beforeEach(() => {
    createEpic(root, "e1");
    setTaskEpic(root, [TASK], "e1");
  });

  it("show, ready and link all refuse, and neither file is written", () => {
    goStale(statusFile(), () => tasksLib.markDone(root, OTHER));
    goStale(stateFile(), () => {
      expect(run("maestro-epic.cjs", ["add-worker", "e1", "w-host"], false).code).toBe(0);
    });
    const status = fs.readFileSync(statusFile(), "utf8");
    const state = fs.readFileSync(stateFile(), "utf8");

    for (const args of [
      ["show", "e1"],
      ["ready", "e1"],
    ]) {
      const r = run("maestro-epic.cjs", args, true);
      expect(r.code).toBe(1);
      expect(r.out).toContain(STALE);
    }
    const link = run("maestro-epic.cjs", ["link", "e1", OTHER], true);

    expect(link.code).toBe(1);
    expect(link.out).toContain(STALE);
    expect(fs.readFileSync(statusFile(), "utf8")).toBe(status);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(state);
  });
});

describe("epic commands that act on a stale file in a containerized worker (191)", () => {
  beforeEach(() => {
    createEpic(root, "e1");
    setTaskEpic(root, [TASK], "e1");
  });

  it("report on a stale tracker writes only its inbox entry and no tracker byte (221)", () => {
    goStale(statusFile(), () => tasksLib.markDone(root, OTHER));
    const body = bodyFile("progress\n");
    const status = fs.readFileSync(statusFile(), "utf8");

    const r = run("maestro-epic.cjs", ["report", "--task", TASK, "--file", body, "--from", "w1"], true);

    expect(r.code, r.out).toBe(0);
    expect(fs.readFileSync(statusFile(), "utf8")).toBe(status);
    const inbox = path.join(root, ".claude", "epics", "e1", "inbox");
    expect(fs.readdirSync(inbox).filter((f) => f.endsWith(".md"))).toHaveLength(1);
  });

  it("add-worker refuses on a stale state.json and keeps the host's workers", () => {
    goStale(stateFile(), () => {
      expect(run("maestro-epic.cjs", ["add-worker", "e1", "w-host"], false).code).toBe(0);
    });
    const state = fs.readFileSync(stateFile(), "utf8");

    const r = run("maestro-epic.cjs", ["add-worker", "e1", "w-container"], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(state);
    expect(state).not.toContain("w-container");
  });

  it("review-verdict refuses on a stale state.json and records no verdict", () => {
    // A review request's file must be named *.review.md (REVIEW_FILE_PATTERN)
    const body = path.join(tmp, "001-first.review.md");
    fs.writeFileSync(body, "review\n");
    expect(
      run("maestro-epic.cjs", ["review-request", "--task", TASK, "--file", body, "--from", "w1"], false).code
    ).toBe(0);
    goStale(stateFile(), () => {
      expect(run("maestro-epic.cjs", ["add-worker", "e1", "w-host"], false).code).toBe(0);
    });
    const state = fs.readFileSync(stateFile(), "utf8");

    const r = run("maestro-epic.cjs", ["review-verdict", "--task", TASK, "on-track"], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain("[manager message]");
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(state);
    expect(r.out).not.toContain("verdict on");
  });

  it("approval-check on a stale state.json never approves (221: it reads loosely and falls back to the user)", () => {
    goStale(stateFile(), () => {
      expect(run("maestro-epic.cjs", ["add-worker", "e1", "w-host"], false).code).toBe(0);
    });

    const r = run(
      "maestro-epic.cjs",
      ["approval-check", "--task", TASK, "--stop", "commit", "--commit", "abc1234"],
      true
    );

    expect(r.code).not.toBe(0);
    expect(r.out).not.toMatch(/^APPROVED/m);
  });
});

describe("task-status commands that merge or switch branches in a containerized worker (191)", () => {
  for (const sub of ["merge", "switch-back"]) {
    it(`${sub} refuses in a container, names the host, and changes no tracker byte`, () => {
      const before = fs.readFileSync(statusFile(), "utf8");

      const r = run("maestro-task-status.cjs", [sub, TASK], true);

      expect(r.code).toBe(1);
      expect(r.out).toContain("host");
      expect(fs.readFileSync(statusFile(), "utf8")).toBe(before);
    });
  }
});
