// `326`: `maestro-epic.cjs send --task --file`, run as the bundled plugin script (not the installed mirror,
// which is stale until `pnpm refresh:runtime`). A fake `herdr` is first on PATH and logs its argv one
// argument per line; the real herdr is never run. The project and HOME are temporary.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { addWorker, createEpic } from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { findUpPluginRoot } from "../../src/core/install.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript, type RunResult } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(findUpPluginRoot(here)!, "scripts", "maestro-epic.cjs");
const PANE = "w9:p47";
const TASK = "001-x.md";
const BODY = "# x\n\n## Acceptance criteria\n\n- it works\n";
const DOCKER = { runtime: "docker", manager_approval: false } as const;
const HOST = { runtime: "host", manager_approval: false } as const;

let tmp: string;
let root: string;
let home: string;
let bin: string;
let log: string;
let msg: string;

/** A fake herdr: logs its argv, one argument per line, then runs `body`. */
function fakeHerdr(body: string): void {
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "herdr"), `#!/bin/sh\nprintf '%s\\n' "$@" >> '${log}'\n${body}\n`, { mode: 0o755 });
}

/** Runs `send` as the manager of the epic on the host, unless `extra` changes the environment. */
function send(args: string[], extra: Record<string, string | undefined> = {}, herdrPath = bin): RunResult {
  const env = pinnedEnv(home, {
    CLAUDE_PROJECT_DIR: root,
    HERDR_ENV: "1",
    HERDR_PANE_ID: "w9:p1",
    MAESTRO_LAUNCHES_DIR: path.join(tmp, "launches"),
    PATH: herdrPath,
  });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return runScript([SCRIPT, "send", ...args], { encoding: "utf8", env, cwd: root });
}

const sendArgs = (file = msg) => ["--task", TASK, "--file", file];
/** The argv the fake herdr logged, one entry per argument (a line is never split). */
const herdrArgv = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\n").filter(Boolean) : []);
const herdrCalled = () => herdrArgv().length > 0;
const out = (r: RunResult) => r.stdout + r.stderr;

function writeMsg(text: string): void {
  fs.writeFileSync(msg, text);
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-326-cli-")));
  root = path.join(tmp, "proj");
  home = path.join(tmp, "home");
  bin = path.join(tmp, "bin");
  log = path.join(tmp, "herdr-argv.log");
  msg = path.join(tmp, "message.txt");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", TASK), BODY);
  createEpic(root, "e1");
  setTaskEpic(root, [TASK], "e1");
  addWorker(root, "e1", "w1", TASK, PANE, DOCKER);
  writeMsg("ack r003; verdict on-track");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("maestro-epic.cjs send (326)", () => {
  it("types exactly one folded line with no doubled marker, prints Delivered, and exits 0", () => {
    fakeHerdr(`exit 0`);
    writeMsg("  [Manager Message] [manager message] please re-run the check\n  on [x] * /a/b\n");

    const r = send(sendArgs());

    expect(r.status, out(r)).toBe(0);
    expect(r.stdout).toContain(`Delivered to worker "w1"`);
    // one pane run: pane, run, the pane id, then the single marked line
    expect(herdrArgv()).toEqual(["pane", "run", PANE, "[manager message] please re-run the check on [x] * /a/b"]);
  });

  it("a container refuses before reading anything: nothing typed, exit 1", () => {
    fakeHerdr(`exit 0`);

    const r = send(sendArgs(), { MAESTRO_WORKER_RUNTIME: "docker" });

    expect(r.status).toBe(1);
    expect(out(r)).toContain("never from a worker container");
    expect(out(r)).toContain("nothing was typed");
    expect(herdrCalled()).toBe(false);
  });

  it("a host worker is reported as reached by SendMessage, names the worker, and exits 1", () => {
    fakeHerdr(`exit 0`);
    addWorker(root, "e1", "w2", "002-y.md", "w9:p48", HOST);
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "002-y.md"), BODY);
    setTaskEpic(root, ["002-y.md"], "e1");

    const r = send(["--task", "002-y.md", "--file", msg]);

    expect(r.status).toBe(1);
    expect(r.stdout).toContain('"w2"');
    expect(r.stdout).toContain("SendMessage");
    expect(r.stdout).toContain("Nothing was typed.");
    expect(herdrCalled()).toBe(false);
  });

  it("a docker worker with no recorded pane names the worker, prints a plain reason, and exits 1", () => {
    fakeHerdr(`exit 0`);
    addWorker(root, "e1", "w3", "003-z.md", undefined, DOCKER);
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "003-z.md"), BODY);
    setTaskEpic(root, ["003-z.md"], "e1");

    const r = send(["--task", "003-z.md", "--file", msg]);

    expect(r.status).toBe(1);
    expect(r.stdout).toContain('"w3"');
    expect(r.stdout).toContain("no herdr pane is recorded");
    expect(herdrCalled()).toBe(false);
  });

  it("a malformed recorded pane is refused as an invalid pane, exits 1, and types nothing", () => {
    fakeHerdr(`exit 0`);
    const state = path.join(root, ".claude", "epics", "e1", "state.json");
    const data = JSON.parse(fs.readFileSync(state, "utf8")) as { workers: Array<{ pane?: string }> };
    data.workers[0]!.pane = "bad pane; rm -rf";
    fs.writeFileSync(state, JSON.stringify(data));

    const r = send(sendArgs());

    expect(r.status).toBe(1);
    expect(r.stdout).toContain("not a herdr pane id");
    expect(herdrCalled()).toBe(false);
  });

  it("the manager's own pane is refused, exits 1, and types nothing", () => {
    fakeHerdr(`exit 0`);

    const r = send(sendArgs(), { HERDR_PANE_ID: PANE });

    expect(r.status).toBe(1);
    expect(r.stdout).toContain("own pane");
    expect(herdrCalled()).toBe(false);
  });

  it("an unreachable herdr exits 1, names the worker, and hands the user one ! line", () => {
    fakeHerdr(`echo 'socket gone' >&2\nexit 1`);

    const r = send(sendArgs());

    expect(r.status).toBe(1);
    expect(r.stdout).toContain('"w1"');
    expect(r.stdout).toContain("NOT sent");
    expect(r.stdout).toContain("Nothing was typed.");
    expect(r.stdout).toContain(`! herdr pane run '${PANE}' '[manager message] ack r003; verdict on-track'`);
    expect(r.stdout.split("\n").some((l) => /^herdr pane run /.test(l))).toBe(false);
  });

  it("a herdr that is not on PATH at all is unreachable too: exit 1, names the worker", () => {
    const empty = path.join(tmp, "no-herdr");
    fs.mkdirSync(empty, { recursive: true });

    const r = send(sendArgs(), {}, empty);

    expect(r.status).toBe(1);
    expect(r.stdout).toContain('"w1"');
    expect(r.stdout).toContain("could not type into pane");
  });

  it("a missing --file, or an unreadable one, is refused and types nothing", () => {
    fakeHerdr(`exit 0`);

    const missing = send(["--task", TASK]);
    expect(missing.status).toBe(1);
    expect(out(missing)).toContain("Usage: send --task");
    expect(herdrCalled()).toBe(false);

    const unreadable = send(["--task", TASK, "--file", path.join(tmp, "nope.txt")]);
    expect(unreadable.status).toBe(1);
    expect(out(unreadable)).toContain("cannot read the message file");
    expect(out(unreadable)).toContain("Nothing was typed.");
    expect(herdrCalled()).toBe(false);
  });

  it("a message file with only the marker is refused as empty, and types nothing", () => {
    fakeHerdr(`exit 0`);
    writeMsg("[manager message]\n");

    const r = send(sendArgs());

    expect(r.status).toBe(1);
    expect(r.stdout).toContain("holds no text");
    expect(herdrCalled()).toBe(false);
  });
});
