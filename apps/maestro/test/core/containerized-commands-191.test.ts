// `191`: every Maestro command a containerized worker can run that reads or writes status.json, a task
// file or an epic's state.json must either see the current host content or refuse, and never write a
// stale view back. The scripts run for real (node, real files, real git), with
// MAESTRO_WORKER_RUNTIME=docker for the container and no env for the host. The stale view is built the
// way a Docker Desktop container sees a host file replaced by rename: the stamps describe the host's
// newer text while the file still holds the old one (see shared-stamp-191.test.ts).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { createEpic } from "../../src/core/epics.js";
import { isFreshShared } from "../../src/core/shared-stamp.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.resolve(here, "../../../../plugins/maestro/scripts");
const requireCjs = createRequire(import.meta.url);
const tasksLib = requireCjs(path.join(scripts, "lib", "maestro-tasks.cjs")) as {
  sync: (root: string) => unknown;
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
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-191-cmds-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", OTHER), BODY);
  tasksLib.sync(root);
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

/** A body file the epic commands can read, outside the project so it is never a task file. */
function bodyFile(text: string): string {
  const p = path.join(tmp, `body-${Math.random().toString(36).slice(2)}.md`);
  fs.writeFileSync(p, text);
  return p;
}

describe("epic link and unlink in a containerized worker (191)", () => {
  beforeEach(() => {
    createEpic(root, "e1");
    tasksLib.markDone(root, TASK);
  });

  it("link refuses on a stale tracker and leaves the host's newer entries and statuses alone", () => {
    const hostText = goStale(statusFile(), () => tasksLib.markDone(root, OTHER));
    const staleText = fs.readFileSync(statusFile(), "utf8");

    const r = run("maestro-epic.cjs", ["link", "e1", OTHER], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(fs.readFileSync(statusFile(), "utf8")).toBe(staleText);
    expect(staleText).not.toBe(hostText);
    expect(isFreshShared(statusFile())).toBe(false);
  });

  it("unlink refuses on a stale tracker and writes nothing", () => {
    setTaskEpic(root, [TASK], "e1");
    const hostText = goStale(statusFile(), () => tasksLib.markDone(root, OTHER));
    const staleText = fs.readFileSync(statusFile(), "utf8");

    const r = run("maestro-epic.cjs", ["unlink", TASK], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(fs.readFileSync(statusFile(), "utf8")).toBe(staleText);
    expect(staleText).not.toBe(hostText);
  });

  it("the same link on the host goes through", () => {
    const r = run("maestro-epic.cjs", ["link", "e1", OTHER], false);

    expect(r.code).toBe(0);
    expect(r.out).not.toContain(STALE);
  });
});

describe("epic reads of a stale state.json in a containerized worker (191)", () => {
  let hostState: string;

  beforeEach(() => {
    createEpic(root, "e1");
    setTaskEpic(root, [TASK], "e1");
    // The host adds a worker after the container started: the container's state.json is the old one.
    hostState = goStale(stateFile(), () => {
      // A worker added through the host's own writer (the same module the host CLI uses).
      const r = run("maestro-epic.cjs", ["add-worker", "e1", "w-host"], false);
      expect(r.code).toBe(0);
    });
  });

  for (const args of [["show", "e1"], ["reports", "e1"], ["ready", "e1"], ["list"]]) {
    it(`${args[0]} refuses rather than print the stale epic state`, () => {
      const r = run("maestro-epic.cjs", args, true);

      expect(r.out).toContain(STALE);
      expect(r.code).toBe(1);
    });
  }

  it("the same reads on the host show the host's current workers", () => {
    fs.writeFileSync(stateFile(), hostState); // the host's own file, not the container's old view
    const r = run("maestro-epic.cjs", ["show", "e1", "--json"], false);

    expect(r.code).toBe(0);
    expect(JSON.parse(r.out).workers.map((w: { name: string }) => w.name)).toContain("w-host");
    expect(hostState).toContain("w-host");
  });
});

describe("epic writes that go through the state writer in a containerized worker (191)", () => {
  it("note into a stale epic refuses and writes no inbox entry", () => {
    createEpic(root, "e1");
    createEpic(root, "other");
    goStale(stateFile(), () => run("maestro-epic.cjs", ["add-worker", "e1", "w-host"], false));
    const staleText = fs.readFileSync(stateFile(), "utf8");
    const inbox = path.join(root, ".claude", "epics", "e1", "inbox");

    const r = run("maestro-epic.cjs", ["note", "e1", "--from-epic", "other", "--file", "-"], true, "hello\n");

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(staleText);
    expect(fs.existsSync(inbox) ? fs.readdirSync(inbox).filter((f) => f.endsWith(".md")) : []).toEqual([]);
  });

  it("ack of a report on a stale epic refuses and keeps the host's acknowledgement", () => {
    createEpic(root, "e1");
    setTaskEpic(root, [TASK], "e1");
    const body = bodyFile("progress\n");
    expect(run("maestro-epic.cjs", ["report", "--task", TASK, "--file", body, "--from", "w1"], false).code).toBe(0);
    const hostAcked = goStale(stateFile(), () => {
      expect(run("maestro-epic.cjs", ["ack", "e1", "r001"], false).code).toBe(0);
    });
    const staleText = fs.readFileSync(stateFile(), "utf8");

    const r = run("maestro-epic.cjs", ["ack", "e1", "r001"], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(staleText);
    expect(hostAcked).not.toBe(staleText);
  });
});

describe("task-status commands that merge, rebase or switch in a containerized worker (191)", () => {
  it("rebase refuses in a container, names the host command, and changes no tracker byte", () => {
    const before = fs.readFileSync(statusFile(), "utf8");

    const r = run("maestro-task-status.cjs", ["rebase", TASK], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain("host");
    expect(fs.readFileSync(statusFile(), "utf8")).toBe(before);
  });
});
