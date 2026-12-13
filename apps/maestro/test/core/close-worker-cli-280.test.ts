// `280`: the `close-worker` command of the epic CLI, run as the bundled plugin script (not the installed
// mirror, which is stale until `pnpm refresh:runtime`). A fake `herdr` is put first on PATH; the real herdr
// is never run. The project and HOME are temporary.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { addWorker, createEpic, readEpicState } from "../../src/core/epics.js";
import { writeLaunchRecord, launchesDir } from "../../src/core/merge-trust.js";
import { projectKeyFor } from "../../src/core/manager-approval.js";
import { findUpPluginRoot } from "../../src/core/install.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript, type RunResult } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(findUpPluginRoot(here)!, "scripts", "maestro-epic.cjs");
const PANE = "w9:p47";
const TASK = "001-x.md";

let tmp: string;
let root: string;
let home: string;
let bin: string;
let log: string;

/** A fake herdr that logs its argv and answers with `body`. */
function fakeHerdr(body: string): void {
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "herdr"), `#!/bin/sh\necho "$@" >> '${log}'\n${body}\n`, { mode: 0o755 });
}

/** Runs the CLI with `herdrPath` as the only PATH entry and a Docker worker recorded on PANE. */
function cli(args: string[], extra: Record<string, string | undefined> = {}, herdrPath = bin): RunResult {
  const base = pinnedEnv(home, {
    CLAUDE_PROJECT_DIR: root,
    HERDR_ENV: "1",
    HERDR_PANE_ID: "w9:p1",
    MAESTRO_LAUNCHES_DIR: path.join(tmp, "launches"),
    PATH: herdrPath,
  });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete base[key];
    else base[key] = value;
  }
  return runScript([SCRIPT, ...args], { encoding: "utf8", env: base, cwd: root });
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-280-cli-")));
  root = path.join(tmp, "proj");
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  log = path.join(tmp, "herdr-argv.log");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", "status.json"),
    JSON.stringify({ [TASK]: { status: "done", landing: { result: "merged", sha: "abc123", at: "t" } } })
  );
  createEpic(root, "e1");
  addWorker(root, "e1", "w1", TASK, PANE, { runtime: "docker", manager_approval: false });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const herdrCalls = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim() : "");

describe("maestro-epic.cjs close-worker (280)", () => {
  it("closes the recorded pane with `herdr pane close <pane>`, prints the next steps, and exits 0", () => {
    fakeHerdr(`echo '{"id":"cli:pane:close","result":{"type":"ok"}}'\nexit 0`);

    const r = cli(["close-worker", "e1", "w1"]);

    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`Closed herdr pane ${PANE}`);
    expect(r.stdout).toContain("finish-worker");
    expect(herdrCalls()).toBe(`pane close ${PANE}`);
    expect(readEpicState(root, "e1")!.workers[0].pane).toBe(PANE);
  });

  it("a herdr refusal exits 1 and says why, and records nothing", () => {
    fakeHerdr(`echo '{"error":{"code":"pane_not_found","message":"gone"}}' >&2\nexit 1`);

    const r = cli(["close-worker", "e1", "w1"]);

    expect(r.status).toBe(1);
    expect(r.stdout).toContain("NOT closed");
    expect(r.stdout).toContain("no proof that the session stopped");
    expect(readEpicState(root, "e1")!.workers[0].finished_at).toBeUndefined();
  });

  it("an unreachable herdr exits 1 and prints the one `!` command", () => {
    fs.mkdirSync(bin, { recursive: true });

    const r = cli(["close-worker", "e1", "w1"]);

    expect(r.status).toBe(1);
    expect(r.stdout.split("\n").filter((l) => l.startsWith("!"))).toHaveLength(1);
    expect(herdrCalls()).toBe("");
  });

  it("a host worker exits 1 without calling herdr", () => {
    fakeHerdr(`exit 0`);
    addWorker(root, "e1", "host1", "002-a.md", "w9:p48", { runtime: "host", manager_approval: false });

    const r = cli(["close-worker", "e1", "host1"]);

    expect(r.status).toBe(1);
    expect(r.stdout).toContain("NOT closed");
    expect(herdrCalls()).toBe("");
  });

  it("a host launch record that says the task ran on the host exits 1 without calling herdr", () => {
    fakeHerdr(`exit 0`);
    writeLaunchRecord(path.join(tmp, "launches"), projectKeyFor(root), TASK, "host");

    const r = cli(["close-worker", "e1", "w1"]);

    expect(r.status).toBe(1);
    expect(herdrCalls()).toBe("");
  });

  it("refuses inside a worker container, before any herdr call", () => {
    fakeHerdr(`exit 0`);

    const r = cli(["close-worker", "e1", "w1"], { MAESTRO_WORKER_RUNTIME: "docker" });

    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("worker container");
    expect(herdrCalls()).toBe("");
  });

  it("an unknown epic is an error with exit != 0", () => {
    fakeHerdr(`exit 0`);

    const r = cli(["close-worker", "nope", "w1"]);

    expect(r.status).not.toBe(0);
    expect(herdrCalls()).toBe("");
  });

  it("a missing name is a usage error", () => {
    const r = cli(["close-worker", "e1"]);

    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toContain("close-worker <slug> <name>");
  });

  it("the launch-record folder used by the CLI is the one the test wrote to", () => {
    expect(launchesDir(home, { MAESTRO_LAUNCHES_DIR: path.join(tmp, "launches") })).toBe(path.join(tmp, "launches"));
  });
});
