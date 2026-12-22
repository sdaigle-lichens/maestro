// `221`: `maestro-task-status.cjs done` in a container looks only at the file of the task being finished.
// A stale copy of an UNRELATED task's file (the host changed it after the container started) no longer
// blocks it; the finishing task's own stale file still does, and the refusal names that file. Real
// scripts and files; MAESTRO_WORKER_RUNTIME=docker is the container, no env is the host. The stale view is
// a task file the host changed and stamped, shown again at its old content (see stale-body-200).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.resolve(here, "../../../../plugins/maestro/scripts");

const FINISHING = "002-second.md";
const UNRELATED = "001-first.md";
const BODY = "# task\n\n## Acceptance criteria\n\n- it works\n";
const DIRECTION = "\n## Manager direction\n\n- hold until 198 merges\n";
const STALE = "out of date in this container";

let tmp: string;
let home: string;
let root: string;

const taskFile = (name: string) => path.join(root, ".claude", "maestro-tasks", name);
const statusFile = () => path.join(root, ".claude", "maestro-tasks", "status.json");

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-221-done-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(home);
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(taskFile(UNRELATED), BODY);
  fs.writeFileSync(taskFile(FINISHING), BODY);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function run(args: string[], container: boolean) {
  const res = runScript([path.join(scripts, "maestro-task-status.cjs"), ...args], {
    encoding: "utf8",
    env: pinnedEnv(home, {
      CLAUDE_PROJECT_DIR: root,
      ...(container ? { MAESTRO_WORKER_RUNTIME: "docker" } : {}),
    }),
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

/** The host changes `name` and stamps it; the container still shows the content from before. */
function makeStale(name: string) {
  const seen = fs.readFileSync(taskFile(name), "utf8");
  fs.writeFileSync(taskFile(name), seen + DIRECTION);
  expect(run(["sync"], false).code).toBe(0); // the host stamps the new body
  fs.writeFileSync(taskFile(name), seen); // the container still shows the older one
}

/** Leaves the stamp of \`name\` empty, as a stamp written before 391 is. */
function emptyStampOf(name: string) {
  const dir = path.join(root, ".claude", "maestro-tasks", ".stamps");
  const stamp = fs.readdirSync(dir).find((n) => n.startsWith(name + "."));
  fs.writeFileSync(path.join(dir, stamp!), "");
}

describe("done in a container (221)", () => {
  it("is not blocked by a stale copy of an unrelated task's file", () => {
    expect(run(["sync"], false).code).toBe(0);
    makeStale(UNRELATED);

    const r = run(["done", FINISHING], true);

    expect(r.out).not.toContain(STALE);
    expect(r.out).not.toContain(UNRELATED);
    expect(r.code, r.out).toBe(0);
    expect(JSON.parse(fs.readFileSync(statusFile(), "utf8"))[FINISHING].status).toBe("done");
  });

  it("done succeeds from the stamp's copy when the finishing task's own file is stale (391)", () => {
    expect(run(["sync"], false).code).toBe(0);
    makeStale(FINISHING);

    const r = run(["done", FINISHING], true);

    expect(r.out).not.toContain(STALE);
    expect(r.code, r.out).toBe(0);
    expect(JSON.parse(fs.readFileSync(statusFile(), "utf8"))[FINISHING].status).toBe("done");
  });

  it("is still refused, naming the file, when the stamp carries no copy (legacy empty stamp)", () => {
    expect(run(["sync"], false).code).toBe(0);
    makeStale(FINISHING);
    emptyStampOf(FINISHING);
    const status = fs.readFileSync(statusFile(), "utf8");

    const r = run(["done", FINISHING], true);

    expect(r.code).toBe(1);
    expect(r.out).toContain(STALE);
    expect(r.out).toContain(FINISHING);
    expect(fs.readFileSync(statusFile(), "utf8")).toBe(status);
  });

  it("the refusal for a copy-less stale file says what the worker does instead", () => {
    expect(run(["sync"], false).code).toBe(0);
    makeStale(FINISHING);
    emptyStampOf(FINISHING);

    const r = run(["done", FINISHING], true);

    expect(r.out).toMatch(/--resume|manager|host/);
  });
});
