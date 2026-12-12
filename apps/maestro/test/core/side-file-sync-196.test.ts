// `196`: the side-file case through the REAL installed maestro-task-status.cjs `sync`, the path that
// writes status.json. The backend test checks the app's listTasks and the lib twin's listTaskFiles; this
// checks the file the Maestro app and the orchestrator both read, written by the CLI itself.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";

const PLUGIN_ROOT = findUpPluginRoot(path.dirname(fileURLToPath(import.meta.url)))!;
const SESSION = "sess-sync-196";
const TASK = "# Real task\n\n## Acceptance criteria\n\n- [ ] x\n\n## Blocked by\n\nNone\n";

let tmp: string;
let root: string;

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-196s-")));
  root = path.join(tmp, "repo");
  const dir = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(dir, { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main", root]);
  writeConfig(root, defaultish);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(tmp, "r.sqlite"),
    path.join(tmp, "p.sqlite"),
    path.join(tmp, "h.sqlite")
  );
  fs.writeFileSync(path.join(dir, "195-full-verification.md"), TASK);
  // The worker's side file, exactly the shape task 195 produced.
  fs.writeFileSync(path.join(dir, "195-verify-timings.md"), "# Timings\n\n- 12s lint\n");
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function cli(args: string[]) {
  return runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: root,
      HOME: tmp,
      CLAUDE_CODE_SESSION_ID: SESSION,
      MAESTRO_WORKER_RUNTIME: "",
    },
  });
}

describe("a side file never reaches status.json (196)", () => {
  it("sync writes status.json with the task and without the side file", () => {
    const res = cli(["sync"]);
    expect(res.status).toBe(0);

    const status = JSON.parse(
      fs.readFileSync(path.join(root, ".claude", "maestro-tasks", "status.json"), "utf8")
    ) as Record<string, unknown>;
    expect(Object.keys(status)).toEqual(["195-full-verification.md"]);
    expect(Object.keys(status)).not.toContain("195-verify-timings.md");
  });

  it("the side file itself is left in place, untouched", () => {
    cli(["sync"]);
    const side = path.join(root, ".claude", "maestro-tasks", "195-verify-timings.md");
    expect(fs.readFileSync(side, "utf8")).toContain("12s lint");
  });
});
