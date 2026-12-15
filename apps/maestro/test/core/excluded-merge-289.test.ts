// 289: `excluded merge <task> --accept-ignored` run in the host's main checkout prints the protected copy's exact
// `!` line for the merge, and keeps both arguments (the task and the waiver). The host merge is never excluded.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";
import { PLUGIN_ROOT, recordInstalledPlugin } from "../helpers/protected-copy.js";

const TASK_STATUS = path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs");

let tmp: string;
let home: string;
let main: string;

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "excm289-")));
  home = path.join(tmp, "home");
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  recordInstalledPlugin(home);
  main = path.join(tmp, "repo");
  fs.mkdirSync(path.join(main, ".claude", "maestro-tasks"), { recursive: true });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("excluded merge keeps its arguments (289)", () => {
  it("the host prints the protected copy's merge line with the task and --accept-ignored, behind a `!`", () => {
    const r = runScript([TASK_STATUS, "excluded", "merge", "001-a.md", "--accept-ignored"], {
      cwd: main,
      encoding: "utf8",
      env: pinnedEnv(home, {}),
    });
    const out = `${r.stdout}\n${r.stderr}`;
    const line = out.split("\n").find((l) => l.includes(" merge ")) ?? "";
    expect(line).toMatch(/^! node \S+maestro-task-status\.cjs --project \S+ merge '001-a\.md' --accept-ignored$/);
    expect(line).toContain(path.join(PLUGIN_ROOT, "scripts", "maestro-task-status.cjs"));
    expect(line).not.toContain(path.join(main, ".claude", "scripts"));
  });
});
