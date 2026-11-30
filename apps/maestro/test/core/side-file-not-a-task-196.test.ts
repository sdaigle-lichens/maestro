// `196`: a worker's side file next to its task (`195-verify-timings.md`) is never a task, in the app's
// tracker (tasks.ts) or the orchestrator's twin (maestro-tasks.cjs).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { listTasks, tasksDirFor } from "../../src/core/tasks.js";
import { findUpPluginRoot } from "../../src/core/install.js";

const require = createRequire(import.meta.url);
const PLUGIN_ROOT = findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!;
const twin = require(path.join(PLUGIN_ROOT, "scripts", "lib", "maestro-tasks.cjs")) as {
  listTaskFiles: (projectDir: string) => string[];
};

let root: string;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-196t-")));
  const dir = tasksDirFor(root);
  fs.mkdirSync(dir, { recursive: true });
  const task = "# Real\n\n## Acceptance criteria\n\n- [ ] x\n\n## Blocked by\n\nNone\n";
  fs.writeFileSync(path.join(dir, "195-full-verification.md"), task);
  fs.writeFileSync(path.join(dir, "195-verify-timings.md"), "# Timings\n\nnumbers\n");
  fs.writeFileSync(path.join(dir, "196-aaa-notes.md"), "# Notes\n"); // sorts before its task
  fs.writeFileSync(path.join(dir, "196-zzz-real.md"), task);
  fs.writeFileSync(path.join(dir, "197-solo.md"), "# Solo, no criteria section\n"); // unique number: a task
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("a side file is not a task (196)", () => {
  const expected = ["195-full-verification.md", "196-zzz-real.md", "197-solo.md"];

  it("the app's tracker lists only the tasks", () => {
    expect(listTasks(root).map((t) => t.filename)).toEqual(expected);
  });

  it("the orchestrator's twin lists the same files", () => {
    expect(twin.listTaskFiles(root)).toEqual(expected);
  });
});
