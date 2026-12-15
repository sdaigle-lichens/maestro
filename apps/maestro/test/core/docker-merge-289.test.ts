// 289: `docker-merge` is the sandbox-excluded merge for a Docker worker's task only. It refuses when run without the
// pinned sandbox form, and when the task is not a Docker worker's (a host task, or one with no recorded runtime).
// The refusal must leave the default branch where it was.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";

const TASK_STATUS = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");
const GIT_ID = ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid"];

let tmp: string;
let home: string;
let main: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", [...GIT_ID, ...args], { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }).trim();

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dm289-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  main = path.join(tmp, "repo");
  fs.mkdirSync(main);
  git(main, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(main, "a.txt"), "one\n");
  git(main, "add", "a.txt");
  git(main, "commit", "-q", "-m", "first");
  fs.mkdirSync(path.join(main, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(main, ".claude", "maestro-tasks", "001-a.md"), "# task\n");
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const task = (args: string[]) =>
  runScript([TASK_STATUS, ...args], { cwd: main, encoding: "utf8", env: pinnedEnv(home, {}) });

describe("docker-merge is the excluded merge for a Docker worker's task only (289)", () => {
  it("refuses when run without the pinned sandbox form", () => {
    const r = task(["docker-merge", "001-a.md"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("docker-merge runs only as the pinned sandbox exclusion");
  });

  it("refuses the pinned form for a task that is not a Docker worker's (no recorded Docker runtime)", () => {
    const before = git(main, "rev-parse", "main");
    const r = task(["--project", main, "docker-merge", "001-a.md"]);
    expect(r.status).not.toBe(0);
    expect(`${r.stdout}${r.stderr}`).toContain(
      "docker-merge is the sandbox-excluded merge for a Docker worker's task only"
    );
    expect(git(main, "rev-parse", "main")).toBe(before);
  });
});
